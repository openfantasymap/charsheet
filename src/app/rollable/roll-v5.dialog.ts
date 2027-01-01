import { ChangeDetectorRef, Component, inject, OnDestroy, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { lang, t } from '../i18n/i18n';
import { DiceTowerService } from '../dice-tower.service';
import {
  ATTRIBUTES, canReroll, clampHunger, clampPool, cryptoD, hungerDice, judgeV5, MAX_POOL, rerollV5, rouse, SKILLS, suggestedReroll, V5Result,
} from '../roll-v5';
import { V5_NAMES } from './roll-v5-strings';

export interface RollV5Data {
  /** `pool`: attribute + skill (+ more); `rouse`: a Rouse check. */
  mode: 'pool' | 'rouse';
  attribute?: string;
  skill?: string;
  /** Reads a sheet path as the sheet has it now. */
  get: (path: string) => any;
  /** Writes a sheet path (Hunger after a Rouse check, Willpower damage after a re-roll); false: read-only. */
  set?: (path: string, value: any) => boolean;
  /** Where the sheet keeps Hunger (rules `hungerAt`). */
  hungerAt?: string;
  diceSet?: string;
  /** Each roll, as it lands (the sheet's log, the table). */
  onRolled?: (r: RolledV5) => void;
}

export interface RolledV5 { result?: V5Result; rouse?: { face: number; ok: boolean; hunger: number }; line: string }

const HUNGER_COLOR = '#9b1b1b';
const DICE_TIMEOUT_MS = 9000;
const WP = { max: 'willpower', sup: 'ephemeral.superficialWillpowerDamage', agg: 'ephemeral.aggravatedWillpowerDamage' };

/** Opens the Vampire 5e roll dialog. */
export function openV5(dialog: MatDialog, data: RollV5Data): MatDialogRef<RollV5Dialog, RolledV5 | undefined> {
  return dialog.open(RollV5Dialog, {
    data, autoFocus: 'dialog', maxWidth: 'min(600px, calc(100vw - 16px))', width: '600px',
    panelClass: 'v5r-pane', backdropClass: 'v5r-backdrop', ariaLabelledBy: 'v5r-title',
  });
}

/**
 * Vampire 5e: build the pool (attribute + skill, a specialty, a Discipline, other dice), say the
 * difficulty, roll with the Hunger dice in red, read the outcome in words, re-roll up to three dice
 * with Willpower. Or a Rouse check: one die, Hunger up on a miss (written on the sheet).
 */
import { StateIconComponent } from '../state-icons/state-icon.component';
@Component({
  selector: 'app-roll-v5',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, TranslatePipe, StateIconComponent],
  encapsulation: ViewEncapsulation.None,
  template: `
<div class="v5r">
  <h2 mat-dialog-title id="v5r-title">{{ heading }}</h2>
  <mat-dialog-content>
    <ng-container *ngIf="data.mode === 'rouse'">
      <p class="v5r-intro">{{ 'v5r.rouseIntro' | t }}</p>
      <p class="v5r-verdict" *ngIf="rouseLine" [class.v5r-pass]="rouseOk" [class.v5r-fail]="!rouseOk" role="status" data-v5r-rouse>{{ rouseLine }}</p>
    </ng-container>

    <ng-container *ngIf="data.mode === 'pool' && phase !== 'result'">
      <p class="v5r-intro">{{ 'v5r.intro' | t }}</p>
      <div class="v5r-pick">
        <label class="v5r-field"><span>{{ 'v5r.attribute' | t }}</span>
          <select name="v5r-attr" [(ngModel)]="attribute" data-v5r-attr>
            <option *ngFor="let a of attributes" [ngValue]="a">{{ name(a) }} ({{ num('attributes.' + a) }})</option>
          </select></label>
        <label class="v5r-field"><span>{{ 'v5r.skill' | t }}</span>
          <select name="v5r-skill" [(ngModel)]="skill" (ngModelChange)="specialty = false" data-v5r-skill>
            <option [ngValue]="''">{{ 'v5r.noSkill' | t }}</option>
            <option *ngFor="let s of skills" [ngValue]="s">{{ name(s) }} ({{ num('skills.' + s) }})</option>
          </select></label>
        <label class="v5r-field" *ngIf="disciplines.length"><span>{{ 'v5r.discipline' | t }}</span>
          <select name="v5r-disc" [(ngModel)]="discipline" data-v5r-disc>
            <option [ngValue]="''">{{ 'v5r.noDiscipline' | t }}</option>
            <option *ngFor="let d of disciplines" [ngValue]="d.name">{{ d.label }} ({{ d.rating }})</option>
          </select></label>
      </div>
      <label class="v5r-check" *ngIf="skill"><input type="checkbox" name="v5r-spec" [(ngModel)]="specialty" data-v5r-spec>
        <span>{{ 'v5r.specialty' | t }}</span></label>
      <small class="v5r-note" *ngIf="skill && specialtiesOf(skill).length">{{ 'v5r.specialtyOf' | t: { skill: name(skill), list: specialtiesOf(skill).join(', ') } }}</small>

      <div class="v5r-pool" role="status">
        <span class="v5r-knob-label">{{ 'v5r.pool' | t }}</span>
        <strong class="v5r-pool-n" data-v5r-pool>{{ pool }}</strong>
        <span class="v5r-pool-sum">{{ 'v5r.poolSum' | t: { parts: parts, n: pool } }}</span>
        <span class="v5r-hunger" data-v5r-hunger>{{ 'v5r.hunger' | t: { n: hungerCount, h: hunger } }}</span>
        <small *ngIf="hungerCount">{{ 'v5r.hungerHelp' | t }}</small>
      </div>

      <div class="v5r-knobs">
        <div class="v5r-knob">
          <span class="v5r-knob-label" id="v5r-extra-l">{{ 'v5r.extra' | t }}</span>
          <div class="v5r-step" role="group" aria-labelledby="v5r-extra-l">
            <button type="button" mat-stroked-button (click)="extra = extra - 1" [disabled]="pool <= 0" [attr.aria-label]="'v5r.less' | t">−</button>
            <output data-v5r-extra>{{ extra > 0 ? '+' + extra : extra }}</output>
            <button type="button" mat-stroked-button (click)="extra = extra + 1" [disabled]="pool >= maxPool" [attr.aria-label]="'v5r.more' | t">+</button>
          </div>
          <small>{{ 'v5r.extraHelp' | t }}</small>
        </div>
        <div class="v5r-knob">
          <span class="v5r-knob-label" id="v5r-diff-l">{{ 'v5r.difficulty' | t }}</span>
          <div class="v5r-step" role="group" aria-labelledby="v5r-diff-l">
            <button type="button" mat-stroked-button (click)="difficulty = difficulty - 1" [disabled]="difficulty <= 0" [attr.aria-label]="'v5r.less' | t">−</button>
            <output data-v5r-difficulty>{{ difficulty || ('v5r.difficultyNone' | t) }}</output>
            <button type="button" mat-stroked-button (click)="difficulty = difficulty + 1" [disabled]="difficulty >= 10" [attr.aria-label]="'v5r.more' | t">+</button>
          </div>
          <small>{{ 'v5r.difficultyHelp' | t }}</small>
        </div>
      </div>

    </ng-container>

    <section *ngIf="data.mode === 'pool' && phase === 'result' && result" class="v5r-result" aria-live="polite">
      <ul class="v5r-dice">
        <li *ngFor="let d of result.dice; let i = index">
          <button type="button" class="v5r-die" [class.v5r-h]="d.hunger" [class.v5r-ok]="d.face >= 6" [class.v5r-ten]="d.face === 10"
            [class.v5r-chosen]="chosen.has(i)" [disabled]="!rerollOpen || d.hunger" [attr.aria-pressed]="rerollOpen && !d.hunger ? chosen.has(i) : null" (click)="toggle(i)"
            [attr.aria-label]="'v5r.dieLabel' | t: { i: i + 1, face: d.face, hunger: d.hunger ? 'true' : 'false', what: d.face === 10 ? ('v5r.dieTen' | t) : d.face >= 6 ? ('v5r.dieSuccess' | t) : '' }">
            <span class="v5r-face">{{ d.face }}</span><span class="v5r-tag" aria-hidden="true">{{ d.hunger ? 'H' : '' }}</span>
          </button>
          <small *ngIf="result.rerolled.includes(i)">{{ 'v5r.rerolled' | t }}</small>
        </li>
      </ul>
      <p class="v5r-legend">{{ 'v5r.legend' | t }}</p>
      <div class="v5r-verdict" [class.v5r-pass]="result.passed" [class.v5r-fail]="!result.passed" [class.v5r-beast]="result.outcome === 'messy-critical' || result.outcome === 'bestial-failure'" data-v5r-verdict>
        <strong><app-state-icon [of]="result.outcome === 'critical' ? 'critical-success' : result.outcome"></app-state-icon>{{ ('v5r.out.' + result.outcome) | t }}</strong>
        <span>{{ result.difficulty !== undefined ? ('v5r.vs' | t: { n: result.successes, d: result.difficulty }) : ('v5r.successes' | t: { n: result.successes }) }}<ng-container *ngIf="result.margin !== undefined && result.passed"> · {{ 'v5r.margin' | t: { m: result.margin } }}</ng-container></span>
        <span class="v5r-why">{{ ('v5r.why.' + result.outcome) | t }}</span>
      </div>
      <div class="v5r-reroll" *ngIf="rerollOpen">
        <small>{{ 'v5r.rerollHelp' | t }}</small>
        <button type="button" mat-stroked-button (click)="rerollChosen()" [disabled]="!chosen.size" data-v5r-reroll>{{ 'v5r.reroll' | t }}</button>
      </div>
      <p class="v5r-note" *ngIf="wpNote" role="status">{{ wpNote }}</p>
      <p class="v5r-note">{{ 'v5r.where' | t }}</p>
    </section>
  </mat-dialog-content>
  <mat-dialog-actions align="end">
    <ng-container *ngIf="data.mode === 'rouse'">
      <button mat-button type="button" (click)="ref.close(rolled)">{{ rouseLine ? ('v5r.close' | t) : ('v5r.cancel' | t) }}</button>
      <button mat-flat-button color="primary" type="button" *ngIf="!rouseLine" (click)="goRouse()" [disabled]="phase === 'rolling'" data-v5r-go>{{ phase === 'rolling' ? ('v5r.rolling' | t) : ('v5r.rouseRoll' | t) }}</button>
    </ng-container>
    <ng-container *ngIf="data.mode === 'pool' && phase !== 'result'">
      <button mat-button type="button" (click)="ref.close()">{{ 'v5r.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" (click)="go()" [disabled]="pool <= 0 || phase === 'rolling'" data-v5r-go>{{ phase === 'rolling' ? ('v5r.rolling' | t) : ('v5r.roll' | t: { n: pool }) }}</button>
    </ng-container>
    <ng-container *ngIf="data.mode === 'pool' && phase === 'result'">
      <button mat-button type="button" (click)="phase = 'setup'">{{ 'v5r.change' | t }}</button>
      <button mat-stroked-button type="button" (click)="go()">{{ 'v5r.again' | t }}</button>
      <button mat-flat-button color="primary" type="button" (click)="ref.close(rolled)" data-v5r-close>{{ 'v5r.close' | t }}</button>
    </ng-container>
  </mat-dialog-actions>
</div>`,
  styles: [`
.v5r-rolling .v5r-pane, .v5r-rolling .v5r-backdrop { opacity: 0; pointer-events: none; }
.v5r-intro { margin: 0 0 10px; color: var(--ink-2); }
.v5r small, .v5r-note { font-weight: 400; color: var(--ink-3); }
.v5r-note { display: block; margin: 6px 0 0; font-size: 13px; }
.v5r-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 8px; margin-bottom: 8px; }
.v5r-field { display: flex; flex-direction: column; gap: 4px; font-weight: 700; }
.v5r-field select { min-height: 40px; font: inherit; font-weight: 400; }
.v5r-check { display: flex; align-items: center; gap: 8px; min-height: 36px; font-weight: 600; }
.v5r-check input { width: 18px; height: 18px; accent-color: var(--gold-ink); }
.v5r-knobs { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin: 10px 0; }
.v5r-knob { display: flex; flex-direction: column; gap: 4px; }
.v5r-knob-label { font-weight: 700; }
.v5r-step { display: flex; align-items: center; gap: 6px; }
.v5r-step button { min-width: 44px; padding: 0; }
.v5r-step output { min-width: 4.5em; text-align: center; font-size: 17px; font-weight: 700; }
.v5r-pool, .v5r-verdict { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 8px 10px; border-radius: 8px; margin: 0 0 10px; }
.v5r-pool { background: var(--paper-sunk); }
.v5r-pool-n { font-size: 28px; line-height: 1; }
.v5r-pool-sum { color: var(--ink-2); }
.v5r-hunger { flex-basis: 100%; color: #9b1b1b; font-weight: 600; }
.v5r-dice { display: flex; flex-wrap: wrap; gap: 8px; list-style: none; margin: 0; padding: 0; }
.v5r-dice li { text-align: center; }
.v5r-die { position: relative; width: 52px; height: 52px; border-radius: 10px; border: 2px solid var(--line-strong); background: var(--paper-sunk); color: var(--ink); display: flex; align-items: center; justify-content: center; font: inherit; cursor: pointer; }
.v5r-die:disabled { cursor: default; }
.v5r-face { font-size: 22px; font-weight: 700; }
.v5r-tag { position: absolute; top: 2px; right: 5px; font-size: 11px; font-weight: 700; }
.v5r-ok { background: var(--ok-wash); border-color: var(--ok); }
.v5r-ten { background: var(--gold-wash); border-color: var(--gold-deep); }
.v5r-h { border-color: #9b1b1b; box-shadow: inset 0 0 0 2px #9b1b1b; color: #9b1b1b; }
.v5r-chosen { outline: 3px dashed var(--focus); }
.v5r-legend { margin: 6px 0 10px; font-size: 13px; color: var(--ink-3); }
.v5r-verdict { border: 1px solid var(--line); }
.v5r-verdict strong { font-size: 22px; }
.v5r-why { flex-basis: 100%; color: var(--ink-2); }
.v5r-pass { background: var(--ok-wash); } .v5r-pass strong { color: var(--ok); }
.v5r-fail { background: var(--stamp-wash); } .v5r-fail strong { color: var(--stamp); }
.v5r-beast strong { color: #9b1b1b; }
.v5r-reroll { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
`],
})
export class RollV5Dialog implements OnDestroy {
  readonly data = inject<RollV5Data>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<RollV5Dialog>);
  private dt = inject(DiceTowerService);
  private cd = inject(ChangeDetectorRef);

  readonly attributes = ATTRIBUTES;
  readonly skills = SKILLS;
  readonly maxPool = MAX_POOL;
  readonly disciplines = this.disciplineList();
  attribute = ATTRIBUTES.includes(this.data.attribute || '') ? this.data.attribute! : 'strength';
  skill = SKILLS.includes(this.data.skill || '') ? this.data.skill! : '';
  discipline = '';
  specialty = false;
  extra = 0;
  difficulty = 0;
  phase: 'setup' | 'rolling' | 'result' = 'setup';
  result?: V5Result;
  rolled?: RolledV5;
  chosen = new Set<number>();
  wpNote = '';
  rouseLine = '';
  rouseOk = false;

  ngOnDestroy() {
    document.body.classList.remove('v5r-rolling');
  }

  /** A sheet key's name in the page's language (`animal ken` → Animal Ken, Affinità animale). */
  name(key: string): string {
    const l = lang() === 'it' ? 'it' : 'en';
    return V5_NAMES[l][key] || V5_NAMES.en[key] || key;
  }

  num(path: string): number {
    const n = Number(this.data.get(path));
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
  }

  get hunger(): number {
    return this.data.hungerAt ? clampHunger(this.num(this.data.hungerAt)) : 0;
  }

  get disciplineRating(): number {
    return this.disciplines.find((d) => d.name === this.discipline)?.rating ?? 0;
  }

  get pool(): number {
    return clampPool(this.num('attributes.' + this.attribute) + (this.skill ? this.num('skills.' + this.skill) : 0)
      + (this.skill && this.specialty ? 1 : 0) + this.disciplineRating + this.extra);
  }

  get hungerCount(): number {
    return hungerDice(this.pool, this.hunger);
  }

  /** "Strength 4 + Brawl 3 + specialty 1". */
  get parts(): string {
    const p = [`${this.name(this.attribute)} ${this.num('attributes.' + this.attribute)}`];
    if (this.skill) p.push(`${this.name(this.skill)} ${this.num('skills.' + this.skill)}`);
    if (this.skill && this.specialty) p.push(`${t('v5r.specialtyShort')} 1`);
    if (this.discipline) p.push(`${this.disciplines.find((d) => d.name === this.discipline)?.label} ${this.disciplineRating}`);
    if (this.extra) p.push(`${this.extra > 0 ? '' : '−'}${Math.abs(this.extra)}`);
    return p.join(' + ').replace(/\+ −/g, '− ');
  }

  get heading(): string {
    if (this.data.mode === 'rouse') return t('v5r.rouseTitle');
    return t('v5r.titleOf', { what: this.skill ? `${this.name(this.attribute)} + ${this.name(this.skill)}` : this.name(this.attribute) });
  }

  get rerollOpen(): boolean {
    return this.phase === 'result' && !!this.result && !this.result.rerolled.length && this.result.dice.some((d) => !d.hunger);
  }

  specialtiesOf(skill: string): string[] {
    const lists = [this.data.get('skillSpecialties'), this.data.get('predatorType.pickedSpecialties')];
    return lists.flatMap((l) => (Array.isArray(l) ? l : [])).filter((x: any) => x && x.skill === skill && x.name).map((x: any) => String(x.name)).slice(0, 8);
  }

  toggle(i: number) {
    if (!this.rerollOpen || this.result!.dice[i].hunger) return;
    const next = new Set(this.chosen);
    if (next.has(i)) next.delete(i); else if (next.size < 3) next.add(i);
    this.chosen = next;
  }

  async go() {
    if (this.pool <= 0 || this.phase === 'rolling') return;
    const n = this.pool, h = this.hungerCount;
    this.phase = 'rolling';
    this.wpNote = '';
    const [hungerFaces, regular] = await this.faces([h, n - h]);
    this.land(judgeV5([...hungerFaces, ...regular], h, this.difficulty || undefined));
  }

  async rerollChosen() {
    if (!this.result || !canReroll(this.result, [...this.chosen])) return;
    const idx = [...this.chosen];
    const prev = this.result;
    this.phase = 'rolling';
    const [fresh] = await this.faces([idx.length], false);
    let k = 0;
    this.chosen = new Set();
    this.land(rerollV5(prev, idx, () => fresh[k++]));
    this.wpNote = this.markWillpower() ? t('v5r.rerollDone') : t('v5r.rerollNoWp');
  }

  async goRouse() {
    this.phase = 'rolling';
    const [[face]] = await this.faces([1], false);
    const r = rouse(face, this.hunger);
    if (!r.ok && !r.atMax && this.data.hungerAt) this.data.set?.(this.data.hungerAt, r.hunger);
    this.rouseOk = r.ok;
    this.rouseLine = r.ok ? t('v5r.rouseOk', { face, h: r.hunger }) : r.atMax ? t('v5r.rouseMax', { face }) : t('v5r.rouseUp', { face, h: r.hunger });
    this.phase = 'result';
    this.rolled = { rouse: r, line: `${t('v5r.rouseTitle')}: ${this.rouseLine}` };
    this.cd.markForCheck();
    try { this.data.onRolled?.(this.rolled); } catch (e) { console.error('V5 roll handler', e); }
  }

  /** One point of superficial Willpower damage, when the track has room. */
  private markWillpower(): boolean {
    if (!this.data.set) return false;
    const max = this.num(WP.max), sup = this.num(WP.sup), agg = this.num(WP.agg);
    if (max && sup + agg >= max) return false;
    return this.data.set(WP.sup, sup + 1);
  }

  private land(r: V5Result) {
    this.result = r;
    this.phase = 'result';
    this.chosen = r.rerolled.length ? new Set() : new Set(suggestedReroll(r));
    this.rolled = { result: r, line: this.lineOf(r) };
    this.cd.markForCheck();
    try { this.data.onRolled?.(this.rolled); } catch (e) { console.error('V5 roll handler', e); }
  }

  /** The roll in one line, for the table's log. */
  lineOf(r: V5Result): string {
    const faces = r.dice.map((d) => `${d.face}${d.hunger ? 'H' : ''}`).join(' ');
    const vs = r.difficulty !== undefined ? t('v5r.vs', { n: r.successes, d: r.difficulty }) : t('v5r.successes', { n: r.successes });
    return `${this.heading} · ${faces} · ${vs}: ${t('v5r.out.' + r.outcome)}`;
  }

  /** Faces for groups of d10 (Hunger dice first, in red), from the dice box or WebCrypto. */
  private async faces(groups: number[], hungerFirst = true): Promise<number[][]> {
    document.body.classList.add('v5r-rolling');
    let got: number[][] | undefined;
    try {
      this.dt.initialize();
      got = await Promise.race([
        this.dt.rollGroups(groups.map((qty, i) => ({ qty, sides: 10, color: hungerFirst && i === 0 ? HUNGER_COLOR : undefined })), this.data.diceSet || 'default'),
        new Promise<undefined>((res) => setTimeout(() => res(undefined), DICE_TIMEOUT_MS)),
      ]);
    } catch { /* WebCrypto below */ } finally {
      document.body.classList.remove('v5r-rolling');
    }
    // the 3D dice go once the faces are in: the dialog shows them, with their meaning
    setTimeout(() => this.dt.close(), 700);
    const ok = got && got.length === groups.length && got.every((f, i) => f.length === groups[i] && f.every((v) => Number.isInteger(v) && v >= 1 && v <= 10));
    if (ok) return got!;
    this.dt.close();
    return groups.map((n) => Array.from({ length: n }, () => cryptoD(10)));
  }

  /** The character's Disciplines and their ratings (the dots set, or the highest power's level). */
  private disciplineList(): { name: string; label: string; rating: number }[] {
    const levels = this.data.get('disciplineLevels');
    const powers = this.data.get('disciplines');
    const out = new Map<string, number>();
    if (levels && typeof levels === 'object') for (const [k, v] of Object.entries(levels)) if (Number(v) > 0) out.set(k, Math.trunc(Number(v)));
    if (Array.isArray(powers)) for (const p of powers) {
      const d = String(p?.discipline || '').trim();
      if (d && !out.has(d)) out.set(d, 0);
      if (d && !(levels && levels[d])) out.set(d, Math.max(out.get(d) || 0, Math.trunc(Number(p?.level) || 0)));
    }
    return [...out.entries()].filter(([, r]) => r > 0).map(([name, rating]) => ({ name, rating, label: this.name(name) !== name ? this.name(name) : name.replace(/(^|[\s-])\w/g, (c) => c.toUpperCase()) }));
  }
}
