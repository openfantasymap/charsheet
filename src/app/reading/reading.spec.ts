// Easy reading: its settings, what they put on <html>, the server's switch, and its files (the
// stylesheet, the fonts with their licences). Pure logic and file checks (scripts/test-logic.sh).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { forcedTheme, parseReading, READING_DEFAULTS, READING_FONTS, readingAvailable, readingDom, serializeReading, SPACINGS, ZOOMS } from './reading';

describe('easy reading', () => {
  it('starts off, with the defaults, when nothing (or rubbish) was kept', () => {
    for (const raw of [null, '', 'nope', '[1]', '{"on": "yes"}', 'null']) {
      expect(parseReading(raw)).toEqual({ ...READING_DEFAULTS });
    }
    expect(READING_DEFAULTS.on).toBeFalse();
    expect(READING_DEFAULTS.font).toBe('app');
  });

  it('keeps what the reader chose, and only known values', () => {
    const s = { on: true, font: 'lexend', size: 3, spacing: 'wider', background: 'dark', contrast: true, ruler: true } as const;
    expect(parseReading(serializeReading(s))).toEqual(s);
    const bad = parseReading('{"on": true, "font": "Comic Sans", "size": 99, "spacing": "huge", "background": "pink"}');
    expect(bad.on).toBeTrue();
    expect(bad.font).toBe(READING_DEFAULTS.font);
    expect(bad.size).toBe(ZOOMS.length - 1);
    expect(bad.spacing).toBe(READING_DEFAULTS.spacing);
    expect(bad.background).toBe(READING_DEFAULTS.background);
    expect(parseReading('{"size": -4}').size).toBe(0);
  });

  it('is on unless the server says "off"', () => {
    expect(readingAvailable({})).toBeTrue();
    expect(readingAvailable(null)).toBeTrue();
    expect(readingAvailable({ readingMode: 'on' })).toBeTrue();
    expect(readingAvailable({ readingMode: 'OFF' })).toBeFalse();
    expect(readingAvailable({ readingMode: ' off ' })).toBeFalse();
  });

  it('puts nothing on the page while off', () => {
    const d = readingDom({ ...READING_DEFAULTS, on: false, contrast: true });
    expect(d.on).toBeFalse();
    expect(Object.values(d.attrs).every((v) => v === null)).toBeTrue();
    expect(Object.values(d.vars).every((v) => v === null)).toBeTrue();
    expect(forcedTheme({ ...READING_DEFAULTS, on: false, background: 'dark' })).toBeNull();
  });

  it('turns the settings into attributes and properties', () => {
    const d = readingDom({ ...READING_DEFAULTS, on: true, font: 'atkinson', size: 2, spacing: 'wider', background: 'cream', contrast: true });
    expect(d.attrs['data-rm-font']).toBe('atkinson');
    expect(d.attrs['data-rm-bg']).toBe('cream');
    expect(d.attrs['data-rm-contrast']).toBe('1');
    expect(d.vars['--rm-zoom']).toBe('1.25');
    expect(d.vars['--rm-font']).toContain('Atkinson Hyperlegible');
    expect(readingDom({ ...READING_DEFAULTS, on: true, contrast: false }).attrs['data-rm-contrast']).toBeNull();
    expect(forcedTheme({ ...READING_DEFAULTS, on: true, background: 'cream' })).toBe('light');
    expect(forcedTheme({ ...READING_DEFAULTS, on: true, background: 'dark' })).toBe('dark');
    expect(forcedTheme({ ...READING_DEFAULTS, on: true, background: 'app' })).toBeNull();
  });

  it('meets WCAG 1.4.12 at its widest spacing, and never shrinks text', () => {
    expect(parseFloat(SPACINGS.wider.letter)).toBeGreaterThanOrEqual(0.12);
    expect(parseFloat(SPACINGS.wider.word)).toBeGreaterThanOrEqual(0.16);
    for (const sp of Object.values(SPACINGS)) expect(sp.line).toBeGreaterThanOrEqual(1.5);
    expect(ZOOMS[0]).toBe(1);
    for (let i = 1; i < ZOOMS.length; i++) expect(ZOOMS[i]).toBeGreaterThan(ZOOMS[i - 1]);
  });

  const CSS = 'src/assets/reading/reading.css';
  const css = readFileSync(CSS, 'utf8');

  it('ships each font it offers, unmodified names, with its licence beside it', () => {
    for (const f of READING_FONTS.filter((x) => x.id !== 'app')) {
      const faces = [...css.matchAll(/@font-face\s*{[^}]*}/g)].map((m) => m[0]).filter((b) => b.includes(`"${f.label}"`));
      expect(faces.length).withContext(f.label).toBe(2);
      for (const face of faces) {
        const url = /url\("([^"]+)"\)/.exec(face)![1];
        const file = 'src/assets/reading/' + url;
        expect(existsSync(file)).withContext(file).toBeTrue();
        expect(statSync(file).size).toBeGreaterThan(10_000);
        const dir = file.slice(0, file.lastIndexOf('/'));
        expect(readFileSync(dir + '/OFL.txt', 'utf8')).toContain('SIL Open Font License, Version 1.1');
      }
      expect(f.family.startsWith(`"${f.label}"`) || f.family.startsWith(f.label)).withContext(f.label).toBeTrue();
    }
  });

  it('keeps every rule in its layer, important, and leaves icon fonts alone', () => {
    const body = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@font-face\s*{[^}]*}/g, '');
    expect(body.trim().startsWith('@layer aotm-reading {')).toBeTrue();
    // each declaration of a rule scoped to the mode is !important (else the sheets' own rules win)
    for (const m of body.matchAll(/html\.aotm-reading[^{]*{([^}]*)}/g)) {
      for (const decl of m[1].split(';').map((d) => d.trim()).filter(Boolean)) expect(decl).withContext(decl).toContain('!important');
    }
    expect(css).toMatch(/:not\(mat-icon, \.mat-icon, \.material-icons/);
  });

  it('is never in the app\'s own bundle (no import of the stylesheet or fonts from the styles)', () => {
    for (const f of ['src/styles.scss', 'angular.json', 'src/index.html']) expect(readFileSync(f, 'utf8')).not.toContain('reading.css');
  });
});
