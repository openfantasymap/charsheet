import { AfterViewInit, ChangeDetectorRef, Component, inject, OnDestroy, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { take } from 'rxjs';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { DiceTowerService } from '../dice-tower.service';
import {
  clampComplication, clampDice, clampDifficulty, critOnOf, critThreshold, cryptoD, judgeFaces, MAX_DICE, MAX_DIFFICULTY,
  MIN_COMPLICATION, minDiceOf, PickRule, plan2d20, preselect, Rating, reroll, ResolvedGroup, resolveGroups, Result2d20, words, Words,
} from '../roll-2d20';
import './roll-2d20-strings';

export interface Roll2d20Data {
  pick: PickRule;
  /** What the surplus is called (rules `extra`: "Momentum", "AP"). */
  extra?: Words;
  /** Reads a sheet path as the sheet has it now (stored or derived). */
  get: (path: string) => any;
  /** What was clicked: a rollable's field, a live slot's paths (they preselect a rating). */
  fields?: string[];
  /** A target the sheet already knows (a weapon's TN): no picking. */
  fixed?: { target: number; crit?: number; label?: string };
  /** A heading: the requested roll's name. */
  title?: string;
  difficulty?: number;
  dice?: number;
  complicationAt?: number;
  diceSet?: string;
  /** At a live table: the result is sent when rolled (no reroll, no second roll). */
  send?: boolean;
  /** Each roll and reroll, as it lands. */
  onRolled?: (r: Rolled2d20) => void;
}

export interface Rolled2d20 { result: Result2d20; a: { label: string; value: number }; b: { label: string; value: number }; line: string; fixed: boolean }

/** The last rating picked in each group, this visit (Control stays picked for the next Discipline). */
const LAST: Record<string, string> = {};
const DICE_TIMEOUT_MS = 9000;

/** Opens the 2d20 roll dialog. */
export function open2d20(dialog: MatDialog, data: Roll2d20Data): MatDialogRef<Roll2d20Dialog, Rolled2d20 | undefined> {
  return dialog.open(Roll2d20Dialog, {
    data, autoFocus: 'dialog', maxWidth: 'min(640px, calc(100vw - 16px))', width: '640px',
    panelClass: 'r2d-pane', backdropClass: 'r2d-backdrop', ariaLabelledBy: 'r2d-title',
  });
}

/**
 * The 2d20 roll: pick two ratings (their sum is the target number), say the difficulty, the dice
 * and the complication range, roll, read the result (each die coloured), reroll chosen dice when
 * the game allows it.
 */
import { StateIconComponent } from '../state-icons/state-icon.component';
@Component({
  selector: 'app-roll-2d20',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, TranslatePipe, StateIconComponent],
  encapsulation: ViewEncapsulation.None,
  template: `
<div class="r2d" [class.r2d-is-result]="phase === 'result'">
  <h2 mat-dialog-title id="r2d-title">{{ heading }}</h2>
  <mat-dialog-content>
    <ng-container *ngIf="phase !== 'result'">
      <p class="r2d-intro">{{ data.fixed ? ('r2d.introFixed' | t) : intro || ('r2d.intro' | t: { a: groups[0].label, b: groups[1].label }) }}</p>
      <ng-container *ngIf="!data.fixed">
        <fieldset class="r2d-group" *ngFor="let g of groups; let gi = index" [attr.data-r2d-group]="g.id">
          <legend>{{ g.label }} <small>{{ g.manual ? ('r2d.typeIt' | t) : ('r2d.pickOne' | t) }}</small></legend>
          <div class="r2d-opts" *ngIf="!g.manual">
            <label class="r2d-opt" *ngFor="let r of g.items" [class.r2d-on]="sel[g.id] === r.key" [class.r2d-off]="taken(g, r)">
              <input type="radio" [name]="'r2d-' + g.id" [value]="r.key" [ngModel]="sel[g.id]" (ngModelChange)="choose(g, $event)" [disabled]="taken(g, r)">
              <span class="r2d-opt-name" [attr.data-r2d-picked]="sel[g.id] === r.key ? '' : null">{{ r.label }}</span><span class="r2d-opt-val">{{ r.value }}</span>
            </label>
          </div>
          <label class="r2d-manual" *ngIf="g.manual">
            <span>{{ 'r2d.manualValue' | t: { what: g.label } }}</span>
            <input type="number" inputmode="numeric" min="0" max="30" [name]="'r2d-m-' + g.id" [(ngModel)]="manual[g.id]">
          </label>
        </fieldset>
      </ng-container>

      <div class="r2d-target" role="status">
        <span class="r2d-target-label">{{ 'r2d.target' | t }}</span>
        <ng-container *ngIf="ready; else missing">
          <strong class="r2d-target-n" data-r2d-target>{{ target }}</strong>
          <span class="r2d-target-sum" *ngIf="!data.fixed">{{ 'r2d.sum' | t: { a: picked(0)?.label + ' ' + picked(0)?.value, b: picked(1)?.label + ' ' + picked(1)?.value, n: target } }}</span>
          <span class="r2d-target-sum" *ngIf="data.fixed?.label">{{ data.fixed?.label }}</span>
        </ng-container>
        <ng-template #missing><span class="r2d-target-sum">{{ 'r2d.targetMissing' | t: { what: missingGroup } }}</span></ng-template>
      </div>

      <div class="r2d-crit" *ngIf="!data.fixed && critOn === 'focus-skill'">
        <label class="r2d-check"><input type="checkbox" name="r2d-focus" [(ngModel)]="focus" (ngModelChange)="focusTouched = true">
          <span>{{ focusLabel }}</span></label>
        <small>{{ !skillRating ? ('r2d.focusNone' | t) : focus ? ('r2d.focusHelp' | t: { n: critAt, what: skillRating.label }) : ('r2d.focusOff' | t: { n: skillCrit, what: skillRating.label }) }}</small>
        <small *ngIf="focuses.length">{{ 'r2d.yourFocuses' | t: { list: focuses.join(', ') } }}</small>
      </div>
      <p class="r2d-crit" *ngIf="(data.fixed || critOn === 'skill') && critAt > 1"><small>{{ skillRating ? ('r2d.critSkill' | t: { n: critAt, what: skillRating.label }) : ('r2d.critAt' | t: { n: critAt }) }}</small></p>

      <div class="r2d-knobs">
        <div class="r2d-knob">
          <span class="r2d-knob-label" id="r2d-diff-l">{{ 'r2d.difficulty' | t }}</span>
          <div class="r2d-step" role="group" aria-labelledby="r2d-diff-l">
            <button type="button" mat-stroked-button (click)="difficulty = clampDifficulty(difficulty - 1)" [disabled]="difficulty <= 0" [attr.aria-label]="'r2d.less' | t">−</button>
            <output data-r2d-difficulty>{{ difficulty }}</output>
            <button type="button" mat-stroked-button (click)="difficulty = clampDifficulty(difficulty + 1)" [disabled]="difficulty >= maxDifficulty" [attr.aria-label]="'r2d.more' | t">+</button>
          </div>
          <small>{{ 'r2d.difficultyHelp' | t }}</small>
        </div>
        <div class="r2d-knob">
          <span class="r2d-knob-label" id="r2d-dice-l">{{ 'r2d.dice' | t }}</span>
          <div class="r2d-step" role="group" aria-labelledby="r2d-dice-l">
            <button type="button" mat-stroked-button (click)="dice = clampDice(dice - 1, maxDice, minDice)" [disabled]="dice <= minDice" [attr.aria-label]="'r2d.less' | t">−</button>
            <output data-r2d-dice>{{ dice }}d20</output>
            <button type="button" mat-stroked-button (click)="dice = clampDice(dice + 1, maxDice, minDice)" [disabled]="dice >= maxDice" [attr.aria-label]="'r2d.more' | t">+</button>
          </div>
          <small>{{ pools ? ('r2d.diceFrom' | t: { pools: pools }) : ('r2d.diceHelp' | t) }}</small>
        </div>
        <label class="r2d-knob">
          <span class="r2d-knob-label">{{ 'r2d.complication' | t }}</span>
          <select name="r2d-comp" [(ngModel)]="complicationAt" data-r2d-comp>
            <option *ngFor="let c of compRanges" [ngValue]="c">{{ c === 20 ? ('r2d.compOnly20' | t) : ('r2d.compRange' | t: { n: c }) }}</option>
          </select>
          <small>{{ 'r2d.complicationHelp' | t }}</small>
        </label>
      </div>
    </ng-container>

    <section *ngIf="phase === 'result' && result" class="r2d-result" aria-live="polite">
      <p class="r2d-vs">{{ 'r2d.vs' | t: { n: result.faces.length, target: result.target } }}<span *ngIf="!data.fixed"> ({{ 'r2d.sum' | t: { a: picked(0)?.label, b: picked(1)?.label, n: result.target } }})</span>
        · {{ result.critAt > 1 ? (skillRating && !data.fixed ? ('r2d.critSkill' | t: { n: result.critAt, what: skillRating.label }) : ('r2d.critAt' | t: { n: result.critAt })) : ('r2d.focusNone' | t) }}</p>
      <ul class="r2d-dice">
        <li *ngFor="let d of result.dieOutcomes; let i = index">
          <button type="button" class="r2d-die" [ngClass]="'r2d-' + d.read" [class.r2d-comp]="d.complication" [class.r2d-chosen]="chosen.has(i)"
            [disabled]="!canReroll" [attr.aria-pressed]="canReroll ? chosen.has(i) : null" (click)="toggle(i)"
            [attr.aria-label]="'r2d.dieLabel' | t: { i: i + 1, face: d.face, what: dieWords(d) }">
            <span class="r2d-face">{{ d.face }}</span>
            <span class="r2d-score" aria-hidden="true">{{ d.successes ? '+' + d.successes : '–' }}{{ d.complication ? ' !' : '' }}</span>
          </button>
          <small *ngIf="result.rerolled.includes(i)">{{ 'r2d.rerolled' | t }}</small>
        </li>
      </ul>
      <p class="r2d-legend">{{ 'r2d.legend' | t }}</p>
      <div class="r2d-verdict" [class.r2d-pass]="result.passed" [class.r2d-fail]="!result.passed" data-r2d-verdict>
        <strong><app-state-icon [of]="result.passed ? 'success' : 'failure'"></app-state-icon>{{ result.passed ? ('r2d.passed' | t) : ('r2d.failed' | t) }}</strong>
        <span>{{ 'r2d.successesVs' | t: { n: result.successes, d: result.difficulty } }}<ng-container *ngIf="result.passed"> · {{ result.surplus ? ('r2d.surplus' | t: { n: result.surplus, extra: extraName }) : ('r2d.surplusNone' | t: { extra: extraName }) }}</ng-container>
          · <span [class.r2d-has-comp]="result.complications"><app-state-icon *ngIf="result.complications" of="complication"></app-state-icon>{{ result.complications ? ('r2d.complications' | t: { n: result.complications }) : ('r2d.noComplications' | t) }}</span></span>
      </div>
      <p class="r2d-legend" *ngIf="result.passed && result.surplus">{{ 'r2d.surplusHelp' | t: { extra: extraName } }}</p>
      <div class="r2d-reroll" *ngIf="canReroll">
        <small>{{ 'r2d.rerollHelp' | t: { what: rerollWhat } }}</small>
        <button type="button" mat-stroked-button (click)="rerollChosen()" [disabled]="!chosen.size" data-r2d-reroll>{{ 'r2d.reroll' | t }}</button>
      </div>
      <p class="r2d-sent" *ngIf="data.send" role="status">{{ 'r2d.sent' | t: { what: lineOf(result) } }}</p>
      <p class="r2d-sent" *ngIf="!data.send">{{ 'r2d.where' | t }}</p>
    </section>
  </mat-dialog-content>
  <mat-dialog-actions align="end">
    <ng-container *ngIf="phase !== 'result'">
      <button mat-button type="button" (click)="ref.close()">{{ 'r2d.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" (click)="go()" [disabled]="!ready || phase === 'rolling'" data-r2d-roll>
        {{ phase === 'rolling' ? ('r2d.rolling' | t) : ((data.send ? 'r2d.rollSend' : 'r2d.roll') | t: { n: dice, t: target }) }}</button>
    </ng-container>
    <ng-container *ngIf="phase === 'result'">
      <button mat-button type="button" *ngIf="!data.send" (click)="phase = 'setup'">{{ 'r2d.change' | t }}</button>
      <button mat-stroked-button type="button" *ngIf="!data.send" (click)="go()">{{ 'r2d.again' | t }}</button>
      <button mat-flat-button color="primary" type="button" (click)="ref.close(rolled)" data-r2d-close>{{ 'r2d.close' | t }}</button>
    </ng-container>
  </mat-dialog-actions>
</div>`,
  styles: [`
.r2d-rolling .r2d-pane, .r2d-rolling .r2d-backdrop { opacity: 0; pointer-events: none; }
.r2d-intro { margin: 0 0 10px; color: var(--ink-2); }
.r2d-group { border: 1px solid var(--line); border-radius: 8px; margin: 0 0 10px; padding: 6px 10px 10px; }
.r2d-group legend, .r2d-knob-label, .r2d-target-label { font-weight: 700; }
.r2d small { font-weight: 400; color: var(--ink-3); }
.r2d-opts { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 6px; }
.r2d-opt { display: flex; align-items: center; gap: 6px; min-height: 40px; padding: 4px 8px; border: 1px solid var(--line-strong); border-radius: 6px; cursor: pointer; background: var(--paper-raised); }
.r2d input { accent-color: var(--gold-ink); }
.r2d-opt-name { flex: 1; min-width: 0; hyphens: auto; }
.r2d-opt-val { font-weight: 700; font-variant-numeric: tabular-nums; }
.r2d-on { border: 2px solid var(--gold-deep); background: var(--gold-wash); }
.r2d-off { opacity: .45; cursor: default; }
.r2d-opt:focus-within { outline: 2px solid var(--focus); }
.r2d-manual { display: flex; align-items: center; gap: 8px; }
.r2d-manual input { width: 5em; min-height: 36px; }
.r2d-target, .r2d-verdict { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 8px 10px; border-radius: 8px; margin: 0 0 10px; }
.r2d-target { background: var(--paper-sunk); }
.r2d-target-n { font-size: 28px; line-height: 1; }
.r2d-target-sum { color: var(--ink-2); }
.r2d-crit { display: flex; flex-direction: column; gap: 2px; margin: 0 0 10px; }
.r2d-check { display: flex; align-items: center; gap: 8px; min-height: 36px; font-weight: 600; }
.r2d-check input { width: 18px; height: 18px; }
.r2d-knobs { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
.r2d-knob { display: flex; flex-direction: column; gap: 4px; }
.r2d-step { display: flex; align-items: center; gap: 6px; }
.r2d-step button { min-width: 44px; padding: 0; }
.r2d-step output { min-width: 3em; text-align: center; font-size: 18px; font-weight: 700; }
.r2d-knob select { min-height: 40px; }
.r2d-vs, .r2d-sent { margin: 0 0 8px; color: var(--ink-2); }
.r2d-dice { display: flex; flex-wrap: wrap; gap: 10px; list-style: none; margin: 0; padding: 0; }
.r2d-dice li { text-align: center; }
.r2d-die { width: 64px; height: 64px; border-radius: 10px; border: 2px solid var(--line-strong); background: var(--paper-sunk); color: var(--ink); display: flex; flex-direction: column; align-items: center; justify-content: center; font: inherit; cursor: pointer; }
.r2d-die:disabled { cursor: default; }
.r2d-face { font-size: 24px; font-weight: 700; line-height: 1; }
.r2d-score { font-size: 12px; }
.r2d-critical { background: var(--gold-wash); border-color: var(--gold-deep); }
.r2d-success { background: var(--ok-wash); border-color: var(--ok); }
.r2d-miss { color: var(--ink-3); }
.r2d-comp { box-shadow: inset 0 0 0 3px var(--stamp); }
.r2d-comp .r2d-score { color: var(--stamp); font-weight: 700; }
.r2d-chosen { outline: 3px dashed var(--focus); }
.r2d-legend { margin: 6px 0 10px; font-size: 13px; color: var(--ink-3); }
.r2d-verdict { border: 1px solid var(--line); }
.r2d-verdict strong { font-size: 22px; }
.r2d-pass strong { color: var(--ok); } .r2d-fail strong { color: var(--stamp); }
.r2d-pass { background: var(--ok-wash); }
.r2d-fail { background: var(--stamp-wash); }
.r2d-has-comp { color: var(--stamp); font-weight: 700; }
.r2d-reroll { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
`],
})
export class Roll2d20Dialog implements AfterViewInit, OnDestroy {
  readonly data = inject<Roll2d20Data>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<Roll2d20Dialog>);
  private dt = inject(DiceTowerService);
  private cd = inject(ChangeDetectorRef);

  readonly clampDice = clampDice;
  readonly clampDifficulty = clampDifficulty;
  /** 2, or 1 for a rule that allows a single die (a ship assisting). */
  readonly minDice = minDiceOf(this.data.pick);
  readonly maxDifficulty = MAX_DIFFICULTY;
  readonly maxDice = clampDice(this.data.pick?.maxDice ?? MAX_DICE, MAX_DICE, this.minDice);
  /** The rule's own first line (a ship's roll), in the page's language. */
  readonly intro = words(this.data.pick?.intro);
  readonly compRanges = Array.from({ length: 20 - MIN_COMPLICATION + 1 }, (_, i) => 20 - i);
  readonly critOn = critOnOf(this.data.pick);
  readonly groups: ResolvedGroup[] = this.data.fixed ? [] : resolveGroups(this.data.pick, this.data.get);

  sel: Record<string, string> = preselect(this.groups, this.data.fields || [], LAST);
  manual: Record<string, number | null> = {};
  focus = false;
  focusTouched = false;
  difficulty = clampDifficulty(this.data.difficulty ?? this.data.pick?.difficulty ?? 1);
  dice = clampDice(this.data.dice ?? this.data.pick?.dice ?? this.minDice, this.maxDice, this.minDice);
  complicationAt = clampComplication(this.data.complicationAt ?? (typeof this.data.pick?.complicationAt === 'number' ? this.data.pick.complicationAt : 20));
  phase: 'setup' | 'rolling' | 'result' = 'setup';
  result?: Result2d20;
  rolled?: Rolled2d20;
  chosen = new Set<number>();
  readonly focuses: string[] = this.focusList();

  constructor() {
    this.focus = !!this.skillRating?.tag;
  }

  ngAfterViewInit() {
    // the clicked rating in view (a phone shows the first group only)
    setTimeout(() => { const all = document.querySelectorAll('.r2d [data-r2d-picked]'); all[all.length - 1]?.scrollIntoView({ block: 'nearest' }); }, 50);
  }

  ngOnDestroy() {
    document.body.classList.remove('r2d-rolling');
  }

  get focusLabel(): string {
    return words(this.data.pick?.focus?.label) || t('r2d.focus');
  }

  /** "2d20 roll: Control + Science", "2d20 roll: 10mm pistol". */
  get heading(): string {
    if (this.data.title) return this.data.title;
    const what = this.data.fixed ? this.data.fixed.label : this.ready && this.groups.every((g) => !g.manual) ? `${this.picked(0)!.label} + ${this.picked(1)!.label}` : '';
    const own = words(this.data.pick?.name);
    if (own) return what ? `${own}: ${what}` : own;
    return what ? t('r2d.titleOf', { what }) : t('r2d.title');
  }

  /** The threshold a Focus would give (the skill's rating). */
  get skillCrit(): number {
    return critThreshold(this.critOn, this.skillRating, true);
  }

  get extraName(): string {
    return words(this.data.extra) || t('r2d.surplusWord');
  }

  get pools(): string {
    return (this.data.pick?.pools || []).map((p) => words(p)).filter(Boolean).join(', ');
  }

  get canReroll(): boolean {
    return !!this.data.pick?.reroll && !this.data.send && this.phase === 'result';
  }

  get rerollWhat(): string {
    const r = this.data.pick?.reroll;
    return (typeof r === 'object' && words(r.label)) || t('r2d.rerollTalent');
  }

  /** The rating picked (or typed) in the group at `i`. */
  picked(i: number): { label: string; value: number; crit?: number; tag?: boolean } | undefined {
    const g = this.groups[i];
    if (!g) return undefined;
    if (g.manual) {
      const v = this.manual[g.id];
      return v === null || v === undefined || (v as any) === '' || !Number.isFinite(Number(v)) ? undefined : { label: g.label, value: Math.max(0, Math.trunc(Number(v))) };
    }
    return g.items.find((r) => r.key === this.sel[g.id]);
  }

  get skillRating() {
    const i = this.groups.findIndex((g) => g.skill);
    return i >= 0 ? this.picked(i) : undefined;
  }

  get ready(): boolean {
    return !!this.data.fixed || (this.groups.length === 2 && !!this.picked(0) && !!this.picked(1));
  }

  get missingGroup(): string {
    return this.groups.filter((_, i) => !this.picked(i)).map((g) => g.label).join(', ');
  }

  get target(): number {
    if (this.data.fixed) return Math.max(0, Math.trunc(this.data.fixed.target) || 0);
    return (this.picked(0)?.value ?? 0) + (this.picked(1)?.value ?? 0);
  }

  get critAt(): number {
    if (this.data.fixed) return Math.max(1, Math.trunc(this.data.fixed.crit ?? 1) || 1);
    return critThreshold(this.critOn, this.skillRating, this.focus);
  }

  /** Two groups listing the same ratings (an essential sheet's stats): one can't be both. */
  taken(g: ResolvedGroup, r: Rating): boolean {
    const other = this.groups.find((x) => x !== g);
    if (!other) return false;
    const o = other.items.find((x) => x.key === this.sel[other.id]);
    return !!o && !!o.at && o.at === r.at;
  }

  choose(g: ResolvedGroup, key: string) {
    this.sel = { ...this.sel, [g.id]: key };
    // the Focus box follows the skill's Tag until the player ticks it themselves
    if (g.skill && !this.focusTouched) this.focus = !!g.items.find((r) => r.key === key)?.tag;
  }

  toggle(i: number) {
    if (!this.canReroll) return;
    const next = new Set(this.chosen);
    if (next.has(i)) next.delete(i); else next.add(i);
    this.chosen = next;
  }

  dieWords(d: { read: string; complication: boolean }): string {
    return t(`r2d.die.${d.read}`) + (d.complication ? `, ${t('r2d.die.complication')}` : '');
  }

  /** The roll in one line, for the table's log. */
  lineOf(r: Result2d20): string {
    const a = this.data.fixed ? { label: this.data.fixed.label || t('r2d.target'), value: r.target } : this.picked(0)!;
    const b = this.data.fixed ? undefined : this.picked(1)!;
    const faces = r.dieOutcomes.map((d) => `${d.face}${d.read === 'critical' ? '✦' : d.read === 'success' ? '✓' : ''}${d.complication ? '⚠' : ''}`).join(' ');
    const head = b ? t('r2d.sum', { a: `${a.label} ${a.value}`, b: `${b.label} ${b.value}`, n: r.target }) : `${a.label}: ${r.target}`;
    return `${head} · ${r.faces.length}d20: ${faces} · ${t('r2d.successes', { n: r.successes })}, ${t('r2d.need', { d: r.difficulty })}: `
      + `${r.passed ? t('r2d.passed') : t('r2d.failed')}${r.passed && r.surplus ? `, ${t('r2d.surplus', { n: r.surplus, extra: this.extraName })}` : ''}`
      + `${r.complications ? ` · ${t('r2d.complications', { n: r.complications })}` : ''}`;
  }

  async go() {
    if (!this.ready || this.phase === 'rolling') return;
    for (const g of this.groups) if (!g.manual && this.sel[g.id]) LAST[g.id] = this.sel[g.id];
    const plan = plan2d20(this.target, 0, { critAt: this.critAt, dice: this.dice, complicationAt: this.complicationAt, difficulty: this.difficulty, maxDice: this.maxDice, minDice: this.minDice });
    this.phase = 'rolling';
    this.chosen = new Set();
    const faces = await this.faces(plan.dice);
    this.land(judgeFaces(plan, faces));
  }

  async rerollChosen() {
    if (!this.result || !this.chosen.size) return;
    const idx = [...this.chosen].sort((a, b) => a - b);
    const prev = this.result;
    this.phase = 'rolling';
    const fresh = await this.faces(idx.length);
    let k = 0;
    this.chosen = new Set();
    this.land(reroll(prev, idx, () => fresh[k++]));
  }

  private land(r: Result2d20) {
    this.result = r;
    this.phase = 'result';
    const a = this.data.fixed ? { label: this.data.fixed.label || t('r2d.target'), value: r.target } : { label: this.picked(0)!.label, value: this.picked(0)!.value };
    const b = this.data.fixed ? { label: '', value: 0 } : { label: this.picked(1)!.label, value: this.picked(1)!.value };
    this.rolled = { result: r, a, b, line: this.lineOf(r), fixed: !!this.data.fixed };
    this.cd.markForCheck();
    try { this.data.onRolled?.(this.rolled); } catch (e) { console.error('2d20 roll handler', e); }
  }

  /** `n` d20 from the dice box (the same 3D dice as every roll), or WebCrypto when it can't roll. */
  private async faces(n: number): Promise<number[]> {
    document.body.classList.add('r2d-rolling');
    let got: any;
    const sub = this.dt.result.pipe(take(1)).subscribe((r) => (got = r));
    try {
      this.dt.initialize();
      await Promise.race([this.dt.roll(`${n}d20`, this.data.diceSet || 'default'), new Promise((res) => setTimeout(res, DICE_TIMEOUT_MS))]);
    } catch { /* WebCrypto below */ } finally {
      sub.unsubscribe();
      document.body.classList.remove('r2d-rolling');
    }
    const f = (got?.rolls || []).map((x: any) => Number(x.value)).filter((v: number) => Number.isInteger(v) && v >= 1 && v <= 20);
    if (f.length === n) return f;
    this.dt.close();
    return Array.from({ length: n }, () => cryptoD(20));
  }

  private focusList(): string[] {
    const list = this.data.pick?.focus?.list;
    if (!list || this.data.fixed) return [];
    const v = this.data.get(list);
    return (Array.isArray(v) ? v : []).map((x: any) => String(typeof x === 'string' ? x : x?.name ?? '').trim()).filter(Boolean).slice(0, 24);
  }
}
