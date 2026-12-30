/**
 * The Daggerheart sheet's domain cards, chosen from the SRD through gm-central (its §7.28): the
 * slots (5 in the loadout, 4 in the vault), what a chosen card writes into its slot, moving it
 * between loadout and vault, removing it, and which cards the picker offers first (the
 * character's domains, up to its level).
 *
 * A slot (`system.cards.xN`) keeps `name` and the player's own `text` (the notes) as before, and,
 * for a card chosen from the list, `card`: `{ id, domain, level, type, recallCost, page }`. The
 * card's text is never written to the sheet: the sheet shows it fetched live from gm-central, only
 * to a reader gm-central lets read it (the SRD's licence: §7.28). Pure functions (no Angular), so
 * the logic tests run in Node.
 */
import { t } from '../i18n/i18n';

export const RULESET = 'aotm:daggerheart';
export const LOADOUT = ['x1', 'x2', 'x3', 'x4', 'x5'] as const;
export const VAULT = ['x6', 'x7', 'x8', 'x9'] as const;
export const SLOTS = [...LOADOUT, ...VAULT] as const;
export type SlotId = (typeof SLOTS)[number];
export type Group = 'loadout' | 'vault';

/** What a slot keeps of a card chosen from the list (its text is fetched, never kept). */
export interface CardRef { id: string; domain?: string; level?: number; type?: string; recallCost?: number; page?: number | null }
export interface Slot { name?: string; text?: string; card?: CardRef }

/** A card as gm-central gives it (`GET /rulesets/aotm:daggerheart/cards`). */
export interface SrdCard {
  id: string; name: string; domain: string; level: number; type: string; recallCost: number;
  text: string; paragraphs: string[]; page?: number | null; source?: { title?: string; page?: number | null };
}
export interface SrdNotice {
  attribution?: string; licence?: string; licenceUrl?: string; source?: string; sourceTitle?: string;
  modifications?: string; compatibility?: string; endorsement?: string;
}

export function isSlot(id: string): id is SlotId { return (SLOTS as readonly string[]).includes(id); }
export function groupOf(id: SlotId): Group { return (LOADOUT as readonly string[]).includes(id) ? 'loadout' : 'vault'; }
export function slotsOf(g: Group): readonly SlotId[] { return g === 'loadout' ? LOADOUT : VAULT; }
/** 1–5 in the loadout, 1–4 in the vault (the sheet prints 1–9). */
export function numberIn(id: SlotId): number { return slotsOf(groupOf(id)).indexOf(id) + 1; }

/** "loadout slot 2", "vault slot 1" (in the app's language). */
export function slotWords(id: SlotId): string {
  return t('dhc.slot.' + groupOf(id), { n: sheetNumber(id) });
}

/** The number the sheet prints on the slot (1–9). */
export function sheetNumber(id: SlotId): number { return SLOTS.indexOf(id) + 1; }

export function slotOf(sheet: any, id: SlotId): Slot {
  const s = sheet?.system?.cards?.[id];
  return s && typeof s === 'object' ? s : {};
}

/** A card is in the slot: chosen from the list or typed by name (notes alone are not a card). */
export function hasCard(s: Slot): boolean { return !!s.card || !!String(s.name ?? '').trim(); }

export function isEmpty(s: Slot): boolean {
  return !String(s.name ?? '').trim() && !String(s.text ?? '').trim() && !s.card;
}

/** A deep copy of the sheet with the slot replaced (the other slots untouched). */
function withSlot(sheet: any, id: SlotId, slot: Slot | null): any {
  const next = structuredCloneSafe(sheet);
  next.system ??= {};
  next.system.cards = next.system.cards && typeof next.system.cards === 'object' ? next.system.cards : {};
  if (slot === null) next.system.cards[id] = { name: '', text: '' };
  else next.system.cards[id] = slot;
  return next;
}

function structuredCloneSafe<T>(x: T): T { return JSON.parse(JSON.stringify(x ?? {})); }

/** What a chosen card writes: its name and fields; the player's notes stay as they were. */
export function refOf(c: SrdCard): CardRef {
  return { id: c.id, domain: c.domain, level: c.level, type: c.type, recallCost: c.recallCost, page: c.page ?? c.source?.page ?? null };
}

export function chooseCard(sheet: any, id: SlotId, c: SrdCard): any {
  const old = slotOf(sheet, id);
  return withSlot(sheet, id, { ...old, name: c.name, card: refOf(c) });
}

/** The slot emptied: name, notes and card (the page offers to undo it). */
export function removeCard(sheet: any, id: SlotId): any {
  return withSlot(sheet, id, null);
}

/** The first empty slot of the other group, or null when that group is full. */
export function moveTarget(sheet: any, id: SlotId): SlotId | null {
  const other: Group = groupOf(id) === 'loadout' ? 'vault' : 'loadout';
  return slotsOf(other).find((x) => isEmpty(slotOf(sheet, x))) ?? null;
}

/** The card (with its notes) moved to the other group's first empty slot; null when it is full. */
export function moveCard(sheet: any, id: SlotId): { sheet: any; to: SlotId } | null {
  const to = moveTarget(sheet, id);
  if (!to) return null;
  const moved = slotOf(sheet, id);
  return { sheet: withSlot(withSlot(sheet, to, structuredCloneSafe(moved)), id, null), to };
}

/** A name typed in the picker (a card not in the list): the name, no card fields, the notes kept. */
export function typeCard(sheet: any, id: SlotId, name: string): any {
  const { card: _drop, ...old } = slotOf(sheet, id);
  return withSlot(sheet, id, { ...old, name: name.trim() });
}

/** The card in `from` brought to `to`; what was in `to` goes to `from` (a swap). */
export function bringCard(sheet: any, from: SlotId, to: SlotId): any {
  const a = structuredCloneSafe(slotOf(sheet, from)), b = structuredCloneSafe(slotOf(sheet, to));
  return withSlot(withSlot(sheet, to, a), from, isEmpty(b) ? null : b);
}

/** The cards already on the sheet: id → slot (the picker marks them). */
export function held(sheet: any): Map<string, SlotId> {
  const out = new Map<string, SlotId>();
  for (const id of SLOTS) {
    const c = slotOf(sheet, id).card;
    if (c?.id) out.set(c.id, id);
  }
  return out;
}

function fold(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * The domains the sheet names (its free-text `system.domains`, e.g. "Blade & Bone"), among the
 * list's; failing that, the domains of the class it names. Matched as whole words, any case.
 */
export function sheetDomains(sheet: any, domains: { name: string; classes?: string[] }[]): string[] {
  const words = new Set(fold(String(sheet?.system?.domains ?? '')).split(/[^a-z0-9]+/).filter(Boolean));
  const named = domains.filter((d) => words.has(fold(d.name))).map((d) => d.name);
  if (named.length) return named;
  const cls = fold(String(sheet?.system?.class ?? '')).trim();
  if (!cls) return [];
  return domains.filter((d) => (d.classes || []).some((c) => fold(c) === cls)).map((d) => d.name);
}

/** The character's level (`system.level`), or null when the sheet has none yet. */
export function sheetLevel(sheet: any): number | null {
  const n = Number(String(sheet?.system?.level ?? '').trim());
  return Number.isFinite(n) && n >= 1 && n <= 10 ? Math.floor(n) : null;
}

/** The picker's list: these domains (none: all), up to this level (null: any), matching the words. */
export function filterCards(cards: SrdCard[], o: { domains?: string[]; maxLevel?: number | null; q?: string }): SrdCard[] {
  const want = new Set((o.domains || []).map(fold));
  const words = fold(o.q || '').split(/\s+/).filter(Boolean);
  const out = cards.filter((c) => (!want.size || want.has(fold(c.domain))) && (o.maxLevel == null || c.level <= o.maxLevel));
  if (!words.length) return out;
  const score = (c: SrdCard) => {
    const name = fold(c.name);
    if (words.every((w) => name.includes(w))) return name.startsWith(words[0]) ? 0 : 1;
    const text = fold(c.text || '');
    return words.every((w) => name.includes(w) || text.includes(w)) ? 2 : -1;
  };
  return out.map((c, i) => ({ c, i, s: score(c) })).filter((x) => x.s >= 0).sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.c);
}

/** A paragraph's runs: the SRD's bold (`**…**`) as `strong`, the rest as text (never HTML). */
export function runs(p: string): { text: string; strong: boolean }[] {
  const out: { text: string; strong: boolean }[] = [];
  String(p || '').split('**').forEach((t, i) => { if (t) out.push({ text: t, strong: i % 2 === 1 }); });
  return out;
}

/** "Ember · Level 2 · Spell · Recall Cost 1": the card's fields in words (`w` gives the words). */
export function metaLine(c: { domain?: string; level?: number; type?: string; recallCost?: number }, w: (k: string, p?: any) => string): string {
  const parts: string[] = [];
  if (c.domain) parts.push(c.domain);
  if (c.level != null) parts.push(w('dhc.level', { n: c.level }));
  if (c.type) parts.push(w('dhc.type.' + c.type.toLowerCase()) || c.type);
  if (c.recallCost != null) parts.push(w('dhc.recall', { n: c.recallCost }));
  return parts.map((x) => x.replace(/ /g, '\u00a0')).join(' · ');  // each part kept on one line
}
