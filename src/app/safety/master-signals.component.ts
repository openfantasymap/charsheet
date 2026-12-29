import { Component, inject, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { PrepSummaryComponent } from './prep-summary.component';
import { SafetyService } from './safety.service';
import { SIGNALS } from './safety';
import { SafetyStylesComponent } from './safety-styles.component';
import './strings';

/**
 * The master's live table: the session-prep summary (folded), and the players' safety signals as
 * they arrive ("Someone asked to skip this", never who), each with "Seen". Polled every 10 s
 * while the page is visible; nothing goes through the table's log.
 */
@Component({
  selector: 'app-master-signals',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, TranslatePipe, LocalDatePipe, PrepSummaryComponent, SafetyStylesComponent],
  template: `<app-safety-styles></app-safety-styles>
    <section *ngIf="safety" [attr.aria-label]="'safety.signalsTitle' | t" data-master-signals>
      <div class="sf-incoming" *ngFor="let s of waiting" role="alert" [attr.data-incoming]="s.kind">
        <mat-icon aria-hidden="true">{{ icon(s.kind) }}</mat-icon>
        <b>{{ 'safety.sigMaster_' + s.kind | t }}</b>
        <span class="hint">{{ 'safety.sigAt' | t: { time: (s.created | ldate: 'time') } }}</span>
        <button mat-flat-button color="primary" type="button" (click)="ack(s)" [attr.aria-label]="'safety.sigAckLabel' | t: { what: ('safety.sigMaster_' + s.kind | t) }" data-ack>{{ 'safety.sigAck' | t }}</button>
      </div>
      <p class="hint" *ngIf="waiting.length">{{ 'safety.sigHowTo' | t }}</p>
      <details class="sf-box" *ngIf="safety.survey" data-master-prep>
        <summary><b>{{ 'safety.prepTitle' | t }}</b> <span class="sf-chip" *ngIf="safety.summary?.new">{{ 'safety.prepNew' | t }}</span></summary>
        <app-prep-summary [summary]="safety.summary"></app-prep-summary>
      </details>
      <details *ngIf="seen.length" class="mt">
        <summary class="hint">{{ 'safety.sigRecent' | t }} ({{ seen.length }})</summary>
        <ul class="plain-list"><li *ngFor="let s of seen" class="hint">{{ 'safety.sigMaster_' + s.kind | t }} · {{ s.created | ldate: 'time' }}</li></ul>
      </details>
    </section>`,
})
export class MasterSignalsComponent implements OnChanges, OnDestroy {
  @Input() partyId = '';
  safety: any = null;
  waiting: any[] = [];
  seen: any[] = [];
  private timer?: ReturnType<typeof setInterval>;
  private svc = inject(SafetyService);
  private i18n = inject(I18nService);

  icon(kind: string) { return SIGNALS.find((s) => s.kind === kind)?.icon || 'back_hand'; }

  ngOnChanges() {
    if (!this.partyId) return;
    this.svc.party(this.partyId, this.i18n.lang()).then((d) => {
      this.safety = d;
      if (d.signals) {
        this.refresh();
        clearInterval(this.timer);
        this.timer = setInterval(() => { if (!document.hidden) this.refresh(); }, 10000);
      }
    }, () => (this.safety = null));
  }

  async refresh() {
    try {
      const d = await this.svc.signals(this.partyId);
      this.waiting = d.signals.filter((s: any) => !s.acknowledged);
      this.seen = d.signals.filter((s: any) => s.acknowledged);
    } catch { /* next time */ }
  }

  async ack(s: any) {
    this.waiting = this.waiting.filter((x) => x.id !== s.id);
    try { await this.svc.ack(this.partyId, s.id); } catch { /* shown again on the next refresh */ }
    this.refresh();
  }

  ngOnDestroy() { clearInterval(this.timer); }
}
