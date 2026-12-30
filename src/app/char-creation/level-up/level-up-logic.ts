/**
 * The level-up wizard's steps as pure logic over a plan (dnd5e-levelup.ts): which steps a level
 * has, the options of each pick (spells by class list and level, skills, languages, weapons) and the
 * words of the choices. No Angular.
 */
import type { LevelChoice, LevelOption, LevelsData } from '../../dnd5e-levels';
import { LevelPlan, LevelUpChoices, invocationsFor, skillState, styleOptions, stylesFor } from '../../dnd5e-levelup';

export interface PickOpt { key: string; label: string; text?: string; group?: string; note?: string; disabled?: boolean }
/** One "choose N" of a step. */
export interface PickBox { id: string; label: string; help?: string; count: number; options: PickOpt[]; wide?: boolean; search?: boolean }

const w = (x: any): string => (typeof x === 'string' ? x : x?.en ?? '');
const SKILL_KEYS = ['acr', 'ani', 'arc', 'ath', 'dec', 'his', 'ins', 'itm', 'inv', 'med', 'nat', 'prc', 'prf', 'per', 'rel', 'slt', 'ste', 'sur'];

/** The wizard's steps for a plan: class, hit points, features, abilities (ASI levels), choices, spells, review. */
export function stepsFor(plan: LevelPlan | null, boxes: { choices: PickBox[]; spells: PickBox[] }): string[] {
  if (!plan) return ['class'];
  const out = ['class', 'hp', 'features'];
  if (plan.asi || plan.epicBoon) out.push('asi');
  if (boxes.choices.length) out.push('choices');
  if (boxes.spells.length) out.push('spells');
  out.push('review');
  return out;
}

/** Spells of a class list (or several: "Cleric,Druid,Wizard"; "any"), of the levels asked, not known yet. */
export function spellOptions(all: any[], lists: string, levels: { min: number; max: number }, known: Set<string>, picked: string[] = []): PickOpt[] {
  const want = lists === 'any' ? null : lists.split(',').map((x) => x.trim());
  return all
    .filter((s) => {
      const lv = Number(s.system?.level);
      if (lv < levels.min || lv > levels.max) return false;
      const cl: string[] = s.system?.aotm?.classes || [];
      if (want && !want.some((c) => cl.includes(c))) return false;
      return !known.has(s.name) || picked.includes(s.name);
    })
    .map((s) => ({ key: s.name, label: s.name, text: w(s.text), group: String(s.system?.level) }));
}

export interface BoxWords {
  skill: (k: string) => string;
  language: (k: string) => string;
  t: (key: string, p?: Record<string, any>) => string;
}

/** The "choose N" boxes of the choices step and of the spells step, as the plan and the picks so far make them. */
export function boxesFor(plan: LevelPlan | null, ch: LevelUpChoices, sheet: any, data: LevelsData | null, spells: any[], words: BoxWords): { choices: PickBox[]; spells: PickBox[] } {
  const choices: PickBox[] = [];
  const spellBoxes: PickBox[] = [];
  if (!plan || !data) return { choices, spells: spellBoxes };
  const { prof, expert } = skillState(sheet);
  // skills the level's own picks make proficient count for its expertise
  const newProf = new Set([...prof, ...(ch.picks['mcSkills'] || []), ...plan.choices.filter((c) => c.kind === 'skills').flatMap((c) => ch.picks[c.id] || [])]);
  const known = new Set<string>((sheet?.items || []).filter((i: any) => i?.type === 'spell').map((i: any) => i.name));
  const allPicked = (except: string) => Object.entries(ch.picks).filter(([k]) => k !== except).flatMap(([, v]) => v);
  const skillOpt = (k: string, note?: string, disabled?: boolean): PickOpt => ({ key: k, label: words.skill(k), note, disabled });
  const optOf = (o: LevelOption): PickOpt => ({ key: o.key, label: w(o.label), text: w(o.text), note: o.minLevel ? words.t('lvl.minLevel', { n: o.minLevel }) : undefined });
  // a new class's level 1 option (Divine Order, Fighting Style, an invocation) and expertise
  if (plan.start?.option?.count) {
    choices.push({ id: 'classOption', label: w(plan.start.option.label), help: w(plan.start.option.help), count: plan.start.option.count, wide: true, options: plan.start.option.options.map((o: any) => ({ key: o.key, label: w(o.label), text: w(o.text) })) });
  }
  if (plan.start?.expertise) {
    choices.push({ id: 'startExpertise', label: words.t('lvl.expertiseLabel', { n: plan.start.expertise }), help: words.t('lvl.expertiseHelp'), count: plan.start.expertise,
      options: [...newProf].filter((k) => !expert.has(k)).map((k) => skillOpt(k)) });
  }
  if (plan.multiclass?.skills?.count) {
    choices.push({ id: 'mcSkills', label: words.t('lvl.mcSkills', { cls: plan.cls.name }), count: plan.multiclass.skills.count, options: plan.multiclass.skills.options.map((k) => skillOpt(k, prof.has(k) ? words.t('lvl.already') : undefined, prof.has(k))) });
  }
  if (plan.multiclass?.tools?.count) {
    choices.push({ id: 'mcTools', label: words.t('lvl.mcTools', { cls: plan.cls.name }), count: plan.multiclass.tools.count, options: plan.multiclass.tools.options.map((k) => ({ key: k, label: k })) });
  }
  for (const c of plan.choices) {
    if (c.kind === 'spells') {
      const max = c.spellLevel ?? c.maxSpellLevel ?? plan.maxSpellLevel;
      const min = c.spellLevel ?? 0;
      spellBoxes.push({ id: c.id, label: w(c.label), help: w(c.help), count: c.count, wide: true, search: true, options: spellOptions(spells, c.list || plan.cls.name, { min, max }, known, ch.picks[c.id]).filter((o) => !allPicked(c.id).includes(o.key)) });
      continue;
    }
    let options: PickOpt[] = [];
    if (c.kind === 'expertise') {
      const list = (c.options as string[] | undefined) || SKILL_KEYS;
      const taken = new Set([...(ch.picks['startExpertise'] || []), ...plan.choices.filter((x) => x.kind === 'expertise' && x.id !== c.id).flatMap((x) => ch.picks[x.id] || [])]);
      options = list.filter((k) => newProf.has(k)).map((k) => skillOpt(k, expert.has(k) ? words.t('lvl.already') : taken.has(k) ? words.t('lvl.pickedElsewhere') : undefined, expert.has(k) || taken.has(k)));
    } else if (c.kind === 'skills') {
      const list = (c.options as string[] | undefined) || SKILL_KEYS;
      options = list.map((k) => skillOpt(k, prof.has(k) ? words.t('lvl.already') : undefined, prof.has(k) || (ch.picks['mcSkills'] || []).includes(k)));
    } else if (c.kind === 'languages') {
      const have = new Set<string>(Array.isArray(sheet?.system?.traits?.languages?.value) ? sheet.system.traits.languages.value : []);
      options = data.languages.map((k) => ({ key: k, label: words.language(k), note: have.has(k) ? words.t('lvl.already') : undefined, disabled: have.has(k) }));
    } else if (c.kind === 'fightingStyle') options = stylesFor(sheet, data, c).map(optOf);
    else if (c.kind === 'metamagic') {
      const have = new Set((sheet?.items || []).filter((i: any) => i?.type === 'feat').map((i: any) => i.name));
      options = data.metamagic.filter((o) => !have.has(o.key)).map(optOf);
    } else options = ((c.options as LevelOption[]) || []).map(optOf);
    choices.push({ id: c.id, label: w(c.label), help: w(c.help), count: c.count, wide: c.kind === 'choose' || c.kind === 'fightingStyle' || c.kind === 'metamagic', options });
    // an option that brings spells (Blessed Warrior): its cantrips
    const picked = (c.kind === 'fightingStyle' ? styleOptions(data, c) : c.kind === 'choose' ? (c.options as LevelOption[]) || [] : []).find((o) => o.key === ch.picks[c.id]?.[0]);
    if (picked?.spells) {
      choices.push({ id: `${c.id}:spells`, label: words.t('lvl.optionSpells', { name: w(picked.label), n: picked.spells.count, list: picked.spells.list }), count: picked.spells.count, wide: true, search: true,
        options: spellOptions(spells, picked.spells.list, { min: picked.spells.level, max: picked.spells.level }, known, ch.picks[`${c.id}:spells`]) });
    }
  }
  if (plan.mastery) {
    const have = new Set<string>(Array.isArray(sheet?.system?.aotm?.weaponMastery) ? sheet.system.aotm.weaponMastery : []);
    choices.push({ id: 'mastery', label: words.t('lvl.mastery', { n: plan.mastery }), help: words.t('lvl.masteryHelp'), count: plan.mastery, search: true,
      options: data.weapons.map((o) => ({ ...optOf(o), note: have.has(o.key) ? words.t('lvl.already') : undefined, disabled: have.has(o.key) })) });
  }
  if (plan.invocations) {
    const opts = invocationsFor(sheet, data, plan, ch.picks['invocations'] || []);
    choices.push({ id: 'invocations', label: words.t('lvl.invocations', { n: plan.invocations }), help: words.t('lvl.invocationsHelp'), count: plan.invocations, wide: true,
      options: opts.map((o) => ({ ...optOf(o), note: [o.minLevel ? words.t('lvl.minLevel', { n: o.minLevel }) : '', o.requires?.option ? words.t('lvl.needs', { what: o.requires.option }) : o.requires?.text ? words.t('lvl.needs', { what: w(o.requires.text) }) : ''].filter(Boolean).join(' · ') || undefined })) });
  }
  // spells: new cantrips, new prepared (or known) spells, the spellbook's
  // the class's list (and its subclass's, when the data tags spells with it: the 2014 Fiend's expanded spells)
  const list = [plan.cls.name, plan.subclassName].filter(Boolean).join(',');
  if (plan.cantrips) spellBoxes.unshift({ id: 'cantrips', label: words.t('lvl.cantrips', { n: plan.cantrips }), count: plan.cantrips, wide: true, search: true, options: spellOptions(spells, list, { min: 0, max: 0 }, known, ch.picks['cantrips']).filter((o) => !allPicked('cantrips').includes(o.key)) });
  if (plan.spells && plan.maxSpellLevel) spellBoxes.push({ id: 'spells', label: words.t(plan.cls.spells === 'known' ? 'lvl.known' : 'lvl.prepared', { n: plan.spells, max: plan.maxSpellLevel }), count: plan.spells, wide: true, search: true,
    options: spellOptions(spells, list, { min: 1, max: plan.maxSpellLevel }, known, ch.picks['spells']).filter((o) => !allPicked('spells').includes(o.key)) });
  if (plan.spellbook && plan.maxSpellLevel) spellBoxes.push({ id: 'spellbook', label: words.t('lvl.spellbook', { n: plan.spellbook, max: plan.maxSpellLevel }), help: words.t('lvl.spellbookHelp'), count: plan.spellbook, wide: true, search: true,
    options: spellOptions(spells, list, { min: 1, max: plan.maxSpellLevel }, known, ch.picks['spellbook']).filter((o) => !allPicked('spellbook').includes(o.key)) });
  return { choices, spells: spellBoxes };
}

/** Picks no longer allowed (an earlier pick changed a list) are dropped. */
export function prune(ch: LevelUpChoices, boxes: PickBox[]): boolean {
  let changed = false;
  for (const b of boxes) {
    const cur = ch.picks[b.id] || [];
    const kept = cur.filter((k) => b.options.some((o) => o.key === k && !o.disabled)).slice(0, b.count);
    if (kept.length !== cur.length) { ch.picks[b.id] = kept; changed = true; }
  }
  return changed;
}

/** A choice of the data by id (for its feature's words). */
export const choiceOf = (plan: LevelPlan | null, id: string): LevelChoice | undefined => plan?.choices.find((c) => c.id === id);
