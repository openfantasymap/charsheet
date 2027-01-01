/**
 * D&D Beyond characters in AOTM, through the Beyond20 browser extension (kakaroto/Beyond20,
 * GPL-3.0: nothing of its code is here, only its documented DOM events, docs/api.md "The DOM API").
 *
 * A site the player adds to Beyond20's custom domains gets, in its page, `Beyond20_Loaded`,
 * `Beyond20_RenderedRoll(request)`, `Beyond20_UpdateHP(request, name, hp, max, temp)` and
 * `Beyond20_UpdateConditions(request, name, conditions, exhaustion)` (Beyond20's
 * src/common/utils.js forwardMessageToDOM). Each carries the D&D Beyond character as Beyond20
 * reads it from the sheet (src/dndbeyond/base/character.js getDict): a name, an id, numbers.
 *
 * Here, as pure logic: what AOTM keeps of that character (numbers and names only: never a
 * feature's, a spell's or an item's text, never the avatar picture, only its address), how it is
 * written on an AOTM dnd5e sheet (the Foundry-style paths the dnd5e template and its slots read),
 * which of the sheet's fields it then owns, and a rendered roll in the shape of the live table's
 * `roll.result` (Tabula: declared dice, a check, a total, an outcome, words for the damage).
 */

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];

/** The conditions of the fifth edition rules, as the dnd5e sheet keeps them (`system.conditions.<id>`). */
export const CONDITIONS_5E = [
  'blinded', 'charmed', 'deafened', 'frightened', 'grappled', 'incapacitated', 'invisible',
  'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious',
];

/** What AOTM keeps of a D&D Beyond character: numbers and names. */
export interface DdbSnapshot {
  /** D&D Beyond's character id (the number in its address). */
  id: string;
  /** Its sheet on D&D Beyond: https://www.dndbeyond.com/characters/<id>. */
  url: string;
  name: string;
  /** An https address of the portrait: shown as a link, never loaded. */
  avatar?: string;
  race?: string;
  level?: number;
  classes: Record<string, number>;
  ac?: number;
  proficiency?: number;
  speed?: number;
  hp?: number;
  maxHp?: number;
  tempHp?: number;
  exhaustion: number;
  /** Condition names as D&D Beyond says them ("Poisoned"). */
  conditions: string[];
  abilities: Partial<Record<Ability, { score: number; mod: number }>>;
  /** Per spellcasting class: the spell save DC, the spell attack bonus, the spellcasting modifier. */
  spells: Record<string, { dc?: number; attack?: number; mod?: number }>;
  /** The rules the character uses on D&D Beyond (2014 or 2024). */
  edition?: number;
}

/** The `ddb` block of an AOTM character linked to D&D Beyond. */
export interface DdbLink extends Partial<Omit<DdbSnapshot, 'id' | 'url'>> {
  source: 'ddb';
  id: string;
  url: string;
  /** false: the player stopped syncing (nothing from D&D Beyond is taken, no roll is sent). */
  sync: boolean;
  /** When a change from D&D Beyond was last written on the sheet. */
  syncedAt?: string;
}

/** Whether this server offers D&D Beyond characters (env.json `beyond20`: "off" turns them off). */
export function ddbOn(config: any): boolean {
  return String(config?.beyond20 ?? 'on').toLowerCase() !== 'off';
}

// ------------------------------------------------------------------------------- small readers

/** A short plain text: no markup, no control characters, one line, at most `max` characters. */
export function clean(x: unknown, max = 80): string {
  if (typeof x !== 'string' && typeof x !== 'number') return '';
  return String(x).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

/** An integer from a number or a text ("+5", "−1", "15"), if it is within lo..hi. */
export function int(x: unknown, lo: number, hi: number): number | undefined {
  let n: number;
  if (typeof x === 'number') n = Math.round(x);
  else if (typeof x === 'string') {
    const m = /^\s*([+−-]?)\s*(\d{1,6})/.exec(x);
    if (!m) return undefined;
    n = Number(m[2]) * (m[1] === '-' || m[1] === '−' ? -1 : 1);
  } else return undefined;
  return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
}

const defined = <T extends object>(o: T): T => {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
};

/** D&D Beyond's character id from its address (any of its character pages) or the bare number. */
export function ddbIdOf(input: unknown): string | null {
  const s = String(input ?? '').trim();
  if (/^\d{3,12}$/.test(s)) return s;
  const m = /^(?:https?:\/\/)?(?:www\.)?dndbeyond\.com\/(?:profile\/[^/?#\s]+\/)?characters\/(\d{3,12})(?:[/?#]|$)/i.exec(s);
  return m ? m[1] : null;
}

/** The address of a character's sheet on D&D Beyond. */
export const ddbUrl = (id: string) => `https://www.dndbeyond.com/characters/${id}`;

/** An https address (a portrait), or nothing. */
function httpsUrl(x: unknown): string | undefined {
  const s = typeof x === 'string' ? x.trim() : '';
  if (!s || s.length > 500 || /\s/.test(s)) return undefined;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * What AOTM keeps of a Beyond20 character object (a PC's sheet: `type: "Character"`; a monster,
 * a spell or an item page is not a character), or null. Its lists of class features, racial traits,
 * feats and actions are not kept; nor its settings (they may hold Discord secrets).
 */
export function snapshotOf(c: any): DdbSnapshot | null {
  if (!c || typeof c !== 'object' || c.type !== 'Character') return null;
  const id = ddbIdOf(c.id) ?? ddbIdOf(c.url);
  if (!id) return null;
  const abilities: DdbSnapshot['abilities'] = {};
  for (const a of Array.isArray(c.abilities) ? c.abilities.slice(0, 12) : []) {
    if (!Array.isArray(a)) continue;
    const k = String(a[1] || '').toLowerCase() as Ability;
    const score = int(a[2], 0, 99);
    if (!ABILITIES.includes(k) || score === undefined) continue;
    abilities[k] = { score, mod: int(a[3], -20, 20) ?? Math.floor((score - 10) / 2) };
  }
  const classes: Record<string, number> = {};
  if (c.classes && typeof c.classes === 'object' && !Array.isArray(c.classes)) {
    for (const [name, lv] of Object.entries(c.classes).slice(0, 8)) {
      const n = clean(name, 40); const l = int(lv, 1, 30);
      if (n && l !== undefined) classes[n] = l;
    }
  }
  const sum = Object.values(classes).reduce((a, b) => a + b, 0);
  const conditions = [...new Set((Array.isArray(c.conditions) ? c.conditions : []).map((x: unknown) => clean(x, 40)).filter(Boolean))].slice(0, 20) as string[];
  const spells: DdbSnapshot['spells'] = {};
  const sp = (o: any) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  const saves = sp(c.spell_saves); const attacks = sp(c.spell_attacks); const mods = sp(c.spell_modifiers);
  for (const k of [...new Set([...Object.keys(saves), ...Object.keys(attacks), ...Object.keys(mods)])].slice(0, 8)) {
    const n = clean(k, 40);
    if (!n) continue;
    const v = defined({ dc: int(saves[k], 0, 40), attack: int(attacks[k], -20, 40), mod: int(mods[k], -20, 20) });
    if (Object.keys(v).length) spells[n] = v;
  }
  return defined({
    id, url: ddbUrl(id),
    name: clean(c.name, 120),
    avatar: httpsUrl(c.avatar),
    race: clean(c.race, 60) || undefined,
    level: int(c.level, 1, 30) ?? (sum > 0 && sum <= 30 ? sum : undefined),
    classes,
    ac: int(c.ac, 0, 60),
    proficiency: int(c.proficiency, 0, 12),
    speed: int(c.speed, 0, 500),
    hp: int(c.hp, 0, 9999),
    maxHp: int(c['max-hp'], 0, 9999),
    tempHp: int(c['temp-hp'], 0, 9999),
    exhaustion: int(c.exhaustion, 0, 10) ?? 0,
    conditions,
    abilities,
    spells,
    edition: c.version === 2024 || c.version === '2024' ? 2024 : c.version === 2014 || c.version === '2014' ? 2014 : undefined,
  });
}

/** The `source` of the character in a roll AOTM itself sends through Beyond20 (vtt.ts). */
export const AOTM_SOURCE = 'AOTM';

/**
 * Whether a Beyond20 `rendered-roll` (or `roll`) is one AOTM sent (vtt.ts: marked `request.aotm`,
 * its character's source AOTM): Beyond20 hands it back to every custom-domain tab, this one too.
 */
export function isAotmEcho(r: any): boolean {
  const req = r?.action === 'rendered-roll' ? r?.request : r;
  return !!req && typeof req === 'object' && ((!!req.aotm && typeof req.aotm === 'object') || req.character?.source === AOTM_SOURCE);
}

/** The character a Beyond20 DOM event is about (each carries the whole character), or null. */
export function characterOfEvent(name: string, detail: any): DdbSnapshot | null {
  const req = Array.isArray(detail) ? detail[0] : null;
  if (!req || typeof req !== 'object') return null;
  if (name === 'UpdateHP' || name === 'UpdateConditions') return snapshotOf(req.character);
  if (name === 'RenderedRoll') return snapshotOf(req.request?.character);
  return null;
}

// ------------------------------------------------------------------------------- the AOTM sheet

/** Whether a sheet is linked to D&D Beyond, and whether it is syncing now. */
export const isLinked = (sheet: any): boolean => sheet?.ddb?.source === 'ddb' && !!ddbIdOf(sheet.ddb.id);
export const isSyncing = (sheet: any): boolean => isLinked(sheet) && sheet.ddb.sync !== false;

/** The sheet fields D&D Beyond owns while a character syncs (they are read-only on AOTM). */
const SYNCED = [
  /^name$/,
  /^system\.attributes\.(hp\.(value|max|temp)|ac\.value|movement\.walk|prof|exhaustion)$/,
  /^system\.abilities\.(str|dex|con|int|wis|cha)\.value$/,
  /^system\.conditions\.[a-z]+$/,
  /^system\.details\.race$/,
  /^items\.class(\.|$)/,
];

/** Whether a field of this sheet is D&D Beyond's (the sheet syncs and the field is one it fills). */
export function isSyncedField(sheet: any, path: string): boolean {
  return isSyncing(sheet) && SYNCED.some((re) => re.test(path));
}

const copy = (x: any) => JSON.parse(JSON.stringify(x ?? {}));

/**
 * The sheet with a D&D Beyond character written on it: the numbers where the dnd5e sheet and the
 * live table read them (hit points, armour class, abilities, class levels, conditions,
 * exhaustion, speed, proficiency), and the whole snapshot in `ddb`, stamped `now`. Everything
 * else on the sheet (coins, notes, equipment typed in AOTM) stays as it is.
 */
export function applySnapshot(sheet: any, s: DdbSnapshot, now: string): any {
  const out = copy(sheet);
  out.game = 'dnd5e';
  out.type ||= 'character';
  if (s.name) out.name = s.name;
  const sys = (out.system ||= {});
  // the dnd5e format of the live table knows a sheet by its coins (Tabula model dnd-5.2): kept, or zero
  sys.currency ||= { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };
  const at = (sys.attributes ||= {});
  const hp = (at.hp ||= {});
  if (s.hp !== undefined) hp.value = s.hp;
  if (s.maxHp !== undefined) hp.max = s.maxHp;
  if (s.tempHp !== undefined) hp.temp = s.tempHp;
  if (s.ac !== undefined) (at.ac ||= {}).value = s.ac;
  if (s.speed !== undefined) (at.movement ||= {}).walk = s.speed;
  if (s.proficiency !== undefined) at.prof = s.proficiency;
  at.exhaustion = s.exhaustion;
  const ab = (sys.abilities ||= {});
  for (const k of ABILITIES) if (s.abilities[k]) (ab[k] ||= {}).value = s.abilities[k]!.score;
  if (s.race) (sys.details ||= {}).race = s.race;
  const on = new Set(s.conditions.map((c) => c.toLowerCase()));
  const cond = (sys.conditions ||= {});
  for (const c of CONDITIONS_5E) cond[c] = on.has(c);
  const classes = Object.entries(s.classes);
  if (classes.length) {
    const others = (Array.isArray(out.items) ? out.items : []).filter((i: any) => i?.type !== 'class');
    out.items = [...classes.map(([name, levels], i) => ({ _id: `ddbclass${i}`, name, type: 'class', system: { levels } })), ...others];
  }
  const was = out.ddb && typeof out.ddb === 'object' ? out.ddb : {};
  const { id, url, ...numbers } = s;
  // a snapshot with only some of the character (hit points, conditions) keeps what the sheet knew of the rest
  const kept: any = {};
  if (!isWholeCharacter(s) && was.id === id) {
    const { source: _s, id: _i, url: _u, sync: _y, syncedAt: _a, ...before } = was;
    Object.assign(kept, before);
    for (const k of ['classes', 'abilities', 'spells'] as const) if (!Object.keys(numbers[k] || {}).length) delete (numbers as any)[k];
  }
  out.ddb = defined({
    ...kept,
    ...numbers,
    source: 'ddb', id, url,
    sync: was.sync !== false,
    syncedAt: now,
  }) as DdbLink;
  return out;
}

/** Whether a snapshot is the whole character (abilities, AC, level or classes), not only its hit points and conditions. */
export function isWholeCharacter(s: Partial<DdbSnapshot> | undefined): boolean {
  return !!s && Object.keys(s.abilities || {}).length > 0 && s.ac !== undefined && (s.level !== undefined || Object.keys(s.classes || {}).length > 0);
}

/** JSON with the keys of every object in order (a sheet back from the API has its keys reordered). */
function canonical(x: any): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (x && typeof x === 'object') return `{${Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`;
  return JSON.stringify(x) ?? 'null';
}

/** Whether writing the snapshot would change the sheet (its time stamp aside). */
export function snapshotChanges(sheet: any, s: DdbSnapshot): boolean {
  const strip = (x: any) => canonical({ ...x, ddb: { ...(x?.ddb || {}), syncedAt: '' } });
  return strip(applySnapshot(sheet, s, '')) !== strip(sheet);
}

/** A new AOTM dnd5e character from a D&D Beyond character. */
export function sheetFrom(s: DdbSnapshot, now: string): any {
  return applySnapshot({ game: 'dnd5e', type: 'character', name: s.name || `D&D Beyond ${s.id}`, items: [], ddb: { source: 'ddb', id: s.id, url: s.url, sync: true } }, s, now);
}

/** A linked character known so far by its address only: it fills in at Beyond20's first word. */
export function pendingSheet(id: string, name: string): any {
  return { game: 'dnd5e', type: 'character', name, items: [], system: { currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 } }, ddb: { source: 'ddb', id, url: ddbUrl(id), sync: true } };
}

/** The sheet with syncing stopped or started again. */
export function withSync(sheet: any, sync: boolean): any {
  const out = copy(sheet);
  if (isLinked(out)) out.ddb.sync = sync;
  return out;
}

// ------------------------------------------------------------------------------- rolls

/** Roll types that show a card (a feature's, an item's, a spell's text), not dice: never sent. */
const NOT_ROLLS = new Set(['avatar', 'trait', 'item', 'spell-card', 'chat-message', 'roll-table']);

/** A Beyond20 roll as the live table takes it (Tabula `roll.result`), and the words around it. */
export interface TableRoll {
  /** D&D Beyond's character id. */
  ddb: string;
  /** The slot the roll is for (`roll.stealth`, `roll.save-dex`, `roll.attack`...). */
  slot: string;
  /** What D&D Beyond calls it ("Stealth", the weapon's or the spell's name). */
  label: string;
  /** Beyond20 hid the names (its "hide names" whisper): only the numbers are told. */
  hidden: boolean;
  /** Beyond20 whispers it: for the master only. */
  whisper: boolean;
  roll: { mode: 'declared'; dice: string; results: number[]; value: number; read: 'sum' | 'highest' | 'lowest'; critical?: boolean };
  total: number;
  critical: boolean;
  fumble: boolean;
  /** The formula as Beyond20 rolled it ("1d20 + 5 + 1d4"). */
  formula: string;
  /** Damage and healing, each with its type ("Slashing"), and the totals Beyond20 made. */
  damages: { type: string; total: number; critical: boolean; healing: boolean }[];
  totals: { label: string; total: number }[];
  /** A saving throw the target makes ("DEX DC 14"). */
  save?: string;
  /**
   * Beyond20 rolled it in this page (`rendered: "fallback"`: the D&D Beyond tab sent a roll request,
   * not digital dice), so each AOTM tab has its own dice; `ask` names the request they share.
   */
  fallback: boolean;
  ask: string;
}

const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/** The live table's slot for a Beyond20 roll request (the dnd5e sheet's slot names where it has them). */
export function slotForRequest(req: any): string {
  const ab = String(req?.ability || '').toLowerCase();
  switch (req?.type) {
    case 'skill': { const s = slug(String(req.skill || '')); return /^[a-z]/.test(s) ? `roll.${s}` : 'roll.skill'; }
    case 'ability': return (ABILITIES as readonly string[]).includes(ab) ? `roll.${ab}` : 'roll.ability';
    case 'saving-throw': return (ABILITIES as readonly string[]).includes(ab) ? `roll.save-${ab}` : 'roll.save';
    case 'initiative': return 'roll.initiative';
    case 'death-save': return 'roll.death-save';
    case 'hit-dice': return 'roll.hit-dice';
    case 'attack': return 'roll.attack';
    case 'spell-attack': return 'roll.spell-attack';
    default: return 'roll.custom';
  }
}

const isRoll = (x: any) => !!x && typeof x === 'object' && Number.isFinite(Number(x.total));
const bool = (x: any) => x === true;

/** The dice of a roll with `faces` sides: each result and whether it was dropped. */
function diceOf(roll: any, faces?: number): { v: number; dropped: boolean; faces: number }[] {
  const out: { v: number; dropped: boolean; faces: number }[] = [];
  for (const p of Array.isArray(roll?.parts) ? roll.parts : []) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.rolls)) continue;
    const f = int(p.faces, 1, 1000);
    if (f === undefined || (faces !== undefined && f !== faces)) continue;
    for (const r of p.rolls.slice(0, 99)) {
      const v = int(r?.roll, 0, 1000);
      if (v !== undefined) out.push({ v, dropped: bool(r.discarded), faces: f });
    }
  }
  return out;
}

const signed = (n: number) => (n === 0 ? '' : n > 0 ? `+${n}` : `${n}`);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/**
 * A Beyond20 `rendered-roll` (a `Beyond20_RenderedRoll` event's request) as a live-table roll, or
 * null (a card without dice, a monster's or a spell page's roll, nothing rolled). The d20s of the
 * check or attack are the dice (both of an advantage roll, read highest or lowest as Beyond20 kept
 * them), the rest of the formula a modifier; a roll without a d20 (damage only, a custom formula)
 * gives its first kind of dice. Never its description or its html.
 */
export function rollOf(r: any): TableRoll | null {
  if (!r || typeof r !== 'object' || r.action !== 'rendered-roll' || isAotmEcho(r)) return null;
  const req = r.request && typeof r.request === 'object' ? r.request : {};
  const who = snapshotOf(req.character);
  if (!who || NOT_ROLLS.has(req.type)) return null;
  const primary: any[] = (Array.isArray(r.attack_rolls) ? r.attack_rolls : []).filter(isRoll).slice(0, 8);
  const damageRolls: any[] = (Array.isArray(r.damage_rolls) ? r.damage_rolls : []).filter((d: any) => Array.isArray(d) && isRoll(d[1])).slice(0, 16);
  // flags 0: a message to the player, not damage (it may be a spell's words): left out
  const damages = damageRolls.filter((d: any) => (int(d[2], 0, 1024) ?? 1) !== 0)
    .map((d: any) => { const f = int(d[2], 0, 1024) ?? 1; return { type: clean(d[0], 40), total: Math.round(Number(d[1].total)), critical: !!(f & 16), healing: !!(f & 8) }; });
  if (!primary.length && !damages.length) return null;

  const kept = primary.find((x: any) => !bool(x.discarded)) || primary[0];
  let dice: string; let results: number[]; let read: TableRoll['roll']['read'] = 'sum'; let total: number;
  const d20 = primary.flatMap((x) => diceOf(x, 20));
  if (kept && d20.length) {
    results = d20.map((x) => x.v).slice(0, 99);
    const mine = diceOf(kept, 20).filter((x) => !x.dropped).map((x) => x.v);
    total = Math.round(Number(kept.total));
    const mod = clamp(total - mine.reduce((a, b) => a + b, 0), -999, 999);
    dice = `${results.length}d20${signed(mod)}`;
    if (results.length > 1 && mine.length === 1) read = mine[0] === Math.max(...results) ? 'highest' : mine[0] === Math.min(...results) ? 'lowest' : 'sum';
  } else {
    const main = kept || damageRolls[0][1];
    total = Math.round(Number(main.total));
    const all = diceOf(main);
    const faces = all[0]?.faces;
    const first = faces ? all.filter((x) => x.faces === faces) : [];
    results = first.map((x) => x.v).slice(0, 99);
    const kept1 = all.filter((x) => !x.dropped).reduce((a, x) => a + (x.faces === faces ? x.v : 0), 0);
    const mod = clamp(total - kept1, -999, 999);
    dice = faces && faces <= 999 ? `${results.length}d${faces}${signed(mod)}` : `0d20${signed(clamp(total, -999, 999))}`;
    if (!faces || faces > 999) results = [];
  }
  const critical = !!kept && bool(kept['critical-success']);
  const fumble = !!kept && !critical && bool(kept['critical-failure']);
  const totals = Object.entries(r.total_damages && typeof r.total_damages === 'object' ? r.total_damages : {}).slice(0, 8)
    .map(([k, v]: [string, any]) => ({ label: clean(k, 40), total: Math.round(Number(isRoll(v) ? v.total : v)) }))
    .filter((x) => x.label && Number.isFinite(x.total));
  const save = (Array.isArray(r.roll_info) ? r.roll_info : [])
    .map((x: any) => (Array.isArray(x) && x[0] === 'Save' ? clean(x[1], 24) : ''))
    .find((x: string) => /^[A-Z]{3} DC \d{1,2}$/.test(x));
  const whisper = int(r.whisper ?? req.whisper, 0, 9);
  const label = clean(r.title || req.name || req.skill, 200);
  return defined({
    ddb: who.id,
    slot: slotForRequest(req),
    label,
    hidden: whisper === 3,
    whisper: whisper === 1,
    roll: defined({ mode: 'declared' as const, dice, results, value: total, read, critical: critical || undefined }),
    total,
    critical,
    fumble,
    formula: clean(kept?.formula ?? damageRolls[0]?.[1]?.formula, 120),
    damages,
    totals,
    save,
    fallback: r.rendered === 'fallback',
    ask: JSON.stringify([req.type, clean(req.name || req.skill || req.ability, 80), clean(req.roll, 60), int(req.advantage, 0, 9) ?? 0, whisper ?? 0]),
  });
}

/** The outcome word the table's log keeps (as the sheet's own rolls say it). */
export function outcomeOf(r: TableRoll, dc?: number): string {
  if (dc !== undefined && dc !== null) return r.total >= dc ? 'success' : 'failure';
  return r.critical ? 'critical' : r.fumble ? 'fumble' : 'rolled';
}

/** A small stable hash (two FNV-1a variants), for ids. */
function hash(s: string): string {
  let a = 0x811c9dc5; let b = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0;
    b = Math.imul(b ^ s.charCodeAt(i), 2246822519) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

/**
 * The log entry id of a roll: the same roll heard by two AOTM tabs of the same sheet is one entry
 * (Tabula: appending the same id twice is idempotent). Digital dice are the same in every tab: the
 * dice name it (within 15 seconds). A roll Beyond20 rolled in each page has other dice in each
 * tab: the request names it, within 3 seconds (the same check asked twice so fast is one roll).
 */
export function rollEntryId(r: TableRoll, cid: string, now: number): string {
  const key = r.fallback
    ? [cid, r.ddb, r.slot, r.label, r.ask, Math.floor(now / 3000)]
    : [cid, r.ddb, r.slot, r.label, r.roll.results, r.total, r.damages, r.totals, Math.floor(now / 15000)];
  return `ddb-${hash(JSON.stringify(key))}`.slice(0, 100);
}

/**
 * The master's roll request this roll answers: the latest one for this seat asking for the same
 * slot (a Stealth check for a Stealth roll) that this seat has not answered yet.
 */
export function requestAnswered(entries: any[], seat: string, slot: string): any | undefined {
  const answered = new Set(entries.filter((x) => x?.type === 'roll.result' && x.body?.request && (x.body.seat ?? x.from?.seat) === seat).map((x) => x.body.request));
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e?.type !== 'roll.request' || e.from?.role !== 'master' || e.redacted) continue;
    if (e.body?.check?.slot !== slot || answered.has(e.id)) continue;
    if (e.body.seats?.length && !e.body.seats.includes(seat)) continue;
    return e;
  }
  return undefined;
}

/** The words of a roll for the log ("Slashing 9 · Critical damage 18 · Save DEX DC 14 · whispered"), in `w`'s words. */
export function rollWords(r: TableRoll, w: { damage: (type: string, n: number, crit: boolean, heal: boolean) => string; total: (label: string, n: number) => string; save: (s: string) => string; from: string; whisper?: string; adv?: string; dis?: string }): string {
  const parts = [
    ...(r.roll.read === 'highest' && w.adv ? [w.adv] : r.roll.read === 'lowest' && w.dis ? [w.dis] : []),
    ...r.damages.map((d) => w.damage(d.type, d.total, d.critical, d.healing)),
    ...r.totals.map((x) => w.total(x.label, x.total)),
    ...(r.save ? [w.save(r.save)] : []),
    // the formula only when it has more than the dice and a number (a Bless die: "1d20 + 7 + 1d4")
    ...(r.formula && !r.hidden && /\d*d\d+.*\d*d\d+/.test(r.formula) ? [r.formula] : []),
    ...(r.whisper && w.whisper ? [w.whisper] : []),
    w.from,
  ];
  return parts.filter(Boolean).join(' · ').slice(0, 2000);
}
