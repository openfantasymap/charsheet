import { Component, inject, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText } from '../ui/state.component';
import { SafetyService } from './safety.service';
import { SIGNALS } from './safety';
import { SafetyStylesComponent } from './safety-styles.component';
import './strings';

/**
 * The player's safety buttons on their sheet at a party: skip this (the X-card), pause, slow down,
 * rewind, fast-forward. One press sends it to the master over AOTM's API, without a name or a
 * seat, never through the table's log; the player sees when the master has seen it.
 */
@Component({
  selector: 'app-player-signals',
  standalone: true,
  imports: [CommonModule, RouterModule, MatIconModule, TranslatePipe, SafetyStylesComponent],
  template: `<app-safety-styles></app-safety-styles>
    <details class="sf-signals" *ngIf="on" [open]="open" (toggle)="open = $any($event.target).open" data-player-signals>
      <summary><mat-icon aria-hidden="true">back_hand</mat-icon> {{ 'safety.signalsOpen' | t }}</summary>
      <p class="hint">{{ 'safety.signalsLede' | t }}</p>
      <div class="sf-sig-grid">
        <button type="button" *ngFor="let s of signals" class="sf-sig" [class.sf-x]="s.kind === 'skip'" (click)="send(s.kind)" [disabled]="busy" [attr.data-signal]="s.kind">
          <b><mat-icon aria-hidden="true">{{ s.icon }}</mat-icon>{{ 'safety.sig_' + s.kind | t }}</b>
          <small>{{ 'safety.sigHint_' + s.kind | t }}</small>
        </button>
      </div>
      <p class="notice" *ngIf="last" role="status" aria-live="polite" data-signal-status>
        <mat-icon aria-hidden="true">{{ last.acknowledged ? 'done_all' : 'done' }}</mat-icon>
        <span>{{ (last.acknowledged ? 'safety.seen' : 'safety.sent') | t: { what: ('safety.sigMaster_' + last.kind | t) } }}</span>
      </p>
      <p class="notice error" *ngIf="problem" role="alert"><mat-icon aria-hidden="true">info</mat-icon><span>{{ problem }}</span></p>
      <p class="hint">{{ 'safety.notInLog' | t }} <a routerLink="/safety/about">{{ 'safety.about' | t }}</a></p>
    </details>`,
})
export class PlayerSignalsComponent implements OnChanges, OnDestroy {
  @Input() partyId = '';
  /** The party as party_out sends it (its `safety` flags). */
  @Input() party: any;
  readonly signals = SIGNALS;
  open = false;
  busy = false;
  last: any = null;
  problem = '';
  private poll?: ReturnType<typeof setInterval>;
  private polls = 0;
  private svc = inject(SafetyService);
  private i18n = inject(I18nService);

  get on(): boolean { return !!this.party?.safety?.signals; }

  ngOnChanges() { /* the inputs say whether it shows */ }

  async send(kind: string) {
    this.busy = true;
    this.problem = '';
    try {
      this.last = await this.svc.sendSignal(this.partyId, kind);
      this.watch();
    } catch (e: any) {
      this.problem = e?.status === 429 ? String(e?.error?.detail || this.i18n.t('safety.tooSoon')) : errorText(e, (k, p) => this.i18n.t(k, p));
    } finally {
      // a moment before the next press, so a double tap sends one
      setTimeout(() => (this.busy = false), 1500);
    }
  }

  /** Every 8 s for up to 10 minutes: has the master seen it? */
  private watch() {
    clearInterval(this.poll);
    this.polls = 0;
    this.poll = setInterval(async () => {
      if (!this.last || this.last.acknowledged || ++this.polls > 75) { clearInterval(this.poll); return; }
      try { this.last = await this.svc.signal(this.partyId, this.last.id); } catch { /* next time */ }
    }, 8000);
  }

  ngOnDestroy() { clearInterval(this.poll); }
}
