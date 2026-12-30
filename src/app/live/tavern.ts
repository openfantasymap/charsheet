/**
 * Tavern evenings on the live table (Tabula's integrations/openizakaya.md): what the master's
 * Tavern panel and the player's tavern notebook share. Pure logic, no Angular.
 *
 * - The master's panel loads OpenIzakaya's runner and a module lazily (loadTavern): a player's
 *   sheet never imports it, so the module's GM layer never reaches a player's browser.
 * - Which log entries belong to a tavern (tavernMarks): the master knows the attach; a player
 *   knows it from the public credits handout, whose only cause is the attach.
 */
import { isTavernOutput, notebookFrom, proposalBody, TAVERN_ENGINE } from './tabula/index.js';
import './scribe-tavern-strings';

/** The tavern modules AOTM ships (src/assets/openizakaya/<dir>, scripts/vendor-openizakaya.sh). */
export const TAVERN_MODULES = [
  {
    dir: 'milestone', id: 'crooked-milestone', title: { en: 'The Crooked Milestone', it: 'Il Miliario Storto' },
    languages: ['en', 'it'], systems: ['srd-5.2.1'],
    credits: 'The Crooked Milestone, by Marco Montanari, CC BY 4.0 (github.com/sirmmo/openizakaya). Its optional rules hints include material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/legalcode). OpenIzakaya’s engine: GPL-3.0-or-later.',
  },
];
export type TavernModule = (typeof TAVERN_MODULES)[number];

export interface LoadedTavern { createTavern: any; content: any; gm: any; module: TavernModule }

/** (Master) The runner and one module, loaded on demand. */
export async function loadTavern(mod: TavernModule, fetchJson: (url: string) => Promise<any> = defaultFetch): Promise<LoadedTavern> {
  const engine: any = await import('./izakaya/index.js');
  const base = `/assets/openizakaya/${mod.dir}/`;
  const read = (p: string) => fetchJson(base + p);
  const raw = await engine.loadModule(read);
  const content = engine.makeContent(raw);
  content.ui = raw.ui || {};
  const gm = await read(content.M.files.gm || 'data/gm.json').catch(() => ({}));
  return { createTavern: engine.createTavern, content, gm, module: mod };
}

async function defaultFetch(url: string): Promise<any> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

/** A LiveTable as the Tabula driver wants it. */
export function driverTable(live: any) {
  return {
    get st() { return live.st; },
    get entries() { return live.entries; },
    send: (type: string, body: any, opts: any) => live.send(type, body, opts),
    sendSealed: (title: string, content: any, seats: string[], opts: any) => live.sendSealed(title, content, seats, opts),
  };
}

/**
 * The ids that mark a tavern's entries in this reader's log: every tavern attach the reader sees
 * (the master), and the only cause of each public handout from the master that has one (the
 * credits handout: how a player learns the attach id).
 */
export function tavernMarks(entries: any[]): Set<string> {
  const marks = new Set<string>();
  for (const e of entries || []) {
    if (e.redacted) continue;
    if (e.type === 'holding.attach' && e.body?.holding?.engine === TAVERN_ENGINE) marks.add(e.id);
    if (e.type === 'handout.send' && e.body?.public && e.from?.role === 'master' && Array.isArray(e.causes) && e.causes.length === 1) marks.add(e.causes[0]);
  }
  return marks;
}

/** Whether an entry is a tavern's (an output, the attach, or one of its orders). */
export function isTavernEntry(e: any, marks: Set<string>, holdings: Set<string> = new Set()): boolean {
  if (!e || e.redacted) return false;
  if (e.type === 'holding.attach' && marks.has(e.id)) return true;
  if (e.type === 'holding.order' && holdings.has(e.body?.holding)) return true;
  for (const m of marks) if (isTavernOutput(e, m)) return true;
  return false;
}

/** The credits handout (shown once, as any public handout), not hidden with the rest. */
export const isCredits = (e: any, marks: Set<string>) => e?.type === 'handout.send' && !!e.body?.public && e.causes?.length === 1 && marks.has(e.causes[0]);

/** The tavern notes addressed to a seat, before opening: sealed, from the master, with a mark as first cause. */
export function notesFor(entries: any[], seat: string, marks: Set<string>): any[] {
  return (entries || []).filter((e) => !e.redacted && e.type === 'handout.send' && !!e.body?.sealed && (e.to || []).includes(`seat:${seat}`) && Array.isArray(e.causes) && marks.has(e.causes[0]));
}

export { notebookFrom, proposalBody };

/** A runner suggestion in words for the master ("listen: Isra, conv-oduya-pell"). */
export function commandText(c: { do?: string; c?: string; args?: any }, name: (pc: string) => string): string {
  const op = c.do || c.c || '';
  const a = { ...(c.args || c) } as any;
  delete a.c; delete a.do;
  const parts: string[] = [];
  if (a.pc) parts.push(name(a.pc));
  for (const [k, v] of Object.entries(a)) {
    if (k === 'pc' || v === undefined || v === null) continue;
    parts.push(`${k} ${Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? name(x) : x)).join(', ') : typeof v === 'object' ? JSON.stringify(v) : v}`);
  }
  return parts.length ? `${op}: ${parts.join(' · ')}` : op;
}

/** A random, easy seed for a new tavern ("lantern-417"). */
export function newSeed(): string {
  const words = ['lantern', 'milestone', 'kettle', 'hearth', 'cask', 'gallery', 'crossroads', 'cellar', 'snug', 'ember'];
  const r = crypto.getRandomValues(new Uint32Array(2));
  return `${words[r[0] % words.length]}-${100 + (r[1] % 900)}`;
}

/** The areas of a room view, each with its seats in order (for the seat map). */
export function seatMap(room: any, areas: any[]): { id: string; name: string; seats: any[] }[] {
  if (!room?.open) return [];
  const by = new Map<string, any[]>();
  for (const s of room.seats) { const k = s.area || 'other'; if (!by.has(k)) by.set(k, []); by.get(k)!.push(s); }
  const out = areas.filter((a) => by.has(a.id)).map((a) => ({ id: a.id, name: a.name, seats: by.get(a.id)! }));
  if (by.has('other')) out.push({ id: 'other', name: '', seats: by.get('other')! });
  return out;
}

/** The text of a module's localised field ({en, it}) in a language. */
export const tx = (o: any, lang: string) => (o && typeof o === 'object' ? o[lang] || o.en || Object.values(o)[0] || '' : o || '');
