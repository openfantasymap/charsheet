/**
 * Collections of adventures (gm-central §7.20): one book, several adventures. Plain logic for the
 * pages (no Angular), so it runs in Node's tests: which adventures a collection card holds, the
 * editor's rows made from a book's index, the body that makes them, a party's progress in words.
 */
import { AdventureItem, Collection, CollectionDraft, CollectionKind, CollectionMember, GmcError, GroupRow, PartyCollection } from './gm-central';

export const KINDS: CollectionKind[] = ['anthology', 'campaign', 'series'];

/** True when gm-central has collections off (or is an older one without them): the pages hide them. */
export function collectionsOff(e: unknown): boolean {
  if (!(e instanceof GmcError)) return false;
  if (e.status === 404 && (e.detail?.error === 'feature_off' || e.detail?.detail === 'Not Found' || e.body?.detail === 'Not Found')) return true;
  return e.status === 405;
}

/**
 * The Adventures page: each collection is one card holding its adventures, so an adventure in a
 * collection the caller sees is not listed again on its own. Members of no visible collection,
 * and every adventure when there is no collection, stay in `loose`.
 */
export function splitByCollection<T extends { id: string }>(adventures: T[], collections: Collection[]): { loose: T[]; inside: Set<string> } {
  const inside = new Set<string>();
  for (const c of collections) for (const m of c.adventures || []) inside.add(m.id);
  return { loose: adventures.filter((a) => !inside.has(a.id)), inside };
}

/** A book's collections (the Library): by work id, and by any listing a collection names. */
export function collectionsOfBook(collections: Collection[], book: { workId?: string | null; productId?: string; listings?: { productId: string }[] }): Collection[] {
  const keys = new Set<string>([book.workId || '', book.productId || '', ...(book.listings || []).map((l) => l.productId)].filter(Boolean));
  return collections.filter((c) => (c.works || []).some((w) => (w.workId && keys.has(w.workId)) || (w.productId && keys.has(w.productId))));
}

/** One editable row of "Adventures in this book". */
export interface EditRow {
  include: boolean;
  title: string;
  titleIt: string;
  page: string;
  pageLabel: string;
  section: string;
  /** A platform adventure of the book already made: joins the group as it is. */
  existing?: string;
  existingTitle?: string;
  /** Where the row came from: the index (heading, entity), a platform adventure, the editor, or a registered source (a store's product line). */
  from: string;
  /** A row from another book (a mission sold on its own): its adventure is derived from that book. */
  workId?: string;
  productId?: string;
}

export function blankRow(): EditRow {
  return { include: true, title: '', titleIt: '', page: '', pageLabel: '', section: '', from: 'hand' };
}

/**
 * The rows the editor starts from: what the index proposes (each one included), then the book's
 * platform adventures no proposal matched and no collection holds yet (not included: the editor
 * ticks those that belong).
 */
export function draftRows(d: CollectionDraft): EditRow[] {
  const byId = new Map(d.existing.map((e) => [e.id, e]));
  const rows: EditRow[] = d.proposals.map((p) => ({
    include: true, title: p.title, titleIt: '', page: p.page != null ? String(p.page) : '', pageLabel: p.pageLabel || '',
    section: p.section || '', existing: p.existing, existingTitle: p.existing ? byId.get(p.existing)?.title : undefined, from: p.from,
    ...(p.workId ? { workId: p.workId } : {}), ...(p.productId ? { productId: p.productId } : {}),
  }));
  const used = new Set(rows.map((r) => r.existing).filter(Boolean));
  for (const e of d.existing) {
    if (used.has(e.id) || (e.collections || []).length) continue;
    rows.push({ include: false, title: e.title, titleIt: '', page: e.page != null ? String(e.page) : '', pageLabel: '', section: e.section || '', existing: e.id, existingTitle: e.title, from: 'existing' });
  }
  return rows;
}

/** The problems that keep the rows from being made, as i18n keys with their row number (1-based). */
export function rowProblems(rows: EditRow[]): { key: string; row?: number }[] {
  const out: { key: string; row?: number }[] = [];
  const chosen = rows.filter((r) => r.include);
  if (!chosen.length) out.push({ key: 'col.err.noRows' });
  rows.forEach((r, i) => {
    if (!r.include) return;
    if (!r.existing && !r.title.trim()) out.push({ key: 'col.err.noTitle', row: i + 1 });
    if (r.page.trim() && !/^\d{1,5}$/.test(r.page.trim())) out.push({ key: 'col.err.page', row: i + 1 });
  });
  return out;
}

/** The rows as gm-central's body: an existing adventure by id, a new one with its title and place in the book. */
export function groupBody(rows: EditRow[], o: { key: string; title: string; titleIt?: string; kind: CollectionKind; lang: string; dryRun?: boolean }) {
  const adventures: GroupRow[] = rows.filter((r) => r.include).map((r) => {
    const place: GroupRow = {};
    if (r.page.trim()) place.page = Number(r.page.trim());
    if (r.pageLabel.trim()) place.pageLabel = r.pageLabel.trim();
    if (r.section.trim()) place.section = r.section.trim();
    if (r.existing) return { adventureId: r.existing, ...place };
    const titles: Record<string, string> = {};
    if (r.titleIt.trim()) titles['it'] = r.titleIt.trim();
    const book = r.workId ? { workId: r.workId } : r.productId ? { productId: r.productId } : {};
    return { title: r.title.trim(), ...(Object.keys(titles).length ? { titles } : {}), ...place, ...book };
  });
  const titles: Record<string, string> = {};
  if (o.titleIt?.trim()) titles['it'] = o.titleIt.trim();
  return {
    ...(o.key.startsWith('work:') ? { workId: o.key } : { productId: o.key }),
    title: o.title.trim() || undefined, ...(Object.keys(titles).length ? { titles } : {}),
    kind: o.kind, lang: o.lang, adventures, ...(o.dryRun ? { dryRun: true } : {}),
  };
}

/** How many new adventures the rows make, and how many already made join. */
export function counts(rows: EditRow[]): { made: number; joined: number } {
  const chosen = rows.filter((r) => r.include);
  return { made: chosen.filter((r) => !r.existing).length, joined: chosen.filter((r) => !!r.existing).length };
}

/** Moves a row up (-1) or down (+1); the order is the book's (and a campaign's order of play). */
export function move<T>(rows: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (j < 0 || j >= rows.length) return rows;
  const out = rows.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** "p. 12 · Missions > The Wax Seal" (what is known of where an adventure is in the book). */
export function placeOf(m: { page?: number | null; pageLabel?: string | null; section?: string | null; title?: string }, pageWord: string): string {
  const bits: string[] = [];
  const page = m.pageLabel || (m.page != null ? String(m.page) : '');
  if (page) bits.push(`${pageWord} ${page}`);
  // a section that only says the title again ("Missions > The Wax Seal") adds nothing to a list
  const last = (m.section || '').split('>').pop()!.trim().toLowerCase();
  if (m.section && !(m.title && last === m.title.trim().toLowerCase())) bits.push(m.section);
  return bits.join(' · ');
}

/** A party's progress in numbers, and what the master is told next. */
export function progressOf(pc: PartyCollection): { played: number; total: number; current: CollectionMember | null; next: CollectionMember | null } {
  const ms = pc.missions || [];
  return {
    played: ms.filter((m) => m.status === 'played').length,
    total: ms.length,
    current: ms.find((m) => m.status === 'current') || null,
    next: (pc.next && ms.find((m) => m.id === pc.next!.id)) || null,
  };
}

/** The actions a mission row offers the master: play it now, mark it played (or not). */
export function missionActions(m: CollectionMember): { play: boolean; markPlayed: boolean; unmark: boolean } {
  return {
    play: m.access === 'open' && m.status !== 'current',
    markPlayed: m.status !== 'played',
    unmark: m.status === 'played',
  };
}

/** The GM's adventures they may put in a collection of their own (any they may open), theirs first. */
export function pickable(list: AdventureItem[]): AdventureItem[] {
  return list.slice().sort((a, b) => Number(b.access === 'own') - Number(a.access === 'own') || a.title.localeCompare(b.title));
}
