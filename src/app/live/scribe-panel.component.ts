import { Component, Input, NgZone, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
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
import {
  colourOf, correctMessage, deviceStates, langChoice, ScribeError, ScribeErrorCode, ScribeSession, scribeStatus,
  SCRIBE_LANGS, sessionNumber, startScribe, stopScribe, TranscriptLine, TranscriptState,
} from './scribe';

/**
 * The scribe on the master's view (Tabula's integrations/ttt.md §1, §6): start or stop it with
 * the table's languages and whether the transcript is logged; while it runs, the QR code for
 * TTT (the phone in the middle of the table) with Copy link, each seat's listen link and whether
 * its device listens, and the live transcript, where a tap on a speaker corrects it.
 */
@Component({
  selector: 'app-scribe-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, QRCodeModule, TranslatePipe, ScribeListenComponent],
  templateUrl: './scribe-panel.component.html',
})
export class ScribePanelComponent implements OnChanges, OnDestroy {
  @Input() live?: LiveTable;
  @Input() partyId = '';

  readonly langs = SCRIBE_LANGS;
  open = true;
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
  /** The QR code drawn large (easier for a phone across the table). */
  bigQr = false;
  wsState: 'off' | 'connecting' | 'on' | 'retrying' = 'off';

  private ws?: WebSocket;
  private wsRetry = 1000;
  private wsTimer?: ReturnType<typeof setTimeout>;
  private pollTimer?: ReturnType<typeof setInterval>;
  private copiedTimer?: ReturnType<typeof setTimeout>;
  private destroyed = false;

  constructor(private config: ConfigService, private liveSvc: LiveService, private zone: NgZone) {}

  get scribeUrl(): string { return this.config.config.scribe?.url || ''; }
  get running(): boolean { return !!this.session; }
  private get key() { return `aotm:scribe:${this.partyId}`; }
  private get openKey() { return `aotm:scribe-open:${this.partyId}`; }

  ngOnChanges(ch: SimpleChanges) {
    if (ch['partyId'] || (ch['live'] && !this.session)) this.restore();
  }

  /** A session this device started before a reload: picked up again if the scribe still has it. */
  private async restore() {
    try { this.open = localStorage.getItem(this.openKey) !== '0'; } catch { this.open = true; }
    let saved: ScribeSession | null = null;
    try { saved = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { saved = null; }
    if (!saved?.session || this.session) return;
    try {
      const st = await scribeStatus(saved);
      this.session = saved;
      this.take(st);
      this.connect();
      this.poll();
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
      const s = await startScribe({
        scribe: this.scribeUrl, sequencer: live.o.url, pid: live.o.pid, token: () => live.o.token(),
        lang: langChoice([...this.picked]), log: this.logIt, number, masterLabel: t('scribe.gm'),
      });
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
        if (this.transcript.apply(m) && this.transcript.ended) {
          this.end();
          this.notice = t('scribe.endedByScribe');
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

  ngOnDestroy() {
    this.destroyed = true;
    this.closeWs();
    clearInterval(this.pollTimer);
    clearTimeout(this.copiedTimer);
  }
}
