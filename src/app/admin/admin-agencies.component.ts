import { Component, Input, OnChanges, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { AdminApi, detailOf } from './admin-api';
import { AGENCY_LIST_CSS } from './agencies.styles';
import './agencies-strings';
import { AdminAgencyEditorComponent } from './admin-agency-editor.component';

/**
 * Agenzie: every agency that issues agent ID cards, ranks and honours, and the way to make a new
 * one or change one (?agency=<slug>, ?agency=new). Loaded on its own (the panel defers it).
 */
@Component({
  selector: 'app-admin-agencies',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe, AdminAgencyEditorComponent],
  styles: [AGENCY_LIST_CSS],
  template: `
<ng-container *ngIf="agency; else list">
  <a class="ag-back" routerLink="/admin" [queryParams]="{ section: 'agencies' }"><mat-icon aria-hidden="true">arrow_back</mat-icon>{{ 'adm.ag.back' | t }}</a>
  <app-admin-agency-editor [slug]="agency" [taken]="slugs" [features]="features" (changed)="load()"></app-admin-agency-editor>
</ng-container>

<ng-template #list>
  <section class="section" aria-labelledby="h-agencies" data-agencies>
    <div class="ag-head">
      <div>
        <h2 id="h-agencies">{{ 'adm.ag.title' | t }}</h2>
        <p class="hint">{{ 'adm.ag.lede' | t }}</p>
      </div>
      <a mat-flat-button color="primary" *ngIf="loaded && features.create" routerLink="/admin" [queryParams]="{ section: 'agencies', agency: 'new' }" data-new-agency>
        <mat-icon>add</mat-icon>{{ 'adm.ag.new' | t }}</a>
    </div>
    <p class="notice" *ngIf="loaded && !features.create" role="status"><mat-icon aria-hidden="true">do_not_disturb_on</mat-icon><span>{{ 'adm.ag.createOff' | t }}</span></p>
    <p class="notice" *ngIf="loaded && !features.edit" role="status"><mat-icon aria-hidden="true">do_not_disturb_on</mat-icon><span>{{ 'adm.ag.editOff' | t }}</span></p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">error</mat-icon><span>{{ error }}</span></p>
    <p class="loading" *ngIf="!loaded && !error" role="status">{{ 'state.loading' | t }}</p>
    <ul class="ag-list" *ngIf="loaded">
      <li *ngFor="let a of agencies" class="ag-row" [attr.data-agency]="a.slug">
        <span class="ag-swatch" aria-hidden="true" [style.background]="a.colours?.band" [style.color]="a.colours?.band_ink">{{ initial(a) }}</span>
        <div class="ag-main">
          <a class="ag-name" routerLink="/admin" [queryParams]="{ section: 'agencies', agency: a.slug }">{{ name(a) }}</a>
          <span class="ag-meta"><span class="cp-code">{{ a.slug }}</span> · {{ (a.layout === 'profile' ? 'adm.ag.layout.profile' : 'adm.ag.layout.classic') | t }}</span>
          <div class="cp-chips">
            <span class="cp-chip gold" *ngIf="a.default"><mat-icon aria-hidden="true">star</mat-icon>{{ 'adm.ag.default' | t }}</span>
            <span class="cp-chip" *ngIf="a.public"><mat-icon aria-hidden="true">visibility</mat-icon>{{ 'adm.ag.public' | t }}</span>
            <span class="cp-chip cp-warn" *ngIf="!a.public"><mat-icon aria-hidden="true">visibility_off</mat-icon>{{ 'adm.ag.hidden' | t }}</span>
            <span class="cp-chip">{{ 'adm.ag.nRanks' | t: { n: a.ranks } }}</span>
            <span class="cp-chip">{{ 'adm.ag.nAwards' | t: { n: a.awards } }}</span>
            <span class="cp-chip">{{ 'adm.ag.nOfficers' | t: { n: a.officers.length } }}</span>
          </div>
        </div>
        <a mat-stroked-button routerLink="/admin" [queryParams]="{ section: 'agencies', agency: a.slug }" [attr.aria-label]="'adm.ag.editNamed' | t: { name: name(a) }">
          <mat-icon>{{ features.edit ? 'edit' : 'visibility' }}</mat-icon>{{ (features.edit ? 'adm.ag.edit' : 'adm.ag.view') | t }}</a>
      </li>
      <li *ngIf="!agencies.length" class="muted">{{ 'adm.ag.none' | t }}</li>
    </ul>
  </section>
</ng-template>`,
})
export class AdminAgenciesComponent implements OnChanges {
  @Input() agency = '';
  agencies: any[] = [];
  features = { create: true, edit: true };
  loaded = false;
  error = '';

  constructor(private api: AdminApi, private i18n: I18nService) {}

  ngOnChanges() {
    void this.load();
  }

  async load() {
    try {
      const out = await this.api.agencies();
      this.agencies = out.agencies;
      this.slugs = this.agencies.map((a) => a.slug);
      this.features = { create: true, edit: true, ...(out.features || {}) };
      this.loaded = true;
      this.error = '';
    } catch (e: any) {
      this.error = e?.status === 0 ? this.i18n.t('adm.offline') : e?.status === 403 ? this.i18n.t('adm.forbidden') : detailOf(e) || this.i18n.t('adm.failed');
    }
  }

  /** Kept as one array between loads: the editor reacts to a new one. */
  slugs: string[] = [];
  name(a: any): string { return (this.i18n.lang() === 'it' && a.name_it) || a.name; }
  initial(a: any): string { return String(a.short_name || a.name || '?').trim().charAt(0).toUpperCase(); }
}
