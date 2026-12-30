/**
 * Team sheets: sheets that belong to a party, not to one player (a starship, later a Coriolis
 * ship, a Blades crew). Each system names its kinds in rules.json `teams`:
 *
 *     "teams": { "starship": {
 *       "label": {"en": "Starship", "it": "Astronave"}, "add": …, "about": …, "newName": …,
 *       "icon": "rocket_launch",                 // a Material icon (generic: no logos)
 *       "roll": { "mode": "2d20", …, "pick": { System + Department, "minDice": 1, "dice": 1 } },
 *       "slots": [ {"id": "tracks.shields", "label": …, "kind": "counter", "at": {"aotm": …}, "maxAt": …}, … ]
 *     } }
 *
 * and its template is `<system>/<kind>/sheet.html`. The API (aotm core/team_views.py) keeps them:
 * the master makes them, everyone seated reads them, the master and (when allowed) the seated
 * players edit them, saved path by path so two editors never undo each other.
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { getPath } from '../field-path';
import { lang, t } from '../i18n/i18n';
import { PickRule, Words, words } from '../roll-2d20';
import './team-strings';

export interface TeamSlot {
  id: string;
  label: Words;
  kind: 'counter' | 'flag' | string;
  group?: Words;
  min?: number;
  max?: number;
  at: Record<string, string>;
  maxAt?: Record<string, string>;
}

export interface TeamKind {
  id: string;
  label: Words;
  add?: Words;
  /** "New starship": one of the player's own, prepared for a party (prep.ts). */
  create?: Words;
  /** "Add another ship", once the party has one of this kind. */
  another?: Words;
  about?: Words;
  /** Words for the sheet's other fields (`system.designation`: Registry), by path or by the path they're under. */
  labels?: Record<string, Words>;
  newName?: Words;
  icon?: string;
  /** The posts a crew member may hold (a Coriolis ship's Pilot...): the crew roster offers them. */
  stations?: { key: string; label: Words }[];
  /** The crew roster's own words (a gang has members with roles, not a crew aboard). */
  roster?: { title?: Words; lede?: Words; station?: Words; none?: Words };
  /** `pick`: a 2d20 System + Department; `choose` (modes pool and highest): what the table may roll with (team-pool.ts). */
  roll?: { mode?: string; pick?: PickRule; extra?: string; name?: Words; choose?: { key: string; label: Words; pool: string; nameAt?: string }[]; [k: string]: any };
  slots: TeamSlot[];
}

/** A team sheet as the API lists it (`party.team`, GET /parties/{pid}/team). */
export interface TeamRow {
  id: string; name: string; game: string; type: string;
  players_edit: boolean; can_edit: boolean;
  updated: string; last_by: string; last_at: string | null;
  /** Who brought it, when not the master (a player's prepared ship): "Remove" may give it back. */
  brought_by?: string;
}

/** A ship or a crew a seated player offers to the party (`party.team_offers`). */
export interface TeamOffer { id: number; character: string; name: string; type: string; by: string; mine: boolean; at: string }

/** The team kinds a system's rules.json names (the ones with a sheet: `only`, from systems.json). */
export function teamKinds(rules: any, only?: string[]): TeamKind[] {
  const t = rules?.teams;
  if (!t || typeof t !== 'object') return [];
  return Object.entries(t)
    .filter(([id, k]) => !!k && typeof k === 'object' && (!only || only.includes(id)))
    .map(([id, k]: [string, any]) => ({ ...k, id, slots: Array.isArray(k.slots) ? k.slots : [] }));
}

export function kindOf(rules: any, type: string): TeamKind | undefined {
  return teamKinds(rules).find((k) => k.id === type);
}

/** A kind's name ("Starship"), in the page's language; the type itself when the rules don't say. */
export function kindLabel(kind: TeamKind | undefined, type: string, l: string = lang()): string {
  return words(kind?.label, l) || type;
}

const num = (v: any): number | null => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export interface TrackNow { slot: TeamSlot; id: string; label: string; kind: string; at: string; value: number; max: number | null; on: boolean }

/** A team sheet's tracks as they are now (the master's panel at the table): value, maximum, flags. */
export function tracksOf(kind: TeamKind | undefined, sheet: any, l: string = lang()): TrackNow[] {
  if (!kind || !sheet) return [];
  const out: TrackNow[] = [];
  for (const s of kind.slots) {
    const at = s.at?.['aotm'];
    if (!at) continue;
    const raw = getPath(sheet, at);
    const maxAt = s.maxAt?.['aotm'];
    const max = maxAt ? num(getPath(sheet, maxAt)) ?? (s.max ?? null) : (s.max ?? null);
    const on = typeof raw === 'string' ? !['', '0', 'off', 'false', 'no'].includes(raw.trim().toLowerCase()) : !!raw;
    out.push({ slot: s, id: s.id, label: words(s.label, l) || s.id, kind: s.kind, at, value: num(raw) ?? 0, max, on });
  }
  return out;
}

/** A counter's next value: within its minimum and its maximum (when it has one). */
export function clampTrack(t: Pick<TrackNow, 'max' | 'slot'>, value: number): number {
  const lo = t.slot.min ?? 0;
  const v = Math.max(lo, Math.trunc(Number(value) || 0));
  return t.max !== null && t.max !== undefined && t.max >= lo ? Math.min(v, t.max) : v;
}

/**
 * The path the API is sent for a change the sheet made at `path`: the path itself, or, where it
 * goes through Foundry's typed item list (`items.talent.name`) or a Roll20 attribute (`@stress`),
 * the list it lands in (`items`, `attribs`), sent whole. The API sets plain paths only.
 */
export function patchPath(sheet: any, path: string): string {
  if (path.startsWith('@')) return 'attribs';
  const steps = path.split('.');
  let cur = sheet;
  for (let i = 0; i < steps.length; i++) {
    if (Array.isArray(cur) && !/^\d+$/.test(steps[i])) return steps.slice(0, i).join('.') || steps[0];
    if (cur === null || cur === undefined || typeof cur !== 'object') return steps.join('.');
    cur = Array.isArray(cur) ? cur[parseInt(steps[i], 10)] : cur[steps[i]];
  }
  return steps.join('.');
}

const PATH_RE = /^[A-Za-z0-9_@-]{1,80}(\.[A-Za-z0-9_@-]{1,80}){0,11}$/;
const LOCKED = new Set(['aotm', 'game', 'type', 'sheet', '_stats']);

/** Whether the API takes a path (core/team_views.py PATH_RE and LOCKED). */
export function sendable(path: string): boolean {
  return path.length <= 200 && PATH_RE.test(path) && !LOCKED.has(path.split('.')[0]);
}

/**
 * The changes made on a team sheet since the last save, as paths: `take` builds the PATCH body
 * (`{set: {path: value}}`) from the sheet as it is now and empties the list; `giveBack` puts the
 * paths of a save that failed back, so the next save sends them again.
 */
export class PatchQueue {
  private paths = new Set<string>();

  add(sheet: any, path: string) {
    const p = patchPath(sheet, path);
    if (sendable(p)) this.paths.add(p);
  }

  get size(): number { return this.paths.size; }

  take(sheet: any, max = 64): { set: Record<string, any> } | null {
    if (!this.paths.size) return null;
    // a path under another one in the list goes with it
    const all = [...this.paths].sort();
    const keep = all.filter((p) => !all.some((q) => q !== p && p.startsWith(q + '.')));
    const now = keep.slice(0, max);
    for (const p of now) this.paths.delete(p);
    for (const p of all) if (!keep.includes(p)) this.paths.delete(p);
    const set: Record<string, any> = {};
    for (const p of now) {
      const v = getPath(sheet, p, true);
      set[p] = v === undefined ? null : JSON.parse(JSON.stringify(v));
    }
    return { set };
  }

  giveBack(body: { set: Record<string, any> } | null) {
    for (const p of Object.keys(body?.set || {})) this.paths.add(p);
  }
}

/**
 * Words for a changed path: the kind's slot or roll rating it is, a crew member's station, one of the
 * kind's `labels` (the path or one it is under), else its last steps made readable.
 */
export function pathLabel(path: string, kind: TeamKind | undefined, l: string = lang(), names: Record<string, string> = {}): string {
  for (const s of kind?.slots || []) {
    if (s.at?.['aotm'] === path || s.maxAt?.['aotm'] === path) return words(s.label, l);
  }
  for (const g of kind?.roll?.pick?.groups || []) {
    for (const it of g.items || []) {
      const at = it.at ?? (g.at ? g.at.split('{key}').join(it.key) : '');
      if (at === path) return `${words(g.label, l)}: ${words(it.label, l) || it.key}`;
    }
  }
  const crew = /^system\.roster\.([^.]+)\.station$/.exec(path);
  if (crew) return t('team.path.station', { name: names[crew[1]] || t('team.someone') });
  const labels = kind?.labels || {};
  const under = Object.keys(labels).filter((k) => path === k || path.startsWith(k + '.')).sort((a, b) => b.length - a.length)[0];
  if (under) return words(labels[under], l);
  if (path === 'name') return t('team.path.name');
  if (path === 'players_edit') return t('team.path.playersEdit');
  const steps = path.split('.').filter((s) => s !== 'system' && s !== 'value');
  return steps.slice(-2).map((s) => s.replace(/[_-]+/g, ' ')).join(' › ') || path;
}

/** "Shields, Breaches: Sensors and 2 more": a trail row's paths in a few words. */
export function pathsText(paths: string[], kind: TeamKind | undefined, l: string = lang(), most = 3, crew: Record<string, string> = {}): string {
  const names = [...new Set(paths.map((p) => pathLabel(p, kind, l, crew)))];
  if (names.length <= most) return names.join(', ');
  return t('team.andMore', { list: names.slice(0, most).join(', '), n: names.length - most });
}

/** "5 minutes ago", "ieri": a time in the page's language, from `now`. */
export function ago(iso: string | null | undefined, now: number = Date.now(), l: string = lang()): string {
  if (!iso) return '';
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return '';
  const s = Math.round((then - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(l, { numeric: 'auto' });
  const a = Math.abs(s);
  if (a < 45) return t('team.justNow');
  if (a < 2700) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 79200) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 2592000) return rtf.format(Math.round(s / 86400), 'day');
  return new Date(then).toLocaleDateString(l);
}

/** One seat of the crew roster: the party's character and the station the ship's sheet gives it. */
export interface CrewMember { cid: string; name: string; player: string; mine: boolean; station: string; path: string }

/** Where a team sheet keeps a seated character's station or role (by the character's id). */
export const stationPath = (cid: string) => `system.roster.${cid}.station`;

/** The crew roster: the party's seats, each with its station on this sheet. */
export function rosterOf(seats: any[], sheet: any): CrewMember[] {
  return (seats || []).filter((s) => s && typeof s.character === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(s.character)).map((s) => {
    const path = stationPath(s.character);
    const v = getPath(sheet, path);
    return { cid: s.character, name: String(s.name || ''), player: String(s.player_name || ''), mine: !!s.mine, station: typeof v === 'string' ? v : '', path };
  });
}

/**
 * A roll the master asks of the table with a team sheet (roll.request `check`): Tabula's check is
 * a slot and a label only, so the sheet goes in the slot's name, `team.<sheet id>`.
 */
export function teamCheck(row: { id: string }, label: string): { slot: string; label: string } {
  return { slot: `team.${String(row.id).toLowerCase()}`, label: String(label).slice(0, 200) };
}

/** The team sheet a roll request is for, if it is one (its check's slot `team.<sheet id>`). */
export function teamOf(check: any): string {
  const m = /^team\.([a-z0-9][a-z0-9_-]{0,63})$/.exec(String(check?.slot || ''));
  return m ? m[1] : '';
}
