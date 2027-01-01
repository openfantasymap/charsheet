import { Component, Input, NgZone, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { Subscription } from 'rxjs';
import { CharacterService } from '../character.service';
import { ConfigService } from '../config.service';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { formatDate, has, t } from '../i18n/i18n';
import type { LivePlayerComponent } from '../live/live-player.component';
import {
  ABILITIES, applySnapshot, DdbLink, DdbSnapshot, isSyncing, outcomeOf, requestAnswered, rollEntryId, rollOf, rollWords, snapshotChanges, TableRoll, withSync,
} from './beyond20';
import { B20Event, Beyond20Hub, ddbOn, touchOnly } from './hub';
import {
  Change, Heard, heardOf, kindOfEvent, pendingOf, secondsLeft, startWait, Wait, WAIT_MS, waitHear, waitOther, waitTick,
} from './resync';
import { DdbStylesComponent } from './ddb-styles.component';
import './ddb-strings';

/** The words a roll gets in the table's log, in the current language. */
export function rollText(r: TableRoll): string {
  return rollWords(r, {
    damage: (type, n, crit, heal) => (heal ? t('ddb.w.healing', { n }) : t(crit ? 'ddb.w.damageCrit' : 'ddb.w.damage', { type, n })),
    total: (label, n) => t('ddb.w.total', { label: has(`ddb.total.${label}`) ? t(`ddb.total.${label}`) : label, n }),
    save: (save) => t('ddb.w.save', { save }),
    whisper: t('ddb.w.whisper'),
    adv: t('ddb.w.adv'),
    dis: t('ddb.w.dis'),
    from: t('ddb.w.from'),
  });
}

interface Roll { text: string; state: string; bad?: boolean; at: number }

/**
 * A character linked to D&D Beyond, on its sheet: "Linked to D&D Beyond", when it last synced, a
 * link to its D&D Beyond sheet, the numbers D&D Beyond sends (those fields are read-only on the
 * sheet), Beyond20's status, and "Stop syncing". On the player's own page it does the syncing:
 * each Beyond20 event about this character writes its numbers on the sheet (saved, and the live
 * room told, so the master's view reads it again); each roll made on D&D Beyond goes to the live
 * table as this character's roll (to the master only when Beyond20 whispers it), answering the
 * master's request for the same roll if one is open.
 */
@Component({
  selector: 'app-ddb-panel',
  standalone: true,
  imports: [CommonModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe, LocalDatePipe, DdbStylesComponent],
  // the listening part's own styles (ddb.scss is the part's shared ones)
  styles: [`
.ddb-listen { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line); }
.ddb-listen-head { margin: 0; display: flex; align-items: center; gap: 6px; color: var(--ok); }
.ddb-listen-head.off { color: var(--stamp); }
.ddb-listen-head .mat-icon { font-size: 20px; width: 20px; height: 20px; }
.ddb-listen-head b { color: var(--ink); }
.ddb-wait { margin-top: 10px; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--paper-sunk); font-size: 14px; }
.ddb-wait p { margin: 0; }
.ddb-wait p + p, .ddb-wait ol + p, .ddb-wait ul + p { margin-top: 6px; }
.ddb-wait-head { display: flex; align-items: center; gap: 8px; }
.ddb-wait-steps { margin: 6px 0 0; padding-left: 1.4em; display: grid; gap: 4px; }
.ddb-wait-ok, .ddb-wait-bad { display: flex; gap: 6px; align-items: flex-start; font-weight: 600; }
.ddb-wait-ok { color: var(--ok); }
.ddb-wait-bad { color: var(--stamp); }
.ddb-wait-ok span, .ddb-wait-bad span { color: var(--ink); }
.ddb-wait-ok .mat-icon, .ddb-wait-bad .mat-icon { font-size: 20px; width: 20px; height: 20px; flex: none; }
.ddb-spin { width: 16px; height: 16px; flex: none; border-radius: 50%; border: 2px solid var(--line-strong); border-top-color: var(--gold-deep); animation: ddb-spin 0.9s linear infinite; }
@keyframes ddb-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .ddb-spin { animation-duration: 3s; } }
  `],
  template: `<app-ddb-styles></app-ddb-styles>
    <section class="ddb-panel" *ngIf="on && link as d" [attr.aria-label]="'ddb.linked' | t" data-ddb-panel>
      <div class="ddb-top">
        <h2><mat-icon aria-hidden="true">link</mat-icon>{{ 'ddb.linked' | t }}</h2>
        <span class="ddb-chip" *ngIf="editable && !touch" [class.on]="hub.connected" role="status" data-ddb-chip [title]="(hub.connected ? 'ddb.connectedHint' : 'ddb.notDetectedHint') | t">
          <mat-icon aria-hidden="true">{{ hub.connected ? 'check_circle' : 'power_off' }}</mat-icon>{{ (hub.connected ? 'ddb.connected' : 'ddb.notDetected') | t }}</span>
        <span class="spacer"></span>
        <a mat-stroked-button [href]="d.url" target="_blank" rel="noopener noreferrer" data-ddb-open><mat-icon>open_in_new</mat-icon>{{ 'ddb.open' | t }}</a>
      </div>
      <p class="ddb-when" data-ddb-when>{{ d.syncedAt ? ('ddb.syncedAt' | t: { when: (d.syncedAt | ldate: 'datetime') }) : ('ddb.waiting' | t) }}</p>
      <p class="ddb-note" *ngIf="d.sync === false" role="status" data-ddb-stopped>{{ 'ddb.stopped' | t }}</p>

      <ul class="ddb-stats" *ngIf="d.syncedAt" data-ddb-stats>
        <li *ngIf="d.hp !== undefined"><small>{{ 'ddb.hp' | t }}</small><b>{{ d.hp }}<ng-container *ngIf="d.maxHp !== undefined"> / {{ d.maxHp }}</ng-container></b>
          <span *ngIf="d.tempHp">{{ 'ddb.temp' | t: { n: d.tempHp } }}</span></li>
        <li *ngIf="d.ac !== undefined"><small>{{ 'ddb.ac' | t }}</small><b>{{ d.ac }}</b></li>
        <li *ngIf="d.level"><small>{{ 'ddb.level' | t }}</small><b>{{ d.level }}</b> <span>{{ classes(d) }}</span></li>
        <li *ngIf="d.race"><small>{{ 'ddb.species' | t }}</small><span>{{ d.race }}</span></li>
        <li *ngIf="d.speed !== undefined"><small>{{ 'ddb.speed' | t }}</small><b>{{ d.speed }}</b></li>
        <li *ngIf="d.proficiency !== undefined"><small>{{ 'ddb.prof' | t }}</small><b>+{{ d.proficiency }}</b></li>
        <li *ngFor="let a of abilities(d)"><small>{{ a.k }}</small><b>{{ a.score }}</b> <span>({{ a.mod }})</span></li>
        <li *ngFor="let s of spells(d)"><small>{{ s.cls }} · {{ 'ddb.spellDc' | t }}</small><b>{{ s.dc }}</b><span *ngIf="s.attack !== undefined">· {{ 'ddb.spellAtk' | t }} {{ s.attack >= 0 ? '+' : '' }}{{ s.attack }}</span></li>
      </ul>
      <div class="ddb-conds" *ngIf="d.syncedAt" data-ddb-conditions>
        <span class="ddb-k">{{ 'ddb.conditions' | t }}</span>
        <span class="ddb-cond" *ngFor="let c of d.conditions || []">{{ c }}</span>
        <span class="ddb-cond" *ngIf="d.exhaustion">{{ 'ddb.exhaustion' | t: { n: d.exhaustion } }}</span>
        <span *ngIf="!(d.conditions || []).length && !d.exhaustion">{{ 'ddb.noConditions' | t }}</span>
        <a *ngIf="d.avatar" [href]="d.avatar" target="_blank" rel="noopener noreferrer" class="ddb-k">{{ 'ddb.portrait' | t }} ↗</a>
      </div>

      <ng-container *ngIf="editable && d.sync !== false">
        <p class="ddb-note">{{ 'ddb.lockedHint' | t }}</p>
        <p class="ddb-note" data-ddb-table-note>{{ (atTable ? 'ddb.atTable' : 'ddb.notAtTable') | t }}</p>
        <p class="ddb-note" *ngIf="atTable">{{ 'ddb.masterChanges' | t }}</p>
      </ng-container>

      <div class="ddb-listen" *ngIf="editable && !touch && d.sync !== false" data-ddb-listen>
        <p class="ddb-listen-head" role="status" [class.off]="!hub.connected" data-ddb-listen-head>
          <mat-icon aria-hidden="true">{{ hub.connected ? 'hearing' : 'hearing_disabled' }}</mat-icon>
          <b>{{ (hub.connected ? 'ddb.listening' : 'ddb.notListening') | t }}</b></p>
        <p class="ddb-note" *ngIf="!hub.connected" data-ddb-no-b20>{{ 'ddb.notListeningHint' | t }}</p>
        <p class="ddb-note" *ngIf="hub.connected && wait?.state !== 'waiting'" data-ddb-refresh-how>{{ 'ddb.refreshHow' | t }}</p>
        <p class="ddb-note" data-ddb-last>{{ lastText() }}</p>

        <div class="ddb-wait" *ngIf="wait as w" [attr.data-ddb-wait]="w.state" aria-live="polite">
          <ng-container *ngIf="w.state === 'waiting'">
            <p class="ddb-wait-head"><span class="ddb-spin" aria-hidden="true"></span><b data-ddb-countdown>{{ 'ddb.waitingFor' | t: { n: left } }}</b></p>
            <ol class="ddb-wait-steps"><li>{{ 'ddb.refresh1' | t }}</li><li>{{ 'ddb.refresh2' | t }}</li></ol>
            <p class="ddb-note" *ngIf="w.heard && !w.heard.whole" data-ddb-wait-partial>{{ 'ddb.waitPartial' | t }}</p>
          </ng-container>
          <ng-container *ngIf="w.state === 'heard' && w.heard as h">
            <p class="ddb-wait-ok" data-ddb-wait-result><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ resultText(h) }}</span></p>
            <p class="ddb-note" *ngIf="!h.changes.length">{{ 'ddb.unchangedHint' | t }}</p>
          </ng-container>
          <ng-container *ngIf="w.state === 'timeout'">
            <p class="ddb-wait-bad" data-ddb-wait-result><mat-icon aria-hidden="true">schedule</mat-icon><span>{{ 'ddb.timeout' | t: { s: waitSeconds } }}</span></p>
            <ul class="ddb-wait-steps"><li>{{ 'ddb.refresh1' | t }} {{ 'ddb.refresh2' | t }}</li><li>{{ 'ddb.check1' | t: { url: d.url } }}</li><li>{{ 'ddb.check2' | t }}</li></ul>
          </ng-container>
          <p class="ddb-note ddb-wait-other" *ngIf="w.other as o" data-ddb-wait-other>{{ 'ddb.waitOther' | t: { name: o.name || '—', id: o.id, mine: d.id } }}</p>
        </div>
      </div>

      <ul class="ddb-rolls" *ngIf="heard.length" [attr.aria-label]="'ddb.recent' | t" aria-live="polite" data-ddb-rolls>
        <li *ngFor="let h of heard"><mat-icon inline aria-hidden="true">casino</mat-icon><span>{{ h.text }}</span><span class="ddb-state" [class.bad]="h.bad">— {{ h.state }}</span></li>
      </ul>

      <div class="ddb-actions">
        <button *ngIf="editable" mat-stroked-button type="button" (click)="setSync(d.sync === false)" [disabled]="busy" data-ddb-sync>
          <mat-icon>{{ d.sync === false ? 'sync' : 'sync_disabled' }}</mat-icon>{{ (d.sync === false ? 'ddb.resume' : 'ddb.stop') | t }}</button>
        <button *ngIf="editable && !touch && d.sync !== false && hub.connected && wait?.state !== 'waiting'" mat-flat-button color="primary" type="button" (click)="refresh()" data-ddb-refresh>
          <mat-icon>refresh</mat-icon>{{ 'ddb.refresh' | t }}</button>
        <button *ngIf="wait?.state === 'waiting'" mat-stroked-button type="button" (click)="stopWait()" data-ddb-refresh-cancel>
          <mat-icon>close</mat-icon>{{ 'ddb.refreshCancel' | t }}</button>
        <a *ngIf="!hub.connected && editable && !touch" mat-button routerLink="/ddb" data-ddb-howto><mat-icon>help</mat-icon>{{ 'ddb.howTo' | t }}</a>
      </div>
    </section>`,
})
export class DdbPanelComponent implements OnInit, OnDestroy {
  @Input() charId = '';
  /** The player's own sheet (theirs to edit): only then does this page sync and send rolls. */
  @Input() editable = false;
  /** The live table on this page (the player's seat), if the sheet is open at one. */
  @Input() player: () => LivePlayerComponent | undefined = () => undefined;
  /** The sheet changed under the widgets: the page renders it again. */
  @Input() onRerender?: () => void;

  readonly hub = Beyond20Hub.get();
  /** A phone or a tablet: no Beyond20 there, so no chip saying it is missing. */
  readonly touch = touchOnly();
  on = true;
  busy = false;
  heard: Roll[] = [];
  /** The last thing this page heard from D&D Beyond about this character (since it opened). */
  last?: Heard;
  /** "Refresh from D&D Beyond": waiting for Beyond20 to send the whole character. */
  wait?: Wait;
  left = 0;
  readonly waitSeconds = Math.round(WAIT_MS / 1000);
  private timer?: ReturnType<typeof setInterval>;
  private sub?: Subscription;
  private queue: Promise<void> = Promise.resolve();

  constructor(private char: CharacterService, private config: ConfigService, private zone: NgZone) {}

  get link(): DdbLink | undefined { return this.char.getData()?.ddb; }
  get atTable(): boolean { const p = this.player(); return !!p?.live && !!p.seat && p.live.status !== 'closed'; }

  ngOnInit() {
    this.on = ddbOn(this.config.config);
    if (!this.on) return;
    // Beyond20's events come from outside Angular: each one in turn, inside it.
    this.sub = this.hub.events.subscribe((e) => this.zone.run(() => this.then(() => this.take(e))));
    // what Beyond20 said before this part loaded (the hub keeps it): taken now
    this.then(() => this.catchUp());
  }

  /** Beyond20's events (and the catching up) one after the other. */
  private then(f: () => Promise<void>) {
    this.queue = this.queue.then(f).catch((x) => console.warn('ddb', x));
  }

  private async take(e: B20Event) {
    const sheet = this.char.getData();
    if (!this.editable || !isSyncing(sheet) || !e.character) return;
    if (e.character.id !== sheet.ddb.id) { this.wait = waitOther(this.wait, e.character); return; }
    const kind = kindOfEvent(e.name);
    if (kind) await this.write(heardOf(kind, e.character, sheet.ddb, e.at), e.character);
    if (e.name === 'RenderedRoll') await this.sendRoll(e.detail[0]);
  }

  /** A character Beyond20 sent, written on the sheet if it changes it; what was heard, told. */
  private async write(h: Heard, snap: DdbSnapshot) {
    const sheet = this.char.getData();
    if (snapshotChanges(sheet, snap)) {
      try {
        await this.char.replace(applySnapshot(sheet, snap, new Date().toISOString()));
        this.onRerender?.();
        this.player()?.live?.hintSheet(this.charId);
      } catch (x: any) {
        h = { ...h, failed: x?.body?.why || x?.message || String(x) };
      }
    }
    this.last = h;
    this.wait = waitHear(this.wait, h);
    if (this.wait?.state !== 'waiting') this.stopTimer();
  }

  /**
   * The latest character Beyond20 told this page about (the hub keeps it) that the sheet has not
   * taken: heard before this part loaded, or while syncing was off.
   */
  private async catchUp(earlier = false) {
    const sheet = this.char.getData();
    if (!this.editable || !isSyncing(sheet)) return;
    const p = pendingOf(this.hub.seen.get(sheet.ddb.id), sheet.ddb);
    const kind = p && kindOfEvent(p.name);
    if (!p || !kind || (this.last && this.last.at >= p.at)) return;
    await this.write({ ...heardOf(kind, p.snap, sheet.ddb, p.at), ...(earlier ? { earlier: true } : {}) }, p.snap);
  }

  /** "Refresh from D&D Beyond": the way to do it, and a short wait for the whole character. */
  refresh() {
    this.stopTimer();
    this.wait = startWait(Date.now());
    this.left = secondsLeft(this.wait, Date.now());
    this.timer = setInterval(() => {
      this.wait = waitTick(this.wait, Date.now());
      this.left = secondsLeft(this.wait, Date.now());
      if (this.wait?.state !== 'waiting') this.stopTimer();
    }, 1000);
  }

  stopWait() {
    this.stopTimer();
    this.wait = undefined;
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** A roll made on D&D Beyond, as this character's roll at the live table. */
  private async sendRoll(rendered: any) {
    const r = rollOf(rendered);
    if (!r) return;
    const label = r.hidden ? t('ddb.hiddenRoll') : r.label || t('ddb.aRoll');
    const line = `${label}: ${r.total}${r.critical ? ' ★' : ''}`;
    const live = this.player()?.live; const seat = this.player()?.seat;
    if (!live || !seat || live.status === 'closed') { this.note(line, t('ddb.notSent')); return; }
    const req = requestAnswered(live.entries, seat, r.slot);
    const dc = req?.body?.dc;
    const text = rollText(r);
    try {
      await live.send('roll.result', {
        ...(req ? { request: req.id } : {}),
        seat, character: this.charId,
        check: req ? { slot: req.body.check.slot, ...(req.body.check.label ? { label: req.body.check.label } : {}) } : { slot: r.slot, label: label.slice(0, 200) },
        roll: r.roll, total: r.total, ...(dc !== undefined ? { dc } : {}), outcome: outcomeOf(r, dc),
        ...(text ? { text: text.slice(0, 2000) } : {}),
      }, { to: r.whisper ? ['master', `seat:${seat}`] : ['table'], ...(req ? { causes: [req.id] } : {}), id: rollEntryId(r, this.charId, Date.now()) });
      this.note(line, req ? t('ddb.answered') : r.whisper ? t('ddb.sentMaster') : t('ddb.sent'));
    } catch (x: any) {
      this.note(line, t('ddb.sendFailed', { why: x?.body?.why || x?.message || '' }), true);
    }
  }

  private note(text: string, state: string, bad = false) {
    this.heard = [{ text, state, bad, at: Date.now() }, ...this.heard].slice(0, 3);
  }

  /**
   * "Stop syncing" / "Sync again": saved on the sheet (the read-only fields follow). Syncing again
   * takes what Beyond20 said meanwhile, and waits for D&D Beyond as "Refresh from D&D Beyond" does
   * (nothing can be asked of it: it speaks when its page opens, when hit points or conditions change, with each roll).
   */
  async setSync(sync: boolean) {
    this.busy = true;
    try {
      await this.char.replace(withSync(this.char.getData(), sync));
      this.onRerender?.();
    } finally {
      this.busy = false;
    }
    if (!sync) { this.stopWait(); return; }
    await new Promise<void>((done) => this.then(async () => { try { await this.catchUp(true); } finally { done(); } }));
    if (this.hub.connected && !this.touch) this.refresh();
  }

  /** A changed number in words ("AC 15 → 16"). */
  changeText(c: Change): string {
    const [key, cls] = c.key.split(':');
    const label = (ABILITIES as readonly string[]).includes(key) ? key.toUpperCase() : t(`ddb.k.${key}`, { cls: cls || '' });
    const v = (x: string) => (key === 'conditions' && !x ? t('ddb.noConditions') : x);
    return c.from !== undefined ? `${label} ${v(c.from)} → ${v(c.to)}` : `${label} ${v(c.to)}`;
  }

  private list(cs: Change[]): string {
    return cs.map((c) => this.changeText(c)).join(', ');
  }

  /** "Last heard from D&D Beyond at 10:32: a roll, with the whole character. Changed here: AC 15 → 16." */
  lastText(): string {
    const h = this.last;
    if (!h) return t('ddb.lastNone');
    const head = t(h.earlier ? 'ddb.lastEarlier' : 'ddb.last', { when: formatDate(h.at, 'time'), kind: t(`ddb.kind.${h.kind}`), contents: t(h.whole ? 'ddb.whole' : 'ddb.partial') });
    if (h.failed) return `${head} ${t('ddb.syncFailed', { why: h.failed })}`;
    if (h.first) return `${head} ${t('ddb.lastFirst', { summary: this.list(h.summary) })}`;
    return `${head} ${h.changes.length ? t('ddb.lastChanged', { changes: this.list(h.changes) }) : t('ddb.lastSame')}`;
  }

  /** The end of the wait: what the whole character changed, and what it says now. */
  resultText(h: Heard): string {
    if (h.failed) return t('ddb.syncFailed', { why: h.failed });
    const summary = this.list(h.summary);
    if (!h.changes.length) return t('ddb.unchanged', { summary });
    return `${t('ddb.updated', { changes: this.list(h.changes) })}${summary ? ' ' + t('ddb.now', { summary }) : ''}`;
  }

  classes(d: DdbLink): string {
    return Object.entries(d.classes || {}).map(([n, l]) => `${n} ${l}`).join(' / ');
  }

  abilities(d: DdbLink): { k: string; score: number; mod: string }[] {
    return ABILITIES.filter((k) => d.abilities?.[k]).map((k) => { const a = d.abilities![k]!; return { k: k.toUpperCase(), score: a.score, mod: `${a.mod >= 0 ? '+' : ''}${a.mod}` }; });
  }

  spells(d: DdbLink): { cls: string; dc?: number; attack?: number }[] {
    return Object.entries(d.spells || {}).filter(([, s]) => s.dc !== undefined).map(([cls, s]) => ({ cls, dc: s.dc, attack: s.attack }));
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
    this.stopTimer();
  }
}
