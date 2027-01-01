import { Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild, ViewEncapsulation } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IMqttMessage } from 'ngx-mqtt';
import { firstValueFrom, Subscription } from 'rxjs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { PartyService } from '../party.service';
import { CharacterService } from '../character.service';
import { ConnectionService } from '../connection.service';
import { ConfigService } from '../config.service';
import { QrComponent } from './qr/qr.component';
import { LiveService, TableLinkInfo } from '../live/live.service';
import { LiveTable } from '../live/live-table';
import { cryptoDie, rollDiceText, rollSlot, Slot, SlotBook } from '../live/slots';
import { groupOf } from '../live/tabula/index.js';
import { INIT_SLOT, InitState, initBody, initFromLog, initOrder, initResults, isInitEntry, isTurnEntry, nextTurn, NO_COMBAT, setInit, startCombat, tieSlotOf, turnBody, turnFromLog, turnView, withRows } from '../live/initiative';
import { DiceTowerService } from '../dice-tower.service';
import { attackRule, attacksOf, defenceIsEvasion, defenceOf } from '../live/attacks';
import { lang } from '../i18n/i18n';
import { GridCol, GridRow, TableGridComponent } from './table-grid.component';
import type { NpcRow } from '../npcs/npc-roster.component';
import './grid-strings';
import { BarAction, groupSlots, pickSlot, pickWhat, PREFERRED, slotsFor } from '../live/action-bar';
import { describe, forSeat, Line, Names, resultSeat, State, STATE_LABEL, stateFor, stripAsks } from '../live/messages';
import { t } from '../i18n/i18n';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { ScribePanelComponent } from '../live/scribe-panel.component';
import { TavernPanelComponent } from '../live/tavern-panel.component';
import { AdventureLinkComponent } from '../workshop/adventure-link.component';
import { PartyCollectionComponent } from '../workshop/party-collection.component';
import { NpcRosterComponent } from '../npcs/npc-roster.component';
import { isCredits, isTavernEntry, tavernMarks } from '../live/tavern';
import '../honours/strings';
import { MasterSignalsComponent } from '../safety/master-signals.component';
import { TeamPanelComponent } from '../team/team-panel.component';
import { HandoutsPanelComponent } from '../handouts/handouts-panel.component';
import { teamCheck, TeamRow } from '../team/team';
import { isSyncedField } from '../ddb/beyond20';
import '../ddb/ddb-strings';

type Action = BarAction;

interface Seat { cid: string; name: string; player: string; seat: string | null; sheet: any; online: boolean }

/** What each action is called in the action bar, and whether the legacy channel can do it. */
const ACTIONS: { id: Action; label: string; icon: string; legacy: boolean }[] = [
  { id: 'change', label: 'master.act.change', icon: 'tune', legacy: true },
  { id: 'roll', label: 'master.act.roll', icon: 'casino', legacy: true },
  { id: 'give', label: 'master.act.give', icon: 'redeem', legacy: false },
  { id: 'take', label: 'master.act.take', icon: 'remove_shopping_cart', legacy: false },
  { id: 'condition', label: 'master.act.condition', icon: 'healing', legacy: false },
  { id: 'xp', label: 'master.act.xp', icon: 'military_tech', legacy: false },
  { id: 'handout', label: 'master.act.handout', icon: 'description', legacy: false },
  { id: 'message', label: 'master.act.message', icon: 'chat', legacy: true },
];


/**
 * The master's view of a party: who sits at the table and their sheets' slots (stress, coin,
 * hit points...), an action bar to change them, ask rolls, give and take items, send handouts
 * and messages, the players' requests to accept or refuse, and the session's timeline with each
 * message's state per player (sent, seen, applied, refused, disputed).
 *
 * "At the table" is one grid of the characters and the NPCs brought to the table (`<app-table-grid>`:
 * an NPC's row has its tracks with − / +, its conditions, its rolls and its actions; the NPCs' data
 * is the roster's, which keeps their sheets). In the systems that roll initiative, "Roll initiative"
 * asks the players here for it and rolls for every NPC; the grid is then in turn order with the
 * turn and the round, kept in the log (an `event.raise` to the master alone: live/initiative.ts).
 *
 * The page, top to bottom: "At the table" (the grid, with the players' safety signals under it);
 * "Send to the players" (the action bar, the players' requests, the party's own sheets — its
 * starship: `<app-team-panel>` — with "Ask for a roll"); the adventure when one is attached (the
 * workshop link, the collection, the Handouts panel — handouts/handouts-panel.component —, "End the
 * adventure: honours"); then the session's log, the scribe
 * and the tavern. With an adventure attached, its NPCs (`<app-npc-roster>`: copies, the master's
 * alone) are a side panel on the right (from 960 px; under the adventure on narrower screens).
 * Without one there is no side panel: the adventure box (to attach one) and the roster follow the log.
 *
 * On a Tabula table (a party log on a Lilienstern server) everything is kept and signed in; on
 * the legacy MQTT channel only changes, rolls and messages work, and nothing is kept.
 */
/** The master view's tablet and laptop styles (master-styles.scss): their own host, under the style budget. */
import { ReadingToggleComponent } from '../reading/reading-toggle.component';
@Component({ selector: 'app-master-styles', standalone: true, template: '', styleUrls: ['./master-styles.scss'], encapsulation: ViewEncapsulation.None, styles: [':host { display: none; }'] })
export class MasterStyles {}

@Component({
  selector: 'app-party-master',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatToolbarModule, MatIconModule, MatTooltipModule, MatButtonModule, MatDialogModule, MatSnackBarModule, TableGridComponent, MasterStyles, TranslatePipe, LocalDatePipe, ScribePanelComponent, TavernPanelComponent, AdventureLinkComponent, PartyCollectionComponent, NpcRosterComponent, MasterSignalsComponent, TeamPanelComponent, ReadingToggleComponent, HandoutsPanelComponent],
  templateUrl: './party-master.component.html',
  // The page's layout only (the panels keep their global styles, live.scss and styles/_npcs.scss).
  styles: [`
    .mv { display: flex; flex-direction: column; }
    .mv-table app-master-signals { display: block; margin-top: 10px; }
    .mv-combat { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin: 0 0 8px; }
    .mv-combat .live-hint { margin: 0; flex-basis: 100%; }
    .mv-combat .mv-round { font-size: 15px; padding: 6px 14px; border-radius: 16px; background: var(--gold-wash); border: 1px solid var(--live-accent); }
    .mv-send h2 { margin-top: 24px; }
    .mv-adv { margin-top: 12px; }
    /* One column (phones, narrow windows): table and sending first, then the transcript, then the
       adventure and its NPCs, then the log. Without an adventure: the log, the adventure box (to attach
       one) and the NPC roster, then the scribe and the tavern. */
    .mv-rail { display: contents; }
    .mv-a { order: 0; }
    .mv-left { order: 1; }
    .mv-side-on > .mv-adv { order: 2; }
    .mv-side { order: 3; }
    .mv-side-on > .mv-log { order: 4; }
    .mv:not(.mv-side-on) > .mv-log { order: 2; }
    .mv:not(.mv-side-on) > .mv-adv { order: 3; margin-top: 20px; }
    .mv-roster { order: 4; }
    .mv-tools { order: 6; }
    .mv-left { margin-top: 16px; padding: 12px; border: 1px solid var(--live-line); border-radius: 12px; background: var(--live-bg); }
    .mv-left ::ng-deep .scribe-lines { max-height: 50vh; }
    .mv-side { margin-top: 8px; padding-top: 4px; border-top: 2px solid var(--live-line); }
    .mv-side ::ng-deep .npc-section { margin-top: 12px; }
    .mv-side ::ng-deep .npc-list .npc-who { flex: 1 1 100%; }
    /* From 960 px: the side panels in a column on the right (the transcript above the NPCs). */
    @media (min-width: 960px) {
      .live-page:has(.mv-side-on), .live-page:has(.mv-left-on) { max-width: 1560px; }
      .mv-side-on, .mv-left-on { display: grid; grid-template-columns: minmax(0, 1fr) clamp(300px, 26vw, 360px); grid-template-rows: repeat(5, auto) 1fr; column-gap: 24px; }
      .mv-side-on > :is(.mv-a, .mv-adv, .mv-log, .mv-roster, .mv-tools), .mv-left-on > :is(.mv-a, .mv-adv, .mv-log, .mv-roster, .mv-tools) { grid-column: 1; min-width: 0; }
      .mv > .mv-a { grid-row: 1; }
      .mv-side-on > .mv-adv { grid-row: 2; }
      .mv-side-on > .mv-log { grid-row: 3; }
      .mv-side-on > .mv-tools { grid-row: 4; }
      .mv-left-on:not(.mv-side-on) > .mv-log { grid-row: 2; }
      .mv-left-on:not(.mv-side-on) > .mv-adv { grid-row: 3; }
      .mv-left-on:not(.mv-side-on) > .mv-roster { grid-row: 4; }
      .mv-left-on:not(.mv-side-on) > .mv-tools { grid-row: 5; }
      .mv-rail { display: block; grid-column: 2; grid-row: 1 / -1; align-self: start; margin-top: 16px; min-width: 0; }
      /* Sticky only when the whole column fits the window (else it scrolls with the page: nothing out of reach). */
      .mv-rail.mv-stick { position: sticky; top: calc(var(--bar-h, 0px) + 12px); }
      .mv-left { margin: 0 0 16px; }
      .mv-left ::ng-deep .scribe-lines { max-height: 50vh; }
      .mv-side { margin-top: 0; padding: 0; border-top: 0; }
      .mv-side ::ng-deep .npc-section { margin-top: 0; }
      .mv-side ::ng-deep .npc-section > h2 { margin-top: 0; }
    }
    /* From 1280 px with the transcript: three columns, the transcript on the left at the window's height. */
    @media (min-width: 1280px) {
      .live-page:has(.mv-left-on) { max-width: 1880px; }
      .mv-left-on { grid-template-columns: clamp(260px, 20vw, 340px) minmax(0, 1fr); }
      .mv-left-on.mv-side-on { grid-template-columns: clamp(260px, 20vw, 340px) minmax(560px, 1fr) clamp(260px, 20vw, 360px); }
      .mv-left-on > :is(.mv-a, .mv-adv, .mv-log, .mv-roster, .mv-tools) { grid-column: 2; }
      .mv-left-on > .mv-rail { display: contents; }
      .mv-left-on .mv-left {
        grid-column: 1; grid-row: 1 / -1; align-self: start; position: sticky; top: calc(var(--bar-h, 0px) + 12px); margin: 16px 0 0;
        height: var(--mv-left-h, calc(100vh - var(--bar-h, 0px) - 24px)); box-sizing: border-box; display: flex; flex-direction: column;
      }
      .mv-left-on .mv-left ::ng-deep .scribe-transcript { flex: 1 1 auto; }
      .mv-left-on .mv-left ::ng-deep .scribe-lines { max-height: none; flex: 1 1 auto; min-height: 0; }
      .mv-left-on .mv-side { grid-column: 3; grid-row: 1 / -1; align-self: start; margin-top: 16px; }
      .mv-left-on .mv-side.mv-stick { position: sticky; top: calc(var(--bar-h, 0px) + 12px); }
    }
  `],
})
export class PartyMasterComponent implements OnInit, OnDestroy {
  readonly actions = ACTIONS;
  readonly label = STATE_LABEL;
  partyId = '';
  party: any;
  /** The party's adventure on gm-central (the workshop's link). */
  @ViewChild('advLink') advLink?: AdventureLinkComponent;
  /** The NPCs brought to this table (the master's roster). */
  @ViewChild(NpcRosterComponent) npcs?: NpcRosterComponent;
  /** The scribe's panel: its live transcript gets a panel of its own while there is one. */
  @ViewChild(ScribePanelComponent) scribe?: ScribePanelComponent;
  get leftOn(): boolean { return !!this.scribe?.showTranscript; }
  /** The side panels: the NPCs' and the whole right column, each sticky only while it fits the window. */
  @ViewChild('side') set sidePanel(el: ElementRef<HTMLElement> | undefined) { this.watch('side', el?.nativeElement); }
  @ViewChild('rail') set railPanel(el: ElementRef<HTMLElement> | undefined) { this.watch('rail', el?.nativeElement); }
  /** The transcript's panel: as tall as the window lets it be where it is now (the newest line always in view). */
  @ViewChild('leftPanel') set leftPanel(el: ElementRef<HTMLElement> | undefined) {
    this.leftEl = el?.nativeElement;
    if (this.leftEl && !this.fitLeftOn) {
      this.fitLeftOn = true;
      window.addEventListener('scroll', this.onScrollFit, { passive: true });
      window.addEventListener('resize', this.onScrollFit);
    }
    this.onScrollFit();
  }
  private leftEl?: HTMLElement;
  private fitLeftOn = false;
  private fitFrame = 0;
  private onScrollFit = () => {
    if (this.fitFrame) return;
    this.fitFrame = requestAnimationFrame(() => {
      this.fitFrame = 0;
      const el = this.leftEl;
      if (!el) return;
      const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h')) || 0;
      const top = Math.max(el.getBoundingClientRect().top, bar + 12);
      el.style.setProperty('--mv-left-h', `${Math.max(240, Math.floor(window.innerHeight - top - 12))}px`);
    });
  };
  stick = false;
  stickRail = false;

  /** The combat bar: while it is out of view, a small copy follows the master down the page. */
  @ViewChild('combatBar') set combatBarEl(el: ElementRef<HTMLElement> | undefined) {
    this.combatObs?.disconnect();
    if (!el || typeof IntersectionObserver === 'undefined') { this.combatInView = true; return; }
    this.combatObs = new IntersectionObserver(([x]) => this.zone.run(() => (this.combatInView = x.isIntersecting)), { rootMargin: '-60px 0px 0px 0px' });
    this.combatObs.observe(el.nativeElement);
  }
  combatInView = true;
  private combatObs?: IntersectionObserver;

  /** A section of a one-column page (tablets upright): scrolled to, under the app bar and the jump bar. */
  jump(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h')) || 0;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - bar - 64, behavior: 'smooth' });
  }

  /** A sheet opened beside the table (an NPC's): the page in a drawer, the table still here. */
  sheet: { id: string; name: string; url: string; safe: SafeResourceUrl } | null = null;
  openSheet(row: GridRow) {
    const url = `/parties/${encodeURIComponent(this.partyId)}/${encodeURIComponent(row.id)}`;
    this.sheet = { id: row.id, name: row.name, url, safe: this.sanitizer.bypassSecurityTrustResourceUrl(`${url}?embed=1`) };
  }
  closeSheet() {
    if (!this.sheet) return;
    this.sheet = null;
    // what was changed there (hit points, conditions): read again
    void this.npcs?.loadRoster();
  }
  @HostListener('document:keydown.escape') onEscape() { if (this.sheet && !document.querySelector('.cdk-overlay-pane')) this.closeSheet(); }
  private sideObs?: ResizeObserver;
  private onResize = () => this.fitSide();
  private watched: { side?: HTMLElement; rail?: HTMLElement } = {};
  book?: SlotBook;
  link?: TableLinkInfo;
  live?: LiveTable;
  seats: Seat[] = [];
  /** The characters' names and the NPCs' at this table: names the scribe should spell right. */
  characterNames: string[] = [];
  rosterNames: string[] = [];
  error = '';
  busy = '';
  /** Why the live table could not start or connect (stays on the page, with the way out). */
  liveError = '';
  /** The party is on the live table but its server can't be reached: retrying, never a second table. */
  offline = false;
  private retryTimer?: ReturnType<typeof setTimeout>;

  // The action bar.
  action: Action = 'change';
  targets = new Set<string>();      // character ids; empty: everyone
  slotId = '';
  /** The select's groups, kept between change detections (a new array each time rebuilt the options and lost the selection). */
  slotGroups: { group: string; slots: Slot[] }[] = [];
  /** The slot last picked for each action, so switching back keeps it. */
  private lastSlot: Partial<Record<Action, string>> = {};
  amount = 1;
  dc: number | null = null;
  itemName = '';
  qty = 1;
  what = 'item';                    // give/take: 'item' or a money slot id
  flagOn = true;
  title = '';
  text = '';
  reason = '';
  sealed = true;

  lines: Line[] = [];
  requests: any[] = [];
  /** Whether an entry is the Tavern panel's (rebuilt with the timeline). */
  private tavern: (e: any) => boolean = () => false;
  legacyLog: Line[] = [];
  showAllTimeline = false;

  /** "At the table": its columns (the system's tracks, then experience) and rows (the characters, then the NPCs). */
  cols: GridCol[] = [];
  rows: GridRow[] = [];
  /** The NPCs at this table (the roster's rows: their sheets, kept by the roster). */
  npcRows: NpcRow[] = [];
  /** Initiative: the combat's state (kept in the log). */
  combat: InitState = NO_COMBAT;
  private combatTimer?: ReturnType<typeof setTimeout>;
  /** A change to the combat not in the log yet (the log's copy then waits). */
  private combatDirty = false;
  combatNote = '';
  /** What the table was last told of the combat (the players' view, as JSON): sent again only when it changes. */
  private lastTurn = '';
  private turnTimer?: ReturnType<typeof setTimeout>;
  private subs: Subscription[] = [];
  private refetch = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    ar: ActivatedRoute,
    private p: PartyService,
    private c: CharacterService,
    private conn: ConnectionService,
    private d: MatDialog,
    private sb: MatSnackBar,
    private config: ConfigService,
    private liveSvc: LiveService,
    private zone: NgZone,
    private i18n: I18nService,
    private dice: DiceTowerService,
    private sanitizer: DomSanitizer,
  ) {
    this.partyId = ar.snapshot.paramMap.get('party') || '';
  }

  // ------------------------------------------------------------------ loading

  ngOnInit() {
    this.p.getParty(this.partyId).subscribe({
      next: (party: any) => {
        this.party = party;
        this.i18n.setTitle('title.masterOf', { name: party.name });
        if (!party.is_master) { this.error = t('master.onlyMaster'); return; }
        this.load().catch((e) => (this.error = this.why(e)));
      },
      error: (e) => (this.error = e?.status === 0 ? t('error.offline') : t('master.loadFailed')),
    });
  }

  private async load() {
    this.seats = [];
    for (const cid of this.party.players || []) {
      const sheet = await new Promise<any>((res) => this.c.peekCharacter(cid).subscribe({ next: res, error: () => res(null) }));
      this.seats.push({ cid, name: sheet?.name || t('master.aCharacter'), player: '', seat: null, sheet, online: false });
    }
    this.characterNames = this.seats.map((s) => s.name);
    // the seated sheets name the generic slots of an essential-sheet game (essential.ts)
    this.book = await this.liveSvc.book(this.party.game, this.seats.map((s) => s.sheet));
    this.pickDefaults();
    this.buildColumns();
    this.link = await this.liveSvc.table(this.partyId);
    this.applyLink();
    if (this.link.transport === 'tabula' && this.link.party) await this.tryLive();
    else this.openLegacy();
    this.refreshRows();
  }

  /**
   * Opens the live table; when its server can't be reached, says so ("offline, retrying") and
   * tries again by itself. The party stays a live-table party: no second table is offered.
   */
  async tryLive() {
    clearTimeout(this.retryTimer);
    try {
      await this.openLive();
      this.offline = false;
      this.liveError = '';
    } catch (e: any) {
      this.offline = true;
      this.liveError = e?.status === undefined ? t('master.offlineText') : t('master.liveFailed', { why: this.why(e) });
      this.retryTimer = setTimeout(() => this.tryLive(), 15000);
    } finally {
      this.refreshRows();
    }
  }

  private applyLink() {
    for (const s of this.link?.seats || []) {
      const seat = this.seats.find((x) => x.cid === s.character);
      if (seat) { seat.player = s.player || ''; seat.seat = s.seat; }
    }
  }

  get tabula(): boolean { return this.link?.transport === 'tabula' && !!this.live; }

  private async openLive() {
    this.busy = t('master.connecting');
    try {
      // Players who joined since: an invite each.
      this.link = await this.liveSvc.inviteSeats(this.party);
      this.applyLink();
      this.live?.close();
      this.live = await this.liveSvc.open(this.link, this.book!.model);
      this.subs.push(this.live.changed.subscribe((e) => this.zone.run(() => this.onEntry(e))));
      this.subs.push(this.live.statusChanged.subscribe(() => this.zone.run(() => this.refreshRows())));
      // a seat's sheet changed outside the log (synced from D&D Beyond): its slots, read again
      this.subs.push(this.live.sheetHint.subscribe((cid) => this.zone.run(() => { if (this.seats.some((s) => s.cid === cid)) this.reload(cid); })));
      this.rebuildTimeline();
    } finally {
      this.busy = '';
    }
  }

  private openLegacy() {
    this.subs.push(this.conn.getStatusConnection(this.partyId).subscribe((m: IMqttMessage) => {
      const data = this.parse(m.payload.toString());
      const seat = this.seats.find((s) => s.cid === data?.character);
      if (seat) { seat.online = data.status !== 'down'; this.refreshRows(); }
    }));
    this.subs.push(this.conn.getChatConnection('', this.partyId).subscribe((m: IMqttMessage) => {
      const data = this.parse(m.payload.toString());
      if (!data) return;
      const seat = this.seats.find((s) => s.cid === data.character);
      const text = data.op === 'roll' ? `${this.slotLabelByPath(data.field)}: ${(data.result?.rolls || []).map((x: any) => x.value).join(', ')}` : data.msg;
      this.legacyLog.unshift({ id: `m${Date.now()}`, seq: 0, icon: data.op === 'roll' ? 'casino' : 'chat', who: seat?.name || t('role.master'), text, seats: [], type: data.op, at: new Date().toISOString() });
    }));
  }

  private parse(s: string): any { try { return JSON.parse(s); } catch { return null; } }

  /** (Master) Starts the live table: creates the Tabula party and invites every seat. */
  async startLive() {
    if (!this.book) return;
    this.busy = t('master.creating');
    this.liveError = '';
    try {
      this.link = await this.liveSvc.link(this.party, this.book);
      await this.openLive();
      this.sb.open(t('master.liveOn'), t('action.ok'), { duration: 5000 });
    } catch (e) {
      this.liveError = t('master.startFailed', { why: this.why(e) });
    } finally {
      this.busy = '';
      this.refreshRows();
    }
  }

  /**
   * "End the adventure: honours": the dialog (loaded on demand), with the open live table so the
   * awards go in the log, and the session number the log last started.
   */
  endWithHonours() {
    const session = [...(this.live?.entries || [])].reverse().find((e: any) => e.type === 'session.start')?.body?.number ?? null;
    import('../honours/honours-dialog.component').then(({ HonoursDialogComponent }) => {
      const ref = this.d.open(HonoursDialogComponent, { data: { party: this.party, live: this.tabula ? this.live : undefined, session }, width: '720px', maxWidth: '100vw', autoFocus: false });
      ref.afterClosed().subscribe((given) => { if (given?.length) this.rebuildTimeline(); });
    });
  }

  /** The per-party switch between the live table and the legacy channel. */
  async switchTo(transport: 'mqtt' | 'tabula') {
    if (transport === 'tabula' && !this.link?.party) return this.startLive();
    this.busy = t(transport === 'tabula' ? 'master.switchingLive' : 'master.switchingOld');
    try {
      this.link = await this.liveSvc.setTransport(this.partyId, transport);
      this.subs.forEach((s) => s.unsubscribe());
      this.subs = [];
      this.live?.close();
      this.live = undefined;
      if (transport === 'tabula') await this.openLive(); else this.openLegacy();
    } catch (e) {
      this.sb.open(this.why(e), t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = '';
      this.refreshRows();
    }
  }

  // ------------------------------------------------------------------ the log

  private onEntry(e: any) {
    if (!e) { this.refreshRows(); return; }
    // A seat applied something, or changed its sheet: read the sheet again (once).
    const seat = this.live?.seats.find((s: any) => s.seat === e.from?.seat);
    if (seat?.character?.id && (e.type === 'receipt' || e.type === 'event.raise')) this.reload(seat.character.id);
    if (e.type === 'party.sync') this.syncSeats();
    if (e.type === 'adventure.attach') this.advLink?.refresh();
    // the table moved to another scene: the NPCs offered are that scene's
    if (e.type === 'adventure.mark') this.npcs?.refreshScenes();
    this.rebuildTimeline();
  }

  /** Seats taken since (a player opened their sheet): their seat ids, from the log. */
  private syncSeats() {
    for (const s of this.live?.seats || []) {
      const mine = this.seats.find((x) => x.cid === s.character?.id);
      if (mine) { mine.seat = s.seat; mine.player = mine.player || s.user; }
    }
  }

  private reload(cid: string) {
    clearTimeout(this.refetch.get(cid));
    this.refetch.set(cid, setTimeout(() => {
      this.c.peekCharacter(cid).subscribe({
        next: (sheet: any) => {
          const s = this.seats.find((x) => x.cid === cid);
          if (s) {
            s.sheet = sheet; s.name = sheet?.name || s.name; this.refreshRows();
            if (!this.characterNames.includes(s.name)) this.characterNames = this.seats.map((x) => x.name);
          }
        },
      });
    }, 300));
  }

  readonly names: Names = {
    seat: (seat: string) => {
      const s = this.seats.find((x) => x.seat === seat);
      return s ? s.name : seat;
    },
    character: (cid: string) => this.seats.find((x) => x.cid === cid)?.name || cid,
    slot: (id: string) => this.book?.slot(id)?.label || id,
    get master() { return t('msg.you'); },
  };

  private rebuildTimeline() {
    const live = this.live;
    if (!live) return;
    this.syncSeats();
    // A tavern's own entries (its orders, the table lines and notes it sends) are the Tavern panel's.
    const marks = tavernMarks(live.entries);
    const holdings = new Set(live.entries.filter((e) => e.type === 'holding.attach' && marks.has(e.id)).map((e) => e.body.holding.id));
    const own = (e: any) => isTavernEntry(e, marks, holdings) && !isCredits(e, marks);
    this.tavern = (e: any) => own(e) || ((e?.type === 'accept' || e?.type === 'reject') && own(live.byId.get(e.body?.ref)));
    const tavern = this.tavern;
    this.lines = live.entries.filter((e) => !tavern(e) && !isInitEntry(e) && !isTurnEntry(e)).map((e) => describe(e, this.names, live.byId)).filter((x): x is Line => !!x).reverse();
    this.requests = live.pending.filter((p) => p.from?.role === 'player' && !tavern(p));
    this.readCombat();
    this.refreshRows();
  }

  /** The state chips of a timeline line: one per seat it asks something of. */
  statesOf(line: Line): { name: string; state: State }[] {
    const live = this.live;
    const e = live?.byId.get(line.id);
    if (!live || !e) return [];
    if (e.mode === 'propose') return [{ name: this.names.seat(e.from.seat), state: stateFor(e, e.from.seat, live.receipts, live.decisions) }];
    if (e.from?.role !== 'master') return [];
    return this.seats.filter((s) => s.seat && forSeat(e, s.seat) && this.concerns(e, s))
      .map((s) => ({ name: s.name, state: this.rolled(e, s) || stateFor(e, s.seat!, live.receipts, live.decisions) }));
  }

  private concerns(e: any, s: Seat): boolean {
    const b = e.body || {};
    if (e.type === 'event.raise') return b.target?.character === s.cid;
    if (e.type === 'resource.transfer') return b.to?.character === s.cid || b.from?.character === s.cid;
    if (e.type === 'accept' || e.type === 'reject') return this.live?.byId.get(b.ref)?.from?.seat === s.seat;
    return true;
  }

  private rolled(e: any, s: Seat): State | null {
    if (e.type !== 'roll.request') return null;
    // The result names its seat (body.seat): a Foundry player's roll comes from the GM's client.
    return this.live?.entries.some((x) => x.type === 'roll.result' && x.body.request === e.id && resultSeat(x) === s.seat) ? 'rolled' : null;
  }

  get visibleLines(): Line[] {
    const shown = this.lines.filter((l) => l.type !== 'party.sync' || this.showAllTimeline);
    return this.showAllTimeline ? shown : shown.slice(0, 30);
  }

  // ------------------------------------------------------------------ the grid

  private pickDefaults() {
    this.slotId = '';
    this.syncBar();
  }

  /**
   * Puts the bar's choice in step with the slot table and the action: the select's options and
   * the slot the Send button names come from here, so they can't disagree.
   */
  private syncBar() {
    const list = slotsFor(this.book, this.action);
    this.slotGroups = groupSlots(list);
    this.slotId = pickSlot(list, this.slotId, this.lastSlot[this.action], PREFERRED[this.action]);
    this.what = pickWhat(this.book, this.what);
  }

  private buildColumns() {
    const b = this.book!;
    // the tracks first (hit points, stress…), then experience; coins go in one column at the end
    const tracks = b.numeric.filter((x) => groupOf(x.id) !== 'currencies' && groupOf(x.id) !== 'experience');
    const xp = b.numeric.filter((x) => groupOf(x.id) === 'experience');
    this.trackCols = [...tracks.slice(0, 6), ...xp.slice(0, 2)].map((x) => ({ id: x.id, label: x.label }));
    this.cols = this.trackCols;
  }
  private trackCols: GridCol[] = [];

  /** The system rolls initiative (its slot table has `roll.initiative`): the feature is offered. */
  get initOn(): boolean { return !!this.book?.slot(INIT_SLOT); }

  refreshRows() {
    const b = this.book;
    if (!b) return;
    const pcs: GridRow[] = this.seats.map((s) => {
      const cells: GridRow['cells'] = {};
      for (const c of this.trackCols) cells[c.id] = { text: s.sheet ? b.display(s.sheet, b.slot(c.id)!) : '…' };
      const def = defenceOf(b, s.sheet);
      if (def !== null) cells['_def'] = { text: String(def) };
      const latest = this.latestFor(s);
      return {
        key: `pc:${s.cid}`, kind: 'pc', id: s.cid, name: s.name, here: this.live ? this.live.online(s.player) : s.online, cells,
        conditions: s.sheet ? b.flags.map((f) => ({ id: f.id, label: f.label, on: b.read(s.sheet, f) === true, writable: false })) : [],
        money: s.sheet ? this.moneyOf(b, s.sheet) : '', latest: latest?.text || '', latestState: latest?.state, init: this.initOf(`pc:${s.cid}`), rolls: [],
      };
    });
    const npcs: GridRow[] = this.npcRows.map((r) => {
      const book = r.book;
      const cells: GridRow['cells'] = {};
      const def = defenceOf(book, r.sheet);
      if (def !== null) cells['_def'] = { text: String(def) };
      for (const c of this.trackCols) {
        if (groupOf(c.id) === 'experience') continue;
        const tr = r.summary?.tracks?.find((x) => x.id === c.id);
        const slot = book?.slot(c.id);
        const editable = !!slot && !!r.sheet && book!.canWrite(r.sheet, slot);
        if (tr) cells[c.id] = { text: tr.max !== null ? `${tr.value}/${tr.max}` : String(tr.value), value: tr.value, max: tr.max, editable };
        else if (slot && r.sheet) cells[c.id] = { text: book!.display(r.sheet, slot), value: book!.number(r.sheet, slot), max: null, editable };
      }
      // its rolls, initiative first, by group, each with the sheet's number ("Perception +3")
      const rolls = book && r.sheet ? [...book.rollables].sort((x, y) => (x.id === INIT_SLOT ? -1 : y.id === INIT_SLOT ? 1 : 0)).map((x) => {
        const n = book.rollNumber(r.sheet, x);
        return { id: x.id, label: x.label, group: x.group, mod: /\+$/.test(x.dice || '1d20+') ? (n >= 0 ? `+${n}` : `${n}`) : '' };
      }) : [];
      // its attacks first, when its sheet has some ("Scimitar +4 · 1d6+2 slashing")
      const it = lang() === 'it';
      const attacks = attacksOf(book, r.sheet).map((a) => ({ id: a.id, label: a.name, group: t('grid.attacks'), mod: `${a.hit >= 0 ? '+' : ''}${a.hit}${a.damage ? ` · ${a.damage} ${(it && a.typeIt) || a.type}` : ''}` }));
      rolls.unshift(...attacks);
      return {
        key: `npc:${r.id}`, kind: 'npc', id: r.id, name: r.name, here: true, cells,
        conditions: r.flags.map((f) => ({ id: f.slot.id, label: f.slot.label, on: f.on, writable: f.writable })),
        money: '', latest: '', init: this.initOf(`npc:${r.id}`), rolls,
        state: r.saving ? t('sheet.saving') : r.unsaved ? t('sheet.notSaved') : r.error || '', stateBad: !!r.error || r.unsaved,
        canCard: !!this.tabula && !!r.sheet,
      };
    });
    let rows = [...pcs, ...npcs];
    if (this.combat.on) {
      const names = new Map(rows.map((r) => [r.key, r.name]));
      const order = initOrder(this.combat, (k) => names.get(k) || k);
      const at = (k: string) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
      rows = [...rows].sort((x, y) => at(x.key) - at(y.key));
    }
    this.rows = rows;
    // the defence column (AC, Evasion) when anyone at the table has one
    const evasion = defenceIsEvasion(b);
    this.cols = rows.some((r) => r.cells['_def']) ? [{ id: '_def', label: t(evasion ? 'grid.evasion' : 'grid.ac') }, ...this.trackCols] : this.trackCols;
    this.syncTurn();
  }

  /**
   * Tells the table whose turn it is (round, turn, order: the players' view) when that changed: a
   * player's page shows it, one who joins mid-combat reads the latest. Ending the combat clears it.
   */
  private syncTurn() {
    if (!this.tabula || !this.live || !this.lastTurnRead) return;
    clearTimeout(this.turnTimer);
    this.turnTimer = setTimeout(async () => {
      const v = turnView(this.combat, this.rows.map((r) => ({ k: r.key, name: r.name, npc: r.kind === 'npc' })));
      const json = JSON.stringify(v);
      if (json === this.lastTurn || (!v.on && !JSON.parse(this.lastTurn || '{}').on)) return;
      this.lastTurn = json;
      try { await this.live!.send('event.raise', turnBody(v), { to: ['table'] }); } catch (e) { this.lastTurn = ''; this.combatNote = t('init.notSaved', { why: this.why(e) }); }
    }, 500);
  }
  private lastTurnRead = false;

  /** "Show the NPCs' initiative to the players" (default: only the order). */
  toggleShowInit() { this.setCombat({ ...this.combat, show: !this.combat.show }); }

  private moneyOf(b: SlotBook, sheet: any): string {
    return b.money.map((m) => ({ m, n: b.number(sheet, m) })).filter((x) => x.n).map((x) => `${x.n} ${x.m.label}`).join(' · ');
  }

  private initOf(key: string): number | null {
    return this.combat.on ? this.combat.entries.find((e) => e.k === key)?.n ?? null : null;
  }

  // ------------------------------------------------------------------ the NPC rows

  /** The roster's rows changed (brought in, changed, saved, removed): the grid's NPC rows, and the combat's. */
  onNpcRows(rows: NpcRow[]) {
    this.npcRows = rows;
    if (this.combat.on) {
      const next = withRows(this.combat, this.rowKeys());
      if (JSON.stringify(next) !== JSON.stringify(this.combat)) this.setCombat(next);
    }
    this.refreshRows();
  }

  private rowKeys(): string[] { return [...this.seats.map((s) => `pc:${s.cid}`), ...this.npcRows.map((r) => `npc:${r.id}`)]; }
  private npcOf(row: GridRow): NpcRow | undefined { return this.npcRows.find((r) => r.id === row.id); }

  npcAdjust(ev: { row: GridRow; slot: string; delta: number }) {
    const r = this.npcOf(ev.row);
    if (r) this.npcs?.changeSlot(r, ev.slot, { op: 'adjust', delta: ev.delta });
  }

  npcSet(ev: { row: GridRow; slot: string; value: string; input: HTMLInputElement }) {
    const r = this.npcOf(ev.row);
    if (r) this.npcs?.setSlot(r, ev.slot, ev.value, ev.input);
  }

  npcToggle(ev: { row: GridRow; flag: string }) {
    const r = this.npcOf(ev.row);
    if (r) this.npcs?.toggleSlot(r, ev.flag);
  }

  npcCard(row: GridRow) { const r = this.npcOf(row); if (r) void this.npcs?.card(r); }
  npcRemove(row: GridRow) { const r = this.npcOf(row); if (r) void this.npcs?.remove(r); }

  /** Rolls one of an NPC's rolls with its sheet's number, on the dice tower (WebCrypto when it can't). */
  private async rollNpc(r: NpcRow, slotId: string): Promise<{ total: number; shown: string; dice: string; label: string } | null> {
    const book = r.book; const slot = book?.slot(slotId);
    if (!book || !slot || !r.sheet) return null;
    const n = book.rollNumber(r.sheet, slot);
    const m = /^(\d+)d(\d+)/.exec(slot.dice || '1d20+');
    let faces: number[] | undefined;
    if (m) faces = (await this.dice.rollGroups([{ qty: Number(m[1]), sides: Number(m[2]) }]))?.[0];
    let k = 0;
    const die = (sides: number) => (faces && k < faces.length ? faces[k++] : cryptoDie(sides));
    const out = rollSlot(n, slot.dice, undefined, die, book.rollOptionsFor(r.sheet, slot));
    return { total: out.total, shown: out.read === 'raises' ? t('grid.raises', { n: out.total }) : String(out.total), dice: rollDiceText(out), label: slot.label };
  }

  async npcRoll(ev: { row: GridRow; slot: string }) {
    const r = this.npcOf(ev.row);
    if (!r) return;
    if (ev.slot.startsWith('atk:')) return this.npcAttack(r, ev.slot);
    const got = await this.rollNpc(r, ev.slot);
    if (!got) return;
    this.sb.open(t('grid.rolled', { name: r.name, what: got.label, total: got.shown, dice: got.dice }), t('action.ok'), { duration: 6000 });
    // an initiative rolled during a combat goes in the order
    if (ev.slot === INIT_SLOT && this.combat.on) this.setCombat(setInit(this.combat, ev.row.key, got.total, this.tieOf(r.book, r.sheet)));
  }

  /** An NPC's attack: the dialog (loaded on demand); its line goes into the master's log (the master's alone). */
  private async npcAttack(r: NpcRow, id: string) {
    const rule = r.book ? attackRule(r.book.table.ruleset) : null;
    const a = attacksOf(r.book, r.sheet).find((x) => x.id === id);
    if (!rule || !a) return;
    const it = lang() === 'it';
    const attack = { ...a, type: (it && a.typeIt) || a.type };
    const targets = this.seats.map((s) => ({ key: s.cid, name: s.name, def: defenceOf(this.book, s.sheet) }));
    const defLabel = t(defenceIsEvasion(this.book) ? 'grid.evasion' : 'grid.ac');
    const hp = this.book?.slot('tracks.hp');
    const { NpcAttackDialog } = await import('./npc-attack.dialog');
    const out = await firstValueFrom(this.d.open(NpcAttackDialog, { data: { npc: r.name, attack, rule, targets, defLabel, canApply: !!hp && this.tabula }, maxWidth: '95vw', autoFocus: false }).afterClosed());
    if (!out?.line) return;
    const line = out.line;
    // the damage taken from the character's hit points: as "Change" in the action bar does (the player's sheet applies it)
    const seat = out.apply ? this.seats.find((s) => s.cid === out.apply!.key && s.seat) : undefined;
    if (out.apply && seat && hp && this.live) {
      try {
        await this.live.send('event.raise', { event: 'slot', target: { character: seat.cid }, effects: [this.book!.effect(hp, { op: 'adjust', delta: -out.apply.n }, seat.cid)], text: `${r.name}, ${a.name}` }, { to: this.seatTo(seat) });
        this.sb.open(t('atk.applied', { name: seat.name, n: out.apply.n }), t('action.ok'), { duration: 4000 });
      } catch (e) { this.sb.open(t('live.notSent', { why: this.why(e) }), t('action.ok'), { duration: 6000 }); }
    }
    if (this.tabula && this.live) {
      try { await this.live.send('chat.message', { text: String(line).slice(0, 2000) }, { to: ['master'] }); this.rebuildTimeline(); return; } catch (e) { this.sb.open(t('live.notSent', { why: this.why(e) }), t('action.ok'), { duration: 6000 }); }
    }
    this.legacyLog.unshift({ id: `a${Date.now()}`, seq: 0, icon: 'sports_martial_arts', who: t('msg.you'), text: String(line), seats: [], type: 'attack', at: new Date().toISOString() });
  }

  private tieOf(book: SlotBook | undefined, sheet: any): number | undefined {
    const id = book ? tieSlotOf(book.table.ruleset) : undefined;
    const slot = id ? book!.slot(id) : undefined;
    return slot && sheet ? book!.rollNumber(sheet, slot) : undefined;
  }

  // ------------------------------------------------------------------ initiative

  /**
   * "Roll initiative": the players here are asked for it (the table's requested roll, the system's
   * initiative), every NPC's is rolled now (one throw of the dice tower); the grid goes in turn
   * order as the answers come.
   */
  async rollInitiative() {
    if (!this.initOn || this.busy) return;
    const label = this.book!.slot(INIT_SLOT)!.label;
    let st = startCombat(this.rowKeys());
    for (const s of this.seats) { const tie = this.tieOf(this.book, s.sheet); if (tie !== undefined) st = setInit(st, `pc:${s.cid}`, null, tie); }
    const here = this.seats.filter((s) => s.seat && this.live?.online(s.player));
    if (this.tabula && here.length) {
      try {
        const e = await this.live!.send('roll.request', { check: { slot: INIT_SLOT, label }, seats: here.map((s) => s.seat!) }, { to: ['table'] });
        if (e?.id) st = { ...st, request: e.id };
      } catch (x) {
        this.sb.open(t('live.notSent', { why: this.why(x) }), t('action.ok'), { duration: 6000 });
      }
    } else this.sb.open(t('init.askedNobody'), t('action.ok'), { duration: 6000 });
    const npcs = this.npcRows.filter((r) => r.book?.slot(INIT_SLOT) && r.sheet);
    const faces = npcs.length ? await this.dice.rollGroups(npcs.map(() => ({ qty: 1, sides: 20 }))) : [];
    npcs.forEach((r, i) => {
      const book = r.book!; const slot = book.slot(INIT_SLOT)!;
      const f = faces?.[i]?.[0];
      const out = rollSlot(book.rollNumber(r.sheet, slot), slot.dice, undefined, (n) => (f && n === 20 ? f : cryptoDie(n)), book.rollOptionsFor(r.sheet, slot));
      st = setInit(st, `npc:${r.id}`, out.total, this.tieOf(book, r.sheet));
    });
    this.setCombat(st);
    this.rebuildTimeline();
  }

  /** The players whose initiative has not come yet. */
  get waitingFor(): string {
    if (!this.combat.on) return '';
    return this.seats.filter((s) => this.combat.entries.find((e) => e.k === `pc:${s.cid}`)?.n === null).map((s) => s.name).join(', ');
  }

  get turnName(): string {
    const k = this.combat.turn;
    return k ? this.rows.find((r) => r.key === k)?.name || '' : '';
  }

  nextTurn() {
    const names = new Map(this.rows.map((r) => [r.key, r.name]));
    this.setCombat(nextTurn(this.combat, (k) => names.get(k) || k));
  }

  endCombat() {
    this.setCombat({ ...NO_COMBAT });
    this.sb.open(t('init.ended'), t('action.ok'), { duration: 3000 });
  }

  /** An initiative typed in the grid (empty: not rolled). */
  initSet(ev: { key: string; value: string }) {
    const v = ev.value.trim() === '' ? null : Number(ev.value);
    if (v !== null && !Number.isFinite(v)) return;
    const pc = ev.key.startsWith('pc:') ? this.seats.find((s) => `pc:${s.cid}` === ev.key) : undefined;
    const npc = ev.key.startsWith('npc:') ? this.npcRows.find((r) => `npc:${r.id}` === ev.key) : undefined;
    const tie = pc ? this.tieOf(this.book, pc.sheet) : npc ? this.tieOf(npc.book, npc.sheet) : undefined;
    this.setCombat(setInit(this.combat, ev.key, v, tie));
  }

  /** The combat changed here: shown now, in the log a moment later (to the master alone: no player page shows it). */
  private setCombat(st: InitState) {
    this.combat = st;
    this.combatDirty = true;
    this.refreshRows();
    clearTimeout(this.combatTimer);
    this.combatTimer = setTimeout(() => this.saveCombat(), 400);
  }

  private async saveCombat() {
    if (!this.tabula || !this.live) { this.combatNote = t('init.notSaved', { why: t('master.needsLive') }); return; }
    const sent = this.combat;
    try {
      await this.live.send('event.raise', initBody(sent), { to: ['master'] });
      if (this.combat === sent) this.combatDirty = false;
      this.combatNote = '';
    } catch (e) {
      this.combatNote = t('init.notSaved', { why: this.why(e) });
    }
  }

  /** The log's combat (after a reload, or from another of the master's devices), with the players' initiative rolls. */
  private readCombat() {
    const live = this.live;
    if (!live) return;
    let st = this.combatDirty ? this.combat : initFromLog(live.entries);
    if (!this.lastTurnRead) { this.lastTurn = JSON.stringify(turnFromLog(live.entries)); this.lastTurnRead = true; }
    if (st.on && st.request) {
      const got = initResults(live.entries, st.request, (seat) => this.seats.find((s) => s.seat === seat)?.cid);
      for (const [cid, n] of got) {
        const e = st.entries.find((x) => x.k === `pc:${cid}`);
        if (e && e.n === null) st = setInit(st, `pc:${cid}`, n);
      }
    }
    this.combat = st;
  }

  private latestFor(s: Seat): { text: string; state: State } | null {
    const live = this.live;
    if (!live || !s.seat) return null;
    for (let i = live.entries.length - 1; i >= 0; i--) {
      const e = live.entries[i];
      if (!forSeat(e, s.seat) || !this.concerns(e, s) || e.type === 'chat.message' || this.tavern(e) || isInitEntry(e) || isTurnEntry(e)) continue;
      const line = describe(e, this.names, live.byId);
      if (!line) continue;
      const state = this.rolled(e, s) || stateFor(e, s.seat, live.receipts, live.decisions);
      // a roll asked and rolled: its result ("Initiative: 16"), not the request again
      if (state === 'rolled') {
        const res = [...live.entries].reverse().find((x) => x.type === 'roll.result' && x.body?.request === e.id && resultSeat(x) === s.seat);
        const r = res ? describe(res, this.names, live.byId) : null;
        if (r) return { text: r.text, state };
      }
      return { text: `${STATE_LABEL[state]}: ${line.text}`, state };
    }
    return null;
  }


  // ------------------------------------------------------------------ the action bar

  setAction(a: Action) {
    if (this.slotId && slotsFor(this.book, this.action).length) this.lastSlot[this.action] = this.slotId;
    if (a !== this.action && (a === 'give' || a === 'take')) this.what = '';
    this.action = a;
    this.syncBar();
  }

  available(a: { id: Action; legacy: boolean }): boolean {
    // A live-table party whose server is away: nothing goes out (never on the old channel).
    if (this.link?.transport === 'tabula' && !this.live) return false;
    if (!this.tabula && !a.legacy) return false;
    const b = this.book;
    if (!b) return false;
    if (a.id === 'roll') return true;
    if (a.id === 'condition') return b.flags.length > 0;
    if (a.id === 'xp') return b.experience.length > 0;
    if (a.id === 'change') return b.numeric.length > 0;
    if (a.id === 'give' || a.id === 'take') return !!b.inventory || b.money.length > 0;
    return true;
  }

  why(e: any): string {
    return e?.body?.why || e?.error?.detail || e?.message || String(e);
  }

  toggleTarget(cid: string | null) {
    if (cid === null) { this.targets.clear(); return; }
    if (this.targets.has(cid)) this.targets.delete(cid); else this.targets.add(cid);
  }

  get chosen(): Seat[] { return this.targets.size ? this.seats.filter((s) => this.targets.has(s.cid)) : this.seats; }

  private whom(): string {
    return this.targets.size ? this.chosen.map((s) => s.name).join(', ') : t('msg.everyone');
  }

  /**
   * A change to a number D&D Beyond keeps (hit points, a condition) of a character linked to it:
   * said, not blocked — the player's next change on D&D Beyond overwrites it (src/app/ddb).
   */
  get ddbWarn(): string {
    if (this.action !== 'change' && this.action !== 'condition') return '';
    const slot = this.book?.slot(this.slotId);
    const path = slot?.at?.['aotm'] || slot?.at?.['foundry'];
    if (typeof path !== 'string') return '';
    const names = this.chosen.filter((s) => isSyncedField(s.sheet, path)).map((s) => s.name);
    return names.length ? t('ddb.masterWarn', { names: names.join(', ') }) : '';
  }

  /** Who the action bar's targets are, in words (the team panel's "Ask … for a roll"). */
  get whomText(): string { return this.whom(); }

  /**
   * (Live table) Asks the players picked in the bar (or everyone) for a roll with one of the
   * party's team sheets: its check's slot names the sheet (`team.<id>`), so each player's page rolls
   * the ship's System + Department in the 2d20 dialog and sends the result to the log.
   */
  async askTeamRoll(ev: { row: TeamRow; label: string }) {
    if (!this.tabula || !this.live) return;
    const seated = this.chosen.filter((s) => s.seat);
    if (!seated.length) { this.sb.open(t('live.notSent', { why: t('master.noSeatTaken') }), t('action.ok'), { duration: 8000 }); return; }
    this.busy = t('master.sending');
    try {
      const seats = this.targets.size ? seated.map((s) => s.seat!) : undefined;
      await this.live.send('roll.request', { check: teamCheck(ev.row, ev.label), ...(seats ? { seats } : {}) }, { to: ['table'] });
      this.sb.open(t('team.asked', { what: `${ev.label} → ${this.whom()}` }), t('action.ok'), { duration: 3000 });
    } catch (e) {
      this.sb.open(t('live.notSent', { why: this.why(e) }), t('action.ok'), { duration: 8000 });
    } finally {
      this.busy = '';
      this.rebuildTimeline();
    }
  }

  private hasDc(): boolean {
    return this.dc !== null && this.dc !== undefined && String(this.dc) !== '' && Number.isFinite(Number(this.dc));
  }

  /** What the send button says: the whole message in a few words ("Stress +2 → Isra"). */
  get preview(): string {
    const b = this.book;
    if (!b) return '';
    const slot = b.slot(this.slotId);
    const n = Number(this.amount) || 0;
    const sign = n > 0 ? `+${n}` : `${n}`;
    switch (this.action) {
      case 'change': return slot ? `${slot.label} ${sign} → ${this.whom()}` : '';
      case 'xp': return slot ? `${slot.label} ${sign} → ${this.whom()}` : '';
      case 'roll': return `${slot?.label || t('master.aRoll')}${this.hasDc() ? ` ${t('msg.dc', { n: this.dc })}` : ''} → ${this.whom()}`;
      case 'condition': return slot ? `${t(this.flagOn ? 'msg.condOn' : 'msg.condOff', { name: slot.label })} → ${this.whom()}` : '';
      case 'give':
      case 'take': {
        const thing = this.what === 'item' ? `${this.qty > 1 ? `${this.qty} ` : ''}${this.itemName || '…'}` : `${this.qty} ${b.slot(this.what)?.label || this.what}`;
        return `${t(this.action === 'give' ? 'msg.give' : 'msg.take', { what: thing })} → ${this.whom()}`;
      }
      case 'handout': return `${this.title ? t('msg.handout', { name: this.title }) : t('master.act.handout')} → ${this.whom()}${this.targets.size && this.sealed ? ` ${t('master.sealed')}` : ''}`;
      case 'message': return `${t('master.act.message')} → ${this.whom()}`;
    }
  }

  get ready(): boolean {
    if (!this.seats.length || this.busy) return false;
    if (this.link?.transport === 'tabula' && !this.live) return false;
    switch (this.action) {
      case 'change': case 'xp': return !!this.slotId && Number(this.amount) !== 0;
      case 'condition': return !!this.slotId;
      case 'roll': return true;
      case 'give': case 'take': return this.qty > 0 && (this.what !== 'item' || !!this.itemName.trim());
      case 'handout': return !!this.title.trim() && !!this.text.trim();
      case 'message': return !!this.text.trim();
    }
  }

  /** What the send button still needs, in words (shown under it while it is greyed out). */
  get missing(): string {
    if (this.busy) return '';
    if (!this.seats.length) return t('master.nobody');
    if (this.ready) return '';
    switch (this.action) {
      case 'change': case 'xp': return t('master.needAmount');
      case 'give': case 'take': return this.what === 'item' ? t('master.needItem') : t('master.needQty');
      case 'handout': return t('master.needHandout');
      case 'message': return t('master.needMessage');
      default: return '';
    }
  }

  async send() {
    if (!this.ready || !this.book) return;
    this.busy = t('master.sending');
    const what = this.preview;
    try {
      if (this.tabula) await this.sendLive(); else this.sendLegacy();
      this.sb.open(t('master.sent', { what }), t('action.ok'), { duration: 3000 });
      this.amount = 1;
      if (this.action === 'message' || this.action === 'handout') this.text = '';
      if (this.action === 'handout') this.title = '';
      this.reason = '';
    } catch (e) {
      this.sb.open(t('live.notSent', { why: this.why(e) }), t('action.ok'), { duration: 8000 });
    } finally {
      this.busy = '';
      this.rebuildTimeline();
    }
  }

  private seatTo(s: Seat): string[] { return s.seat ? ['master', `seat:${s.seat}`] : ['master']; }

  private async sendLive() {
    const b = this.book!; const live = this.live!;
    const slot = b.slot(this.slotId);
    const text = this.reason.trim();
    const seated = this.chosen.filter((s) => s.seat);
    if (!seated.length) throw new Error(t('master.noSeatTaken'));
    switch (this.action) {
      case 'change':
      case 'xp':
      case 'condition': {
        const act = this.action === 'condition' ? { op: this.flagOn ? 'on' : 'off' } : { op: 'adjust', delta: Number(this.amount) };
        for (const s of seated) {
          await live.send('event.raise', { event: this.action === 'condition' ? 'condition' : this.action === 'xp' ? 'xp' : 'slot', target: { character: s.cid }, effects: [b.effect(slot!, act as any, s.cid)], ...(text ? { text } : {}) }, { to: this.seatTo(s) });
        }
        return;
      }
      case 'give':
      case 'take': {
        const money = this.what !== 'item' ? b.slot(this.what) : null;
        const q = money
          ? { kind: 'currency', id: money.id.split('.')[1], name: money.label, qty: Number(this.qty) }
          : { kind: 'item', id: this.slug(this.itemName), name: this.itemName.trim(), qty: Number(this.qty) };
        for (const s of seated) {
          const ends = this.action === 'give' ? { from: { world: true }, to: { character: s.cid } } : { from: { character: s.cid }, to: { world: true } };
          await live.send('resource.transfer', { ...ends, items: [q], ...(text ? { reason: text } : {}) }, { to: this.seatTo(s) });
        }
        return;
      }
      case 'roll': {
        const r = b.slot(this.slotId);
        const seats = this.targets.size ? seated.map((s) => s.seat!) : undefined;
        await live.send('roll.request', { check: { slot: r?.id || 'roll.check', label: r?.label || t('master.aRoll') }, ...(seats ? { seats } : {}), ...(this.hasDc() ? { dc: Number(this.dc) } : {}), ...(text ? { text } : {}) }, { to: ['table'] });
        return;
      }
      case 'handout': {
        if (this.targets.size && this.sealed) {
          await live.sendSealed(this.title.trim(), { text: this.text.trim() }, seated.map((s) => s.seat!));
        } else {
          await live.send('handout.send', { title: this.title.trim(), public: { text: this.text.trim() } }, { to: ['table'] });
        }
        return;
      }
      case 'message': {
        const to = this.targets.size ? ['master', ...seated.map((s) => `seat:${s.seat}`)] : ['table'];
        await live.send('chat.message', { text: this.text.trim() }, { to });
        return;
      }
    }
  }

  private slug(s: string): string {
    return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
  }

  /** The legacy channel: a value set at a raw path, a roll asked, a message. Nothing is kept. */
  private sendLegacy() {
    const b = this.book!;
    const slot = b.slot(this.slotId);
    for (const s of this.chosen) {
      const path = s.sheet ? slot?.at?.[b.originOf(s.sheet)] : undefined;
      if (this.action === 'change' && slot && typeof path === 'string') {
        const value = b.number(s.sheet, slot) + Number(this.amount);
        this.conn.sendCommand(this.partyId, s.cid, { op: 'set', field: path, value });
      } else if (this.action === 'roll' && typeof path === 'string') {
        this.conn.sendCommand(this.partyId, s.cid, { op: 'forceroll', field: path });
      } else if (this.action === 'message') {
        this.conn.sendMessage(this.partyId, 'private', 'master', s.cid, this.text.trim());
      }
    }
    this.legacyLog.unshift({ id: `l${Date.now()}`, seq: 0, icon: 'send', who: t('msg.you'), text: this.preview, seats: [], type: this.action, at: new Date().toISOString() });
    setTimeout(() => this.seats.forEach((s) => this.reload(s.cid)), 1500);
  }

  // ------------------------------------------------------------------ requests

  describeRequest(e: any): string { return stripAsks(describe(e, this.names)?.text || ''); }

  async decide(e: any, ok: boolean) {
    this.busy = t(ok ? 'master.accepting' : 'master.refusing');
    try {
      if (ok) await this.live!.accept(e.id); else await this.live!.reject(e.id, t('master.saidNo'));
    } catch (x) {
      this.sb.open(this.why(x), t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = '';
      this.rebuildTimeline();
    }
  }

  // ------------------------------------------------------------------ misc

  slotLabelByPath(path: string): string {
    const s = this.book?.slots.find((x) => Object.values(x.at || {}).includes(path));
    return s?.label || path;
  }

  showJoinLink() {
    this.d.open(QrComponent, { data: { url: `${this.config.config.publicUrl}/parties/${encodeURIComponent(this.partyId)}/join`, name: this.party?.name }, maxWidth: '95vw' });
  }

  trackLine(_: number, l: Line) { return l.id; }

  private watch(which: 'side' | 'rail', el?: HTMLElement) {
    const was = this.watched[which];
    if (el === was) return;
    if (was) this.sideObs?.unobserve(was);
    this.watched[which] = el;
    if (!el || typeof ResizeObserver === 'undefined') return;
    if (!this.sideObs) {
      this.sideObs = new ResizeObserver(() => this.zone.run(() => this.fitSide()));
      window.addEventListener('resize', this.onResize);
    }
    this.sideObs.observe(el);
  }

  /** A side panel sticks while its whole height fits under the app bar; taller, it scrolls with the page. */
  private fitSide() {
    const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h')) || 0;
    const fits = (el?: HTMLElement) => !!el && el.offsetHeight + bar + 24 <= window.innerHeight;
    const side = fits(this.watched.side), rail = fits(this.watched.rail);
    if (side !== this.stick) this.stick = side;
    if (rail !== this.stickRail) this.stickRail = rail;
  }

  ngOnDestroy() {
    this.combatObs?.disconnect();
    clearTimeout(this.combatTimer);
    clearTimeout(this.turnTimer);
    if (this.combatDirty) void this.saveCombat();
    window.removeEventListener('scroll', this.onScrollFit);
    window.removeEventListener('resize', this.onScrollFit);
    cancelAnimationFrame(this.fitFrame);
    this.sideObs?.disconnect();
    window.removeEventListener('resize', this.onResize);
    clearTimeout(this.retryTimer);
    this.subs.forEach((s) => s.unsubscribe());
    this.refetch.forEach((t) => clearTimeout(t));
    this.live?.close();
  }
}
