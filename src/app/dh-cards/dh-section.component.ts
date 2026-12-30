import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CharacterService } from '../character.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { runs, SrdNotice } from './dh-cards';
import { DhCardsService } from './dh-cards.service';
import './dh-cards-strings';

/**
 * `<charsheet-dh-cards>`, under the Domain cards heading: when gm-central lets this reader see the
 * SRD's cards, how the picker works and the licence's notice (DPCGL 2.0 §4.1, folded); otherwise
 * one neutral line, "Card lists aren't available here yet", and nothing more.
 */
@Component({
  selector: 'app-dh-cards-note',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  template: `
  <ng-container *ngIf="ready">
    <p class="dhc-note" *ngIf="!allowed" data-dhc-unavailable>{{ 'dhc.unavailable' | t }}</p>
    <div class="dhc-note" *ngIf="allowed" data-dhc-help>
      <p *ngIf="editable">{{ 'dhc.help' | t }}</p>
      <p class="dhc-src">{{ 'dhc.footer' | t: { source: notice?.sourceTitle || '', compat: notice?.compatibility || '' } }}</p>
      <details class="dhc-notice" *ngIf="notice" data-dhc-notice>
        <summary>{{ 'dhc.aboutText' | t }}</summary>
        <p>{{ notice.attribution }}</p>
        <p>{{ notice.modifications }}</p>
        <p>{{ notice.endorsement }} {{ notice.compatibility }}</p>
        <p><a [href]="notice.source" target="_blank" rel="noopener">{{ 'dhc.srd' | t }}</a> · <a [href]="notice.licenceUrl" target="_blank" rel="noopener">{{ 'dhc.licence' | t }}</a></p>
      </details>
    </div>
  </ng-container>
  `,
})
export class DhCardsNoteComponent implements OnInit {
  ready = false;
  allowed = false;
  notice?: SrdNotice;

  constructor(private svc: DhCardsService, private char: CharacterService, private cd: ChangeDetectorRef) {}

  get editable() { return !this.char.readOnly; }

  async ngOnInit() {
    const a = await this.svc.access();
    this.allowed = a.allowed;
    this.notice = a.notice;
    this.ready = true;
    this.cd.markForCheck();
  }
}

interface FeatureGroup { kind: string; name: string; found: boolean; features: any[] }

const KINDS = [
  { kind: 'class', field: 'class' }, { kind: 'subclass', field: 'subclass' },
  { kind: 'ancestry', field: 'ancestry' }, { kind: 'community', field: 'community' },
] as const;

/**
 * `<charsheet-dh-features>`, under the Features heading: when gm-central lets this reader see the
 * SRD, "Show the SRD features" lists, read-only and fetched live, the features of the class,
 * subclass, ancestry and community the sheet names (never written to the sheet: the boxes stay the
 * player's own words). Otherwise nothing.
 */
@Component({
  selector: 'app-dh-features',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  template: `
  <div class="dhc-feats" *ngIf="allowed" data-dhc-features>
    <button type="button" class="dhc-btn" (click)="toggle()" [attr.aria-expanded]="open" data-dhc-feat-toggle>{{ (open ? 'dhc.featHide' : 'dhc.featShow') | t }}</button>
    <div *ngIf="open">
      <p class="dhc-note">{{ 'dhc.featHelp' | t }}</p>
      <p class="dhc-wait" *ngIf="loading" role="status">{{ 'state.loading' | t }}</p>
      <p class="dhc-wait" *ngIf="!loading && !groups.length">{{ 'dhc.featNone' | t }}</p>
      <section class="dhc-feat-group" *ngFor="let g of groups" [attr.data-dhc-feat]="g.kind">
        <h4>{{ ('dhc.kind.' + g.kind) | t }}: {{ g.name }}</h4>
        <p class="dhc-wait" *ngIf="!g.found">{{ 'dhc.notInSrd' | t: { name: g.name } }}</p>
        <div class="dhc-feat" *ngFor="let f of g.features">
          <p class="dhc-meta">{{ f.name }}<ng-container *ngIf="f.kind === 'hope'"> · {{ 'dhc.hope' | t }}</ng-container><ng-container *ngIf="f.tier"> · {{ ('dhc.tier.' + f.tier) | t }}</ng-container></p>
          <div class="dhc-text"><p *ngFor="let p of f.paragraphs"><ng-container *ngFor="let r of runs(p)"><strong *ngIf="r.strong">{{ r.text }}</strong><ng-container *ngIf="!r.strong">{{ r.text }}</ng-container></ng-container></p></div>
        </div>
      </section>
      <p class="dhc-src" *ngIf="notice">{{ notice.sourceTitle }} · {{ notice.compatibility }}</p>
    </div>
  </div>
  `,
})
export class DhFeaturesComponent implements OnInit {
  allowed = false;
  open = false;
  loading = false;
  groups: FeatureGroup[] = [];
  notice?: SrdNotice;
  readonly runs = runs;

  constructor(private svc: DhCardsService, private char: CharacterService, private cd: ChangeDetectorRef) {}

  async ngOnInit() {
    const a = await this.svc.access();
    this.allowed = a.allowed;
    this.notice = a.notice;
    this.cd.markForCheck();
  }

  async toggle() {
    this.open = !this.open;
    if (!this.open || this.loading) return;
    this.loading = true;
    const sys = this.char.getData()?.system || {};
    const want = KINDS.map((k) => ({ kind: k.kind, name: String(sys[k.field] ?? '').trim() })).filter((k) => k.name);
    const got = await Promise.all(want.map(async (k) => {
      try {
        const r = await this.svc.options(k.kind, k.name);
        const o = (r?.options?.[k.kind] || [])[0];
        return { kind: k.kind, name: o?.name || k.name, found: !!o, features: o?.features || [] };
      } catch {
        return { kind: k.kind, name: k.name, found: false, features: [] };
      }
    }));
    this.groups = got;
    this.loading = false;
    this.cd.markForCheck();
  }
}
