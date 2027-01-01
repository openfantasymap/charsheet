/**
 * gm-central's HTTP API, as the GM's workshop and the library use it (openapi.yaml of
 * openfantasymap/gmcommander-companion, branch `companion`; its docs/ECOSYSTEM.md §7.9).
 *
 * Plain TypeScript (no Angular) so the logic tests run in Node. The bearer token comes from the
 * caller's `auth()` on every request and is never kept, logged or stored here; a marketplace key
 * typed into the library goes straight into one request body and nowhere else.
 */
import type { PaperBook, PaperChallenge, PaperEditorial, PaperLevel, PaperResult, PaperShelf } from './paper';

import type { StoreOffer } from './dtrpg';

export interface Issue { id?: string; kind: string; severity: 'error' | 'warning' | 'info'; detail?: string; nodes?: string[]; status?: string }

/**
 * A ruleset as gm-central names it beside an adventure (§7.15): the adventure's own (the first is
 * `main`), then the ones compatible with them (`compatible`, with their `edition` mark).
 */
export interface RulesetInfo { id: string; title: string; edition?: string | null; main?: boolean; compatible?: boolean; via?: string; note?: string | null; family?: boolean; relation?: 'base' | 'extends' }
/** What an adventure says about rulesets: none means any ruleset. */
export interface Ruled { rulesets?: string[]; multiRuleset?: boolean; rulesetInfo?: RulesetInfo[] }
/** "This adventure is for X; this table plays Y": said when attaching, never a refusal. */
export interface RulesetMismatch { adventure: RulesetInfo[]; party: RulesetInfo; message: string }
/** What a list of books holds for an adventure: narrowed to its rulesets, or every book. */
export interface BookScope { narrowed: boolean; allRulesets: boolean; hidden: number; rulesets: RulesetInfo[]; multiRuleset: boolean }
export interface AdventureFit { partyId: string; partyRuleset: RulesetInfo | null; adventure: { id: string } & Ruled; fits: 'ruleset' | 'compatible' | 'family' | 'any' | 'other'; rulesetMismatch: RulesetMismatch | null }

export interface AdventurePreset extends Ruled {
  id: string; kind: 'template' | 'adventure'; title: string; description?: string; system?: string;
  languages?: string[]; licence?: string; tier?: string;
  /** With `?ruleset=`: how it fits that ruleset. */
  match?: 'ruleset' | 'compatible' | 'family' | 'any' | 'other' | null;
}

export interface AdventureItem extends Ruled {
  id: string; title: string; description?: string | null; tier: 'public' | 'private' | 'entitled';
  access: 'own' | 'entitled' | 'public'; mine?: boolean; languages: string[]; origin?: any;
  readOnly?: boolean; updatedAt?: string; platform?: boolean; rights?: Rights;
}

/** What the caller may do with an adventure (gm-central's `rights`), for the words around it. */
export type Rights = 'own' | 'public' | 'platform' | 'copy' | 'entitled';

export interface AdventureRecord extends Omit<AdventureItem, 'access' | 'updatedAt'> {
  owner?: string; sharing?: string; version?: string; sources?: SourceRef[]; withheld?: string[];
  checks?: { issues: number; by_severity?: Record<string, number> };
  /** Made by the platform's editors from a book. */
  platform?: boolean; rights?: Rights;
  /** A copy of a platform adventure: the original, and whether the platform changed it since. */
  derivedFrom?: { id: string; version?: string | null; at?: string; updated?: boolean } | null;
  licenceNote?: string | null;
  /** Editors: this platform adventure comes from its book's repository (gm-central §7.42). */
  repo?: RepoBadge | null;
  /**
   * Which AOTM sheet this adventure's characters (NPCs, pregens) use: its main ruleset's template
   * slug, or `essential` (no dedicated sheet, or no ruleset): the template of its NPCs' and ready-made
   * characters' sheets.
   */
  sheet?: SheetTemplate | null;
}

/** The sheet template of an adventure: its ruleset (a gm-central id) and the AOTM sheet (a template slug, or `essential`). */
export interface SheetTemplate { ruleset: string | null; aotm: string; edition?: string | null }
/**
 * The sheet an `npc` or `pregen` node carries (ofm-adventure/1 revision 1.3): prep, kept in the graph.
 * `public`: the fields players may see on a card (live-table slot ids, plus `portrait`); `data`:
 * the raw AOTM character JSON of that template, without an `aotm` id.
 */
export interface NodeSheet { ruleset?: string | null; template: string; visibility?: 'gm' | 'players'; public?: string[]; data: any }
/** An npc or pregen node as `GET /adventures/{id}/sheets` lists it (no sheet data). */
export interface SheetNode {
  id: string; kind: 'npc' | 'pregen'; name: string; nodeVisibility?: string; role?: string | null; appearsIn?: string[]; hasSheet: boolean;
  sheet?: { ruleset?: string | null; template: string; visibility?: 'gm' | 'players'; public?: string[]; bytes?: number } | null;
}
export interface AdventureSheets { adventure: string; template: SheetTemplate; writable: boolean; nodes: SheetNode[] }
export interface NodeSheetAnswer {
  adventure: string; node: { id: string; kind: 'npc' | 'pregen'; name: string; nodeVisibility?: string; role?: string | null; text?: string | null };
  sheet: NodeSheet | null; template: SheetTemplate; writable: boolean; edit?: string;
}
/** One of an adventure's sources; a book is `derived` (its text is in the adventure) or a `reference` (only cited). */
export interface SourceRef {
  id: string; platform?: string; productId?: string; workId?: string; packId?: string; licence?: string; title?: string; url?: string; dataset?: string; use?: 'derived' | 'reference';
  /** The ruleset the book belongs to, its title, the edition mark of a compatible one, and whether it is another ruleset's. */
  ruleset?: string | null; rulesetTitle?: string | null; edition?: string | null; otherRuleset?: boolean | null;
}

export interface EditResult { accepted: boolean; edit?: string | null; touched?: string[]; new_issues?: Issue[]; resolved_issues?: Issue[]; checks?: any; dryRun?: boolean; repo?: RepoWritten | null }

// ------------------------------------------------------------ repo-backed platform adventures (gm-central §7.42)
/** How an editor's accepted edit is written back to the book's repository: a pull request, or a commit on its branch. */
export type RepoMode = 'pr' | 'direct';
/** An adventure against its repository: as the repo holds it, waiting in a pull request, changed here only, never read. */
export type RepoState = 'synced' | 'in_pull_request' | 'local_changes' | 'not_synced';
export interface RepoPending { mode?: 'pr'; branch?: string; pr?: number; url?: string | null; at?: string }
export interface RepoFailed { at?: string; error: string; detail?: string }
/** What an editor sees on a platform adventure that comes from its book's repository. */
export interface RepoBadge {
  repo: string; ref: string; path: string; collectionId: string; mode: RepoMode; commit?: string | null; blob?: string | null;
  syncedAt?: string | null; state: RepoState; pending?: RepoPending | null; failed?: RepoFailed | null;
  /** After a PATCH or a source change: what was written back. */
  written?: RepoWritten | null;
}
/** What a write did with the repository. */
export interface RepoWritten {
  state: 'committed' | 'pull_request' | 'in_pull_request' | 'unchanged' | 'failed'; mode?: RepoMode; repo?: string;
  branch?: string; pr?: number; url?: string | null; commit?: string; error?: string; detail?: string;
}
export interface RepoSyncRow { id: string; action: string; detail?: string; commit?: string; assets?: { changed: number; removed: number } }
export interface RepoSyncReport {
  repo: string; ref: string; head: string; dryRun?: boolean; summary: 'unchanged' | Record<string, number>;
  adventures: RepoSyncRow[]; collection?: { changed: boolean; refused?: string; members?: string[]; removed?: string[] } | null;
}
export interface RepoAdventureState { id: string; path?: string; commit?: string | null; syncedAt?: string | null; state: RepoState; pending?: RepoPending | null; failed?: RepoFailed | null }
/** A platform collection's link to its book's repository. */
export interface RepoLink {
  collectionId: string; linked: boolean; github: { read: boolean; write: boolean; webhook: boolean };
  repo?: string; ref?: string; path?: string; mode?: RepoMode; head?: string | null; syncedAt?: string | null; checkedAt?: string | null;
  linkedAt?: string | null; lastError?: { at?: string; detail?: string } | null; adventures?: RepoAdventureState[];
  sync?: RepoSyncReport | null; pushed?: ({ id: string } & RepoWritten)[];
}

export interface Proposal {
  id: string; type?: string; description?: string; status?: 'pending' | 'refused'; ops: any[];
  licence?: 'open' | 'entitled'; provenance?: ProposalProvenance; checks?: any; adventureId?: string;
  partyId?: string; sessionId?: string; expiresAt?: string;
}

export interface ProposalProvenance {
  model?: string; curator?: string; requestedBy?: string; sources?: string[]; packs?: string[];
  entitledPacks?: string[]; products?: string[]; cited?: string[]; generatedAt?: string;
  modelHost?: 'external' | 'local'; commercialPassagesSent?: boolean; commercialTextToExternalModel?: boolean;
  graphTier?: string; citations?: { id?: string; pack?: string; heading?: string[]; products?: string[] }[];
}

export interface AiSettings { commercialToModel: boolean; defaultModel: 'openrouter' | 'local'; localModelAvailable?: boolean }

export interface MarketplaceAccount {
  platform: 'drivethrurpg' | 'itchio'; id: string; label: string; masked?: string; provider?: string;
  importedFrom?: string; createdAt?: string; updatedAt?: string; verifiedAt?: string | null; products?: number;
}

export interface AccountRef { platform: string; id: string; label?: string; verifiedAt?: string; products?: number }
/** `url`: the product's page on the store it came from, plain; `store`: which store (drivethrurpg, dmsguild, itchio…). */
export interface Product {
  productId: string; platform: string; title?: string; url?: string | null; store?: string | null; purchased?: boolean; accounts?: AccountRef[]; account?: string;
  /** What the store says it is (itch.io: game.classification). */
  classification?: string | null;
  /** False when the platform's editors hid it (not a book or an adventure); still held. */
  active?: boolean; hiddenReason?: string | null;
}
export interface Entitlements { user?: string; products: Product[]; platforms: { platform: string; verifiedAt?: string; products?: number; accounts?: AccountRef[] }[] }
/** A book's index as a GM sees it: the platform indexed it, or not yet, or it is not available now. */
export interface BookIndex { state: 'indexed' | 'not_indexed' | 'unavailable'; checkedAt?: string | null }
export interface BookAdventure { id: string; title: string; tier: string; mine?: boolean; locked?: boolean; platform?: boolean; derivedFrom?: string | null }
/** One store listing of a work (where a GM owns it, or where to get it). */
export interface WorkListing { productId: string; title?: string | null; store?: string | null; url?: string | null; owned?: boolean; active?: boolean; hiddenReason?: string | null; workId?: string | null; accounts?: AccountRef[] }
/** A related work (an expansion's core): display only, never access. */
export interface WorkRelation { workId: string; title?: string | null; owned: boolean; ownedOn: string[]; listings: WorkListing[]; lang?: string | null }
/** One entry per work (a book owned on two stores is one entry); `workId` null for a product no editor grouped. */
export interface Book extends Product {
  owned: boolean; index: BookIndex; storeUrl?: string | null; adventures: BookAdventure[];
  workId?: string | null; titles?: { en?: string; it?: string } | null; kind?: string | null; publisher?: string | null; listings?: WorkListing[];
  requires?: WorkRelation[]; supplements?: WorkRelation[];
  /** What this book already contains (a core book's quickstart), and the books that contain it. */
  includes?: WorkRelation[]; includedIn?: WorkRelation[];
  /** Paper books (§7.19): declared or verified on paper; `digital`: also held through a store. */
  paper?: PaperLevel | null; digital?: boolean;
  /** Its language (BCP-47, §7.39) and the same book in other languages, owned or not (never access). */
  lang?: string | null; translations?: WorkRelation[];
}
/** `offer`: a DriveThruRPG listing's price and formats from gm-central's catalogue cache, with the date read (§7.22). */
export interface MissingWork { workId?: string | null; title?: string | null; listings: { productId: string; store?: string | null; url?: string | null; offer?: StoreOffer | null }[]; lang?: string | null; otherLanguages?: { workId: string; title?: string | null; lang?: string | null; owned?: boolean }[] }
export interface Work {
  workId: string; title: { en?: string; it?: string }; publisher?: string | null; kind: string; listings: WorkListing[];
  requires: WorkRelation[]; supplements: WorkRelation[]; includes?: WorkRelation[]; includedIn?: WorkRelation[]; index: ProductIndex | null; active?: boolean; hiddenReason?: string | null; adventureCount?: number;
  /** Its language (§7.39: an editor's, or inferred from a title marker or the store) and its translations. */
  lang?: import('./work-lang').WorkLanguage; translations?: WorkRelation[];
}
export interface WorkDetail extends Work { adventures: BookAdventure[]; audit: AuditEvent[]; github?: { configured: boolean; appUrl?: string | null }; rule?: string }
export interface WorkSuggestion { title?: string | null; publisher?: string | null; action: 'create' | 'attach' | 'merge'; workIds: string[]; listings: WorkListing[] }
export interface BookShelf { books: Book[]; editor?: boolean; github?: { configured: boolean; appUrl?: string | null }; rule?: string }
/** A product the platform knows, to cite (titles only). */
export interface CatalogueProduct {
  productId: string; workId?: string | null; title?: string | null; platform: string; storeUrl?: string | null; store?: string | null; owned: boolean; indexed: boolean; listings?: WorkListing[];
  /** Rulesets (§7.15): the book's ruleset; for an adventure, a compatible one's edition, "not assigned", or another ruleset. */
  ruleset?: string | null; rulesetTitle?: string | null; edition?: string | null; compatible?: boolean | null; unassigned?: boolean | null; otherRuleset?: boolean | null;
  /** Bases (§7.18): the book is of the adventure's family: a base its rulesets extend, or a game extending them. */
  family?: 'base' | 'extends' | null;
  /** Paper books (§7.19): on the caller's shelf on paper. */
  paper?: PaperLevel | null; digital?: boolean;
}
/** A product's index as editors see it (gm-central's ProductIndex). */
export interface ProductIndex {
  productId: string; repo: string; ref?: string | null; packIds: string[]; packs?: { id: string; title?: string | null }[];
  dataset?: { id?: string; name?: string; license?: string }; state: 'active' | 'refused';
  reason?: string | null; detail?: string | null; indexedBy?: string | null; indexedAt?: string | null; checkedAt?: string | null;
}
export interface AuditEvent { at: string; by: string; action: 'registered' | 'indexed' | 'replaced' | 'removed' | 'adventure' | 'deactivated' | 'reactivated' | 'rule' | 'work' | 'attached' | 'detached'; previous?: any; value?: any }
export interface EditorialProduct {
  productId: string; workId?: string | null; workTitle?: string | null; title?: string | null; platform: string; url?: string | null; storeUrl?: string | null; store?: string | null;
  owned: boolean; registered: boolean; index: ProductIndex | null; adventureCount?: number;
  classification?: string | null; active?: boolean; hiddenReason?: string | null;
}
export interface HideRule { id: string; platform: 'itchio' | 'drivethrurpg'; classification: string; reason: string; enabled: boolean; createdBy?: string | null; createdAt?: string | null }
export interface HideRules { rules: HideRule[]; classifications: Record<string, string[]>; audit: AuditEvent[] }
export interface EditorialProducts { products: EditorialProduct[]; github?: { configured: boolean; appUrl?: string | null }; rule?: string }
export interface EditorialProductDetail extends EditorialProduct { adventures: BookAdventure[]; audit: AuditEvent[]; github?: { configured: boolean; appUrl?: string | null }; rule?: string }
export interface DatasetPack { id: string; title?: string | null; requires?: string[] }
export interface DatasetPacks { repo: string; ref?: string | null; private: boolean; dataset?: any; packs: DatasetPack[] }
/**
 * A passage of a lookup. What a reader is shown is `title` (the book, in the request's language;
 * null only for an untitled open list), with `work` (a book) or `dataset` (an open dataset: its
 * licence and attribution), `page` and `section`: see passages.ts. `pack` and `repo` are technical
 * ids, never shown.
 */
export interface Passage {
  id: string; pack?: string; score?: number; heading?: string[]; text: string; licence?: 'open' | 'entitled'; repo?: string | null;
  title?: string | null;
  work?: { workId?: string | null; title?: string | null; ruleset?: string | null; rulesetTitle?: string | null; edition?: string | null; compatible?: boolean } | null;
  dataset?: { id?: string; title?: string | null; book?: string | null; licence?: string | null; licenceUrl?: string | null; attribution?: string | null; ruleset?: string | null; rulesetTitle?: string | null; edition?: string | null; compatible?: boolean } | null;
  page?: { label?: string | null; index?: number | null } | null;
  section?: string[];
}

export interface SyncResult { added?: number; updated?: number; removed?: number; products?: number; errors?: string[]; verifiedAt?: string; transport?: string; accounts?: { platform: string; accountId: string; label?: string; products?: number; error?: string }[] }

// ------------------------------------------------------------ collections (gm-central §7.20)
/** How a collection's adventures go together: any order, in order, released over time. */
export type CollectionKind = 'anthology' | 'campaign' | 'series';
/** One adventure of a collection, as the caller sees it: `access` open, locked (a book they lack) or missing. */
export interface CollectionMember extends Ruled {
  id: string; position: number; title: string; adventureTitle?: string | null;
  page?: number; pageEnd?: number; pageLabel?: string; section?: string; released?: string; optional?: boolean;
  access: 'open' | 'locked' | 'missing'; missing?: string[]; rights?: Rights; mine?: boolean; platform?: boolean; stub?: boolean; derivedFrom?: string;
  /** In a party's view. */
  status?: 'current' | 'played' | 'upcoming'; playedAt?: string;
}
export interface CollectionWork { workId?: string | null; productId?: string | null; title?: string | null; use: 'derived' | 'reference' }
export interface Collection extends Ruled {
  id: string; title: string; titles?: Record<string, string>; description?: string | null; kind: CollectionKind;
  languages?: string[]; version?: string | null; tier: 'public' | 'private' | 'entitled'; sharing?: string | null;
  platform: boolean; mine: boolean; rights: Rights | 'private'; writable: boolean; readOnly?: boolean;
  works: CollectionWork[]; derivedFrom?: { id: string; version?: string | null; at?: string; updated?: boolean; gone?: boolean } | null;
  licenceNote?: string | null; adventures: CollectionMember[];
  counts: { adventures: number; open: number; locked: number; missing: number };
  checks?: { issues: number; by_severity?: Record<string, number>; errors?: number }; issues?: any[]; audit?: any[]; updatedAt?: string | null;
}
/** One row the book's index proposes (a heading, or an entity the dataset types as an adventure). */
/** `from`: heading or entity (the book's index), or a registered source's name (a store's product line); `workId`/`productId`: a row from another book. */
export interface DraftProposal { title: string; section?: string; page?: number; pageLabel?: string; from: string; existing?: string; workId?: string; productId?: string }
export interface CollectionDraft {
  workId?: string | null; productId?: string | null; title: string;
  index: { state: string; note?: string | null };
  /** Each proposal source and how it went (index, and any registered one). */
  sources?: Record<string, string>;
  proposals: DraftProposal[];
  existing: { id: string; title: string; stub?: boolean; page?: number | null; section?: string | null; collections?: string[] }[];
  collections: { id: string; title: string; kind: CollectionKind; adventures: number }[];
  kinds: CollectionKind[];
}
/** A row of a new group: a new adventure (a stub) or a platform adventure already made. */
export interface GroupRow { title?: string; titles?: Record<string, string>; page?: number; pageLabel?: string; section?: string; adventureId?: string; workId?: string; productId?: string }
export interface PartyCollection {
  partyId: string;
  collection: (Pick<Collection, 'id' | 'title' | 'kind' | 'platform' | 'mine' | 'rights' | 'works' | 'counts' | 'licenceNote' | 'tier'> & Ruled & { titles?: Record<string, string> }) | null;
  progress: { current: string | null; played: string[]; since?: string; updated?: string } | null;
  missions: CollectionMember[];
  next: { id: string; position: number; title?: string } | null;
  attachedAdventure?: string | null; attachedElsewhere?: boolean; rulesetMismatch?: RulesetMismatch | null; hasLog?: boolean;
  attach?: { attached: boolean; why?: string; entry?: string; rulesetMismatch?: RulesetMismatch | null };
  gone?: string;
}

/** A picture or a recording on an adventure's handout (gm-central's handout files; the bytes only through `fileBlob`). */
export interface AdventureFile { id: string; node: string; kind: 'image' | 'audio'; mime: string; size: number; width?: number | null; height?: number | null; title: string; source: string; made: string }
export interface AdventureFiles { adventure: string; writable: boolean; commercial: boolean; kinds: string[]; nodes: { id: string; kind: string; title: string; visibility?: string; files: AdventureFile[] }[] }
/** One of the adventure's handouts as the players would receive it (the master's panel). */
export interface PartyHandout { id: string; ref: string; kind: string; title: string; text: string; scenes: { id: string; title: string }[]; current: boolean; revealed: boolean; files: AdventureFile[] }
export interface PartyHandouts { adventure: { id: string; title: string } | null; current: { id: string; title: string }[]; handouts: PartyHandout[] }

/** A refused or failed call, with gm-central's own words. */
/** The longest gm-central call we wait for (a library sync or an AI proposal can take a while). */
export const GMC_TIMEOUT_MS = 90000;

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
    protected readonly base: () => string,
    protected readonly auth: () => Record<string, string>,
    protected readonly fetcher: Fetch = (i, init) => fetch(i, init),
  ) {}

  get enabled(): boolean { return !!this.base(); }

  async call<T = any>(method: string, path: string, body?: unknown, query?: Record<string, string | undefined>): Promise<T> {
    const q = query ? Object.entries(query).filter(([, v]) => v !== undefined && v !== '') : [];
    const url = this.base() + path + (q.length ? '?' + new URLSearchParams(q as [string, string][]).toString() : '');
    const headers: Record<string, string> = { Accept: 'application/json', ...this.auth() };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let r: Response;
    // Never wait forever (a request caught by a restart of gm-central hung the page): give up after
    // GMC_TIMEOUT_MS and say gm-central cannot be reached, as when it is offline.
    const ctl = typeof AbortController === 'undefined' ? null : new AbortController();
    const timer = ctl ? setTimeout(() => ctl.abort(), GMC_TIMEOUT_MS) : null;
    try {
      r = await this.fetcher(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'omit', ...(ctl ? { signal: ctl.signal } : {}) });
    } catch (e: any) {
      throw new GmcError(0, null, 'offline');
    } finally {
      if (timer) clearTimeout(timer);
    }
    const text = await r.text();
    let data: any = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    if (!r.ok) throw new GmcError(r.status, data, messageOf(data, r.status));
    return data as T;
  }

  private id(s: string) { return encodeURIComponent(s); }

  // ------------------------------------------------------------ adventures
  /** The catalogue and the templates; with `ruleset` (a party's), each says how it fits, the party's own first. */
  presets(o: { ruleset?: string; allRulesets?: boolean } = {}) {
    return this.call<AdventurePreset[]>('GET', '/presets/adventures', undefined, { ruleset: o.ruleset, allRulesets: o.ruleset && o.allRulesets ? 'true' : undefined });
  }
  /** `ruleset`: only the adventures that name it (`none`: those with no ruleset). */
  adventures(ruleset?: string) { return this.call<AdventureItem[]>('GET', '/adventures', undefined, { ruleset }); }
  adventure(id: string) { return this.call<AdventureRecord>('GET', `/adventures/${this.id(id)}`); }
  /** `rulesets`: `[]` is none on purpose; left out, gm-central takes the original's, the book's or the party's. */
  create(body: { from: 'blank' | 'preset' | 'import'; presetId?: string; import?: any; title?: string; description?: string; lang?: string; partyId?: string; rulesets?: string[]; multiRuleset?: boolean }) {
    return this.call<{ adventure: AdventureRecord; checks?: any; attached?: { partyId: string; entry?: string; rulesetMismatch?: RulesetMismatch | null } }>('POST', '/adventures', body);
  }
  patch(id: string, body: { title?: string; description?: string; lang?: string; visibility?: 'private' | 'public'; sharing?: 'personal' | 'verified-owners'; rulesets?: string[]; multiRuleset?: boolean }) {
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

  // ------------------------------------------------------------ NPC and ready-made sheets (prep, in the graph)
  /** Every npc and pregen node of an adventure, with what its sheet is (never its data). */
  adventureSheets(id: string) { return this.call<AdventureSheets>('GET', `/adventures/${this.id(id)}/sheets`); }
  /** One node's sheet (null when it has none yet), the adventure's template, and whether the caller may write it. */
  nodeSheet(id: string, node: string) { return this.call<NodeSheetAnswer>('GET', `/adventures/${this.id(id)}/nodes/${this.id(node)}/sheet`); }
  /** Saves a node's sheet whole, as a checked edit: 422 when the template does not fit the ruleset, 403, 409. */
  putNodeSheet(id: string, node: string, body: NodeSheet) { return this.call<NodeSheetAnswer>('PUT', `/adventures/${this.id(id)}/nodes/${this.id(node)}/sheet`, body); }
  removeNodeSheet(id: string, node: string) { return this.call<void>('DELETE', `/adventures/${this.id(id)}/nodes/${this.id(node)}/sheet`); }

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
  attach(pid: string, presetId: string) { return this.call<{ id: string; title?: string; rulesetMismatch?: RulesetMismatch | null }>('PUT', `/parties/${this.id(pid)}/adventure`, { presetId }); }
  /**
   * The scenes the party is in now: the nodes of its adventure's graph whose play state (folded from
   * the party's log) is `active`. None when there is no adventure, no live table, or no scene yet.
   */
  async currentScenes(pid: string): Promise<{ id: string; label: string }[]> {
    try {
      const g = await this.call<{ nodes?: { id: string; type?: string; label?: string; status?: string }[] }>('GET', `/parties/${this.id(pid)}/adventure/graph`);
      return (g?.nodes || []).filter((n) => n.type === 'scene' && n.status === 'active').map((n) => ({ id: n.id, label: n.label || n.id }));
    } catch (e) {
      if (e instanceof GmcError) return [];
      throw e;
    }
  }
  /** Before attaching: the party's ruleset, the adventure's, and the notice attaching would give (or null). */
  adventureFit(pid: string, adventureId: string) { return this.call<AdventureFit>('GET', `/parties/${this.id(pid)}/adventure-fit`, undefined, { adventureId }); }
  handouts(pid: string, nodes: string[], lang?: string) { return this.call<any>('POST', `/parties/${this.id(pid)}/handouts`, { nodes, lang }); }
  /** The master's handouts panel: the adventure's handouts as the players would get them, the current scene's first, with their files. */
  partyHandouts(pid: string, lang?: string) { return this.call<PartyHandouts>('GET', `/parties/${this.id(pid)}/handouts`, undefined, { lang }); }

  // ------------------------------------------------------------ an adventure's handout files (pictures, recordings)
  adventureFiles(id: string) { return this.call<AdventureFiles>('GET', `/adventures/${this.id(id)}/handout-files`); }
  addFile(id: string, node: string, body: { file: string; title?: string; source: string; publisherProvided?: boolean }) {
    return this.call<AdventureFile & { existing: boolean }>('POST', `/adventures/${this.id(id)}/nodes/${this.id(node)}/files`, body);
  }
  patchFile(id: string, node: string, file: string, body: { title?: string; source?: string }) {
    return this.call<AdventureFile>('PATCH', `/adventures/${this.id(id)}/nodes/${this.id(node)}/files/${this.id(file)}`, body);
  }
  removeFile(id: string, node: string, file: string) { return this.call<void>('DELETE', `/adventures/${this.id(id)}/nodes/${this.id(node)}/files/${this.id(file)}`); }
  /** A file's bytes (who reads the node), with the same credentials as every call: never a public address. */
  async fileBlob(id: string, node: string, file: string): Promise<Blob> {
    const url = `${this.base()}/adventures/${this.id(id)}/nodes/${this.id(node)}/files/${this.id(file)}`;
    let r: Response;
    try {
      r = await this.fetcher(url, { method: 'GET', headers: { Accept: '*/*', ...this.auth() }, credentials: 'omit' });
    } catch {
      throw new GmcError(0, null, 'offline');
    }
    if (!r.ok) {
      const text = await r.text();
      let data: any = text;
      try { data = JSON.parse(text); } catch { /* words */ }
      throw new GmcError(r.status, data, messageOf(data, r.status));
    }
    return r.blob();
  }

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

  // ------------------------------------------------------------ books
  /** The caller's books: the platform's index and adventures for each (read-only). */
  books() { return this.call<BookShelf>('GET', '/me/books'); }
  /** Products to cite: the platform's catalogue and the caller's own, by title or id. */
  catalogue(q: string, o: { adventureId?: string; allRulesets?: boolean; owned?: boolean } = {}) {
    return this.call<{ products: CatalogueProduct[]; scope?: BookScope | null }>('GET', '/catalogue/products', undefined,
      { q, adventureId: o.adventureId, allRulesets: o.allRulesets ? 'true' : undefined, owned: o.owned ? 'true' : undefined });
  }
  /** Cites a book (any product) in the adventure's sources; `title` for a product nobody knows yet. */
  putSource(adventureId: string, productId: string, title?: string) {
    return this.call<AdventureRecord>('PUT', `/adventures/${this.id(adventureId)}/sources/${this.id(productId)}`, title ? { title } : undefined);
  }
  removeSource(adventureId: string, productId: string) {
    return this.call<AdventureRecord>('DELETE', `/adventures/${this.id(adventureId)}/sources/${this.id(productId)}`);
  }
  /** Your own version of a platform adventure (or a copy of an open one). */
  clone(presetId: string, title?: string, lang?: string) {
    return this.call<{ adventure: AdventureRecord; checks?: any }>('POST', '/adventures', { from: 'preset', presetId, title: title || undefined, lang });
  }

  // ------------------------------------------------------------ the editors' area (403 for anyone else)
  edProducts(q = '') { return this.call<EditorialProducts>('GET', '/editorial/products', undefined, { q }); }
  edProduct(productId: string, recheck = false) {
    return this.call<EditorialProductDetail>('GET', `/editorial/products/${this.id(productId)}`, undefined, recheck ? { recheck: 'true' } : undefined);
  }
  edRegister(productId: string, body: { title: string; url?: string }) {
    return this.call<EditorialProductDetail>('PUT', `/editorial/products/${this.id(productId)}`, { title: body.title, url: body.url || undefined });
  }
  /** The packs a dataset repository offers (a private repository of the platform's the OnToRag App sees). */
  edPacks(productId: string, repo: string, ref?: string) {
    return this.call<DatasetPacks>('GET', `/editorial/products/${this.id(productId)}/dataset/packs`, undefined, { repo, ref });
  }
  edLink(productId: string, body: { repo: string; ref?: string; packIds: string[]; title?: string }) {
    return this.call<ProductIndex>('PUT', `/editorial/products/${this.id(productId)}/dataset`, { ...body, ref: body.ref || undefined, title: body.title || undefined });
  }
  /** Hides a product that is not a book or an adventure (with a reason), or shows it again. */
  edSetActive(productId: string, active: boolean, reason?: string) {
    return this.call<EditorialProductDetail>('PATCH', `/editorial/products/${this.id(productId)}`, { active, reason: reason || undefined });
  }
  edRules() { return this.call<HideRules>('GET', '/editorial/rules'); }
  edPutRule(body: { platform: string; classification: string; reason?: string; enabled?: boolean }, ruleId?: string) {
    return ruleId ? this.call<HideRule>('PUT', `/editorial/rules/${this.id(ruleId)}`, body) : this.call<HideRule>('POST', '/editorial/rules', body);
  }
  edDeleteRule(ruleId: string) { return this.call<void>('DELETE', `/editorial/rules/${this.id(ruleId)}`); }
  edUnlink(productId: string) { return this.call<void>('DELETE', `/editorial/products/${this.id(productId)}/dataset`); }
  edAdventures(productId?: string) { return this.call<AdventureItem[]>('GET', '/editorial/adventures', undefined, { productId }); }
  /** A platform adventure from a book: the platform's, entitled, for the book's owners. */
  edCreate(key: string, title?: string, lang?: string) {
    const which = key.startsWith('work:') ? { workId: key } : { productId: key };
    return this.call<{ adventure: AdventureRecord; checks?: any }>('POST', '/editorial/adventures', { ...which, title: title || undefined, lang });
  }
  // works: the book itself, above its store listings
  edWorks(q = '') { return this.call<{ works: Work[]; kinds: string[] }>('GET', '/editorial/works', undefined, { q }); }
  edWork(workId: string) { return this.call<WorkDetail>('GET', `/editorial/works/${this.id(workId)}`); }
  edCreateWork(body: { title: { en?: string; it?: string }; publisher?: string; kind?: string; listings?: string[]; requires?: string[]; supplements?: string[]; includes?: string[] }) {
    return this.call<WorkDetail>('POST', '/editorial/works', body);
  }
  edPatchWork(workId: string, body: { title?: { en?: string; it?: string }; publisher?: string | null; kind?: string; requires?: string[]; supplements?: string[]; includes?: string[]; active?: boolean; reason?: string }) {
    return this.call<WorkDetail>('PATCH', `/editorial/works/${this.id(workId)}`, body);
  }
  edDeleteWork(workId: string) { return this.call<void>('DELETE', `/editorial/works/${this.id(workId)}`); }
  edAttach(workId: string, productId: string) { return this.call<WorkDetail>('PUT', `/editorial/works/${this.id(workId)}/listings/${this.id(productId)}`); }
  edDetach(workId: string, productId: string) { return this.call<WorkDetail>('DELETE', `/editorial/works/${this.id(workId)}/listings/${this.id(productId)}`); }
  edWorkPacks(workId: string, repo: string, ref?: string) {
    return this.call<DatasetPacks>('GET', `/editorial/works/${this.id(workId)}/dataset/packs`, undefined, { repo, ref });
  }
  edWorkLink(workId: string, body: { repo: string; ref?: string; packIds: string[] }) {
    return this.call<ProductIndex>('PUT', `/editorial/works/${this.id(workId)}/dataset`, { ...body, ref: body.ref || undefined });
  }
  edWorkUnlink(workId: string) { return this.call<void>('DELETE', `/editorial/works/${this.id(workId)}/dataset`); }
  edSuggestions() { return this.call<{ suggestions: WorkSuggestion[] }>('GET', '/editorial/suggestions'); }
  // ------------------------------------------------------------ collections (§7.20); 404 feature_off when the server has them off
  /** The collections the caller may open; `workId` (a work or a listing) and `ruleset` filter. */
  collections(o: { workId?: string; ruleset?: string } = {}) {
    return this.call<{ collections: Collection[]; kinds?: CollectionKind[] }>('GET', '/collections', undefined, { workId: o.workId, ruleset: o.ruleset });
  }
  collection(id: string) { return this.call<Collection>('GET', `/collections/${this.id(id)}`); }
  /** A GM's own collection of adventures they may open. */
  createCollection(body: { title: string; kind: CollectionKind; lang?: string; description?: string; adventures: string[]; rulesets?: string[] }) {
    return this.call<{ collection: Collection; created: string[] }>('POST', '/collections', { from: 'new', ...body });
  }
  /** Your own version of a whole collection: every adventure in it cloned. */
  cloneCollection(id: string, title?: string) {
    return this.call<{ collection: Collection; created: string[] }>('POST', '/collections', { from: 'clone', collectionId: id, title: title || undefined });
  }
  importCollection(bundle: any) { return this.call<{ collection: Collection; created: string[] }>('POST', '/collections', { from: 'import', import: bundle }); }
  patchCollection(id: string, body: { title?: string; titles?: Record<string, string>; description?: string; kind?: CollectionKind; adventures?: (string | { id: string; [k: string]: any })[]; visibility?: 'private' | 'public'; sharing?: 'personal' | 'verified-owners'; rulesets?: string[] }) {
    return this.call<Collection>('PATCH', `/collections/${this.id(id)}`, body);
  }
  addToCollection(id: string, body: GroupRow) { return this.call<{ collection: Collection; adventureId: string }>('POST', `/collections/${this.id(id)}/adventures`, body); }
  removeFromCollection(id: string, adventureId: string) { return this.call<Collection>('DELETE', `/collections/${this.id(id)}/adventures/${this.id(adventureId)}`); }
  deleteCollection(id: string) { return this.call<void>('DELETE', `/collections/${this.id(id)}`); }
  exportCollection(id: string) { return this.call<any>('GET', `/collections/${this.id(id)}/export`); }
  /** The master: the party's collection, each adventure's status, what is next. A seated player
   * (gm-central §7.23): `{role: 'player', books}`, only the books the campaign uses. */
  partyCollection(pid: string) { return this.call<PartyCollection>('GET', `/parties/${this.id(pid)}/collection`); }
  setPartyCollection(pid: string, collectionId: string, start?: string) {
    return this.call<PartyCollection>('PUT', `/parties/${this.id(pid)}/collection`, { collectionId, start: start || undefined });
  }
  /** `current`: what the table plays now (attached as the party's adventure unless `attach: false`); `mark`: played or not. */
  updatePartyCollection(pid: string, body: { current?: string | null; played?: string[]; mark?: { adventureId: string; played: boolean }; attach?: boolean }) {
    return this.call<PartyCollection>('PATCH', `/parties/${this.id(pid)}/collection`, body);
  }
  clearPartyCollection(pid: string) { return this.call<void>('DELETE', `/parties/${this.id(pid)}/collection`); }
  /** Editors: what to make from a book, from the platform's index of it. */
  edCollectionDraft(key: string) {
    return key.startsWith('work:')
      ? this.call<CollectionDraft>('GET', `/editorial/works/${this.id(key)}/collection-draft`)
      : this.call<CollectionDraft>('GET', `/editorial/products/${this.id(key)}/collection-draft`);
  }
  /** Editors: a group of adventures from a book, in one action (`dryRun`: what would be made). */
  edCreateCollection(body: { workId?: string; productId?: string; title?: string; titles?: Record<string, string>; kind: CollectionKind; lang?: string; adventures: GroupRow[]; dryRun?: boolean }) {
    return this.call<any>('POST', '/editorial/collections', body);
  }
  edCollections(workId?: string) { return this.call<{ collections: Collection[] }>('GET', '/editorial/collections', undefined, { workId }); }
  // ------------------------------------------------------------ a collection from its book's repository (§7.42)
  /** Editors: the collection's link to its book's repository (`linked: false` when it has none). */
  edRepo(collectionId: string) { return this.call<RepoLink>('GET', `/editorial/collections/${this.id(collectionId)}/repo`); }
  /** Editors: link it (then a first sync); `force` takes the repository's version where gm-central's differs. */
  edLinkRepo(collectionId: string, body: { repo: string; ref?: string; mode?: RepoMode; force?: boolean; dryRun?: boolean }) {
    return this.call<RepoLink>('PUT', `/editorial/collections/${this.id(collectionId)}/repo`, body);
  }
  edRepoMode(collectionId: string, mode: RepoMode) { return this.call<RepoLink>('PATCH', `/editorial/collections/${this.id(collectionId)}/repo`, { mode }); }
  edUnlinkRepo(collectionId: string) { return this.call<void>('DELETE', `/editorial/collections/${this.id(collectionId)}/repo`); }
  /** Editors: read the repository now. */
  edRepoSync(collectionId: string, body: { force?: boolean; dryRun?: boolean } = {}) {
    return this.call<RepoLink>('POST', `/editorial/collections/${this.id(collectionId)}/repo/sync`, body);
  }
  /** Editors: write back what is not in the repository yet (a write that failed). */
  edRepoPush(collectionId: string, body: { adventureId?: string; mode?: RepoMode } = {}) {
    return this.call<RepoLink>('POST', `/editorial/collections/${this.id(collectionId)}/repo/push`, body);
  }
  // ------------------------------------------------------------ the compendium (docs/ECOSYSTEM.md §7.12)
  /** The rulesets, each with its open datasets. */
  compendiumRulesets(lang?: string) { return this.call<any[]>('GET', '/compendium', undefined, { lang }); }
  /** A ruleset's entries (by its id or an AOTM slug); `party`: the master's shared books while seated. */
  compendium(ruleset: string, o: { q?: string; kind?: string; party?: string; limit?: number; lang?: string } = {}) {
    return this.call<any>('GET', `/compendium/${this.id(ruleset)}`, undefined,
      { q: o.q, kind: o.kind, party: o.party, limit: o.limit ? String(o.limit) : undefined, lang: o.lang });
  }
  compendiumEntry(ruleset: string, entryId: string, o: { party?: string; lang?: string } = {}) {
    return this.call<any>('GET', `/compendium/${this.id(ruleset)}/entries/${this.id(entryId)}`, undefined, { party: o.party, lang: o.lang });
  }
  compendiumSharing(partyId: string, lang?: string) { return this.call<any>('GET', `/parties/${this.id(partyId)}/compendium-sharing`, undefined, { lang }); }
  setCompendiumSharing(partyId: string, enabled: boolean, lang?: string) {
    return this.call<any>('PUT', `/parties/${this.id(partyId)}/compendium-sharing`, { enabled }, { lang });
  }
  /** The master's choice of edition for the party (one of the box's `options`). */
  setPartyRuleset(partyId: string, ruleset: string, lang?: string) {
    return this.call<any>('PUT', `/parties/${this.id(partyId)}/compendium-sharing`, { ruleset }, { lang });
  }
  // ------------------------------------------------------------ books and rulesets (docs/ECOSYSTEM.md §7.13)
  /** The caller's books for a ruleset (an id or an AOTM slug) and its compatible ones: party creation's counts. */
  compendiumMine(ruleset: string, lang?: string) { return this.call<any>('GET', `/compendium/${this.id(ruleset)}/mine`, undefined, { lang }); }
  /** The library's view: every ruleset and, per work, the one it belongs to. */
  myRulesets(lang?: string) { return this.call<any>('GET', '/me/rulesets', undefined, { lang }); }
  edRulesetSuggestions(o: { lang?: string; includeDismissed?: boolean } = {}) {
    return this.call<any>('GET', '/editorial/ruleset-suggestions', undefined, { lang: o.lang, includeDismissed: o.includeDismissed ? 'true' : undefined });
  }
  edAcceptSuggestions(body: { items: any[]; via?: 'suggestion' | 'editor' | 'library' }) { return this.call<any>('POST', '/editorial/ruleset-suggestions/accept', body); }
  edDismissSuggestion(key: string, rulesetId: string, undo = false) { return this.call<any>('POST', '/editorial/ruleset-suggestions/dismiss', { key, rulesetId, undo }); }
  edWorkWikidata(workId: string, qid: string | null) { return this.call<any>('PUT', `/editorial/works/${this.id(workId)}/wikidata`, { qid }); }
  edRulesets(lang?: string) { return this.call<any[]>('GET', '/editorial/rulesets', undefined, { lang }); }
  edRuleset(id: string, lang?: string) { return this.call<any>('GET', `/editorial/rulesets/${this.id(id)}`, undefined, { lang }); }
  edPutRuleset(id: string, body: any, lang?: string) { return this.call<any>('PUT', `/editorial/rulesets/${this.id(id)}`, body, { lang }); }
  edDeleteRuleset(id: string) { return this.call<any>('DELETE', `/editorial/rulesets/${this.id(id)}`); }
  /** Editors (§7.18): the corrections of merged compendium entries; split, join or clear one pair. */
  edMerges() { return this.call<any>('GET', '/editorial/compendium-merges'); }
  /** Editors: what players see of a book reached through their master's sharing (gm-central §7.23). */
  edWorkAudience(workId: string, lang?: string) { return this.call<any>('GET', `/editorial/works/${this.id(workId)}/audience`, undefined, { lang }); }
  edPutWorkAudience(workId: string, body: { kinds?: Record<string, string | null>; sections?: { path: string[]; audience: string }[]; default?: string | null; reset?: boolean }, lang?: string) {
    return this.call<any>('PUT', `/editorial/works/${this.id(workId)}/audience`, body, { lang });
  }
  edPutMerge(body: { a: string; b: string; action: 'split' | 'join' | 'clear'; ruleset?: string }) { return this.call<any>('PUT', '/editorial/compendium-merges', body); }
  edWorkRuleset(workId: string, lang?: string) { return this.call<any>('GET', `/editorial/works/${this.id(workId)}/ruleset`, undefined, { lang }); }
  edPutWorkRuleset(workId: string, rulesetId: string | null, role?: 'core' | 'supplement') {
    return this.call<any>('PUT', `/editorial/works/${this.id(workId)}/ruleset`, { rulesetId, role: role || undefined });
  }
  // ------------------------------------------------------------ rulesets that don't exist yet (docs/ECOSYSTEM.md §7.14)
  /** One ruleset, for anyone signed in. */
  ruleset(id: string, lang?: string) { return this.call<any>('GET', `/rulesets/${this.id(id)}`, undefined, { lang }); }
  /** A new ruleset (gmc:<slug>); with `from`, the book it is made from is placed in it at once. */
  edCreateRuleset(body: any, lang?: string) { return this.call<any>('POST', '/editorial/rulesets', body, { lang }); }
  /** A new ruleset drafted from a book (its system when a suggestion names one). */
  edRulesetDraft(key: string, lang?: string) { return this.call<any>('GET', '/editorial/ruleset-draft', undefined, { key, lang }); }
  /** A missing-ruleset suggestion accepted: the ruleset and its books. */
  edCreateFromMissing(body: { system?: string; ruleset: any; items: any[] }) { return this.call<any>('POST', '/editorial/ruleset-suggestions/create', body); }
  edDismissSystem(key: string, undo = false) { return this.call<any>('POST', '/editorial/ruleset-suggestions/dismiss-system', { key, undo }); }
  edKnownSystems() { return this.call<any>('GET', '/editorial/known-systems'); }
  edPutKnownSystems(body: { systems?: any[]; classes?: any[]; reset?: boolean }) { return this.call<any>('PUT', '/editorial/known-systems', body); }
  /** "Suggest a ruleset" (a GM, for a book they own); and the outcomes. */
  proposeRuleset(body: { workId?: string; productId?: string; rulesetId?: string; new?: { name: string; wikidata?: string; note?: string; extends?: string; base?: boolean }; note?: string; displayName?: string }) {
    return this.call<any>('POST', '/me/ruleset-proposals', body);
  }
  myRulesetProposals(lang?: string) { return this.call<any>('GET', '/me/ruleset-proposals', undefined, { lang }); }
  rulesetProposalsSeen(ids?: string[]) { return this.call<any>('POST', '/me/ruleset-proposals/seen', { ids }); }
  edRulesetProposals(o: { lang?: string; includeDecided?: boolean } = {}) {
    return this.call<any>('GET', '/editorial/ruleset-proposals', undefined, { lang: o.lang, includeDecided: o.includeDecided ? 'true' : undefined });
  }
  edAcceptProposal(id: string, body: { rulesetId?: string; new?: any; role?: string; note?: string } = {}) { return this.call<any>('POST', `/editorial/ruleset-proposals/${this.id(id)}/accept`, body); }
  edDeclineProposal(id: string, note: string) { return this.call<any>('POST', `/editorial/ruleset-proposals/${this.id(id)}/decline`, { note }); }
  // ------------------------------------------------------------ paper books (§7.19)
  paperShelf(lang?: string) { return this.call<PaperShelf>('GET', '/me/paper', undefined, { lang }); }
  paperBook(workId: string, lang?: string) { return this.call<PaperBook>('GET', `/me/paper/${this.id(workId)}`, undefined, { lang }); }
  /** "I have it on paper" (again: only `notify` changes: tell me when it is indexed). */
  declarePaper(workId: string, notify?: boolean, lang?: string) {
    return this.call<PaperBook>('PUT', `/me/paper/${this.id(workId)}`, notify === undefined ? {} : { notify }, { lang });
  }
  undeclarePaper(workId: string) { return this.call<void>('DELETE', `/me/paper/${this.id(workId)}`); }
  /** New questions (an attempt), or the open ones again. */
  paperChallenge(workId: string, lang?: string) { return this.call<PaperChallenge>('POST', `/me/paper/${this.id(workId)}/challenge`, undefined, { lang }); }
  paperOpenChallenge(workId: string, lang?: string) { return this.call<PaperChallenge>('GET', `/me/paper/${this.id(workId)}/challenge`, undefined, { lang }); }
  paperAnswer(workId: string, challengeId: string, answers: { n: number; answer: string }[], lang?: string) {
    return this.call<PaperResult>('POST', `/me/paper/${this.id(workId)}/challenge/${this.id(challengeId)}`, { answers }, { lang });
  }
  edPaper(workId: string, pool = false) { return this.call<PaperEditorial>('GET', `/editorial/works/${this.id(workId)}/paper`, undefined, pool ? { pool: 'true' } : undefined); }
  edPaperRevoke(workId: string, holder: string, reason: string) { return this.call<any>('POST', `/editorial/works/${this.id(workId)}/paper/revoke`, { holder, reason }); }
  edPaperReinstate(workId: string, holder: string, reason = '') { return this.call<any>('POST', `/editorial/works/${this.id(workId)}/paper/reinstate`, { holder, reason }); }
  /** Passages from the caller's own scope; `productId` narrows it to that book's dataset. `lang`: the language the books are named in. */
  lore(query: string, o: { productId?: string; workId?: string; packs?: string[]; k?: number; adventureId?: string; allRulesets?: boolean; lang?: string } = {}) {
    return this.call<Passage[]>('POST', '/lore/search', { query, k: o.k ?? 5, productId: o.productId, workId: o.workId, packs: o.packs,
      adventureId: o.adventureId, allRulesets: o.allRulesets || undefined }, { lang: o.lang });
  }
}
