import { Component, Input, NgZone, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Subscription } from 'rxjs';
import { DiceTowerService } from '../dice-tower.service';
import { GamerulesService } from '../gamerules.service';
import { CharacterService } from '../character.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { Beyond20Hub } from './hub';
import { fromSheetRoll, fromTableRoll, messageFor, sendOn, setSendOn, shortOf, VttRoll } from './vtt';
import './vtt-strings';

/** How long Beyond20 has to hand a roll back before the sheet says it didn't. */
const ECHO_MS = 3000;

interface Last { text: string; state: 'sending' | 'passed' | 'silent' }

/**
 * "Send my rolls to my VTT (via Beyond20)" on a sheet (its own chunk: loaded only once Beyond20
 * runs in the page). Off unless the player turns it on, per character, in this browser. When on,
 * every roll made on the sheet (DiceTowerService.rolled: every rollable mode) and every roll the
 * live table asked of it (DiceTowerService.tableRolled: a requested roll, a team sheet's roll, a
 * push) goes to Beyond20 as a `rendered-roll` with the dice rolled here (vtt.ts), and Beyond20
 * shows it in the Roll20 or Foundry game chosen in its options. Beyond20 tells a sending page
 * nothing back, but it hands the roll to every custom-domain tab, this one too: that copy, known
 * by its mark, says Beyond20 took it ("Handed to Beyond20"; whether a VTT tab got it, Beyond20
 * doesn't say: it hands it back even with no VTT open); no copy within 3 s (Beyond20 told to keep
 * rolls on D&D Beyond, or not in the page), the sheet says what to check. The live table is never told again (the copy is not a D&D Beyond roll: hub.ts).
 */
@Component({
  selector: 'app-vtt-bar',
  standalone: true,
  imports: [CommonModule, RouterModule, MatIconModule, MatSlideToggleModule, TranslatePipe],
  styles: [`
    .vtt-bar { margin: 0 8px 12px; padding: 10px 14px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--paper-raised); color: var(--ink); }
    .vtt-bar.on { border-left: 4px solid var(--ok); }
    .vtt-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; }
    .vtt-row .mat-mdc-slide-toggle { font-weight: 600; }
    .vtt-how { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; margin-left: auto; }
    .vtt-how .mat-icon, .vtt-last .mat-icon { font-size: 18px; width: 18px; height: 18px; flex: none; }
    .vtt-hint { margin: 6px 0 0; font-size: 14px; color: var(--ink-2); }
    .vtt-last { display: flex; align-items: flex-start; gap: 6px; margin: 8px 0 0; font-size: 14px; color: var(--ok); }
    .vtt-last.bad { color: var(--stamp); }
    .vtt-last[data-state="sending"] { color: var(--ink-2); }
  `],
  template: `<section class="vtt-bar" [class.on]="on" [attr.aria-label]="'vtt.toggle' | t" data-vtt-bar>
      <div class="vtt-row">
        <mat-slide-toggle [checked]="on" (change)="toggle($event.checked)" data-vtt-toggle>{{ 'vtt.toggle' | t }}</mat-slide-toggle>
        <a class="vtt-how" routerLink="/ddb" fragment="vtt" data-vtt-how><mat-icon aria-hidden="true">help_outline</mat-icon>{{ 'vtt.how' | t }}</a>
      </div>
      <p class="vtt-hint" data-vtt-hint>{{ (on ? 'vtt.hintOn' : 'vtt.hintOff') | t }}</p>
      <p class="vtt-last" *ngIf="on && last" [class.bad]="last.state === 'silent'" role="status" aria-live="polite" data-vtt-last [attr.data-state]="last.state">
        <mat-icon aria-hidden="true">{{ last.state === 'passed' ? 'check_circle' : last.state === 'silent' ? 'help' : 'casino' }}</mat-icon><span>{{ last.text }}</span></p>
    </section>`,
})
export class VttBarComponent implements OnInit, OnDestroy {
  @Input() charId = '';
  /** The sheet's address, the link the VTT's message carries. */
  @Input() url = '';
  readonly hub = Beyond20Hub.get();
  on = false;
  last?: Last;
  private subs: Subscription[] = [];
  private waiting = new Map<string, { roll: string; timer: ReturnType<typeof setTimeout> }>();

  constructor(private dt: DiceTowerService, private gr: GamerulesService, private char: CharacterService, private zone: NgZone) {}

  ngOnInit() {
    this.on = sendOn(this.charId);
    this.subs.push(
      // (the dice box may emit outside Angular: the sheet's line updates at once)
      this.dt.rolled.subscribe((e: any) => { if (this.on) this.zone.run(() => this.send(fromSheetRoll(e, this.gr.rollRule))); }),
      this.dt.tableRolled.subscribe((e: any) => { if (this.on) this.zone.run(() => this.send(fromTableRoll(e?.roll, e?.title, e?.extra))); }),
      // Beyond20's copy of one of these rolls: it passed it on
      this.hub.echoes.subscribe((r: any) => this.zone.run(() => this.echo(String(r?.request?.aotm?.id || '')))),
    );
  }

  toggle(on: boolean) {
    this.on = on;
    setSendOn(this.charId, on);
    if (!on) this.last = undefined;
  }

  /** Hands a roll to Beyond20 (its documented DOM event), marked so its copy is known. */
  private send(r: VttRoll | null) {
    if (!r) return;
    if (!this.hub.connected) { this.last = { text: t('vtt.noBeyond20'), state: 'silent' }; return; }
    const id = (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`).slice(0, 40);
    const data = this.char.getData();
    const msg = messageFor(r, { name: String(data?.name || ''), cid: this.charId, url: this.url }, id);
    const roll = shortOf(r);
    this.last = { text: t('vtt.sending', { roll }), state: 'sending' };
    const timer = setTimeout(() => this.zone.run(() => {
      this.waiting.delete(id);
      this.last = { text: t('vtt.silent', { roll }), state: 'silent' };
    }), ECHO_MS);
    this.waiting.set(id, { roll, timer });
    document.dispatchEvent(new CustomEvent('Beyond20_SendMessage', { detail: [msg] }));
  }

  private echo(id: string) {
    const w = this.waiting.get(id);
    if (!w) return;
    clearTimeout(w.timer);
    this.waiting.delete(id);
    this.last = { text: t('vtt.passed', { roll: w.roll }), state: 'passed' };
  }

  ngOnDestroy() {
    for (const s of this.subs) s.unsubscribe();
    for (const w of this.waiting.values()) clearTimeout(w.timer);
  }
}
