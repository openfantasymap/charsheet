/**
 * Vampire 5e dice, as pure functions (no Angular): the roll dialog (rollable/roll-v5.dialog.ts),
 * roll-eval's `v5` mode and the specs use them.
 *
 * A pool of d10s: each 6 or more is a success; each pair of 10s is worth two more (a critical).
 * As many of the pool's dice as the character's Hunger are Hunger dice (never more than the pool):
 *  - a critical with a 10 on a Hunger die is a messy critical;
 *  - a roll that fails (no success, or fewer than the difficulty) with a 1 on a Hunger die is a
 *    bestial failure.
 * Willpower lets the player re-roll up to three dice that are not Hunger dice, once per roll.
 * A Rouse check is one d10: 6 or more, nothing happens; under 6, Hunger rises by one.
 * Field names and numbers only: no rules text.
 */

export const MAX_POOL = 30;
export const MAX_REROLL = 3;
export const MAX_HUNGER = 5;

export interface V5Die {
  face: number;
  hunger: boolean;
}

export interface V5Result {
  dice: V5Die[];
  /** Successes, criticals counted. */
  successes: number;
  /** Pairs of 10s. */
  criticalPairs: number;
  difficulty?: number;
  passed: boolean;
  margin?: number;
  outcome: 'success' | 'critical' | 'messy-critical' | 'failure' | 'bestial-failure';
  /** Indexes re-rolled with Willpower (once per roll). */
  rerolled: number[];
}

export const clampPool = (n: number) => Math.max(0, Math.min(MAX_POOL, Math.trunc(Number(n) || 0)));
export const clampHunger = (n: number) => Math.max(0, Math.min(MAX_HUNGER, Math.trunc(Number(n) || 0)));

/** How many of a pool's dice are Hunger dice. */
export function hungerDice(pool: number, hunger: number): number {
  return Math.min(clampPool(pool), clampHunger(hunger));
}

/** Judges faces: the first `hunger` are Hunger dice. A difficulty of 0 or none: any success passes. */
export function judgeV5(faces: number[], hunger: number, difficulty?: number | null, rerolled: number[] = []): V5Result {
  const h = Math.max(0, Math.min(faces.length, Math.trunc(Number(hunger) || 0)));
  const dice = faces.map((face, i) => ({ face, hunger: i < h }));
  const tens = dice.filter((d) => d.face === 10);
  const criticalPairs = Math.floor(tens.length / 2);
  const successes = dice.filter((d) => d.face >= 6).length + criticalPairs * 2;
  const diff = difficulty === undefined || difficulty === null || !Number.isFinite(Number(difficulty)) || Number(difficulty) <= 0 ? undefined : Math.trunc(Number(difficulty));
  const passed = diff === undefined ? successes > 0 : successes >= diff;
  const critical = passed && criticalPairs > 0;
  const messy = critical && tens.some((d) => d.hunger);
  const bestial = !passed && dice.some((d) => d.hunger && d.face === 1);
  const outcome = messy ? 'messy-critical' : critical ? 'critical' : passed ? 'success' : bestial ? 'bestial-failure' : 'failure';
  return { dice, successes, criticalPairs, difficulty: diff, passed, margin: diff === undefined ? undefined : successes - diff, outcome, rerolled };
}

/** The dice Willpower may re-roll: not Hunger dice, at most three, once per roll. */
export function canReroll(r: V5Result, idx: number[]): boolean {
  return !r.rerolled.length && idx.length > 0 && idx.length <= MAX_REROLL && idx.every((i) => r.dice[i] && !r.dice[i].hunger);
}

/** The failed regular dice, the ones a player usually re-rolls (up to three). */
export function suggestedReroll(r: V5Result): number[] {
  return r.dice.map((d, i) => ({ d, i })).filter((x) => !x.d.hunger && x.d.face < 6).slice(0, MAX_REROLL).map((x) => x.i);
}

/** Re-rolls the chosen regular dice with `fresh` faces (in order) and judges again. */
export function rerollV5(r: V5Result, idx: number[], fresh: () => number): V5Result {
  if (!canReroll(r, idx)) return r;
  const faces = r.dice.map((d) => d.face);
  for (const i of idx) faces[i] = fresh();
  const hunger = r.dice.filter((d) => d.hunger).length;
  return judgeV5(faces, hunger, r.difficulty, [...idx].sort((a, b) => a - b));
}

/** A Rouse check: the face rolled and the Hunger it leaves. */
export function rouse(face: number, hunger: number): { face: number; ok: boolean; hunger: number; atMax: boolean } {
  const h = clampHunger(hunger);
  const ok = face >= 6;
  const next = ok ? h : Math.min(MAX_HUNGER, h + 1);
  return { face, ok, hunger: next, atMax: !ok && h >= MAX_HUNGER };
}

/** A d`n` from WebCrypto. */
export function cryptoD(n: number): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return 1 + (a[0] % n);
}

/** A V5 roll in the shape of a dice-box result (what the sheet's log and the old MQTT table read). */
export function boxResultV5(r: V5Result, line: string) {
  return {
    notation: `${r.dice.length}d10`, value: r.successes, line,
    rolls: r.dice.map((d) => ({ value: d.face, sides: 10, hunger: d.hunger, result: d.face >= 6 ? 'success' : 'insuccess' })),
    results: { successes: r.successes, hunger: r.dice.filter((d) => d.hunger).length, critical: r.criticalPairs > 0 && r.passed, messy: r.outcome === 'messy-critical',
               bestial: r.outcome === 'bestial-failure', outcome: r.outcome, ...(r.difficulty !== undefined ? { difficulty: r.difficulty, margin: r.margin } : {}),
               ...(r.rerolled.length ? { rerolled: r.rerolled } : {}) },
  };
}

/** The attribute and skill a pool expression names (`attributes.strength + skills.brawl`). */
export function poolParts(expr: string): { attribute?: string; skill?: string } {
  const out: { attribute?: string; skill?: string } = {};
  for (const term of (expr || '').split(/\s+\+\s+/)) {
    const m = term.trim().match(/^(attributes|skills)\.(.+)$/);
    if (m && m[1] === 'attributes') out.attribute = m[2];
    if (m && m[1] === 'skills') out.skill = m[2];
  }
  return out;
}

export const ATTRIBUTES = ['strength', 'dexterity', 'stamina', 'charisma', 'manipulation', 'composure', 'intelligence', 'wits', 'resolve'];
export const SKILLS = [
  'athletics', 'brawl', 'craft', 'drive', 'firearms', 'larceny', 'melee', 'stealth', 'survival',
  'animal ken', 'etiquette', 'insight', 'intimidation', 'leadership', 'performance', 'persuasion', 'streetwise', 'subterfuge',
  'academics', 'awareness', 'finance', 'investigation', 'medicine', 'occult', 'politics', 'science', 'technology',
];
