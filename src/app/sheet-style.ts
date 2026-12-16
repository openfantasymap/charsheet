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
  let body = css.replace(/@(import|charset)[^;]*;/g, (m) => {
    hoisted.push(m);
    return '';
  });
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
