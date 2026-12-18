// Dark sheets: the choice, each system's mode, and what every system's files promise.
// Pure logic and file checks (scripts/test-logic.sh, in Node).
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { sheetDarkClass, sheetDarkMode, sheetIsDark } from './sheet-theme';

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
