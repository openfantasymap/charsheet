// Dark sheets: the choice, each system's mode, and what every system's files promise.
// Pure logic and file checks (scripts/test-logic.sh, in Node).
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { sheetDarkClass, sheetDarkMode, sheetIsDark } from './sheet-theme';
import { isBackgroundPhoto, lensMask, lensPath, matrix2d, radiusPx, roundedRectPath, transformedQuad } from './sheet-night';

const T = 'src/assets/templates/';
const systems = readdirSync(T, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const rulesOf = (s: string) => (existsSync(`${T}${s}/rules.json`) ? JSON.parse(readFileSync(`${T}${s}/rules.json`, 'utf8')) : {});
const sheetsOf = (s: string) => readdirSync(`${T}${s}`, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(`${T}${s}/${d.name}/sheet.html`)).map((d) => `${T}${s}/${d.name}/`);

describe('sheet theme', () => {
  it('follows the app unless the user picks paper or dark', () => {
    expect(sheetIsDark('app', true)).toBeTrue();
    expect(sheetIsDark('app', false)).toBeFalse();
    expect(sheetIsDark('paper', true)).toBeFalse();
    expect(sheetIsDark('dark', false)).toBeTrue();
  });

  it('reads a system’s mode, paper when it says nothing or something else', () => {
    expect(sheetDarkMode({ sheetDark: 'tuned' })).toBe('tuned');
    expect(sheetDarkMode({ sheetDark: 'auto' })).toBe('auto');
    expect(sheetDarkMode({ sheetDark: 'off' })).toBe('off');
    expect(sheetDarkMode({})).toBe('off');
    expect(sheetDarkMode(null)).toBe('off');
    expect(sheetDarkMode({ sheetDark: 'yes' })).toBe('off');
  });

  it('gives a sheet its class only when dark and not paper-only', () => {
    expect(sheetDarkClass(true, 'tuned')).toBe('sheet-dark');
    expect(sheetDarkClass(true, 'auto')).toBe('sheet-auto-dark');
    expect(sheetDarkClass(true, 'off')).toBe('');
    expect(sheetDarkClass(false, 'tuned')).toBe('');
  });
});

describe('every system’s dark sheet', () => {
  for (const s of systems) {
    const rules = rulesOf(s);
    const sheets = sheetsOf(s);
    if (!sheets.length) continue;
    it(`${s}: says how its sheet goes dark, and keeps its promise`, () => {
      if (rules.sheetBound === false) return; // no sheet shown: the readable list follows the app
      expect(['tuned', 'auto', 'off']).withContext(`${s} rules.json sheetDark`).toContain(rules.sheetDark);
      for (const dir of sheets) {
        const css = existsSync(dir + 'sheet.css') ? readFileSync(dir + 'sheet.css', 'utf8') : '';
        if (rules.sheetDark === 'tuned' && css.trim()) {
          expect(css).withContext(`${dir}sheet.css has a dark palette`).toMatch(/@media screen \{\s*\n\s*:scope\.sheet-dark/);
        }
        // Dark rules only for screens (a printed sheet is the paper one), and only under the class.
        let media = '';
        for (const line of css.split('\n')) {
          if (/^@media/.test(line)) media = line.trim();
          if (/^\S/.test(line) && !/^@media/.test(line) && line.trim() !== '}') media = '';
          if (/\.sheet-(auto-)?dark\b[^{]*\{/.test(line)) {
            expect(media).withContext(`${dir}: ${line.trim()}`).toBe('@media screen {');
            expect(line).withContext(`${dir}: ${line.trim()}`).toMatch(/^\s+:scope\.sheet-(auto-)?dark/);
          }
        }
        // The user's ad blocker hides ad-like names.
        const html = readFileSync(dir + 'sheet.html', 'utf8');
        expect(/class="[^"]*\b(ad|ads|banner|sponsor\w*)\b|[.#](ad-|ads\b|banner|sponsor)/i.test(css + html)).withContext(`${dir} ad-like names`).toBeFalse();
      }
    });
  }
});

// Pictures in dark sheets: never filtered (the lens of the generic pass has holes over them).

describe('dark sheets never filter character pictures', () => {
  it('the lens has a hole over each picture, kept inside it, rounded like it', () => {
    expect(lensPath(400, 300, [])).toBe('');
    expect(lensMask(400, 300, [])).toBe('none');
    expect(lensPath(400, 300, [{ x: 10, y: 20, w: 100, h: 120 }])).toBe('M0 0H400V300H0Z M10 20H110V140H10V20Z');
    // As a mask: an SVG of the lens's size, the holes clear (even-odd).
    const mask = decodeURIComponent(lensMask(400, 300, [{ x: 10, y: 20, w: 100, h: 120 }]));
    expect(mask).toContain('viewBox="0 0 400 300"');
    expect(mask).toContain('fill-rule="evenodd" d="M0 0H400V300H0Z M10 20H110V140H10V20Z"');
    expect(mask.startsWith('url("data:image/svg+xml,')).toBeTrue();
    // A picture running off the lens: only the part over it; empty holes are dropped.
    expect(lensPath(400, 300, [{ x: 350, y: -10, w: 100, h: 50 }, { x: 5, y: 5, w: 0, h: 9 }])).toBe('M0 0H400V300H0Z M350 0H400V40H350V0Z');
    // A round portrait gets a round hole.
    expect(roundedRectPath(0, 0, 100, 100, [50, 50, 50, 50])).toContain('A50 50 0 0 1 100 50');
    expect(radiusPx('50%', 120)).toBe(60);
    expect(radiusPx('12px 4px', 120)).toBe(12);
  });

  it('a rotated picture gets a rotated hole', () => {
    expect(matrix2d('none')).toBeNull();
    expect(matrix2d('matrix(1, 0, 0, 1, 10, 20)')).toBeNull(); // only moved
    const m = matrix2d('matrix(0, 1, -1, 0, 0, 0)')!; // 90°
    expect(m).toEqual([0, 1, -1, 0]);
    const q = transformedQuad(50, 50, 40, 20, m);
    expect(q.map(([x, y]) => [Math.round(x), Math.round(y)])).toEqual([[60, 30], [60, 70], [40, 70], [40, 30]]);
    expect(lensPath(100, 100, [{ x: 40, y: 30, w: 20, h: 40, quad: q }])).toContain('M60 30L60 70L40 70L40 30Z');
  });

  it('a CSS background portrait counts as a picture; a texture does not', () => {
    expect(isBackgroundPhoto('url("/p/cat.jpg")', 'cover')).toBeTrue();
    expect(isBackgroundPhoto('url(a.png)', 'contain')).toBeTrue();
    expect(isBackgroundPhoto('url(paper.jpg)', 'auto')).toBeFalse();
    expect(isBackgroundPhoto('linear-gradient(#fff, #eee)', 'cover')).toBeFalse();
  });

  it('the generic pass filters no picture and not the sheet itself (except the old browsers\' fallback)', () => {
    const scss = readFileSync('src/styles/_sheet-dark.scss', 'utf8');
    const main = scss.replace(/@supports not[\s\S]*?\n {2}\}\n/, '');
    expect(main).not.toMatch(/#rollcontainer\.sheet-auto-dark\s*\{[^}]*filter/);
    expect(main).not.toMatch(/sheet-auto-dark[^{]*(img|picture|photo|portrait|keep-colors)[^{]*\{[^}]*filter/);
    expect(main).toMatch(/\.sheet-night-lens\s*\{[^}]*backdrop-filter: invert\(1\)/);
    // The placeholder is marked by the component, not by its file name.
    expect(scss).not.toMatch(/src\*=/);
    expect(readFileSync('src/app/imagefield/imagefield.component.html', 'utf8')).toContain('[class.sheet-line-art]="isPlaceholder"');
  });

  for (const s of systems) {
    const rules = rulesOf(s);
    for (const dir of sheetsOf(s)) {
      it(`${s}: no stylesheet rule filters a portrait or photo`, () => {
        const css = existsSync(dir + 'sheet.css') ? readFileSync(dir + 'sheet.css', 'utf8') : '';
        for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
          const sel = m[1].trim();
          if (!/\bfilter\s*:/.test(m[2]) || /filter\s*:\s*none/.test(m[2])) continue;
          if (/sheet-line-art|placeholder|\.bi-|btn-close|icon|logo/i.test(sel)) continue;
          expect(/portrait|photo|picture|charsheet-image|\bimg\b|avatar|token/i.test(sel)).withContext(`${dir}: ${sel}`).toBeFalse();
        }
      });
      if (rules.sheetDark !== 'auto') continue;
      it(`${s}: on the generic pass, its logos and icons are marked line art`, () => {
        const html = readFileSync(dir + 'sheet.html', 'utf8');
        for (const m of html.matchAll(/<img\b[^>]*>/g)) {
          if (/src="[^"]*(\.svg|logo|icon|data:image\/svg)/i.test(m[0])) expect(m[0]).withContext(dir).toMatch(/class="[^"]*sheet-line-art/);
        }
      });
    }
  }
});
