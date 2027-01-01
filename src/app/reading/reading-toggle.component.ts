import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '../i18n/t.pipe';
import { ReadingService } from './reading.service';

/**
 * Easy reading's quick switch, on the pages read at length (a sheet, the master's table): a button
 * with its word, pressed while on; beside it, while on, the settings. Nothing when the server
 * turned easy reading off.
 */
@Component({
  selector: 'app-reading-toggle',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  template: `
  <ng-container *ngIf="r.available">
    <button type="button" class="rt-btn" [class.on]="r.on" (click)="r.toggle()" [attr.aria-pressed]="r.on" [attr.aria-label]="'reading.quick' | t"
      [matTooltip]="(r.on ? 'reading.quickOnTip' : 'reading.quickOffTip') | t" data-reading-toggle>
      <b class="rt-aa" aria-hidden="true">Aa</b><span>{{ 'reading.quick' | t }}</span><mat-icon class="rt-check" *ngIf="r.on" aria-hidden="true">check</mat-icon>
    </button>
    <button *ngIf="r.on" mat-icon-button type="button" class="rt-set" (click)="r.openSettings()" [attr.aria-label]="'reading.settings' | t" [matTooltip]="'reading.settings' | t" data-reading-settings>
      <mat-icon>tune</mat-icon>
    </button>
  </ng-container>
  `,
  styles: [`
  :host { display: inline-flex; align-items: center; gap: 2px; }
  .rt-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 12px 0 10px; border-radius: 20px;
    border: 1px solid var(--line-strong); background: var(--paper-raised); color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; white-space: nowrap; }
  .rt-btn:hover { border-color: var(--gold-ink); }
  .rt-btn.on { background: var(--gold-ink); border-color: var(--gold-ink); color: var(--on-accent); }
  .rt-btn mat-icon { font-size: 20px; width: 20px; height: 20px; }
  .rt-aa { font-size: 17px; line-height: 1; letter-spacing: 0; min-width: 22px; text-align: center; }
  /* a phone's sheet bar has one row: the icon (its word is in the sheet's menu too) */
  @media (max-width: 720px) { :host(.rt-compact) .rt-btn span, :host(.rt-compact) .rt-check, :host(.rt-compact) .rt-set { display: none; } :host(.rt-compact) .rt-btn { padding: 0 8px; min-width: 40px; justify-content: center; } }
  `],
})
export class ReadingToggleComponent {
  constructor(public r: ReadingService) {}
}
