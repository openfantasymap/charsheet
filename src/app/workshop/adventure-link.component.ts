import { Component, Input, OnChanges } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { GmCentralService } from './gm-central.service';
import { AdventurePreset } from './gm-central';
import { groupPresets, ownRulesets, rulesetName } from './adv-rulesets';
import { AttachDialog } from './attach.dialog';
import './strings';
import './adv-rulesets-strings';

/**
 * On the master's view: the party's attached adventure (gm-central's `GET /parties/{id}/adventure`)
 * with "Open in the workshop" and "Show the players' view"; with none, a way to the Adventures page.
 * Call `refresh()` when the log says an adventure was attached.
 *
 * With none attached, the adventures the master may use are offered here: those for this table's
 * ruleset first (written for it, for a compatible one, or for any ruleset), then the other
 * rulesets', collapsed (gm-central's `GET /presets/adventures?ruleset=`). Templates are on the
 * Adventures page.
 */
@Component({
  selector: 'app-adventure-link',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, MatDialogModule, TranslatePipe],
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
          <a mat-stroked-button routerLink="/adventures" [queryParams]="{ party: partyId }"><mat-icon>auto_stories</mat-icon> {{ (offered.length ? 'ar.liveAll' : 'live.adventures') | t }}</a>
        </div>
        <ng-template #row let-p>
          <li [attr.data-live-preset]="p.id" [attr.data-match]="p.match">
            <span><b>{{ p.title }}</b><small class="hint"> · {{ names(p) || ('ar.match.any' | t) }}<ng-container *ngIf="p.match === 'compatible'"> · {{ 'ar.match.compatible' | t }}</ng-container></small></span>
            <button mat-stroked-button type="button" (click)="attach(p)">{{ 'ar.liveAttach' | t }}</button>
          </li>
        </ng-template>
        <ng-container *ngIf="offered.length">
          <p class="wk-live-more wk-live-for" *ngIf="rulesetTitle && groups.mine.length" data-live-ruleset>{{ 'ar.liveFor' | t: { ruleset: rulesetTitle } }}</p>
          <ul class="wk-live-list" *ngIf="groups.mine.length" [attr.aria-label]="'ar.liveTitle' | t" data-live-mine>
            <ng-container *ngFor="let p of groups.mine"><ng-container *ngTemplateOutlet="row; context: { $implicit: p }"></ng-container></ng-container>
          </ul>
          <p class="hint wk-live-more" *ngIf="!groups.mine.length">{{ 'ar.liveNone' | t }}<ng-container *ngIf="rulesetTitle"> ({{ rulesetTitle }})</ng-container></p>
          <details class="wk-live-more" *ngIf="groups.others.length" data-live-others>
            <summary>{{ 'ar.presetsOther' | t: { n: groups.others.length } }}</summary>
            <p class="hint">{{ 'ar.presetsOtherHelp' | t }}</p>
            <ul class="wk-live-list">
              <ng-container *ngFor="let p of groups.others"><ng-container *ngTemplateOutlet="row; context: { $implicit: p }"></ng-container></ng-container>
            </ul>
          </details>
        </ng-container>
      </ng-template>
    </section>`,
})
export class AdventureLinkComponent implements OnChanges {
  @Input() partyId = '';
  adventure: { id: string; title: string } | null = null;
  state: 'loading' | 'ok' | 'error' = 'loading';
  /** The catalogue adventures the master may attach (templates left out), each with how it fits the party's ruleset. */
  offered: AdventurePreset[] = [];
  /** The ruleset this table plays, in words. */
  rulesetTitle = '';

  constructor(private gmc: GmCentralService, private dialog: MatDialog) {}

  get groups() { return groupPresets(this.offered); }
  names(p: AdventurePreset) { return ownRulesets(p).map(rulesetName).join(', '); }

  /** The Attach dialog with this party picked: it says when the adventure is for another ruleset ("Attach anyway"). */
  async attach(p: AdventurePreset) {
    const r = await firstValueFrom(this.dialog.open(AttachDialog, { data: { adventureId: p.id, title: p.title, party: this.partyId }, maxWidth: '95vw', width: '520px' }).afterClosed());
    if (r?.partyId) this.refresh();
  }

  private async loadOffered() {
    try {
      const box: any = await this.gmc.compendiumSharing(this.partyId);
      const ruleset = typeof box?.ruleset === 'string' ? box.ruleset : box?.ruleset?.id;
      this.rulesetTitle = (typeof box?.ruleset === 'object' && box?.ruleset?.title) || '';
      const all = await this.gmc.presets(ruleset ? { ruleset, allRulesets: true } : {});
      this.offered = all.filter((p) => p.kind === 'adventure').map((p) => ({ ...p, match: p.match || 'any' }));
    } catch { this.offered = []; }
  }

  get enabled() { return this.gmc.enabled; }

  ngOnChanges() { this.refresh(); }

  async refresh() {
    if (!this.enabled || !this.partyId) return;
    try {
      this.adventure = await this.gmc.partyAdventure(this.partyId);
      this.state = 'ok';
      if (!this.adventure) this.loadOffered();
    } catch {
      this.adventure = null;
      this.state = 'error';
    }
  }
}
