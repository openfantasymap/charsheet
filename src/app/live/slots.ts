/**
 * Slot tables (Tabula SPEC §13.3): the named things of a system's sheets — stress, coin, hit
 * points, xp, conditions, inventory, rollable skills and saves — and where each lives in a
 * Foundry, Roll20 or AOTM sheet. Each system's rules.json carries its table (`slots`, `tabula`;
 * scripts/gen-slots.mjs makes the first version). Pure logic: no Angular here.
 */
import {
  effectFor, formatOf, lowerOnSheet, modelForSlots, originOf, readPath, readSlot, groupOf,
} from './tabula/index.js';

export type SlotKind = 'counter' | 'track' | 'value' | 'flag' | 'list' | 'rollable';

export interface Slot {
  id: string;
  label: string;
  kind: SlotKind;
  group?: string;
  min?: number;
  max?: number;
  maxAt?: Record<string, string>;
  control?: 'master' | 'player';
  type?: 'number' | 'text';
  dice?: string;
  bonus?: 'ability';
  at: Record<string, any>;
}

export interface SlotTable {
  ruleset: string;
  label: string;
  tabula: { model?: string; foundry?: string; roll20?: string };
  slots: Slot[];
}

/** What the master may do with a slot, by its kind. */
export type SlotAction =
  | { op: 'adjust'; delta: number }
  | { op: 'set'; value: any }
  | { op: 'give' | 'take'; item: { name: string; qty?: number; id?: string } }
  | { op: 'on' | 'off' };

export class SlotBook {
  readonly table: SlotTable;
  readonly model: any;

  constructor(table: SlotTable, base: any = null) {
    this.table = table;
    this.model = modelForSlots(table, base);
  }

  /** The slot table of a rules.json, with the model it names (or none). */
  static fromRules(ruleset: string, rules: any, base: any = null): SlotBook {
    return new SlotBook({ ruleset, label: rules?.name || ruleset, tabula: rules?.tabula || {}, slots: rules?.slots || [] }, base);
  }

  get slots(): Slot[] { return this.table.slots; }
  slot(id: string): Slot | undefined { return this.table.slots.find((s) => s.id === id); }

  /** Slots the master changes by a number (counters, tracks, money, xp). */
  get numeric(): Slot[] { return this.slots.filter((s) => s.kind === 'counter' || s.kind === 'track'); }
  get flags(): Slot[] { return this.slots.filter((s) => s.kind === 'flag'); }
  get rollables(): Slot[] { return this.slots.filter((s) => s.kind === 'rollable'); }
  get experience(): Slot[] { return this.slots.filter((s) => groupOf(s.id) === 'experience'); }
  get inventory(): Slot | undefined { return this.slots.find((s) => s.kind === 'list' && s.id === 'inventory'); }
  /** The money slots (coin, gp): what "give coin" adds to. */
  get money(): Slot[] { return this.slots.filter((s) => groupOf(s.id) === 'currencies'); }

  /** The sheet's origin (foundry, roll20, aotm) and its format in this table's model. */
  originOf(sheet: any) { return originOf(sheet); }
  formatOf(sheet: any): string | null { return formatOf(this.model, sheet); }
  /** The Tabula format id a seat states for this sheet. */
  formatIdOf(sheet: any): string { return this.formatOf(sheet) || `${originOf(sheet)}:${this.table.ruleset}`; }

  /** A slot's value in a sheet (see reference/slots.js readSlot). */
  read(sheet: any, slot: Slot): any {
    try { return readSlot(this.model, this.table, sheet, slot); } catch { return undefined; }
  }

  /** A slot's value as the master's grid and the cards show it. */
  display(sheet: any, slot: Slot): string {
    const v = this.read(sheet, slot);
    if (v === undefined || v === null || v === '') return '—';
    if (slot.kind === 'flag') return v ? '✓' : '·';
    if (Array.isArray(v)) return v.map((i: any) => (i.qty && i.qty !== 1 ? `${i.name} ×${i.qty}` : i.name)).join(', ') || '—';
    if (typeof v === 'object') return v.max !== undefined && v.max !== null ? `${v.value ?? 0}/${v.max}` : String(v.value ?? '—');
    return String(v);
  }

  /** A numeric slot's current number (a track's value). */
  number(sheet: any, slot: Slot): number {
    const v = this.read(sheet, slot);
    const n = typeof v === 'object' && v !== null ? Number(v.value) : Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  /** Whether this sheet's format can write the slot (a Roll20 sheet may lack a path). */
  canWrite(sheet: any, slot: Slot): boolean {
    if (slot.kind === 'rollable') return false;
    const fmt = this.formatOf(sheet);
    const f = this.model.formats.find((x: any) => x.id === fmt);
    if (!f) return false;
    const w = f.write || {};
    if (slot.kind === 'list') return !!w['inventory.add'];
    if (slot.kind === 'flag') return !!(w[slot.id] || w['conditions.add']);
    const [group] = slot.id.split('.');
    return !!(w[slot.id] || w[group]);
  }

  /** The canonical effect of an action on a slot of character `cid`. */
  effect(slot: Slot, action: SlotAction, cid: string): any {
    return effectFor(slot, action, cid);
  }

  /** Lowers effects on a sheet: the new sheet, or an error (not enough coin, no such path...). */
  apply(sheet: any, effects: any[], seed = ''): { sheet: any; ops: any[] } {
    const r = lowerOnSheet(this.model, sheet, effects, seed);
    return { sheet: r.sheet, ops: r.ops };
  }

  /** The slot a sheet widget's field path writes, if any (`system.stress.value`, `@stress`). */
  slotForField(sheet: any, field: string): Slot | undefined {
    const o = originOf(sheet);
    return this.slots.find((s) => typeof s.at?.[o] === 'string' && s.at[o] === field);
  }

  /** A rollable's number in a sheet: its rating, its bonus, or its ability's modifier. */
  rollNumber(sheet: any, slot: Slot): number {
    const p = slot.at?.[originOf(sheet)];
    const raw = typeof p === 'string' ? readPath(sheet, p) : undefined;
    let n = Number(raw);
    if (!Number.isFinite(n)) n = 0;
    if (slot.bonus === 'ability' && originOf(sheet) !== 'roll20') n = Math.floor((n - 10) / 2);
    if (slot.bonus === 'ability' && originOf(sheet) === 'roll20') {
      const mod = Number(readPath(sheet, `${p}_mod`));
      n = Number.isFinite(mod) && readPath(sheet, `${p}_mod`) !== undefined ? mod : Math.floor((n - 10) / 2);
    }
    return n;
  }
}

/** Random integers 1..n from WebCrypto (the player's own dice: `declared` in the log). */
export function cryptoDie(n: number): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return 1 + (a[0] % n);
}

export interface RollOutcome {
  dice: string;
  results: number[];
  value: number;
  total: number;
  read: 'highest' | 'lowest' | 'sum' | 'fitd' | 'successes';
  target?: number;
  critical?: boolean;
  outcome: string;
}

/**
 * Rolls a slot as its table says (`dice`): `pool:d6` (as many dice as the rating, Forged in the
 * Dark: the highest; none is two keeping the lowest), `1d20+` (a d20 plus the number), `2d20<=`
 * (successes at or under the number), `1d100<=` (roll under), or plain notation. `dc` judges it.
 */
export function rollSlot(number: number, dice: string | undefined, dc: number | undefined, die: (n: number) => number = cryptoDie): RollOutcome {
  const d = dice || '1d20+';
  let m: RegExpExecArray | null;
  if ((m = /^pool:d(\d+)$/.exec(d))) {
    const sides = Number(m[1]);
    const zero = number <= 0;
    const n = zero ? 2 : Math.min(number, 12);
    const results = Array.from({ length: n }, () => die(sides));
    const value = zero ? Math.min(...results) : Math.max(...results);
    const sixes = results.filter((x) => x === sides).length;
    const critical = !zero && sixes >= 2;
    const outcome = critical ? 'critical' : value === sides ? 'success' : value >= sides - 2 ? 'partial' : 'failure';
    return { dice: `${n}d${sides}`, results, value, total: value, read: 'fitd', critical, outcome };
  }
  if ((m = /^(\d+)d(\d+)\+$/.exec(d))) {
    const [n, sides] = [Number(m[1]), Number(m[2])];
    const results = Array.from({ length: n }, () => die(sides));
    const value = results.reduce((a, b) => a + b, 0);
    const total = value + number;
    const critical = sides === 20 && n === 1 && results[0] === 20;
    const outcome = dc === undefined ? (critical ? 'critical' : 'rolled') : total >= dc ? 'success' : 'failure';
    return { dice: `${n}d${sides}${number >= 0 ? '+' : '-'}${Math.abs(number)}`.replace(/[+-]0$/, ''), results, value, total, read: 'sum', critical, outcome };
  }
  if ((m = /^(\d+)d(\d+)<=$/.exec(d))) {
    const [n, sides] = [Number(m[1]), Number(m[2])];
    const results = Array.from({ length: n }, () => die(sides));
    if (n === 1) {
      const v = results[0];
      const outcome = v <= Math.floor(number / 5) ? 'extreme' : v <= Math.floor(number / 2) ? 'hard' : v <= number ? 'success' : 'failure';
      return { dice: `1d${sides}`, results, value: v, total: v, read: 'lowest', target: number, outcome };
    }
    const successes = results.filter((x) => x <= number).length + results.filter((x) => x === 1).length;
    const need = dc ?? 1;
    return { dice: `${n}d${sides}`, results, value: successes, total: successes, read: 'successes', target: number, outcome: successes >= need ? 'success' : 'failure' };
  }
  const p = /^(\d{1,2})d(\d{1,3})$/.exec(d) || ['', '1', '20'];
  const results = Array.from({ length: Number(p[1]) }, () => die(Number(p[2])));
  const value = results.reduce((a, b) => a + b, 0);
  return { dice: `${p[1]}d${p[2]}`, results, value, total: value, read: 'sum', outcome: dc === undefined ? 'rolled' : value >= dc ? 'success' : 'failure' };
}
