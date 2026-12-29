import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { SafetyService } from './safety.service';
import { AotmService } from '../aotm.service';
import { formLevels, Level, LEVELS, marked, smallTable, Theme, themeHint, themeName } from './safety';
import { SafetyStylesComponent } from './safety-styles.component';
import './strings';

/**
 * The session-zero survey, on a phone at the table: each theme fine / veil / line, an optional
 * note, what the master will see (and when the table is too small for that to hide who). At an open
 * table the player lands here after sitting (?then= their sheet).
 */
@Component({
  selector: 'app-safety-survey',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, StateComponent, SafetyStylesComponent],
  template: `<app-safety-styles></app-safety-styles>
    <div class="page page-narrow">
      <a class="back-link" [routerLink]="['/parties', pid]"><mat-icon aria-hidden="true">arrow_back</mat-icon> {{ partyName || ('nav.parties' | t) }}</a>
      <app-state *ngIf="error" kind="error" [text]="error" (retry)="load()"></app-state>
      <p class="loading" *ngIf="!data && !error" role="status">{{ 'state.loading' | t }}</p>
      <ng-container *ngIf="data">
        <header class="page-head"><div>
          <span class="eyebrow">{{ 'safety.surveyEyebrow' | t }}</span>
          <h1>{{ 'safety.surveyTitle' | t }}</h1>
          <p class="lede">{{ 'safety.surveyLede' | t }}</p>
        </div></header>

        <p class="notice" *ngIf="!data.survey" role="note"><mat-icon aria-hidden="true">info</mat-icon><span>{{ 'safety.offHere' | t }}</span></p>
        <p class="notice" *ngIf="data.survey && data.is_master" role="note"><mat-icon aria-hidden="true">info</mat-icon><span>{{ 'safety.notSeated' | t }}</span></p>

        <ng-container *ngIf="data.survey && !data.is_master">
          <ul class="sf-legend">
            <li>{{ 'safety.veilMeans' | t }}</li>
            <li>{{ 'safety.lineMeans' | t }}</li>
          </ul>
          <div class="sf-box" data-what-master-sees>
            <h2>{{ 'safety.whatMasterSees' | t }}</h2>
            <p>{{ 'safety.whatMasterSeesText' | t: { n: data.counts_from || 3 } }}</p>
            <p class="hint">{{ 'safety.batches' | t }}</p>
            <p class="notice warn" *ngIf="small" role="note" data-small-table><mat-icon aria-hidden="true">group</mat-icon><span>{{ 'safety.' + small | t }}</span></p>
          </div>

          <form (ngSubmit)="save()">
            <div class="sf-list">
              <ng-container *ngFor="let t of themes; let i = index">
                <p class="hint" *ngIf="t.custom && (i === 0 || !themes[i - 1].custom)"><b>{{ 'safety.tableThemes' | t }}</b></p>
                <fieldset class="sf-theme" [attr.data-theme]="t.key">
                  <legend>{{ name(t) }}</legend>
                  <p class="hint" *ngIf="hint(t)">{{ hint(t) }}</p>
                  <div class="sf-seg" role="group" [attr.aria-label]="'safety.themeLegend' | t: { name: name(t) }">
                    <button type="button" *ngFor="let l of levels" [class]="'lv-' + l" [attr.aria-pressed]="levelsOf[t.key] === l"
                            (click)="levelsOf[t.key] = l" [attr.data-level]="l">{{ 'safety.level_' + l | t }}</button>
                  </div>
                </fieldset>
              </ng-container>
            </div>
            <label class="field-block">
              <span class="field-label">{{ 'safety.noteLabel' | t }}</span>
              <textarea class="sf-textarea" name="note" [(ngModel)]="note" maxlength="500" rows="3"></textarea>
              <span class="hint">{{ 'safety.noteHint' | t }}</span>
            </label>
            <div class="sf-actions">
              <button mat-flat-button color="primary" type="submit" [disabled]="busy" data-survey-save>{{ 'safety.save' | t }}</button>
              <a mat-button *ngIf="then" [routerLink]="then">{{ 'safety.skipForNow' | t }}</a>
              <button mat-button type="button" *ngIf="data.mine" (click)="clear()" [disabled]="busy">{{ 'safety.clear' | t }}</button>
            </div>
            <p class="hint">{{ 'safety.leaveNote' | t }} <a routerLink="/safety/about">{{ 'safety.about' | t }}</a></p>
          </form>
        </ng-container>
      </ng-container>
    </div>`,
})
export class SurveyComponent implements OnInit {
  pid = '';
  partyName = '';
  data: any = null;
  error = '';
  busy = false;
  themes: Theme[] = [];
  levelsOf: Record<string, Level> = {};
  note = '';
  /** Where to go after saving (an open table: the player's sheet). */
  then: string[] | null = null;
  readonly levels = LEVELS;
  private svc = inject(SafetyService);
  private i18n = inject(I18nService);
  private sb = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  private aotm = inject(AotmService);

  constructor(ar: ActivatedRoute) {
    this.pid = ar.snapshot.paramMap.get('party') || '';
    const then = ar.snapshot.queryParamMap.get('then');
    if (then && /^[A-Za-z0-9_-]{1,100}$/.test(then)) this.then = ['/parties', this.pid, then];
    this.partyName = ar.snapshot.queryParamMap.get('name') || '';
  }

  get small() { return this.data ? smallTable(this.data.seated) : null; }
  name(t: Theme) { return themeName(t, this.i18n.lang()); }
  hint(t: Theme) { return themeHint(t, this.i18n.lang()); }

  ngOnInit() {
    this.load();
    if (!this.partyName) this.aotm.getParty(this.pid).subscribe({ next: (p) => (this.partyName = p.name), error: () => {} });
  }

  load() {
    this.error = '';
    this.svc.party(this.pid, this.i18n.lang()).then((d) => {
      this.data = d;
      this.themes = d.themes || [];
      this.levelsOf = formLevels(this.themes, d.mine?.levels);
      this.note = d.mine?.note || '';
    }, (e) => (this.error = e?.status === 403 ? this.i18n.t('safety.notSeated') : errorText(e, (k, p) => this.i18n.t(k, p))));
  }

  async save() {
    this.busy = true;
    try {
      this.data = await this.svc.saveMine(this.pid, marked(this.levelsOf), this.note.trim());
      this.sb.open(this.i18n.t('safety.saved'), this.i18n.t('action.ok'), { duration: 5000 });
      this.router.navigate(this.then || ['/parties', this.pid]);
    } catch (e) {
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = false;
    }
  }

  async clear() {
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, { data: { title: this.i18n.t('safety.clearTitle'), text: this.i18n.t('safety.clearText'), confirm: this.i18n.t('safety.clear'), danger: true } }).afterClosed());
    if (!ok) return;
    this.busy = true;
    try {
      await this.svc.clearMine(this.pid);
      this.sb.open(this.i18n.t('safety.cleared'), this.i18n.t('action.ok'), { duration: 4000 });
      this.load();
    } finally {
      this.busy = false;
    }
  }
}
