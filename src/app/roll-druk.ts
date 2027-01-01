/**
 * Drukmahora – L'ultimo Branco (MP Edizioni): its own dice engine (the quickstart 2.5's rules).
 *
 * - A test rolls **two dice of the characteristic's size** (d4, d6, d8, d10, d12) and **adds** them;
 *   the total reaches the difficulty (Facile 5, Media 7, Difficile 9, Molto difficile 11,
 *   Estremamente difficile 13; an antagonist's value in an opposed test) or fails.
 * - **Vantaggio**: a third die, the best two kept; **Svantaggio**: the worst two. One of each
 *   cancels out; two Vantaggi are an **Incremento** (the die one size up: d6 → d8), two Svantaggi a
 *   **Decremento** (one size down). A Competenza gives Vantaggio.
 * - **Successo critico**: both kept dice at their maximum, or the difficulty beaten by 5 or more.
 *   A double 1 is the **Voce della Disfatta** (a failure with a consequence).
 * - The Master never rolls.
 *
 * Pure: no Angular, no dice box (the roll dialog, rollable/roll-druk.dialog.ts, throws the dice).
 */

export const DIE_SIZES = [4, 6, 8, 10, 12] as const;
export type DieSize = (typeof DIE_SIZES)[number];

/** The named difficulties and the total each asks for. */
export const DIFFICULTIES = [
  { key: 'facile', target: 5 },
  { key: 'media', target: 7 },
  { key: 'difficile', target: 9 },
  { key: 'moltoDifficile', target: 11 },
  { key: 'estremamenteDifficile', target: 13 },
] as const;

/** The six characteristics, as the sheet keeps them (`system.characteristics.<key>`: a die size). */
export const CHARACTERISTICS = ['possanza', 'agilita', 'arguzia', 'volonta', 'presenza', 'fato'] as const;

/** A sheet value as a die size: 4-12, the nearest even size ("2d8", "d8", "8" and 8 are all 8); 6 when it is none. */
export function dieOf(v: unknown): DieSize {
  const m = String(v ?? '').match(/(\d+)\s*$/);
  const n = m ? Number(m[1]) : NaN;
  if (!Number.isFinite(n) || n <= 0) return 6;
  let best: DieSize = 4;
  for (const d of DIE_SIZES) if (Math.abs(d - n) < Math.abs(best - n)) best = d;
  return best;
}

/** The die `steps` sizes up (+) or down (−), never past d4 or d12. */
export function stepDie(die: number, steps: number): DieSize {
  const i = DIE_SIZES.indexOf(dieOf(die));
  const j = Math.max(0, Math.min(DIE_SIZES.length - 1, i + Math.trunc(steps || 0)));
  return DIE_SIZES[j];
}

export interface DrukSetup {
  /** The characteristic's die size. */
  die: number;
  /** Vantaggi (a Competenza counts one) and Svantaggi. */
  advantages?: number;
  disadvantages?: number;
  /** Incrementi (+) or Decrementi (−) given directly (a Gift, the Master's call). */
  steps?: number;
}

export interface DrukPlan {
  /** The die rolled, after the steps. */
  die: DieSize;
  /** 2 or 3 dice. */
  dice: 2 | 3;
  /** Which two of three are kept. */
  keep: 'high' | 'low' | null;
  /** The steps applied (direct ones and two Vantaggi/Svantaggi each). */
  steps: number;
}

/**
 * What to roll: Vantaggi and Svantaggi cancel one for one; each remaining pair is a step of the die
 * (Incremento/Decremento); an odd one left is the third die.
 */
export function planDruk(s: DrukSetup): DrukPlan {
  const net = Math.trunc(s.advantages || 0) - Math.trunc(s.disadvantages || 0);
  const pairs = Math.trunc(net / 2);
  const odd = net - pairs * 2;
  const steps = Math.trunc(s.steps || 0) + pairs;
  return { die: stepDie(s.die, steps), dice: odd ? 3 : 2, keep: odd > 0 ? 'high' : odd < 0 ? 'low' : null, steps };
}

export type DrukOutcome = 'critical' | 'success' | 'failure' | 'disaster' | 'rolled';

export interface DrukResult {
  faces: number[];
  /** The indexes of the two faces that count. */
  kept: number[];
  total: number;
  die: DieSize;
  target?: number;
  margin?: number;
  critical: boolean;
  /** A double 1 among the kept dice: the Voce della Disfatta. */
  disaster: boolean;
  outcome: DrukOutcome;
}

/** The two faces that count: the best two (Vantaggio), the worst two (Svantaggio), else the first two. */
export function keptOf(faces: number[], keep: 'high' | 'low' | null): number[] {
  const idx = faces.map((_, i) => i);
  if (faces.length <= 2 || !keep) return idx.slice(0, 2);
  idx.sort((a, b) => (keep === 'high' ? faces[b] - faces[a] : faces[a] - faces[b]) || a - b);
  return idx.slice(0, 2).sort((a, b) => a - b);
}

/**
 * A test judged. Without a target (a difficulty the Master has not said) the total only, with its
 * critical or Voce della Disfatta when the faces say so.
 */
export function judgeDruk(faces: number[], die: number, keep: 'high' | 'low' | null, target?: number): DrukResult {
  const d = dieOf(die);
  const kept = keptOf(faces, keep);
  const k = kept.map((i) => faces[i]);
  const total = k.reduce((a, b) => a + b, 0);
  const disaster = k.length === 2 && k[0] === 1 && k[1] === 1;
  const hasTarget = target !== undefined && target !== null && Number.isFinite(Number(target));
  const t = hasTarget ? Math.trunc(Number(target)) : undefined;
  const maxed = k.length === 2 && k[0] === d && k[1] === d;
  const critical = !disaster && (maxed || (t !== undefined && total - t >= 5));
  let outcome: DrukOutcome;
  if (disaster) outcome = 'disaster';
  else if (critical) outcome = 'critical';   // both dice at their maximum is a critical whatever the target
  else if (t === undefined) outcome = 'rolled';
  else outcome = total >= t ? 'success' : 'failure';
  const out: DrukResult = { faces: [...faces], kept, total, die: d, critical: outcome === 'critical', disaster, outcome };
  if (t !== undefined) { out.target = t; out.margin = total - t; }
  return out;
}

/** A pack test (Prova di Branco): each Indomito helping lowers the target by 1, at most by 4. */
export function packTarget(target: number, helpers: number): number {
  return Math.trunc(target) - Math.max(0, Math.min(4, Math.trunc(helpers || 0)));
}

/** A die from WebCrypto (when the 3D dice box gives no faces). */
export function cryptoDie(sides: number): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return 1 + (a[0] % sides);
}
