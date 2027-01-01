// The live table's pure logic: slot tables across sheet formats, the holder's folding of the
// master's changes, proposals, and the words and states of the timeline.
import bitdRules from '../../assets/templates/bitd/rules.json';
import dndRules from '../../assets/templates/dnd5e/rules.json';
import vtmRules from '../../assets/templates/vtm5/rules.json';
import blades from '../../assets/tabula/models/blades.json';
import dnd from '../../assets/tabula/models/dnd-5.2.json';
import { rollDiceText, rollSlot, SlotBook } from './slots';
import { applyEntries, effectsOn, newerStored, pendingFor, stampOf } from './holder';
import { withParents } from '../sheet-summary';
import { describe as say, forSeat, receiptKey, resultSeat, stateFor } from './messages';

const foundryBlades = () => ({
  name: 'Isra', game: 'bitd', _stats: { systemId: 'blades-in-the-dark' },
  system: { stress: { value: '5', max: 9 }, trauma: { value: '1', max: 4, list: { cold: false } }, coins: '2', coins_stashed: '7', experience: '3',
    attributes: { prowess: { exp: '1', skills: { skirmish: { value: '2' } } }, insight: { exp: '0' }, resolve: { exp: '0' } }, healing_clock: { value: '0' } },
  items: [{ _id: 'a', name: 'Fine lockpicks', type: 'item', system: { num_available: '1' } }],
});
const roll20Blades = () => ({
  name: 'Pell', game: 'bitd', attribs: [
    { name: 'stress', current: '2', max: '' }, { name: 'trauma', current: '0', max: '' }, { name: 'coin', current: '3', max: '' },
    { name: 'stash', current: '4', max: '' }, { name: 'playbook_xp', current: '5', max: '' }, { name: 'harm1_1', current: '', max: '' },
    { name: 'crew_tier', current: '1', max: '' }, { name: 'skirmish', current: '3', max: '' }, { name: 'trauma_cold', current: '0', max: '' },
  ],
});
const foundryDnd = () => ({
  name: 'Brannoc', game: 'dnd5e', system: { currency: { pp: 0, gp: 10, ep: 0, sp: 0, cp: 0 }, attributes: { hp: { value: 21, max: 27 } }, abilities: { wis: { value: 14, save: 4 } }, details: { xp: { value: 0 } } },
  items: [{ _id: 'x', name: 'Rope', type: 'loot', system: { quantity: 1 } }],
});

describe('slot tables', () => {
  const bitd = SlotBook.fromRules('bitd', bitdRules, blades);
  const stress = bitd.slot('tracks.stress')!;

  it('read the same slot on a Foundry and a Roll20 sheet', () => {
    expect(bitd.read(foundryBlades(), stress)).toEqual({ value: 5, max: 9 });
    expect(bitd.read(roll20Blades(), stress)).toEqual({ value: 2, max: 9 });
    expect(bitd.display(roll20Blades(), bitd.slot('currencies.coin')!)).toBe('3');
    expect(bitd.formatIdOf(foundryBlades())).toBe('foundry:blades-in-the-dark');
    expect(bitd.formatIdOf(roll20Blades())).toBe('roll20:Blades in the Dark');
  });

  it('lower one effect to each format\'s own paths', () => {
    const fx = [bitd.effect(stress, { op: 'adjust', delta: 2 }, 'c1')];
    const f = bitd.apply(foundryBlades(), fx);
    expect(f.ops.filter((o) => o.op === 'replace').map((o) => o.path)).toEqual(['/system/stress/value']);
    expect(f.sheet.system.stress.value).toBe('7');
    const r = bitd.apply(roll20Blades(), fx);
    expect(r.ops.filter((o) => o.op === 'replace').map((o) => o.path)).toEqual(['/attribs/0/current']);
    expect(r.sheet.attribs[0].current).toBe('4');
  });

  it('follow the model\'s rules: stress past its max becomes trauma; money does not go negative', () => {
    const f = bitd.apply(foundryBlades(), [bitd.effect(stress, { op: 'adjust', delta: 4 }, 'c1')]);
    expect(f.sheet.system.stress.value).toBe('0');
    expect(f.sheet.system.trauma.value).toBe('2');
    expect(() => bitd.apply(roll20Blades(), [bitd.effect(bitd.slot('currencies.coin')!, { op: 'adjust', delta: -9 }, 'c1')])).toThrowError(/coin/);
  });

  it('write flags and items on both formats', () => {
    const cold = bitd.slot('conditions.cold')!;
    expect(bitd.apply(foundryBlades(), [bitd.effect(cold, { op: 'on' }, 'c1')]).sheet.system.trauma.list.cold).toBe(true);
    expect(bitd.apply(roll20Blades(), [bitd.effect(cold, { op: 'on' }, 'c1')]).sheet.attribs.find((a: any) => a.name === 'trauma_cold').current).toBe('on');
    const inv = bitd.inventory!;
    const r = bitd.apply(roll20Blades(), [bitd.effect(inv, { op: 'give', item: { name: 'Potion' } }, 'c1')]);
    expect(r.sheet.attribs.some((a: any) => /^repeating_item_.*_name$/.test(a.name) && a.current === 'Potion')).toBe(true);
  });

  it('know which edit is a master-controlled slot, on either format', () => {
    expect(bitd.slotForField(foundryBlades(), 'system.coins')?.control).toBe('master');
    expect(bitd.slotForField(roll20Blades(), '@coin')?.id).toBe('currencies.coin');
    expect(bitd.slotForField(foundryBlades(), 'system.stress.value')?.control).toBe('player');
    expect(bitd.slotForField(foundryBlades(), 'name')).toBeUndefined();
  });

  it('roll a slot as its table says', () => {
    const dice = [6, 3, 6];
    const die = () => dice.shift()!;
    expect(rollSlot(3, 'pool:d6', undefined, die)).toEqual(jasmine.objectContaining({ dice: '3d6', value: 6, critical: true, outcome: 'critical' }));
    expect(rollSlot(0, 'pool:d6', undefined, () => 5).dice).toBe('2d6');
    const save = rollSlot(4, '1d20+', 13, () => 10);
    expect([save.total, save.outcome, save.dice]).toEqual([14, 'success', '1d20+4']);
    const dndBook = SlotBook.fromRules('dnd5e', dndRules, dnd);
    expect(dndBook.rollNumber(foundryDnd(), dndBook.slot('roll.wis')!)).toBe(2);
    expect(dndBook.rollNumber(foundryDnd(), dndBook.slot('roll.save-wis')!)).toBe(4);
  });

  it('give D&D items and coin in Foundry and Roll20 sheets', () => {
    const b = SlotBook.fromRules('dnd5e', dndRules, dnd);
    const gp = b.slot('currencies.gp')!;
    expect(b.apply(foundryDnd(), [b.effect(gp, { op: 'adjust', delta: 5 }, 'c')]).sheet.system.currency.gp).toBe(15);
    const roll20 = { name: 'Wenna', game: 'dnd5e', attribs: [{ name: 'base_level', current: '4', max: '' }, { name: 'exhaustion_level', current: '0', max: '' }, { name: 'gp', current: '95', max: '' }, { name: 'hp', current: '19', max: '24' }] };
    expect(b.apply(roll20, [b.effect(gp, { op: 'adjust', delta: -5 }, 'c')]).sheet.attribs[2].current).toBe('90');
    expect(b.read(roll20, b.slot('tracks.hp')!)).toEqual({ value: 19, max: 24 });
    const potion = b.apply(foundryDnd(), [b.effect(b.inventory!, { op: 'give', item: { name: 'Potion of Healing', qty: 2 } }, 'c')]);
    expect(potion.sheet.items.find((i: any) => i.name === 'Potion of Healing').system.quantity).toBe(2);
  });

  it('derive a model for a system without one (Vampire, AOTM\'s own JSON)', () => {
    const b = SlotBook.fromRules('vtm5', vtmRules, null);
    expect(b.model.id).toBe('slots.vtm5');
    const hunger = b.slot('tracks.hunger')!;
    // Progeny's field names: the play state under `ephemeral`
    const sheet = { name: 'V', game: 'vtm5', willpower: 5, maxHealth: 6, ephemeral: { hunger: 1, superficialDamage: 0 } };
    expect(b.read(sheet, hunger)).toEqual({ value: 1, max: 5 });
    expect(b.apply(sheet, [b.effect(hunger, { op: 'adjust', delta: 2 }, 'c')]).sheet.ephemeral.hunger).toBe(3);
    expect(b.apply(sheet, [b.effect(hunger, { op: 'adjust', delta: 9 }, 'c')]).sheet.ephemeral.hunger).toBe(5);
    // damage is a counter up to the track's size
    const dmg = b.slot('tracks.health-superficial')!;
    expect(b.read(sheet, dmg)).toEqual({ value: 0, max: 6 });
    expect(b.apply(sheet, [b.effect(dmg, { op: 'adjust', delta: 9 }, 'c')]).sheet.ephemeral.superficialDamage).toBe(6);
    // a sheet saved before it had play state gets the object on the way (as the holder does)
    const old = { name: 'V', game: 'vtm5' };
    expect(b.apply(withParents(old, hunger.at!['aotm'] as string), [b.effect(hunger, { op: 'adjust', delta: 1 }, 'c')]).sheet.ephemeral.hunger).toBe(1);
  });
});

// ------------------------------------------------------------------------------------------------

let seq = 0;
const entry = (o: any) => ({ v: 'tabula/0.1', party: 'p', mode: 'commit', at: { real: '2026-12-16T20:00:00Z' }, to: ['master', 'seat:s1'], seq: ++seq, id: `e${seq}`, ...o });
const master = { role: 'master', user: 'mira' };
const ana = { role: 'player', user: 'ana', seat: 's1' };

describe('the holder of a sheet', () => {
  const bitd = SlotBook.fromRules('bitd', bitdRules, blades);
  const byIdOf = (es: any[]) => new Map(es.map((e) => [e.id, e]));

  it('applies the master\'s changes once, with a stamp, and catches up after a reload', () => {
    seq = 0;
    const es = [
      entry({ type: 'event.raise', from: master, body: { event: 'slot', target: { character: 'c1' }, effects: [{ op: 'adjust', target: { character: 'c1' }, field: 'tracks.stress', delta: 2 }], text: 'the explosion' } }),
      entry({ type: 'event.raise', from: master, body: { event: 'slot', target: { character: 'c2' }, effects: [{ op: 'adjust', target: { character: 'c2' }, field: 'tracks.stress', delta: 1 }] } }),
      entry({ type: 'resource.transfer', from: master, body: { from: { world: true }, to: { character: 'c1' }, items: [{ kind: 'currency', id: 'coin', qty: 2 }, { kind: 'item', id: 'potion', name: 'Potion', qty: 1 }] } }),
    ];
    const r = applyEntries(bitd, foundryBlades(), 'c1', 'p', es, byIdOf(es));
    expect(r.applied).toEqual(['e1', 'e3']);
    expect(r.sheet.system.stress.value).toBe('7');
    expect(r.sheet.system.coins).toBe('4');
    expect(r.sheet.items.map((i: any) => i.name)).toContain('Potion');
    expect(stampOf(r.sheet, 'p')).toBe(3);
    const again = applyEntries(bitd, r.sheet, 'c1', 'p', es, byIdOf(es));
    expect(again.changed).toBe(false);
    expect(again.sheet.system.stress.value).toBe('7');
  });

  it('applies a request when the master accepts it, not before; refuses what the sheet cannot take', () => {
    seq = 10;
    const p = entry({ type: 'event.raise', mode: 'propose', from: ana, body: { event: 'request', target: { character: 'c1' }, effects: [{ op: 'adjust', target: { character: 'c1' }, field: 'currencies.coin', delta: -1 }] } });
    const before = applyEntries(bitd, foundryBlades(), 'c1', 'p', [p], byIdOf([p]));
    expect(before.changed).toBe(false);
    const acc = entry({ type: 'accept', from: master, to: ['table'], body: { ref: p.id } });
    const take = entry({ type: 'resource.transfer', from: master, body: { from: { character: 'c1' }, to: { world: true }, items: [{ kind: 'currency', id: 'coin', qty: 50 }] } });
    const es = [p, acc, take];
    const r = applyEntries(bitd, foundryBlades(), 'c1', 'p', es, byIdOf(es));
    expect(r.applied).toEqual([acc.id, p.id]);
    expect(r.sheet.system.coins).toBe('1');
    expect(r.refused.map((x) => x.id)).toEqual([take.id]);
    expect(effectsOn(take, 'c2', byIdOf(es))).toEqual([]);
  });

  it('applies the same change to a Roll20 sheet', () => {
    seq = 20;
    const es = [entry({ type: 'event.raise', from: master, body: { event: 'slot', target: { character: 'c1' }, effects: [{ op: 'adjust', target: { character: 'c1' }, field: 'tracks.stress', delta: 2 }] } })];
    const r = applyEntries(bitd, roll20Blades(), 'c1', 'p', es, byIdOf(es));
    expect(r.sheet.attribs.find((a: any) => a.name === 'stress').current).toBe('4');
  });
});

describe('the timeline', () => {
  const names = { seat: (s: string) => (s === 's1' ? 'Isra' : s), character: (c: string) => (c === 'c1' ? 'Isra' : c), slot: (id: string) => ({ 'tracks.stress': 'Stress', 'roll.save-wis': 'Wisdom save' } as any)[id] || id, master: 'The master' };

  it('says each message in a few words', () => {
    seq = 30;
    const ch = entry({ type: 'event.raise', from: master, body: { event: 'slot', target: { character: 'c1' }, effects: [{ op: 'adjust', target: { character: 'c1' }, field: 'tracks.stress', delta: 2 }], text: 'the explosion' } });
    expect(say(ch, names)!.text).toBe('Stress +2 → Isra');
    expect(say(ch, names)!.detail).toBe('the explosion');
    const rq = entry({ type: 'roll.request', from: master, to: ['table'], body: { check: { slot: 'roll.save-wis', label: 'Wisdom save' }, dc: 13 } });
    expect(say(rq, names)!.text).toBe('Roll asked: Wisdom save DC 13 → everyone');
    expect(say(entry({ type: 'resource.transfer', from: master, body: { from: { world: true }, to: { character: 'c1' }, items: [{ kind: 'item', id: 'p', name: 'Potion', qty: 1 }] } }), names)!.text).toBe('Give: Potion → Isra');
    expect(say(entry({ type: 'receipt', from: ana, body: { refs: ['x'], state: 'seen' } }), names)).toBeNull();
  });

  it('gives each message its state per seat', () => {
    seq = 40;
    const ch = entry({ type: 'event.raise', from: master, body: { event: 'slot', target: { character: 'c1' }, effects: [] } });
    const receipts = new Map<string, Map<string, string>>();
    const decisions = new Map<string, any>();
    expect(forSeat(ch, 's1')).toBe(true);
    expect(forSeat(ch, 's2')).toBe(false);
    expect(stateFor(ch, 's1', receipts, decisions)).toBe('sent');
    receipts.set(ch.id, new Map([['seat:s1', 'applied']]));
    expect(stateFor(ch, 's1', receipts, decisions)).toBe('applied');
    const p = entry({ type: 'event.raise', mode: 'propose', from: ana, body: { event: 'request', effects: [] } });
    expect(stateFor(p, 's1', receipts, decisions)).toBe('waiting');
    decisions.set(p.id, { type: 'reject' });
    expect(stateFor(p, 's1', receipts, decisions)).toBe('declined');
  });
});

describe('rolls and receipts made in a VTT for a seat', () => {
  const seats = [{ seat: 's1', user: 'ana', character: { id: 'c1' } }, { seat: 's2', user: 'bo', character: { id: 'c2' } }];

  it('a roll result counts for the seat in its body: the master\'s (a Foundry player\'s roll, from the GM\'s client) or the seat\'s own player', () => {
    expect(resultSeat({ type: 'roll.result', from: { role: 'master', user: 'mira' }, body: { seat: 's2' } })).toBe('s2');
    expect(resultSeat({ type: 'roll.result', from: { role: 'player', seat: 's1' }, body: { seat: 's1' } })).toBe('s1');
    expect(resultSeat({ type: 'roll.result', from: { role: 'player', seat: 's1' }, body: { seat: 's2' } })).toBe('s1', 'a player speaks only for their own seat');
    expect(resultSeat({ type: 'roll.result', from: { role: 'player', seat: 's1' }, body: {} })).toBe('s1');
  });

  it('a master\'s receipt naming a character is the state of that character\'s seat (SPEC §6)', () => {
    expect(receiptKey({ from: { role: 'master' }, body: { character: 'c2', state: 'applied' } }, seats)).toBe('seat:s2');
    expect(receiptKey({ from: { role: 'master' }, body: { state: 'seen' } }, seats)).toBe('master');
    expect(receiptKey({ from: { role: 'master' }, body: { character: 'c9' } }, seats)).toBe('master');
    expect(receiptKey({ from: { role: 'player', seat: 's1' }, body: { character: 'c1' } }, seats)).toBe('seat:s1');
  });

  it('the timeline names the seat that rolled, not the GM who sent it', () => {
    const names = { seat: (s: string) => ({ s1: 'Isra', s2: 'Pell' } as any)[s] || s, character: (c: string) => c, slot: (x: string) => x, master: 'you' };
    const l = say({ id: 'r1', type: 'roll.result', from: { role: 'master', user: 'mira' }, body: { seat: 's2', check: { slot: 'roll.prowl', label: 'Prowl' }, roll: { results: [5] }, total: 5 } }, names as any);
    expect(l?.who).toBe('Pell');
  });
});

describe("an NPC roll's dice in the master's log", () => {
  it('shows a d20 bonus once (the notation holds it)', () => {
    expect(rollDiceText(rollSlot(5, '1d20+', undefined, () => 12))).toBe('1d20+5 [12]');
    expect(rollDiceText(rollSlot(-1, '1d20+', undefined, () => 12))).toBe('1d20-1 [12]');
  });
  it('7th Sea: a Villainy of 3 is three d10s, not a bonus of 3', () => {
    const out = rollSlot(3, 'raises', undefined, () => 5);
    expect(out.read).toBe('raises');
    expect(rollDiceText(out)).toBe('3d10 [5, 5, 5]');
  });
  it('a pool is its dice, never a bonus', () => {
    expect(rollDiceText(rollSlot(2, 'pool:d6', undefined, () => 4))).toBe('2d6 [4, 4]');
    expect(rollDiceText(rollSlot(3, 'pool:d6>=6', undefined, () => 6))).toBe('3d6 [6, 6, 6]');
  });
});

describe('two holders of one character (a second device, the Roll20 extension)', () => {
  const hit = (seq: number) => ({ id: `e${seq}`, seq, type: 'event.raise', mode: 'commit', body: { event: 'slot', target: { character: 'c1' }, effects: [{ op: 'adjust', target: { character: 'c1' }, field: 'tracks.hp', delta: -2 }] } });
  it('takes the stored sheet when it reflects more of the log than the one in hand', () => {
    const inHand = { name: 'Isra', _tabula: { p: { seq: 3 } } };
    const stored = { name: 'Isra', _tabula: { p: { seq: 5 } } };
    expect(newerStored(inHand, stored, 'p')).toBe(stored);
    expect(newerStored(stored, inHand, 'p')).toBeNull();
    expect(newerStored(inHand, { name: 'Isra' }, 'p')).toBeNull();
    expect(newerStored(inHand, null, 'p')).toBeNull();
  });
  it('knows when the log has work for the holder (entries after the stamp that change the character)', () => {
    const byId = new Map<string, any>();
    const log = [hit(4), hit(5)];
    expect(pendingFor({ _tabula: { p: { seq: 3 } } }, 'c1', 'p', log, byId)).toBeTrue();
    expect(pendingFor({ _tabula: { p: { seq: 5 } } }, 'c1', 'p', log, byId)).toBeFalse();
    expect(pendingFor({ _tabula: { p: { seq: 3 } } }, 'c2', 'p', log, byId)).toBeFalse();
  });
});
