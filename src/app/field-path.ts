/**
 * Roll20 characters keep their values as `attribs: [{name, current, max}]`; a path `@name`
 * reads an attribute's current value and `@name.max` its maximum (or the `name_max` attribute).
 */
function getAttr(data: any, path: string): any {
  const [name, field = 'current'] = path.slice(1).split('.');
  const attribs: any[] = Array.isArray(data?.attribs) ? data.attribs : [];
  const a = attribs.find((x) => x?.name === name);
  if (field === 'max') {
    if (a && a.max !== undefined && a.max !== '') return a.max;
    return attribs.find((x) => x?.name === `${name}_max`)?.current;
  }
  return a ? a.current : undefined;
}

function setAttr(data: any, path: string, value: any): boolean {
  if (!data || !Array.isArray(data.attribs)) return false;
  const [name, field = 'current'] = path.slice(1).split('.');
  if (field !== 'current' && field !== 'max') return false;
  let a = data.attribs.find((x: any) => x?.name === name);
  if (!a) {
    a = { name, current: '', max: '' };
    data.attribs.push(a);
  }
  a[field] = value === null || value === undefined ? '' : String(value);
  return true;
}

/**
 * Field paths used by sheet templates, e.g. `system.attributes.insight.value` or
 * `items.heritage.name`. A step that lands on an array selects the elements whose
 * `type` equals the step (Foundry stores owned items in one `items` array):
 * one match yields the element, several yield a list (or a name→item map).
 */
export function getPath(data: any, path: string, asList = true): any {
  if (path.startsWith('@')) return getAttr(data, path);
  let ret = data;
  const steps = path.split('.');
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (ret === null || ret === undefined) return undefined;
    if (Array.isArray(ret) && /^\d+$/.test(step)) {
      ret = ret[parseInt(step, 10)];
    } else if (Array.isArray(ret)) {
      const matches = ret.filter((x: any) => x?.type === step);
      // `items.weapon.0`: the first of the weapons, also when there is only one
      if (/^\d+$/.test(steps[i + 1] ?? '')) ret = matches;
      else if (matches.length === 1) ret = matches[0];
      else ret = asList ? matches : Object.fromEntries(matches.map((x: any) => [x.name, x]));
    } else if (typeof ret === 'object') {
      ret = ret[step];
    } else {
      return undefined;
    }
  }
  return ret;
}

/**
 * Sets `value` at `path`, creating missing intermediate objects.
 * Returns false if the path is ambiguous (an array step matching zero or several items).
 */
export function setPath(data: any, path: string, value: any): boolean {
  if (path.startsWith('@')) return setAttr(data, path, value);
  const steps = path.split('.');
  let cur = data;
  for (let i = 0; i < steps.length - 1; i++) {
    const step = steps[i];
    if (Array.isArray(cur) && /^\d+$/.test(step)) {
      cur = cur[parseInt(step, 10)];
      if (cur === null || typeof cur !== 'object') return false;
    } else if (Array.isArray(cur)) {
      const matches = cur.filter((x: any) => x?.type === step);
      const nth = /^\d+$/.test(steps[i + 1]) && i + 1 < steps.length - 1 ? matches[parseInt(steps[i + 1], 10)] : undefined;
      if (nth && typeof nth === 'object') { cur = nth; i++; continue; }
      if (matches.length !== 1) return false;
      cur = matches[0];
    } else {
      if (cur[step] === null || cur[step] === undefined || typeof cur[step] !== 'object') {
        cur[step] = {};
      }
      cur = cur[step];
    }
  }
  if (Array.isArray(cur) || cur === null || typeof cur !== 'object') return false;
  cur[steps[steps.length - 1]] = value;
  return true;
}

/**
 * Evaluates a target expression: field paths and numbers joined by ` + ` or ` - `
 * (spaces required, paths may contain hyphens), e.g.
 * `system.attributes.control.value + system.disciplines.command.value`.
 */
export function evalTarget(data: any, expr: string, read?: (path: string) => any): number {
  const tokens = expr.trim().split(/\s+([+-])\s+/);
  let total = 0;
  for (let i = 0; i < tokens.length; i += 2) {
    const sign = tokens[i - 1] === '-' ? -1 : 1;
    const term = tokens[i];
    // A path is read as the sheet keeps it (`read`: through Roll20 names, derived values) or as is.
    const n = /^-?\d+(\.\d+)?$/.test(term) ? parseFloat(term) : parseFloat(read ? read(term) : getPath(data, term));
    total += sign * (isNaN(n) ? 0 : n);
  }
  return total;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** Replaces {{key}} placeholders with HTML-escaped values from `lookup`. */
export function fillTemplate(template: string, keys: string[], lookup: (key: string) => unknown): string {
  let out = template;
  for (const k of keys) {
    out = out.split('{{' + k + '}}').join(escapeHtml(lookup(k)));
  }
  return out;
}

/** Builds the full path for a widget inside a repeated group: context "talents.$" + index. */
export function contextField(context: string, field: string, index: string | number = 0): string {
  if (!context) return field;
  return context.replace('$', String(index)) + (field ? '.' + field : '');
}
