// Pathfinder 1e, Pathfinder 2e, Call of Cthulhu 7e, Fallout 2d20, ArmaKitten and Daggerheart: roll rules, derived
// values, slot tables across Foundry, Roll20 and AOTM sheets, guided creation data. Pure logic
// (scripts/test-logic.sh).
import pf1Rules from '../assets/templates/pf1e/rules.json';
import pf2Rules from '../assets/templates/pf2e/rules.json';
import cocRules from '../assets/templates/coc7/rules.json';
import pf1Foundry from '../assets/templates/pf1e/samples/foundry.json';
import pf1Roll20 from '../assets/templates/pf1e/samples/roll20.json';
import pf2Foundry from '../assets/templates/pf2e/samples/foundry.json';
import pf2Roll20 from '../assets/templates/pf2e/samples/roll20.json';
import cocFoundry from '../assets/templates/coc7/samples/foundry.json';
import cocRoll20 from '../assets/templates/coc7/samples/roll20.json';
import cocCreation from '../assets/templates/coc7/character/creation.json';
import cocTemplate from '../assets/templates/coc7/character/template.json';
import cocOccupations from '../assets/templates/coc7/character/occupations.json';
import pf2Creation from '../assets/templates/pf2e/character/creation.json';
import pf2Template from '../assets/templates/pf2e/character/template.json';
import pf2Ancestries from '../assets/templates/pf2e/character/data/ancestries.json';
import pf2Backgrounds from '../assets/templates/pf2e/character/data/backgrounds.json';
import pf2Classes from '../assets/templates/pf2e/character/data/classes.json';
import foRules from '../assets/templates/fallout/rules.json';
import foFoundry from '../assets/templates/fallout/samples/foundry.json';
import foRoll20 from '../assets/templates/fallout/samples/roll20.json';
import akRules from '../assets/templates/armakitten/rules.json';
import dhRules from '../assets/templates/daggerheart/rules.json';
import dhSample from '../assets/templates/daggerheart/samples/aotm.json';
import dhSystems from '../assets/templates/systems.json';
import { readFileSync } from 'node:fs';
import { getPath, setPath } from './field-path';
import { degreeOf, describe as say, evaluate, judge2d20, percentileLevel, percentileWith } from './roll-eval';
import { rollSlot, SlotBook } from './live/slots';
import { applyEntries } from './live/holder';
import { COC_SKILLS, derivedValues, FALLOUT_SKILLS, falloutMelee, falloutNextXp, materialize, PF2E_SKILLS } from './derive';
import { pathTable, readField } from './sheet-paths';
import { boostMods, boostPicksOk, describeRoll, evalFormula, parseDice, pointBuy, rollFormula } from './char-creation/creation-rules';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const roll = (...faces: number[]) => ({ value: faces.reduce((a, b) => a + b, 0), rolls: faces.map((value) => ({ value })) });
/** Dice that come out in the given order. */
const dice = (...faces: number[]) => () => faces.shift()!;
const r20 = (sheet: any, game: string) => ({ ...clone(sheet), game });

describe('roll rules', () => {
  it('Pathfinder 2e: four degrees, ±10 and natural 20/1 shift one step', () => {
    expect(degreeOf(25, 15, 15)).toBe('critical-success');
    expect(degreeOf(15, 8, 15)).toBe('success');
    expect(degreeOf(14, 8, 15)).toBe('failure');
    expect(degreeOf(5, 3, 15)).toBe('critical-failure');
    expect(degreeOf(16, 20, 15)).toBe('critical-success'); // a success, one step up
    expect(degreeOf(10, 20, 15)).toBe('success'); // a failure, one step up
    expect(degreeOf(15, 1, 15)).toBe('failure'); // a success, one step down
    expect(degreeOf(26, 1, 15)).toBe('success'); // a critical success, one step down
    expect(degreeOf(3, 1, 15)).toBe('critical-failure');
    expect(degreeOf(14, 20, 15, 'simple')).toBe('failure');
  });

  it('the sheet\'s d20 mode adds the modifier and judges a DC', () => {
    const pf2 = pf2Rules.rules.roll.default as any;
    const r: any = roll(12);
    r.results = evaluate(pf2, r, 7);
    expect([r.results.total, r.results.outcome]).toEqual([19, undefined]);
    expect(say(pf2, r)).toBe('Rolled 12 + 7 = 19');
    const withDc: any = { ...roll(20), dc: 30 };
    withDc.results = evaluate(pf2, withDc, 5);
    expect(withDc.results.outcome).toBe('success'); // 25 fails DC 30, the natural 20 makes it a success
    expect(say(pf2, withDc)).toContain('natural 20');
    expect(evaluate(pf1Rules.rules.roll.default as any, { ...roll(9), dc: 12 }, 3).outcome).toBe('success');
  });

  it('Call of Cthulhu: levels, critical 01, fumble 100 or 96+ under 50', () => {
    expect(percentileLevel(1, 40)).toBe('critical');
    expect(percentileLevel(8, 40)).toBe('extreme');
    expect(percentileLevel(20, 40)).toBe('hard');
    expect(percentileLevel(40, 40)).toBe('success');
    expect(percentileLevel(41, 40)).toBe('failure');
    expect(percentileLevel(96, 40)).toBe('fumble');
    expect(percentileLevel(96, 60)).toBe('failure');
    expect(percentileLevel(100, 99)).toBe('fumble');
  });

  it('bonus and penalty dice: extra tens, the best or the worst counts; 00 + 0 is 100', () => {
    expect(percentileWith(57, [2], 1)).toBe(27); // 57 or 27: bonus keeps 27
    expect(percentileWith(27, [6], -1)).toBe(67); // penalty keeps 67
    expect(percentileWith(100, [10], 1)).toBe(100); // 00+0 and 00+0
    expect(percentileWith(100, [3], 1)).toBe(30);
    expect(percentileWith(41, [10, 9], 2)).toBe(1); // 01 with a tens die of 0
    const coc = cocRules.rules.roll.default as any;
    const r: any = { ...roll(57, 2), bonus: 1 };
    r.results = evaluate(coc, r, 60);
    expect([r.results.roll, r.results.outcome]).toEqual([27, 'hard']);
    expect(say(coc, r)).toContain('bonus 1');
    // Without bonus dice a percentile roll reads as before.
    expect(evaluate(coc, roll(57), 50).outcome).toBe('failure');
  });

  it('the live table rolls slots the same way', () => {
    expect(rollSlot(7, '1d20+', 15, dice(18), { degrees: 'pf2e' }).outcome).toBe('critical-success');
    expect(rollSlot(14, '1d20+', 15, dice(1), { degrees: 'pf2e' }).outcome).toBe('failure');
    expect(rollSlot(7, '1d20+', 15, dice(1), { degrees: 'pf2e' }).outcome).toBe('critical-failure');
    expect(rollSlot(7, '1d20+', 15, dice(8)).outcome).toBe('success');
    expect(rollSlot(60, '1d100<=', undefined, dice(1)).outcome).toBe('critical');
    expect(rollSlot(40, '1d100<=', undefined, dice(97)).outcome).toBe('fumble');
    const b = rollSlot(50, '1d100<=', undefined, dice(73, 1), { bonus: 1 });
    expect([b.value, b.dice, b.outcome, b.results]).toEqual([13, '1d100+1d10', 'hard', [73, 1]]);
    expect(rollSlot(50, '1d100<=', undefined, dice(13, 9), { bonus: -1 }).value).toBe(93);
  });
});

describe('derived values', () => {
  it('Pathfinder 2e from a Foundry export: boosts, HP, perception, saves, skills, AC, coins, conditions', () => {
    const d = derivedValues('pf2e', pf2Foundry);
    expect(['str', 'dex', 'con', 'int', 'wis', 'cha'].map((k) => d[`system.abilities.${k}.mod`])).toEqual([1, 4, 0, 1, 3, 0]);
    expect(d['system.attributes.hp.max']).toBe(26);
    expect(d['system.perception.value']).toBe(9);
    expect([d['system.saves.fortitude.value'], d['system.saves.reflex.value'], d['system.saves.will.value']]).toEqual([6, 10, 7]);
    expect(d['system.attributes.ac.value']).toBe(19);
    expect(d['system.skills.acrobatics.value']).toBe(8);
    expect(d['system.skills.medicine.value']).toBe(7); // trained by the background
    expect(d['system.skills.nature.value']).toBe(7); // trained by the class
    expect(d['system.skills.arcana.value']).toBe(1);
    expect([d['system.currency.gp'], d['system.currency.sp']]).toEqual([12, 8]);
    expect(d['system.conditions.frightened.value']).toBe(1);
    expect(d['system.attributes.speed.value']).toBe(30);
  });

  it('Pathfinder 1e from a Foundry export: modifiers, BAB, saves, HP, skills, AC, CMB, conditions', () => {
    const d = derivedValues('pf1e', pf1Foundry);
    expect(['str', 'dex', 'con', 'int', 'wis', 'cha'].map((k) => d[`system.abilities.${k}.mod`])).toEqual([3, 1, 2, 0, 1, -1]);
    expect([d['system.details.level.value'], d['system.attributes.bab.total']]).toEqual([2, 2]);
    expect(['fort', 'ref', 'will'].map((s) => d[`system.attributes.savingThrows.${s}.total`])).toEqual([5, 1, 1]);
    expect(d['system.attributes.hp.max']).toBe(22);
    expect(d['system.attributes.hp.value']).toBeUndefined(); // stored: 20
    expect([d['system.skills.clm.mod'], d['system.skills.int.mod'], d['system.skills.acr.mod'], d['system.skills.per.mod']]).toEqual([8, 3, 2, 3]);
    expect([d['system.attributes.ac.normal.total'], d['system.attributes.ac.touch.total'], d['system.attributes.ac.flatFooted.total']]).toEqual([17, 11, 16]);
    expect([d['system.attributes.cmb.total'], d['system.attributes.cmd.total'], d['system.attributes.init.total']]).toEqual([5, 16, 1]);
    expect(d['system.conditions.shaken']).toBeTrue();
    // Newer exports keep only an offset from the maximum.
    const v12 = clone(pf1Foundry) as any;
    v12.system.attributes.hp = { offset: -5, temp: 0, nonlethal: 0 };
    expect(derivedValues('pf1e', v12)['system.attributes.hp.value']).toBe(17);
  });

  it('Call of Cthulhu from Foundry: half and fifth, HP, MP, build, move, skills from items, the story', () => {
    const d = derivedValues('coc7', cocFoundry);
    expect([d['system.characteristics.dex.half'], d['system.characteristics.dex.fifth']]).toEqual([35, 14]);
    expect([d['system.attribs.hp.max'], d['system.attribs.mp.max']]).toEqual([11, 13]);
    expect([d['system.attribs.db.value'], d['system.attribs.build.value'], d['system.attribs.mov.value']]).toEqual(['0', 0, 8]);
    expect(d['system.skills.library-use.value']).toBe(70);
    expect(d['system.skills.spot-hidden.value']).toBe(45);
    expect(d['system.skills.dodge.value']).toBe(35);
    expect(d['system.skills.language-own.value']).toBe(75);
    expect(d['system.attribs.san.max']).toBe(96);
    expect(d['system.story'][0]).toEqual({ title: 'Personal Description', text: 'Tall, ink on her fingers, never without a pencil.' });
  });

  it('Call of Cthulhu from Roll20, read through the slot table: half values and the story', () => {
    const sheet = r20(cocRoll20, 'coc7');
    const table = pathTable(cocRules);
    const d = derivedValues('coc7', sheet, (p) => readField(table, sheet, p));
    expect([d['system.characteristics.edu.half'], d['system.skills.spot-hidden.value'], d['system.skills.spot-hidden.fifth']]).toEqual([40, 60, 12]);
    expect(d['system.story'].map((s: any) => s.title)).toEqual(['Personal description', 'Ideology and beliefs']);
    expect(readField(table, sheet, 'system.conditions.tempoInsane.value')).toBeTrue();
  });

  it('a blank AOTM sheet gets base skill values; stored values always win', () => {
    const blank = { name: 'x', game: 'coc7', system: { characteristics: { dex: { value: 60 }, edu: { value: 70 } }, skills: { listen: { value: 55 } } } };
    const d = derivedValues('coc7', blank);
    expect([d['system.skills.dodge.value'], d['system.skills.language-own.value'], d['system.skills.listen.value'], d['system.skills.climb.value']]).toEqual([30, 70, 55, 20]);
    const m = materialize('pf2e', pf2Foundry, ['system.attributes.hp.max', 'system.attributes.hp.value']);
    expect(m.system.attributes.hp.value).toBe(21);
    expect(m.system.attributes.hp.max).toBe(26);
    expect((pf2Foundry as any).system.attributes.hp.max).toBeUndefined(); // a copy
  });
});

describe('slot tables of the three systems', () => {
  const pf1 = SlotBook.fromRules('pf1e', pf1Rules);
  const pf2 = SlotBook.fromRules('pf2e', pf2Rules);
  const coc = SlotBook.fromRules('coc7', cocRules);

  it('read hit points on Foundry and Roll20 sheets (derived maxima included)', () => {
    expect(pf2.read(pf2Foundry, pf2.slot('tracks.hp')!)).toEqual(jasmine.objectContaining({ value: 21 }));
    expect(pf2.display(pf2Foundry, pf2.slot('tracks.hp')!)).toBe('21/26');
    expect(pf2.display(r20(pf2Roll20, 'pf2e'), pf2.slot('tracks.hp')!)).toBe('18/31');
    expect(pf1.display(pf1Foundry, pf1.slot('tracks.hp')!)).toBe('20/22');
    expect(pf1.display(r20(pf1Roll20, 'pf1e'), pf1.slot('tracks.hp')!)).toBe('14/21');
    expect(coc.display(cocFoundry, coc.slot('tracks.hp')!)).toBe('10/11');
    expect(coc.display(r20(cocRoll20, 'coc7'), coc.slot('tracks.sanity')!)).toBe('48/99');
    expect(pf2.display(pf2Foundry, pf2.slot('currencies.gp')!)).toBe('12');
    expect(pf2.display(pf2Foundry, pf2.slot('tracks.frightened')!)).toBe('1/4');
    expect(pf1.read(pf1Foundry, pf1.slot('conditions.shaken')!)).toBeTrue();
    expect(pf1.read(r20(pf1Roll20, 'pf1e'), pf1.slot('conditions.fatigued')!)).toBeTrue();
  });

  it('give each roll its number: derived on Foundry, stored on Roll20', () => {
    expect(pf2.rollNumber(pf2Foundry, pf2.slot('roll.stealth')!)).toBe(8);
    expect(pf2.rollNumber(r20(pf2Roll20, 'pf2e'), pf2.slot('roll.will')!)).toBe(11);
    expect(pf1.rollNumber(pf1Foundry, pf1.slot('roll.fortitude')!)).toBe(5);
    expect(pf1.rollNumber(pf1Foundry, pf1.slot('roll.str')!)).toBe(3);
    expect(pf1.rollNumber(r20(pf1Roll20, 'pf1e'), pf1.slot('roll.stealth')!)).toBe(14);
    expect(coc.rollNumber(cocFoundry, coc.slot('roll.library-use')!)).toBe(70);
    expect(coc.rollNumber(r20(cocRoll20, 'coc7'), coc.slot('roll.spot-hidden')!)).toBe(60);
    expect(pf2.rollOptions).toEqual({ degrees: 'pf2e' });
    expect(pf1.rollOptions).toEqual({ degrees: 'simple' });
  });

  it('write damage, conditions, coin and items on every format', () => {
    // PF1 Foundry with only an offset: the current hit points are written in, then lowered.
    const v12 = clone(pf1Foundry) as any;
    v12.system.attributes.hp = { offset: 0, temp: 0, nonlethal: 0 };
    const hit = pf1.apply(v12, [pf1.effect(pf1.slot('tracks.hp')!, { op: 'adjust', delta: -6 }, 'c1')]);
    expect(hit.sheet.system.attributes.hp.value).toBe(16);
    const r = pf1.apply(r20(pf1Roll20, 'pf1e'), [pf1.effect(pf1.slot('tracks.hp')!, { op: 'adjust', delta: -4 }, 'c1')]);
    expect(r.sheet.attribs.find((a: any) => a.name === 'hp').current).toBe('10');
    // PF2e: frightened 1 (a condition item) becomes 3; the value stops at its maximum.
    const fr = pf2.apply(clone(pf2Foundry), [pf2.effect(pf2.slot('tracks.frightened')!, { op: 'adjust', delta: 2 }, 'c1')]);
    expect(fr.sheet.system.conditions.frightened.value).toBe(3);
    expect(pf2.apply(clone(pf2Foundry), [pf2.effect(pf2.slot('tracks.frightened')!, { op: 'adjust', delta: 9 }, 'c1')]).sheet.system.conditions.frightened.value).toBe(4);
    const prone = pf2.apply(clone(pf2Foundry), [pf2.effect(pf2.slot('conditions.prone')!, { op: 'on' }, 'c1')]);
    expect(pf2.read(prone.sheet, pf2.slot('conditions.prone')!)).toBeTrue();
    const gold = pf2.apply(clone(pf2Foundry), [pf2.effect(pf2.slot('currencies.gp')!, { op: 'adjust', delta: -5 }, 'c1')]);
    expect(gold.sheet.system.currency.gp).toBe(7);
    expect(() => pf2.apply(clone(pf2Foundry), [pf2.effect(pf2.slot('currencies.gp')!, { op: 'adjust', delta: -50 }, 'c1')])).toThrowError(/currencies/);
    const dying = pf2.apply(r20(pf2Roll20, 'pf2e'), [pf2.effect(pf2.slot('tracks.dying')!, { op: 'adjust', delta: 1 }, 'c1')]);
    expect(dying.sheet.attribs.find((a: any) => a.name === 'hit_points_dying').current).toBe('1');
    // CoC: temporary insanity and sanity loss.
    const mad = coc.apply(clone(cocFoundry), [coc.effect(coc.slot('conditions.temporary-insanity')!, { op: 'on' }, 'c1'), coc.effect(coc.slot('tracks.sanity')!, { op: 'adjust', delta: -6 }, 'c1')]);
    expect([mad.sheet.system.conditions.tempoInsane.value, mad.sheet.system.attribs.san.value]).toEqual([true, 54]);
    const sane = coc.apply(r20(cocRoll20, 'coc7'), [coc.effect(coc.slot('conditions.temporary-insanity')!, { op: 'off' }, 'c1')]);
    expect(coc.read(sane.sheet, coc.slot('conditions.temporary-insanity')!)).toBeFalse();
    // A blank AOTM sheet: no item list yet, no conditions object yet.
    const blank = { name: 'Blank', game: 'pf2e', system: {} };
    const given = pf2.apply(blank, [pf2.effect(pf2.inventory!, { op: 'give', item: { name: 'Torch', qty: 2 } }, 'c1'), pf2.effect(pf2.slot('conditions.prone')!, { op: 'on' }, 'c1')]);
    expect(given.sheet.items.map((i: any) => [i.name, i.system.quantity])).toEqual([['Torch', 2]]);
    expect(given.sheet.system.conditions.prone.value).toBeTrue();
    const gear = pf2.apply(r20(pf2Roll20, 'pf2e'), [pf2.effect(pf2.inventory!, { op: 'give', item: { name: 'Candles', qty: 2 } }, 'c1')]);
    expect(gear.sheet.attribs.find((a: any) => /items-other_.*_other_quantity$/.test(a.name) && a.current === '8')).toBeTruthy();
  });

  it('read Roll20 lists and names through the aliases', () => {
    const t = pathTable(pf2Rules);
    const s = r20(pf2Roll20, 'pf2e');
    expect(readField(t, s, 'items.class.name')).toBe('Cleric');
    expect(readField(t, s, 'items.equipment').map((i: any) => [i.name, i.system.quantity])).toEqual([["Healer's tools", '1'], ['Candles', '6']]);
    expect(readField(t, s, 'system.abilities.wis.mod')).toBe('4');
    const t1 = pathTable(pf1Rules);
    const s1 = r20(pf1Roll20, 'pf1e');
    expect(readField(t1, s1, 'system.attributes.ac.touch.total')).toBe('14');
    expect(readField(t1, s1, 'items.loot').map((i: any) => i.name)).toEqual(["Thieves' tools", 'Caltrops']);
    // A blank sheet keeps its class and ancestry as plain text.
    expect(readField(t, { name: 'b', game: 'pf2e', system: { details: { class: { value: 'Bard' } } } }, 'items.class.name')).toBe('Bard');
  });

  it('every skill of each sheet is a slot, and every slot path is one the sheet shows', () => {
    for (const [sk] of PF2E_SKILLS) expect(pf2.slot(`roll.${sk}`)?.at['foundry']).toBe(`system.skills.${sk}.value`);
    for (const s of COC_SKILLS) expect(coc.slot(`roll.${s.key}`)?.at['roll20']).toBe(`@${s.r20}`);
    expect(pf1.rollables.length).toBe(6 + 5 + 35);
  });
});

describe('guided creation data', () => {
  const modes = ['choice', 'form', 'dots', 'scores', 'points', 'boosts', 'summary'];
  const check = (cc: any) => {
    for (const id of cc.sequence) {
      const st = cc.steps[id];
      expect(st).withContext(id).toBeTruthy();
      expect(modes).withContext(id).toContain(st.mode);
      expect(st.title).withContext(id).toBeTruthy();
      if (st.mode === 'choice') expect(st.ref).withContext(id).toMatch(/^\/assets\/templates\//);
      if (st.mode === 'form') for (const f of st.fields) expect(f.name).withContext(id).toBeTruthy();
    }
    expect(Object.keys(cc.steps).sort()).toEqual([...cc.sequence].sort());
  };

  it('Call of Cthulhu: every step, every occupation formula and skill', () => {
    check(cocCreation);
    const scores = { str: 50, con: 50, siz: 60, dex: 70, app: 45, int: 65, pow: 55, edu: 80 };
    const keys = new Set(COC_SKILLS.map((s) => s.key));
    for (const o of cocOccupations as any[]) {
      const n = evalFormula(o.system.points, scores);
      expect(n).withContext(o.name).toBeGreaterThanOrEqual(240);
      for (const k of o.system.skills) expect(k === '*' || keys.has(k)).withContext(`${o.name}: ${k}`).toBeTrue();
      expect(o.system.creditRating[0]).toBeLessThanOrEqual(o.system.creditRating[1]);
    }
    const st: any = cocCreation.steps;
    expect(evalFormula(st.interests.budget, scores)).toBe(130);
    for (const k of st.interests.all) expect(keys.has(k)).withContext(k).toBeTrue();
    expect(st.interests.all).not.toContain('cthulhu-mythos');
    expect(st.characteristics.keys.map((k: any) => parseDice(k.roll) !== null)).not.toContain(false);
    // The biography paths exist in the template.
    for (const f of st.backstory.fields) expect(f.path).toMatch(/^system\.biography\.\d+\.value$/);
    expect((cocTemplate as any).system.biography.length).toBe(st.backstory.fields.length);
    expect((cocTemplate as any)._stats).toBeUndefined();
  });

  it('Pathfinder 2e: every step and data file', () => {
    check(pf2Creation);
    const abil = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
    for (const a of pf2Ancestries as any[]) {
      expect([6, 8, 10]).toContain(a.system.hp);
      for (const k of [...a.system.aotm.boosts, ...a.system.aotm.flaws]) expect(abil).toContain(k);
      expect(a.system.aotm.boosts.length + a.system.aotm.free).toBeGreaterThanOrEqual(2);
    }
    for (const b of pf2Backgrounds as any[]) {
      expect(b.system.aotm.boosts.length).toBe(2);
      for (const s of b.system.trainedSkills.value) expect(PF2E_SKILLS.map((x) => x[0])).toContain(s);
    }
    for (const c of pf2Classes as any[]) {
      for (const k of c.system.keyAbility.value) expect(abil).toContain(k);
      for (const s of c.system.trainedSkills.value) expect(PF2E_SKILLS.map((x) => x[0])).toContain(s);
    }
    expect((pf2Template as any)._stats.systemId).toBe('pf2e');
  });

  it('dice, formulas, point buy and boosts', () => {
    expect(parseDice('(2d6+6)*5')).toEqual({ n: 2, sides: 6, plus: 6, times: 5 });
    expect(rollFormula('(2d6+6)*5', dice(3, 4))).toEqual({ faces: [3, 4], value: 65 });
    expect(rollFormula('3d6*5', dice(1, 1, 1))!.value).toBe(15);
    expect(describeRoll('3d6*5', [4, 2, 6], 60)).toBe('3d6×5: 4 + 2 + 6 (×5) → 60');
    expect(evalFormula('edu*2+max(dex,str)*2', { edu: 70, dex: 60, str: 40 })).toBe(260);
    expect(evalFormula('int*2', { int: 65 })).toBe(130);
    expect(evalFormula('edu*4; alert(1)', { edu: 50 })).toBeNaN();
    expect(evalFormula('constructor', {})).toBe(0);
    expect(pointBuy({ a: 60, b: 50 }, ['a', 'b'], 110, 15, 90).ok).toBeTrue();
    expect(pointBuy({ a: 95, b: 15 }, ['a', 'b'], 110, 15, 90).ok).toBeFalse();
    const keys = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
    const sources = [
      { id: 'ancestry', fixed: ['dex', 'int'], flaws: ['con'], free: 1 },
      { id: 'background', oneOf: ['con', 'wis'], free: 1 },
      { id: 'class', oneOf: ['dex'], free: 0 },
      { id: 'free', free: 4 },
    ];
    const picks = { ancestry: ['wis'], background: ['wis', 'dex'], class: ['dex'], free: ['dex', 'con', 'wis', 'str'] };
    expect(sources.every((s) => boostPicksOk(s, (picks as any)[s.id], keys))).toBeTrue();
    expect(boostPicksOk(sources[1], ['dex', 'str'], keys)).toBeFalse(); // none from the pair
    expect(boostPicksOk(sources[0], ['dex'], keys)).toBeFalse(); // already given
    expect(boostPicksOk(sources[3], ['dex', 'dex', 'con', 'wis'], keys)).toBeFalse();
    expect(boostMods(sources, picks, keys)).toEqual({ str: 1, dex: 4, con: 0, int: 1, wis: 3, cha: 0 });
    // A fifth boost to a +4 is a partial one: two make +1.
    expect(boostMods([{ id: 'a', fixed: ['str', 'str', 'str', 'str', 'str'] }], {}, ['str']).str).toBe(4);
    expect(boostMods([{ id: 'a', fixed: ['str', 'str', 'str', 'str', 'str', 'str'] }], {}, ['str']).str).toBe(5);
  });
});

describe('Fallout 2d20', () => {
  const fo = SlotBook.fromRules('fallout', foRules);
  const sheet20 = r20(foRoll20, 'fallout');
  const table = pathTable(foRules);

  it('judges 2d20: a success at or under the target, two at or under the critical range, complications from 20', () => {
    expect(judge2d20([3, 15], 12, 1, 20, 1)).toEqual(jasmine.objectContaining({ successes: 1, criticals: 0, complications: 0, outcome: 'success', extra: 0 }));
    expect(judge2d20([3, 9], 12, 3, 20, 2)).toEqual(jasmine.objectContaining({ successes: 3, criticals: 1, outcome: 'success', extra: 1 }));
    expect(judge2d20([13, 20], 12, 1, 20, 1)).toEqual(jasmine.objectContaining({ successes: 0, complications: 1, outcome: 'failure' }));
    expect(judge2d20([19, 4], 12, 1, 19, 2).complications).toBe(1); // complication range 19–20
    expect(judge2d20([1, 1, 7], 12, 1, 20, 0)).toEqual(jasmine.objectContaining({ successes: 5, criticals: 2, extra: 5 }));
    // Without a tag the critical range is a 1 (critAt 0 reads 1).
    expect(judge2d20([2, 2], 12, 0).criticals).toBe(0);
  });

  it('the sheet\'s 2d20 mode reads critical range, difficulty and complications from the roll', () => {
    const rule = foRules.rules.roll.default as any;
    const r: any = { ...roll(2, 11), critAt: 2, complicationAt: 20, difficulty: 2 };
    r.results = evaluate(rule, r, 11);
    expect([r.results.successes, r.results.outcome, r.results.extra]).toEqual([3, 'success', 1]);
    expect(r.rolls[0].notable).toBe('critical');
    expect(say(rule, r)).toBe('Rolled 2✦, 11✓ vs 11: 3 successes (1 critical) · difficulty 2: success, +1 AP');
    const c: any = { ...roll(20, 14), difficulty: 1 };
    c.results = evaluate(rule, c, 9);
    expect(say(rule, c)).toBe('Rolled 20⚠, 14 vs 9: 0 successes · difficulty 1: failure · 1 complication');
  });

  it('derives what Foundry computes: health, defence, initiative, melee bonus, carry weight, next XP, skills, resistances', () => {
    const d = derivedValues('fallout', foFoundry);
    // END 6 + LCK 5 + level 3 − 1 − 1 radiation
    expect(d['system.health.max']).toBe(12);
    expect([d['system.defense.value'], d['system.initiative.value'], d['system.meleeDamage.value']]).toEqual([2, 16, 0]);
    expect([d['system.carryWeight.value'], d['system.level.nextLevelXP']]).toEqual([200, 600]);
    expect([d['system.skills.small-guns.value'], d['system.skills.small-guns.tag'], d['system.skills.small-guns.crit'], d['system.skills.small-guns.target']]).toEqual([3, true, 3, 12]);
    expect([d['system.skills.sneak.crit'], d['system.skills.sneak.target'], d['system.skills.sneak.attr']]).toEqual([1, 11, 'AGI']);
    expect(d['system.arsenal'].map((w: any) => [w.name, w.skill, w.tn, w.crit, w.damage])).toEqual([['10mm pistol', 'Small Guns', 12, 3, '4 CD'], ['Machete', 'Melee Weapons', 6, 1, '3 CD']]);
    expect(d['system.arsenal'][0].type).toBe('physical');
    expect(d['system.arsenal'][0].qualities).toBe('close quarters, reliable');
    expect([d['system.body_parts.torso.resistance.physical'], d['system.body_parts.head.resistance.physical'], d['system.body_parts.legL.resistance.physical']]).toEqual([1, 2, 0]);
    expect(d['system.gear'].map((g: any) => g.name)).toEqual(['10mm rounds', 'Bandage roll', 'Purified water', 'Multitool']);
    expect(d['system.carryWeight.total']).toBe(17.5);
    expect([falloutMelee(6), falloutMelee(8), falloutMelee(10), falloutMelee(12)]).toEqual([0, 1, 2, 3]);
    expect([falloutNextXp(1), falloutNextXp(2), falloutNextXp(5)]).toEqual([100, 300, 1500]);
  });

  it('reads a Roll20 character through its names: attributes, ranks, tags, critical range, lists', () => {
    const read = (p: string) => readField(table, sheet20, p);
    expect([read('system.attributes.str.value'), read('system.attributes.luc.value'), read('system.luckPoints')]).toEqual(['7', '6', '2']);
    expect([read('system.skills.melee-weapons.value'), read('system.skills.melee-weapons.tag'), read('system.skills.melee-weapons.crit')]).toEqual(['3', true, '3']);
    expect(read('system.skills.sneak.tag')).toBeFalse();
    expect([read('system.health.value'), read('system.health.max'), read('system.radiation')]).toEqual(['11', '15', '2']);
    expect(read('items.perk').map((x: any) => [x.name, x.system.rank.value])).toEqual([['Long Haul Walker', '1'], ['Mule Back', '2']]);
    const d = derivedValues('fallout', sheet20, read);
    expect(d['system.skills.melee-weapons.target']).toBe(10);
    expect(d['system.arsenal'].map((w: any) => [w.name, w.skill, w.tn, w.crit])).toEqual([['Fire axe', 'Melee Weapons', 10, 3], ['Hunting rifle', 'Small Guns', 8, 1]]);
    expect(d['system.gear'].map((g: any) => [g.name, g.qty])).toEqual([['Rope (30 ft)', 1], ['Tin cup', 1], ['.308 rounds', 12]]);
  });

  it('a blank AOTM sheet: stored ranks and tags win; skills roll with their attribute', () => {
    const blank = { name: 'b', game: 'fallout', system: { attributes: { agi: { value: 8 } }, skills: { sneak: { value: 2, tag: true } } } };
    const d = derivedValues('fallout', blank);
    expect([d['system.skills.sneak.target'], d['system.skills.sneak.crit'], d['system.defense.value']]).toEqual([10, 2, 1]);
    expect(d['system.skills.athletics.target']).toBeUndefined(); // no STR yet
  });

  it('slots: health, luck, caps on both formats; a skill rolls rank + attribute with its critical range', () => {
    expect(fo.display(foFoundry, fo.slot('tracks.hp')!)).toBe('12/12');
    expect(fo.display(sheet20, fo.slot('tracks.hp')!)).toBe('11/15');
    expect(fo.display(foFoundry, fo.slot('tracks.luck')!)).toBe('3/5');
    expect(fo.display(sheet20, fo.slot('currencies.caps')!)).toBe('57');
    expect(fo.rollNumber(foFoundry, fo.slot('roll.small-guns')!)).toBe(12);
    expect(fo.rollNumber(sheet20, fo.slot('roll.melee-weapons')!)).toBe(10);
    expect(fo.rollOptionsFor(foFoundry, fo.slot('roll.small-guns')).critAt).toBe(3);
    expect(fo.rollOptionsFor(foFoundry, fo.slot('roll.sneak')).critAt).toBe(1);
    expect(fo.rollOptionsFor(sheet20, fo.slot('roll.melee-weapons')).critAt).toBe(3);
    expect(fo.rollOptionsFor(foFoundry, fo.slot('roll.sneak')).complicationAt).toBe(20);
    // The live table rolls it the same way: 3 is a critical for a rank-3 tag skill.
    const r = rollSlot(12, '2d20<=', 2, dice(3, 13), { critAt: 3 });
    expect([r.value, r.outcome, r.critical]).toEqual([2, 'success', true]);
    expect(rollSlot(12, '2d20<=', 1, dice(14, 20)).complications).toBe(1);
    for (const s of FALLOUT_SKILLS) expect(fo.slot(`roll.${s.key}`)?.at['roll20']).toBe(`@${s.r20}_total`);
  });

  it('the master\'s changes land on both formats', () => {
    const hit = fo.apply(clone(foFoundry), [fo.effect(fo.slot('tracks.hp')!, { op: 'adjust', delta: -4 }, 'c1'), fo.effect(fo.slot('currencies.caps')!, { op: 'adjust', delta: 10 }, 'c1')]);
    expect([hit.sheet.system.health.value, hit.sheet.system.currency.caps]).toEqual([8, 153]);
    const rads = fo.apply(r20(foRoll20, 'fallout'), [fo.effect(fo.slot('tracks.radiation')!, { op: 'adjust', delta: 3 }, 'c1')]);
    expect(rads.sheet.attribs.find((a: any) => a.name === 'rad_damage').current).toBe('5');
    const given = fo.apply(clone(foFoundry), [fo.effect(fo.inventory!, { op: 'give', item: { name: 'Gas mask', qty: 1 } }, 'c1')]);
    expect(given.sheet.items.some((i: any) => i.name === 'Gas mask' && i.type === 'miscellany')).toBeTrue();
  });
});

describe('ArmaKitten', () => {
  const ak = SlotBook.fromRules('armakitten', akRules);
  it('rolls the attribute and the discipline picked on the sheet, 2d20 with a 1 counting two', () => {
    const sheet = { name: 'Micia', game: 'armakitten', system: { attributes: { control: { value: '9', selected: false }, daring: { value: '10', selected: true } }, disciplines: { conn: { value: '3', selected: true }, command: { value: '2' } } } };
    const d = derivedValues('armakitten', sheet);
    expect([d['system.roll.target'], d['system.roll.label']]).toEqual([13, 'Audacia 10 + Guida 3 = 13']);
    expect(derivedValues('armakitten', { system: {} })['system.roll.target']).toBe(0);
    const rule = akRules.rules.roll.default as any;
    expect(rule.mode).toBe('2d20');
    const r: any = { ...roll(1, 20), difficulty: 1 };
    r.results = evaluate(rule, r, 13);
    expect([r.results.successes, r.results.complications, r.results.outcome]).toEqual([2, 1, 'success']);
    expect(say(rule, r)).toContain('Momentum');
  });
  it('slots: stress, determination, rolls per attribute and discipline', () => {
    const sheet = { name: 'Micia', game: 'armakitten', system: { stress: { value: 4, max: 10 }, determination: { value: 1, max: 3 }, attributes: { daring: { value: '10' } } } };
    expect(ak.display(sheet, ak.slot('tracks.stress')!)).toBe('4/10');
    expect(ak.rollNumber(sheet, ak.slot('roll.daring')!)).toBe(10);
    expect(ak.rollables.length).toBe(12);
  });
});

describe('Daggerheart', () => {
  const dh = SlotBook.fromRules('daggerheart', dhRules);
  const html = readFileSync('src/assets/templates/daggerheart/character/sheet.html', 'utf8');
  const fields = [...html.matchAll(/<charsheet-(?:field|boxed|image|table) field="([^"]+)"/g)].map((m) => m[1]);
  const maxes = [...html.matchAll(/ max="([^"]+)"/g)].map((m) => m[1]);

  it('is a system with a character sheet and a tile, and no dice roller', () => {
    const s = (dhSystems as any[]).find((x) => x.id === 'daggerheart');
    expect(s).toEqual(jasmine.objectContaining({ name: 'Daggerheart', sheets: ['character'], tile: '/assets/templates/daggerheart/tile.webp' }));
    expect((dhRules as any).rules.roll).toBeUndefined();
    expect(html).not.toContain('charsheet-rollable');
    expect(dh.rollables.length).toBe(0);
  });

  it('every label in English and Italian, and nothing else in the page', () => {
    const en = html.match(/class="l-en"/g)!.length;
    expect(html.match(/class="l-it"/g)!.length).toBe(en);
    expect(en).toBeGreaterThan(50);
    // outside the language pairs, no words: the visible text is all in a pair (numbers of the cards aside)
    const bare = html.replace(/<span class="l-(en|it)">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(bare.replace(/\d+/g, '').trim()).toBe('');
  });

  it('a blank sheet takes every field the page shows', () => {
    const blank: any = { name: 'b', game: 'daggerheart', system: {} };
    for (const f of [...fields, ...maxes].filter((f) => f !== 'items.item' && f !== 'img')) {
      expect(setPath(blank, f, '1')).withContext(f).toBeTrue();
      expect(getPath(blank, f)).withContext(f).toBe('1');
    }
    expect(fields.length).toBeGreaterThan(70);
  });

  it('every slot is a field of the page, and the live table reads, writes and gives', () => {
    const shown = new Set([...fields, ...maxes]);
    for (const s of (dhRules as any).slots) {
      const at = s.at.aotm;
      if (typeof at === 'string') expect(shown.has(at)).withContext(s.id).toBeTrue();
      if (s.maxAt) expect(shown.has(s.maxAt.aotm)).withContext(s.id + ' max').toBeTrue();
    }
    const sheet = clone(dhSample);
    expect(dh.display(sheet, dh.slot('tracks.hp')!)).toBe('2/6');
    expect(dh.display(sheet, dh.slot('tracks.armor')!)).toBe('1/4');
    expect(dh.display(sheet, dh.slot('tracks.hope')!)).toBe('4/6');
    expect(dh.display(sheet, dh.slot('values.agility')!)).toBe('2');
    const hit = dh.apply(clone(dhSample), [dh.effect(dh.slot('tracks.hp')!, { op: 'adjust', delta: 2 }, 'c1'), dh.effect(dh.slot('tracks.hope')!, { op: 'adjust', delta: 5 }, 'c1')]);
    expect([hit.sheet.system.hp.marked, hit.sheet.system.hope.value]).toEqual([4, 6]);
    // A blank sheet: its first item starts the list; at the live table its first gold makes `system.gold` (holder.ts).
    const blank = { name: 'b', game: 'daggerheart', system: {} };
    const given = dh.apply(blank, [dh.effect(dh.inventory!, { op: 'give', item: { name: 'Rope', qty: 1 } }, 'c1')]);
    expect(given.sheet.items.map((i: any) => i.name)).toEqual(['Rope']);
    const gold = { seq: 1, id: 'e1', type: 'event.raise', mode: 'commit', body: { effects: [dh.effect(dh.slot('currencies.handfuls')!, { op: 'adjust', delta: 2 }, 'c1')] } };
    const held = applyEntries(dh, blank, 'c1', 'p1', [gold], new Map([['e1', gold]]));
    expect(held.refused).toEqual([]);
    expect(held.sheet.system.gold.handfuls).toBe(2);
    expect(blank.system).toEqual({});
  });
});
