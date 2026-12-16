// The master's action bar, without the DOM: which slots each action picks from, and which one
// is chosen. The "What" select and the Send button both read this state, so they always agree.
import type { Slot, SlotBook } from './slots';

export type BarAction = 'change' | 'roll' | 'give' | 'take' | 'condition' | 'xp' | 'handout' | 'message';

/** The slots shown in the bar's select for an action (none for give/take/handout/message). */
export function slotsFor(book: SlotBook | undefined, action: BarAction): Slot[] {
  if (!book) return [];
  switch (action) {
    case 'change': return book.numeric;
    case 'roll': return book.rollables;
    case 'condition': return book.flags;
    case 'xp': return book.experience;
    default: return [];
  }
}

/** The slot the master starts from with an action, when they haven't picked one. */
export const PREFERRED: Partial<Record<BarAction, string>> = { change: 'tracks.stress' };

/**
 * The slot an action shows: the current one if it is in the list, else the first of `wanted`
 * that is, else the list's first slot ('' for an empty list). Never a slot the select can't show.
 */
export function pickSlot(list: Slot[], current: string, ...wanted: (string | undefined)[]): string {
  const has = (id: string | undefined) => !!id && list.some((s) => s.id === id);
  if (has(current)) return current;
  for (const w of wanted) if (has(w)) return w!;
  return list[0]?.id || '';
}

/** Give/take: 'item' when the sheet keeps an inventory, else a money slot; keeps a valid choice. */
export function pickWhat(book: SlotBook | undefined, current: string): string {
  if (!book) return current;
  const money = book.money;
  if (current === 'item' ? !!book.inventory : money.some((m) => m.id === current)) return current;
  return book.inventory ? 'item' : money[0]?.id || 'item';
}

/** Slots grouped for <optgroup>s, in table order. */
export function groupSlots(list: Slot[]): { group: string; slots: Slot[] }[] {
  const out: { group: string; slots: Slot[] }[] = [];
  for (const s of list) {
    const g = s.group || '';
    let x = out.find((o) => o.group === g);
    if (!x) out.push((x = { group: g, slots: [] }));
    x.slots.push(s);
  }
  return out;
}
