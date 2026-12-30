import { ChangeDetectorRef, Component, Input, NgZone, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import './scribe-tavern-strings';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { LiveService } from './live.service';
import { ListenClient, ListenState, Frame } from './tabula/listen.js';
import { discordCode, meterLevel, ScribeError } from './scribe';

/** ListenClient with the last frame's level for the meter (nothing more leaves the class). */
class MeteredListen extends ListenClient {
  onLevel?: (f: Frame) => void;
  override frames(deviceMs: number, frames: Frame[]) {
    super.frames(deviceMs, frames);
    if (frames.length) this.onLevel?.(frames[frames.length - 1]);
  }
}

type Phase = 'off' | 'asking' | 'on' | 'micDenied' | 'noMic' | 'refused' | 'ended';

/**
 * "Listen for my voice" (Tabula's integrations/ttt.md §4): on a player's sheet while the party's
 * scribe runs (and on the master's view, for the master's own voice). Off until the player turns
 * it on; then the phone sends the scribe a voice-activity envelope, never audio: three numbers ten
 * times a second. A level meter, the state, and "heard you" when a line was given to this seat.
 */
@Component({
  selector: 'app-scribe-listen',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, TranslatePipe],
  templateUrl: './scribe-listen.component.html',
})
export class ScribeListenComponent implements OnChanges, OnDestroy {
  /** The session's listening socket (`transcript.listen`). */
  @Input() listen = '';
  @Input() session = '';
  @Input() pid = '';
  @Input() seat = '';
  /** The master's own device (wording; the scribe knows the master by the token). */
  @Input() master = false;

  phase: Phase = 'off';
  state: ListenState | null = null;
  level = 0;
  voice = false;
  heardText = '';
  heardPulse = false;
  hidden = false;
  why = '';
  discordOpen = false;
  discord: { code: string } | null = null;
  discordError = '';
  discordBusy = false;
  copied = false;

  private client?: MeteredListen;
  private lastHeard = 0;
  private pulseTimer?: ReturnType<typeof setTimeout>;
  private levelAt = 0;

  constructor(private liveSvc: LiveService, private zone: NgZone, private cd: ChangeDetectorRef) {}

  private get hideKey() { return `aotm:scribe-listen-hidden:${this.session}`; }

  ngOnChanges(ch: SimpleChanges) {
    if (ch['session'] || ch['listen']) {
      // A new scribe session: whatever this device did for the last one is over.
      if (ch['session'] && !ch['session'].firstChange) this.stop();
      try { this.hidden = sessionStorage.getItem(this.hideKey) === '1'; } catch { this.hidden = false; }
      if (this.phase === 'ended' || this.phase === 'refused') this.phase = 'off';
    }
  }

  get on(): boolean { return this.phase === 'on' || this.phase === 'asking'; }

  /** What the scribe says of this device, in words. */
  get statusText(): string {
    const s = this.state;
    if (this.phase === 'asking') return t('scribe.listen.asking');
    if (!s) return '';
    switch (s.state) {
      case 'connecting': return t('scribe.listen.connecting');
      case 'reconnecting': return t('scribe.listen.reconnecting');
      case 'listening': return s.receiving ? (s.central === false ? t('scribe.listen.noCentral') : t('scribe.listen.receiving')) : t('scribe.listen.waiting');
      default: return '';
    }
  }

  async start() {
    if (this.on) return;
    this.why = '';
    this.phase = 'asking';
    const c = new MeteredListen({ url: this.listen, token: this.liveSvc.token(), seat: this.master ? null : this.seat || null });
    this.client = c;
    c.onLevel = (f) => {
      // Ten frames a second; the meter needs no more than that.
      const now = Date.now();
      if (now - this.levelAt < 90) return;
      this.levelAt = now;
      this.zone.run(() => { this.level = meterLevel(f[1]); this.voice = f[0] >= 0.5; });
    };
    c.onStatus((s) => this.zone.run(() => this.onStatus(s)));
    try {
      await c.start();
      if (this.client === c && this.phase === 'asking') this.phase = 'on';
    } catch (e: any) {
      c.stop();
      if (this.client !== c) return;
      this.client = undefined;
      const name = e?.name || '';
      this.phase = name === 'NotAllowedError' || name === 'SecurityError' ? 'micDenied' : 'noMic';
      this.why = e?.message || '';
    }
  }

  private onStatus(s: ListenState) {
    this.state = s;
    if (s.state === 'ended') { this.phase = 'ended'; this.client = undefined; this.level = 0; }
    else if (s.state === 'refused') {
      this.why = s.why || '';
      // "no such session": the master stopped the scribe (or it restarted).
      this.phase = /no such session|ended/i.test(this.why) ? 'ended' : 'refused';
      this.client?.stop();
      this.client = undefined;
      this.level = 0;
    }
    if (s.last && s.last.at !== this.lastHeard) {
      this.lastHeard = s.last.at;
      this.heardText = s.last.text;
      this.heardPulse = true;
      clearTimeout(this.pulseTimer);
      this.pulseTimer = setTimeout(() => this.zone.run(() => (this.heardPulse = false)), 2500);
    }
    this.cd.markForCheck();
  }

  stop() {
    const c = this.client;
    this.client = undefined;
    c?.stop();
    if (this.phase === 'on' || this.phase === 'asking') this.phase = 'off';
    this.level = 0;
    this.voice = false;
    this.state = null;
  }

  hide(v: boolean) {
    this.hidden = v;
    try { if (v) sessionStorage.setItem(this.hideKey, '1'); else sessionStorage.removeItem(this.hideKey); } catch { /* this visit only */ }
  }

  async linkDiscord() {
    this.discordOpen = true;
    if (this.discord || this.discordBusy) return;
    this.discordBusy = true;
    this.discordError = '';
    try {
      const c = await discordCode({ listen: this.listen, sequencer: this.liveSvc.server, pid: this.pid, token: () => this.liveSvc.token(), seat: this.master ? 'master' : this.seat });
      this.discord = c ? { code: c.code } : null;
      if (!c) this.discordError = t('scribe.discord.none');
    } catch (e) {
      this.discordError = e instanceof ScribeError ? t(`scribe.err.${e.code}`) : String((e as any)?.message || e);
    } finally {
      this.discordBusy = false;
    }
  }

  copyCode() {
    if (!this.discord) return;
    navigator.clipboard?.writeText(`/tabula link code:${this.discord.code}`).then(() => (this.copied = true), () => (this.copied = false));
  }

  ngOnDestroy() {
    clearTimeout(this.pulseTimer);
    this.client?.stop();
  }
}
