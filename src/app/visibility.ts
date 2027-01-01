/**
 * Private parts of a sheet: fields only some readers see. A system's rules.json names them
 * (`private`): `owner` for what only the character's player and the game master see (a Vaesen
 * character's dark secret, trauma, relationships), `gm` for what only the game master sees (the
 * Society's threats). The sheet's widgets carry the same word (`visibility="owner"` on a field, a
 * toggle, a table or the section around them), so the reader is told why a part is empty.
 *
 * **The API keeps them** (aotm `core/visibility.py`): a sheet read by someone who may not see a part
 * comes without it, and says which paths it left out (`_hidden`); a table whose master shares the
 * private parts with everyone seated (a house rule, `house_rules.private_fields: "table"`) sends
 * them with `_shared`. So the live table, the master's view, print, shared pages, exports and the
 * Roll20 and Foundry bridges (which read sheets through the API) never have what the reader may
 * not see. The page only says so: nothing here is the protection.
 *
 * Plain TypeScript (no Angular), so the logic tests run in Node.
 */
import { getPath } from './field-path';

export type Visibility = 'owner' | 'gm';
export interface PrivateFields { owner: string[]; gm: string[] }

const PATH_RE = /^[A-Za-z0-9_@-]+(\.[A-Za-z0-9_@-]+){0,12}$/;
/** What the API adds to a sheet it cut (and the page never saves back). */
export const VIEW_KEYS = ['_hidden', '_shared'] as const;

const paths = (v: unknown): string[] => (Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string' && PATH_RE.test(p)) : []);

/**
 * A kind of sheet's private fields (rules.json `private`: `{owner, gm}` for every kind of sheet of the
 * game, or the same per kind, `{character: {owner}, society: {gm}}`).
 */
export function privateFields(rules: any, kind = 'character'): PrivateFields {
  const raw = rules?.private;
  const p = raw && ('owner' in raw || 'gm' in raw) ? raw : raw?.[kind];
  return { owner: paths(p?.owner), gm: paths(p?.gm) };
}

/** Every kind's private fields of a system (rules.json `private`), by kind ('*' when one set is for all). */
function allKinds(rules: any): Record<string, PrivateFields> {
  const raw = rules?.private;
  if (!raw || typeof raw !== 'object') return {};
  if ('owner' in raw || 'gm' in raw) return { '*': privateFields(rules) };
  return Object.fromEntries(Object.keys(raw).filter((k) => k !== 'labels').map((k) => [k, privateFields(rules, k)]));
}

/** Whether a system has private fields at all (the party's house rule is offered only then). */
export function hasPrivate(rules: any): boolean {
  return Object.values(allKinds(rules)).some((p) => p.owner.length + p.gm.length > 0);
}

/** `a` is `b` or inside it (`system.relationships.0.who` is inside `system.relationships`). */
export const within = (a: string, b: string): boolean => a === b || a.startsWith(b + '.');

/** The paths the API left out of this sheet for its reader. */
export function hiddenPaths(sheet: any): string[] {
  return paths(sheet?._hidden);
}

/** Whether what is at `path` was left out for this reader (the path, inside it, or around it). */
export function isHidden(sheet: any, path: string): boolean {
  if (!path) return false;
  return hiddenPaths(sheet).some((h) => within(path, h) || within(h, path));
}

/** The private parts are shown to this reader only because the table's house rule shares them. */
export function sharedByTable(sheet: any): boolean {
  return sheet?._shared === true;
}

/** The sheet as it is saved: without the API's words about what it left out. */
export function withoutView<T>(sheet: T): T {
  if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) return sheet;
  if (!VIEW_KEYS.some((k) => k in (sheet as any))) return sheet;
  const out: any = { ...sheet };
  for (const k of VIEW_KEYS) delete out[k];
  return out;
}

/**
 * The sheet without the given paths (a copy), and `_hidden` listing the ones it had: what the API
 * does for a reader; used here only for the tests and for a page that hands a sheet on.
 */
export function redact(sheet: any, drop: string[]): any {
  if (!sheet || typeof sheet !== 'object') return sheet;
  const out = structuredClone(sheet);
  const gone: string[] = [];
  for (const p of paths(drop)) {
    const steps = p.split('.');
    let cur: any = out;
    for (let i = 0; i < steps.length - 1 && cur && typeof cur === 'object'; i++) cur = cur[steps[i]];
    const last = steps[steps.length - 1];
    if (cur && typeof cur === 'object' && !Array.isArray(cur) && last in cur) { delete cur[last]; gone.push(p); }
    else if (getPath(sheet, p) === undefined) gone.push(p);
  }
  out._hidden = [...new Set([...hiddenPaths(sheet), ...gone])];
  return out;
}

/** The slots (live-table fields) that point inside a private field: none may (the log is for the whole table). */
export function privateSlots(rules: any): string[] {
  const kinds = allKinds(rules);
  const of = (kind: string) => { const p = kinds[kind] || kinds['*']; return p ? [...p.owner, ...p.gm] : []; };
  const out: string[] = [];
  const slotsOf = (list: any) => (Array.isArray(list) ? list : []);
  const check = (slots: any[], priv: string[]) => {
    for (const s of slots) {
      for (const at of [s?.at, s?.maxAt, s?.plus]) {
        for (const v of Object.values(at || {})) {
          const p = typeof v === 'string' ? v : typeof (v as any)?.array === 'string' ? (v as any).array : '';
          if (p && priv.some((x) => within(p, x) || within(x, p))) out.push(String(s.id));
        }
      }
    }
  };
  check(slotsOf(rules?.slots), of('character'));
  for (const [kind, k] of Object.entries<any>(rules?.teams && typeof rules.teams === 'object' ? rules.teams : {})) check(slotsOf(k?.slots), of(kind));
  return [...new Set(out)];
}

/**
 * What a part of the page marked `visibility` shows this reader: `hidden` (left out: a note says
 * who sees it), `open` (this reader is one who sees it: a small badge says it is private), `shared`
 * (shown because the table shares it).
 */
export function partState(sheet: any, fields: string[], level: Visibility = 'owner'): 'hidden' | 'open' | 'shared' {
  if (fields.some((f) => isHidden(sheet, f))) return 'hidden';
  // the table's house rule shares the player's private parts, never the game master's own
  return level === 'owner' && sharedByTable(sheet) ? 'shared' : 'open';
}
