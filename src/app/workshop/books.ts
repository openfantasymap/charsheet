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
import { AdventureRecord, Book, CatalogueProduct, GmcError, Rights } from './gm-central';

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

export interface BookSource { id: string; productId: string; title: string; url?: string; use: 'derived' | 'reference' }

/** The adventure's books: the ones it cites (`reference`) and the ones it is written from (`derived`). */
export function bookSources(rec: Pick<AdventureRecord, 'sources'> | undefined): BookSource[] {
  return (rec?.sources || [])
    .filter((s: any) => s && s.licence === 'commercial' && s.productId)
    .map((s: any) => ({ id: s.id, productId: s.productId, title: s.title || s.productId, url: s.url, use: s.use === 'reference' ? 'reference' : 'derived' }));
}

export interface Citable { productId: string; title: string; owned: boolean; storeUrl?: string | null }

/**
 * The books that may be cited in the adventure: the GM's own and the platform's catalogue (titles
 * only), not sources yet, matching `query` (title or id). Owned first.
 */
export function addableBooks(books: Book[], rec: Pick<AdventureRecord, 'sources'> | undefined, query = '', catalogue: CatalogueProduct[] = []): Citable[] {
  const have = new Set(bookSources(rec).map((s) => s.productId));
  const q = query.trim().toLowerCase();
  const by = new Map<string, Citable>();
  for (const b of books) if (b.owned && b.active !== false) by.set(b.productId, { productId: b.productId, title: b.title || b.productId, owned: true, storeUrl: b.storeUrl });
  for (const c of catalogue) if (!by.has(c.productId)) by.set(c.productId, { productId: c.productId, title: c.title || c.productId, owned: !!c.owned, storeUrl: c.storeUrl });
  return [...by.values()]
    .filter((b) => !have.has(b.productId))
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
