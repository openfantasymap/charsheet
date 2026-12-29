import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { formatDate } from '../i18n/i18n';
import { AdminApi, detailOf } from './admin-api';
import { WorkFilter, WorkRow, filterWorks, stale } from './admin';
import { CATALOGUE_CSS } from './admin.styles';

const PAGE = 50;

/**
 * Catalogo: the catalogue at a glance (gm-central `/admin/catalogue`): the works with their kind,
 * ruleset, listings, index and paper copies; the rulesets and bases; the datasets; the editors'
 * merge corrections. Counts and states only: each title opens its Editorial page for changes.
 */
@Component({
  selector: 'app-admin-catalogue',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, FormsModule, RouterModule, MatIconModule, MatButtonModule, TranslatePipe, LocalDatePipe],
  styles: [CATALOGUE_CSS],
  template: `
<p class="loading" *ngIf="!c && !error" role="status">{{ 'state.loading' | t }}</p>
<p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">error</mat-icon><span>{{ errorWords() }}</span>
  <button mat-button type="button" (click)="load()">{{ 'action.retry' | t }}</button></p>

<ng-container *ngIf="c">
  <ul class="cp-counts" data-counts>
    <li><b>{{ c.counts.works }}</b><span>{{ 'adm.ct.works' | t }}</span></li>
    <li><b>{{ c.counts.indexed }}</b><span>{{ 'adm.ct.indexedN' | t }}</span></li>
    <li><b>{{ c.counts.rulesets }}</b><span>{{ 'adm.ct.rulesetsN' | t }}</span></li>
    <li><b>{{ c.counts.bases }}</b><span>{{ 'adm.ct.basesN' | t }}</span></li>
    <li><b>{{ c.merges.split + c.merges.join }}</b><span>{{ 'adm.ct.merges' | t: { split: c.merges.split, join: c.merges.join } }}</span></li>
  </ul>
  <p class="hint">{{ 'adm.ct.lede' | t }}</p>
  <nav class="cp-jump" [attr.aria-label]="'adm.ct.jump' | t">
    <span class="muted">{{ 'adm.ct.jump' | t }}</span>
    <a href="#works" (click)="jump($event, 'works')">{{ 'adm.ct.worksTitle' | t }}</a> ·
    <a href="#rulesets" (click)="jump($event, 'rulesets')">{{ 'adm.ct.rulesetsTitle' | t }}</a> ·
    <a href="#datasets" (click)="jump($event, 'datasets')">{{ 'adm.ct.datasetsTitle' | t }}</a>
  </nav>

  <section class="section" id="works" aria-labelledby="h-works" data-works>
    <div class="section-head"><h2 id="h-works">{{ 'adm.ct.worksTitle' | t }}</h2><a mat-button routerLink="/editorial">{{ 'adm.ct.toEditorial' | t }}</a></div>
    <div class="cp-filters" role="search">
      <label class="cp-field"><span>{{ 'adm.ct.search' | t }}</span><input class="cp-input" type="search" name="q" [(ngModel)]="f.q" (ngModelChange)="refilter()" autocomplete="off" [placeholder]="'adm.ct.searchPh' | t"></label>
      <label class="cp-field"><span>{{ 'adm.ct.kind' | t }}</span>
        <select class="cp-select" name="kind" [(ngModel)]="f.kind" (ngModelChange)="refilter()"><option value="">{{ 'adm.ct.any' | t }}</option><option *ngFor="let k of c.kinds" [value]="k">{{ kindWord(k) }}</option></select></label>
      <label class="cp-field"><span>{{ 'adm.ct.ruleset' | t }}</span>
        <select class="cp-select" name="ruleset" [(ngModel)]="f.ruleset" (ngModelChange)="refilter()"><option value="">{{ 'adm.ct.any' | t }}</option><option value="none">{{ 'adm.ct.noRuleset' | t }}</option><option *ngFor="let r of games" [value]="r.id">{{ r.title }}</option></select></label>
      <label class="cp-field"><span>{{ 'adm.ct.indexed' | t }}</span>
        <select class="cp-select" name="indexed" [(ngModel)]="f.indexed" (ngModelChange)="refilter()"><option value="">{{ 'adm.ct.any' | t }}</option><option value="yes">{{ 'adm.ct.yes' | t }}</option><option value="no">{{ 'adm.ct.no' | t }}</option></select></label>
    </div>
    <p class="hint" role="status">{{ 'adm.ct.count' | t: { n: shown.length, total: c.works.length } }}</p>
    <div class="cp-work" *ngFor="let w of shown.slice(0, limit)" data-work>
      <div class="cp-work-top">
        <a class="cp-title" [routerLink]="['/editorial', 'works', w.workId]">{{ w.title }}</a>
        <span class="cp-chips">
          <span class="cp-pill" [ngClass]="!w.index ? 'cp-off' : w.index.state === 'active' ? 'cp-ok' : 'cp-down'">
            <mat-icon aria-hidden="true">{{ !w.index ? 'remove_circle_outline' : w.index.state === 'active' ? 'check_circle' : 'error' }}</mat-icon>{{ indexWord(w) }}</span>
          <span class="cp-pill cp-warn" *ngIf="w.index && isStale(w.index.checkedAt)"><mat-icon aria-hidden="true">schedule</mat-icon>{{ 'adm.st.stale' | t }}</span>
          <span class="cp-chip" *ngIf="w.active === false">{{ 'adm.ct.hidden' | t }}</span>
        </span>
      </div>
      <ul class="cp-facts">
        <li>{{ kindWord(w.kind) }}<ng-container *ngIf="w.publisher"> · {{ w.publisher }}</ng-container></li>
        <li>{{ w.ruleset ? ('adm.ct.inRuleset' | t: { title: w.ruleset.title || w.ruleset.id, role: roleWord(w.ruleset.role) }) : ('adm.ct.noRulesetFact' | t) }}</li>
        <li>{{ 'adm.ct.listings' | t: { n: w.listings, stores: storeNames(w.stores) } }}</li>
        <li>{{ 'adm.ct.paper' | t: { n: w.paper.total ?? w.paper.declared + w.paper.verified, verified: w.paper.verified } }}</li>
        <li>{{ 'adm.ct.adventures' | t: { n: w.adventures } }}</li>
      </ul>
    </div>
    <button mat-stroked-button class="cp-more" type="button" *ngIf="shown.length > limit" (click)="limit = limit + page">{{ 'adm.more' | t }}</button>
  </section>

  <section class="section" id="rulesets" aria-labelledby="h-rs" data-rulesets>
    <div class="section-head"><h2 id="h-rs">{{ 'adm.ct.rulesetsTitle' | t }}</h2><a mat-button routerLink="/editorial/rulesets">{{ 'adm.ct.toRulesets' | t }}</a></div>
    <p class="hint">{{ 'adm.ct.rulesetsLede' | t }}</p>
    <div class="cp-work" *ngFor="let r of c.rulesets" data-ruleset>
      <div class="cp-work-top">
        <a class="cp-title" [routerLink]="['/editorial', 'rulesets', r.id]">{{ r.title }}</a>
        <span class="cp-chips"><span class="cp-chip" [class.gold]="r.kind === 'base'">{{ (r.kind === 'base' ? 'adm.ct.base' : 'adm.ct.game') | t }}</span>
          <span class="cp-chip" *ngIf="r.edited">{{ 'adm.ct.edited' | t }}</span></span>
      </div>
      <ul class="cp-facts">
        <li class="cp-code">{{ r.id }}</li>
        <li *ngIf="r.extends">{{ 'adm.ct.extends' | t: { title: titleOf(r.extends) } }}</li>
        <li *ngIf="r.edition">{{ 'adm.ct.edition' | t: { e: r.edition } }}</li>
        <li>{{ 'adm.ct.rsWorks' | t: { n: r.works } }}</li>
        <li *ngIf="r.srd?.url"><a [href]="r.srd.url" target="_blank" rel="noopener">{{ 'adm.ct.srd' | t }}</a><ng-container *ngIf="r.srd.licence"> ({{ r.srd.licence }})</ng-container></li>
        <li *ngIf="r.open?.length">{{ 'adm.ct.openDs' | t: { list: r.open.join(', ') } }}</li>
      </ul>
    </div>
  </section>

  <section class="section" id="datasets" aria-labelledby="h-dsx" data-datasets>
    <h2 id="h-dsx">{{ 'adm.ct.datasetsTitle' | t }}</h2>
    <p class="hint">{{ 'adm.ct.datasetsLede' | t }}</p>
    <div class="cp-work" *ngFor="let d of c.datasets.open">
      <div class="cp-work-top"><b>{{ d.title || d.id }}</b><span class="cp-chip">{{ 'adm.ct.public' | t }}</span></div>
      <ul class="cp-facts"><li class="cp-code">{{ d.repo }}</li><li>{{ 'adm.packs' | t: { n: d.packs } }}</li><li *ngIf="d.licence">{{ d.licence }}</li></ul>
    </div>
    <div class="cp-work" *ngFor="let d of c.datasets.indexed">
      <div class="cp-work-top"><a class="cp-title" [routerLink]="['/editorial', 'works', d.workId]">{{ d.title || d.workId }}</a>
        <span class="cp-pill" [ngClass]="d.state === 'active' ? 'cp-ok' : 'cp-down'"><mat-icon aria-hidden="true">lock</mat-icon>{{ (d.state === 'active' ? 'adm.st.private' : 'adm.st.refused') | t }}</span></div>
      <ul class="cp-facts"><li class="cp-code">{{ d.repo }}</li><li>{{ 'adm.packs' | t: { n: d.packs } }}</li>
        <li>{{ 'adm.st.checked' | t: { when: (d.checkedAt | ldate: 'datetime') || '—' } }}<ng-container *ngIf="isStale(d.checkedAt)"> · {{ 'adm.st.stale' | t }}</ng-container></li>
        <li *ngIf="d.detail">{{ d.detail }}</li></ul>
    </div>
  </section>
</ng-container>`,
})
export class AdminCatalogueComponent implements OnInit {
  c: any = null;
  error: any = null;
  f: WorkFilter = { q: '', kind: '', ruleset: '', indexed: '' };
  shown: WorkRow[] = [];
  games: any[] = [];
  readonly page = PAGE;
  limit = PAGE;

  constructor(private api: AdminApi, private i18n: I18nService) {}

  ngOnInit() { void this.load(); }

  async load() {
    this.error = null;
    try {
      this.c = await this.api.catalogue();
      this.games = this.c.rulesets.filter((r: any) => r.kind !== 'base');
      this.refilter();
    } catch (e) {
      this.error = e || { status: 0 };
    }
  }

  refilter() {
    this.shown = filterWorks(this.c?.works || [], this.f);
    this.limit = PAGE;
  }

  jump(ev: Event, id: string) {
    ev.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  errorWords(): string {
    const e = this.error;
    if (e?.status === 0) return this.i18n.t('adm.offline');
    if (e?.status === 403) return this.i18n.t('adm.forbidden');
    return detailOf(e) || this.i18n.t('adm.failed');
  }

  kindWord(k: string): string {
    const key = `adm.kind.${k}`;
    const w = this.i18n.t(key);
    return w === key ? k : w;
  }

  roleWord(r: string): string { return this.i18n.t(r === 'core' ? 'adm.ct.roleCore' : 'adm.ct.roleSupplement'); }

  indexWord(w: WorkRow): string {
    if (!w.index) return this.i18n.t('adm.ct.notIndexed');
    if (w.index.state !== 'active') return this.i18n.t('adm.ct.indexRefused');
    return this.i18n.t('adm.ct.indexedOn', { when: formatDate(w.index.checkedAt) || '—' });
  }

  storeNames(stores: string[]): string {
    const names: Record<string, string> = { drivethrurpg: 'DriveThruRPG', dmsguild: 'DMsGuild', stvault: 'Storytellers Vault', itchio: 'itch.io', pfinfinite: 'Pathfinder Infinite', sfinfinite: 'Starfinder Infinite' };
    return stores.map((s) => names[s] || s).join(', ');
  }

  titleOf(id: string): string { return this.c?.rulesets?.find((r: any) => r.id === id)?.title || id; }
  isStale(iso: string | null | undefined): boolean { return stale(iso, 7); }
}
