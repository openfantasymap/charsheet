import { Component, ElementRef, Input, NgZone, OnChanges, OnDestroy, SimpleChanges, TemplateRef, ViewChild } from '@angular/core';
import './scribe-tavern-strings';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { QRCodeModule } from 'angularx-qrcode';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { ConfigService } from '../config.service';
import { LiveService } from './live.service';
import { LiveTable } from './live-table';
import { ScribeListenComponent } from './scribe-listen.component';
import { ScribeNamesComponent } from './scribe-names.component';
import { GmCentralService } from '../workshop/gm-central.service';
import { problem } from '../workshop/strings';
import {
  colourOf, correctMessage, deviceStates, discordSetupToken, langChoice, ScribeError, ScribeErrorCode, ScribeSession, scribeStatus,
  SCRIBE_LANGS, sessionNumber, startScribe, stopScribe, TranscriptLine, TranscriptState,
} from './scribe';
import {
  addMine, adventureNames, Gathered, gatherNames, liveFixes, NameItem, nameKey, NamePrefs, readPrefs, removeMine, sameNames,
  sendNames, skipName, TextPart, textParts, unfixHttp, unfixMessage,
} from './scribe-names';

/**
 * The scribe on the master's view (Tabula's integrations/ttt.md §1, §6): start or stop it with
 * the table's languages and whether the transcript is logged; while it runs, the QR code for
 * TTT (the phone in the middle of the table) with Copy link, each seat's listen link and whether
 * its device listens, and the live transcript, where a tap on a speaker corrects it.
 *
 * Names for the scribe (scribe-names.ts): the NPCs at the table, the adventure's NPCs, places and
 * factions and the master's own go with the session and again (as the whole list) when they change;
 * the names the scribe put right are marked in the transcript ("heard: …"), and a tap undoes one or
 * all of a line's. "Put names right" off sends `nameFix: false` (the names still help it hear).
 */
@Component({
  selector: 'app-scribe-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, QRCodeModule, TranslatePipe, ScribeListenComponent, ScribeNamesComponent],
  // The live transcript's own panel (its template is rendered by the master view; the rest is in live.scss).
  styles: [`
    .scribe-transcript { position: relative; display: flex; flex-direction: column; min-height: 0; }
    .scribe-t-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
    .scribe-t-head h2 { display: flex; align-items: center; gap: 6px; margin: 0; font-size: 16px; }
    .scribe-t-fold { margin-left: auto; }
    .scribe-t-body { display: flex; flex-direction: column; min-height: 0; flex: 1 1 auto; }
    .scribe-t-actions { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0 2px; }
    .scribe-t-actions:empty { display: none; }
    .scribe-fix-hint summary { cursor: pointer; margin: 4px 0; }
    .scribe-fix-hint p { margin: 2px 0 6px; }
    .scribe-transcript.folded .scribe-t-body { display: none; }
    .scribe-lines { border-top: 1px solid var(--live-line); overflow-anchor: none; }
    .scribe-line { display: grid; justify-items: start; gap: 2px; }
    .scribe-who::after { content: '▾'; margin-left: 4px; font-size: 11px; opacity: .7; }
    .scribe-newlines {
      align-self: center; flex: none; display: inline-flex; align-items: center; gap: 4px; margin-top: 8px;
      min-height: 36px; padding: 4px 14px; border: 0; border-radius: 18px; background: var(--live-accent); color: var(--on-accent);
      font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; box-shadow: 0 2px 6px rgba(0,0,0,.2);
    }
    .scribe-flash { outline: 3px solid var(--live-accent); outline-offset: 2px; transition: outline-color .6s; }
    .scribe-newlines mat-icon { font-size: 18px; width: 18px; height: 18px; }
    @media (min-width: 960px) {
      .scribe-t-fold { display: none; }
      .scribe-transcript.folded .scribe-t-body { display: flex; }
    }
  `],
  templateUrl: './scribe-panel.component.html',
})
export class ScribePanelComponent implements OnChanges, OnDestroy {
  @Input() live?: LiveTable;
  @Input() partyId = '';
  /** The party's attached adventure (gm-central): its NPCs, places and factions are names for the scribe. */
  @Input() adventure: { id: string; title: string } | null = null;
  /** The NPCs brought to this table (the roster's names). */
  @Input() npcNames: string[] = [];
  /** The characters' names (shown in the names editor; the scribe has them from the party). */
  @Input() characters: string[] = [];

  readonly langs = SCRIBE_LANGS;
  open = true;
  /**
   * The master view shows the live transcript in a panel of its own (`transcriptTpl`, rendered
   * there): this panel then keeps the controls only.
   */
  @Input() outside = false;
  @ViewChild('transcriptTpl', { static: true }) transcriptTpl!: TemplateRef<unknown>;
  /** The transcript's list (where it is shown): kept at the newest line while the master is at the bottom. */
  @ViewChild('tbox') set linesBox(el: ElementRef<HTMLElement> | undefined) {
    const was = this.tbox;
    this.tbox = el?.nativeElement;
    if (this.tbox === was) return;
    this.boxObs?.disconnect();
    if (!this.tbox) return;
    this.atBottom = true;
    this.newBelow = false;
    this.toBottom();
    // the list's own height changes (the panel fits the window): still at the newest line if it was
    if (typeof ResizeObserver !== 'undefined') {
      this.boxObs = new ResizeObserver(() => { if (this.atBottom) this.toBottom(); });
      this.boxObs.observe(this.tbox);
    }
  }
  private boxObs?: ResizeObserver;
  private tbox?: HTMLElement;
  private atBottom = true;
  /** Lines came while the master was reading further up: "New lines ↓". */
  newBelow = false;
  /** The transcript folded (phones and narrow windows: it is a section in the page). */
  tFolded = false;
  picked = new Set<string>(['it', 'en']);
  logIt = true;
  busy = '';
  error: { code: ScribeErrorCode; detail: string } | null = null;
  notice = '';
  session: ScribeSession | null = null;
  transcript = new TranscriptState();
  devices: Record<string, 'listening' | 'connected'> = {};
  stats: { segments: number; logged: number; logErrors: number; central: boolean; queued: number } | null = null;
  /** The line whose speaker is being corrected. */
  fixing = '';
  copied = '';
  /** The AOTM Discord bot's setup command, once made (never kept: shown once). */
  discordCmd = '';
  discordExpires = '';
  discordBusy = false;
  discordError = '';
  /** The QR code drawn large (easier for a phone across the table). */
  bigQr = false;
  wsState: 'off' | 'connecting' | 'on' | 'retrying' = 'off';

  // ---- names for the scribe (scribe-names.ts)
  prefs: NamePrefs = readPrefs(null);
  gathered: Gathered = { names: [], items: [], skipped: [], over: 0 };
  namesOpen = false;
  namesState: '' | 'sending' | 'sent' | 'unsent' = '';
  advState: '' | 'loading' | 'error' = '';
  advError = '';
  /** The line whose name correction is open (`<line id>:<fix index>`). */
  fixOpen = '';
  undoError = '';
  private advNames: NameItem[] = [];
  private advFor: string | null = null;
  private advLoad?: Promise<void>;
  private namesTimer?: ReturnType<typeof setTimeout>;
  private sendingNames = false;

  private ws?: WebSocket;
  private wsRetry = 1000;
  private wsTimer?: ReturnType<typeof setTimeout>;
  private pollTimer?: ReturnType<typeof setInterval>;
  private copiedTimer?: ReturnType<typeof setTimeout>;
  private destroyed = false;

  constructor(private config: ConfigService, private liveSvc: LiveService, private zone: NgZone, private gmc: GmCentralService) {}

  get scribeUrl(): string { return this.config.config.scribe?.url || ''; }
  get running(): boolean { return !!this.session; }
  /** Whether there is a transcript to show: the scribe runs, or its lines are still on the page. */
  get showTranscript(): boolean { return this.running || this.transcript.lines.length > 0; }
  /** The lines so far: the scribe's count, or those on the page when it has not caught up yet. */
  get lineCount(): number { return Math.max(this.stats?.segments ?? 0, this.transcript.lines.length); }
  private get foldKey() { return `aotm:scribe-tfold:${this.partyId}`; }
  private get key() { return `aotm:scribe:${this.partyId}`; }
  private get openKey() { return `aotm:scribe-open:${this.partyId}`; }
  private get namesKey() { return `aotm:scribe-names:${this.partyId}`; }

  ngOnChanges(ch: SimpleChanges) {
    if (ch['partyId']) {
      try { this.prefs = readPrefs(localStorage.getItem(this.namesKey)); } catch { this.prefs = readPrefs(null); }
    }
    if (ch['partyId'] || (ch['live'] && !this.session)) this.restore();
    if (ch['adventure'] && (this.adventure?.id || '') !== (this.advFor ?? '') && (this.session || this.namesOpen)) this.loadAdventureNames();
    if (ch['npcNames'] || ch['characters'] || ch['partyId']) this.namesChanged();
  }

  /** A session this device started before a reload: picked up again if the scribe still has it. */
  private async restore() {
    try { this.open = localStorage.getItem(this.openKey) !== '0'; } catch { this.open = true; }
    try { this.tFolded = localStorage.getItem(this.foldKey) === '1'; } catch { this.tFolded = false; }
    let saved: ScribeSession | null = null;
    try { saved = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { saved = null; }
    if (!saved?.session || this.session) return;
    try {
      const st = await scribeStatus(saved);
      this.session = saved;
      this.take(st);
      this.connect();
      this.poll();
      this.loadAdventureNames();
    } catch (e) {
      if (e instanceof ScribeError && e.code === 'ended') {
        this.forget();
        this.notice = t('scribe.endedWhileAway');
      } else {
        // The scribe can't be reached now: keep the session, try again with the poll.
        this.session = saved;
        this.error = { code: 'down', detail: '' };
        this.poll();
      }
    }
  }

  toggleFold() {
    this.tFolded = !this.tFolded;
    try { localStorage.setItem(this.foldKey, this.tFolded ? '1' : '0'); } catch { /* fine */ }
    if (!this.tFolded) setTimeout(() => this.toBottom());
  }

  /** "Scribe settings": the panel with the microphone, the seats and the names (opened if it was hidden). */
  goControls() {
    if (!this.open) this.toggleOpen();
    setTimeout(() => document.getElementById('scribe-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    // the panel it went to, marked for a moment
    this.flash = true;
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => (this.flash = false), 1800);
  }
  flash = false;
  private flashTimer?: ReturnType<typeof setTimeout>;

  onLinesScroll() {
    const el = this.tbox;
    // the scroll this page made itself (to the newest line) says nothing of where the master reads
    if (!el || this.autoScroll) return;
    this.atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    if (this.atBottom) this.newBelow = false;
  }

  toBottom() {
    const el = this.tbox;
    if (!el) return;
    this.autoScroll = true;
    el.scrollTop = el.scrollHeight;
    this.atBottom = true;
    this.newBelow = false;
    cancelAnimationFrame(this.autoFrame);
    this.autoFrame = requestAnimationFrame(() => {
      // once more after the layout settled (a line rendered, the panel resized), then listen again
      if (this.tbox && this.atBottom) this.tbox.scrollTop = this.tbox.scrollHeight;
      this.autoFrame = requestAnimationFrame(() => (this.autoScroll = false));
    });
  }
  private autoScroll = false;
  private autoFrame = 0;

  /** After the lines changed: follow them at the bottom, or say there are new ones below. */
  private afterLines() {
    // where the master was before the line came (the browser may move the list as it renders it)
    const follow = this.atBottom;
    setTimeout(() => this.zone.run(() => {
      if (!this.tbox) return;
      if (follow) this.toBottom(); else this.newBelow = true;
    }));
  }

  toggleOpen() {
    this.open = !this.open;
    try { localStorage.setItem(this.openKey, this.open ? '1' : '0'); } catch { /* fine */ }
  }

  toggleLang(l: string) {
    if (this.picked.has(l)) this.picked.delete(l); else this.picked.add(l);
  }

  get langText(): string {
    const c = langChoice([...this.picked]);
    return c === 'auto' ? t('scribe.langAuto') : c.map((l) => t(`scribe.lang.${l}`)).join(', ');
  }

  async start() {
    const live = this.live;
    if (!live || this.busy || this.session) return;
    if (!this.scribeUrl) { this.error = { code: 'down', detail: '' }; return; }
    this.busy = t('scribe.starting');
    this.error = null;
    this.notice = '';
    try {
      const number = sessionNumber(live.st);
      // the adventure's names, if gm-central answers soon; the session starts anyway
      await Promise.race([this.loadAdventureNames(), new Promise((r) => setTimeout(r, 4000))]);
      this.recompute();
      const s = await startScribe({
        scribe: this.scribeUrl, sequencer: live.o.url, pid: live.o.pid, token: () => live.o.token(),
        lang: langChoice([...this.picked]), log: this.logIt, number, masterLabel: t('scribe.gm'),
        names: this.gathered.names, nameFix: this.prefs.fix,
      });
      this.namesState = 'sent';
      this.session = s;
      this.save();
      this.transcript = new TranscriptState();
      this.connect();
      this.poll();
      // Players' sheets learn of it from the log: session.start with the scribe's URLs (no secrets).
      try {
        await live.send('session.start', { number: s.number, transcript: { whip: s.whip, listen: s.listen } }, { to: ['table'] });
      } catch (e: any) {
        this.notice = t('scribe.notAnnounced', { why: e?.body?.why || e?.message || '' });
      }
    } catch (e) {
      this.error = e instanceof ScribeError ? { code: e.code, detail: e.detail } : { code: 'refused', detail: String((e as any)?.message || e) };
    } finally {
      this.busy = '';
    }
  }

  async stop() {
    const s = this.session;
    const live = this.live;
    if (!s || this.busy) return;
    this.busy = t('scribe.stopping');
    this.error = null;
    try {
      const r = await stopScribe(s, live?.o.url || this.liveSvc.server, () => (live ? live.o.token() : this.liveSvc.token()));
      this.notice = s.log ? t('scribe.stoppedLogged', { n: r.segments ?? this.transcript.lines.length }) : t('scribe.stopped');
      this.end();
    } catch (e) {
      this.error = e instanceof ScribeError ? { code: e.code, detail: e.detail } : { code: 'down', detail: '' };
    } finally {
      this.busy = '';
    }
  }

  /** Forgets the session on this device (it ended, or the master stopped it). */
  private end() {
    this.closeWs();
    clearInterval(this.pollTimer);
    this.forget();
    this.devices = {};
    this.stats = null;
    this.fixing = '';
    this.fixOpen = '';
    this.namesState = '';
    clearTimeout(this.namesTimer);
  }

  private forget() {
    this.session = null;
    try { localStorage.removeItem(this.key); } catch { /* fine */ }
  }

  private save() {
    try { localStorage.setItem(this.key, JSON.stringify(this.session)); } catch { /* this visit only */ }
  }

  // ------------------------------------------------------------------ status

  private poll() {
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => this.refresh(), 4000);
  }

  private async refresh() {
    const s = this.session;
    if (!s) return;
    try {
      const st = await scribeStatus(s);
      this.zone.run(() => {
        this.take(st);
        if (this.error?.code === 'down') this.error = null;
        if (!this.ws) this.connect();
        // names that could not go before (the scribe was away) go now
        if (this.namesState === 'unsent') this.syncNames(0);
      });
    } catch (e) {
      this.zone.run(() => {
        if (e instanceof ScribeError && e.code === 'ended') {
          this.end();
          this.notice = t('scribe.endedByScribe');
        } else this.error = { code: 'down', detail: '' };
      });
    }
  }

  private take(st: any) {
    this.devices = deviceStates(st);
    if (this.session && typeof st?.nameFix === 'boolean' && this.session.nameFix !== st.nameFix) {
      this.session.nameFix = st.nameFix;
      this.save();
    }
    this.stats = {
      segments: st.segments ?? 0, logged: st.logged ?? 0, logErrors: st.logErrors ?? 0, queued: st.queued ?? 0,
      central: (st.sources || []).some((x: any) => x.kind === 'central' || x.kind === 'discord-room'),
    };
  }

  deviceOf(seat: string): 'listening' | 'connected' | 'off' {
    return this.devices[seat] || 'off';
  }

  // ------------------------------------------------------------------ the live transcript

  private connect() {
    const s = this.session;
    if (!s || this.destroyed) return;
    this.closeWs();
    this.wsState = 'connecting';
    let ws: WebSocket;
    try { ws = new WebSocket(s.events); } catch { this.retryWs(); return; }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: s.control }));
    ws.onmessage = (ev) => {
      let m: any;
      try { m = JSON.parse(String(ev.data)); } catch { return; }
      this.zone.run(() => {
        if (m.t === 'welcome') { this.wsState = 'on'; this.wsRetry = 1000; }
        if (m.t === 'error') { this.error = { code: 'ended', detail: m.why || '' }; return; }
        if (this.transcript.apply(m)) {
          this.afterLines();
          if (this.transcript.ended) {
            this.end();
            this.notice = t('scribe.endedByScribe');
          }
        }
      });
    };
    ws.onclose = (ev) => this.zone.run(() => {
      if (this.ws !== ws) return;
      this.ws = undefined;
      if (!this.session || this.destroyed) { this.wsState = 'off'; return; }
      if (ev.code === 4401) { this.wsState = 'off'; return; }
      this.retryWs();
    });
    ws.onerror = () => {};
  }

  private retryWs() {
    this.wsState = 'retrying';
    clearTimeout(this.wsTimer);
    this.wsTimer = setTimeout(() => this.connect(), this.wsRetry);
    this.wsRetry = Math.min(30000, this.wsRetry * 2);
  }

  private closeWs() {
    clearTimeout(this.wsTimer);
    const ws = this.ws;
    this.ws = undefined;
    try { ws?.close(); } catch { /* gone */ }
    this.wsState = 'off';
  }

  colour(l: TranscriptLine): number { return colourOf(l.index); }

  fix(l: TranscriptLine) { this.fixing = this.fixing === l.id ? '' : l.id; }

  /** "That was Isra": the scribe relabels the line (and the rest of an unknown voice's lines). */
  correct(l: TranscriptLine, key: string) {
    this.fixing = '';
    if (!this.ws || this.ws.readyState !== 1 || key === l.key) return;
    this.ws.send(JSON.stringify(correctMessage(l.id, key)));
    this.transcript.pending(l.id, key);
  }

  labelOf(key: string): string {
    return this.transcript.seats.find((s) => s.key === key)?.label || key;
  }

  get seatsForFix() { return this.transcript.seats; }

  get lines(): TranscriptLine[] { return this.transcript.lines; }

  trackLine(_: number, l: TranscriptLine) { return l.id; }

  // ------------------------------------------------------------------ links

  /** (Master) A 30-day app token for the Discord bot, as the `/tabula setup` command to paste. */
  async makeDiscordToken() {
    const live = this.live;
    if (!live || this.discordBusy) return;
    this.discordBusy = true; this.discordError = '';
    try {
      const t = await discordSetupToken({ sequencer: live.o.url, pid: live.o.pid, token: () => live.o.token(), days: 30 });
      this.zone.run(() => { this.discordCmd = `/tabula setup token:${t.token}`; this.discordExpires = t.expires; });
    } catch (e: any) {
      this.zone.run(() => (this.discordError = e?.message || String(e)));
    } finally {
      this.zone.run(() => (this.discordBusy = false));
    }
  }

  copy(what: string, text: string) {
    navigator.clipboard?.writeText(text).then(() => {
      this.copied = what;
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => (this.copied = ''), 3000);
    }, () => (this.copied = ''));
  }

  get errorText(): string {
    if (!this.error) return '';
    return t(`scribe.err.${this.error.code}`);
  }

  // ------------------------------------------------------------------ names for the scribe

  /** Whether names are put right: this session's (when running), else the master's choice. */
  get nameFixOn(): boolean { return this.session ? this.session.nameFix !== false : this.prefs.fix; }

  setNameFix(on: boolean) {
    this.prefs = { ...this.prefs, fix: on };
    this.savePrefs();
  }

  toggleNames() {
    this.namesOpen = !this.namesOpen;
    if (this.namesOpen && this.advFor === null) this.loadAdventureNames();
  }

  addName(text: string) { this.prefs = addMine(this.prefs, text); this.savePrefs(); this.namesChanged(); }
  removeName(name: string) { this.prefs = removeMine(this.prefs, name); this.savePrefs(); this.namesChanged(); }
  skipName(name: string) { this.prefs = skipName(this.prefs, name, true); this.savePrefs(); this.namesChanged(); }
  unskipName(name: string) { this.prefs = skipName(this.prefs, name, false); this.savePrefs(); this.namesChanged(); }

  private savePrefs() {
    try { localStorage.setItem(this.namesKey, JSON.stringify(this.prefs)); } catch { /* this visit only */ }
  }

  /** The adventure's NPCs, places and factions (once per adventure; asked only when the scribe is used). */
  loadAdventureNames(): Promise<void> {
    const id = this.adventure?.id || '';
    if (this.advFor === id && this.advLoad) return this.advLoad;
    this.advFor = id;
    this.advError = '';
    if (!id || !this.gmc.enabled) {
      this.advNames = [];
      this.advState = '';
      this.namesChanged();
      return (this.advLoad = Promise.resolve());
    }
    this.advState = 'loading';
    const langs = langChoice([...this.picked]);
    this.advLoad = this.gmc.render(id, 'json', { audience: 'gm' }).then(
      (doc) => this.zone.run(() => {
        if (this.advFor !== id) return;
        this.advNames = adventureNames(doc, langs === 'auto' ? [] : langs);
        this.advState = '';
        this.namesChanged();
      }),
      (e) => this.zone.run(() => {
        if (this.advFor !== id) return;
        this.advNames = [];
        this.advState = 'error';
        this.advError = problem(e);
        // asked again the next time the editor opens or a session starts
        this.advLoad = undefined;
        this.advFor = null;
      }),
    );
    return this.advLoad;
  }

  /** The list again, and to the scribe if it changed (after a pause: a run of edits is one send). */
  private namesChanged() {
    this.recompute();
    this.syncNames(1200);
  }

  private recompute() {
    this.gathered = gatherNames({ mine: this.prefs.add, roster: this.npcNames, adventure: this.advNames, characters: this.characters, skip: this.prefs.skip });
  }

  private syncNames(delay: number) {
    const s = this.session;
    if (!s) return;
    if (sameNames(s.names, this.gathered.names)) { if (this.namesState !== 'sending') this.namesState = 'sent'; return; }
    clearTimeout(this.namesTimer);
    this.namesTimer = setTimeout(() => this.pushNames(), delay);
  }

  private async pushNames() {
    const s = this.session;
    if (!s || this.sendingNames) return;
    const names = this.gathered.names;
    this.sendingNames = true;
    this.namesState = 'sending';
    try {
      const r = await sendNames(s, names);
      this.zone.run(() => {
        if (this.session !== s) return;
        s.names = names;
        if (typeof r.nameFix === 'boolean') s.nameFix = r.nameFix;
        this.save();
        this.namesState = 'sent';
      });
    } catch {
      this.zone.run(() => { if (this.session === s) this.namesState = 'unsent'; });
    } finally {
      this.sendingNames = false;
      // edits made while it was on its way
      if (this.session === s && !sameNames(s.names, this.gathered.names) && (this.namesState as string) === 'sent') this.syncNames(300);
    }
  }

  // ------------------------------------------------------------------ name corrections in the transcript

  /** A line's pieces, kept while the line does not change (so a tap target stays the same element). */
  parts(l: TranscriptLine): TextPart[] {
    const sig = l.text + '\u0000' + (l.fixes || []).map((f) => (f.undone ? 1 : 0)).join('');
    const c = this.partsCache.get(l);
    if (c && c.sig === sig) return c.parts;
    const parts = textParts(l);
    this.partsCache.set(l, { sig, parts });
    return parts;
  }
  private partsCache = new WeakMap<TranscriptLine, { sig: string; parts: TextPart[] }>();

  /** An adventure is attached whose names are not read yet (they are when the editor opens or the scribe starts). */
  get advPending(): boolean { return !!this.adventure?.id && this.gmc.enabled && (this.advFor !== this.adventure.id || this.advState === 'loading'); }

  get anyFixes(): boolean { return this.transcript.lines.some((l) => l.fixes?.some((f) => !f.undone)); }

  get namesStateText(): string {
    if (this.namesState === 'sending') return t('scribe.names.sending');
    if (this.namesState === 'unsent') return t('scribe.names.unsent');
    return t('scribe.names.sent');
  }
  liveFixes(l: TranscriptLine): number { return liveFixes(l); }
  fixKey(l: TranscriptLine, i: number) { return `${l.id}:${i}`; }
  openFix(l: TranscriptLine, i: number) {
    const k = this.fixKey(l, i);
    this.fixOpen = this.fixOpen === k ? '' : k;
    this.undoError = '';
  }
  /** The open correction of a line, if any (as an object: index 0 is a correction too). */
  openFixOf(l: TranscriptLine): { i: number } | null {
    if (!this.fixOpen.startsWith(l.id + ':')) return null;
    const i = Number(this.fixOpen.slice(l.id.length + 1));
    return Number.isInteger(i) && l.fixes[i] && !l.fixes[i].undone ? this.openRef(i) : null;
  }
  private openRef(i: number) {
    if (this.openRefV?.i !== i) this.openRefV = { i };
    return this.openRefV;
  }
  private openRefV?: { i: number };

  /** Whether "Stop correcting to …" is offered: a name of the list (the characters' come from the party). */
  canStop(name: string): boolean { const k = nameKey(name); return this.gathered.items.some((x) => nameKey(x.name) === k); }

  /** Undoes the correction and takes its name off the list (the master's own are removed, the others left out). */
  stopName(l: TranscriptLine, fix: number) {
    const name = l.fixes[fix]?.name;
    if (!name) return;
    const k = nameKey(name);
    const item = this.gathered.items.find((x) => nameKey(x.name) === k);
    if (item?.from === 'mine') this.removeName(item.name); else if (item) this.skipName(item.name);
    this.undoFix(l, fix);
  }

  /** "Undo this correction" (`fix`) or all of a line's: the scribe sends the line back as it was heard. */
  async undoFix(l: TranscriptLine, fix?: number) {
    const s = this.session;
    if (!s) return;
    this.fixOpen = '';
    this.undoError = '';
    this.transcript.undoing(l.id, fix);
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(unfixMessage(l.id, fix)));
      return;
    }
    try {
      const m = await unfixHttp(s, l.id, fix);
      this.zone.run(() => this.transcript.apply(m));
    } catch (e: any) {
      this.zone.run(() => {
        l.undoing = undefined;
        this.undoError = t('scribe.undoFailed', { why: e?.detail || e?.message || '' });
      });
    }
  }

  ngOnDestroy() {
    clearTimeout(this.flashTimer);
    this.boxObs?.disconnect();
    cancelAnimationFrame(this.autoFrame);
    this.destroyed = true;
    clearTimeout(this.namesTimer);
    this.closeWs();
    clearInterval(this.pollTimer);
    clearTimeout(this.copiedTimer);
  }
}
