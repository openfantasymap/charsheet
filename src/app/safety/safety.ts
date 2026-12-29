/**
 * Player safety, the parts without Angular (tested in safety.spec.ts): the levels and signals the
 * API knows (AOTM's core/safety.py), how the master's summary is grouped, what a small table means
 * for anonymity, the report form's problems, and an agency's limits in words.
 */

export type Level = 'fine' | 'veil' | 'line';
export const LEVELS: Level[] = ['fine', 'veil', 'line'];

export interface Theme { key: string; name: string; name_it: string; hint: string; hint_it: string; custom: boolean }
export interface SummaryRow { key: string; level: 'veil' | 'line'; name: string; custom: boolean; lines?: number; veils?: number }
export interface Summary { respondents: number; counts: boolean; themes: SummaryRow[]; notes: string[]; released_at: string | null; new: boolean; counts_from: number; hold_minutes: number }

/** The in-session signals, in the order the player sees them (the first is the X-card). */
export const SIGNALS: { kind: string; icon: string }[] = [
  { kind: 'skip', icon: 'close' },
  { kind: 'pause', icon: 'pause' },
  { kind: 'slow', icon: 'slow_motion_video' },
  { kind: 'rewind', icon: 'fast_rewind' },
  { kind: 'forward', icon: 'fast_forward' },
];

export const RULES = ['classic', 'invite', 'adults', 'experienced'];
export const AUDIENCES = ['adults', 'experienced'];
export const ABOUT = ['line', 'veil', 'signal', 'other'];

export function themeName(t: { name: string; name_it?: string }, lang: string): string {
  return lang === 'it' ? t.name_it || t.name : t.name;
}

export function themeHint(t: { hint?: string; hint_it?: string }, lang: string): string {
  return (lang === 'it' ? t.hint_it || t.hint : t.hint) || '';
}

/** A player's answers as the form keeps them: every theme, 'fine' when not marked. */
export function formLevels(themes: Theme[], saved: Record<string, string> | null | undefined): Record<string, Level> {
  const out: Record<string, Level> = {};
  for (const t of themes) {
    const v = saved?.[t.key];
    out[t.key] = v === 'veil' || v === 'line' ? v : 'fine';
  }
  return out;
}

/** What is sent: only the veils and lines (fine is the default and is not stored). */
export function marked(levels: Record<string, Level>): Record<string, Level> {
  const out: Record<string, Level> = {};
  for (const [k, v] of Object.entries(levels)) if (v === 'veil' || v === 'line') out[k] = v;
  return out;
}

export function tally(levels: Record<string, string> | null | undefined): { lines: number; veils: number } {
  let lines = 0;
  let veils = 0;
  for (const v of Object.values(levels || {})) {
    if (v === 'line') lines++;
    else if (v === 'veil') veils++;
  }
  return { lines, veils };
}

/** The master's summary in two lists: lines first, then veils, each by name. */
export function grouped(s: Summary | null | undefined): { lines: SummaryRow[]; veils: SummaryRow[] } {
  const rows = [...(s?.themes || [])].sort((a, b) => a.name.localeCompare(b.name));
  return { lines: rows.filter((r) => r.level === 'line'), veils: rows.filter((r) => r.level === 'veil') };
}

/**
 * How anonymous the player's answers are at this table, by the number of seated players (which
 * everyone at the table knows): alone, the master knows they are yours; with two, they may guess.
 */
export function smallTable(seated: number): 'alone' | 'pair' | null {
  if (seated <= 1) return 'alone';
  if (seated === 2) return 'pair';
  return null;
}

/** "6 hours" / "10 minutes": the hold, for the master's explanation. */
export function holdParams(minutes: number): { n: number; unit: 'h' | 'min' } {
  return minutes >= 60 ? { n: Math.round(minutes / 60), unit: 'h' } : { n: minutes, unit: 'min' };
}

export interface ReportForm { about: string; themes: string[]; signal_kind: string; happened: string; text: string; anonymous: boolean; avoid: boolean }

/** The first thing missing from the report form (a translation key), or ''. */
export function reportProblem(f: ReportForm, today = new Date()): string {
  if (!ABOUT.includes(f.about)) return 'safety.reportNeedAbout';
  const text = (f.text || '').trim();
  if ((f.about === 'line' || f.about === 'veil') && !f.themes.length && !text) return 'safety.reportNeedTheme';
  if ((f.about === 'signal' || f.about === 'other') && !text && !f.signal_kind) return 'safety.reportNeedText';
  if (text.length > 3000) return 'safety.reportTooLong';
  if (f.happened) {
    const d = new Date(f.happened + 'T00:00:00');
    if (isNaN(d.getTime()) || d.getTime() > today.getTime()) return 'safety.reportBadDate';
  }
  return '';
}

export function reportBody(f: ReportForm): any {
  return {
    about: f.about,
    themes: f.about === 'line' || f.about === 'veil' ? f.themes : [],
    signal_kind: f.about === 'signal' ? f.signal_kind : '',
    happened: f.happened || null,
    text: (f.text || '').trim(),
    anonymous: f.anonymous,
    avoid: f.avoid,
  };
}

/** An agency's limits on a master's tables, in words: "classic tables only, for adults". */
export function rulesText(allow: string[], t: (k: string) => string): string {
  return RULES.filter((r) => allow.includes(r)).map((r) => t('safety.rule_' + r)).join(', ');
}

/** The agent page's line for a safety notice. */
export function noticeKey(n: any): { key: string; params: Record<string, any>; link: string } {
  if (n?.safety === 'message') return { key: 'safety.noticeMessage', params: { party: n.party_name || '' }, link: '/safety' };
  if (n?.safety === 'new_report') return { key: 'safety.noticeNewReport', params: {}, link: '/safety/moderation' };
  const action = n?.action === 'lift' ? 'Lift' : n?.action === 'change' ? 'Change' : 'Restrict';
  return { key: 'safety.notice' + action, params: { agency: n?.agency_name || 'AOTM' }, link: '/safety' };
}

/** A party join error the API words in English: ours in the player's language when we know it. */
export function joinErrorKey(detail: unknown): string {
  const d = String(detail || '');
  if (d.includes('asked not to be seated')) return 'safety.joinAvoid';
  if (d.includes('not taking new players')) return 'safety.joinClosed';
  return '';
}
