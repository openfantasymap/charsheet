/**
 * "My presets" in the shipyard (pure; specs in shipyard-presets.spec.ts). Some accounts have hulls
 * and plans of their own kept by the presets service (config `shipyardPresetsUrl`, `GET /presets`)
 * or, during the move to it, by AOTM's API (`GET /api/shipyard/presets`); for everybody else they
 * answer 404 and nothing here is shown. Every name comes from the API's answer: this file has none.
 * A chosen preset goes into the shipyard with the editor's `ship-drawing:load` message (Starships
 * contract 1.2), only when its `ready` says it can (`features: ['load']`).
 */

export interface PresetRow {
  id: string;
  name: string;
  franchise: string;
  franchiseName?: string;
  kind?: string;
  format?: string;
  kit?: string;
  length?: number;
  likeness?: string;
  notes?: string;
}

export interface PresetGroup { key: string; label: string; presets: PresetRow[] }

const ID_RE = /^[a-z0-9-]{2,48}$/;

/** Where the presets are asked, in turn: `list` and `one(id)` addresses; `bearer` adds the token. */
export interface PresetSource { list: string; one: (id: string) => string; bearer: boolean }

/**
 * The presets service (when configured), then AOTM's API: the API's endpoints stay a fallback until
 * the service is live everywhere (AOTM then drops them, and the fallback just answers 404).
 */
export function presetSources(serviceUrl: string | undefined, api: (path: string) => string): PresetSource[] {
  const out: PresetSource[] = [];
  const s = String(serviceUrl || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^/]/.test(s)) out.push({ list: `${s}/presets`, one: (id) => `${s}/presets/${encodeURIComponent(id)}`, bearer: true });
  out.push({ list: api('shipyard/presets'), one: (id) => api('shipyard/presets/' + encodeURIComponent(id)), bearer: false });
  return out;
}

/** The API's list as groups (in the order they come), dropping anything that is not a preset row. */
export function presetGroups(body: unknown): PresetGroup[] {
  const list = (body as any)?.presets;
  if (!Array.isArray(list)) return [];
  const groups: PresetGroup[] = [];
  for (const p of list) {
    if (!p || typeof p !== 'object' || !ID_RE.test(String(p.id || '')) || typeof p.name !== 'string' || !p.name.trim()) continue;
    const key = String(p.franchise || '');
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, label: String(p.franchiseName || p.franchise || '').slice(0, 80), presets: [] }));
    g.presets.push({ ...p, name: p.name.slice(0, 120) });
  }
  return groups;
}

/** The shipyard can take a preset: its `ready` says contract 1.2's `load`. */
export function canLoad(ready: any): boolean {
  return !!ready && Number(ready.minor) >= 2 && Array.isArray(ready.features) && ready.features.includes('load');
}

/** The `ship-drawing:load` message for a preset file: a hull (starships-preset/1) or a whole plan (ship-drawing/1). */
export function loadMessage(file: any, name: string): any | null {
  if (!file || typeof file !== 'object') return null;
  const n = String(name || file.name || '').slice(0, 80);
  if (file.format === 'starships-preset/1' && typeof file.kit === 'string' && file.params && typeof file.params === 'object') {
    return { type: 'ship-drawing:load', version: 1, preset: file, name: n };
  }
  if (file.format === 'ship-drawing/1' && Array.isArray(file.decks) && Array.isArray(file.parts)) {
    return { type: 'ship-drawing:load', version: 1, drawing: file, name: n };
  }
  return null;
}
