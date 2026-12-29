import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { SafetyService } from './safety.service';
import { rulesText, themeName } from './safety';
import { SafetyStylesComponent } from './safety-styles.component';
import './strings';

/**
 * "My safety settings", seen only by its agent: my reports with the moderators' replies (and mine),
 * the masters I asked not to be seated with (and the switch for that list), and, for a master, the
 * limits an agency set on the tables they run (neutral: never why or who reported).
 */
@Component({
  selector: 'app-my-safety',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatSlideToggleModule, TranslatePipe, LocalDatePipe, StateComponent, SafetyStylesComponent],
  template: `<app-safety-styles></app-safety-styles>
    <div class="page page-narrow">
      <header class="page-head"><div>
        <span class="eyebrow">{{ 'safety.sectionTitle' | t }}</span>
        <h1>{{ 'title.safetyMine' | t }}</h1>
        <p class="lede">{{ 'safety.mineLede' | t }}</p>
      </div><div class="page-actions"><a mat-button routerLink="/safety/about">{{ 'safety.about' | t }}</a></div></header>
      <app-state *ngIf="error" kind="error" [text]="error" (retry)="load()"></app-state>

      <section class="section" *ngIf="mine" aria-labelledby="rep-h">
        <h2 id="rep-h">{{ 'safety.myReports' | t }}</h2>
        <p class="muted" *ngIf="!reports.length">{{ 'safety.noReports' | t }}</p>
        <div class="sf-box" *ngFor="let r of reports" style="margin-bottom: 10px" [attr.data-my-report]="r.id">
          <h3>{{ r.party_name }} <span class="sf-chip">{{ 'safety.status_' + r.status | t }}</span></h3>
          <p class="hint">{{ 'safety.about_' + r.about | t }} · {{ 'safety.modReported' | t: { date: (r.created | ldate) } }}<ng-container *ngIf="r.agency_name"> · {{ r.agency_name }}</ng-container></p>
          <p *ngIf="r.themes?.length" class="hint">{{ themeNames(r) }}</p>
          <p *ngIf="r.text" style="white-space: pre-wrap">{{ r.text }}</p>
          <ul class="sf-thread" *ngIf="r.thread?.length">
            <li *ngFor="let m of r.thread" [class.from-reporter]="m.from === 'reporter'">
              <b>{{ (m.from === 'reporter' ? 'safety.fromYou' : 'safety.fromModeration') | t }}<ng-container *ngIf="m.by"> · {{ m.by }}</ng-container></b>
              <span class="hint"> · {{ m.at | ldate: 'datetime' }}</span><br><span style="white-space: pre-wrap">{{ m.text }}</span></li>
          </ul>
          <form class="sf-actions" (ngSubmit)="reply(r)">
            <textarea class="sf-textarea" [name]="'reply-' + r.id" [(ngModel)]="replies[r.id]" rows="2" maxlength="2000" [placeholder]="'safety.replyPh' | t" [attr.aria-label]="'safety.reply' | t"></textarea>
            <button mat-stroked-button type="submit" [disabled]="busy || !(replies[r.id] || '').trim()">{{ 'safety.reply' | t }}</button>
          </form>
          <p class="hint">{{ 'safety.expires' | t: { date: (r.expires | ldate) } }}</p>
        </div>
      </section>

      <section class="section" *ngIf="mine && (mine.avoid_platform || mine.avoids.length)" aria-labelledby="avoid-h">
        <h2 id="avoid-h">{{ 'safety.avoidTitle' | t }}</h2>
        <p class="hint">{{ 'safety.avoidLede' | t }}</p>
        <p class="hint" *ngIf="!mine.avoid_platform">{{ 'safety.avoidOffPlatform' | t }}</p>
        <mat-slide-toggle [checked]="mine.avoid_on" (change)="switchAvoid($event.checked)" [disabled]="busy">{{ 'safety.avoidSwitch' | t }}</mat-slide-toggle>
        <p class="muted" *ngIf="!mine.avoids.length">{{ 'safety.avoidNone' | t }}</p>
        <ul class="rows" *ngIf="mine.avoids.length">
          <li class="row" *ngFor="let a of mine.avoids"><span class="row-main"><span class="row-title">{{ a.master_name }}</span><span class="row-sub"> · {{ a.created | ldate }}</span></span>
            <span class="row-actions"><button mat-button type="button" (click)="removeAvoid(a)" [disabled]="busy" [attr.aria-label]="'safety.avoidRemoveLabel' | t: { name: a.master_name }">{{ 'safety.avoidRemove' | t }}</button></span></li>
        </ul>
      </section>

      <section class="section" *ngIf="mine?.restrictions?.length" aria-labelledby="lim-h" data-my-limits>
        <h2 id="lim-h">{{ 'safety.myLimits' | t }}</h2>
        <ul class="plain-list"><li *ngFor="let r of mine.restrictions">{{ 'safety.myLimit' | t: { agency: r.agency_name, rules: rules(r.allow) } }} <span class="hint">· {{ r.created | ldate }}</span></li></ul>
        <p class="hint">{{ 'safety.myLimitsHint' | t }}</p>
      </section>
    </div>`,
})
export class MySafetyComponent implements OnInit {
  mine: any = null;
  reports: any[] = [];
  replies: Record<string, string> = {};
  error = '';
  busy = false;
  private svc = inject(SafetyService);
  private i18n = inject(I18nService);
  private sb = inject(MatSnackBar);

  ngOnInit() { this.load(); }

  load() {
    this.error = '';
    Promise.all([this.svc.mine(), this.svc.myReports()]).then(([m, r]) => { this.mine = m; this.reports = r; },
      (e) => (this.error = errorText(e, (k, p) => this.i18n.t(k, p))));
  }

  rules(allow: string[]) { return rulesText(allow, (k) => this.i18n.t(k)); }
  themeNames(r: any) { return (r.themes || []).map((t: any) => themeName(t, this.i18n.lang())).join(', '); }

  private async act(fn: () => Promise<any>, done?: string) {
    this.busy = true;
    try {
      await fn();
      if (done) this.sb.open(this.i18n.t(done), this.i18n.t('action.ok'), { duration: 3000 });
      this.load();
    } catch (e) {
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
    } finally {
      this.busy = false;
    }
  }

  reply(r: any) {
    const text = (this.replies[r.id] || '').trim();
    if (!text) return;
    return this.act(async () => { await this.svc.reply(r.id, text); this.replies[r.id] = ''; }, 'safety.replySent');
  }

  switchAvoid(on: boolean) { return this.act(() => this.svc.putMine(on)); }
  removeAvoid(a: any) { return this.act(() => this.svc.removeAvoid(a.id)); }
}
