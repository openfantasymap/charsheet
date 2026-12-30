/**
 * One party's live table on a Lilienstern server (Tabula): the party log, folded and kept in
 * order, its live room, and what the timeline needs (receipts and decisions by entry). The
 * master's view and the player's sheet each hold one while they are open.
 */
import { Subject } from 'rxjs';
import { LiliensternTable } from './tabula/index.js';
import { receiptKey } from './messages';

export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'error' | 'closed';

/**
 * A word in the live room (not the log): "this character's sheet changed outside the table, read it
 * again" (a sheet synced from D&D Beyond). Only a hint: the master's view reads the sheet from AOTM.
 */
export const SHEET_HINT = 'aotm-sheet';

export interface LiveOptions {
  url: string;
  pid: string;
  token: () => Promise<string> | string;
  user: string;
  model: any;
  keys: any;
  peerToken: string;
}

export class LiveTable {
  table!: LiliensternTable;
  readonly entries: any[] = [];
  readonly byId = new Map<string, any>();
  /** entry id → (seat:<s> | master) → seen | applied | refused | disputed (a master's receipt naming a character counts for its seat) */
  readonly receipts = new Map<string, Map<string, string>>();
  /** proposal id → its accept or reject */
  readonly decisions = new Map<string, any>();
  readonly changed = new Subject<any>();
  readonly statusChanged = new Subject<LiveStatus>();
  /** A character whose sheet changed outside the table (its id), from the live room's SHEET_HINT. */
  readonly sheetHint = new Subject<string>();
  status: LiveStatus = 'connecting';
  /** Who is in the live room now: peer id → name, connected. */
  private readonly peers = new Map<number, { name: string; on: boolean }>();
  error = '';

  constructor(readonly o: LiveOptions) {}

  get st(): any { return this.table?.st; }
  get role(): string { return this.table?.role; }
  get seat(): string | undefined { return this.table?.seat; }
  get user(): string { return this.o.user; }
  get seats(): any[] { return this.st?.seats || []; }

  private setStatus(s: LiveStatus, error = '') {
    this.status = s;
    this.error = error;
    this.statusChanged.next(s);
  }

  /** Reads the party, folds its whole log (catching up) and joins its room. */
  async connect(): Promise<this> {
    this.setStatus('connecting');
    try {
      this.table = new LiliensternTable({
        url: this.o.url, token: this.o.token, pid: this.o.pid, model: this.o.model,
        keys: this.o.keys, peerToken: this.o.peerToken, name: this.o.user,
        onLog: (e: any) => console.warn('tabula', e),
      });
      this.table.onEntry((e: any) => this.take(e));
      await this.table.connect();
      const rt = this.table.rt;
      rt?.on('lost', () => this.setStatus('reconnecting'));
      rt?.on('back', () => this.setStatus('live'));
      for (const [id, peer] of rt?.peers || []) this.peers.set(id, { name: peer.name, on: peer.on !== false });
      rt?.on('presence', (p: any) => { this.peers.set(p.id, { name: p.name, on: p.on !== false }); this.changed.next(null); });
      rt?.on('event', (e: any) => {
        if (e.type === SHEET_HINT) { if (typeof e.data?.character === 'string') this.sheetHint.next(e.data.character); return; }
        if (e.type === 'join') this.peers.set(e.from, { name: e.data?.name, on: true });
        else if (e.type === 'leave') this.peers.delete(e.from);
        else return;
        this.changed.next(null);
      });
      await this.publishKeys();
      this.setStatus('live');
    } catch (e: any) {
      this.setStatus('error', e?.body?.why || e?.message || String(e));
      throw e;
    }
    return this;
  }

  /** This device's keys in the log, so that sealed handouts can be opened here. */
  private async publishKeys() {
    const keys = this.o.keys;
    if (!keys) return;
    const mine = this.st.keys?.[this.o.user] || [];
    if (!mine.some((k: any) => k.kid === keys.kid)) await this.table.send('key.publish', { keys: [keys.public] }, { to: ['*'] });
  }

  private take(e: any) {
    if (this.byId.has(e.id)) return;
    this.entries.push(e);
    this.byId.set(e.id, e);
    if (e.type === 'receipt') {
      // A master's receipt naming a character is that seat's (a VTT holds the sheet, SPEC §6).
      const by = receiptKey(e, this.seats);
      for (const ref of e.body.refs || []) {
        const m = this.receipts.get(ref) || new Map<string, string>();
        // "disputed" stays: a later "applied" of the same entry does not hide it.
        if (m.get(by) !== 'disputed') m.set(by, e.body.state);
        this.receipts.set(ref, m);
      }
    }
    if (e.type === 'accept' || e.type === 'reject') this.decisions.set(e.body.ref, e);
    this.changed.next(e);
  }

  /** Tells the room that a character's sheet changed outside the table (SHEET_HINT). */
  hintSheet(character: string) {
    try { this.table?.rt?.send(SHEET_HINT, { character }); } catch { /* not in the room: the next reload reads it */ }
  }

  send(type: string, body: any, opts: any = {}): Promise<any> { return this.table.send(type, body, opts); }
  propose(type: string, body: any, opts: any = {}): Promise<any> { return this.table.propose(type, body, opts); }
  accept(ref: string): Promise<any> { return this.table.accept(ref); }
  reject(ref: string, why = ''): Promise<any> { return this.table.reject(ref, 'denied', why); }
  sendSealed(title: string, content: any, seats: string[], opts: { causes?: string[] } = {}): Promise<any> { return this.table.client.sendSealed(title, content, seats, opts); }
  open(entry: any): Promise<any> { return this.table.open(entry); }
  catchUp(): Promise<any> { return this.table.sync(); }

  /** Whether a user is in the room now (their sheet or the master's view is open). */
  online(user: string): boolean {
    for (const p of this.peers.values()) if (p.name === user && p.on) return true;
    return false;
  }

  /** Proposals still waiting for the master. */
  get pending(): any[] {
    return Object.values(this.st?.proposals || {}).map((p: any) => p.entry);
  }

  close() {
    this.setStatus('closed');
    try { this.table?.close(); } catch { /* gone */ }
  }
}
