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

export interface RulesetBrief {
  id: string; title: string; edition?: string | null; own?: boolean; aotm?: string[]; compatible?: string[];
  /** Bases (gm-central §7.18): a base is an engine or family (2d20, Forged in the Dark) games extend. */
  kind?: 'game' | 'base'; extends?: string | null; chain?: string[]; family?: string | null; familyTitle?: string | null;
}
export interface Placement { rulesetId: string; role: 'core' | 'supplement'; title?: string | null; edition?: string | null; own?: boolean }
export interface MyRulesets { rulesets: RulesetBrief[]; works: Record<string, Placement>; editor?: boolean; features?: { bases?: boolean; merge?: boolean } }

/** The filter's special values: every book, and the books no editor placed in a ruleset yet. */
export const ALL = '';
export const UNASSIGNED = '-';
/** A filter value for a whole family: the base and every game that extends it (`family:gmc:2d20`). */
export const FAMILY = 'family:';

/** The ruleset a book of the library is for (by its work), or null. */
export function placementOf(book: { workId?: string | null }, my: MyRulesets | null | undefined): Placement | null {
  return (book.workId && my?.works?.[book.workId]) || null;
}

/** The library's books for one filter value: all, one ruleset's, or the unassigned ones. */
export function filterByRuleset<T extends { workId?: string | null }>(books: T[], my: MyRulesets | null | undefined, filter: string): T[] {
  if (filter === ALL) return books;
  const fam = filter.startsWith(FAMILY) ? familyMembers(filter.slice(FAMILY.length), my?.rulesets || []) : null;
  return books.filter((b) => {
    const p = placementOf(b, my);
    if (fam) return !!p && fam.has(p.rulesetId);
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
  source: 'keyword' | 'wikidata' | 'publisher' | 'catalogue' | 'dtrpg-publisher' | 'dtrpg-authors'; weight: number;
  publisherId?: number; authors?: string[];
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
    // DriveThruRPG's catalogue (gm-central §7.19): the publisher by its store id, credited authors
    case 'dtrpg-publisher': return { key: 'rsb.why.dtrpgPublisher', v: { publisher: r.publisher || `#${r.publisherId ?? ''}`, n: r.count || 0, of: r.of || 0 } };
    case 'dtrpg-authors': return { key: 'rsb.why.dtrpgAuthors', v: { authors: (r.authors || []).join(', ') } };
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

// ----------------------------------------------------------------------------- rulesets that don't exist yet
/** The "New ruleset" form, as the editors fill it (strings, one item per line or comma). */
export interface RulesetForm {
  en: string; it: string; edEn: string; edIt: string; publishers: string; wikidata: string; keywords: string;
  compatible: { id: string; both: boolean }[]; extension: string; id: string;
  /** Bases (§7.18): a base (an engine or family) or a game; the base this one extends ('' none). */
  kind: 'game' | 'base'; extends: string;
}

export function emptyForm(): RulesetForm {
  return { en: '', it: '', edEn: '', edIt: '', publishers: '', wikidata: '', keywords: '', compatible: [], extension: '', id: '', kind: 'game', extends: '' };
}

/** The slug gm-central mints a new ruleset's id from (gm-central's works.slug + "gmc:"). */
export function slugOf(s: string): string {
  return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/^-+|-+$/g, '').slice(0, 38).replace(/-+$/, '');
}

/** What the new ruleset's id will be (gm-central adds -2, -3… when it is taken). */
export function previewId(form: RulesetForm): string {
  const want = form.id.trim();
  return want || `gmc:${slugOf(form.en || form.it) || 'ruleset'}`;
}

/** A draft from gm-central (`/editorial/ruleset-draft`, a missing-ruleset suggestion's `draft`, a GM's proposal) as the form. */
export function draftToForm(d: any): RulesetForm {
  const f = emptyForm();
  const t = d?.title || {};
  f.en = (typeof t === 'string' ? t : t.en || t.it) || '';
  f.it = typeof t === 'string' ? '' : t.it && t.it !== f.en ? t.it : '';
  // names and items one per line (their weights are gm-central's defaults); keywords keep theirs
  f.publishers = (d?.publishers || []).map((p: any) => p.name).filter(Boolean).join('\n');
  f.wikidata = (d?.wikidata || []).map((w: any) => w.qid).filter(Boolean).join('\n');
  f.keywords = formatWeighted(d?.keywords, 'text', 0.8);
  if (d?.edition) { f.edEn = typeof d.edition === 'string' ? d.edition : d.edition.en || ''; f.edIt = d.edition?.it || ''; }
  // the family a draft names (the book's engine, a GM's proposal): the new game extends that base
  if (d?.extends) f.extends = typeof d.extends === 'string' ? d.extends : d.extends.id || '';
  if (d?.kind === 'base' || d?.base === true) f.kind = 'base';
  return f;
}

/** The body of `POST /editorial/rulesets` (and of the other creations) from the form. */
export function rulesetBody(f: RulesetForm): Record<string, any> {
  const title: Record<string, string> = { en: f.en.trim() };
  if (f.it.trim()) title['it'] = f.it.trim();
  const ed: Record<string, string> = {};
  if (f.edEn.trim()) ed['en'] = f.edEn.trim();
  if (f.edIt.trim()) ed['it'] = f.edIt.trim();
  const out: Record<string, any> = { title };
  if (Object.keys(ed).length) out['edition'] = ed;
  const pubs = parseWeighted(f.publishers, 'name', 0.35);
  if (pubs.length) out['publishers'] = pubs;
  const wd = parseWeighted(f.wikidata, 'qid', 0.9);
  if (wd.length) out['wikidata'] = wd;
  const kw = parseWeighted(f.keywords, 'text', 0.8);
  if (kw.length) out['keywords'] = kw;
  if (f.compatible.length) out['compatible'] = f.compatible.map((c) => ({ id: c.id, ...(c.both ? { both: true } : {}) }));
  if (f.extension) out['extension'] = f.extension;
  if (f.id.trim()) out['id'] = f.id.trim();
  if (f.kind === 'base') out['kind'] = 'base';
  if (f.extends) out['extends'] = f.extends;
  return out;
}

/** What is wrong with the form, as an i18n key ('' when it can be sent). */
export function formProblem(f: RulesetForm): string {
  if (!f.en.trim()) return 'nrs.needTitle';
  if (f.id.trim() && !/^gmc:[a-z0-9][a-z0-9.-]{0,40}$/.test(f.id.trim())) return 'nrs.badId';
  if (parseWeighted(f.wikidata, 'qid', 0.9).some((w) => !/^Q[1-9][0-9]{0,11}$/.test(w.qid || ''))) return 'nrs.badQid';
  return '';
}

/** A missing-ruleset suggestion: a game system no ruleset plays, and the books that would go there. */
export interface MissingBook { key: string; type: 'work' | 'listing'; workId?: string | null; productId?: string | null; title: string; publisher?: string | null; confidence: number; level: 'high' | 'medium' | 'low'; reasons: Reason[]; role?: 'core' | 'supplement' }
export interface MissingSystem { key: string; title: string; qid?: string | null; known: boolean; books: MissingBook[]; count: number; confidence: number; level: 'high' | 'medium' | 'low'; draft: any; dismissed?: boolean }

/** The body of `POST /editorial/ruleset-suggestions/create`: the ruleset (as the form says) and the chosen books. */
export function missingBody(g: MissingSystem, selected: Set<string> | string[], form: RulesetForm) {
  const sel = new Set(selected);
  return {
    system: g.key, ruleset: rulesetBody(form),
    items: g.books.filter((b) => sel.has(b.key)).map((b) => ({
      ...(b.workId ? { workId: b.workId } : { productId: b.productId || b.key }), title: b.title,
      ...(b.role ? { role: b.role } : {}), confidence: b.confidence, reasons: b.reasons.slice(0, 4),
    })),
  };
}

/** A GM's proposal, as its outcome reads ("accepted: in Savage Worlds", "declined: why"). */
export function proposalOutcome(p: { state: string; placedInTitle?: string | null; placedIn?: string | null; decisionNote?: string | null }): { key: string; v: Record<string, string> } {
  if (p.state === 'accepted') return { key: p.decisionNote ? 'rsp.outAcceptedNote' : 'rsp.outAccepted', v: { ruleset: p.placedInTitle || p.placedIn || '', note: p.decisionNote || '' } };
  if (p.state === 'declined') return { key: 'rsp.outDeclined', v: { note: p.decisionNote || '' } };
  return { key: 'rsp.outOpen', v: {} };
}

// ----------------------------------------------------------------------------- bases and families (§7.18)
/** The base and every ruleset that extends it, directly or through others. */
export function familyMembers(base: string, rulesets: RulesetBrief[]): Set<string> {
  return new Set([base, ...rulesets.filter((r) => (r.chain || []).includes(base)).map((r) => r.id)]);
}

export interface FamilyGroup<T extends RulesetBrief> { base: string | null; title: string; items: T[] }

/**
 * Rulesets in families, for the pickers: one group per base (the base first, then its games by
 * title), groups by title, then the rulesets of no family ("Other rulesets", `base: null`) last.
 * With no family at all (bases off, or none seeded) one group holds everything.
 */
export function familyGroups<T extends RulesetBrief>(rulesets: T[]): FamilyGroup<T>[] {
  const by = new Map<string, FamilyGroup<T>>();
  const none: T[] = [];
  const titleOf = new Map(rulesets.map((r) => [r.id, r.title]));
  for (const r of rulesets) {
    const root = r.kind === 'base' ? r.id : r.family || null;
    if (!root) { none.push(r); continue; }
    let g = by.get(root);
    if (!g) by.set(root, (g = { base: root, title: titleOf.get(root) || r.familyTitle || root, items: [] }));
    g.items.push(r);
  }
  const order = (g: FamilyGroup<T>) => g.items.sort((a, b) => (a.id === g.base ? -1 : b.id === g.base ? 1 : a.title.localeCompare(b.title)));
  const out = [...by.values()].map((g) => (order(g), g)).sort((a, b) => a.title.localeCompare(b.title));
  if (none.length) out.push({ base: null, title: '', items: none.sort((a, b) => a.title.localeCompare(b.title)) });
  return out;
}

/** The bases among the rulesets, by title (the "extends" picker's first group). */
export function basesOf<T extends RulesetBrief>(rulesets: T[]): T[] {
  return rulesets.filter((r) => r.kind === 'base').sort((a, b) => a.title.localeCompare(b.title));
}

/** A ruleset's family in words: "2d20 System family" for a game, "" for a ruleset of none. */
export function familyOf(r: RulesetBrief | null | undefined, rulesets: RulesetBrief[] = []): string {
  if (!r) return '';
  if (r.kind === 'base') return r.title;
  return r.familyTitle || rulesets.find((x) => x.id === r.family)?.title || '';
}

/** The essential sheet's preset as the editors write it: one label per line, `Stress: 9` for a track's max. */
export interface Essential { roll?: string; tracks?: { label: string; max?: number; control?: 'master' | 'player' }[]; stats?: { label: string; value?: string }[]; conditions?: string[] }
export interface EssentialForm { roll: string; tracks: string; stats: string; conditions: string }

export function essentialToForm(e: Essential | null | undefined): EssentialForm {
  return {
    roll: e?.roll || '',
    tracks: (e?.tracks || []).map((t) => `${t.label}${t.max != null ? `: ${t.max}` : ''}${t.control === 'master' ? ' (gm)' : ''}`).join('\n'),
    stats: (e?.stats || []).map((t) => `${t.label}${t.value ? `: ${t.value}` : ''}`).join('\n'),
    conditions: (e?.conditions || []).join('\n'),
  };
}

/** The reverse: lines to a preset, or null when it is empty (no preset: the base's is inherited). */
export function formToEssential(f: EssentialForm): Essential | null {
  const lines = (s: string) => String(s || '').split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const tracks = lines(f.tracks).map((l) => {
    const gm = /\((gm|master)\)\s*$/i.test(l);
    const m = l.replace(/\((gm|master)\)\s*$/i, '').trim().match(/^(.*?)\s*:\s*(\d+)$/);
    const label = (m ? m[1] : l.replace(/\((gm|master)\)\s*$/i, '')).trim();
    return { label, ...(m ? { max: Number(m[2]) } : {}), ...(gm ? { control: 'master' as const } : {}) };
  }).filter((t) => t.label);
  const stats = lines(f.stats).map((l) => {
    const m = l.match(/^(.*?)\s*:\s*(.+)$/);
    return m ? { label: m[1].trim(), value: m[2].trim() } : { label: l };
  }).filter((t) => t.label);
  const conditions = lines(f.conditions);
  const out: Essential = {};
  if (f.roll) out.roll = f.roll;
  if (tracks.length) out.tracks = tracks;
  if (stats.length) out.stats = stats;
  if (conditions.length) out.conditions = conditions;
  return Object.keys(out).length ? out : null;
}

/** The essential preset in one line, for a hint: "tracks: Stress, Momentum; stats: Attribute, Skill" (the words given, in the app's language). */
export function essentialLine(e: Essential | null | undefined, words: { tracks: string; stats: string; conditions: string } = { tracks: 'tracks', stats: 'stats', conditions: 'conditions' }): string {
  if (!e) return '';
  const g = (w: string, xs: string[]) => (xs.length ? `${w}: ${xs.join(', ')}` : '');
  return [g(words.tracks, (e.tracks || []).map((t) => t.label)), g(words.stats, (e.stats || []).map((t) => t.label)), g(words.conditions, e.conditions || [])].filter(Boolean).join('; ');
}
