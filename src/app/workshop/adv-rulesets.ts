/**
 * Adventures and rulesets (gm-central's docs/ECOSYSTEM.md §7.15): an adventure names the rulesets
 * it is written for (the first is the main one); that narrows what the workshop *offers* (books,
 * lookups, AI help) and never refuses anything. "More than one ruleset" (`multiRuleset`) opts out.
 * An adventure with no ruleset is for any ruleset: nothing is narrowed.
 *
 * gm-central decides what belongs (compatible rulesets, a book's ruleset); this file only turns
 * its answers into what the pages show. Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { AdventurePreset, BookScope, CatalogueProduct, Ruled, RulesetInfo, SourceRef } from './gm-central';

/** The filter's and the picker's value for "No ruleset (system-neutral)". */
export const NO_RULESET = 'none';

/**
 * A ruleset in words: its title ("D&D 5e, 2024 rules (SRD 5.2)"). The edition mark ("5e 2014
 * edition") is for books of a compatible ruleset, where the difference is the point; a title
 * already says which edition it is.
 */
export function rulesetName(i: { title?: string | null; edition?: string | null; id?: string } | null | undefined): string {
  return i ? i.title || i.id || '' : '';
}

/** The adventure's own rulesets (the main one first), without the compatible ones. */
export function ownRulesets(rec: Ruled | null | undefined): RulesetInfo[] {
  const info = (rec?.rulesetInfo || []).filter((i) => !i.compatible && !i.family);
  if (info.length || !(rec?.rulesets || []).length) return info;
  return (rec!.rulesets || []).map((id, n) => ({ id, title: id, main: n === 0 })); // an answer without titles
}

/** The rulesets whose books the adventure's rulesets may also use (marked with their edition). */
export function compatibleRulesets(rec: Ruled | null | undefined): RulesetInfo[] {
  return (rec?.rulesetInfo || []).filter((i) => !!i.compatible);
}

/** Its family (gm-central §7.18): the bases its rulesets extend and the games extending them. */
export function familyRulesets(rec: Ruled | null | undefined): RulesetInfo[] {
  return (rec?.rulesetInfo || []).filter((i) => !!i.family);
}

export const hasRuleset = (rec: Ruled | null | undefined): boolean => (rec?.rulesets || []).length > 0;
/** The workshop narrows what it offers: the adventure has a ruleset and does not mix them. */
export const isNarrowed = (rec: Ruled | null | undefined): boolean => hasRuleset(rec) && !rec?.multiRuleset;

/** "A, B and C" / "A, B e C". */
export function listWords(names: string[], and: string): string {
  const u = names.filter(Boolean);
  return u.length <= 1 ? (u[0] || '') : `${u.slice(0, -1).join(', ')} ${and} ${u[u.length - 1]}`;
}

/**
 * Which rulesets a lookup or AI help reads for this adventure, as a string key and its params:
 * `any` (no ruleset: everything), `all` (more than one ruleset: everything), `own`, or
 * `compatible` (its rulesets and, marked, the compatible ones).
 */
export function searchScope(rec: Ruled | null | undefined, and: string, every = false): { key: 'any' | 'all' | 'own' | 'compatible' | 'every'; rulesets: string; compatible: string } {
  const own = listWords(ownRulesets(rec).map(rulesetName), and);
  const comp = listWords([...compatibleRulesets(rec).map((c) => c.edition || c.title), ...familyRulesets(rec).map((c) => c.title)], and);
  if (!hasRuleset(rec)) return { key: 'any', rulesets: '', compatible: '' };
  if (rec?.multiRuleset) return { key: 'all', rulesets: own, compatible: comp };
  if (every) return { key: 'every', rulesets: own, compatible: comp };
  return { key: comp ? 'compatible' : 'own', rulesets: own, compatible: comp };
}

export type BookMark = 'own' | 'compatible' | 'unassigned' | 'other' | '';
/**
 * How a book offered for an adventure relates to its rulesets (gm-central's marks). A book with no
 * ruleset is "not assigned" whether or not the list is narrowed, so it never stands unexplained.
 */
export function bookMark(b: { otherRuleset?: boolean | null; compatible?: boolean | null; unassigned?: boolean | null; ruleset?: string | null; family?: string | null }): BookMark {
  if (b.otherRuleset) return 'other';
  if (b.compatible || b.family) return 'compatible';
  return b.unassigned || !b.ruleset ? 'unassigned' : 'own';
}

/** The adventure's sources that are books from another ruleset (the checks' info note). */
export function otherRulesetSources(rec: { sources?: SourceRef[] } | null | undefined): SourceRef[] {
  return (rec?.sources || []).filter((s) => !!s?.otherRuleset);
}

export interface ViewerBooks {
  books: { productId: string; title: string; ruleset?: string; other?: true }[];
  /** Only when the list is narrowed or widened for an adventure with rulesets: the viewer then shows its box. */
  scope?: 'rulesets' | 'all';
  rulesetTitles: Record<string, string>;
}

/**
 * The viewer's `books` message (adventure-graph's docs/EDITOR.md) from gm-central's list of the
 * GM's books for the adventure: each book's ruleset in words, the other rulesets' marked, and what
 * the list holds (so the Source field shows "Show books from every ruleset").
 */
export function viewerBooksFor(products: CatalogueProduct[], scope: BookScope | null | undefined, rec: (Ruled & { sources?: SourceRef[] }) | null | undefined): ViewerBooks {
  const titles: Record<string, string> = {};
  for (const i of rec?.rulesetInfo || []) titles[i.id] = i.title;
  for (const s of rec?.sources || []) if (s.ruleset && s.rulesetTitle) titles[s.ruleset] = s.rulesetTitle;
  for (const p of products) if (p.ruleset && p.rulesetTitle) titles[p.ruleset] = p.rulesetTitle;
  const books = products.filter((p) => p.owned).map((p) => ({
    productId: p.productId, title: p.title || p.productId,
    ...(p.rulesetTitle ? { ruleset: p.compatible && p.edition ? p.edition : p.rulesetTitle } : {}),
    ...(p.otherRuleset ? { other: true as const } : {}),
  }));
  const ruled = isNarrowed(rec);
  return { books, rulesetTitles: titles, ...(ruled ? { scope: scope?.narrowed ? 'rulesets' as const : 'all' as const } : {}) };
}

export interface Offered { productId: string; workId?: string | null; title: string; owned: boolean; storeUrl?: string | null; mark: BookMark; rulesetTitle?: string | null; edition?: string | null; family?: string | null }

/**
 * The books the Sources panel offers to cite: the GM's own for this adventure (`mine`: gm-central's
 * list, already narrowed to the adventure's rulesets unless widened) and the catalogue's answer to
 * what was typed (`found`), without the adventure's sources, matching `query`. gm-central's order
 * is kept (its rulesets, compatible, unassigned, other), the GM's own first within each.
 */
export function offeredBooks(mine: CatalogueProduct[], found: CatalogueProduct[], rec: { sources?: SourceRef[] } | null | undefined, query = ''): Offered[] {
  const have = new Set((rec?.sources || []).map((s) => s.productId).filter(Boolean));
  const haveWorks = new Set((rec?.sources || []).map((s) => s.workId).filter(Boolean));
  const q = query.trim().toLowerCase();
  const rank: Record<BookMark, number> = { own: 0, '': 0, compatible: 1, unassigned: 2, other: 3 };
  const by = new Map<string, Offered>();
  for (const c of [...mine, ...found]) {
    const k = c.workId || c.productId;
    if (by.has(k) || have.has(c.productId) || (c.workId && haveWorks.has(c.workId))) continue;
    const title = c.title || c.productId;
    if (q && !`${title} ${c.productId}`.toLowerCase().includes(q)) continue;
    by.set(k, { productId: c.productId, workId: c.workId, title, owned: !!c.owned, storeUrl: c.storeUrl, mark: bookMark(c), rulesetTitle: c.rulesetTitle, edition: c.edition, ...(c.family ? { family: c.family } : {}) });
  }
  return [...by.values()].sort((a, b) => rank[a.mark] - rank[b.mark] || Number(b.owned) - Number(a.owned) || a.title.localeCompare(b.title));
}

/**
 * The presets for a party: those for its ruleset (written for it, for a compatible one, or for
 * any ruleset: every template), then the other rulesets', which the page keeps collapsed.
 */
export function groupPresets<T extends Pick<AdventurePreset, 'match'>>(presets: T[]): { mine: T[]; others: T[] } {
  return { mine: presets.filter((p) => p.match !== 'other'), others: presets.filter((p) => p.match === 'other') };
}

/**
 * The `rulesets` a new adventure is made with. A blank page or a template: always what the form
 * says (`[]` is "No ruleset", on purpose). A copy or an import keeps its own unless the GM picked
 * one: gm-central then takes the original's, its book's, or the party's.
 */
export function createRulesets(from: 'blank' | 'template' | 'copy' | 'import', chosen: string): string[] | undefined {
  const picked = chosen && chosen !== NO_RULESET ? [chosen] : [];
  if (from === 'blank' || from === 'template') return picked;
  return picked.length ? picked : undefined;
}

/** The rulesets the list's adventures name, by title: the Adventures page's filter. */
export function rulesetsIn(list: Ruled[]): RulesetInfo[] {
  const by = new Map<string, RulesetInfo>();
  for (const a of list) for (const i of ownRulesets(a)) if (!by.has(i.id)) by.set(i.id, { id: i.id, title: i.title, edition: i.edition });
  return [...by.values()].sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * The ruleset a party plays, from gm-central's rulesets (`/me/rulesets`): the one its AOTM game
 * maps to, or the game itself when it is a ruleset id (the edition the master chose).
 */
export function partyRuleset(rulesets: { id: string; aotm?: string[] }[], game: string | null | undefined, chosen?: string | null): string {
  if (chosen && rulesets.some((r) => r.id === chosen)) return chosen;
  if (!game) return '';
  return (rulesets.find((r) => r.id === game) || rulesets.find((r) => (r.aotm || []).includes(game)))?.id || '';
}
