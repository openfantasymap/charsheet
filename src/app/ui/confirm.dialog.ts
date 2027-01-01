import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '../i18n/t.pipe';
import { OUTLINED_FIELDS } from './form-fields';

export interface ConfirmData {
  title: string;
  text?: string;
  confirm: string;
  /** A danger action (delete, leave, remove): the confirm button is stamp red. */
  danger?: boolean;
  /** Asks for a value (rename): the field's label and its starting value. */
  input?: { label: string; value: string; maxlength?: number };
}

/** Confirm or ask for one value; always with a visible Cancel. Resolves to true / the value / undefined. */
@Component({
  selector: 'app-confirm',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, TranslatePipe],
  providers: [OUTLINED_FIELDS],
  template: `
    <form (ngSubmit)="ok()">
      <h2 mat-dialog-title>{{ data.title }}</h2>
      <mat-dialog-content>
        <p *ngIf="data.text">{{ data.text }}</p>
        <mat-form-field *ngIf="data.input" class="confirm-field">
          <mat-label>{{ data.input.label }}</mat-label>
          <input matInput name="value" [(ngModel)]="value" [attr.maxlength]="data.input.maxlength || 300" cdkFocusInitial required>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button>
        <button mat-flat-button type="submit" [color]="data.danger ? 'warn' : 'primary'" [disabled]="data.input && !value.trim()">{{ data.confirm }}</button>
      </mat-dialog-actions>
    </form>`,
  styles: ['.confirm-field { min-width: min(360px, 70vw); margin-top: 8px; }'],
})
export class ConfirmDialog {
  readonly data = inject<ConfirmData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<ConfirmDialog>);
  value = this.data.input?.value ?? '';

  ok() {
    if (this.data.input) {
      if (this.value.trim()) this.ref.close(this.value.trim());
    } else this.ref.close(true);
  }
}
