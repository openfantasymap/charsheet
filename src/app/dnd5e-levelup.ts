/**
 * Levelling up a 5e character (levels 2–20), as pure logic: what the next level in a class brings
 * (from the edition's level tables, dnd5e-levels.ts), what the player still has to choose, the
 * sheet with the level applied, and the sheet as it was before (one snapshot, for an undo).
 *
 * Rules from the System Reference Document 5.2 (the 2024 rules) and 5.1 (the 2014 rules), both
 * CC BY 4.0: multiclassing prerequisites (13 in the primary abilities), hit points (the die rolled
 * or its average, the Constitution modifier), the proficiency bonus by character level, spell
 * slots for one class or several (the Multiclass Spellcaster table; Pact Magic apart), the
 * Ability Score Improvement (+2 or +1/+1, not above 20) or a feat, Epic Boons (to 30).
 * No Angular.
 */
import type { ClassLevels, LevelChoice, LevelFeat, LevelOption, LevelRow, LevelsData } from './dnd5e-levels';
import { derivedValues } from './derive';
import { dnd5eEdition } from './derive-dnd5e';

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const num = (v: any, d = 0): number => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const slug = (s: any) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const itemsOf = (sheet: any, type: string): any[] => (Array.isArray(sheet?.items) ? sheet.items.filter((i: any) => i?.type === type) : []);
const mod = (score: number) => Math.floor((num(score, 10) - 10) / 2);

/** The average of a hit die, as the rules round it: half the die plus one (a d10 gives 6). */
export const hpAverage = (die: number) => Math.floor(die / 2) + 1;

/** A sheet's classes and their levels, in the order of its class items. */
export function classLevelsOf(sheet: any): { name: string; levels: number }[] {
  return itemsOf(sheet, 'class').map((c) => ({ name: String(c.name ?? ''), levels: Math.max(0, num(c.system?.levels, 1)) }));
}

export const characterLevel = (sheet: any) => classLevelsOf(sheet).reduce((a, c) => a + c.levels, 0);

/** An ability score of the sheet (10 when it has none). */
export const scoreOf = (sheet: any, k: string) => num(sheet?.system?.abilities?.[k]?.value, 10);

/** The level tables of a class, by its name (any case). */
export function classData(data: LevelsData, name: string): ClassLevels | undefined {
  return data.classes.find((c) => slug(c.name) === slug(name));
}

/**
 * Multiclassing: a score of 13 in the primary ability of the new class and of each class you have
 * (Fighter: Strength or Dexterity; Monk: Dexterity and Wisdom). Levelling a class you have needs nothing.
 */
export function multiclassCheck(sheet: any, data: LevelsData, className: string): { ok: boolean; needs: { cls: string; abilities: string[]; any: boolean }[] } {
  const have = classLevelsOf(sheet);
  if (have.some((c) => slug(c.name) === slug(className))) return { ok: true, needs: [] };
  const needs: { cls: string; abilities: string[]; any: boolean }[] = [];
  for (const name of [className, ...have.map((c) => c.name)]) {
    const cd = classData(data, name);
    if (!cd) continue;
    const meets = (k: string) => scoreOf(sheet, k) >= 13;
    const ok = cd.primaryAny ? cd.primary.some(meets) : cd.primary.every(meets);
    if (!ok) needs.push({ cls: cd.name, abilities: cd.primary, any: cd.primaryAny });
  }
  return { ok: needs.length === 0, needs };
}

/** The highest spell level a class's own table gives slots of at a class level (pact slots for a warlock). */
export function maxSpellLevel(cls: ClassLevels | undefined, level: number): number {
  const row = cls?.rows[Math.min(20, Math.max(1, level)) - 1];
  if (!row) return 0;
  if (row.pact) return row.pact[1];
  return row.slots.length;
}

/**
 * Spell slots for a set of classes: one spellcasting class follows its own table; several use the
 * Multiclass Spellcaster table at the caster level (full casters' levels plus half casters' halved:
 * rounded up in the 2024 rules, down in 2014). Pact Magic slots are apart.
 */
export function slotsFor(classes: { name: string; levels: number }[], data: LevelsData): { slots: number[]; pact?: [number, number] } {
  const casters = classes.map((c) => ({ ...c, cd: classData(data, c.name) })).filter((c) => c.cd && c.levels > 0);
  const spell = casters.filter((c) => c.cd!.progression === 'full' || c.cd!.progression === 'half');
  let slots: number[] = [];
  if (spell.length === 1) slots = [...(spell[0].cd!.rows[Math.min(20, spell[0].levels) - 1]?.slots || [])];
  else if (spell.length > 1) {
    const full = spell.filter((c) => c.cd!.progression === 'full').reduce((a, c) => a + c.levels, 0);
    const half = spell.filter((c) => c.cd!.progression === 'half').reduce((a, c) => a + c.levels, 0);
    const cl = full + (data.edition === '2014' ? Math.floor(half / 2) : Math.ceil(half / 2));
    slots = cl > 0 ? [...data.multiclassSlots[Math.min(20, cl) - 1]] : [];
  }
  const pact = casters.find((c) => c.cd!.progression === 'pact');
  const out: { slots: number[]; pact?: [number, number] } = { slots };
  if (pact) { const r = pact.cd!.rows[Math.min(20, pact.levels) - 1]; if (r?.pact) out.pact = [...r.pact] as [number, number]; }
  return out;
}

/** What the creation data says of a class's level 1 (the multiclass first level): its option, mastery, expertise, features. */
export interface ClassStart { option?: { id?: string; label: any; help?: any; count: number; options: any[] }; mastery?: { count: number; options: any[]; help?: any }; expertise?: number; grants?: any[]; alwaysPrepared?: string[]; cantrips?: number }

/** The plan of one level-up: everything the next level in `className` brings. */
export interface LevelPlan {
  edition: '2024' | '2014';
  className: string;
  cls: ClassLevels;
  newClass: boolean;
  /** The class's level after it, and the character's. */
  classLevel: number;
  charLevel: number;
  row: LevelRow;
  prev?: LevelRow;
  hd: number;
  /** Hit points: the die's average, the Constitution modifier now, the bonuses per level (Dwarven Toughness…). */
  hpAverage: number;
  conMod: number;
  hpBonus: { name: string; n: number }[];
  /** The features the level brings, by name (the subclass's at this level among them). */
  features: { name: string; from: 'class' | 'subclass' }[];
  /** The subclass is chosen at this level (the SRD's one). */
  subclass?: { name: string; features: string[] };
  /** The subclass the character has (or gets now) in this class. */
  subclassName?: string;
  asi: boolean;
  epicBoon: boolean;
  /** The data's choices at this level (fighting style, expertise, metamagic …), the subclass's included. */
  choices: LevelChoice[];
  /** How many more of each: weapon mastery kinds, invocations, cantrips, prepared (or known) spells, spellbook spells. */
  mastery: number;
  invocations: number;
  cantrips: number;
  spells: number;
  spellbook: number;
  /** The highest spell level the class can prepare after the level. */
  maxSpellLevel: number;
  /** Spells the subclass has always prepared from this level on. */
  alwaysPrepared: string[];
  pbBefore: number;
  pbAfter: number;
  slotsBefore: { slots: number[]; pact?: [number, number] };
  slotsAfter: { slots: number[]; pact?: [number, number] };
  /** A first level in a new class: what it gives (proficiencies, its level 1 option…). */
  multiclass?: ClassLevels['multiclass'];
  start?: ClassStart;
  /** The prepared count of a formula caster (2014 cleric, druid, paladin, wizard) before and after (the ability modifier as it is now). */
  formula?: { before: number; after: number; ability: string };
}

/** The subclass a sheet has for a class: a `subclass` item (Foundry) of that class, or the one recorded by a level-up. */
export function subclassOf(sheet: any, className: string): string {
  const it = itemsOf(sheet, 'subclass').find((s) => slug(s.system?.classIdentifier) === slug(className));
  return it?.name || '';
}

/** Feature names to leave out of the features list (the wizard asks for them in their own steps). */
const HANDLED = /^(Ability Score Improvement|Epic Boon|Subclass feature|\w+ Subclass|Fighting Style|Additional Fighting Style|Eldritch Invocations|Metamagic|Expertise|Weapon Mastery)$/;

/** The plan of the next level in `className` (a class the sheet has, or a new one). */
export function levelUpPlan(sheet: any, data: LevelsData, className: string, start?: ClassStart): LevelPlan | null {
  const cls = classData(data, className);
  if (!cls) return null;
  const have = classLevelsOf(sheet);
  const cur = have.find((c) => slug(c.name) === slug(cls.name));
  const classLevel = (cur?.levels ?? 0) + 1;
  const charLevel = characterLevel(sheet) + 1;
  if (classLevel > 20 || charLevel > 20) return null;
  const row = cls.rows[classLevel - 1];
  const prev = classLevel > 1 ? cls.rows[classLevel - 2] : undefined;
  const conMod = mod(scoreOf(sheet, 'con'));
  const feats = new Set(itemsOf(sheet, 'feat').map((f) => slug(f.name)));
  const hpBonus: { name: string; n: number }[] = [];
  if (feats.has('dwarven-toughness')) hpBonus.push({ name: 'Dwarven Toughness', n: 1 });
  if (slug(cls.name) === 'sorcerer' && feats.has('draconic-resilience')) hpBonus.push({ name: 'Draconic Resilience', n: 1 });
  const sub = subclassOf(sheet, cls.name);
  const getsSub = classLevel === cls.subclassLevel;
  const subName = sub || (classLevel >= cls.subclassLevel ? cls.subclass.name : '');
  const subFeatures = subName === cls.subclass.name ? cls.subclass.features[String(classLevel)] || [] : [];
  // 2024 Draconic Resilience comes at sorcerer level 3 with +3 hit points (then +1 a level): the level that brings it adds 3
  if (getsSub && subFeatures.includes('Draconic Resilience')) hpBonus.push({ name: 'Draconic Resilience', n: data.edition === '2014' ? classLevel : 3 });
  const features: { name: string; from: 'class' | 'subclass' }[] = [];
  if (classLevel === 1 && start?.grants?.length) for (const g of start.grants) features.push({ name: g.name, from: 'class' });
  else for (const f of row.features) if (!HANDLED.test(f.replace(/ \(.*\)$/, ''))) features.push({ name: f, from: 'class' });
  for (const f of subFeatures) if (!HANDLED.test(f) && !/ Spells$/.test(f)) features.push({ name: f, from: 'subclass' });
  const has = (f: string) => row.features.some((x) => x.replace(/ \(.*\)$/, '') === f);
  const choices = (cls.choices[String(classLevel)] || []).filter((c) => !c.subclass || c.subclass === subName);
  const col = (r: LevelRow | undefined, name: string) => num(r?.cols?.[name]);
  const masteryCol = cls.cols.includes('Weapon Mastery') ? 'Weapon Mastery' : '';
  let mastery = masteryCol ? col(row, masteryCol) - (prev ? col(prev, masteryCol) : 0) : 0;
  if (classLevel === 1 && start?.mastery?.count) mastery = start.mastery.count;
  const invCol = cls.cols.find((c) => /Invocations/.test(c)) || '';
  // a first warlock level's invocation is the creation data's option (start.option)
  const invocations = invCol && !(classLevel === 1 && start?.option?.count) ? col(row, invCol) - (prev ? col(prev, invCol) : 0) : 0;
  const cantrips = Math.max(0, num(row.cantrips) - num(prev?.cantrips));
  let spells = 0;
  let formula: LevelPlan['formula'];
  if (cls.spells === 'prepared') spells = Math.max(0, num(row.prepared) - num(prev?.prepared));
  else if (cls.spells === 'known') spells = Math.max(0, num(row.known) - num(prev?.known));
  else if (cls.spells === 'formula' && cls.ability) {
    const m = mod(scoreOf(sheet, cls.ability));
    const at = (lv: number) => (lv < 1 || !cls.rows[lv - 1]?.slots.length ? 0 : Math.max(cls.formula?.min ?? 1, m + (cls.formula?.half ? Math.floor(lv / 2) : lv)));
    formula = { before: at(classLevel - 1), after: at(classLevel), ability: cls.ability };
    spells = cls.spellbook ? 0 : Math.max(0, formula.after - formula.before);
  }
  const spellbook = cls.spellbook ? (classLevel === 1 ? 6 : 2) : 0;
  // a wizard's prepared spells come from the spellbook: the picks are the book's
  if (cls.spellbook) spells = 0;
  const after = have.map((c) => (slug(c.name) === slug(cls.name) ? { ...c, levels: classLevel } : c));
  if (!cur) after.push({ name: cls.name, levels: 1 });
  const alwaysPrepared = [...(subName === cls.subclass.name ? cls.subclass.spells?.[String(classLevel)] || [] : []), ...(classLevel === 1 ? start?.alwaysPrepared || [] : [])];
  return {
    edition: data.edition, className: cls.name, cls, newClass: !cur, classLevel, charLevel, row, prev, hd: cls.hd, hpAverage: hpAverage(cls.hd), conMod, hpBonus,
    features, subclass: getsSub && !sub ? { name: cls.subclass.name, features: subFeatures } : undefined, subclassName: subName || undefined,
    asi: has('Ability Score Improvement'), epicBoon: has('Epic Boon'), choices, mastery: Math.max(0, mastery), invocations: Math.max(0, invocations), cantrips, spells, spellbook,
    maxSpellLevel: maxSpellLevel(cls, classLevel), alwaysPrepared, pbBefore: data.pb[Math.max(1, charLevel - 1) - 1], pbAfter: data.pb[charLevel - 1],
    slotsBefore: slotsFor(have, data), slotsAfter: slotsFor(after, data), multiclass: cur ? undefined : cls.multiclass, start: cur ? undefined : start, formula,
  };
}

// ------------------------------------------------------------------------------- the player's choices

/** What the player chose in the wizard. */
export interface LevelUpChoices {
  /** Hit points: the average, or the die's face rolled. */
  hp: { mode: 'avg' | 'roll'; roll?: number };
  /** Own notes on the new features, by name. */
  notes: Record<string, string>;
  /** The ASI (+2 or +1/+1) or a feat (its increase, its skills, Magic Initiate's list, spells and ability). */
  asi?: { mode: 'asi' | 'feat'; inc: Record<string, number>; feat?: string; featInc?: string; skills?: string[]; list?: string; spells?: string[]; ability?: string };
  /** Picks by choice id (fighting style, expertise …), and `mastery`, `invocations`, `cantrips`, `spells`, `spellbook`, `mcSkills`, `mcTools`, `classOption`; `<id>:spells` for an option's spells. */
  picks: Record<string, string[]>;
}

/** The feats a character qualifies for at an ASI (or Epic Boon) level: SRD feats only, not taken twice unless repeatable. */
export function featsFor(sheet: any, data: LevelsData, plan: LevelPlan): LevelFeat[] {
  const taken = new Set(itemsOf(sheet, 'feat').map((f) => slug(String(f.name).replace(/ \(.*\)$/, ''))));
  const casts = plan.cls.progression !== 'none' || classLevelsOf(sheet).some((c) => (classData(data, c.name)?.progression ?? 'none') !== 'none');
  return data.feats.filter((f) => {
    if (f.category === 'Fighting Style') return false;
    if (f.minLevel && plan.charLevel < f.minLevel) return false;
    if (f.abilities13 && !f.abilities13.some((k) => scoreOf(sheet, k) >= 13)) return false;
    if (f.spellcasting && !casts) return false;
    if (!f.repeatable && taken.has(slug(f.name))) return false;
    return true;
  });
}

/** The fighting styles left (those the character has are out), and the choice's own extra options. */
export function stylesFor(sheet: any, data: LevelsData, choice: LevelChoice): LevelOption[] {
  const taken = new Set(itemsOf(sheet, 'feat').map((f) => slug(f.name)));
  return styleOptions(data, choice).filter((o) => !taken.has(slug(o.key)));
}

/** A fighting-style choice's options: the edition's styles, narrowed by keys (2014 paladins) or with the choice's own added (Blessed Warrior). */
export function styleOptions(data: LevelsData, choice: LevelChoice): LevelOption[] {
  const own = (choice.options || []) as (LevelOption | string)[];
  if (own.length && own.every((o) => typeof o === 'string')) return data.fightingStyles.filter((o) => own.includes(o.key));
  return [...data.fightingStyles, ...(own.filter((o) => typeof o !== 'string') as LevelOption[])];
}

/** Invocations the warlock qualifies for at its new level, without those it has (unless repeatable). */
export function invocationsFor(sheet: any, data: LevelsData, plan: LevelPlan, picked: string[] = []): LevelOption[] {
  const have = new Set([...itemsOf(sheet, 'feat').map((f) => slug(String(f.name).replace(/^Eldritch Invocation: /, ''))), ...picked.map(slug)]);
  return data.invocations.filter((o) => (!o.minLevel || plan.classLevel >= o.minLevel) && (o.repeatable || !have.has(slug(o.key)) || picked.includes(o.key))
    && (!o.requires?.option || have.has(slug(o.requires.option))));
}

/** Skills the sheet is proficient in (key → true), and those with expertise. */
export function skillState(sheet: any): { prof: Set<string>; expert: Set<string> } {
  const prof = new Set<string>();
  const expert = new Set<string>();
  for (const [k, s] of Object.entries<any>(sheet?.system?.skills || {})) {
    const v = num(s?.value);
    if (v >= 1) prof.add(k);
    if (v >= 2 || s?.expertise === true || s?.expertise === 1) expert.add(k);
  }
  return { prof, expert };
}

/** What is still missing, by wizard step ('hp', 'features', 'asi', 'choices', 'spells'): empty when the level can be applied. */
export function missing(plan: LevelPlan, ch: LevelUpChoices, sheet: any, data: LevelsData): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const add = (step: string, what: string) => (out[step] ??= []).push(what);
  if (ch.hp.mode === 'roll' && !(num(ch.hp.roll) >= 1 && num(ch.hp.roll) <= plan.hd)) add('hp', 'roll');
  if (plan.asi || plan.epicBoon) {
    const a = ch.asi;
    if (!a) add('asi', 'mode');
    else if (a.mode === 'asi') {
      const inc = Object.entries(a.inc || {}).filter(([, n]) => num(n) > 0);
      const total = inc.reduce((s, [, n]) => s + num(n), 0);
      const okPattern = (inc.length === 1 && total === 2) || (inc.length === 2 && total === 2);
      if (!okPattern || inc.some(([k, n]) => scoreOf(sheet, k) + num(n) > 20)) add('asi', 'increase');
    } else {
      const f = data.feats.find((x) => x.name === a.feat);
      if (!f) add('asi', 'feat');
      else {
        if (f.increase && (!a.featInc || !f.increase.options.includes(a.featInc) || scoreOf(sheet, a.featInc) + f.increase.amount > f.increase.cap)) add('asi', 'featIncrease');
        if (f.skills && (a.skills || []).length !== f.skills) add('asi', 'skills');
        if (f.spells) {
          if (!a.list || !f.spells.lists.includes(a.list)) add('asi', 'list');
          if ((a.spells || []).length !== f.spells.picks.reduce((s, p) => s + p.count, 0)) add('asi', 'spells');
          if (!a.ability) add('asi', 'ability');
        }
      }
    }
  }
  const need = (id: string, n: number, step: string) => { if (n > 0 && (ch.picks[id] || []).length !== n) add(step, id); };
  for (const c of plan.choices) {
    need(c.id, c.count, c.kind === 'spells' ? 'spells' : 'choices');
    const o = c.kind === 'fightingStyle' ? styleOptions(data, c).find((x) => x.key === ch.picks[c.id]?.[0]) : c.kind === 'choose' ? ((c.options as LevelOption[]) || []).find((x) => x.key === ch.picks[c.id]?.[0]) : undefined;
    if (o?.spells) need(`${c.id}:spells`, o.spells.count, 'choices');
  }
  if (plan.start?.option?.count) need('classOption', plan.start.option.count, 'choices');
  if (plan.start?.expertise) need('startExpertise', plan.start.expertise, 'choices');
  need('mastery', plan.mastery, 'choices');
  need('invocations', plan.invocations, 'choices');
  if (plan.multiclass?.skills?.count) need('mcSkills', plan.multiclass.skills.count, 'choices');
  if (plan.multiclass?.tools?.count) need('mcTools', plan.multiclass.tools.count, 'choices');
  need('cantrips', plan.cantrips, 'spells');
  need('spells', plan.spells, 'spells');
  need('spellbook', plan.spellbook, 'spells');
  return out;
}

// ------------------------------------------------------------------------------- applying it

/** Hit points a level adds before the Constitution modifier: the die's average, or the face rolled. */
export const hpFace = (plan: LevelPlan, ch: LevelUpChoices) => (ch.hp.mode === 'roll' ? num(ch.hp.roll, plan.hpAverage) : plan.hpAverage);

/** Words for the review: "+6 (d10 average) + 2 (Constitution) = 8". */
export function hpGainOf(plan: LevelPlan, ch: LevelUpChoices): number {
  return Math.max(1, hpFace(plan, ch) + plan.conMod) + plan.hpBonus.reduce((a, b) => a + b.n, 0);
}

/** The words of an ability increase on a feat item ("+2 Strength"). */
const ABIL_EN: Record<string, string> = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

/** A feature as a feat item of the sheet, with the player's notes. */
function featureItem(name: string, kind: string, req: string, notes?: string, text?: string): any {
  return { type: 'feat', name, system: { type: { value: kind }, requirements: req, description: { value: text || '' }, aotm: { notes: notes || '' } } };
}

/** A spell from the data (by name) as an item of the sheet: its source and how it is prepared. */
function spellItem(all: any[], name: string, source: string, mode: string, prepared: boolean): any | null {
  const s = all.find((x) => x.name === name);
  if (!s) return null;
  const it = clone(s);
  delete it.text;
  delete it.key;
  delete it.label;
  if (it.system?.aotm) delete it.system.aotm.classes;
  it.system = { ...(it.system || {}), preparation: { mode: it.system?.level === 0 && mode === 'prepared' ? 'atwill' : mode, prepared }, aotm: { ...(it.system?.aotm || {}), source } };
  return it;
}

/** The sheet as it is, without its level-up snapshot: what an undo brings back. */
function snapshotOf(sheet: any): any {
  const s = clone(sheet);
  if (s?.system?.aotm?.levelUp) delete s.system.aotm.levelUp;
  return { name: s.name, system: s.system, items: s.items };
}

export interface ApplyData {
  /** Every spell of the edition (cantrips to level 9), as the data files have them. */
  spells: any[];
  /** The edition's level tables. */
  levels: LevelsData;
  /** The new class's creation item (a multiclass first level), localised. */
  classItem?: any;
  /** Words: the language is the page's ("en"/"it"), for what is written on the sheet. */
  lang?: string;
}

/**
 * The sheet with the level applied: the class's level (or a new class item), hit points (Foundry's
 * HitPoints advancement on the class item: "max", "avg" or the face rolled, per level), the new
 * features as feat items with the notes, the subclass, the ASI or feat, the choices, the spells,
 * the slots' current values grown by the new ones, the current hit points by the gain. The sheet as
 * it was is kept in `system.aotm.levelUp.before` (one level back).
 */
export function applyLevelUp(sheet: any, plan: LevelPlan, ch: LevelUpChoices, d: ApplyData): any {
  const before = derivedValues('dnd5e', sheet);
  const out = clone(sheet);
  out.items ??= [];
  out.system ??= {};
  const it = d.lang === 'it';
  const label = `${plan.cls.name} ${plan.classLevel}`;
  // ---- the class item
  let cls = out.items.find((i: any) => i?.type === 'class' && slug(i.name) === slug(plan.cls.name));
  const firstClass = out.items.find((i: any) => i?.type === 'class');
  if (!cls) {
    cls = d.classItem ? clone(d.classItem) : { type: 'class', name: plan.cls.name, system: {} };
    delete cls.template;
    if (cls.system?.aotm) delete cls.system.aotm;
    cls.system = { ...cls.system, levels: 0, hd: { denomination: `d${plan.hd}`, spent: 0 }, hitDice: `d${plan.hd}`, spellcasting: { progression: plan.cls.progression, ability: plan.cls.ability } };
    // a multiclass gains no saving throws
    delete cls.system.saves;
    out.items.push(cls);
  }
  const prevLevels = num(cls.system?.levels, 0);
  cls.system.levels = plan.classLevel;
  // ---- hit points: the HitPoints advancement (the levels before as the sheet counted them: the first class's first at its highest)
  cls.system.advancement = Array.isArray(cls.system.advancement) ? cls.system.advancement : [];
  let adv = cls.system.advancement.find((a: any) => a?.type === 'HitPoints');
  if (!adv) { adv = { _id: 'aotmHitPoints', type: 'HitPoints', configuration: {}, value: {} }; cls.system.advancement.push(adv); }
  adv.value ??= {};
  for (let i = 1; i <= prevLevels; i++) if (adv.value[String(i)] === undefined) adv.value[String(i)] = i === 1 && cls === firstClass ? 'max' : 'avg';
  adv.value[String(plan.classLevel)] = ch.hp.mode === 'roll' ? num(ch.hp.roll, plan.hpAverage) : 'avg';
  // ---- the subclass (Foundry's `subclass` item) and the details' words
  if (plan.subclass) {
    out.items.push({ type: 'subclass', name: plan.subclass.name, system: { classIdentifier: slug(plan.cls.name), description: { value: '' } } });
    if (!out.system.details?.subclass) { out.system.details ??= {}; out.system.details.subclass = plan.subclass.name; }
  }
  // ---- features, with the player's notes
  const skipFeature = new Set<string>();
  const pickedOption = (c: LevelChoice) => (ch.picks[c.id] || []);
  for (const c of plan.choices) if ((c.kind === 'choose' || c.kind === 'fightingStyle') && pickedOption(c).length && c.feature) skipFeature.add(c.feature);
  for (const f of plan.features) {
    if (skipFeature.has(f.name)) continue;
    if (plan.newClass && plan.start?.grants?.length) continue;
    out.items.push(featureItem(f.name, 'class', f.from === 'subclass' ? `${plan.subclassName} (${label})` : label, ch.notes[f.name], it ? `${label}: privilegio dell’SRD ${plan.edition === '2014' ? '5.1' : '5.2'}` : `${label}: an SRD ${plan.edition === '2014' ? '5.1' : '5.2'} feature`));
  }
  // a first level in a new class: its level 1 features as the creation data has them
  if (plan.newClass && plan.start?.grants?.length) {
    for (const g of plan.start.grants) { const x = clone(g); x.system ??= {}; x.system.aotm = { ...(x.system.aotm || {}), notes: ch.notes[g.name] || '' }; out.items.push(x); }
  }
  // ---- abilities: the ASI or a feat
  const raise = (k: string, n: number, cap: number) => {
    out.system.abilities ??= {};
    out.system.abilities[k] ??= { value: 10, proficient: 0 };
    out.system.abilities[k].value = Math.min(cap, num(out.system.abilities[k].value, 10) + n);
  };
  const setSkill = (k: string, expert = false) => {
    out.system.skills ??= {};
    out.system.skills[k] ??= { value: 0 };
    if (expert) out.system.skills[k].expertise = true;
    else out.system.skills[k].value = Math.max(1, num(out.system.skills[k].value));
  };
  if ((plan.asi || plan.epicBoon) && ch.asi) {
    const a = ch.asi;
    if (a.mode === 'asi') {
      for (const [k, n] of Object.entries(a.inc || {})) if (num(n) > 0) raise(k, num(n), 20);
      const words = Object.entries(a.inc || {}).filter(([, n]) => num(n) > 0).map(([k, n]) => `+${n} ${ABIL_EN[k] || k}`).join(', ');
      out.items.push(featureItem('Ability Score Improvement', 'feat', label, ch.notes['Ability Score Improvement'], words));
    } else {
      const f = d.levels.feats.find((x) => x.name === a.feat);
      if (f) {
        if (f.increase && a.featInc) raise(a.featInc, f.increase.amount, f.increase.cap);
        for (const k of a.skills || []) setSkill(k);
        const txt = typeof f.text === 'string' ? f.text : (f.text as any)?.[it ? 'it' : 'en'] || '';
        out.items.push(featureItem(f.name, 'feat', `${label}${f.category === 'Epic Boon' ? ' · Epic Boon' : ''}`, ch.notes[f.name], `${txt}${a.featInc ? ` (+${f.increase?.amount} ${ABIL_EN[a.featInc]})` : ''}${a.skills?.length ? ` (${a.skills.join(', ')})` : ''}`));
        for (const s of a.spells || []) { const x = spellItem(d.spells, s, f.name, 'always', true); if (x) out.items.push(x); }
        if (a.ability && !out.system.aotm?.originSpellAbility) { out.system.aotm ??= {}; out.system.aotm.originSpellAbility = a.ability; }
      }
    }
  }
  // ---- choices
  for (const c of plan.choices) {
    const picks = pickedOption(c);
    if (c.kind === 'expertise') for (const k of picks) setSkill(k, true);
    else if (c.kind === 'skills') for (const k of picks) setSkill(k);
    else if (c.kind === 'languages') {
      out.system.traits ??= {}; out.system.traits.languages ??= {};
      const cur = Array.isArray(out.system.traits.languages.value) ? out.system.traits.languages.value : [];
      out.system.traits.languages.value = [...cur, ...picks.filter((p) => !cur.includes(p))];
    } else if (c.kind === 'spells') {
      for (const s of picks) { const x = spellItem(d.spells, s, c.feature || plan.cls.name, 'always', true); if (x) out.items.push(x); }
    } else {
      const pool: LevelOption[] = c.kind === 'fightingStyle' ? styleOptions(d.levels, c) : c.kind === 'metamagic' ? d.levels.metamagic : ((c.options as LevelOption[]) || []);
      for (const k of picks) {
        const o = pool.find((x) => x.key === k);
        // the option's item carries the notes written for its feature
        for (const x of o?.items || []) { const y = clone(x); if (c.feature && ch.notes[c.feature]) { y.system ??= {}; y.system.aotm = { ...(y.system.aotm || {}), notes: ch.notes[c.feature] }; } out.items.push(y); }
        if (o?.spells) for (const s of ch.picks[`${c.id}:spells`] || []) { const y = spellItem(d.spells, s, o.key, 'always', true); if (y) out.items.push(y); }
      }
    }
    // the words of a choice on its feature's notes ("Expertise: Stealth, Perception")
    if (picks.length && c.feature && (c.kind === 'expertise' || c.kind === 'skills' || c.kind === 'languages')) {
      const item = [...out.items].reverse().find((i: any) => i.type === 'feat' && i.name === c.feature);
      const words = `${c.feature}: ${picks.join(', ')}`;
      if (item) item.system.description.value = [item.system.description.value, words].filter(Boolean).join(' · ');
      else out.items.push(featureItem(c.feature, 'class', label, ch.notes[c.feature], words));
    }
  }
  // a new class's level 1 option (Divine Order, a fighting style…) and expertise
  if (plan.start?.option?.count) {
    for (const k of ch.picks['classOption'] || []) { const o = plan.start.option.options.find((x: any) => x.key === k); for (const x of o?.items || []) out.items.push(clone(x)); for (const [p, v] of Object.entries<any>(o?.set || {})) setDeep(out, p, v); }
  }
  for (const k of ch.picks['startExpertise'] || []) setSkill(k, true);
  // multiclass proficiencies
  for (const k of ch.picks['mcSkills'] || []) setSkill(k);
  if (plan.multiclass) {
    const tools = [...(plan.multiclass.tools?.count === 0 ? plan.multiclass.tools.options : []), ...(ch.picks['mcTools'] || [])];
    if (tools.length) { out.system.aotm ??= {}; const cur = Array.isArray(out.system.aotm.tools) ? out.system.aotm.tools : []; out.system.aotm.tools = [...cur, ...tools.filter((t) => !cur.includes(t))]; }
    const ARM: Record<string, [string, string]> = { light: ['Light armor', 'armature leggere'], medium: ['Medium armor', 'armature medie'], heavy: ['Heavy armor', 'armature pesanti'], shield: ['Shields', 'scudi'] };
    const armor = plan.multiclass.armor.map((a) => ARM[a]?.[it ? 1 : 0] || a).join(', ');
    out.system.aotm ??= {};
    out.system.aotm.training ??= {};
    if (armor) out.system.aotm.training.armor = [out.system.aotm.training.armor, `${armor} (${plan.cls.name})`].filter(Boolean).join('; ');
    const w = plan.multiclass.weapons;
    const ww = typeof w === 'string' ? w : (w as any)?.[it ? 'it' : 'en'];
    if (ww) out.system.aotm.training.weapons = [out.system.aotm.training.weapons, `${ww} (${plan.cls.name})`].filter(Boolean).join('; ');
  }
  // weapon mastery and invocations
  if ((ch.picks['mastery'] || []).length) {
    out.system.aotm ??= {};
    const cur = Array.isArray(out.system.aotm.weaponMastery) ? out.system.aotm.weaponMastery : [];
    out.system.aotm.weaponMastery = [...cur, ...ch.picks['mastery'].filter((k) => !cur.includes(k))];
  }
  for (const k of ch.picks['invocations'] || []) { const o = d.levels.invocations.find((x) => x.key === k); for (const x of o?.items || []) out.items.push(clone(x)); }
  // ---- spells: cantrips, prepared (or known), the spellbook, the subclass's always prepared
  const src = plan.cls.name;
  for (const s of ch.picks['cantrips'] || []) { const x = spellItem(d.spells, s, src, 'prepared', true); if (x) out.items.push(x); }
  const mode = plan.cls.spells === 'known' ? 'known' : 'prepared';
  for (const s of ch.picks['spells'] || []) { const x = spellItem(d.spells, s, src, mode === 'known' ? 'always' : 'prepared', true); if (x) out.items.push(x); }
  // the spellbook's new spells: as many prepared as the prepared count grows
  const grow = plan.edition === '2024' ? Math.max(0, num(plan.row.prepared) - num(plan.prev?.prepared)) : Math.max(0, (plan.formula?.after ?? 0) - (plan.formula?.before ?? 0));
  (ch.picks['spellbook'] || []).forEach((s, i) => { const x = spellItem(d.spells, s, src, 'prepared', i < grow); if (x) out.items.push(x); });
  const known = new Set(out.items.filter((i: any) => i.type === 'spell').map((i: any) => i.name));
  for (const s of plan.alwaysPrepared) if (!known.has(s)) { const x = spellItem(d.spells, s, plan.subclassName || src, 'always', true); if (x) out.items.push(x); }
  // ---- current hit points and slots grow with the new maximums
  const after = derivedValues('dnd5e', out);
  const gain = num(after['system.attributes.hp.max']) - num(before['system.attributes.hp.max']);
  out.system.attributes ??= {};
  out.system.attributes.hp ??= {};
  if (out.system.attributes.hp.value !== null && out.system.attributes.hp.value !== undefined && out.system.attributes.hp.value !== '') out.system.attributes.hp.value = num(out.system.attributes.hp.value) + Math.max(0, gain);
  for (let i = 1; i <= 9; i++) {
    const was = num(before[`system.spells.spell${i}.max`]);
    const now = num(after[`system.spells.spell${i}.max`]);
    if (now === was) continue;
    out.system.spells ??= {};
    out.system.spells[`spell${i}`] ??= {};
    const v = out.system.spells[`spell${i}`].value;
    out.system.spells[`spell${i}`].value = v === undefined || v === null || v === '' ? now : Math.max(0, num(v) + now - was);
  }
  const pw = num(before['system.spells.pact.max']);
  const pn = num(after['system.spells.pact.max']);
  if (pn !== pw) { out.system.spells ??= {}; out.system.spells.pact ??= {}; const v = out.system.spells.pact.value; out.system.spells.pact.value = v === undefined || v === null || v === '' ? pn : Math.max(0, num(v) + pn - pw); }
  // ---- one level back
  out.system.aotm ??= {};
  out.system.aotm.levelUp = { label, at: new Date().toISOString(), before: snapshotOf(sheet) };
  return out;
}

function setDeep(obj: any, path: string, v: any) {
  const parts = path.split('.');
  let o = obj;
  for (const p of parts.slice(0, -1)) o = o[p] ??= {};
  o[parts[parts.length - 1]] = clone(v);
}

/** The last level-up a sheet can undo ("Fighter 5"), or ''. */
export function undoLabel(sheet: any): string {
  const u = sheet?.system?.aotm?.levelUp;
  return u?.before && typeof u.label === 'string' ? u.label : '';
}

/** The sheet as it was before its last level-up (its id and the rest of it kept); null when there is none. */
export function undoLevelUp(sheet: any): any | null {
  const u = sheet?.system?.aotm?.levelUp;
  if (!u?.before) return null;
  const out = clone(sheet);
  out.system = clone(u.before.system);
  out.items = clone(u.before.items);
  if (u.before.name) out.name = u.before.name;
  return out;
}

/** The numbers of the review, before and after: hit points, proficiency bonus, slots, spell DC, abilities, attacks, AC. */
export function reviewNumbers(sheet: any, next: any): { key: string; before: any; after: any }[] {
  const a = derivedValues('dnd5e', sheet);
  const b = derivedValues('dnd5e', next);
  const slots = (d: any) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => num(d[`system.spells.spell${i}.max`])).filter((x, i, l) => l.slice(i).some((y) => y > 0)).join(' / ');
  const rows: { key: string; before: any; after: any }[] = [
    { key: 'level', before: a['system.details.level'], after: b['system.details.level'] },
    { key: 'hp', before: a['system.attributes.hp.max'], after: b['system.attributes.hp.max'] },
    { key: 'hd', before: a['system.attributes.hd.text'], after: b['system.attributes.hd.text'] },
    { key: 'prof', before: a['system.attributes.prof'], after: b['system.attributes.prof'] },
    { key: 'ac', before: a['system.attributes.ac.value'], after: b['system.attributes.ac.value'] },
    { key: 'init', before: a['system.attributes.init.total'], after: b['system.attributes.init.total'] },
  ];
  for (const k of ABILITIES) rows.push({ key: `abl.${k}`, before: sheet?.system?.abilities?.[k]?.value, after: next?.system?.abilities?.[k]?.value });
  if (a['system.attributes.spell.dc'] !== undefined || b['system.attributes.spell.dc'] !== undefined) {
    rows.push({ key: 'spelldc', before: a['system.attributes.spell.dc'], after: b['system.attributes.spell.dc'] });
    rows.push({ key: 'spellatk', before: a['system.attributes.spell.attack'], after: b['system.attributes.spell.attack'] });
  }
  if (slots(a) || slots(b)) rows.push({ key: 'slots', before: slots(a), after: slots(b) });
  if (a['system.spells.pact.max'] || b['system.spells.pact.max']) rows.push({ key: 'pact', before: a['system.spells.pact.max'] ? `${a['system.spells.pact.max']} × ${a['system.spells.pact.level']}` : '', after: `${b['system.spells.pact.max']} × ${b['system.spells.pact.level']}` });
  const atk = (d: any) => (Array.isArray(d['system.aotm.attacks']) ? d['system.aotm.attacks'].filter((x: any) => !x.unarmed).map((x: any) => `${x.name} ${x.hitText}`).join(', ') : '');
  if (atk(a) || atk(b)) rows.push({ key: 'attacks', before: atk(a), after: atk(b) });
  return rows;
}

/** The edition a sheet plays (`system.aotm.edition`): its level tables are `data/` (2024) or `data-2014/`. */
export function levelsFolder(sheet: any): 'data' | 'data-2014' {
  return dnd5eEdition(sheet) === '2014' ? 'data-2014' : 'data';
}
