import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { storeLinks, storeName } from './compendium';
import { countsLine } from './rulesets';
import './compendium-strings';
import './rulesets-strings';
import { t } from '../i18n/i18n';
import { offerText, StoreOffer } from '../workshop/dtrpg';
import { kindsList, splitKinds } from './audience';
import './audience-strings';

/**
 * The party page's "Rules content at this table": the party's ruleset and what this table may
 * read in its compendium (the open content, the books the master shares, your own), a search box
 * into the compendium, and, for the master, the switch that shares their books with the seated
 * players. gm-central's GET /parties/{id}/compendium-sharing.
 */
@Component({
  selector: 'app-table-content',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, MatSlideToggleModule, TranslatePipe],
  template: `
  <section class="section cmp-box" aria-labelledby="cmp-h" data-cmp-box *ngIf="enabled">
    <div class="section-head">
      <h2 id="cmp-h">{{ 'cmp.atTable' | t }}</h2>
      <a mat-stroked-button *ngIf="info?.ruleset" [routerLink]="['/parties', party.id, 'compendium']" data-cmp-open><mat-icon>menu_book</mat-icon> {{ 'cmp.open' | t }}</a>
    </div>
    <p class="loading" *ngIf="!info && !error" role="status">{{ 'cmp.loading' | t }}</p>
    <p class="muted" *ngIf="error" role="status">{{ error }}</p>
    <ng-container *ngIf="info">
      <p class="muted" *ngIf="!info.ruleset">{{ 'cmp.noRuleset' | t }}</p>
      <ng-container *ngIf="info.ruleset">
        <p class="hint cmp-lede">{{ 'cmp.atTableHelp' | t: { ruleset: info.ruleset.title } }}</p>
        <div class="rsb-counts" data-cmp-counts>
          <p><b>{{ countsKey | t: countsVals }}</b></p>
          <p class="hint" *ngIf="info.inCompendium < (info.counts?.own || 0) + (info.counts?.compatible || 0)">{{ 'rsb.inCompendium' | t: { n: info.inCompendium } }}</p>
          <p class="hint" *ngIf="info.counts?.compatible">{{ 'rsb.countsCompatHelp' | t: { list: compatList } }}</p>
          <label class="wk-field" *ngIf="info.role === 'master' && info.options?.length > 1" data-cmp-edition-pick><span>{{ 'rsb.editionPick' | t }}</span>
            <select name="edition" [ngModel]="info.ruleset.id" (ngModelChange)="pickEdition($event)" [disabled]="busy">
              <option *ngFor="let o of info.options" [value]="o.id">{{ o.title }}</option></select>
            <small class="hint">{{ 'rsb.editionHelp' | t }}</small></label>
        </div>
        <form class="cmp-search" role="search" (ngSubmit)="search()">
          <label class="cmp-search-field"><span class="visually-hidden">{{ 'cmp.searchLabel' | t }}</span>
            <mat-icon aria-hidden="true">search</mat-icon>
            <input type="search" name="q" [(ngModel)]="q" [placeholder]="'cmp.searchPlaceholder' | t" [attr.aria-label]="'cmp.searchLabel' | t" maxlength="100" data-cmp-q></label>
          <button mat-flat-button color="primary" type="submit">{{ 'cmp.search' | t }}</button>
        </form>

        <div class="cmp-share" *ngIf="info.role === 'master'" data-cmp-share>
          <mat-slide-toggle [checked]="info.sharing.enabled" (change)="toggle($event.checked)" [disabled]="busy" data-cmp-share-toggle>{{ 'cmp.shareToggle' | t }}</mat-slide-toggle>
          <p class="hint cmp-licence-line"><mat-icon inline aria-hidden="true">groups</mat-icon> {{ 'cmp.masterLine' | t }}</p>
          <p class="hint" *ngIf="info.audience?.enabled" data-cmp-master-audience><mat-icon inline aria-hidden="true">visibility_off</mat-icon> {{ 'aud.masterRead' | t: { kinds: kinds } }}</p>
          <p class="hint" *ngIf="!info.shared.length && !info.yours.length">{{ 'cmp.shareNoBooks' | t }}</p>
          <p class="hint" *ngIf="!info.sharing.enabled">{{ 'cmp.shareOff' | t }}</p>
        </div>

        <div class="cmp-group" *ngIf="info.role === 'master' && info.shared.length" data-cmp-mine-shared>
          <h3>{{ 'cmp.masterShares' | t }}</h3>
          <ul class="cmp-sources"><li *ngFor="let w of info.shared"><mat-icon aria-hidden="true">menu_book</mat-icon><span class="row-title">{{ w.title }}</span><span class="rsb-edition" *ngIf="w.compatible && w.edition">{{ w.edition }}</span></li></ul>
        </div>

        <div class="cmp-group" *ngIf="info.role !== 'master'" data-cmp-shared>
          <h3>{{ info.sharing.note }}</h3>
          <ul class="cmp-sources" *ngIf="info.shared.length">
            <li *ngFor="let w of info.shared"><mat-icon aria-hidden="true">menu_book</mat-icon><span class="row-title">{{ w.title }}</span><span class="rsb-edition" *ngIf="w.compatible && w.edition" data-cmp-edition>{{ w.edition }}</span></li>
          </ul>
          <p class="hint" *ngIf="info.shared.length">{{ 'cmp.playerLine' | t }}</p>
          <div class="cmp-audience-lines" *ngIf="info.shared.length && info.audience?.enabled" data-cmp-player-audience>
            <p>{{ 'aud.playersRead' | t: { kinds: kinds } }}</p>
            <p class="hint">{{ 'aud.playersNot' | t }}</p>
          </div>
          <p class="muted" *ngIf="!info.shared.length">{{ sharedEmpty }}</p>
        </div>

        <div class="cmp-group" data-cmp-open-content>
          <h3>{{ 'cmp.openContent' | t }}</h3>
          <ul class="cmp-sources">
            <li *ngFor="let o of info.open" data-cmp-source-open>
              <mat-icon aria-hidden="true">public</mat-icon>
              <div><span class="row-title">{{ o.title }}</span> <span class="wk-chip ok">{{ o.licence }}</span> <span class="rsb-edition" *ngIf="o.compatible && o.edition">{{ o.edition }}</span>
                <details class="cmp-attrib" *ngIf="o.attribution"><summary>{{ 'cmp.licenceDetails' | t }}</summary>{{ o.attribution }}</details></div>
            </li>
          </ul>
        </div>

        <div class="cmp-group" *ngIf="info.yours.length" data-cmp-yours>
          <h3>{{ 'cmp.yoursTitle' | t }}</h3>
          <ul class="cmp-sources"><li *ngFor="let w of info.yours"><mat-icon aria-hidden="true">bookmark</mat-icon><span class="row-title">{{ w.title }}</span><span class="rsb-edition" *ngIf="w.compatible && w.edition">{{ w.edition }}</span></li></ul>
        </div>

        <details class="cmp-group" *ngIf="info.locked.length" data-cmp-locked>
          <summary>{{ 'cmp.lockedTitle' | t }} ({{ info.locked.length }})</summary>
          <p class="hint">{{ 'cmp.lockedHelp' | t }}</p>
          <ul class="cmp-sources">
            <li *ngFor="let w of info.locked"><mat-icon aria-hidden="true">lock</mat-icon>
              <div><span class="row-title">{{ w.title }}</span> <span class="rsb-edition" *ngIf="w.compatible && w.edition">{{ w.edition }}</span>
                <div class="row-sub"><ng-container *ngFor="let l of links(w); let last = last"><a [href]="l.url" target="_blank" rel="noopener noreferrer">{{ 'cmp.ownOn' | t: { store: store(l.store) } }}</a><span class="cmp-offer-inline" *ngIf="offer(l) as o" data-cmp-offer> ({{ o }})</span><ng-container *ngIf="!last"> · </ng-container></ng-container></div></div></li>
          </ul>
        </details>
      </ng-container>
    </ng-container>
  </section>
  `,
})
export class TableContentComponent implements OnChanges {
  @Input() party: any;
  info: any;
  error = '';
  q = '';
  busy = false;

  constructor(private gmc: GmCentralService, private router: Router, private i18n: I18nService) {}

  get enabled() { return this.gmc.enabled; }

  ngOnChanges() {
    if (this.party?.id && this.enabled) this.load();
  }

  async load() {
    this.error = '';
    try {
      this.info = await this.gmc.compendiumSharing(this.party.id, this.i18n.lang());
    } catch (e: any) {
      this.info = undefined;
      this.error = this.i18n.t('cmp.unavailable');
    }
  }

  get sharedEmpty(): string {
    const st = this.info?.sharing?.state;
    return this.i18n.t(st === 'master_away' ? 'cmp.masterAway' : st === 'off' ? 'cmp.sharingOff' : 'cmp.sharedNone');
  }

  async toggle(on: boolean) {
    this.busy = true;
    try {
      this.info = await this.gmc.setCompendiumSharing(this.party.id, on, this.i18n.lang());
    } catch {
      await this.load();
    } finally {
      this.busy = false;
    }
  }

  search() {
    this.router.navigate(['/parties', this.party.id, 'compendium'], { queryParams: this.q.trim() ? { q: this.q.trim() } : {} });
  }

  get countsKey() { return countsLine(this.info?.counts).key; }
  get countsVals() { const c = countsLine(this.info?.counts); return { n: c.n, m: c.m }; }
  get compatList() { return (this.info?.ruleset?.compatible || []).map((c: any) => c.edition || c.title).join(', '); }

  /** The master: the edition this table plays (D&D 5e: 2014 or 5.2). */
  async pickEdition(id: string) {
    if (!id || id === this.info?.ruleset?.id) return;
    this.busy = true;
    try { this.info = await this.gmc.setPartyRuleset(this.party.id, id, this.i18n.lang()); }
    catch { await this.load(); }
    finally { this.busy = false; }
  }

  /** The kinds players read of the master's books, in words (gm-central §7.23). */
  get kinds() { return kindsList(splitKinds(this.info?.audience?.playerKinds).players, (k) => this.i18n.t(k)); }
  links(w: any) { return storeLinks(w.missingWorks); }
  offer(l: { offer?: StoreOffer | null }) { return offerText(l.offer, t); }
  store(s: string) { return storeName(s); }
}
