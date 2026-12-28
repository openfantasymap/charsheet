import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { problem } from '../workshop/strings';
import { acceptBody, draftToForm, keysAtLeast, MissingSystem, missingBody, percent, reasonWords, Reason, RulesetForm, Suggestion } from './rulesets';
import { NewRulesetFormComponent } from './new-ruleset-form.component';
import './rulesets-strings';

/**
 * The editors' "Which ruleset is each book for?": gm-central's suggestions for the works and
 * listings in no ruleset, each with its best candidate (another can be picked), a confidence and
 * the reasons. Accept one, or select many and accept them together; "Not this one" dismisses a
 * candidate for that book. Every acceptance is audited by gm-central; nothing is applied by itself.
 */
@Component({
  selector: 'app-ruleset-suggestions',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, NewRulesetFormComponent],
  template: `
  <section class="section card ed-block" aria-labelledby="rsb-sug-h" data-rs-suggestions>
    <h3 id="rsb-sug-h">{{ 'rsb.sugTitle' | t }}</h3>
    <p class="hint">{{ 'rsb.sugLede' | t }}</p>
    <p class="loading" *ngIf="!list && !error" role="status">{{ 'state.loading' | t }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice" *ngIf="note" role="status" data-rs-sug-note><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ note }}</span></p>
    <p class="notice warn" *ngIf="wikidataState === 'unavailable'" role="status"><mat-icon aria-hidden="true">cloud_off</mat-icon><span>{{ 'rsb.wikidataOff' | t }}</span></p>
    <section class="rsm" *ngIf="missing.length" aria-labelledby="rsm-h" data-rs-missing>
      <h4 id="rsm-h">{{ 'rsm.title' | t }}</h4>
      <p class="hint">{{ 'rsm.lede' | t }}</p>
      <article class="rsm-group" *ngFor="let g of missing; trackBy: trackG" [attr.data-rs-missing-group]="g.key">
        <h5 class="rsm-head">{{ 'rsm.line' | t: { title: g.title, n: g.count } }}<span class="rsm-qid" *ngIf="g.qid">Wikidata <a [href]="'https://www.wikidata.org/wiki/' + g.qid" target="_blank" rel="noopener noreferrer">{{ g.qid }}</a></span>
          <span class="wk-chip" [class.ok]="g.level === 'high'" [class.warn]="g.level === 'low'">{{ 'rsb.confidence' | t }}: {{ 'rsb.level.' + g.level | t }}</span></h5>
        <ul class="rsb-list">
          <li class="rsb-row" *ngFor="let b of g.books" [class.on]="pickedOf(g).has(b.key)" [attr.data-rs-missing-book]="b.key">
            <input type="checkbox" [checked]="pickedOf(g).has(b.key)" (change)="toggleBook(g, b.key)" [attr.aria-label]="'rsb.selectRow' | t: { title: b.title }">
            <div class="rsb-main">
              <a class="row-title" *ngIf="b.workId" [routerLink]="['/editorial', 'works', b.workId]">{{ b.title }}</a><span class="row-title" *ngIf="!b.workId">{{ b.title }}</span>
              <div class="row-sub">{{ 'rsb.confidence' | t }} {{ pct(b.confidence) }}<ng-container *ngIf="b.publisher"> · {{ 'rsb.by' | t: { publisher: b.publisher } }}</ng-container></div>
              <ul class="rsb-reasons" [attr.aria-label]="'rsb.reasons' | t"><li *ngFor="let r of b.reasons">{{ why(r) }}</li></ul>
            </div>
          </li>
        </ul>
        <div class="rsb-tools" *ngIf="opened !== g.key">
          <button mat-flat-button color="primary" type="button" (click)="open(g)" [disabled]="busy || !pickedOf(g).size" data-rs-missing-open><mat-icon>library_add</mat-icon> {{ 'rsm.create' | t: { n: pickedOf(g).size } }}</button>
          <button mat-button type="button" (click)="notNow(g)" [disabled]="busy" data-rs-missing-dismiss>{{ 'rsm.notNow' | t }}</button>
        </div>
        <div class="rsm-form" *ngIf="opened === g.key">
          <p class="hint">{{ 'rsm.formHelp' | t: { n: pickedOf(g).size } }}</p>
          <app-new-ruleset-form [form]="form!" [busy]="busy" [error]="formError" [submitLabel]="'rsm.createGo' | t: { n: pickedOf(g).size }" (submitted)="createFor(g, $event)">
            <button mat-button type="button" (click)="opened = ''">{{ 'action.cancel' | t }}</button></app-new-ruleset-form>
        </div>
      </article>
    </section>
    <ng-container *ngIf="list">
      <p class="wk-empty" *ngIf="!list.length">{{ 'rsb.none' | t }}</p>
      <div class="rsb-tools" *ngIf="list.length">
        <button mat-stroked-button type="button" (click)="selectHigh()" [disabled]="busy" data-rs-select-high><mat-icon>done_all</mat-icon> {{ 'rsb.selectHigh' | t }}</button>
        <button mat-button type="button" (click)="selected.clear()" [disabled]="busy || !selected.size">{{ 'rsb.selectNone' | t }}</button>
        <button mat-flat-button color="primary" type="button" (click)="acceptSelected()" [disabled]="busy || !selected.size" data-rs-accept-selected>
          <mat-icon>check</mat-icon> {{ 'rsb.acceptSelected' | t: { n: selected.size } }}</button>
      </div>
      <ul class="rsb-list">
        <li class="rsb-row" *ngFor="let s of list; trackBy: track" [class.on]="selected.has(s.key)" [attr.data-rs-suggestion]="s.key" [attr.data-level]="s.best.level">
          <input type="checkbox" [checked]="selected.has(s.key)" (change)="toggle(s.key)" [attr.aria-label]="'rsb.selectRow' | t: { title: s.title }" data-rs-select>
          <div class="rsb-main">
            <a class="row-title" *ngIf="s.workId" [routerLink]="['/editorial', 'works', s.workId]">{{ s.title }}</a>
            <span class="row-title" *ngIf="!s.workId">{{ s.title }}</span>
            <div class="row-sub"><ng-container *ngIf="s.publisher">{{ 'rsb.by' | t: { publisher: s.publisher } }}</ng-container>
              <ng-container *ngIf="s.type === 'listing'"><ng-container *ngIf="s.publisher"> · </ng-container>{{ 'rsb.listing' | t }}</ng-container></div>
            <div class="rsb-pick">
              <label><span class="visually-hidden">{{ 'rsb.ruleset' | t }}</span>
                <select [ngModel]="pickOf(s)" (ngModelChange)="picked[s.key] = $event" [attr.aria-label]="('rsb.ruleset' | t) + ': ' + s.title" data-rs-candidate>
                  <option *ngFor="let c of s.candidates" [value]="c.rulesetId">{{ c.title }} · {{ pct(c.confidence) }}</option></select></label>
              <span class="wk-chip" [class.ok]="cand(s).level === 'high'" [class.warn]="cand(s).level === 'low'">{{ 'rsb.confidence' | t }}: {{ 'rsb.level.' + cand(s).level | t }}</span>
            </div>
            <ul class="rsb-reasons" [attr.aria-label]="'rsb.reasons' | t"><li *ngFor="let r of cand(s).reasons">{{ why(r) }}</li></ul>
          </div>
          <div class="rsb-actions">
            <button mat-stroked-button type="button" (click)="acceptOne(s)" [disabled]="busy" data-rs-accept><mat-icon>check</mat-icon> {{ 'rsb.accept' | t }}</button>
            <button mat-button type="button" (click)="dismiss(s)" [disabled]="busy" data-rs-dismiss>{{ 'rsb.dismiss' | t }}</button>
          </div>
        </li>
      </ul>
      <p class="hint" *ngIf="without">{{ 'rsb.without' | t: { n: without } }}</p>
    </ng-container>
  </section>
  `,
})
export class RulesetSuggestionsComponent implements OnInit {
  @Output() changed = new EventEmitter<void>();
  list: Suggestion[] | null = null;
  /** Game systems no ruleset plays, and the books that would go there. */
  missing: MissingSystem[] = [];
  private pickedBooks = new Map<string, Set<string>>();
  opened = '';
  form?: RulesetForm;
  formError = '';
  selected = new Set<string>();
  picked: Record<string, string> = {};
  without = 0;
  wikidataState = 'ok';
  busy = false;
  error = '';
  note = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService) {}

  ngOnInit() { this.load(); }

  async load() {
    this.error = '';
    try {
      const out = await this.gmc.edRulesetSuggestions({ lang: this.i18n.lang() });
      const list: Suggestion[] = out.suggestions || [];
      this.list = list;
      this.without = out.without || 0;
      this.wikidataState = out.wikidata?.state || 'ok';
      this.missing = out.missing || [];
      const keys = new Set(list.map((s) => s.key));
      for (const k of [...this.selected]) if (!keys.has(k)) this.selected.delete(k);
    } catch (e) { this.error = problem(e); }
  }

  track = (_: number, s: Suggestion) => s.key;
  trackG = (_: number, g: MissingSystem) => g.key;
  /** The books chosen for a missing ruleset: all of them, until the editor unticks one. */
  pickedOf(g: MissingSystem): Set<string> {
    let p = this.pickedBooks.get(g.key);
    if (!p) this.pickedBooks.set(g.key, (p = new Set(g.books.map((b) => b.key))));
    return p;
  }
  toggleBook(g: MissingSystem, k: string) { const p = this.pickedOf(g); if (p.has(k)) p.delete(k); else p.add(k); }
  open(g: MissingSystem) { this.opened = g.key; this.form = draftToForm(g.draft); this.formError = ''; }

  async createFor(g: MissingSystem, form: RulesetForm) {
    this.busy = true;
    this.formError = '';
    try {
      const out = await this.gmc.edCreateFromMissing(missingBody(g, this.pickedOf(g), form));
      this.note = this.i18n.t('rsm.created', { title: out.ruleset?.titles?.en || out.ruleset?.title?.en || form.en, n: out.accepted || 0 });
      this.opened = '';
      this.pickedBooks.delete(g.key);
      await this.load();
      this.changed.emit();
    } catch (e) { this.formError = problem(e); } finally { this.busy = false; }
  }

  async notNow(g: MissingSystem) {
    this.busy = true;
    try { await this.gmc.edDismissSystem(g.key); this.note = this.i18n.t('rsm.dismissed', { title: g.title }); await this.load(); }
    catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }
  pickOf(s: Suggestion) { return this.picked[s.key] || s.best.rulesetId; }
  cand(s: Suggestion) { return s.candidates.find((c) => c.rulesetId === this.pickOf(s)) || s.best; }
  pct(c: number) { return percent(c); }
  why(r: Reason) { const w = reasonWords(r); return this.i18n.t(w.key, w.v); }
  toggle(k: string) { if (this.selected.has(k)) this.selected.delete(k); else this.selected.add(k); }
  selectHigh() { for (const k of keysAtLeast(this.list || [], 'high')) this.selected.add(k); }

  private async accept(keys: string[]) {
    if (!this.list || !keys.length) return;
    this.busy = true;
    this.note = '';
    try {
      const out = await this.gmc.edAcceptSuggestions(acceptBody(this.list, keys, this.picked));
      const failed = (out.results || []).filter((r: any) => !r.ok);
      this.note = this.i18n.t('rsb.accepted', { n: out.accepted || 0 })
        + (failed.length ? ' ' + this.i18n.t('rsb.acceptFailed', { n: failed.length, why: failed.map((f: any) => f.detail).join('; ') }) : '');
      for (const k of keys) this.selected.delete(k);
      await this.load();
      this.changed.emit();
    } catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }

  acceptOne(s: Suggestion) { return this.accept([s.key]); }
  acceptSelected() { return this.accept([...this.selected]); }

  async dismiss(s: Suggestion) {
    this.busy = true;
    try {
      await this.gmc.edDismissSuggestion(s.key, this.pickOf(s));
      delete this.picked[s.key];
      this.note = this.i18n.t('rsb.dismissed');
      await this.load();
    } catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }
}
