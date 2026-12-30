import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { Gathered, NameFrom, NameItem, NAMES_MAX } from './scribe-names';

const GROUPS: NameFrom[] = ['mine', 'roster', 'npc', 'place', 'faction'];

/**
 * "Names for the scribe" (the master's scribe panel, loaded when opened): the names the scribe will
 * spell right, by where they come from. The master adds their own and removes them; a name the
 * table or the adventure offers can be left out (and put back). The characters are shown, not
 * editable: the scribe has them from the party.
 */
@Component({
  selector: 'app-scribe-names',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, TranslatePipe],
  template: `
    <div class="scribe-names-edit" id="scribe-names-edit">
      <p class="live-hint">{{ 'scribe.names.intro' | t }}</p>
      <!-- not a form: the panel's setup is one (Enter here adds a name, it does not start the scribe) -->
      <div class="scribe-names-add">
        <label for="scribe-name-new">{{ 'scribe.names.addLabel' | t }}</label>
        <div class="scribe-names-add-row">
          <input id="scribe-name-new" [(ngModel)]="draft" [ngModelOptions]="{ standalone: true }" maxlength="400" autocomplete="off" aria-describedby="scribe-name-hint"
            (keydown.enter)="$event.preventDefault(); submit()">
          <button mat-stroked-button type="button" (click)="submit()" [disabled]="!draft.trim()"><mat-icon>add</mat-icon> {{ 'scribe.names.add' | t }}</button>
        </div>
        <span class="scribe-langs-note" id="scribe-name-hint">{{ 'scribe.names.addHint' | t }}</span>
      </div>

      <p class="live-hint" *ngIf="advState === 'loading'" role="status">{{ 'scribe.names.advLoading' | t }}</p>
      <p class="scribe-problem" *ngIf="advState === 'error'" role="alert">{{ 'scribe.names.advError' | t: { why: advError } }}</p>

      <ng-container *ngFor="let g of groups">
        <div class="scribe-names-group" *ngIf="of(g).length">
          <h4>{{ 'scribe.names.from.' + g | t }} <span class="scribe-names-n">({{ of(g).length }})</span></h4>
          <ul class="scribe-chips">
            <li *ngFor="let x of of(g); trackBy: track" class="scribe-chip" [class.mine]="g === 'mine'">
              <span>{{ x.name }}</span>
              <button type="button" class="scribe-chip-x" *ngIf="g === 'mine'" (click)="remove.emit(x.name)" [attr.aria-label]="'scribe.names.remove' | t: { name: x.name }" [attr.title]="'scribe.names.remove' | t: { name: x.name }"><mat-icon>close</mat-icon></button>
              <button type="button" class="scribe-chip-x" *ngIf="g !== 'mine'" (click)="skip.emit(x.name)" [attr.aria-label]="'scribe.names.skip' | t: { name: x.name }" [attr.title]="'scribe.names.skip' | t: { name: x.name }"><mat-icon>close</mat-icon></button>
            </li>
          </ul>
        </div>
      </ng-container>
      <p class="live-hint" *ngIf="!list.items.length && advState !== 'loading'">{{ 'scribe.names.none' | t }}</p>
      <p class="scribe-problem" *ngIf="list.over" role="status">{{ 'scribe.names.over' | t: { n: list.over, max: max } }}</p>

      <div class="scribe-names-group" *ngIf="list.skipped.length">
        <h4>{{ 'scribe.names.skipped' | t }} <span class="scribe-names-n">({{ list.skipped.length }})</span></h4>
        <ul class="scribe-chips">
          <li *ngFor="let x of list.skipped; trackBy: track" class="scribe-chip skipped">
            <span>{{ x.name }}</span>
            <button type="button" class="scribe-chip-x" (click)="unskip.emit(x.name)" [attr.aria-label]="'scribe.names.unskip' | t: { name: x.name }" [attr.title]="'scribe.names.unskip' | t: { name: x.name }"><mat-icon>undo</mat-icon></button>
          </li>
        </ul>
      </div>

      <div class="scribe-names-group" *ngIf="characters.length">
        <h4>{{ 'scribe.names.characters' | t }}</h4>
        <ul class="scribe-chips">
          <li *ngFor="let c of characters" class="scribe-chip fixed"><span>{{ c }}</span></li>
        </ul>
      </div>
    </div>
  `,
})
export class ScribeNamesComponent {
  @Input() list: Gathered = { names: [], items: [], skipped: [], over: 0 };
  @Input() characters: string[] = [];
  @Input() advState: '' | 'loading' | 'error' = '';
  @Input() advError = '';
  @Output() add = new EventEmitter<string>();
  @Output() remove = new EventEmitter<string>();
  @Output() skip = new EventEmitter<string>();
  @Output() unskip = new EventEmitter<string>();

  readonly groups = GROUPS;
  readonly max = NAMES_MAX;
  draft = '';

  of(g: NameFrom): NameItem[] { return this.list.items.filter((x) => x.from === g); }
  track = (_: number, x: NameItem) => x.from + ':' + x.name;

  submit() {
    const v = this.draft.trim();
    if (!v) return;
    this.add.emit(v);
    this.draft = '';
  }
}
