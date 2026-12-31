/**
 * The logic of books for the library page, the workshop's Sources panel and the editors' area:
 * a book's index state as a GM sees it, gm-central's refusals, product ids and repositories typed
 * by hand, the badge an adventure wears, and which books may still be cited.
 *
 * The model (gm-central's companion/books.py): the platform's editors index each book once and make
 * the platform's adventures from it; GMs who own a book get its passages and its platform
 * adventures; anyone may cite any book (a reference), and sees its passages only if they own it.
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { AdventureRecord, Book, CatalogueProduct, GmcError, MissingWork, Rights, WorkListing } from './gm-central';

export type BookState = 'indexed' | 'not_indexed' | 'unavailable';

/** A book's index as the GM sees it: indexed by the platform, not yet, or not available now. */
export function bookState(b: { index?: { state?: string } | null }): BookState {
  const s = b.index?.state;
  return s === 'indexed' || s === 'unavailable' ? s : 'not_indexed';
}

/** gm-central's refusal codes, in the order someone can act on them. */
export const REFUSALS = ['bad_repo', 'bad_product', 'not_installed', 'not_private', 'no_manifest', 'no_packs', 'unknown_packs', 'no_github_app', 'github', 'not_owned', 'not_editor', 'inactive', 'bad_reason', 'bad_rule'] as const;
export type Refusal = (typeof REFUSALS)[number];

/** The refusal code in a failed call (or an index's `reason`), or '' when it is something else. */
export function refusalOf(e: unknown): Refusal | '' {
  let code = '';
  if (e instanceof GmcError) {
    code = String(e.detail?.error || '');
    if (e.status === 403 && code === 'forbidden' && /editor/i.test(String(e.detail?.detail || ''))) code = 'not_editor';
    else if (e.status === 403 && Array.isArray(e.detail?.missing) && e.detail.missing.length) code = 'not_owned';
  } else if (typeof e === 'string') code = e;
  return (REFUSALS as readonly string[]).includes(code) ? (code as Refusal) : '';
}

/** gm-central's 409 for a party whose live table was never started (code `no_live_table`). */
export function noLiveTable(e: any): boolean {
  const d = e instanceof GmcError ? e.detail : e?.error?.detail;
  return e?.status === 409 && (d?.code === 'no_live_table' || /not on Tabula/.test(String(d?.detail || e?.message || '')));
}

/** True when gm-central said the caller is not one of the platform's editors. */
export function isNotEditor(e: unknown): boolean {
  return e instanceof GmcError && e.status === 403 && refusalOf(e) === 'not_editor';
}

/**
 * What an editor typed as a repository: `owner/name`, a github.com URL, or `github:owner/name`.
 * Returns `owner/name`, or '' when it is not one (gm-central checks it again).
 */
export function parseRepo(input: string): string {
  let s = String(input || '').trim();
  s = s.replace(/^git@github\.com:/i, '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/^github:/i, '');
  s = s.replace(/\.git$/i, '').replace(/\/+$/, '').split(/[?#]/)[0];
  const parts = s.split('/');
  if (parts.length > 2 && parts[2] === 'tree') s = parts.slice(0, 2).join('/');
  return /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(s) && !s.includes('..') ? s : '';
}

/**
 * A product id typed or pasted by hand: `drivethrurpg:123`, `itchio:123`, or a DriveThruRPG product
 * page (`https://www.drivethrurpg.com/product/123/...`, `.../en/product/123-name`). Returns the
 * namespaced id, or '' when it is not one.
 */
export function parseProductId(input: string): string {
  const s = String(input || '').trim();
  const ns = s.match(/^(drivethrurpg|itchio):([A-Za-z0-9._-]{1,64})$/i);
  if (ns) return `${ns[1].toLowerCase()}:${ns[2]}`;
  const dt = s.match(/^https?:\/\/(?:www\.)?drivethrurpg\.com\/(?:[a-z]{2}\/)?product\/(\d{1,12})(?:[-/?#]|$)/i);
  if (dt) return `drivethrurpg:${dt[1]}`;
  return '';
}

/** The badge an adventure wears, from gm-central's `rights` (or its tier, for an older answer). */
export type Badge = 'private' | 'public' | 'platform' | 'copy' | 'onPurchase';
export function tierBadge(rec: { rights?: Rights; tier?: string } | string | undefined): Badge {
  const r = typeof rec === 'string' ? undefined : rec?.rights;
  const tier = typeof rec === 'string' ? rec : rec?.tier;
  if (r === 'platform') return 'platform';
  if (r === 'copy') return 'copy';
  if (r === 'public' || (!r && tier === 'public')) return 'public';
  if (r === 'entitled' || (!r && tier === 'entitled')) return 'onPurchase';
  return 'private';
}

export interface BookSource { id: string; productId: string; workId?: string; title: string; url?: string; use: 'derived' | 'reference' }

/** The adventure's books: the ones it cites (`reference`) and the ones it is written from (`derived`). */
export function bookSources(rec: Pick<AdventureRecord, 'sources'> | undefined): BookSource[] {
  return (rec?.sources || [])
    .filter((s: any) => s && s.licence === 'commercial' && s.productId)
    .map((s: any) => ({ id: s.id, productId: s.productId, ...(s.workId ? { workId: s.workId } : {}), title: s.title || s.productId, url: s.url, use: s.use === 'reference' ? 'reference' : 'derived' }));
}

export interface Citable { productId: string; workId?: string | null; title: string; owned: boolean; storeUrl?: string | null }

/**
 * The books that may be cited in the adventure: the GM's own and the platform's catalogue (titles
 * only), not sources yet, matching `query` (title or id). Owned first.
 */
export function addableBooks(books: Book[], rec: Pick<AdventureRecord, 'sources'> | undefined, query = '', catalogue: CatalogueProduct[] = []): Citable[] {
  const have = new Set(bookSources(rec).map((s) => s.productId));
  const q = query.trim().toLowerCase();
  const haveWorks = new Set((rec?.sources || []).map((s: any) => s?.workId).filter(Boolean));
  const by = new Map<string, Citable>();
  for (const b of books) if (b.owned && b.active !== false) by.set(b.workId || b.productId, { productId: b.productId, workId: b.workId, title: b.title || b.productId, owned: true, storeUrl: b.storeUrl });
  for (const c of catalogue) { const k = c.workId || c.productId; if (!by.has(k)) by.set(k, { productId: c.productId, workId: c.workId, title: c.title || c.productId, owned: !!c.owned, storeUrl: c.storeUrl }); }
  return [...by.values()]
    .filter((b) => !have.has(b.productId) && !(b.workId && haveWorks.has(b.workId)))
    .filter((b) => !q || `${b.title} ${b.productId}`.toLowerCase().includes(q))
    .sort((a, b) => Number(b.owned) - Number(a.owned) || a.title.localeCompare(b.title));
}

/** The books the viewer's Source field offers (`{advgraph: "books"}`): those the GM holds now (not hidden). */
export function viewerBooks(books: Book[]): { productId: string; title: string }[] {
  return books.filter((b) => b.owned && b.active !== false).map((b) => ({ productId: b.productId, title: b.title || b.productId }));
}

/** The words searched when a node's source is looked up: the section, else the node's name. */
export function lookupQuery(m: { query?: string; section?: string; name?: string }): string {
  return String(m.query || m.section || m.name || '').trim().slice(0, 300);
}

/** The stores gm-central names (its companion/stores.py), by key and by host. */
export const STORE_NAMES: Record<string, string> = {
  drivethrurpg: 'DriveThruRPG', dmsguild: 'DMs Guild', storytellersvault: 'Storytellers Vault', wargamevault: 'Wargame Vault',
  pathfinderinfinite: 'Pathfinder Infinite', drivethrucards: 'DriveThruCards', drivethrufiction: 'DriveThruFiction', itchio: 'itch.io',
};

/** The name of the store a product page is on, from gm-central's `store` or the page's host. */
export function storeName(store?: string | null, url?: string | null): string {
  if (store && STORE_NAMES[store]) return STORE_NAMES[store];
  let host = '';
  try { host = new URL(String(url || '')).hostname.toLowerCase(); } catch { return ''; }
  if (host === 'itch.io' || host.endsWith('.itch.io')) return 'itch.io';
  const key = host.replace(/^www\./, '').replace(/\.com$/, '');
  return STORE_NAMES[key] || '';
}

/** A product's store page when gm-central gave none: DriveThruRPG's from its id (plain, no affiliate). */
export function storeUrl(productId: string, given?: string | null): string {
  if (given && /^https:\/\//.test(given)) return given;
  const m = String(productId || '').match(/^drivethrurpg:(\d+)$/);
  return m ? `https://www.drivethrurpg.com/product/${m[1]}` : '';
}

/** What the library lists: the GM's books, the hidden ones (not books: the platform's editors' call) only on demand. */
export function listedBooks<T extends { active?: boolean }>(books: T[], showHidden: boolean): T[] {
  return books.filter((b) => showHidden || b.active !== false);
}

/** The editors' catalogue filters: active / inactive, store, classification. */
export function filterProducts<T extends { active?: boolean; platform: string; classification?: string | null }>(
  rows: T[], f: { state?: '' | 'active' | 'inactive'; store?: string; classification?: string },
): T[] {
  return rows.filter((r) => (!f.state || (f.state === 'active') === (r.active !== false))
    && (!f.store || r.platform === f.store)
    && (!f.classification || (r.classification || '') === f.classification));
}

/** "DriveThruRPG and itch.io" / "DriveThruRPG o itch.io": a list of store names in words. */
export function joinWords(names: string[], word: string): string {
  const u = [...new Set(names.filter(Boolean))];
  return u.length <= 1 ? (u[0] || '') : `${u.slice(0, -1).join(', ')} ${word} ${u[u.length - 1]}`;
}

/** The stores a GM owns a work on (its owned, shown listings), by name. */
export function ownedOn(listings: WorkListing[] | undefined): string[] {
  return [...new Set((listings || []).filter((l) => l.owned !== false && l.active !== false).map((l) => storeName(l.store, l.url)).filter(Boolean))];
}

/** Where a missing work can be had: each listing's store and page ("Own it on X or on Y"). */
export function buyLinks(works: MissingWork[] | undefined): { store: string; url: string }[] {
  const out: { store: string; url: string }[] = [];
  for (const w of works || []) for (const l of w.listings || []) {
    const name = storeName(l.store, l.url);
    if (l.url && name && !out.some((o) => o.url === l.url)) out.push({ store: name, url: l.url });
  }
  return out;
}

/**
 * The library as a tree: one entry per work; an expansion sits under its core book when the GM
 * owns the core (otherwise it stands alone and says the core is missing), and a quickstart under
 * the core book that includes it, when the GM owns both. Display only.
 */
export function libraryTree<T extends { workId?: string | null; productId: string; requires?: { workId: string; owned: boolean }[]; includedIn?: { workId: string; owned: boolean }[] }>(books: T[]): { book: T; children: T[] }[] {
  const byWork = new Map(books.filter((b) => b.workId).map((b) => [b.workId as string, b]));
  const parentOf = (b: T) => [...(b.requires || []), ...(b.includedIn || [])].map((r) => r.workId).find((w) => w !== b.workId && byWork.has(w));
  const top = books.filter((b) => !parentOf(b));
  return top.map((b) => ({ book: b, children: books.filter((c) => b.workId && parentOf(c) === b.workId) }));
}
