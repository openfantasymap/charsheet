/**
 * A small ICU MessageFormat subset, enough for the app's strings, with no dependencies:
 *   - arguments:  "Hello {name}"
 *   - plurals:    "{n, plural, =0 {no dossiers} one {# dossier} other {# dossiers}}"
 *   - selects:    "{role, select, master {Master} other {Player}}"
 * `#` inside a plural branch is the number, formatted for the locale. Quote a literal brace
 * with apostrophes as in ICU: "'{'". Pure: no Angular, usable from plain modules.
 */
export type Params = Record<string, unknown>;

type Node = string | { arg: string; kind?: 'plural' | 'select'; branches?: Record<string, Node[]> };

const cache = new Map<string, Node[]>();

export function formatMessage(message: string, params: Params = {}, locale = 'en'): string {
  let nodes = cache.get(message);
  if (!nodes) {
    try {
      nodes = parse(message, { i: 0 }, false);
    } catch {
      nodes = [message];
    }
    cache.set(message, nodes);
  }
  return render(nodes, params, locale, undefined);
}

function render(nodes: Node[], params: Params, locale: string, hash: number | undefined): string {
  let out = '';
  for (const n of nodes) {
    if (typeof n === 'string') {
      out += hash === undefined ? n : n.replace(/#/g, new Intl.NumberFormat(locale).format(hash));
      continue;
    }
    const v = params[n.arg];
    if (!n.kind) {
      out += v === undefined || v === null ? '' : typeof v === 'number' ? new Intl.NumberFormat(locale).format(v) : String(v);
    } else if (n.kind === 'plural') {
      const num = Number(v) || 0;
      const b = n.branches!;
      const branch = b[`=${num}`] ?? b[new Intl.PluralRules(locale).select(num)] ?? b['other'] ?? [];
      out += render(branch, params, locale, num);
    } else {
      const b = n.branches!;
      out += render(b[String(v)] ?? b['other'] ?? [], params, locale, hash);
    }
  }
  return out;
}

function parse(s: string, pos: { i: number }, inBranch: boolean): Node[] {
  const nodes: Node[] = [];
  let text = '';
  while (pos.i < s.length) {
    const c = s[pos.i];
    if (c === "'" && (s[pos.i + 1] === '{' || s[pos.i + 1] === '}' || s[pos.i + 1] === "'")) {
      // ICU quoting: '{' → {, '' → '
      const end = s.indexOf("'", pos.i + 1);
      if (s[pos.i + 1] === "'") { text += "'"; pos.i += 2; continue; }
      text += s.slice(pos.i + 1, end < 0 ? s.length : end);
      pos.i = end < 0 ? s.length : end + 1;
      continue;
    }
    if (c === '{') {
      if (text) { nodes.push(text); text = ''; }
      pos.i++;
      nodes.push(parseArg(s, pos));
      continue;
    }
    if (c === '}' && inBranch) {
      pos.i++;
      break;
    }
    text += c;
    pos.i++;
  }
  if (text) nodes.push(text);
  return nodes;
}

function parseArg(s: string, pos: { i: number }): Node {
  const close = s.indexOf('}', pos.i);
  const comma = s.indexOf(',', pos.i);
  if (comma < 0 || (close >= 0 && close < comma)) {
    const arg = s.slice(pos.i, close).trim();
    pos.i = close + 1;
    return { arg };
  }
  const arg = s.slice(pos.i, comma).trim();
  pos.i = comma + 1;
  const comma2 = s.indexOf(',', pos.i);
  const kind = s.slice(pos.i, comma2).trim() as 'plural' | 'select';
  pos.i = comma2 + 1;
  const branches: Record<string, Node[]> = {};
  for (;;) {
    while (/\s/.test(s[pos.i] || '')) pos.i++;
    if (s[pos.i] === '}') { pos.i++; break; }
    if (pos.i >= s.length) throw new Error('unterminated');
    const open = s.indexOf('{', pos.i);
    const key = s.slice(pos.i, open).trim();
    pos.i = open + 1;
    branches[key] = parse(s, pos, true);
  }
  return { arg, kind, branches };
}
