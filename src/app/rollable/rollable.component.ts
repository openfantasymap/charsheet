import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, ViewEncapsulation } from '@angular/core';
import { CharacterService } from '../character.service';
import { DiceTowerService } from '../dice-tower.service';
import { Subscription, take } from 'rxjs';
import { GamerulesService } from '../gamerules.service';
import { ConnectionService } from '../connection.service';
import { CommonModule } from '@angular/common';
import { evalTarget } from '../field-path';

/** A d10 from WebCrypto (the extra tens dice of a d100 roll). */
const d10 = () => { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return 1 + (a[0] % 10); };

/**
 * <charsheet-rollable field="system.attributes.control.value" roll="2d20"
 *     target="system.attributes.control.value + system.disciplines.command.value">
 *
 * - rollvalue="true": roll <field value> dice of type `dice` (dice pools).
 * - otherwise roll `roll` (or `dice` if `roll` is empty).
 * - the roll is evaluated against `target` (an expression) or, if absent, the field value.
 * - 2d20 games (rules mode `2d20`): `crit` (an expression) is the face at or under which a die
 *   scores two (a tag skill's rank); the difficulty, the number of dice and the complication range
 *   come from the sheet paths the rules name (`difficultyAt`, `diceAt`, `complicationAt`).
 * Values are read when the roll is made, so what was just typed in (or derived from it) counts.
 */
@Component({
  selector: 'charsheet-rollable',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './rollable.component.html',
  styleUrl: './rollable.component.scss',
  encapsulation: ViewEncapsulation.ShadowDom,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RollableComponent {
  fieldsub?: Subscription;

  @Input() field: string = "";
  @Input() roll: string = "";
  @Input() tags: string = "";
  @Input() target: string = "";
  @Input() rollvalue?: boolean | string = false;
  @Input() dice: string = "d20";
  /** 2d20: the critical range (an expression: `system.skills.small-guns.crit`). */
  @Input() crit: string = "";
  public value: string = "";

  highlight = false;

  constructor(
    private char: CharacterService,
    private dt: DiceTowerService,
    private gr: GamerulesService,
    private conn: ConnectionService,
    private cd: ChangeDetectorRef,
  ) {}

  ngOnInit() {
    this.value = this.char.getField(this.field);
    this.fieldsub = this.conn.observe(this.field).subscribe(data => {
      if (data.op === 'roll' || data.op === 'forceroll') {
        this.highlight = true;
        this.cd.markForCheck();
        setTimeout(() => { this.highlight = false; this.cd.markForCheck(); }, 1000);
        if (data.op === 'forceroll') setTimeout(() => this.doRoll(), 250);
      }
      if (data.op === 'set') {
        this.value = data.value;
        this.char.setField(this.field, data.value);
        this.cd.markForCheck();
      }
    });
  }

  /** An expression's number, its paths read as the sheet has them now (stored or derived). */
  private evalNow(expr: string): number {
    return evalTarget(this.char.getData(), expr, (p) => this.char.getField(p));
  }

  private targetValue(): number {
    if (this.target) return this.evalNow(this.target);
    return parseInt(this.value, 10) || 0;
  }

  /** A sheet number a 2d20 rule points at (`difficultyAt`...), or the default. */
  private sheetNumber(at: unknown, dflt: number, min: number, max: number): number {
    if (typeof at === 'number') return Math.max(min, Math.min(max, at));
    if (typeof at !== 'string' || !at) return dflt;
    const raw = this.char.getField(at);
    const n = parseInt(raw, 10);
    return raw === undefined || raw === null || raw === '' || !Number.isFinite(n) ? dflt : Math.max(min, Math.min(max, n));
  }

  doRoll() {
    // The field as it is now: a value typed in a moment ago, or one derived from others.
    const now = this.field ? this.char.getField(this.field) : undefined;
    if (now !== undefined && now !== null && typeof now !== 'object') this.value = now;
    const value = parseInt(this.value, 10) || 0;
    const byValue = this.rollvalue === true || this.rollvalue === 'true';
    let notation = byValue ? this.gr.notationFor(value, this.dice) : (this.roll || this.dice);
    const target = byValue ? value : this.targetValue();
    // 2d20: the dice bought, the critical range, the complication range, the difficulty.
    const r2 = this.gr.rollRule.mode === '2d20' ? this.gr.rollRule : null;
    const extra2d20: any = {};
    if (r2) {
      notation = `${this.sheetNumber(r2.diceAt, 2, 1, 5)}d20`;
      extra2d20.critAt = this.crit ? Math.max(1, this.evalNow(this.crit)) : (r2.critical?.value ?? 1);
      extra2d20.complicationAt = this.sheetNumber(r2.complicationAt, 20, 2, 20);
      extra2d20.difficulty = this.sheetNumber(r2.difficultyAt, 1, 0, 5);
    }

    // d100 games: bonus (+) or penalty (−) dice the sheet set for this roll, as extra tens dice.
    const rule = this.gr.rollRule;
    const bonus = rule.mode === 'percentile' && rule.bonusDiceAt ? Math.max(-2, Math.min(2, Math.trunc(Number(this.char.getField(rule.bonusDiceAt)) || 0))) : 0;

    this.dt.initialize();
    this.dt.result.pipe(take(1)).subscribe(result => {
      if (r2 && result) Object.assign(result, extra2d20);
      if (bonus && result) {
        result.bonus = bonus;
        result.rolls = [...(result.rolls ?? []), ...Array.from({ length: Math.abs(bonus) }, () => ({ value: d10(), sides: 10, bonus: true }))];
      }
      this.gr.evaluateRoll(result, target);
      this.gr.display(result);
      this.dt.rolled.emit({ field: this.field, result: result });
    });
    this.dt.roll(notation, this.char.getDice());
  }

  ngOnDestroy() {
    this.fieldsub?.unsubscribe();
  }
}
