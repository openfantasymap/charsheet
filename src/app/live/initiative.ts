/**
 * Initiative at the live table (the master view's "At the table" grid): the rule of each system
 * that rolls for it, the order, the turn and the round, and how the state is kept in the party's
 * log so that it survives a reload. Pure logic: no Angular here.
 *
 * The rule: a rollable slot `roll.initiative` (a system's rules.json may have one: PF1e); for the
 * systems listed below it is added to the slot table (`withInitiative`), so every page that reads
 * the table (the master's, each player's) knows the roll by the same id. A system with neither has
 * no initiative: the feature is not offered.
 *
 * The log: Tabula has no message for initiative, so the state is an `event.raise` of the master to
 * the master alone (`to: ['master']`: no player page shows it), event `initiative`, its state as
 * JSON in `text` (`INIT_TAG` first) and the round in `tracks`. The latest one is the state.
 */
import type { Slot } from './slots';

export const INIT_SLOT = 'roll.initiative';
export const INIT_EVENT = 'initiative';
export const INIT_TAG = 'aotm-initiative/1 ';

/** Systems whose slot table has no `roll.initiative`: the slot to add (and the one that breaks ties). */
const RULES: Record<string, { slot: Omit<Slot, 'id' | 'kind'>; tie?: string }> = {
  // D&D 5e: d20 + the initiative bonus (Dexterity's modifier, Alert, other bonuses: derive-dnd5e.ts)
  dnd5e: {
    slot: { label: 'Initiative', group: 'Combat', dice: '1d20+', at: { aotm: 'system.attributes.init.total', foundry: 'system.attributes.init.total', roll20: '@initiative_bonus' } },
    tie: 'roll.dex',
  },
  // PF2e: initiative is usually a Perception check
  pf2e: {
    slot: { label: 'Initiative (Perception)', group: 'Combat', dice: '1d20+', at: { aotm: 'system.perception.value', foundry: 'system.perception.value', roll20: '@perception' } },
    tie: 'roll.perception',
  },
};
/** Ties for the systems that have the slot already. */
const TIES: Record<string, string> = { pf1e: 'roll.dex' };

/** A slot table's slots with `roll.initiative` added when the system rolls initiative and has none. */
export function withInitiative(ruleset: string, slots: Slot[]): Slot[] {
  if (slots.some((s) => s.id === INIT_SLOT)) return slots;
  const r = RULES[ruleset];
  if (!r) return slots;
  return [...slots, { id: INIT_SLOT, kind: 'rollable', ...r.slot } as Slot];
}

/** The slot that breaks a tie (the higher goes first), if the system names one. */
export function tieSlotOf(ruleset: string): string | undefined {
  return RULES[ruleset]?.tie || TIES[ruleset];
}

export interface InitEntry {
  /** The row: `pc:<character id>` or `npc:<character id>`. */
  k: string;
  /** The initiative; null while it is not rolled yet. */
  n: number | null;
  /** The tie-breaker (the higher goes first). */
  tie?: number;
}

export interface InitState {
  on: boolean;
  round: number;
  /** Whose turn it is (a row key), or null before the first. */
  turn: string | null;
  entries: InitEntry[];
  /** The roll request that asked the players for it (their results fill their rows). */
  request?: string;
}

export const NO_COMBAT: InitState = { on: false, round: 0, turn: null, entries: [] };

/** A combat for these rows: round 1, nobody's turn yet, nothing rolled. */
export function startCombat(keys: string[]): InitState {
  return { on: true, round: 1, turn: null, entries: keys.map((k) => ({ k, n: null })) };
}

/** The rows in turn order: the higher initiative first, ties by the tie-breaker, then not rolled yet, then by name. */
export function initOrder(st: InitState, nameOf: (k: string) => string = (k) => k): string[] {
  const ix = new Map(st.entries.map((e, i) => [e.k, i]));
  return [...st.entries].sort((a, b) => {
    if (a.n === null || b.n === null) return a.n === null && b.n === null ? (ix.get(a.k)! - ix.get(b.k)!) : a.n === null ? 1 : -1;
    if (b.n !== a.n) return b.n - a.n;
    const ta = a.tie ?? -Infinity, tb = b.tie ?? -Infinity;
    if (tb !== ta) return tb > ta ? 1 : -1;
    return nameOf(a.k).localeCompare(nameOf(b.k));
  }).map((e) => e.k);
}

/** "Next turn": the next row that has rolled; after the last, the first again and the round goes up. */
export function nextTurn(st: InitState, nameOf?: (k: string) => string): InitState {
  const order = initOrder(st, nameOf).filter((k) => st.entries.find((e) => e.k === k)?.n !== null);
  if (!order.length) return st;
  const at = st.turn ? order.indexOf(st.turn) : -1;
  if (at < 0) return { ...st, turn: order[0] };
  if (at + 1 < order.length) return { ...st, turn: order[at + 1] };
  return { ...st, turn: order[0], round: st.round + 1 };
}

/** One row's initiative, typed or rolled (null clears it). */
export function setInit(st: InitState, k: string, n: number | null, tie?: number): InitState {
  const has = st.entries.some((e) => e.k === k);
  const entries = has ? st.entries.map((e) => (e.k === k ? { ...e, n, ...(tie !== undefined ? { tie } : {}) } : e)) : [...st.entries, { k, n, ...(tie !== undefined ? { tie } : {}) }];
  return { ...st, entries };
}

/** Rows that came to the table or left it during the combat: the new ones join unrolled, the gone ones leave (their turn passes on). */
export function withRows(st: InitState, keys: string[]): InitState {
  if (!st.on) return st;
  const want = new Set(keys);
  let next = st;
  if (st.turn && !want.has(st.turn)) next = nextTurn(st);
  const entries = next.entries.filter((e) => want.has(e.k));
  for (const k of keys) if (!entries.some((e) => e.k === k)) entries.push({ k, n: null });
  const turn = next.turn && want.has(next.turn) ? next.turn : null;
  return { ...next, entries, turn };
}

/** The `event.raise` body that keeps the state in the log. */
export function initBody(st: InitState): { event: string; tracks: Record<string, number>; text: string } {
  const keep = { on: st.on, round: st.round, turn: st.turn, entries: st.entries, ...(st.request ? { request: st.request } : {}) };
  return { event: INIT_EVENT, tracks: { round: st.round }, text: INIT_TAG + JSON.stringify(keep) };
}

/** Whether a log entry is the initiative's state. */
export function isInitEntry(e: any): boolean {
  return e?.type === 'event.raise' && e?.body?.event === INIT_EVENT && typeof e?.body?.text === 'string' && e.body.text.startsWith(INIT_TAG);
}

/** The latest state the log keeps (the master's own entries only), or no combat. */
export function initFromLog(entries: any[]): InitState {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (!isInitEntry(e) || e.from?.role !== 'master') continue;
    try {
      const x = JSON.parse(e.body.text.slice(INIT_TAG.length));
      const list: InitEntry[] = Array.isArray(x?.entries) ? x.entries.filter((y: any) => typeof y?.k === 'string').map((y: any) => ({
        k: y.k, n: typeof y.n === 'number' && Number.isFinite(y.n) ? y.n : null, ...(typeof y.tie === 'number' ? { tie: y.tie } : {}),
      })) : [];
      return { on: !!x?.on, round: Math.max(1, Number(x?.round) || 1), turn: typeof x?.turn === 'string' ? x.turn : null, entries: list, ...(typeof x?.request === 'string' ? { request: x.request } : {}) };
    } catch { /* a broken one: look further back */ }
  }
  return NO_COMBAT;
}

/**
 * The players' answers to the initiative request: per character id, the total (a pushed or second
 * answer replaces the first).
 */
export function initResults(entries: any[], request: string | undefined, seatToCharacter: (seat: string) => string | undefined): Map<string, number> {
  const out = new Map<string, number>();
  if (!request) return out;
  for (const e of entries) {
    if (e?.type !== 'roll.result' || e.body?.request !== request) continue;
    const seat = e.body?.seat || e.from?.seat;
    const cid = e.body?.character || (seat ? seatToCharacter(seat) : undefined);
    const total = Number(e.body?.total ?? e.body?.roll?.value);
    if (cid && Number.isFinite(total)) out.set(cid, total);
  }
  return out;
}
