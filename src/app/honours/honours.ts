/**
 * Table honours, the logic (no Angular, so it runs in Node's specs): the honours an adventure
 * suggests, the master's picks and the limits AOTM keeps (the API refuses the same, with a reason),
 * and the entries that record the awards in the party's Tabula log.
 *
 * The log entry is a public `handout.send` per honour, from the master to the table, citing the
 * honour's node only when the players may see it (table-protocol SPEC §21.3; integrations/aotm.md
 * "Table honours"; adventure-graph docs/TABULA.md §5). It names the character, never an account.
 */

export interface HonourDef {
  source: 'adventure' | 'free';
  node?: string;
  name: string;
  name_it?: string;
  description?: string;
  criteria?: string;
  icon: string;
  /** an adventure node's visibility (gm, players, pcs): whether the log may cite it */
  visibility?: string;
}

export interface Pick { character: string; honour: HonourDef; note: string }

export interface Seat { character: string; name: string; player_name: string; eligible: boolean }

export interface Limits { per_player: number; per_day: number; left_today: number; days: number; name: number; note: number; title: number }

/** The icon set (adventure-graph's honour_icons.py, CC0; served by AOTM at /api/honour-icons). */
export const ICON_KEYS = ['laurel', 'star', 'shield', 'key', 'lantern', 'quill', 'boot', 'candle', 'compass', 'crown', 'heart', 'eye'];

const loc = (v: any, lang: string): string => {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') return v[lang] || v.en || (Object.values(v).find((x) => typeof x === 'string') as string) || '';
  return '';
};

/** The honours an `ofm-adventure/1` document suggests (its `honour` nodes), in the master's language. */
export function adventureHonours(doc: any, lang = 'en'): HonourDef[] {
  const out: HonourDef[] = [];
  for (const n of doc?.nodes || []) {
    if (n?.kind !== 'honour' || typeof n.id !== 'string') continue;
    const icon = ICON_KEYS.includes(n.data?.icon) ? n.data.icon : 'laurel';
    out.push({
      source: 'adventure', node: n.id, name: loc(n.name, lang) || n.id, name_it: loc(n.name, 'it') || undefined,
      description: loc(n.text, lang) || undefined, criteria: loc(n.data?.criteria, lang) || undefined, icon,
      visibility: n.visibility || 'gm',
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The key that tells two picks of the same honour apart (as the API does). */
export const honourKey = (h: HonourDef) => `${h.source}:${h.source === 'adventure' ? h.node : h.name.trim().toLowerCase()}`;

/** How many honours a player would have in this round: those given (not revoked) and those picked. */
export function countFor(character: string, picks: Pick[], given: any[] = []): number {
  return given.filter((g) => g.character === character && !g.revoked).length + picks.filter((p) => p.character === character).length;
}

export function canAdd(character: string, h: HonourDef, picks: Pick[], given: any[], limits: Limits): boolean {
  if (countFor(character, picks, given) >= limits.per_player) return false;
  return !picks.some((p) => p.character === character && honourKey(p.honour) === honourKey(h));
}

/** What the client checks before asking (the API checks it again): problems as i18n keys with params. */
export function problems(picks: Pick[], seats: Seat[], given: any[], limits: Limits): { key: string; params?: any }[] {
  const out: { key: string; params?: any }[] = [];
  if (picks.length > limits.left_today) out.push({ key: 'honours.limits', params: { per: limits.per_player, left: limits.left_today } });
  for (const s of seats) {
    if (!s.eligible && picks.some((p) => p.character === s.character)) out.push({ key: 'honours.notYou' });
    if (countFor(s.character, picks, given) > limits.per_player) out.push({ key: 'honours.full' });
  }
  for (const p of picks) {
    if (!seats.some((s) => s.character === p.character)) out.push({ key: 'honours.noSeats' });
    if (!p.honour.name.trim()) out.push({ key: 'honours.name' });
  }
  return out;
}

/** The API's body for a pick (free text trimmed and cut to the API's lengths). */
export function awardBody(p: Pick, limits: Limits) {
  const h = p.honour;
  const cut = (s: string | undefined, n: number) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  return {
    character: p.character,
    honour: {
      source: h.source, node: h.source === 'adventure' ? h.node : undefined, name: cut(h.name, limits.name),
      name_it: h.name_it ? cut(h.name_it, limits.name) : undefined, description: h.description ? cut(h.description, 400) : undefined,
      criteria: h.criteria ? cut(h.criteria, 400) : undefined, icon: ICON_KEYS.includes(h.icon) ? h.icon : 'laurel',
    },
    note: cut(p.note, limits.note),
  };
}

/** Whether the log may cite this honour's node: an adventure's honour that the players may see. */
export function citable(h: HonourDef, adventureId: string | null | undefined): boolean {
  return h.source === 'adventure' && !!adventureId && !!h.node && h.visibility === 'players'
    && /^[a-z0-9][a-z0-9._-]*$/.test(adventureId) && /^[a-z0-9][a-z0-9._-]*$/.test(h.node);
}

export interface LogContext {
  gm: string;
  character: string;
  adventure: string;
  adventureId?: string | null;
  iconUrl: string;
  t: (key: string, params?: any) => string;
}

/** One honour as a Tabula entry: [type, body, opts] for `live.send`. */
export function logEntry(h: HonourDef, note: string, c: LogContext): [string, any, any] {
  const params = { gm: c.gm, character: c.character, name: h.name, adventure: c.adventure, note: note.trim() };
  const text = c.t(note.trim() ? 'honours.logTextNote' : 'honours.logText', params);
  const body: any = { title: c.t('honours.logTitle', { name: h.name }).slice(0, 200), public: { text: text.slice(0, 20000) } };
  if (/^https:\/\//.test(c.iconUrl) || /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(c.iconUrl)) body.public.media = [c.iconUrl];
  const opts: any = { to: ['table'] };
  if (citable(h, c.adventureId)) opts.refs = [`adv:${c.adventureId}/${h.node}`];
  return ['handout.send', body, opts];
}

/** A notice about a table honour, in words (the agent page). */
export function noticeText(n: any, lang: string, t: (key: string, params?: any) => string): string {
  const name = lang === 'it' ? n.name_it || n.name : n.name;
  if (n.kind === 'revoke') {
    return n.revoked_by === 'agency' ? t('agent.notice_revoke_table_agency', { agency: n.agency_short || n.agency_name || 'AOTM', name })
      : t('agent.notice_revoke_table_gm', { gm: n.gm, name });
  }
  return t('agent.notice_award_table', { gm: n.gm, name, table: n.table });
}
