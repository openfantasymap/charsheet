import { CommonModule } from '@angular/common';
import { Component, Inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CharacterService } from '../character.service';
import { t } from '../i18n/i18n';
import { TranslatePipe } from '../i18n/t.pipe';
import { filterCards, held, metaLine, runs, sheetDomains, sheetLevel, SlotId, slotWords, SrdCard, SrdNotice } from './dh-cards';
import { DhCardsService } from './dh-cards.service';
import './dh-cards-strings';

export interface PickerData { slot: SlotId; q?: string }
/** What the picker gives back: a card from the list, a name typed instead, or a card on the sheet brought here. */
export interface Picked { card?: SrdCard; typed?: string; from?: SlotId }

/**
 * "Choose a domain card": the SRD's cards from gm-central, first those of the character's domains
 * up to its level; search by name or text; each card shown whole, in AOTM's own style (fields
 * line, text, source), with "Put in this slot". Cards already on the sheet say where they are.
 * The licence's notice closes the list. Loaded only when a player opens it.
 */
@Component({
  selector: 'app-dh-card-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  styles: [`
    .dhp-title { display: flex; align-items: center; justify-content: space-between; padding-right: 12px; }
    @media (min-width: 600px) and (min-height: 640px) {
      .dhp-top { position: sticky; top: 0; z-index: 1; margin: 0 -24px; padding: 0 24px 4px; background: var(--paper-raised); border-bottom: 1px solid var(--line); }
    }
    .dhp-typed { margin-top: 12px; }
    .dhp-held { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .dhp-lede { margin: 0 0 6px; color: var(--ink-2); }
    .dhp-filters { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; margin: 0 0 6px; }
    .dhp-level { display: flex; gap: 6px; align-items: center; font-weight: 600; color: var(--ink-2); }
    .dhp-level select { font: inherit; padding: 6px 8px; min-height: 36px; border-radius: 8px; border: 1px solid var(--line-strong); background: var(--paper-raised); color: var(--ink); }
    .dhp-help { margin: 0 0 8px; font-size: 13px; color: var(--ink-3); }
    .dhp-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
    .dhp-card { padding: 10px 14px 12px; border: 1px solid var(--line); border-left: 4px solid var(--gold-deep); border-radius: 8px; background: var(--paper-raised); }
    .dhp-card.held { border-left-color: var(--line-strong); opacity: .8; }
    .dhp-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; }
    .dhp-name { margin: 0; font-size: 17px; font-weight: 800; color: var(--ink); }
    .dhp-meta { margin: 2px 0 6px; font-size: 13px; font-weight: 600; letter-spacing: .02em; color: var(--gold-ink); }
    .dhp-text p { margin: 0 0 6px; line-height: 1.45; color: var(--ink); max-width: 75ch; }
    .dhp-text strong { font-weight: 750; }
    .dhp-compat { display: block; margin-top: 12px; }
    .dhp-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; margin-top: 4px; }
    .dhp-src { font-size: 12px; color: var(--ink-3); }
    .dhp-held { font-size: 13px; font-weight: 600; color: var(--ink-2); }
    .dhp-notice { margin-top: 14px; font-size: 13px; color: var(--ink-3); }
    .dhp-notice summary { cursor: pointer; font-weight: 600; color: var(--ink-2); min-height: 32px; }
    .dhp-notice p { margin: 6px 0; max-width: 80ch; line-height: 1.4; }
    .dhp-notice a { color: var(--gold-ink); }
  `],
  template: `
  <div class="dhp-title"><h2 mat-dialog-title>{{ 'dhc.pickTitle' | t }}</h2>
    <button mat-icon-button type="button" mat-dialog-close [attr.aria-label]="'dhc.close' | t" data-dhc-x><mat-icon>close</mat-icon></button></div>
  <mat-dialog-content class="cmp-picker" data-dhc-picker>
    <div class="dhp-top">
    <p class="dhp-lede">{{ 'dhc.pickFor' | t: { slot: slotName } }}</p>
    <form class="cmp-search" role="search" (ngSubmit)="apply()">
      <label class="cmp-search-field"><span class="visually-hidden">{{ 'dhc.search' | t }}</span>
        <mat-icon aria-hidden="true">search</mat-icon>
        <input type="search" name="q" [(ngModel)]="q" (ngModelChange)="apply()" [placeholder]="'dhc.searchPh' | t" [attr.aria-label]="'dhc.search' | t" maxlength="100" autocomplete="off" data-dhc-q></label>
    </form>
    <ng-container *ngIf="loaded">
      <div class="cmp-kinds" role="group" [attr.aria-label]="'dhc.domains' | t" data-dhc-domains>
        <button type="button" class="cmp-kind" *ngFor="let d of domains" [class.on]="chosen.has(d.name)" [attr.aria-pressed]="chosen.has(d.name)" (click)="toggle(d.name)">{{ d.name }}</button>
      </div>
      <p class="dhp-help">{{ domainHelp }}</p>
      <div class="dhp-filters">
        <label class="dhp-level" *ngIf="level">
          <select [(ngModel)]="maxLevel" (ngModelChange)="apply()" name="lvl" data-dhc-level>
            <option [ngValue]="level">{{ 'dhc.upTo' | t: { n: level } }}</option>
            <option [ngValue]="null">{{ 'dhc.anyLevel' | t }}</option>
          </select></label>
        <span class="dhp-help" *ngIf="!level">{{ 'dhc.levelNone' | t }}</span>
      </div>
    </ng-container>
    </div>
    <p class="muted" role="status" aria-live="polite" data-dhc-status>{{ status }}</p>
    <ul class="dhp-list">
      <li class="dhp-card" *ngFor="let c of shown; trackBy: byId" [class.held]="where(c)" [attr.data-dhc-card]="c.id">
        <div class="dhp-head"><h3 class="dhp-name">{{ c.name }}</h3></div>
        <p class="dhp-meta">{{ meta(c) }}</p>
        <div class="dhp-text"><p *ngFor="let p of c.paragraphs"><ng-container *ngFor="let r of runs(p)"><strong *ngIf="r.strong">{{ r.text }}</strong><ng-container *ngIf="!r.strong">{{ r.text }}</ng-container></ng-container></p></div>
        <div class="dhp-foot">
          <span class="dhp-src">{{ src(c) }}</span>
          <span class="dhp-held" *ngIf="where(c) as w; else take">{{ 'dhc.already' | t: { slot: w } }}
            <button mat-stroked-button type="button" *ngIf="fromOf(c) !== data.slot" (click)="ref.close({ from: fromOf(c) })" data-dhc-bring>{{ 'dhc.bring' | t }}</button></span>
          <ng-template #take><button mat-flat-button color="primary" type="button" (click)="ref.close({ card: c })" data-dhc-take>{{ 'dhc.take' | t }}</button></ng-template>
        </div>
      </li>
    </ul>
    <div class="dhp-typed" *ngIf="q.trim()" data-dhc-typed>
      <p class="dhp-help">{{ 'dhc.useTypedHelp' | t }}</p>
      <button mat-stroked-button type="button" (click)="ref.close({ typed: q.trim() })" data-dhc-use-typed>{{ 'dhc.useTyped' | t: { name: q.trim() } }}</button>
    </div>
    <p class="dhp-src dhp-compat" *ngIf="notice">{{ notice.sourceTitle }} · {{ notice.compatibility }}</p>
    <details class="dhp-notice" *ngIf="notice" data-dhc-notice>
      <summary>{{ 'dhc.aboutText' | t }}</summary>
      <p>{{ notice.attribution }}</p>
      <p>{{ notice.modifications }}</p>
      <p>{{ notice.endorsement }} {{ notice.compatibility }}</p>
      <p><a [href]="notice.source" target="_blank" rel="noopener">{{ 'dhc.srd' | t }}</a> · <a [href]="notice.licenceUrl" target="_blank" rel="noopener">{{ 'dhc.licence' | t }}</a></p>
    </details>
  </mat-dialog-content>
  <mat-dialog-actions align="end"><button mat-button mat-dialog-close>{{ 'dhc.close' | t }}</button></mat-dialog-actions>
  `,
})
export class DhCardPickerDialog implements OnInit {
  fromOf(c: SrdCard): SlotId | undefined { return this.onSheet.get(c.id); }
  q = '';
  cards: SrdCard[] = [];
  shown: SrdCard[] = [];
  domains: { name: string; classes?: string[] }[] = [];
  chosen = new Set<string>();
  yours: string[] = [];
  level: number | null = null;
  maxLevel: number | null = null;
  notice?: SrdNotice;
  loaded = false;
  status = '';
  private onSheet = new Map<string, SlotId>();
  readonly runs = runs;

  constructor(@Inject(MAT_DIALOG_DATA) public data: PickerData, public ref: MatDialogRef<DhCardPickerDialog, Picked>,
              private svc: DhCardsService, private char: CharacterService) {
    this.q = data.q || '';
  }

  get slotName() { return slotWords(this.data.slot); }
  get domainHelp() {
    return this.yours.length ? t('dhc.domainsYours', { list: this.yours.join(', ') }) : t('dhc.domainsNone');
  }

  async ngOnInit() {
    this.status = t('state.loading');
    try {
      const l = await this.svc.list();
      const sheet = this.char.getData();
      this.cards = l.cards;
      this.domains = l.domains;
      this.notice = l.notice;
      this.yours = sheetDomains(sheet, l.domains);
      this.chosen = new Set(this.yours);
      this.level = this.maxLevel = sheetLevel(sheet);
      this.onSheet = held(sheet);
      this.loaded = true;
      this.apply();
    } catch {
      this.status = t('dhc.failed');
    }
  }

  toggle(d: string) {
    if (this.chosen.has(d)) this.chosen.delete(d); else this.chosen.add(d);
    this.apply();
  }

  apply() {
    if (!this.loaded) return;
    this.shown = filterCards(this.cards, { domains: [...this.chosen], maxLevel: this.maxLevel, q: this.q });
    const n = this.shown.length;
    this.status = n ? (n === 1 ? t('dhc.count1') : t('dhc.count', { n })) : t('dhc.none');
  }

  where(c: SrdCard): string | null {
    const s = this.onSheet.get(c.id);
    return s ? slotWords(s) : null;
  }

  meta(c: SrdCard) { return metaLine(c, t); }
  src(c: SrdCard) {
    return t('dhc.source', { where: [c.source?.title || this.notice?.sourceTitle, c.page ? 'p. ' + c.page : ''].filter(Boolean).join(', ') });
  }
  byId(_: number, c: SrdCard) { return c.id; }
}
