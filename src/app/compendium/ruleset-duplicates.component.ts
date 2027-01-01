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
import { percent } from './rulesets';
import { keepWords, Merge, Pair, pairReasonWords, survivorFirst, titled, undoWords, Words } from './ruleset-merge';
import { RulesetMergePanelComponent } from './ruleset-merge-panel.component';
import './rulesets-strings';
import './ruleset-merge-strings';
import '../workshop/work-lang-strings';
import { rulesetIndication } from '../workshop/work-lang';

/**
 * The editors' "Possible duplicates" (gm-central §7.29): pairs of rulesets that look like one game
 * entered twice, each with why, "Merge…" (the merge panel, the suggested one kept) and "Not a
 * duplicate"; then the recent merges, each with "Undo" while it can be undone.
 */
@Component({
  selector: 'app-ruleset-duplicates',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, RulesetMergePanelComponent],
  template: `
  <section class="section card ed-block" aria-labelledby="rsmg-h" data-rs-duplicates>
    <h3 id="rsmg-h">{{ 'rsmg.title' | t }}</h3>
    <p class="hint">{{ 'rsmg.lede' | t: { days: days } }}</p>
    <p class="loading" *ngIf="!pairs && !error" role="status">{{ 'state.loading' | t }}</p>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <p class="notice" *ngIf="note" role="status" data-rs-dup-note><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ note }}</span></p>
    <ng-container *ngIf="pairs">
      <p class="wk-empty" *ngIf="!pairs.length" data-rs-dup-none>{{ 'rsmg.none' | t }}</p>
      <article class="rsd-pair" *ngFor="let p of pairs; trackBy: track" [attr.data-rs-pair]="p.key" [attr.data-relation]="p.relation">
        <div class="rsd-sides">
          <div class="rsd-side" *ngFor="let r of sides(p)" [class.keep]="r.id === p.suggested.survivor">
            <a class="row-title" [routerLink]="['/editorial', 'rulesets', r.id]">{{ r.title }}</a>
            <span class="wk-chip ok rsd-keep" *ngIf="r.id === p.suggested.survivor" data-rs-keep-chip>{{ 'rsmg.keepChip' | t }}</span>
            <div class="row-sub"><code>{{ r.id }}</code> · {{ (r.kind === 'base' ? 'rsmg.base' : 'rsmg.game') | t }} · {{ 'rsmg.books' | t: { n: r.works || 0 } }}
              <ng-container *ngIf="r.aotm?.length"> · {{ 'rsmg.aotmSheet' | t: { slugs: (r.aotm || []).join(', ') } }}</ng-container>
              <ng-container *ngIf="r.seeded"> · {{ 'rsmg.seeded' | t }}</ng-container><ng-container *ngIf="r.edition"> · {{ r.edition }}</ng-container></div>
          </div>
        </div>
        <div class="rsd-why">
          <span class="wk-chip" [class.ok]="p.level === 'high'" [class.warn]="p.level === 'low'">{{ 'rsb.confidence' | t }}: {{ 'rsb.level.' + p.level | t }} ({{ pct(p.confidence) }})</span>
          <ul class="rsb-reasons" [attr.aria-label]="'rsmg.why' | t"><li *ngFor="let w of reasons(p)">{{ w.key | t: w.v }}</li></ul>
          <p class="hint" data-rs-pair-why>{{ 'rsmg.why.' + (p.suggested.why || 'older') | t: { title: titleOf(p, p.suggested.survivor) } }}</p>
          <p class="rsd-bg" *ngIf="langNote(p) as w" data-rs-pair-lang><mat-icon inline aria-hidden="true">translate</mat-icon>
            <span>{{ w.key | t: w.v }}</span></p>
          <p class="rsd-bg" *ngIf="p.relation === 'base-and-game' && opened !== p.key" data-rs-pair-basegame><mat-icon inline aria-hidden="true">account_tree</mat-icon>
            {{ 'rsmg.baseGame' | t: { base: baseOf(p).title, game: gameOf(p).title } }}</p>
          <p class="hint" *ngIf="p.dismissed">{{ 'rsmg.dismissedBy' | t: { date: day(p.dismissed.at) } }}<ng-container *ngIf="p.dismissed.note"> · “{{ p.dismissed.note }}”</ng-container></p>
        </div>
        <div class="rsb-tools" *ngIf="opened !== p.key">
          <button mat-flat-button color="primary" type="button" (click)="opened = p.key" [disabled]="busy" data-rs-pair-merge><mat-icon>merge</mat-icon> {{ 'rsmg.mergeBtn' | t }}</button>
          <button mat-stroked-button type="button" *ngIf="p.relation === 'base-and-game' && !gameOf(p).extends" (click)="keepBoth(p)" [disabled]="busy" data-rs-pair-keepboth>
            <mat-icon>call_split</mat-icon> {{ 'rsmg.keepBoth' | t: bothNames(p) }}</button>
          <button mat-button type="button" *ngIf="!p.dismissed" (click)="dismiss(p)" [disabled]="busy" data-rs-pair-dismiss>{{ 'rsmg.notDup' | t }}</button>
          <button mat-button type="button" *ngIf="p.dismissed" (click)="dismiss(p, true)" [disabled]="busy">{{ 'rsmg.restore' | t }}</button>
        </div>
        <app-ruleset-merge-panel *ngIf="opened === p.key" [options]="sides(p)" [suggested]="p.suggested.survivor"
          [survivor]="p.suggested.survivor" [duplicates]="[p.suggested.duplicate]"
          (merged)="done($event)" (familySet)="familyDone($event)" (cancelled)="opened = ''"></app-ruleset-merge-panel>
      </article>
      <label class="choice-inline rsd-show"><input type="checkbox" [(ngModel)]="showDismissed" (ngModelChange)="load()" name="rsd-show"><span>{{ 'rsmg.showDismissed' | t }}</span></label>
    </ng-container>

    <h4 class="rsd-recent-h">{{ 'rsmg.recent' | t }}</h4>
    <p class="wk-empty" *ngIf="merges && !merges.length">{{ 'rsmg.recentNone' | t }}</p>
    <ul class="rsd-merges" *ngIf="merges?.length" data-rs-merges>
      <li *ngFor="let m of merges" [attr.data-rs-merge]="m.id" [class.undone]="m.undone">
        <div><b>{{ 'rsmg.line' | t: { dups: dupTitles(m), keep: keepTitle(m) } }}</b>
          <span class="row-sub"> · {{ 'rsmg.lineMeta' | t: { date: day(m.at), by: m.by } }}</span></div>
        <div class="row-sub" *ngIf="m.undone">{{ 'rsmg.undoneLine' | t: { date: day(m.undone.at) } }}</div>
        <ng-container *ngIf="!m.undone">
          <div class="row-sub">{{ undoLine(m).key | t: undoLine(m).v }}</div>
          <ul class="rsb-reasons" *ngIf="m.undo.possible && m.undo.keeps.length"><li *ngFor="let k of m.undo.keeps">{{ keep(k).key | t: keep(k).v }}</li></ul>
          <button mat-stroked-button type="button" *ngIf="m.undo.possible" (click)="undo(m)" [disabled]="busy" data-rs-merge-undo><mat-icon>undo</mat-icon> {{ 'rsmg.undo' | t }}</button>
        </ng-container>
      </li>
    </ul>
  </section>
  `,
  styles: [`
    .rsd-pair { display: block; width: 100%; box-sizing: border-box; border: 1px solid var(--line, rgba(127,127,127,.3)); border-radius: 10px; padding: .7rem .9rem; margin: .7rem 0; }
    .rsd-sides { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: .5rem; }
    .rsd-side { padding: .3rem .5rem; border-radius: 6px; }
    .rsd-side.keep { outline: 2px solid var(--accent, #3f7fbf); }
    .rsd-keep { margin-left: .4rem; }
    .rsd-why { margin-top: .4rem; }
    .rsd-bg { display: flex; gap: .4rem; align-items: baseline; }
    .rsd-show { display: flex; gap: .4rem; margin-top: .4rem; }
    .rsd-recent-h { margin: 1.2rem 0 .3rem; }
    .rsd-merges { list-style: none; padding: 0; margin: 0; }
    .rsd-merges li { padding: .5rem 0; border-top: 1px solid var(--line, rgba(127,127,127,.25)); }
    .rsd-merges li.undone { opacity: .7; }
    code { font-size: .85em; }
  `],
})
export class RulesetDuplicatesComponent implements OnInit {
  @Output() changed = new EventEmitter<void>();
  pairs: Pair[] | null = null;
  merges: Merge[] | null = null;
  days = 30;
  opened = '';
  showDismissed = false;
  busy = false;
  error = '';
  note = '';
  lastMerge?: Merge;

  constructor(private gmc: GmCentralService, private i18n: I18nService) {}

  ngOnInit() { this.load(); }

  async load() {
    this.error = '';
    const lang = this.i18n.lang();
    try {
      const [d, m] = await Promise.all([
        this.gmc.call<any>('GET', '/editorial/ruleset-duplicates', undefined, { lang, includeDismissed: this.showDismissed ? 'true' : undefined }),
        this.gmc.call<any>('GET', '/editorial/ruleset-merges', undefined, { lang }),
      ]);
      this.sideCache.clear();
      this.pairs = d.pairs || [];
      this.days = d.undoDays || m.undoDays || 30;
      this.merges = (m.merges || []).slice(0, 10);
    } catch (e) { this.error = problem(e); }
  }

  track = (_: number, p: Pair) => p.key;
  private sideCache = new Map<string, [any, any]>();
  /** The two rulesets, the suggested one first (the same array each time: it feeds the panel's radio buttons). */
  sides(p: Pair) {
    let s = this.sideCache.get(p.key);
    if (!s) this.sideCache.set(p.key, (s = survivorFirst(p)));
    return s;
  }
  reasons(p: Pair): Words[] { return p.reasons.map(pairReasonWords); }
  /** One side looks like the other's edition in another language (§7.39): the merge keeps each language's books apart. */
  langNote(p: Pair) { return rulesetIndication(p, this.i18n.lang()); }
  pct(c: number) { return percent(c); }
  titleOf(p: Pair, id: string) { return p.a.id === id ? p.a.title : p.b.title; }
  baseOf(p: Pair) { return p.a.kind === 'base' ? p.a : p.b; }
  gameOf(p: Pair) { return p.a.kind === 'base' ? p.b : p.a; }
  day(iso?: string | null) { return iso ? new Date(iso).toLocaleDateString(this.i18n.lang()) : ''; }
  dupTitles(m: Merge) { return m.duplicates.map((d) => titled(d)).join(', '); }
  keepTitle(m: Merge) { return titled({ id: m.survivor.live || m.survivor.id, title: m.survivor.liveTitle || m.survivor.title }); }
  undoLine(m: Merge) { return undoWords(m.undo, (s) => this.day(s)); }
  keep(k: any) { return keepWords(k, (id) => this.rulesetTitle(id), (f) => this.i18n.t('rsmg.conflict.' + f, { title: '' })); }
  private rulesetTitle(id: string): string {
    for (const m of this.merges || []) {
      if (m.survivor.id === id) return m.survivor.title;
      const d = m.duplicates.find((x) => x.id === id);
      if (d) return d.title;
    }
    return id;
  }

  async dismiss(p: Pair, undo = false) {
    this.busy = true;
    try {
      await this.gmc.call('POST', '/editorial/ruleset-duplicates/dismiss', { a: p.a.id, b: p.b.id, ...(undo ? { undo: true } : {}) });
      this.note = undo ? '' : this.i18n.t('rsmg.notDupDone');
      this.lastMerge = undefined;
      await this.load();
    } catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }

  async done(m: Merge) {
    this.opened = '';
    this.lastMerge = m;
    this.note = this.i18n.t('rsmg.done', { dup: this.dupTitles(m), keep: this.keepTitle(m) }) + ' ' + this.i18n.t('rsmg.undoBelow');
    await this.load();
    this.changed.emit();
  }

  async familyDone(e: { rulesetId: string; base: string }) {
    const p = (this.pairs || []).find((x) => x.key === this.opened);
    const name = (id: string) => (p ? this.titleOf(p, id) : id);
    this.opened = '';
    this.lastMerge = undefined;
    this.note = this.i18n.t('rsmg.advice.setDone', { game: name(e.rulesetId), base: name(e.base) });
    await this.load();
    this.changed.emit();
  }

  /** The game and the base, told apart by their kind when they share a name. */
  bothNames(p: Pair) {
    const g = this.gameOf(p), b = this.baseOf(p);
    if (g.title !== b.title) return { game: g.title, base: b.title };
    return { game: `${g.title} (${this.i18n.t('rsmg.game')})`, base: `${b.title} (${this.i18n.t('rsmg.base')})` };
  }

  /** A base and a game of its name that are both real: the game is marked as built on the base. */
  async keepBoth(p: Pair) {
    const g = this.gameOf(p), b = this.baseOf(p);
    this.busy = true;
    try {
      await this.gmc.call('PUT', `/editorial/rulesets/${encodeURIComponent(g.id)}`, { extends: b.id }, { lang: this.i18n.lang() });
      await this.gmc.call('POST', '/editorial/ruleset-duplicates/dismiss', { a: p.a.id, b: p.b.id, note: 'a game built on the base' });
      this.note = this.i18n.t('rsmg.advice.setDone', { game: g.title, base: b.title });
      await this.load();
      this.changed.emit();
    } catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }

  async undo(m: Merge) {
    this.busy = true;
    try {
      const out = await this.gmc.call<Merge>('POST', `/editorial/ruleset-merges/${encodeURIComponent(m.id)}/undo`, undefined, { lang: this.i18n.lang() });
      this.note = this.i18n.t('rsmg.undoDone', { dups: this.dupTitles(out) });
      this.lastMerge = undefined;
      await this.load();
      this.changed.emit();
    } catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }
}
