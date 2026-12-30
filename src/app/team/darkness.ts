/**
 * The GM's Darkness points, added by themselves when a roll is pushed (Coriolis): the master's
 * choice, per ship sheet (`system.darkness_auto`, off by default: the master adds them by hand).
 *
 * At the live table the master's view counts the pushes in the party's log: a pushed roll is a
 * second `roll.result` for the same request and seat (team-pool.dialog.ts sends the push as a roll
 * that replaces the first). The sheet keeps the last log entry counted (`system.darkness_seq`), so
 * a page opened again never counts a push twice, and switching it on counts no push made before.
 * A push on the ship sheet itself (its roll buttons, no log) adds the point there and then.
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { resultSeat } from '../live/messages';
import { TeamKind } from './team';
import { pushOf } from './team-pool';

export const DARKNESS_AT = 'system.darkness';
export const AUTO_AT = 'system.darkness_auto';
export const SEQ_AT = 'system.darkness_seq';

/** Whether this kind keeps the GM's Darkness points and its pushes cost one (the Coriolis ship). */
export function keepsDarkness(kind: TeamKind | undefined): boolean {
  return pushOf(kind?.roll as any)?.onPush === 'darkness' && !!kind?.slots.some((s) => s.at?.['aotm'] === DARKNESS_AT);
}

const on = (v: any) => (typeof v === 'string' ? ['true', 'on', 'yes', '1'].includes(v.trim().toLowerCase()) : v === true || v === 1);

/** Whether the master switched it on for this sheet. */
export function autoOn(sheet: any): boolean {
  return on(sheet?.system?.darkness_auto);
}

/** The last log entry's number (0 for an empty log). */
export function lastSeq(entries: any[]): number {
  return (entries || []).reduce((m, e) => Math.max(m, Number(e?.seq) || 0), 0);
}

/** The pushed rolls in a log: each `roll.result` after the first for the same request and seat. */
export function pushesIn(entries: any[]): any[] {
  const seen = new Set<string>();
  const out: any[] = [];
  for (const e of [...(entries || [])].sort((a, b) => (Number(a?.seq) || 0) - (Number(b?.seq) || 0))) {
    if (e?.type !== 'roll.result' || !e.body?.request) continue;
    const k = `${e.body.request}|${resultSeat(e) || ''}`;
    if (seen.has(k)) out.push(e);
    else seen.add(k);
  }
  return out;
}

/**
 * What the log owes the sheet: `null` when it is off (or the kind keeps no Darkness); else the
 * points to add for the pushes after the last one counted, and the log entry counted up to. With
 * none counted yet (just switched on, before a table), it starts from the log as it is: nothing added.
 */
export function darknessDue(kind: TeamKind | undefined, sheet: any, entries: any[]): { add: number; seq: number } | null {
  if (!keepsDarkness(kind) || !autoOn(sheet)) return null;
  const raw = sheet?.system?.darkness_seq;
  const from = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
  const last = lastSeq(entries);
  if (!Number.isFinite(from)) return { add: 0, seq: last };
  const fresh = pushesIn(entries).filter((e) => (Number(e.seq) || 0) > from);
  return { add: fresh.length, seq: Math.max(from, last) };
}
