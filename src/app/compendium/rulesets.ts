/**
 * Books and rulesets (gm-central's §7.13): which ruleset each book of the library is for, the
 * library's ruleset filter and groups, the counts party creation shows, "this book is for…"
 * suggestions as words, and the editors' ruleset form.
 *
 * A ruleset id is Tabula's model id (`dnd-5.2`, `blades`) or `aotm:<slug>` for an AOTM system
 * Tabula has no model of (`aotm:coc7`). Compatibility is directional: a table on X also reads the
 * books of the rulesets X is compatible with, marked with their edition ("5e 2014 edition").
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */

export interface RulesetBrief { id: string; title: string; edition?: string | null; own?: boolean; aotm?: string[]; compatible?: string[] }
export interface Placement { rulesetId: string; role: 'core' | 'supplement'; title?: string | null; edition?: string | null; own?: boolean }
export interface MyRulesets { rulesets: RulesetBrief[]; works: Record<string, Placement>; editor?: boolean }

/** The filter's special values: every book, and the books no editor placed in a ruleset yet. */
export const ALL = '';
export const UNASSIGNED = '-';

/** The ruleset a book of the library is for (by its work), or null. */
export function placementOf(book: { workId?: string | null }, my: MyRulesets | null | undefined): Placement | null {
  return (book.workId && my?.works?.[book.workId]) || null;
}

/** The library's books for one filter value: all, one ruleset's, or the unassigned ones. */
export function filterByRuleset<T extends { workId?: string | null }>(books: T[], my: MyRulesets | null | undefined, filter: string): T[] {
  if (filter === ALL) return books;
  return books.filter((b) => {
    const p = placementOf(b, my);
    return filter === UNASSIGNED ? !p : p?.rulesetId === filter;
  });
}

export interface RulesetGroup<T> { id: string; title: string; edition?: string | null; own?: boolean; books: T[] }

/**
 * The library in groups: one per ruleset the GM has books for (by title), then "Not assigned to a
 * ruleset yet" last. An expansion stays with its core when both are in the same ruleset (the
 * caller builds its tree per group).
 */
export function groupByRuleset<T extends { workId?: string | null }>(books: T[], my: MyRulesets | null | undefined): RulesetGroup<T>[] {
  const by = new Map<string, RulesetGroup<T>>();
  const none: T[] = [];
  const meta = new Map((my?.rulesets || []).map((r) => [r.id, r]));
  for (const b of books) {
    const p = placementOf(b, my);
    if (!p) { none.push(b); continue; }
    const r = meta.get(p.rulesetId);
    let g = by.get(p.rulesetId);
    if (!g) by.set(p.rulesetId, (g = { id: p.rulesetId, title: r?.title || p.title || p.rulesetId, edition: r?.edition ?? p.edition, own: r?.own ?? p.own, books: [] }));
    g.books.push(b);
  }
  const out = [...by.values()].sort((a, b) => a.title.localeCompare(b.title));
  if (none.length) out.push({ id: UNASSIGNED, title: '', books: none });
  return out;
}

/** The rulesets the filter offers: those the GM has books for, by title. */
export function rulesetChoices(books: { workId?: string | null }[], my: MyRulesets | null | undefined): RulesetBrief[] {
  const ids = new Set(books.map((b) => placementOf(b, my)?.rulesetId).filter(Boolean) as string[]);
  return (my?.rulesets || []).filter((r) => ids.has(r.id)).sort((a, b) => a.title.localeCompare(b.title));
}

export interface Counts { own: number; compatible: number }

/** "You own N books for this ruleset (+M compatible)" as a key and its values. */
export function countsLine(c: Counts | null | undefined): { key: string; n: number; m: number } {
  const n = c?.own || 0, m = c?.compatible || 0;
  if (!n && !m) return { key: 'rsb.countsNone', n, m };
  return { key: m ? (n === 1 ? 'rsb.countsOneCompat' : 'rsb.countsCompat') : (n === 1 ? 'rsb.countsOne' : 'rsb.counts'), n, m };
}

// ----------------------------------------------------------------------------- suggestions
export interface Reason {
  source: 'keyword' | 'wikidata' | 'publisher' | 'catalogue'; weight: number;
  text?: string; also?: string[]; publisher?: string; count?: number; of?: number;
  property?: string; propertyLabel?: string; qid?: string; label?: string | null; via?: string | null; viaLabel?: string | null;
  date?: string | null; note?: 'out_of_period' | 'no_date';
}
export interface Candidate { rulesetId: string; title: string; edition?: string | null; own?: boolean; confidence: number; level: 'high' | 'medium' | 'low'; reasons: Reason[]; role?: 'core' | 'supplement'; dismissed?: boolean }
export interface Suggestion { key: string; type: 'work' | 'listing'; workId?: string | null; productId?: string | null; title: string; publisher?: string | null; wikidata?: string | null; candidates: Candidate[]; best: Candidate }

/** A reason in words: its i18n key and values ("The title says “5E”"). */
export function reasonWords(r: Reason): { key: string; v: Record<string, string | number> } {
  switch (r.source) {
    case 'keyword': return { key: 'rsb.why.keyword', v: { text: r.text || '' } };
    case 'publisher': return { key: 'rsb.why.publisher', v: { publisher: r.publisher || '' } };
    case 'catalogue': return { key: 'rsb.why.catalogue', v: { publisher: r.publisher || '', n: r.count || 0, of: r.of || 0 } };
    default: {
      const what = `${r.label || r.qid} (${r.qid})`;
      const key = r.via ? 'rsb.why.wikidataVia' : 'rsb.why.wikidata';
      const v: Record<string, string | number> = { property: `${r.propertyLabel || r.property} (${r.property})`, what, via: r.via ? `${r.viaLabel || r.via} (${r.via})` : '' };
      return { key: r.note === 'out_of_period' ? 'rsb.why.wikidataOutOfPeriod' : r.note === 'no_date' ? 'rsb.why.wikidataNoDate' : key, v: { ...v, date: r.date || '' } };
    }
  }
}

/** A confidence as a percentage, for people: 0.87 -> "87%". */
export function percent(c: number): string { return `${Math.round((c || 0) * 100)}%`; }

/** The keys of the suggestions at or above a level (the "select all high" shortcut). */
export function keysAtLeast(list: Suggestion[], level: 'high' | 'medium' | 'low'): string[] {
  const order = { low: 0, medium: 1, high: 2 } as const;
  return list.filter((s) => order[s.best.level] >= order[level]).map((s) => s.key);
}

/**
 * The body of `POST /editorial/ruleset-suggestions/accept` for the selected rows: each with the
 * candidate the editor picked (the best one unless they chose another), its confidence and reasons.
 */
export function acceptBody(list: Suggestion[], selected: Set<string> | string[], picked: Record<string, string> = {}, via: 'suggestion' | 'library' | 'editor' = 'suggestion') {
  const sel = new Set(selected);
  const items = list.filter((s) => sel.has(s.key)).map((s) => {
    const c = s.candidates.find((x) => x.rulesetId === (picked[s.key] || s.best.rulesetId)) || s.best;
    return {
      ...(s.workId ? { workId: s.workId } : { productId: s.productId || s.key }), rulesetId: c.rulesetId,
      ...(c.role ? { role: c.role } : {}), confidence: c.confidence, reasons: c.reasons.slice(0, 4), title: s.title,
    };
  });
  return { items, via };
}

// ----------------------------------------------------------------------------- the editors' form
export interface Weighted { text?: string; name?: string; qid?: string; weight: number; label?: string }

/** `5e: 0.5, D&D 5e` -> [{text: '5e', weight: 0.5}, {text: 'D&D 5e', weight: def}] (a line or a comma each). */
export function parseWeighted(s: string, key: 'text' | 'name' | 'qid', def: number): Weighted[] {
  return String(s || '').split(/[\n,]+/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^(.*?)\s*[:=]\s*(0?\.\d+|1(?:\.0+)?)$/);
    const v = (m ? m[1] : x).trim();
    return { [key]: key === 'qid' ? v.toUpperCase() : v, weight: m ? Number(m[2]) : def } as Weighted;
  }).filter((w) => (w as any)[key]);
}

/** The reverse of {@link parseWeighted}: one per line, the weight after a colon. */
export function formatWeighted(rows: Weighted[] | undefined, key: 'text' | 'name' | 'qid', def = 0.6): string {
  return (rows || []).map((r) => `${(r as any)[key]}: ${r.weight ?? def}`).join('\n');
}

/**
 * Only what the editor changed, so a saved ruleset keeps following the seeds on every other
 * field (gm-central stores only the fields an editor set).
 */
export function changedFields(before: Record<string, any>, after: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(after)) if (JSON.stringify(v ?? null) !== JSON.stringify(before[k] ?? null)) out[k] = v;
  return out;
}

/** A compendium entry's or a book's edition mark, when it comes from a compatible ruleset. */
export function editionMark(source: { compatible?: boolean; edition?: string | null } | null | undefined): string {
  return source?.compatible && source.edition ? source.edition : '';
}
