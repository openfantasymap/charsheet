import { Component, Input, NgZone, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { Subscription } from 'rxjs';
import { CharacterService } from '../character.service';
import { ConfigService } from '../config.service';
import { TranslatePipe, LocalDatePipe } from '../i18n/t.pipe';
import { has, t } from '../i18n/i18n';
import type { LivePlayerComponent } from '../live/live-player.component';
import {
  ABILITIES, applySnapshot, DdbLink, isSyncing, outcomeOf, requestAnswered, rollEntryId, rollOf, rollWords, snapshotChanges, TableRoll, withSync,
} from './beyond20';
import { B20Event, Beyond20Hub, ddbOn, touchOnly } from './hub';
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

interface Heard { text: string; state: string; bad?: boolean; at: number }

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

      <ul class="ddb-rolls" *ngIf="heard.length" [attr.aria-label]="'ddb.recent' | t" aria-live="polite" data-ddb-rolls>
        <li *ngFor="let h of heard"><mat-icon inline aria-hidden="true">casino</mat-icon><span>{{ h.text }}</span><span class="ddb-state" [class.bad]="h.bad">— {{ h.state }}</span></li>
      </ul>

      <div class="ddb-actions">
        <button *ngIf="editable" mat-stroked-button type="button" (click)="setSync(d.sync === false)" [disabled]="busy" data-ddb-sync>
          <mat-icon>{{ d.sync === false ? 'sync' : 'sync_disabled' }}</mat-icon>{{ (d.sync === false ? 'ddb.resume' : 'ddb.stop') | t }}</button>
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
  heard: Heard[] = [];
  private sub?: Subscription;
  private queue: Promise<void> = Promise.resolve();

  constructor(private char: CharacterService, private config: ConfigService, private zone: NgZone) {}

  get link(): DdbLink | undefined { return this.char.getData()?.ddb; }
  get atTable(): boolean { const p = this.player(); return !!p?.live && !!p.seat && p.live.status !== 'closed'; }

  ngOnInit() {
    this.on = ddbOn(this.config.config);
    if (!this.on) return;
    // Beyond20's events come from outside Angular: each one in turn, inside it.
    this.sub = this.hub.events.subscribe((e) => this.zone.run(() => { this.queue = this.queue.then(() => this.take(e)).catch((x) => console.warn('ddb', x)); }));
  }

  private async take(e: B20Event) {
    const sheet = this.char.getData();
    if (!this.editable || !isSyncing(sheet) || !e.character || e.character.id !== sheet.ddb.id) return;
    if (snapshotChanges(sheet, e.character)) {
      await this.char.replace(applySnapshot(sheet, e.character, new Date().toISOString()));
      this.onRerender?.();
      this.player()?.live?.hintSheet(this.charId);
    }
    if (e.name === 'RenderedRoll') await this.sendRoll(e.detail[0]);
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

  /** "Stop syncing" / "Sync again": saved on the sheet (the read-only fields follow). */
  async setSync(sync: boolean) {
    this.busy = true;
    try {
      await this.char.replace(withSync(this.char.getData(), sync));
      this.onRerender?.();
    } finally {
      this.busy = false;
    }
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
  }
}
