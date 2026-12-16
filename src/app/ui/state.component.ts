import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';

/**
 * An empty or error state with a next action: never a blank page.
 *   <app-state icon="folder_off" [title]="…" [text]="…"><a mat-flat-button …>…</a></app-state>
 *   <app-state kind="error" [text]="…" (retry)="load()"></app-state>
 */
@Component({
  selector: 'app-state',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, TranslatePipe],
  template: `
    <div class="state" [class.error]="kind === 'error'" [attr.role]="kind === 'error' ? 'alert' : null">
      <mat-icon aria-hidden="true">{{ icon || (kind === 'error' ? 'report' : 'inbox') }}</mat-icon>
      <h2>{{ title || (kind === 'error' ? ('state.errorTitle' | t) : '') }}</h2>
      <p *ngIf="text">{{ text }}</p>
      <div class="state-actions">
        <button mat-flat-button color="primary" *ngIf="kind === 'error' && retry.observed" (click)="retry.emit()">
          <mat-icon>refresh</mat-icon> {{ 'action.retry' | t }}
        </button>
        <ng-content></ng-content>
      </div>
    </div>`,
})
export class StateComponent {
  @Input() kind: 'empty' | 'error' = 'empty';
  @Input() icon = '';
  @Input() title = '';
  @Input() text = '';
  @Output() retry = new EventEmitter<void>();
}

/** Plain words for an HTTP error: the API down is not "nothing here". */
export function errorText(e: any, t: (k: string, p?: any) => string): string {
  const status = e?.status;
  if (status === 0 || status === undefined) return t('error.offline');
  if (status === 401) return t('error.signIn');
  if (status === 403) return t('error.forbidden');
  if (status === 404) return t('error.notFound');
  if (status >= 500) return t('error.server');
  return e?.error?.detail ? String(e.error.detail) : t('error.generic');
}
