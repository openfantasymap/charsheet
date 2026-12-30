// 5e level-up (SRD 5.2 tables; the 2014 rounding rules): the level tables, multiclassing, a Fighter
// taken from 1 to 5, a Wizard from 1 to 3, a Fighter/Wizard, the undo, and the derived numbers the
// level changes (hit points from the HitPoints advancement, Draconic Resilience, exhaustion by edition).
import { derivedValues } from './derive';
import { casterLevel, dnd5eEdition } from './derive-dnd5e';
import type { LevelsData } from './dnd5e-levels';
import {
  LevelUpChoices, applyLevelUp, classLevelsOf, featsFor, hpAverage, hpGainOf, levelUpPlan, missing, multiclassCheck, reviewNumbers, slotsFor, undoLabel, undoLevelUp,
} from './dnd5e-levelup';
import { boxesFor, stepsFor } from './char-creation/level-up/level-up-logic';
import { localize } from './char-creation/creation-rules';
import levelsRaw from '../assets/templates/dnd5e/character/data/levels.json';
import classesRaw from '../assets/templates/dnd5e/character/data/classes.json';
import low from '../assets/templates/dnd5e/character/data/spells.json';
import high from '../assets/templates/dnd5e/character/data/spells-high.json';

const levels = localize(levelsRaw as any, 'en') as LevelsData;
const classes = localize(classesRaw as any, 'en') as any[];
const spells = localize([...(low as any[]), ...(high as any[])], 'en');
const d = (s: any) => derivedValues('dnd5e', s);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const ABIL = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const scores = (v: number[]) => Object.fromEntries(ABIL.map((k, i) => [k, { value: v[i], proficient: 0 }]));
const cls = (name: string) => levels.classes.find((c) => c.name === name)!;
const asi = (lv: string) => cls(lv).rows.filter((r) => r.features.includes('Ability Score Improvement')).map((r) => r.level);
const start = (name: string) => { const a = classes.find((c) => c.name === name).system.aotm; return { option: a.option?.count ? a.option : undefined, mastery: a.mastery?.count ? a.mastery : undefined, expertise: a.expertise || 0, grants: a.grants, alwaysPrepared: a.alwaysPrepared }; };
const data = { spells, levels, lang: 'en' };
/** One level in `name` with the average and the choices `f` makes on the plan. */
function up(sheet: any, name: string, f: (p: any, ch: LevelUpChoices) => void = () => {}) {
  const plan = levelUpPlan(sheet, levels, name, start(name))!;
  const ch: LevelUpChoices = { hp: { mode: 'avg' }, notes: {}, picks: {} };
  f(plan, ch);
  const todo = missing(plan, ch, sheet, levels);
  expect(todo).withContext(`${name} ${plan.classLevel}: ${JSON.stringify(todo)}`).toEqual({});
  return { plan, sheet: applyLevelUp(sheet, plan, ch, { ...data, classItem: classes.find((c) => c.name === name) }) };
}

function fighter1(): any {
  return {
    name: 'Brann', game: 'dnd5e', type: 'character',
    system: { abilities: { ...scores([16, 14, 14, 8, 12, 10]), str: { value: 16, proficient: 1 }, con: { value: 14, proficient: 1 } }, attributes: { hp: { value: 12 } }, skills: { ath: { value: 1 }, prc: { value: 1 } }, aotm: { weaponMastery: ['Longsword', 'Greatsword', 'Javelin'] }, traits: { languages: { value: ['Common'] } } },
    items: [
      { type: 'class', name: 'Fighter', system: { levels: 1, hd: { denomination: 'd10', spent: 0 }, spellcasting: { progression: 'none', ability: '' } } },
      { type: 'feat', name: 'Defense', system: { type: { value: 'feat' } } },
      { type: 'equipment', name: 'Chain Mail', system: { type: { value: 'heavy' }, armor: { value: 16, dex: 0 }, equipped: true } },
      { type: 'weapon', name: 'Longsword', system: { type: { value: 'martialM' }, damage: { base: { number: 1, denomination: 8, types: ['slashing'] } }, properties: ['ver'] } },
    ],
  };
}

function wizard1(): any {
  return {
    name: 'Ilse', game: 'dnd5e', type: 'character',
    system: { abilities: { ...scores([8, 14, 14, 16, 12, 10]), int: { value: 16, proficient: 1 }, wis: { value: 12, proficient: 1 } }, attributes: { hp: { value: 8 }, spellcasting: 'int' }, skills: { arc: { value: 1 }, his: { value: 1 } }, spells: { spell1: { value: 2 } } },
    items: [
      { type: 'class', name: 'Wizard', system: { levels: 1, hd: { denomination: 'd6', spent: 0 }, spellcasting: { progression: 'full', ability: 'int' } } },
      ...['Fire Bolt', 'Light', 'Mage Hand', 'Magic Missile', 'Shield', 'Sleep', 'Detect Magic', 'Feather Fall', 'Mage Armor'].map((n) => ({ ...clone(spells.find((s: any) => s.name === n)), text: undefined })),
    ],
  };
}

describe('5e level tables (SRD 5.2)', () => {
  it('12 classes of 20 levels: proficiency bonus, hit dice, subclass at 3, ASI levels, Epic Boon at 19', () => {
    expect(levels.classes.length).toBe(12);
    expect(levels.pb).toEqual([2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6]);
    expect(levels.xp.slice(0, 5)).toEqual([0, 300, 900, 2700, 6500]);
    for (const c of levels.classes) {
      expect(c.rows.length).withContext(c.name).toBe(20);
      expect(c.rows.map((r) => r.pb)).withContext(c.name).toEqual(levels.pb);
      expect(c.subclassLevel).withContext(c.name).toBe(3);
      expect(c.rows[18].features).withContext(c.name).toContain('Epic Boon');
    }
    expect(asi('Fighter')).toEqual([4, 6, 8, 12, 14, 16]);
    expect(asi('Rogue')).toEqual([4, 8, 10, 12, 16]);
    for (const c of ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Monk', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock', 'Wizard']) expect(asi(c)).withContext(c).toEqual([4, 8, 12, 16]);
    expect([6, 8, 10, 12].map(hpAverage)).toEqual([4, 5, 6, 7]);
    expect(cls('Fighter').subclass.name).toBe('Champion');
    expect(cls('Fighter').rows[4].features).toContain('Extra Attack');
    expect(cls('Fighter').rows.map((r) => r.cols['Weapon Mastery'])).toEqual([3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6]);
  });

  it('slots: full, half and pact casters by their own tables; prepared spells; cantrips', () => {
    expect(cls('Wizard').rows[0].slots).toEqual([2]);
    expect(cls('Wizard').rows[2].slots).toEqual([4, 2]);
    expect(cls('Wizard').rows[19].slots).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
    expect(cls('Wizard').rows.map((r) => r.prepared).slice(0, 5)).toEqual([4, 5, 6, 7, 9]);
    expect(cls('Wizard').rows.map((r) => r.cantrips).slice(0, 10)).toEqual([3, 3, 3, 4, 4, 4, 4, 4, 4, 5]);
    expect(cls('Paladin').rows[0].slots).toEqual([2]);
    expect(cls('Paladin').rows[4].slots).toEqual([4, 2]);
    expect(cls('Paladin').rows[19].slots).toEqual([4, 3, 3, 3, 2]);
    expect(cls('Warlock').rows.map((r) => r.pact)).toEqual([[1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5]]);
    expect(cls('Warlock').rows.map((r) => r.cols['Eldritch Invocations']).slice(0, 5)).toEqual([1, 3, 3, 3, 5]);
    expect(levels.multiclassSlots[4]).toEqual([4, 3, 2]);
    expect(levels.multiclassSlots[19]).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
  });

  it('multiclass slots: one caster its own table, several the Multiclass Spellcaster table (2024 half up, 2014 half down); pact apart', () => {
    expect(slotsFor([{ name: 'Paladin', levels: 3 }, { name: 'Fighter', levels: 4 }], levels).slots).toEqual([3]);
    expect(slotsFor([{ name: 'Wizard', levels: 3 }, { name: 'Cleric', levels: 2 }], levels).slots).toEqual([4, 3, 2]);
    // 2024: Paladin 3 counts 2 (rounded up) + Sorcerer 1 = 3; 2014: 1 + 1 = 2
    expect(slotsFor([{ name: 'Paladin', levels: 3 }, { name: 'Sorcerer', levels: 1 }], levels).slots).toEqual([4, 2]);
    expect(slotsFor([{ name: 'Paladin', levels: 3 }, { name: 'Sorcerer', levels: 1 }], { ...levels, edition: '2014' }).slots).toEqual([3]);
    const wl = slotsFor([{ name: 'Warlock', levels: 5 }, { name: 'Wizard', levels: 2 }], levels);
    expect(wl.slots).toEqual([3]);
    expect(wl.pact).toEqual([2, 3]);
    // the sheet's own caster level, by edition
    expect(casterLevel([{ progression: 'half', levels: 1 }], '2014')).toBe(0);
    expect(casterLevel([{ progression: 'half', levels: 3 }], '2014')).toBe(2);
    expect(casterLevel([{ progression: 'half', levels: 3 }, { progression: 'full', levels: 1 }], '2014')).toBe(2);
    expect(casterLevel([{ progression: 'half', levels: 3 }, { progression: 'full', levels: 1 }], '2024')).toBe(3);
  });

  it('feats: SRD 5.2 only, by level and prerequisite; fighting styles, metamagic, invocations with their prerequisites', () => {
    expect(levels.feats.map((f) => f.name).sort()).toEqual(['Ability Score Improvement', 'Alert', 'Boon of Combat Prowess', 'Boon of Dimensional Travel', 'Boon of Fate', 'Boon of Irresistible Offense', 'Boon of Spell Recall', 'Boon of Truesight', 'Boon of the Night Spirit', 'Grappler', 'Magic Initiate', 'Savage Attacker', 'Skilled']);
    expect(levels.fightingStyles.map((f) => f.key)).toEqual(['Archery', 'Defense', 'Great Weapon Fighting', 'Two-Weapon Fighting']);
    expect(levels.metamagic.length).toBe(10);
    const inv = (k: string) => levels.invocations.find((o) => o.key === k)!;
    expect(inv('Thirsting Blade').minLevel).toBe(5);
    expect(inv('Thirsting Blade').requires?.option).toBe('Pact of the Blade');
    expect(inv('Agonizing Blast').repeatable).toBeTrue();
    expect(inv('Armor of Shadows').minLevel).toBeUndefined();
    expect(cls('Cleric').subclass.spells?.['3']).toEqual(['Aid', 'Bless', 'Cure Wounds', 'Lesser Restoration']);
    for (const s of Object.values(cls('Paladin').subclass.spells || {}).flat()) expect(spells.some((x: any) => x.name === s)).withContext(s).toBeTrue();
  });
});

describe('5e level-up', () => {
  it('a Fighter from 1 to 5: hit points (average and a roll), the Champion, an ASI, a mastery, Extra Attack, the proficiency bonus', () => {
    let s = fighter1();
    expect(d(s)['system.attributes.hp.max']).toBe(12);
    // level 2: Action Surge, Tactical Mind; a rolled 3 on the d10
    let p = levelUpPlan(s, levels, 'Fighter')!;
    expect(p.classLevel).toBe(2);
    expect(p.features.map((f) => f.name)).toEqual(['Action Surge (one use)', 'Tactical Mind']);
    expect(stepsFor(p, boxesFor(p, { hp: { mode: 'avg' }, notes: {}, picks: {} }, s, levels, spells, { skill: (k) => k, language: (k) => k, t: (k) => k }))).toEqual(['class', 'hp', 'features', 'review']);
    const r2 = up(s, 'Fighter', (_, ch) => { ch.hp = { mode: 'roll', roll: 3 }; ch.notes['Action Surge (one use)'] = 'once per rest'; });
    s = r2.sheet;
    expect(hpGainOf(r2.plan, { hp: { mode: 'roll', roll: 3 }, notes: {}, picks: {} })).toBe(5);
    expect(d(s)['system.attributes.hp.max']).toBe(17);
    expect(s.system.attributes.hp.value).toBe(17);
    expect(s.items.find((i: any) => i.type === 'class').system.advancement[0].value).toEqual({ 1: 'max', 2: 3 });
    expect(s.items.find((i: any) => i.name === 'Action Surge (one use)').system.aotm.notes).toBe('once per rest');
    // level 3: the Champion
    const r3 = up(s, 'Fighter');
    expect(r3.plan.subclass?.name).toBe('Champion');
    expect(r3.plan.features.map((f) => f.name)).toEqual(['Improved Critical', 'Remarkable Athlete']);
    s = r3.sheet;
    expect(s.items.some((i: any) => i.type === 'subclass' && i.name === 'Champion' && i.system.classIdentifier === 'fighter')).toBeTrue();
    expect(d(s)['system.aotm.classText']).toBe('Fighter 3 (Champion)');
    expect(d(s)['system.attributes.hp.max']).toBe(17 + 8);
    // level 4: +2 Strength (16 → 18), one more weapon mastery
    p = levelUpPlan(s, levels, 'Fighter')!;
    expect(p.asi).toBeTrue();
    expect(p.mastery).toBe(1);
    expect(missing(p, { hp: { mode: 'avg' }, notes: {}, picks: {} }, s, levels)).toEqual({ asi: ['mode'], choices: ['mastery'] });
    expect(missing(p, { hp: { mode: 'avg' }, notes: {}, picks: { mastery: ['Flail'] }, asi: { mode: 'asi', inc: { str: 3 } } }, s, levels)).toEqual({ asi: ['increase'] });
    const r4 = up(s, 'Fighter', (_, ch) => { ch.asi = { mode: 'asi', inc: { str: 2 } }; ch.picks['mastery'] = ['Flail']; });
    s = r4.sheet;
    expect(s.system.abilities.str.value).toBe(18);
    expect(s.system.aotm.weaponMastery).toEqual(['Longsword', 'Greatsword', 'Javelin', 'Flail']);
    expect(d(s)['system.aotm.attacks'][0].hitText).toBe('+6');
    // level 5: Extra Attack, proficiency bonus +3
    const r5 = up(s, 'Fighter');
    expect(r5.plan.features.map((f) => f.name)).toEqual(['Extra Attack', 'Tactical Shift']);
    expect([r5.plan.pbBefore, r5.plan.pbAfter]).toEqual([2, 3]);
    const rows = reviewNumbers(s, r5.sheet);
    expect(rows.find((r) => r.key === 'prof')).toEqual({ key: 'prof', before: 2, after: 3 });
    expect(rows.find((r) => r.key === 'attacks')!.after).toBe('Longsword +7');
    s = r5.sheet;
    expect(d(s)['system.details.level']).toBe(5);
    expect(d(s)['system.attributes.hp.max']).toBe(12 + 5 + 8 + 8 + 8);
    expect(d(s)['system.attributes.ac.value']).toBe(17);
    expect(undoLabel(s)).toBe('Fighter 5');
    // the undo: back to level 4, as it was
    const back = undoLevelUp(s)!;
    expect(classLevelsOf(back)).toEqual([{ name: 'Fighter', levels: 4 }]);
    expect(back.items.some((i: any) => i.name === 'Extra Attack')).toBeFalse();
    expect(undoLabel(back)).toBe('');
    expect(undoLevelUp(back)).toBeNull();
  });

  it('a Wizard from 1 to 3: two spellbook spells a level, slots 2 → 3 → 4/2, the Evoker, level 2 spells at 3', () => {
    let s = wizard1();
    let p = levelUpPlan(s, levels, 'Wizard')!;
    expect([p.spellbook, p.spells, p.cantrips, p.maxSpellLevel]).toEqual([2, 0, 0, 1]);
    expect(p.choices.map((c) => c.id)).toEqual(['scholar']);
    const words = { skill: (k: string) => k, language: (k: string) => k, t: (k: string) => k };
    const b2 = boxesFor(p, { hp: { mode: 'avg' }, notes: {}, picks: {} }, s, levels, spells, words);
    expect(b2.choices.find((b) => b.id === 'scholar')!.options.map((o) => o.key)).toEqual(['arc', 'his']);
    expect(b2.spells.find((b) => b.id === 'spellbook')!.options.every((o) => o.group === '1')).toBeTrue();
    expect(b2.spells.find((b) => b.id === 'spellbook')!.options.some((o) => o.key === 'Magic Missile')).toBeFalse();
    const r2 = up(s, 'Wizard', (_, ch) => { ch.picks['scholar'] = ['arc']; ch.picks['spellbook'] = ['Thunderwave', 'Burning Hands']; });
    s = r2.sheet;
    expect(d(s)['system.spells.spell1.max']).toBe(3);
    expect(s.system.spells.spell1.value).toBe(3);
    expect(s.system.skills.arc.expertise).toBeTrue();
    expect(d(s)['system.skills.arc.total']).toBe(3 + 4);
    const tw = s.items.find((i: any) => i.name === 'Thunderwave');
    expect([tw.system.preparation.prepared, s.items.find((i: any) => i.name === 'Burning Hands').system.preparation.prepared]).toEqual([true, false]);
    p = levelUpPlan(s, levels, 'Wizard')!;
    expect(p.maxSpellLevel).toBe(2);
    expect(p.subclass?.name).toBe('Evoker');
    const r3 = up(s, 'Wizard', (_, ch) => { ch.picks['spellbook'] = ['Misty Step', 'Scorching Ray']; });
    s = r3.sheet;
    expect([1, 2, 3].map((i) => d(s)[`system.spells.spell${i}.max`])).toEqual([4, 2, 0]);
    expect(s.items.find((i: any) => i.name === 'Misty Step').system.level).toBe(2);
    expect(d(s)['system.aotm.classText']).toBe('Wizard 3 (Evoker)');
    expect(d(s)['system.attributes.hp.max']).toBe(8 + 6 + 6);
  });

  it('multiclassing: 13 in both primary abilities; a Fighter 5 / Wizard 1 gets the wizard\'s level 1 and full-caster slots', () => {
    let s = fighter1();
    for (let i = 0; i < 4; i++) s = up(s, 'Fighter', (p, ch) => { if (p.asi) ch.asi = { mode: 'asi', inc: { con: 2 } }; if (p.mastery) ch.picks['mastery'] = ['Flail']; }).sheet;
    expect(multiclassCheck(s, levels, 'Wizard')).toEqual({ ok: false, needs: [{ cls: 'Wizard', abilities: ['int'], any: false }] });
    expect(multiclassCheck(s, levels, 'Barbarian').ok).toBeTrue();
    expect(multiclassCheck(s, levels, 'Monk').needs[0].cls).toBe('Monk');
    s.system.abilities.int.value = 13;
    expect(multiclassCheck(s, levels, 'Wizard').ok).toBeTrue();
    const p = levelUpPlan(s, levels, 'Wizard', start('Wizard'))!;
    expect([p.newClass, p.classLevel, p.charLevel, p.cantrips, p.spellbook]).toEqual([true, 1, 6, 3, 6]);
    expect(p.features.map((f) => f.name)).toEqual(['Spellcasting', 'Ritual Adept', 'Arcane Recovery']);
    const r = up(s, 'Wizard', (_, ch) => { ch.picks['cantrips'] = ['Fire Bolt', 'Light', 'Mage Hand']; ch.picks['spellbook'] = ['Magic Missile', 'Shield', 'Sleep', 'Mage Armor', 'Detect Magic', 'Feather Fall']; });
    s = r.sheet;
    expect(classLevelsOf(s)).toEqual([{ name: 'Fighter', levels: 5 }, { name: 'Wizard', levels: 1 }]);
    expect(d(s)['system.aotm.classText']).toBe('Fighter 5 (Champion) / Wizard 1');
    expect(d(s)['system.details.level']).toBe(6);
    expect(d(s)['system.attributes.prof']).toBe(3);
    expect(d(s)['system.spells.spell1.max']).toBe(2);
    // a multiclass level: the hit die's average, not its maximum; no new saving throws
    expect(d(s)['system.attributes.hp.max']).toBe(d(undoLevelUp(s))['system.attributes.hp.max'] + 4 + 3);
    expect(s.items.find((i: any) => i.type === 'class' && i.name === 'Wizard').system.saves).toBeUndefined();
    expect(d(s)['system.attributes.hd.text']).toBe('5d10 + 1d6');
    // a Fighter 5 → Cleric 1 multiclass: Divine Order, armour training
    const c = clone(undoLevelUp(s));
    c.system.abilities.wis.value = 13;
    const pc = levelUpPlan(c, levels, 'Cleric', start('Cleric'))!;
    expect(pc.start?.option?.options.map((o: any) => o.key)).toEqual(['Protector', 'Thaumaturge']);
    expect(pc.multiclass?.armor).toEqual(['light', 'medium', 'shield']);
    expect(missing(pc, { hp: { mode: 'avg' }, notes: {}, picks: {} }, c, levels)).toEqual({ choices: ['classOption'], spells: ['cantrips', 'spells'] });
  });

  it('feats at an ASI level: by level and prerequisites, Grappler +1, Skilled\'s skills; an Epic Boon to 30', () => {
    let s = fighter1();
    for (let i = 0; i < 3; i++) s = up(s, 'Fighter', (p, ch) => { if (p.asi) ch.asi = { mode: 'asi', inc: { str: 1, con: 1 } }; if (p.mastery) ch.picks['mastery'] = ['Flail']; }).sheet;
    const p = levelUpPlan(s, levels, 'Fighter')!;
    expect(p.classLevel).toBe(5);
    s.items.find((i: any) => i.type === 'class').system.levels = 5;
    const p6 = levelUpPlan(s, levels, 'Fighter')!;
    const names = featsFor(s, levels, p6).map((f) => f.name);
    expect(names).toContain('Grappler');
    expect(names).not.toContain('Boon of Fate');
    expect(names).not.toContain('Boon of Spell Recall');
    const r = applyLevelUp(s, p6, { hp: { mode: 'avg' }, notes: {}, picks: { mastery: [] }, asi: { mode: 'feat', inc: {}, feat: 'Grappler', featInc: 'str' } }, data);
    expect(r.system.abilities.str.value).toBe(18);
    expect(r.items.some((i: any) => i.name === 'Grappler')).toBeTrue();
    const sk = applyLevelUp(s, p6, { hp: { mode: 'avg' }, notes: {}, picks: {}, asi: { mode: 'feat', inc: {}, feat: 'Skilled', skills: ['ste', 'ins', 'his'] } }, data);
    expect(['ste', 'ins', 'his'].map((k) => sk.system.skills[k].value)).toEqual([1, 1, 1]);
    // level 19: an Epic Boon raises to 30
    const hi = clone(s);
    hi.items.find((i: any) => i.type === 'class').system.levels = 18;
    hi.system.abilities.str.value = 20;
    const p19 = levelUpPlan(hi, levels, 'Fighter')!;
    expect(p19.epicBoon).toBeTrue();
    expect(featsFor(hi, levels, p19).map((f) => f.name)).toContain('Boon of Combat Prowess');
    const b = applyLevelUp(hi, p19, { hp: { mode: 'avg' }, notes: {}, picks: {}, asi: { mode: 'feat', inc: {}, feat: 'Boon of Combat Prowess', featInc: 'str' } }, data);
    expect(b.system.abilities.str.value).toBe(21);
  });

  it('a warlock\'s invocations need their level and pact; a sorcerer\'s metamagic; a paladin\'s Blessed Warrior cantrips', () => {
    const w: any = { name: 'W', system: { abilities: scores([8, 14, 14, 10, 12, 16]) }, items: [{ type: 'class', name: 'Warlock', system: { levels: 4, hd: { denomination: 'd8' }, spellcasting: { progression: 'pact', ability: 'cha' } } }, { type: 'feat', name: 'Pact of the Blade' }] };
    const p = levelUpPlan(w, levels, 'Warlock')!;
    expect(p.invocations).toBe(2);
    const words = { skill: (k: string) => k, language: (k: string) => k, t: (k: string) => k };
    const keys = boxesFor(p, { hp: { mode: 'avg' }, notes: {}, picks: {} }, w, levels, spells, words).choices.find((b) => b.id === 'invocations')!.options.map((o) => o.key);
    expect(keys).toContain('Thirsting Blade');
    expect(keys).not.toContain('Pact of the Blade');
    expect(keys).not.toContain('Lifedrinker');
    expect(keys).not.toContain('Investment of the Chain Master');
    const sorc: any = { name: 'S', system: { abilities: scores([8, 14, 14, 10, 12, 16]) }, items: [{ type: 'class', name: 'Sorcerer', system: { levels: 1, hd: { denomination: 'd6' }, spellcasting: { progression: 'full', ability: 'cha' } } }] };
    const ps = levelUpPlan(sorc, levels, 'Sorcerer')!;
    expect(ps.choices.map((c) => c.id)).toEqual(['metamagic2']);
    expect(ps.spells).toBe(2);
    const pal: any = { name: 'P', system: { abilities: scores([16, 10, 14, 8, 10, 14]) }, items: [{ type: 'class', name: 'Paladin', system: { levels: 1, hd: { denomination: 'd10' }, spellcasting: { progression: 'half', ability: 'cha' } } }] };
    const pp = levelUpPlan(pal, levels, 'Paladin')!;
    const ch: LevelUpChoices = { hp: { mode: 'avg' }, notes: {}, picks: { fightingStyle: ['Blessed Warrior'], spells: ['Bless'] } };
    expect(missing(pp, ch, pal, levels)).toEqual({ choices: ['fightingStyle:spells'] });
    ch.picks['fightingStyle:spells'] = ['Guidance', 'Sacred Flame'];
    const out = applyLevelUp(pal, pp, ch, data);
    expect(out.items.filter((i: any) => i.type === 'spell').map((i: any) => i.name).sort()).toEqual(['Bless', 'Guidance', 'Sacred Flame']);
    expect(out.items.some((i: any) => i.name === 'Blessed Warrior')).toBeTrue();
  });
});

describe('5e derived numbers by edition', () => {
  it('the edition field; exhaustion: 2024 −2 per level, 2014 its six steps (speed halved, hit points halved)', () => {
    const s: any = { system: { abilities: scores([10, 12, 14, 10, 10, 10]), attributes: { exhaustion: 2, movement: { walk: 30 } } }, items: [{ type: 'class', name: 'Fighter', system: { levels: 4, hd: { denomination: 'd10' } } }] };
    expect(dnd5eEdition(s)).toBe('2024');
    expect(d(s)['system.aotm.roll.d20']).toBe(-4);
    expect(d(s)['system.aotm.speedNow']).toBe(20);
    const old = clone(s);
    old.system.aotm = { edition: 'dnd-5e-2014' };
    expect(dnd5eEdition(old)).toBe('2014');
    expect(d(old)['system.aotm.roll.d20']).toBe(0);
    expect(d(old)['system.aotm.speedNow']).toBe(15);
    expect(d(old)['system.aotm.exhaustionNote']).toBe('Disadvantage on ability checks; Speed halved');
    const hp = d(old)['system.attributes.hp.max'];
    old.system.attributes.exhaustion = 4;
    expect(d(old)['system.attributes.hp.max']).toBe(Math.floor(hp / 2));
    old.system.attributes.exhaustion = 5;
    expect(d(old)['system.aotm.speedNow']).toBe(0);
    expect(d(old)['system.aotm.editionText']).toBe('2014 rules (SRD 5.1)');
  });

  it('Draconic Resilience: hit points per sorcerer level; unarmoured AC 10 + Dex + Cha (2024) or 13 + Dex (2014)', () => {
    const s: any = { system: { abilities: scores([8, 14, 14, 10, 12, 16]) }, items: [{ type: 'class', name: 'Sorcerer', system: { levels: 3, hd: { denomination: 'd6' }, spellcasting: { progression: 'full', ability: 'cha' } } }, { type: 'feat', name: 'Draconic Resilience' }] };
    expect(d(s)['system.attributes.hp.max']).toBe(6 + 2 + 2 * (4 + 2) + 3);
    expect(d(s)['system.attributes.ac.value']).toBe(10 + 2 + 3);
    s.system.aotm = { edition: 'dnd-5e-2014' };
    expect(d(s)['system.attributes.ac.value']).toBe(13 + 2);
    // a level-up's HitPoints advancement: the faces it recorded
    s.items[0].system.advancement = [{ type: 'HitPoints', value: { 1: 'max', 2: 1, 3: 'avg' } }];
    expect(d(s)['system.attributes.hp.max']).toBe((6 + 2) + (1 + 2) + (4 + 2) + 3);
    // Dwarven Toughness by the trait's name (a 2014 hill dwarf)
    const hill: any = { system: { abilities: scores([10, 10, 14, 10, 14, 10]) }, items: [{ type: 'class', name: 'Cleric', system: { levels: 1, hd: { denomination: 'd8' } } }, { type: 'race', name: 'Hill Dwarf' }, { type: 'feat', name: 'Dwarven Toughness' }] };
    expect(d(hill)['system.attributes.hp.max']).toBe(8 + 2 + 1);
  });
});

// ---- the 2014 rules (SRD 5.1): the same wizard with the 2014 tables
import levels14Raw from '../assets/templates/dnd5e/character/data-2014/levels.json';
import classes14Raw from '../assets/templates/dnd5e/character/data-2014/classes.json';
import low14 from '../assets/templates/dnd5e/character/data-2014/spells.json';
import high14 from '../assets/templates/dnd5e/character/data-2014/spells-high.json';
const levels14 = localize(levels14Raw as any, 'en') as LevelsData;
const classes14 = localize(classes14Raw as any, 'en') as any[];
const spells14 = localize([...(low14 as any[]), ...(high14 as any[])], 'en');
const start14 = (name: string) => { const a = classes14.find((c) => c.name === name).system.aotm; return { option: a.option?.count ? a.option : undefined, expertise: a.expertise || 0, grants: a.grants, alwaysPrepared: a.alwaysPrepared }; };
const sheet14 = (cls: string, lv: number, sc: number[], extra: any[] = []) => ({
  name: 'X', system: { aotm: { edition: 'dnd-5e-2014' }, abilities: scores(sc), attributes: { hp: { value: 10 } } },
  items: [{ type: 'class', name: cls, system: { levels: lv, hd: { denomination: `d${levels14.classes.find((c) => c.name === cls)!.hd}` }, spellcasting: { progression: levels14.classes.find((c) => c.name === cls)!.progression, ability: levels14.classes.find((c) => c.name === cls)!.ability } } }, ...extra],
});

describe('5e level-up, 2014 rules (SRD 5.1)', () => {
  it('a Hill Dwarf Life cleric 1 → 3: prepared = Wisdom modifier + level, domain spells at 3, level 2 spells', () => {
    let s: any = sheet14('Cleric', 1, [10, 8, 16, 10, 16, 12], [{ type: 'subclass', name: 'Life Domain', system: { classIdentifier: 'cleric' } }, { type: 'feat', name: 'Dwarven Toughness' }]);
    expect(dnd5eEdition(s)).toBe('2014');
    let p = levelUpPlan(s, levels14, 'Cleric')!;
    expect(p.formula).toEqual({ before: 4, after: 5, ability: 'wis' });
    expect(p.spells).toBe(1);
    expect(p.subclassName).toBe('Life Domain');
    const ch: LevelUpChoices = { hp: { mode: 'avg' }, notes: {}, picks: { spells: ['Bless'] } };
    expect(missing(p, ch, s, levels14)).toEqual({});
    s = applyLevelUp(s, p, ch, { spells: spells14, levels: levels14 });
    expect(derivedValues('dnd5e', s)['system.attributes.hp.max']).toBe((8 + 3 + 1) + (5 + 3 + 1));
    p = levelUpPlan(s, levels14, 'Cleric')!;
    expect(p.maxSpellLevel).toBe(2);
    expect(p.alwaysPrepared.length).toBeGreaterThan(0);
    s = applyLevelUp(s, p, { hp: { mode: 'avg' }, notes: {}, picks: { spells: ['Aid'] } }, { spells: spells14, levels: levels14 });
    for (const n of p.alwaysPrepared) expect(s.items.some((i: any) => i.name === n && i.system.preparation.mode === 'always')).withContext(n).toBeTrue();
    expect([1, 2].map((i) => derivedValues('dnd5e', s)[`system.spells.spell${i}.max`])).toEqual([4, 2]);
  });

  it('a 2014 paladin: no spells at 1, then Charisma + half its level at 2; its fighting styles; a bard learns spells; a sorcerer\'s metamagic at 3', () => {
    const pal: any = sheet14('Paladin', 1, [16, 10, 14, 8, 10, 14]);
    expect(derivedValues('dnd5e', pal)['system.spells.spell1.max'] || 0).toBe(0);
    const p = levelUpPlan(pal, levels14, 'Paladin')!;
    expect(p.formula?.after).toBe(3);
    expect(p.spells).toBe(3);
    const fs = p.choices.find((c) => c.kind === 'fightingStyle')!;
    const words = { skill: (k: string) => k, language: (k: string) => k, t: (k: string) => k };
    expect(boxesFor(p, { hp: { mode: 'avg' }, notes: {}, picks: {} }, pal, levels14, spells14, words).choices.find((b) => b.id === fs.id)!.options.map((o) => o.key)).toEqual(['Defense', 'Dueling', 'Great Weapon Fighting', 'Protection']);
    const out = applyLevelUp(pal, p, { hp: { mode: 'avg' }, notes: {}, picks: { [fs.id]: ['Dueling'], spells: ['Bless', 'Shield of Faith', 'Heroism'] } }, { spells: spells14, levels: levels14 });
    expect(out.items.some((i: any) => i.name === 'Dueling')).toBeTrue();
    expect(derivedValues('dnd5e', out)['system.spells.spell1.max']).toBe(2);
    const bard = levelUpPlan(sheet14('Bard', 1, [8, 14, 12, 10, 10, 16]), levels14, 'Bard')!;
    expect([bard.spells, bard.cantrips, bard.cls.spells]).toEqual([1, 0, 'known']);
    const sorc = levelUpPlan(sheet14('Sorcerer', 2, [8, 14, 14, 10, 10, 16]), levels14, 'Sorcerer')!;
    expect(sorc.choices.map((c) => c.kind)).toEqual(['metamagic']);
    expect(levels14.metamagic.length).toBe(8);
    const ftr = sheet14('Fighter', 5, [16, 12, 14, 8, 10, 10]);
    expect(levelUpPlan(ftr, levels14, 'Fighter')!.asi).toBeTrue();
    expect(featsFor(ftr, levels14, levelUpPlan(ftr, levels14, 'Fighter')!).map((f) => f.name)).toEqual(['Grappler']);
    // 2014 multiclass slots: a paladin 2 / sorcerer 1 counts 1 + 1
    expect(slotsFor([{ name: 'Paladin', levels: 2 }, { name: 'Sorcerer', levels: 1 }], levels14).slots).toEqual([3]);
  });
});
