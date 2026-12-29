/**
 * DriveThruRPG's public catalogue as the editors' area uses it (gm-central §7.22,
 * companion/dtrpg_catalog.py): search by title, make a work from a product no user owns yet, add a
 * product as a listing of a work, a work's listings as the catalogue sees them; and the "own it on"
 * line every locked book carries (its formats).
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node. gm-central keeps only metadata
 * (titles, publisher, formats, dates, flags): never a price, the publisher's description or the
 * cover (gm-central §7.23, the user's rule: "no prices, no covers").
 */
import type { GmCentral, WorkDetail } from './gm-central';

export interface DtrpgOption { name: string; kind: string; print: boolean }
export interface DtrpgProduct {
  id: number; productId: string; title: string; url: string; publisher?: string | null; publisherId?: number | null;
  authors?: string[]; formats: string[]; options: DtrpgOption[];
  isPwyw?: boolean; isBundle?: boolean; isCommunityContent?: boolean; isAi?: boolean;
  dateAvailable?: string | null; dateCreated?: string | null; lines?: string[]; tags?: string[]; pages?: number | null;
  kindHint?: 'core' | 'adventure' | 'setting' | 'supplement' | null;
  fetchedAt?: string | null; stale?: boolean; listedIn?: { productId: string; workId: string; title: string } | null; registered?: boolean;
  number?: number | null;
}
export interface DtrpgSearch { query: string; page: number; next: number | null; state: 'ok' | 'stale'; fetchedAt?: string | null; products: DtrpgProduct[] }
/** The "own it on DriveThruRPG" line of a listing (`missingWorks[].listings[].offer`): its page and formats, no price. */
export interface StoreOffer {
  store: string; url?: string | null; title?: string | null;
  digital?: { formats: string[] } | null; print?: { formats: string[] } | null;
  formats: string[]; fetchedAt?: string | null; stale?: boolean;
}
export interface DtrpgWorkListings { workId: string; enabled: boolean; listings: { productId: string; product: DtrpgProduct | null; offer: StoreOffer | null }[] }
export interface DtrpgWorkResult { work: WorkDetail; product: DtrpgProduct; already?: boolean; movedFrom?: string | null }

// ------------------------------------------------------------------ calls
const id = (s: string) => encodeURIComponent(s);
export const dtrpg = {
  status: (g: GmCentral) => g.call<any>('GET', '/editorial/dtrpg/status'),
  search: (g: GmCentral, q: string, page = 1) => g.call<DtrpgSearch>('GET', '/editorial/dtrpg/search', undefined, { q, page: String(page) }),
  product: (g: GmCentral, productId: string) => g.call<DtrpgProduct>('GET', `/editorial/dtrpg/products/${id(productId)}`),
  newWork: (g: GmCentral, productId: string, body: { title?: { en?: string; it?: string }; kind?: string; publisher?: string | null }) =>
    g.call<DtrpgWorkResult>('POST', `/editorial/dtrpg/products/${id(productId)}/work`, body),
  attach: (g: GmCentral, productId: string, workId: string, move = false) =>
    g.call<DtrpgWorkResult>('PUT', `/editorial/dtrpg/products/${id(productId)}/work`, { workId, move }),
  work: (g: GmCentral, workId: string) => g.call<DtrpgWorkListings>('GET', `/editorial/dtrpg/works/${id(workId)}`),
};

// ------------------------------------------------------------------ words
/**
 * The format chips of a product: PDF, ePub, ZIP, Print, Cards… (each once, digital first). The
 * words that are not a file type go through `tr` (`dtr.fmt.<kind>`) when it is given.
 */
export function formatChips(p: { formats?: string[]; options?: DtrpgOption[] }, tr?: (key: string) => string): string[] {
  const label: Record<string, string> = { pdf: 'PDF', epub: 'ePub', zip: 'ZIP', audio: 'Audio', video: 'Video', digital: 'Digital', print: 'Print', cards: 'Cards', other: 'Other' };
  if (tr) for (const k of ['audio', 'video', 'digital', 'print', 'cards', 'other']) label[k] = tr(`dtr.fmt.${k}`);
  const kinds = p.formats?.length ? p.formats : [...new Set((p.options || []).map((o) => o.kind))];
  const order = ['pdf', 'epub', 'zip', 'audio', 'video', 'digital', 'other', 'print', 'cards'];
  return [...kinds].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((k) => label[k] || k);
}

/** Whether a product has a printed format (a book or cards). */
export function hasPrint(p: { options?: DtrpgOption[] }): boolean {
  return (p.options || []).some((o) => o.print);
}

/**
 * The flags worth saying out loud in a search result, as string keys (`dtr.flag.<name>`). Nothing
 * about a price (no "free", "on sale", "pay what you want": gm-central §7.23).
 */
export function flags(p: DtrpgProduct): string[] {
  const out: string[] = [];
  if (p.isBundle) out.push('bundle');
  if (p.isCommunityContent) out.push('community');
  if (p.isAi) out.push('ai');
  return out;
}

/** The kind a new work starts with: the catalogue's hint, else core. */
export function startKind(p: DtrpgProduct, kinds: string[]): string {
  const k = p.kindHint || 'core';
  return kinds.includes(k) ? k : (kinds[0] || 'core');
}

/**
 * What the editor may do with a result. `listed`: it is already a listing (of this work, in attach
 * mode, or another one); `attach`: add it to the work being edited; `choose`: make a work or add it
 * to one.
 */
export function actionFor(p: DtrpgProduct, workId = ''): 'listedHere' | 'listedElsewhere' | 'attach' | 'choose' {
  if (p.listedIn) return workId && p.listedIn.workId === workId ? 'listedHere' : 'listedElsewhere';
  return workId ? 'attach' : 'choose';
}

/**
 * What an editor typed in the search box: a product page URL or `drivethrurpg:<n>` opens that
 * product; anything else is title words.
 */
export function searchInput(s: string): { productId: string } | { q: string } | null {
  const t = String(s || '').trim();
  const m = t.match(/^(?:drivethrurpg:)?(\d{1,12})$/) || t.match(/^https:\/\/(?:www\.)?drivethrurpg\.com\/(?:[a-z]{2}\/)?product\/(\d{1,12})(?:[-/?#]|$)/i);
  if (m) return { productId: `drivethrurpg:${m[1]}` };
  return t.length >= 2 ? { q: t.slice(0, 100) } : null;
}

/**
 * The "own it on DriveThruRPG" line in the app's language: the formats it is sold in ("PDF ·
 * Softcover, B&W Book"); never a price (gm-central §7.23). '' without an offer (the link alone).
 */
export function offerText(o: StoreOffer | null | undefined, tr: (key: string, p?: Record<string, unknown>) => string): string {
  if (!o) return '';
  const names = [...(o.digital?.formats || []), ...(o.print?.formats || [])].filter(Boolean);
  const list = [...new Set(names)].join(' · ');
  return list ? tr('dtr.formatsLine', { formats: list }) : '';
}
