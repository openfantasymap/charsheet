/**
 * Slot tables (Tabula SPEC §13.3): the named things of a system's sheets — stress, coin, hit
 * points, xp, conditions, inventory, rollable skills and saves — and where each lives in a
 * Foundry, Roll20 or AOTM sheet. Each system's rules.json carries its table (`slots`, `tabula`;
 * scripts/gen-slots.mjs makes the first version). Pure logic: no Angular here.
 */
import { dieOf, judgeDruk } from '../roll-druk';
import { countSuccesses, diceOf, MAX_POOL } from '../roll-tripod';
import {
  effectFor, formatOf, lowerOnSheet, modelForSlots, originOf, readPath, readSlot, groupOf,
} from './tabula/index.js';
import { derivedValues, derivedWins, materialize } from '../derive';
import { degreeOf, judge2d20, percentileLevel, percentileWith } from '../roll-eval';
import { withInitiative } from './initiative';
import { slotLabel } from './slot-labels';
import { quickRaises } from '../seventh/s7';

/**
 * The party's ruleset as Tabula's party log names it: a slug (lower-case words with dashes). AOTM's
 * slug where it is one (`dnd5e`, `bitd`); else made one (`cyberpunk_red` -> `cyberpunk-red`, a
 * gm-central ruleset `gmc:savage-worlds` -> `gmc-savage-worlds`), as the derived model's id is.
 */
export function tabulaRuleset(game: string): string {
  return String(game || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'unknown';
}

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
  /** A second number added to the roll's (2d20: the attribute a skill rolls with), per origin. */
  plus?: Record<string, string>;
  /** 2d20: where the sheet keeps the face at or under which a die scores two, per origin. */
  critAt?: Record<string, string>;
  at: Record<string, any>;
}

export interface SlotTable {
  ruleset: string;
  label: string;
  tabula: { model?: string; foundry?: string; roll20?: string };
  slots: Slot[];
  /** rules.json `derive`: the deriver of the values Foundry computes (see derive.ts). */
  derive?: string;
  /** rules.json `rules.roll.default`: how a d20 check is judged (`degrees`). */
  roll?: { degrees?: 'pf2e' | 'simple'; [k: string]: any };
}

/** How a slot roll is judged beyond its dice: PF2e's degrees, a d100's bonus or penalty dice. */
export interface RollOptions {
  degrees?: 'pf2e' | 'simple';
  /** d100: bonus (> 0) or penalty (< 0) dice. */
  bonus?: number;
  /** 2d20: a die at or under this scores two (a tag skill's rank; 1 otherwise). */
  critAt?: number;
  /** 2d20: complications from this face up (20). */
  complicationAt?: number;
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
  /** Sheets with their derived values filled in (Foundry exports of PF, CoC), per sheet object. */
  private derived = new WeakMap<object, any>();

  constructor(table: SlotTable, base: any = null) {
    this.table = table;
    this.model = modelForSlots(table, base);
  }

  /** The slot table of a rules.json, with the model it names (or none). */
  /** `lang`: the app's language, for the slots' labels (slot-labels.ts; the rules' own otherwise). */
  static fromRules(ruleset: string, rules: any, base: any = null, lang = 'en'): SlotBook {
    const slots = withInitiative(ruleset, rules?.slots || []).map((x: Slot) => {
      const label = slotLabel(ruleset, x.label, lang);
      const group = x.group ? slotLabel(ruleset, x.group, lang) : x.group;
      return label === x.label && group === x.group ? x : { ...x, label, ...(group ? { group } : {}) };
    });
    return new SlotBook({
      ruleset, label: rules?.name || ruleset, tabula: rules?.tabula || {}, slots,
      ...(rules?.derive ? { derive: rules.derive } : {}),
      ...(rules?.rules?.roll?.default ? { roll: rules.rules.roll.default } : {}),
    }, base);
  }

  /** How this system's slot rolls are judged (PF2e degrees). */
  get rollOptions(): RollOptions {
    return this.table.roll?.degrees ? { degrees: this.table.roll.degrees } : {};
  }

  /** How a roll of this slot on this sheet is judged: the system's options and the slot's own. */
  rollOptionsFor(sheet: any, slot?: Slot): RollOptions {
    const o: RollOptions = { ...this.rollOptions };
    const p = slot?.critAt?.[originOf(sheet)];
    if (typeof p === 'string') {
      const n = Number(this.pathNumber(sheet, p));
      if (Number.isFinite(n) && n > 0) o.critAt = n;
    }
    const c = this.table.roll?.['complicationAt'];
    if (typeof c === 'number') o.complicationAt = c;
    else if (typeof c === 'string' && originOf(sheet) !== 'roll20') {
      const n = Number(readPath(sheet, c));
      if (Number.isFinite(n) && n >= 2 && n <= 20) o.complicationAt = n;
    }
    return o;
  }

  /** A path's value on a sheet, derived where the sheet stores none (not for Roll20 sheets). */
  private pathNumber(sheet: any, p: string): any {
    let raw = readPath(sheet, p);
    if ((raw === undefined || raw === null || raw === '' || derivedWins(this.table.derive, sheet, p)) && this.table.derive && originOf(sheet) !== 'roll20') raw = derivedValues(this.table.derive, sheet)[p] ?? raw;
    return raw;
  }

  /** A value at a path of a sheet, or the one its system derives there (attacks, armour class…). */
  at(sheet: any, path: string): any { return this.pathNumber(sheet, path); }

  /** The sheet with the values its system derives where it stores none (read only: not saved). */
  private full(sheet: any): any {
    if (!this.table.derive || !sheet || typeof sheet !== 'object' || originOf(sheet) === 'roll20') return sheet;
    let x = this.derived.get(sheet);
    if (!x) {
      x = materialize(this.table.derive, sheet);
      this.derived.set(sheet, x);
    }
    return x;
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
    try { return readSlot(this.model, this.table, this.full(sheet), slot); } catch { return undefined; }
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
    const r = lowerOnSheet(this.model, this.prepare(sheet, effects), effects, seed);
    return { sheet: r.sheet, ops: r.ops };
  }

  /**
   * Before writing: the values the effects change, where the sheet only derives them (a Foundry
   * PF1 actor's current hit points), are written in first; the objects their paths need exist (for a
   * system that derives values; the live table's holder makes them for the others: holder.ts); a sheet
   * begun blank gets its item list (any system: Daggerheart and ArmaKitten derive nothing).
   */
  private prepare(sheet: any, effects: any[]): any {
    if (originOf(sheet) === 'roll20') return sheet;
    const o = originOf(sheet);
    const paths: string[] = [];
    let list: string | undefined;
    for (const e of effects || []) {
      const slot = e?.field ? this.slot(e.field) : e?.condition ? this.slot(`conditions.${e.condition}`) : /^item\./.test(e?.op || '') ? this.inventory : undefined;
      for (const p of [slot?.at?.[o], slot?.maxAt?.[o]]) if (typeof p === 'string') paths.push(p);
      if (slot?.kind === 'list' && typeof slot.at?.[o]?.array === 'string') list = slot.at[o].array;
    }
    let out = sheet;
    if (this.table.derive) {
      // Maxima the system always recomputes (a Fallout export's health.max is a placeholder 0): the
      // table's bounds read them, whatever the effects touch.
      for (const s of this.slots) for (const p of [s.at?.[o], s.maxAt?.[o]]) if (typeof p === 'string' && derivedWins(this.table.derive, sheet, p)) paths.push(p);
      out = paths.length ? materialize(this.table.derive, sheet, paths, paths) : sheet;
    }
    // A sheet begun blank has no item list yet: the first item given starts it.
    if (list && !list.includes('.') && out[list] === undefined) out = { ...out, [list]: [] };
    return out;
  }

  /** The slot a sheet widget's field path writes, if any (`system.stress.value`, `@stress`). */
  slotForField(sheet: any, field: string): Slot | undefined {
    const o = originOf(sheet);
    return this.slots.find((s) => typeof s.at?.[o] === 'string' && s.at[o] === field);
  }

  /** A rollable's number in a sheet: its rating, its bonus, or its ability's modifier. */
  rollNumber(sheet: any, slot: Slot): number {
    const p = slot.at?.[originOf(sheet)];
    const raw = typeof p === 'string' ? this.pathNumber(sheet, p) : undefined;
    let n = Number(raw);
    if (!Number.isFinite(n)) n = 0;
    // 2d20: a skill's rank plus the attribute it rolls with.
    const plus = slot.plus?.[originOf(sheet)];
    if (typeof plus === 'string') {
      const m = Number(this.pathNumber(sheet, plus));
      if (Number.isFinite(m)) n += m;
    }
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
  /** `raises`: 7th Sea's sets of 10 (Tabula's roll has no such reading: it is left out of the log's roll). */
  read: 'highest' | 'lowest' | 'sum' | 'fitd' | 'successes' | 'raises';
  target?: number;
  critical?: boolean;
  /** 2d20: dice at or over the complication range. */
  complications?: number;
  outcome: string;
}

/**
 * A roll's dice as the master's log shows them: the notation the roll made (`1d20+5`, which already
 * holds the bonus) and the faces. The slot's number is never added again: in a pool it is the dice
 * count (7th Sea's Raises, Forged in the Dark, Year Zero), in a roll-under or 2d20 the target.
 */
export function rollDiceText(out: Pick<RollOutcome, 'dice' | 'results'>): string {
  return `${out.dice} [${out.results.join(', ')}]`;
}

/** Year Zero dice on a slot (the essential sheet's roll `pool:d6>=6`): count the 6s; the player may push. */
export const YZE_DICE = 'pool:d6>=6';
/** Drukmahora on a slot: two dice of the number's size (d4-d12), added (src/app/roll-druk.ts). */
export const DRUK_DICE = '2dX';
/** TRIPOD on a slot (Gran Meccanismo): as many d6 as the number, 4-5 one success, 6 two; a DC is the Difficulty's dice, rolled too (src/app/roll-tripod.ts). */
export const TRIPOD_DICE = 'tripod';

/** 7th Sea (second edition) on a slot: as many d10 as the number, grouped into sets of 10, each a Raise (src/app/seventh/s7.ts). */
export const RAISES_DICE = 'raises';

/**
 * Rolls a slot as its table says (`dice`): `raises` (7th Sea: d10s grouped into Raises), `pool:d6` (as many dice as the rating, Forged in the
 * Dark: the highest; none is two keeping the lowest), `pool:d6>=6` (Year Zero: each 6 a success), `1d20+` (a d20 plus the number; with
 * `degrees: 'pf2e'`, PF2e's four degrees against the DC), `2d20<=` (successes at or under the
 * number, two at or under `opts.critAt` (1), complications from `opts.complicationAt` (20); the
 * DC is the difficulty), `1d100<=` (roll under: critical, extreme, hard, success, failure, fumble; bonus or
 * penalty dice in `opts.bonus`), or plain notation. `dc` judges it.
 */
export function rollSlot(number: number, dice: string | undefined, dc: number | undefined, die: (n: number) => number = cryptoDie, opts: RollOptions = {}): RollOutcome {
  const d = dice || '1d20+';
  let m: RegExpExecArray | null;
  if (d === RAISES_DICE) {
    // a Villain's Villainy, or a quick roll: the best grouping, no Skill ranks (the player's dialog has them)
    const q = quickRaises(number, () => die(10));
    return { dice: q.dice, results: q.results, value: q.raises, total: q.raises, read: 'raises', outcome: q.raises ? 'raises' : 'no-raises' };
  }
  if (d === DRUK_DICE) {
    // two dice of the characteristic's size, added; a DC is the difficulty (both at maximum, or it beaten by 5: critical)
    const sides = dieOf(number);
    const results = [die(sides), die(sides)];
    const j = judgeDruk(results, sides, null, dc ?? undefined);
    return { dice: `2d${sides}`, results, value: j.total, total: j.total, read: 'sum', critical: j.critical, outcome: j.outcome };
  }
  if (d === TRIPOD_DICE) {
    // TRIPOD: the number is the pool; a DC is the Difficulty's dice (the Guide's pool), rolled after it: more successes wins
    const n = Math.max(1, Math.min(diceOf(number), MAX_POOL));
    const results = Array.from({ length: n }, () => die(6));
    const value = countSuccesses(results);
    if (dc === undefined || dc === null) return { dice: `${n}d6`, results, value, total: value, read: 'successes', outcome: 'rolled' };
    const k = Math.max(0, Math.min(diceOf(dc), MAX_POOL));
    const opp = countSuccesses(Array.from({ length: k }, () => die(6)));
    const outcome = value > opp ? 'success' : value < opp ? 'failure' : 'tie';
    return { dice: `${n}d6`, results, value, total: value, read: 'successes', target: opp, outcome };
  }
  if (d === YZE_DICE) {
    // Year Zero: as many d6 as the rating (one at least), each 6 a success; a DC is the successes needed
    const n = Math.max(1, Math.min(Math.trunc(number) || 0, 12));
    const results = Array.from({ length: n }, () => die(6));
    const value = results.filter((x) => x === 6).length;
    const outcome = value >= (dc ?? 1) && value > 0 ? 'success' : 'failure';
    return { dice: `${n}d6`, results, value, total: value, read: 'successes', outcome };
  }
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
    const outcome = dc === undefined || dc === null ? (critical ? 'critical' : 'rolled')
      : opts.degrees === 'pf2e' && sides === 20 && n === 1 ? degreeOf(total, results[0], dc, 'pf2e')
        : total >= dc ? 'success' : 'failure';
    return { dice: `${n}d${sides}${number >= 0 ? '+' : '-'}${Math.abs(number)}`.replace(/[+-]0$/, ''), results, value, total, read: 'sum', critical, outcome };
  }
  if ((m = /^(\d+)d(\d+)<=$/.exec(d))) {
    const [n, sides] = [Number(m[1]), Number(m[2])];
    const results = Array.from({ length: n }, () => die(sides));
    if (n === 1) {
      let v = results[0];
      const bonus = sides === 100 ? Math.max(-2, Math.min(2, Math.trunc(opts.bonus || 0))) : 0;
      if (bonus) {
        const tens = Array.from({ length: Math.abs(bonus) }, () => die(10));
        results.push(...tens);
        v = percentileWith(v, tens, bonus);
      }
      const outcome = sides === 100 ? percentileLevel(v, number)
        : v <= Math.floor(number / 5) ? 'extreme' : v <= Math.floor(number / 2) ? 'hard' : v <= number ? 'success' : 'failure';
      return { dice: bonus ? `1d${sides}+${Math.abs(bonus)}d10` : `1d${sides}`, results, value: v, total: v, read: 'lowest', target: number, ...(sides === 100 ? { critical: v === 1 } : {}), outcome };
    }
    if (sides === 20) {
      const j = judge2d20(results, number, opts.critAt ?? 1, opts.complicationAt ?? 20, dc ?? 1);
      return { dice: `${n}d${sides}`, results, value: j.successes, total: j.successes, read: 'successes', target: number, critical: j.criticals > 0, complications: j.complications, outcome: j.outcome };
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
