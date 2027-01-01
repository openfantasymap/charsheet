import { Component, EventEmitter, HostListener, Input, Output, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { TranslatePipe } from '../i18n/t.pipe';
import './grid-strings';

/** A column of the grid: one of the system's tracks (hit points, stress…) or its experience. */
export interface GridCol { id: string; label: string }

/** A cell: what it says; an NPC's own track also its number, its maximum, and whether it can be changed here. */
export interface GridCell { text: string; value?: number; max?: number | null; editable?: boolean }

/** A row: a character at the table, or an NPC brought to it. */
export interface GridRow {
  key: string;
  kind: 'pc' | 'npc';
  id: string;
  name: string;
  /** A player character: whether its player has the sheet open now. */
  here: boolean;
  cells: Record<string, GridCell>;
  conditions: { id: string; label: string; on: boolean; writable: boolean }[];
  money: string;
  latest: string;
  latestState?: string;
  init: number | null;
  /** An NPC's rolls (its sheet's rollables), initiative first. */
  rolls: { id: string; label: string; group?: string; mod?: string }[];
  /** An NPC: "Saving…", "Not saved", its last problem. */
  state?: string;
  stateBad?: boolean;
  canCard?: boolean;
}

/**
 * "At the table": the characters and the NPCs at the table in one grid. A player character's
 * row shows its sheet (changes go through "Send to the players"); an NPC's row is the master's
 * own sheet, so its tracks have − / + here, its conditions switch on and off, and its actions are
 * the row's (roll for it, open its sheet, show the players a card, remove it from the table). With
 * a combat on, the grid is in turn order: an initiative column (typed or rolled) and the turn
 * marked. Coins are folded into one column at the end; conditions are chips.
 */
/** The grid's folding columns and touch sizes (table-grid.scss): their own host, under the style budget. */
import { StateIconComponent } from '../state-icons/state-icon.component';
@Component({ selector: 'app-table-grid-styles', standalone: true, template: '', styleUrls: ['./table-grid.scss'], encapsulation: ViewEncapsulation.None, styles: [':host { display: none; }'] })
export class TableGridStyles {}

@Component({
  selector: 'app-table-grid',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, MatMenuModule, TranslatePipe, TableGridStyles, StateIconComponent],
  template: `
  <app-table-grid-styles></app-table-grid-styles>
  <div class="tg-box">
  <div class="tg-wrap" role="region" [attr.aria-label]="'master.gridLabel' | t" tabindex="0">
    <table class="tg">
      <thead>
        <tr>
          <th *ngIf="combat" class="tg-init" scope="col">{{ 'grid.init' | t }}</th>
          <th class="tg-name" scope="col">{{ 'master.col.character' | t }}</th>
          <th scope="col">{{ 'master.col.here' | t }}</th>
          <th *ngFor="let c of shownCols" scope="col">{{ c.label }}</th>
          <th scope="col">{{ 'grid.conditions' | t }}</th>
          <th scope="col" class="tg-latest">{{ 'master.col.latest' | t }}</th>
          <th scope="col" class="tg-money" *ngIf="hasMoney">{{ 'grid.money' | t }}</th>
        </tr>
      </thead>
      <tbody>
        <tr *ngIf="!rows.length"><td [attr.colspan]="span" class="tg-empty">{{ 'grid.empty' | t }}</td></tr>
        <tr *ngFor="let r of rows; trackBy: track" [class.tg-npc]="r.kind === 'npc'" [class.tg-turn]="combat && turn === r.key"
          [attr.data-grid-row]="r.key" [attr.aria-current]="combat && turn === r.key ? 'step' : null">
          <td *ngIf="combat" class="tg-init">
            <span class="tg-turn-mark" *ngIf="turn === r.key" [attr.title]="'grid.turn' | t" data-grid-turn><mat-icon aria-hidden="true">play_arrow</mat-icon></span>
            <input type="number" inputmode="numeric" class="tg-init-in" [value]="r.init ?? ''" #iv
              (change)="initSet.emit({ key: r.key, value: iv.value })" [attr.aria-label]="'grid.initLabel' | t: { name: r.name }" data-grid-init>
          </td>
          <th class="tg-name" scope="row">
            <span class="tg-name-in"><span class="tg-name-text">{{ r.name }}<span class="tg-latest-in" *ngIf="r.kind === 'pc' ? r.latest : r.state" [ngClass]="'live-state-' + (r.latestState || 'none')">{{ r.kind === 'pc' ? r.latest : r.state }}</span></span>
            <span class="tg-acts-in" *ngIf="r.kind === 'npc'">
              <button mat-stroked-button type="button" class="tg-act" [matMenuTriggerFor]="rollMenu" [disabled]="!r.rolls.length" [attr.aria-label]="'grid.rollFor' | t: { name: r.name }" [attr.title]="'grid.rollFor' | t: { name: r.name }" data-grid-roll>
                <mat-icon>casino</mat-icon><span class="tg-act-word"> {{ 'grid.roll' | t }}</span></button>
              <mat-menu #rollMenu="matMenu" class="tg-menu">
                <div class="tg-menu-title" role="presentation">{{ 'grid.rollFor' | t: { name: r.name } }}</div>
                <ng-container *ngFor="let x of r.rolls; let i = index">
                  <div class="tg-menu-group" *ngIf="x.group && x.group !== r.rolls[i - 1]?.group" role="presentation">{{ x.group }}</div>
                  <button mat-menu-item type="button" (click)="roll.emit({ row: r, slot: x.id })" [attr.data-grid-roll-slot]="x.id">{{ x.label }}<span class="tg-mod" *ngIf="x.mod">&nbsp;{{ x.mod }}</span></button>
                </ng-container>
              </mat-menu>
              <button mat-stroked-button type="button" class="tg-act" [matMenuTriggerFor]="moreMenu" [attr.aria-label]="'grid.more' | t: { name: r.name }" [attr.title]="'grid.more' | t: { name: r.name }" data-grid-more>
                <mat-icon>more_horiz</mat-icon><span class="tg-act-word"> {{ 'grid.sheet' | t }}</span></button>
              <mat-menu #moreMenu="matMenu">
                <button mat-menu-item type="button" (click)="openSheet.emit(r)" data-grid-open><mat-icon>description</mat-icon> {{ 'npc.open' | t }}</button>
                <button mat-menu-item type="button" (click)="card.emit(r)" [disabled]="!r.canCard" data-grid-card><mat-icon>style</mat-icon> {{ 'npc.card' | t }}</button>
                <button mat-menu-item type="button" class="danger-btn" (click)="remove.emit(r)" data-grid-remove><mat-icon>logout</mat-icon> {{ 'npc.remove' | t }}</button>
              </mat-menu>
            </span></span>
          </th>
          <td class="tg-here">
            <span *ngIf="r.kind === 'npc'" class="tg-chip tg-chip-npc" [attr.title]="'grid.npcTip' | t" data-grid-npc>{{ 'grid.npc' | t }}</span>
            <span *ngIf="r.kind === 'pc'" [class.live-online]="r.here" [class.live-away]="!r.here" [attr.title]="(r.here ? 'master.here' : 'master.away') | t"><span class="tg-here-word">{{ (r.here ? 'master.here' : 'master.away') | t }}</span><span class="tg-here-dot" aria-hidden="true">{{ r.here ? '●' : '○' }}</span></span>
          </td>
          <td *ngFor="let c of shownCols" class="tg-num" [attr.data-grid-cell]="c.id">
            <ng-container *ngIf="r.cells[c.id] as cell">
              <span *ngIf="!cell.editable">{{ cell.text }}</span>
              <span *ngIf="cell.editable" class="tg-step live-stepper">
                <button type="button" (click)="adjust.emit({ row: r, slot: c.id, delta: -1 })" [attr.aria-label]="'grid.less' | t: { what: c.label, name: r.name }" data-grid-minus>−</button>
                <input #nv type="number" inputmode="numeric" [value]="cell.value" (change)="setValue.emit({ row: r, slot: c.id, value: nv.value, input: nv })" [attr.aria-label]="r.name + ' · ' + c.label" data-grid-value>
                <button type="button" (click)="adjust.emit({ row: r, slot: c.id, delta: 1 })" [attr.aria-label]="'grid.moreOf' | t: { what: c.label, name: r.name }" data-grid-plus>+</button>
                <span class="tg-max" *ngIf="cell.max !== null && cell.max !== undefined">/{{ cell.max }}</span>
              </span>
            </ng-container>
          </td>
          <td class="tg-conds">
            <span class="tg-chip" *ngFor="let f of onOf(r)"><app-state-icon [of]="f.id"></app-state-icon>{{ f.label }}</span>
            <span class="live-hint tg-none" *ngIf="!onOf(r).length && r.kind === 'pc'">{{ 'grid.noConditions' | t }}</span>
            <ng-container *ngIf="r.kind === 'npc' && r.conditions.length">
              <button mat-button type="button" class="tg-cond-btn" [matMenuTriggerFor]="condMenu" [attr.aria-label]="'grid.condsFor' | t: { name: r.name }" data-grid-conds>
                <mat-icon>{{ onOf(r).length ? 'edit' : 'add' }}</mat-icon><span *ngIf="!onOf(r).length">{{ 'grid.conditions' | t }}</span></button>
              <mat-menu #condMenu="matMenu">
                <button mat-menu-item type="button" *ngFor="let f of r.conditions" [disabled]="!f.writable" (click)="toggle.emit({ row: r, flag: f.id })" [attr.aria-pressed]="f.on" [attr.data-grid-flag]="f.id">
                  <mat-icon>{{ f.on ? 'check_box' : 'check_box_outline_blank' }}</mat-icon> <app-state-icon [of]="f.id"></app-state-icon>{{ f.label }}</button>
              </mat-menu>
            </ng-container>
          </td>
          <td class="tg-latest" [ngClass]="'live-state-' + (r.latestState || 'none')">
            <span *ngIf="r.kind === 'pc'">{{ r.latest }}</span>
            <span *ngIf="r.kind === 'npc' && r.state" class="npc-state" [class.bad]="r.stateBad" role="status">{{ r.state }}</span>
          </td>
          <td *ngIf="hasMoney" class="tg-money">{{ r.money }}</td>
        </tr>
      </tbody>
    </table>
  </div>
  </div>`,
  styles: [`
    .tg-wrap { position: relative; overflow-x: auto; border: 1px solid var(--live-line); border-radius: 12px; background: var(--paper-raised); }
    .tg { border-collapse: separate; border-spacing: 0; width: 100%; font-size: 14px; }
    .tg th, .tg td { padding: 6px 10px; text-align: left; border-bottom: 1px solid var(--live-line); white-space: nowrap; vertical-align: middle; }
    .tg thead th { font-size: 13px; font-weight: 600; color: var(--live-muted); background: var(--live-bg); }
    .tg tbody tr:last-child > * { border-bottom: 0; }
    .tg .tg-name { position: sticky; left: 0; z-index: 1; background: var(--paper-raised); font-weight: 600; }
    .tg thead .tg-name { background: var(--live-bg); }
    .tg-npc > * { background: var(--paper-sunk); }
    .tg .tg-npc .tg-name { background: var(--paper-sunk); }
    .tg-turn > * { background: var(--gold-wash) !important; }
    .tg-turn > :first-child { box-shadow: inset 4px 0 0 var(--live-accent); }
    .tg .tg-init { width: 64px; position: relative; padding-left: 22px; }
    .tg-init-in { width: 52px; font: inherit; padding: 4px 6px; border: 1px solid var(--live-line); border-radius: 6px; background: var(--paper-raised); color: var(--live-ink); }
    .tg-turn-mark { position: absolute; left: 0; top: 50%; transform: translateY(-50%); display: inline-flex; color: var(--live-accent); }
    .tg-turn-mark mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .tg-chip { display: inline-block; font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 10px; background: var(--warn-wash); color: var(--live-warn); margin: 1px 4px 1px 0; }
    .tg-chip-npc { background: var(--live-accent); color: var(--on-accent); letter-spacing: .04em; }
    .tg-step { display: inline-flex; align-items: center; }
    .tg-step button { width: 32px; min-height: 32px; font-size: 16px; color: var(--live-ink); }
    .tg-step input { width: 48px; text-align: center; font: inherit; color: var(--live-ink); background: var(--paper-raised); border: 1px solid var(--live-line); border-left: 0; border-right: 0; min-height: 32px; box-sizing: border-box; padding: 0 2px; }
    .tg-max { margin-left: 4px; color: var(--live-muted); }
    .tg-cond-btn { min-width: 0; padding: 0 8px; }
    .tg-latest { white-space: normal; min-width: 180px; max-width: 320px; }
    .tg-name-in { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
    .tg-name-text { margin-right: 4px; }
    .tg-acts-in { display: inline-flex; gap: 4px; }
    .tg-act { min-height: 32px; height: 32px; padding: 0 8px; font-size: 13px; }
    .tg-act mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .tg-mod { color: var(--live-muted); }
    .tg-menu-title { padding: 8px 16px 4px; font-weight: 700; border-bottom: 1px solid var(--live-line); }
    .tg-menu-group { padding: 8px 16px 2px; font-size: 12px; font-weight: 600; color: var(--live-muted); text-transform: uppercase; letter-spacing: .04em; }
    .tg-money { color: var(--live-muted); }
    .tg-empty { color: var(--live-muted); }
    .tg-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  `],
})
export class TableGridComponent {
  @Input() rows: GridRow[] = [];
  @Input() cols: GridCol[] = [];
  @Input() partyId = '';
  /** A combat is on: the initiative column, the turn marked. */
  @Input() combat = false;
  @Input() turn: string | null = null;
  @Output() adjust = new EventEmitter<{ row: GridRow; slot: string; delta: number }>();
  @Output() setValue = new EventEmitter<{ row: GridRow; slot: string; value: string; input: HTMLInputElement }>();
  @Output() toggle = new EventEmitter<{ row: GridRow; flag: string }>();
  @Output() roll = new EventEmitter<{ row: GridRow; slot: string }>();
  @Output() card = new EventEmitter<GridRow>();
  @Output() remove = new EventEmitter<GridRow>();
  @Output() initSet = new EventEmitter<{ key: string; value: string }>();
  /** "Open the sheet": the master view opens it beside the table (a drawer), not instead of it. */
  @Output() openSheet = new EventEmitter<GridRow>();

  /** A tablet's keyboard: the number being typed stays in view. */
  @HostListener('focusin', ['$event']) onFocus(ev: FocusEvent) {
    const el = ev.target as HTMLElement | null;
    if (!el || el.tagName !== 'INPUT' || !matchMedia('(pointer: coarse)').matches) return;
    setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
  }

  get hasNpcs(): boolean { return this.rows.some((r) => r.kind === 'npc'); }
  get hasMoney(): boolean { return this.rows.some((r) => !!r.money); }
  /** The columns shown: experience hides during a combat (nobody gives XP mid-fight). */
  get shownCols(): GridCol[] { return this.combat ? this.cols.filter((c) => !c.id.startsWith('experience')) : this.cols; }
  get span(): number { return 4 + this.shownCols.length + (this.combat ? 1 : 0) + (this.hasNpcs ? 1 : 0) + (this.hasMoney ? 1 : 0); }
  onOf(r: GridRow) { return r.conditions.filter((c) => c.on); }
  track = (_: number, r: GridRow) => r.key;
}
