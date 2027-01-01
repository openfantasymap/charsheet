import { Component, EventEmitter, Input, OnDestroy, Output, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { AdminApi, detailOf } from './admin-api';
import { codeGroups, reasonOk } from './admin';
import { PEOPLE_CSS } from './admin.styles';

/**
 * Who may award and revoke the agency's ranks and honours (its office page): the same grant and
 * revoke as "People and roles", with a reason on the trail. Granting works even when the agency
 * editor is switched off.
 */
@Component({
  selector: 'app-admin-agency-officers',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, FormsModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe, LocalDatePipe],
  styles: [PEOPLE_CSS],
  template: `
<section class="card ag-sec" aria-labelledby="ag-h-off" data-agency-officers>
  <h3 id="ag-h-off">{{ 'adm.ag.sec.officers' | t }} <span class="cp-chip">{{ officers().length }}</span></h3>
  <p class="hint">{{ 'adm.ag.officersLede' | t }} <a [routerLink]="['/agency', detail.slug, 'office']">{{ 'adm.pp.openOffice' | t }}</a></p>
  <ul class="cp-holders">
    <li *ngFor="let o of officers()">
      <div class="cp-holder-top">
        <span class="cp-who">{{ o.agent?.name || ('adm.pp.djangoUser' | t: { name: o.user }) }}</span>
        <button mat-button type="button" class="danger-btn" *ngIf="!(revoking?.id === o.id)" (click)="revoking = { id: o.id, name: o.agent?.name || o.user, reason: '', error: '' }">{{ 'adm.pp.revoke' | t }}</button>
      </div>
      <span class="cp-why"><span class="cp-code" *ngIf="o.agent">{{ code(o.agent.code) }} · </span>{{ 'adm.pp.since' | t: { when: (o.since | ldate) } }}</span>
      <form class="cp-form danger" *ngIf="revoking?.id === o.id" (ngSubmit)="revoke()">
        <b>{{ 'adm.pp.officerRevokeQ' | t: { name: revoking!.name, agency: detail.short_name || detail.name } }}</b>
        <label class="cp-field"><span>{{ 'adm.reason' | t }}</span>
          <input class="cp-input" name="o-reason" [(ngModel)]="revoking!.reason" maxlength="500" required [placeholder]="'adm.pp.revokeReasonPh' | t"></label>
        <p class="notice error" *ngIf="revoking!.error" role="alert"><mat-icon aria-hidden="true">error</mat-icon><span>{{ revoking!.error }}</span></p>
        <div class="cp-form-actions">
          <button mat-flat-button color="warn" type="submit" [disabled]="busy || !ok(revoking!.reason)">{{ 'adm.pp.revokeDo' | t }}</button>
          <button mat-button type="button" (click)="revoking = null">{{ 'adm.cancel' | t }}</button>
        </div>
      </form>
    </li>
    <li *ngIf="!officers().length" class="muted">{{ 'adm.pp.noOfficers' | t }}</li>
  </ul>
  <button mat-stroked-button type="button" *ngIf="!granting" (click)="granting = { q: '', found: [], picked: null, reason: '', error: '' }"><mat-icon>person_add</mat-icon>{{ 'adm.pp.addOfficer' | t }}</button>
  <form class="cp-form" *ngIf="granting as g" (ngSubmit)="grant()">
    <b>{{ 'adm.pp.addOfficerTo' | t: { agency: detail.short_name || detail.name } }}</b>
    <span class="hint" *ngIf="!g.picked">{{ 'adm.pp.officerHint' | t }}</span>
    <div class="cp-picked" *ngIf="g.picked as p">
      <span><b>{{ p.name }}</b>&nbsp;· <span class="cp-code">{{ code(p.code) }}</span></span>
      <button mat-button type="button" (click)="g.picked = null">{{ 'adm.change' | t }}</button>
    </div>
    <label class="cp-field" *ngIf="!g.picked"><span>{{ 'adm.pp.who' | t }}</span>
      <input class="cp-input" name="o-pick" [(ngModel)]="g.q" (ngModelChange)="find()" autocomplete="off" spellcheck="false" [placeholder]="'adm.pp.searchPh' | t"></label>
    <ul class="cp-picks" *ngIf="!g.picked && g.found.length">
      <li *ngFor="let p of g.found"><button type="button" (click)="g.picked = p; g.found = []"><b>{{ p.name }}</b><span class="cp-code">{{ code(p.code) }}</span></button></li>
    </ul>
    <p class="hint" *ngIf="!g.picked && g.q.trim().length >= 2 && !g.found.length">{{ 'adm.pp.noMatch' | t }}</p>
    <label class="cp-field"><span>{{ 'adm.reason' | t }}</span>
      <input class="cp-input" name="o-greason" [(ngModel)]="g.reason" maxlength="500" required [placeholder]="'adm.pp.grantReasonPh' | t"></label>
    <p class="notice error" *ngIf="g.error" role="alert"><mat-icon aria-hidden="true">error</mat-icon><span>{{ g.error }}</span></p>
    <div class="cp-form-actions">
      <button mat-flat-button color="primary" type="submit" [disabled]="busy || !g.picked || !ok(g.reason)">{{ 'adm.pp.grantDo' | t }}</button>
      <button mat-button type="button" (click)="granting = null">{{ 'adm.cancel' | t }}</button>
    </div>
  </form>
</section>`,
})
export class AdminAgencyOfficersComponent implements OnDestroy {
  @Input() detail: any;
  @Output() changed = new EventEmitter<any>();
  revoking: { id: number; name: string; reason: string; error: string } | null = null;
  granting: { q: string; found: any[]; picked: any | null; reason: string; error: string } | null = null;
  busy = false;
  private timer: any;

  constructor(private api: AdminApi, private i18n: I18nService) {}

  ngOnDestroy() { clearTimeout(this.timer); }

  officers(): any[] { return this.detail?.officers || []; }
  code(c: string): string { return codeGroups(c); }
  ok(r: string): boolean { return reasonOk(r); }

  find() {
    const g = this.granting;
    clearTimeout(this.timer);
    if (!g || g.q.trim().length < 2) { if (g) g.found = []; return; }
    this.timer = setTimeout(async () => {
      try { g.found = (await this.api.people(g.q.trim(), 6)).people; } catch { g.found = []; }
    }, 250);
  }

  private words(e: any): string {
    return e?.status === 0 ? this.i18n.t('adm.offline') : detailOf(e) || this.i18n.t('adm.failed');
  }

  async grant() {
    const g = this.granting;
    if (!g?.picked || !reasonOk(g.reason)) return;
    this.busy = true;
    try {
      await this.api.grantOfficer(this.detail.slug, g.picked.code, g.reason.trim());
      this.granting = null;
      this.changed.emit(await this.api.agency(this.detail.slug));
    } catch (e) { g.error = this.words(e); } finally { this.busy = false; }
  }

  async revoke() {
    const r = this.revoking;
    if (!r || !reasonOk(r.reason)) return;
    this.busy = true;
    try {
      await this.api.revokeOfficer(this.detail.slug, r.id, r.reason.trim());
      this.revoking = null;
      this.changed.emit(await this.api.agency(this.detail.slug));
    } catch (e) { r.error = this.words(e); } finally { this.busy = false; }
  }
}
