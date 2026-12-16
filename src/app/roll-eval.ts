/**
 * Pure roll evaluation, driven by `rules.roll.default` in each game's rules.json.
 *
 * Modes:
 *  - separate   each die compared with the target (`criteria`: lower|higher). 2d20 games.
 *  - highest    the highest die decides (Forged in the Dark). `bands` map faces to outcomes;
 *               zero dice rolls 2 and keeps the lowest; `critical.count` sixes = critical.
 *  - pool       count dice >= `threshold` (default 6). `criticalFace` pairs add 2 successes
 *               and mark a critical (Vampire 5e). Coriolis, Year Zero, VtM.
 *  - percentile d100 roll-under: critical 01, extreme <= 1/5, hard <= 1/2, success <= target,
 *               fumble 100 (or 96+ when target < 50). Call of Cthulhu, Delta Green.
 *  - sum        (default) total of the dice.
 *
 * `notable` lists names of face counters, each defined as `{value: face}` (e.g. 2d20 crits on 1).
 */
export interface RollRule {
  mode?: 'separate' | 'highest' | 'pool' | 'percentile' | 'sum';
  criteria?: 'lower' | 'higher' | 'value';
  notable?: string[];
  threshold?: number;
  criticalFace?: number;
  bands?: { min: number; label: string }[];
  critical?: { value?: number; count?: number; mode?: string };
  levels?: boolean;
  [key: string]: any;
}

const FITD_BANDS = [
  { min: 6, label: 'success' },
  { min: 4, label: 'partial' },
  { min: 1, label: 'failure' },
];

function faces(roll: any): number[] {
  return (roll?.rolls ?? []).map((r: any) => Number(r.value));
}

/** Dice notation for a roll of `count` dice of type `die` ("d6", "d10"). */
export function diceNotation(rule: RollRule, count: number, die: string): string {
  const d = die.replace(/^\d+/, '');
  if ((!count || count <= 0) && rule.mode === 'highest') return '2' + d;
  return Math.max(count || 0, 1) + d;
}

export function evaluate(rule: RollRule, roll: any, value: number): any {
  const dice = faces(roll);
  const results: any = {};

  for (const name of rule.notable ?? []) {
    const face = rule[name]?.value;
    results[name] = 0;
    if (face === undefined) continue;
    (roll.rolls ?? []).forEach((r: any) => {
      if (Number(r.value) === face) {
        results[name] += 1;
        r.notable = name;
      }
    });
  }

  switch (rule.mode) {
    case 'separate': {
      results.success = 0;
      results.insuccess = 0;
      (roll.rolls ?? []).forEach((r: any) => {
        const ok = rule.criteria === 'higher' ? r.value >= value : r.value <= value;
        r.result = ok ? 'success' : 'insuccess';
        results[ok ? 'success' : 'insuccess'] += 1;
      });
      break;
    }
    case 'highest': {
      const zero = !value || value <= 0;
      const top = dice.length ? (zero ? Math.min(...dice) : Math.max(...dice)) : 0;
      const critFace = rule.critical?.value ?? 6;
      const critCount = rule.critical?.count ?? 2;
      results.highest = top;
      results.critical = !zero && dice.filter((d) => d === critFace).length >= critCount;
      const bands = rule.bands ?? FITD_BANDS;
      results.outcome = results.critical ? 'critical' : (bands.find((b) => top >= b.min)?.label ?? 'failure');
      break;
    }
    case 'pool': {
      const threshold = rule.threshold ?? 6;
      let successes = dice.filter((d) => d >= threshold).length;
      if (rule.criticalFace) {
        const pairs = Math.floor(dice.filter((d) => d === rule.criticalFace).length / 2);
        successes += pairs * 2;
        results.critical = pairs > 0;
      }
      results.successes = successes;
      results.outcome = successes > 0 ? (results.critical ? 'critical' : 'success') : 'failure';
      break;
    }
    case 'percentile': {
      const r = dice.length === 1 ? dice[0] : Number(roll.value);
      results.roll = r;
      const fumble = r === 100 || (value < 50 && r >= 96);
      let outcome = 'failure';
      if (r === 1) outcome = 'critical';
      else if (fumble) outcome = 'fumble';
      else if (rule.levels !== false && r <= Math.floor(value / 5)) outcome = 'extreme';
      else if (rule.levels !== false && r <= Math.floor(value / 2)) outcome = 'hard';
      else if (r <= value) outcome = 'success';
      results.outcome = outcome;
      break;
    }
    default:
      results.total = Number(roll.value ?? dice.reduce((a, b) => a + b, 0));
  }
  return results;
}

export function describe(rule: RollRule, roll: any): string {
  const dice = faces(roll);
  const res = roll.results ?? {};
  switch (rule.mode) {
    case 'separate':
      return 'Rolled: ' + (roll.rolls ?? []).map((x: any) => `${x.value}${x.result === 'success' ? '✅' : '🟥'}`).join(', ')
        + ` — ${res.success ?? 0} success(es)`;
    case 'highest':
      return `Rolled ${dice.join(', ')} → ${res.highest}: ${res.outcome}`;
    case 'pool':
      return `Rolled ${dice.join(', ')} → ${res.successes} success(es)${res.critical ? ' (critical)' : ''}`;
    case 'percentile':
      return `Rolled ${res.roll}: ${res.outcome}`;
    default:
      return `Rolled ${roll.value} (${dice.join(', ')})`;
  }
}
