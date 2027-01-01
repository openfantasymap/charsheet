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
 *   source-add {requestId, productId, nodeId, pageLabel?, section?}
 *                                        → PUT /adventures/{id}/sources/{productId} (the book is
 *                                          cited: a reference), then the node's provenance as an edit,
 *                                          then applied {clientId: null, doc} and source-added
 *                                          {requestId, sourceId}; or source-refused {requestId, reason}
 *   source-lookup {nodeId, sourceId, productId?, query, section?, pageLabel?}
 *                                        → POST /lore/search {query, productId}: the passages of the
 *                                          book, shown by the host (no model reads them), only to a
 *                                          GM who owns it; anyone else sees the reference and the
 *                                          store page
 *
 *   books-scope {scope: all|rulesets}    → the host sends `books` again: every ruleset's books, or
 *                                          only those of the adventure's rulesets (gm-central §7.15)
 *   sheet-open {nodeId, kind: npc|pregen, has}
 *                                        → "Give them a sheet" / "Open the sheet" on an NPC or a
 *                                          ready-made character: the host opens the node's sheet as
 *                                          a page of its own (never in the iframe)
 *
 * and, the other way, books {books: [{productId, title}], lang} (the GM's books, for the viewer's
 * Source field) whenever the viewer is ready or the library changes; and sheets {lang, template:
 * {id, title}, summaries: {nodeId: {name, template, portrait, tracks, stats, note}}} (what Details
 * shows of each node's sheet: sheet-summary.ts) after `load` and whenever the document changes.
 *
 * Plain TypeScript (no Angular): the logic tests drive it with a fake gm-central.
 */
import { repoProblemKey } from './repo-adventures';
import './repo-adventures-strings';
import { AdventureRecord, GmCentral, GmcError, Issue, Passage, Proposal } from './gm-central';
import { buyLinks, lookupQuery, storeUrl } from './books';
import { proposalSources } from './passages';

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
  /** The adventure's record after a change of its sources. */
  onRecord?(rec: AdventureRecord): void;
  /** A passage lookup: asking, its passages, or why it failed. */
  onLookup?(l: Lookup): void;
  /** The viewer asks for every ruleset's books (`all`), or only the adventure's rulesets' again. */
  onBooksScope?(scope: 'all' | 'rulesets'): void;
  /** The GM asks for a node's sheet (an NPC's, a ready-made character's): to give it one, or to open it. */
  onSheetOpen?(nodeId: string, kind: 'npc' | 'pregen', has: boolean): void;
  /** A book of the GM's library by its product id, as a reader names it (a suggestion's sources). */
  bookTitle?(productId: string): string | undefined;
  /** The app's language (the books of a lookup are named in it). */
  lang?(): string;
  /** Words for the refusals this side makes (no answer, or a refusal without words). */
  t(key: string, params?: any): string;
}

export interface Lookup {
  state: 'asking' | 'done' | 'error';
  query: string;
  productId?: string;
  book?: string;
  nodeId?: string;
  /** Where in the book the card says it is. */
  pageLabel?: string;
  section?: string;
  passages?: Passage[];
  error?: string;
  /** The GM does not own the book: the reference only, and where to buy it. */
  notOwned?: boolean;
  storeUrl?: string;
  /** Every store the book is sold on (its work's listings): "Own it on X or on Y". */
  buy?: { store: string; url: string }[];
}

type Gmc = Pick<GmCentral, 'edit' | 'render' | 'propose' | 'accept' | 'dismiss'> & Partial<Pick<GmCentral, 'putSource' | 'lore'>>;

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
      case 'source-add': return this.sourceAdd(m);
      case 'source-lookup': return this.lookup(m);
      // the Source field's "Show books from every ruleset": the host sends `books` again, wider or narrower
      case 'books-scope': return this.host.onBooksScope?.(m.scope === 'all' ? 'all' : 'rulesets');
      // "Give them a sheet" / "Open the sheet": the host's own page, once the edits on their way are saved
      case 'sheet-open':
        if (typeof m.nodeId !== 'string' || !m.nodeId) return;
        return this.settled().then(() => this.host.onSheetOpen?.(m.nodeId, m.kind === 'pregen' ? 'pregen' : 'npc', !!m.has));
    }
  }

  /** The viewer picked one of the GM's books that is not a source yet: add it, then cite it. */
  sourceAdd(m: { requestId?: string; productId?: string; nodeId?: string; pageLabel?: string; section?: string }): Promise<void> {
    const requestId = m.requestId;
    if (!m.productId || !m.nodeId || !this.gmc.putSource) return Promise.resolve();
    this.begin();
    return this.serial(async () => {
      try {
        const rec = await this.gmc.putSource!(this.adventureId, m.productId!);
        this.host.onRecord?.(rec);
        const src = (rec.sources || []).find((x: any) => x.productId === m.productId);
        if (!src) throw new GmcError(0, null, this.host.t('ws.refusedNoWords'));
        // a key is cleared (null) only if the node has it: a null on a node with no provenance
        // would be stored as a value, and refused
        const had = ((this.doc?.nodes || []).find((n: any) => n.id === m.nodeId)?.provenance) || {};
        const prov: Record<string, string | null> = { source: src.id };
        for (const [k, v] of [['pageLabel', m.pageLabel], ['section', m.section]] as const) {
          const t = (v || '').trim();
          if (t) prov[k] = t;
          else if (had[k] != null) prov[k] = null;
        }
        await this.gmc.edit(this.adventureId, { ops: [{ op: 'update_node', id: m.nodeId, set: { provenance: prov } }], note: `source: ${src.title || src.id}`, acceptWarnings: true });
        await this.applied(null);
        this.host.post({ advgraph: 'source-added', requestId, sourceId: src.id, productId: m.productId });
      } catch (e) {
        const err = e instanceof GmcError ? e : new GmcError(0, null, String((e as any)?.message || e));
        const reason = err.status === 0 ? this.host.t('ws.refusedOffline') : err.status === 403 ? this.host.t('ws.refusedForbidden', { detail: err.message }) : plainRefusal(err.refused || err.message, this.host.t) || this.host.t('ws.refusedNoWords');
        this.host.post({ advgraph: 'source-refused', requestId, reason });
        this.end({ kind: err.status === 0 ? 'offline' : 'refused', reason, at: Date.now() });
        return;
      }
    });
  }

  /** A node's source, looked up in the GM's own copy: the passages go to the host, never to a model. */
  async lookup(m: { nodeId?: string; sourceId?: string; productId?: string; query?: string; section?: string; pageLabel?: string; name?: string }): Promise<void> {
    if (!this.gmc.lore) return;
    const srcs: any[] = this.doc?.adventure?.sources || [];
    const src = srcs.find((x) => x.id === m.sourceId) || srcs.find((x) => m.productId && x.productId === m.productId);
    const productId = m.productId || src?.productId;
    const node = (this.doc?.nodes || []).find((n: any) => n.id === m.nodeId);
    const name = node ? (Object.values(node.name || {})[0] as string) : '';
    const query = lookupQuery({ query: m.query, section: m.section, name });
    const prov = node?.provenance || {};
    const base: Lookup = {
      state: 'asking', query, productId, book: src?.title || productId, nodeId: m.nodeId,
      pageLabel: m.pageLabel || prov.pageLabel || undefined, section: m.section || prov.section || undefined,
    };
    if (!query || !productId) { this.host.onLookup?.({ ...base, state: 'error', error: this.host.t('lk.noIndex') }); return; }
    this.host.onLookup?.(base);
    try {
      const passages = await this.gmc.lore(query, { productId: src?.workId ? undefined : productId, workId: src?.workId, k: 5, lang: this.host.lang?.() });
      this.host.onLookup?.({ ...base, state: 'done', passages: passages || [] });
    } catch (e: any) {
      const err = e instanceof GmcError ? e : null;
      if (err && err.status === 403 && err.detail?.error === 'not_owned') {
        const url = storeUrl(productId, err.detail?.storeUrl || src?.url);
        const buy = buyLinks(err.detail?.missingWorks);
        this.host.onLookup?.({ ...base, state: 'error', notOwned: true, storeUrl: url || undefined, buy: buy.length ? buy : url ? [{ store: '', url }] : [], error: this.host.t('lk.notOwned') });
        return;
      }
      this.host.onLookup?.({ ...base, state: 'error', error: err && err.status === 403 ? this.host.t('lk.noIndex') : err ? (err.status === 0 ? this.host.t('ws.refusedOffline') : err.message) : String(e) });
    }
  }

  /** Every edit sent so far has been answered (applied or refused). */
  settled(): Promise<void> { return this.queue.then(() => undefined); }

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
        : repoProblemKey(err) ? this.host.t(repoProblemKey(err)!, { detail: err.detail?.detail || '' })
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
      this.host.post(toViewerProposal(p, this.host.t, (pid) => this.host.bookTitle?.(pid)));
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
 * licence. Its sources are said as a reader names them (passages.ts `proposalSources`: open content,
 * the GM's books, where to read a cited passage), never as pack ids.
 */
export function toViewerProposal(p: Proposal, t: (k: string, p?: any) => string = (k) => k, bookTitle: (productId: string) => string | undefined = () => undefined) {
  const pv = p.provenance || {};
  const sources = proposalSources(p, t, bookTitle).map((s) => ({ id: s.id, title: s.name, licence: s.bought ? 'entitled' : 'open', purchased: s.bought }));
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
