/**
 * Roll20 characters, as the VTT Enhancement Suite (justas-d/roll20-enhancement-suite, its
 * CharacterIO module) exports them. Only the documented shapes of its files are read here.
 *
 * - schema_version 1 and 2 (and older files without a version): the character itself at the top,
 *   `{schema_version?, name, avatar, bio, attribs: [{name, current, max, id?}], abilities?: […]}`.
 * - schema_version 3: a wrapper, `{schema_version: 3, type: "character", character: {oldId, name,
 *   avatar, bio, gmnotes, defaulttoken, tags, controlledby, inplayerjournals, attribs, abilities}}`;
 *   the same version also exports handouts (`type: "handout"`), which are not characters.
 * - its other files (`vttes_character_ability_bundle`, `vttes_component_bundle`) hold parts of a
 *   character, not one.
 *
 * Every version lands the same way: the Roll20 character object as it is (its `attribs` are what
 * the sheets read with `@name` paths, field-path.ts), and the game the player picks on the page.
 */

export type Roll20Read =
  | { ok: true; version: number | null; character: any }
  | { ok: false; why: 'version' | 'handout' | 'bundle' | 'type' | 'shape'; version?: string; type?: string };

const obj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);

/** A Roll20 character object: a name and a list of attributes. */
const isCharacter = (c: unknown): boolean => obj(c) && typeof c['name'] === 'string' && Array.isArray(c['attribs']);

/** Short words of a value from the file (shown in a message), never more than 40 characters. */
const shown = (x: unknown): string => String(x ?? '').replace(/[\u0000-\u001f\u007f<>]+/g, ' ').trim().slice(0, 40);

const BUNDLES = new Set(['vttes_character_ability_bundle', 'vttes_component_bundle']);

/**
 * What a file is, as a Roll20 export: a character (and its schema version), the reason it is a
 * Roll20 file AOTM can't import, or null when it isn't one at all (a Foundry actor names its
 * system, an AOTM sheet its game: those are not read here).
 */
export function readRoll20(d: unknown): Roll20Read | null {
  if (!obj(d) || d['game'] || d['_stats']?.systemId) return null;
  const v = d['schema_version'];
  if (v === undefined || v === null) {
    // the oldest files: no version, the character at the top
    return isCharacter(d) ? { ok: true, version: null, character: d } : null;
  }
  const type = typeof d['type'] === 'string' ? d['type'] : '';
  if (BUNDLES.has(type)) return { ok: false, why: 'bundle', type };
  const n = Number(v);
  if (n === 1 || n === 2) {
    if (isCharacter(d)) return { ok: true, version: n, character: d };
    // a wrapped character under an old version is not VTTES's shape: not read here
    return obj(d['character']) || type ? null : { ok: false, why: 'shape', version: String(n) };
  }
  if (n === 3) {
    if (type === 'handout') return { ok: false, why: 'handout' };
    if (type !== 'character') return { ok: false, why: 'type', type: shown(type) || '—' };
    const c = d['character'];
    return isCharacter(c) ? { ok: true, version: 3, character: { ...c } } : { ok: false, why: 'shape', version: '3' };
  }
  // a version this reader doesn't know (a newer extension); something with a version and no Roll20 shape is not Roll20's
  if (isCharacter(d) || isCharacter(d['character']) || type === 'character' || type === 'handout') return { ok: false, why: 'version', version: shown(v) || '?' };
  return null;
}
