import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { rulesetName } from './adv-rulesets';
import './adv-rulesets-strings';

export interface RulesetChoice { id: string; title: string; edition?: string | null }
export interface RulesetDialogData { rulesets: string[]; options: RulesetChoice[] }

/**
 * "Change…": the adventure's rulesets. The main one (or "No ruleset (system-neutral)") and, if the
 * GM wants, others it also uses. Closes with the list of ids (the main one first; empty: none), or
 * nothing when cancelled.
 */
@Component({
  selector: 'app-ruleset-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'ar.dialogTitle' | t }}</h2>
    <mat-dialog-content class="ar-dialog">
      <p>{{ 'ar.dialogLede' | t }}</p>
      <label class="wk-field"><span>{{ 'ar.main' | t }}</span>
        <select name="main" [(ngModel)]="main" (ngModelChange)="mainChanged()" data-ruleset-main>
          <option value="">{{ 'ar.none' | t }}</option>
          <option *ngFor="let r of data.options" [value]="r.id">{{ name(r) }}</option>
        </select></label>
      <fieldset class="ar-also" *ngIf="main">
        <legend>{{ 'ar.also' | t }}</legend>
        <p class="hint">{{ 'ar.alsoHelp' | t }}</p>
        <ul *ngIf="also.length">
          <li *ngFor="let id of also"><span class="wk-chip">{{ nameOf(id) }}</span>
            <button mat-icon-button type="button" (click)="remove(id)" [attr.aria-label]="'ar.remove' | t: { name: nameOf(id) }"><mat-icon>close</mat-icon></button></li>
        </ul>
        <label class="wk-field"><span class="visually-hidden">{{ 'ar.alsoAdd' | t }}</span>
          <select name="add" [(ngModel)]="adding" (ngModelChange)="add()" data-ruleset-also>
            <option value="">{{ 'ar.alsoAdd' | t }}</option>
            <option *ngFor="let r of addable" [value]="r.id">{{ name(r) }}</option>
          </select></label>
      </fieldset>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" (click)="save()" data-ruleset-save>{{ 'ar.save' | t }}</button>
    </mat-dialog-actions>`,
})
export class RulesetDialog {
  readonly data = inject<RulesetDialogData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<RulesetDialog>);
  main = this.data.rulesets[0] || '';
  also = this.data.rulesets.slice(1);
  adding = '';

  get addable() { return this.data.options.filter((r) => r.id !== this.main && !this.also.includes(r.id)); }
  name(r: RulesetChoice) { return rulesetName(r); }
  nameOf(id: string) { return rulesetName(this.data.options.find((r) => r.id === id) || { id, title: id }); }
  mainChanged() { this.also = this.main ? this.also.filter((x) => x !== this.main) : []; }
  add() { if (this.adding) this.also = [...this.also, this.adding]; setTimeout(() => (this.adding = '')); }
  remove(id: string) { this.also = this.also.filter((x) => x !== id); }
  save() { this.ref.close(this.main ? [this.main, ...this.also] : []); }
}
