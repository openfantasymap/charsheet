/**
 * The essential sheet: a character sheet for any ruleset AOTM has no sheet of (a ruleset made by
 * gm-central's editors, `gmc:savage-worlds`; or one of AOTM's systems that has no sheet yet). Its
 * template is `src/assets/templates/essential/` (`generic: true` in its rules.json: not a system
 * of its own).
 *
 * What it keeps (AOTM's own JSON, so Tabula's `aotm` paths):
 *
 *     name, img                                   the name and the portrait
 *     system.concept, system.notes                 a line and free notes
 *     system.tracks.<key> {label, value, max, n, control?}   hit points, resources: current/max
 *     system.stats.<key>  {label, value, n}        free stats (a number, a die "d8", a word)
 *     system.conditions.<key> {label, on, n}       conditions, on or off
 *     system.roll                                  how a stat is rolled: "1d20+", "1d100<=", "pool:d6", "pool:d6>=6", "2d6+", "2d20<="
 *     system.xp                                    experience
 *     items[] {type: spell | loot | feat, name, system.description, compendium?}
 *
 * Tracks, stats and conditions are keyed by a slug of their label (`hp`, `wild-die`), made once:
 * renaming a track keeps its key. The same label on two sheets is the same key, so the live
 * table's generic slots (`tracks.hp`, `values.agility`, `roll.agility`, `conditions.shaken`) are
 * one column of the master's grid for every character that has it. The order is `n` (the API's
 * JSON column does not keep key order).
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import type { Slot } from './live/slots';

export const ESSENTIAL = 'essential';
export type FreeGroup = 'tracks' | 'stats' | 'conditions';
export interface FreeEntry { label: string; value?: any; max?: number | null; on?: boolean; n: number; control?: 'master' | 'player' }

/** How a stat rolls, as the live table's slot dice say it. */
export const ROLL_MODES = [
  { id: '1d20+', key: 'ess.roll.d20' },
  { id: '1d100<=', key: 'ess.roll.d100' },
  { id: 'pool:d6', key: 'ess.roll.pool' },
  // Year Zero games: each 6 a success, and the roll may be pushed once (team/team-pool.ts)
  { id: 'pool:d6>=6', key: 'ess.roll.yze' },
  { id: '2d6+', key: 'ess.roll.2d6' },
  // 2d20 games: two stats picked for each roll (rollable/roll-2d20.dialog.ts), 2d20 at or under their sum
  { id: '2d20<=', key: 'ess.roll.2d20' },
  // TRIPOD (Gran Meccanismo, roll-tripod.ts): a pool of d6, 4-5 one success and 6 two, against a Difficulty's dice
  { id: 'tripod', key: 'ess.roll.tripod' },
] as const;

interface SystemLike { id: string; sheets: string[]; teams?: string[]; keepEssential?: boolean }

/** The template a game's characters use: its own when it has a sheet, else the essential one. */
export function templateOf(game: string, systems: SystemLike[]): string {
  const s = systems.find((x) => x.id === game);
  return s && s.sheets.length ? game : ESSENTIAL;
}

/** Whether a character shows the essential sheet: its game has no sheet and it is AOTM's own JSON
 * (a Foundry or Roll20 import of a sheetless system keeps its readable list); never a team sheet. */
export function usesEssential(game: string, systems: SystemLike[], sheet?: any): boolean {
  // a team sheet (a Coriolis ship) has its kind's own template, even where characters have none
  if (sheet && systems.find((x) => x.id === game)?.teams?.includes(sheet.type)) return false;
  // a character made on the essential sheet before its game had a sheet of its own keeps it when the
  // game says so (systems.json `keepEssential`: Gran Meccanismo), so nothing saved moves
  if (sheet?.sheet === ESSENTIAL && systems.find((x) => x.id === game)?.keepEssential) return true;
  if (templateOf(game, systems) !== ESSENTIAL) return false;
  if (!sheet) return true;
  if (sheet.sheet === ESSENTIAL) return true;
  return !Array.isArray(sheet.attribs) && !(sheet._stats && typeof sheet._stats.systemId === 'string');
}

/**
 * The starting sheet a ruleset gives its characters (gm-central §7.18: its own, or its base's: a
 * 2d20 game's Stress and Momentum, a Forged in the Dark game's Stress and Trauma).
 */
export interface EssentialPreset { roll?: string; tracks?: { label: string; max?: number; control?: 'master' | 'player' }[]; stats?: { label: string; value?: string }[]; conditions?: string[] }

/** A blank essential character: a name and, when its ruleset has a starting sheet, its tracks, stats and conditions (the player adds the rest). */
export function blankEssential(name: string, game: string, preset?: EssentialPreset | null): any {
  const system: any = { concept: '', notes: '', tracks: {}, stats: {}, conditions: {}, roll: '1d20+', xp: 0 };
  if (preset) {
    if (preset.roll && ROLL_MODES.some((m) => m.id === preset.roll)) system.roll = preset.roll;
    (preset.tracks || []).forEach((t, n) => {
      const k = keyFor(t.label, Object.keys(system.tracks));
      system.tracks[k] = { label: t.label, value: t.max ?? 0, max: t.max ?? null, n, ...(t.control ? { control: t.control } : {}) };
    });
    (preset.stats || []).forEach((t, n) => { system.stats[keyFor(t.label, Object.keys(system.stats))] = { label: t.label, value: t.value ?? '', n }; });
    (preset.conditions || []).forEach((label, n) => { system.conditions[keyFor(label, Object.keys(system.conditions))] = { label, on: false, n }; });
  }
  return { name, game, type: 'character', sheet: ESSENTIAL, img: '', items: [], system };
}

export function slug(s: string): string {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
}

/** A key for a new entry: the label's slug, `-2`, `-3`… when the sheet has it already. */
export function keyFor(label: string, taken: Iterable<string>): string {
  const t = new Set(taken);
  const base = slug(label) || 'x';
  let k = /^[a-z]/.test(base) ? base : `x-${base}`.slice(0, 40);
  for (let n = 2; t.has(k); n++) k = `${base}-${n}`;
  return k;
}

const groupOf = (sheet: any, g: FreeGroup): Record<string, FreeEntry> => {
  const v = sheet?.system?.[g];
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
};

/** A group's entries, in their order. */
export function entries(sheet: any, g: FreeGroup): [string, FreeEntry][] {
  return Object.entries(groupOf(sheet, g)).filter(([, e]) => e && typeof e === 'object')
    .sort((a, b) => (a[1].n ?? 0) - (b[1].n ?? 0) || a[0].localeCompare(b[0]));
}

const clone = (x: any) => JSON.parse(JSON.stringify(x ?? {}));

/** A copy of the sheet with a new entry (its key from the label). */
export function addEntry(sheet: any, g: FreeGroup, label: string, init: Partial<FreeEntry> = {}): { sheet: any; key: string } {
  const out = clone(sheet);
  out.system ||= {};
  const grp = (out.system[g] = groupOf(out, g));
  const key = keyFor(label, Object.keys(grp));
  const n = Math.max(0, ...Object.values(grp).map((e: any) => Number(e?.n) || 0)) + 1;
  const e: FreeEntry = { label: String(label).trim().slice(0, 60), n, ...init };
  if (g === 'tracks') { e.value = Number(init.value ?? init.max ?? 0) || 0; e.max = init.max === undefined || init.max === null || (init.max as any) === '' ? null : Number(init.max); }
  if (g === 'conditions') e.on = !!init.on;
  if (g === 'stats') e.value = normalValue(init.value);
  grp[key] = e;
  return { sheet: out, key };
}

/** A copy of the sheet without the entry. */
export function removeEntry(sheet: any, g: FreeGroup, key: string): any {
  const out = clone(sheet);
  if (out.system?.[g]) delete out.system[g][key];
  return out;
}

/** A stat as typed: a number when it is one ("12" -> 12), else the text ("d8", "Legendary"). */
export function normalValue(v: any): any {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim().slice(0, 40);
  return s !== '' && /^[-+]?\d+(\.\d+)?$/.test(s) ? Number(s) : s;
}

/** A stat's dice: a die stat ("d8") rolls that die; a number rolls the sheet's mode. */
export function diceFor(value: any, mode: string | undefined): string | null {
  const m = /^d(\d{1,3})$/i.exec(String(value ?? '').trim());
  if (m) return `1d${m[1]}`;
  if (typeof normalValue(value) === 'number') return mode || '1d20+';
  return null;
}

/** Where an essential sheet keeps its Nudges (TRIPOD): the track labelled Nudges (Spinte), as a path; undefined without one. */
export function nudgesPathOf(sheet: any): string | undefined {
  const hit = Object.entries((sheet?.system?.tracks || {}) as Record<string, any>).find(([, e]) => /^(nudges?|spint[ae])$/i.test(String(e?.label || '').trim()));
  return hit ? `system.tracks.${hit[0]}.value` : undefined;
}

/** The items of one type (the essential lists: spell, loot, feat), with their index in `items`. */
export function itemsOf(sheet: any, type: string): { item: any; index: number }[] {
  return (Array.isArray(sheet?.items) ? sheet.items : []).map((item: any, index: number) => ({ item, index })).filter((x: any) => x.item?.type === type);
}

const id16 = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

export function addItem(sheet: any, type: string, name: string, note = ''): any {
  const out = clone(sheet);
  out.items = Array.isArray(out.items) ? out.items : [];
  out.items.push({ _id: id16(), type, name: String(name).trim().slice(0, 200), system: { description: String(note || '').trim().slice(0, 2000) } });
  return out;
}

export function removeItem(sheet: any, index: number): any {
  const out = clone(sheet);
  if (Array.isArray(out.items)) out.items.splice(index, 1);
  return out;
}

/**
 * The live table's generic slots for the sheets at a table: one per track, stat and condition
 * any of them has (the first label met names it), plus a rollable per stat that rolls.
 *   tracks.<key>     track (counter without max)  system.tracks.<key>.value (max: .max)
 *   values.<key>     value                         system.stats.<key>.value
 *   roll.<key>       rollable                      system.stats.<key>.value, dice from the sheet
 *   conditions.<key> flag                          system.conditions.<key>.on
 */
export function freeSlots(sheets: any[]): Slot[] {
  const out = new Map<string, Slot>();
  for (const sh of sheets || []) {
    if (!sh || typeof sh !== 'object') continue;
    const mode = typeof sh.system?.roll === 'string' ? sh.system.roll : undefined;
    for (const [k, e] of entries(sh, 'tracks')) {
      const id = `tracks.${k}`;
      if (out.has(id)) continue;
      const hasMax = e.max !== null && e.max !== undefined && (e.max as any) !== '';
      out.set(id, { id, label: e.label || k, kind: hasMax ? 'track' : 'counter', group: 'Tracks', min: 0,
                    control: e.control === 'master' ? 'master' : 'player', at: { aotm: `system.tracks.${k}.value` },
                    ...(hasMax ? { maxAt: { aotm: `system.tracks.${k}.max` } } : {}) });
    }
    for (const [k, e] of entries(sh, 'stats')) {
      const v = normalValue(e.value);
      if (!out.has(`values.${k}`)) {
        out.set(`values.${k}`, { id: `values.${k}`, label: e.label || k, kind: 'value', group: 'Stats', control: 'player',
                                 type: typeof v === 'number' ? 'number' : 'text', at: { aotm: `system.stats.${k}.value` } });
      }
      const dice = diceFor(v, mode);
      if (dice && !out.has(`roll.${k}`)) {
        out.set(`roll.${k}`, { id: `roll.${k}`, label: e.label || k, kind: 'rollable', group: 'Rolls', dice, at: { aotm: `system.stats.${k}.value` } });
      }
    }
    for (const [k, e] of entries(sh, 'conditions')) {
      const id = `conditions.${k}`;
      if (!out.has(id)) out.set(id, { id, label: e.label || k, kind: 'flag', group: 'Conditions', control: 'player', at: { aotm: `system.conditions.${k}.on` } });
    }
  }
  return [...out.values()];
}

/**
 * The rules a table on an essential-sheet game plays with: the essential template's (its static
 * slots: experience, the items list), the game's own slots for Foundry and Roll20 imports when
 * AOTM has a sheetless template of it (their `aotm` paths dropped: AOTM's own characters are
 * essential ones), and the generic slots of the sheets at the table.
 */
export function essentialRules(essential: any, systemRules: any, sheets: any[]): any {
  const base: Slot[] = (essential?.slots || []).map((s: Slot) => ({ ...s, at: { ...s.at } }));
  const ids = new Set(base.map((s) => s.id));
  const slots = [...base];
  for (const s of systemRules?.slots || []) {
    if (ids.has(s.id)) continue;
    const at = { ...s.at };
    delete at.aotm;
    if (!Object.keys(at).length) continue;
    slots.push({ ...s, at });
    ids.add(s.id);
  }
  for (const s of freeSlots(sheets)) {
    const i = slots.findIndex((x) => x.id === s.id);
    if (i < 0) slots.push(s);
    else slots[i] = { ...slots[i], ...s, at: { ...slots[i].at, ...s.at } };
  }
  // a Year Zero game's push in its own words (Coriolis: rules.json `rules.roll.default.push`)
  const push = systemRules?.rules?.roll?.default?.push;
  return {
    ...essential,
    ...(push ? { rules: { ...(essential?.rules || {}), roll: { ...(essential?.rules?.roll || {}), default: { ...(essential?.rules?.roll?.default || {}), push } } } } : {}),
    id: ESSENTIAL,
    name: systemRules?.name || essential?.name,
    tabula: { ...(systemRules?.tabula?.foundry ? { foundry: systemRules.tabula.foundry } : {}), ...(systemRules?.tabula?.roll20 ? { roll20: systemRules.tabula.roll20 } : {}) },
    slots,
  };
}

/** What the generic slots of a set of sheets are, as one string: a book is the same while it is. */
export function freeSignature(sheets: any[]): string {
  return freeSlots(sheets).map((s) => `${s.id}:${s.kind}:${s.dice || ''}`).sort().join('|');
}

/**
 * A blank character of a system that has a sheet: its `<type>/blank.json` when the template has one
 * (the sheet's fields at their starting values: Vampire's attributes at 1, skills at 0, Hunger 1),
 * else only a name. The name, game and type are the ones given; ids, stamps and notes (`_about`) are never copied.
 */
export function blankFrom(base: any, name: string, game: string, type: string): any {
  const start = base && typeof base === 'object' && !Array.isArray(base) ? structuredClone(base) : {};
  for (const k of Object.keys(start)) if (k === 'aotm' || k === 'id' || k.startsWith('_')) delete start[k];
  return { system: {}, ...start, name, game, type };
}
