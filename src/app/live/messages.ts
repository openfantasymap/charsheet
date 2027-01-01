/**
 * The table's messages in words: what the timeline, the master's grid and the player's cards say
 * about each log entry, and the states each message goes through (sent, seen, applied, refused,
 * disputed; a proposal: waiting, accepted, refused). Pure logic: no Angular; the words come from
 * the app's dictionaries (i18n/en.ts, it.ts) in the current language.
 */
import { t } from '../i18n/i18n';
import { outcomeKey, stateKey } from '../state-icons/state-icons';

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
  /** A state the line is about, for its icon beside the words (state-icons.ts): a roll's outcome, the one condition changed. */
  mark?: string;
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
    case 'condition.add': return t('msg.condOn', { name: names.slot(`conditions.${x.condition}`) });
    case 'condition.remove': return t('msg.condOff', { name: names.slot(`conditions.${x.condition}`) });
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

/**
 * The seat a roll result answers for: its `body.seat` (the protocol's own field) when the sender
 * may speak for that seat, that is the master (a VTT where the GM's client sends its players'
 * rolls, Tabula's integrations/foundry.md) or the player of that very seat (the server checks it,
 * SPEC §7); else the sender's seat.
 */
export function resultSeat(e: any): string | undefined {
  const s = e?.body?.seat;
  if (!s) return e?.from?.seat;
  if (e.from?.role === 'master' || e.auth?.role === 'master' || e.from?.seat === s) return s;
  return e.from?.seat;
}

/**
 * Whose state a receipt is (SPEC §6): the sender's seat; or, for the master's receipt naming a
 * `character` (a VTT that holds that seat's sheet), the seat that character sits in; else the role.
 */
export function receiptKey(e: any, seats: any[]): string {
  if (e?.from?.seat) return `seat:${e.from.seat}`;
  const cid = e?.body?.character;
  if (e?.from?.role === 'master' && cid) {
    const s = (seats || []).find((x: any) => x.character?.id === cid);
    if (s) return `seat:${s.seat}`;
  }
  return e?.from?.role;
}

/** An entry as a timeline line, or null for what the timeline does not show (keys, receipts). */
/**
 * A check's name in this page's language: the reader's own slot label (slot-labels.ts) when it
 * knows the slot, else the words the sender wrote.
 */
function checkName(check: any, names: Names): string {
  const id = check?.slot;
  const own = id ? names.slot(id) : '';
  return own && own !== id ? own : check?.label || own || '';
}

export function describe(e: any, names: Names, byId?: Map<string, any>): Line | null {
  if (!e || e.redacted) return null;
  const b = e.body || {};
  const fromSeat = e.from?.seat;
  const who = e.from?.role === 'master' ? names.master : fromSeat ? names.seat(fromSeat) : e.from?.role === 'aotm' ? t('msg.theTable') : e.from?.user || '';
  const base = { id: e.id, seq: e.seq, who, seats: seatsOf(e), type: e.type, at: e.at?.real || '' };
  const to = (cid?: string) => (cid ? ` → ${names.character(cid)}` : '');
  switch (e.type) {
    case 'event.raise': {
      const text = (b.effects || []).map((x: any) => effectText(x, names)).join(', ') || b.event;
      const one = b.effects?.length === 1 && /^condition\./.test(b.effects[0]?.op || '') ? stateKey(b.effects[0].condition) : null;
      const st = one ? { mark: one } : {};
      if (e.mode === 'propose') return { ...base, ...st, icon: 'help', text: t('msg.asks', { what: text }), detail: b.text };
      return { ...base, ...st, icon: 'tune', text: `${text}${to(b.target?.character)}`, detail: b.text };
    }
    case 'resource.transfer': {
      const give = !!b.to?.character;
      return { ...base, icon: give ? 'redeem' : 'remove_shopping_cart', text: t(give ? 'msg.give' : 'msg.take', { what: quantities(b.items || []) }) + to(give ? b.to.character : b.from?.character), detail: b.reason };
    }
    case 'roll.request': {
      const whom = b.seats?.length ? b.seats.map((s: string) => names.seat(s)).join(', ') : t('msg.everyone');
      const dc = b.dc !== undefined ? ` ${t('msg.dc', { n: b.dc })}` : b.difficulty !== undefined ? ` ${t('msg.difficulty', { n: b.difficulty })}` : '';
      return { ...base, icon: 'casino', text: `${t('msg.rollAsked', { name: checkName(b.check, names) })}${dc} → ${whom}`, detail: b.text };
    }
    case 'roll.result': {
      const r = b.roll || {};
      const dice = (r.results || []).join(', ');
      const seat = resultSeat(e);
      const out = outcomeKey(b.outcome);
      return { ...base, ...(seat ? { who: names.seat(seat) } : {}), ...(out ? { mark: out } : {}), icon: 'casino', text: `${checkName(b.check, names)}: ${b.total ?? r.value ?? ''}${b.outcome && (b.dc !== undefined || r.read !== 'sum') ? ` (${b.outcome})` : ''}`, detail: `${r.dice || ''} [${dice}]${r.complications ? ` ⚠ ${r.complications}` : ''}${b.text ? ` ${b.text}` : ''}` };
    }
    case 'handout.send':
      return { ...base, icon: b.sealed ? 'lock' : 'description', text: t('msg.handout', { name: b.title }) + (b.sealed ? ` ${t('msg.sealedFor', { name: seatsOf(e).map((s) => names.seat(s)).map((n) => (n === t('msg.you') ? t('msg.youLower') : n)).join(', ') || t('msg.theMasterLower') })}` : ''), detail: b.public?.text };
    case 'handout.reveal':
      return { ...base, icon: 'lock_open', text: t('msg.revealed') };
    case 'chat.message':
      return { ...base, icon: e.body.re ? 'report' : 'chat', text: b.text };
    case 'accept': {
      const p = byId?.get(b.ref);
      return { ...base, icon: 'check_circle', text: (p?.from?.seat ? t('msg.acceptedOf', { name: names.seat(p.from.seat) }) : t('msg.accepted')) + (p ? `: ${stripAsks(describe(p, names)?.text || '')}` : '') };
    }
    case 'reject': {
      const p = byId?.get(b.ref);
      const text = b.code === 'withdrawn' ? t('msg.withdrew') : p?.from?.seat ? t('msg.refusedOf', { name: names.seat(p.from.seat) }) : t('msg.refused');
      return { ...base, icon: 'cancel', text, detail: b.why };
    }
    case 'party.sync':
      return { ...base, icon: 'groups', text: t('msg.atTable', { names: (b.seats || []).map((s: any) => s.character?.name || s.user).join(', ') || t('msg.nobodyYet') }) };
    case 'character.patch':
      return { ...base, icon: 'edit', text: t('msg.sheetUpdated') + to(b.character), detail: b.reason };
    case 'time.advance':
      return { ...base, icon: 'schedule', text: t('msg.timePasses', { what: (b.by || []).map((x: any) => `${x.n} ${x.unit}`).join(', ') }), detail: b.reason };
    case 'session.start': return { ...base, icon: 'play_arrow', text: t('msg.sessionStart', { n: b.number }) };
    case 'session.end': return { ...base, icon: 'stop', text: t('msg.sessionEnd', { n: b.number }), detail: b.summary };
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

/** Readable labels of the states (the chips in the grid and the timeline), in the current language. */
export function stateLabel(s: State): string {
  return t(`state.${s}`);
}

/** The label of every state, read at use (follows the language). */
export const STATE_LABEL: Record<State, string> = new Proxy({} as Record<State, string>, { get: (_, s: string) => t(`state.${s}`) });

/** A request's text without its "asks: " prefix (in any language). */
export function stripAsks(text: string): string {
  const prefix = t('msg.asks', { what: '' });
  return text.startsWith(prefix) ? text.slice(prefix.length) : text;
}

/** Whether an entry asks something of a seat (and so has a per-seat state). */
export function forSeat(e: any, seat: string): boolean {
  if (!e || e.redacted || e.from?.role !== 'master') return false;
  if (!['event.raise', 'resource.transfer', 'roll.request', 'handout.send', 'chat.message', 'accept', 'reject'].includes(e.type)) return false;
  const to: string[] = e.to || [];
  if (e.type === 'roll.request') return !e.body.seats || e.body.seats.includes(seat);
  return to.includes(`seat:${seat}`) || to.includes('table') || to.includes('*');
}
