/**
 * Refreshing a linked character from D&D Beyond, as pure logic: what a Beyond20 event told this page
 * about the character (which event, the whole character or only some of it, what it changed on the
 * sheet) and the short wait of "Refresh from D&D Beyond".
 *
 * AOTM cannot ask D&D Beyond or Beyond20 for a character: Beyond20 lets a custom domain listen and
 * send rolls, nothing else (its docs/api.md "The DOM API": a custom site may send only `roll`,
 * `rendered-roll`, `hp-update`, `conditions-update`, `update-combat`; the `get-character` message
 * goes from Beyond20's own popup to a tab). So the page waits for Beyond20 to speak: it does so
 * when the D&D Beyond sheet opens or reloads (an `hp-update`, with the "Update VTT Token HP"
 * option on, as it is by default), when the hit points or the conditions change there, and with
 * every roll made there. Each of these carries the whole character as Beyond20 read it; Beyond20
 * reads the name, species, classes, level and proficiency bonus once, when the sheet opens, and
 * the rest (AC, speed, abilities, hit points) each time the sheet changes.
 */
import { ABILITIES, DdbLink, DdbSnapshot, isWholeCharacter } from './beyond20';

/** Which Beyond20 event it was: a roll, a hit-point update (or the sheet opening), a conditions update. */
export type HeardKind = 'roll' | 'hp' | 'conditions';

export function kindOfEvent(name: string): HeardKind | null {
  return name === 'RenderedRoll' ? 'roll' : name === 'UpdateHP' ? 'hp' : name === 'UpdateConditions' ? 'conditions' : null;
}

/** One number (or name) of the character that the event changed on the sheet. */
export interface Change { key: string; from?: string; to: string }

/** What this page heard about the linked character. */
export interface Heard {
  at: number;
  kind: HeardKind;
  /** The event carried the whole character (abilities, AC, level or classes), not only hit points and conditions. */
  whole: boolean;
  /** What it changed on the sheet (nothing: the sheet already had these numbers). */
  changes: Change[];
  /** The numbers it carried, short (level, AC, HP), for the confirmation. */
  summary: Change[];
  /** The sheet had never synced: this filled it in (every number is new). */
  first?: boolean;
  /** Heard before syncing was turned on again (taken when it was). */
  earlier?: boolean;
  /** The sheet could not be saved. */
  failed?: string;
}

/** Whether a snapshot is the whole character or only its hit points and conditions. */
export const isWhole = isWholeCharacter;

/**
 * The character's numbers and names as short texts, in the order they are told: only those the
 * snapshot (or the sheet's `ddb` block) has. Conditions: their names, "" for none.
 */
export function valuesOf(d: Partial<DdbSnapshot> | Partial<DdbLink> | undefined): Change[] {
  if (!d) return [];
  const out: Change[] = [];
  const put = (key: string, v: unknown) => { if (v !== undefined && v !== null) out.push({ key, to: String(v) }); };
  put('name', d.name || undefined);
  put('level', d.level);
  const classes = Object.entries(d.classes || {});
  put('classes', classes.length ? classes.map(([n, l]) => `${n} ${l}`).join(' / ') : undefined);
  put('race', d.race || undefined);
  put('ac', d.ac);
  put('hp', d.hp === undefined ? undefined : d.maxHp === undefined ? `${d.hp}` : `${d.hp}/${d.maxHp}`);
  put('tempHp', d.tempHp);
  put('speed', d.speed);
  put('proficiency', d.proficiency === undefined ? undefined : `+${d.proficiency}`);
  for (const k of ABILITIES) put(k, d.abilities?.[k]?.score);
  for (const [cls, s] of Object.entries(d.spells || {})) if (s?.dc !== undefined) put(`spellDc:${cls}`, s.dc);
  if (Array.isArray(d.conditions)) put('conditions', d.conditions.join(', '));
  put('exhaustion', d.exhaustion);
  return out;
}

/** What a snapshot changes against what the sheet last took from D&D Beyond (its `ddb` block). */
export function changesOf(was: Partial<DdbLink> | undefined, s: DdbSnapshot): Change[] {
  const before = new Map(valuesOf(was).map((c) => [c.key, c.to]));
  const never = !was?.syncedAt;
  return valuesOf(s)
    .filter((c) => never || before.get(c.key) !== c.to)
    // a first fill has nothing to compare with: every number is new
    .map((c) => (never || !before.has(c.key) ? c : { ...c, from: before.get(c.key) }));
}

const SUMMARY = ['level', 'ac', 'hp'];

/** The record of an event about the linked character (`was`: its `ddb` block before the event). */
export function heardOf(kind: HeardKind, s: DdbSnapshot, was: Partial<DdbLink> | undefined, at: number): Heard {
  const h: Heard = { at, kind, whole: isWhole(s), changes: changesOf(was, s), summary: valuesOf(s).filter((c) => SUMMARY.includes(c.key)) };
  if (!was?.syncedAt) h.first = true;
  return h;
}

// ------------------------------------------------------------------------------- the wait

/** How long "Refresh from D&D Beyond" waits. */
export const WAIT_MS = 90_000;

export interface Wait {
  since: number;
  until: number;
  /** waiting: nothing whole yet; heard: the whole character arrived; timeout: nothing whole in time. */
  state: 'waiting' | 'heard' | 'timeout';
  /** The event that ended it (the whole character), or the last partial one heard while waiting. */
  heard?: Heard;
  /** Beyond20 spoke about another D&D Beyond character meanwhile (the wrong tab, maybe). */
  other?: { id: string; name: string };
}

export function startWait(now: number, ms = WAIT_MS): Wait {
  return { since: now, until: now + ms, state: 'waiting' };
}

/** The wait after an event about the linked character: the whole character ends it. */
export function waitHear(w: Wait | undefined, h: Heard): Wait | undefined {
  if (!w || w.state !== 'waiting' || h.at < w.since) return w;
  return { ...w, heard: h, state: h.whole ? 'heard' : 'waiting' };
}

/** The wait after an event about another character. */
export function waitOther(w: Wait | undefined, s: DdbSnapshot): Wait | undefined {
  if (!w || w.state !== 'waiting') return w;
  return { ...w, other: { id: s.id, name: s.name } };
}

/** The wait as time goes by. */
export function waitTick(w: Wait | undefined, now: number): Wait | undefined {
  return w && w.state === 'waiting' && now >= w.until ? { ...w, state: 'timeout' } : w;
}

/** Whole seconds left. */
export function secondsLeft(w: Wait | undefined, now: number): number {
  return w && w.state === 'waiting' ? Math.max(0, Math.ceil((w.until - now) / 1000)) : 0;
}

/**
 * What Beyond20 told this page while syncing was off (or before the sheet opened) that the sheet
 * has not taken: the latest snapshot heard of this character, if it came after the sheet last synced.
 */
export function pendingOf<T extends { snap: DdbSnapshot; at: number }>(seen: T | undefined, link: Partial<DdbLink> | undefined): T | undefined {
  if (!seen || !link?.id || seen.snap.id !== link.id) return undefined;
  const synced = link.syncedAt ? Date.parse(link.syncedAt) : NaN;
  return Number.isFinite(synced) && seen.at <= synced ? undefined : seen;
}
