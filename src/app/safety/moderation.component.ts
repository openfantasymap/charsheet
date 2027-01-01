import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { errorText, StateComponent } from '../ui/state.component';
import { SafetyService } from './safety.service';
import { RULES, rulesText, themeName } from './safety';
import { SafetyStylesComponent } from './safety-styles.component';
import './strings';
import { OUTLINED_FIELDS } from '../ui/form-fields';

/**
 * The safety moderation queue (/safety/moderation; /admin/safety for the administration panel):
 * the platform's moderators see every report, an agency's officers those about tables run under
 * their agency. Mark reviewed or acted on, keep a note, write to the reporter in-app, limit a
 * master's tables; officers list and detach their agency's tables. Never a player's survey.
 */
@Component({
  selector: 'app-safety-moderation',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatSelectModule, MatSlideToggleModule, TranslatePipe, LocalDatePipe, StateComponent, SafetyStylesComponent],
  providers: [OUTLINED_FIELDS],
  template: `<app-safety-styles></app-safety-styles>
    <div class="page">
      <header class="page-head"><div>
        <span class="eyebrow">{{ 'safety.modEyebrow' | t }}</span>
        <h1>{{ 'safety.modTitle' | t }}</h1>
        <p class="lede">{{ 'safety.modLede' | t }}</p>
      </div></header>
      <p class="loading" *ngIf="!who && !error" role="status">{{ 'state.loading' | t }}</p>
      <app-state *ngIf="error" kind="error" [text]="error"></app-state>
      <app-state *ngIf="who && !who.moderator" kind="error" icon="lock" [text]="'safety.modForbidden' | t"></app-state>

      <ng-container *ngIf="who?.moderator">
        <p class="hint">{{ who.admin ? ('safety.modScopeAdmin' | t) : ('safety.modScopeOfficer' | t: { agencies: agencyNames }) }}
          <ng-container *ngIf="stats"> · {{ 'safety.modStats' | t: { avoids: stats.avoids, players: stats.players_avoiding, restrictions: stats.restrictions } }}</ng-container></p>
        <div class="sf-tabs" role="group">
          <button mat-button type="button" *ngFor="let tb of tabs" [attr.aria-pressed]="tab === tb" (click)="go(tb)">{{ 'safety.modTab' + cap(tb) | t }}</button>
        </div>

        <!-- reports -->
        <ng-container *ngIf="tab === 'reports'">
          <div class="sf-tabs" role="group">
            <button mat-stroked-button type="button" [attr.aria-pressed]="status === ''" (click)="filter('')">{{ 'safety.modAll' | t }}</button>
            <button mat-stroked-button type="button" *ngFor="let s of statuses" [attr.aria-pressed]="status === s" (click)="filter(s)">{{ 'safety.status_' + s | t }} ({{ queue?.counts?.[s] || 0 }})</button>
          </div>
          <p class="muted" *ngIf="queue && !queue.reports.length">{{ 'safety.modNone' | t }}</p>
          <article class="sf-box" *ngFor="let r of queue?.reports" style="margin-bottom: 14px" [attr.data-mod-report]="r.id">
            <h2>{{ r.party_name }} <span class="sf-chip">{{ 'safety.status_' + r.status | t }}</span> <span class="sf-chip" *ngIf="r.agency_name">{{ r.agency_name }}</span></h2>
            <p class="hint">{{ 'safety.modReported' | t: { date: (r.created | ldate) } }}<ng-container *ngIf="r.happened"> · {{ 'safety.modHappened' | t: { date: (r.happened | ldate) } }}</ng-container> · {{ 'safety.type_' + (r.party_type || 'private') | t }}</p>
            <p><b>{{ 'safety.modMaster' | t: { name: r.master_name } }}</b> · {{ (r.anonymous ? 'safety.modAnon' : 'safety.modReporter') | t: { name: r.reporter_name } }}
              <span class="hint">({{ (r.was_seated ? 'safety.modSeated' : 'safety.modNotSeated') | t }})</span></p>
            <p><b>{{ 'safety.about_' + r.about | t }}</b><ng-container *ngIf="r.signal_kind"> · {{ 'safety.sig_' + r.signal_kind | t }}</ng-container></p>
            <p *ngIf="r.text" style="white-space: pre-wrap">{{ r.text }}</p>
            <p class="hint" *ngIf="r.avoid">{{ 'safety.modAvoid' | t }}</p>
            <details>
              <summary>{{ 'safety.modEvidence' | t }}</summary>
              <ul class="plain-list">
                <li *ngFor="let t of r.evidence?.themes">{{ 'safety.modEvidenceTheme' | t: { name: themeOf(r, t.key), level: ('safety.modLevel_' + t.in_summary | t) } }}</li>
                <li>{{ r.evidence?.master_last_looked ? ('safety.modLastLooked' | t: { when: (r.evidence.master_last_looked | ldate: 'datetime') }) : ('safety.modNeverLooked' | t) }}</li>
              </ul>
              <ng-container *ngIf="r.evidence?.signals?.length">
                <b>{{ 'safety.modSignals' | t }}</b>
                <ul class="plain-list"><li *ngFor="let s of r.evidence.signals">{{ 'safety.sig_' + s.kind | t }} · {{ s.created | ldate: 'datetime' }} · {{ s.acknowledged_at ? ('safety.modSignalAck' | t: { when: (s.acknowledged_at | ldate: 'time') }) : ('safety.modSignalNoAck' | t) }}</li></ul>
              </ng-container>
            </details>
            <ul class="sf-thread" *ngIf="r.thread?.length">
              <li *ngFor="let m of r.thread" [class.from-reporter]="m.from === 'reporter'"><b>{{ (m.from === 'reporter' ? 'safety.fromReporter' : 'safety.fromModeration') | t }}<ng-container *ngIf="m.by"> · {{ m.by }}</ng-container></b>
                <span class="hint"> · {{ m.at | ldate: 'datetime' }}</span><br><span style="white-space: pre-wrap">{{ m.text }}</span></li>
            </ul>
            <div class="sf-actions">
              <span class="hint">{{ 'safety.modMark' | t }}</span>
              <button mat-stroked-button type="button" *ngFor="let s of statuses" [disabled]="busy || r.status === s" (click)="handle(r, { status: s })">{{ 'safety.status_' + s | t }}</button>
            </div>
            <label class="field-block"><span class="field-label">{{ 'safety.modNote' | t }}</span>
              <textarea class="sf-textarea" [(ngModel)]="notes[r.id]" rows="2"></textarea></label>
            <div class="sf-actions"><button mat-button type="button" (click)="handle(r, { note: notes[r.id] || '' })" [disabled]="busy">{{ 'safety.modSaveNote' | t }}</button></div>
            <ng-container *ngIf="r.can_contact; else noContact">
              <label class="field-block"><span class="field-label">{{ 'safety.modMessage' | t }}</span>
                <textarea class="sf-textarea" [(ngModel)]="messages[r.id]" rows="2" maxlength="2000" [placeholder]="'safety.modMessagePh' | t"></textarea></label>
              <div class="sf-actions"><button mat-stroked-button type="button" (click)="message(r)" [disabled]="busy || !(messages[r.id] || '').trim()">{{ 'safety.modMessage' | t }}</button></div>
            </ng-container>
            <ng-template #noContact><p class="hint">{{ 'safety.modCantContact' | t }}</p></ng-template>
            <p class="hint" *ngIf="r.master_restrictions?.length">{{ 'safety.modActiveLimits' | t: { list: limitsList(r.master_restrictions) } }}</p>
            <details>
              <summary>{{ 'safety.modRestrict' | t }}</summary>
              <div class="sf-list">
                <mat-form-field>
                  <mat-label>{{ 'safety.modRestrictWhere' | t }}</mat-label>
                  <mat-select [(ngModel)]="where[r.id]">
                    <mat-option *ngIf="r.agency" [value]="r.agency">{{ 'safety.modRestrictAgency' | t: { agency: r.agency_name } }}</mat-option>
                    <mat-option *ngIf="who.admin" value="">{{ 'safety.modRestrictPlatform' | t }}</mat-option>
                  </mat-select>
                </mat-form-field>
                <fieldset class="sf-theme"><legend>{{ 'safety.modRestrictAllow' | t }}</legend>
                  <label *ngFor="let x of rules"><input type="checkbox" [checked]="(allow[r.id] || []).includes(x)" (change)="toggleRule(r.id, x, $any($event.target).checked)"> {{ 'safety.rule_' + x | t }}</label></fieldset>
                <label class="field-block"><span class="field-label">{{ 'safety.modRestrictReason' | t }}</span>
                  <textarea class="sf-textarea" [(ngModel)]="reasons[r.id]" rows="2" maxlength="2000"></textarea></label>
                <div class="sf-actions"><button mat-flat-button color="primary" type="button" (click)="restrict(r)" [disabled]="busy || !(allow[r.id] || []).length || !(reasons[r.id] || '').trim()">{{ 'safety.modRestrictDo' | t }}</button></div>
              </div>
            </details>
            <p class="hint" *ngIf="r.handled_by">{{ 'safety.modHandled' | t: { who: r.handled_by, when: (r.handled_at | ldate: 'datetime') } }}</p>
          </article>
        </ng-container>

        <!-- limits -->
        <ng-container *ngIf="tab === 'limits'">
          <p class="muted" *ngIf="!restrictions.length">{{ 'safety.modRestrictionsNone' | t }}</p>
          <ul class="rows" *ngIf="restrictions.length">
            <li class="row" *ngFor="let x of restrictions">
              <span class="row-main"><span><span class="row-title">{{ x.master_name }} · {{ x.agency_name }}</span><br>
                <span class="row-sub">{{ rules2(x.allow) }} · {{ x.created | ldate }} · {{ x.created_by }}<ng-container *ngIf="!x.active"> · {{ 'safety.modLifted' | t }}</ng-container></span><br>
                <span class="row-sub">“{{ x.reason }}”</span></span></span>
              <span class="row-actions" *ngIf="x.active">
                <input class="sf-input" [(ngModel)]="liftReasons[x.id]" [placeholder]="'safety.modLiftReason' | t" [attr.aria-label]="'safety.modLiftReason' | t">
                <button mat-button type="button" (click)="lift(x)" [disabled]="busy || !(liftReasons[x.id] || '').trim()">{{ 'safety.modLift' | t }}</button></span>
            </li>
          </ul>
        </ng-container>

        <!-- an agency's tables -->
        <ng-container *ngIf="tab === 'tables'">
          <section class="section" *ngFor="let a of who.agencies">
            <h2>{{ 'safety.modTablesTitle' | t: { agency: a.name } }}</h2>
            <mat-slide-toggle [checked]="who.hosts?.[a.slug]" (change)="hosting(a, $event.checked)" [disabled]="busy">{{ 'safety.modHosts' | t: { agency: a.name } }}</mat-slide-toggle>
            <p class="hint">{{ 'safety.modHostsHint' | t }}</p>
            <p class="muted" *ngIf="!(tables[a.slug] || []).length">{{ 'safety.modTablesNone' | t }}</p>
            <ul class="rows" *ngIf="(tables[a.slug] || []).length">
              <li class="row" *ngFor="let p of tables[a.slug]"><span class="row-main"><span><span class="row-title">{{ p.name }}</span><br>
                <span class="row-sub">{{ 'safety.modMaster' | t: { name: p.master_name } }} · {{ 'safety.type_' + (p.type || 'private') | t }}<ng-container *ngIf="p.schedule"> · {{ p.schedule | ldate: 'datetime' }}</ng-container></span></span></span>
                <span class="row-actions"><button mat-button type="button" (click)="detach(a, p)" [disabled]="busy">{{ 'safety.modDetach' | t }}</button></span></li>
            </ul>
          </section>
        </ng-container>

        <!-- the survey's themes (admins) -->
        <ng-container *ngIf="tab === 'themes'">
          <ul class="rows">
            <li class="row" *ngFor="let th of themes">
              <span class="row-main" style="flex-wrap: wrap; gap: 6px">
                <code>{{ th.key }}</code>
                <input class="sf-input" [(ngModel)]="th.name" aria-label="EN"><input class="sf-input" [(ngModel)]="th.name_it" aria-label="IT">
                <input class="sf-input" [(ngModel)]="th.hint" aria-label="hint EN"><input class="sf-input" [(ngModel)]="th.hint_it" aria-label="hint IT">
                <label><input type="checkbox" [(ngModel)]="th.active"> {{ 'safety.modThemeActive' | t }}</label></span>
              <span class="row-actions"><button mat-button type="button" (click)="saveTheme(th)" [disabled]="busy">{{ 'safety.modThemeSave' | t }}</button></span>
            </li>
          </ul>
          <form class="sf-actions" (ngSubmit)="newTheme()">
            <input class="sf-input" name="nk" [(ngModel)]="nt.key" [placeholder]="'safety.modThemeNew' | t" pattern="[a-z0-9][a-z0-9-]*">
            <input class="sf-input" name="nn" [(ngModel)]="nt.name" placeholder="EN"><input class="sf-input" name="ni" [(ngModel)]="nt.name_it" placeholder="IT">
            <button mat-stroked-button type="submit" [disabled]="busy || !nt.key || !nt.name">{{ 'safety.customAdd' | t }}</button>
          </form>
        </ng-container>
      </ng-container>
    </div>`,
})
export class ModerationComponent implements OnInit {
  who: any = null;
  error = '';
  busy = false;
  tab = 'reports';
  tabs: string[] = ['reports', 'limits'];
  status = 'open';
  queue: any = null;
  stats: any = null;
  restrictions: any[] = [];
  tables: Record<string, any[]> = {};
  themes: any[] = [];
  notes: Record<string, string> = {};
  messages: Record<string, string> = {};
  where: Record<string, string> = {};
  allow: Record<string, string[]> = {};
  reasons: Record<string, string> = {};
  liftReasons: Record<string, string> = {};
  nt: any = { key: '', name: '', name_it: '' };
  readonly statuses = ['open', 'reviewed', 'actioned'];
  readonly rules = RULES;
  private svc = inject(SafetyService);
  private i18n = inject(I18nService);
  private sb = inject(MatSnackBar);

  get agencyNames() { return (this.who?.agencies || []).map((a: any) => a.name).join(', '); }
  cap(s: string) { return s[0].toUpperCase() + s.slice(1); }
  rules2(allow: string[]) { return rulesText(allow, (k) => this.i18n.t(k)); }
  limitsList(xs: any[]) { return xs.map((x) => `${x.agency_name}: ${this.rules2(x.allow)}`).join('; '); }
  themeOf(r: any, key: string) { const t = (r.themes || []).find((x: any) => x.key === key); return t ? themeName(t, this.i18n.lang()) : key; }

  async ngOnInit() {
    try {
      this.who = await this.svc.moderator();
    } catch (e) {
      this.error = errorText(e, (k, p) => this.i18n.t(k, p));
      return;
    }
    if (!this.who.moderator) return;
    if (this.who.agencies?.length) this.tabs.push('tables');
    if (this.who.admin) { this.tabs.push('themes'); this.svc.stats().then((s) => (this.stats = s), () => {}); }
    this.loadQueue();
  }

  go(tb: string) {
    this.tab = tb;
    if (tb === 'reports') this.loadQueue();
    if (tb === 'limits') this.svc.restrictions().then((r) => (this.restrictions = r), () => {});
    if (tb === 'tables') for (const a of this.who.agencies) this.svc.tables(a.slug).then((t) => (this.tables[a.slug] = t), () => {});
    if (tb === 'themes') this.svc.themes().then((t) => (this.themes = t), () => {});
  }

  filter(s: string) { this.status = s; this.loadQueue(); }

  loadQueue() {
    this.svc.queue(this.status).then((q) => {
      this.queue = q;
      for (const r of q.reports) {
        this.notes[r.id] ??= r.moderator_note || '';
        this.where[r.id] ??= r.agency && !this.who.admin ? r.agency : r.agency || '';
      }
    }, (e) => (this.error = errorText(e, (k, p) => this.i18n.t(k, p))));
  }

  toggleRule(id: string, rule: string, on: boolean) {
    const cur = this.allow[id] || [];
    this.allow[id] = on ? [...cur, rule] : cur.filter((x) => x !== rule);
  }

  private async act(fn: () => Promise<any>, done = 'safety.settingsSaved') {
    this.busy = true;
    try {
      const out = await fn();
      this.sb.open(this.i18n.t(done), this.i18n.t('action.ok'), { duration: 3000 });
      return out;
    } catch (e) {
      this.sb.open(errorText(e, (k, p) => this.i18n.t(k, p)), this.i18n.t('action.ok'), { duration: 6000 });
      return null;
    } finally {
      this.busy = false;
    }
  }

  async handle(r: any, body: any) { if (await this.act(() => this.svc.handle(r.id, body))) this.loadQueue(); }

  async message(r: any) {
    const text = (this.messages[r.id] || '').trim();
    if (await this.act(() => this.svc.message(r.id, text))) { this.messages[r.id] = ''; this.loadQueue(); }
  }

  async restrict(r: any) {
    const out = await this.act(() => this.svc.restrict({ report: r.id, agency: this.where[r.id] || null, allow: this.allow[r.id], reason: this.reasons[r.id].trim() }), 'safety.modRestricted');
    if (out) {
      if (out.tables_breaking?.length) this.sb.open(this.i18n.t('safety.modBreaking', { list: out.tables_breaking.map((t: any) => t.name).join(', ') }), this.i18n.t('action.ok'), { duration: 10000 });
      this.allow[r.id] = []; this.reasons[r.id] = '';
      this.loadQueue();
    }
  }

  async lift(x: any) {
    if (await this.act(() => this.svc.changeRestriction(x.id, { lift: true, reason: this.liftReasons[x.id].trim() }), 'safety.modLifted')) this.go('limits');
  }

  async hosting(a: any, on: boolean) {
    if (await this.act(() => this.svc.hosting(a.slug, on))) this.who.hosts = { ...(this.who.hosts || {}), [a.slug]: on };
  }

  async detach(a: any, p: any) { if (await this.act(() => this.svc.detach(p.id))) this.go('tables'); }

  async saveTheme(th: any) { await this.act(() => this.svc.putTheme(th.key, th)); }

  async newTheme() {
    const order = Math.max(0, ...this.themes.map((t) => t.order || 0)) + 10;
    if (await this.act(() => this.svc.putTheme(this.nt.key.trim(), { ...this.nt, order, active: true }))) {
      this.nt = { key: '', name: '', name_it: '' };
      this.go('themes');
    }
  }
}
