// The master's action bar: the select's choice and the Send button come from one state.
import bitdRules from '../../assets/templates/bitd/rules.json';
import dndRules from '../../assets/templates/dnd5e/rules.json';
import blades from '../../assets/tabula/models/blades.json';
import dnd from '../../assets/tabula/models/dnd-5.2.json';
import { SlotBook } from './slots';
import { groupSlots, pickSlot, pickWhat, PREFERRED, slotsFor } from './action-bar';

describe('the master action bar', () => {
  const bitd = SlotBook.fromRules('bitd', bitdRules, blades);
  const d5 = SlotBook.fromRules('dnd5e', dndRules, dnd);
  /** What the select shows: the option the browser selects for the model value (the first one when none matches). */
  const shown = (list: { id: string }[], id: string) => (list.find((s) => s.id === id) ?? list[0])?.id;

  it('starts "change" on Stress, an option the select has (not the first slot, Coin)', () => {
    const list = slotsFor(bitd, 'change');
    expect(list[0].id).not.toBe('tracks.stress');
    const id = pickSlot(list, '', PREFERRED.change);
    expect(id).toBe('tracks.stress');
    expect(shown(list, id)).toBe(id);
    expect(bitd.slot(id)!.label).toBe('Stress');
  });

  it('keeps the chosen slot while it is in the list, and replaces it when the list changes', () => {
    const change = slotsFor(bitd, 'change');
    expect(pickSlot(change, 'currencies.coin', PREFERRED.change)).toBe('currencies.coin');
    const roll = slotsFor(bitd, 'roll');
    const r = pickSlot(roll, 'currencies.coin');
    expect(roll.some((s) => s.id === r)).toBeTrue();
    expect(shown(roll, r)).toBe(r);
    // back to change: the slot remembered for it wins over the preferred default
    expect(pickSlot(change, r, 'currencies.coin', PREFERRED.change)).toBe('currencies.coin');
  });

  it('never picks a slot the select cannot show; empty lists give no slot', () => {
    for (const book of [bitd, d5]) {
      for (const a of ['change', 'roll', 'condition', 'xp'] as const) {
        const list = slotsFor(book, a);
        const id = pickSlot(list, 'no.such.slot', 'nor.this', PREFERRED[a]);
        expect(id).toBe(list.length ? shown(list, id)! : '');
      }
    }
    expect(pickSlot([], 'tracks.stress', 'tracks.stress')).toBe('');
    expect(slotsFor(undefined, 'change')).toEqual([]);
  });

  it('give/take: an item when the sheet keeps an inventory, else money; a valid choice stays', () => {
    expect(pickWhat(bitd, '')).toBe(bitd.inventory ? 'item' : bitd.money[0].id);
    const coin = bitd.money[0].id;
    expect(pickWhat(bitd, coin)).toBe(coin);
    expect(pickWhat(bitd, 'no.such.money')).toBe(pickWhat(bitd, ''));
  });

  it('groups slots for the optgroups, each slot once, under its own group', () => {
    const list = slotsFor(bitd, 'change');
    const g = groupSlots(list);
    expect(g.reduce((n, x) => n + x.slots.length, 0)).toBe(list.length);
    for (const x of g) for (const s of x.slots) expect(s.group || '').toBe(x.group);
    expect(new Set(g.map((x) => x.group)).size).toBe(g.length);
  });
});
