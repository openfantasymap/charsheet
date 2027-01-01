/**
 * Merging duplicate rulesets (gm-central §7.29): the words for a pair's reasons, a merge preview's
 * moves and conflicts, a family suggestion's reasons and an undo's state, and the bodies sent back.
 * Pure: the components (ruleset-duplicates, ruleset-merge-panel, ruleset-families, ruleset-tombstone)
 * only show them.
 */

export interface Brief { id: string; title: string; kind?: 'game' | 'base'; edition?: string | null; seeded?: boolean; origin?: string | null; aotm?: string[]; works?: number; extends?: string | null }
export interface PairReason { rule: 'same-title' | 'abbreviation' | 'similar-title' | 'same-wikidata' | 'same-keyword' | 'publishers'; weight: number; title?: string; text?: string; ratio?: number; qid?: string; publishers?: string[] }
export interface Pair { key: string; a: Brief; b: Brief; confidence: number; level: 'high' | 'medium' | 'low'; reasons: PairReason[]; relation: 'same-kind' | 'base-and-game' | 'related'; suggested: { survivor: string; duplicate: string; why?: 'base' | 'aotm_sheet' | 'seeded' | 'more_books' | 'older' }; dismissed?: { by?: string; at?: string; note?: string | null } | null;
  /** gm-central §7.39: the languages each side's title marks (else its books'), and whether one looks like the other's edition in another language. */
  languages?: { a: string[]; b: string[] }; otherLanguage?: { a: string | null; b: string | null } | null }
export interface Conflict { field: string; workId?: string; title?: string; survivor: any; duplicates: Record<string, any>; chosen: string }
export interface Preview {
  survivor: Brief; duplicates: Brief[]; after: { title: string; fields: string[] };
  moves: {
    works: { workId: string; title: string; from: string; role: 'core' | 'supplement' }[];
    titles: { lang: string; title: string; from: string }[];
    lists: Record<string, any[]>;
    taken: { field: string; from: string; value?: any }[];
    compatible: { id: string; from: string }[];
    dropped: { field: string; rulesetId?: string; id: string; builtOn?: string; why: string }[];
    family: Brief[]; compatibleWith: Brief[];
    rulesets: Record<string, string[]>; follow: { rulesetId: string; field: string }[];
    suggestionsDismissed: number; proposals: number; compendiumCorrections: number; sharing: number;
  };
  files: { adventures: { count: number; platform: { id: string; title: string }[]; others: number }; collections: { count: number; platform: { id: string; title: string }[]; others: number } };
  packs: { datasets: { id: string; title?: string; gated?: boolean }[]; seeds: string[] };
  aotm: { slugs: string[] };
  conflicts: Conflict[]; warnings: { code: string; rulesetId?: string; detail?: string; family?: string[]; aotm?: string[] }[];
  errors: { code: string; detail: string }[];
  advice: null | { case: string; base: { id: string; title: string }; games: { id: string; title: string; works: number; extends?: string | null }[]; recommend: 'merge-into-base' | 'swap-survivor'; alternative: { action: 'set-extends'; rulesetId: string; base: string; already: boolean }[]; message: string };
  undoDays: number; fingerprint: string;
  /** Every ruleset the preview names, `{id: title}`. */
  names?: Record<string, string>;
}
export interface Undo { possible: boolean; reason: null | 'already_undone' | 'expired' | 'later_merge' | 'tombstone_changed'; until: string | null; keeps: { rulesetId: string; field: string; why: string; partial?: boolean; works?: { workId: string; rulesetId: string }[] }[]; mergeId?: string }
export interface Merge { id: string; at: string; by: string; note?: string | null; survivor: { id: string; title: string; live?: string | null; liveTitle?: string | null }; duplicates: { id: string; title: string; merged: boolean }[]; summary: { works?: number; fields?: string[]; worksMoved?: { workId: string; title: string; role: string }[]; sharing?: number }; undone: null | { by: string; at: string; kept: Undo['keeps'] }; undo: Undo }
export interface FamilyReason { source: 'wikidata' | 'wikidata-game' | 'wikidata-based' | 'keyword' | 'dtrpg-tags' | 'compatible' | 'publisher'; weight: number; qid?: string; label?: string | null; item?: string; found?: 'ruleset' | 'book' | 'title'; via?: string; text?: string; in?: string | null; with?: string; withTitle?: string; publisher?: string; count?: number; of?: number; workId?: string }
export interface FamilyCandidate { base: string; title: string; confidence: number; level: 'high' | 'medium' | 'low'; reasons: FamilyReason[]; weakOnly: boolean; dismissed?: boolean }
export interface FamilySuggestion { rulesetId: string; title: string; works: number; candidates: FamilyCandidate[]; best: FamilyCandidate; duplicateOf?: { id: string; title: string }[] }

export type Words = { key: string; v: Record<string, string | number> };

/** A duplicate pair's reason in words. */
export function pairReasonWords(r: PairReason): Words {
  switch (r.rule) {
    case 'same-title': return { key: 'rsmg.why.sameTitle', v: { title: r.title || '' } };
    case 'abbreviation': return { key: 'rsmg.why.abbreviation', v: { text: (r.text || '').toUpperCase() } };
    case 'similar-title': return { key: 'rsmg.why.similar', v: { pct: Math.round((r.ratio || 0) * 100) } };
    case 'same-wikidata': return { key: 'rsmg.why.wikidata', v: { qid: r.qid || '' } };
    case 'same-keyword': return { key: 'rsmg.why.keyword', v: { text: r.text || '' } };
    default: return { key: 'rsmg.why.publishers', v: { publishers: (r.publishers || []).join(', ') } };
  }
}

/** A family suggestion's reason in words. */
export function familyReasonWords(r: FamilyReason): Words {
  const what = r.label ? `${r.label} (${r.qid})` : r.qid || '';
  switch (r.source) {
    case 'wikidata': return { key: r.found === 'title' ? 'rsf.why.wikidataTitle' : r.found === 'book' ? 'rsf.why.wikidataBook' : 'rsf.why.wikidata', v: { what, item: r.item || '' } };
    case 'wikidata-game': return { key: 'rsf.why.wikidataGame', v: { what, item: r.item || '' } };
    case 'wikidata-based': return { key: 'rsf.why.based', v: { what: r.qid || '', item: r.item || '' } };
    case 'keyword': return { key: r.in ? 'rsf.why.keywordIn' : 'rsf.why.keyword', v: { text: r.text || '', in: r.in || '' } };
    case 'dtrpg-tags': return { key: 'rsf.why.tags', v: { text: r.text || '' } };
    case 'compatible': return { key: 'rsf.why.compatible', v: { with: r.withTitle || r.with || '' } };
    default: return { key: 'rsf.why.publisher', v: { publisher: r.publisher || '', n: r.count || 0, of: r.of || 0 } };
  }
}

const listKey = (f: string, x: any): string => (typeof x === 'string' ? x : x?.text || x?.name || x?.qid || x?.id || JSON.stringify(x));

/**
 * What a merge moves, as lines for people (each with its i18n key): the books, the titles, the
 * hints, the fields it takes, the rulesets it re-points, the records that follow, and what it drops.
 * `title(id)` names a ruleset.
 */
export function moveLines(p: Preview, title: (id: string) => string = (id) => id, fieldName: (f: string) => string = (f) => f): Words[] {
  const m = p.moves;
  const out: Words[] = [];
  if (m.works.length) out.push({ key: 'rsmg.mv.works', v: { n: m.works.length, list: m.works.map((w) => w.title).join(', ') } });
  for (const t of m.titles) out.push({ key: 'rsmg.mv.title', v: { lang: t.lang.toUpperCase(), title: t.title } });
  for (const f of ['keywords', 'publishers', 'wikidata', 'aotm', 'sheets', 'open']) {
    const xs = m.lists[f] || [];
    if (xs.length) out.push({ key: `rsmg.mv.list.${f}`, v: { n: xs.length, list: xs.map((x) => listKey(f, x)).join(', ') } });
  }
  for (const t of m.taken) {
    if (t.field === 'extends' && t.value) out.push({ key: 'rsmg.mv.takenExtends', v: { value: title(t.value), from: title(t.from) } });
    else out.push({ key: 'rsmg.mv.taken', v: { field: fieldName(t.field), from: title(t.from) } });
  }
  if (m.family.length) out.push({ key: 'rsmg.mv.family', v: { n: m.family.length, list: m.family.map((r) => r.title).join(', ') } });
  if (m.compatibleWith.length) out.push({ key: 'rsmg.mv.compatibleWith', v: { n: m.compatibleWith.length, list: m.compatibleWith.map((r) => r.title).join(', ') } });
  for (const d of m.dropped) if (d.why === 'already_extends') out.push({ key: 'rsmg.mv.dropped', v: { ruleset: title(d.rulesetId || p.survivor.id), id: title(d.id), base: title(d.builtOn || p.survivor.id) } });
  if (m.suggestionsDismissed) out.push({ key: 'rsmg.mv.hints', v: { n: m.suggestionsDismissed } });
  if (m.proposals) out.push({ key: 'rsmg.mv.proposals', v: { n: m.proposals } });
  if (m.compendiumCorrections) out.push({ key: 'rsmg.mv.corrections', v: { n: m.compendiumCorrections } });
  if (m.sharing) out.push({ key: 'rsmg.mv.sharing', v: { n: m.sharing } });
  return out;
}

/** What keeps pointing at the duplicates and reads as the survivor (nothing rewritten). */
export function aliasLines(p: Preview): Words[] {
  const out: Words[] = [];
  const a = p.files.adventures, c = p.files.collections;
  if (a.count) out.push({ key: 'rsmg.alias.adventures', v: { n: a.count } });
  if (c.count) out.push({ key: 'rsmg.alias.collections', v: { n: c.count } });
  if (p.packs.datasets.length) out.push({ key: 'rsmg.alias.datasets', v: { list: p.packs.datasets.map((d) => d.title || d.id).join(', ') } });
  if (p.aotm.slugs.length) out.push({ key: 'rsmg.alias.aotm', v: { list: p.aotm.slugs.join(', ') } });
  return out;
}

/** A conflict's two sides as text. */
export function conflictValue(field: string, v: any, lang = 'en'): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? '✓' : '✗';
  if (typeof v === 'string') return v;
  if (field === 'title' || field === 'edition') return v[lang] || v.en || Object.values(v)[0] as string || '—';
  if (field === 'srd') return v.title?.[lang] || v.title?.en || v.url || '—';
  if (field === 'period') return [v.from, v.to].filter(Boolean).join('–') || '—';
  if (field === 'essential') return v.roll || '…';
  return JSON.stringify(v);
}

/** The body of a merge (or its preview) from the panel's choices: `prefer[field] = duplicate id`. */
export function mergeBody(survivor: string, duplicates: string[], choices: { prefer?: Record<string, string>; roles?: Record<string, 'core' | 'supplement'>; confirmSeeded?: boolean; expect?: string; note?: string } = {}) {
  const prefer = Object.fromEntries(Object.entries(choices.prefer || {}).filter(([, v]) => v && v !== 'survivor'));
  const roles = Object.fromEntries(Object.entries(choices.roles || {}).filter(([, v]) => v === 'core' || v === 'supplement'));
  return {
    survivor, duplicates,
    ...(Object.keys(prefer).length ? { prefer } : {}),
    ...(Object.keys(roles).length ? { roles } : {}),
    ...(choices.confirmSeeded ? { confirmSeeded: true } : {}),
    ...(choices.expect ? { expect: choices.expect } : {}),
    ...(choices.note?.trim() ? { note: choices.note.trim().slice(0, 500) } : {}),
  };
}

/** Whether the merge may be sent: no error, and a seeded duplicate confirmed. */
export function canMerge(p: Preview | null | undefined, confirmed: boolean): boolean {
  if (!p || p.errors.length) return false;
  return !p.warnings.some((w) => w.code === 'seeded') || confirmed;
}

/** An undo's state in words: possible until a date, or why not. */
export function undoWords(u: Undo | null | undefined, date: (iso: string) => string = (s) => s.slice(0, 10)): Words {
  if (!u) return { key: 'rsmg.undo.none', v: {} };
  if (u.possible) return { key: u.keeps.length ? 'rsmg.undo.untilKeeps' : 'rsmg.undo.until', v: { date: u.until ? date(u.until) : '', n: u.keeps.length } };
  return { key: `rsmg.undo.no.${u.reason || 'none'}`, v: {} };
}

/** What an undo keeps, in words. */
export function keepWords(k: Undo['keeps'][number], title: (id: string) => string = (id) => id, fieldName: (f: string) => string = (f) => f): Words {
  if (k.why === 'placed_elsewhere') return { key: 'rsmg.keep.elsewhere', v: { n: (k.works || []).length, ruleset: title(k.works?.[0]?.rulesetId || '') } };
  if (k.why === 'removed_or_merged_since') return { key: 'rsmg.keep.gone', v: { ruleset: title(k.rulesetId) } };
  return { key: k.partial ? 'rsmg.keep.partial' : 'rsmg.keep.changed', v: { field: fieldName(k.field), ruleset: title(k.rulesetId) } };
}

/** A ruleset for people in a line that names two: its title, and its id (two rulesets often share a name). */
export function titled(r: { id: string; title?: string | null }): string { return r.title && r.title !== r.id ? `${r.title} (${r.id})` : r.id; }

/** The pair's two rulesets with the suggested survivor first. */
export function survivorFirst(p: Pair): [Brief, Brief] {
  return p.suggested.survivor === p.a.id ? [p.a, p.b] : [p.b, p.a];
}

/** Family suggestions split: the ones worth a look, and the weak ones (the publisher alone). */
export function splitWeak(list: FamilySuggestion[]): { strong: FamilySuggestion[]; weak: FamilySuggestion[] } {
  return { strong: list.filter((s) => !s.best.weakOnly), weak: list.filter((s) => s.best.weakOnly) };
}
