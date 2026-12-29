import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { LocalDatePipe, TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { GmcError, Work } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { problem } from './strings';
import './books-strings';
import './dtrpg-strings';
import { isNotEditor } from './books';
import { actionFor, dtrpg, DtrpgProduct, flags, formatChips, money, searchInput, startKind } from './dtrpg';

/** The form open under one result: a new book from it, or the book to add it to. */
interface Open { id: number; mode: 'create' | 'attach'; en: string; it: string; publisher: string; kind: string; pick: string; workId: string; error: string; conflict: { workId: string; title: string } | null }

/**
 * The editors' search of DriveThruRPG's catalogue (gm-central §7.22): find a book by title (or paste
 * its page), see its publisher, formats, prices and date, and either make it a new book of the
 * platform (a work with this product as its DriveThruRPG listing) or add it to a book already here
 * (another edition, PDF and print, a bundle). With `?work=<workId>` it adds to that book only.
 * Searching is on submit (never as you type): the catalogue is asked gently.
 */
@Component({
  selector: 'app-editorial-dtrpg',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, LocalDatePipe],
  // the page's own styles (lazy, with the page); the shared ones are in styles/_dtrpg.scss
  styles: [`
.dtr-back { margin: -8px 0 8px; }
.dtr-search { align-items: end; }
.dtr-search .wk-field { flex: 1 1 320px; }
.dtr-kept { display: flex; gap: 6px; align-items: flex-start; }
.dtr-kept mat-icon { font-size: 18px; width: 18px; height: 18px; flex: none; }
.dtr-results .row { flex-wrap: wrap; }
.dtr-row .row-main { align-items: flex-start; }
.dtr-thumb { width: 48px; height: auto; border-radius: 4px; flex: none; }
.dtr-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; align-items: center; }
.dtr-price { font-size: 13px; font-weight: 600; color: var(--ink-2); }
.dtr-listed-note { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin: 6px 0 0; color: var(--ink-2); font-size: 14px; }
.dtr-listed-note mat-icon { color: var(--ok, #2e7d32); font-size: 18px; width: 18px; height: 18px; }
.dtr-listed .row-title { opacity: .85; }
.dtr-form { flex: 1 1 100%; margin: 10px 0 4px; padding: 12px 14px; }
.dtr-form h3 { margin: 0 0 4px; font-size: 16px; }
.dtr-picks { list-style: none; margin: 8px 0; padding: 0; max-height: 240px; overflow: auto; border: 1px solid var(--line); border-radius: 6px; }
.dtr-picks li { padding: 6px 10px; border-bottom: 1px solid var(--line); }
.dtr-picks li:last-child { border-bottom: 0; }
.dtr-picks label { display: flex; gap: 8px; align-items: baseline; cursor: pointer; flex-wrap: wrap; }
.dtr-row-error { flex: 1 1 100%; }
@media (max-width: 600px) {
  .dtr-row .row-actions { width: 100%; justify-content: flex-start; flex-wrap: wrap; }
}
.dtr-adding { position: sticky; top: 64px; z-index: 5; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;
  margin: 0 0 12px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--paper-raised); }
.dtr-adding span { flex: 1 1 200px; font-weight: 600; }
.dtr-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-start; margin-top: 10px; }
.dtr-row .row-main > mat-icon { flex: none; }
  `],
  template: `
<div class="page page-narrow ed-page dtr-page">
  <header class="page-head">
    <div>
      <span class="eyebrow">{{ 'dtr.eyebrow' | t }}</span>
      <h1>{{ workId ? ('dtr.attachTitle' | t: { title: workTitle || workId }) : ('dtr.title' | t) }}</h1>
      <p class="lede" *ngIf="!forbidden">{{ (workId ? 'dtr.attachLede' : 'dtr.lede') | t }}</p>
    </div>
  </header>
  <p class="dtr-adding" *ngIf="workId && !forbidden" role="status" data-dtr-adding><mat-icon aria-hidden="true">add_link</mat-icon>
    <span>{{ 'dtr.addingTo' | t: { title: workTitle || workId } }}</span>
    <a mat-stroked-button [routerLink]="['/editorial', 'works', workId]">{{ 'dtr.done' | t }}</a></p>
  <p class="dtr-back" *ngIf="!workId"><a mat-button [routerLink]="workId ? ['/editorial', 'works', workId] : ['/editorial']"><mat-icon>arrow_back</mat-icon> {{ (workId ? 'dtr.backWork' : 'dtr.back') | t }}</a></p>

  <div class="state" *ngIf="!enabled"><mat-icon aria-hidden="true">cloud_off</mat-icon><h2>{{ 'gmc.offTitle' | t }}</h2><p>{{ 'gmc.offText' | t }}</p></div>
  <div class="state" *ngIf="forbidden" role="alert" data-forbidden>
    <mat-icon aria-hidden="true">lock</mat-icon><h2>{{ 'ed.forbiddenTitle' | t }}</h2><p>{{ 'ed.forbiddenText' | t }}</p>
  </div>

  <ng-container *ngIf="enabled && !forbidden">
    <p class="notice" [class.error]="notice.tone === 'error'" *ngIf="notice as notice" [attr.role]="notice.tone === 'error' ? 'alert' : 'status'" data-notice>
      <mat-icon aria-hidden="true">{{ notice.tone === 'ok' ? 'check_circle' : 'report' }}</mat-icon>
      <span>{{ notice.text }} <a *ngIf="notice.workId && notice.workId !== workId" [routerLink]="['/editorial', 'works', notice.workId]" data-notice-open>{{ 'dtr.openWork' | t }}</a></span>
    </p>

    <section class="section" aria-labelledby="dtr-find">
      <form class="lib-add-row dtr-search" (ngSubmit)="search()" autocomplete="off" role="search">
        <label class="wk-field"><span id="dtr-find">{{ 'dtr.search' | t }}</span>
          <input type="search" name="q" [(ngModel)]="q" [placeholder]="'dtr.searchPlaceholder' | t" maxlength="300" data-dtr-q></label>
        <button mat-flat-button color="primary" type="submit" [disabled]="q.trim().length < 2 || loading" data-dtr-go><mat-icon>search</mat-icon> {{ 'dtr.go' | t }}</button>
      </form>
      <p class="hint dtr-kept"><mat-icon aria-hidden="true">info</mat-icon> {{ 'dtr.kept' | t }}</p>
      <p class="notice error" *ngIf="error" role="alert" data-dtr-error><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
      <p class="notice" *ngIf="staleOn" role="status" data-dtr-stale><mat-icon aria-hidden="true">history</mat-icon><span>{{ 'dtr.stale' | t: { date: (staleOn | ldate) } }}</span></p>
      <p class="loading" *ngIf="loading" role="status">{{ 'dtr.loading' | t }}</p>
      <p class="wk-empty" *ngIf="!loading && searched && !products.length && !error">{{ 'dtr.none' | t }}</p>
      <p class="hint" *ngIf="products.length && !single">{{ 'dtr.count' | t: { n: products.length } }}</p>

      <ul class="rows dtr-results" *ngIf="products.length">
        <li class="row dtr-row" *ngFor="let p of products; trackBy: byId" [attr.data-dtr-product]="p.id" [class.dtr-listed]="!!p.listedIn">
          <div class="row-main">
            <img *ngIf="p.thumbnailUrl" class="dtr-thumb" [src]="p.thumbnailUrl" alt="" loading="lazy" referrerpolicy="no-referrer">
            <mat-icon *ngIf="!p.thumbnailUrl" aria-hidden="true">menu_book</mat-icon>
            <div>
              <span class="row-title">{{ p.title }}</span>
              <div class="row-sub">
                <ng-container *ngIf="p.publisher">{{ 'dtr.by' | t: { publisher: p.publisher } }}</ng-container>
                <ng-container *ngIf="p.dateAvailable || p.dateCreated"> · {{ 'dtr.released' | t: { date: ((p.dateAvailable || p.dateCreated) | ldate) } }}</ng-container>
                <ng-container *ngIf="p.pages"> · {{ 'dtr.pages' | t: { n: p.pages } }}</ng-container>
                · <a [href]="p.url" target="_blank" rel="noopener noreferrer" data-dtr-store>{{ 'dtr.onStore' | t }}</a>
              </div>
              <div class="dtr-chips">
                <span class="wk-chip" *ngFor="let f of chips(p)">{{ f }}</span>
                <span class="dtr-price" *ngIf="price(p, false) as d">{{ 'dtr.digital' | t: { price: d } }}</span>
                <span class="dtr-price" *ngIf="price(p, true) as pr">{{ 'dtr.print' | t: { price: pr } }}</span>
                <span class="wk-chip warn" *ngFor="let f of flagsOf(p)" [attr.data-dtr-flag]="f">{{ 'dtr.flag.' + f | t }}</span>
              </div>
              <p class="dtr-listed-note" *ngIf="p.listedIn as l" data-dtr-listed>
                <mat-icon aria-hidden="true">check_circle</mat-icon>
                <span>{{ (action(p) === 'listedHere' ? 'dtr.listedHere' : 'dtr.listedIn') | t: { title: l.title } }}</span>
                <a *ngIf="action(p) === 'listedElsewhere'" [routerLink]="['/editorial', 'works', l.workId]">{{ 'dtr.openWork' | t }}</a>
              </p>
            </div>
          </div>
          <div class="row-actions" *ngIf="!open || open.id !== p.id">
            <ng-container [ngSwitch]="action(p)">
              <button *ngSwitchCase="'attach'" mat-flat-button color="primary" type="button" (click)="attachHere(p)" [disabled]="!!busy" data-dtr-attach-here><mat-icon>add_link</mat-icon> {{ 'dtr.addHere' | t }}</button>
              <ng-container *ngSwitchCase="'choose'">
                <button mat-flat-button color="primary" type="button" (click)="openCreate(p)" [disabled]="!!busy" data-dtr-create><mat-icon>library_add</mat-icon> {{ 'dtr.create' | t }}</button>
                <button mat-stroked-button type="button" (click)="openAttach(p)" [disabled]="!!busy" data-dtr-attach><mat-icon>add_link</mat-icon> {{ 'dtr.addTo' | t }}</button>
              </ng-container>
            </ng-container>
          </div>

          <form class="dtr-form card" *ngIf="open?.id === p.id && open?.mode === 'create'" (ngSubmit)="create(p)" autocomplete="off" data-dtr-create-form>
            <h3>{{ 'dtr.form.title' | t: { title: p.title } }}</h3>
            <p class="hint">{{ 'dtr.form.help' | t }}</p>
            <div class="lib-add-row">
              <label class="wk-field"><span>{{ 'wrk.titleEn' | t }}</span><input name="en" [(ngModel)]="open!.en" maxlength="200" required data-dtr-en></label>
              <label class="wk-field"><span>{{ 'wrk.titleIt' | t }}</span><input name="it" [(ngModel)]="open!.it" maxlength="200"></label>
              <label class="wk-field"><span>{{ 'wrk.publisher' | t }}</span><input name="pub" [(ngModel)]="open!.publisher" maxlength="120"></label>
              <label class="wk-field"><span>{{ 'wrk.kind' | t }}</span>
                <select name="kind" [(ngModel)]="open!.kind" data-dtr-kind><option *ngFor="let k of kinds" [value]="k">{{ 'bk.kind.' + k | t }}</option></select></label>
            </div>
            <p class="notice error" *ngIf="open!.error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ open!.error }}</span></p>
            <div class="dtr-actions">
              <button mat-flat-button color="primary" type="submit" [disabled]="!open!.en.trim() || !!busy" data-dtr-create-go><mat-icon>library_add</mat-icon> {{ 'dtr.form.create' | t }}</button>
              <button mat-button type="button" (click)="open = null">{{ 'dtr.form.cancel' | t }}</button>
            </div>
          </form>

          <form class="dtr-form card" *ngIf="open?.id === p.id && open?.mode === 'attach'" (ngSubmit)="attach(p)" autocomplete="off" data-dtr-attach-form>
            <h3>{{ 'dtr.pick.title' | t: { title: p.title } }}</h3>
            <p class="hint">{{ 'dtr.pick.help' | t }}</p>
            <label class="wk-field"><span>{{ 'dtr.pick.label' | t }}</span>
              <input name="pick" [(ngModel)]="open!.pick" (ngModelChange)="picked()" [placeholder]="'dtr.pick.placeholder' | t" data-dtr-pick></label>
            <ul class="dtr-picks" role="listbox" [attr.aria-label]="'dtr.pick.label' | t">
              <li *ngFor="let w of matches()" role="option" [attr.aria-selected]="open!.workId === w.workId">
                <label><input type="radio" name="work" [value]="w.workId" [(ngModel)]="open!.workId" [attr.data-dtr-pick-work]="w.workId">
                  <span>{{ workName(w) }}</span> <small class="hint">{{ 'bk.kind.' + w.kind | t }}<ng-container *ngIf="w.publisher"> · {{ w.publisher }}</ng-container></small></label></li>
              <li *ngIf="!matches().length" class="wk-empty">{{ 'dtr.pick.none' | t }}</li>
            </ul>
            <p class="notice error" *ngIf="open!.error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ open!.error }}</span>
              <button *ngIf="open!.conflict" mat-stroked-button type="button" (click)="attach(p, true)" [disabled]="!!busy" data-dtr-move>{{ 'dtr.move' | t }}</button></p>
            <div class="dtr-actions">
              <button mat-flat-button color="primary" type="submit" [disabled]="!open!.workId || !!busy" data-dtr-attach-go><mat-icon>add_link</mat-icon> {{ 'dtr.pick.go' | t: { title: chosenName() || '…' } }}</button>
              <button mat-button type="button" (click)="open = null">{{ 'dtr.form.cancel' | t }}</button>
            </div>
          </form>
          <p class="notice error dtr-row-error" *ngIf="rowError[p.id] as er" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ er.text }}</span>
            <button *ngIf="er.conflict" mat-stroked-button type="button" (click)="attachHere(p, true)" [disabled]="!!busy" data-dtr-move-here>{{ 'dtr.move' | t }}</button></p>
        </li>
      </ul>
      <p *ngIf="next && !single"><button mat-stroked-button type="button" (click)="more()" [disabled]="loading" data-dtr-more><mat-icon>expand_more</mat-icon> {{ 'dtr.more' | t }}</button></p>
    </section>
  </ng-container>
</div>
  `,
})
export class EditorialDtrpgComponent implements OnInit {
  forbidden = false;
  error = '';
  busy = '';
  loading = false;
  searched = false;
  single = false;
  notice: { tone: 'ok' | 'error'; text: string; workId?: string } | null = null;
  q = '';
  products: DtrpgProduct[] = [];
  next: number | null = null;
  staleOn = '';
  works: Work[] = [];
  kinds: string[] = ['core', 'expansion', 'adventure', 'setting', 'supplement', 'other'];
  open: Open | null = null;
  rowError: Record<number, { text: string; conflict: boolean }> = {};
  workId = '';
  workTitle = '';
  private asked = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService, private route: ActivatedRoute, private router: Router) {}

  get enabled() { return this.gmc.enabled; }

  ngOnInit() {
    this.i18n.setTitle('title.editorial', undefined, this.i18n.t('dtr.title'));
    if (!this.enabled) return;
    this.route.queryParamMap.subscribe((m) => {
      this.workId = m.get('work') || '';
      const q = m.get('q') || '';
      this.loadWorks();
      if (q && q !== this.asked) { this.q = q; this.search(false); }
    });
  }

  private async loadWorks() {
    try {
      const all = await this.gmc.edWorks();
      this.works = all.works || [];
      if (all.kinds?.length) this.kinds = all.kinds;
      this.workTitle = this.workId ? this.workName(this.works.find((w) => w.workId === this.workId)) : '';
    } catch (e) { if (isNotEditor(e)) this.forbidden = true; }
  }

  private why(e: unknown): string {
    if (e instanceof GmcError) {
      const d = e.detail;
      if (e.status === 503) return this.i18n.t(d?.error === 'catalog_off' ? 'dtr.off' : 'dtr.unavailable');
      if (e.status === 422 && d?.error === 'bad_query') return this.i18n.t('dtr.badQuery');
      if (e.status === 409 && d?.error === 'already_listed') return this.i18n.t('dtr.err.already_listed', { title: d.title || d.workId });
    }
    return problem(e);
  }
  private conflictOf(e: unknown): { workId: string; title: string } | null {
    const d = e instanceof GmcError && e.status === 409 ? e.detail : null;
    return d?.error === 'already_listed' ? { workId: d.workId, title: d.title } : null;
  }

  async search(updateUrl = true) {
    const what = searchInput(this.q);
    this.error = ''; this.notice = null; this.open = null; this.rowError = {}; this.staleOn = '';
    if (!what) { this.error = this.i18n.t('dtr.badQuery'); return; }
    this.asked = this.q.trim();
    if (updateUrl) this.router.navigate([], { relativeTo: this.route, queryParams: { q: this.asked }, queryParamsHandling: 'merge', replaceUrl: true });
    this.loading = true; this.searched = true; this.products = []; this.next = null;
    try {
      if ('productId' in what) {
        this.single = true;
        const p = await dtrpg.product(this.gmc, what.productId);
        this.products = [p];
        if (p.stale && p.fetchedAt) this.staleOn = p.fetchedAt;
      } else {
        this.single = false;
        const r = await dtrpg.search(this.gmc, what.q, 1);
        this.products = r.products; this.next = r.next;
        if (r.state === 'stale' && r.fetchedAt) this.staleOn = r.fetchedAt;
      }
    } catch (e) {
      if (isNotEditor(e)) this.forbidden = true;
      else if (e instanceof GmcError && e.status === 404) this.searched = true;
      else this.error = this.why(e);
    } finally { this.loading = false; }
  }

  async more() {
    if (!this.next) return;
    this.loading = true;
    try {
      const r = await dtrpg.search(this.gmc, this.asked, this.next);
      const have = new Set(this.products.map((p) => p.id));
      this.products = [...this.products, ...r.products.filter((p) => !have.has(p.id))];
      this.next = r.next;
    } catch (e) { this.error = this.why(e); } finally { this.loading = false; }
  }

  byId(_: number, p: DtrpgProduct) { return p.id; }
  chips(p: DtrpgProduct) { return formatChips(p, (k) => this.i18n.t(k)); }
  flagsOf(p: DtrpgProduct) { return flags(p).filter((f) => f !== 'sale'); }
  action(p: DtrpgProduct) { return actionFor(p, this.workId); }
  price(p: DtrpgProduct, print: boolean): string {
    const opts = (p.options || []).filter((o) => o.print === print && o.price !== null);
    if (!opts.length) return '';
    const lo = Math.min(...opts.map((o) => o.price as number));
    return lo === 0 ? '' : money(lo, 'USD', this.i18n.lang() === 'it' ? 'it-IT' : 'en-US');
  }
  workName(w?: Work | null): string { return w ? (w.title?.[this.i18n.lang()] || w.title?.en || w.title?.it || w.workId) : ''; }
  matches(): Work[] {
    const q = (this.open?.pick || '').trim().toLowerCase();
    return this.works.filter((w) => !q || `${w.title?.en || ''} ${w.title?.it || ''} ${w.publisher || ''}`.toLowerCase().includes(q)).slice(0, 12);
  }

  /** One book matches what was typed: it is the one (the button names it). */
  picked() { const m = this.matches(); if (this.open && m.length === 1) this.open.workId = m[0].workId; }
  chosenName() { return this.workName(this.works.find((w) => w.workId === this.open?.workId)); }

  private blank(p: DtrpgProduct, mode: 'create' | 'attach'): Open {
    return { id: p.id, mode, en: p.title, it: '', publisher: p.publisher || '', kind: startKind(p, this.kinds), pick: '', workId: '', error: '', conflict: null };
  }
  openCreate(p: DtrpgProduct) { this.open = this.blank(p, 'create'); }
  openAttach(p: DtrpgProduct) {
    // the words of its title that are not a format: a likely match for the book it belongs to
    this.open = { ...this.blank(p, 'attach'), pick: p.title.split(/[:\-–(\[]/)[0].trim().slice(0, 40) };
    if (!this.matches().length) this.open.pick = '';
    this.picked();
  }

  private mark(p: DtrpgProduct, listedIn: DtrpgProduct['listedIn']) {
    this.products = this.products.map((x) => (x.id === p.id ? { ...x, listedIn } : x));
  }

  async create(p: DtrpgProduct) {
    const o = this.open;
    if (!o) return;
    this.busy = 'create'; o.error = '';
    try {
      const title: { en?: string; it?: string } = { en: o.en.trim() };
      if (o.it.trim()) title.it = o.it.trim();
      const r = await dtrpg.newWork(this.gmc, p.productId, { title, kind: o.kind, publisher: o.publisher.trim() || null });
      const name = r.work.title?.en || o.en;
      this.mark(p, { productId: p.productId, workId: r.work.workId, title: name });
      this.open = null;
      this.notice = { tone: 'ok', text: this.i18n.t('dtr.created', { title: name }), workId: r.work.workId };
      this.loadWorks();
    } catch (e) { o.error = this.why(e); } finally { this.busy = ''; }
  }

  async attach(p: DtrpgProduct, move = false) {
    const o = this.open;
    if (!o?.workId) return;
    this.busy = 'attach'; o.error = ''; o.conflict = null;
    try {
      const r = await this.doAttach(p, o.workId, move);
      if (r) this.open = null;
    } catch (e) { o.error = this.why(e); o.conflict = this.conflictOf(e); } finally { this.busy = ''; }
  }

  async attachHere(p: DtrpgProduct, move = false) {
    this.busy = 'attach'; delete this.rowError[p.id];
    try { await this.doAttach(p, this.workId, move); }
    catch (e) { this.rowError[p.id] = { text: this.why(e), conflict: !!this.conflictOf(e) }; }
    finally { this.busy = ''; }
  }

  private async doAttach(p: DtrpgProduct, workId: string, move: boolean) {
    const r = await dtrpg.attach(this.gmc, p.productId, workId, move);
    const name = this.workName(r.work as any) || workId;
    this.mark(p, { productId: p.productId, workId, title: name });
    const from = r.movedFrom ? this.workName(this.works.find((w) => w.workId === r.movedFrom)) || r.movedFrom : '';
    this.notice = { tone: 'ok', text: r.already ? this.i18n.t('dtr.already') : from ? this.i18n.t('dtr.moved', { from, title: name }) : this.i18n.t('dtr.attached', { product: p.title, title: name }), workId };
    return r;
  }
}
