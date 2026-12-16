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

  private targetValue(): number {
    if (this.target) return evalTarget(this.char.getData(), this.target);
    return parseInt(this.value, 10) || 0;
  }

  doRoll() {
    const value = parseInt(this.value, 10) || 0;
    const byValue = this.rollvalue === true || this.rollvalue === 'true';
    const notation = byValue ? this.gr.notationFor(value, this.dice) : (this.roll || this.dice);
    const target = byValue ? value : this.targetValue();

    // d100 games: bonus (+) or penalty (−) dice the sheet set for this roll, as extra tens dice.
    const rule = this.gr.rollRule;
    const bonus = rule.mode === 'percentile' && rule.bonusDiceAt ? Math.max(-2, Math.min(2, Math.trunc(Number(this.char.getField(rule.bonusDiceAt)) || 0))) : 0;

    this.dt.initialize();
    this.dt.result.pipe(take(1)).subscribe(result => {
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
