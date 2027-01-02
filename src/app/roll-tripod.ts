/**
 * TRIPOD (Traits In Pools Of Dice, Graham Spearing), the engine of Gran Meccanismo (Osprey Games):
 * its dice, in our own words (gm-central ECOSYSTEM.md §7.49; the game's names and numbers only).
 *
 * - A **Challenge** builds a pool of six-sided dice: the Attribute used (Body, Mind or Soul), one
 *   fitting Trait, one piece of equipment, a Goal invoked, one Scene Trait, a helper (one die, two when
 *   the helper's Trait is higher than yours), an opponent's Flaw or Damage Trait exploited, and the
 *   Guide's bonus for a fine description.
 * - The opposition is a **Difficulty** the Guide rolls (Easy 3, Routine 6, Challenging 9, Formidable 12,
 *   Legendary 15 dice) or an opponent's own pool.
 * - Each **4 or 5 is one success, each 6 two**. More successes wins. A tie (Knife Edge) goes to the
 *   story: the Guide decides, and a hero who comes out the winner meets a new complication; in a
 *   contest of rounds the hero wins it narrowly (a bonus die next round, no Damage).
 * - The **Margin of Victory** is the difference: 1 Slight, 2 Solid, 3 Major (a Damage Trait of that many
 *   dice for the loser), 4 Emphatic (4d and out of the Challenge), 5 or more Complete (out of the story).
 * - **Scale** adds automatic successes to one side; a big pool may trade every three dice for two
 *   automatic successes.
 * - **Nudges**, spent after the roll, move one die one step: a failure (1-3) to a success, a success
 *   (4-5) to a double (6). A 6 cannot be nudged.
 *
 * Pure: no Angular, no dice box (the roll dialog, rollable/roll-tripod.dialog.ts, throws the dice).
 */

/** The three Attributes, as the sheet keeps them (`system.attributes.<key>`). */
export const ATTRIBUTES = ['body', 'mind', 'soul'] as const;
export type Attribute = (typeof ATTRIBUTES)[number];

/** The Guide's named Difficulties and the dice each rolls. */
export const DIFFICULTIES = [
  { key: 'easy', dice: 3 },
  { key: 'routine', dice: 6 },
  { key: 'challenging', dice: 9 },
  { key: 'formidable', dice: 12 },
  { key: 'legendary', dice: 15 },
] as const;

/** The Goals' dice by their term. */
export const GOAL_DICE = { short: 1, mid: 3, long: 5 } as const;

/** At most this many dice in one pool (the dialog and the live table). */
export const MAX_POOL = 40;

/** A sheet value as a count of dice: "3d", "3", 3 are all 3; 0 when none. */
export function diceOf(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.max(0, Math.min(MAX_POOL, Math.trunc(v))) : 0;
  const m = String(v ?? '').match(/^\s*(\d+)\s*d?\s*$/i);
  const n = m ? Number(m[1]) : 0;
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_POOL, Math.trunc(n))) : 0;
}

/** One face's successes: 6 two, 4-5 one, else none. */
export function successesOf(face: number): number {
  return face >= 6 ? 2 : face >= 4 ? 1 : 0;
}

export function countSuccesses(faces: number[]): number {
  return faces.reduce((a, f) => a + successesOf(f), 0);
}

export interface TripodPool {
  attribute?: number;
  trait?: number;
  equipment?: number;
  goal?: number;
  scene?: number;
  /** A helper's dice: 0, 1, or 2 when their Trait is higher than yours. */
  helper?: number;
  /** An opponent's Flaw or Damage Trait turned against them. */
  exploit?: number;
  /** The Guide's bonus for a fine description (usually 1 or 2). */
  bonus?: number;
}

/** The pool's size: the sum of its parts (each a count of dice), at most MAX_POOL. */
export function poolSize(p: TripodPool): number {
  const parts = [p.attribute, p.trait, p.equipment, p.goal, p.scene, p.helper, p.exploit, p.bonus];
  return Math.min(MAX_POOL, parts.reduce<number>((a, x) => a + diceOf(x ?? 0), 0));
}

/**
 * A big pool kept to `maxRolled` dice: every three dice set aside give two automatic successes
 * (the book's rule for managing a pool's size). Returns the dice to roll and the successes banked.
 */
export function condense(dice: number, maxRolled: number): { rolled: number; auto: number } {
  const n = diceOf(dice);
  const cap = Math.max(1, Math.trunc(maxRolled || 0));
  if (n <= cap) return { rolled: n, auto: 0 };
  const groups = Math.ceil((n - cap) / 3);
  const take = Math.min(groups, Math.floor(n / 3));
  return { rolled: n - take * 3, auto: take * 2 };
}

/** How many Nudges a roll can still use: two per failed die, one per 4 or 5. */
export function nudgeRoom(faces: number[]): number {
  return faces.reduce((a, f) => a + (f >= 6 ? 0 : f >= 4 ? 1 : 2), 0);
}

/** One Nudge on die `i`: a failure becomes a 4, a 4 or 5 a 6; a 6 stays. */
export function nudgeDie(faces: number[], i: number): number[] {
  const out = [...faces];
  const f = out[i];
  if (f === undefined || f >= 6) return out;
  out[i] = f >= 4 ? 6 : 4;
  return out;
}

/**
 * `n` Nudges spent where they count (each one is a success more): the 4s and 5s first (one step to a
 * double), then the failures. Returns the new faces and how many Nudges were used.
 */
export function applyNudges(faces: number[], n: number): { faces: number[]; used: number } {
  let out = [...faces];
  let left = Math.max(0, Math.trunc(n || 0));
  let used = 0;
  while (left > 0) {
    let i = out.findIndex((f) => f >= 4 && f < 6);
    if (i < 0) i = out.findIndex((f) => f < 4);
    if (i < 0) break;
    out = nudgeDie(out, i);
    left--;
    used++;
  }
  return { faces: out, used };
}

export type MarginLevel = 'knifeEdge' | 'slight' | 'solid' | 'major' | 'emphatic' | 'complete';

/** The Margin of Victory's level for a margin (≥ 0). */
export function marginLevel(margin: number): MarginLevel {
  const m = Math.max(0, Math.trunc(margin));
  return m === 0 ? 'knifeEdge' : m === 1 ? 'slight' : m === 2 ? 'solid' : m === 3 ? 'major' : m === 4 ? 'emphatic' : 'complete';
}

/** The Damage Trait the loser takes, in dice (none at Knife Edge; 4 at most: Complete removes the loser instead). */
export function damageDice(margin: number): number {
  return Math.max(0, Math.min(4, Math.trunc(margin)));
}

export interface TripodSide {
  faces: number[];
  /** Automatic successes (Scale, a condensed pool). */
  auto?: number;
}

export type TripodWinner = 'player' | 'opposition' | 'tie';

export interface TripodResult {
  successes: number;
  /** The opposition's successes, when there is one. */
  opposition?: number;
  margin?: number;
  winner?: TripodWinner;
  level?: MarginLevel;
  /** The loser's Damage Trait in dice. */
  damage?: number;
}

/**
 * A Challenge judged: the player's successes against the opposition's (a Difficulty rolled, an
 * opponent's pool, or successes told by the Guide). Without an opposition: the successes only.
 */
export function judgeTripod(player: TripodSide, opposition?: TripodSide | number): TripodResult {
  const successes = countSuccesses(player.faces) + Math.max(0, Math.trunc(player.auto || 0));
  if (opposition === undefined || opposition === null) return { successes };
  const opp = typeof opposition === 'number'
    ? Math.max(0, Math.trunc(opposition))
    : countSuccesses(opposition.faces) + Math.max(0, Math.trunc(opposition.auto || 0));
  const diff = successes - opp;
  const winner: TripodWinner = diff > 0 ? 'player' : diff < 0 ? 'opposition' : 'tie';
  const margin = Math.abs(diff);
  return { successes, opposition: opp, margin, winner, level: marginLevel(margin), damage: damageDice(margin) };
}

/** The average successes of a pool (a No-roll Challenge): 2/3 of a success per die. */
export function averageSuccesses(dice: number): number {
  return Math.round((diceOf(dice) * 2 / 3) * 10) / 10;
}

/** Where a sheet keeps its TRIPOD numbers (rules.json `rules.roll.default`). */
export interface TripodRule { at?: string; traitsAt?: string; traitRows?: number; nudgesAt?: string; wealthAt?: string }

export interface TripodChoices {
  attributes: { key: string; label: string; dice: number }[];
  traits: { label: string; dice: number; attribute: string }[];
  /** What the roll starts on: the Attribute (or Wealth) and the Trait (an index in `traits`) of `field`. */
  attribute?: string;
  trait?: number;
}

/**
 * The Attributes and Traits a sheet offers a Challenge, read with `get`, and the ones `field` (the
 * rollable clicked, or a live slot's path) points at. `label` names an Attribute in the page's language.
 */
export function tripodChoices(get: (path: string) => any, rule: TripodRule, field: string, label: (key: string) => string): TripodChoices {
  const at = String(rule.at || 'system.attributes');
  const traitsAt = String(rule.traitsAt || 'system.traits');
  const rows = Math.max(0, Math.min(20, Math.trunc(Number(rule.traitRows)) || 8));
  const attributes = ATTRIBUTES.map((k) => ({ key: k as string, label: label(k), dice: diceOf(get(`${at}.${k}`)) }));
  // Wealth rolls as a pool of its own (a purchase against its price), when the sheet has it
  const wealthAt = rule.wealthAt ? String(rule.wealthAt) : '';
  if (wealthAt) attributes.push({ key: 'wealth', label: label('wealth'), dice: diceOf(get(wealthAt)) });
  const traits: TripodChoices['traits'] = [];
  let attribute: string | undefined;
  let trait: number | undefined;
  if (wealthAt && field === wealthAt) attribute = 'wealth';
  for (const k of ATTRIBUTES) {
    if (field === `${at}.${k}`) attribute = k;
    for (let i = 0; i < rows; i++) {
      const base = `${traitsAt}.${k}.${i}`;
      if (field === base || field.startsWith(base + '.')) { attribute = k; trait = traits.length; }
      traits.push({ label: String(get(`${base}.name`) ?? '').trim(), dice: diceOf(get(`${base}.dice`)), attribute: k });
    }
  }
  return { attributes, traits, attribute, trait };
}

/** A die from WebCrypto (when the 3D dice box gives no faces). */
export function cryptoDie(sides = 6): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return 1 + (a[0] % sides);
}
