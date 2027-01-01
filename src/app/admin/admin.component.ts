import { Component, Input, OnChanges, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { AdminAccessService } from '../admin-access.service';
import { StateComponent } from '../ui/state.component';
import { Section, section } from './admin';
import { SHELL_CSS } from './admin.styles';
import './admin-strings';
import { AdminStatusComponent } from './admin-status.component';
import { AdminPeopleComponent } from './admin-people.component';
import { AdminCatalogueComponent } from './admin-catalogue.component';
import { AdminAgenciesComponent } from './admin-agencies.component';

/**
 * /admin, /admin?section=people, /admin?section=agencies[&agency=slug|new], /admin?section=catalogue: the platform's administration, for gm-central's admins
 * (GMC_ADMINS and the roles granted here). Status first (is everything working), then people and
 * roles, then the catalogue at a glance. Editing books and rulesets stays on the Editorial pages;
 * safety reports are moderated on their own page (/safety/moderation), linked from the tabs.
 */
@Component({
  selector: 'app-admin',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe, StateComponent,
    AdminStatusComponent, AdminPeopleComponent, AdminCatalogueComponent, AdminAgenciesComponent],
  styles: [SHELL_CSS],
  template: `
<div class="page cp-page">
  <header class="page-head">
    <div>
      <span class="eyebrow">{{ 'adm.eyebrow' | t }}</span>
      <h1>{{ 'adm.title' | t }}</h1>
      <p class="lede">{{ 'adm.lede' | t }}</p>
    </div>
  </header>

  <app-state *ngIf="notAdmin()" icon="lock" [title]="'adm.notAdminTitle' | t" [text]="'adm.notAdmin' | t">
    <a mat-stroked-button routerLink="/">{{ 'adm.home' | t }}</a>
  </app-state>
  <p class="notice warn" *ngIf="access.failed()" role="status" data-unconfirmed>
    <mat-icon aria-hidden="true">warning</mat-icon><span>{{ 'adm.unconfirmed' | t }}</span>
  </p>

  <ng-container *ngIf="!notAdmin()">
    <nav class="cp-tabs" [attr.aria-label]="'adm.sections' | t">
      <a *ngFor="let s of tabs" routerLink="/admin" [queryParams]="s.id === 'status' ? {} : { section: s.id }" [class.active]="current === s.id"
         [attr.aria-current]="current === s.id ? 'page' : null" [attr.data-tab]="s.id">
        <mat-icon aria-hidden="true">{{ s.icon }}</mat-icon><span class="cp-tab-word">{{ s.label | t }}</span>
      </a>
      <!-- player safety's moderation queue (its own page, /safety/moderation) -->
      <a routerLink="/safety/moderation" data-tab="safety" [title]="'adm.tab.safetyHint' | t">
        <mat-icon aria-hidden="true">health_and_safety</mat-icon><span class="cp-tab-word">{{ 'adm.tab.safety' | t }}</span>
      </a>
    </nav>
    <app-admin-status *ngIf="current === 'status'"></app-admin-status>
    <app-admin-people *ngIf="current === 'people'"></app-admin-people>
    <app-admin-catalogue *ngIf="current === 'catalogue'"></app-admin-catalogue>
    <!-- the agency editor: its own chunk, loaded when the tab opens -->
    @if (current === 'agencies') {
      @defer (on immediate) {
        <app-admin-agencies [agency]="agency"></app-admin-agencies>
      } @placeholder {
        <p class="loading" role="status">{{ 'adm.tab.loading' | t }}</p>
      }
    }
  </ng-container>
</div>`,
})
export class AdminComponent implements OnChanges {
  /** Query param (withComponentInputBinding): status (none), people, agencies, catalogue. */
  @Input() section = '';
  /** Query param: the agency open in the editor (a slug, or `new`). */
  @Input() agency = '';
  current: Section = 'status';
  readonly tabs = [
    { id: 'status', icon: 'monitor_heart', label: 'adm.tab.status' },
    { id: 'people', icon: 'manage_accounts', label: 'adm.tab.people' },
    { id: 'agencies', icon: 'shield', label: 'adm.tab.agencies' },
    { id: 'catalogue', icon: 'menu_book', label: 'adm.tab.catalogue' },
  ] as const;

  constructor(public access: AdminAccessService, private i18n: I18nService) {}

  ngOnChanges() {
    this.current = section(this.section);
    const tab = this.tabs.find((t) => t.id === this.current)!;
    this.i18n.setTitle('title.admin', undefined, `${this.i18n.t('adm.title')}: ${this.i18n.t(tab.label)}`);
  }

  /** gm-central answered and said no (the guard sends such users home; a stale tab may stay). */
  notAdmin(): boolean {
    const r = this.access.roles();
    return !!r && !r.admin && !this.access.failed();
  }
}
