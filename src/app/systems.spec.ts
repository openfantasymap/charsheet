// Pathfinder 1e, Pathfinder 2e and Call of Cthulhu 7e: roll rules, derived values, slot tables
// across Foundry, Roll20 and AOTM sheets, guided creation data. Pure logic (scripts/test-logic.sh).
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
import { degreeOf, describe as say, evaluate, percentileLevel, percentileWith } from './roll-eval';
import { rollSlot, SlotBook } from './live/slots';
import { COC_SKILLS, derivedValues, materialize, PF2E_SKILLS } from './derive';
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
