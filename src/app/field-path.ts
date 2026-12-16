/**
 * Field paths used by sheet templates, e.g. `system.attributes.insight.value` or
 * `items.heritage.name`. A step that lands on an array selects the elements whose
 * `type` equals the step (Foundry stores owned items in one `items` array):
 * one match yields the element, several yield a list (or a name→item map).
 */
export function getPath(data: any, path: string, asList = true): any {
  let ret = data;
  for (const step of path.split('.')) {
    if (ret === null || ret === undefined) return undefined;
    if (Array.isArray(ret) && /^\d+$/.test(step)) {
      ret = ret[parseInt(step, 10)];
    } else if (Array.isArray(ret)) {
      const matches = ret.filter((x: any) => x?.type === step);
      if (matches.length === 1) ret = matches[0];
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
  const steps = path.split('.');
  let cur = data;
  for (let i = 0; i < steps.length - 1; i++) {
    const step = steps[i];
    if (Array.isArray(cur) && /^\d+$/.test(step)) {
      cur = cur[parseInt(step, 10)];
      if (cur === null || typeof cur !== 'object') return false;
    } else if (Array.isArray(cur)) {
      const matches = cur.filter((x: any) => x?.type === step);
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
export function evalTarget(data: any, expr: string): number {
  const tokens = expr.trim().split(/\s+([+-])\s+/);
  let total = 0;
  for (let i = 0; i < tokens.length; i += 2) {
    const sign = tokens[i - 1] === '-' ? -1 : 1;
    const term = tokens[i];
    const n = /^-?\d+(\.\d+)?$/.test(term) ? parseFloat(term) : parseFloat(getPath(data, term));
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
