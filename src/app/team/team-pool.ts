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
