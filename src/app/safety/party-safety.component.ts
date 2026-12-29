import { Component, inject, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText } from '../ui/state.component';
import { ConfirmDialog } from '../ui/confirm.dialog';
import { PrepSummaryComponent } from './prep-summary.component';
import { SafetyService } from './safety.service';
import { AUDIENCES, tally } from './safety';
import { SafetyStylesComponent } from './safety-styles.component';
import './strings';

/**
 * The party page's "Safety tools". A seated player: the session-zero survey (answer or change it),
 * where the buttons are during play, a quiet way to report the master or not to be seated with them
 * again. The master: the session-prep summary and the tools at this table (switches, themes of
 * their own, who the table is for).
 */
@Component({
  selector: 'app-party-safety',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatSlideToggleModule, TranslatePipe, LocalDatePipe, PrepSummaryComponent, SafetyStylesComponent],
  template: `<app-safety-styles></app-safety-styles>
    <section class="section" *ngIf="data" aria-labelledby="safety-h" data-party-safety>
      <div class="section-head">
        <h2 id="safety-h">{{ 'safety.sectionTitle' | t }}</h2>
        <a routerLink="/safety/about">{{ 'safety.about' | t }}</a>
      </div>

      <!-- a seated player -->
      <ng-container *ngIf="!data.is_master">
        <div class="sf-box" *ngIf="data.survey" data-survey-card>
          <h3>{{ 'safety.surveyCardTitle' | t }}</h3>
          <p>{{ 'safety.surveyCardText' | t }}</p>
          <p class="muted" *ngIf="!data.mine">{{ 'safety.notAnswered' | t }}</p>
          <p *ngIf="data.mine">{{ 'safety.answeredSummary' | t: mineTally }} <span class="hint">· {{ data.mine.changed | ldate }}</span></p>
          <div class="sf-actions">
            <a mat-flat-button color="primary" [routerLink]="['/safety', party.id]" data-survey-open>
              <mat-icon>checklist</mat-icon> {{ (data.mine ? 'safety.change' : 'safety.answer') | t }}</a>
          </div>
        </div>
        <p class="muted" *ngIf="!data.survey">{{ 'safety.offHere' | t }}</p>
        <p class="hint" *ngIf="data.signals"><mat-icon inline aria-hidden="true">back_hand</mat-icon> {{ 'safety.duringPlay' | t }}</p>
        <p class="hint" *ngIf="data.avoiding_master">{{ 'safety.avoiding' | t }}</p>
        <p class="sf-actions">
          <a mat-button *ngIf="data.reports" [routerLink]="['/safety', party.id, 'report']" data-report-link>{{ 'safety.reportLink' | t }}</a>
          <button mat-button type="button" *ngIf="data.platform?.avoid && !data.avoiding_master" (click)="avoid()" [disabled]="busy">{{ 'safety.avoidLink' | t }}</button>
          <a mat-button routerLink="/safety">{{ 'safety.mySettings' | t }}</a>
        </p>
      </ng-container>

      <!-- the master -->
      <ng-container *ngIf="data.is_master">
        <div class="sf-box">
          <h3>{{ 'safety.prepTitle' | t }}</h3>
          <app-prep-summary [summary]="data.survey ? data.summary : null"></app-prep-summary>
        </div>
        <details class="mt" data-safety-settings>
          <summary>{{ 'safety.settingsTitle' | t }}</summary>
          <div class="sf-list">
            <div>
              <mat-slide-toggle [checked]="data.survey" [disabled]="busy || !data.platform?.survey" (change)="toggle('survey', $event.checked)" data-toggle-survey>{{ 'safety.surveyOn' | t }}</mat-slide-toggle>
              <p class="hint">{{ 'safety.surveyOnHint' | t }}</p>
            </div>
            <div>
              <mat-slide-toggle [checked]="data.signals" [disabled]="busy || !data.platform?.signals" (change)="toggle('signals', $event.checked)">{{ 'safety.signalsOn' | t }}</mat-slide-toggle>
              <p class="hint">{{ 'safety.signalsOnHint' | t }}</p>
            </div>
            <div *ngIf="data.survey">
              <b>{{ 'safety.customTitle' | t }}</b>
              <p class="hint">{{ 'safety.customHint' | t }}</p>
              <ul class="plain-list">
                <li *ngFor="let c of data.custom_themes">{{ c.name }}
                  <button mat-button type="button" (click)="removeCustom(c)" [attr.aria-label]="'safety.customRemove' | t: { name: c.name }"><mat-icon>close</mat-icon></button></li>
              </ul>
              <form class="sf-actions" (ngSubmit)="addCustom()">
                <input class="sf-input" name="custom" [(ngModel)]="newCustom" maxlength="80" [placeholder]="'safety.customPh' | t" [attr.aria-label]="'safety.customTitle' | t">
                <button mat-stroked-button type="submit" [disabled]="busy || !newCustom.trim()">{{ 'safety.customAdd' | t }}</button>
              </form>
            </div>
            <div>
              <b>{{ 'safety.audienceTitle' | t }}</b>
              <p class="hint">{{ 'safety.audienceHint' | t }}</p>
              <div><label *ngFor="let a of audiences" class="choice-inline" style="margin-right: 14px">
                <input type="checkbox" [checked]="data.audience?.includes(a)" (change)="audience(a, $any($event.target).checked)" [disabled]="busy"> {{ 'safety.aud_' + a | t }}</label></div>
            </div>
          </div>
        </details>
      </ng-container>
    </section>`,
})
export class PartySafetyComponent implements OnChanges {
  @Input() party: any;
  data: any = null;
  busy = false;
  newCustom = '';
  readonly audiences = AUDIENCES;
  private svc = inject(SafetyService);
  private i18n = inject(I18nService);
  private sb = inject(MatSnackBar);
  private dialog = inject(MatDialog);

  get mineTally() { return tally(this.data?.mine?.levels); }

  ngOnChanges() { this.load(); }

  load() {
    if (!this.party?.id) return;
    this.svc.party(this.party.id, this.i18n.lang()).then((d) => (this.data = d), () => (this.data = null));
  }

  private async save(body: any) {
    this.busy = true;
    try {
      this.data = await this.svc.settings(this.party.id, body);
      this.sb.open(this.i18n.t('safety.settingsSaved'), this.i18n.t('action.ok'), { duration: 2500 });
    } catch (e) {
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
      this.load();
    } finally {
      this.busy = false;
    }
  }

  async toggle(what: 'survey' | 'signals', on: boolean) {
    if (what === 'survey' && !on) {
      const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, { data: { title: this.i18n.t('safety.surveyOn'), text: this.i18n.t('safety.surveyOffConfirm'), confirm: this.i18n.t('action.ok'), danger: true } }).afterClosed());
      if (!ok) { this.load(); return; }
    }
    return this.save({ [what]: on });
  }

  addCustom() {
    const name = this.newCustom.trim();
    if (!name) return;
    this.newCustom = '';
    return this.save({ custom_themes: [...(this.data.custom_themes || []), { name }] });
  }

  removeCustom(c: any) {
    return this.save({ custom_themes: (this.data.custom_themes || []).filter((x: any) => x.key !== c.key) });
  }

  audience(a: string, on: boolean) {
    const cur: string[] = this.data.audience || [];
    return this.save({ audience: on ? [...cur, a] : cur.filter((x) => x !== a) });
  }

  async avoid() {
    const name = this.party.master_name || this.i18n.t('role.master');
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialog, { data: { title: this.i18n.t('safety.avoidConfirmTitle', { name }), text: this.i18n.t('safety.avoidConfirmText'), confirm: this.i18n.t('safety.avoidConfirm') } }).afterClosed());
    if (!ok) return;
    this.busy = true;
    try {
      await this.svc.avoidMaster(this.party.id);
      this.sb.open(this.i18n.t('safety.avoidAdded'), this.i18n.t('action.ok'), { duration: 4000 });
      this.load();
    } catch (e) {
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = false;
    }
  }
}
