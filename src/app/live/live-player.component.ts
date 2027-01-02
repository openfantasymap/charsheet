import { Component, EventEmitter, Input, NgZone, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, Subscription } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { lang, t } from '../i18n/i18n';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { CharacterService } from '../character.service';
import { LiveService, TableLinkInfo } from './live.service';
import { LiveTable } from './live-table';
import { RAISES_DICE, rollSlot, Slot, SlotBook, TRIPOD_DICE, YZE_DICE } from './slots';
import { nudgesPathOf } from '../essential';
import { applyEntries, effectsOn, newerStored, pendingFor } from './holder';
import { describe, forSeat, Line, Names, resultSeat, State, stateFor, stripAsks } from './messages';
import { listenOffer } from './scribe';
import { ScribeListenComponent } from './scribe-listen.component';
import { TavernNotebookComponent } from './tavern-notebook.component';
import { isCredits, isTavernEntry, tavernMarks } from './tavern';
import { documentsFor, Doc, viewOf } from '../handouts/handouts';
import { HandoutMediaComponent } from '../handouts/handout-media.component';
import { DocumentsFolderComponent, seenDocs } from '../handouts/documents-folder.component';
import { MatDialog } from '@angular/material/dialog';
import { liveOutcome, pickFor, words } from '../roll-2d20';
import { open2d20 } from '../rollable/roll-2d20.dialog';
import { teamOf } from '../team/team';
import { NO_TURN, TurnView, turnFromLog } from './initiative';
import './turn-strings';
import { TeamApiService } from '../team/team-api.service';
import { DiceTowerService } from '../dice-tower.service';

interface Card extends Line {
  kind: 'change' | 'roll' | 'handout' | 'chat' | 'decision' | 'request' | 'result';
  state?: State;
  fresh?: boolean;
  slot?: Slot;
  dc?: number;
  answered?: any;
  /** A roll request's own label (a roll with the party's ship has no slot on this sheet). */
  checkLabel?: string;
  sealed?: boolean;
  opened?: string;
  /** A handout's pictures and recordings: references (http(s), or a table's own file: handouts.ts). */
  media?: string[];
  why?: string;
}

/**
 * The player's side of a live table, on their sheet: the master's changes are applied at once
 * (and saved), each shown as a card ("The master: Stress +2 (the explosion)") with a "That's
 * wrong" reply; roll requests with a button to roll; handouts (sealed ones opened here); a
 * small history; a request form; and changes the player makes to slots the master controls
 * become requests instead of edits.
 */
import { StateIconComponent } from '../state-icons/state-icon.component';
@Component({
  selector: 'app-live-player',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, MatSnackBarModule, TranslatePipe, LocalDatePipe, ScribeListenComponent, TavernNotebookComponent, StateIconComponent, HandoutMediaComponent, DocumentsFolderComponent],
  templateUrl: './live-player.component.html',
  // whose turn it is (a combat at the table): the strip's own styles
  styles: [`
    .live-turn { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 8px 0; padding: 8px 12px; border-radius: 12px;
      border: 1px solid var(--live-line); background: var(--paper-raised); font-size: 15px; }
    .live-turn mat-icon { color: var(--live-accent); }
    .live-turn.mine { border: 2px solid var(--live-accent); background: var(--gold-wash); font-size: 17px; animation: live-turn-pulse 1.6s ease-in-out 3; }
    .live-turn.mine b.live-turn-you { font-size: 18px; }
    .live-turn details { flex-basis: 100%; font-size: 14px; }
    .live-turn summary { cursor: pointer; color: var(--live-accent); font-weight: 600; min-height: 32px; display: inline-flex; align-items: center; }
    .live-turn ol { margin: 4px 0 0; }
    .live-turn li.now { font-weight: 700; background: var(--gold-wash); border-radius: 6px; }
    .live-turn ol { list-style-position: inside; padding-left: 0; }
    .live-turn li { padding: 2px 6px; }
    .live-turn .live-turn-at { font-size: 18px; width: 18px; height: 18px; vertical-align: middle; margin-right: 2px; }
    .live-turn summary mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .live-turn details[open] summary mat-icon { transform: rotate(180deg); }
    .live-turn li .live-turn-n { color: var(--live-muted); margin-left: 6px; }
    @keyframes live-turn-pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(194,154,46,0); } 50% { box-shadow: 0 0 0 6px rgba(194,154,46,.35); } }
    @media (prefers-reduced-motion: reduce) { .live-turn.mine { animation: none; } }
  `],
})
export class LivePlayerComponent implements OnDestroy {
  @Input() partyId = '';
  @Input() charId = '';
  @Input() link!: TableLinkInfo;
  /** The sheet changed under the widgets: render it again. */
  @Output() rerender = new EventEmitter<void>();

  book?: SlotBook;
  live?: LiveTable;
  seat = '';
  status = t('live.joining');
  /** The live table could not be reached: retrying on its own, and a Retry button. */
  offline = false;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private game = '';
  cards: Card[] = [];
  history: Card[] = [];
  /** A combat at the table: the round, whose turn, the order (what the master sends the table). */
  turn: TurnView = NO_TURN;
  private wasMyTurn = false;
  showHistory = false;
  /** The Documents folder: every handout received here (handouts/documents-folder.component). */
  showDocs = false;
  docs: Doc[] = [];
  get freshDocs(): number { return this.docs.filter((d) => d.fresh).length; }
  showAsk = false;
  showChat = false;
  disputing = '';
  disputeText = '';
  askSlot = '';
  askAmount = -1;
  askWhy = '';
  chatText = '';
  chatToMaster = true;
  busy = false;

  private subs: Subscription[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private working = false;
  private again = false;
  private dismissed = new Set<string>();
  private opened = new Map<string, string>();
  /** The sealed handouts this device opened: entry id → their content ({text, media?, refs?}). */
  private openedContent = new Map<string, any>();
  private shownAt = Date.now();

  constructor(
    private char: CharacterService,
    private liveSvc: LiveService,
    private sb: MatSnackBar,
    private zone: NgZone,
    private dialog: MatDialog,
    private team: TeamApiService,
    private dt: DiceTowerService,
  ) {}

  private get dismissKey() { return `aotm:live-dismissed:${this.partyId}:${this.charId}`; }

  async start(game: string) {
    this.game = game;
    clearTimeout(this.retryTimer);
    this.offline = false;
    this.status = t('live.joining');
    try {
      const saved = JSON.parse(localStorage.getItem(this.dismissKey) || '[]');
      if (Array.isArray(saved)) this.dismissed = new Set(saved.slice(-500));
    } catch { /* none kept */ }
    try {
      this.book = await this.liveSvc.book(game, [this.char.getData()]);
      const sheet = this.char.getData();
      const seat = await this.liveSvc.sit(this.link, this.charId, { format: this.book.formatIdOf(sheet), name: sheet?.name || '' });
      if (!seat) { this.status = t('live.noSeat'); return; }
      this.live = await this.liveSvc.open(this.link, this.book.model);
      this.seat = this.live.seats.find((s: any) => s.character?.id === this.charId)?.seat || seat;
      this.char.guard = (field, value, old) => this.onEdit(field, value, old);
      this.subs.push(this.live.changed.subscribe(() => this.zone.run(() => this.schedule())));
      this.subs.push(this.live.statusChanged.subscribe((s) => this.zone.run(() => (this.status = this.statusText(s)))));
      this.status = this.statusText(this.live.status);
      this.askSlot = this.askable[0]?.id || '';
      await this.process();
    } catch (e: any) {
      if (e?.status === undefined) {
        // The server is not there (offline, restarting): say so plainly and try again.
        this.offline = true;
        this.status = t('live.offline');
        this.retryTimer = setTimeout(() => this.retry(), 15000);
      } else this.status = t('live.couldNotJoin', { why: e?.body?.why || e?.message || String(e) });
    }
  }

  /** The sheet's tracks or stats changed (the essential sheet): its generic slots, read again. */
  async rebook() {
    if (!this.game || !this.book) return;
    this.book = await this.liveSvc.book(this.game, [this.char.getData()]);
    if (this.live) this.buildCards();
  }

  /** Tries the live table again (the Retry button, or every 15 s while offline). */
  retry() {
    if (this.live && this.live.status !== 'error') return;
    this.subs.forEach((x) => x.unsubscribe());
    this.subs = [];
    this.live?.close();
    this.live = undefined;
    this.start(this.game);
  }

  private statusText(s: string): string {
    return s === 'live' ? t('glossary.liveTable') : s === 'reconnecting' ? t('live.reconnecting') : s === 'error' ? t('live.errorStatus', { why: this.live?.error || '' }) : t('live.statusOther', { status: s });
  }

  readonly names: Names = {
    seat: (seat: string) => {
      const s = this.live?.seats.find((x: any) => x.seat === seat);
      return seat === this.seat ? t('msg.you') : s?.character?.name || s?.user || seat;
    },
    character: (cid: string) => (cid === this.charId ? t('msg.youLower') : this.live?.seats.find((x: any) => x.character?.id === cid)?.character?.name || cid),
    slot: (id: string) => this.book?.slot(id)?.label || id,
    get master() { return t('msg.theMaster'); },
  };

  private schedule(ms = 120) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.process(), ms);
  }

  /** Applies what the table decided about this character, saves it, and answers with receipts. */
  private async process() {
    if (this.working) { this.again = true; return; }
    const live = this.live; const book = this.book;
    if (!live || !book) return;
    this.working = true;
    try {
      // another holder of this character (a second device, the Roll20 extension) may have applied
      // these entries and saved the sheet already: take the stored sheet rather than apply them twice
      if (pendingFor(this.char.getData(), this.charId, live.o.pid, live.entries, live.byId)) {
        const stored = await firstValueFrom(this.char.peekCharacter(this.charId)).catch(() => null);
        const newer = newerStored(this.char.getData(), stored, live.o.pid);
        if (newer) {
          if (!this.char.adoptStored(newer)) { this.again = false; this.schedule(1500); return; }
          this.rerender.emit();
        }
      }
      const r = applyEntries(book, this.char.getData(), this.charId, live.o.pid, live.entries, live.byId);
      if (r.changed) {
        await this.char.replace(r.sheet);
        this.rerender.emit();
      }
      for (const x of r.refused) this.opened.set(`why:${x.id}`, x.why);
      await this.answer(r.applied, r.refused);
      this.buildCards();
    } catch (e: any) {
      console.warn('live table', e);
    } finally {
      this.working = false;
      if (this.again) { this.again = false; this.schedule(); }
    }
  }

  /** Whether an entry concerns this seat's character (for its state and its card). */
  private concerns(e: any): boolean {
    const b = e.body || {};
    if (e.type === 'event.raise') return b.target?.character === this.charId;
    if (e.type === 'resource.transfer') return b.to?.character === this.charId || b.from?.character === this.charId;
    if (e.type === 'accept' || e.type === 'reject') return this.live?.byId.get(b.ref)?.from?.seat === this.seat;
    return true;
  }

  private mine(e: any): boolean { return !!this.seat && forSeat(e, this.seat) && this.concerns(e) && !this.tavern(e); }

  /** A tavern's notes and table lines (and decisions on tavern requests) are the tavern notebook's, not cards. */
  private tavern(e: any): boolean {
    const live = this.live;
    if (!live) return false;
    if (this.marksAt !== live.entries.length) { this.marks = tavernMarks(live.entries); this.marksAt = live.entries.length; }
    const own = (x: any) => !!x && (x.type === 'holding.order' ? !!x.body?.order && x.mode === 'propose' && this.isTavernHolding(x) : isTavernEntry(x, this.marks) && !isCredits(x, this.marks));
    return own(e) || ((e.type === 'accept' || e.type === 'reject') && own(live.byId.get(e.body?.ref)));
  }
  private marks = new Set<string>();
  private marksAt = -1;
  /** A holding order to a holding this reader knows only from tavern notes (a player cannot see the attach). */
  private isTavernHolding(e: any): boolean {
    return (this.live?.entries || []).some((x: any) => x.type === 'handout.send' && x.body?.sealed && this.marks.has(x.causes?.[0]) && (x.to || []).includes(`seat:${this.seat}`)) && e.from?.seat === this.seat;
  }

  /** One receipt per state, for every entry addressed here that has none from this seat yet. */
  private async answer(applied: string[], refused: { id: string; why: string }[]) {
    const live = this.live!;
    const by = `seat:${this.seat}`;
    const has = (id: string) => !!live.receipts.get(id)?.get(by);
    const app = applied.filter((id) => !has(id));
    const ref = refused.filter((x) => !has(x.id));
    const seen = live.entries.filter((e) => this.mine(e) && !has(e.id) && !applied.includes(e.id) && !refused.some((x) => x.id === e.id) && effectsOn(e, this.charId, live.byId).length === 0).map((e) => e.id);
    const to = ['master', by];
    const base = { character: this.charId };
    try {
      if (app.length) await live.send('receipt', { refs: app.slice(0, 64), state: 'applied', ...base, sheet: { seq: this.char.getData()?._tabula?.[live.o.pid]?.seq ?? 0 } }, { to });
      for (const x of ref.slice(0, 16)) await live.send('receipt', { refs: [x.id], state: 'refused', ...base, why: x.why }, { to });
      if (seen.length) await live.send('receipt', { refs: seen.slice(-64), state: 'seen', ...base }, { to });
    } catch (e) {
      console.warn('receipts', e);
    }
  }

  private buildCards() {
    const live = this.live!;
    const lines: Card[] = [];
    for (const e of live.entries) {
      if (this.tavern(e)) continue;
      const mineFromMaster = this.mine(e);
      const myOwn = e.from?.seat === this.seat && (e.mode === 'propose' || e.type === 'roll.result' || e.type === 'chat.message');
      const chatToMe = e.type === 'chat.message' && e.from?.seat !== this.seat && ((e.to || []).includes('table') || (e.to || []).includes(`seat:${this.seat}`));
      if (!mineFromMaster && !myOwn && !chatToMe) continue;
      const l = describe(e, this.names, live.byId);
      if (!l) continue;
      const c: Card = { ...l, kind: 'chat' };
      if (e.type === 'event.raise' || e.type === 'resource.transfer') {
        if (e.mode === 'propose') {
          c.kind = 'request';
          c.text = t('live.youAsked', { what: stripAsks(l.text) });
          c.state = stateFor(e, this.seat, live.receipts, live.decisions);
        } else {
          c.kind = 'change';
          c.state = (live.receipts.get(e.id)?.get(`seat:${this.seat}`) as State) || 'sent';
          c.text = l.text.endsWith(` → ${t('msg.youLower')}`) ? l.text.slice(0, -(` → ${t('msg.youLower')}`).length) : l.text;
          c.why = this.opened.get(`why:${e.id}`);
        }
      } else if (e.type === 'roll.request') {
        c.kind = 'roll';
        c.slot = this.book?.slot(e.body.check?.slot);
        c.checkLabel = e.body.check?.label;
        c.dc = e.body.dc;
        // the latest answer (a pushed Year Zero roll replaces the first, as in the table's state)
        c.answered = live.entries.filter((x) => x.type === 'roll.result' && x.body.request === e.id && resultSeat(x) === this.seat)
          .reduce((a: any, x: any) => (!a || (x.seq ?? 0) >= (a.seq ?? 0) ? x : a), undefined);
        c.text = t('msg.roll', { name: c.slot?.label || e.body.check?.label || '' }) + (e.body.dc !== undefined ? ` (${t('msg.dc', { n: e.body.dc })})` : '');
      } else if (e.type === 'roll.result') {
        if (e.body.request) continue; // shown on its request's card
        c.kind = 'result';
      } else if (e.type === 'handout.send') {
        c.kind = 'handout';
        c.sealed = !!e.body.sealed;
        const v = viewOf(e, this.openedContent.get(e.id));
        c.opened = v ? v.text : this.opened.get(e.id);
        // pictures and recordings: http(s) addresses, or the table's own files (asked of AOTM's API, for who was given them)
        c.media = v?.media || [];
        if (c.sealed && !this.opened.has(e.id)) this.openSealed(e);
      } else if (e.type === 'accept' || e.type === 'reject') {
        c.kind = 'decision';
        c.text = t(e.type === 'accept' ? 'live.masterAccepted' : 'live.masterRefused', { what: stripAsks(describe(live.byId.get(e.body.ref), this.names)?.text || '') });
      }
      if (l.who === this.names.master && c.kind === 'change') {
        const give = t('msg.give', { what: '' }); const take = t('msg.take', { what: '' });
        c.text = e.type === 'resource.transfer'
          ? (c.text.startsWith(give) ? t('live.masterGives', { what: c.text.slice(give.length) }) : c.text.startsWith(take) ? t('live.masterTakes', { what: c.text.slice(take.length) }) : c.text)
          : t('live.masterSays', { what: c.text });
      }
      c.fresh = Date.parse(e.auth?.at || e.at?.real || '') > this.shownAt - 60_000;
      lines.push(c);
    }
    this.history = lines.slice().reverse();
    this.buildDocs();
    this.readTurn();
    this.cards = this.history.filter((c) => !this.dismissed.has(c.id) && !(c.kind === 'request' && c.state !== 'waiting')).slice(0, 4);
  }

  /** Whether it is this character's turn now. */
  get myTurn(): boolean { return this.turn.on && !!this.charId && this.turn.turn === `pc:${this.charId}`; }
  get turnName(): string { return this.turn.order.find((o) => o.k === this.turn.turn)?.name || ''; }

  private readTurn() {
    this.turn = this.live ? turnFromLog(this.live.entries) : NO_TURN;
    const mine = this.myTurn;
    // their turn comes: said once (the strip stays marked while it lasts)
    if (mine && !this.wasMyTurn) this.sb.open(t('turn.yoursNow'), t('action.ok'), { duration: 6000 });
    this.wasMyTurn = mine;
  }

  /** The Documents folder's list (the sealed ones for this seat opened here, as the cards do). */
  buildDocs() {
    const live = this.live;
    if (!live || !this.seat) return;
    this.docs = documentsFor(live.entries, this.seat, this.openedContent, seenDocs(this.partyId, this.charId), (e) => this.tavern(e));
    for (const d of this.docs) if (d.sealed && !this.opened.has(d.id)) { const e = live.byId.get(d.id); if (e) this.openSealed(e); }
  }

  private async openSealed(e: any) {
    this.opened.set(e.id, '…');
    try {
      // openHandout gives { content, salt } (the salt is for a later reveal).
      const r = await this.live!.open(e);
      const content = r?.content ?? r;
      if (content !== null && content !== undefined) this.openedContent.set(e.id, content);
      this.opened.set(e.id, typeof content?.text === 'string' ? content.text : content ? JSON.stringify(content) : t('live.notSealedHere'));
    } catch {
      this.opened.set(e.id, t('live.cantOpen'));
    }
    this.zone.run(() => this.buildCards());
  }

  dismiss(c: Card) {
    this.dismissed.add(c.id);
    try { localStorage.setItem(this.dismissKey, JSON.stringify([...this.dismissed].slice(-500))); } catch { /* fine */ }
    this.buildCards();
  }

  /** "That's wrong": a dispute receipt on the entry and a message to the master about it. */
  async dispute(c: Card) {
    const text = this.disputeText.trim() || t('live.thatIsWrong');
    this.busy = true;
    try {
      const to = ['master', `seat:${this.seat}`];
      await this.live!.send('receipt', { refs: [c.id], state: 'disputed', character: this.charId, why: text.slice(0, 4000) }, { to });
      await this.live!.send('chat.message', { text: t('live.disputeMsg', { what: c.text, text }).slice(0, 2000), re: c.id }, { to });
      this.sb.open(t('live.sentToMaster'), t('action.ok'), { duration: 3000 });
      this.disputing = '';
      this.disputeText = '';
    } catch (e: any) {
      this.sb.open(t('live.notSent', { why: e?.body?.why || e?.message || '' }), t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = false;
    }
  }

  /** Rolls a requested roll with this sheet's number and tells the table. */
  async roll(c: Card) {
    const e = this.live?.byId.get(c.id);
    if (!e || !this.book) return;
    // A roll with one of the party's team sheets (its starship): the sheet's own roll, in the same dialog.
    const team = teamOf(e.body.check);
    if (team) {
      const title = e.body.check?.label || t('master.aRoll');
      import('../team/team-roll').then(({ openTeamRoll }) => openTeamRoll(this.dialog, this.team, team, {
        title, difficulty: e.body.difficulty, character: this.charId, onRolled: (x, info) => { void this.sendRoll(e, x, [info?.what, info?.line].filter(Boolean).join(' · ')); },
      })).catch((x: any) => this.sb.open(t('team.cantRead', { name: title, why: x?.error?.detail || x?.message || '' }), t('action.ok'), { duration: 6000 }));
      return;
    }
    const sheet = this.char.getData();
    const slot = c.slot;
    // A 2d20 game with the pick dialog: the player picks the second rating, the dice, the complication range.
    const pick = /^2d20<=$/.test(slot?.dice || '') ? pickFor(this.book.table.roll as any, sheet, t('r2d.first'), t('r2d.second')) : undefined;
    if (pick && slot) {
      const fields = [...Object.values(slot.at || {}), ...Object.values(slot.plus || {})].filter((x): x is string => typeof x === 'string');
      const opts = this.book.rollOptionsFor(sheet, slot);
      open2d20(this.dialog, {
        pick, extra: this.book.table.roll?.['extra'], fields, send: true, title: e.body.check?.label || slot.label,
        get: (p) => this.char.getField(p), difficulty: e.body.dc ?? pick.difficulty ?? 1, complicationAt: opts.complicationAt, diceSet: this.char.getDice(),
        onRolled: (x) => { void this.sendRoll(e, liveOutcome(x.result)); },
      });
      return;
    }
    const n = slot ? this.book.rollNumber(sheet, slot) : 0;
    // 7th Sea: the Raises dialog (its own chunk), the Trait or Skill asked for picked, the player's bonus dice; a die rolled again is sent again
    if (slot?.dice === RAISES_DICE) {
      const key = slot.id.replace(/^roll\./, '');
      const title = e.body.check?.label || slot.label;
      import('../seventh/s7-raises.dialog').then(({ openS7Roll }) => openS7Roll(this.dialog, {
        mode: key === 'villainy' ? 'villain' : 'hero', trait: key, skill: key, title, send: true,
        get: (p) => this.char.getField(p), set: (p, v) => this.char.setField(p, v), diceSet: this.char.getDice(),
        onRolled: (x) => { void this.sendRoll(e, { dice: x.dice, results: x.faces, value: x.raises, total: x.raises, read: 'raises', outcome: t('s7r.outcome', { n: x.raises }) }, `${x.what}: ${x.sets || '—'}`); },
      }));
      return;
    }
    // TRIPOD (Gran Meccanismo): the Challenge dialog (its own chunk), the slot's Attribute picked, the DC as the opposition's dice
    if (slot?.dice === TRIPOD_DICE) {
      const title = e.body.check?.label || slot.label;
      const rule = (this.book.table.roll || {}) as any;
      const field = String(slot.at?.['aotm'] || '');
      Promise.all([import('../rollable/roll-tripod.dialog'), import('../roll-tripod')]).then(([{ openTripod }, tp]) => {
        const get = (p: string) => this.char.getField(p);
        const ch = rule.at ? tp.tripodChoices(get, rule, field, (k) => t('trp.attr.' + k))
          // an essential sheet: its number stats are the pools
          : { attributes: [{ key: slot.id, label: slot.label, dice: Math.max(0, n) }], traits: [], attribute: slot.id, trait: undefined };
        openTripod(this.dialog, {
          ...ch, title, send: true, opposition: typeof e.body.dc === 'number' ? e.body.dc : undefined,
          nudgesAt: rule.nudgesAt || (sheet?.sheet === 'essential' ? nudgesPathOf(sheet) : undefined),
          get, set: (p, v) => this.char.setField(p, v), diceSet: this.char.getDice(),
          onRolled: (x) => {
            const w = x.result.winner;
            void this.sendRoll(e, { dice: x.notation, results: x.faces, value: x.result.successes, total: x.result.successes, read: 'successes',
              ...(x.result.opposition !== undefined ? { target: x.result.opposition } : {}),
              outcome: w === 'player' ? 'success' : w === 'opposition' ? 'failure' : w === 'tie' ? 'tie' : 'rolled' }, x.line);
          },
        });
      });
      return;
    }
    // Year Zero dice (an essential sheet's `pool:d6>=6`): the pool dialog, to add dice and to push
    if (slot?.dice === YZE_DICE) {
      const title = e.body.check?.label || slot.label;
      const push = this.book.table.roll?.['push'] || true;
      const rule = { mode: 'pool' as const, threshold: 6, push };
      Promise.all([import('../team/team-pool.dialog'), import('../team/team-pool')]).then(([{ openTeamPool }, tp]) => {
        // Vaesen: the roll's Condition track (its attribute's), a die less for each marked one; a push marks the next
        const get = (p: string) => this.char.getField(p);
        const pr = tp.pushOf(rule);
        const track = tp.trackOf(pr, [slot.at?.['aotm'], slot.plus?.['aotm']].filter((x): x is string => typeof x === 'string'));
        const penalty = tp.conditionPenalty(pr, track, get);
        const trackWords = words(pr?.tracks?.[track]?.label, lang());
        openTeamPool(this.dialog, {
          title, rule, options: [{ key: slot.id, label: slot.label, dice: Math.max(0, n - penalty), ...(penalty ? { parts: `${n} − ${penalty}` } : {}) }],
          ...(penalty ? { note: t('yze.penalty', { n: penalty, track: trackWords }) } : {}),
          condition: {
            track,
            mark: () => {
              const m = tp.nextCondition(pr, track, get);
              if (!m || !this.char.setField(m.at, true)) return null;
              return { label: words(m.label, lang()) || m.at.split('.').pop() || '', broken: !!m.broken };
            },
          },
          onRolled: (x, p) => { void this.sendRoll(e, x, p.line); },
        });
      });
      return;
    }
    await this.sendRoll(e, rollSlot(n, slot?.dice, e.body.dc, undefined, this.book.rollOptionsFor(sheet, slot)));
  }

  /** Tells the table a requested roll's result. */
  private async sendRoll(e: any, r: { dice: string; results: number[]; value: number; total: number; read: string; target?: number; critical?: boolean; complications?: number; outcome: string }, pushed?: string) {
    const words = [r.complications ? `⚠ ${t('r2d.complications', { n: r.complications })}` : '', pushed || ''].filter(Boolean).join(' · ');
    this.busy = true;
    try {
      await this.live!.send('roll.result', {
        request: e.id, seat: this.seat, character: this.charId,
        check: { slot: e.body.check.slot, ...(e.body.check.label ? { label: e.body.check.label } : {}) },
        roll: { mode: 'declared', dice: r.dice, results: r.results, value: r.value, ...(r.read !== 'raises' ? { read: r.read } : {}), ...(r.target !== undefined ? { target: r.target } : {}), ...(r.critical !== undefined ? { critical: r.critical } : {}) },
        // Tabula's roll has no field for complications (its schema refuses any other key): they go in words
        // (a Year Zero push too: the pushed roll is sent again, with its line, and replaces the first)
        ...(words ? { text: words.slice(0, 2000) } : {}),
        total: r.total, ...(e.body.dc !== undefined ? { dc: e.body.dc } : {}), outcome: r.outcome,
      }, { to: ['table'], causes: [e.id] });
      // the sheet may pass it on to the player's VTT too (ddb/vtt-bar: Beyond20), never to this table again
      this.dt.tableRolled.emit({ title: e.body.check?.label || t('master.aRoll'), roll: r, extra: pushed || '' });
    } catch (x: any) {
      this.sb.open(t('live.notSent', { why: x?.body?.why || x?.message || '' }), t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = false;
    }
  }

  /** The number this sheet adds to a roll, as the button shows it ("+5"). */
  bonusOf(c: Card): string {
    if (!c.slot || !this.book || !/\+$/.test(c.slot.dice || '')) return '';
    const n = this.book.rollNumber(this.char.getData(), c.slot);
    return ` (${n >= 0 ? '+' : ''}${n})`;
  }

  resultOf(c: Card): string {
    const b = c.answered?.body;
    if (!b) return '';
    const v = b.total ?? b.roll?.value;
    // a pool's successes ("1 success"), not a face ("1 — success"); a 2d20 roll keeps its target
    // a roll read in words only (7th Sea's Raises: Tabula has no reading for them): the words
    const head = b.roll && b.roll.read === undefined && b.outcome ? String(b.outcome) : b.roll?.read === 'successes' && b.roll?.target === undefined ? t('team.pool.successes', { n: Number(v) || 0 }).replace(/^\p{Lu}/u, (c) => c.toLowerCase()) : `${v}${b.outcome && (b.dc !== undefined || (b.roll?.read && b.roll.read !== 'sum')) ? ` — ${b.outcome}` : ''}`;
    return `${head} (${b.roll?.dice}: ${(b.roll?.results || []).join(', ')})`;
  }

  // ------------------------------------------------------------------ requests and chat

  /** The slots a player may ask the master to change. */
  get askable(): Slot[] {
    return (this.book?.slots || []).filter((s) => (s.kind === 'counter' || s.kind === 'track' || s.kind === 'flag') && this.book!.canWrite(this.char.getData(), s));
  }

  get askSlotDef(): Slot | undefined { return this.book?.slot(this.askSlot); }

  /** A request to the master: a change to this character, applied if accepted. */
  async ask(effects: any[], why: string) {
    if (!this.live) return;
    await this.live.propose('event.raise', { event: 'request', target: { character: this.charId }, effects, ...(why ? { text: why.slice(0, 4000) } : {}) }, { to: ['master', `seat:${this.seat}`] });
  }

  async sendAsk() {
    const slot = this.askSlotDef;
    if (!slot || !this.book) return;
    const action = slot.kind === 'flag' ? { op: this.askAmount >= 0 ? 'on' : 'off' } : { op: 'adjust', delta: Number(this.askAmount) };
    this.busy = true;
    try {
      await this.ask([this.book.effect(slot, action as any, this.charId)], this.askWhy.trim());
      this.showAsk = false;
      this.askWhy = '';
      this.sb.open(t('live.askSent'), t('action.ok'), { duration: 4000 });
    } catch (e: any) {
      this.sb.open(t('live.notSent', { why: e?.body?.why || e?.message || '' }), t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = false;
    }
  }

  async sendChat() {
    const text = this.chatText.trim();
    if (!text || !this.live) return;
    this.busy = true;
    try {
      await this.live.send('chat.message', { text }, { to: this.chatToMaster ? ['master', `seat:${this.seat}`] : ['table'] });
      this.chatText = '';
      this.showChat = false;
    } catch (e: any) {
      this.sb.open(t('live.notSent', { why: e?.body?.why || e?.message || '' }), t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = false;
    }
  }

  /**
   * An edit on the sheet: a slot the master controls becomes a request (the sheet keeps its
   * value until the master accepts); anything else is the player's own and is saved as usual.
   */
  private onEdit(field: string, value: any, old: any): boolean {
    const book = this.book; const live = this.live;
    if (!book || !live || live.status === 'closed') return true;
    const slot = book.slotForField(this.char.getData(), field);
    if (!slot || slot.control !== 'master') return true;
    let effect: any;
    if (slot.kind === 'flag') effect = book.effect(slot, { op: value ? 'on' : 'off' }, this.charId);
    else if (slot.kind === 'counter' || slot.kind === 'track') {
      const delta = Number(value) - Number(old || 0);
      if (!Number.isFinite(delta) || delta === 0) return false;
      effect = book.effect(slot, { op: 'adjust', delta }, this.charId);
    } else return true;
    this.ask([effect], t('live.changedOnSheet')).then(
      () => this.sb.open(t('live.editBecameRequest', { name: slot.label }), t('action.ok'), { duration: 5000 }),
      (e) => this.sb.open(t('live.notSent', { why: e?.body?.why || e?.message || '' }), t('action.ok'), { duration: 6000 }),
    );
    setTimeout(() => this.rerender.emit(), 0);
    return false;
  }

  /** The numbers of this sheet the table talks about (for sheets whose template cannot show them). */
  get summary(): { id: string; label: string; value: string }[] {
    const b = this.book; const sheet = this.char.getData();
    if (!b || !sheet) return [];
    return b.slots.filter((s) => s.kind === 'counter' || s.kind === 'track' || (s.kind === 'flag' && b.read(sheet, s)) || s.kind === 'list')
      .map((s) => ({ id: s.id, label: s.label, value: s.kind === 'flag' ? t('live.on') : b.display(sheet, s) }))
      .filter((x) => x.value !== '—');
  }

  /** The party's scribe, while a session with a listening socket is live: "Listen for my voice". */
  get scribe(): { listen: string; session: string } | null {
    return this.live ? listenOffer(this.live.st) : null;
  }

  trackCard(_: number, c: Card) { return c.id; }

  ngOnDestroy() {
    clearTimeout(this.timer);
    clearTimeout(this.retryTimer);
    this.subs.forEach((s) => s.unsubscribe());
    if (this.char.guard) this.char.guard = undefined;
    this.live?.close();
  }
}
