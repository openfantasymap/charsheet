/**
 * gm-central's HTTP API, as the GM's workshop and the library use it (openapi.yaml of
 * openfantasymap/gmcommander-companion, branch `companion`; its docs/ECOSYSTEM.md §7.9).
 *
 * Plain TypeScript (no Angular) so the logic tests run in Node. The bearer token comes from the
 * caller's `auth()` on every request and is never kept, logged or stored here; a marketplace key
 * typed into the library goes straight into one request body and nowhere else.
 */

export interface Issue { id?: string; kind: string; severity: 'error' | 'warning' | 'info'; detail?: string; nodes?: string[]; status?: string }

export interface AdventurePreset {
  id: string; kind: 'template' | 'adventure'; title: string; description?: string; system?: string;
  languages?: string[]; licence?: string; tier?: string;
}

export interface AdventureItem {
  id: string; title: string; description?: string | null; tier: 'public' | 'private' | 'entitled';
  access: 'own' | 'entitled' | 'public'; mine?: boolean; languages: string[]; origin?: any;
  readOnly?: boolean; updatedAt?: string;
}

export interface AdventureRecord extends Omit<AdventureItem, 'access' | 'updatedAt'> {
  owner?: string; sharing?: string; version?: string; sources?: any[]; withheld?: string[];
  checks?: { issues: number; by_severity?: Record<string, number> };
}

export interface EditResult { accepted: boolean; edit?: string | null; touched?: string[]; new_issues?: Issue[]; resolved_issues?: Issue[]; checks?: any; dryRun?: boolean }

export interface Proposal {
  id: string; type?: string; description?: string; status?: 'pending' | 'refused'; ops: any[];
  licence?: 'open' | 'entitled'; provenance?: ProposalProvenance; checks?: any; adventureId?: string;
  partyId?: string; sessionId?: string; expiresAt?: string;
}

export interface ProposalProvenance {
  model?: string; curator?: string; requestedBy?: string; sources?: string[]; packs?: string[];
  entitledPacks?: string[]; products?: string[]; cited?: string[]; generatedAt?: string;
  modelHost?: 'external' | 'local'; commercialPassagesSent?: boolean; commercialTextToExternalModel?: boolean;
  graphTier?: string; citations?: { id?: string; pack?: string; heading?: string[] }[];
}

export interface AiSettings { commercialToModel: boolean; defaultModel: 'openrouter' | 'local'; localModelAvailable?: boolean }

export interface MarketplaceAccount {
  platform: 'drivethrurpg' | 'itchio'; id: string; label: string; masked?: string; provider?: string;
  importedFrom?: string; createdAt?: string; updatedAt?: string; verifiedAt?: string | null; products?: number;
}

export interface AccountRef { platform: string; id: string; label?: string; verifiedAt?: string; products?: number }
export interface Product { productId: string; platform: string; title?: string; url?: string; purchased?: boolean; accounts?: AccountRef[]; account?: string }
export interface Entitlements { user?: string; products: Product[]; platforms: { platform: string; verifiedAt?: string; products?: number; accounts?: AccountRef[] }[] }
/** A book's link to the OnToRag dataset made from it (gm-central's companion/books.py). */
export interface BookDataset {
  productId: string; repo: string; ref?: string | null; packIds: string[]; packs?: { id: string; title?: string | null }[];
  dataset?: { id?: string; name?: string; license?: string }; state: 'active' | 'inactive' | 'refused';
  reason?: string | null; detail?: string | null; linkedAt?: string | null; checkedAt?: string | null;
}
export interface BookAdventure { id: string; title: string; tier: string; mine?: boolean; locked?: boolean }
export interface Book extends Product { owned: boolean; dataset: BookDataset | null; adventures: BookAdventure[] }
export interface BookShelf { books: Book[]; github: { configured: boolean; appUrl?: string | null }; rule?: string }
export interface DatasetPack { id: string; title?: string | null; requires?: string[] }
export interface DatasetPacks { repo: string; ref?: string | null; private: boolean; dataset?: any; packs: DatasetPack[] }
export interface Passage { id: string; pack?: string; score?: number; heading?: string[]; text: string; licence?: 'open' | 'entitled'; repo?: string | null }

export interface SyncResult { added?: number; updated?: number; removed?: number; products?: number; errors?: string[]; verifiedAt?: string; transport?: string; accounts?: { platform: string; accountId: string; label?: string; products?: number; error?: string }[] }

/** A refused or failed call, with gm-central's own words. */
export class GmcError extends Error {
  constructor(readonly status: number, readonly body: any, message: string) {
    super(message);
  }
  /** The checked-edit refusal (409): the reason and the issues the edit would have brought. */
  get refused(): string { return String(this.detail?.refused || ''); }
  get newIssues(): Issue[] { const d = this.detail; return Array.isArray(d?.new_issues) ? d.new_issues : []; }
  get missing(): string[] { const d = this.detail; return Array.isArray(d?.missing) ? d.missing : []; }
  /** FastAPI answers `{detail: {...}}`; some answers are the object itself. */
  get detail(): any { const b = this.body; return b && typeof b === 'object' && b.detail && typeof b.detail === 'object' ? b.detail : b; }
}

/** gm-central's message in an answer body, in the order its error shapes carry one. */
export function messageOf(body: any, status: number): string {
  const d = body && typeof body === 'object' && 'detail' in body ? body.detail : body;
  if (typeof d === 'string' && d) return d;
  if (d && typeof d === 'object') {
    for (const k of ['refused', 'reason', 'detail', 'message', 'error']) if (typeof d[k] === 'string' && d[k]) return d[k];
    if (Array.isArray(d) && d[0]?.msg) return String(d[0].msg);
  }
  return `HTTP ${status}`;
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export class GmCentral {
  constructor(
    private readonly base: () => string,
    private readonly auth: () => Record<string, string>,
    private readonly fetcher: Fetch = (i, init) => fetch(i, init),
  ) {}

  get enabled(): boolean { return !!this.base(); }

  async call<T = any>(method: string, path: string, body?: unknown, query?: Record<string, string | undefined>): Promise<T> {
    const q = query ? Object.entries(query).filter(([, v]) => v !== undefined && v !== '') : [];
    const url = this.base() + path + (q.length ? '?' + new URLSearchParams(q as [string, string][]).toString() : '');
    const headers: Record<string, string> = { Accept: 'application/json', ...this.auth() };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let r: Response;
    try {
      r = await this.fetcher(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'omit' });
    } catch (e: any) {
      throw new GmcError(0, null, 'offline');
    }
    const text = await r.text();
    let data: any = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    if (!r.ok) throw new GmcError(r.status, data, messageOf(data, r.status));
    return data as T;
  }

  private id(s: string) { return encodeURIComponent(s); }

  // ------------------------------------------------------------ adventures
  presets() { return this.call<AdventurePreset[]>('GET', '/presets/adventures'); }
  adventures() { return this.call<AdventureItem[]>('GET', '/adventures'); }
  adventure(id: string) { return this.call<AdventureRecord>('GET', `/adventures/${this.id(id)}`); }
  create(body: { from: 'blank' | 'preset' | 'import'; presetId?: string; import?: any; title?: string; description?: string; lang?: string; partyId?: string }) {
    return this.call<{ adventure: AdventureRecord; checks?: any; attached?: any }>('POST', '/adventures', body);
  }
  patch(id: string, body: { title?: string; description?: string; lang?: string; visibility?: 'private' | 'public' }) {
    return this.call<AdventureRecord>('PATCH', `/adventures/${this.id(id)}`, body);
  }
  remove(id: string) { return this.call<void>('DELETE', `/adventures/${this.id(id)}`); }
  /** `json` (the ofm-adventure/1 document), `players`, `canvas`, `vault` ({path: markdown}), `foundry`, `gm-central`. */
  render(id: string, kind: string, q: { audience?: 'gm' | 'players'; lang?: string; partyId?: string; seat?: string } = {}) {
    return this.call<any>('GET', `/adventures/${this.id(id)}/render/${this.id(kind)}`, undefined, q as any);
  }
  edit(id: string, body: { ops: any[]; note?: string; acceptWarnings?: boolean; dryRun?: boolean }) {
    return this.call<EditResult>('POST', `/adventures/${this.id(id)}/edits`, body);
  }
  history(id: string) { return this.call<any[]>('GET', `/adventures/${this.id(id)}/edits`); }
  revert(id: string, editId: string) { return this.call<any>('POST', `/adventures/${this.id(id)}/edits/${this.id(editId)}/revert`); }
  check(id: string) { return this.call<any>('POST', `/adventures/${this.id(id)}/check`); }

  // ------------------------------------------------------------ parties
  /**
   * The party's attached adventure, or null when none is (or the party has no live table yet).
   * `GET /parties/{id}` names it (gm-central reads the party's log), then its record gives the
   * title; asking `GET /parties/{id}/adventure` instead would answer 409 for every party without one.
   */
  async partyAdventure(pid: string): Promise<{ id: string; title: string } | null> {
    let party: { adventureId?: string | null };
    try {
      party = await this.call('GET', `/parties/${this.id(pid)}`);
    } catch (e) {
      if (e instanceof GmcError && [404, 409, 422].includes(e.status)) return null;
      throw e;
    }
    const id = party?.adventureId;
    if (!id) return null;
    try {
      const rec = await this.adventure(id);
      return { id, title: rec.title || id };
    } catch (e) {
      if (e instanceof GmcError && e.status !== 0) return { id, title: id };
      throw e;
    }
  }
  /** Attaches a catalogue or own adventure (or makes one from a template) for the party. */
  attach(pid: string, presetId: string) { return this.call<any>('PUT', `/parties/${this.id(pid)}/adventure`, { presetId }); }
  handouts(pid: string, nodes: string[], lang?: string) { return this.call<any>('POST', `/parties/${this.id(pid)}/handouts`, { nodes, lang }); }

  // ------------------------------------------------------------ AI proposals
  propose(pid: string, sid: string, body: { kind: 'auto' | 'scene' | 'npc' | 'clues'; target?: string; count?: number; model?: 'openrouter' | 'local'; context?: string }) {
    return this.call<Proposal[]>('POST', `/parties/${this.id(pid)}/sessions/${this.id(sid)}/ai-proposals`, body);
  }
  accept(pid: string, sid: string, proposalId: string) {
    return this.call<EditResult>('POST', `/parties/${this.id(pid)}/sessions/${this.id(sid)}/ai-proposals/${this.id(proposalId)}/accept`);
  }
  dismiss(pid: string, sid: string, proposalId: string) {
    return this.call<void>('POST', `/parties/${this.id(pid)}/sessions/${this.id(sid)}/ai-proposals/${this.id(proposalId)}/dismiss`);
  }
  aiSettings() { return this.call<AiSettings>('GET', '/settings/ai'); }
  putAiSettings(s: { commercialToModel: boolean; defaultModel: 'openrouter' | 'local' }) { return this.call<AiSettings>('PUT', '/settings/ai', s); }

  // ------------------------------------------------------------ the library
  tokens() { return this.call<{ accounts: MarketplaceAccount[] }>('GET', '/settings/tokens'); }
  /** Adds a DriveThruRPG (OneBookShelf) account: the key goes in this body only. */
  addKey(token: string, label: string) { return this.call<{ accounts: MarketplaceAccount[] }>('PUT', '/settings/tokens', { platform: 'drivethrurpg', token, label }); }
  rename(platform: string, accountId: string, label: string) { return this.call<{ accounts: MarketplaceAccount[] }>('PUT', '/settings/tokens', { platform, accountId, label }); }
  forget(platform: string, accountId: string) { return this.call<void>('DELETE', `/settings/tokens/${this.id(platform)}/${this.id(accountId)}`); }
  syncAll() { return this.call<SyncResult>('POST', '/sync'); }
  syncAccount(platform: 'drivethrurpg' | 'itchio', accountId: string) { return this.call<SyncResult>('POST', `/sync/${platform}`, { accountId }); }
  itchStart(label?: string) { return this.call<{ authorizeUrl: string; state?: string; expiresAt?: string }>('GET', '/sync/itchio/oauth/start', undefined, { label }); }
  entitlements() { return this.call<Entitlements>('GET', '/me/entitlements'); }

  // ------------------------------------------------------------ books and their datasets
  books(recheck = false) { return this.call<BookShelf>('GET', '/me/books', undefined, recheck ? { recheck: 'true' } : undefined); }
  /** The packs a dataset repository offers (only for a book you hold, and a private repo the OnToRag App sees). */
  datasetPacks(productId: string, repo: string, ref?: string) {
    return this.call<DatasetPacks>('GET', `/me/books/${this.id(productId)}/dataset/packs`, undefined, { repo, ref });
  }
  linkBook(productId: string, body: { repo: string; ref?: string; packIds: string[] }) {
    return this.call<BookDataset>('PUT', `/me/books/${this.id(productId)}/dataset`, { ...body, ref: body.ref || undefined });
  }
  unlinkBook(productId: string) { return this.call<void>('DELETE', `/me/books/${this.id(productId)}/dataset`); }
  createFromBook(productId: string, title?: string, lang?: string) {
    return this.call<{ adventure: AdventureRecord; checks?: any }>('POST', '/adventures', { from: 'book', productId, title: title || undefined, lang });
  }
  putSource(adventureId: string, productId: string) {
    return this.call<AdventureRecord>('PUT', `/adventures/${this.id(adventureId)}/sources/${this.id(productId)}`);
  }
  removeSource(adventureId: string, productId: string) {
    return this.call<AdventureRecord>('DELETE', `/adventures/${this.id(adventureId)}/sources/${this.id(productId)}`);
  }
  /** Passages from the caller's own scope; `productId` narrows it to that book's dataset. */
  lore(query: string, o: { productId?: string; packs?: string[]; k?: number } = {}) {
    return this.call<Passage[]>('POST', '/lore/search', { query, k: o.k ?? 5, productId: o.productId, packs: o.packs });
  }
}
