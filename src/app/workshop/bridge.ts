/**
 * The workshop's side of the adventure-graph viewer's postMessage contract (its docs/EDITOR.md,
 * vendored in src/assets/adventure-graph/): the viewer's operations become gm-central calls, and
 * gm-central's answers become the viewer's messages.
 *
 *   edit {clientId, ops, label, kind}   → POST /adventures/{id}/edits {ops, note, acceptWarnings}
 *                                          then GET …/render/json → applied {clientId, doc, issues}
 *                                          or refused {clientId, reason, newIssues}
 *   suggest {kind, nodeId}              → POST /parties/{p}/sessions/{s}/ai-proposals
 *                                          → proposal {proposalId, ops, summary, provenance, licence}
 *   proposal-accept {proposalId, clientId} → …/ai-proposals/{id}/accept, answered like an edit
 *   proposal-dismiss {proposalId}       → …/ai-proposals/{id}/dismiss
 *
 * Plain TypeScript (no Angular): the logic tests drive it with a fake gm-central.
 */
import { GmCentral, GmcError, Issue, Proposal } from './gm-central';

/** Proposals made from the workshop are filed under this session id (gm-central keeps it as a label). */
export const PREP_SESSION = 'prep';

export type SaveState =
  | { kind: 'idle' }
  | { kind: 'saving'; pending: number }
  | { kind: 'saved'; at: number }
  | { kind: 'refused'; reason: string; at: number }
  | { kind: 'offline'; reason: string; at: number };

export interface BridgeHost {
  post(msg: any): void;
  /** The party whose table the suggestions use, or '' (then onNeedParty). */
  party(): string;
  /** The model for this request (undefined: the GM's default). */
  model(): 'openrouter' | 'local' | undefined;
  onSave(s: SaveState): void;
  onDoc(doc: any): void;
  onProposal(p: Proposal | null, error?: string): void;
  onAsking(asking: boolean): void;
  onNeedParty(): void;
  /** Words for the refusals this side makes (no answer, or a refusal without words). */
  t(key: string, params?: any): string;
}

type Gmc = Pick<GmCentral, 'edit' | 'render' | 'propose' | 'accept' | 'dismiss'>;

/** The `suggest` kinds of the viewer as gm-central's proposal kinds. */
export const SUGGEST_KIND: Record<string, 'clues' | 'scene' | 'npc'> = { clues: 'clues', 'next-scene': 'scene', npc: 'npc' };

export class ViewerBridge {
  doc: any = null;
  private queue: Promise<unknown> = Promise.resolve();
  private pending = 0;
  private proposals = new Map<string, Proposal>();

  constructor(private readonly gmc: Gmc, readonly adventureId: string, private readonly host: BridgeHost) {}

  /** The document as gm-central has it now (audience gm). */
  async fetchDoc(): Promise<any> {
    const doc = await this.gmc.render(this.adventureId, 'json', { audience: 'gm' });
    this.doc = doc;
    this.host.onDoc(doc);
    return doc;
  }

  /** One message from the viewer (already checked to come from our iframe). */
  handle(m: any): Promise<void> | void {
    if (!m || typeof m !== 'object') return;
    switch (m.advgraph) {
      case 'edit': return this.edit(m.clientId, m.ops, m.label, m.acceptWarnings !== false);
      case 'suggest': return this.suggest(m.kind, m.nodeId);
      case 'proposal-accept': return this.accept(m.proposalId, m.clientId);
      case 'proposal-dismiss': return this.dismiss(m.proposalId, !!m.replaced);
    }
  }

  /** Runs `job` after every earlier one: the viewer keeps its pending edits in order, so must we. */
  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private begin() { this.pending++; this.host.onSave({ kind: 'saving', pending: this.pending }); }
  private end(s: SaveState) { this.pending = Math.max(0, this.pending - 1); this.host.onSave(this.pending ? { kind: 'saving', pending: this.pending } : s); }

  edit(clientId: string, ops: any[], label: string, acceptWarnings = true): Promise<void> {
    this.begin();
    return this.serial(async () => {
      try {
        await this.gmc.edit(this.adventureId, { ops, note: label || undefined, acceptWarnings });
        await this.applied(clientId);
      } catch (e) {
        await this.refused(clientId, e);
      }
    });
  }

  private async applied(clientId: string | null) {
    const doc = await this.fetchDoc();
    this.host.post({ advgraph: 'applied', clientId, doc, issues: Array.isArray(doc?.issues) ? doc.issues : undefined });
    this.end({ kind: 'saved', at: Date.now() });
  }

  /** Answers `refused`, then brings the viewer to gm-central's document (another device may have changed it). */
  private async refused(clientId: string, e: any) {
    const err = e instanceof GmcError ? e : new GmcError(0, null, String(e?.message || e));
    const offline = err.status === 0 || err.status >= 500;
    const reason = offline
      ? this.host.t(err.status === 0 ? 'ws.refusedOffline' : 'ws.refusedServer', { status: err.status })
      : err.status === 403
        ? this.host.t('ws.refusedForbidden', { detail: err.message })
        : plainRefusal(err.refused || err.message, this.host.t) || this.host.t('ws.refusedNoWords');
    this.host.post({ advgraph: 'refused', clientId, reason, newIssues: err.newIssues });
    this.end({ kind: offline ? 'offline' : 'refused', reason, at: Date.now() });
    if (!offline) {
      try {
        const doc = await this.fetchDoc();
        this.host.post({ advgraph: 'applied', clientId: null, doc, issues: Array.isArray(doc?.issues) ? doc.issues : undefined });
      } catch { /* the viewer keeps what it has */ }
    }
  }

  async suggest(kind: string, nodeId: string): Promise<void> {
    const pid = this.host.party();
    if (!pid) { this.host.onNeedParty(); return; }
    this.host.onAsking(true);
    try {
      const list = await this.gmc.propose(pid, PREP_SESSION, { kind: SUGGEST_KIND[kind] || 'auto', target: nodeId || undefined, count: 1, model: this.host.model() });
      const p = (list || [])[0];
      if (!p) { this.host.onProposal(null, this.host.t('ai.none')); return; }
      this.proposals.set(p.id, p);
      this.host.post(toViewerProposal(p));
      this.host.onProposal(p);
    } catch (e: any) {
      this.host.onProposal(null, e instanceof GmcError ? (e.status === 0 ? this.host.t('ws.refusedOffline') : e.message) : String(e));
    } finally {
      this.host.onAsking(false);
    }
  }

  accept(proposalId: string, clientId: string): Promise<void> {
    const pid = this.host.party();
    this.begin();
    return this.serial(async () => {
      try {
        await this.gmc.accept(pid, PREP_SESSION, proposalId);
        this.proposals.delete(proposalId);
        this.host.onProposal(null);
        await this.applied(clientId);
      } catch (e) {
        await this.refused(clientId, e);
      }
    });
  }

  async dismiss(proposalId: string, replaced: boolean): Promise<void> {
    const pid = this.host.party();
    this.proposals.delete(proposalId);
    if (!replaced) this.host.onProposal(null);
    if (!pid || !proposalId) return;
    try { await this.gmc.dismiss(pid, PREP_SESSION, proposalId); } catch { /* it expires by itself */ }
  }
}

/**
 * A gm-central proposal as the viewer's `proposal` message. The licence is gm-central's own word
 * (`open` or `entitled`): a proposal that drew on a purchased book is `entitled`, never an open
 * licence. Purchased packs are marked as such; citations (where to read a passage the model was
 * not shown) are listed as sources too.
 */
export function toViewerProposal(p: Proposal) {
  const pv = p.provenance || {};
  const bought = new Set(pv.entitledPacks || []);
  const sources = [
    ...(pv.packs || []).map((pack) => ({ id: pack, title: pack, licence: bought.has(pack) ? 'entitled' : 'open', purchased: bought.has(pack) })),
    ...(pv.citations || []).map((c) => ({ id: c.id, title: [c.pack, ...(c.heading || [])].filter(Boolean).join(' › '), licence: 'entitled', purchased: true })),
  ];
  return {
    advgraph: 'proposal',
    proposalId: p.id,
    ops: p.ops || [],
    summary: p.description || undefined,
    licence: p.licence || 'open',
    provenance: {
      model: pv.model ? `${pv.model}${pv.modelHost === 'local' ? ' (local, on gm-central)' : ''}` : undefined,
      sources,
      usesPurchased: p.licence === 'entitled' || !!pv.commercialPassagesSent,
      external: pv.modelHost ? pv.modelHost === 'external' : undefined,
    },
  };
}

/**
 * The library's refusal in words a GM reads: a change to a card that is no longer there (another
 * device or tab removed it) says so; other reasons keep gm-central's words after a short lead.
 */
export function plainRefusal(reason: string, t: (k: string, p?: any) => string): string {
  const r = String(reason || '').trim();
  if (!r) return '';
  const gone = r.match(/no node '([^']+)'/);
  if (gone) return t('ws.refusedGone');
  if (/^Refused: the edit would add/.test(r)) return t('ws.refusedChecks', { detail: r.replace(/^Refused: /, '') });
  return r.replace(/^Operation \d+( \([^)]*\))?( is not valid)?: /, '');
}

/** Errors, warnings and notes among the issues (info). */
export function countIssues(issues: Issue[] | undefined): { errors: number; warnings: number; notes: number } {
  const out = { errors: 0, warnings: 0, notes: 0 };
  for (const i of issues || []) {
    if (i.status === 'resolved' || i.status === 'dismissed') continue;
    if (i.severity === 'error') out.errors++;
    else if (i.severity === 'warning') out.warnings++;
    else out.notes++;
  }
  return out;
}

/**
 * The players' share of an adventure (gm-central's render/json with audience players, folded over
 * the party's log) for the viewer's players' view: everything in it is known to the table, so each
 * node is shown as open.
 */
export function asPlayersDoc(share: any): any {
  const doc = JSON.parse(JSON.stringify(share || {}));
  for (const n of doc.nodes || []) n.disclosure = 'open';
  delete doc.issues;
  return doc;
}

/**
 * The viewer's iframe address: same origin, embedded, without its own GM/players switch (the
 * workshop has "Try as a player"). `edit`: the editing mode; `players`: the players' view; neither:
 * the GM's view, read-only. The document always comes by postMessage (`load`).
 */
export function viewerSrc(o: { origin: string; theme: 'light' | 'dark'; players?: boolean; edit?: boolean; lens?: string }): string {
  const p = new URLSearchParams();
  p.set('origin', o.origin);
  p.set('theme', o.theme);
  if (o.lens) p.set('lens', o.lens);
  const flags = o.players ? ['embed', 'lock', 'players'] : o.edit ? ['embed', 'lock', 'edit', 'new'] : ['embed', 'lock'];
  return `/assets/adventure-graph/index.html?${flags.join('&')}&${p.toString()}`;
}
