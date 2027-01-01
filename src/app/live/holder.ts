/**
 * The player's sheet app holds the sheet (Tabula SPEC §12.6): it applies the table's committed
 * changes to its character, keeps a stamp of the last log entry the saved sheet reflects, and
 * answers with receipts. Pure logic: no Angular, no network.
 */
import { SlotBook } from './slots';
import { withParents } from '../sheet-summary';

const SHEET_OPS = ['adjust', 'set', 'item.add', 'item.remove', 'condition.add', 'condition.remove'];

/** The last entry of party `pid` that a saved sheet reflects (0: none). */
export function stampOf(sheet: any, pid: string): number {
  const s = sheet?._tabula?.[pid]?.seq;
  return typeof s === 'number' && s >= 0 ? s : 0;
}

export function withStamp(sheet: any, pid: string, seq: number): any {
  return { ...sheet, _tabula: { ...(sheet?._tabula || {}), [pid]: { seq } } };
}

/**
 * The stored sheet, when it already reflects more of party `pid`'s log than the one in hand: another
 * holder of the same character (a second device, the Roll20 extension keeping a Roll20 sheet and
 * this AOTM sheet in step) applied and saved it meanwhile. The holder then takes the stored sheet
 * instead of applying those entries a second time. Null: keep the one in hand.
 */
export function newerStored(inHand: any, stored: any, pid: string): any | null {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return null;
  return stampOf(stored, pid) > stampOf(inHand, pid) ? stored : null;
}

/** Whether a log has entries after the sheet's stamp that change character `cid` (the holder has work). */
export function pendingFor(sheet: any, cid: string, pid: string, entries: any[], byId: Map<string, any>): boolean {
  const stamp = stampOf(sheet, pid);
  return entries.some((e) => typeof e?.seq === 'number' && e.seq > stamp && !e.redacted && effectsOn(e, cid, byId).length > 0);
}

/** The entry whose effects an entry carries: the proposal an accept takes, or itself. */
export function decided(e: any, byId: Map<string, any>): any {
  if (e.type === 'accept') return byId.get(e.body?.ref) || null;
  return e.mode === 'commit' ? e : null;
}

/** The effects on character `cid` that an entry (committed, or accepted) makes. */
export function effectsOn(e: any, cid: string, byId: Map<string, any>): any[] {
  const d = decided(e, byId);
  if (!d || d.redacted) return [];
  const b = d.body || {};
  switch (d.type) {
    case 'event.raise':
    case 'downtime.resolve':
      return (b.effects || []).filter((x: any) => SHEET_OPS.includes(x.op) && x.target?.character === cid);
    case 'resource.transfer': {
      const out: any[] = [];
      const sides: [any, number][] = [[b.to, 1], [b.from, -1]];
      for (const [end, sign] of sides) {
        if (end?.character !== cid) continue;
        for (const q of b.items || []) {
          if (q.kind === 'currency') out.push({ op: 'adjust', target: { character: cid }, field: `currencies.${q.id}`, delta: sign * q.qty });
          else if (q.kind === 'item') out.push({ op: sign > 0 ? 'item.add' : 'item.remove', target: { character: cid }, item: q });
        }
      }
      return out;
    }
    default:
      return [];
  }
}

export interface HolderResult {
  sheet: any;
  /** Whether the sheet changed (and so is to be saved). */
  changed: boolean;
  stamp: number;
  /** Entries whose changes are now on the sheet (with the proposals they accepted). */
  applied: string[];
  /** Entries the sheet could not take, and why. */
  refused: { id: string; why: string }[];
}

/**
 * Applies to `sheet` every entry after its stamp that changes character `cid`, in log order.
 * `entries` are the log's sequenced entries (stubs allowed), `byId` every full entry by id.
 */
export function applyEntries(book: SlotBook, sheet: any, cid: string, pid: string, entries: any[], byId: Map<string, any>): HolderResult {
  let cur = sheet;
  let stamp = stampOf(sheet, pid);
  let changed = false;
  const applied: string[] = [];
  const refused: { id: string; why: string }[] = [];
  for (const e of entries) {
    if (typeof e.seq !== 'number' || e.seq <= stamp) continue;
    stamp = e.seq;
    if (e.redacted) continue;
    const fx = effectsOn(e, cid, byId);
    if (!fx.length) continue;
    const ids = e.type === 'accept' ? [e.id, e.body.ref] : [e.id];
    try {
      // a first value where the sheet never had one (a blank sheet's gold): the objects on its path first
      for (const f of fx) {
        const slot = f?.field ? book.slot(f.field) : f?.condition ? book.slot(`conditions.${f.condition}`) : undefined;
        cur = withParents(cur, slot?.at?.[book.originOf(cur)]);
      }
      cur = book.apply(cur, fx, e.id).sheet;
      changed = true;
      applied.push(...ids);
    } catch (err: any) {
      refused.push(...ids.map((id) => ({ id, why: String(err?.message || err).slice(0, 300) })));
    }
  }
  if (changed) cur = withStamp(cur, pid, stamp);
  return { sheet: cur, changed, stamp, applied, refused };
}
