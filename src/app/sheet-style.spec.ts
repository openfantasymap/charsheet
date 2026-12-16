import { isAppShell, scopeCss } from './sheet-style';

describe('scopeCss', () => {
  const css = `@import url(x.css);
@font-face { font-family: A; src: url(a.woff); }
.title { color: red; }
@keyframes spin { from { transform: rotate(0) } to { transform: rotate(360deg) } }
@media (max-width: 600px) { .title { color: blue; } }`;

  it('wraps rules in @scope and hoists global at-rules', () => {
    if (!('CSSScopeRule' in window)) {
      expect(scopeCss(css, '#root')).toBe(css);
      return;
    }
    const out = scopeCss(css, '#root');
    const scopeAt = out.indexOf('@scope (#root)');
    expect(scopeAt).toBeGreaterThan(0);
    for (const hoisted of ['@import url(x.css);', '@font-face', '@keyframes spin']) {
      expect(out.indexOf(hoisted)).toBeLessThan(scopeAt);
    }
    const scoped = out.slice(scopeAt);
    expect(scoped).toContain('.title { color: red; }');
    expect(scoped).toContain('@media (max-width: 600px)');
    expect(scoped).not.toContain('@keyframes');
    expect(out.match(/\{/g)!.length).toBe(out.match(/\}/g)!.length);
  });

  it('keeps a Google Fonts @import whole, though its URL has semicolons', () => {
    if (!('CSSScopeRule' in window)) return;
    const gf = "@import url('https://fonts.googleapis.com/css2?family=Zilla+Slab:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400;1,500;1,600;1,700&display=swap');";
    const src = `@import url("https://fonts.cdnfonts.com/css/kirsty-2");\n${gf}\n\n.selected .class h1 { background-color: darkred; }\n.class { padding: 15px; }`;
    const out = scopeCss(src, 'app-char-creation');
    const scopeAt = out.indexOf('@scope (app-char-creation)');
    expect(out.indexOf(gf)).toBeGreaterThanOrEqual(0);
    expect(out.indexOf(gf)).toBeLessThan(scopeAt);
    const scoped = out.slice(scopeAt);
    expect(scoped).not.toContain('0,400');
    expect(scoped).toContain('.selected .class h1 { background-color: darkred; }');
    expect(scoped).toContain('.class { padding: 15px; }');
  });
});

describe('isAppShell', () => {
  it('spots the SPA fallback page, not a sheet', () => {
    expect(isAppShell('<!doctype html><html lang="en"><head><base href="/"></head><body><app-root></app-root></body></html>')).toBe(true);
    expect(isAppShell('<div class="sheet"><charsheet-field field="name"></charsheet-field></div>')).toBe(false);
    expect(isAppShell('.title { color: red; }')).toBe(false);
  });
});
