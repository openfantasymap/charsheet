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
import { acceptBody, keysAtLeast, percent, reasonWords, Reason, Suggestion } from './rulesets';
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
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <section class="section card ed-block" aria-labelledby="rsb-sug-h" data-rs-suggestions>
    <h3 id="rsb-sug-h">{{ 'rsb.sugTitle' | t }}</h3>
    <p class="hint">{{ 'rsb.sugLede' | t }}</p>
    <p class="loading" *ngIf="!list && !error" role="status">{{ 'state.loading' | t }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice" *ngIf="note" role="status" data-rs-sug-note><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ note }}</span></p>
    <p class="notice warn" *ngIf="wikidataState === 'unavailable'" role="status"><mat-icon aria-hidden="true">cloud_off</mat-icon><span>{{ 'rsb.wikidataOff' | t }}</span></p>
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
      const keys = new Set(list.map((s) => s.key));
      for (const k of [...this.selected]) if (!keys.has(k)) this.selected.delete(k);
    } catch (e) { this.error = problem(e); }
  }

  track = (_: number, s: Suggestion) => s.key;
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
