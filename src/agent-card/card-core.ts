/**
 * The agent ID card's rendering core: card JSON (GET /api/agents/{code}/card, or /api/me/cards)
 * in, HTML and CSS out. No framework and no DOM access, so the <agent-card> element, AOTM's own
 * /agent pages and the tests all use the same code (one source of truth). The API draws the
 * same face as an SVG (aotm core/cardsvg.py).
 *
 * Sizes: full (the CR80 card face, 85.6 × 54 mm proportions, plus honours and known agents when
 * the card carries them), compact (one row), chip (inline). Sides: front, back (with a slot
 * named "qr" for a QR code). Themes: light, dark, auto (the system's).
 *
 * Class names all start with "ac-" and never contain ad-like words (ad-, -ad, ads, banner,
 * sponsor): ad blockers hide those.
 *
 * Codes: an agency whose code font is decorative (AOTM's The Orb Report: alien glyphs) shows the
 * code readable in its readable font (VT323) and, along the bottom, as a cipher line in glyphs.
 * Another party member's card (GET /api/parties/{pid}/cards) carries no code at all: only its
 * outlines in glyphs (code_glyphs) and the QR code of the public card (qr), as SVG path data,
 * which this file draws; screen readers hear "Agent code hidden".
 */

export type Lang = 'en' | 'it';
export type Size = 'full' | 'compact' | 'chip';
export type Theme = 'light' | 'dark' | 'auto';
export type Side = 'front' | 'back';

export interface Colours { band: string; band_ink: string; stamp: string; ink: string; paper: string; accent: string }

export interface AgencyProfile {
  slug: string;
  name: string;
  name_it?: string;
  short_name?: string;
  motto?: Partial<Record<Lang, string>>;
  description?: Partial<Record<Lang, string>>;
  url?: string;
  seal?: string;
  seal_on_disc?: boolean;
  colors: { light: Colours; dark: Colours };
  /** The code's font; `decorative`: glyphs nobody reads (the cipher line), the code itself then
   *  being set in readable_font. */
  font?: { family: string; url: string; decorative?: boolean } | null;
  readable_font?: { family: string; url: string } | null;
  stamp?: Partial<Record<Lang, string>>;
  layout?: 'classic' | 'profile';
  labels?: Partial<Record<Lang, Partial<Labels>>>;
}

export interface Rank { name: string; name_it?: string; order?: number; icon?: string; awarded?: string }
export interface Honour { name: string; name_it?: string; icon?: string; acquired?: string }
/** A table honour: given by a game master at their table, signed by AOTM (never an agency's honour). */
export interface TableHonour extends Honour { gm?: string; table?: string; adventure?: string }
export interface Known { name: string; rank?: string; rank_it?: string }

/** SVG path data drawn by the API (aotm core/glyphs.py): a code in glyphs, or a QR code. */
export interface PathArt { viewBox: string; d: string; lines?: number }

export interface CardData {
  /** The agent code; empty when hidden (another party member's card). */
  code: string;
  code_hidden?: boolean;
  code_glyphs?: PathArt;
  qr?: PathArt;
  name: string;
  rank?: Rank | null;
  nicknames?: string[];
  honours?: Honour[];
  table_honours?: TableHonour[];
  known?: Known[];
  agency: AgencyProfile;
  agencies?: { slug: string; name: string; short_name?: string }[];
  links?: { page?: string; json?: string; svg?: string };
}

export interface Labels {
  title: string; name: string; rank: string; noRank: string; nicknames: string; code: string;
  honours: string; known: string; since: string; back: string; scan: string; seal: string;
  copy: string; copied: string; public: string; back_side: string; codeHidden: string;
  tableHonours: string; tableBy: string;
}

/** The API sends both languages complete; these are for inline JSON that carries none. */
export const DEFAULT_LABELS: Record<Lang, Labels> = {
  en: {
    title: 'Agent ID card', name: 'Agent name', rank: 'Rank', noRank: 'Recruit', nicknames: 'Also known as',
    code: 'Agent code', honours: 'Honours', known: 'Known agents', since: 'since',
    back: 'If found, return to the agency.', scan: 'Scan to check this card', seal: 'The seal of {agency}',
    copy: 'Copy the agent code', copied: 'Copied', public: 'Public card', back_side: 'Back of the card',
    codeHidden: 'Agent code hidden', tableHonours: 'Table honours', tableBy: 'given by {gm} at {table}',
  },
  it: {
    title: 'Tesserino dell’agente', name: 'Nome dell’agente', rank: 'Grado', noRank: 'Recluta',
    nicknames: 'Noto anche come', code: 'Codice agente', honours: 'Onorificenze', known: 'Agenti conosciuti',
    since: 'dal', back: 'Se lo trovi, restituiscilo all’agenzia.', scan: 'Inquadra per verificare il tesserino',
    seal: 'Il sigillo di {agency}', copy: 'Copia il codice agente', copied: 'Copiato', public: 'Tesserino pubblico',
    back_side: 'Retro del tesserino', codeHidden: 'Codice agente nascosto',
    tableHonours: 'Onorificenze al tavolo', tableBy: 'assegnata da {gm} al tavolo «{table}»',
  },
};

const FALLBACK: Colours = { band: '#1e1a15', band_ink: '#f3e7c4', stamp: '#ff8f83', ink: '#1e1a15', paper: '#fffcf5', accent: '#6e520c' };
const FALLBACK_DARK: Colours = { band: '#ede6d6', band_ink: '#3a3220', stamp: '#a3231a', ink: '#ede6d6', paper: '#1f2129', accent: '#e2bf5f' };

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Only http(s) URLs, site paths, inline images and inline woff2 fonts (the admin panel's
 *  preview of an agency that isn't public yet): nothing that runs. */
export function safeUrl(u: unknown): string {
  const s = String(u ?? '').trim();
  if (/^https?:\/\//i.test(s) || (s.startsWith('/') && !s.startsWith('//')) || /^data:(image\/(png|webp|jpeg|gif)|font\/woff2);base64,/i.test(s)) return s;
  return '';
}

function colour(c: unknown, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(String(c)) ? String(c) : fallback;
}

export function pickLang(l: unknown): Lang {
  return String(l || '').toLowerCase().startsWith('it') ? 'it' : 'en';
}

/** The agent code in groups of four, easy to read out: 1F2E 9A7C … */
export function codeGroups(code: string): string {
  return String(code || '').replace(/[^0-9a-zA-Z]/g, '').toUpperCase().match(/.{1,4}/g)?.join(' ') || '';
}

export function labelsFor(agency: AgencyProfile | undefined, lang: Lang): Labels {
  return { ...DEFAULT_LABELS[lang], ...((agency?.labels?.[lang] as Partial<Labels>) || {}) };
}

export function tr(map: Partial<Record<Lang, string>> | undefined, lang: Lang): string {
  return (map?.[lang] || map?.en || '') as string;
}

export function agencyName(a: AgencyProfile, lang: Lang): string {
  return (lang === 'it' && a.name_it) || a.name;
}

export function rankName(r: Rank | null | undefined, lang: Lang, L: Labels): string {
  if (!r) return L.noRank;
  return (lang === 'it' && r.name_it) || r.name;
}

function slugOf(a: AgencyProfile): string {
  return String(a.slug || '').replace(/[^a-z0-9-]/gi, '');
}

/** The font the readable code is set in: the agency's code font, or its readable font when the
 *  code font is decorative. */
function readableFace(a: AgencyProfile): { family: string; url: string } | null {
  const f = a.font?.decorative ? a.readable_font : a.font;
  return f?.family && safeUrl(f.url) ? f : null;
}

/** The fonts a card needs, with the names they are registered under (FontFace or @font-face):
 *  the readable code's, and the cipher line's glyphs. */
export function fontFaces(a: AgencyProfile): { name: string; url: string; display: 'swap' | 'block' }[] {
  const out: { name: string; url: string; display: 'swap' | 'block' }[] = [];
  const r = readableFace(a);
  if (r) out.push({ name: `AgentCode-${slugOf(a)}`, url: safeUrl(r.url), display: 'swap' });
  // block, not swap: no fallback text flashes in place of the glyphs.
  if (a.font?.decorative && safeUrl(a.font.url)) out.push({ name: `AgentGlyphs-${slugOf(a)}`, url: safeUrl(a.font.url), display: 'block' });
  return out;
}

/** The font-family the readable code is set in (registered by fontFaceCss or the FontFace API). */
export function codeFontFamily(a: AgencyProfile): string {
  return readableFace(a) ? `"AgentCode-${slugOf(a)}"` : '';
}

/** The cipher line's glyph font, when the agency's code font is decorative. */
export function glyphFontFamily(a: AgencyProfile): string {
  return a.font?.decorative && safeUrl(a.font.url) ? `"AgentGlyphs-${slugOf(a)}"` : '';
}

/** @font-face for the agency's fonts. Shadow DOM ignores @font-face: it goes in the document. */
export function fontFaceCss(a: AgencyProfile): string {
  return fontFaces(a).map((f) => `@font-face{font-family:"${f.name}";src:url("${esc(f.url)}") format("woff2");font-display:${f.display}}`).join('');
}

/** The theme as CSS custom properties on the card's root: both palettes, the CSS picks one. */
export function themeVars(a: AgencyProfile): string {
  const l = a.colors?.light || FALLBACK;
  const d = a.colors?.dark || FALLBACK_DARK;
  const out: string[] = [];
  for (const k of Object.keys(FALLBACK) as (keyof Colours)[]) {
    out.push(`--l-${k}:${colour(l[k], FALLBACK[k])}`, `--d-${k}:${colour(d[k], FALLBACK_DARK[k])}`);
  }
  const fam = codeFontFamily(a);
  // An agency's own code font (VT323 for AOTM: a terminal face, small for its size) is drawn larger.
  if (fam) out.push(`--ac-code-font:${fam}`, '--ac-code-scale:1.3');
  const glyphs = glyphFontFamily(a);
  if (glyphs) out.push(`--ac-glyph-font:${glyphs}`);
  return out.join(';');
}

/** The rank's insignia: chevrons pointing up, one per step (1 to 5), in a small tinted plate. */
function chevrons(n: number | undefined): string {
  const k = Math.max(0, Math.min(5, Number(n) || 0));
  if (!k) return '';
  const paths = Array.from({ length: k }, (_, i) => `<path d="M3 ${9 + (k - 1 - i) * 5}l7-5 7 5"/>`).join('');
  return `<svg class="ac-chev" viewBox="0 0 20 ${11 + (k - 1) * 5}" aria-hidden="true">${paths}</svg>`;
}

/** A date (YYYY-MM-DD) in the card's language: 26 Dec 2026, 26 dic 2026. */
export function fmtDate(iso: string | undefined, lang: Lang): string {
  if (!iso) return '';
  const d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z');
  if (isNaN(+d)) return String(iso);
  try {
    return new Intl.DateTimeFormat(lang === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
  } catch {
    return String(iso).slice(0, 10);
  }
}

export interface RenderOptions {
  size?: Size;
  lang?: Lang;
  side?: Side;
  /** Only the card face: no honours or known agents below it (print, previews). */
  faceOnly?: boolean;
  /** Show the copy button beside the code (full size). */
  copy?: boolean;
  copied?: boolean;
  /** Put the theme in a style attribute (default). The element uses a constructed stylesheet
   *  instead (themeCss), which strict Content-Security-Policies allow. */
  inlineTheme?: boolean;
}

/** The theme as a rule, for a stylesheet (no style attribute: CSP-friendly). */
export function themeCss(a: AgencyProfile): string {
  return `.ac{${themeVars(a)}}`;
}

/** The code font's family name without quotes (for the FontFace API). */
export function codeFontName(a: AgencyProfile): string {
  return codeFontFamily(a).replace(/"/g, '');
}

/** Path art from the API, only if it is nothing but numbers and path commands. */
export function safePath(p: PathArt | undefined | null): PathArt | null {
  if (!p || typeof p.d !== 'string' || typeof p.viewBox !== 'string') return null;
  if (p.d.length > 200_000 || !/^[MLHVCSQTAZmlhvcsqtaz0-9 .,\-]*$/.test(p.d)) return null;
  if (!/^0 0 \d{1,6}(\.\d+)? \d{1,6}(\.\d+)?$/.test(p.viewBox)) return null;
  return p;
}

/** A hidden code: its glyphs as an image with no text in it. */
function hiddenCode(d: CardData, L: Labels, cls = ''): string {
  const g = safePath(d.code_glyphs);
  if (!g) return `<span class="ac-code-hidden ${cls}">${esc(L.codeHidden)}</span>`;
  return `<svg class="ac-glyphs ${cls}" viewBox="${g.viewBox}" role="img" aria-label="${esc(L.codeHidden)}" focusable="false">`
    + `<path d="${g.d}" fill="currentColor"/></svg>`;
}

/** The cipher line along the bottom of an agency with a decorative code font (aria-hidden: the
 *  readable code is on the card). Not on a hidden code's card: its code field is glyphs already. */
function cipherLine(d: CardData): string {
  if (!glyphFontFamily(d.agency) || d.code_hidden || !d.code) return '';
  return `<div class="ac-mrz" aria-hidden="true">${esc(codeGroups(d.code))}</div>`;
}

function seal(a: AgencyProfile, L: Labels, lang: Lang, cls: string): string {
  const src = safeUrl(a.seal);
  if (!src) return `<span class="${cls} ac-seal-none" aria-hidden="true"></span>`;
  const alt = L.seal.replace('{agency}', agencyName(a, lang));
  return `<span class="${cls}${a.seal_on_disc ? ' ac-disc' : ''}"><img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async"></span>`;
}

function field(label: string, value: string, cls = ''): string {
  return `<div class="ac-field ${cls}"><dt>${esc(label)}</dt><dd>${value}</dd></div>`;
}

function codeValue(d: CardData, L: Labels): string {
  if (d.code_hidden) return hiddenCode(d, L);
  return `<span class="ac-code">${esc(codeGroups(d.code))}</span>`;
}

function copyButton(L: Labels, copied: boolean | undefined): string {
  return `<div class="ac-tools"><button type="button" class="ac-copy" part="copy" data-action="copy">`
    + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/></svg>'
    + `<span>${esc(L.copy)}</span></button>${copied ? `<span class="ac-copied" role="status">${esc(L.copied)}</span>` : ''}</div>`;
}

function front(d: CardData, L: Labels, lang: Lang, o: RenderOptions): string {
  const a = d.agency;
  const rank = rankName(d.rank, lang, L);
  const rankHtml = `<span class="ac-rank">${esc(rank)}</span>${chevrons(d.rank?.order)}`;
  const nick = d.nicknames?.length ? field(L.nicknames, esc(d.nicknames.join(', ')), 'ac-nick') : '';
  const name = agencyName(a, lang);
  const mrz = cipherLine(d);
  const faceCls = mrz ? ' ac-has-mrz' : '';
  if (a.layout === 'profile') {
    const unit = tr(a.description, lang);
    return `<div class="ac-face ac-profile${faceCls}" part="face">
  <header class="ac-office">${seal(a, L, lang, 'ac-seal')}
    <div class="ac-office-text"><p class="ac-org">${esc(name)}</p>${unit ? `<p class="ac-unit">${esc(unit)}</p>` : ''}
      <p class="ac-doc-row"><span class="ac-doc">${esc(L.title)}</span><span class="ac-stamp">${esc(tr(a.stamp, lang))}</span></p></div>
  </header>
  <dl class="ac-grid">
    ${field(L.name, esc(d.name), 'ac-wide ac-name-field')}
    ${field(L.rank, rankHtml, nick ? '' : 'ac-wide')}
    ${nick}
    ${field(L.code, codeValue(d, L), 'ac-wide')}
  </dl>${mrz}
</div>`;
  }
  const bandName = name.length > 34 && a.short_name ? a.short_name : name;
  return `<div class="ac-face ac-classic${faceCls}" part="face">
  <div class="ac-band"><span class="ac-band-name">${esc(bandName)}</span><span class="ac-stamp">${esc(tr(a.stamp, lang))}</span></div>
  <div class="ac-body">${seal(a, L, lang, 'ac-seal')}
    <dl class="ac-fields">
      ${field(L.name, esc(d.name), 'ac-name-field')}
      ${field(L.rank, rankHtml)}
      ${nick}
      ${field(L.code, codeValue(d, L))}
    </dl>
  </div>${mrz}
</div>`;
}

/** The back's QR code: the API's (another member's card: no link to build it from), or a slot. */
function qr(d: CardData, L: Labels): string {
  const q = safePath(d.qr);
  if (!q) return '<slot name="qr"></slot>';
  const [, , w] = q.viewBox.split(' ');
  return `<svg class="ac-qr-art" viewBox="-2 -2 ${+w + 4} ${+w + 4}" role="img" aria-label="${esc(L.scan)}" shape-rendering="crispEdges">`
    + `<rect x="-2" y="-2" width="${+w + 4}" height="${+w + 4}" fill="#fff"/><path d="${q.d}" fill="#000"/></svg>`;
}

function back(d: CardData, L: Labels, lang: Lang): string {
  const a = d.agency;
  const motto = tr(a.motto, lang);
  const url = a.url || '';
  return `<div class="ac-face ac-back" part="face back">
  <div class="ac-band"><span class="ac-band-name">${esc(a.short_name || agencyName(a, lang))}</span><span class="ac-back-title">${esc(L.title)}</span></div>
  <div class="ac-back-body">
    <div class="ac-qr">${qr(d, L)}<span class="ac-scan">${esc(L.scan)}</span></div>
    <div class="ac-back-text">
      <p class="ac-back-label">${esc(L.code)}</p>
      ${d.code_hidden ? `<p class="ac-back-code">${hiddenCode(d, L)}</p>` : `<p class="ac-code ac-back-code">${esc(codeGroups(d.code))}</p>`}
      ${motto ? `<p class="ac-motto">“${esc(motto)}”</p>` : ''}
      <p class="ac-back-note">${esc(L.back)}</p>
      ${url ? `<p class="ac-back-url">${esc(url.replace(/^https?:\/\//, ''))}</p>` : ''}
    </div>
  </div>
</div>`;
}

function annex(d: CardData, L: Labels, lang: Lang, o: RenderOptions): string {
  const parts: string[] = [];
  if (o.copy && d.code && !d.code_hidden) parts.push(copyButton(L, o.copied));
  if (d.honours?.length) {
    parts.push(`<section class="ac-annex-part"><h3>${esc(L.honours)}</h3><ul class="ac-list">${d.honours.map((h) => {
      const icon = safeUrl(h.icon);
      return `<li>${icon ? `<img src="${esc(icon)}" alt="" width="32" height="32" loading="lazy">` : ''}<span class="ac-li-main">${esc((lang === 'it' && h.name_it) || h.name)}</span>${h.acquired ? `<span class="ac-li-sub">${esc(L.since)} ${esc(fmtDate(h.acquired, lang))}</span>` : ''}</li>`;
    }).join('')}</ul></section>`);
  }
  if (d.table_honours?.length) {
    // Kept apart from the agency's honours: a game master gave them, at their table.
    const by = (h: TableHonour) => L.tableBy.replace('{gm}', h.gm || '—').replace('{table}', h.table || '—');
    parts.push(`<section class="ac-annex-part ac-table-part"><h3>${esc(L.tableHonours)}</h3><ul class="ac-list">${d.table_honours.map((h) => {
      const icon = safeUrl(h.icon);
      return `<li>${icon ? `<img src="${esc(icon)}" alt="" width="32" height="32" loading="lazy">` : ''}<span class="ac-li-col"><span class="ac-li-main">${esc((lang === 'it' && h.name_it) || h.name)}</span>`
        + `<span class="ac-li-sub">${esc(by(h))}</span></span>${h.acquired ? `<span class="ac-li-sub">${esc(fmtDate(h.acquired, lang))}</span>` : ''}</li>`;
    }).join('')}</ul></section>`);
  }
  if (d.known?.length) {
    parts.push(`<section class="ac-annex-part"><h3>${esc(L.known)}</h3><ul class="ac-list">${d.known.map((k) =>
      `<li><span class="ac-li-main">${esc(k.name)}</span><span class="ac-li-sub">${esc(k.rank ? (lang === 'it' && k.rank_it) || k.rank : L.noRank)}</span></li>`).join('')}</ul></section>`);
  }
  return parts.length ? `<div class="ac-annex" part="annex">${parts.join('')}</div>` : '';
}

/** The card as HTML (to put in a shadow root, or in any element after `cardCss`). */
export function renderCard(d: CardData, o: RenderOptions = {}): string {
  const lang = o.lang || 'en';
  const size = o.size || 'full';
  const L = labelsFor(d.agency, lang);
  const a = d.agency;
  const rank = rankName(d.rank, lang, L);
  const label = `${o.side === 'back' ? L.back_side : L.title}: ${d.name}, ${rank}, ${agencyName(a, lang)}`;
  const style = o.inlineTheme === false ? '' : ` style="${esc(themeVars(a))}"`;
  const open = `<div class="ac ac-${size}"${style} role="group" aria-label="${esc(label)}" lang="${lang}">`;
  if (size === 'chip') {
    return `${open}${seal(a, L, lang, 'ac-seal')}<span class="ac-chip-name">${esc(d.name)}</span><span class="ac-chip-rank">${esc(rank)}</span></div>`;
  }
  if (size === 'compact') {
    return `${open}${seal(a, L, lang, 'ac-seal')}<span class="ac-compact-text"><span class="ac-compact-name">${esc(d.name)}</span>`
      + `<span class="ac-compact-rank">${esc(rank)} · ${esc(a.short_name || agencyName(a, lang))}</span>`
      + (d.code_hidden ? hiddenCode(d, L, 'ac-compact-code') : `<span class="ac-code ac-compact-code">${esc(codeGroups(d.code))}</span>`)
      + `</span>${chevrons(d.rank?.order)}</div>`;
  }
  const face = o.side === 'back' ? back(d, L, lang) : front(d, L, lang, o);
  return `${open}${face}${o.faceOnly || o.side === 'back' ? '' : annex(d, L, lang, o)}</div>`;
}

/**
 * The card's CSS. Full size scales with its width (container query units): 100cqw is the card's
 * width, so the same card prints at exactly 85.6 mm and fills a 390 px phone.
 */
export const CARD_CSS = `
:host{display:block;container-type:inline-size;max-width:520px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.25}
:host([size=chip]){display:inline-block;container-type:normal;max-width:none;vertical-align:middle}
:host([size=compact]){max-width:420px}
:host([hidden]){display:none}
*{box-sizing:border-box}
.ac{--band:var(--l-band);--band_ink:var(--l-band_ink);--stamp:var(--l-stamp);--ink:var(--l-ink);--paper:var(--l-paper);--accent:var(--l-accent);
  --disc:transparent;--disc-bg:var(--band);color:var(--ink);-webkit-print-color-adjust:exact;print-color-adjust:exact}
:host([theme=dark]) .ac{--band:var(--d-band);--band_ink:var(--d-band_ink);--stamp:var(--d-stamp);--ink:var(--d-ink);--paper:var(--d-paper);--accent:var(--d-accent);--disc:#f3e9f8;--disc-bg:#f3e9f8}
@media (prefers-color-scheme:dark){:host(:not([theme=light])) .ac{--band:var(--d-band);--band_ink:var(--d-band_ink);--stamp:var(--d-stamp);--ink:var(--d-ink);--paper:var(--d-paper);--accent:var(--d-accent);--disc:#f3e9f8;--disc-bg:#f3e9f8}}
p{margin:0}dl,dd{margin:0}
.ac-face{position:relative;width:100cqw;aspect-ratio:85.6/54;overflow:hidden;background:var(--paper);border-radius:3.7cqw;
  border:max(1px,.15cqw) solid color-mix(in srgb,var(--ink) 22%,transparent);box-shadow:0 .4cqw 1.6cqw rgba(0,0,0,.14)}
:host([print]) .ac-face{box-shadow:none;border-color:color-mix(in srgb,var(--ink) 14%,transparent)}
.ac-seal{display:grid;place-items:center;flex:none;border-radius:50%;overflow:hidden}
.ac-seal img{display:block;width:100%;height:100%;object-fit:contain}
.ac-seal.ac-disc{background:var(--disc)}
.ac-seal-none{background:color-mix(in srgb,var(--accent) 18%,transparent)}
.ac-field dt{font-weight:700;font-size:max(2.25cqw,9px);letter-spacing:.09em;text-transform:uppercase;opacity:.78}
.ac-field dd{font-weight:600;font-size:3.6cqw;overflow-wrap:anywhere;display:flex;align-items:center;gap:1.2cqw}
.ac-name-field dd{font-weight:800;font-size:5.6cqw;line-height:1.1;color:var(--accent)}
.ac-code{font-family:var(--ac-code-font,ui-monospace),ui-monospace,"Courier New",monospace;letter-spacing:.04em;white-space:nowrap}
.ac-field .ac-code{font-size:calc(3.3cqw * var(--ac-code-scale,1));font-weight:500;white-space:normal;word-spacing:.15em}
.ac-glyphs{display:block;height:calc(2 * 3.3cqw * 1.25);width:auto;max-width:100%;color:var(--ink)}
.ac-code-hidden{font-style:italic;font-size:.85em;opacity:.8}
.ac-mrz{position:absolute;left:0;right:0;bottom:0;height:6.2cqw;display:flex;align-items:center;justify-content:center;
  border-top:max(1px,.15cqw) solid color-mix(in srgb,var(--ink) 18%,transparent);font-family:var(--ac-glyph-font),monospace;
  font-size:2.3cqw;line-height:1;white-space:pre;overflow:hidden;color:color-mix(in srgb,var(--ink) 80%,transparent);
  -webkit-user-select:none;user-select:none}
.ac-has-mrz .ac-body{height:calc(100% - 11.2cqw - 6.2cqw)}
/* With a cipher line the readable code keeps to one line, so the face still holds four fields. */
.ac-has-mrz .ac-field .ac-code{font-size:calc(2.6cqw * var(--ac-code-scale,1));white-space:nowrap;word-spacing:0}
.ac-chev{width:2.6cqw;height:auto;flex:none;fill:none;stroke:var(--accent);stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;
  padding:.5cqw .6cqw;box-sizing:content-box;border-radius:.6cqw;background:color-mix(in srgb,var(--accent) 14%,transparent)}
.ac-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ac-copy{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:22px;
  border:1px solid color-mix(in srgb,var(--ink) 35%,transparent);color:var(--ink);font:600 14px/1 system-ui,sans-serif}
.ac-copy svg{width:18px;height:18px;fill:currentColor}
.ac-copy:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.ac-copied{font:700 14px/1 system-ui,sans-serif;color:var(--ink)}
.ac-stamp{font:800 2.3cqw/1 ui-monospace,"Courier New",monospace;letter-spacing:.14em;text-transform:uppercase;color:var(--stamp);
  border:.35cqw solid currentColor;border-radius:.7cqw;padding:.7cqw 1.4cqw;transform:rotate(-4deg);white-space:nowrap}
/* classic: the band, the seal beside the data */
.ac-band{display:flex;justify-content:space-between;align-items:center;gap:2cqw;height:11.2cqw;padding:0 4.2cqw;background:var(--band);color:var(--band_ink)}
.ac-band-name{font:700 2.9cqw/1.1 ui-monospace,"Courier New",monospace;letter-spacing:.12em;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ac-body{display:flex;align-items:center;gap:4.2cqw;height:calc(100% - 11.2cqw);padding:2.6cqw 4.2cqw}
.ac-classic .ac-seal{width:25cqw;height:25cqw}
.ac-fields{display:grid;gap:1.5cqw;min-width:0;flex:1}
/* profile: the seal on its disc, the office, a ruled grid */
.ac-office{display:flex;align-items:center;gap:3cqw;padding:3.4cqw 4.2cqw 2.4cqw;border-bottom:.45cqw solid var(--accent)}
.ac-profile .ac-seal{width:16cqw;height:16cqw;background:var(--band);padding:1cqw}
.ac-profile .ac-seal.ac-disc{background:var(--disc-bg)}
.ac-office-text{min-width:0}
.ac-org{font-weight:800;font-size:3.4cqw;line-height:1.15;color:var(--accent)}
.ac-unit{font-size:2.6cqw;opacity:.8;margin-top:.4cqw}
.ac-doc-row{display:flex;align-items:center;gap:2.4cqw;flex-wrap:wrap;margin-top:1.2cqw}
.ac-doc{font:800 2.2cqw/1 ui-monospace,"Courier New",monospace;letter-spacing:.3em;text-transform:uppercase}
.ac-grid{display:grid;grid-template-columns:1fr 1fr;gap:1.6cqw 4cqw;padding:2.6cqw 4.2cqw}
.ac-grid .ac-field{border-bottom:max(1px,.15cqw) solid color-mix(in srgb,var(--ink) 18%,transparent);padding-bottom:.6cqw;min-width:0}
.ac-wide{grid-column:1/-1}
/* back */
.ac-back .ac-band{height:9cqw}
.ac-back-title{font:700 2.2cqw/1 ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase}
.ac-back-body{display:flex;gap:4cqw;padding:3.6cqw 4.2cqw;height:calc(100% - 9cqw);align-items:center}
.ac-qr{flex:none;width:31cqw;display:grid;justify-items:center;gap:1cqw}
.ac-qr ::slotted(*){display:block;width:31cqw !important;height:31cqw !important;background:#fff;padding:1.4cqw;border-radius:1.4cqw}
.ac-qr-art{display:block;width:31cqw;height:31cqw;border-radius:1.4cqw}
.ac-back-code .ac-glyphs{height:calc(2 * 3.6cqw * 1.25)}
.ac-scan{font-size:2cqw;text-align:center;opacity:.8}
.ac-back-text{min-width:0;display:grid;gap:1.4cqw}
.ac-back-label{font-weight:700;font-size:2.25cqw;letter-spacing:.09em;text-transform:uppercase;opacity:.78}
.ac-back-code{font-size:calc(3.6cqw * var(--ac-code-scale,1));white-space:normal;word-spacing:.3em}
.ac-motto{font-style:italic;font-size:3.2cqw;color:var(--accent);font-weight:600}
.ac-back-note{font-size:2.5cqw}
.ac-back-url{font:600 2.3cqw/1.2 ui-monospace,monospace;opacity:.85}
/* narrow screens (a 390 px phone): bigger type, a smaller seal. Not in print, nor in the print preview. */
@media screen{@container (max-width:440px){
  :host(:not([print])) .ac-field dt{font-size:2.9cqw}
  :host(:not([print])) .ac-field dd{font-size:4.4cqw}
  :host(:not([print])) .ac-name-field dd{font-size:6.6cqw}
  :host(:not([print])) .ac-field .ac-code{font-size:calc(3.7cqw * var(--ac-code-scale,1))}
  :host(:not([print])) .ac-classic .ac-seal{width:19cqw;height:19cqw}
  :host(:not([print])) .ac-body{gap:3.4cqw;padding:2cqw 3.6cqw}
  :host(:not([print])) .ac-fields{gap:1cqw}
  :host(:not([print])) .ac-band-name{font-size:3.4cqw}
  :host(:not([print])) .ac-stamp{font-size:2.8cqw}
  :host(:not([print])) .ac-org{font-size:3.9cqw}
  :host(:not([print])) .ac-unit{font-size:3.1cqw}
  :host(:not([print])) .ac-doc{font-size:2.7cqw}
  :host(:not([print])) .ac-grid{gap:1cqw 3.4cqw;padding:2cqw 3.6cqw}
  :host(:not([print])) .ac-office{padding:2.6cqw 3.6cqw 2cqw}
  :host(:not([print])) .ac-back-code{font-size:calc(4.2cqw * var(--ac-code-scale,1))}
  :host(:not([print])) .ac-has-mrz .ac-field .ac-code{font-size:calc(2.8cqw * var(--ac-code-scale,1))}
  :host(:not([print])) .ac-has-mrz .ac-fields{gap:.6cqw}
  :host(:not([print])) .ac-motto{font-size:3.8cqw}
  :host(:not([print])) .ac-back-note, :host(:not([print])) .ac-back-url{font-size:3cqw}
  :host(:not([print])) .ac-scan{font-size:2.6cqw}
}}
/* honours and known agents, below the face */
.ac-annex{display:grid;gap:12px;margin-top:14px}
.ac-annex-part h3{margin:0 0 6px;font:700 13px/1.2 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--ink);opacity:.8}
.ac-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ac-list li{display:flex;align-items:center;gap:10px;padding:8px 10px;background:var(--paper);border:1px solid color-mix(in srgb,var(--ink) 15%,transparent);border-radius:10px;font-size:15px}
.ac-list img{width:32px;height:32px;object-fit:contain;flex:none}
.ac-li-main{font-weight:600;flex:1;min-width:0;overflow-wrap:anywhere}
.ac-li-sub{font-size:13px;opacity:.78}
.ac-li-col{display:grid;flex:1;min-width:0;gap:1px}
.ac-li-col .ac-li-main{flex:none}
/* compact and chip */
.ac-compact{display:flex;align-items:center;gap:12px;padding:10px 14px;background:var(--paper);border:1px solid color-mix(in srgb,var(--ink) 18%,transparent);
  border-left:6px solid var(--accent);border-radius:12px}
.ac-compact .ac-seal{width:48px;height:48px}
.ac-compact-text{display:grid;min-width:0;flex:1}
.ac-compact-name{font-weight:800;font-size:16px;color:var(--accent);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ac-compact-rank{font-size:13px}
.ac-compact-code{font-size:12px;opacity:.75;white-space:normal}
svg.ac-compact-code{height:22px;opacity:.85;margin-top:2px}
.ac-compact .ac-chev{width:16px;padding:4px 5px;border-radius:5px}
.ac-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 3px;background:var(--paper);border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);border-radius:999px;font-size:14px;white-space:nowrap}
.ac-chip .ac-seal{width:22px;height:22px}
.ac-chip-name{font-weight:700}
.ac-chip-rank{opacity:.8}
.ac-chip-rank::before{content:"· "}
.ac-state{font:14px/1.4 system-ui,sans-serif;padding:10px 12px;border:1px dashed currentColor;border-radius:10px;opacity:.8}
`;
