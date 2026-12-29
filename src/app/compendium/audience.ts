/**
 * What players see of a book (gm-central §7.23, companion/audience.py): the rule the user set on
 * 29 Dec 2026, "players see only the references to the books, not their content, except for
 * general rules". A player reading their game master's shared books reads the player-facing
 * entries (spells, items, feats, classes, species, backgrounds, conditions, rules); monsters,
 * characters, places, adventures and the story are kept for the game master: the player sees
 * their name, kind and page. Owners and game masters read their own books whole.
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { KINDS, Kind } from './compendium';

export type Audience = 'players' | 'gm';
export const PLAYER_KINDS_DEFAULT: Kind[] = ['spell', 'item', 'feat', 'class', 'species', 'background', 'condition', 'rule'];

/** An entry kept for the game master, reached through the master's sharing (a reference only). */
export function isGmOnly(e: { gmOnly?: boolean; why?: string; access?: string } | null | undefined): boolean {
  return !!e && e.access === 'stub' && (!!e.gmOnly || e.why === 'gm_only');
}

/** The kinds players read and those kept for the game master, from gm-central's list. */
export function splitKinds(playerKinds: readonly string[] | null | undefined): { players: Kind[]; gm: Kind[] } {
  const p = (playerKinds?.length ? playerKinds : PLAYER_KINDS_DEFAULT).filter((k): k is Kind => (KINDS as readonly string[]).includes(k));
  return { players: p, gm: KINDS.filter((k) => !p.includes(k)) };
}

/** "spells, items, feats…" in the reader's words (`cmp.kinds.<kind>`, lowered after the first). */
export function kindsList(kinds: readonly string[], tr: (key: string) => string): string {
  return kinds.map((k) => tr(`cmp.kinds.${k}`).toLocaleLowerCase()).join(', ');
}

// ------------------------------------------------------------------ the editors' control
export interface AudienceSection { path: string[]; audience: Audience }
/** A heading of the book's outline: what a player gets of the sampled passages under it (all,
 * none, part), the rule that placed them when they agree, and what a passage right under it gets. */
export interface OutlineNode {
  path: string[]; audience: Audience | 'mixed'; reason: 'section' | 'gm_heading' | 'entry' | 'own' | 'work' | null;
  passages: number; forPlayers: number; own?: Audience;
}
export interface WorkAudience {
  workId: string; title: string; workKind: string; enabled: boolean;
  defaults: { playerKinds: string[]; work: Audience; gmWords: string[] };
  overrides: { kinds: Record<string, Audience>; sections: AudienceSection[]; default: Audience | null };
  effective: { kinds: Record<string, Audience>; default: Audience };
  entries: Record<string, { kind: string; count: number; audience: Audience }>;
  outline: OutlineNode[]; index: 'ok' | 'unavailable' | 'not_indexed';
  audit: { at: string; by: string; action: string; previous?: any; value?: any }[];
  updatedBy?: string | null; updatedAt?: string | null;
}

const fold = (s: string) => (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const samePath = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => fold(x) === fold(b[i]));

/** The editor's own mark on exactly this heading path, if any. */
export function markOf(sections: AudienceSection[] | undefined, path: string[]): Audience | null {
  return (sections || []).find((s) => samePath(s.path, path))?.audience ?? null;
}

/** The sections after marking one path for players or the GM (`null`: clear its mark). */
export function setMark(sections: AudienceSection[] | undefined, path: string[], audience: Audience | null): AudienceSection[] {
  const rest = (sections || []).filter((s) => !samePath(s.path, path));
  return audience ? [...rest, { path: [...path], audience }] : rest;
}

/**
 * The outline as rows for the editor: each heading indented under its chapter, what a player
 * gets, why (`aud.reason.<reason>`), how many of its sampled passages players read, and the
 * editor's own mark on it.
 */
export function outlineRows(v: Pick<WorkAudience, 'outline' | 'overrides'>): { key: string; label: string; depth: number; path: string[]; audience: Audience | 'mixed'; reasonKey: string; passages: number; forPlayers: number; mark: Audience | null }[] {
  return (v.outline || []).map((n) => ({
    key: n.path.join(' › '), label: n.path[n.path.length - 1] || '', depth: n.path.length - 1, path: n.path,
    audience: n.audience, reasonKey: n.reason ? `aud.reason.${n.reason}` : '', passages: n.passages, forPlayers: n.forPlayers,
    mark: markOf(v.overrides?.sections, n.path),
  }));
}

/** The kinds table for the editor: each kind, what players get, whether an editor set it, how many entries. */
export function kindRows(v: Pick<WorkAudience, 'effective' | 'overrides' | 'entries' | 'defaults'>): { kind: Kind; audience: Audience; set: boolean; count: number; byDefault: Audience }[] {
  const def = splitKinds(v.defaults?.playerKinds).players as string[];
  return KINDS.map((k) => ({
    kind: k, audience: v.effective?.kinds?.[k] ?? (def.includes(k) ? 'players' : 'gm'),
    set: !!v.overrides?.kinds?.[k], count: v.entries?.[k]?.count || 0, byDefault: def.includes(k) ? 'players' : 'gm',
  }));
}

/** The body that changes one kind (`null`: back to the default). */
export function kindPatch(kind: Kind, audience: Audience | null, byDefault: Audience): { kinds: Record<string, Audience | null> } {
  return { kinds: { [kind]: audience === byDefault ? null : audience } };
}
