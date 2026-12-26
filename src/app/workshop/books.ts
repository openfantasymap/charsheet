/**
 * The logic of "your books" for the library page and the workshop's Sources panel: which state a
 * book's dataset link is in, which gm-central refusal a GM is looking at, what a repository name
 * typed by hand means, and which books may still be added to an adventure.
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { AdventureRecord, Book, BookDataset, GmcError } from './gm-central';

export type BookState = 'none' | 'active' | 'inactive' | 'refused';

/** A book's index state: not indexed, in use, kept but unused (no longer owned), or refused. */
export function bookState(b: { dataset?: BookDataset | null }): BookState {
  return b.dataset ? b.dataset.state : 'none';
}

/** gm-central's refusal codes for a dataset repository, in the order a GM can act on them. */
export const REFUSALS = ['bad_repo', 'not_installed', 'not_private', 'no_manifest', 'no_packs', 'unknown_packs', 'no_github_app', 'github', 'not_owned'] as const;
export type Refusal = (typeof REFUSALS)[number];

/** The refusal code in a failed call (or a link's `reason`), or '' when it is something else. */
export function refusalOf(e: unknown): Refusal | '' {
  let code = '';
  if (e instanceof GmcError) code = String(e.detail?.error || '');
  else if (typeof e === 'string') code = e;
  if (e instanceof GmcError && e.status === 403 && Array.isArray(e.detail?.missing)) code = 'not_owned';
  return (REFUSALS as readonly string[]).includes(code) ? (code as Refusal) : '';
}

/**
 * What the GM typed as a repository: `owner/name`, a github.com URL, or `github:owner/name`.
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

/** The adventure's tier in the words of the badge: private (yours), on purchase (needs the book), public. */
export function tierBadge(tier: string | undefined): 'private' | 'onPurchase' | 'public' {
  return tier === 'entitled' ? 'onPurchase' : tier === 'public' ? 'public' : 'private';
}

/** The adventure's commercial sources (the purchased books it is drawn from). */
export function bookSources(rec: Pick<AdventureRecord, 'sources'> | undefined): { id: string; productId: string; title: string; packId?: string; dataset?: string }[] {
  return (rec?.sources || [])
    .filter((s: any) => s && s.licence === 'commercial' && s.productId)
    .map((s: any) => ({ id: s.id, productId: s.productId, title: s.title || s.productId, packId: s.packId, dataset: s.dataset }));
}

/** The GM's owned books not yet sources of the adventure, matching `query` (title or id). */
export function addableBooks(books: Book[], rec: Pick<AdventureRecord, 'sources'> | undefined, query = ''): Book[] {
  const have = new Set(bookSources(rec).map((s) => s.productId));
  const q = query.trim().toLowerCase();
  return books
    .filter((b) => b.owned && !have.has(b.productId))
    .filter((b) => !q || `${b.title || ''} ${b.productId}`.toLowerCase().includes(q))
    .sort((a, b) => (a.title || a.productId).localeCompare(b.title || b.productId));
}

/** The books the viewer's Source field offers (`{advgraph: "books"}`): those the GM holds now. */
export function viewerBooks(books: Book[]): { productId: string; title: string }[] {
  return books.filter((b) => b.owned).map((b) => ({ productId: b.productId, title: b.title || b.productId }));
}

/** The words searched when a node's source is looked up: the section, else the node's name. */
export function lookupQuery(m: { query?: string; section?: string; name?: string }): string {
  return String(m.query || m.section || m.name || '').trim().slice(0, 300);
}
