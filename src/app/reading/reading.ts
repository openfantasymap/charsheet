/**
 * Reading support ("modalità dislessia"), the pure part (no Angular): the settings a reader picks,
 * how they are kept on this device, and what they turn into on <html> (a class, data attributes,
 * custom properties). ReadingService applies them; the look is in /assets/reading/reading.css,
 * which loads only once the mode is on (so are its fonts), never with the app.
 *
 * What the evidence supports, and so what this does first: more space between letters, words and
 * lines, shorter lines, left-aligned text, no italics and no capitals, a plain tinted background
 * and larger text (British Dyslexia Association style guide; WCAG 2.1 SC 1.4.12 Text Spacing;
 * studies of "dyslexia fonts" find spacing helps, the typeface itself little). The typeface is a
 * choice among readable ones, not the point: the app's own sans is the default.
 */

export type ReadingFont = 'app' | 'atkinson' | 'lexend' | 'opendyslexic';
export type ReadingSpacing = 'normal' | 'wide' | 'wider';
/** The background: the app's theme as it is, plain cream, or plain dark. */
export type ReadingBackground = 'app' | 'cream' | 'dark';

export interface ReadingSettings {
  on: boolean;
  font: ReadingFont;
  /** Text size step: 0 = as drawn, then larger (ZOOMS). */
  size: number;
  spacing: ReadingSpacing;
  background: ReadingBackground;
  /** Stronger contrast: secondary greys become the text colour, lines darker. */
  contrast: boolean;
  /** A reading ruler: a band that follows the pointer (or the focused field), the rest dimmed. */
  ruler: boolean;
}

export const READING_KEY = 'aotm:reading';

export const READING_FONTS: { id: ReadingFont; label: string; family: string }[] = [
  { id: 'app', label: 'reading.font.app', family: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' },
  { id: 'atkinson', label: 'Atkinson Hyperlegible', family: '"Atkinson Hyperlegible", system-ui, sans-serif' },
  { id: 'lexend', label: 'Lexend', family: 'Lexend, system-ui, sans-serif' },
  { id: 'opendyslexic', label: 'OpenDyslexic', family: 'OpenDyslexic, system-ui, sans-serif' },
];

/** The text size steps (a zoom of the page's content: sheets are drawn in pixels). */
export const ZOOMS = [1, 1.125, 1.25, 1.4];

/**
 * Letter, word and line spacing per step. "wider" meets WCAG 1.4.12 (letters 0.12em, words
 * 0.16em, lines 1.5 or more); word spacing stays about 3.5 times the letter spacing or more (BDA),
 * so words never fall apart into letters; "normal" still removes the wide tracking of themed headings.
 */
export const SPACINGS: Record<ReadingSpacing, { letter: string; word: string; line: number }> = {
  normal: { letter: '0em', word: '0em', line: 1.5 },
  wide: { letter: '0.04em', word: '0.16em', line: 1.65 },
  wider: { letter: '0.12em', word: '0.42em', line: 1.8 },
};

/** The first time it is turned on: spacing a step wider, text a step larger, a cream page. */
export const READING_DEFAULTS: ReadingSettings = {
  on: false, font: 'app', size: 1, spacing: 'wide', background: 'cream', contrast: false, ruler: false,
};

const FONT_IDS = READING_FONTS.map((f) => f.id);
const one = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);

/** Settings from what localStorage kept (anything broken or missing: the defaults). */
export function parseReading(raw: string | null | undefined): ReadingSettings {
  let o: any = {};
  try { o = raw ? JSON.parse(raw) : {}; } catch { o = {}; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
  const d = READING_DEFAULTS;
  const size = Math.trunc(Number(o.size));
  return {
    on: o.on === true,
    font: one(o.font, FONT_IDS, d.font),
    size: Number.isFinite(size) ? Math.min(ZOOMS.length - 1, Math.max(0, size)) : d.size,
    spacing: one(o.spacing, ['normal', 'wide', 'wider'] as const, d.spacing),
    background: one(o.background, ['app', 'cream', 'dark'] as const, d.background),
    contrast: o.contrast === true,
    ruler: o.ruler === true,
  };
}

export function serializeReading(s: ReadingSettings): string {
  const { on, font, size, spacing, background, contrast, ruler } = s;
  return JSON.stringify({ on, font, size, spacing, background, contrast, ruler });
}

/** Whether this server offers reading support (env.json `readingMode`: "off" hides it; on by default). */
export function readingAvailable(config: { readingMode?: string } | null | undefined): boolean {
  return String(config?.readingMode ?? 'on').trim().toLowerCase() !== 'off';
}

/** What goes on <html>: the class, its data attributes and custom properties (none when off). */
export function readingDom(s: ReadingSettings): { on: boolean; attrs: Record<string, string | null>; vars: Record<string, string | null> } {
  const keys = ['data-rm-font', 'data-rm-spacing', 'data-rm-bg', 'data-rm-contrast', 'data-rm-size'];
  const vars = ['--rm-zoom', '--rm-letter', '--rm-word', '--rm-line', '--rm-font'];
  if (!s.on) {
    return { on: false, attrs: Object.fromEntries(keys.map((k) => [k, null])), vars: Object.fromEntries(vars.map((k) => [k, null])) };
  }
  const sp = SPACINGS[s.spacing];
  return {
    on: true,
    attrs: {
      'data-rm-font': s.font,
      'data-rm-spacing': s.spacing,
      'data-rm-bg': s.background,
      'data-rm-contrast': s.contrast ? '1' : null,
      'data-rm-size': String(s.size),
    },
    vars: {
      '--rm-zoom': String(ZOOMS[s.size] ?? 1),
      '--rm-letter': sp.letter,
      '--rm-word': sp.word,
      '--rm-line': String(sp.line),
      '--rm-font': (READING_FONTS.find((f) => f.id === s.font) ?? READING_FONTS[0]).family,
    },
  };
}

/** The app's theme the background asks for: cream is a light page, dark a dark one, "app" leaves it. */
export function forcedTheme(s: ReadingSettings): 'light' | 'dark' | null {
  if (!s.on) return null;
  return s.background === 'cream' ? 'light' : s.background === 'dark' ? 'dark' : null;
}
