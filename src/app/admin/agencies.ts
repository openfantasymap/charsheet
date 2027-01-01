/**
 * The agency editor's logic (no Angular, so the specs run in Node): the form and what changed in
 * it, the checks the API makes too (slug, colours, contrast), the card the live preview draws,
 * and the ranks' order and nesting. The API is AOTM's `/api/admin/agencies…`
 * (core/admin_agency_views.py); it checks everything again.
 */
import type { AgencyProfile, CardData, Colours, Lang } from '../../agent-card/card-core';

export const COLOUR_ROLES = ['band', 'band_ink', 'stamp_ink', 'ink', 'paper', 'accent'] as const;
export type ColourRole = (typeof COLOUR_ROLES)[number];
export type ThemeName = 'light' | 'dark';

/** The card labels an agency may change (Agency.labels' help text), in the order they show. */
export const LABEL_KEYS = ['title', 'name', 'rank', 'noRank', 'nicknames', 'code', 'honours', 'known', 'back'] as const;

export const TEXT_FIELDS = ['name', 'name_it', 'short_name', 'slug', 'url', 'motto', 'motto_it', 'description', 'description_it',
  'stamp', 'stamp_it', 'seal_url', 'code_font_family', 'code_font_licence', 'readable_font_family', 'readable_font_licence'] as const;
export const LIMITS: Record<string, number> = {
  name: 200, name_it: 200, short_name: 40, slug: 63, url: 200, motto: 300, motto_it: 300, description: 4000, description_it: 4000,
  stamp: 40, stamp_it: 40, seal_url: 500, code_font_family: 80, code_font_licence: 300, readable_font_family: 80, readable_font_licence: 300,
};

export interface AgencyForm {
  name: string; name_it: string; short_name: string; slug: string; url: string; public: boolean; order: number;
  motto: string; motto_it: string; description: string; description_it: string; stamp: string; stamp_it: string;
  seal_url: string; seal_on_disc: boolean; layout: 'classic' | 'profile';
  code_font_family: string; code_font_licence: string; code_font_decorative: boolean;
  readable_font_family: string; readable_font_licence: string;
  labels: Record<Lang, Record<string, string>>;
  // the colours, as the model names them: band … accent, band_dark … accent_dark
  [colour: string]: any;
}

/** The model's defaults (core/models.py Agency): a new agency starts from AOTM's own look. */
export const DEFAULT_COLOURS: Record<ThemeName, Record<ColourRole, string>> = {
  light: { band: '#1e1a15', band_ink: '#f3e7c4', stamp_ink: '#ff8f83', ink: '#1e1a15', paper: '#fffcf5', accent: '#6e520c' },
  dark: { band: '#ede6d6', band_ink: '#3a3220', stamp_ink: '#a3231a', ink: '#ede6d6', paper: '#1f2129', accent: '#e2bf5f' },
};

export function colourField(role: ColourRole, theme: ThemeName): string {
  return theme === 'dark' ? `${role}_dark` : role;
}

export const COLOUR_FIELDS: string[] = (['light', 'dark'] as ThemeName[]).flatMap((t) => COLOUR_ROLES.map((r) => colourField(r, t)));

export function emptyForm(): AgencyForm {
  const f: AgencyForm = {
    name: '', name_it: '', short_name: '', slug: '', url: '', public: false, order: 0,
    motto: '', motto_it: '', description: '', description_it: '', stamp: 'Classified', stamp_it: 'Riservato',
    seal_url: '', seal_on_disc: false, layout: 'classic',
    code_font_family: '', code_font_licence: '', code_font_decorative: false, readable_font_family: '', readable_font_licence: '',
    labels: { en: {}, it: {} },
  };
  for (const t of ['light', 'dark'] as ThemeName[]) for (const r of COLOUR_ROLES) f[colourField(r, t)] = DEFAULT_COLOURS[t][r];
  return f;
}

/** The form from the API's answer (GET /api/admin/agencies/{slug}). */
export function formFrom(d: any): AgencyForm {
  const f = emptyForm();
  for (const k of Object.keys(f)) {
    if (k === 'labels') continue;
    if (d && d[k] !== undefined && d[k] !== null) f[k] = d[k];
  }
  const own = d?.labels && typeof d.labels === 'object' ? d.labels : {};
  f.labels = { en: { ...(own.en || {}) }, it: { ...(own.it || {}) } };
  return f;
}

function tidyLabels(l: AgencyForm['labels']): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const lang of ['en', 'it'] as Lang[]) {
    const keep: Record<string, string> = {};
    for (const [k, v] of Object.entries(l?.[lang] || {})) if (String(v ?? '').trim()) keep[k] = String(v).trim();
    if (Object.keys(keep).length) out[lang] = keep;
  }
  return out;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** What the API should be sent: every field of a new agency, or only what changed (PATCH). */
export function changes(form: AgencyForm, original: AgencyForm | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(form)) {
    let v = k === 'labels' ? tidyLabels(form.labels) : form[k];
    if (typeof v === 'string') v = v.trim();
    if (COLOUR_FIELDS.includes(k) && typeof v === 'string') v = v.toLowerCase();
    if (k === 'order') v = Number(v) || 0;
    if (!original) { out[k] = v; continue; }
    let was = k === 'labels' ? tidyLabels(original.labels) : original[k];
    if (typeof was === 'string') was = was.trim();
    if (COLOUR_FIELDS.includes(k) && typeof was === 'string') was = was.toLowerCase();
    if (!same(v, was)) out[k] = v;
  }
  return out;
}

// ---------------------------------------------------------------------------- checks

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const RESERVED_SLUGS = ['preview', 'new'];

/** A slug from a name: lowercase, no accents, dashes between words (`La Gilda dei Lumi` -> `la-gilda-dei-lumi`). */
export function slugFrom(name: string): string {
  return String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63).replace(/-+$/, '');
}

export function hexOk(c: unknown): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(String(c ?? ''));
}

function httpsOk(u: string, path: boolean): boolean {
  if (/\s/.test(u)) return false;
  return /^https:\/\/./i.test(u) || (path && u.startsWith('/') && !u.startsWith('//'));
}

/** The form's problems, as i18n keys per field (the API's own words come back the same way). */
export function checkForm(f: AgencyForm, opts: { taken?: string[] } = {}): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.name.trim()) e['name'] = 'adm.ag.err.needed';
  const slug = f.slug.trim();
  if (!SLUG_RE.test(slug)) e['slug'] = 'adm.ag.err.slug';
  else if (RESERVED_SLUGS.includes(slug)) e['slug'] = 'adm.ag.err.reserved';
  else if (opts.taken?.includes(slug)) e['slug'] = 'adm.ag.err.taken';
  if (f.url.trim() && !httpsOk(f.url.trim(), false)) e['url'] = 'adm.ag.err.https';
  if (f.seal_url.trim() && !httpsOk(f.seal_url.trim(), true)) e['seal_url'] = 'adm.ag.err.httpsPath';
  for (const k of COLOUR_FIELDS) if (!hexOk(f[k])) e[k] = 'adm.ag.err.colour';
  for (const [k, max] of Object.entries(LIMITS)) if (String(f[k] ?? '').trim().length > max) e[k] = 'adm.ag.err.long';
  return e;
}

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio of two #rrggbb colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

export interface ContrastWarning { theme: ThemeName; text: ColourRole; on: ColourRole; ratio: number; min: number }

/** The same pairs as the API: the data on the paper (4.5), the name, the band's title and the stamp (3). */
export function contrastWarnings(f: AgencyForm): ContrastWarning[] {
  const out: ContrastWarning[] = [];
  const stampOn: ColourRole = f.layout === 'classic' ? 'band' : 'paper';
  const pairs: [ColourRole, ColourRole, number][] = [['ink', 'paper', 4.5], ['accent', 'paper', 3], ['band_ink', 'band', 3], ['stamp_ink', stampOn, 3]];
  for (const theme of ['light', 'dark'] as ThemeName[]) {
    for (const [fg, bg, min] of pairs) {
      const a = f[colourField(fg, theme)], b = f[colourField(bg, theme)];
      if (!hexOk(a) || !hexOk(b)) continue;
      const ratio = contrastRatio(a, b);
      if (ratio < min) out.push({ theme, text: fg, on: bg, ratio: Math.round(ratio * 100) / 100, min });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------- the preview

export const SAMPLE_CODE = '5a3c9e1f-7b2d-4e8a-9c6f-1d0b2a4e6c8f';
export const SAMPLE_NAME: Record<Lang, string> = { en: 'Alex Sample', it: 'Alex Esempio' };

export interface PreviewAssets {
  /** the seal to show: a data: URL (stored, or the file just chosen), or '' */
  seal?: string;
  codeFont?: string;
  readableFont?: string;
  /** changes whenever a font does, so the browser registers the new one */
  version?: number;
}

function colours(f: AgencyForm, theme: ThemeName): Colours {
  const pick = (r: ColourRole) => (hexOk(f[colourField(r, theme)]) ? String(f[colourField(r, theme)]) : DEFAULT_COLOURS[theme][r]);
  return { band: pick('band'), band_ink: pick('band_ink'), stamp: pick('stamp_ink'), ink: pick('ink'), paper: pick('paper'), accent: pick('accent') };
}

/** The card JSON <agent-card> draws for a sample agent, from the form as it is now (nothing saved). */
export function previewCard(f: AgencyForm, assets: PreviewAssets, rank?: { name: string; name_it?: string; order?: number } | null,
  defaults?: Record<Lang, Record<string, string>>): CardData {
  const labels: Partial<Record<Lang, Record<string, string>>> = {};
  for (const lang of ['en', 'it'] as Lang[]) {
    const own: Record<string, string> = {};
    for (const [k, v] of Object.entries(f.labels?.[lang] || {})) if (String(v ?? '').trim()) own[k] = String(v).trim();
    labels[lang] = { ...(defaults?.[lang] || {}), ...own };
  }
  const motto = f.motto.trim(), desc = f.description.trim(), stamp = f.stamp.trim();
  const code = assets.codeFont && f.code_font_family.trim() ? { family: f.code_font_family.trim(), url: assets.codeFont, decorative: !!f.code_font_decorative } : null;
  const readable = assets.readableFont && f.readable_font_family.trim() ? { family: f.readable_font_family.trim(), url: assets.readableFont } : null;
  const agency: AgencyProfile = {
    slug: `pv${assets.version || 0}-${slugFrom(f.slug) || 'new'}`,
    name: f.name.trim() || '—', name_it: f.name_it.trim() || f.name.trim() || '—', short_name: f.short_name.trim() || f.name.trim(),
    motto: { en: motto, it: f.motto_it.trim() || motto }, description: { en: desc, it: f.description_it.trim() || desc },
    url: f.url.trim(), seal: assets.seal || (f.seal_url.trim().startsWith('https://') ? f.seal_url.trim() : ''), seal_on_disc: !!f.seal_on_disc,
    colors: { light: colours(f, 'light'), dark: colours(f, 'dark') },
    font: code, readable_font: readable,
    stamp: { en: stamp, it: f.stamp_it.trim() || stamp }, layout: f.layout === 'profile' ? 'profile' : 'classic',
    labels: labels as any,
  };
  const r = rank || { name: 'Field agent', name_it: 'Agente sul campo', order: 2 };
  return { code: SAMPLE_CODE, name: SAMPLE_NAME.en, rank: { name: r.name, name_it: r.name_it || r.name, order: r.order ?? 0 }, agency };
}

// ---------------------------------------------------------------------------- ranks

export interface RankRow { id: number; name: string; name_it?: string; order: number; parent: number | null; awarded?: number }

/** The ranks' ids, lowest first, with one moved by `by` places (-1 up, +1 down); the same list at an end. */
export function moveRank(ids: number[], id: number, by: number): number[] {
  const i = ids.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= ids.length) return ids.slice();
  const out = ids.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** The ranks a rank may sit under: any of the agency's, except itself and the ones under it. */
export function parentChoices(ranks: RankRow[], id: number | null): RankRow[] {
  if (id === null) return ranks.slice();
  const below = new Set<number>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of ranks) if (r.parent !== null && below.has(r.parent) && !below.has(r.id)) { below.add(r.id); grew = true; }
  }
  return ranks.filter((r) => !below.has(r.id));
}

/** How deep a rank sits (0: no parent), for the list's indent; a loop stops counting. */
export function depth(ranks: RankRow[], id: number): number {
  const by = new Map(ranks.map((r) => [r.id, r]));
  let d = 0, cur = by.get(id), seen = new Set<number>();
  while (cur && cur.parent !== null && !seen.has(cur.id) && d < 10) {
    seen.add(cur.id);
    cur = by.get(cur.parent);
    if (cur) d++;
  }
  return d;
}

/** The API's field errors (400 {detail, fields}). */
export function fieldErrors(e: any): Record<string, string> {
  const f = e?.error?.fields ?? e?.body?.fields;
  return f && typeof f === 'object' ? f : {};
}

/** A chosen file's kind for the upload: a seal (PNG, WebP, JPEG, GIF) or a woff2 font; '' when neither. */
export function uploadKind(name: string, type: string): 'seal' | 'font' | '' {
  if (/^image\/(png|webp|jpeg|gif)$/i.test(type) || /\.(png|webp|jpe?g|gif)$/i.test(name)) return 'seal';
  if (/\.woff2$/i.test(name) || type === 'font/woff2') return 'font';
  return '';
}

/** What hiding an agency costs, for the confirm words: cards off agents' pages, credentials unverifiable. */
export function hideImpact(d: { awards?: number; officers?: unknown[] } | null): 'none' | 'awarded' {
  return d && (d.awards || 0) > 0 ? 'awarded' : 'none';
}

/** Whether an agency can be deleted: never one that awarded, defined or hosted anything, nor the default. */
export function deletable(d: any): boolean {
  return !!d && !d.default && !d.awards && !d.honours && !d.tables;
}
