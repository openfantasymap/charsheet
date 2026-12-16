/**
 * The table's messages in words: what the timeline, the master's grid and the player's cards say
 * about each log entry, and the states each message goes through (sent, seen, applied, refused,
 * disputed; a proposal: waiting, accepted, refused). Pure logic: no Angular.
 */

export interface Names {
  /** A seat's player and character, as the table knows them. */
  seat(seat: string): string;
  character(cid: string): string;
  slot(id: string): string;
  master: string;
}

export type State = 'sent' | 'seen' | 'applied' | 'refused' | 'disputed' | 'waiting' | 'accepted' | 'declined' | 'rolled';

export interface Line {
  id: string;
  seq: number;
  icon: string;
  who: string;
  text: string;
  detail?: string;
  /** The seats this entry is for (empty: the whole table). */
  seats: string[];
  type: string;
  at: string;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** One canonical effect in words: "Stress +2", "Coin = 3", "+1 Potion", "Prone". */
export function effectText(x: any, names: Names): string {
  switch (x.op) {
    case 'adjust': return `${names.slot(x.field)} ${signed(x.delta)}`;
    case 'set': return `${names.slot(x.field)} = ${x.value}`;
    case 'item.add': return `+${x.item.qty > 1 ? `${x.item.qty} ` : ''}${x.item.name || x.item.id}`;
    case 'item.remove': return `−${x.item.qty > 1 ? `${x.item.qty} ` : ''}${x.item.name || x.item.id}`;
    case 'condition.add': return `${names.slot(`conditions.${x.condition}`)}: on`;
    case 'condition.remove': return `${names.slot(`conditions.${x.condition}`)}: off`;
    case 'track': return `${x.track} ${signed(x.delta)}`;
    case 'clock': return `${x.label || x.clock} ${signed(x.ticks)}`;
    case 'note': return x.text;
    default: return x.op;
  }
}

const seatsOf = (e: any): string[] => (e.to || []).filter((t: string) => t.startsWith('seat:')).map((t: string) => t.slice(5));

function quantities(items: any[]): string {
  return items.map((q) => (q.kind === 'currency' ? `${q.qty} ${q.name || q.id}` : `${q.qty > 1 ? `${q.qty} ` : ''}${q.name || q.id}`)).join(', ');
}

/** An entry as a timeline line, or null for what the timeline does not show (keys, receipts). */
export function describe(e: any, names: Names, byId?: Map<string, any>): Line | null {
  if (!e || e.redacted) return null;
  const b = e.body || {};
  const fromSeat = e.from?.seat;
  const who = e.from?.role === 'master' ? names.master : fromSeat ? names.seat(fromSeat) : e.from?.role === 'aotm' ? 'The table' : e.from?.user || '';
  const base = { id: e.id, seq: e.seq, who, seats: seatsOf(e), type: e.type, at: e.at?.real || '' };
  const to = (cid?: string) => (cid ? ` → ${names.character(cid)}` : '');
  switch (e.type) {
    case 'event.raise': {
      const text = (b.effects || []).map((x: any) => effectText(x, names)).join(', ') || b.event;
      if (e.mode === 'propose') return { ...base, icon: 'help', text: `asks: ${text}`, detail: b.text };
      return { ...base, icon: 'tune', text: `${text}${to(b.target?.character)}`, detail: b.text };
    }
    case 'resource.transfer': {
      const give = !!b.to?.character;
      return { ...base, icon: give ? 'redeem' : 'remove_shopping_cart', text: `${give ? 'Give' : 'Take'}: ${quantities(b.items || [])}${to(give ? b.to.character : b.from?.character)}`, detail: b.reason };
    }
    case 'roll.request': {
      const whom = b.seats?.length ? b.seats.map((s: string) => names.seat(s)).join(', ') : 'everyone';
      const dc = b.dc !== undefined ? ` DC ${b.dc}` : b.difficulty !== undefined ? ` difficulty ${b.difficulty}` : '';
      return { ...base, icon: 'casino', text: `Roll ${b.check?.label || names.slot(b.check?.slot)}${dc} → ${whom}`, detail: b.text };
    }
    case 'roll.result': {
      const r = b.roll || {};
      const dice = (r.results || []).join(', ');
      return { ...base, icon: 'casino', text: `${b.check?.label || names.slot(b.check?.slot)}: ${b.total ?? r.value ?? ''}${b.outcome ? ` (${b.outcome})` : ''}`, detail: `${r.dice || ''} [${dice}]` };
    }
    case 'handout.send':
      return { ...base, icon: b.sealed ? 'lock' : 'description', text: `Handout: ${b.title}${b.sealed ? ` (sealed for ${seatsOf(e).map((s) => names.seat(s)).map((n) => (n === 'You' ? 'you' : n)).join(', ') || 'the master'})` : ''}`, detail: b.public?.text };
    case 'handout.reveal':
      return { ...base, icon: 'lock_open', text: 'Handout revealed' };
    case 'chat.message':
      return { ...base, icon: e.body.re ? 'report' : 'chat', text: b.text };
    case 'accept': {
      const p = byId?.get(b.ref);
      return { ...base, icon: 'check_circle', text: `Accepted${p?.from?.seat ? ` ${names.seat(p.from.seat)}'s request` : ''}${p ? `: ${describe(p, names)?.text.replace(/^asks: /, '') || ''}` : ''}` };
    }
    case 'reject': {
      const p = byId?.get(b.ref);
      const what = b.code === 'withdrawn' ? 'Withdrew' : 'Refused';
      return { ...base, icon: 'cancel', text: `${what}${p?.from?.seat && b.code !== 'withdrawn' ? ` ${names.seat(p.from.seat)}'s request` : ' a request'}`, detail: b.why };
    }
    case 'party.sync':
      return { ...base, icon: 'groups', text: `At the table: ${(b.seats || []).map((s: any) => s.character?.name || s.user).join(', ') || 'nobody yet'}` };
    case 'character.patch':
      return { ...base, icon: 'edit', text: `Sheet updated${to(b.character)}`, detail: b.reason };
    case 'time.advance':
      return { ...base, icon: 'schedule', text: `Time passes: ${(b.by || []).map((x: any) => `${x.n} ${x.unit}`).join(', ')}`, detail: b.reason };
    case 'session.start': return { ...base, icon: 'play_arrow', text: `Session ${b.number} starts` };
    case 'session.end': return { ...base, icon: 'stop', text: `Session ${b.number} ends`, detail: b.summary };
    default:
      return null;
  }
}

/** The state of an entry for one seat, from the receipts and decisions folded so far. */
export function stateFor(e: any, seat: string, receipts: Map<string, Map<string, string>>, decisions: Map<string, any>): State {
  if (e.mode === 'propose') {
    const d = decisions.get(e.id);
    if (!d) return 'waiting';
    if (d.type === 'accept') return receipts.get(e.id)?.get(`seat:${seat}`) === 'applied' ? 'applied' : 'accepted';
    return 'declined';
  }
  const r = receipts.get(e.id)?.get(`seat:${seat}`);
  if (r) return r as State;
  return 'sent';
}

/** Readable labels of the states (the chips in the grid and the timeline). */
export const STATE_LABEL: Record<State, string> = {
  sent: 'sent, not seen yet', seen: 'seen', applied: 'on their sheet', refused: 'their sheet refused it', disputed: 'says it is wrong',
  waiting: 'waiting for you', accepted: 'accepted', declined: 'you refused it', rolled: 'rolled',
};

/** Whether an entry asks something of a seat (and so has a per-seat state). */
export function forSeat(e: any, seat: string): boolean {
  if (!e || e.redacted || e.from?.role !== 'master') return false;
  if (!['event.raise', 'resource.transfer', 'roll.request', 'handout.send', 'chat.message', 'accept', 'reject'].includes(e.type)) return false;
  const to: string[] = e.to || [];
  if (e.type === 'roll.request') return !e.body.seats || e.body.seats.includes(seat);
  return to.includes(`seat:${seat}`) || to.includes('table') || to.includes('*');
}
