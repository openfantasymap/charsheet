/**
 * The arithmetic of guided creation steps (creation.json), pure and testable:
 *  - `scores`  characteristics rolled with dice ("3d6*5", "(2d6+6)*5") or bought with points;
 *  - `points`  a budget (a formula of the scores: "edu*2+max(dex,str)*2") spread over keys;
 *  - `boosts`  attribute boosts from several sources (ancestry, background, class, level 1),
 *              each source picking distinct attributes, giving modifiers (Pathfinder 2e).
 */

/** A dice formula: N dice of S sides, plus K, times M. */
export interface DiceFormula { n: number; sides: number; plus: number; times: number }

export function parseDice(f: string): DiceFormula | null {
  const m = /^\s*\(?\s*(\d{1,2})\s*d\s*(\d{1,3})\s*(?:\+\s*(\d{1,3}))?\s*\)?\s*(?:[*×x]\s*(\d{1,3}))?\s*$/i.exec(String(f || ''));
  if (!m) return null;
  return { n: Number(m[1]), sides: Number(m[2]), plus: Number(m[3] || 0), times: Number(m[4] || 1) };
}

/** Rolls a formula with `die` (1..sides): the faces and the value. */
export function rollFormula(f: string, die: (sides: number) => number): { faces: number[]; value: number } | null {
  const d = parseDice(f);
  if (!d) return null;
  const faces = Array.from({ length: d.n }, () => die(d.sides));
  return { faces, value: (faces.reduce((a, b) => a + b, 0) + d.plus) * d.times };
}

/** "3d6×5: 4 + 2 + 6 → 60". */
export function describeRoll(f: string, faces: number[], value: number): string {
  const d = parseDice(f);
  if (!d) return String(value);
  const dice = `${d.plus ? '(' : ''}${d.n}d${d.sides}${d.plus ? `+${d.plus})` : ''}${d.times !== 1 ? `×${d.times}` : ''}`;
  return `${dice}: ${faces.join(' + ')}${d.plus ? ` + ${d.plus}` : ''}${d.times !== 1 ? ` (×${d.times})` : ''} → ${value}`;
}

/**
 * Evaluates a small arithmetic formula over named values: numbers, names, + − × ÷, parentheses,
 * max(), min(), floor(). No other code runs. Unknown names count 0; a bad formula gives NaN.
 */
export function evalFormula(expr: string, vars: Record<string, number>): number {
  const src = String(expr ?? '').toLowerCase().replace(/×/g, '*').replace(/÷/g, '/');
  const tokens = src.match(/\d+(?:\.\d+)?|[a-z_][a-z0-9_]*|[-+*/(),]/g) || [];
  if (tokens.join('') !== src.replace(/\s+/g, '')) return NaN;
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  const FN: Record<string, (...a: number[]) => number> = { max: Math.max, min: Math.min, floor: Math.floor };
  const primary = (): number => {
    const t = next();
    if (t === undefined) throw new Error('end');
    if (t === '(') { const v = sum(); if (next() !== ')') throw new Error(')'); return v; }
    if (t === '-') return -primary();
    if (/^\d/.test(t)) return Number(t);
    if (FN[t] && peek() === '(') {
      next();
      const args = [sum()];
      while (peek() === ',') { next(); args.push(sum()); }
      if (next() !== ')') throw new Error(')');
      return FN[t](...args);
    }
    if (/^[a-z_]/.test(t)) return Number(vars[t]) || 0;
    throw new Error(t);
  };
  const product = (): number => {
    let v = primary();
    while (peek() === '*' || peek() === '/') v = next() === '*' ? v * primary() : v / primary();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (peek() === '+' || peek() === '-') v = next() === '+' ? v + product() : v - product();
    return v;
  };
  try {
    const v = sum();
    return i === tokens.length ? v : NaN;
  } catch {
    return NaN;
  }
}

/** Point buy: the points spent, and whether each score is within bounds and the total exact. */
export function pointBuy(values: Record<string, number>, keys: string[], total: number, min: number, max: number): { spent: number; left: number; ok: boolean } {
  const spent = keys.reduce((a, k) => a + (Number(values[k]) || 0), 0);
  const inRange = keys.every((k) => Number.isFinite(Number(values[k])) && values[k] >= min && values[k] <= max);
  return { spent, left: total - spent, ok: inRange && spent === total };
}

/** One source of boosts: attributes it gives (fixed), its flaws, a list to pick one from, and free picks. */
export interface BoostSource { id: string; label?: string; fixed?: string[]; flaws?: string[]; oneOf?: string[]; free?: number }

/** How many picks a source wants, and whether `picked` (the player's picks for it) is legal. */
export function boostPicksOk(src: BoostSource, picked: string[], keys: string[]): boolean {
  const fixed = new Set(src.fixed || []);
  const want = (src.oneOf?.length ? 1 : 0) + (src.free || 0);
  if (picked.length !== want || new Set(picked).size !== picked.length) return false;
  if (picked.some((k) => fixed.has(k) || !keys.includes(k))) return false;
  if (src.oneOf?.length && !picked.some((k) => src.oneOf!.includes(k))) return false;
  return true;
}

/**
 * Attribute modifiers from boosts (Pathfinder 2e remaster): every attribute starts at +0; each
 * boost adds 1, or half (a partial boost) at +4 or more; each flaw takes 1 away.
 */
export function boostMods(sources: BoostSource[], picks: Record<string, string[]>, keys: string[]): Record<string, number> {
  const score: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const s of sources) {
    for (const f of s.flaws || []) if (f in score) score[f] -= 1;
    for (const k of [...(s.fixed || []), ...(picks[s.id] || [])]) if (k in score) score[k] += score[k] >= 4 ? 0.5 : 1;
  }
  return Object.fromEntries(keys.map((k) => [k, Math.floor(score[k])]));
}
