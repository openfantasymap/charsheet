import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { GmCentralService } from '../workshop/gm-central.service';
import { TranslatePipe } from '../i18n/t.pipe';
import { I18nService } from '../i18n/i18n.service';
import { problem } from '../workshop/strings';
import { keepWords, undoWords } from './ruleset-merge';
import './ruleset-merge-strings';

/**
 * A merged ruleset's editorial page (gm-central §7.29): "Merged into X" (when, by whom, what moved),
 * a reminder that its address, parties and sheets open X, and "Undo" while the merge can be undone
 * (what an undo would keep, or why it can't).
 */
@Component({
  selector: 'app-ruleset-tombstone',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <section class="section card ed-block rst" aria-labelledby="rst-h" data-rs-tombstone>
    <h3 id="rst-h"><mat-icon inline aria-hidden="true">merge</mat-icon> {{ 'rsmg.tomb.title' | t: { keep: keep } }}</h3>
    <p>{{ 'rsmg.tomb.text' | t: words }}</p>
    <ng-container *ngIf="m">
      <p>{{ 'rsmg.tomb.moved' | t: { n: moved.length } }}</p>
      <ul class="rsb-reasons" *ngIf="moved.length" data-rs-tomb-works><li *ngFor="let w of moved">{{ w.title }}</li></ul>
      <p class="hint" *ngIf="m.note">“{{ m.note }}”</p>
      <p class="row-sub" *ngIf="m.undone">{{ 'rsmg.undoneLine' | t: { date: day(m.undone.at) } }}</p>
      <ng-container *ngIf="!m.undone">
        <p class="row-sub" data-rs-tomb-undo-state>{{ undoLine.key | t: undoLine.v }}</p>
        <ul class="rsb-reasons" *ngIf="m.undo.possible && m.undo.keeps.length"><li *ngFor="let k of m.undo.keeps">{{ keep_(k).key | t: keep_(k).v }}</li></ul>
      </ng-container>
    </ng-container>
    <p class="notice error" *ngIf="error" role="alert"><mat-icon aria-hidden="true">report</mat-icon><span>{{ error }}</span></p>
    <div class="rsb-tools">
      <a mat-flat-button color="primary" [routerLink]="['/editorial', 'rulesets', t.mergedInto.id]" data-rs-tomb-open><mat-icon>arrow_forward</mat-icon> {{ 'rsmg.tomb.open' | t: { keep: keep } }}</a>
      <button mat-stroked-button type="button" *ngIf="m && !m.undone && m.undo.possible" (click)="undo()" [disabled]="busy" data-rs-tomb-undo><mat-icon>undo</mat-icon> {{ 'rsmg.undo' | t }}</button>
    </div>
  </section>
  `,
})
export class RulesetTombstoneComponent {
  /** gm-central's answer for a merged ruleset's id: `{id, tombstone, title, mergedInto, merge, …}`. */
  @Input() t: any;
  @Output() undone = new EventEmitter<string>();
  busy = false;
  error = '';

  constructor(private gmc: GmCentralService, private i18n: I18nService) {}

  get m() { return this.t?.merge || null; }
  /** The sentence's values (a getter: a template literal of five keys would pull one more Angular helper into the first load). */
  get words() { return { title: this.t.title, id: this.t.id, keep: this.keep, date: this.day(this.m?.at || this.t.updatedAt), by: this.m?.by || this.t.updatedBy || '' }; }
  get keep() { return this.t?.mergedInto?.title || this.t?.mergedInto?.id || ''; }
  get moved() { return this.m?.summary?.worksMoved || []; }
  get undoLine() { return undoWords(this.m?.undo, (s) => this.day(s)); }
  keep_(k: any) { return keepWords(k, (id) => (id === this.t.id ? this.t.title : id === this.t.mergedInto?.id ? this.keep : id), (f) => this.i18n.t('rsmg.conflict.' + f, { title: '' })); }
  day(iso?: string | null) { return iso ? new Date(iso).toLocaleDateString(this.i18n.lang()) : ''; }

  async undo() {
    this.busy = true;
    this.error = '';
    try {
      await this.gmc.call('POST', `/editorial/ruleset-merges/${encodeURIComponent(this.m.id)}/undo`, undefined, { lang: this.i18n.lang() });
      this.undone.emit(this.t.id);
    } catch (e) { this.error = problem(e); } finally { this.busy = false; }
  }
}
