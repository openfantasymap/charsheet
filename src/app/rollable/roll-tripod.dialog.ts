import { ChangeDetectorRef, Component, inject, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { DiceTowerService } from '../dice-tower.service';
import {
  condense, countSuccesses, cryptoDie, DIFFICULTIES, diceOf, GOAL_DICE, judgeTripod, MAX_POOL, nudgeDie, poolSize,
  successesOf, TripodResult,
} from '../roll-tripod';
import './roll-tripod-strings';

/** An Attribute the Challenge may use, with its dice. */
export interface TripodAttr { key: string; label: string; dice: number }
/** A Trait the Challenge may use: its name, dice and the Attribute it belongs to. */
export interface TripodTrait { label: string; dice: number; attribute?: string }

export interface RollTripodData {
  attributes: TripodAttr[];
  traits?: TripodTrait[];
  /** Preselected: an Attribute's key, a Trait's index in `traits`. */
  attribute?: string;
  trait?: number;
  /** The opposition's dice, when the Guide set them (a live table's request: its DC). */
  opposition?: number;
  /** The roll answers a request (the live table): one roll only, no "new Challenge". */
  send?: boolean;
  /** A title of the Challenge (the master's request), in place of Attribute + Trait. */
  title?: string;
  /** Where the sheet keeps its Nudges (spent after the roll). */
  nudgesAt?: string;
  get: (path: string) => any;
  set?: (path: string, value: any) => boolean;
  diceSet?: string;
  onRolled?: (r: RolledTripod) => void;
}

export interface RolledTripod { result: TripodResult; faces: number[]; oppFaces: number[]; line: string; notation: string; auto: number }

const DICE_TIMEOUT_MS = 9000;
const ROLL_CAP = 12;

export function openTripod(dialog: MatDialog, data: RollTripodData): MatDialogRef<RollTripodDialog, RolledTripod | undefined> {
  return dialog.open(RollTripodDialog, {
    data, autoFocus: 'dialog', maxWidth: 'min(600px, calc(100vw - 16px))', width: '600px', ariaLabelledBy: 'trp-title',
  });
}

/**
 * TRIPOD (Gran Meccanismo): a Challenge. Pick the Attribute and a Trait, add what helps (equipment, a
 * Goal, a Scene Trait, a helper, a weakness, the Guide's bonus, Scale), pick the opposition (a
 * Difficulty, an opponent's pool, or the successes the Guide rolled); roll; spend Nudges on the dice;
 * read the Margin of Victory and the Damage Trait in words.
 */
@Component({
  selector: 'app-roll-tripod',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  template: `
<div class="trp">
  <h2 mat-dialog-title id="trp-title">{{ 'trp.titleOf' | t: { what: title } }}</h2>
  <mat-dialog-content>
    <ng-container *ngIf="phase !== 'result'">
      <p class="trp-intro">{{ 'trp.intro' | t }}</p>
      <div class="trp-pick">
        <label class="trp-field"><span>{{ 'trp.attribute' | t }}</span>
          <select name="trp-attr" [(ngModel)]="attribute" (ngModelChange)="traitIdx = firstTraitOf($event)" data-trp-attr>
            <option *ngFor="let a of data.attributes" [ngValue]="a.key">{{ a.label }} ({{ a.dice }}d)</option>
          </select></label>
        <label class="trp-field" *ngIf="traits.length"><span>{{ 'trp.trait' | t }}</span>
          <select name="trp-trait" [(ngModel)]="traitIdx" data-trp-trait>
            <option [ngValue]="-1">{{ 'trp.trait.none' | t }}</option>
            <option *ngFor="let tr of traits; let i = index" [ngValue]="i">{{ tr.label }} ({{ tr.dice }}d)</option>
          </select></label>
        <label class="trp-field" *ngIf="!traits.length"><span>{{ 'trp.traitDice' | t }}</span>
          <input type="number" name="trp-tdice" min="0" max="12" [(ngModel)]="traitDice" inputmode="numeric" data-trp-tdice></label>
        <label class="trp-field"><span>{{ 'trp.goal' | t }}</span>
          <select name="trp-goal" [(ngModel)]="goal" data-trp-goal>
            <option [ngValue]="'none'">{{ 'trp.goal.none' | t }}</option>
            <option [ngValue]="'short'">{{ 'trp.goal.short' | t }}</option>
            <option [ngValue]="'mid'">{{ 'trp.goal.mid' | t }}</option>
            <option [ngValue]="'long'">{{ 'trp.goal.long' | t }}</option>
          </select></label>
        <label class="trp-field"><span>{{ 'trp.opposition' | t }}</span>
          <select name="trp-opp" [(ngModel)]="opp" data-trp-opp>
            <option [ngValue]="'none'">{{ 'trp.opp.none' | t }}</option>
            <option *ngFor="let d of difficulties" [ngValue]="d.key">{{ ('trp.opp.' + d.key) | t }}</option>
            <option [ngValue]="'pool'">{{ 'trp.opp.pool' | t }}</option>
            <option [ngValue]="'told'">{{ 'trp.opp.told' | t }}</option>
          </select></label>
        <label class="trp-field" *ngIf="opp === 'pool'"><span>{{ 'trp.oppDice' | t }}</span>
          <input type="number" name="trp-odice" min="1" [attr.max]="maxPool" [(ngModel)]="oppDice" inputmode="numeric" data-trp-odice></label>
        <label class="trp-field" *ngIf="opp === 'told'"><span>{{ 'trp.oppTold' | t }}</span>
          <input type="number" name="trp-otold" min="0" max="60" [(ngModel)]="oppTold" inputmode="numeric" data-trp-otold></label>
      </div>

      <div class="trp-knobs">
        <div class="trp-knob" *ngFor="let k of knobs">
          <span class="trp-knob-label" [id]="'trp-' + k.key + '-l'">{{ k.label | t }}</span>
          <div class="trp-step" role="group" [attr.aria-labelledby]="'trp-' + k.key + '-l'">
            <button type="button" mat-stroked-button (click)="bump(k.key, -1)" [disabled]="self[k.key] <= k.min" [attr.aria-label]="'trp.less' | t">−</button>
            <output [attr.data-trp-knob]="k.key">{{ k.key === 'scale' && self[k.key] > 0 ? '+' + self[k.key] : self[k.key] }}</output>
            <button type="button" mat-stroked-button (click)="bump(k.key, 1)" [disabled]="self[k.key] >= k.max" [attr.aria-label]="'trp.more' | t">+</button>
          </div>
          <small>{{ k.help | t }}</small>
        </div>
      </div>
      <label class="trp-check" *ngIf="pool > 12"><input type="checkbox" name="trp-cond" [(ngModel)]="condensed" data-trp-cond><span>{{ 'trp.condense' | t }}</span></label>
      <p class="trp-plan" role="status" data-trp-plan>
        <strong>{{ 'trp.plan' | t: { dice: plan.rolled } }}</strong>
        <span *ngIf="plan.auto > 0">{{ 'trp.planAuto' | t: { n: plan.auto } }}</span>
        <span *ngIf="oppWords">{{ 'trp.planVs' | t: { what: oppWords } }}</span>
      </p>
    </ng-container>

    <section *ngIf="phase === 'result' && result" class="trp-result" aria-live="polite">
      <p class="trp-verdict" [class.trp-pass]="now.winner === 'player'" [class.trp-fail]="now.winner === 'opposition'" role="status" data-trp-outcome>
        <strong>{{ headline }}</strong>
        <span>{{ now.opposition !== undefined ? ('trp.vs' | t: { mine: now.successes, theirs: now.opposition }) : ('trp.successes' | t: { n: now.successes }) }}</span>
        <span class="trp-why" *ngIf="now.level">{{ consequence }}</span>
        <small class="trp-why" *ngIf="now.damage && now.level !== 'complete'">{{ 'trp.damageNote' | t }}</small>
      </p>
      <h3 class="trp-h">{{ 'trp.mine' | t }} · {{ 'trp.successes' | t: { n: mineNow } }}</h3>
      <ul class="trp-dice">
        <li *ngFor="let f of faces; let i = index">
          <button type="button" class="trp-die" [class.trp-one]="f === 4 || f === 5" [class.trp-two]="f === 6"
            [disabled]="f >= 6 || nudgesLeft < 1 || !data.set || !data.nudgesAt" (click)="nudge(i)"
            [attr.aria-label]="'trp.die' | t: { i: i + 1, face: f, n: succ(f) }" [attr.data-trp-die]="i">{{ f }}<span class="trp-marks" aria-hidden="true">{{ marks(f) }}</span></button>
        </li>
      </ul>
      <p class="trp-legend">{{ 'trp.legend' | t }}</p>
      <p class="trp-nudges" *ngIf="data.nudgesAt" data-trp-nudges>
        <strong>{{ nudgesLeft > 0 ? ('trp.nudges' | t: { n: nudgesLeft }) : ('trp.noNudges' | t) }}</strong>
        <span *ngIf="nudged">{{ 'trp.nudged' | t: { n: nudged } }}</span>
        <button type="button" mat-stroked-button *ngIf="undo.length" (click)="unnudge()" data-trp-undo>{{ 'trp.undo' | t }}</button>
        <small>{{ 'trp.nudgeHelp' | t }}</small>
      </p>
      <ng-container *ngIf="oppFaces.length">
        <h3 class="trp-h">{{ 'trp.theirs' | t }} · {{ 'trp.successes' | t: { n: oppNow } }}</h3>
        <ul class="trp-dice trp-theirs">
          <li *ngFor="let f of oppFaces; let i = index"><span class="trp-die" [class.trp-one]="f === 4 || f === 5" [class.trp-two]="f === 6"
            [attr.aria-label]="'trp.die' | t: { i: i + 1, face: f, n: succ(f) }">{{ f }}<span class="trp-marks" aria-hidden="true">{{ marks(f) }}</span></span></li>
        </ul>
      </ng-container>

    </section>
  </mat-dialog-content>
  <mat-dialog-actions align="end">
    <ng-container *ngIf="phase !== 'result'">
      <button type="button" mat-button mat-dialog-close [disabled]="phase === 'rolling'">{{ 'trp.cancel' | t }}</button>
      <button type="button" mat-flat-button color="primary" (click)="go()" [disabled]="phase === 'rolling' || plan.rolled < 1" data-trp-roll>{{ phase === 'rolling' ? ('trp.rolling' | t) : ('trp.plan' | t: { dice: plan.rolled }) }}</button>
    </ng-container>
    <ng-container *ngIf="phase === 'result'">
      <span class="trp-score" aria-hidden="true" data-trp-score>{{ score }}</span>
      <button type="button" mat-button *ngIf="!data.send" (click)="again()" data-trp-again>{{ 'trp.again' | t }}</button>
      <button type="button" mat-flat-button color="primary" (click)="done()" data-trp-done>{{ 'trp.close' | t }}</button>
    </ng-container>
  </mat-dialog-actions>
</div>`,
  styles: [`
.trp-intro { margin: 0 0 10px; color: var(--ink-2); }
.trp small { font-weight: 400; color: var(--ink-3); }
.trp-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; margin-bottom: 8px; }
.trp-field { display: flex; flex-direction: column; gap: 4px; font-weight: 700; }
.trp-field select, .trp-field input { min-height: 40px; font: inherit; font-weight: 400; }
.trp-check { display: flex; align-items: center; gap: 8px; min-height: 40px; font-weight: 600; }
.trp-check input { width: 18px; height: 18px; }
.trp-knobs { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; margin: 10px 0; }
.trp-knob { display: flex; flex-direction: column; gap: 4px; }
.trp-knob-label { font-weight: 700; }
.trp-step { display: flex; align-items: center; gap: 6px; }
.trp-step button { min-width: 44px; min-height: 40px; padding: 0; }
.trp-step output { min-width: 3em; text-align: center; font-size: 17px; font-weight: 700; }
.trp-plan, .trp-verdict, .trp-nudges { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 8px 10px; border-radius: 8px; margin: 0 0 10px; background: var(--paper-sunk); }
.trp-plan strong { font-size: 20px; }
.trp-h { margin: 6px 0; font-size: 15px; }
.trp-dice { display: flex; flex-wrap: wrap; gap: 8px; list-style: none; margin: 0 0 10px; padding: 0; }
.trp-die { position: relative; width: 48px; height: 48px; border-radius: 10px; border: 2px dashed var(--line-strong); background: transparent; color: var(--ink-3); display: flex; align-items: center; justify-content: center; font: 700 21px/1 inherit; padding: 0; }
button.trp-die:not(:disabled) { cursor: pointer; }
button.trp-die:not(:disabled):hover, button.trp-die:focus-visible { outline: 2px solid var(--gold-deep); outline-offset: 2px; }
.trp-one { border-style: solid; color: var(--ink); background: var(--paper-sunk); }
.trp-two { border-style: solid; border-color: var(--gold-deep); color: var(--ink); background: var(--gold-wash); }
.trp-marks { position: absolute; top: -8px; right: -8px; min-width: 20px; padding: 1px 4px; border-radius: 10px; background: var(--gold-deep); color: var(--paper, #fff); font: 700 11px/16px inherit; text-align: center; }
.trp-marks:empty { display: none; }
.trp-die:not(.trp-one):not(.trp-two) { opacity: .7; }
.trp-score { margin-right: auto; font-weight: 700; }
.trp-theirs .trp-die { width: 38px; height: 38px; font-size: 16px; }
.trp-legend { margin: 0 0 10px; font-size: 13px; color: var(--ink-3); }
.trp-verdict { border: 1px solid var(--line); }
.trp-verdict strong { font-size: 22px; }
.trp-why { flex-basis: 100%; color: var(--ink-2); }
.trp-pass { background: var(--ok-wash); } .trp-pass strong { color: var(--ok); }
.trp-fail { background: var(--stamp-wash); } .trp-fail strong { color: var(--stamp); }
`],
})
export class RollTripodDialog {
  readonly data = inject<RollTripodData>(MAT_DIALOG_DATA);
  private ref = inject<MatDialogRef<RollTripodDialog, RolledTripod | undefined>>(MatDialogRef);
  private dt = inject(DiceTowerService);
  private cd = inject(ChangeDetectorRef);
  readonly difficulties = DIFFICULTIES;
  readonly maxPool = MAX_POOL;
  readonly knobs = [
    { key: 'equipment', label: 'trp.equipment', help: 'trp.equipmentHelp', min: 0, max: 6 },
    { key: 'scene', label: 'trp.scene', help: 'trp.sceneHelp', min: 0, max: 5 },
    { key: 'helper', label: 'trp.helper', help: 'trp.helperHelp', min: 0, max: 2 },
    { key: 'exploit', label: 'trp.exploit', help: 'trp.exploitHelp', min: 0, max: 6 },
    { key: 'bonus', label: 'trp.bonus', help: 'trp.bonusHelp', min: 0, max: 2 },
    { key: 'scale', label: 'trp.scale', help: 'trp.scaleHelp', min: -6, max: 6 },
  ] as const;
  readonly self = this as any;
  readonly traits: TripodTrait[] = (this.data.traits || []).filter((x) => x && String(x.label || '').trim() && diceOf(x.dice) > 0);
  attribute: string = this.data.attributes.some((a) => a.key === this.data.attribute) ? this.data.attribute! : (this.data.attributes[0]?.key || '');
  traitIdx: number = this.startTrait();
  traitDice = 0;
  goal: 'none' | 'short' | 'mid' | 'long' = 'none';
  opp: string = this.startOpp();
  oppDice = this.data.opposition && !DIFFICULTIES.some((d) => d.dice === this.data.opposition) ? diceOf(this.data.opposition) : 6;
  oppTold = 3;
  equipment = 0;
  scene = 0;
  helper = 0;
  exploit = 0;
  bonus = 0;
  scale = 0;
  condensed = false;
  phase: 'setup' | 'rolling' | 'result' = 'setup';
  faces: number[] = [];
  oppFaces: number[] = [];
  auto = 0;
  oppAuto = 0;
  nudged = 0;
  /** The Nudges spent, to take back before Done: the die and its face before. */
  undo: { i: number; face: number }[] = [];
  result?: TripodResult;

  private startOpp(): string {
    const n = this.data.opposition;
    if (n === undefined || n === null || !(Number(n) > 0)) return 'none';
    return DIFFICULTIES.find((d) => d.dice === Number(n))?.key || 'pool';
  }

  private startTrait(): number {
    const want = this.data.trait;
    const list = (this.data.traits || []).filter((x) => x && String(x.label || '').trim() && diceOf(x.dice) > 0);
    if (want !== undefined && want >= 0) {
      const tr = (this.data.traits || [])[want];
      // a row without a name or dice: no Trait (not another one)
      return tr ? list.indexOf(tr) : -1;
    }
    return this.firstTraitOf(this.attribute, list);
  }

  firstTraitOf(attr: string, list: TripodTrait[] = this.traits): number {
    const i = list.findIndex((x) => x.attribute === attr);
    return i;
  }

  get title(): string {
    const tr = this.traitIdx >= 0 ? this.traits[this.traitIdx] : undefined;
    const a = this.data.attributes.find((x) => x.key === this.attribute);
    return this.data.title || [a?.label, tr?.label].filter(Boolean).join(' + ') || t('trp.challenge');
  }

  bump(key: string, by: number) {
    const k = this.knobs.find((x) => x.key === key)!;
    this.self[key] = Math.max(k.min, Math.min(k.max, (this.self[key] || 0) + by));
  }

  get pool(): number {
    const a = this.data.attributes.find((x) => x.key === this.attribute);
    const tr = this.traitIdx >= 0 ? this.traits[this.traitIdx] : undefined;
    return poolSize({
      attribute: a?.dice || 0, trait: tr ? diceOf(tr.dice) : diceOf(this.traitDice), equipment: this.equipment,
      goal: this.goal === 'none' ? 0 : GOAL_DICE[this.goal], scene: this.scene, helper: this.helper, exploit: this.exploit, bonus: this.bonus,
    });
  }

  get plan(): { rolled: number; auto: number } {
    const c = this.condensed && this.pool > ROLL_CAP ? condense(this.pool, ROLL_CAP) : { rolled: this.pool, auto: 0 };
    return { rolled: c.rolled, auto: c.auto + Math.max(0, this.scale) };
  }

  get oppWords(): string {
    if (this.opp === 'none') return '';
    if (this.opp === 'pool') return `${Math.max(1, diceOf(this.oppDice))}d`;
    if (this.opp === 'told') return t('trp.successes', { n: Math.max(0, Math.trunc(Number(this.oppTold) || 0)) });
    return t('trp.opp.' + this.opp);
  }

  private oppDiceCount(): number {
    if (this.opp === 'pool') return Math.max(1, Math.min(MAX_POOL, diceOf(this.oppDice)));
    const d = DIFFICULTIES.find((x) => x.key === this.opp);
    return d ? d.dice : 0;
  }

  get nudgesLeft(): number {
    const n = Number(this.data.nudgesAt ? this.data.get(this.data.nudgesAt) : 0);
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
  }

  succ(f: number): number { return successesOf(f); }
  marks(f: number): string { const n = successesOf(f); return n ? `+${n}` : ''; }
  get mineNow(): number { return countSuccesses(this.faces) + this.auto; }
  get oppNow(): number { return countSuccesses(this.oppFaces) + this.oppAuto; }

  get now(): TripodResult {
    if (this.opp === 'none') return judgeTripod({ faces: this.faces, auto: this.auto });
    if (this.opp === 'told') return judgeTripod({ faces: this.faces, auto: this.auto }, Math.max(0, Math.trunc(Number(this.oppTold) || 0)) + this.oppAuto);
    return judgeTripod({ faces: this.faces, auto: this.auto }, { faces: this.oppFaces, auto: this.oppAuto });
  }

  private get attrLabel(): string {
    return this.data.attributes.find((x) => x.key === this.attribute)?.label || '';
  }

  /** The verdict in the player's terms: who won, by how much. */
  get headline(): string {
    const r = this.now;
    if (!r.winner) return t('trp.out.rolled');
    return t('trp.out.' + r.winner, { m: r.margin ?? 0 });
  }

  /** What the margin means, to the player: the level and who takes what. */
  get consequence(): string {
    const r = this.now;
    if (!r.level) return '';
    if (r.level === 'knifeEdge') return t('trp.level.knifeEdge');
    const who = r.winner === 'player' ? 'them' : 'you';
    return `${t('trp.level.' + r.level)} ${t('trp.dmg.' + who + (r.level === 'emphatic' || r.level === 'complete' ? '.' + r.level : ''), { n: r.damage ?? 0, attr: this.attrLabel })}`;
  }

  /** A short score line beside the buttons (seen while nudging on a phone). */
  get score(): string {
    const r = this.now;
    return r.opposition !== undefined ? `${r.successes} : ${r.opposition} · ${this.headline}` : t('trp.successes', { n: r.successes });
  }

  /** Back to the setup: the roll made is reported first (a Nudge spent is never lost). */
  again() {
    this.report();
    this.ref.disableClose = false;
    this.phase = 'setup';
  }

  async go() {
    if (this.phase === 'rolling') return;
    this.phase = 'rolling';
    this.nudged = 0;
    const p = this.plan;
    this.auto = p.auto;
    this.oppAuto = Math.max(0, -this.scale);
    const k = this.oppDiceCount();
    const got = await this.throw(p.rolled, k);
    this.faces = got.mine;
    this.oppFaces = got.theirs;
    this.result = this.now;
    this.phase = 'result';
    this.undo = [];
    // a roll made is reported: no closing by Escape or the backdrop from here (Done reports it)
    this.ref.disableClose = true;
    this.cd.markForCheck();
  }

  /** One Nudge on die `i`: taken from the sheet's Nudges. */
  nudge(i: number) {
    if (!this.data.set || !this.data.nudgesAt || this.nudgesLeft < 1 || (this.faces[i] ?? 6) >= 6) return;
    if (!this.data.set(this.data.nudgesAt, this.nudgesLeft - 1)) return;
    this.undo.push({ i, face: this.faces[i] });
    this.faces = nudgeDie(this.faces, i);
    this.nudged++;
    this.result = this.now;
  }

  /** Takes the last Nudge back (before Done): the die as it was, the Nudge on the sheet again. */
  unnudge() {
    const u = this.undo[this.undo.length - 1];
    if (!u || !this.data.set || !this.data.nudgesAt) return;
    if (!this.data.set(this.data.nudgesAt, this.nudgesLeft + 1)) return;
    this.undo.pop();
    const f = [...this.faces];
    f[u.i] = u.face;
    this.faces = f;
    this.nudged--;
    this.result = this.now;
  }

  /** The roll as the table reads it: neutral words (success, failure, tie) and the Margin's level. */
  private report() {
    const r = this.now;
    const notation = `${this.faces.length}d6`;
    const vs = r.opposition !== undefined ? t('trp.vs', { mine: r.successes, theirs: r.opposition }) : t('trp.successes', { n: r.successes });
    const verdict = r.winner ? `${t('trp.log.' + r.winner)}${r.level ? ` (${t('trp.name.' + r.level)})` : ''}` : '';
    const line = `${this.title} · ${notation} · ${this.faces.join(' ')}${this.nudged ? ` (${t('trp.nudged', { n: this.nudged })})` : ''} · ${vs}${verdict ? `: ${verdict}` : ''}`;
    const rolled: RolledTripod = { result: r, faces: [...this.faces], oppFaces: [...this.oppFaces], line, notation, auto: this.auto };
    try { this.data.onRolled?.(rolled); } catch (e) { console.error('TRIPOD roll handler', e); }
    return rolled;
  }

  done() {
    this.ref.close(this.report());
  }

  /** Faces from the 3D dice box (the player's and the opposition's), or WebCrypto when it gives none in time. */
  private async throw(mine: number, theirs: number): Promise<{ mine: number[]; theirs: number[] }> {
    let got: number[][] | undefined;
    const groups = [{ qty: mine, sides: 6 }, ...(theirs ? [{ qty: theirs, sides: 6 }] : [])];
    try {
      this.dt.initialize();
      got = await Promise.race([
        this.dt.rollGroups(groups, this.data.diceSet || 'default'),
        new Promise<undefined>((res) => setTimeout(() => res(undefined), DICE_TIMEOUT_MS)),
      ]);
    } catch { /* WebCrypto below */ }
    setTimeout(() => this.dt.close(), 700);
    const ok = (f: number[] | undefined, n: number) => !!f && f.length === n && f.every((v) => Number.isInteger(v) && v >= 1 && v <= 6);
    const a = ok(got?.[0], mine) ? got![0] : Array.from({ length: mine }, () => cryptoDie(6));
    const b = !theirs ? [] : ok(got?.[1], theirs) ? got![1] : Array.from({ length: theirs }, () => cryptoDie(6));
    if (!ok(got?.[0], mine)) this.dt.close();
    return { mine: a, theirs: b };
  }
}
