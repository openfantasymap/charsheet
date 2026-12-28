import { CommonModule } from '@angular/common';
import { Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { CompendiumList, Entry } from './compendium';
import './compendium-strings';

/** `title` and `action`: the dialog's own words when it is not adding to a list (a sheet started from an entry). */
export interface PickerData { ruleset: string; party?: string; list: CompendiumList; rulesetTitle?: string; title?: string; action?: string }

/** "Add to Spells": the compendium searched for the list's kinds; Add gives back the entry. */
@Component({
  selector: 'app-compendium-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <h2 mat-dialog-title>{{ data.title || ('cmp.addTo' | t: { list: data.list.label }) }}</h2>
  <mat-dialog-content class="cmp-picker">
    <form class="cmp-search" role="search" (ngSubmit)="run()">
      <label class="cmp-search-field"><span class="visually-hidden">{{ 'cmp.searchLabel' | t }}</span>
        <mat-icon aria-hidden="true">search</mat-icon>
        <input type="search" name="q" [(ngModel)]="q" (ngModelChange)="typed()" [placeholder]="'cmp.searchPlaceholder' | t" [attr.aria-label]="'cmp.searchLabel' | t" maxlength="100" autocomplete="off" cdkFocusInitial data-cmp-pick-q></label>
    </form>
    <div class="cmp-kinds" *ngIf="data.list.kinds.length > 1" role="group">
      <button type="button" class="cmp-kind" *ngFor="let k of data.list.kinds" [class.on]="kind === k" [attr.aria-pressed]="kind === k" (click)="kind = k; run()">{{ 'cmp.kinds.' + k | t }}</button>
    </div>
    <p class="muted" role="status" aria-live="polite">{{ status }}</p>
    <ul class="rows">
      <li class="row" *ngFor="let e of entries" [attr.data-cmp-pick]="e.name">
        <div class="row-main"><div><span class="row-title">{{ e.name }}</span>
          <div class="row-sub">{{ 'cmp.kind.' + e.kind | t }} · {{ e.source.title }} · <span [class.cmp-warn]="e.access === 'stub'">{{ (e.access === 'stub' ? 'cmp.access.stub' : 'cmp.access.' + (e.via || 'open')) | t }}</span></div>
          <div class="row-sub cmp-also" *ngIf="e.alsoIn?.length" data-cmp-also>{{ 'cmp.alsoIn' | t: { titles: alsoIn(e) } }}</div>
          <div class="row-sub cmp-sum" *ngIf="e.summary">{{ e.summary }}</div>
          <div class="row-sub" *ngIf="e.access === 'stub'">{{ 'cmp.addStub' | t }}</div></div></div>
        <div class="row-actions"><button mat-flat-button color="primary" type="button" (click)="ref.close(e)" data-cmp-pick-add>{{ data.action || ('cmp.addOne' | t) }}</button></div>
      </li>
    </ul>
  </mat-dialog-content>
  <mat-dialog-actions align="end"><button mat-button mat-dialog-close>{{ 'cmp.close' | t }}</button></mat-dialog-actions>
  `,
})
export class CompendiumPickerDialog implements OnInit, OnDestroy {
  q = '';
  kind: string;
  entries: Entry[] = [];
  status = '';
  private timer?: ReturnType<typeof setTimeout>;
  private seq = 0;

  constructor(@Inject(MAT_DIALOG_DATA) public data: PickerData, public ref: MatDialogRef<CompendiumPickerDialog, Entry>,
              private gmc: GmCentralService, private i18n: I18nService) {
    this.kind = data.list.kinds[0];
  }

  ngOnInit() { this.run(); }
  ngOnDestroy() { clearTimeout(this.timer); }

  typed() { clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), 200); }

  async run() {
    const n = ++this.seq;
    try {
      const out = await this.gmc.compendium(this.data.ruleset, { q: this.q.trim(), kind: this.kind, party: this.data.party, limit: 30, lang: this.i18n.lang() });
      if (n !== this.seq) return;
      this.entries = out.entries || [];
      this.status = this.entries.length ? this.i18n.t('cmp.results', { n: out.total }) : this.i18n.t('cmp.noResults');
    } catch {
      if (n === this.seq) this.status = this.i18n.t('cmp.unavailable');
    }
  }

  /** An entry the including book has too (a quickstart's): "also in: Quickstart". */
  alsoIn(e: any): string { return (e.alsoIn || []).map((x: any) => x.title).join(', '); }
}
