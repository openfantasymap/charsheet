/**
 * 7th Sea (second edition): the sheet's rules as pure functions (no Angular), so the logic tests
 * run in Node. Game terms and numbers only, in our own words; no text of the book, and no lists of
 * its options (Advantages, Backgrounds, Arcana, Nations, Societies, Sorceries, Styles): the sheet
 * takes those as free text, or from gm-central's compendium for readers who own the book.
 *
 * - A Risk: as many d10 as a Trait plus a Skill (and bonus dice), grouped into sets that add up to
 *   10 or more: each set is a Raise. A Danger Point can make the sets 15. With a Skill at 3 one die
 *   may be rolled again; at 4 a set of 15 (5 more than the total needed) is worth two Raises; at 5
 *   every 10 explodes (one more die). Three Dramatic Wounds explode 10s too; one gives a bonus die.
 * - Wounds: a Hero's Death Spiral is 20 Wounds in four rows of five, a Dramatic Wound on every
 *   fifth; four Dramatic Wounds and the Hero is Helpless. A Villain takes Wounds up to its
 *   Strength, and the next one is a Dramatic Wound (four: Helpless). Wounds heal at the end of a
 *   Scene; Dramatic Wounds stay.
 * - Villains roll their Villainy (Strength + Influence); Brute Squads are one number, their
 *   Strength: each Raise against them takes one off, and they deal as many Wounds as they have.
 */

export const TRAITS = ['brawn', 'finesse', 'resolve', 'wits', 'panache'] as const;
export type TraitKey = (typeof TRAITS)[number];

export const SKILLS = [
  'aim', 'athletics', 'brawl', 'convince', 'empathy', 'hide', 'intimidate', 'notice',
  'perform', 'ride', 'sailing', 'scholarship', 'tempt', 'theft', 'warfare', 'weaponry',
] as const;
export type SkillKey = (typeof SKILLS)[number];

export type SheetKind = 'hero' | 'villain' | 'brutes';

export const TRAIT_MIN = 2;
export const TRAIT_MAX = 5;
export const SKILL_MAX = 5;
/** A Hero's Death Spiral: 20 Wounds, a Dramatic Wound on every fifth. */
export const SPIRAL = 20;
export const SPIRAL_STEP = 5;
export const DRAMATIC_MAX = 4;
export const MAX_POOL = 40;
/** Dice an exploding roll may add at most (ten 10s in a row is already a story). */
export const MAX_EXPLOSIONS = 20;

// ----------------------------------------------------------------------------------- numbers
export const int = (v: any, d = 0): number => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : d;
};
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function kindOf(sheet: any): SheetKind | '' {
  const k = sheet?.system?.kind;
  return k === 'hero' || k === 'villain' || k === 'brutes' ? k : '';
}

export function trait(sheet: any, k: string): number {
  return clamp(int(sheet?.system?.traits?.[k], TRAIT_MIN), 0, TRAIT_MAX);
}

export function skill(sheet: any, k: string): number {
  return clamp(int(sheet?.system?.skills?.[k], 0), 0, SKILL_MAX);
}

/** What a Skill's rank gives beyond dice (the sheet prints it next to the dots). */
export interface RankPerks { reroll: boolean; fifteens: boolean; explode: boolean }
export function perks(rank: number): RankPerks {
  return { reroll: rank >= 3, fifteens: rank >= 4, explode: rank >= 5 };
}

// ----------------------------------------------------------------------------------- Raises
export interface RaiseSet { idx: number[]; sum: number; raises: number }
export interface Grouping {
  sets: RaiseSet[];
  raises: number;
  /** Dice in no set (the GM may buy each for a Hero Point). */
  unused: number[];
}

/**
 * The best way to group faces into Raises: the most Raises, then the most dice left over (each
 * one the GM may buy). `target`: the total a set needs (10; 15 after a Danger Point). `fifteens`:
 * a set of `target + 5` is worth two Raises (a Skill at 4 or more).
 */
export function bestRaises(faces: number[], target = 10, fifteens = false): Grouping {
  const t = Math.max(1, int(target, 10));
  const big = t + 5;
  const n = faces.length;
  if (!n) return { sets: [], raises: 0, unused: [] };
  if (n > 30) return greedy(faces, t, fifteens);
  // counts per face 1..10 (faces outside that are read as the nearest)
  const f = faces.map((x) => clamp(int(x, 1), 1, 10));
  const counts = new Array(11).fill(0);
  for (const x of f) counts[x]++;
  type Best = { raises: number; used: number; set?: number[]; value?: number; next?: string };
  const memo = new Map<string, Best>();
  const keyOf = (c: number[]) => c.join(',');
  const solve = (c: number[]): Best => {
    const key = keyOf(c);
    const got = memo.get(key);
    if (got) return got;
    let top = 10;
    while (top > 0 && !c[top]) top--;
    if (!top) { const b = { raises: 0, used: 0 }; memo.set(key, b); return b; }
    // the largest die left: unused...
    c[top]--;
    const skip = solve(c);
    c[top]++;
    let best: Best = { raises: skip.raises, used: skip.used, next: keyOfMinus(c, [top]) };
    const better = (r: number, u: number) => r > best.raises || (r === best.raises && u < best.used);
    // ...or in a set: every minimal set that holds it (dice added largest first until the total is reached)
    const tryAll = (need: number, value: number) => {
      const pick: number[] = [top];
      c[top]--;
      const walk = (sum: number, maxFace: number) => {
        if (sum >= need) {
          const rest = solve(c);
          if (better(rest.raises + value, rest.used + pick.length)) best = { raises: rest.raises + value, used: rest.used + pick.length, set: [...pick], value, next: keyOf(c) };
          return;
        }
        for (let v = maxFace; v >= 1; v--) {
          if (!c[v]) continue;
          c[v]--; pick.push(v);
          walk(sum + v, v);
          pick.pop(); c[v]++;
        }
      };
      walk(top, top);
      c[top]++;
    };
    tryAll(t, 1);
    if (fifteens) tryAll(big, 2);
    memo.set(key, best);
    return best;
  };
  const keyOfMinus = (c: number[], minus: number[]) => { const d = [...c]; for (const m of minus) d[m]--; return keyOf(d); };
  // walk the choices back into sets of dice indexes
  const start = [...counts];
  const root = solve(start);
  const pool = new Map<number, number[]>();
  f.forEach((x, i) => pool.set(x, [...(pool.get(x) || []), i]));
  const sets: RaiseSet[] = [];
  let state = keyOf(start);
  for (let guard = 0; guard < 64; guard++) {
    const b = memo.get(state);
    if (!b || b.next === undefined) break;
    if (b.set) {
      const idx = b.set.map((v) => pool.get(v)!.shift()!);
      sets.push({ idx, sum: b.set.reduce((a, x) => a + x, 0), raises: b.value || 1 });
    } else {
      // the largest face present is left over
      const c = state.split(',').map(Number);
      let top = 10; while (top > 0 && !c[top]) top--;
      if (!top) break;
    }
    state = b.next;
  }
  const inSet = new Set(sets.flatMap((s) => s.idx));
  const unused = f.map((_, i) => i).filter((i) => !inSet.has(i));
  return { sets, raises: root.raises, unused };
}

/** A fair grouping for very large pools: the largest die, then the largest that finishes the set, then fill. */
function greedy(faces: number[], t: number, fifteens: boolean): Grouping {
  const left = faces.map((x, i) => ({ x: clamp(int(x, 1), 1, 10), i })).sort((a, b) => b.x - a.x);
  const sets: RaiseSet[] = [];
  const need = fifteens ? t + 5 : t;
  while (left.length) {
    const first = left.shift()!;
    const set = [first];
    let sum = first.x;
    while (sum < need && left.length) {
      const gap = need - sum;
      let j = left.findIndex((d) => d.x >= gap);
      if (j < 0) j = 0; else { while (j + 1 < left.length && left[j + 1].x >= gap) j++; }
      sum += left[j].x;
      set.push(left.splice(j, 1)[0]);
    }
    if (sum >= need) sets.push({ idx: set.map((d) => d.i), sum, raises: fifteens ? 2 : 1 });
    else if (fifteens && sum >= t) sets.push({ idx: set.map((d) => d.i), sum, raises: 1 });
    else { left.unshift(...set); break; }
  }
  const inSet = new Set(sets.flatMap((s) => s.idx));
  return { sets, raises: sets.reduce((a, s) => a + s.raises, 0), unused: faces.map((_, i) => i).filter((i) => !inSet.has(i)) };
}

// ----------------------------------------------------------------------------------- a Risk
export interface RiskSetup {
  /** The Trait and Skill named (a Villain's roll: none, its Villainy). */
  trait?: string; skill?: string;
  /** The dice: Trait + Skill (or Villainy), before bonus dice. */
  base: number;
  /** Hero Points spent for a bonus die each. */
  heroPoints: number;
  /** Another Hero helps with a Hero Point: three dice. */
  helped: boolean;
  /** Dice from elsewhere (an Advantage, a Reputation, a Villain's Danger Points): may be negative. */
  other: number;
  /** One or more Dramatic Wounds: one bonus die. */
  dramaticDie: boolean;
  /** 10s explode (a Skill at 5, or three Dramatic Wounds). */
  explode: boolean;
  /** One die may be rolled again (a Skill at 3). */
  reroll: boolean;
  /** Sets of 15 earn two Raises (a Skill at 4). */
  fifteens: boolean;
  /** The GM spent a Danger Point: the total needed is 15. */
  danger: boolean;
}

export function poolOf(s: RiskSetup): number {
  return clamp(s.base + s.heroPoints + (s.helped ? 3 : 0) + s.other + (s.dramaticDie ? 1 : 0), 0, MAX_POOL);
}

export const targetOf = (s: { danger: boolean }) => (s.danger ? 15 : 10);

export interface RiskDie { face: number; exploded?: boolean; rerolled?: boolean }
export interface RiskResult {
  dice: RiskDie[];
  grouping: Grouping;
  target: number;
  fifteens: boolean;
  /** Which die was rolled again (once), if any. */
  rerolledAt?: number;
  explode: boolean;
  reroll: boolean;
}

/** Faces with their explosions: every 10 adds one more die (which may explode again). */
export function withExplosions(faces: number[], explode: boolean, die: () => number): RiskDie[] {
  const out: RiskDie[] = faces.map((face) => ({ face }));
  if (!explode) return out;
  let pending = faces.filter((x) => x === 10).length;
  let added = 0;
  while (pending > 0 && added < MAX_EXPLOSIONS) {
    pending--;
    const face = die();
    out.push({ face, exploded: true });
    added++;
    if (face === 10) pending++;
  }
  return out;
}

export function judgeRisk(dice: RiskDie[], s: Pick<RiskSetup, 'danger' | 'fifteens' | 'explode' | 'reroll'>, rerolledAt?: number): RiskResult {
  const target = targetOf(s);
  return {
    dice, target, fifteens: s.fifteens, explode: s.explode, reroll: s.reroll, rerolledAt,
    grouping: bestRaises(dice.map((d) => d.face), target, s.fifteens),
  };
}

/** Rolls a Risk: the pool, its explosions, the best grouping. */
export function rollRisk(s: RiskSetup, die: () => number): RiskResult {
  const n = poolOf(s);
  const faces = Array.from({ length: n }, () => die());
  return judgeRisk(withExplosions(faces, s.explode, die), s);
}

/** Whether a die may still be rolled again (a Skill at 3, once per Risk). */
export function canReroll(r: RiskResult, i: number): boolean {
  return r.reroll && r.rerolledAt === undefined && i >= 0 && i < r.dice.length;
}

/** The die most worth rolling again: the lowest one left over (none when every die is in a set: the player picks, if at all). */
export function suggestReroll(r: RiskResult): number | null {
  if (!r.reroll || r.rerolledAt !== undefined || !r.grouping.unused.length) return null;
  const spare = r.grouping.unused;
  return spare.reduce((lo, i) => (r.dice[i].face < r.dice[lo].face ? i : lo), spare[0]);
}

/** Rolls die `i` again; a 10 explodes when the roll does. */
export function rerollRisk(r: RiskResult, i: number, die: () => number): RiskResult {
  if (!canReroll(r, i)) return r;
  const dice = r.dice.map((d) => ({ ...d }));
  dice[i] = { ...dice[i], face: die(), rerolled: true };
  if (r.explode && dice[i].face === 10) {
    const more = withExplosions([10], true, die).slice(1);
    dice.push(...more);
  }
  return judgeRisk(dice, { danger: r.target === 15, fifteens: r.fifteens, explode: r.explode, reroll: r.reroll }, i);
}

/** "10 · 5+5 · 7+2+2": the sets in words, the two-Raise sets marked. */
export function setsLine(r: RiskResult, twoWord = '×2'): string {
  return r.grouping.sets.map((s) => s.idx.map((i) => r.dice[i].face).join('+') + (s.raises === 2 ? ` ${twoWord}` : '')).join(' · ');
}

/** Faces as the log keeps them (ordinary d10 results, explosions included). */
export function facesOf(r: RiskResult): number[] {
  return r.dice.map((d) => d.face);
}

/**
 * A slot's roll for the live table and the master's NPC roll (`raises` dice): as many d10 as the
 * number, the best grouping into Raises (no Skill ranks: a Villain's roll, or a quick roll).
 */
export function quickRaises(n: number, die: () => number, target = 10): { dice: string; results: number[]; raises: number; unused: number } {
  const k = clamp(int(n, 0), 0, 30);
  const results = Array.from({ length: k }, () => die());
  const g = bestRaises(results, target, false);
  return { dice: `${k}d10`, results, raises: g.raises, unused: g.unused.length };
}

// ----------------------------------------------------------------------------------- Wounds
export interface WoundState { wounds: number; dramatic: number; max: number; helpless: boolean }

/** How many Wounds come before each Dramatic Wound: 4 for a Hero (the fifth is the star), a Villain's Strength. */
export function woundsPerDramatic(sheet: any): number {
  if (kindOf(sheet) === 'villain') return Math.max(0, villainStrength(sheet));
  return SPIRAL_STEP - 1;
}

export function dramaticMax(sheet: any): number {
  return clamp(int(sheet?.system?.dramaticMax, DRAMATIC_MAX), 1, 8);
}

export function woundState(sheet: any): WoundState {
  const max = dramaticMax(sheet);
  const dramatic = clamp(int(sheet?.system?.dramaticWounds, 0), 0, max);
  return { wounds: Math.max(0, int(sheet?.system?.wounds, 0)), dramatic, max, helpless: dramatic >= max };
}

/** The last Wound a track can hold: a Hero's Death Spiral (20), a Villain's (Strength + 1) × 4. */
export function woundCap(sheet: any): number {
  const per = woundsPerDramatic(sheet) + 1;
  return per * dramaticMax(sheet);
}

/**
 * Wounds taken (or healed, with a negative `n`): the count moves; every time it reaches a star
 * (every fifth Wound on a Hero's Death Spiral, the Wound after a Villain's Strength) that is not
 * filled yet, a Dramatic Wound. Stars already filled (Dramatic Wounds kept from another Scene, a
 * firearm's) are not filled twice.
 */
export function takeWounds(sheet: any, n: number): { wounds: number; dramatic: number; newDramatic: number } {
  const w = woundState(sheet);
  const cap = woundCap(sheet);
  const per = woundsPerDramatic(sheet) + 1;
  const wounds = clamp(w.wounds + int(n, 0), 0, cap);
  const reached = Math.floor(wounds / per);
  const dramatic = n > 0 ? Math.min(w.max, Math.max(w.dramatic, reached)) : w.dramatic;
  return { wounds, dramatic, newDramatic: dramatic - w.dramatic };
}

/** What a Hero's Dramatic Wounds do now. */
export interface SpiralEffects { bonusDie: boolean; villainDice: number; explode: boolean; helpless: boolean }
export function spiralEffects(dramatic: number, max = DRAMATIC_MAX): SpiralEffects {
  return { bonusDie: dramatic >= 1, villainDice: dramatic >= 2 ? 2 : 0, explode: dramatic >= 3, helpless: dramatic >= max };
}

/** The Death Spiral's boxes: 1..cap, each a bubble or a star (a Dramatic Wound), with its row. */
export function spiralBoxes(sheet: any): { n: number; star: boolean; row: number }[] {
  const per = woundsPerDramatic(sheet) + 1;
  const cap = woundCap(sheet);
  return Array.from({ length: cap }, (_, i) => ({ n: i + 1, star: (i + 1) % per === 0, row: Math.floor(i / per) }));
}

// ----------------------------------------------------------------------------------- Villains, Brutes
export function villainStrength(sheet: any): number { return clamp(int(sheet?.system?.villain?.strength, 0), 0, 30); }
export function villainInfluence(sheet: any): number { return clamp(int(sheet?.system?.villain?.influence, 0), 0, 30); }
export function villainy(sheet: any): number { return villainStrength(sheet) + villainInfluence(sheet); }

/** The rank the book's scale puts a Villainy at (around 5, 10, 15, 20): the nearest. */
export function villainRank(v: number): 'weak' | 'strong' | 'epic' | 'mythic' {
  if (v < 7.5) return 'weak';
  if (v < 12.5) return 'strong';
  if (v < 17.5) return 'epic';
  return 'mythic';
}

export function bruteStrength(sheet: any): number { return clamp(int(sheet?.system?.brutes?.strength, 0), 0, 99); }
export function bruteSize(sheet: any): number { return clamp(int(sheet?.system?.brutes?.size, bruteStrength(sheet)), 0, 99); }

/** Raises spent against a Brute Squad: one off its Strength each (never under 0). */
export function hitBrutes(strength: number, raises: number): number {
  return Math.max(0, int(strength, 0) - Math.max(0, int(raises, 0)));
}

// ----------------------------------------------------------------------------------- Corruption
/** The Corruption the next Evil Act adds: one more than the last (1, 2, 3...). */
export function nextCorruption(evilActs: number): number { return Math.max(0, int(evilActs, 0)) + 1; }
/** The Corruption after that many Evil Acts: 1, 3, 6, 10... */
export function corruptionAfter(evilActs: number): number { const k = Math.max(0, int(evilActs, 0)); return (k * (k + 1)) / 2; }
/** The GM's d10 after a Hero gains Corruption: at or under the Corruption, the Hero falls. */
export function falls(face: number, corruption: number): boolean { return int(face, 11) <= Math.max(0, int(corruption, 0)); }

// ----------------------------------------------------------------------------------- making a Hero
export const CREATION = { traitPoints: 2, nationBonus: 1, skillPoints: 10, skillCap: 3, advantagePoints: 5, backgrounds: 2 };

export interface Check { id: string; done: boolean; n?: number; of?: number; over?: boolean; extra?: Record<string, any> }

const filled = (v: any) => String(v ?? '').trim().length > 0;
export const rows = (v: any): any[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

/** Ranks the Backgrounds gave each Skill (the player marks them in the checklist: 0, 1 or 2). */
export function fromBackgrounds(sheet: any): Record<string, number> {
  const m = sheet?.system?.creation?.skillsFromBackgrounds;
  const out: Record<string, number> = {};
  for (const k of SKILLS) out[k] = clamp(int(m?.[k], 0), 0, 2);
  return out;
}

/** Skill points spent: every rank above what the Backgrounds gave. */
export function skillPointsSpent(sheet: any): number {
  const bg = fromBackgrounds(sheet);
  return SKILLS.reduce((a, k) => a + Math.max(0, skill(sheet, k) - bg[k]), 0);
}

/** Advantage points spent: the cost of every Advantage not given by a Background. */
export function advantagePointsSpent(sheet: any): number {
  return rows(sheet?.system?.advantages).filter((a) => !a.fromBackground).reduce((s, a) => s + Math.max(0, int(a.cost, 0)), 0);
}

/** Trait points spent: every dot above 2, the Nation's bonus included. */
export function traitDotsAdded(sheet: any): number {
  return TRAITS.reduce((a, k) => a + Math.max(0, trait(sheet, k) - TRAIT_MIN), 0);
}

/** The guided creation's steps, each done or what is left (the sheet's numbers, as they are now). */
export function creationChecks(sheet: any): Check[] {
  const s = sheet?.system || {};
  const traitsAdded = traitDotsAdded(sheet);
  const traitsWant = CREATION.traitPoints + CREATION.nationBonus;
  const lowTrait = TRAITS.some((k) => trait(sheet, k) < TRAIT_MIN);
  const bgs = rows(s.backgrounds).filter((b) => filled(b.name));
  const spent = skillPointsSpent(sheet);
  const overCap = SKILLS.filter((k) => skill(sheet, k) > CREATION.skillCap);
  const adv = advantagePointsSpent(sheet);
  const story = rows(s.stories)[0] || {};
  return [
    { id: 'concept', done: filled(sheet?.name) && filled(s.concept) },
    { id: 'traits', done: traitsAdded === traitsWant && !lowTrait, n: traitsAdded, of: traitsWant, over: traitsAdded > traitsWant },
    { id: 'nation', done: filled(s.nation) },
    { id: 'backgrounds', done: bgs.length >= CREATION.backgrounds, n: bgs.length, of: CREATION.backgrounds },
    { id: 'skills', done: spent === CREATION.skillPoints && !overCap.length, n: spent, of: CREATION.skillPoints, over: spent > CREATION.skillPoints, extra: { cap: overCap } },
    { id: 'advantages', done: adv === CREATION.advantagePoints, n: adv, of: CREATION.advantagePoints, over: adv > CREATION.advantagePoints },
    { id: 'arcana', done: filled(s.arcana?.virtue?.name) && filled(s.arcana?.hubris?.name) },
    { id: 'story', done: filled(story.name) && filled(story.ending) && filled(story.reward) },
    { id: 'details', done: int(s.heroPoints, 0) >= 1 && filled(s.languages) },
  ];
}

// ----------------------------------------------------------------------------------- a new sheet
/** A new Hero: Traits at 2, Skills at 0, one Hero Point, nothing else (the checklist open). */
export function blankHero(name = ''): any {
  return {
    name, game: '7s2e', type: 'character', img: '',
    system: {
      kind: 'hero', concept: '', nation: '', religion: '', languages: '', wealth: 0,
      reputations: [], traits: Object.fromEntries(TRAITS.map((k) => [k, TRAIT_MIN])),
      skills: Object.fromEntries(SKILLS.map((k) => [k, 0])),
      heroPoints: 1, wounds: 0, dramaticWounds: 0, corruption: 0, evilActs: 0,
      backgrounds: [{ name: '', quirk: '' }, { name: '', quirk: '' }], advantages: [],
      arcana: { virtue: { name: '', arcanum: '' }, hubris: { name: '', arcanum: '' } },
      stories: [{ name: '', ending: '', reward: '', steps: [{ text: '', done: false }] }],
      sorcery: { tradition: '', powers: [] }, dueling: { style: '' }, society: { name: '', favor: 0 },
      ship: { on: false, name: '', class: '', origin: '', backgrounds: [], crew: [], adventures: [], notes: '' },
      notes: '', creation: { open: true, skillsFromBackgrounds: {} },
    },
    items: [],
  };
}

/** What a sheet of the other kinds starts with (the NPC sheet the master makes). */
export function kindDefaults(kind: SheetKind): any {
  if (kind === 'villain') return { kind, villain: { strength: 5, influence: 5, schemes: '' }, villainy: 10, wounds: 0, dramaticWounds: 0, advantages: [], arcana: { virtue: { name: '' }, hubris: { name: '' } } };
  if (kind === 'brutes') return { kind, brutes: { strength: 5, size: 5, type: '', ability: '' } };
  return blankHero().system;
}
