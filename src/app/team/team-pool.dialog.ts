import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { lang, t } from '../i18n/i18n';
import { cryptoD, words } from '../roll-2d20';
import { RollRule } from '../roll-eval';
import { clampPool, diceThrown, judgePool, MAX_POOL, PoolOption, poolOptions } from './team-pool';
import './team-strings';

export interface TeamPoolData {
  title: string;
  rule: RollRule;
  sheet: any;
  /** The post the player's character holds on the sheet (preselected). */
  mine?: string;
  onRolled: (r: ReturnType<typeof judgePool>) => void;
}

export function openTeamPool(dialog: MatDialog, data: TeamPoolData): MatDialogRef<TeamPoolDialog> {
  return dialog.open(TeamPoolDialog, { data, autoFocus: 'dialog', maxWidth: 'min(520px, calc(100vw - 16px))', width: '520px', ariaLabelledBy: 'tp-title' });
}

/**
 * A team sheet's dice-pool roll asked by the master (a Coriolis ship's post, a crew's tier): pick
 * what to roll with, add or take dice, roll six-sided dice; the result goes to the table at once.
 */
@Component({
  selector: 'app-team-pool',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, TranslatePipe],
  template: `
  <h2 mat-dialog-title id="tp-title">{{ data.title }}</h2>
  <mat-dialog-content>
    <ng-container *ngIf="!faces">
      <p class="tp-intro" *ngIf="intro">{{ intro }}</p>
      <p *ngIf="!options.length">{{ 'team.pool.none' | t }}</p>
      <fieldset class="tp-pick" *ngIf="options.length">
        <legend>{{ 'team.pool.pick' | t }}</legend>
        <label class="tp-opt" *ngFor="let o of options" [class.on]="o.key === picked" [attr.data-tp-option]="o.key">
          <input type="radio" name="tp-pick" [value]="o.key" [checked]="o.key === picked" (change)="pick(o)">
          <span class="tp-opt-name">{{ o.label }}<small *ngIf="o.key === data.mine"> · {{ 'team.pool.yours' | t }}</small></span>
          <small class="tp-opt-parts" *ngIf="o.parts">{{ o.parts }} =</small><b class="tp-opt-n">{{ o.dice }}</b>
        </label>
      </fieldset>
      <div class="tp-dice" *ngIf="options.length">
        <span id="tp-dice-l">{{ 'team.pool.dice' | t }}</span>
        <button mat-stroked-button type="button" (click)="setDice(dice - 1)" [disabled]="dice <= 0" [attr.aria-label]="'team.pool.less' | t">−</button>
        <b class="tp-n" aria-live="polite" aria-labelledby="tp-dice-l" data-tp-dice>{{ dice }}</b>
        <button mat-stroked-button type="button" (click)="setDice(dice + 1)" [disabled]="dice >= max" [attr.aria-label]="'team.pool.more' | t">+</button>
      </div>
      <p class="tp-hint" *ngIf="options.length">{{ 'team.pool.diceHelp' | t }}<ng-container *ngIf="dice === 0 && data.rule.mode === 'highest'"> {{ 'team.pool.zero' | t }}</ng-container></p>
    </ng-container>
    <div *ngIf="faces" class="tp-result" role="status" data-tp-result>
      <div class="tp-faces"><span class="tp-face" *ngFor="let f of faces; let i = index" [class.hit]="hit(f, i)">{{ f }}</span></div>
      <p class="tp-what" data-tp-what>{{ pickedLabel }} · {{ 'team.pool.thrown' | t: { n: faces.length } }}</p>
      <p class="tp-read">{{ read }}</p>
      <p class="tp-hint">{{ 'team.pool.sent' | t }}</p>
    </div>
  </mat-dialog-content>
  <mat-dialog-actions align="end">
    <ng-container *ngIf="!faces">
      <button mat-button type="button" mat-dialog-close>{{ 'team.pool.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" (click)="roll()" [disabled]="!options.length" data-tp-roll>{{ 'team.pool.roll' | t: { n: thrown } }}</button>
    </ng-container>
    <button *ngIf="faces" mat-flat-button color="primary" type="button" mat-dialog-close>{{ 'team.pool.close' | t }}</button>
  </mat-dialog-actions>`,
  styles: [`
    .tp-intro, .tp-hint { color: var(--ink-3, #666); font-size: 14px; }
    .tp-pick { margin: 8px 0; padding: 0; border: 0; display: grid; gap: 6px; }
    .tp-pick legend { font-weight: 700; margin-bottom: 4px; }
    .tp-opt { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 4px 10px; border: 1px solid var(--line-strong, #bbb); border-radius: 8px; cursor: pointer; }
    .tp-opt.on { border-color: var(--gold-ink, #8a6a12); box-shadow: inset 0 0 0 1px var(--gold-ink, #8a6a12); }
    .tp-opt-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .tp-opt-parts { color: var(--ink-3, #666); white-space: nowrap; }
    .tp-opt-n { font-size: 18px; min-width: 2ch; text-align: right; }
    .tp-dice { display: flex; align-items: center; gap: 10px; margin-top: 12px; font-weight: 700; }
    .tp-dice button { min-width: 44px; min-height: 44px; font-size: 20px; }
    .tp-n { font-size: 26px; min-width: 2ch; text-align: center; }
    .tp-faces { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
    .tp-face { display: grid; place-items: center; width: 40px; height: 40px; border: 2px solid var(--line-strong, #bbb); border-radius: 8px; font: 800 20px/1 system-ui, sans-serif; }
    .tp-face.hit { border-color: var(--gold-ink, #8a6a12); background: var(--gold-ink, #8a6a12); color: var(--paper, #fff); }
    .tp-what { margin: 0; color: var(--ink-3, #666); }
    .tp-read { font-size: 18px; font-weight: 700; }
  `],
})
export class TeamPoolDialog {
  data: TeamPoolData = inject(MAT_DIALOG_DATA);
  readonly max = MAX_POOL;
  options: PoolOption[] = poolOptions(this.data.rule as any, this.data.sheet, lang());
  picked = (this.options.find((o) => o.key === this.data.mine) || this.options[0])?.key || '';
  dice = this.options.find((o) => o.key === this.picked)?.dice ?? 0;
  faces: number[] | null = null;
  read = '';
  private judged?: ReturnType<typeof judgePool>;

  get intro(): string { return words(this.data.rule?.['intro'], lang()); }
  get thrown(): number { return diceThrown(this.data.rule, this.dice); }
  get pickedLabel(): string { return this.options.find((o) => o.key === this.picked)?.label || ''; }

  pick(o: PoolOption) { this.picked = o.key; this.dice = o.dice; }
  setDice(n: number) { this.dice = clampPool(n); }

  /** A die that counts: a success (pool), the one that decides (highest). */
  hit(f: number, i: number): boolean {
    if (this.data.rule.mode !== 'highest') return f >= (this.data.rule.threshold ?? 6);
    return !!this.judged && f === this.judged.value && this.faces!.indexOf(f) === i;
  }

  roll() {
    if (this.faces) return;
    const faces = Array.from({ length: this.thrown }, () => cryptoD(6));
    const r = judgePool(this.data.rule, faces, this.dice);
    this.judged = r;
    this.faces = faces;
    const outcome = t(`team.pool.outcome.${r.outcome}`);
    this.read = this.data.rule.mode === 'highest'
      ? `${t('team.pool.highest', { n: r.value })}: ${outcome}`
      : `${t('team.pool.successes', { n: r.value })}${r.critical ? ` · ${outcome}` : ''}`;
    this.data.onRolled(r);
  }
}
