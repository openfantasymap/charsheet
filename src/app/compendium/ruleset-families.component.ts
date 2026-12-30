import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { problem } from '../workshop/strings';
import { percent } from './rulesets';
import { FamilyCandidate, familyReasonWords, FamilySuggestion, Merge, splitWeak, titled } from './ruleset-merge';
import { RulesetMergePanelComponent } from './ruleset-merge-panel.component';
import './rulesets-strings';
import './ruleset-merge-strings';

/**
 * "Games without a family" (gm-central §7.29): for each game the editors created that extends no
 * base, the engine it is probably built on, with the reasons; "Build it on …" sets it (audited),
 * "Not this engine" dismisses it. A game with a base's very name is offered "Merge it into …"
 * instead. The suggestions resting on the publisher alone are folded away.
 */
@Component({
  selector: 'app-ruleset-families',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, RulesetMergePanelComponent],
  template: `
  <section class="section card ed-block" aria-labelledby="rsf-h" data-rs-families>
    <h3 id="rsf-h">{{ 'rsf.title' | t }}</h3>
    <p class="hint">{{ 'rsf.lede' | t }}</p>
    <p class="loading" *ngIf="!strong && !error" role="status">{{ 'state.loading' | t }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice" *ngIf="note" role="status" data-rs-fam-note><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ note }}</span></p>
    <p class="notice warn" *ngIf="wikidataState === 'unavailable'" role="status"><mat-icon aria-hidden="true">cloud_off</mat-icon><span>{{ 'rsf.wikidataOff' | t }}</span></p>
    <ng-container *ngIf="strong">
      <p class="wk-empty" *ngIf="!strong.length && !weak.length">{{ 'rsf.none' | t }}</p>
      <ul class="rsb-list">
        <ng-container *ngFor="let s of strong; trackBy: track"><ng-container *ngTemplateOutlet="row; context: { $implicit: s }"></ng-container></ng-container>
      </ul>
      <details class="rsf-weak" *ngIf="weak.length" data-rs-fam-weak>
        <summary>{{ 'rsf.weak' | t: { n: weak.length } }}</summary>
        <p class="hint">{{ 'rsf.weakHelp' | t }}</p>
        <ul class="rsb-list"><ng-container *ngFor="let s of weak; trackBy: track"><ng-container *ngTemplateOutlet="row; context: { $implicit: s }"></ng-container></ng-container></ul>
      </details>
    </ng-container>
    <ng-template #row let-s>
      <li class="rsb-row rsf-row" [attr.data-rs-family-suggestion]="s.rulesetId" [attr.data-level]="s.best.level">
        <div class="rsb-main">
          <a class="row-title" [routerLink]="['/editorial', 'rulesets', s.rulesetId]">{{ s.title }}</a>
          <span class="hint" *ngIf="!s.duplicateOf?.length"> · {{ 'rsf.probably' | t: { base: s.best.title } }}</span>
          <div class="row-sub"><code>{{ s.rulesetId }}</code> · {{ 'rsmg.books' | t: { n: s.works } }}</div>
          <span class="wk-chip" [class.ok]="s.best.level === 'high'" [class.warn]="s.best.level === 'low'">{{ 'rsb.confidence' | t }}: {{ 'rsb.level.' + s.best.level | t }} ({{ pct(s.best.confidence) }})</span>
          <ul class="rsb-reasons" [attr.aria-label]="'rsb.reasons' | t"><li *ngFor="let r of s.best.reasons">{{ why(r).key | t: why(r).v }}</li></ul>
          <p class="rsf-dup" *ngIf="s.duplicateOf?.length" data-rs-fam-dup><mat-icon inline aria-hidden="true">content_copy</mat-icon> {{ 'rsf.dupOf' | t: { base: s.duplicateOf[0].title } }}</p>
        </div>
        <div class="rsf-actions" *ngIf="merging !== s.rulesetId">
          <button mat-stroked-button type="button" *ngIf="s.duplicateOf?.length" (click)="merging = s.rulesetId" [disabled]="busy" data-rs-fam-merge>
            <mat-icon>merge</mat-icon> {{ 'rsf.mergeInto' | t: { base: s.duplicateOf[0].title } }}</button>
          <button mat-stroked-button type="button" *ngIf="!s.duplicateOf?.length" (click)="accept(s, s.best)" [disabled]="busy" data-rs-fam-accept>
            <mat-icon>account_tree</mat-icon> {{ 'rsf.set' | t: { base: s.best.title } }}</button>
          <button mat-button type="button" (click)="dismiss(s, s.best)" [disabled]="busy" data-rs-fam-dismiss>{{ 'rsf.notThis' | t }}</button>
        </div>
        <app-ruleset-merge-panel *ngIf="merging === s.rulesetId" [survivor]="s.duplicateOf[0].id" [duplicates]="[s.rulesetId]"
          [titles]="titlesOf(s)" (merged)="merged($event)" (familySet)="familyDone($event, s)" (cancelled)="merging = ''"></app-ruleset-merge-panel>
      </li>
    </ng-template>
  </section>
  `,
  styles: [`
    .rsf-row { grid-template-columns: 1fr; }
    .rsf-actions { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
    .rsf-dup { display: flex; gap: .4rem; align-items: baseline; margin: .3rem 0; }
    .rsf-weak { margin-top: .6rem; }
    .rsf-weak summary { cursor: pointer; font-weight: 600; }
    code { font-size: .85em; }
  `],
})
export class RulesetFamiliesComponent implements OnInit {
  @Output() changed = new EventEmitter<void>();
  strong: FamilySuggestion[] | null = null;
  weak: FamilySuggestion[] = [];
  wikidataState = 'ok';
  merging = '';
  busy = false;
  error = '';
  note = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService) {}

  ngOnInit() { this.load(); }

  async load() {
    this.error = '';
    try {
      const out = await this.gmc.call<any>('GET', '/editorial/ruleset-families', undefined, { lang: this.i18n.lang() });
      const { strong, weak } = splitWeak(out.suggestions || []);
      this.strong = strong;
      this.weak = weak;
      this.wikidataState = out.wikidata?.state || 'ok';
    } catch (e) { this.error = problem(e); }
  }

  track = (_: number, s: FamilySuggestion) => s.rulesetId;
  pct(c: number) { return percent(c); }
  why(r: any) { return familyReasonWords(r); }
  titlesOf(s: FamilySuggestion): Record<string, string> { return { [s.rulesetId]: s.title, ...Object.fromEntries((s.duplicateOf || []).map((d) => [d.id, d.title])) }; }

  async accept(s: FamilySuggestion, c: FamilyCandidate) {
    this.busy = true;
    try {
      await this.gmc.call('POST', '/editorial/ruleset-families/accept', { rulesetId: s.rulesetId, base: c.base, reasons: c.reasons });
      this.note = this.i18n.t('rsf.setDone', { game: s.title, base: c.title });
      await this.load();
      this.changed.emit();
    } catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }

  async dismiss(s: FamilySuggestion, c: FamilyCandidate) {
    this.busy = true;
    try {
      await this.gmc.call('POST', '/editorial/ruleset-families/dismiss', { rulesetId: s.rulesetId, base: c.base });
      this.note = '';
      await this.load();
    } catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }

  async merged(m: Merge) {
    this.merging = '';
    this.note = this.i18n.t('rsmg.done', { dup: m.duplicates.map((d) => titled(d)).join(', '), keep: titled(m.survivor) });
    await this.load();
    this.changed.emit();
  }

  async familyDone(e: { rulesetId: string; base: string }, s: FamilySuggestion) {
    this.merging = '';
    const t = this.titlesOf(s);
    this.note = this.i18n.t('rsf.setDone', { game: t[e.rulesetId] || e.rulesetId, base: t[e.base] || e.base });
    await this.load();
    this.changed.emit();
  }
}
