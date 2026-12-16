import { scopeCss } from './sheet-style';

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
});
