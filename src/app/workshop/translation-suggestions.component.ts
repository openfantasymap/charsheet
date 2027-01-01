import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from './gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { problem } from './strings';
import { refusalOf, storeName } from './books';
import { conflictWords, Edition, editionLang, indication, langName, LANGS, linkBody, stillDiffer, TranslationSuggestion, Words } from './work-lang';
import './work-lang-strings';

/**
 * The editors' "Same book, another language" (gm-central §7.39): editions of one title in
 * different languages, shown as an indication ("Italian edition of “…”"), never as a merge. Link
 * them as translations, fix a language that is wrong (then they are one book, offered to merge
 * under "Looks like the same book"), or dismiss.
 */
@Component({
  selector: 'app-translation-suggestions',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <section class="section card ed-block" aria-labelledby="ed-tr" *ngIf="items?.length || showDismissed || error" data-ed-translations>
    <h3 id="ed-tr"><mat-icon aria-hidden="true" inline>translate</mat-icon> {{ 'wl.title' | t }}</h3>
    <p class="hint">{{ 'wl.help' | t }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice" *ngIf="note" role="status" data-tr-note><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ note }}</span></p>
    <article class="trs-item" *ngFor="let s of items; trackBy: track" [attr.data-tr-suggestion]="s.key">
      <p class="trs-head" data-tr-indication><mat-icon aria-hidden="true">translate</mat-icon>
        <b>{{ words(ind(s)) }}</b></p>
      <div class="row-sub" *ngIf="s.publisher">{{ s.publisher }}</div>
      <ul class="rows trs-eds">
        <li class="row" *ngFor="let e of s.editions" [attr.data-tr-edition]="e.workId || e.productId" [class.trs-unmarked]="!e.lang">
          <div class="row-main"><mat-icon aria-hidden="true">{{ e.workId ? 'menu_book' : 'sell' }}</mat-icon>
            <div>
              <a class="row-title" *ngIf="e.workId" [routerLink]="['/editorial', 'works', e.workId]">{{ e.title || e.workId }}</a>
              <span class="row-title" *ngIf="!e.workId">{{ e.title || e.productId }}</span>
              <div class="row-sub"><span class="wk-chip" [class.warn]="!e.lang" data-tr-lang>{{ langLine(e) }}</span>
                · {{ (e.workId ? 'wl.inWork' : 'wl.listing') | t }}<ng-container *ngFor="let l of e.listings"> · <code>{{ l.productId }}</code><ng-container *ngIf="store(l)"> ({{ store(l) }})</ng-container></ng-container></div>
              <div class="row-sub trs-conflict" *ngIf="conflict(e) as c" data-tr-conflict><mat-icon inline aria-hidden="true">warning</mat-icon> {{ words(c) }}</div>
              <label class="wk-field trs-fix" *ngIf="fixing === s.key"><span>{{ 'wl.lang' | t }}</span>
                <select [name]="'fix-' + idOf(e)" [(ngModel)]="fixed[idOf(e)]" [attr.data-tr-fix]="idOf(e)">
                  <option value="">{{ 'wl.notMarked' | t }}</option>
                  <option *ngFor="let l of langs" [value]="l">{{ name(l) }}</option></select></label>
            </div></div>
        </li>
      </ul>
      <p class="hint" *ngIf="s.dismissed">{{ 'wl.dismissedBy' | t: { date: day(s.dismissed.at) } }}<ng-container *ngIf="s.dismissed.note"> · “{{ s.dismissed.note }}”</ng-container></p>
      <p class="hint" *ngIf="fixing === s.key">{{ 'wl.fixHelp' | t }}</p>
      <div class="rsb-tools" *ngIf="fixing !== s.key">
        <button mat-flat-button color="primary" type="button" (click)="link(s)" [disabled]="busy" data-tr-link><mat-icon>link</mat-icon> {{ 'wl.link' | t }}</button>
        <button mat-stroked-button type="button" (click)="startFix(s)" [disabled]="busy" data-tr-wrong><mat-icon>edit</mat-icon> {{ 'wl.wrong' | t }}</button>
        <button mat-button type="button" *ngIf="!s.dismissed" (click)="dismiss(s)" [disabled]="busy" data-tr-dismiss>{{ 'wl.dismiss' | t }}</button>
        <button mat-button type="button" *ngIf="s.dismissed" (click)="dismiss(s, true)" [disabled]="busy">{{ 'wl.restore' | t }}</button>
      </div>
      <div class="rsb-tools" *ngIf="fixing === s.key">
        <button mat-flat-button color="primary" type="button" (click)="saveFix(s)" [disabled]="busy" data-tr-fix-save><mat-icon>save</mat-icon> {{ 'wl.fixSave' | t }}</button>
        <button mat-stroked-button type="button" *ngIf="differ(s)" (click)="link(s, true)" [disabled]="busy" data-tr-fix-link><mat-icon>link</mat-icon> {{ 'wl.fixLink' | t }}</button>
        <button mat-button type="button" (click)="fixing = ''" [disabled]="busy">{{ 'wl.cancel' | t }}</button>
      </div>
    </article>
    <label class="choice-inline rsd-show"><input type="checkbox" [(ngModel)]="showDismissed" (ngModelChange)="load()" name="tr-show"><span>{{ 'wl.showDismissed' | t }}</span></label>
  </section>
  `,
  styles: [`
    .trs-item { display: block; width: 100%; box-sizing: border-box; border: 1px solid var(--line, rgba(127,127,127,.3)); border-radius: 10px; padding: .7rem .9rem; margin: .7rem 0; }
    .trs-head { display: flex; gap: .4rem; align-items: center; margin: 0 0 .2rem; }
    .trs-eds { margin: .4rem 0; }
    .trs-conflict { display: flex; gap: .3rem; align-items: baseline; }
    .trs-fix { margin-top: .35rem; max-width: 16rem; }
    .rsd-show { display: flex; gap: .4rem; margin-top: .4rem; }
    code { font-size: .85em; }
  `],
})
export class TranslationSuggestionsComponent implements OnInit {
  /** A language was fixed or works were made: the editorial page reloads its works and suggestions. */
  @Output() changed = new EventEmitter<void>();
  items: TranslationSuggestion[] | null = null;
  langs = LANGS;
  showDismissed = false;
  busy = false;
  error = '';
  note = '';
  fixing = '';
  fixed: Record<string, string> = {};

  constructor(private gmc: GmCentralService, private i18n: I18nService) {}

  ngOnInit() { this.load(); }

  async load() {
    this.error = '';
    try {
      const r = await this.gmc.call<{ suggestions: TranslationSuggestion[]; languages?: string[] }>('GET', '/editorial/translation-suggestions', undefined,
        { lang: this.i18n.lang(), includeDismissed: this.showDismissed ? 'true' : undefined });
      this.items = r.suggestions || [];
      if (r.languages?.length) this.langs = r.languages.filter((l) => LANGS.includes(l)).concat(r.languages.filter((l) => !LANGS.includes(l)));
    } catch (e) { this.error = problem(e); this.items = this.items || []; }
  }

  track = (_: number, s: TranslationSuggestion) => s.key;
  idOf(e: Edition) { return e.workId || e.productId || ''; }
  ind(s: TranslationSuggestion) { return indication(s, this.i18n.lang()); }
  words(w: Words) { return this.i18n.t(w.key, w.v); }
  langLine(e: Edition) { return editionLang(e, this.i18n.lang(), (k, v) => this.i18n.t(k, v)); }
  conflict(e: Edition) { return conflictWords(e, this.i18n.lang()); }
  name(l: string) { const n = langName(l, this.i18n.lang()); return `${n.charAt(0).toUpperCase() + n.slice(1)} (${l})`; }
  store(l: { store?: string | null; url?: string | null }) { return storeName(l.store, l.url); }
  day(iso?: string | null) { return iso ? new Date(iso).toLocaleDateString(this.i18n.lang()) : ''; }
  differ(s: TranslationSuggestion) { return stillDiffer(s, this.fixed); }
  private err(e: unknown) { const c = refusalOf(e); this.error = c ? this.i18n.t(`bk.err.${c}`) : problem(e); }

  startFix(s: TranslationSuggestion) {
    this.fixing = s.key;
    this.fixed = Object.fromEntries(s.editions.map((e) => [this.idOf(e), e.lang || '']));
  }

  /** Linked as translations (with the languages the editor corrected, when fixing). */
  async link(s: TranslationSuggestion, withFix = false) {
    this.busy = true; this.error = '';
    try {
      await this.gmc.call('POST', '/editorial/translations', linkBody(s, withFix ? this.fixed : {}));
      this.note = this.i18n.t('wl.linkDone');
      this.fixing = '';
      await this.load();
      this.changed.emit();
    } catch (e) { this.err(e); } finally { this.busy = false; }
  }

  /** The editor-error case: each edition's language saved (a listing with no work gets its work first). */
  async saveFix(s: TranslationSuggestion) {
    this.busy = true; this.error = '';
    try {
      for (const e of s.editions) {
        const id = this.idOf(e);
        const v = this.fixed[id] ?? '';
        if (v === (e.lang || '')) continue;
        let wid = e.workId;
        if (!wid) {
          const made = await this.gmc.edCreateWork({ title: { en: e.title || e.productId || '' }, publisher: s.publisher || undefined, kind: 'core', listings: [e.productId!] });
          wid = made.workId;
        }
        await this.gmc.call('PUT', `/editorial/works/${encodeURIComponent(wid)}/lang`, { lang: v || null });
      }
      this.note = this.i18n.t(stillDiffer(s, this.fixed) ? 'wl.fixDone' : 'wl.fixSame');
      this.fixing = '';
      await this.load();
      this.changed.emit();
    } catch (e) { this.err(e); } finally { this.busy = false; }
  }

  async dismiss(s: TranslationSuggestion, undo = false) {
    this.busy = true; this.error = '';
    try {
      await this.gmc.call('POST', '/editorial/translation-suggestions/dismiss', { key: s.key, ...(undo ? { undo: true } : {}) });
      this.note = undo ? '' : this.i18n.t('wl.dismissDone');
      await this.load();
    } catch (e) { this.err(e); } finally { this.busy = false; }
  }
}
