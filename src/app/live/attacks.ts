/**
 * An NPC's attacks at the live table (the master's grid, "Roll" → Attacks): where a sheet keeps
 * them, the defence a target opposes (AC, Evasion), and how an attack and its damage are rolled
 * by the system's rule. Pure logic: no Angular here.
 *
 * - D&D 5e: the attacks the sheet derives from its weapons (derive-dnd5e.ts `system.aotm.attacks`:
 *   to-hit, damage dice and type), as a monster's or a character's. A natural 20 hits and doubles
 *   the damage dice; a natural 1 misses; else the total against the target's AC.
 * - PF2e: a Foundry NPC's strikes (`items` of type `melee`: `system.bonus.value`, `damageRolls`).
 *   Degrees of success: 10 over the AC is a critical (double damage), a natural 20 one step up and
 *   a natural 1 one step down.
 * - Other systems: none (the menu has no Attacks group).
 */
import { cryptoDie } from './slots';
import type { SlotBook } from './slots';

export type AttackRule = 'dnd5e' | 'pf2e';

export interface NpcAttack { id: string; name: string; hit: number; damage: string; type: string; typeIt?: string }

/** The rule a system's attacks follow, if AOTM knows it. */
export function attackRule(ruleset: string): AttackRule | null {
  return ruleset === 'dnd5e' ? 'dnd5e' : ruleset === 'pf2e' ? 'pf2e' : null;
}

/** A sheet's attacks (none when the system or the sheet has none). */
export function attacksOf(book: SlotBook | undefined, sheet: any): NpcAttack[] {
  if (!book || !sheet) return [];
  const rule = attackRule(book.table.ruleset);
  if (rule === 'dnd5e') {
    const list = book.at(sheet, 'system.aotm.attacks');
    if (!Array.isArray(list)) return [];
    const named = list.filter((a: any) => a && typeof a.name === 'string');
    // a sheet with weapons: those (the unarmed strike only when there is nothing else)
    const armed = named.filter((a: any) => !a.unarmed);
    return (armed.length ? armed : named).map((a: any, i: number) => ({
      id: `atk:${i}`, name: String(a.name), hit: Number(a.hit) || 0,
      damage: String(a.damage || ''), type: String(a.damageText || '').replace(/^[\d\sd+−-]+/, '').trim(),
      ...(a.damageTextIt ? { typeIt: String(a.damageTextIt).replace(/^[\d\sd+−-]+/, '').trim() } : {}),
    }));
  }
  if (rule === 'pf2e') {
    const items = Array.isArray(sheet.items) ? sheet.items : [];
    return items.filter((x: any) => x?.type === 'melee').map((x: any, i: number) => {
      const rolls = Object.values(x.system?.damageRolls || {}) as any[];
      return {
        id: `atk:${i}`, name: String(x.name || '?'), hit: Number(x.system?.bonus?.value) || 0,
        damage: rolls.map((r) => String(r?.damage || '')).filter(Boolean).join('+'), type: rolls.map((r) => String(r?.damageType || '')).filter(Boolean).join(', '),
      };
    });
  }
  return [];
}

/** The defence an attack is rolled against (AC; Daggerheart's Evasion), and what it is called. */
export function defenceOf(book: SlotBook | undefined, sheet: any): number | null {
  if (!book || !sheet) return null;
  if (book.table.ruleset === 'dnd5e') {
    const n = Number(book.at(sheet, 'system.attributes.ac.value'));
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  for (const id of ['values.ac', 'values.evasion']) {
    const slot = book.slot(id);
    if (slot) {
      const n = book.number(sheet, slot);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
  }
  return null;
}

/** Whether the defence is Evasion (Daggerheart) rather than an armour class. */
export function defenceIsEvasion(book: SlotBook | undefined): boolean {
  return !!book && !book.slot('values.ac') && !!book.slot('values.evasion');
}

export interface AttackRoll {
  faces: number[];
  /** The die kept (advantage: the higher; disadvantage: the lower). */
  kept: number;
  total: number;
  /** Against a defence: whether it hits. */
  hit?: boolean;
  crit: boolean;
  /** A natural 1. */
  fumble: boolean;
  vs?: number;
}

/** Rolls to hit: one d20, or two with advantage or disadvantage (5e), plus the attack's bonus. */
export function rollAttack(a: NpcAttack, rule: AttackRule, mode: 'normal' | 'adv' | 'dis', vs?: number | null, faces?: number[], die: (n: number) => number = cryptoDie): AttackRoll {
  const n = mode === 'normal' || rule !== 'dnd5e' ? 1 : 2;
  const f = Array.from({ length: n }, (_, i) => faces?.[i] ?? die(20));
  const kept = n === 1 ? f[0] : mode === 'adv' ? Math.max(...f) : Math.min(...f);
  const total = kept + a.hit;
  const has = typeof vs === 'number' && Number.isFinite(vs);
  if (rule === 'pf2e') {
    let crit = kept === 20, hit: boolean | undefined;
    if (has) {
      let d = total >= vs! + 10 ? 3 : total >= vs! ? 2 : total <= vs! - 10 ? 0 : 1;
      if (kept === 20) d = Math.min(3, d + 1);
      if (kept === 1) d = Math.max(0, d - 1);
      hit = d >= 2; crit = d >= 3;
    }
    return { faces: f, kept, total, crit, fumble: kept === 1, ...(has ? { hit, vs: vs! } : {}) };
  }
  const crit = kept === 20;
  const hit = has ? crit || (kept !== 1 && total >= vs!) : undefined;
  return { faces: f, kept, total, crit, fumble: kept === 1, ...(has ? { hit, vs: vs! } : {}) };
}

export interface DamageRoll { dice: string; results: number[]; total: number }

/** The dice of a damage formula ("1d6+2", "2d8 + 1d6 + 3"): each term, signed. */
export function damageTerms(expr: string): { n: number; sides: number; sign: number }[] {
  const out: { n: number; sides: number; sign: number }[] = [];
  const re = /([+\-−]?)(\d+)(?:d(\d+))?/g;
  let m: RegExpExecArray | null;
  const clean = String(expr || '').replace(/\s+/g, '');
  while ((m = re.exec(clean))) out.push({ n: Number(m[2]), sides: m[3] ? Number(m[3]) : 0, sign: m[1] === '-' || m[1] === '−' ? -1 : 1 });
  return out;
}

/** Rolls damage: a critical doubles the dice (5e) or the total (PF2e). `faces`: the dice tower's, in order. */
export function rollDamage(expr: string, rule: AttackRule, crit: boolean, faces?: number[], die: (n: number) => number = cryptoDie): DamageRoll {
  const terms = damageTerms(expr);
  const results: number[] = [];
  let k = 0, total = 0;
  const parts: string[] = [];
  for (const term of terms) {
    if (!term.sides) { total += term.sign * term.n; parts.push(`${term.sign < 0 ? '−' : '+'}${term.n}`); continue; }
    const n = rule === 'dnd5e' && crit ? term.n * 2 : term.n;
    let sum = 0;
    for (let i = 0; i < n; i++) { const v = faces?.[k++] ?? die(term.sides); results.push(v); sum += v; }
    total += term.sign * sum;
    parts.push(`${term.sign < 0 ? '−' : parts.length ? '+' : ''}${n}d${term.sides}`);
  }
  if (rule === 'pf2e' && crit) total *= 2;
  return { dice: parts.join('') + (rule === 'pf2e' && crit ? ' ×2' : ''), results, total: Math.max(0, total) };
}

/** The dice a damage roll throws (for the dice tower), by size. */
export function damageDice(expr: string, rule: AttackRule, crit: boolean): { qty: number; sides: number }[] {
  return damageTerms(expr).filter((x) => x.sides).map((x) => ({ qty: rule === 'dnd5e' && crit ? x.n * 2 : x.n, sides: x.sides }));
}
