import { CommonModule } from '@angular/common';
import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterModule } from '@angular/router';
import { TranslatePipe } from '../i18n/t.pipe';
import { Card, SheetVisibility } from '../sheet-summary';
import './npc-strings';

export interface RevealData {
  /** Exactly what will be sent (sheet-summary.ts `cardFor`). */
  card: Card;
  visibility: SheetVisibility;
  /** The adventure's marks could not be read (no adventure, gm-central away): the name alone, to be safe. */
  unknown: boolean;
  /** Nothing is marked for the players: the card is just the name. */
  nameOnly: boolean;
  /** Where the fields are marked: the node's sheet in the workshop. */
  prep: { link: any[]; params: Record<string, string> } | null;
}

/**
 * "Show the players a card": the card as the players will get it (its title, its lines, its
 * picture), who gets it (everyone at the table, as a public handout), then Send. With nothing
 * marked for the players it says so, and where to mark fields. Closes with true to send.
 */
@Component({
  selector: 'app-reveal-card',
  standalone: true,
  imports: [CommonModule, RouterModule, MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
  <h2 mat-dialog-title>{{ 'npc.cardTitle' | t }}</h2>
  <mat-dialog-content class="npc-reveal">
    <p class="hint">{{ 'npc.cardHelp' | t }}</p>
    <div class="npc-card" role="group" [attr.aria-label]="'npc.cardPreview' | t" data-npc-card-preview>
      <span class="eyebrow">{{ 'npc.cardPreview' | t }}</span>
      <img *ngIf="data.card.media" class="npc-card-img" [src]="data.card.media" alt="" data-npc-card-media>
      <b class="npc-card-title" data-npc-card-title>{{ data.card.title }}</b>
      <pre class="npc-card-text" *ngIf="data.card.text" data-npc-card-text>{{ data.card.text }}</pre>
    </div>
    <p class="npc-to" data-npc-card-to><mat-icon inline aria-hidden="true">groups</mat-icon> {{ 'npc.cardTo' | t }}</p>
    <p class="notice warn" *ngIf="data.unknown" role="note" data-npc-card-unknown><mat-icon aria-hidden="true">info</mat-icon><span>{{ 'npc.cardUnknown' | t }}</span></p>
    <p class="notice" *ngIf="data.nameOnly && !data.unknown" role="note" data-npc-card-name-only><mat-icon aria-hidden="true">info</mat-icon>
      <span>{{ 'npc.cardNameOnly' | t }}
        <a *ngIf="data.prep as p" [routerLink]="p.link" [queryParams]="p.params" mat-dialog-close data-npc-card-mark>{{ 'npc.cardMark' | t }}</a></span></p>
    <p class="hint" *ngIf="!data.nameOnly && !data.unknown">{{ (data.visibility === 'players' ? 'npc.cardWhole' : 'npc.cardMarked') | t }}
      <a *ngIf="data.prep as p" [routerLink]="p.link" [queryParams]="p.params" mat-dialog-close data-npc-card-mark>{{ 'npc.cardChange' | t }}</a></p>
  </mat-dialog-content>
  <mat-dialog-actions align="end">
    <button mat-button type="button" mat-dialog-close>{{ 'action.cancel' | t }}</button>
    <button mat-flat-button color="primary" type="button" (click)="ref.close(true)" cdkFocusInitial data-npc-card-send><mat-icon>send</mat-icon> {{ 'npc.cardSend' | t }}</button>
  </mat-dialog-actions>
  `,
})
export class RevealCardDialog {
  constructor(@Inject(MAT_DIALOG_DATA) public data: RevealData, public ref: MatDialogRef<RevealCardDialog, boolean>) {}
}
