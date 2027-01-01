import { ViewEncapsulation, Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { has } from '../i18n/i18n';
import { Collection, CollectionDraft, CollectionKind } from './gm-central';
import { GmCentralService } from './gm-central.service';
import { blankRow, collectionsOff, counts, draftRows, EditRow, groupBody, KINDS, move, rowControlName, rowProblems, trackRow } from './collections';
import { CollectionCardComponent } from './collection-card.component';
import { CollectionRepoComponent } from './collection-repo.component';
import { problem } from './strings';
import './collections-strings';
import { EDIT_CSS } from './collections.styles';

/**
 * The editors' "Adventures in this book" (gm-central §7.20), on a work's page: the collections
 * already made from it, and "Make adventures from this book": fill the rows in from the book's
 * index (or type them), tick, rename, reorder, check (a dry run), then create them all in one
 * action, each a platform adventure for the book's owners, grouped in one collection.
 * Hidden when gm-central has collections off.
 */
@Component({
  selector: 'app-book-collections',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  styles: [EDIT_CSS],
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe, CollectionCardComponent, CollectionRepoComponent],
  template: `
  <section class="section card ed-block" *ngIf="!off" aria-labelledby="col-ed-h" data-book-collections>
    <h3 id="col-ed-h">{{ 'col.ed.title' | t }}</h3>
    <p class="hint">{{ 'col.ed.lede' | t }}</p>
    <p class="notice" [class.error]="notice.tone === 'error'" *ngIf="notice as notice" [attr.role]="notice.tone === 'error' ? 'alert' : 'status'" data-col-notice>
      <mat-icon aria-hidden="true">{{ notice.tone === 'ok' ? 'check_circle' : 'report' }}</mat-icon><span>{{ notice.text }}</span></p>

    <ng-container *ngIf="made.length">
      <h4 class="wk-sub2">{{ 'col.ed.existingTitle' | t }}</h4>
      <div class="col-grid"><div *ngFor="let c of made" class="col-ed-item"><app-collection-card [c]="c" [editorial]="true" (changed)="loadMade()"></app-collection-card>
        <app-collection-repo [collectionId]="c.id" [titles]="titlesOf(c)"></app-collection-repo></div></div>
    </ng-container>

    <button mat-flat-button color="primary" type="button" *ngIf="!rows" (click)="begin()" data-col-begin><mat-icon>library_add</mat-icon> {{ (made.length ? 'col.ed.startAgain' : 'col.ed.start') | t }}</button>

    <form *ngIf="rows" class="col-new" (ngSubmit)="check()" autocomplete="off" data-col-form>
      <div class="wk-row">
        <button mat-stroked-button type="button" (click)="propose()" [disabled]="!!busy" data-col-propose><mat-icon>auto_awesome_motion</mat-icon> {{ (busy === 'propose' ? 'col.ed.proposing' : 'col.ed.propose') | t }}</button>
      </div>
      <p class="hint" *ngIf="indexNote" role="status" data-col-index-note>{{ indexNote }}</p>
      <div class="col-party-pick">
        <label class="wk-field"><span>{{ 'col.ed.nameLabel' | t }}</span><input name="t" [(ngModel)]="title" maxlength="200" required data-col-title></label>
        <label class="wk-field"><span>{{ 'col.ed.nameIt' | t }}</span><input name="tit" [(ngModel)]="titleIt" maxlength="200"></label>
      </div>
      <fieldset class="col-kinds">
        <legend class="wk-field"><span>{{ 'col.ed.kindLabel' | t }}</span></legend>
        <label *ngFor="let k of kinds" [class.on]="kind === k"><input type="radio" name="kind" [value]="k" [(ngModel)]="kind" [attr.data-col-kind]="k">
          <span><b>{{ ('col.kind.' + k) | t }}</b><small>{{ ('col.kindHelp.' + k) | t }}</small></span></label>
      </fieldset>


      <h4 class="wk-sub2">{{ 'col.ed.rowsTitle' | t }}</h4>
      <p class="hint">{{ 'col.ed.rowsHelp' | t }}</p>
      <ol class="col-rows">
        <li class="col-row" *ngFor="let r of rows; let i = index; let first = first; let last = last; trackBy: trackRow" [class.off]="!r.include" [attr.data-col-row]="i" [attr.data-col-key]="r.key">
          <input type="checkbox" [name]="name(r, 'inc')" [(ngModel)]="r.include" [attr.aria-label]="'col.ed.include' | t: { name: r.title || '#' + (i + 1) }" (ngModelChange)="dirty()">
          <div>
            <div class="col-row-fields" *ngIf="!r.existing; else made1">
              <label class="wk-field"><span>{{ 'col.ed.rowTitle' | t }}</span><input [name]="name(r, 't')" [(ngModel)]="r.title" maxlength="200" (ngModelChange)="dirty()" data-col-row-title></label>
              <label class="wk-field"><span>{{ 'col.ed.rowTitleIt' | t }}</span><input [name]="name(r, 'ti')" [(ngModel)]="r.titleIt" maxlength="200" (ngModelChange)="dirty()"></label>
              <label class="wk-field"><span>{{ 'col.ed.rowPage' | t }}</span><input [name]="name(r, 'p')" [(ngModel)]="r.page" inputmode="numeric" maxlength="5" (ngModelChange)="dirty()" [title]="'col.ed.rowPageHelp' | t" data-col-row-page></label>
              <label class="wk-field"><span>{{ 'col.ed.rowPageLabel' | t }}</span><input [name]="name(r, 'pl')" [(ngModel)]="r.pageLabel" maxlength="12" (ngModelChange)="dirty()" [title]="'col.ed.rowPageLabelHelp' | t" data-col-row-page-label></label>
              <label class="wk-field wide"><span>{{ 'col.ed.rowSection' | t }}</span><input [name]="name(r, 's')" [(ngModel)]="r.section" data-col-row-section maxlength="300" (ngModelChange)="dirty()"></label>
            </div>
            <ng-template #made1><p><b>{{ r.existingTitle || r.title }}</b></p><p class="hint">{{ 'col.ed.already' | t: { title: r.existingTitle || r.title } }}</p></ng-template>
            <p class="col-row-from" [attr.data-col-row-from]="r.from">{{ fromWord(r.from) }}</p>
          </div>
          <div class="col-row-tools">
            <button mat-icon-button type="button" (click)="shift(i, -1)" [disabled]="first" [attr.aria-label]="'col.ed.up' | t: { name: r.title || '#' + (i + 1) }"><mat-icon>arrow_upward</mat-icon></button>
            <button mat-icon-button type="button" (click)="shift(i, 1)" [disabled]="last" [attr.aria-label]="'col.ed.down' | t: { name: r.title || '#' + (i + 1) }"><mat-icon>arrow_downward</mat-icon></button>
            <button mat-icon-button type="button" (click)="drop(i)" [attr.aria-label]="'col.ed.removeRow' | t: { name: r.title || '#' + (i + 1) }"><mat-icon>close</mat-icon></button>
          </div>
        </li>
      </ol>
      <button mat-button type="button" (click)="add()" data-col-add-row><mat-icon>add</mat-icon> {{ 'col.ed.addRow' | t }}</button>

      <ul class="notice error" *ngIf="problems.length" role="alert" data-col-problems>
        <li *ngFor="let p of problems">{{ ('col.ed.' + p.key.slice(4)) | t: { row: p.row } }}</li>
      </ul>
      <p class="col-summary" *ngIf="checked" role="status" data-col-summary>{{ 'col.ed.summary' | t: tally }}</p>

      <div class="col-actions">
        <button mat-stroked-button type="submit" *ngIf="!checked" [disabled]="!!busy" data-col-check><mat-icon>fact_check</mat-icon> {{ 'col.ed.check' | t }}</button>
        <button mat-flat-button color="primary" type="button" *ngIf="checked" (click)="create()" [disabled]="!!busy" data-col-create>
          <mat-icon>library_add_check</mat-icon> {{ busy === 'create' ? ('col.ed.creating' | t) : tally.made ? ('col.ed.create' | t: { n: tally.made }) : ('col.ed.createOnly' | t) }}</button>
        <button mat-button type="button" (click)="cancel()" [disabled]="!!busy">{{ 'col.ed.cancel' | t }}</button>
      </div>
    </form>
  </section>`,
})
export class BookCollectionsComponent implements OnChanges {
  /** The work (work:<slug>) or, for a product with no work yet, its productId. */
  @Input({ required: true }) bookKey = '';
  @Input() bookTitle = '';
  /** Emitted after a group was made: the page reloads its platform adventures. */
  @Output() created = new EventEmitter<void>();
  readonly kinds = KINDS;
  readonly trackRow = trackRow;
  name(r: EditRow, field: string) { return rowControlName(r, field); }
  made: Collection[] = [];
  rows: EditRow[] | null = null;
  title = '';
  titleIt = '';
  kind: CollectionKind = 'anthology';
  busy = '';
  checked = false;
  problems: { key: string; row?: number }[] = [];
  notice: { tone: 'ok' | 'error'; text: string } | null = null;
  indexNote = '';
  off = false;
  private gmc = inject(GmCentralService);
  private i18n = inject(I18nService);

  get tally() { return counts(this.rows || []); }
  fromWord(f: string) { const k = `col.ed.from.${f}`; return has(k) ? this.i18n.t(k) : f; }

  ngOnChanges() { this.loadMade(); }

  /** A collection's member titles by id, for its repository panel. */
  titlesOf(c: Collection): Record<string, string> { return Object.fromEntries((c.adventures || []).map((m) => [m.id, m.title])); }

  async loadMade() {
    if (!this.gmc.enabled || !this.bookKey) return;
    try {
      this.made = (await this.gmc.edCollections(this.bookKey)).collections;
    } catch (e) {
      if (collectionsOff(e)) this.off = true;
    }
  }

  begin() {
    this.rows = [];
    this.title = this.bookTitle;
    this.titleIt = '';
    this.kind = 'anthology';
    this.indexNote = '';
    this.notice = null;
    this.dirty();
  }

  cancel() { this.rows = null; this.problems = []; this.checked = false; }
  dirty() { this.checked = false; this.problems = []; }
  shift(i: number, by: -1 | 1) { this.rows = move(this.rows!, i, by); this.dirty(); }
  drop(i: number) { this.rows = this.rows!.filter((_, j) => j !== i); this.dirty(); }
  add() { this.rows = [...this.rows!, blankRow()]; this.dirty(); }

  async propose() {
    this.busy = 'propose';
    this.notice = null;
    try {
      const d: CollectionDraft = await this.gmc.edCollectionDraft(this.bookKey);
      const got = draftRows(d);
      const typed = (this.rows || []).filter((r) => r.title.trim() || r.existing);
      this.rows = got.length ? [...got, ...typed.filter((r) => !got.some((g) => g.title === r.title))] : (typed.length ? typed : [blankRow()]);
      const st = d.index.state;
      this.indexNote = st === 'not_indexed' || d.index.note === 'not_indexed' ? this.i18n.t('col.ed.notIndexed')
        : st === 'unavailable' || st === 'refused' ? this.i18n.t('col.ed.unavailable')
        : this.i18n.t('col.ed.proposed', { n: d.proposals.length });
      if (d.title && !this.title.trim()) this.title = d.title;
      this.dirty();
    } catch (e) {
      this.notice = { tone: 'error', text: problem(e) };
    } finally { this.busy = ''; }
  }

  private body(dryRun: boolean) {
    return groupBody(this.rows || [], { key: this.bookKey, title: this.title, titleIt: this.titleIt, kind: this.kind, lang: this.i18n.lang(), dryRun });
  }

  async check() {
    this.problems = rowProblems(this.rows || []);
    if (this.problems.length) return;
    this.busy = 'check';
    try {
      await this.gmc.edCreateCollection(this.body(true));
      this.checked = true;
    } catch (e) {
      this.notice = { tone: 'error', text: problem(e) };
    } finally { this.busy = ''; }
  }

  async create() {
    this.busy = 'create';
    try {
      const out = await this.gmc.edCreateCollection(this.body(false));
      this.notice = { tone: 'ok', text: this.i18n.t('col.ed.done', { name: out.collection.title, n: out.collection.adventures.length }) };
      this.rows = null;
      this.checked = false;
      await this.loadMade();
      this.created.emit();
    } catch (e) {
      this.notice = { tone: 'error', text: problem(e) };
    } finally { this.busy = ''; }
  }
}
