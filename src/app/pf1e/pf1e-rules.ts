/**
 * PF1e (the PRD's Core Rulebook, Open Game Content under the OGL 1.0a) character creation and level-up,
 * as pure logic: the data baked by scripts/gen-pf1e-creation.mjs, a sheet's classes and levels, what the
 * next level in a class brings (hit points, BAB and saves, skill ranks, feats, the ability increase, class
 * features and choices, spells per day and known), prerequisites of feats and prestige classes, the sheet
 * with a level applied and the sheet as it was (one snapshot, for an undo), and a new character built from
 * the creation's choices (its first level is the same level-up from nothing). No Angular.
 *
 * The sheet is Foundry PF1's shape (`system.abilities.str.value`, class items with `system.level`, `bab`,
 * `savingThrows`, `classSkills`, `hp`, `fc`), so derive.ts works its numbers out as it does for an import.
 */
import { derivedValues } from '../derive';

// ------------------------------------------------------------------------------- data

export type L10n = { en: string; it?: string } | string;
export interface SkillData { key: string; name: L10n; ability: string; untrained: boolean; acp: boolean }
export interface Change { formula: string; subTarget: string; modifier: string }
export interface RaceData {
  key: string; name: L10n; text: L10n; size: string; speed: number; steady: boolean; mods: Record<string, number>; flexible: number;
  languages: string[]; bonusLanguages: string[] | 'any'; traits: { name: string; text: string; changes: Change[] }[];
  bonusFeat: boolean; skilled: boolean; skillFocus?: boolean; favored?: number;
}
export interface CoreData {
  abilities: { key: string; name: L10n; abbr: L10n }[];
  pointBuy: { costs: Record<string, number>; pools: { n: number; label: L10n }[] };
  skills: SkillData[]; races: RaceData[]; languages: string[]; alignments: { key: string; name: L10n; abbr: L10n }[];
  carrying: [number, number, number, number][]; advancement: { xp: Record<string, number[]>; feats: number[]; ability: number[] };
  favoredEnemies: string[];
}
export interface Clause { k: string; [x: string]: any }
export interface FeatData { name: string; types: string[]; text: string; pre?: string; req?: Clause[]; multiple?: boolean; pick?: 'weapon' | 'skill' | 'school' }
export interface SpellData { name: string; school: string; sub?: string; levels: Record<string, number>; text: string; time: string; comp: string; range: string; dur: string; save: string; sr: string }
export interface OptionData { key: string; name: string; text?: string; [x: string]: any }
export interface ChoiceData { id: string; kind: string; count: number; options?: OptionData[]; group?: string }
export interface CastingData {
  tradition: 'arcane' | 'divine'; ability: string; kind: 'prepared' | 'spontaneous'; list: string; perDay: number[][]; known?: number[][];
  atWill0?: boolean; clOffset?: number; domainSlot?: boolean; spellbook?: boolean; schoolSlot?: boolean;
}
export interface ClassData {
  key: string; name: L10n; text: L10n; cat: 'core' | 'prestige'; hd: number; bab: 'high' | 'med' | 'low'; saves: Record<string, 'high' | 'low'>;
  ranks: number; skills: string[]; align: { text: string; ok: string[] }; prof: { text: string; simple: boolean; martial: boolean; armor: string[]; shield: boolean; tower: boolean };
  max: number; wealth?: { dice: string; times: number; avg: number }; rows: { l: number; f: [string, string][] }[]; features: Record<string, { name: string; text: string }>;
  casting?: CastingData; choices?: Record<string, ChoiceData[]>; groups?: Record<string, OptionData[]>;
  bonusFeats?: { levels: number[]; types?: string[]; also?: string[]; lists?: Record<string, string[]>; styles?: Record<string, Record<string, string[]>>; free?: boolean; bloodline?: boolean };
  req?: Clause[]; reqText?: string[]; advance?: { levels: number[]; kind: 'arcane' | 'any' | 'both' }; kit?: [string, number][];
}
export interface WeaponData { name: string; cost: number; weight: number; prof: string; cat: string; dmgS?: string; dmgM?: string; crit?: string; range?: string; type?: string; special?: string }
export interface ArmorData { name: string; cat: string; cost: number; weight: number; bonus: number; maxDex: number | null; acp: number; asf: number; speed30: number; speed20: number }
export interface GearData { name: string; cost: number; weight: number; group: string }
export interface Pf1Data { core: CoreData; classes: ClassData[]; feats: FeatData[]; spells: SpellData[]; equipment: { weapons: WeaponData[]; armor: ArmorData[]; gear: GearData[] } }

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const num = (v: any, d = 0): number => { const n = typeof v === 'string' ? parseFloat(v) : Number(v); return Number.isFinite(n) ? n : d; };
export const slug = (s: any) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const itemsOf = (sheet: any, type: string): any[] => (Array.isArray(sheet?.items) ? sheet.items.filter((i: any) => i?.type === type) : []);
export const en = (x: L10n | undefined): string => (typeof x === 'string' ? x : x?.en ?? '');
export const words = (x: L10n | undefined, lang: string): string => (typeof x === 'string' ? x : (lang === 'it' ? x?.it : undefined) ?? x?.en ?? '');

/** An ability modifier: (score − 10) / 2, rounded down. */
export const abilityMod = (score: number): number => Math.floor((num(score, 10) - 10) / 2);
/** The average of a hit die rounded up (a common table's rule instead of a roll: d10 → 6). */
export const hpAverage = (die: number) => Math.floor(die / 2) + 1;

// ------------------------------------------------------------------------------- ability scores

/** Point buy (the PRD's Table: Ability Score Costs): points spent, and whether every score is in the table and the pool is spent exactly. */
export function pointBuy(scores: Record<string, number>, costs: Record<string, number>, pool: number): { spent: number; left: number; ok: boolean } {
  let spent = 0;
  let inTable = true;
  for (const k of ABILITIES) {
    const c = costs[String(scores[k])];
    if (c === undefined) inTable = false;
    else spent += c;
  }
  return { spent, left: pool - spent, ok: inTable && spent === pool };
}

/** The scores after the race: its modifiers, and the flexible +2 on the ability chosen (human, half-elf, half-orc). */
export function racialScores(base: Record<string, number>, race: RaceData | undefined, flex?: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of ABILITIES) {
    if (!Number.isFinite(base[k])) continue;
    out[k] = base[k] + num(race?.mods?.[k]) + (race?.flexible && flex === k ? race.flexible : 0);
  }
  return out;
}

// ------------------------------------------------------------------------------- the sheet

export interface ClassLevel { key: string; name: string; level: number; prestige: boolean; item: any }

/** A sheet's classes (mythic apart) and their levels, in the order of its class items. */
export function classLevelsOf(sheet: any): ClassLevel[] {
  return itemsOf(sheet, 'class').filter((c) => c.system?.subType !== 'mythic' && c.system?.subType !== 'racial')
    .map((c) => ({ key: String(c.system?.tag || slug(c.name)), name: String(c.name ?? ''), level: Math.max(0, num(c.system?.level, 1)), prestige: c.system?.subType === 'prestige', item: c }));
}
export const characterLevel = (sheet: any) => classLevelsOf(sheet).reduce((a, c) => a + c.level, 0);
export const scoreOf = (sheet: any, k: string) => num(sheet?.system?.abilities?.[k]?.value, 10);
export const classData = (data: Pf1Data, key: string): ClassData | undefined => data.classes.find((c) => c.key === slug(key) || slug(en(c.name)) === slug(key));
export const raceOf = (sheet: any) => itemsOf(sheet, 'race')[0];
/** The feats of a sheet by name ("Weapon Focus (longsword)" counts as Weapon Focus too). */
export function featNames(sheet: any): string[] {
  return itemsOf(sheet, 'feat').filter((f) => !f.system?.subType || f.system.subType === 'feat').map((f) => String(f.name));
}
const baseFeat = (n: string) => n.replace(/ \(.*\)$/, '');

/** The favoured classes of a sheet (keys): `system.aotm.favored`. */
export const favoredOf = (sheet: any): string[] => (Array.isArray(sheet?.system?.aotm?.favored) ? sheet.system.aotm.favored : []);

/** Sneak attack dice a sheet's classes give ("sneak attack +2d6" in their tables up to their levels). */
function sneakDice(sheet: any, data: Pf1Data): number {
  let n = 0;
  for (const c of classLevelsOf(sheet)) {
    const cd = classData(data, c.key);
    let best = 0;
    for (const r of cd?.rows.slice(0, c.level) || []) for (const [, name] of r.f) { const m = /sneak attack \+(\d+)d6/i.exec(name); if (m) best = Math.max(best, Number(m[1])); }
    n += best;
  }
  return n;
}

/** The casting of a sheet's classes: each caster's effective level (its own plus the prestige levels that advance it), caster level, highest spell level. */
export interface Caster { key: string; name: string; casting: CastingData; level: number; cl: number; maxLevel: number }
export function castersOf(sheet: any, data: Pf1Data): Caster[] {
  const have = classLevelsOf(sheet);
  const out: Caster[] = [];
  for (const c of have) {
    const cd = classData(data, c.key);
    const casting = (c.item.system?.aotm?.casting as CastingData) || cd?.casting;
    if (!casting) continue;
    let level = c.level;
    // prestige classes that advance this one ("+1 level of existing class")
    for (const p of have) {
      if (!p.prestige) continue;
      const adv = p.item.system?.aotm?.advance || classData(data, p.key)?.advance;
      const to: string[] = p.item.system?.aotm?.advances || [];
      if (!adv || !to.includes(c.key)) continue;
      level += adv.levels.filter((l: number) => l <= p.level).length;
    }
    const row = casting.perDay[Math.min(casting.perDay.length, Math.max(1, level)) - 1] || [];
    const mod = abilityMod(scoreOf(sheet, casting.ability));
    let maxLevel = -1;
    row.forEach((n, l) => { if (n > 0 || (n === 0 && (l === 0 || bonusSpells(mod, l) > 0)) || (l === 0 && casting.atWill0)) maxLevel = Math.max(maxLevel, l); });
    if (casting.atWill0 && maxLevel < 0 && (casting.known?.[level - 1]?.[0] ?? -1) > 0) maxLevel = 0;
    out.push({ key: c.key, name: c.name, casting, level, cl: Math.max(0, level - (casting.clOffset || 0)), maxLevel });
  }
  return out;
}

/** Bonus spells of a spell level (1–9) for an ability modifier (the PRD's Table: Ability Modifiers and Bonus Spells). */
export const bonusSpells = (mod: number, level: number) => (level < 1 || mod < level ? 0 : Math.floor((mod - level) / 4) + 1);

/**
 * Spells per day of a caster at its effective level: the table, plus bonus spells from the ability, plus a
 * domain or school slot; none of a level whose score is too low (10 + the spell level). −1: none of that level.
 */
export function spellsPerDay(casting: CastingData, level: number, score: number, opts: { domain?: boolean; school?: boolean } = {}): number[] {
  const row = casting.perDay[Math.min(casting.perDay.length, Math.max(1, level)) - 1] || [];
  const mod = abilityMod(score);
  return row.map((n, l) => {
    if (n < 0) return l === 0 && casting.atWill0 ? -1 : -1;
    if (score < 10 + l) return 0;
    return n + bonusSpells(mod, l) + (l >= 1 && (opts.domain || opts.school) ? 1 : 0);
  });
}

/** Spells known of a spontaneous caster (bard, sorcerer) at a level, by spell level (−1: none). */
export const spellsKnown = (casting: CastingData, level: number): number[] => casting.known?.[Math.min(casting.known.length, Math.max(1, level)) - 1] || [];

// ------------------------------------------------------------------------------- prerequisites

export interface ReqContext {
  scores: Record<string, number>; bab: number; level: number; feats: string[]; ranks: Record<string, number>; classLevels: Record<string, number>;
  casterLevel: number; casts: { arcane: number; divine: number; spontaneousArcane: number }; features: string[]; martial: boolean;
  alignment: string; spells: string[]; sneak: number; languages: string[];
}

/** What the prerequisites read of a sheet (its derived values: BAB, ranks, scores). */
export function reqContext(sheet: any, data: Pf1Data): ReqContext {
  const d = derivedValues('pf1e', sheet);
  const have = classLevelsOf(sheet);
  const casters = castersOf(sheet, data);
  const maxOf = (f: (c: Caster) => boolean) => casters.filter(f).reduce((a, c) => Math.max(a, c.maxLevel), -1);
  const features: string[] = [];
  for (const c of have) {
    const cd = classData(data, c.key);
    for (const r of cd?.rows.slice(0, c.level) || []) for (const [, n] of r.f) features.push(n.toLowerCase());
  }
  for (const f of itemsOf(sheet, 'feat')) if (f.system?.subType === 'classFeat' || f.system?.subType === 'racial') features.push(String(f.name).toLowerCase());
  const ranks: Record<string, number> = {};
  for (const [k, s] of Object.entries<any>(sheet?.system?.skills || {})) ranks[k] = num(s?.rank);
  return {
    scores: Object.fromEntries(ABILITIES.map((k) => [k, num(d[`system.abilities.${k}.total`], scoreOf(sheet, k))])),
    bab: num(d['system.attributes.bab.total']), level: characterLevel(sheet), feats: featNames(sheet), ranks,
    classLevels: Object.fromEntries(have.map((c) => [c.key, c.level])),
    casterLevel: casters.reduce((a, c) => Math.max(a, c.cl), 0),
    casts: { arcane: maxOf((c) => c.casting.tradition === 'arcane'), divine: maxOf((c) => c.casting.tradition === 'divine'), spontaneousArcane: maxOf((c) => c.casting.tradition === 'arcane' && c.casting.kind === 'spontaneous') },
    features, martial: have.some((c) => classData(data, c.key)?.prof.martial) || featNames(sheet).some((f) => baseFeat(f) === 'Martial Weapon Proficiency'),
    alignment: String(sheet?.system?.details?.alignment || ''), spells: itemsOf(sheet, 'spell').map((s) => String(s.name)), sneak: sneakDice(sheet, data),
    languages: Array.isArray(sheet?.system?.traits?.languages?.value) ? sheet.system.traits.languages.value : [],
  };
}

export interface ReqResult { ok: boolean; unmet: Clause[]; ask: Clause[] }

/** One clause: met (true), not met (false), or something only the GM can say (null). */
export function clauseMet(c: Clause, x: ReqContext): boolean | null {
  switch (c.k) {
    case 'ability': return num(x.scores[c['ability']]) >= c['min'];
    case 'bab': return x.bab >= c['min'];
    case 'feat': return x.feats.some((f) => baseFeat(f) === c['feat'] && (!c['detail'] || true));
    case 'ranks': return num(x.ranks[c['skill']]) >= c['min'];
    case 'ranksAny': return (c['skills'] as string[]).filter((k) => num(x.ranks[k]) >= c['min']).length >= c['n'];
    case 'caster': return x.casterLevel >= c['min'];
    case 'level': return x.level >= c['min'];
    case 'classLevel': return num(x.classLevels[c['cls']]) >= c['min'];
    case 'feature': return x.features.some((f) => f.includes(String(c['feature']).toLowerCase()));
    case 'casts': return (c['tradition'] === 'divine' ? x.casts.divine : x.casts.arcane) >= 0;
    case 'spellLevel': return (c['tradition'] === 'divine' ? x.casts.divine : x.casts.arcane) >= c['min'];
    case 'spontaneous': return x.casts.spontaneousArcane >= c['min'];
    case 'spell': return x.spells.includes(c['spell']);
    case 'martial': return x.martial;
    case 'sneak': return x.sneak >= c['dice'];
    case 'language': return x.languages.includes(c['language']);
    case 'alignment': return c['not'] ? !!x.alignment && !x.alignment.includes(c['not']) : c['has'] ? x.alignment.includes(c['has']) : true;
    case 'any': return (c['any'] as Clause[]).some((y) => clauseMet(y, x) === true);
    case 'weaponProf': return true;
    default: return null;
  }
}

export function checkReq(req: Clause[] | undefined, x: ReqContext): ReqResult {
  const unmet: Clause[] = [];
  const ask: Clause[] = [];
  for (const c of req || []) {
    const m = clauseMet(c, x);
    if (m === false) unmet.push(c);
    else if (m === null) ask.push(c);
  }
  return { ok: !unmet.length, unmet, ask };
}

/** A clause in words ("Str 13", "base attack bonus +6", "Stealth 5 ranks"). */
export function clauseText(c: Clause, data: Pf1Data, lang: string): string {
  const it = lang === 'it';
  const abil = (k: string) => words(data.core.abilities.find((a) => a.key === k)?.abbr, lang);
  const skill = (k: string) => words(data.core.skills.find((s) => s.key === k)?.name, lang);
  switch (c.k) {
    case 'ability': return `${abil(c['ability'])} ${c['min']}`;
    case 'bab': return it ? `bonus di attacco base +${c['min']}` : `base attack bonus +${c['min']}`;
    case 'feat': return `${c['feat']}${c['detail'] ? ` (${c['detail']})` : ''}`;
    case 'ranks': return it ? `${skill(c['skill'])}${c['detail'] ? ` (${c['detail']})` : ''} ${c['min']} ${c['min'] === 1 ? 'grado' : 'gradi'}` : `${skill(c['skill'])}${c['detail'] ? ` (${c['detail']})` : ''} ${c['min']} ${c['min'] === 1 ? 'rank' : 'ranks'}`;
    case 'ranksAny': return it ? `${c['n']} Conoscenze con ${c['min']} gradi ciascuna` : `${c['n']} Knowledge skills with ${c['min']} ranks each`;
    case 'caster': return it ? `livello dell’incantatore ${c['min']}` : `caster level ${c['min']}`;
    case 'level': return it ? `livello del personaggio ${c['min']}` : `character level ${c['min']}`;
    case 'classLevel': return `${words(classData(data, c['cls'])?.name, lang)} ${c['min']}`;
    case 'feature': return String(c['feature']);
    case 'casts': return it ? `lanciare incantesimi ${c['tradition'] === 'divine' ? 'divini' : 'arcani'}` : `cast ${c['tradition']} spells`;
    case 'spellLevel': return it ? `lanciare incantesimi ${c['tradition'] === 'divine' ? 'divini' : 'arcani'} di ${c['min']}° livello` : `cast ${ordinal(c['min'])}-level ${c['tradition']} spells`;
    case 'spontaneous': return it ? `lanciare incantesimi arcani di ${c['min']}° livello senza prepararli` : `cast ${ordinal(c['min'])}-level arcane spells without preparing them`;
    case 'spell': return it ? `lanciare ${c['spell']}` : `cast ${c['spell']}`;
    case 'martial': return it ? 'competenza in tutte le armi da guerra' : 'proficient with all martial weapons';
    case 'sneak': return it ? `attacco furtivo +${c['dice']}d6` : `sneak attack +${c['dice']}d6`;
    case 'language': return it ? `parlare ${c['language']}` : `speak ${c['language']}`;
    case 'alignment': return c['not'] === 'l' ? (it ? 'allineamento non legale' : 'any nonlawful alignment') : c['has'] === 'e' ? (it ? 'allineamento malvagio' : 'any evil alignment') : '';
    case 'any': return (c['any'] as Clause[]).map((y) => clauseText(y, data, lang)).join(it ? ' o ' : ' or ');
    default: return String(c['text'] ?? '');
  }
}
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

// ------------------------------------------------------------------------------- the plan of a level

export interface LevelPlan {
  cls: ClassData; newClass: boolean; classLevel: number; charLevel: number; first: boolean;
  hd: number; hpAverage: number; conMod: number;
  features: { key: string; name: string; text: string }[];
  /** Skill ranks before the favoured class's: class ranks + Int (at least 1), + the human's. */
  ranks: number; human: number; maxRanks: number; classSkills: string[];
  favored: boolean;
  feats: number; bonusFeat: boolean; abilityIncrease: boolean;
  choices: ChoiceData[];
  /** Spells to pick: cantrips and spells known by spell level (spontaneous), or the spellbook's new spells (a wizard). */
  spellsNew: Record<string, number>; spellbook: number; spellbookMax: number; spellbookCantrips: boolean;
  /** The class list the new spells come from (a prestige class: the list of the class it advances); '' for none. */
  spellList: string;
  /** A prestige class: its requirements; the casting classes its levels may advance. */
  req?: ReqResult; advanceOptions: string[];
  alignmentOk: boolean;
}

/** Classes a new level may be taken in: the sheet's, the core ones, the prestige ones (requirements apart). */
export function levelUpPlan(sheet: any, data: Pf1Data, key: string, opts: { creation?: boolean; race?: RaceData; favored?: string[]; advances?: string } = {}): LevelPlan | null {
  const cls = classData(data, key);
  if (!cls) return null;
  const have = classLevelsOf(sheet);
  const cur = have.find((c) => c.key === cls.key);
  const classLevel = (cur?.level ?? 0) + 1;
  const charLevel = characterLevel(sheet) + 1;
  if (classLevel > cls.max || charLevel > 20) return null;
  const row = cls.rows[classLevel - 1];
  const features = (row?.f || []).map(([k, name]) => ({ key: k, name, text: cls.features[k]?.text || '' }));
  const race = opts.race || raceFromSheet(sheet, data);
  const intMod = abilityMod(scoreOf(sheet, 'int'));
  const favored = opts.favored ?? favoredOf(sheet);
  const choices = [...(cls.choices?.[String(classLevel)] || [])].map((c) => ({ ...c, options: c.options || (c.group ? cls.groups?.[c.group] : undefined) }));
  // spells: spontaneous casters pick the new known spells; a wizard adds to the spellbook
  const spellsNew: Record<string, number> = {};
  let spellbook = 0;
  let spellbookMax = -1;
  const casting = cls.casting;
  if (casting?.kind === 'spontaneous' && casting.known) {
    const now = spellsKnown(casting, classLevel);
    const was = classLevel > 1 ? spellsKnown(casting, classLevel - 1) : [];
    now.forEach((n, l) => { const d = Math.max(0, n) - Math.max(0, was[l] ?? 0); if (d > 0) spellsNew[String(l)] = d; });
  }
  if (casting?.spellbook) {
    const row1 = casting.perDay[classLevel - 1] || [];
    spellbookMax = row1.reduce((a, n, l) => (n >= 0 ? l : a), 0);
    spellbook = classLevel === 1 ? 3 + Math.max(0, intMod) : 2;
  }
  // a prestige class advancing the spells of one the character has: the new known spells of that class
  const advanceOptions: string[] = [];
  if (cls.advance) {
    const casters = castersOf(sheet, data);
    for (const c of casters) {
      const trad = c.casting.tradition;
      if (cls.advance.kind === 'any' || cls.advance.kind === 'both' || cls.advance.kind === trad) advanceOptions.push(c.key);
    }
  }
  let spellList = casting?.list || '';
  // its new known spells (a sorcerer's, a bard's) come with the level it adds
  const to = advanceOptions.length === 1 ? advanceOptions[0] : opts.advances && advanceOptions.includes(opts.advances) ? opts.advances : '';
  if (cls.advance && to) {
    const target = classLevelsOf(sheet).find((c) => c.key === to);
    const tc = (target?.item.system?.aotm?.casting as CastingData) || classData(data, to)?.casting;
    if (tc) spellList = tc.list;
    if (cls.advance.levels.includes(classLevel) && tc?.kind === 'spontaneous' && tc.known) {
      const c = castersOf(sheet, data).find((x) => x.key === to);
      const now = spellsKnown(tc, (c?.level ?? 0) + 1);
      const was = spellsKnown(tc, c?.level ?? 0);
      now.forEach((n, l) => { const d = Math.max(0, n) - Math.max(0, was[l] ?? 0); if (d > 0) spellsNew[String(l)] = d; });
    }
  }
  let req: ReqResult | undefined;
  if (cls.cat === 'prestige' && !cur) req = checkReq(cls.req, reqContext(sheet, data));
  const align = String(sheet?.system?.details?.alignment || '');
  return {
    cls, newClass: !cur, classLevel, charLevel, first: charLevel === 1, hd: cls.hd, hpAverage: hpAverage(cls.hd), conMod: abilityMod(scoreOf(sheet, 'con')),
    features, ranks: Math.max(1, cls.ranks + intMod), human: race?.skilled ? 1 : 0, maxRanks: charLevel,
    classSkills: [...new Set([...cls.skills, ...have.flatMap((c) => Object.entries<any>(c.item.system?.classSkills || {}).filter(([, v]) => v === true).map(([k]) => k))])],
    favored: cls.cat !== 'prestige' && favored.includes(cls.key),
    feats: data.core.advancement.feats.includes(charLevel) ? 1 : 0, bonusFeat: !!cls.bonusFeats?.levels.includes(classLevel), abilityIncrease: data.core.advancement.ability.includes(charLevel),
    choices, spellsNew, spellbook, spellbookMax, spellbookCantrips: !!casting?.spellbook && classLevel === 1, spellList,
    req, advanceOptions, alignmentOk: !align || cls.align.ok.includes(align),
  };
}

function raceFromSheet(sheet: any, data: Pf1Data): RaceData | undefined {
  const r = raceOf(sheet);
  if (!r) return undefined;
  return data.core.races.find((x) => x.key === (r.system?.aotm?.key || slug(r.name)));
}

// ------------------------------------------------------------------------------- the player's choices

export interface LevelChoices {
  hp: { mode: 'avg' | 'roll'; roll?: number };
  /** The favoured class bonus of this level: a hit point or a skill rank. */
  fcb: 'hp' | 'skill' | '';
  /** Ranks added this level, by skill. */
  ranks: Record<string, number>;
  /** General feats (and the human's at 1st level), the class's bonus feats; a feat's chosen weapon, skill or school by feat. */
  feats: string[]; bonus: string[]; details: Record<string, string>;
  /** The +1 of every fourth level. */
  ability: string;
  /** Class choices by id (domains, bloodline, school, opposition schools, style, talents…). */
  picks: Record<string, string[]>;
  /** New spells by spell level ("0", "1"…) or `book` (a wizard's spellbook). */
  spells: Record<string, string[]>;
  /** A prestige class: the casting class its levels advance; the requirements the GM confirmed. */
  advances: string; confirmed: boolean;
  notes: Record<string, string>;
}
export const freshChoices = (): LevelChoices => ({ hp: { mode: 'avg' }, fcb: '', ranks: {}, feats: [], bonus: [], details: {}, ability: '', picks: {}, spells: {}, advances: '', confirmed: false, notes: {} });

/** The skill ranks of this level (the favoured class's included), and those spent. */
export function ranksBudget(plan: LevelPlan, ch: LevelChoices): { total: number; spent: number; left: number } {
  const total = plan.ranks + plan.human + (plan.favored && ch.fcb === 'skill' ? 1 : 0);
  const spent = Object.values(ch.ranks).reduce((a, n) => a + Math.max(0, num(n)), 0);
  return { total, spent, left: total - spent };
}

/** The number of general feats this level gives (the human's bonus feat at 1st level included). */
export function featCount(plan: LevelPlan, race?: RaceData): number {
  return plan.feats + (plan.first && race?.bonusFeat ? 1 : 0);
}

/** The bonus feats of the class this level (fighter: combat feats; monk: its list; ranger: its style's; wizard: metamagic or item creation). */
export function bonusFeatOptions(plan: LevelPlan, data: Pf1Data, sheet: any, ch: LevelChoices): { names: string[]; free: boolean } {
  const b = plan.cls.bonusFeats;
  if (!b || !plan.bonusFeat) return { names: [], free: false };
  const upTo = (lists: Record<string, string[]>, lv: number) => Object.entries(lists).filter(([l]) => Number(l) <= lv).flatMap(([, v]) => v);
  if (b.lists) return { names: upTo(b.lists, plan.classLevel), free: true };
  if (b.styles) {
    const style = ch.picks['style']?.[0] || sheet?.system?.aotm?.style || '';
    return { names: style && b.styles[style] ? upTo(b.styles[style], plan.classLevel) : [], free: true };
  }
  if (b.bloodline) {
    const bl = bloodlineOf(sheet, ch);
    const o = plan.cls.choices?.['1']?.find((c) => c.kind === 'bloodline')?.options?.find((x) => x.key === bl);
    return { names: (o?.['feats'] || []).map((f: string) => f.replace(/ \(.*$/, '')).filter((f: string) => data.feats.some((x) => x.name === f)), free: false };
  }
  return { names: data.feats.filter((f) => f.types.some((t) => b.types?.includes(t)) || b.also?.includes(f.name)).map((f) => f.name), free: false };
}
const bloodlineOf = (sheet: any, ch?: LevelChoices) => ch?.picks['bloodline']?.[0] || sheet?.system?.aotm?.bloodline || '';

/** A feat's availability: met, or the prerequisites it lacks; taken already (unless it can be taken again). */
export function featState(f: FeatData, x: ReqContext, taken: string[]): { ok: boolean; unmet: Clause[]; ask: Clause[]; taken: boolean } {
  const t = taken.some((n) => baseFeat(n) === f.name) && !f.multiple;
  const r = checkReq(f.req, x);
  return { ok: r.ok && !t, unmet: r.unmet, ask: r.ask, taken: t };
}

/** What is still missing, by step ('class', 'hp', 'ability', 'choices', 'skills', 'feats', 'spells'): empty when the level can be applied. */
export function missing(plan: LevelPlan, ch: LevelChoices, sheet: any, data: Pf1Data, race?: RaceData): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const add = (step: string, what: string) => (out[step] ??= []).push(what);
  if (plan.req && !plan.req.ok) add('class', 'requirements');
  if (plan.req?.ask.length && !ch.confirmed) add('class', 'confirm');
  if (plan.advanceOptions.length > 1 && !plan.advanceOptions.includes(ch.advances)) add('class', 'advances');
  if (!plan.first && ch.hp.mode === 'roll' && !(num(ch.hp.roll) >= 1 && num(ch.hp.roll) <= plan.hd)) add('hp', 'roll');
  if (plan.favored && !ch.fcb) add('hp', 'fcb');
  if (plan.abilityIncrease && !ABILITIES.includes(ch.ability)) add('ability', 'ability');
  for (const c of plan.choices) {
    const need = c.kind === 'opposition' && ch.picks['school']?.[0] === 'universalist' ? 0 : c.count;
    if (need && (ch.picks[c.id] || []).length !== need) add('choices', c.id);
  }
  const b = ranksBudget(plan, ch);
  if (b.left !== 0) add('skills', b.left > 0 ? 'left' : 'over');
  for (const [k, n] of Object.entries(ch.ranks)) if (num(sheet?.system?.skills?.[k]?.rank) + num(n) > plan.maxRanks) add('skills', `max:${k}`);
  const fc = featCount(plan, race);
  if (ch.feats.length !== fc) add('feats', 'feats');
  if (plan.bonusFeat && bonusFeatOptions(plan, data, sheet, ch).names.length && ch.bonus.length !== 1) add('feats', 'bonus');
  for (const f of [...ch.feats, ...ch.bonus]) { const fd = data.feats.find((x) => x.name === f); if (fd?.pick && !String(ch.details[f] || '').trim()) add('feats', `detail:${f}`); }
  for (const [l, n] of Object.entries(plan.spellsNew)) if ((ch.spells[l] || []).length !== n) add('spells', l);
  const bookNeed = Math.min(plan.spellbook, spellbookOptions(plan, data, sheet, ch).length);
  if (plan.spellbook && (ch.spells['book'] || []).length !== bookNeed) add('spells', 'book');
  return out;
}

/** The spells a wizard may add to the spellbook this level: of the levels it can cast, not in the book yet (not opposition cantrips). */
export function spellbookOptions(plan: LevelPlan, data: Pf1Data, sheet: any, ch: LevelChoices): SpellData[] {
  if (!plan.spellbook) return [];
  const known = new Set(itemsOf(sheet, 'spell').map((s) => s.name));
  const minLevel = 1;
  return data.spells.filter((s) => { const l = s.levels[plan.cls.casting!.list]; return l !== undefined && l >= minLevel && l <= plan.spellbookMax && !known.has(s.name); });
  void ch;
}

/** A spontaneous caster's new known spells of one level: the class's list, not known yet. */
export function knownOptions(plan: LevelPlan, data: Pf1Data, sheet: any, level: number): SpellData[] {
  const list = plan.spellList;
  if (!list) return [];
  const known = new Set(itemsOf(sheet, 'spell').map((s) => s.name));
  return data.spells.filter((s) => s.levels[list] === level && !known.has(s.name));
}

// ------------------------------------------------------------------------------- applying a level

/** Hit points a level adds before Constitution: the first character level's die at its highest, else the average or the face rolled. */
export const hpFace = (plan: LevelPlan, ch: LevelChoices) => (plan.first ? plan.hd : ch.hp.mode === 'roll' ? num(ch.hp.roll, plan.hpAverage) : plan.hpAverage);
/** What the level adds to the maximum (at least 1 before the favoured class's). */
export const hpGainOf = (plan: LevelPlan, ch: LevelChoices) => Math.max(1, hpFace(plan, ch) + plan.conMod) + (plan.favored && ch.fcb === 'hp' ? 1 : 0);

function featureItem(name: string, subType: string, text: string, extra: Record<string, any> = {}): any {
  return { type: 'feat', name, system: { subType, description: { value: text || '' }, ...extra } };
}
function spellItem(s: SpellData, cls: string, book: string, extra: Record<string, any> = {}): any {
  return {
    type: 'spell', name: s.name,
    system: { level: s.levels[cls] ?? 0, school: s.school, subschool: s.sub || '', spellbook: book, description: { value: s.text }, aotm: { class: cls, time: s.time, comp: s.comp, range: s.range, duration: s.dur, save: s.save, sr: s.sr }, ...extra },
  };
}
const BOOKS = ['primary', 'secondary', 'tertiary', 'spelllike'];

/** The sheet as it is, without its level-up snapshot: what an undo brings back. */
function snapshotOf(sheet: any): any {
  const s = clone(sheet);
  if (s?.system?.aotm?.levelUp) delete s.system.aotm.levelUp;
  return { name: s.name, system: s.system, items: s.items };
}

/**
 * The sheet with the level applied: the class item (a new one with its progressions, class skills, casting
 * table), its level and hit points, the favoured class bonus, skill ranks, the ability increase, feats, the
 * level's class features and choices as feat items (with the player's notes), new spells; current hit points
 * grow with the maximum. The sheet as it was is kept in `system.aotm.levelUp.before` (one level back).
 */
export function applyLevel(sheet: any, plan: LevelPlan, ch: LevelChoices, data: Pf1Data, opts: { lang?: string; snapshot?: boolean } = {}): any {
  const before = derivedValues('pf1e', sheet);
  const out = clone(sheet);
  out.items ??= [];
  out.system ??= {};
  const cls = plan.cls;
  const label = `${en(cls.name)} ${plan.classLevel}`;
  // ---- the ability increase comes first (the PRD's order), then the class
  if (plan.abilityIncrease && ABILITIES.includes(ch.ability)) {
    out.system.abilities ??= {};
    out.system.abilities[ch.ability] ??= { value: 10 };
    out.system.abilities[ch.ability].value = num(out.system.abilities[ch.ability].value, 10) + 1;
  }
  let item = out.items.find((i: any) => i?.type === 'class' && String(i.system?.tag || slug(i.name)) === cls.key);
  if (!item) {
    const book = cls.casting ? BOOKS[classLevelsOf(out).filter((c) => c.item.system?.aotm?.book).length] || 'spelllike' : undefined;
    item = {
      type: 'class', name: en(cls.name),
      system: {
        tag: cls.key, subType: cls.cat === 'prestige' ? 'prestige' : 'base', level: 0, hd: cls.hd, hp: 0, bab: cls.bab,
        savingThrows: { fort: { value: cls.saves['fort'] }, ref: { value: cls.saves['ref'] }, will: { value: cls.saves['will'] } },
        skillsPerLevel: cls.ranks, classSkills: Object.fromEntries(cls.skills.map((k) => [k, true])),
        fc: { hp: { value: 0 }, skill: { value: 0 }, alt: { value: 0 } },
        aotm: { key: cls.key, hpRolls: [], ...(cls.casting ? { casting: cls.casting, book } : {}), ...(cls.advance ? { advance: cls.advance, advances: [] } : {}) },
      },
    };
    out.items.push(item);
    if (cls.casting && book) {
      out.system.attributes ??= {};
      out.system.attributes.spells ??= {};
      out.system.attributes.spells.spellbooks ??= {};
      out.system.attributes.spells.spellbooks[book] = { ...(out.system.attributes.spells.spellbooks[book] || {}), inUse: true, class: cls.key, ability: cls.casting.ability, kind: cls.casting.kind, name: en(cls.name) };
    }
  }
  item.system.level = plan.classLevel;
  const face = hpFace(plan, ch);
  item.system.hp = num(item.system.hp) + face;
  item.system.aotm ??= {};
  item.system.aotm.hpRolls = [...(Array.isArray(item.system.aotm.hpRolls) ? item.system.aotm.hpRolls : []), plan.first ? 'max' : ch.hp.mode === 'roll' ? face : 'avg'];
  if (plan.favored && ch.fcb) {
    item.system.fc ??= { hp: { value: 0 }, skill: { value: 0 }, alt: { value: 0 } };
    const k = ch.fcb === 'hp' ? 'hp' : 'skill';
    item.system.fc[k] = { value: num(item.system.fc[k]?.value) + 1 };
  }
  // a prestige class's casting: the class it advances
  if (cls.advance) {
    const to = plan.advanceOptions.length === 1 ? plan.advanceOptions[0] : ch.advances;
    if (to && !(item.system.aotm.advances || []).includes(to)) item.system.aotm.advances = [...(item.system.aotm.advances || []), to];
  }
  // ---- skill ranks
  out.system.skills ??= {};
  for (const [k, n] of Object.entries(ch.ranks)) {
    if (!num(n)) continue;
    out.system.skills[k] ??= {};
    out.system.skills[k].rank = num(out.system.skills[k].rank) + num(n);
  }
  // ---- feats
  const it = opts.lang === 'it';
  const featItem = (name: string, source: string) => {
    const f = data.feats.find((x) => x.name === name);
    const detail = String(ch.details[name] || '').trim();
    return featureItem(detail ? `${name} (${detail})` : name, 'feat', f?.text || '', { aotm: { source, notes: ch.notes[name] || '' } });
  };
  for (const f of ch.feats) out.items.push(featItem(f, plan.first ? (it ? 'livello 1' : 'level 1') : `${it ? 'livello' : 'level'} ${plan.charLevel}`));
  for (const f of ch.bonus) out.items.push(featItem(f, `${label} (${it ? 'talento bonus' : 'bonus feat'})`));
  // ---- class features (the choices' own come with the choice)
  const chosenKinds = new Set(plan.choices.map((c) => c.kind));
  const skipFeature = (name: string) => /^bonus (combat )?feat$|^combat style feat$|^bloodline feat$/i.test(name) || (chosenKinds.has('domain') && /^domains$/i.test(name)) || (chosenKinds.has('talent') && /^(rage power|rogue talent|advanced talents)$/i.test(name.replace(/ \(.*$/, '')));
  for (const f of plan.features) {
    if (skipFeature(f.name)) continue;
    out.items.push(featureItem(f.name.charAt(0).toUpperCase() + f.name.slice(1), 'classFeat', f.text, { aotm: { source: label, notes: ch.notes[f.name] || '' } }));
  }
  // ---- class choices
  for (const c of plan.choices) {
    const picks = ch.picks[c.id] || [];
    if (!picks.length) continue;
    const opts2 = c.options || [];
    for (const k of picks) {
      const o = opts2.find((x) => x.key === k);
      const name = c.kind === 'favoredEnemy' ? `Favored Enemy (${k})` : c.kind === 'opposition' ? `Opposition School (${o?.name.replace(/ School$/, '') || k})` : c.kind === 'bond' ? `Arcane Bond (${k})` : o?.name || k;
      const parts = [o?.text || ''];
      if (o?.['spells'] && !Array.isArray(o['spells'])) parts.push(`Domain spells: ${Object.entries(o['spells']).map(([l, s]) => `${l}: ${s}`).join(', ')}`);
      if (Array.isArray(o?.['spells'])) parts.push(`Bonus spells: ${o!['spells'].join(', ')}`);
      if (o?.['arcana']) parts.push(`Bloodline arcana: ${o['arcana']}`);
      out.items.push(featureItem(name, 'classFeat', parts.filter(Boolean).join(' · '), { aotm: { source: label, choice: c.kind, key: k, notes: ch.notes[c.id] || '' } }));
      for (const p of (o?.['powers'] || []) as { name: string; text: string; levels?: number[] }[]) {
        if (p.levels && p.levels.length && !p.levels.includes(plan.classLevel)) continue;
        out.items.push(featureItem(p.name, 'classFeat', p.text, { aotm: { source: `${name} (${label})` } }));
      }
    }
    if (c.kind === 'bloodline') {
      out.system.aotm ??= {};
      out.system.aotm.bloodline = picks[0];
      const sk = c.options?.find((x) => x.key === picks[0])?.['skill'];
      if (sk) item.system.classSkills = { ...(item.system.classSkills || {}), [sk]: true };
    }
    if (c.kind === 'style') { out.system.aotm ??= {}; out.system.aotm.style = picks[0]; }
    if (c.kind === 'school') {
      out.system.aotm ??= {};
      out.system.aotm.school = picks[0];
      if (picks[0] === 'universalist' && item.system.aotm.casting) item.system.aotm.casting = { ...item.system.aotm.casting, schoolSlot: false };
    }
    if (c.kind === 'domain' || (c.kind === 'natureBond' && picks[0] !== 'Animal companion')) { out.system.aotm ??= {}; out.system.aotm.domains = [...(out.system.aotm.domains || []), ...picks]; }
  }
  // the sorcerer's bloodline powers at later levels
  const bl = out.system.aotm?.bloodline;
  if (bl && cls.key === 'sorcerer' && plan.classLevel > 1) {
    const o = cls.choices?.['1']?.find((c) => c.kind === 'bloodline')?.options?.find((x) => x.key === bl);
    for (const p of (o?.['powers'] || []) as { name: string; text: string; levels?: number[] }[]) if (p.levels?.includes(plan.classLevel)) out.items.push(featureItem(p.name, 'classFeat', p.text, { aotm: { source: `${bl} (${label})` } }));
  }
  // ---- spells
  const list = cls.casting?.list;
  const bookOf = (key: string) => out.items.find((i: any) => i?.type === 'class' && String(i.system?.tag) === key)?.system?.aotm?.book || 'primary';
  if (list) {
    const book = bookOf(cls.key);
    if (plan.spellbookCantrips) {
      const opp = new Set(ch.picks['opposition'] || []);
      for (const s of data.spells) if (s.levels[list] === 0 && !opp.has(s.school)) out.items.push(spellItem(s, list, book));
    }
    for (const [lv, names] of Object.entries(ch.spells)) {
      void lv;
      for (const n of names) { const s = data.spells.find((x) => x.name === n); if (s) out.items.push(spellItem(s, list, book)); }
    }
  }
  // a prestige level that advances a spontaneous caster: the new known spells go to that class
  if (!list && cls.advance && plan.spellList) {
    const to = plan.advanceOptions.length === 1 ? plan.advanceOptions[0] : ch.advances;
    for (const names of Object.values(ch.spells)) for (const n of names) { const s = data.spells.find((x) => x.name === n); if (s) out.items.push(spellItem(s, plan.spellList, bookOf(to))); }
  }
  // ---- current hit points grow with the maximum
  const after = derivedValues('pf1e', out);
  out.system.attributes ??= {};
  out.system.attributes.hp ??= {};
  const gain = num(after['system.attributes.hp.max']) - num(before['system.attributes.hp.max']);
  const v = out.system.attributes.hp.value;
  if (v !== null && v !== undefined && v !== '') out.system.attributes.hp.value = num(v) + Math.max(0, gain);
  out.system.details ??= {};
  out.system.details.level = { ...(out.system.details.level || {}), value: characterLevel(out) };
  if (opts.snapshot !== false) {
    out.system.aotm ??= {};
    out.system.aotm.levelUp = { label, at: new Date().toISOString(), before: snapshotOf(sheet) };
  }
  return out;
}

/** The last level-up a sheet can undo ("Fighter 5"), or ''. */
export function undoLabel(sheet: any): string {
  const u = sheet?.system?.aotm?.levelUp;
  return u?.before && typeof u.label === 'string' ? u.label : '';
}

/** The sheet as it was before its last level-up; null when there is none. */
export function undoLevelUp(sheet: any): any | null {
  const u = sheet?.system?.aotm?.levelUp;
  if (!u?.before) return null;
  const out = clone(sheet);
  out.system = clone(u.before.system);
  out.items = clone(u.before.items);
  if (u.before.name) out.name = u.before.name;
  return out;
}

/** The numbers of the review, before and after. */
export function reviewNumbers(sheet: any, next: any): { key: string; before: any; after: any }[] {
  const a = derivedValues('pf1e', sheet);
  const b = derivedValues('pf1e', next);
  const rows = [
    ['level', 'system.details.level.value'], ['classes', 'system.aotm.classText'], ['hp', 'system.attributes.hp.max'], ['bab', 'system.attributes.bab.total'],
    ['fort', 'system.attributes.savingThrows.fort.total'], ['ref', 'system.attributes.savingThrows.ref.total'], ['will', 'system.attributes.savingThrows.will.total'],
    ['cmb', 'system.attributes.cmb.total'], ['cmd', 'system.attributes.cmd.total'], ['ac', 'system.attributes.ac.normal.total'], ['init', 'system.attributes.init.total'],
    ['speed', 'system.attributes.speed.land.total'], ['spells', 'system.aotm.spellText'],
  ].map(([key, p]) => ({ key, before: a[p], after: b[p] }));
  for (const k of ABILITIES) rows.push({ key: `abl.${k}`, before: sheet?.system?.abilities?.[k]?.value, after: next?.system?.abilities?.[k]?.value });
  return rows.filter((r) => r.key !== 'spells' || r.before || r.after);
}

// ------------------------------------------------------------------------------- a new character

export interface CreationChoices {
  name: string; gender: string; age: string; deity: string; alignment: string;
  method: 'points' | 'roll' | 'manual' | ''; pool: number; points: Record<string, number>; rolled: number[]; rolls: string[]; assign: Record<string, number>; manual: Record<string, number>;
  race: string; flex: string; cls: string; favored: string[];
  languages: string[]; equipment: 'kit' | 'gold' | ''; gold?: number; goldRoll?: string;
  level: LevelChoices;
}
export const freshCreation = (): CreationChoices => ({
  name: '', gender: '', age: '', deity: '', alignment: '', method: '', pool: 15, points: Object.fromEntries(ABILITIES.map((k) => [k, 10])), rolled: [], rolls: [], assign: {}, manual: {},
  race: '', flex: '', cls: '', favored: [], languages: [], equipment: '', level: freshChoices(),
});

/** The six scores before the race, as the method gives them (null where one is missing). */
export function baseScores(cr: CreationChoices): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of ABILITIES) {
    let v: any;
    if (cr.method === 'points') v = cr.points[k];
    else if (cr.method === 'roll') { const i = cr.assign[k]; v = Number.isInteger(i) ? cr.rolled[i] : undefined; }
    else if (cr.method === 'manual') v = cr.manual[k];
    if (Number.isFinite(Number(v)) && v !== '' && v !== null) out[k] = Number(v);
  }
  return out;
}

export function abilitiesOk(cr: CreationChoices, data: Pf1Data): boolean {
  if (cr.method === 'points') return pointBuy(cr.points, data.core.pointBuy.costs, cr.pool).ok;
  if (cr.method === 'roll') { const used = ABILITIES.map((k) => cr.assign[k]); return cr.rolled.length === 6 && used.every((i) => Number.isInteger(i) && i >= 0 && i < 6) && new Set(used).size === 6; }
  if (cr.method === 'manual') return ABILITIES.every((k) => Number.isInteger(Number(cr.manual[k])) && cr.manual[k] >= 3 && cr.manual[k] <= 18);
  return false;
}

/** The starting gear of a class's kit as sheet items (armour and shields worn), its cost, and the gold left of the average wealth. */
export function kitItems(cls: ClassData, data: Pf1Data): { items: any[]; cost: number; left: number } {
  const items: any[] = [];
  let cost = 0;
  for (const [n, q] of cls.kit || []) {
    const it = gearItem(n, q, data);
    if (!it) continue;
    items.push(it.item);
    cost += it.cost * q;
  }
  const outfit = gearItem("Explorer's outfit", 1, data);
  if (outfit) items.push({ ...outfit.item, system: { ...outfit.item.system, equipped: true, price: 0, aotm: { note: 'free starting outfit' } } });
  return { items, cost: Math.round(cost * 100) / 100, left: Math.round(((cls.wealth?.avg ?? 0) - cost) * 100) / 100 };
}

/** One item of the price lists as a sheet item: a weapon, armour or a shield (worn), or gear. */
export function gearItem(name: string, qty: number, data: Pf1Data): { item: any; cost: number } | null {
  const w = data.equipment.weapons.find((x) => x.name === name);
  if (w) return { cost: w.cost, item: { type: 'weapon', name, system: { quantity: qty, weight: { value: w.weight }, price: w.cost, weaponSubtype: w.cat, proficient: true, aotm: { damage: w.dmgM, damageSmall: w.dmgS, critical: w.crit, range: w.range, type: w.type, special: w.special, prof: w.prof } } } };
  const a = data.equipment.armor.find((x) => x.name === name);
  if (a) return { cost: a.cost, item: { type: 'equipment', name, system: { subType: a.cat === 'shield' ? 'shield' : 'armor', equipped: true, quantity: qty, weight: { value: a.weight }, price: a.cost, armor: { value: a.bonus, ...(a.maxDex !== null ? { dex: a.maxDex } : {}), acp: a.acp }, spellFailure: a.asf, aotm: { category: a.cat, speed30: a.speed30, speed20: a.speed20 } } } };
  const g = data.equipment.gear.find((x) => x.name === name);
  if (g) return { cost: g.cost, item: { type: 'loot', name, system: { quantity: qty, weight: { value: g.weight }, price: g.cost } } };
  return null;
}

/** Bonus languages a new character may choose: Int modifier many, from the race's list (a human's: any). */
export function languageOptions(race: RaceData | undefined, data: Pf1Data): { options: string[]; count: number; fixed: string[] } {
  if (!race) return { options: [], count: 0, fixed: [] };
  const fixed = race.languages;
  const options = (race.bonusLanguages === 'any' ? data.core.languages : race.bonusLanguages).filter((l) => !fixed.includes(l));
  return { options, count: 0, fixed };
}

/** A character before its first level: the template, the race, the six scores, the details. */
export function baseCharacter(template: any, cr: CreationChoices, data: Pf1Data, lang = 'en'): any {
  const out = clone(template || {});
  out.name = cr.name.trim();
  out.type = 'character';
  out.system ??= {};
  out.items = Array.isArray(out.items) ? out.items.filter((i: any) => i?.type !== 'race' && i?.type !== 'class') : [];
  const race = data.core.races.find((r) => r.key === cr.race);
  const scores = racialScores(baseScores(cr), race, cr.flex);
  out.system.abilities ??= {};
  for (const k of ABILITIES) out.system.abilities[k] = { ...(out.system.abilities[k] || {}), value: scores[k] ?? 10 };
  out.system.details = { ...(out.system.details || {}), alignment: cr.alignment, deity: cr.deity.trim(), gender: cr.gender.trim(), age: cr.age.trim(), xp: { value: 0 } };
  out.system.traits = { ...(out.system.traits || {}), size: race?.size || 'med', languages: { value: [...(race?.languages || []), ...cr.languages.filter((l) => !(race?.languages || []).includes(l))] } };
  out.system.attributes ??= {};
  out.system.attributes.speed = { ...(out.system.attributes.speed || {}), land: { base: race?.speed ?? 30 } };
  out.system.aotm = { ...(out.system.aotm || {}), favored: [...cr.favored], method: cr.method === 'points' ? `point buy ${cr.pool}` : cr.method === 'roll' ? '4d6 drop lowest' : 'typed' };
  if (race) {
    out.items.push({ type: 'race', name: en(race.name), system: { size: race.size, speeds: { land: race.speed }, changes: race.traits.flatMap((t) => t.changes), aotm: { key: race.key, steady: race.steady } } });
    for (const t of race.traits) out.items.push(featureItem(t.name, 'racial', t.text, { aotm: { source: en(race.name) } }));
  }
  void lang;
  return out;
}

/** The new character: its first level applied on the base, then the equipment and gold; no level-up snapshot. */
export function buildCharacter(template: any, cr: CreationChoices, data: Pf1Data, lang = 'en'): any {
  const base = baseCharacter(template, cr, data, lang);
  const race = data.core.races.find((r) => r.key === cr.race);
  const plan = levelUpPlan(base, data, cr.cls, { creation: true, race, favored: cr.favored });
  if (!plan) return base;
  const out = applyLevel(base, plan, cr.level, data, { lang, snapshot: false });
  const cls = plan.cls;
  out.system.currency = { pp: 0, gp: 0, sp: 0, cp: 0, ...(out.system.currency || {}) };
  let gold = 0;
  if (cr.equipment === 'kit' && cls.kit) {
    const k = kitItems(cls, data);
    out.items.push(...k.items);
    gold = k.left;
  } else if (cr.equipment === 'gold') gold = num(cr.gold, cls.wealth?.avg ?? 0);
  const cp = Math.round(gold * 100);
  out.system.currency.gp = Math.floor(cp / 100);
  out.system.currency.sp = Math.floor((cp % 100) / 10);
  out.system.currency.cp = cp % 10;
  // hit points start full
  const d = derivedValues('pf1e', out);
  out.system.attributes.hp = { ...(out.system.attributes.hp || {}), value: d['system.attributes.hp.max'], temp: 0, nonlethal: 0 };
  if (out.system.aotm?.levelUp) delete out.system.aotm.levelUp;
  return out;
}

/** The numbers a new character works out to (the review), from the sheet buildCharacter makes. */
export function creationNumbers(sheet: any): Record<string, any> {
  return derivedValues('pf1e', sheet);
}
