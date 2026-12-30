/**
 * The words of a sheet roll's result, as the toast shows them (pure, lazy: the roll rules that
 * live in the first download stay as they are). What was rolled first ("Athletics: …"); a d20
 * test with advantage or disadvantage says which dice it kept from ("advantage: 4, 17"); a damage
 * roll (a total) shows its dice and modifier ("Rolled 12 (5 + 4 + 3)").
 */
import { describe, RollRule } from '../roll-eval';

export function rollLine(rule: RollRule, roll: any, label = ''): string {
  let text: string;
  if (rule.mode === 'sum') {
    const faces = (roll?.rolls ?? []).map((r: any) => Number(r.value));
    const m = Number(roll?.modifier) || 0;
    text = `Rolled ${roll?.value} (${faces.join(' + ')}${m ? ` ${m < 0 ? '−' : '+'} ${Math.abs(m)}` : ''})`;
  } else text = describe(rule, roll) + (roll?.keep ? ` (${roll.keep})` : '');
  return label ? `${label}: ${text}` : text;
}
