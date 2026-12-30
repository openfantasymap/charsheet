/**
 * The arithmetic of guided creation steps (creation.json), pure and testable:
 *  - `scores`  characteristics rolled with dice ("3d6*5", "(2d6+6)*5") or bought with points;
 *  - `points`  a budget (a formula of the scores: "edu*2+max(dex,str)*2") spread over keys;
 *  - `boosts`  attribute boosts from several sources (ancestry, background, class, level 1),
 *              each source picking distinct attributes, giving modifiers (Pathfinder 2e);
 *  - `abilities` six scores from a fixed array, a point cost table or rolled sets, each value
 *              assigned once, then increases from an earlier choice (+2/+1 or +1/+1/+1) under a cap (5e);
 *  - `pick`    sections of "choose N from a list", their counts and lists from earlier choices,
 *              a key taken once across the sections of a group (skills, spells, packages).
 */

/** A dice formula: N dice of S sides (keeping the `keep` highest, "4d6kh3"), plus K, times M. */
export interface DiceFormula { n: number; sides: number; plus: number; times: number; keep?: number }

export function parseDice(f: string): DiceFormula | null {
  const m = /^\s*\(?\s*(\d{1,2})\s*d\s*(\d{1,3})\s*(?:kh\s*(\d{1,2}))?\s*(?:\+\s*(\d{1,3}))?\s*\)?\s*(?:[*×x]\s*(\d{1,3}))?\s*$/i.exec(String(f || ''));
  if (!m) return null;
  const out: DiceFormula = { n: Number(m[1]), sides: Number(m[2]), plus: Number(m[4] || 0), times: Number(m[5] || 1) };
  if (m[3] && Number(m[3]) < out.n) out.keep = Number(m[3]);
  return out;
}

/** The faces a roll keeps: all, or the `keep` highest (the first of equal ones). */
function keptFaces(faces: number[], keep?: number): number[] {
  if (!keep) return faces;
  return [...faces].sort((a, b) => b - a).slice(0, keep);
}

/** Rolls a formula with `die` (1..sides): the faces and the value. */
export function rollFormula(f: string, die: (sides: number) => number): { faces: number[]; value: number } | null {
  const d = parseDice(f);
  if (!d) return null;
  const faces = Array.from({ length: d.n }, () => die(d.sides));
  return { faces, value: (keptFaces(faces, d.keep).reduce((a, b) => a + b, 0) + d.plus) * d.times };
}

/** "3d6×5: 4 + 2 + 6 → 60"; "4d6, the highest 3: 6 + 5 + 3 (1 dropped) → 14". */
export function describeRoll(f: string, faces: number[], value: number): string {
  const d = parseDice(f);
  if (!d) return String(value);
  if (d.keep) {
    const kept = keptFaces(faces, d.keep);
    const dropped = [...faces];
    for (const k of kept) dropped.splice(dropped.indexOf(k), 1);
    return `${d.n}d${d.sides}: ${kept.join(' + ')} (${dropped.join(', ')} ✕) → ${value}`;
  }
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

// ------------------------------------------------------------------------------- 5e ability scores

/** An ability modifier (5e): (score − 10) / 2, rounded down. */
export const abilityMod = (score: number): number => Math.floor((Number(score) - 10) / 2);

/**
 * Point cost (5e: 27 points, 8 costs 0 and 15 costs 9): the points spent, and whether every
 * score has a cost (is in the table) and the budget is not overspent.
 */
export function pointCost(values: Record<string, number>, keys: string[], costs: Record<string, number>, total: number): { spent: number; left: number; ok: boolean } {
  let spent = 0;
  let inTable = true;
  for (const k of keys) {
    const c = costs[String(values[k])];
    if (c === undefined) inTable = false;
    else spent += c;
  }
  return { spent, left: total - spent, ok: inTable && spent <= total };
}

/**
 * An assignment of a pool of values (the standard array, rolled sets) to keys: `assign` gives
 * each key the index of its value in the pool. Each index once, every key assigned.
 */
export function assignOk(assign: Record<string, number>, pool: number[], keys: string[]): boolean {
  const used = keys.map((k) => assign?.[k]);
  if (used.some((i) => !Number.isInteger(i) || i! < 0 || i! >= pool.length)) return false;
  return new Set(used).size === used.length;
}

/** The scores an assignment gives (keys without a value are left out). */
export function assignedScores(assign: Record<string, number>, pool: number[], keys: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of keys) {
    const i = assign?.[k];
    if (Number.isInteger(i) && i! >= 0 && i! < pool.length) out[k] = pool[i!];
  }
  return out;
}

/**
 * Increases (a 5e background: +2 to one and +1 to another, or +1 to three): only to the
 * `allowed` keys, the amounts one of the `patterns` (in any order), and no score above `cap`.
 */
export function increasesOk(inc: Record<string, number>, allowed: string[], patterns: number[][], base: Record<string, number>, cap: number): boolean {
  const given = Object.entries(inc || {}).filter(([, v]) => Number(v) > 0);
  if (given.some(([k]) => !allowed.includes(k))) return false;
  const amounts = given.map(([, v]) => Number(v)).sort((a, b) => b - a).join(',');
  if (!patterns.some((p) => [...p].sort((a, b) => b - a).join(',') === amounts)) return false;
  return given.every(([k, v]) => (Number(base[k]) || 0) + Number(v) <= cap);
}

/** The final scores: the base plus the increases, never above the cap. */
export function finalScores(base: Record<string, number>, inc: Record<string, number>, keys: string[], cap: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of keys) if (Number.isFinite(base[k])) out[k] = Math.min(cap, base[k] + (Number(inc?.[k]) || 0));
  return out;
}

// ------------------------------------------------------------------------------- pick N from a list

/** One option of a pick: its key, the words shown, and what it gives (items, values to add or set). */
export interface PickOption { key: string; label?: string; text?: string; items?: any[]; add?: Record<string, number>; set?: Record<string, any>; [k: string]: any }

/** Options as data gives them: keys (with a label table) or objects with a `key` (or a `name`). */
export function pickOptions(raw: any, labels?: Record<string, string>): PickOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((o: any) => {
    if (typeof o === 'string') return { key: o, label: labels?.[o] ?? o };
    if (o && typeof o === 'object') {
      const key = String(o.key ?? o.name ?? '');
      return { ...o, key, label: o.label ?? labels?.[key] ?? o.name ?? key };
    }
    return null;
  }).filter((o): o is PickOption => !!o && !!o.key);
}

/**
 * Whether the picks of a section are legal: exactly `count`, distinct, each an option, none
 * already taken (`blocked`: what the section's group has from elsewhere, granted or picked).
 */
export function pickOk(picked: string[], count: number, options: string[] | null, blocked: Set<string>): boolean {
  if (picked.length !== count || new Set(picked).size !== picked.length) return false;
  if (options && picked.some((k) => !options.includes(k))) return false;
  return !picked.some((k) => blocked.has(k));
}

/**
 * Localised content: every object whose keys are languages (`{en, it}`) becomes the string of
 * `lang` (English when it has none). Other values are copied as they are.
 */
export function localize<T>(value: T, lang: string): T {
  const walk = (v: any): any => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const keys = Object.keys(v);
    if (keys.length && 'en' in v && keys.every((k) => /^[a-z]{2}$/.test(k))) return v[lang] ?? v.en;
    const out: any = {};
    for (const k of keys) out[k] = walk(v[k]);
    return out;
  };
  return walk(value);
}
