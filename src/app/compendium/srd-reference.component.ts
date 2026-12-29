import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../i18n/t.pipe';
import { srdLine, SrdView } from './srd';
import './srd-strings';

/**
 * "Official SRD: <title> (<licence>) · already in this compendium": a ruleset's reference to its
 * publisher's System Reference Document (gm-central §7.19), a link only unless an open dataset
 * built from it is part of this compendium. `from`: the base it comes from (Blades in the Dark
 * reads Forged in the Dark's).
 */
@Component({
  selector: 'app-srd-reference',
  standalone: true,
  imports: [CommonModule, MatIconModule, TranslatePipe],
  template: `
  <p class="srd-ref" *ngIf="line as l" data-srd-ref [attr.data-srd-in]="l.inCompendium ? 'yes' : 'no'">
    <mat-icon inline aria-hidden="true">menu_book</mat-icon>
    <span><b [attr.title]="'srd.what' | t">{{ l.label | t }}: </b><a [href]="l.url" target="_blank" rel="noopener noreferrer" data-srd-link>{{ l.title }}</a>
      <ng-container *ngIf="l.licence"> (<a *ngIf="l.licenceUrl; else plainLic" [href]="l.licenceUrl" target="_blank" rel="noopener noreferrer">{{ l.licence }}</a><ng-template #plainLic>{{ l.licence }}</ng-template>)</ng-container>
      <ng-container *ngIf="l.from"> · {{ 'srd.from' | t: { base: l.from } }}</ng-container>
      <span class="srd-in" *ngIf="l.inCompendium" data-srd-in-compendium> · {{ 'srd.inCompendium' | t }}</span>
      <span class="srd-link-only" *ngIf="!l.inCompendium && linkHint"> · {{ 'srd.linkOnly' | t }}</span>
      <small class="hint srd-note" *ngIf="showNote && l.note"><br>{{ l.note }}</small></span>
  </p>
  `,
  styles: [`
    .srd-ref { display: flex; gap: .4rem; align-items: baseline; margin: .4rem 0; }
    .srd-ref mat-icon { flex: none; position: relative; top: .15em; }
    .srd-in { color: var(--ok, #2e7d32); }
  `],
})
export class SrdReferenceComponent {
  @Input() srd?: SrdView | null;
  /** Say "only a link" when no dataset of it is in this compendium. */
  @Input() linkHint = true;
  @Input() showNote = false;
  get line() { return srdLine(this.srd); }
}
