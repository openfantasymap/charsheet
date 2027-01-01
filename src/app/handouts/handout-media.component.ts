import { Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { t as tt } from '../i18n/i18n';
import { HandoutFilesService, Resolved } from './handout-files.service';
import './strings';

/**
 * A handout's pictures and recordings, from the references the log carries (handouts.ts): each
 * `aotm-file:` reference is asked of AOTM's API for a short-lived address (only who was given it
 * gets one), an http(s) picture is shown as it is. A recording gets the browser's player.
 */
@Component({
  selector: 'app-handout-media',
  standalone: true,
  imports: [CommonModule, MatIconModule, TranslatePipe],
  template: `
    <div class="ho-media" [class.ho-compact]="compact" *ngIf="items.length">
      <ng-container *ngFor="let m of items">
        <figure *ngIf="m.r && m.r.kind === 'image'" class="ho-pic">
          <a [href]="m.r.url" target="_blank" rel="noopener noreferrer" [attr.aria-label]="'ho.openPicture' | t">
            <img [src]="m.r.url" [alt]="m.r.title || alt || ('ho.picture' | t)" loading="lazy" referrerpolicy="no-referrer" data-handout-media>
          </a>
          <figcaption *ngIf="!compact">{{ 'ho.enlarge' | t }}</figcaption>
        </figure>
        <div *ngIf="m.r && m.r.kind === 'audio'" class="ho-audio">
          <mat-icon aria-hidden="true">graphic_eq</mat-icon>
          <audio controls preload="metadata" [src]="m.r.url" [attr.aria-label]="m.r.title || alt || ('ho.recording' | t)" data-handout-audio></audio>
        </div>
        <p *ngIf="m.error" class="ho-gone" role="note"><mat-icon inline aria-hidden="true">hide_image</mat-icon> {{ m.error }}</p>
        <p *ngIf="!m.r && !m.error" class="ho-loading">{{ 'ho.loading' | t }}</p>
      </ng-container>
    </div>
  `,
  styles: [`
    .ho-media { display: flex; flex-direction: column; gap: 8px; margin: 6px 0; }
    .ho-pic { margin: 0; }
    .ho-pic img { display: block; max-width: 100%; max-height: 60vh; border-radius: 8px; border: 1px solid var(--live-line, #ccc); background: #fff; }
    .ho-compact .ho-pic img { max-height: 140px; }
    .ho-pic a { cursor: zoom-in; }
    .ho-pic figcaption { font-size: 12px; color: var(--live-muted, #666); }
    .ho-audio { display: flex; align-items: center; gap: 8px; }
    .ho-audio audio { width: 100%; max-width: 480px; min-height: 40px; }
    .ho-gone, .ho-loading { margin: 0; font-size: 14px; color: var(--live-muted, #666); }
  `],
})
export class HandoutMediaComponent implements OnChanges {
  @Input() refs: string[] = [];
  @Input() alt = '';
  @Input() compact = false;
  items: { ref: string; r?: Resolved; error?: string }[] = [];

  constructor(private files: HandoutFilesService) {}

  ngOnChanges() {
    const refs = (this.refs || []).slice(0, 8);
    if (refs.join('|') === this.items.map((i) => i.ref).join('|')) return;
    this.items = refs.map((ref) => ({ ref }));
    for (const it of this.items) {
      this.files.resolve(it.ref).then((r) => (it.r = r)).catch((e) => (it.error = e?.status === 404 ? this.gone() : this.failed()));
    }
  }

  private gone() { return tt('ho.gone'); }
  private failed() { return tt('ho.failed'); }
}
