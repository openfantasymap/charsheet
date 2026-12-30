import { describe as describeRoll } from '../roll-eval';
import { isAotmEcho, rollOf, snapshotOf } from './beyond20';
import { Beyond20Hub } from './hub';
import { fakeStealth, SENDABLE } from './testing/fake-beyond20';
import {
  customRollMessage, formulaOf, fromSheetRoll, fromTableRoll, htmlOf, messageFor, outcomeWord, plain, renderedRollMessage, rollJson, sendOn,
  setSendOn, shortOf, titleOfField, VttRoll,
} from './vtt';

// Invented rolls in the shapes AOTM's sheets emit (DiceTowerService.rolled: a dice-box result judged by the game's rule).
const WHO = { name: 'Wren Atlow', cid: 'c0ffee00-0000-4000-8000-000000000001', url: 'https://aotm.example/sheets/c0ffee00-0000-4000-8000-000000000001' };
const box = (faces: number[], sides: number, more: any = {}) => ({ notation: `${faces.length}d${sides}`, value: faces.reduce((a, b) => a + b, 0), rolls: faces.map((value) => ({ value, sides })), ...more });
const send = (r: VttRoll | null) => renderedRollMessage(r!, WHO, 'id-1');

/** What every message must be, whatever the roll: Beyond20's rendered-roll fields, AOTM's mark, nothing whispered. */
function expectShape(m: any) {
  expect(SENDABLE).toContain(m.action);
  expect(m.action).toBe('rendered-roll');
  for (const k of ['request', 'title', 'html', 'character', 'whisper', 'play_sound', 'source', 'attributes', 'description', 'attack_rolls', 'roll_info', 'damage_rolls', 'total_damages', 'open']) expect(k in m).withContext(k).toBeTrue();
  expect(typeof m.character).toBe('string');
  expect(m.whisper).toBe(0);
  expect(m.request.whisper).toBe(0);
  expect(m.request.type).toBe('custom');
  expect(m.request.character.source).toBe('AOTM');
  expect(m.request.character.type).toBe('Character');
  // Roll20's OGL path reads character.settings of a "Character": present, empty
  expect(m.request.character.settings).toEqual({});
  expect(m.request.aotm).toEqual({ sheet: WHO.cid, id: 'id-1' });
  expect(Array.isArray(m.roll_info) && m.roll_info.every((x: any) => Array.isArray(x) && x.length === 2 && typeof x[1] === 'string')).toBeTrue();
  for (const r of [...m.attack_rolls, ...m.damage_rolls.map((d: any) => d[1])]) {
    expect(typeof r.formula).toBe('string');
    expect(r.formula).not.toMatch(/[\[\]]/);
    expect(Number.isFinite(r.total)).toBeTrue();
    for (const p of r.parts) if (typeof p === 'object') { expect(p.rolls.length).toBe(p.amount); expect(p.formula).toBe(`${p.amount}d${p.faces}`); }
  }
  // it is AOTM's own: never a D&D Beyond roll, never a D&D Beyond character (hub.ts drops the copy Beyond20 hands back)
  expect(isAotmEcho(m)).toBeTrue();
  expect(rollOf(m)).toBeNull();
  expect(snapshotOf(m.request.character)).toBeNull();
  // plain JSON: what CustomEvent detail and the extension's messaging carry
  expect(JSON.parse(JSON.stringify(m))).toEqual(m);
}

describe('AOTM rolls to a VTT through Beyond20: payloads per roll mode', () => {
  it('a d20 test: the die, the modifier, the total; a natural 20 is a critical, a natural 1 a fumble', () => {
    const rule = { mode: 'd20' as const };
    const res = box([14], 20, { results: { natural: 14, total: 19, critical: false } });
    const r = fromSheetRoll({ field: 'system.skills.athletics.value', label: 'Athletics', result: res }, rule)!;
    expect(r.title).toBe('Athletics');
    expect(r.primary.length).toBe(1);
    const m = send(r);
    expectShape(m);
    expect(m.title).toBe('Athletics');
    expect(m.character).toBe('Wren Atlow');
    expect(m.request.roll).toBe('1d20+5');
    const a = m.attack_rolls[0];
    expect(a.formula).toBe('1d20 + 5');
    expect(a.parts).toEqual([{ formula: '1d20', amount: 1, faces: 20, total: 14, modifiers: '', rolls: [{ roll: 14 }] }, '+', 5]);
    expect(a.total).toBe(19);
    expect([a['critical-success'], a['critical-failure'], a.discarded]).toEqual([false, false, false]);
    expect(m.roll_info).toEqual([['Result', describeRoll(rule, res)]]);
    expect(m.damage_rolls).toEqual([]);
    const nat20 = send(fromSheetRoll({ label: 'Stealth', result: box([20], 20, { results: { natural: 20, total: 23, critical: true } }) }, rule)).attack_rolls[0];
    expect(nat20['critical-success']).toBeTrue();
    const nat1 = send(fromSheetRoll({ label: 'Stealth', result: box([1], 20, { results: { natural: 1, total: 4 } }) }, rule)).attack_rolls[0];
    expect(nat1['critical-failure']).toBeTrue();
    // a negative modifier
    const minus = send(fromSheetRoll({ label: 'Strength', result: box([9], 20, { results: { natural: 9, total: 7 } }) }, rule)).attack_rolls[0];
    expect(minus.formula).toBe('1d20 - 2');
    expect(minus.parts.slice(1)).toEqual(['-', 2]);
  });

  it('other dice in a d20 game (2d6 on a button): every die, the number the rule added, no natural-20 marks', () => {
    const res = box([6, 1], 6, { results: { natural: 6, total: 10, critical: false } });
    const a = send(fromSheetRoll({ label: 'Second Wind', result: res }, { mode: 'd20' })).attack_rolls[0];
    expect(a.formula).toBe('2d6 + 4');
    expect(a.total).toBe(11);
    expect(a['critical-failure']).toBeFalse();
    const d20 = send(fromSheetRoll({ label: 'x', result: box([20], 100, { results: { natural: 20, total: 20 } }) }, { mode: 'd20' })).attack_rolls[0];
    expect(d20['critical-success']).toBeFalse();
  });

  it('a d20 test with advantage: both dice, the kept one first, the other discarded; disadvantage too', () => {
    const rule = { mode: 'd20' as const };
    // rollable.component sorts the kept die first and says which dice it kept from
    const adv = box([17, 4], 20, { keep: 'advantage: 4, 17', results: { natural: 17, total: 20 } });
    const m = send(fromSheetRoll({ label: 'Perception', result: adv }, rule));
    expectShape(m);
    expect(m.request.advantage).toBe(3);
    expect(m.attack_rolls.length).toBe(2);
    expect(m.attack_rolls.map((x: any) => [x.total, x.discarded])).toEqual([[20, false], [7, true]]);
    const dis = send(fromSheetRoll({ label: 'Perception', result: box([4, 17], 20, { keep: 'disadvantage: 17, 4', results: { natural: 4, total: 7 } }) }, rule));
    expect(dis.request.advantage).toBe(4);
    expect(dis.attack_rolls[0].total).toBe(7);
    expect(dis.attack_rolls[1].discarded).toBeTrue();
  });

  it('a 2d20 test (Modiphius): the dice, the successes as the total, criticals marked, the dialog’s words', () => {
    const res = {
      notation: '2d20', value: 3, line: 'Agility 9 + Fight 2 = 11 · 2d20: 1✦ 8✓ · 3 successes, need 2: passed, +1 Momentum',
      rolls: [{ value: 1, sides: 20, result: 'success', notable: 'critical' }, { value: 8, sides: 20, result: 'success' }],
      results: { target: 11, successes: 3, criticals: 1, complications: 0, critAt: 2, complicationAt: 20, difficulty: 2, outcome: 'success', extra: 1 },
    };
    const m = send(fromSheetRoll({ field: 'system.attributes.agi.value', label: 'Agility', result: res }, { mode: '2d20' }));
    expectShape(m);
    expect(m.attack_rolls[0].formula).toBe('2d20');
    expect(m.attack_rolls[0].total).toBe(3);
    expect(m.attack_rolls[0].parts[0].rolls).toEqual([{ roll: 1 }, { roll: 8 }]);
    expect(m.attack_rolls[0]['critical-success']).toBeTrue();
    expect(m.roll_info[0][1]).toContain('3 successes');
  });

  it('a V5 pool: plain and Hunger dice apart, successes, a messy critical, a bestial failure', () => {
    const res = {
      notation: '5d10', value: 4, line: 'Strength + Brawl: 5 dice, 2 Hunger: 4 successes, messy critical',
      rolls: [{ value: 10, sides: 10, hunger: false }, { value: 3, sides: 10, hunger: false }, { value: 6, sides: 10, hunger: false }, { value: 10, sides: 10, hunger: true }, { value: 2, sides: 10, hunger: true }],
      results: { successes: 4, hunger: 2, critical: true, messy: true, bestial: false, outcome: 'messy-critical' },
    };
    const r = fromSheetRoll({ field: 'attributes.strength', label: 'Strength + Brawl', result: res }, { mode: 'v5' })!;
    expect(r.primary[0].dice.filter((d) => d.tag === 'hunger').map((d) => d.v)).toEqual([10, 2]);
    const m = send(r);
    expectShape(m);
    const a = m.attack_rolls[0];
    expect(a.formula).toBe('3d10 + 2d10');
    expect(a.parts.length).toBe(3);
    expect(a.total).toBe(4);
    expect(a['critical-success']).toBeTrue();
    expect(m.html).toContain('10ʜ');
    const bestial = send(fromSheetRoll({ label: 'Wits', result: { ...res, results: { successes: 0, hunger: 2, critical: false, bestial: true, outcome: 'bestial-failure' } } }, { mode: 'v5' }));
    expect(bestial.attack_rolls[0]['critical-failure']).toBeTrue();
  });

  it('a Rouse check: one die from the notation and the face', () => {
    const m = send(fromSheetRoll({ label: 'Rouse check', result: { notation: '1d10', value: 7, line: 'Rouse check: 7, no Hunger' } }, { mode: 'v5' }));
    expectShape(m);
    expect(m.attack_rolls[0].parts[0].rolls).toEqual([{ roll: 7 }]);
    // not judged as a pool: its face is its total (not 0 successes)
    expect(m.attack_rolls[0].total).toBe(7);
    expect(m.roll_info[0][1]).toBe('Rouse check: 7, no Hunger');
  });

  it('a dice pool (Year Zero), then its push: successes, the push in words', () => {
    const rule = { mode: 'pool' as const, threshold: 6, push: true };
    const first = box([6, 2, 1, 4], 6, { results: { successes: 1, outcome: 'success' } });
    const m1 = send(fromSheetRoll({ field: 'system.skills.force', label: 'Force', result: first }, rule));
    expectShape(m1);
    expect(m1.attack_rolls[0].formula).toBe('4d6');
    expect(m1.attack_rolls[0].total).toBe(1);
    const pushed = { notation: '4d6', value: 2, line: 'Pushed: 6, 6, 1, 3 · one 1: 1 stress', rolls: [6, 6, 1, 3].map((value) => ({ value, sides: 6 })), results: { successes: 2, outcome: 'success', pushed: true } };
    const m2 = send(fromSheetRoll({ field: 'system.skills.force', label: 'Force', result: pushed }, rule));
    expect(m2.attack_rolls[0].total).toBe(2);
    expect(m2.roll_info[0][1]).toContain('Pushed');
  });

  it('Forged in the Dark: the highest die as the total, a critical on two sixes', () => {
    const rule = { mode: 'highest' as const };
    const res = box([6, 3, 6], 6, { results: { highest: 6, critical: true, outcome: 'critical' } });
    const m = send(fromSheetRoll({ field: 'system.actions.prowl', result: res }, rule));
    expectShape(m);
    expect(m.title).toBe('Prowl');
    expect(m.attack_rolls[0].total).toBe(6);
    expect(m.attack_rolls[0]['critical-success']).toBeTrue();
    expect(m.roll_info[0][1]).toBe('Rolled 6, 3, 6 → 6: critical');
  });

  it('d100 roll-under: the roll read as the total, the bonus die beside the d100, critical and fumble', () => {
    const rule = { mode: 'percentile' as const };
    const res = { notation: '1d100', value: 47, bonus: 1, rolls: [{ value: 47, sides: 100 }, { value: 2, sides: 10, bonus: true }], results: { roll: 27, bonus: 1, outcome: 'hard' } };
    const m = send(fromSheetRoll({ field: 'skills.spot_hidden', label: 'Spot Hidden', result: res }, rule));
    expectShape(m);
    expect(m.attack_rolls[0].formula).toBe('1d100 + 1d10');
    expect(m.attack_rolls[0].total).toBe(27);
    const crit = send(fromSheetRoll({ label: 'Spot Hidden', result: { notation: '1d100', value: 1, rolls: [{ value: 1, sides: 100 }], results: { roll: 1, outcome: 'critical' } } }, rule)).attack_rolls[0];
    expect(crit['critical-success']).toBeTrue();
    const fumble = send(fromSheetRoll({ label: 'Spot Hidden', result: { notation: '1d100', value: 100, rolls: [{ value: 100, sides: 100 }], results: { roll: 100, outcome: 'fumble' } } }, rule)).attack_rolls[0];
    expect(fumble['critical-failure']).toBeTrue();
  });

  it('dice each against a target: the successes', () => {
    const res = box([3, 9, 12], 20, { results: { success: 2, insuccess: 1 } });
    const m = send(fromSheetRoll({ label: 'Control', result: res }, { mode: 'separate', criteria: 'lower' }));
    expectShape(m);
    expect(m.attack_rolls[0].total).toBe(2);
  });

  it('a damage roll: a damage row (no check), the dice and the modifier', () => {
    const res = { notation: '1d8+3', qty: 1, sides: 8, modifier: 3, value: 9, rolls: [{ value: 6, sides: 8 }], results: { total: 9 } };
    const r = fromSheetRoll({ field: 'items.0.system.damage', label: 'Longsword damage', damage: true, result: res }, { mode: 'd20' })!;
    const m = send(r);
    expectShape(m);
    expect(m.attack_rolls).toEqual([]);
    expect(m.damage_rolls.length).toBe(1);
    const [type, roll, flags] = m.damage_rolls[0];
    expect(type).toBe('Damage');
    expect(flags).toBe(1);
    expect(roll.formula).toBe('1d8 + 3');
    expect(roll.total).toBe(9);
    expect(roll.type).toBe('damage');
    expect(m.request.roll).toBe('1d8+3');
    expect(shortOf(r)).toBe('Longsword damage — 9');
  });

  it('a plain total (a game without a roll rule)', () => {
    const m = send(fromSheetRoll({ field: 'system.luck', result: box([2, 5, 4], 6, { results: { total: 11 } }) }, {}));
    expectShape(m);
    expect(m.title).toBe('Luck');
    expect(m.attack_rolls[0].formula).toBe('3d6');
    expect(m.attack_rolls[0].total).toBe(11);
  });

  it('a total without its dice: shown as that total, nothing rolled again', () => {
    const m = messageFor(fromSheetRoll({ label: 'Luck', result: { notation: '2d6', value: 7 } }, {})!, WHO, 'id-1');
    expectShape(m);
    expect(m.attack_rolls[0].formula).toBe('2d6');
    expect(m.attack_rolls[0].parts).toEqual([7]);
    expect(m.attack_rolls[0].total).toBe(7);
  });

  it('a roll with no dice and no total falls back to a `roll` of type custom: the formula, for the VTT to roll', () => {
    const r = fromSheetRoll({ label: 'Luck', result: { notation: '2d6' } }, {})!;
    expect(r.primary).toEqual([]);
    expect(r.formula).toBe('2d6');
    const m = messageFor(r, WHO, 'id-2');
    expect(m.action).toBe('roll');
    expect(m.type).toBe('custom');
    expect(m.name).toBe('Luck');
    expect(m.roll).toBe('2d6');
    expect(m.whisper).toBe(0);
    expect(m.character.source).toBe('AOTM');
    expect(isAotmEcho(m)).toBeTrue();
    expect(customRollMessage(r, WHO, 'id-2')).toEqual(m);
    // nothing rolled at all: nothing to send
    expect(fromSheetRoll({ result: { notation: 'oops' } }, {})).toBeNull();
    expect(fromSheetRoll({ result: null }, {})).toBeNull();
    // a roll with dice is always rendered
    expect(messageFor(fromSheetRoll({ result: box([3], 6) }, {})!, WHO, 'x').action).toBe('rendered-roll');
  });

  it('titles: the button’s words, else the field’s own name, else “A roll”', () => {
    expect(titleOfField('system.skills.athletics.value')).toBe('Athletics');
    expect(titleOfField('system.attributes.hp.max')).toBe('Hp');
    expect(titleOfField('@strength_mod')).toBe('Strength mod');
    expect(fromSheetRoll({ field: 'system.skills.sleight_of_hand.value', label: '+5', result: box([3], 20) }, {})!.title).toBe('Sleight of hand');
    expect(fromSheetRoll({ field: '', result: box([3], 20) }, {})!.title).toBe('A roll');
  });

  it('escapes what it shows: no markup from a sheet reaches the VTT', () => {
    const r = fromSheetRoll({ label: 'Knife <img src=x onerror=alert(1)> & "fork"', result: box([3], 6, { line: '<b>bold</b> & co' }) }, {})!;
    expect(r.title).not.toContain('<');
    const m = send(r);
    expect(m.html).not.toMatch(/<img|<b>bold|onerror/);
    expect(m.html).toContain('&amp;');
    expect(m.html).toContain('&quot;fork&quot;');
    expect(htmlOf(r, { ...WHO, name: '<script>x</script>' })).not.toContain('<script>');
    expect(plain('a\u0000b\nc')).toBe('a b c');
    // Roll20's chat markers in a sheet's words: shown, never run
    const rr = send(fromSheetRoll({ label: 'Hit=[[1d100]] @{hp} ?{Ask}', result: box([3], 6, { line: 'x {{name=evil}} [[9d9]] %{a|b}' }) }, {}));
    expect(rr.title).not.toMatch(/=|\[\[|@\{|\?\{/);
    expect(rr.roll_info[0][1]).not.toMatch(/\{\{|\[\[|%\{/);
  });

  it('caps the dice: a huge pool is cut, not sent whole', () => {
    const r = fromSheetRoll({ label: 'Swarm', result: box(Array.from({ length: 500 }, () => 3), 6, { results: { successes: 0 } }) }, { mode: 'pool' })!;
    expect(r.primary[0].dice.length).toBe(60);
  });

  it('a whisper only for a roll that is itself one', () => {
    const r = fromSheetRoll({ label: 'Stealth', result: box([3], 20) }, {})!;
    expect(send(r).whisper).toBe(0);
    const w = renderedRollMessage({ ...r, whisper: true }, WHO, 'w');
    expect([w.whisper, w.request.whisper]).toEqual([1, 1]);
  });
});

describe('AOTM rolls to a VTT through Beyond20: rolls the live table took', () => {
  it('a requested d20 roll: the die, the modifier, the outcome in words', () => {
    const m = send(fromTableRoll({ dice: '1d20+5', results: [12], value: 12, total: 17, read: 'sum', critical: false, outcome: 'success' }, 'Stealth'));
    expectShape(m);
    expect(m.title).toBe('Stealth');
    expect(m.attack_rolls[0].formula).toBe('1d20 + 5');
    expect(m.attack_rolls[0].total).toBe(17);
    expect(m.roll_info).toEqual([['Result', 'success']]);
    const fumble = send(fromTableRoll({ dice: '1d20+5', results: [1], value: 1, total: 6, read: 'sum', critical: false, outcome: 'failure' }, 'Stealth')).attack_rolls[0];
    expect(fumble['critical-failure']).toBeTrue();
  });

  it('a team sheet’s 2d20 roll: successes, the target, complications', () => {
    const m = send(fromTableRoll({ dice: '2d20', results: [3, 20], value: 1, total: 1, read: 'successes', target: 12, critical: false, complications: 1, outcome: 'failure' }, 'Engines + Conn'));
    expectShape(m);
    expect(m.attack_rolls[0].formula).toBe('2d20');
    expect(m.attack_rolls[0].total).toBe(1);
    expect(m.roll_info[0][1]).toBe('failure · 1 success · target 12 · 1 complication');
  });

  it('a Year Zero roll and its push (the push’s words)', () => {
    const m = send(fromTableRoll({ dice: '5d6', results: [6, 6, 2, 1, 5], value: 2, total: 2, read: 'successes', outcome: 'success' }, 'Pilot', 'pushed: two 1s'));
    expectShape(m);
    expect(m.roll_info[0][1]).toBe('success · 2 successes · pushed: two 1s');
  });

  it('d100 with a bonus die, Forged in the Dark', () => {
    const d = send(fromTableRoll({ dice: '1d100+1d10', results: [64, 3], value: 34, total: 34, read: 'lowest', target: 50, critical: false, outcome: 'success' }, 'Library Use'));
    expect(d.attack_rolls[0].formula).toBe('1d100 + 1d10');
    expect(d.attack_rolls[0].total).toBe(34);
    const f = send(fromTableRoll({ dice: '3d6', results: [6, 6, 2], value: 6, total: 6, read: 'fitd', critical: true, outcome: 'critical' }, 'Skirmish'));
    expect(f.attack_rolls[0]['critical-success']).toBeTrue();
    expect(fromTableRoll({ dice: 'none', results: [], value: 0, total: 0, read: 'sum', outcome: '' }, 'x')).toBeNull();
  });

  it('outcome words in the page’s language, unknown codes as they are', () => {
    expect(outcomeWord('messy-critical')).toBe('messy critical');
    expect(outcomeWord('some-new-thing')).toBe('some new thing');
    expect(outcomeWord('')).toBe('');
  });
});

describe('AOTM rolls to a VTT through Beyond20: Beyond20’s shapes and the copy it hands back', () => {
  it('a part as a Beyond20 Roll: the dice runs, the operators between them, discarded dice', () => {
    const p = { dice: [{ v: 4, sides: 20 }, { v: 2, sides: 4 }, { v: 3, sides: 4, dropped: true }], mod: -1, total: 5, critical: false, fumble: false, discarded: false };
    expect(formulaOf(p)).toBe('1d20 + 2d4 - 1');
    expect(rollJson(p, 'custom').parts).toEqual([
      { formula: '1d20', amount: 1, faces: 20, total: 4, modifiers: '', rolls: [{ roll: 4 }] }, '+',
      { formula: '2d4', amount: 2, faces: 4, total: 2, modifiers: '', rolls: [{ roll: 2 }, { roll: 3, discarded: true }] }, '-', 1,
    ]);
  });

  it('tells AOTM’s copy apart from D&D Beyond’s rolls', () => {
    expect(isAotmEcho(fakeStealth())).toBeFalse();
    expect(rollOf(fakeStealth())).not.toBeNull();
    const m = send(fromSheetRoll({ label: 'Stealth', result: box([3], 20) }, {}));
    expect(isAotmEcho(m)).toBeTrue();
    // Beyond20 renders an AOTM `roll` fallback on the way back: still AOTM's
    expect(isAotmEcho({ action: 'rendered-roll', rendered: 'fallback', request: customRollMessage(fromSheetRoll({ label: 'Luck', result: { notation: '2d6', value: 7 } }, {})!, WHO, 'z') })).toBeTrue();
  });

  it('the hub keeps the copy Beyond20 hands back out of its D&D Beyond events', () => {
    const w = window as any;
    delete w.__b20hub; w.__b20 = { q: [] };
    const hub = Beyond20Hub.get();
    const events: any[] = []; const echoes: any[] = [];
    hub.events.subscribe((e) => events.push(e));
    hub.echoes.subscribe((e) => echoes.push(e));
    const m = send(fromSheetRoll({ label: 'Stealth', result: box([3], 20) }, {}));
    w.__b20.f('RenderedRoll', [m]);
    expect(echoes.length).toBe(1);
    expect(echoes[0].request.aotm.id).toBe('id-1');
    expect(events.length).toBe(0);
    expect(hub.seen.size).toBe(0);
    expect(hub.connected).toBeTrue();
    // a D&D Beyond roll still goes through
    w.__b20.f('RenderedRoll', [fakeStealth()]);
    expect(events.length).toBe(1);
    delete w.__b20hub;
  });

  it('the switch: off unless turned on, per character', () => {
    const g = globalThis as any;
    const had = g.localStorage;
    const store = new Map<string, string>();
    g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
    try {
      expect(sendOn('a')).toBeFalse();
      setSendOn('a', true);
      expect(sendOn('a')).toBeTrue();
      expect(sendOn('b')).toBeFalse();
      setSendOn('a', false);
      expect(sendOn('a')).toBeFalse();
      expect(sendOn('')).toBeFalse();
      g.localStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} };
      expect(sendOn('a')).toBeFalse();
      expect(() => setSendOn('a', true)).not.toThrow();
    } finally {
      g.localStorage = had;
    }
  });
});
