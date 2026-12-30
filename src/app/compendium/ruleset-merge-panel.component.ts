import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { GmcError } from '../workshop/gm-central';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { problem } from '../workshop/strings';
import { aliasLines, Brief, canMerge, conflictValue, Merge, mergeBody, moveLines, Preview, Words } from './ruleset-merge';
import './ruleset-merge-strings';

/**
 * The merge of one or more duplicate rulesets into a survivor (gm-central §7.29): which one stays
 * (when two are offered), what would move, what keeps working, the conflicts to settle, the
 * warnings, then "Merge into …". Nothing is written until that button; gm-central refuses a merge
 * whose rulesets changed since the preview (the panel then shows the new one).
 */
@Component({
  selector: 'app-ruleset-merge-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <section class="rsmp" aria-live="polite" data-rs-merge-panel>
    <h4 class="rsmp-h">{{ 'rsmg.panel' | t: { dup: dupNames, keep: keepName } }}</h4>
    <fieldset class="rsmp-which" *ngIf="options.length > 1">
      <legend>{{ 'rsmg.which' | t }}</legend>
      <label class="choice-inline" *ngFor="let o of options" [attr.data-rs-keep]="o.id">
        <input type="radio" name="rsmp-keep" [value]="o.id" [ngModel]="survivor" (ngModelChange)="swap($event)" [disabled]="busy">
        <span>{{ 'rsmg.keepThis' | t: { title: o.title } }} <code>{{ o.id }}</code><em *ngIf="o.id === suggested"> · {{ 'rsmg.suggested' | t }}</em></span></label>
    </fieldset>
    <p class="loading" *ngIf="!p && !error" role="status">{{ 'rsmg.loading' | t }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice" *ngIf="info" role="status"><mat-icon aria-hidden="true">info</mat-icon><span>{{ info }}</span></p>
    <ng-container *ngIf="p">
      <div class="rsmp-advice" *ngIf="p.advice as a" data-rs-merge-advice>
        <h5><mat-icon inline aria-hidden="true">account_tree</mat-icon> {{ 'rsmg.advice.title' | t }}</h5>
        <p>{{ a.message }}</p>
        <div class="rsmp-tools">
          <button mat-stroked-button type="button" *ngIf="a.recommend === 'swap-survivor'" (click)="swap(a.base.id)" [disabled]="busy" data-rs-merge-swap>{{ 'rsmg.advice.swap' | t }}</button>
          <ng-container *ngFor="let alt of a.alternative">
            <button mat-stroked-button type="button" *ngIf="!alt.already" (click)="setFamily(alt.rulesetId, alt.base)" [disabled]="busy" [attr.data-rs-merge-setfamily]="alt.rulesetId">
              <mat-icon>call_split</mat-icon> {{ 'rsmg.keepBoth' | t: { game: labelOf(alt.rulesetId), base: labelOf(alt.base) } }}</button></ng-container>
        </div>
      </div>
      <p class="notice error" *ngFor="let e of p.errors" role="alert" data-rs-merge-error><mat-icon aria-hidden="true">block</mat-icon><span>{{ 'rsmg.error.' + e.code | t: { detail: e.detail } }}</span></p>
      <p class="rsmp-result" data-rs-merge-result><mat-icon inline aria-hidden="true">task_alt</mat-icon> {{ 'rsmg.result' | t: result }}</p>
      <h5>{{ 'rsmg.moves' | t: { title: keepShort } }}</h5>
      <ul class="rsmp-list" *ngIf="moves.length; else nothing" data-rs-merge-moves>
        <li *ngFor="let m of moves">{{ m.key | t: m.v }}</li></ul>
      <ng-template #nothing><p class="hint" data-rs-merge-nothing>{{ 'rsmg.movesNone' | t: { dup: dupNames, keep: keepName } }}</p></ng-template>
      <h5>{{ 'rsmg.keeps' | t }}</h5>
      <ul class="rsmp-list" data-rs-merge-alias>
        <li>{{ 'rsmg.alias' | t: { ids: dupIds, keep: keepShort } }}</li>
        <li *ngFor="let m of alias">{{ m.key | t: m.v }}</li></ul>
      <fieldset class="rsmp-conf" *ngIf="p.conflicts.length" data-rs-merge-conflicts>
        <legend>{{ 'rsmg.conflicts' | t }}</legend>
        <div class="rsmp-c" *ngFor="let c of p.conflicts" [attr.data-rs-conflict]="c.field">
          <span class="rsmp-cl">{{ 'rsmg.conflict.' + c.field | t: { title: c.title || c.workId || '' } }}</span>
          <label class="choice-inline"><input type="radio" [name]="'c-' + ckey(c)" value="survivor" [ngModel]="choice(c)" (ngModelChange)="choose(c, $event)" [disabled]="busy">
            <span>{{ 'rsmg.keepValue' | t: { value: val(c.field, c.survivor) } }}</span></label>
          <label class="choice-inline" *ngFor="let d of dupsOf[ckey(c)]"><input type="radio" [name]="'c-' + ckey(c)" [value]="d.id" [ngModel]="choice(c)" (ngModelChange)="choose(c, $event)" [disabled]="busy">
            <span>{{ 'rsmg.takeValue' | t: { value: val(c.field, d.v), from: nameOf(d.id) } }}</span></label>
        </div>
      </fieldset>
      <div class="rsmp-warn" *ngFor="let w of p.warnings" [attr.data-rs-merge-warning]="w.code">
        <mat-icon aria-hidden="true">warning</mat-icon>
        <span>{{ 'rsmg.warn.' + w.code | t: { id: nameOf(w.rulesetId || ''), aotm: (w.aotm || []).join(', '), n: (w.family || []).length } }}</span></div>
      <label class="choice-inline rsmp-confirm" *ngIf="seeded" data-rs-merge-confirm>
        <input type="checkbox" [(ngModel)]="confirmed" name="rsmp-confirm" [disabled]="busy"><span>{{ 'rsmg.warn.confirm' | t }}</span></label>
      <label class="wk-field rsmp-note"><span>{{ 'rsmg.note' | t }}</span><input name="rsmp-note" [(ngModel)]="note" maxlength="500" [disabled]="busy"></label>
      <div class="rsmp-tools">
        <button mat-flat-button color="primary" type="button" (click)="merge()" [disabled]="busy || !ok" data-rs-merge-go><mat-icon>merge</mat-icon> {{ 'rsmg.go' | t: { keep: result.title + ' (' + result.id + ')' } }}</button>
        <button mat-button type="button" (click)="cancelled.emit()" [disabled]="busy">{{ 'action.cancel' | t }}</button>
      </div>
    </ng-container>
  </section>
  `,
  styles: [`
    .rsmp { border-top: 1px solid var(--line, rgba(127,127,127,.3)); margin-top: .6rem; padding-top: .6rem; }
    .rsmp-h { margin: 0 0 .4rem; }
    .rsmp h5 { margin: .8rem 0 .3rem; font-size: .95rem; }
    .rsmp-list { margin: 0; padding-left: 1.2rem; }
    .rsmp-list li { margin: .15rem 0; }
    .rsmp-which, .rsmp-conf { border: 1px solid var(--line, rgba(127,127,127,.3)); border-radius: 8px; padding: .4rem .7rem; margin: .6rem 0; }
    .rsmp-which label, .rsmp-c label { display: flex; gap: .4rem; align-items: baseline; margin: .2rem 0; }
    .rsmp-c { margin: .3rem 0 .5rem; }
    .rsmp-cl { font-weight: 600; display: block; }
    .rsmp-advice { border-left: 4px solid var(--accent, #3f7fbf); padding: .3rem .7rem; margin: .5rem 0; background: var(--surface-2, rgba(63,127,191,.08)); border-radius: 4px; }
    .rsmp-advice h5 { margin: .2rem 0; }
    .rsmp-warn { display: flex; gap: .4rem; align-items: flex-start; margin: .4rem 0; }
    .rsmp-warn mat-icon { color: var(--warn, #b26a00); flex: none; }
    .rsmp-confirm { display: flex; gap: .4rem; margin: .3rem 0 .6rem; font-weight: 600; }
    .rsmp-note { display: block; max-width: 36rem; }
    .rsmp-note input { width: 100%; }
    .rsmp-result { font-weight: 600; margin: .6rem 0 0; }
    .rsmp-tools { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .6rem; }
    code { font-size: .85em; }
  `],
})
export class RulesetMergePanelComponent implements OnInit {
  /** The ruleset that stays. */
  @Input() survivor = '';
  /** The rulesets merged into it. */
  @Input() duplicates: string[] = [];
  /** Two rulesets to choose the survivor from (a duplicates pair); the other becomes the duplicate. */
  @Input() options: Brief[] = [];
  @Input() suggested = '';
  /** Ruleset titles by id (for words). */
  @Input() titles: Record<string, string> = {};
  @Output() merged = new EventEmitter<Merge>();
  @Output() familySet = new EventEmitter<{ rulesetId: string; base: string }>();
  @Output() cancelled = new EventEmitter<void>();

  p: Preview | null = null;
  moves: Words[] = [];
  alias: Words[] = [];
  prefer: Record<string, string> = {};
  roles: Record<string, 'core' | 'supplement'> = {};
  confirmed = false;
  note = '';
  busy = false;
  error = '';
  info = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService) {}

  /** Made anew for each pair or ruleset (its inputs are set once): the preview loads at once. */
  ngOnInit() { this.load(); }

  get keepName() { return this.labelOf(this.survivor, true); }
  get dupNames() { return this.duplicates.map((d) => this.labelOf(d, true)).join(', '); }
  get dupIds() { return this.duplicates.join(', '); }
  get seeded() { return !!this.p?.warnings.some((w) => w.code === 'seeded'); }
  get ok() { return canMerge(this.p, this.confirmed); }

  nameOf(id: string): string {
    const m = this.p?.moves;
    const all = [...(this.p ? [this.p.survivor, ...this.p.duplicates, ...(m?.family || []), ...(m?.compatibleWith || [])] : []), ...this.options];
    const b = all.find((x) => x.id === id);
    return b?.title || this.p?.names?.[id] || this.titles[id] || id;
  }
  /** A name that tells the two apart when they share it: with its kind (and its id, `withId`). */
  labelOf(id: string, withId = false): string {
    const name = this.nameOf(id);
    const ids = [this.survivor, ...this.duplicates];
    if (ids.filter((x) => this.nameOf(x) === name).length < 2) return withId ? `${name} (${id})` : name;
    const b = [...(this.p ? [this.p.survivor, ...this.p.duplicates] : []), ...this.options].find((x) => x.id === id);
    const kind = this.i18n.t(b?.kind === 'base' ? 'rsmg.base' : 'rsmg.game');
    return withId ? `${name} (${kind}, ${id})` : `${name} (${kind})`;
  }
  get keepShort() { return this.labelOf(this.survivor); }
  /** What the kept ruleset is after the merge: its name (the choice made), its id, its books. */
  get result() {
    const p = this.p!;
    return { title: p.after.title, id: p.survivor.id, n: (p.survivor.works || 0) + p.moves.works.length };
  }
  val(field: string, v: any) { return field === 'kind' ? this.i18n.t(v === 'base' ? 'rsmg.base' : 'rsmg.game') : conflictValue(field, v, this.i18n.lang()); }
  ckey(c: { field: string; workId?: string }) { return c.workId ? `${c.field}-${c.workId}` : c.field; }
  /** Each conflict's duplicate values, made once per preview: a list made anew on every check would
   *  re-create its radio buttons (and their ngModel) on every change detection, for ever. */
  dupsOf: Record<string, { id: string; v: any }[]> = {};
  choice(c: { field: string; workId?: string; duplicates: Record<string, any> }) {
    if (c.field === 'work-role') {
      const r = this.roles[c.workId!];
      return (r && Object.keys(c.duplicates).find((k) => c.duplicates[k] === r)) || 'survivor';
    }
    return this.prefer[c.field] || 'survivor';
  }
  choose(c: { field: string; workId?: string; duplicates: Record<string, any> }, v: string) {
    if (c.field === 'work-role') {
      if (v === 'survivor') delete this.roles[c.workId!];
      else this.roles[c.workId!] = c.duplicates[v];
    } else if (v === 'survivor') delete this.prefer[c.field];
    else this.prefer[c.field] = v;
    this.load();
  }

  swap(id: string) {
    const all = this.options.length ? this.options.map((o) => o.id) : [this.survivor, ...this.duplicates];
    if (!all.includes(id) || id === this.survivor) return;
    this.duplicates = all.filter((x) => x !== id);
    this.survivor = id;
    this.prefer = {};
    this.roles = {};
    this.load();
  }

  private body(extra: Record<string, any> = {}) {
    return mergeBody(this.survivor, this.duplicates, { prefer: this.prefer, roles: this.roles, ...extra });
  }

  async load() {
    if (!this.survivor || !this.duplicates.length) return;
    this.error = '';
    try {
      const p = await this.gmc.call<Preview>('POST', '/editorial/ruleset-merges/preview', this.body(), { lang: this.i18n.lang() });
      this.dupsOf = Object.fromEntries(p.conflicts.map((c) => [this.ckey(c), Object.entries(c.duplicates).map(([id, v]) => ({ id, v }))]));
      this.p = p;
      const field = (f: string) => this.i18n.t('rsmg.conflict.' + f, { title: '' });
      this.moves = moveLines(p, (id) => this.labelOf(id), field);
      this.alias = aliasLines(p);
    } catch (e) { this.error = problem(e); }
  }

  async merge() {
    if (!this.p) return;
    this.busy = true;
    this.error = '';
    this.info = '';
    try {
      const m = await this.gmc.call<Merge>('POST', '/editorial/ruleset-merges',
        this.body({ confirmSeeded: this.confirmed, expect: this.p.fingerprint, note: this.note }), { lang: this.i18n.lang() });
      this.merged.emit(m);
    } catch (e: any) {
      if (e instanceof GmcError && e.detail?.error === 'changed_since_preview') {
        this.info = this.i18n.t('rsmg.changed');
        await this.load();
      } else this.error = problem(e);
    } finally { this.busy = false; }
  }

  async setFamily(rulesetId: string, base: string) {
    this.busy = true;
    this.error = '';
    try {
      await this.gmc.call('PUT', `/editorial/rulesets/${encodeURIComponent(rulesetId)}`, { extends: base }, { lang: this.i18n.lang() });
      this.familySet.emit({ rulesetId, base });
    } catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }
}
