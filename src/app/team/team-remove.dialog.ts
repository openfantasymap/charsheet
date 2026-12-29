import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import './team-strings';

/** "Remove USS Lantern?": delete it, or keep it as one of the master's own characters. Closes with 'keep', 'delete' or nothing. */
@Component({
  selector: 'app-team-remove',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'team.removeTitle' | t: { name: data.name } }}</h2>
    <mat-dialog-content><p>{{ 'team.removeText' | t }}</p></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button>
      <button mat-stroked-button type="button" [mat-dialog-close]="'keep'" data-team-keep>{{ 'team.keep' | t }}</button>
      <button mat-flat-button color="warn" type="button" [mat-dialog-close]="'delete'" data-team-delete>{{ 'team.delete' | t }}</button>
    </mat-dialog-actions>`,
})
export class TeamRemoveDialog {
  readonly data = inject<{ name: string }>(MAT_DIALOG_DATA);
}
