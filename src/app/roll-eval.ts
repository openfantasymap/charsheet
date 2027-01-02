/**
 * Pure roll evaluation, driven by `rules.roll.default` in each game's rules.json.
 *
 * Modes:
 *  - separate   each die compared with the target (`criteria`: lower|higher). 2d20 games.
 *  - highest    the highest die decides (Forged in the Dark). `bands` map faces to outcomes;
 *               zero dice rolls 2 and keeps the lowest; `critical.count` sixes = critical.
 *  - pool       count dice >= `threshold` (default 6). `criticalFace` pairs add 2 successes
 *               and mark a critical (Vampire 5e). Coriolis, Year Zero, VtM.
 *  - v5         Vampire 5e: a d10 pool, 6+ a success, each pair of 10s two more; the first
 *               `roll.hunger` dice are Hunger dice (the dice are alike, so which ones does not
 *               matter): a critical pair with a Hunger 10 is a messy critical, a roll with no
 *               success (or under the difficulty, `roll.difficulty`) and a Hunger 1 a bestial failure.
 *  - percentile d100 roll-under: critical 01, extreme <= 1/5, hard <= 1/2, success <= target,
 *               fumble 100 (or 96+ when target < 50). Call of Cthulhu, Delta Green. With bonus
 *               (`roll.bonus` > 0) or penalty (< 0) dice, the dice after the first are extra tens
 *               dice (d10: 10 reads 0) and the lowest (bonus) or highest (penalty) result counts.
 *  - d20        a d20 plus the number (a modifier); with a DC (`roll.dc`), success or failure, or
 *               with `degrees: "pf2e"` four degrees: ±10 for the critical ones, a natural 20 one
 *               step up and a natural 1 one step down. Pathfinder.
 *  - 2d20       Modiphius 2d20 (Fallout, Star Trek Adventures): each die at or under the target
 *               is a success, at or under `roll.critAt` (a tag skill's rank; 1 otherwise) two,
 *               at or over `roll.complicationAt` (20; 19 with Fallout's unreliable weapons or a
 *               group's rule) a complication; with a difficulty (`roll.difficulty`), passed when
 *               the successes reach it, the extra ones are Action Points (`extra` names them).
 *  - druk       Drukmahora (roll-druk.ts, in the roll dialog's chunk): two dice of the characteristic's
 *               size added against the target. The sheet's rolls always open its dialog, which judges
 *               them and sends the result; here a total only (`describe` reads the dialog's result).
 *  - tripod     Gran Meccanismo's TRIPOD (roll-tripod.ts, in the roll dialog's chunk): a pool of d6, each
 *               4-5 one success and 6 two, against a Difficulty or an opposing pool. The sheet's rolls
 *               open its dialog, which judges them; here the successes (`describe` reads its result).
 *  - sum        (default) total of the dice.
 *
 * `notable` lists names of face counters, each defined as `{value: face}` (e.g. 2d20 crits on 1).
 */
export interface RollRule {
  mode?: 'separate' | 'highest' | 'pool' | 'v5' | 'percentile' | 'd20' | '2d20' | 'druk' | 'tripod' | 'sum';
  /** v5: the sheet path of the Hunger rating (that many of the pool's dice are Hunger dice). */
  hungerAt?: string;
  criteria?: 'lower' | 'higher' | 'value';
  notable?: string[];
  threshold?: number;
  criticalFace?: number;
  bands?: { min: number; label: string }[];
  critical?: { value?: number; count?: number; mode?: string };
  levels?: boolean;
  /** d20: `pf2e` for four degrees of success. */
  degrees?: 'pf2e' | 'simple';
  /** percentile: the sheet path of the bonus (+) or penalty (−) dice for the next roll. */
  bonusDiceAt?: string;
  /** 2d20: complications from this face up (a number, or the sheet path that says; 20). */
  complicationAt?: number | string;
  /** 2d20: the sheet path of the difficulty the player picked (0–5; 1 when the sheet says none). */
  difficultyAt?: string;
  /** 2d20: the sheet path of how many d20 to roll (2–5: dice bought with AP or Momentum). */
  diceAt?: string;
  /** 2d20: what the extra successes are called ("AP", "Momentum"). */
  extra?: string;
  [key: string]: any;
}

/** A 2d20 roll judged: successes (a critical counts two), criticals, complications, the outcome. */
export function judge2d20(faces: number[], target: number, critAt = 1, complicationAt = 20, difficulty?: number) {
  const crit = Math.max(1, Math.trunc(Number(critAt) || 1));
  const comp = Math.min(20, Math.max(2, Math.trunc(Number(complicationAt) || 20)));
  let successes = 0;
  let criticals = 0;
  let complications = 0;
  for (const f of faces) {
    if (f <= target) successes++;
    if (f <= crit) { successes++; criticals++; }
    if (f >= comp) complications++;
  }
  const out: { successes: number; criticals: number; complications: number; critAt: number; complicationAt: number; difficulty?: number; outcome: string; extra?: number } = {
    successes, criticals, complications, critAt: crit, complicationAt: comp, outcome: successes > 0 ? 'success' : 'failure',
  };
  if (difficulty !== undefined && difficulty !== null && Number.isFinite(Number(difficulty))) {
    const d = Math.max(0, Math.trunc(Number(difficulty)));
    out.difficulty = d;
    out.outcome = successes >= d ? 'success' : 'failure';
    out.extra = Math.max(0, successes - d);
  }
  return out;
}

export const DEGREES = ['critical-failure', 'failure', 'success', 'critical-success'];

/**
 * The degree of success of a d20 check (Pathfinder 2e): beat the DC by 10 for a critical
 * success, miss it by 10 for a critical failure; a natural 20 improves the degree by one step,
 * a natural 1 worsens it by one. `simple`: success when the total reaches the DC.
 */
export function degreeOf(total: number, natural: number, dc: number, degrees: 'pf2e' | 'simple' = 'pf2e'): string {
  if (degrees !== 'pf2e') return total >= dc ? 'success' : 'failure';
  let d = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
  if (natural === 20) d = Math.min(3, d + 1);
  if (natural === 1) d = Math.max(0, d - 1);
  return DEGREES[d];
}

/** A d10 tens die's face as tens: 1..9 → 10..90, 10 → 0 (CoC's "00"). */
const tensOf = (face: number) => (face % 10) * 10;

/**
 * A d100 roll with bonus (`bonus` > 0) or penalty (< 0) dice: the units of the d100 with each
 * tens value (the d100's own and the extra d10s); 00 with 0 reads 100. Bonus: the lowest counts;
 * penalty: the highest.
 */
export function percentileWith(d100: number, extraTens: number[], bonus: number): number {
  const units = d100 % 10;
  const tens = [Math.floor((d100 % 100) / 10) * 10, ...extraTens.map(tensOf)];
  const values = tens.map((t) => (t + units === 0 ? 100 : t + units));
  return bonus >= 0 ? Math.min(...values) : Math.max(...values);
}

/** The level of a d100 roll-under: critical, extreme, hard, success, failure, fumble. */
export function percentileLevel(r: number, value: number, levels = true): string {
  const fumble = r === 100 || (value < 50 && r >= 96);
  if (r === 1) return 'critical';
  if (fumble) return 'fumble';
  if (levels && r <= Math.floor(value / 5)) return 'extreme';
  if (levels && r <= Math.floor(value / 2)) return 'hard';
  if (r <= value) return 'success';
  return 'failure';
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
    case 'v5': {
      // (the roll dialog judges with roll-v5.ts; this is the one-click and the live table's path)
      const h = Math.max(0, Math.min(dice.length, Math.trunc(Number(roll?.hunger) || 0)));
      (roll.rolls ?? []).forEach((r: any, i: number) => { r.hunger = i < h; r.result = Number(r.value) >= 6 ? 'success' : 'insuccess'; });
      const pairs = Math.floor(dice.filter((d) => d === 10).length / 2);
      const successes = dice.filter((d) => d >= 6).length + pairs * 2;
      const diff = Number(roll?.difficulty) > 0 ? Math.trunc(Number(roll.difficulty)) : undefined;
      const passed = diff === undefined ? successes > 0 : successes >= diff;
      const messy = passed && pairs > 0 && dice.slice(0, h).includes(10);
      const bestial = !passed && dice.slice(0, h).includes(1);
      Object.assign(results, { successes, hunger: h, critical: passed && pairs > 0, messy, bestial });
      if (diff !== undefined) { results.difficulty = diff; results.margin = successes - diff; }
      results.outcome = messy ? 'messy-critical' : passed && pairs ? 'critical' : passed ? 'success' : bestial ? 'bestial-failure' : 'failure';
      break;
    }
    case 'percentile': {
      const bonus = Number(roll?.bonus) || 0;
      let r = dice.length === 1 ? dice[0] : Number(roll.value);
      if (bonus && dice.length > 1) {
        r = percentileWith(dice[0], dice.slice(1), bonus);
        results.bonus = bonus;
      }
      results.roll = r;
      results.outcome = percentileLevel(r, value, rule.levels !== false);
      break;
    }
    case 'd20': {
      const natural = dice[0] ?? 0;
      results.natural = natural;
      results.total = natural + (Number(value) || 0);
      results.critical = natural === 20;
      if (roll?.dc !== undefined && roll?.dc !== null && roll?.dc !== '') {
        results.dc = Number(roll.dc);
        results.outcome = degreeOf(results.total, natural, results.dc, rule.degrees === 'pf2e' ? 'pf2e' : 'simple');
      }
      break;
    }
    case '2d20': {
      const critAt = roll?.critAt ?? rule.critical?.value ?? 1;
      const compAt = roll?.complicationAt ?? (typeof rule.complicationAt === 'number' ? rule.complicationAt : 20);
      const j = judge2d20(dice, Number(value) || 0, critAt, compAt, roll?.difficulty);
      Object.assign(results, j, { target: Number(value) || 0 });
      (roll.rolls ?? []).forEach((r: any) => {
        const f = Number(r.value);
        r.result = f <= results.target ? 'success' : 'insuccess';
        if (f <= j.critAt) r.notable = 'critical';
        else if (f >= j.complicationAt) r.notable = 'complication';
      });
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
    case 'v5': {
      const list = (roll.rolls ?? []).map((r: any) => `${r.value}${r.hunger ? 'ʜ' : ''}`).join(', ');
      const label: Record<string, string> = { 'messy-critical': 'messy critical', 'bestial-failure': 'bestial failure' };
      const vs = res.difficulty !== undefined ? ` vs ${res.difficulty}` : '';
      return `Rolled ${list} → ${res.successes} success(es)${vs}: ${label[res.outcome] ?? res.outcome}`;
    }
    case 'percentile':
      return `Rolled ${res.roll}${res.bonus ? ` (${dice.join(', ')}; ${res.bonus > 0 ? `bonus ${res.bonus}` : `penalty ${-res.bonus}`})` : ''}: ${res.outcome}`;
    case 'd20': {
      const mod = res.total - res.natural;
      const sum = `${res.natural} ${mod >= 0 ? '+' : '−'} ${Math.abs(mod)} = ${res.total}`;
      return `Rolled ${sum}${res.natural === 20 ? ' (natural 20)' : res.natural === 1 ? ' (natural 1)' : ''}${res.outcome ? ` vs DC ${res.dc}: ${res.outcome}` : ''}`;
    }
    case '2d20': {
      const faces = dice.map((f) => (f <= res.critAt ? `${f}✦` : f <= res.target ? `${f}✓` : f >= res.complicationAt ? `${f}⚠` : `${f}`)).join(', ');
      const crit = res.criticals ? ` (${res.criticals} critical)` : '';
      const vs = res.difficulty !== undefined ? ` · difficulty ${res.difficulty}: ${res.outcome}${res.extra ? `, +${res.extra} ${rule.extra || 'Momentum'}` : ''}` : '';
      const comp = res.complications ? ` · ${res.complications} complication${res.complications > 1 ? 's' : ''}` : '';
      return `Rolled ${faces} vs ${res.target}: ${res.successes} success${res.successes === 1 ? '' : 'es'}${crit}${vs}${comp}`;
    }
    case 'tripod':
      return `Rolled ${dice.join(', ')} → successes: ${res.successes ?? roll.value}${res.opposition !== undefined ? ` vs ${res.opposition}` : ''}${res.outcome ? ` (${({ player: 'success', opposition: 'failure' } as Record<string, string>)[res.outcome] || res.outcome})` : ''}`;
    case 'druk':
      return `Rolled ${dice.join(', ')} → ${res.total}${res.target !== undefined ? ` vs ${res.target}` : ''}: ${res.outcome}`;
    default:
      return `Rolled ${roll.value} (${dice.join(', ')})`;
  }
}
