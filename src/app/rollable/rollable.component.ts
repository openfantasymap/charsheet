import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, NgZone, ViewEncapsulation } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { CharacterService } from '../character.service';
import { DiceTowerService } from '../dice-tower.service';
import { Subscription, take } from 'rxjs';
import { GamerulesService } from '../gamerules.service';
import { ConnectionService } from '../connection.service';
import { CommonModule } from '@angular/common';
import { evalTarget } from '../field-path';
import { boxResult, pickFor, PickRule, words } from '../roll-2d20';
import { lang, t } from '../i18n/i18n';
import { open2d20 } from './roll-2d20.dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { evaluate } from '../roll-eval';
import { rollLine } from './roll-line';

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
 *   With a `pick` in the rules (roll-2d20.ts) the click opens the 2d20 dialog instead: the rating
 *   clicked is picked, the player picks its partner, the dice, the difficulty; a rollable with a
 *   `target` (a weapon's TN) rolls that target in the dialog. `pick="off"` keeps the one-click roll.
 * - sum="true": the roll (`roll`, e.g. "1d8+3") is a total, whatever the game's rule (damage).
 * - d20 games: advantage or disadvantage when the sheet's switch at `advantageAt`/`disadvantageAt`
 *   (rules) is on (2d20, the higher or lower kept; the switch goes off after the roll), and every
 *   roll adds the number at `modifierAt` (5e's Exhaustion).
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
  /** "off": this rollable keeps the one-click roll where the game has the 2d20 pick dialog. */
  @Input() pick: string = "";
  /** A dice pool made of several numbers (an expression: `attributes.dexterity + skills.athletics`): roll that many `dice`. */
  @Input() pool: string = "";
  /** Vampire 5e: "true" makes this a Rouse check (one die, Hunger up on a miss). */
  @Input() rouse: string = "";
  /** "true": the roll is a total (a weapon's damage, "1d8+3"), whatever the game's roll rule. */
  @Input() sum: string = "";
  /** Year Zero with Conditions (Vaesen): the Condition track the roll is on (`physical`, `mental`); left out, the pool's attribute says. */
  @Input() condition: string = "";
  /** "true": the roll's result is shown with the button's words in front. */
  @Input() label: string = "";
  public value: string = "";

  highlight = false;

  constructor(
    private char: CharacterService,
    private dt: DiceTowerService,
    private gr: GamerulesService,
    private conn: ConnectionService,
    private cd: ChangeDetectorRef,
    private dialog: MatDialog,
    private el: ElementRef<HTMLElement>,
    private zone: NgZone,
    private sb: MatSnackBar,
  ) {}

  /** The result in a toast: what was rolled (`label`), the dice kept with advantage, a damage roll's modifier. */
  private show(result: any, rule: any) {
    this.sb.open(rollLine(rule, result, this.label === 'true' ? this.shownLabel() : ''), 'OK', { duration: 6000 });
  }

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

  /** The 2d20 pick dialog (a template with `pick`): the clicked rating picked, the rest the player's. */
  private open2d20(pick: PickRule): void {
    const r2 = this.gr.rollRule;
    const fixed = this.target
      ? { target: this.evalNow(this.target), crit: this.crit ? this.evalNow(this.crit) : undefined, label: this.shownLabel() }
      : undefined;
    this.zone.run(() => open2d20(this.dialog, {
      pick, extra: r2.extra, fixed, fields: this.field ? [this.field] : [],
      get: (p) => this.char.getField(p),
      difficulty: this.sheetNumber(r2.difficultyAt, pick.difficulty ?? 1, 0, 5),
      // the sheet's dice when it keeps them; else the rule's own start (2d20; a ship's 1d20)
      dice: r2.diceAt ? this.sheetNumber(r2.diceAt, 2, pick.minDice === 1 ? 1 : 2, 5) : undefined,
      complicationAt: this.sheetNumber(r2.complicationAt ?? pick.complicationAt, typeof pick.complicationAt === 'number' ? pick.complicationAt : 20, 2, 20),
      diceSet: this.char.getDice(),
      onRolled: (r) => this.dt.rolled.emit({ field: this.field, label: this.shownLabel(), result: boxResult(r.result, r.line) }),
    }));
  }

  /** Vampire 5e: the roll dialog (its own chunk, loaded with the first roll). */
  private async openV5(): Promise<void> {
    const rule = this.gr.rollRule;
    const { openV5 } = await import('./roll-v5.dialog');
    const { poolParts } = await import('../roll-v5');
    const parts = poolParts(this.pool || this.field);
    this.zone.run(() => openV5(this.dialog, {
      mode: this.rouse === 'true' ? 'rouse' : 'pool', attribute: parts.attribute, skill: parts.skill,
      get: (p) => this.char.getField(p), set: (p, v) => this.char.setField(p, v), hungerAt: rule.hungerAt,
      diceSet: this.char.getDice(),
      onRolled: async (r) => {
        const { boxResultV5 } = await import('../roll-v5');
        this.dt.rolled.emit({ field: this.field || this.pool, label: this.shownLabel(), result: r.result ? boxResultV5(r.result, r.line) : { notation: '1d10', value: r.rouse?.face, line: r.line } });
      },
    }));
  }

  /** The button's words as shown: the page's language only, no icon name ("Pilot", not "casinoPilotPilota"). */
  private shownLabel(): string {
    const w = document.createTreeWalker(this.el.nativeElement, NodeFilter.SHOW_TEXT);
    let out = '';
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || p.closest('[aria-hidden="true"], .material-icons') || (p.checkVisibility && !p.checkVisibility())) continue;
      out += n.textContent;
    }
    return out.replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  /** A Year Zero roll's result (team/team-pool.dialog.ts, its own chunk): both rolls after a push, which is sent as a roll too. */
  private async openPush(result: any, dice: number): Promise<void> {
    const { openTeamPool } = await import('../team/team-pool.dialog');
    // a sheet that keeps the GM's Darkness points by itself (the Coriolis ship, its master's switch): the push adds one here
    const dark = this.gr.rollRule['push']?.onPush === 'darkness' && !this.char.readOnly && this.char.getField('system.darkness_auto') === true && this.char.getField('system.darkness') !== undefined;
    this.zone.run(() => openTeamPool(this.dialog, {
      title: this.shownLabel(), rule: this.gr.rollRule, send: false, options: [{ key: 'roll', label: '', dice }],
      faces: (result.rolls ?? []).map((r: any) => Number(r.value)),
      throwDice: (n) => this.dt.rollGroups([{ qty: n, sides: 6 }], this.char.getDice()).then((g) => g?.[0]),
      autoDarkness: dark,
      onRolled: (r, p) => {
        if (dark && p.line) this.char.setField('system.darkness', (Number(this.char.getField('system.darkness')) || 0) + 1);
        this.dt.rolled.emit({ field: this.field, label: this.shownLabel(), result: { notation: r.dice, value: r.value, line: p.line, rolls: r.results.map((value) => ({ value, sides: 6 })), results: { successes: r.value, outcome: r.outcome, pushed: !!p.line } } });
      },
    }));
  }

  /** Drukmahora: the test dialog (its own chunk): the characteristic clicked, a difficulty, Advantages. */
  private async openDruk(): Promise<void> {
    const rule = this.gr.rollRule;
    const at = String(rule['at'] || 'system.characteristics');
    const { openDruk } = await import('./roll-druk.dialog');
    const key = this.field.startsWith(at + '.') ? this.field.slice(at.length + 1) : '';
    this.zone.run(() => openDruk(this.dialog, {
      characteristic: key, at, visAt: rule['visAt'], target: this.target ? this.evalNow(this.target) : undefined,
      get: (p) => this.char.getField(p), set: (p, v) => this.char.setField(p, v), diceSet: this.char.getDice(),
      onRolled: (r) => this.dt.rolled.emit({ field: this.field, label: this.shownLabel(), result: {
        notation: r.notation, value: r.result.total, line: r.line,
        rolls: r.result.faces.map((value, i) => ({ value, sides: r.result.die, kept: r.result.kept.includes(i) })),
        results: { total: r.result.total, target: r.result.target, outcome: r.result.outcome } } }),
    }));
  }

  /**
   * A Year Zero roll whose rule asks for the dialog first (rules.json `dialog: "before"`, Vaesen): the
   * pool (attribute + skill, a die less for each marked Condition of the roll's track) in the pool
   * dialog, where the player adds dice (Advantage, gear) or takes them, rolls, and may push; a push
   * with `onPush: "condition"` marks the track's next Condition on the sheet.
   */
  private async openBefore(): Promise<void> {
    const rule = this.gr.rollRule;
    const { openTeamPool } = await import('../team/team-pool.dialog');
    const { conditionPenalty, nextCondition, poolPaths, pushOf, trackOf } = await import('../team/team-pool');
    const push = pushOf(rule as any);
    const expr = this.pool || this.field;
    const get = (p: string) => this.char.getField(p);
    const track = this.condition || trackOf(push, poolPaths(expr));
    const penalty = conditionPenalty(push, track, get);
    const terms = poolPaths(expr).map((p) => Math.max(0, Math.trunc(Number(get(p)) || 0)));
    const base = Math.max(0, Math.trunc(this.pool ? this.evalNow(this.pool) : Number(get(this.field)) || 0));
    // "3 + 2 − 1": the pool's terms as the sheet has them, and the Conditions' dice
    const sum = terms.length > 1 ? terms.join(' + ') : String(base);
    const parts = terms.length > 1 || penalty ? `${sum}${penalty ? ` − ${penalty}` : ''}` : undefined;
    const trackWords = words(push?.tracks?.[track]?.label, lang());
    const label = this.shownLabel();
    this.zone.run(() => openTeamPool(this.dialog, {
      title: label, rule, send: false, options: [{ key: 'roll', label, dice: Math.max(0, base - penalty), ...(parts ? { parts } : {}) }],
      ...(penalty ? { note: t('yze.penalty', { n: penalty, track: trackWords }) } : {}),
      condition: {
        track,
        mark: this.char.readOnly ? undefined : () => {
          const m = nextCondition(push, track, get);
          if (!m || !this.char.setField(m.at, true)) return null;
          return { label: words(m.label, lang()) || m.at.split('.').pop() || '', broken: !!m.broken };
        },
      },
      throwDice: (n) => this.dt.rollGroups([{ qty: n, sides: 6 }], this.char.getDice()).then((g) => g?.[0]),
      onRolled: (r, p) => this.dt.rolled.emit({ field: this.field || this.pool, label, result: { notation: r.dice, value: r.value, line: p.line, rolls: r.results.map((value) => ({ value, sides: 6 })), results: { successes: r.value, outcome: r.outcome, pushed: !!p.line } } }),
    }));
  }

  /**
   * Gran Meccanismo (TRIPOD): the Challenge dialog (its own chunk). The Attribute clicked, or the Trait
   * clicked and its Attribute, picked first; the sheet's Traits to choose from; Nudges spent after.
   */
  private async openTripod(): Promise<void> {
    const rule = this.gr.rollRule as any;
    const { openTripod } = await import('./roll-tripod.dialog');
    const { tripodChoices } = await import('../roll-tripod');
    const { attributes, traits, attribute, trait } = tripodChoices((p) => this.char.getField(p), rule, this.field, (k) => t('trp.attr.' + k));
    this.zone.run(() => openTripod(this.dialog, {
      attributes, traits, attribute: attribute || undefined, trait, nudgesAt: rule['nudgesAt'],
      get: (p) => this.char.getField(p), set: (p, v) => this.char.setField(p, v), diceSet: this.char.getDice(),
      onRolled: (r) => this.dt.rolled.emit({ field: this.field, label: this.shownLabel(), result: {
        notation: r.notation, value: r.result.successes, line: r.line,
        rolls: r.faces.map((value) => ({ value, sides: 6 })),
        results: { successes: r.result.successes, opposition: r.result.opposition, outcome: r.result.winner || 'rolled', level: r.result.level, damage: r.result.damage } } }),
    }));
  }

  doRoll() {
    if (this.gr.rollRule.mode === 'v5' && this.pick !== 'off') { this.openV5(); return; }
    if (this.gr.rollRule.mode === 'tripod' && this.pick !== 'off' && this.sum !== 'true') { this.openTripod(); return; }
    if (this.gr.rollRule.mode === 'druk' && this.pick !== 'off' && this.sum !== 'true') { this.openDruk(); return; }
    if (this.gr.rollRule.mode === 'pool' && this.gr.rollRule['push'] && this.gr.rollRule['dialog'] === 'before' && this.sum !== 'true') { this.openBefore(); return; }
    const pick = this.pick !== 'off' ? pickFor(this.gr.rollRule, this.char.getData(), '', '') : undefined;
    if (pick) { this.open2d20(pick); return; }
    // The field as it is now: a value typed in a moment ago, or one derived from others.
    const now = this.field ? this.char.getField(this.field) : undefined;
    if (now !== undefined && now !== null && typeof now !== 'object') this.value = now;
    const value = parseInt(this.value, 10) || 0;
    const byValue = this.rollvalue === true || this.rollvalue === 'true';
    const poolSize = this.pool ? Math.max(0, this.evalNow(this.pool)) : null;
    let notation = poolSize !== null ? this.gr.notationFor(poolSize, this.dice) : byValue ? this.gr.notationFor(value, this.dice) : (this.roll || this.dice);
    const target = poolSize !== null ? poolSize : byValue ? value : this.targetValue();
    // 2d20: the dice bought, the critical range, the complication range, the difficulty.
    const r2 = this.gr.rollRule.mode === '2d20' ? this.gr.rollRule : null;
    const extra2d20: any = {};
    if (r2) {
      notation = `${this.sheetNumber(r2.diceAt, 2, 1, 5)}d20`;
      extra2d20.critAt = this.crit ? Math.max(1, this.evalNow(this.crit)) : (r2.critical?.value ?? 1);
      extra2d20.complicationAt = this.sheetNumber(r2.complicationAt, 20, 2, 20);
      extra2d20.difficulty = this.sheetNumber(r2.difficultyAt, 1, 0, 5);
    }

    const rule = this.gr.rollRule;
    // d100 games: bonus (+) or penalty (−) dice the sheet set for this roll, as extra tens dice.
    const bonus = rule.mode === 'percentile' && rule.bonusDiceAt ? Math.max(-2, Math.min(2, Math.trunc(Number(this.char.getField(rule.bonusDiceAt)) || 0))) : 0;

    // Vampire 5e: that many of the pool's dice are Hunger dice.
    const hunger = rule.mode === 'v5' && rule.hungerAt ? Math.max(0, Math.trunc(Number(this.char.getField(rule.hungerAt)) || 0)) : 0;

    // A damage roll (`sum`): the dice and the modifier, added up.
    if (this.sum === 'true') {
      this.dt.initialize();
      this.dt.result.pipe(take(1)).subscribe((result) => {
        if (!result) return;
        const sumRule = { mode: 'sum' as const };
        result.results = evaluate(sumRule, result, 0);
        this.show(result, sumRule);
        this.dt.rolled.emit({ field: this.field, label: this.shownLabel(), damage: true, result });
      });
      this.dt.roll(notation, this.char.getDice());
      return;
    }

    // d20 tests (5e): advantage or disadvantage from the sheet's switches (both, or neither: one die),
    // and a modifier every d20 test takes (Exhaustion's −2 per level).
    let keep: 'advantage' | 'disadvantage' | '' = '';
    let d20mod = 0;
    if (rule.mode === 'd20') {
      const on = (p: unknown) => typeof p === 'string' && p !== '' && [true, 'true', 1, '1', 'on'].includes(this.char.getField(p));
      const adv = on(rule['advantageAt']);
      const dis = on(rule['disadvantageAt']);
      if (adv !== dis) { keep = adv ? 'advantage' : 'disadvantage'; notation = '2d20'; }
      if (typeof rule['modifierAt'] === 'string') d20mod = Math.trunc(Number(this.char.getField(rule['modifierAt'])) || 0);
    }

    this.dt.initialize();
    this.dt.result.pipe(take(1)).subscribe(result => {
      if (keep && result && Array.isArray(result.rolls) && result.rolls.length >= 2) {
        const faces = result.rolls.map((x: any) => Number(x.value));
        result.rolls = [...result.rolls].sort((a: any, b: any) => (keep === 'advantage' ? b.value - a.value : a.value - b.value));
        result.keep = `${keep}: ${faces.join(', ')}`;
        // one roll each time the switch is on: it goes off again (rules.json `advantageOnce: false` keeps it)
        if (rule['advantageOnce'] !== false) for (const p of [rule['advantageAt'], rule['disadvantageAt']]) if (typeof p === 'string' && this.char.getField(p)) this.char.setField(p, false);
      }
      if (r2 && result) Object.assign(result, extra2d20);
      if (hunger && result) result.hunger = hunger;
      if (bonus && result) {
        result.bonus = bonus;
        result.rolls = [...(result.rolls ?? []), ...Array.from({ length: Math.abs(bonus) }, () => ({ value: d10(), sides: 10, bonus: true }))];
      }
      this.gr.evaluateRoll(result, target + d20mod);
      // Year Zero (a pool rule with `push`): the result in the pool dialog, to push it
      if (rule.mode === 'pool' && rule['push'] && result) this.openPush(result, poolSize ?? value);
      // `label="true"`: the toast says what was rolled ("Athletics: Rolled 12 + 5 = 17")
      else if (keep || this.label === 'true') this.show(result, rule);
      else this.gr.display(result);
      this.dt.rolled.emit({ field: this.field, label: this.shownLabel(), result: result });
    });
    this.dt.roll(notation, this.char.getDice());
  }

  ngOnDestroy() {
    this.fieldsub?.unsubscribe();
  }
}
