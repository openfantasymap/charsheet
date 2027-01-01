import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '../i18n/t.pipe';
import { lang, t } from '../i18n/i18n';
import { cryptoD, words } from '../roll-2d20';
import { RollRule } from '../roll-eval';
import { canPush, clampPool, diceThrown, judgePool, MAX_POOL, onesOf, PoolOption, poolOptions, PushRule, pushCost, pushCostBefore, pushedLine, pushFaces, pushLabel, pushOf } from './team-pool';
import './team-strings';

export interface TeamPoolData {
  title: string;
  rule: RollRule;
  sheet?: any;
  /** What may be rolled, when it isn't the rule's `choose` on a sheet (an essential sheet's stats, one rating). */
  options?: PoolOption[];
  /** A line above the dice (what the pool is made of: "−1 die for physical Conditions"). */
  note?: string;
  /** The post the player's character holds on the sheet (preselected). */
  mine?: string;
  /** Faces already rolled (a sheet's roll button, on the 3D dice): the dialog opens on the result, to push it. */
  faces?: number[];
  /** false: a roll on the sheet, not one the table asked for (nothing is said about sending). */
  send?: boolean;
  /** The push's Darkness point is added by itself (the ship's switch, team/darkness.ts): say so. */
  autoDarkness?: boolean;
  /**
   * A Condition push (Vaesen): the roll's track (`physical`, `mental`; '' when the roll is on none)
   * and, when the one rolling may change the sheet, `mark`: marks the track's next Condition (or
   * Broken) and says which, for the words and the log.
   */
  condition?: { track: string; mark?: () => { label: string; broken?: boolean } | null };
  /** Throws `n` six-sided dice on the 3D dice; undefined when it can't (WebCrypto then). */
  throwDice?: (n: number) => Promise<number[] | undefined>;
  /**
   * The roll, and again after a push. `what`: the choice rolled, when there were several (a ship's
   * post); `line`: the push, for the table's log.
   */
  onRolled: (r: ReturnType<typeof judgePool>, info: { what?: string; line?: string; ones?: number }) => void;
}

export function openTeamPool(dialog: MatDialog, data: TeamPoolData): MatDialogRef<TeamPoolDialog> {
  return dialog.open(TeamPoolDialog, { data, autoFocus: 'dialog', maxWidth: 'min(520px, calc(100vw - 16px))', width: '520px', ariaLabelledBy: 'tp-title' });
}

/**
 * A dice-pool roll: a team sheet's asked by the master (a Coriolis ship's post, a crew's tier), an
 * essential sheet's Year Zero stat, a Year Zero roll button's result. Pick what to roll with, add
 * or take dice, roll six-sided dice; the result goes to the table at once. A Year Zero roll (a
 * rule with `push`, team-pool.ts `pushOf`) may then be pushed once: every die that isn't a 6 is
 * rolled again, both rolls shown, the 1s counted, the game's cost said; the pushed roll is sent too.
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
      <p class="tp-intro" *ngIf="data.note" data-tp-note>{{ data.note }}</p>
      <p *ngIf="!options.length">{{ 'team.pool.none' | t }}</p>
      <fieldset class="tp-pick" *ngIf="options.length > 1">
        <legend>{{ 'team.pool.pick' | t }}</legend>
        <label class="tp-opt" *ngFor="let o of options" [class.on]="o.key === picked" [attr.data-tp-option]="o.key">
          <input type="radio" name="tp-pick" [value]="o.key" [checked]="o.key === picked" (change)="pick(o)">
          <span class="tp-opt-name">{{ o.label }}<small *ngIf="o.key === data.mine"> · {{ 'team.pool.yours' | t }}</small></span>
          <small class="tp-opt-parts" *ngIf="o.parts">{{ o.parts }} =</small><b class="tp-opt-n">{{ o.dice }}</b>
        </label>
      </fieldset>
      <p class="tp-one" *ngIf="options.length === 1" [attr.data-tp-option]="options[0].key"><span>{{ options[0].label }}</span> <span><small class="tp-opt-parts" *ngIf="options[0].parts" data-tp-parts>{{ options[0].parts }} = </small><b>{{ options[0].dice }}</b></span></p>
      <div class="tp-dice" *ngIf="options.length">
        <span id="tp-dice-l">{{ 'team.pool.dice' | t }}</span>
        <button mat-stroked-button type="button" (click)="setDice(dice - 1)" [disabled]="dice <= 0" [attr.aria-label]="'team.pool.less' | t">−</button>
        <b class="tp-n" aria-live="polite" aria-labelledby="tp-dice-l" data-tp-dice>{{ dice }}</b>
        <small class="tp-opt-parts" *ngIf="extra" data-tp-extra>({{ extra }})</small>
        <button mat-stroked-button type="button" (click)="setDice(dice + 1)" [disabled]="dice >= max" [attr.aria-label]="'team.pool.more' | t">+</button>
      </div>
      <p class="tp-hint" *ngIf="options.length">{{ 'team.pool.diceHelp' | t }}<ng-container *ngIf="dice === 0 && data.rule.mode === 'highest'"> {{ 'team.pool.zero' | t }}</ng-container></p>
      <p class="tp-hint" *ngIf="options.length && push">{{ 'yze.pushHelp' | t }}<ng-container *ngIf="costBefore"> {{ costBefore }}</ng-container></p>
    </ng-container>
    <div *ngIf="faces" class="tp-result" role="status" data-tp-result>
      <p class="tp-what" data-tp-what>{{ pickedLabel }}<ng-container *ngIf="pickedLabel"> · </ng-container>{{ 'team.pool.thrown' | t: { n: faces.length } }}</p>
      <p class="tp-row" *ngIf="pushed">{{ 'yze.first' | t }}</p>
      <div class="tp-faces" [class.tp-before]="pushed" data-tp-faces><span class="tp-face" *ngFor="let f of faces; let i = index" [class.hit]="hit(f, i)">{{ f }}</span></div>
      <ng-container *ngIf="pushed">
        <p class="tp-row">{{ 'yze.pushed' | t }}<ng-container *ngIf="ownPushName"> · {{ pushName }}</ng-container></p>
        <div class="tp-faces" data-tp-pushed>
          <span class="tp-face-wrap" *ngFor="let f of pushed; let i = index"><span class="tp-face" [class.hit]="f >= six" [class.again]="again.includes(i)">{{ f }}</span>
            <small>{{ (again.includes(i) ? 'yze.rerolled' : 'yze.kept') | t }}</small></span></div>
      </ng-container>
      <p class="tp-read" data-tp-read>{{ read }}</p>
      <p class="tp-cost" *ngIf="pushed && cost" data-tp-cost>{{ cost }}</p>
      <div class="tp-push" *ngIf="push && !pushed && pushable">
        <p class="tp-hint">{{ 'yze.pushHelp' | t }}<ng-container *ngIf="costBefore"> {{ costBefore }}</ng-container></p>
        <button mat-stroked-button color="primary" type="button" (click)="doPush()" [disabled]="busy" data-tp-push>{{ 'yze.pushBtn' | t: { label: pushName, n: toPush } }}</button>
      </div>
      <p class="tp-hint" *ngIf="push && !pushed && !pushable">{{ 'yze.allSixes' | t }}</p>
      <p class="tp-hint" *ngIf="data.send !== false">{{ (pushed ? 'yze.sentAgain' : push && pushable ? 'team.pool.sentPushable' : 'team.pool.sent') | t }}</p>
    </div>
  </mat-dialog-content>
  <mat-dialog-actions align="end">
    <ng-container *ngIf="!faces">
      <button mat-button type="button" mat-dialog-close>{{ 'team.pool.cancel' | t }}</button>
      <button mat-flat-button color="primary" type="button" (click)="roll()" [disabled]="!options.length || busy" data-tp-roll>{{ (data.send === false ? 'team.pool.rollOnly' : 'team.pool.roll') | t: { n: thrown } }}</button>
    </ng-container>
    <button *ngIf="faces" mat-flat-button color="primary" type="button" mat-dialog-close [disabled]="busy" data-tp-close>{{ 'team.pool.close' | t }}</button>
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
    .tp-one { display: flex; justify-content: space-between; gap: 10px; font-weight: 700; }
    .tp-dice { display: flex; align-items: center; gap: 10px; margin-top: 12px; font-weight: 700; }
    .tp-dice button { min-width: 44px; min-height: 44px; font-size: 20px; }
    .tp-n { font-size: 26px; min-width: 2ch; text-align: center; }
    .tp-faces { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
    .tp-face { display: grid; place-items: center; width: 40px; height: 40px; box-sizing: border-box; border: 2px solid var(--line-strong, #bbb); border-radius: 8px; font: 800 20px/1 system-ui, sans-serif; }
    .tp-face.hit { border-color: var(--gold-ink, #8a6a12); background: var(--gold-ink, #8a6a12); color: var(--paper, #fff); }
    .tp-face.again:not(.hit) { border-style: dashed; }
    .tp-before .tp-face { width: 32px; height: 32px; font-size: 16px; opacity: .75; }
    .tp-face-wrap { display: grid; justify-items: center; gap: 2px; }
    .tp-face-wrap small { font-size: 11px; color: var(--ink-3, #666); }
    .tp-row { margin: 10px 0 0; font-weight: 700; }
    .tp-what { margin: 0; color: var(--ink-3, #666); }
    .tp-read { font-size: 18px; font-weight: 700; }
    .tp-cost { font-weight: 700; color: var(--danger, #9b2c1f); }
    .tp-push { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line, #ddd); }
    .tp-push button { min-height: 44px; white-space: normal; }
  `],
})
export class TeamPoolDialog {
  data: TeamPoolData = inject(MAT_DIALOG_DATA);
  readonly max = MAX_POOL;
  readonly six = 6;
  options: PoolOption[] = this.data.options || poolOptions(this.data.rule as any, this.data.sheet, lang());
  picked = (this.options.find((o) => o.key === this.data.mine) || this.options[0])?.key || '';
  dice = this.options.find((o) => o.key === this.picked)?.dice ?? 0;
  faces: number[] | null = null;
  read = '';
  /** The game's push (Year Zero), or null. */
  readonly push: PushRule | null = pushOf(this.data.rule);
  pushed: number[] | null = null;
  again: number[] = [];
  cost = '';
  busy = false;
  private judged?: ReturnType<typeof judgePool>;

  constructor() {
    // a sheet's roll button rolled already: show it, ready to push (it was sent as the sheet sends rolls)
    if (this.data.faces?.length) this.land(this.data.faces.map((f) => clampFace(f)), false);
  }

  get intro(): string { return words(this.data.rule?.['intro'], lang()); }
  get thrown(): number { return diceThrown(this.data.rule, this.dice); }
  /** "4 + 1": the dice added (or taken) to the picked one's own. */
  get extra(): string {
    const base = this.options.find((o) => o.key === this.picked)?.dice ?? this.dice;
    const d = this.dice - base;
    return d ? `${base} ${d > 0 ? '+' : '−'} ${Math.abs(d)}` : '';
  }
  private get what(): string | undefined { return this.options.length > 1 ? this.pickedLabel : undefined; }
  get pickedLabel(): string { return this.options.find((o) => o.key === this.picked)?.label || ''; }
  get pushName(): string { return pushLabel(this.push); }
  /** The game's own word for the push ("Pray to the Icons"), not the generic "Push the roll" (said once is enough). */
  get ownPushName(): boolean { return this.pushName !== t('yze.push'); }
  get pushable(): boolean { return !!this.faces && canPush(this.faces); }
  get toPush(): number { return (this.faces || []).filter((f) => f < this.six).length; }
  /** What pushing will cost, said before the push. */
  get costBefore(): string { return pushCostBefore(this.push, this.data.condition?.track || ''); }

  pick(o: PoolOption) { this.picked = o.key; this.dice = o.dice; }
  setDice(n: number) { this.dice = clampPool(n); }

  /** A die that counts: a success (pool), the one that decides (highest). */
  hit(f: number, i: number): boolean {
    if (this.data.rule.mode !== 'highest') return f >= (this.data.rule.threshold ?? 6);
    return !!this.judged && !this.pushed && f === this.judged.value && this.faces!.indexOf(f) === i;
  }

  /** `n` six-sided dice: on the 3D dice when the page has them, else WebCrypto. */
  private async throwN(n: number): Promise<number[]> {
    const got = this.data.throwDice ? await this.data.throwDice(n).catch(() => undefined) : undefined;
    return got && got.length === n ? got.map(clampFace) : Array.from({ length: n }, () => cryptoD(6));
  }

  private readOf(r: ReturnType<typeof judgePool>, after?: number[]): string {
    const outcome = t(`team.pool.outcome.${r.outcome}`);
    if (this.data.rule.mode === 'highest') return `${t('team.pool.highest', { n: r.value })}: ${outcome}`;
    const base = `${t('team.pool.successes', { n: r.value })}${r.critical ? ` · ${outcome}` : ''}`;
    // a Condition push (Vaesen): the 1s don't matter
    return after && this.push?.onPush !== 'condition' ? `${base} · ${t('yze.ones', { n: onesOf(after) })}` : base;
  }

  private land(faces: number[], tell: boolean) {
    const r = judgePool(this.data.rule, faces, this.dice);
    this.judged = r;
    this.faces = faces;
    this.read = this.readOf(r);
    if (tell) this.data.onRolled(r, { what: this.what });
  }

  async roll() {
    if (this.faces || this.busy) return;
    this.busy = true;
    try { this.land(await this.throwN(this.thrown), true); } finally { this.busy = false; }
  }

  /** The push: every die that isn't a 6 again, once; both rolls shown, the 1s counted, the pushed roll sent. */
  async doPush() {
    if (!this.faces || this.pushed || !this.push || this.busy || !this.pushable) return;
    this.busy = true;
    try {
      const fresh = await this.throwN(this.toPush);
      let k = 0;
      const p = pushFaces(this.faces, () => fresh[k++] ?? cryptoD(6), this.six);
      const r = judgePool(this.data.rule, p.faces, this.dice);
      this.pushed = p.faces;
      this.again = p.rerolled;
      this.read = this.readOf(r, p.faces);
      // a Condition push: the sheet's next Condition of the roll's track is marked (when it may be), and said
      const m = this.push.onPush === 'condition' ? this.data.condition?.mark?.() ?? null : null;
      const cond = this.push.onPush === 'condition' ? { track: this.data.condition?.track || '', ...(m ? { marked: m.label, broken: !!m.broken } : {}) } : undefined;
      this.cost = pushCost(this.push, onesOf(p.faces), !!this.data.autoDarkness, cond);
      this.data.onRolled(r, { what: this.what, line: pushedLine(this.push, this.faces, p.faces, lang(), !!this.data.autoDarkness, cond), ones: onesOf(p.faces) });
    } finally { this.busy = false; }
  }
}

const clampFace = (f: number) => Math.max(1, Math.min(6, Math.trunc(Number(f)) || 1));
