import { ChangeDetectorRef, Component, inject, Injectable, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { GmCentralService } from '../workshop/gm-central.service';
import { lang } from '../i18n/i18n';
import { TranslatePipe } from '../i18n/t.pipe';
import { costOf, LISTS, ListId, partyOf, pickable, refOf, RULESET, S7Entry, S7Ref } from './s7-compendium';
import './s7-strings';

/**
 * The sheet's line to gm-central's compendium for the book's options: may this reader pick from
 * them (asked once per page and party), a list of one class, one entry's reference. Kept in
 * memory only: names and summaries are shown, never written (the sheet keeps a reference).
 */
@Injectable({ providedIn: 'root' })
export class S7CompendiumService {
  private access$ = new Map<string, Promise<boolean>>();

  constructor(private gmc: GmCentralService) {}

  get party(): string | undefined { return partyOf(globalThis.location || { pathname: '', search: '' }); }

  /** Whether the pickers are offered: the reader may read the book's entries (never assumed). */
  access(): Promise<boolean> {
    if (!this.gmc.enabled) return Promise.resolve(false);
    const party = this.party || '';
    let p = this.access$.get(party);
    if (!p) {
      p = this.gmc.compendium(RULESET, { limit: 1, party: party || undefined, lang: lang() })
        .then((r: any) => (r?.entries || []).some((e: any) => e?.access === 'full'))
        .catch(() => { this.access$.delete(party); return false; });
      this.access$.set(party, p);
    }
    return p;
  }

  /** The readable entries of a list's class matching the words (gm-central filters by `class` where it can). */
  async search(list: ListId, q: string): Promise<S7Entry[]> {
    const l = LISTS[list] as { cls: string; kind?: string };
    const r: any = await this.gmc.call('GET', `/compendium/${encodeURIComponent(RULESET)}`, undefined, {
      q: q.trim().slice(0, 100) || undefined, kind: l.kind, class: l.cls, party: this.party, limit: '100', lang: lang(),
    });
    return pickable(r?.entries, list);
  }

  detail(entryId: string): Promise<any> {
    return this.gmc.compendiumEntry(RULESET, entryId, { party: this.party, lang: lang() });
  }
}

export interface S7PickData { list: ListId }
export interface S7Picked { name: string; ref: S7Ref; cost: number | null }

export function openS7Picker(dialog: MatDialog, data: S7PickData): MatDialogRef<S7PickerDialog, S7Picked | undefined> {
  return dialog.open(S7PickerDialog, { data, autoFocus: 'dialog', maxWidth: 'min(560px, calc(100vw - 16px))', width: '560px', ariaLabelledBy: 's7p-title' });
}

/** Choose one of the book's options for a list of the sheet (a search box and the readable entries). */
@Component({
  selector: 'app-s7-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  template: `
<div class="s7p">
  <h2 mat-dialog-title id="s7p-title">{{ 's7.pickTitle' | t: { what: ('s7.list.' + data.list) | t } }}</h2>
  <mat-dialog-content>
    <label class="s7p-search"><span>{{ 's7.pickSearch' | t }}</span>
      <input type="search" name="s7p-q" [(ngModel)]="q" (ngModelChange)="typed()" autocomplete="off" data-s7p-q></label>
    <p class="s7p-state" *ngIf="loading" role="status">{{ 's7.pickLoading' | t }}</p>
    <p class="s7p-state" *ngIf="failed" role="alert">{{ 's7.pickFailed' | t }}</p>
    <p class="s7p-state" *ngIf="!loading && !failed && !entries.length">{{ 's7.pickNone' | t }}</p>
    <ul class="s7p-list" *ngIf="entries.length">
      <li *ngFor="let e of entries">
        <button type="button" class="s7p-item" (click)="pick(e)" [disabled]="busy" data-s7p-item>
          <strong>{{ e.name }}</strong>
          <small *ngIf="e.summary">{{ e.summary }}</small>
        </button>
      </li>
    </ul>
    <p class="s7p-why">{{ 's7.pickWhy' | t }}</p>
  </mat-dialog-content>
  <mat-dialog-actions align="end"><button mat-button type="button" (click)="ref.close()">{{ 's7.pickCancel' | t }}</button></mat-dialog-actions>
</div>`,
  styles: [`
.s7p-search { display: flex; flex-direction: column; gap: 4px; font-weight: 700; margin-bottom: 8px; }
.s7p-search input { min-height: 40px; font: inherit; font-weight: 400; padding: 0 8px; }
.s7p-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; max-height: 50vh; overflow: auto; }
.s7p-item { width: 100%; text-align: left; display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); color: var(--ink); font: inherit; cursor: pointer; }
.s7p-item:hover, .s7p-item:focus-visible { border-color: var(--gold-deep); background: var(--gold-wash); }
.s7p-item small { color: var(--ink-3); }
.s7p-state, .s7p-why { color: var(--ink-3); font-size: 13px; }
`],
})
export class S7PickerDialog implements OnInit, OnDestroy {
  readonly data = inject<S7PickData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<S7PickerDialog>);
  private svc = inject(S7CompendiumService);
  private cd = inject(ChangeDetectorRef);
  q = '';
  entries: S7Entry[] = [];
  loading = false;
  failed = false;
  busy = false;
  private timer?: ReturnType<typeof setTimeout>;
  private seq = 0;

  ngOnInit() { this.load(); }
  ngOnDestroy() { clearTimeout(this.timer); }

  typed() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.load(), 250);
  }

  private async load() {
    const n = ++this.seq;
    this.loading = true;
    this.failed = false;
    this.cd.markForCheck();
    try {
      const got = await this.svc.search(this.data.list, this.q);
      if (n !== this.seq) return;
      this.entries = got;
    } catch {
      if (n !== this.seq) return;
      this.entries = [];
      this.failed = true;
    }
    this.loading = false;
    this.cd.markForCheck();
  }

  async pick(e: S7Entry) {
    this.busy = true;
    let d: any = null;
    try { d = await this.svc.detail(e.id); } catch { /* the name and id are enough */ }
    this.ref.close({ name: e.name, ref: refOf(e, d), cost: this.data.list === 'advantage' ? costOf(d) : null });
  }
}

