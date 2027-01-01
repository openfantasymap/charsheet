import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { AotmService } from '../aotm.service';
import { SafetyService } from './safety.service';
import { ABOUT, ReportForm, reportBody, reportProblem, SIGNALS, Theme, themeName } from './safety';
import { SafetyStylesComponent } from './safety-styles.component';
import './strings';
import { OUTLINED_FIELDS } from '../ui/form-fields';

/**
 * "Report a problem with the master": to AOTM's moderators (and the officers of the agency the
 * table runs under), never to the master. Anonymous if the player likes; optionally "don't seat me
 * with this master again". Reachable after leaving the table too (any signed-in agent but the master).
 */
@Component({
  selector: 'app-safety-report',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatSelectModule, TranslatePipe, StateComponent, SafetyStylesComponent],
  providers: [OUTLINED_FIELDS],
  template: `<app-safety-styles></app-safety-styles>
    <div class="page page-narrow">
      <a class="back-link" [routerLink]="['/parties', pid]"><mat-icon aria-hidden="true">arrow_back</mat-icon> {{ party?.name || ('nav.parties' | t) }}</a>
      <app-state *ngIf="error" kind="error" [text]="error"></app-state>
      <p class="loading" *ngIf="!party && !error" role="status">{{ 'state.loading' | t }}</p>
      <ng-container *ngIf="party">
        <header class="page-head"><div>
          <span class="eyebrow">{{ 'safety.reportEyebrow' | t }}</span>
          <h1>{{ 'safety.reportTitle' | t }}</h1>
          <p class="lede">{{ 'safety.reportLede' | t }}</p>
        </div></header>

        <p class="notice" *ngIf="party.is_master" role="note"><mat-icon aria-hidden="true">info</mat-icon><span>{{ 'safety.reportMaster' | t }}</span></p>
        <p class="notice" *ngIf="!party.safety?.reports" role="note"><mat-icon aria-hidden="true">info</mat-icon><span>{{ 'safety.reportOff' | t }}</span></p>

        <div class="sf-box" *ngIf="done" role="status" data-report-done>
          <h2>{{ (done.anonymous ? 'safety.reportSentAnon' : 'safety.reportSent') | t }}</h2>
          <p *ngIf="!done.anonymous">{{ 'safety.reportFollow' | t }}</p>
          <p class="hint">{{ 'safety.reportKept' | t }}</p>
          <div class="sf-actions"><a mat-stroked-button routerLink="/safety">{{ 'safety.mySettings' | t }}</a>
            <a mat-button [routerLink]="['/parties', pid]">{{ 'action.back' | t }}</a></div>
        </div>

        <form class="card form" *ngIf="!done && !party.is_master && party.safety?.reports" (ngSubmit)="send()" data-report-form>
          <div class="sf-box">
            <p>{{ (agency ? 'safety.reportReadersAgency' : 'safety.reportReaders') | t: { agency: agency?.name } }}</p>
            <p class="hint">{{ 'safety.reportNoAuto' | t }}</p>
          </div>
          <fieldset>
            <label style="display: flex; gap: 8px; align-items: flex-start"><input type="checkbox" name="anon" [(ngModel)]="f.anonymous" data-report-anon>
              <span><b>{{ 'safety.reportAnon' | t }}</b><br><span class="hint">{{ 'safety.reportAnonHint' | t }}</span></span></label>
            <label *ngIf="avoidOn" style="display: flex; gap: 8px; align-items: flex-start"><input type="checkbox" name="avoid" [(ngModel)]="f.avoid" data-report-avoid>
              <span><b>{{ 'safety.reportAvoid' | t }}</b><br><span class="hint">{{ 'safety.reportAvoidHint' | t }}</span></span></label>
          </fieldset>
          <fieldset>
            <legend>{{ 'safety.reportAbout' | t }}</legend>
            <label class="choice-inline" *ngFor="let a of abouts" style="display: flex; gap: 8px; min-height: 40px; align-items: center">
              <input type="radio" name="about" [value]="a" [(ngModel)]="f.about" [attr.data-about]="a"> {{ 'safety.about_' + a | t }}</label>
          </fieldset>
          <fieldset *ngIf="f.about === 'line' || f.about === 'veil'">
            <legend>{{ 'safety.reportThemes' | t }}</legend>
            <div class="sf-actions">
              <label *ngFor="let t of themes" class="sf-chip" style="min-height: 36px; cursor: pointer">
                <input type="checkbox" [checked]="f.themes.includes(t.key)" (change)="pick(t.key, $any($event.target).checked)"> {{ name(t) }}</label>
            </div>
          </fieldset>
          <fieldset *ngIf="f.about === 'signal'">
            <legend>{{ 'safety.reportSignal' | t }}</legend>
            <mat-form-field>
              <mat-label>{{ 'safety.reportSignal' | t }}</mat-label>
              <mat-select name="signal" [(ngModel)]="f.signal_kind">
                <mat-option *ngFor="let s of signals" [value]="s.kind">{{ 'safety.sig_' + s.kind | t }}</mat-option>
              </mat-select>
            </mat-form-field>
          </fieldset>
          <fieldset>
            <label class="field-block"><span class="field-label">{{ 'safety.reportWhen' | t }}</span>
              <input class="sf-input" type="date" name="happened" [(ngModel)]="f.happened" [max]="today"></label>
            <label class="field-block"><span class="field-label">{{ 'safety.reportText' | t }}</span>
              <textarea class="sf-textarea" name="text" [(ngModel)]="f.text" rows="6" maxlength="3000"></textarea>
              <span class="hint">{{ 'safety.reportTextHint' | t }}</span></label>
          </fieldset>
          <p class="notice error" *ngIf="sendError" role="alert"><mat-icon aria-hidden="true">report</mat-icon>{{ sendError }}</p>
          <div class="form-actions">
            <span class="hint" *ngIf="problem">{{ problem | t }}</span>
            <button mat-flat-button color="primary" type="submit" [disabled]="!!problem || busy" data-report-send>{{ 'safety.reportSend' | t }}</button>
          </div>
          <p class="hint">{{ 'safety.reportKept' | t }} <a routerLink="/safety/about">{{ 'safety.about' | t }}</a></p>
        </form>
      </ng-container>
    </div>`,
})
export class ReportComponent implements OnInit {
  pid = '';
  party: any = null;
  themes: Theme[] = [];
  agency: any = null;
  avoidOn = true;
  error = '';
  sendError = '';
  busy = false;
  done: any = null;
  f: ReportForm = { about: '', themes: [], signal_kind: '', happened: '', text: '', anonymous: false, avoid: false };
  readonly abouts = ABOUT;
  readonly signals = SIGNALS;
  readonly today = new Date().toISOString().slice(0, 10);
  private svc = inject(SafetyService);
  private aotm = inject(AotmService);
  private i18n = inject(I18nService);

  constructor(ar: ActivatedRoute) { this.pid = ar.snapshot.paramMap.get('party') || ''; }

  get problem() { return reportProblem(this.f); }
  name(t: Theme) { return themeName(t, this.i18n.lang()); }

  ngOnInit() {
    this.aotm.getParty(this.pid).subscribe({
      next: (p) => {
        this.party = p;
        this.svc.reportForm(this.pid).then((d) => {
          this.themes = d.themes || [];
          this.agency = d.agency;
          this.avoidOn = !!d.avoid;
        }, () => {});
      },
      error: (e) => (this.error = errorText(e, (k, x) => this.i18n.t(k, x))),
    });
  }

  pick(key: string, on: boolean) {
    this.f.themes = on ? [...this.f.themes, key] : this.f.themes.filter((k) => k !== key);
  }

  async send() {
    if (this.problem) return;
    this.busy = true;
    this.sendError = '';
    try {
      this.done = await this.svc.report(this.pid, reportBody(this.f));
      window.scrollTo?.(0, 0);
    } catch (e) {
      this.sendError = errorText(e, (k, x) => this.i18n.t(k, x));
    } finally {
      this.busy = false;
    }
  }
}
