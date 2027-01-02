/**
 * Mothership 1e characters from two places, as AOTM's `mothership1e` sheet (its slots in
 * templates/mothership1e/rules.json read Foundry's MoSh paths: `system.other.stress.value`,
 * `system.health.value`, `system.hits.value`, `system.credits.value`, `system.xp.value`):
 *
 * (a) **Mothership Companion** (https://mothershipcompanion.com, a character app for the game).
 *     No public description of its files exists, and no real export was at hand: this reader
 *     takes the flat, camelCase shape of AOTM's own older Mothership JSON (whose field names look
 *     like the app's: `characterClass`, `minStress`, `maxWounds`, `thumbnailPath`, `trinket`,
 *     `patch`…), and is tolerant of its likely variants:
 *
 *         { name, pronouns?, characterClass | class | className (a word or {name}),
 *           strength, speed, intellect, combat, sanity, fear, body   (at the top, or under
 *             `stats` / `attributes` / `saves`; each a number, a numeric string or {value}),
 *           stress, minStress?, resolve?, health, maxHealth?  (or health: {value|current, max}),
 *           wounds, maxWounds?, credits, xp | experience?, level?,
 *           skills: ["linguistics", …] or [{name | id, rank | tier | level?, bonus?}],
 *           equipment | items: [{name, description?, quantity?, cost?, baseType?}],
 *           weapons: [{name | weaponType, damage: [{damageType: "xd10", amount}] | damageString,
 *                      weaponRange?, critical?, special?, cost?, baseType?}],
 *           armor: [{name | armorType, armorPoints?, armorSpeed?, oxygenSupply?, equipped?, broken?}],
 *           conditions, woundEffects: ["name", …] or [{name, severity?}],
 *           contractors?: [{name}], trinket?, patch?, notes? }
 *
 *     also wrapped: `{character: {…}}`, `{characters: [{…}, …]}` or a bare array of characters.
 *     What the app fills from the rulebook is left out: the description and special words of a
 *     catalogue item (one with a `baseType`), the class's trauma response. So are its own
 *     bookkeeping (`highScore`, `bonusStat`, `creationComplete`, `skillTraining…`), a portrait
 *     path inside the app (`thumbnailPath`), ids and any owner. Every field this reader does not
 *     know is listed back to the player, never imported.
 *
 * (b) **Foundry VTT, the MoSh system** (system id `mosh`, MIT licence:
 *     https://github.com/Futil/foundry-mothership, template.json at e70d25b, v0.6.1): a character
 *     actor from "Export Data". The sheet already reads its paths, so the actor is kept as it is
 *     and named as a `mothership1e` character; its `system` keys and item types that the system's
 *     template doesn't have are listed back (kept, not shown).
 *
 * A Companion character becomes a MoSh character actor (`_stats.systemId: "mosh"`, items of type
 * skill, item, weapon, armor, condition), so both land on the same paths. Only the shape of the
 * template is followed; nothing of its code or data is used. Creatures and ships (MoSh's other
 * actor types) are not read here: they import as they did before.
 *
 * Plain TypeScript (no Angular, no strings: importer-strings.ts), so the logic tests run in Node.
 * Loaded on demand by the import page (a chunk of its own).
 */

export interface MothershipImport {
  /** The AOTM sheet: a MoSh character actor, `game: mothership1e`. */
  sheet: any;
  from: 'companion' | 'foundry';
  /** Fields of the file this reader doesn't know: not imported (Companion) or kept but not shown (Foundry). */
  unknown: string[];
  /** Known fields deliberately left out (the rulebook's words, the app's own bookkeeping). */
  dropped: string[];
  /** Skills came without their rank (Trained, Expert, Master): set it on the sheet. */
  noRanks: boolean;
}

export type MothershipRead = { ok: true; imports: MothershipImport[] } | { ok: false; why: 'empty' } | null;

const GAME = 'mothership1e';
const STATS = ['strength', 'speed', 'intellect', 'combat'];
const SAVES = ['sanity', 'fear', 'body'];
const RANKS: Record<string, [string, number]> = { trained: ['Trained', 10], expert: ['Expert', 15], master: ['Master', 20] };

/** The Companion fields read here (the rest is reported). */
const COMPANION_READ = new Set([
  'name', 'pronouns', 'characterClass', 'class', 'className', ...STATS, ...SAVES, 'stats', 'attributes', 'saves',
  'stress', 'minStress', 'resolve', 'health', 'maxHealth', 'wounds', 'maxWounds', 'credits', 'xp', 'experience', 'level',
  'skills', 'equipment', 'items', 'weapons', 'armor', 'conditions', 'woundEffects', 'contractors', 'trinket', 'patch', 'notes',
  'avatar', 'image', 'portrait', 'img',
]);
/** Known and left out on purpose. */
const COMPANION_DROP = new Set([
  'thumbnailPath', 'traumaResponse', 'highScore', 'bonusStat', 'creationComplete', 'skillTrainingYearsRemaining',
  'skillTrainingMonthsRemaining', 'id', '_id', 'owner', 'aotm', 'game', 'type', 'version', 'createdAt', 'updatedAt',
]);

/** MoSh's character `system` keys (template.json: the `base` template and `character`). */
const MOSH_SYSTEM = new Set(['health', 'hits', 'netHP', 'bleeding', 'biography', 'notes', 'weight', 'class', 'rank', 'pronouns',
  'credits', 'stressdesc', 'xp', 'attributes', 'stats', 'other']);
const MOSH_ITEMS = new Set(['item', 'skill', 'weapon', 'armor', 'ability', 'module', 'condition', 'crew', 'repair', 'class']);
const FOUNDRY_TOP = new Set(['name', 'type', 'img', 'system', 'items', 'effects', 'folder', 'sort', 'ownership', 'flags',
  'prototypeToken', '_stats', '_id', 'game', 'aotm', '_source']);

const obj = (v: any): boolean => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: any): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const clip = (s: string, n = 400) => (s.length > n ? s.slice(0, n) : s);
/** A number from a number, a numeric string or {value | current | score}; else undefined. */
function num(v: any): number | undefined {
  if (obj(v)) return num(v.value ?? v.current ?? v.score);
  const n = Number(typeof v === 'string' ? v.trim() : v);
  return v !== '' && v !== null && v !== undefined && typeof v !== 'boolean' && Number.isFinite(n) ? n : undefined;
}
const int = (v: any, dflt = 0, min = 0, max = 999999) => {
  const n = num(v);
  return n === undefined ? dflt : Math.max(min, Math.min(max, Math.trunc(n)));
};
/** "zeroG", "heavy_machinery", "android" → "Zero G", "Heavy Machinery", "Android" (words the player typed are kept). */
export function humanise(s: string): string {
  const t = str(s);
  if (!t || /\s/.test(t) || /^[A-Z]/.test(t)) return t;
  return t.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
const list = (v: any): any[] => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined && x !== '') : []);
const label = (x: any, ...keys: string[]): string => {
  if (typeof x === 'string') return humanise(x);
  if (!obj(x)) return '';
  for (const k of keys) { const s = str(x[k]); if (s) return k === 'name' ? s : humanise(s); }
  return '';
};

/** A stat or save: at the top, or under stats / attributes / saves. */
const statOf = (c: any, k: string) => c[k] ?? c.stats?.[k] ?? c.attributes?.[k] ?? c.saves?.[k];

/** Whether an object is a Companion-shaped Mothership character (not Foundry, Roll20 or an AOTM sheet of another game). */
export function isCompanionCharacter(c: any): boolean {
  if (!obj(c) || c._stats || Array.isArray(c.attribs) || obj(c.system)) return false;
  if (c.game && c.game !== GAME) return false;
  const found = [...STATS, ...SAVES].filter((k) => num(statOf(c, k)) !== undefined).length;
  const moshWords = ['characterClass', 'stress', 'minStress', 'maxWounds', 'wounds', 'trinket', 'patch'].some((k) => k in c);
  return found >= 5 && (moshWords || SAVES.every((k) => num(statOf(c, k)) !== undefined));
}

/** The characters in a Companion file: itself, `character`, `characters[]` or a bare array. */
function companionCharacters(d: any): any[] {
  if (Array.isArray(d)) return d.filter(isCompanionCharacter);
  if (!obj(d)) return [];
  if (Array.isArray(d.characters)) return d.characters.filter(isCompanionCharacter);
  if (obj(d.character) && isCompanionCharacter(d.character)) return [d.character];
  return isCompanionCharacter(d) ? [d] : [];
}

/** Whether a parsed file is a MoSh character actor from Foundry VTT. */
export function isMoshFoundry(d: any): boolean {
  return obj(d) && d._stats?.systemId === 'mosh' && d.type === 'character' && obj(d.system);
}

const item = (name: string, type: string, system: any) => ({ name: clip(name, 120), type, img: '', system: { description: '', ...system } });

/** A Companion weapon's damage: "3d10" from [{damageType: "xd10", amount: 3}], else its damage words without "DMG". */
function damageOf(w: any): string {
  const parts = list(w.damage).filter(obj).map((p: any) => {
    const m = /^x?d(\d+)$/i.exec(str(p.damageType));
    return m ? `${int(p.amount, 1, 0, 99)}d${m[1]}` : '';
  }).filter(Boolean);
  if (parts.length) return parts.join('+');
  return clip(str(w.damageString || w.damage).replace(/\bDMG\b/gi, '').replace(/\s+/g, ' ').trim(), 40);
}

/** A Companion character as a MoSh character actor. */
export function fromCompanion(c: any): MothershipImport {
  const unknown = Object.keys(c).filter((k) => !COMPANION_READ.has(k) && !COMPANION_DROP.has(k)).sort();
  const dropped = Object.keys(c).filter((k) => COMPANION_DROP.has(k) && !['id', '_id', 'owner', 'aotm', 'game', 'type'].includes(k)
    && c[k] !== '' && c[k] !== null && c[k] !== undefined).sort();
  const items: any[] = [];
  let noRanks = false;
  for (const s of list(c.skills)) {
    const name = label(s, 'name', 'id', 'skill');
    if (!name) continue;
    const r = obj(s) ? RANKS[str(s.rank ?? s.tier ?? s.level).toLowerCase()] : undefined;
    if (!r) noRanks = true;
    const bonus = obj(s) ? num(s.bonus) : undefined;
    items.push(item(name, 'skill', { rank: r ? r[0] : '', bonus: bonus ?? (r ? r[1] : 0), prerequisite_ids: [] }));
  }
  let bookText = false;
  for (const e of [...list(c.equipment), ...list(c.items)]) {
    const name = label(e, 'name', 'baseType');
    if (!name) continue;
    const fromBook = obj(e) && !!str(e.baseType);
    if (fromBook && str(e.description)) bookText = true;
    items.push(item(name, 'item', {
      description: fromBook ? '' : clip(str(obj(e) ? e.description : '')),
      quantity: obj(e) ? int(e.quantity, 1) : 1, cost: obj(e) ? int(e.cost) : 0, weight: 0,
    }));
  }
  for (const w of list(c.weapons)) {
    const name = label(w, 'name', 'weaponType', 'baseType');
    if (!name) continue;
    const fromBook = obj(w) && !!str(w.baseType);
    if (fromBook && str(w.special)) bookText = true;
    items.push(item(name, 'weapon', obj(w) ? {
      description: fromBook ? '' : clip(str(w.special)), damage: damageOf(w), wound: clip(str(w.critical), 60), cost: int(w.cost),
      ranges: { short: 0, medium: 0, long: 0, value: humanise(str(w.weaponRange || w.range)) },
    } : { damage: '' }));
  }
  let armorValue = 0;
  for (const a of list(c.armor)) {
    const name = label(a, 'name', 'armorType', 'baseType');
    if (!name) continue;
    const ap = obj(a) ? int(a.armorPoints ?? a.ap) : 0;
    if (obj(a) && a.equipped !== false && !a.broken) armorValue = Math.max(armorValue, ap);
    items.push(item(name, 'armor', obj(a) ? {
      description: str(a.baseType || a.armorType) ? '' : clip(str(a.notes)), armorPoints: ap, damageReduction: int(a.damageReduction),
      speed: humanise(str(a.armorSpeed || a.speed)), oxygenMax: int(a.oxygenSupply ?? a.oxygenMax), oxygenCurrent: int(a.oxygenSupply ?? a.oxygenCurrent), cost: int(a.cost),
    } : { armorPoints: 0 }));
  }
  for (const k of [...list(c.conditions), ...list(c.woundEffects)]) {
    const name = label(k, 'name', 'id', 'condition');
    if (name) items.push(item(name, 'condition', { severity: obj(k) ? int(k.severity, 1) : 1, treatment: { value: 0, html: '' } }));
  }
  if (bookText) dropped.push('description');

  const stats: any = {};
  for (const k of [...STATS, ...SAVES]) stats[k] = { value: int(statOf(c, k), 0, 0, 99), mod: 0, min: 0, max: 99 };
  stats.armor = { value: armorValue, mod: 0, min: 0, max: 99, damageReduction: 0, cover: 'none' };
  const health = obj(c.health) ? c.health : { value: c.health, max: c.maxHealth };
  const hp = int(health.value ?? health.current, 0);
  const contractors = list(c.contractors).map((x: any) => label(x, 'name')).filter(Boolean);
  const bio = [str(c.trinket) && `Trinket: ${clip(str(c.trinket), 200)}`, str(c.patch) && `Patch: ${clip(str(c.patch), 200)}`].filter(Boolean).join('\n');
  const notes = [clip(str(c.notes), 4000), contractors.length ? `Contractors: ${contractors.join(', ')}` : ''].filter(Boolean).join('\n\n');
  const pic = str(c.avatar || c.image || c.portrait || c.img);
  const cls = c.characterClass ?? c.class ?? c.className;
  const sheet = {
    name: clip(str(c.name), 120) || 'Unnamed',
    game: GAME,
    type: 'character',
    img: /^(https:\/\/|data:image\/)/.test(pic) ? pic : '',
    system: {
      class: { value: humanise(label(cls, 'name', 'id')) },
      pronouns: { value: clip(str(c.pronouns), 40) },
      rank: { value: '' },
      credits: { value: String(int(c.credits)) },
      xp: { value: int(c.xp ?? c.experience), html: 0, selectedSkill: '' },
      attributes: { level: { value: int(c.level) } },
      stats,
      other: {
        stress: { value: int(c.stress, 2, 0, 20), min: int(c.minStress, 2, 0, 20), max: 20 },
        resolve: { value: int(c.resolve, 0, 0, 15), min: 0, max: 15 },
        stressdesc: { value: '' },
      },
      health: { value: hp, min: 0, max: int(health.max, hp) },
      hits: { value: int(c.wounds), min: 0, max: int(c.maxWounds, 2) },
      biography: bio,
      notes,
    },
    items,
    _stats: { systemId: 'mosh' },
    _source: { app: 'mothershipcompanion.com', file: 'json', ...(str(c.id) ? { id: clip(str(c.id), 64) } : {}) },
  };
  // a picture that isn't a web address (a path inside the app) can't be shown here
  if (pic && !sheet.img) dropped.push(['avatar', 'image', 'portrait', 'img'].find((k) => str(c[k])) || 'img');
  return { sheet, from: 'companion', unknown, dropped: [...new Set(dropped)].sort(), noRanks };
}

/** A MoSh character actor from Foundry, named as AOTM's mothership1e: kept as it is. */
export function fromMoshFoundry(d: any): MothershipImport {
  const sheet = JSON.parse(JSON.stringify(d));
  delete sheet.aotm;
  sheet.game = GAME;
  const unknown = [
    ...Object.keys(d).filter((k) => !FOUNDRY_TOP.has(k)),
    ...Object.keys(d.system || {}).filter((k) => !MOSH_SYSTEM.has(k)).map((k) => 'system.' + k),
    ...[...new Set(list(d.items).filter(obj).map((i: any) => str(i.type)).filter((t) => t && !MOSH_ITEMS.has(t)))].map((t) => `items (${t})`),
  ].sort();
  return { sheet, from: 'foundry', unknown, dropped: [], noRanks: false };
}

/**
 * What a parsed file is, as a Mothership character: its characters as AOTM sheets, a Companion
 * file with no character in it, or null when it isn't a Mothership file (the other readers try it).
 */
export function readMothership(d: any): MothershipRead {
  if (isMoshFoundry(d)) return { ok: true, imports: [fromMoshFoundry(d)] };
  const chars = companionCharacters(d);
  if (chars.length) return { ok: true, imports: chars.map(fromCompanion) };
  // a wrapper of characters with none AOTM can read in it
  if (obj(d) && Array.isArray(d.characters)) return { ok: false, why: 'empty' };
  return null;
}
