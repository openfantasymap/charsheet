/**
 * A team sheet's dice-pool roll at the live table (a Coriolis ship's post, a crew's tier): the
 * kind's rule (rules.json `teams.<kind>.roll`, mode `pool` or `highest`) names what may be rolled
 * (`choose`: a label and the sheet's numbers that make the pool); the player picks one (the post
 * their character holds in the crew roster, by default), adds or takes dice, rolls six-sided dice.
 * The result is judged as the sheet's own roll buttons judge it (roll-eval.ts `evaluate`).
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { evalTarget, getPath } from '../field-path';
import { diceNotation, evaluate, RollRule } from '../roll-eval';
import { Words, words } from '../roll-2d20';
import { lang, t } from '../i18n/i18n';
import { TeamKind } from './team';

/** One thing the roll may be made with (rules.json `roll.choose`). */
export interface PoolChoice { key: string; label: Words; pool: string; nameAt?: string }

/** A choice as the dialog shows it: its words (the sheet's own name when it has one), its dice now and their parts ("5 + 2"). */
export interface PoolOption { key: string; label: string; dice: number; parts?: string }

export const MAX_POOL = 12;

/** The pool kinds a team sheet can roll at the table (the 2d20 ones have their own dialog). */
export function isPoolRoll(rule: { mode?: string; choose?: unknown } | undefined): boolean {
  return !!rule && (rule.mode === 'pool' || rule.mode === 'highest') && Array.isArray(rule.choose) && rule.choose.length > 0;
}

export function clampPool(n: number): number {
  return Math.max(0, Math.min(MAX_POOL, Math.trunc(Number(n) || 0)));
}

/** What may be rolled with this sheet, each with its dice as the sheet has them now. */
export function poolOptions(rule: { choose?: PoolChoice[] } | undefined, sheet: any, l: string): PoolOption[] {
  const out: PoolOption[] = [];
  for (const c of rule?.choose || []) {
    if (!c || typeof c.key !== 'string' || typeof c.pool !== 'string') continue;
    const raw = c.nameAt ? getPath(sheet, c.nameAt) : '';
    const own = typeof raw === 'string' ? raw.trim() : '';
    if (c.nameAt && !own) continue;     // a cohort with no name yet: nothing to roll with
    const label = words(c.label, l) || c.key;
    const dice = clampPool(evalTarget(sheet, c.pool));
    // "5 + 2": the terms when there is more than one, as the sheet has them (a bonus may be negative)
    const terms = c.pool.split(/\s+\+\s+/).map((p) => evalTarget(sheet, p));
    const parts = terms.length > 1 && terms.filter((n) => n).length > 1 ? terms.map((n, i) => (i && n >= 0 ? `+ ${n}` : i ? `− ${-n}` : String(n))).join(' ') : undefined;
    out.push({ key: c.key, label: own ? `${own} · ${label}` : label, dice, ...(parts ? { parts } : {}) });
  }
  return out;
}

/** The station a character holds on the sheet (the roster's words, in any language) as one of the kind's keys. */
export function stationKey(kind: Pick<TeamKind, 'stations'> | undefined, text: string): string {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return '';
  for (const st of kind?.stations || []) {
    const names = typeof st.label === 'string' ? [st.label] : Object.values(st.label || {});
    if (st.key.toLowerCase() === s || names.some((n) => String(n).trim().toLowerCase() === s)) return st.key;
  }
  return '';
}

/** How many dice are thrown for a pool of `n` (a FitD pool of 0 throws two and keeps the lowest). */
export function diceThrown(rule: RollRule, n: number): number {
  return parseInt(diceNotation(rule, clampPool(n), 'd6'), 10) || 1;
}

/** The roll judged, in the shape the live table's roll.result takes (as live/slots.ts rollSlot gives it). */
export function judgePool(rule: RollRule, faces: number[], n: number) {
  const res = evaluate(rule, { rolls: faces.map((value) => ({ value })) }, clampPool(n));
  if (rule.mode === 'highest') {
    return { dice: `${faces.length}d6`, results: [...faces], value: res.highest, total: res.highest, read: 'fitd' as const, critical: !!res.critical, outcome: String(res.outcome) };
  }
  return { dice: `${faces.length}d6`, results: [...faces], value: res.successes, total: res.successes, read: 'successes' as const, critical: !!res.critical, outcome: String(res.outcome) };
}

// ------------------------------------------------------------------ Year Zero: the push

/**
 * Year Zero's push, on a pool roll where a 6 succeeds: after the roll, the player may reroll every
 * die that isn't a 6, once. What it costs is the game's: rules.json `push` on the roll rule
 * (`rules.roll.default`, `teams.<kind>.roll`): `{label, onPush}`, `label` the game's word for it
 * (Coriolis: praying to the Icons), `onPush` what the table is told: `darkness` (the GM gains a
 * Darkness point), `stress` (each 1 after the push costs stress or damage, as the game says),
 * `condition` (Vaesen: the push itself costs one Condition of the roll's track, physical for
 * Physique and Precision, mental for Logic and Empathy; the 1s don't matter), or `none`. `true` is
 * the generic push.
 *
 * With `condition`, `tracks` names each track's Conditions on the sheet (in the order they are
 * marked), the Broken toggle that follows a full track, the attribute paths that roll on it, and
 * its words: `{physical: {label, attributes: [...], conditions: [{at, label}], broken: {at, label}}}`.
 * Each marked Condition of a track is one die less on that track's rolls (`penalty: true`).
 */
export interface ConditionMark { at: string; label?: Words }
export interface ConditionTrack { label?: Words; attributes?: string[]; conditions: ConditionMark[]; broken?: ConditionMark }
export interface PushRule {
  label?: Words;
  onPush?: 'darkness' | 'stress' | 'condition' | 'none';
  tracks?: Record<string, ConditionTrack>;
  /** Each marked Condition of the roll's track takes one die off the pool. */
  penalty?: boolean;
}

/** The generic push (an essential sheet that rolls Year Zero dice, a game with no word of its own). */
export const GENERIC_PUSH: PushRule = { onPush: 'stress' };

const PATH_RE = /^[\w@.-]{1,200}$/;
const mark = (m: any): ConditionMark | null =>
  m && typeof m === 'object' && typeof m.at === 'string' && PATH_RE.test(m.at) ? { at: m.at, ...(m.label ? { label: m.label } : {}) } : null;

/** The tracks of a `condition` push, as checked values (paths only, no more than 12 Conditions each). */
function cleanTracks(raw: unknown): Record<string, ConditionTrack> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, ConditionTrack> = {};
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    if (!/^[a-z][\w-]{0,30}$/.test(k) || !v || typeof v !== 'object') continue;
    const conditions = (Array.isArray(v.conditions) ? v.conditions : []).map(mark).filter((x: ConditionMark | null): x is ConditionMark => !!x).slice(0, 12);
    const attributes = (Array.isArray(v.attributes) ? v.attributes : []).filter((a: unknown) => typeof a === 'string' && PATH_RE.test(a)).slice(0, 12);
    const broken = mark(v.broken);
    out[k] = { ...(v.label ? { label: v.label } : {}), attributes, conditions, ...(broken ? { broken } : {}) };
  }
  return Object.keys(out).length ? out : undefined;
}

/** A roll rule's push, or null when its rolls can't be pushed (not a pool with 6 a success, no `push`). */
export function pushOf(rule: { mode?: string; threshold?: number; push?: unknown } | undefined | null): PushRule | null {
  if (!rule || rule.mode !== 'pool' || (rule.threshold ?? 6) !== 6 || !rule.push) return null;
  if (rule.push === true) return { ...GENERIC_PUSH };
  if (typeof rule.push !== 'object') return null;
  const p = rule.push as PushRule;
  const onPush = p.onPush === 'darkness' || p.onPush === 'stress' || p.onPush === 'none' || p.onPush === 'condition' ? p.onPush : 'none';
  const tracks = onPush === 'condition' ? cleanTracks(p.tracks) : undefined;
  return { ...(p.label ? { label: p.label } : {}), onPush, ...(tracks ? { tracks } : {}), ...(tracks && p.penalty ? { penalty: true } : {}) };
}

/** The Condition track a roll is on: the one whose attributes its pool reads (Physique: physical), else ''. */
export function trackOf(p: PushRule | null, paths: string[]): string {
  if (!p?.tracks) return '';
  for (const [k, tr] of Object.entries(p.tracks)) if ((tr.attributes || []).some((a) => paths.includes(a))) return k;
  return '';
}

/** The paths an expression reads (`a.b + c.d - 1` → [a.b, c.d]). */
export function poolPaths(expr: string): string[] {
  return String(expr || '').trim().split(/\s+[+-]\s+/).map((x) => x.trim()).filter((x) => x && !/^-?\d+(\.\d+)?$/.test(x));
}

const marked = (v: unknown): boolean => (typeof v === 'string' ? !['', '0', 'off', 'false', 'no'].includes(v.trim().toLowerCase()) : !!v);

/** The dice a track's marked Conditions take off (one each), when the game says so; 0 otherwise. */
export function conditionPenalty(p: PushRule | null, track: string, get: (path: string) => unknown): number {
  const tr = p?.penalty ? p.tracks?.[track] : undefined;
  return tr ? tr.conditions.filter((c) => marked(get(c.at))).length : 0;
}

/**
 * The Condition a push marks on a track: the first one not marked yet; with all of them marked,
 * Broken (when the track has it and it isn't marked already); null when there is nothing to mark.
 */
export function nextCondition(p: PushRule | null, track: string, get: (path: string) => unknown): (ConditionMark & { broken?: boolean }) | null {
  const tr = p?.tracks?.[track];
  if (!tr) return null;
  const free = tr.conditions.find((c) => !marked(get(c.at)));
  if (free) return free;
  return tr.broken && !marked(get(tr.broken.at)) ? { ...tr.broken, broken: true } : null;
}

/** Whether a roll may still be pushed: some die isn't a 6. */
export function canPush(faces: number[], threshold = 6): boolean {
  return faces.some((f) => f < threshold);
}

/** The push: every die that isn't a success rerolled with `fresh` (in order); the 6s stay. */
export function pushFaces(faces: number[], fresh: () => number, threshold = 6): { faces: number[]; rerolled: number[] } {
  const rerolled: number[] = [];
  const out = faces.map((f, i) => (f >= threshold ? f : (rerolled.push(i), fresh())));
  return { faces: out, rerolled };
}

export const onesOf = (faces: number[]): number => faces.filter((f) => f === 1).length;

/**
 * What the push costs, in words for the player and the table ('' when the game says nothing).
 * A Condition push: `cond` is the track and, once marked, the Condition's name (or Broken).
 */
export function pushCost(p: PushRule | null, ones: number, auto = false, cond?: { track?: string; marked?: string; broken?: boolean }): string {
  if (!p || p.onPush === 'none' || !p.onPush) return '';
  if (p.onPush === 'condition') {
    const tr = words(p.tracks?.[cond?.track || '']?.label, lang());
    if (cond?.marked) return t(cond.broken ? 'yze.condBroken' : 'yze.condMarked', { track: tr || '', name: cond.marked });
    return tr ? t('yze.condTrack', { track: tr }) : t('yze.condAny');
  }
  return p.onPush === 'darkness' ? t(auto ? 'yze.darkAuto' : 'yze.darkness') : t('yze.stress', { n: ones });
}

/** What pushing will cost, said before the push ('' when the game says nothing). */
export function pushCostBefore(p: PushRule | null, track = ''): string {
  if (p?.onPush === 'darkness') return t('yze.pushCost.darkness');
  if (p?.onPush === 'stress') return t('yze.pushCost.stress');
  if (p?.onPush === 'condition') {
    const tr = words(p.tracks?.[track]?.label, lang());
    return tr ? t('yze.pushCost.conditionTrack', { track: tr }) : t('yze.pushCost.condition');
  }
  return '';
}

/** The push's name: the game's own word, else "Push the roll". */
export function pushLabel(p: PushRule | null, l: string = lang()): string {
  return words(p?.label, l) || t('yze.push');
}

/** The line the table's log gets with a pushed roll (roll.result `text`); a Condition push doesn't count the 1s. */
export function pushedLine(p: PushRule | null, before: number[], after: number[], l: string = lang(), auto = false, cond?: { track?: string; marked?: string; broken?: boolean }): string {
  const cost = pushCost(p, onesOf(after), auto, cond);
  const key = p?.onPush === 'condition' ? 'yze.logPushedPlain' : 'yze.logPushed';
  return t(key, { label: pushLabel(p, l), before: before.join(', '), after: after.join(', '), ones: onesOf(after) }) + (cost ? ` · ${cost}` : '');
}
