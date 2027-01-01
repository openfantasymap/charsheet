import { ChangeDetectorRef, Component, inject, OnDestroy, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { DiceTowerService } from '../dice-tower.service';
import { CHARACTERISTICS, cryptoDie, DIFFICULTIES, dieOf, DrukResult, judgeDruk, packTarget, planDruk } from '../roll-druk';
import './roll-druk-strings';

export interface RollDrukData {
  /** The characteristic clicked (a key of CHARACTERISTICS), picked first. */
  characteristic?: string;
  /** Where the sheet keeps the characteristics' dice (`system.characteristics`). */
  at: string;
  /** Where the sheet keeps VIS (a re-roll costs 1). */
  visAt?: string;
  /** A target a rollable fixes (a weapon against a Defence): the difficulty starts there. */
  target?: number;
  get: (path: string) => any;
  set?: (path: string, value: any) => boolean;
  diceSet?: string;
  onRolled?: (r: RolledDruk) => void;
}

export interface RolledDruk { result: DrukResult; line: string; notation: string }

const DICE_TIMEOUT_MS = 9000;

export function openDruk(dialog: MatDialog, data: RollDrukData): MatDialogRef<RollDrukDialog, RolledDruk | undefined> {
  return dialog.open(RollDrukDialog, {
    data, autoFocus: 'dialog', maxWidth: 'min(560px, calc(100vw - 16px))', width: '560px', ariaLabelledBy: 'dkr-title',
  });
}

/**
 * Drukmahora: a test. Pick the characteristic and the difficulty, count Advantages and
 * Disadvantages (a Competence is one), Increases and pack helpers; roll two (or three) dice of the
 * characteristic's size; read the outcome in words; re-roll a failure once for 1 VIS.
 */
@Component({
  selector: 'app-roll-druk',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  template: `
<div class="dkr">
  <h2 mat-dialog-title id="dkr-title">{{ 'dkr.titleOf' | t: { what: name(characteristic) } }}</h2>
  <mat-dialog-content>
    <ng-container *ngIf="phase !== 'result'">
      <p class="dkr-intro">{{ 'dkr.intro' | t }}</p>
      <div class="dkr-pick">
        <label class="dkr-field"><span>{{ 'dkr.characteristic' | t }}</span>
          <select name="dkr-char" [(ngModel)]="characteristic" data-dkr-char>
            <option *ngFor="let c of characteristics" [ngValue]="c">{{ name(c) }} (2d{{ dieAt(c) }})</option>
          </select></label>
        <label class="dkr-field"><span>{{ 'dkr.difficulty' | t }}</span>
          <select name="dkr-diff" [(ngModel)]="difficulty" data-dkr-diff>
            <option [ngValue]="'none'">{{ 'dkr.diff.none' | t }}</option>
            <option *ngFor="let d of difficulties" [ngValue]="d.key">{{ ('dkr.diff.' + d.key) | t }}</option>
            <option [ngValue]="'custom'">{{ 'dkr.diff.custom' | t }}</option>
          </select></label>
        <label class="dkr-field" *ngIf="difficulty === 'custom'"><span>{{ 'dkr.customTarget' | t }}</span>
          <input type="number" name="dkr-target" min="2" max="30" [(ngModel)]="custom" inputmode="numeric" data-dkr-target></label>
      </div>
      <label class="dkr-check"><input type="checkbox" name="dkr-comp" [(ngModel)]="competence" data-dkr-comp><span>{{ 'dkr.competence' | t }}</span></label>
      <p class="dkr-plan" role="status" data-dkr-plan>
        <strong>{{ 'dkr.plan' | t: { dice: plan.dice, die: plan.die, keep: plan.keep || 'none' } }}</strong>
        <span *ngIf="target !== undefined">{{ 'dkr.planVs' | t: { target: target } }}</span>
      </p>

      <div class="dkr-knobs">
        <div class="dkr-knob" *ngFor="let k of knobs">
          <span class="dkr-knob-label" [id]="'dkr-' + k.key + '-l'">{{ k.label | t }}</span>
          <div class="dkr-step" role="group" [attr.aria-labelledby]="'dkr-' + k.key + '-l'">
            <button type="button" mat-stroked-button (click)="bump(k.key, -1)" [disabled]="self[k.key] <= k.min" [attr.aria-label]="'dkr.less' | t">−</button>
            <output [attr.data-dkr-knob]="k.key">{{ k.key === 'steps' && self[k.key] > 0 ? '+' + self[k.key] : self[k.key] }}</output>
            <button type="button" mat-stroked-button (click)="bump(k.key, 1)" [disabled]="self[k.key] >= k.max" [attr.aria-label]="'dkr.more' | t">+</button>
          </div>
          <small>{{ k.help | t }}</small>
        </div>
      </div>

    </ng-container>

    <section *ngIf="phase === 'result' && result" class="dkr-result" aria-live="polite">
      <ul class="dkr-dice">
        <li *ngFor="let f of result.faces; let i = index">
          <span class="dkr-die" [class.dkr-kept]="isKept(i)" [class.dkr-max]="f === result.die" [class.dkr-one]="f === 1"
            [attr.aria-label]="'dkr.die' | t: { i: i + 1, face: f, kept: isKept(i) ? 'true' : 'false' }">{{ f }}</span>
        </li>
      </ul>
      <p class="dkr-verdict" [class.dkr-pass]="result.outcome === 'success' || result.outcome === 'critical'"
        [class.dkr-fail]="result.outcome === 'failure' || result.outcome === 'disaster'" role="status" data-dkr-outcome>
        <strong>{{ ('dkr.out.' + result.outcome) | t }}</strong>
        <span>{{ result.target !== undefined ? ('dkr.vs' | t: { total: result.total, target: result.target }) : ('dkr.total' | t: { total: result.total }) }}</span>
        <span class="dkr-why">{{ why }}</span>
      </p>
      <p class="dkr-legend" *ngIf="result.faces.length > 2 || result.outcome === 'critical'">{{ 'dkr.legend' | t }}</p>
      <div class="dkr-reroll" *ngIf="result.outcome === 'critical' && data.set && data.visAt">
        <button type="button" mat-stroked-button (click)="gainVis()" [disabled]="visGained || vis >= 6" data-dkr-gain>{{ 'dkr.gainVis' | t }}</button>
        <small>{{ visGained ? ('dkr.gained' | t) : ('dkr.visNow' | t: { n: vis }) }}</small>
      </div>
      <div class="dkr-reroll" *ngIf="result.outcome === 'failure' && !rerolled">
        <button type="button" mat-stroked-button (click)="reroll()" [disabled]="vis < 1 || !data.set" data-dkr-reroll>{{ 'dkr.reroll' | t }}</button>
        <small>{{ vis < 1 ? ('dkr.rerollNoVis' | t) : ('dkr.rerollHelp' | t) }} {{ 'dkr.visNow' | t: { n: vis } }}</small>
      </div>
      <p class="dkr-note" *ngIf="note">{{ note }}</p>
    </section>
  </mat-dialog-content>
  <mat-dialog-actions align="end">
    <ng-container *ngIf="phase !== 'result'">
      <button type="button" mat-button mat-dialog-close>{{ 'dkr.cancel' | t }}</button>
      <button type="button" mat-flat-button color="primary" (click)="go()" [disabled]="phase === 'rolling'" data-dkr-roll>{{ phase === 'rolling' ? ('dkr.rolling' | t) : ('dkr.rollPlan' | t: { dice: plan.dice, die: plan.die }) }}</button>
    </ng-container>
    <ng-container *ngIf="phase === 'result'">
      <button type="button" mat-button (click)="phase = 'setup'; note = ''; visGained = false" data-dkr-again>{{ 'dkr.again' | t }}</button>
      <button type="button" mat-flat-button color="primary" [mat-dialog-close]="rolled">{{ 'dkr.close' | t }}</button>
    </ng-container>
  </mat-dialog-actions>
</div>`,
  styles: [`
.dkr-intro { margin: 0 0 10px; color: var(--ink-2); }
.dkr small { font-weight: 400; color: var(--ink-3); }
.dkr-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; margin-bottom: 8px; }
.dkr-field { display: flex; flex-direction: column; gap: 4px; font-weight: 700; }
.dkr-field select, .dkr-field input { min-height: 40px; font: inherit; font-weight: 400; }
.dkr-check { display: flex; align-items: center; gap: 8px; min-height: 40px; font-weight: 600; }
.dkr-check input { width: 18px; height: 18px; }
.dkr-knobs { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin: 10px 0; }
.dkr-knob { display: flex; flex-direction: column; gap: 4px; }
.dkr-knob-label { font-weight: 700; }
.dkr-step { display: flex; align-items: center; gap: 6px; }
.dkr-step button { min-width: 44px; min-height: 40px; padding: 0; }
.dkr-step output { min-width: 3em; text-align: center; font-size: 17px; font-weight: 700; }
.dkr-plan, .dkr-verdict { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 8px 10px; border-radius: 8px; margin: 0 0 10px; background: var(--paper-sunk); }
.dkr-plan strong { font-size: 20px; }
.dkr-dice { display: flex; flex-wrap: wrap; gap: 8px; list-style: none; margin: 0 0 10px; padding: 0; }
.dkr-die { width: 52px; height: 52px; border-radius: 10px; border: 2px dashed var(--line-strong); color: var(--ink-3); display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 700; }
.dkr-kept { border-style: solid; color: var(--ink); background: var(--paper-sunk); }
.dkr-kept.dkr-max { border-color: var(--gold-deep); background: var(--gold-wash); }
.dkr-kept.dkr-one { border-color: var(--stamp); }
.dkr-verdict { border: 1px solid var(--line); }
.dkr-verdict strong { font-size: 22px; }
.dkr-why { flex-basis: 100%; color: var(--ink-2); }
.dkr-pass { background: var(--ok-wash); } .dkr-pass strong { color: var(--ok); }
.dkr-fail { background: var(--stamp-wash); } .dkr-fail strong { color: var(--stamp); }
.dkr-reroll { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.dkr-note { margin: 8px 0 0; font-weight: 600; }
.dkr-legend { margin: 0 0 10px; font-size: 13px; color: var(--ink-3); }
`],
})
export class RollDrukDialog implements OnDestroy {
  readonly data = inject<RollDrukData>(MAT_DIALOG_DATA);
  private dt = inject(DiceTowerService);
  private cd = inject(ChangeDetectorRef);
  readonly characteristics = CHARACTERISTICS;
  readonly difficulties = DIFFICULTIES;
  readonly knobs = [
    { key: 'advantages', label: 'dkr.advantages', help: 'dkr.advantagesHelp', min: 0, max: 3 },
    { key: 'disadvantages', label: 'dkr.disadvantages', help: 'dkr.disadvantagesHelp', min: 0, max: 3 },
    { key: 'steps', label: 'dkr.steps', help: 'dkr.stepsHelp', min: -2, max: 2 },
    { key: 'helpers', label: 'dkr.helpers', help: 'dkr.helpersHelp', min: 0, max: 4 },
  ] as const;
  readonly self = this as any;
  characteristic: string = (CHARACTERISTICS as readonly string[]).includes(this.data.characteristic || '') ? this.data.characteristic! : 'possanza';
  difficulty: string = this.data.target !== undefined ? 'custom' : 'none';
  custom: number = this.data.target ?? 8;
  competence = false;
  advantages = 0;
  disadvantages = 0;
  steps = 0;
  helpers = 0;
  phase: 'setup' | 'rolling' | 'result' = 'setup';
  result?: DrukResult;
  rolled?: RolledDruk;
  rerolled = false;
  visGained = false;
  note = '';

  ngOnDestroy() { /* nothing held */ }

  name(key: string): string { return t('dkr.char.' + key); }
  dieAt(key: string): number { return dieOf(this.data.get(`${this.data.at}.${key}`)); }
  get vis(): number { const n = Number(this.data.visAt ? this.data.get(this.data.visAt) : 0); return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0; }

  bump(key: string, by: number) {
    const k = this.knobs.find((x) => x.key === key)!;
    this.self[key] = Math.max(k.min, Math.min(k.max, (this.self[key] || 0) + by));
  }

  get base(): number | undefined {
    if (this.difficulty === 'none') return undefined;
    if (this.difficulty === 'custom') { const n = Math.trunc(Number(this.custom)); return Number.isFinite(n) && n > 0 ? n : undefined; }
    return DIFFICULTIES.find((d) => d.key === this.difficulty)?.target;
  }
  get target(): number | undefined { const b = this.base; return b === undefined ? undefined : packTarget(b, this.helpers); }
  get plan() { return planDruk({ die: this.dieAt(this.characteristic), advantages: this.advantages + (this.competence ? 1 : 0), disadvantages: this.disadvantages, steps: this.steps }); }

  isKept(i: number): boolean { return !!this.result && this.result.kept.includes(i); }

  get why(): string {
    const r = this.result;
    if (!r) return '';
    if (r.outcome === 'failure') return t('dkr.why.failure', { n: -(r.margin ?? 0) });
    if (r.outcome === 'critical') {
      const maxed = r.kept.every((i) => r.faces[i] === r.die);
      return `${t(maxed ? 'dkr.why.criticalMax' : 'dkr.why.criticalMargin', { die: r.die })} ${t('dkr.why.critical')}`;
    }
    return t('dkr.why.' + r.outcome);
  }

  async go() {
    if (this.phase === 'rolling') return;
    this.phase = 'rolling';
    this.rerolled = false;
    this.note = '';
    const p = this.plan;
    const faces = await this.faces(p.dice, p.die);
    this.land(judgeDruk(faces, p.die, p.keep, this.target), p);
  }

  /** A critical's third choice: 1 VIS now (at most 6). */
  gainVis() {
    if (this.visGained || !this.data.set || !this.data.visAt || this.vis >= 6) return;
    if (this.data.set(this.data.visAt, this.vis + 1)) this.visGained = true;
  }

  async reroll() {
    if (!this.result || this.rerolled || this.vis < 1 || !this.data.set) return;
    if (!this.data.set(this.data.visAt!, this.vis - 1)) return;
    this.rerolled = true;
    const p = this.plan;
    this.phase = 'rolling';
    const faces = await this.faces(p.dice, p.die);
    this.land(judgeDruk(faces, p.die, p.keep, this.target), p);
    this.rerolled = true;
    this.note = t('dkr.rerolled');
  }

  private land(r: DrukResult, p: { dice: number; die: number; keep: string | null }) {
    this.result = r;
    this.phase = 'result';
    const notation = `${p.dice}d${p.die}`;
    const vs = r.target !== undefined ? t('dkr.vs', { total: r.total, target: r.target }) : t('dkr.total', { total: r.total });
    this.rolled = { result: r, notation, line: `${this.name(this.characteristic)} · ${notation} · ${r.faces.join(' ')} · ${vs}: ${t('dkr.out.' + r.outcome)}` };
    this.cd.markForCheck();
    try { this.data.onRolled?.(this.rolled); } catch (e) { console.error('Drukmahora roll handler', e); }
  }

  /** Faces from the 3D dice box, or WebCrypto when it gives none in time. */
  private async faces(n: number, sides: number): Promise<number[]> {
    let got: number[][] | undefined;
    try {
      this.dt.initialize();
      got = await Promise.race([
        this.dt.rollGroups([{ qty: n, sides }], this.data.diceSet || 'default'),
        new Promise<undefined>((res) => setTimeout(() => res(undefined), DICE_TIMEOUT_MS)),
      ]);
    } catch { /* WebCrypto below */ }
    setTimeout(() => this.dt.close(), 700);
    const f = got?.[0];
    if (f && f.length === n && f.every((v) => Number.isInteger(v) && v >= 1 && v <= sides)) return f;
    this.dt.close();
    return Array.from({ length: n }, () => cryptoDie(sides));
  }
}
