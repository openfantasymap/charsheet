/**
 * The 2d20 pick roll: the player picks two ratings, one from each of two groups the template
 * names (an Attribute and a Discipline; a S.P.E.C.I.A.L. attribute and a Skill), and their sum is
 * the target number. 2d20 by default, up to 5d20 with dice bought from the table's pools; each die
 * at or under the target is a success, at or under the critical threshold two; a die in the
 * complication range is a complication; successes beyond the difficulty are the surplus
 * (Momentum, Action Points).
 *
 * Declared in a game's rules.json, next to the 2d20 judging (`rules.roll.default`):
 *
 *     "mode": "2d20",
 *     "extra": "Momentum",                  // what the surplus is called
 *     "pick": {
 *       "groups": [                          // two groups; the second holds the skill unless one says `skill: true`
 *         { "id": "attribute", "label": {"en": "Attribute", "it": "Attributo"},
 *           "at": "system.attributes.{key}.value",           // where each item's rating is ({key})
 *           "items": [{"key": "control", "label": "Control"}, …] },
 *         { "id": "discipline", "label": …, "at": "system.disciplines.{key}.value",
 *           "tag": "system.skills.{key}.tag",                // a Tag/Focus flag that ticks "Focus applies"
 *           "pair": "system.skills.{key}.attr",              // the partner it rolls with by default
 *           "match": "system.skills.{key}.target",           // a sheet rollable's field that means this item
 *           "items": […] }
 *       ],
 *       "critOn": "focus-skill",             // 1 | "skill" | "focus-skill"
 *       "focus": {"label": …, "list": "items.focus"},       // the per-roll checkbox; the sheet's focuses as a reminder
 *       "pools": ["Momentum", "Threat"],     // where extra dice come from (words only)
 *       "difficulty": 1, "maxDice": 5, "complicationAt": 20 (or a sheet path),
 *       "reroll": {"label": …},              // offer rerolling chosen dice (a talent, a Luck point)
 *       "minDice": 1, "dice": 1,             // a ship assisting rolls one die (2 and 2 when not said)
 *       "intro": {"en": …, "it": …}          // the dialog's first line
 *     }
 *
 * A group without items (`manual: true`) asks for the number. A rule without `pick` keeps the
 * sheet's own one-click 2d20 roll.
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { judge2d20 } from './roll-eval';
import { lang } from './i18n/i18n';

export type Words = string | { [lang: string]: string | undefined };
export type CritOn = '1' | 'skill' | 'focus-skill';

export interface PickItem { key: string; label?: Words; at?: string; crit?: string; tag?: string; pair?: string; match?: string }
export interface PickGroup extends Omit<PickItem, 'key'> {
  id: string;
  label: Words;
  /** This group's rating is the critical threshold ("skill" and "focus-skill"). */
  skill?: boolean;
  /** No list: the player types the number. */
  manual?: boolean;
  items?: PickItem[];
}
export interface PickRule {
  groups: PickGroup[];
  critOn?: CritOn | 1;
  focus?: { label?: Words; list?: string };
  pools?: Words[];
  difficulty?: number;
  maxDice?: number;
  /** The fewest dice a roll may have (1 for a ship that assists; 2 otherwise). */
  minDice?: number;
  /** The dice a roll starts with (the fewest when not said). */
  dice?: number;
  /** The dialog's first line, instead of "pick one of each" (a ship's roll says it assists). */
  intro?: Words;
  /** The roll's name in the dialog's heading, instead of "2d20 roll" (a ship's: "Ship roll"). */
  name?: Words;
  complicationAt?: number | string;
  reroll?: boolean | { label?: Words };
}

/** A rating as the sheet has it now. */
export interface Rating { group: string; key: string; label: string; value: number; crit?: number; tag?: boolean; pair?: string; at?: string; match?: string }
export interface ResolvedGroup { id: string; label: string; skill: boolean; manual: boolean; items: Rating[] }

export const MIN_DICE = 2;
export const MAX_DICE = 5;
export const MAX_DIFFICULTY = 5;
/** The widest complication range offered: 16–20. */
export const MIN_COMPLICATION = 16;

/** A template's words in the current language (English, else the first given). */
export function words(w: Words | undefined, l: string = lang()): string {
  if (w === undefined || w === null) return '';
  if (typeof w === 'string') return w;
  return w[l] ?? w['en'] ?? Object.values(w).find((x) => !!x) ?? '';
}

const fill = (pattern: string | undefined, key: string) => (pattern ? pattern.split('{key}').join(key) : undefined);
const truthy = (v: any) => (typeof v === 'string' ? !['', '0', 'off', 'false', 'no'].includes(v.trim().toLowerCase()) : !!v);
const num = (v: any): number => { const n = parseInt(String(v ?? ''), 10); return Number.isFinite(n) ? n : 0; };

export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.trunc(Number(n) || 0)));
/** The fewest dice a rule allows: 1 or 2 (2 when it doesn't say). */
export const minDiceOf = (pick?: { minDice?: number }) => (Number(pick?.minDice) === 1 ? 1 : MIN_DICE);
/** How many d20 a roll has: the fewest (2, or 1 for a ship) to the template's maximum (5). */
export const clampDice = (n: number, max = MAX_DICE, min = MIN_DICE) => {
  const lo = min === 1 ? 1 : MIN_DICE;
  return clamp(Number.isFinite(Number(n)) && Number(n) ? n : lo, lo, clamp(max || MAX_DICE, lo, MAX_DICE));
};
export const clampDifficulty = (n: number) => clamp(n, 0, MAX_DIFFICULTY);
/** The face complications start from: 20 (just a 20) down to 16 (16–20). */
export const clampComplication = (n: number) => clamp(n || 20, MIN_COMPLICATION, 20);

/** The rule's critical setting, normalised. */
export function critOnOf(pick: PickRule): CritOn {
  const c = pick?.critOn;
  return c === 'skill' || c === 'focus-skill' ? c : '1';
}

/** The groups of a pick rule with the sheet's ratings read through `get` (a path → its value). */
export function resolveGroups(pick: PickRule, get: (path: string) => any, l: string = lang()): ResolvedGroup[] {
  const groups = (pick?.groups || []).slice(0, 2);
  const skillIdx = groups.findIndex((g) => g.skill) >= 0 ? groups.findIndex((g) => g.skill) : groups.length - 1;
  return groups.map((g, gi) => {
    const items = (g.items || []).map((it): Rating => {
      const at = it.at ?? fill(g.at, it.key);
      const critAt = it.crit ?? fill(g.crit, it.key);
      const tagAt = it.tag ?? fill(g.tag, it.key);
      const pairAt = it.pair ?? fill(g.pair, it.key);
      const r: Rating = { group: g.id, key: it.key, label: words(it.label, l) || it.key, value: at ? num(get(at)) : 0, at, match: it.match ?? fill(g.match, it.key) };
      if (critAt) { const c = num(get(critAt)); if (c > 0) r.crit = c; }
      if (tagAt) r.tag = truthy(get(tagAt));
      if (pairAt) { const p = get(pairAt); if (p !== undefined && p !== null && p !== '') r.pair = String(p).toLowerCase(); }
      return r;
    });
    return { id: g.id, label: words(g.label, l) || g.id, skill: gi === skillIdx, manual: !!g.manual || !items.length, items };
  });
}

/** The ratings a field means (a sheet rollable's field, a live slot's paths): their group and key. */
export function preselect(groups: ResolvedGroup[], fields: (string | undefined)[], last: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  const want = fields.filter((f): f is string => !!f);
  for (const g of groups) {
    const hit = g.items.find((r) => want.some((f) => f === r.at || f === r.match));
    if (hit) out[g.id] = hit.key;
  }
  // The partner: the one the picked rating rolls with (a Fallout skill's attribute), else the last used.
  for (const g of groups) {
    if (out[g.id]) continue;
    const other = groups.find((x) => x !== g && out[x.id]);
    const picked = other?.items.find((r) => r.key === out[other.id]);
    const pair = picked?.pair && g.items.find((r) => r.key.toLowerCase() === picked.pair);
    if (pair) out[g.id] = pair.key;
    else if (last[g.id] && g.items.some((r) => r.key === last[g.id])) out[g.id] = last[g.id];
  }
  return out;
}

/** The face at or under which a die scores two: 1, or the skill's rating (its Focus) when it applies. */
export function critThreshold(critOn: CritOn, skill: { value: number; crit?: number } | undefined, focus: boolean): number {
  if (critOn === '1' || !skill) return 1;
  if (critOn === 'focus-skill' && !focus) return 1;
  return Math.max(1, Math.trunc(skill.crit ?? skill.value) || 1);
}

export interface Plan2d20 { target: number; critAt: number; dice: number; complicationAt: number; difficulty: number }

/** A roll's settings, each within the 2d20 bounds. */
export function plan2d20(a: number, b: number, o: { critAt?: number; dice?: number; complicationAt?: number; difficulty?: number; maxDice?: number; minDice?: number } = {}): Plan2d20 {
  return {
    target: Math.max(0, num(a) + num(b)),
    critAt: Math.max(1, Math.trunc(o.critAt ?? 1) || 1),
    dice: clampDice(o.dice ?? o.minDice ?? MIN_DICE, o.maxDice, o.minDice),
    complicationAt: clampComplication(o.complicationAt ?? 20),
    difficulty: clampDifficulty(o.difficulty ?? 1),
  };
}

export type DieRead = 'critical' | 'success' | 'miss';
export interface DieOutcome { face: number; read: DieRead; successes: number; complication: boolean }
export interface Result2d20 extends Plan2d20 {
  faces: number[];
  dieOutcomes: DieOutcome[];
  successes: number;
  criticals: number;
  complications: number;
  passed: boolean;
  /** Successes beyond the difficulty (0 on a failure). */
  surplus: number;
  /** The dice rerolled so far (their indices). */
  rerolled: number[];
}

export function dieOutcome(face: number, p: Pick<Plan2d20, 'target' | 'critAt' | 'complicationAt'>): DieOutcome {
  const successes = (face <= p.target ? 1 : 0) + (face <= p.critAt ? 1 : 0);
  return { face, read: face <= p.critAt ? 'critical' : face <= p.target ? 'success' : 'miss', successes, complication: face >= p.complicationAt };
}

/** Judges the faces of a 2d20 roll (roll-eval's judge2d20: the same arithmetic the live table uses). */
export function judgeFaces(plan: Plan2d20, faces: number[], rerolled: number[] = []): Result2d20 {
  const j = judge2d20(faces, plan.target, plan.critAt, plan.complicationAt, plan.difficulty);
  return {
    ...plan, faces: [...faces], dieOutcomes: faces.map((f) => dieOutcome(f, plan)), successes: j.successes, criticals: j.criticals,
    complications: j.complications, passed: j.outcome === 'success', surplus: j.extra ?? 0, rerolled: [...rerolled],
  };
}

/** Random integers 1..n from WebCrypto. */
export function cryptoD(n: number): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return 1 + (a[0] % n);
}

/** A roll of the plan's dice (`die` for seeded tests). */
export function roll2d20(plan: Plan2d20, die: (n: number) => number = cryptoD): Result2d20 {
  return judgeFaces(plan, Array.from({ length: plan.dice }, () => die(20)));
}

/** The same roll with the chosen dice rolled again (a reroll talent): the rest keep their faces. */
export function reroll(res: Result2d20, indices: number[], die: (n: number) => number = cryptoD): Result2d20 {
  const pick = [...new Set(indices)].filter((i) => i >= 0 && i < res.faces.length);
  const faces = res.faces.map((f, i) => (pick.includes(i) ? die(20) : f));
  return judgeFaces(res, faces, [...new Set([...res.rerolled, ...pick])]);
}

/** The roll as the live table's roll.result says it (what live/slots.ts rollSlot returns for `2d20<=`). */
export function liveOutcome(res: Result2d20) {
  return {
    dice: `${res.faces.length}d20`, results: [...res.faces], value: res.successes, total: res.successes, read: 'successes' as const,
    target: res.target, critical: res.criticals > 0, complications: res.complications, outcome: res.passed ? 'success' : 'failure',
  };
}

/** The pick rule of an essential sheet that rolls 2d20 (`system.roll` "2d20<="): any two of its number stats. */
export function essentialPick(sheet: any, first: Words, second: Words): PickRule {
  const stats = sheet?.system?.stats && typeof sheet.system.stats === 'object' ? sheet.system.stats : {};
  const items: PickItem[] = Object.entries(stats)
    .filter(([, e]: [string, any]) => e && typeof e === 'object' && /^[-+]?\d+$/.test(String(e.value ?? '').trim()))
    .sort((a: any, b: any) => (a[1].n ?? 0) - (b[1].n ?? 0) || a[0].localeCompare(b[0]))
    .map(([k, e]: [string, any]) => ({ key: k, label: String(e.label || k), at: `system.stats.${k}.value` }));
  return { groups: [{ id: 'first', label: first, items }, { id: 'second', label: second, skill: true, items }], critOn: 'focus-skill' };
}

/** The pick rule a roll uses: the game's (`rules.roll.default.pick` with mode 2d20), or an essential sheet's when it rolls 2d20. */
export function pickFor(rule: { mode?: string; pick?: PickRule } | undefined, sheet: any, first: Words, second: Words): PickRule | undefined {
  if (rule?.mode === '2d20' && rule.pick && Array.isArray(rule.pick.groups) && rule.pick.groups.length >= 2) return rule.pick;
  if (sheet?.sheet === 'essential' && sheet?.system?.roll === '2d20<=') return essentialPick(sheet, first, second);
  return undefined;
}

/** A 2d20 roll in the shape of a dice-box result (what the sheet's log and the old MQTT table read). */
export function boxResult(res: Result2d20, line: string) {
  return {
    notation: `${res.faces.length}d20`, value: res.successes, line,
    rolls: res.dieOutcomes.map((d) => ({ value: d.face, sides: 20, result: d.read === 'miss' ? 'insuccess' : 'success', ...(d.read === 'critical' ? { notable: 'critical' } : d.complication ? { notable: 'complication' } : {}) })),
    results: { target: res.target, successes: res.successes, criticals: res.criticals, complications: res.complications, critAt: res.critAt, complicationAt: res.complicationAt,
               difficulty: res.difficulty, outcome: res.passed ? 'success' : 'failure', extra: res.surplus, ...(res.rerolled.length ? { rerolled: res.rerolled } : {}) },
  };
}
