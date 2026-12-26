import { Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { GmCentralService } from './gm-central.service';
import './strings';

/**
 * On the master's view: the party's attached adventure (gm-central's `GET /parties/{id}/adventure`)
 * with "Open in the workshop" and "Show the players' view"; with none, a way to the Adventures page.
 * Call `refresh()` when the log says an adventure was attached.
 */
@Component({
  selector: 'app-adventure-link',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <section class="wk-live" *ngIf="enabled && state !== 'loading'" [attr.aria-label]="'live.advLabel' | t">
      <ng-container *ngIf="adventure as a; else none">
        <mat-icon aria-hidden="true">auto_stories</mat-icon>
        <div class="wk-live-text">
          <span class="eyebrow">{{ 'live.advEyebrow' | t }}</span>
          <b>{{ a.title }}</b>
          <small>{{ 'live.advHelp' | t }}</small>
        </div>
        <div class="wk-live-actions">
          <a mat-stroked-button [routerLink]="['/adventures', a.id]" [queryParams]="{ party: partyId }" data-open-workshop><mat-icon>edit_note</mat-icon> {{ 'live.openWorkshop' | t }}</a>
          <a mat-button [routerLink]="['/adventures', a.id]" [queryParams]="{ party: partyId, view: 'players' }" data-players-view><mat-icon>visibility</mat-icon> {{ 'live.playersView' | t }}</a>
        </div>
      </ng-container>
      <ng-template #none>
        <mat-icon aria-hidden="true">auto_stories</mat-icon>
        <div class="wk-live-text">
          <span class="eyebrow">{{ 'live.advEyebrow' | t }}</span>
          <b>{{ (state === 'error' ? 'live.advUnknown' : 'live.advNone') | t }}</b>
          <small>{{ 'live.advNoneHelp' | t }}</small>
        </div>
        <div class="wk-live-actions">
          <a mat-stroked-button routerLink="/adventures" [queryParams]="{ party: partyId }"><mat-icon>auto_stories</mat-icon> {{ 'live.adventures' | t }}</a>
        </div>
      </ng-template>
    </section>`,
})
export class AdventureLinkComponent implements OnChanges {
  @Input() partyId = '';
  adventure: { id: string; title: string } | null = null;
  state: 'loading' | 'ok' | 'error' = 'loading';

  constructor(private gmc: GmCentralService) {}

  get enabled() { return this.gmc.enabled; }

  ngOnChanges() { this.refresh(); }

  async refresh() {
    if (!this.enabled || !this.partyId) return;
    try {
      this.adventure = await this.gmc.partyAdventure(this.partyId);
      this.state = 'ok';
    } catch {
      this.adventure = null;
      this.state = 'error';
    }
  }
}
