import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { CharacterService } from '../character.service';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { addReference, citation, CompendiumList, CompendiumRef, compendiumLists, Entry, EntryDetail, referenceItem, referencesOn, removeReference } from './compendium';
import { CompendiumPickerDialog } from './compendium-picker.dialog';
import { EntryViewComponent } from './entry-view.component';
import './compendium-strings';

/** What the live table does with an addition to a list the master controls (a request), if it can. */
export type LiveAsk = (list: CompendiumList, entry: Entry, item: any) => Promise<boolean>;

/**
 * A sheet's compendium lists (rules.json `compendium.lists`, else its list slots): what each holds
 * from the compendium, "Add from the compendium" (a picker filtered by the list's kinds), and the
 * reader, a side panel that fetches the entry's text live. Adding writes a reference (and the
 * summary when the caller may read it) through the sheet's own save; a live table may turn it into
 * a request to the master (`liveAsk`). The text is never written to the sheet.
 */
@Component({
  selector: 'app-sheet-compendium',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatDialogModule, MatIconModule, TranslatePipe, EntryViewComponent],
  template: `
  <section class="section cmp-sheet" *ngIf="enabled && lists.length && !listsHidden" aria-labelledby="cmp-sheet-h" data-cmp-sheet>
    <div class="section-head"><h2 id="cmp-sheet-h">{{ 'cmp.sheetTitle' | t }}</h2></div>
    <p class="hint">{{ 'cmp.sheetHelp' | t: { ruleset: rulesetTitle || ruleset } }}</p>
    <div class="cmp-lists">
      <div class="cmp-list" *ngFor="let l of lists" [attr.data-cmp-list]="l.id">
        <div class="cmp-list-head"><h3>{{ l.label }}</h3>
          <button mat-stroked-button type="button" *ngIf="editable" (click)="add(l)" [attr.data-cmp-add]="l.id"><mat-icon>add</mat-icon> {{ 'cmp.add' | t }}</button></div>
        <ul class="rows" *ngIf="refsOf(l).length; else none">
          <li class="row" *ngFor="let r of refsOf(l)" [attr.data-cmp-ref]="r.ref.name">
            <div class="row-main"><div><span class="row-title">{{ r.ref.name }}</span>
              <div class="row-sub">{{ cite(r.ref) }}</div></div></div>
            <div class="row-actions">
              <button mat-button type="button" (click)="read(r.ref)" data-cmp-read><mat-icon>menu_book</mat-icon> {{ 'cmp.read' | t }}</button>
              <button mat-button type="button" *ngIf="editable" class="danger-btn" (click)="remove(l, r.ref)">{{ 'cmp.remove' | t }}</button>
            </div>
          </li>
        </ul>
        <ng-template #none><p class="muted">{{ 'cmp.none' | t }}</p></ng-template>
      </div>
    </div>
  </section>

  <aside class="cmp-reader" *ngIf="reading" role="dialog" aria-modal="false" aria-labelledby="cmp-reader-h" data-cmp-reader>
    <div class="cmp-reader-head">
      <div><span class="eyebrow">{{ 'cmp.readerTitle' | t }}</span><h2 id="cmp-reader-h">{{ reading.name }}</h2></div>
      <button mat-icon-button type="button" (click)="closeReader()" [attr.aria-label]="'cmp.close' | t" data-cmp-reader-close><mat-icon>close</mat-icon></button>
    </div>
    <p class="loading" *ngIf="!readEntry && !readError" role="status">{{ 'state.loading' | t }}</p>
    <p class="notice warn" *ngIf="readError" role="status"><mat-icon aria-hidden="true">lock</mat-icon><span>{{ readError }}</span></p>
    <app-compendium-entry-view [entry]="readEntry"></app-compendium-entry-view>
    <p class="hint" *ngIf="readEntry?.access === 'full'">{{ 'cmp.liveNote' | t }}</p>
  </aside>
  `,
})
export class SheetCompendiumComponent implements OnChanges, OnDestroy {
  /** The system's rules.json. */
  @Input() rules: any;
  /** The party's game (AOTM's slug: gm-central maps it to its ruleset). */
  @Input() ruleset = '';
  @Input() rulesetTitle = '';
  @Input() partyId?: string | null;
  @Input() editable = false;
  @Input() liveAsk?: LiveAsk;
  /** The sheet shows its lists itself (the essential sheet): only the picker and the reader here. */
  @Input() listsHidden = false;
  /** The sheet changed (rendered again by the page). */
  @Output() changed = new EventEmitter<void>();

  lists: CompendiumList[] = [];
  reading?: CompendiumRef;
  readEntry?: EntryDetail | null;
  readError = '';

  constructor(private gmc: GmCentralService, private char: CharacterService, private dialog: MatDialog, private sb: MatSnackBar, private i18n: I18nService) {}

  get enabled() { return this.gmc.enabled && !!this.ruleset; }

  ngOnChanges() { this.lists = compendiumLists(this.rules); }
  ngOnDestroy() { this.closeReader(); }

  refsOf(l: CompendiumList) { return referencesOn(this.char.getData(), [l]); }
  cite(r: CompendiumRef) { return citation({ source: { title: r.source }, page: r.page, section: r.section }); }

  async add(list: CompendiumList) {
    const entry = await firstValueFrom(this.dialog.open(CompendiumPickerDialog, {
      data: { ruleset: this.ruleset, party: this.partyId || undefined, list, rulesetTitle: this.rulesetTitle }, width: '640px', maxWidth: '95vw',
    }).afterClosed());
    if (!entry) return;
    // The reference with page and section: the entry as gm-central gives it (the text is dropped).
    let detail: EntryDetail | Entry = entry;
    try { detail = await this.gmc.compendiumEntry(this.ruleset, entry.id, { party: this.partyId || undefined, lang: this.i18n.lang() }); } catch { /* the search's fields will do */ }
    const item = referenceItem(detail, list, this.ruleset);
    if (this.liveAsk && (await this.liveAsk(list, entry, item))) {
      this.sb.open(this.i18n.t('cmp.requested', { name: entry.name, list: list.label }), this.i18n.t('action.ok'), { duration: 5000 });
      return;
    }
    const { sheet, added } = addReference(this.char.getData(), list, item);
    if (!added) {
      this.sb.open(this.i18n.t('cmp.already', { name: entry.name, list: list.label }), this.i18n.t('action.ok'), { duration: 4000 });
      return;
    }
    await this.char.replace(sheet);
    this.changed.emit();
    this.sb.open(this.i18n.t('cmp.added', { name: entry.name, list: list.label }), this.i18n.t('action.ok'), { duration: 4000 });
  }

  /** "Add from the compendium" for a list by its id (the essential sheet's own buttons). */
  addById(id: string) {
    const l = this.lists.find((x) => x.id === id);
    if (l) return this.add(l);
    return undefined;
  }

  async remove(list: CompendiumList, ref: CompendiumRef) {
    await this.char.replace(removeReference(this.char.getData(), list, ref.entryId));
    this.changed.emit();
    this.sb.open(this.i18n.t('cmp.removed', { name: ref.name }), this.i18n.t('action.ok'), { duration: 4000 });
  }

  async read(ref: CompendiumRef) {
    this.reading = ref;
    this.readEntry = undefined;
    this.readError = '';
    try {
      this.readEntry = await this.gmc.compendiumEntry(ref.ruleset || this.ruleset, ref.entryId, { party: this.partyId || undefined, lang: this.i18n.lang() });
      if (this.readEntry?.access === 'stub') this.readError = this.i18n.t('cmp.noLongerShared');
    } catch (e: any) {
      this.readError = this.i18n.t(e?.status === 404 ? 'cmp.notFound' : 'cmp.unavailable');
    }
  }

  /** Closing drops the text: nothing of it stays in the page. */
  closeReader() { this.reading = undefined; this.readEntry = null; this.readError = ''; }
}
