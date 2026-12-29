import { Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { grouped, holdParams, Summary, SummaryRow } from './safety';
import { SafetyStylesComponent } from './safety-styles.component';
import './strings';

/**
 * The master's session-prep summary: the table's lines and veils (never who), the players'
 * notes without names, when it was last updated, and why it changes only in batches.
 */
@Component({
  selector: 'app-prep-summary',
  standalone: true,
  imports: [CommonModule, MatIconModule, TranslatePipe, LocalDatePipe, SafetyStylesComponent],
  template: `<app-safety-styles></app-safety-styles>
    <div class="sf-prep" data-prep-summary>
      <p class="muted" *ngIf="!summary">{{ 'safety.prepOff' | t }}</p>
      <ng-container *ngIf="summary">
        <p class="hint">{{ 'safety.prepLede' | t }}</p>
        <p class="muted" *ngIf="!summary.respondents" data-prep-none>{{ 'safety.prepNone' | t }}</p>
        <ng-container *ngIf="summary.respondents">
          <h3>{{ 'safety.prepLines' | t }}</h3>
          <ul *ngIf="groups.lines.length; else noLines" data-prep-lines>
            <li *ngFor="let r of groups.lines">{{ r.name }} <span class="sf-chip" *ngIf="r.custom">{{ 'safety.custom' | t }}</span>
              <span class="sf-count" *ngIf="summary.counts"> · {{ count(r) }}</span></li>
          </ul>
          <ng-template #noLines><p class="muted">{{ 'safety.prepNoLines' | t }}</p></ng-template>
          <h3>{{ 'safety.prepVeils' | t }}</h3>
          <ul *ngIf="groups.veils.length; else noVeils" data-prep-veils>
            <li *ngFor="let r of groups.veils">{{ r.name }} <span class="sf-chip" *ngIf="r.custom">{{ 'safety.custom' | t }}</span>
              <span class="sf-count" *ngIf="summary.counts"> · {{ 'safety.prepCount' | t: { n: r.veils } }}</span></li>
          </ul>
          <ng-template #noVeils><p class="muted">{{ 'safety.prepNoVeils' | t }}</p></ng-template>
          <ng-container *ngIf="summary.notes.length">
            <h3>{{ 'safety.prepNotes' | t }}</h3>
            <ul data-prep-notes><li *ngFor="let n of summary.notes">“{{ n }}”</li></ul>
          </ng-container>
        </ng-container>
        <p class="hint">
          {{ 'safety.prepFooter' | t: { n: summary.respondents } }}<ng-container *ngIf="summary.released_at"> · {{ 'safety.prepUpdated' | t: { when: (summary.released_at | ldate: 'datetime') } }}</ng-container>
          &nbsp;<span class="sf-chip" *ngIf="summary.new" data-prep-new>{{ 'safety.prepNew' | t }}</span>
        </p>
        <p class="hint" *ngIf="!summary.counts && summary.respondents">{{ 'safety.prepCountsLater' | t: { n: summary.counts_from } }}</p>
        <p class="hint">{{ 'safety.prepHold' | t: hold }} {{ 'safety.prepAsk' | t }}</p>
      </ng-container>
    </div>`,
})
export class PrepSummaryComponent {
  @Input() summary: Summary | null = null;
  private i18n = inject(I18nService);

  get groups() { return grouped(this.summary); }
  get hold() { return holdParams(this.summary?.hold_minutes || 0); }

  /** A line's count: "2 players", or "1 line, 1 veil" when some only veil it. */
  count(r: SummaryRow): string {
    return this.i18n.t('safety.prepCountLine', { lines: r.lines || 0, veils: r.veils || 0 });
  }
}
