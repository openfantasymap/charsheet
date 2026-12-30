/**
 * Names for the scribe (openfantasymap/scribe names.py): speech to text mishears the names a game
 * invents, so the scribe compares what it hears with the names the table uses and puts them right,
 * keeping what it heard (`original`) and each change (`fixes`) so the master can undo one.
 *
 * The scribe already knows the characters (the seats of the party). The master's panel adds:
 *  - the NPCs brought to this table (`/parties/{pid}/npcs`, "Goblin 2" counted as "Goblin");
 *  - the adventure's NPCs, places and factions (gm-central's render of the graph, `ofm-adventure/1`);
 *  - the master's own names (the "Names for the scribe" editor), and leaves out the ones they skip.
 * Deduplicated (case and accents aside), the master's first, at most NAMES_MAX. Plain logic, no Angular.
 */
import { NameFix, ScribeError, scribeError, ScribeSession, TranscriptLine } from './scribe';

export type { NameFix };

/** How many names the panel sends (the scribe keeps at most 200 of the master's). */
export const NAMES_MAX = 150;
/** A name's length on the scribe. */
export const NAME_LEN = 80;

export type NameFrom = 'mine' | 'roster' | 'npc' | 'place' | 'faction';
export interface NameItem { name: string; from: NameFrom }

/** What the master chose on this device, per party (localStorage). */
export interface NamePrefs { add: string[]; skip: string[]; fix: boolean }
export const NO_PREFS: NamePrefs = { add: [], skip: [], fix: true };

/** A name as the scribe takes it: spaces folded, at most NAME_LEN characters. */
export function cleanName(s: unknown): string {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_LEN);
}

/** The key two names are the same by: no case, no accents, no spaces around. */
export function nameKey(s: string): string {
  return cleanName(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** An NPC instance's name without the number the API gives copies: "Goblin 2" → "Goblin". */
export function rosterName(s: string): string {
  return cleanName(String(s || '').replace(/\s*#?\d+$/, ''));
}

/** The text of a localised field (a string, or {en, it, …}): the table's languages first, else the first one. */
export function localName(v: any, langs: string[] = []): string[] {
  if (typeof v === 'string') return [cleanName(v)].filter(Boolean);
  if (!v || typeof v !== 'object') return [];
  const vals = langs.map((l) => v[l]).filter((x) => typeof x === 'string' && x.trim());
  const pick = vals.length ? vals : Object.values(v).filter((x) => typeof x === 'string' && (x as string).trim()).slice(0, 1);
  return [...new Set(pick.map(cleanName).filter(Boolean))];
}

const KINDS: Record<string, NameFrom> = { npc: 'npc', location: 'place', place: 'place', faction: 'faction' };

/** The adventure's NPCs, places and factions (an `ofm-adventure/1` document), in the document's order. */
export function adventureNames(doc: any, langs: string[] = []): NameItem[] {
  const out: NameItem[] = [];
  for (const n of Array.isArray(doc?.nodes) ? doc.nodes : []) {
    const from = KINDS[String(n?.kind || '')];
    if (!from) continue;
    for (const name of localName(n.name, langs)) out.push({ name, from });
  }
  return out;
}

export interface Gathered {
  /** What goes to the scribe. */
  names: string[];
  /** The same, with where each came from. */
  items: NameItem[];
  /** Names the master left out that a source still offers (the editor can put them back). */
  skipped: NameItem[];
  /** Names left over past NAMES_MAX. */
  over: number;
}

/**
 * The names to send: the master's own, the NPCs at the table, the adventure's NPCs, places and
 * factions, without the characters (the scribe has them), without what the master skipped, once
 * each, at most `max`.
 */
export function gatherNames(o: { mine?: string[]; roster?: string[]; adventure?: NameItem[]; characters?: string[]; skip?: string[]; max?: number }): Gathered {
  const max = o.max ?? NAMES_MAX;
  const seen = new Set((o.characters || []).map(nameKey).filter(Boolean));
  const skip = new Set((o.skip || []).map(nameKey));
  const all: NameItem[] = [
    ...(o.mine || []).map((name) => ({ name: cleanName(name), from: 'mine' as const })),
    ...(o.roster || []).map((name) => ({ name: rosterName(name), from: 'roster' as const })),
    ...(o.adventure || []).map((x) => ({ name: cleanName(x.name), from: x.from })),
  ];
  const items: NameItem[] = [];
  const skipped: NameItem[] = [];
  let over = 0;
  for (const x of all) {
    const k = nameKey(x.name);
    if (!k || !/\p{L}/u.test(k) || seen.has(k)) continue;
    seen.add(k);
    if (x.from !== 'mine' && skip.has(k)) { skipped.push(x); continue; }
    if (items.length >= max) { over++; continue; }
    items.push(x);
  }
  return { names: items.map((x) => x.name), items, skipped, over };
}

/** The master's list with a name added (several, split at commas); unchanged when already there. */
export function addMine(p: NamePrefs, text: string): NamePrefs {
  const add = [...p.add];
  let skip = [...p.skip];
  for (const raw of String(text || '').split(/[,;\n]/)) {
    const n = cleanName(raw);
    if (!n || !/\p{L}/u.test(n)) continue;
    const k = nameKey(n);
    skip = skip.filter((s) => nameKey(s) !== k);
    if (!add.some((a) => nameKey(a) === k)) add.push(n);
  }
  return { ...p, add: add.slice(0, NAMES_MAX), skip };
}

export function removeMine(p: NamePrefs, name: string): NamePrefs {
  const k = nameKey(name);
  return { ...p, add: p.add.filter((a) => nameKey(a) !== k) };
}

/** Leaves out (or puts back) a name a source offers. */
export function skipName(p: NamePrefs, name: string, on = true): NamePrefs {
  const k = nameKey(name);
  const skip = p.skip.filter((s) => nameKey(s) !== k);
  return { ...p, skip: on ? [...skip, cleanName(name)].slice(-400) : skip };
}

export function readPrefs(raw: string | null): NamePrefs {
  try {
    const v = JSON.parse(raw || 'null');
    if (!v || typeof v !== 'object') return { ...NO_PREFS };
    const list = (x: any) => (Array.isArray(x) ? x.map(cleanName).filter(Boolean) : []);
    return { add: list(v.add).slice(0, NAMES_MAX), skip: list(v.skip).slice(0, 400), fix: v.fix !== false };
  } catch {
    return { ...NO_PREFS };
  }
}

export function sameNames(a: string[] | undefined | null, b: string[]): boolean {
  return !!a && a.length === b.length && a.every((x, i) => x === b[i]);
}

// ------------------------------------------------------------------ the transcript's corrections

/** A piece of a line: plain text, or a corrected name (its index in the line's `fixes`). */
export interface TextPart { text: string; fix?: number; was?: string; name?: string }

/**
 * The line as pieces, with the corrected names marked: built from what was heard and the fixes
 * (the way the scribe builds the text). An undone fix is plain text again. When the pieces do not
 * give the line's text (a scribe that changed it some other way), the text alone.
 */
export function textParts(l: Pick<TranscriptLine, 'text' | 'original' | 'fixes'>): TextPart[] {
  const fixes = l.fixes || [];
  const orig = l.original;
  if (typeof orig !== 'string' || !fixes.some((f) => !f.undone)) return [{ text: l.text }];
  const order = fixes.map((f, i) => ({ f, i })).sort((a, b) => a.f.at - b.f.at);
  const parts: TextPart[] = [];
  let pos = 0;
  let plain = '';
  for (const { f, i } of order) {
    if (f.at < pos || orig.slice(f.at, f.at + f.was.length) !== f.was) return [{ text: l.text }];
    plain += orig.slice(pos, f.at);
    pos = f.at + f.was.length;
    if (f.undone) { plain += f.was; continue; }
    if (plain) parts.push({ text: plain });
    plain = '';
    parts.push({ text: f.now, fix: i, was: f.was, name: f.name });
  }
  plain += orig.slice(pos);
  if (plain) parts.push({ text: plain });
  return parts.map((p) => p.text).join('') === l.text ? parts : [{ text: l.text }];
}

/** How many corrections of a line still stand. */
export function liveFixes(l: Pick<TranscriptLine, 'fixes'>): number {
  return (l.fixes || []).filter((f) => !f.undone).length;
}

/** The master undoes a correction (`fix`: its index) or all of a line's, on the events socket. */
export function unfixMessage(segment: string, fix?: number): { t: 'unfix'; segment: string; fix?: number } {
  return fix === undefined ? { t: 'unfix', segment } : { t: 'unfix', segment, fix };
}

/** The names message on the events socket (`replace`: the master's whole list). */
export function namesMessage(names: string[]): { t: 'names'; names: string[]; replace: true } {
  return { t: 'names', names, replace: true };
}

type Fetch = typeof fetch;
const trim = (u: string) => String(u || '').replace(/\/+$/, '');

async function post(s: ScribeSession, path: string, body: any, f?: Fetch): Promise<any> {
  const fx = f || globalThis.fetch.bind(globalThis);
  let r: Response;
  try {
    r = await fx(`${trim(s.scribe)}/s/${encodeURIComponent(s.session)}/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${s.control}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw scribeError(undefined, { detail: (e as any)?.message });
  }
  const text = await r.text();
  let out: any = null;
  try { out = text ? JSON.parse(text) : null; } catch { out = { detail: text.slice(0, 200) }; }
  if (r.status === 401) throw new ScribeError('ended', String(out?.detail || ''));
  if (r.status >= 300) throw scribeError(r.status, out);
  return out;
}

/**
 * (Master) The names the scribe should spell right, as the master's whole list (`replace`: a name
 * taken away is no longer corrected; an older scribe only adds). Answers what the scribe now knows.
 */
export async function sendNames(s: ScribeSession, names: string[], f?: Fetch): Promise<{ names: string[]; nameFix?: boolean }> {
  const out = await post(s, 'names', { names, replace: true }, f);
  return { names: Array.isArray(out?.names) ? out.names : [], nameFix: typeof out?.nameFix === 'boolean' ? out.nameFix : undefined };
}

/** (Master) Undoes a name correction over HTTP (when the events socket is away): the segment as it now is. */
export async function unfixHttp(s: ScribeSession, segment: string, fix?: number, f?: Fetch): Promise<any> {
  return post(s, 'unfix', fix === undefined ? { segment } : { segment, fix }, f);
}
