import { ChangeDetectorRef, Component, inject, OnDestroy, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { t } from '../i18n/i18n';
import { DiceTowerService } from '../dice-tower.service';
import { cryptoD } from '../roll-v5';
import {
  canReroll, clamp, facesOf, int, judgeRisk, MAX_EXPLOSIONS, MAX_POOL, perks, poolOf, rerollRisk, RiskDie, RiskResult, RiskSetup, setsLine,
  SKILLS, spiralEffects, suggestReroll, TRAITS,
} from './s7';
import './s7-strings';

export interface S7RollData {
  /** `hero`: Trait + Skill; `villain`: the Villainy (Strength + Influence). */
  mode: 'hero' | 'villain';
  trait?: string;
  skill?: string;
  /** Reads a sheet path as the sheet has it now. */
  get: (path: string) => any;
  /** Writes a sheet path (the Hero Points spent); false or missing: read-only. */
  set?: (path: string, value: any) => boolean;
  /** A requested roll's words (the live table), else the Trait and Skill. */
  title?: string;
  /** At the live table: the result goes to the log (the dialog says so). */
  send?: boolean;
  diceSet?: string;
  /** Each roll as it lands, and again after a die is rolled again. */
  onRolled?: (r: S7Rolled) => void;
}

export interface S7Rolled {
  result: RiskResult;
  raises: number;
  /** `8d10` (explosions included), the faces in order: what the log keeps. */
  dice: string;
  faces: number[];
  /** "Finesse + Aim" (or the request's words). */
  what: string;
  /** "Finesse + Aim: 3 Raises (10 · 5+5 · 7+2+2)". */
  line: string;
  sets: string;
  heroPointsSpent: number;
}

const DICE_TIMEOUT_MS = 9000;

/** Opens the 7th Sea Raises dialog. */
export function openS7Roll(dialog: MatDialog, data: S7RollData): MatDialogRef<S7RaisesDialog, S7Rolled | undefined> {
  return dialog.open(S7RaisesDialog, {
    data, autoFocus: 'dialog', maxWidth: 'min(620px, calc(100vw - 16px))', width: '620px',
    panelClass: 's7r-pane', backdropClass: 's7r-backdrop', ariaLabelledBy: 's7r-title',
  });
}

/**
 * A Risk in 7th Sea (second edition): pick the Trait and Skill the game master names, add bonus
 * dice (Hero Points, a helper, others), roll, and see the dice grouped into Raises the best way
 * (sets of 10, or 15 after a Danger Point; two Raises for a set 5 over with a Skill at 4), with
 * exploding 10s (a Skill at 5, three Dramatic Wounds) and one die rolled again (a Skill at 3).
 * A Villain rolls its Villainy, two dice more for each Danger Point.
 */
@Component({
  selector: 'app-s7-raises',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  template: `
<div class="s7r">
  <h2 mat-dialog-title id="s7r-title">{{ heading }}</h2>
  <mat-dialog-content>
    <ng-container *ngIf="phase !== 'result'">
      <p class="s7r-intro" *ngIf="data.mode === 'hero'">{{ 's7r.intro' | t }}</p>
      <div class="s7r-pick" *ngIf="data.mode === 'hero'">
        <label class="s7r-field"><span>{{ 's7r.trait' | t }}</span>
          <select name="s7r-trait" [(ngModel)]="trait" data-s7r-trait>
            <option *ngFor="let k of traits" [ngValue]="k">{{ ('s7.trait.' + k) | t }} ({{ num('system.traits.' + k) }})</option>
          </select></label>
        <label class="s7r-field"><span>{{ 's7r.skill' | t }}</span>
          <select name="s7r-skill" [(ngModel)]="skill" data-s7r-skill>
            <option [ngValue]="''">{{ 's7r.noSkill' | t }}</option>
            <option *ngFor="let k of skills" [ngValue]="k">{{ ('s7.skill.' + k) | t }} ({{ num('system.skills.' + k) }})</option>
          </select></label>
      </div>

      <div class="s7r-pool" role="status">
        <span class="s7r-label">{{ 's7r.pool' | t }}</span>
        <strong class="s7r-pool-n" data-s7r-pool>{{ pool }}</strong>
        <span class="s7r-pool-sum">{{ parts }}</span>
        <small class="s7r-auto">{{ 's7r.auto' | t }} {{ autoWords }}</small>
        <small class="s7r-warn" *ngIf="helpless">{{ 's7r.helplessNote' | t }}</small>
      </div>

      <div class="s7r-knobs">
        <div class="s7r-knob" *ngIf="data.mode === 'hero'">
          <span class="s7r-label" id="s7r-hp-l">{{ 's7r.hp' | t }}</span>
          <div class="s7r-step" role="group" aria-labelledby="s7r-hp-l">
            <button type="button" mat-stroked-button (click)="hp = hp - 1" [disabled]="hp <= 0" [attr.aria-label]="'s7.less' | t: { name: ('s7.heroPoints' | t) }">−</button>
            <output data-s7r-hp>{{ hp }}</output>
            <button type="button" mat-stroked-button (click)="hp = hp + 1" [disabled]="hp >= hpHave || pool >= maxPool" [attr.aria-label]="'s7.more' | t: { name: ('s7.heroPoints' | t) }" data-s7r-hp-plus>+</button>
          </div>
          <small>{{ hpHave ? ('s7r.hpHave' | t: { n: hpHave }) : ('s7r.hpNone' | t) }}</small>
        </div>
        <div class="s7r-knob" *ngIf="data.mode === 'villain'">
          <span class="s7r-label" id="s7r-dp-l">{{ 's7r.dangerV' | t }}</span>
          <div class="s7r-step" role="group" aria-labelledby="s7r-dp-l">
            <button type="button" mat-stroked-button (click)="dangerPoints = dangerPoints - 1" [disabled]="dangerPoints <= 0" aria-label="−">−</button>
            <output data-s7r-dp>{{ dangerPoints }}</output>
            <button type="button" mat-stroked-button (click)="dangerPoints = dangerPoints + 1" [disabled]="pool >= maxPool" aria-label="+">+</button>
          </div>
        </div>
        <div class="s7r-knob">
          <span class="s7r-label" id="s7r-other-l">{{ 's7r.other' | t }}</span>
          <div class="s7r-step" role="group" aria-labelledby="s7r-other-l">
            <button type="button" mat-stroked-button (click)="other = other - 1" [disabled]="pool <= 0" aria-label="−">−</button>
            <output data-s7r-other>{{ other > 0 ? '+' + other : other }}</output>
            <button type="button" mat-stroked-button (click)="other = other + 1" [disabled]="pool >= maxPool" aria-label="+">+</button>
          </div>
        </div>
      </div>
      <label class="s7r-check" *ngIf="data.mode === 'hero'"><input type="checkbox" name="s7r-helped" [(ngModel)]="helped" data-s7r-helped><span>{{ 's7r.helped' | t }}</span></label>
      <label class="s7r-check" *ngIf="data.mode === 'villain'"><input type="checkbox" name="s7r-vsdw" [(ngModel)]="vsDramatic"><span>{{ 's7r.vsDramatic' | t }}</span></label>
      <label class="s7r-check"><input type="checkbox" name="s7r-danger" [(ngModel)]="danger" data-s7r-danger><span>{{ 's7r.danger' | t }}</span></label>
      <small class="s7r-note">{{ 's7r.dangerHelp' | t }}</small>
    </ng-container>

    <section *ngIf="phase === 'result' && result" class="s7r-result" aria-live="polite">
      <div class="s7r-verdict" [class.s7r-zero]="!result.grouping.raises" data-s7r-verdict>
        <strong data-s7r-raises>{{ 's7r.raises' | t: { n: result.grouping.raises } }}</strong>
        <span>{{ 's7r.setsNeed' | t: { t: result.target } }}</span>
      </div>
      <ol class="s7r-sets">
        <li *ngFor="let s of result.grouping.sets; let si = index" class="s7r-set" [class.s7r-two]="s.raises === 2" [attr.aria-label]="('s7r.set' | t: { i: si + 1 }) + ': ' + s.sum">
          <ng-container *ngFor="let i of s.idx"><ng-container *ngTemplateOutlet="die; context: { i: i }"></ng-container></ng-container>
          <span class="s7r-sum">= {{ s.sum }}<em *ngIf="s.raises === 2"> · {{ 's7r.two' | t }}</em></span>
        </li>
      </ol>
      <div class="s7r-left" *ngIf="result.grouping.unused.length">
        <div class="s7r-unused"><ng-container *ngFor="let i of result.grouping.unused"><ng-container *ngTemplateOutlet="die; context: { i: i }"></ng-container></ng-container></div>
        <small>{{ 's7r.unused' | t: { n: result.grouping.unused.length } }}</small>
      </div>
      <p class="s7r-note" *ngIf="!result.grouping.raises">{{ 's7r.zero' | t }}</p>
      <p class="s7r-note">{{ 's7r.legend' | t }}</p>
      <div class="s7r-reroll" *ngIf="rerollOpen">
        <small>{{ 's7r.rerollHelp' | t }}</small>
        <button type="button" mat-stroked-button (click)="rerollChosen()" [disabled]="chosen === null" data-s7r-reroll>{{ 's7r.reroll' | t }}<ng-container *ngIf="chosen !== null"> ({{ result.dice[chosen].face }})</ng-container></button>
      </div>
      <p class="s7r-note" *ngIf="spentNote" role="status">{{ spentNote }}</p>
      <p class="s7r-note" *ngIf="data.send" role="status">{{ 's7r.sent' | t }}</p>
    </section>

    <ng-template #die let-i="i">
      <button type="button" class="s7r-die" [class.s7r-ten]="result!.dice[i].face === 10" [class.s7r-x]="result!.dice[i].exploded" [class.s7r-chosen]="chosen === i"
        [disabled]="!rerollOpen" [attr.aria-pressed]="rerollOpen ? chosen === i : null" (click)="choose(i)"
        [attr.aria-label]="('s7r.die' | t: { i: i + 1, face: result!.dice[i].face }) + (result!.dice[i].exploded ? ' · ' + ('s7r.exploded' | t) : '') + (result!.dice[i].rerolled ? ' · ' + ('s7r.rerolled' | t) : '')">
        <span class="s7r-face">{{ result!.dice[i].face }}</span>
        <span class="s7r-tag" aria-hidden="true">{{ result!.dice[i].exploded ? '✦' : result!.dice[i].rerolled ? '↻' : '' }}</span>
      </button>
    </ng-template>
  </mat-dialog-content>
  <mat-dialog-actions align="end">
    <ng-container *ngIf="phase !== 'result'">
      <button mat-button type="button" (click)="ref.close()">{{ 's7r.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" (click)="go()" [disabled]="pool <= 0 || phase === 'rolling'" data-s7r-go>{{ phase === 'rolling' ? ('s7r.rolling' | t) : ('s7r.go' | t: { n: pool }) }}</button>
    </ng-container>
    <ng-container *ngIf="phase === 'result'">
      <button mat-button type="button" *ngIf="!data.send" (click)="phase = 'setup'">{{ 's7r.change' | t }}</button>
      <button mat-flat-button color="primary" type="button" (click)="ref.close(rolled)" data-s7r-close>{{ 's7r.close' | t }}</button>
    </ng-container>
  </mat-dialog-actions>
</div>`,
  styles: [`
.s7r-rolling .s7r-pane, .s7r-rolling .s7r-backdrop { opacity: 0; pointer-events: none; }
.s7r-intro { margin: 0 0 10px; color: var(--ink-2); }
.s7r small, .s7r-note { font-weight: 400; color: var(--ink-3); }
.s7r-note { display: block; margin: 6px 0 0; font-size: 13px; }
.s7r-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 8px; margin-bottom: 8px; }
.s7r-field { display: flex; flex-direction: column; gap: 4px; font-weight: 700; }
.s7r-field select { min-height: 40px; font: inherit; font-weight: 400; }
.s7r-check { display: flex; align-items: center; gap: 8px; min-height: 36px; font-weight: 600; }
.s7r-check input { width: 18px; height: 18px; accent-color: #8a1c1c; flex: none; }
.s7r-knobs { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin: 10px 0; }
.s7r-knob { display: flex; flex-direction: column; gap: 4px; }
.s7r-label { font-weight: 700; }
.s7r-step { display: flex; align-items: center; gap: 6px; }
.s7r-step button { min-width: 44px; padding: 0; font-size: 20px; font-weight: 700; color: var(--ink); }
.s7r-step output { min-width: 3em; text-align: center; font-size: 17px; font-weight: 700; }
.s7r-pool, .s7r-verdict { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 8px 10px; border-radius: 8px; margin: 0 0 10px; }
.s7r-pool { background: var(--paper-sunk); }
.s7r-pool-n { font-size: 28px; line-height: 1; }
.s7r-pool-sum { color: var(--ink-2); }
.s7r-auto, .s7r-warn { flex-basis: 100%; }
.s7r-warn { color: var(--stamp); font-weight: 600; }
.s7r-verdict { border: 1px solid var(--line); background: var(--ok-wash); }
.s7r-verdict strong { font-size: 24px; color: var(--ok); }
.s7r-verdict.s7r-zero { background: var(--stamp-wash); } .s7r-verdict.s7r-zero strong { color: var(--stamp); }
.s7r-sets { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.s7r-set { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 6px; border: 1px solid var(--line); border-radius: 10px; }
.s7r-set.s7r-two { border-color: var(--gold-deep); background: var(--gold-wash); }
.s7r-sum { font-weight: 700; margin-left: 4px; } .s7r-sum em { font-style: normal; color: var(--gold-ink); }
.s7r-left { display: flex; flex-direction: column; gap: 4px; margin: 6px 0; }
.s7r-unused { display: flex; flex-wrap: wrap; gap: 6px; opacity: .85; }
.s7r-die { position: relative; width: 46px; height: 46px; border-radius: 10px; border: 2px solid var(--line-strong); background: var(--paper-sunk); color: var(--ink); display: inline-flex; align-items: center; justify-content: center; font: inherit; cursor: pointer; }
.s7r-die:disabled { cursor: default; }
.s7r-face { font-size: 20px; font-weight: 700; }
.s7r-tag { position: absolute; top: 1px; right: 4px; font-size: 11px; font-weight: 700; }
.s7r-ten { border-color: #8a1c1c; box-shadow: inset 0 0 0 2px #8a1c1c; }
.s7r-x { border-style: dashed; }
.s7r-chosen { outline: 3px dashed var(--focus); }
.s7r-reroll { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 8px; }
`],
})
export class S7RaisesDialog implements OnDestroy {
  readonly data = inject<S7RollData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<S7RaisesDialog>);
  private dt = inject(DiceTowerService);
  private cd = inject(ChangeDetectorRef);

  readonly traits = TRAITS;
  readonly skills = SKILLS;
  readonly maxPool = MAX_POOL;
  trait: string = (TRAITS as readonly string[]).includes(this.data.trait || '') ? this.data.trait! : this.bestTrait();
  skill: string = (SKILLS as readonly string[]).includes(this.data.skill || '') ? this.data.skill! : '';
  hp = 0;
  helped = false;
  other = 0;
  danger = false;
  dangerPoints = 0;
  vsDramatic = false;
  phase: 'setup' | 'rolling' | 'result' = 'setup';
  result?: RiskResult;
  rolled?: S7Rolled;
  chosen: number | null = null;
  spentNote = '';

  ngOnDestroy() { document.body.classList.remove('s7r-rolling'); }

  num(path: string): number {
    const n = Number(this.data.get(path));
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
  }

  /** With no Trait named (a Skill asked for), the highest one is a start. */
  private bestTrait(): string {
    return [...TRAITS].sort((a, b) => this.num('system.traits.' + b) - this.num('system.traits.' + a))[0];
  }

  get dramatic(): number { return this.num('system.dramaticWounds'); }
  get helpless(): boolean { return this.data.mode === 'hero' && spiralEffects(this.dramatic, clamp(int(this.data.get('system.dramaticMax'), 4), 1, 8)).helpless; }
  get hpHave(): number { return this.num('system.heroPoints'); }
  get skillRank(): number { return this.skill ? this.num('system.skills.' + this.skill) : 0; }

  get setup(): RiskSetup {
    if (this.data.mode === 'villain') {
      const base = this.num('system.villain.strength') + this.num('system.villain.influence');
      return { base, heroPoints: 0, helped: false, other: this.other + this.dangerPoints * 2 + (this.vsDramatic ? 2 : 0), dramaticDie: false, explode: false, reroll: false, fifteens: false, danger: this.danger };
    }
    const p = perks(this.skillRank);
    const sp = spiralEffects(this.dramatic);
    return {
      trait: this.trait, skill: this.skill, base: this.num('system.traits.' + this.trait) + this.skillRank,
      heroPoints: this.hp, helped: this.helped, other: this.other, dramaticDie: sp.bonusDie,
      explode: p.explode || sp.explode, reroll: p.reroll, fifteens: p.fifteens, danger: this.danger,
    };
  }

  get pool(): number { return poolOf(this.setup); }

  get what(): string {
    if (this.data.mode === 'villain') return t('s7.villainy');
    const tr = t('s7.trait.' + this.trait);
    return this.skill ? `${tr} + ${t('s7.skill.' + this.skill)}` : tr;
  }

  get heading(): string {
    if (this.data.mode === 'villain') return t('s7r.villainTitle', { name: String(this.data.get('name') || t('s7.kind.villain')) });
    return t('s7r.titleOf', { what: this.data.title || this.what });
  }

  /** "Finesse 3 + Aim 2 + 1 Hero Point + 3 (help)". */
  get parts(): string {
    const s = this.setup;
    if (this.data.mode === 'villain') {
      const p = [`${t('s7.villainy')} ${s.base}`];
      if (this.dangerPoints) p.push(`${this.dangerPoints * 2}`);
      if (this.vsDramatic) p.push('2');
      if (this.other) p.push(`${this.other}`);
      return p.join(' + ').replace(/\+ -/g, '− ');
    }
    const p = [`${t('s7.trait.' + this.trait)} ${this.num('system.traits.' + this.trait)}`];
    if (this.skill) p.push(`${t('s7.skill.' + this.skill)} ${this.skillRank}`);
    if (this.hp) p.push(t('s7r.hpN', { n: this.hp }));
    if (this.helped) p.push('3');
    if (s.dramaticDie) p.push('1');
    if (this.other) p.push(`${this.other}`);
    return p.join(' + ').replace(/\+ -/g, '− ');
  }

  get autoWords(): string {
    const s = this.setup;
    const w: string[] = [];
    if (s.dramaticDie) w.push(t('s7r.auto.dw'));
    if (s.explode) w.push(t('s7r.auto.explode'));
    if (s.reroll) w.push(t('s7r.auto.reroll'));
    if (s.fifteens) w.push(t('s7r.auto.fifteens', { s: (s.danger ? 15 : 10) + 5 }));
    return w.length ? w.join(' · ') : t('s7r.auto.none');
  }

  get rerollOpen(): boolean {
    return this.phase === 'result' && !!this.result && canReroll(this.result, 0);
  }

  choose(i: number) {
    if (!this.rerollOpen) return;
    this.chosen = this.chosen === i ? null : i;
  }

  async go() {
    const s = this.setup;
    const n = this.pool;
    if (n <= 0 || this.phase === 'rolling') return;
    this.phase = 'rolling';
    this.spentNote = '';
    // the Hero Points go the moment the dice are rolled
    if (this.data.mode === 'hero' && this.hp > 0 && this.data.set) {
      const left = Math.max(0, this.hpHave - this.hp);
      if (this.data.set('system.heroPoints', left)) this.spentNote = t('s7r.hpSpent', { n: this.hp });
    }
    const spent = this.hp;
    this.hp = 0;
    const [faces] = await this.faces([n]);
    const dice: RiskDie[] = faces.map((face) => ({ face }));
    if (s.explode) {
      let tens = faces.filter((x) => x === 10).length;
      let added = 0;
      while (tens > 0 && added < MAX_EXPLOSIONS) {
        const k = Math.min(tens, MAX_EXPLOSIONS - added);
        const [more] = await this.faces([k]);
        dice.push(...more.map((face) => ({ face, exploded: true })));
        added += k;
        tens = more.filter((x) => x === 10).length;
      }
    }
    this.land(judgeRisk(dice, s), spent);
  }

  async rerollChosen() {
    if (!this.result || this.chosen === null || !canReroll(this.result, this.chosen)) return;
    const i = this.chosen;
    this.phase = 'rolling';
    const fresh: number[] = [];
    const [[first]] = await this.faces([1]);
    fresh.push(first);
    if (this.result.explode && first === 10) {
      let last = first;
      while (last === 10 && fresh.length < MAX_EXPLOSIONS) { const [[x]] = await this.faces([1]); fresh.push(x); last = x; }
    }
    let k = 0;
    this.land(rerollRisk(this.result, i, () => (k < fresh.length ? fresh[k++] : cryptoD(10))), this.rolled?.heroPointsSpent || 0);
  }

  private land(r: RiskResult, spent: number) {
    this.result = r;
    this.phase = 'result';
    this.chosen = r.rerolledAt === undefined ? suggestReroll(r) : null;
    const sets = setsLine(r, '×2');
    const raises = r.grouping.raises;
    const words = t('s7r.raises', { n: raises });
    this.rolled = {
      result: r, raises, dice: `${Math.min(99, r.dice.length)}d10`, faces: facesOf(r).slice(0, 99), what: this.what,
      line: t('s7r.line', { what: this.what, raises: words, sets: sets || '—' }), sets, heroPointsSpent: spent,
    };
    this.cd.markForCheck();
    try { this.data.onRolled?.(this.rolled); } catch (e) { console.error('7th Sea roll handler', e); }
  }

  /** Faces for groups of d10, from the dice box or WebCrypto. */
  private async faces(groups: number[]): Promise<number[][]> {
    document.body.classList.add('s7r-rolling');
    let got: number[][] | undefined;
    try {
      this.dt.initialize();
      got = await Promise.race([
        this.dt.rollGroups(groups.map((qty) => ({ qty, sides: 10 })), this.data.diceSet || 'default'),
        new Promise<undefined>((res) => setTimeout(() => res(undefined), DICE_TIMEOUT_MS)),
      ]);
    } catch { /* WebCrypto below */ } finally {
      document.body.classList.remove('s7r-rolling');
    }
    setTimeout(() => this.dt.close(), 700);
    const ok = got && got.length === groups.length && got.every((f, i) => f.length === groups[i] && f.every((v) => Number.isInteger(v) && v >= 1 && v <= 10));
    if (ok) return got!;
    this.dt.close();
    return groups.map((n) => Array.from({ length: n }, () => cryptoD(10)));
  }
}
