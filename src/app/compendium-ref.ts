/**
 * `compendium:` refs for a template's creation.json: a choice step whose items are one class of a
 * ruleset's entries in gm-central's compendium (the gated book, gm-central docs/ECOSYSTEM.md §7.34),
 * instead of a static list (`archives:…`). Any game's template can use it:
 *
 *     "ref": "compendium:aotm:drukmahora?class=Indomito"
 *     "ref": "compendium:gmc:vaesen?class=Archetype&q=doctor"
 *
 * Only entries the reader may read in full become items (a reader without the book gets none, and
 * the step says it has nothing to offer). An item is the entry (`name`, `summary`, `class`, `tags`)
 * with `_id` and `ref` ({ruleset, entryId, workId}): a sheet keeps the reference and the values a
 * `set` takes, never the entry's text.
 *
 * `set` in a choice step maps a sheet path to a value of the pick: a path of the item (as before),
 * or a value read out of one of its texts (`pickValue`):
 *
 *     "system.characteristics.possanza": { "path": "summary", "match": "Possanza 2d(\\d+)", "as": "number" }
 *     "origin":                          { "match": "Progenie: ([^;(]+)" }            (path defaults to summary)
 *     "system.competences":              { "match": "Competenze: ([^;]+)", "as": "list", "split": " · " }
 *
 * Plain TypeScript (no Angular): the logic tests run in Node (scripts/test-logic.sh).
 */

export const COMPENDIUM_PREFIX = 'compendium:';

export type GmcCall = (method: string, path: string, body?: unknown, query?: Record<string, string | undefined>) => Promise<any>;

export interface CompendiumRef {
  ruleset: string;
  /** What gm-central's `GET /compendium/{ruleset}` takes: class, q, kind, party. */
  query: Record<string, string>;
}

export function isCompendiumRef(ref: unknown): ref is string {
  return typeof ref === 'string' && ref.startsWith(COMPENDIUM_PREFIX);
}

/** `compendium:<ruleset>?<query>` read; null when it is not one (or names no ruleset). */
export function parseCompendiumRef(ref: string): CompendiumRef | null {
  if (!isCompendiumRef(ref)) return null;
  const rest = ref.slice(COMPENDIUM_PREFIX.length);
  const q = rest.indexOf('?');
  const ruleset = (q < 0 ? rest : rest.slice(0, q)).trim();
  if (!ruleset) return null;
  const query: Record<string, string> = {};
  if (q >= 0) new URLSearchParams(rest.slice(q + 1)).forEach((v, k) => { if (['class', 'q', 'kind', 'party'].includes(k) && v) query[k] = v; });
  return { ruleset, query };
}

/** The readable entries of an answer as choice items, in gm-central's order. */
export function compendiumItems(answer: any, ruleset: string): any[] {
  const entries = Array.isArray(answer?.entries) ? answer.entries : [];
  return entries
    .filter((e: any) => e && e.access === 'full' && e.id && e.name)
    .map((e: any) => ({
      _id: String(e.id), name: String(e.name), summary: String(e.summary || ''), class: e.class ?? null,
      tags: Array.isArray(e.tags) ? [...e.tags] : [],
      ref: { ruleset, entryId: String(e.id), workId: e.source?.workId ?? null },
    }));
}

/** A `compendium:` ref's items, asked of gm-central (at most 100: a list of one class). */
export async function loadCompendiumRef(ref: string, call: GmcCall, lang?: string): Promise<any[]> {
  const r = parseCompendiumRef(ref);
  if (!r) throw new Error(`not a compendium ref: ${ref}`);
  const answer = await call('GET', `/compendium/${encodeURIComponent(r.ruleset)}`, undefined, { ...r.query, limit: '100', lang });
  return compendiumItems(answer, r.ruleset);
}

const getPath = (o: any, p: string) => (p ? p.split('.').reduce((a: any, k) => (a == null ? undefined : a[k]), o) : o);

export interface PickSpec {
  /** The item's path the text is in (default `summary`). */
  path?: string;
  /** A regular expression: its first group (or `group`) is the value. */
  match?: string;
  group?: number;
  /** `number`, `list` (split on `split`, default ", "), `text` (default). */
  as?: 'number' | 'list' | 'text';
  split?: string;
}

/**
 * The value a `set` entry takes from a pick: a path of the item (a string), or a value read with a
 * regular expression from one of its texts; undefined when there is none (the sheet keeps its own).
 */
export function pickValue(picked: any, src: string | PickSpec): any {
  if (typeof src === 'string') return getPath(picked, src);
  if (!src || typeof src !== 'object') return undefined;
  const raw = getPath(picked, src.path ?? 'summary');
  if (raw === undefined || raw === null) return undefined;
  let v: any = raw;
  if (src.match) {
    const m = String(raw).match(new RegExp(src.match));
    if (!m) return undefined;
    v = m[src.group ?? 1] ?? m[0];
  }
  if (typeof v === 'string') v = v.trim();
  if (src.as === 'number') {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  if (src.as === 'list') return String(v).split(src.split ?? ', ').map((x) => x.trim()).filter(Boolean);
  return v;
}
