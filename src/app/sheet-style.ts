/**
 * Scopes a game sheet's stylesheet to its container with CSS @scope, so sheet rules
 * (e.g. `.title`, `button`) can't restyle the app shell. Rules that can't live inside
 * @scope (@import, @charset, @font-face, @keyframes) are hoisted to the top level.
 * Browsers without @scope support get the stylesheet unscoped (previous behaviour).
 */
export function scopeCss(css: string, scopeSelector: string): string {
  if (typeof window === 'undefined' || !('CSSScopeRule' in window)) {
    return css;
  }
  const hoisted: string[] = [];
  let body = extractStatements(css, /@(import|charset)\b/g, hoisted);
  body = extractBlocks(body, /@(font-face|keyframes|-webkit-keyframes)\b/g, hoisted);
  return hoisted.join('\n') + `\n@scope (${scopeSelector}) {\n${body}\n}\n`;
}

/** Removes at-rule blocks matching `re` (with balanced braces) from css into `out`. */
function extractBlocks(css: string, re: RegExp, out: string[]): string {
  let result = '';
  let last = 0;
  let m: RegExpExecArray | null;
  re.lastIndex = 0;
  while ((m = re.exec(css))) {
    const open = css.indexOf('{', m.index);
    if (open < 0) break;
    let depth = 0;
    let end = open;
    for (; end < css.length; end++) {
      if (css[end] === '{') depth++;
      else if (css[end] === '}' && --depth === 0) break;
    }
    result += css.slice(last, m.index);
    out.push(css.slice(m.index, end + 1));
    last = end + 1;
    re.lastIndex = last;
  }
  return result + css.slice(last);
}

/**
 * Removes at-rule statements (`@import ...;`) matching `re` from css into `out`. The statement
 * ends at the first `;` outside quotes and parentheses: Google Fonts URLs carry `;` inside them
 * (`...wght@0,300;0,400...`), and cutting there broke the rest of the stylesheet.
 */
function extractStatements(css: string, re: RegExp, out: string[]): string {
  let result = '';
  let last = 0;
  let m: RegExpExecArray | null;
  re.lastIndex = 0;
  while ((m = re.exec(css))) {
    let quote = '';
    let depth = 0;
    let end = m.index;
    for (; end < css.length; end++) {
      const ch = css[end];
      if (quote) {
        if (ch === '\\') end++;
        else if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ';' && depth === 0) break;
    }
    result += css.slice(last, m.index);
    out.push(css.slice(m.index, end + 1));
    last = end + 1;
    re.lastIndex = last;
  }
  return result + css.slice(last);
}

/**
 * Whether a fetched "sheet" is in fact the app's own index.html: the SPA fallback answers a
 * missing file with it (status 200), so a missing sheet would render the app inside itself.
 */
export function isAppShell(text: string): boolean {
  return /<app-root[\s>]/i.test(text) || (/<html[\s>]/i.test(text) && /<base href=/i.test(text));
}
