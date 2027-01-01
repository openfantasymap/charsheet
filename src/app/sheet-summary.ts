/**
 * The summary of a character sheet, and what is made from it: the compact card the adventure's
 * viewer shows beside an NPC or a ready-made character, the rows of the master's NPC roster, the
 * join page's preview, and the card the master shows the players.
 *
 * A summary is a few named things read from a raw sheet: the name, the portrait, the tracks (hit
 * points, stress…), a few stats and the conditions. The essential sheet (essential.ts) gives them
 * directly (`system.tracks`, `system.stats`, `system.conditions`); a dedicated sheet through its
 * system's slot table (live/slots.ts `SlotBook`). Every field has an id, the live table's slot id
 * (`tracks.hp`, `values.ac`, `conditions.prone`; the portrait is `portrait`): the ids a prep
 * sheet's `public` list names (adventure-graph `sheet.public`).
 *
 * Also here, because they are the same few rules: which `game` a prep sheet's data carries, a
 * blank sheet for a template, what a compendium entry prefills, and the `adv:<adventure>/<node>`
 * reference of a copy brought to a table.
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { blankEssential, entries, ESSENTIAL, normalValue } from './essential';
import { getPath, setPath } from './field-path';
import type { Slot } from './live/slots';

/** How much of a sheet a summary holds: a card, not the sheet. */
export const MAX_TRACKS = 6;
export const MAX_STATS = 6;
export const MAX_CONDITIONS = 16;
/** adventure-graph: `sheet.public` holds at most 32 strings. */
export const MAX_PUBLIC = 32;
export const PORTRAIT = 'portrait';

/** What a summary needs of a slot table (a `SlotBook` is one). */
export interface BookLike { slots: Slot[]; read(sheet: any, slot: Slot): any }

export interface SummaryTrack { id: string; label: string; value: number; max: number | null }
export interface SummaryStat { id: string; label: string; value: string | number }
export interface SummaryCondition { id: string; label: string; on: boolean }
export interface SheetSummary {
  name: string;
  template: string;
  /** The sheet's portrait as it is kept ('' for none): a card shows it only when it is an http(s) address. */
  portrait: string;
  /** The line under the name (the essential sheet's concept), for the GM's own views; never on a card. */
  note: string;
  tracks: SummaryTrack[];
  stats: SummaryStat[];
  conditions: SummaryCondition[];
}

export type SheetVisibility = 'gm' | 'players';
export interface Card { title: string; text: string; media?: string }
/** A summary's field as the "On a card you show the players" list offers it. */
export interface PublicField { key: string; kind: 'portrait' | 'track' | 'stat'; label: string; value: string }

/** An http(s) address (the only portraits that leave the GM's view: never a data: or a local path). */
export function isHttpUrl(v: unknown): v is string {
  if (typeof v !== 'string' || !/^https?:\/\//i.test(v.trim())) return false;
  try { return !!new URL(v.trim()).host; } catch { return false; }
}

const text = (v: unknown, max = 300) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').trim().slice(0, max);
const finite = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Whether a sheet is an essential one (the template says so, or the sheet itself). */
export function isEssential(template: string | null | undefined, sheet?: any): boolean {
  return template === ESSENTIAL || (!template && sheet?.sheet === ESSENTIAL);
}

/**
 * The summary of a raw sheet. `book`: its system's slot table (not needed for the essential sheet);
 * without one a dedicated sheet gives its name and portrait only.
 */
export function summarize(sheet: any, template: string, book?: BookLike | null): SheetSummary {
  const out: SheetSummary = { name: text(sheet?.name), template: template || '', portrait: text(sheet?.img, 2000), note: '', tracks: [], stats: [], conditions: [] };
  if (!sheet || typeof sheet !== 'object') return out;
  if (isEssential(template, sheet)) {
    out.note = text(sheet.system?.concept);
    for (const [k, e] of entries(sheet, 'tracks')) {
      const hasMax = e.max !== null && e.max !== undefined && (e.max as any) !== '';
      out.tracks.push({ id: `tracks.${k}`, label: e.label || k, value: finite(e.value) ?? 0, max: hasMax ? finite(e.max) : null });
    }
    for (const [k, e] of entries(sheet, 'stats')) {
      const v = normalValue(e.value);
      if (v !== '') out.stats.push({ id: `values.${k}`, label: e.label || k, value: v });
    }
    for (const [k, e] of entries(sheet, 'conditions')) out.conditions.push({ id: `conditions.${k}`, label: e.label || k, on: !!e.on });
  } else if (book) {
    const rolls: SummaryStat[] = [];
    for (const s of book.slots) {
      let v: any;
      try { v = book.read(sheet, s); } catch { v = undefined; }
      if ((s.kind === 'track' || s.kind === 'counter') && s.id.startsWith('tracks.')) {
        const value = finite(v && typeof v === 'object' ? v.value : v);
        if (value === null) continue;
        out.tracks.push({ id: s.id, label: s.label, value, max: v && typeof v === 'object' ? finite(v.max) : finite(s.max) });
      } else if (s.kind === 'value') {
        const value = typeof v === 'number' ? v : text(v, 40);
        if (value !== '') out.stats.push({ id: s.id, label: s.label, value });
      } else if (s.kind === 'flag') {
        out.conditions.push({ id: s.id, label: s.label, on: v === true });
      } else if (s.kind === 'rollable') {
        // a rating the sheet has (an ability score, an action's dots): a stat when there is room
        const value = finite(v);
        if (value) rolls.push({ id: s.id, label: s.label, value });
      }
    }
    out.stats.push(...rolls);
  }
  out.tracks = out.tracks.slice(0, MAX_TRACKS);
  out.stats = out.stats.slice(0, MAX_STATS);
  out.conditions = out.conditions.slice(0, MAX_CONDITIONS);
  return out;
}

/** A track in words: "7/12", or "3" when it has no maximum. */
export function trackText(t: { value: number; max?: number | null }): string {
  return t.max === null || t.max === undefined ? String(t.value) : `${t.value}/${t.max}`;
}

/** The fields a GM may mark for a card: the portrait (when there is one), each track, each stat. */
export function publicFields(s: SheetSummary): PublicField[] {
  const out: PublicField[] = [];
  if (s.portrait) out.push({ key: PORTRAIT, kind: 'portrait', label: '', value: s.portrait });
  for (const t of s.tracks) out.push({ key: t.id, kind: 'track', label: t.label, value: trackText(t) });
  for (const x of s.stats) out.push({ key: x.id, kind: 'stat', label: x.label, value: String(x.value) });
  return out;
}

/** A `public` list as it is stored: strings, each once, at most 32. */
export function cleanPublic(keys: unknown): string[] {
  const out: string[] = [];
  for (const k of Array.isArray(keys) ? keys : []) {
    if (typeof k === 'string' && k && k.length <= 100 && !out.includes(k)) out.push(k);
  }
  return out.slice(0, MAX_PUBLIC);
}

/** A sheet's visibility as it is stored, or the default of its node's kind (an NPC's is the GM's). */
export function visibilityOf(v: unknown, kind: 'npc' | 'pregen' | string): SheetVisibility {
  return v === 'gm' || v === 'players' ? v : kind === 'pregen' ? 'players' : 'gm';
}

/**
 * The card the master shows the players, an ordinary public handout: the name as its title, the
 * public fields as lines of text, the portrait as `media` only when it is an http(s) address and
 * may be shown. A sheet the players may see (`players`) gives its whole summary (the conditions
 * that are on too); a GM-only one gives only the fields named in `publicKeys`: with none, the card
 * is the name alone. Never anything of the raw sheet.
 */
export function cardFor(s: SheetSummary, publicKeys: string[] | null | undefined, visibility: SheetVisibility, words: { conditions?: string; unnamed?: string } = {}): Card {
  const all = visibility === 'players';
  const open = new Set(cleanPublic(publicKeys));
  const may = (key: string) => all || open.has(key);
  const lines: string[] = [];
  for (const t of s.tracks) if (may(t.id)) lines.push(`${t.label}: ${trackText(t)}`);
  for (const x of s.stats) if (may(x.id)) lines.push(`${x.label}: ${x.value}`);
  const on = all ? s.conditions.filter((c) => c.on).map((c) => c.label) : [];
  if (on.length) lines.push(`${words.conditions || 'Conditions'}: ${on.join(', ')}`);
  const card: Card = { title: (s.name || words.unnamed || '').slice(0, 200), text: lines.join('\n') };
  if (may(PORTRAIT) && isHttpUrl(s.portrait)) card.media = s.portrait.trim();
  return card;
}

/**
 * The body of the `handout.send` a card is: its title, and `public` with the text (the title when
 * the card is the name alone) and the media: Tabula's `media` is a list of addresses (a single string
 * was refused by the server's schema, so a card with a portrait never reached the table).
 */
export function handoutOf(card: Card): { title: string; public: { text: string; media?: string[] } } {
  return { title: card.title, public: { text: card.text || card.title, ...(card.media ? { media: [card.media] } : {}) } };
}

/**
 * A summary as the adventure's viewer shows it beside a node (adventure-graph EDITOR.md, `sheets`):
 * text only (no portrait); `template` is the sheet's name in words ("D&D 5e", "Essential sheet").
 */
export function viewerSummary(s: SheetSummary, templateTitle?: string): any {
  return {
    ...(s.name ? { name: s.name } : {}),
    ...(templateTitle || s.template ? { template: templateTitle || s.template } : {}),
    ...(s.tracks.length ? { tracks: s.tracks.map((t) => ({ label: t.label, value: t.value, ...(t.max === null ? {} : { max: t.max }) })) } : {}),
    ...(s.stats.length ? { stats: s.stats.map((x) => ({ label: x.label, value: x.value })) } : {}),
    ...(s.note ? { note: s.note } : {}),
  };
}

/** The AOTM templates the sheets of a document use (one slot table each; the essential sheet needs none). */
export function templatesIn(doc: any): string[] {
  const out = new Set<string>();
  for (const n of doc?.nodes || []) {
    const tpl = n?.sheet?.template;
    if (typeof tpl === 'string' && tpl && tpl !== ESSENTIAL) out.add(tpl);
  }
  return [...out];
}

/** The viewer's `summaries`: one per npc or pregen node of the document that carries a sheet. */
export function summariesOf(doc: any, bookOf: (template: string) => BookLike | null | undefined = () => null, titleOf: (template: string) => string | undefined = () => undefined): Record<string, any> {
  const out: Record<string, any> = {};
  for (const n of doc?.nodes || []) {
    const sh = n?.sheet;
    if (!n?.id || !sh || typeof sh !== 'object' || !sh.data || typeof sh.data !== 'object') continue;
    const tpl = typeof sh.template === 'string' ? sh.template : '';
    out[String(n.id)] = viewerSummary(summarize(sh.data, tpl, tpl === ESSENTIAL ? null : bookOf(tpl)), titleOf(tpl));
  }
  return out;
}

// --------------------------------------------------------------------------- the sheet's data

/**
 * The `game` a sheet's data carries: a dedicated sheet's is its template; an essential sheet's is
 * its ruleset (a gm-central id), else the game of the party it is brought to when that party plays
 * on the essential sheet, else just `essential`.
 */
export function gameFor(o: { template: string; ruleset?: string | null; partyGame?: string | null; partyEssential?: boolean }): string {
  if (o.template && o.template !== ESSENTIAL) return o.template;
  return o.ruleset || (o.partyEssential && o.partyGame ? o.partyGame : '') || ESSENTIAL;
}

/** A blank sheet of a template, named: the essential sheet's shape, or a dedicated sheet with nothing in it yet. */
export function blankSheet(o: { template: string; ruleset?: string | null; name: string; type?: string }): any {
  const name = text(o.name) || 'Unnamed';
  const game = gameFor(o);
  if (!o.template || o.template === ESSENTIAL) return blankEssential(name, game);
  return { name, game, type: o.type || 'character', img: '', system: {}, items: [] };
}

/**
 * A copy of a prep sheet's data as it is kept in the adventure, or sent to a table (an NPC
 * instance, an offered ready-made character): its `game` (and `sheet`) said as `gameFor` says,
 * never an `aotm` id of its own.
 */
export function dataFor(data: any, o: { template: string; ruleset?: string | null; partyGame?: string | null; partyEssential?: boolean }): any {
  const out = JSON.parse(JSON.stringify(data ?? {}));
  delete out.aotm;
  const essential = !o.template || o.template === ESSENTIAL;
  const own = typeof out.game === 'string' && out.game && out.game !== ESSENTIAL ? out.game : '';
  out.game = essential ? gameFor({ ...o, ruleset: o.ruleset || own }) : o.template;
  if (essential) out.sheet = ESSENTIAL;
  else if (out.sheet === ESSENTIAL) delete out.sheet;
  return out;
}

/** The first field a sheet's own page binds for free text (`system.description`, `notes`, a biography), if any. */
export function notesField(sheetHtml: string): string | null {
  const found: string[] = [];
  for (const m of String(sheetHtml || '').matchAll(/\bfield="([^"]+)"/g)) found.push(m[1]);
  const ok = (p: string) => /^[A-Za-z0-9_.]+$/.test(p) && !p.startsWith('items.') && p.split('.').length <= 4;
  for (const word of ['notes', 'biography', 'description', 'backstory']) {
    const hit = found.find((p) => ok(p) && new RegExp(`(^|\\.)${word}(\\.value)?$`, 'i').test(p));
    if (hit) return hit;
  }
  return null;
}

/** What "Start from a compendium entry" takes of the entry: its name, kind, summary (if the caller may read it) and reference. */
export interface PrefillEntry {
  id: string; name: string; kind?: string; summary?: string; access?: 'full' | 'stub';
  source?: { title?: string; workId?: string | null; datasetId?: string | null };
  page?: any; section?: string[]; reference?: any;
}

/**
 * A sheet started from a compendium entry: the entry's name; on the essential sheet the kind (in
 * words, with where it comes from) as the concept line and the summary as the notes; on a
 * dedicated sheet the summary only where its page has a free-text field (`notesAt`). The summary is
 * taken only when the caller may read the entry. The reference (never the text) is kept on the
 * sheet as `compendium`, in the shape the sheet's lists keep theirs (compendium.ts).
 */
export function prefill(sheet: any, template: string, entry: PrefillEntry, o: { ruleset: string; kindLabel?: string; notesAt?: string | null }): any {
  const out = JSON.parse(JSON.stringify(sheet ?? {}));
  if (text(entry.name)) out.name = text(entry.name);
  const summary = entry.access === 'full' && entry.summary ? String(entry.summary).trim().slice(0, 1000) : '';
  if (isEssential(template)) {
    out.system = out.system && typeof out.system === 'object' ? out.system : {};
    out.system.concept = [o.kindLabel || '', entry.source?.title || ''].filter(Boolean).join(' · ').slice(0, 300);
    if (summary) out.system.notes = summary;
  } else if (summary && o.notesAt) {
    const cur = getPath(out, o.notesAt);
    if (cur === undefined || cur === null || cur === '') setPath(out, o.notesAt, summary);
  }
  const ref = entry.reference || {
    entryId: entry.id, ruleset: o.ruleset, workId: entry.source?.workId ?? null, datasetId: entry.source?.datasetId ?? null,
    source: entry.source?.title, page: entry.page ?? null, section: entry.section || [], name: entry.name, kind: entry.kind || 'other',
  };
  out.compendium = { ...ref, ruleset: ref.ruleset || o.ruleset };
  return out;
}

// --------------------------------------------------------------------------- at the table

/**
 * A sheet in which the objects a dotted path runs through exist, so that a first value can be
 * written there (a condition on a sheet that never had one): a copy when one had to be made, the
 * sheet itself otherwise. Paths through lists, Roll20 attributes (`@name`) and anything that is
 * not a plain object on the way are left alone.
 */
export function withParents(sheet: any, path: unknown): any {
  if (!sheet || typeof sheet !== 'object' || typeof path !== 'string' || !/^[A-Za-z_][\w-]*(\.[A-Za-z_][\w-]*)+$/.test(path)) return sheet;
  const steps = path.split('.').slice(0, -1);
  let cur: any = sheet;
  let missing = false;
  for (const k of steps) {
    const next = cur?.[k];
    if (next === undefined || next === null) { missing = true; break; }
    if (typeof next !== 'object' || Array.isArray(next)) return sheet;
    cur = next;
  }
  if (!missing) return sheet;
  const out = JSON.parse(JSON.stringify(sheet));
  cur = out;
  for (const k of steps) {
    if (cur[k] === undefined || cur[k] === null) cur[k] = {};
    cur = cur[k];
  }
  return out;
}

/** The graph node a copy at a table was made from: `adv:<adventure>/<node>`. */
export function refOf(adventure: string, node: string): string {
  return `adv:${adventure}/${node}`;
}

/** The adventure and the node of a reference (`adv:<adventure>[@<version>]/<node>`), or null. */
export function parseRef(ref: unknown): { adventure: string; node: string } | null {
  const m = /^adv:([^/@]+)(?:@[^/]+)?\/(.+)$/.exec(typeof ref === 'string' ? ref : '');
  return m ? { adventure: m[1], node: m[2] } : null;
}

/** A node's name in a document (`{en, it}` or a string): the language asked, else the first there is. */
export function nodeName(name: unknown, lang?: string): string {
  if (typeof name === 'string') return name;
  if (name && typeof name === 'object') {
    const m = name as Record<string, unknown>;
    const v = (lang && m[lang]) || Object.values(m).find((x) => typeof x === 'string' && x);
    return typeof v === 'string' ? v : '';
  }
  return '';
}

/** An offered ready-made character with who took it, when the party says (a seat or a request made from the same node). */
export function takenBy(row: { ref?: string; taken?: boolean; taken_by?: string | null }, party: any): string {
  if (!row?.taken) return '';
  if (typeof row.taken_by === 'string' && row.taken_by) return row.taken_by;
  const held = [...(party?.seats || []), ...(party?.requests || [])].find((s: any) => s && row.ref && (s.ref === row.ref || s.adventure_ref === row.ref));
  return held?.player_name || '';
}
