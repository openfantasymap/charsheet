/**
 * The STA character generator (https://sta.bcholmes.org, by BC Holmes and Christoffer Lundberg,
 * ISC licence: github.com/bcholmes/StarTrek2d20) makes Star Trek Adventures characters and starships,
 * 1st and 2nd edition. Its files that carry a sheet's numbers are its "Export for VTT › Foundry VTT"
 * JSON (vtt/foundryVttExporter.ts there): a Foundry `sta` actor with `flags.exportSource.world =
 * "sta-bcholmes-org"`. AOTM's STA sheets keep Foundry's `system.*` fields, so importing is reading
 * that file, naming its edition and keeping what is the player's own:
 *  - numbers (attributes, disciplines, systems, departments, shields, crew support, power, scale,
 *    resistance, weapon damage) and names (talents, focuses, values, traits, equipment, weapons);
 *  - no rulebook text: the generator fills talents', roles' and species abilities' descriptions
 *    from its tables, so those are dropped; a custom talent's description is the player's own and
 *    stays (it is found in the generator's link that the character file carries in its notes).
 * Its share link (`/view?s=…`: JSON, zlib-deflated, base64url; helpers/marshaller.ts there) records
 * the build choices, not the numbers (they come from the generator's tables), so it is only read
 * here for the edition and the custom talents. Its Roll20 file is recognised to say which to pick.
 * Nothing of the generator's code or data is used.
 *
 * Plain TypeScript (no Angular, no strings: import-strings.ts), so the logic tests run in Node.
 */

export type StaEdition = 1 | 2;

const ATTRS = ['control', 'daring', 'fitness', 'insight', 'presence', 'reason'];
const DEPTS = ['command', 'conn', 'security', 'engineering', 'science', 'medicine'];
const SYSTEMS = ['communications', 'computers', 'engines', 'sensors', 'structure', 'weapons'];
/** Slots of the starship sheet (templates/sta*e/starship: `system.shipweapons.w1…w6`, `system.shiptalents.t1…t8`). */
const SHIP_WEAPON_SLOTS = 6;
const SHIP_TALENT_SLOTS = 8;
const GENERATOR_LINK = /https?:\/\/sta\.bcholmes\.org\/view\?s=([A-Za-z0-9_\-+/=%]+)/;

const obj = (v: any): boolean => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: any, dflt = 0): number => {
  const n = Number(typeof v === 'string' ? v.trim() : v);
  return v !== '' && v !== null && v !== undefined && Number.isFinite(n) ? Math.trunc(n) : dflt;
};
const str = (v: any): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const items = (d: any): any[] => (Array.isArray(d?.items) ? d.items.filter(obj) : []);

/** Whether a parsed JSON file is the generator's Foundry VTT export (a character, a starship, a station). */
export function isStaGeneratorFoundry(d: any): boolean {
  return obj(d) && d.flags?.exportSource?.world === 'sta-bcholmes-org' && obj(d.system) && !d.game;
}

/** Whether it is the generator's Roll20 file (`schema_version`, a `character` with STA attribs): import the Foundry one. */
export function isStaGeneratorRoll20(d: any): boolean {
  const a = d?.character?.attribs;
  if (!obj(d) || d.schema_version === undefined || !Array.isArray(a)) return false;
  const names = new Set(a.map((x: any) => String(x?.name || '').toLowerCase()));
  return (ATTRS.every((k) => names.has(k)) && DEPTS.some((k) => names.has(k))) || a.some((x: any) => x?.name === 'sheet_type' && x?.current === 'starship');
}

/** The `s` of a generator link (`…/view?s=…`), or the text itself when it is only that. */
export function linkCode(text: string): string {
  const t = String(text || '').trim();
  const m = GENERATOR_LINK.exec(t);
  const code = m ? m[1] : /^[A-Za-z0-9_\-+/=%]{16,}$/.test(t) ? t : '';
  try { return decodeURIComponent(code); } catch { return code; }
}

/** The generator's link a character file carries in its notes ("Original sheet."). */
export function linkInNotes(d: any): string {
  return linkCode(GENERATOR_LINK.exec(str(d?.system?.notes))?.[0] || '');
}

/** Reads a generator link's code (base64url of zlib-deflated JSON); undefined when it isn't one. */
export async function decodeLink(code: string): Promise<any> {
  if (!code || typeof DecompressionStream === 'undefined') return undefined;
  try {
    const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    const json = JSON.parse(await new Response(stream).text());
    return obj(json) ? json : undefined;
  } catch {
    return undefined;
  }
}

/** "Advanced Shields [x2]" → 2; a name without the mark counts once. */
function times(name: string): number {
  const m = /\[x(\d+)\]\s*$/.exec(name);
  return m ? num(m[1], 1) : 1;
}
function count(list: any[], re: RegExp): number {
  return list.filter((t) => re.test(str(t?.name))).reduce((n, t) => n + times(str(t.name)), 0);
}
const valueOf = (block: any, key: string): number => num(block?.[key]?.value);

/** 2e: the bonus a high Structure or Weapons rating gives (+1 at 7, +2 at 9, +3 at 11, +4 at 13). */
const ratingBonus = (r: number): number => (r >= 13 ? 4 : r >= 11 ? 3 : r >= 9 ? 2 : r >= 7 ? 1 : 0);

/**
 * The edition of a generator file: its link's `version` (characters carry one), the 2e item types
 * the generator adds (`characterweapon2e`, `starshipweapon2e`), a species ability (2e only), else
 * the edition whose rules give the ship's Shields and Resistance (1e: Structure + Security, Scale;
 * 2e: + Scale, half Scale + the Structure bonus). Undefined when nothing tells.
 */
export function staEdition(d: any, link?: any): StaEdition | undefined {
  const v = num(link?.version, 0);
  if (v === 1 || v === 2) return v;
  const list = items(d);
  if (list.some((i) => i.type === 'characterweapon2e' || i.type === 'starshipweapon2e')) return 2;
  if (d?.type === 'character') {
    if (list.some((i) => i.type === 'talent' && /\(Species Ability\)\s*$/.test(str(i.name)))) return 2;
    return undefined;
  }
  const s = d?.system || {};
  const talents = list.filter((i) => i.type === 'talent');
  const scale = num(s.scale);
  const structure = valueOf(s.systems, 'structure');
  const security = valueOf(s.departments, 'security');
  const shields = num(s.shields?.max ?? s.shields?.value, NaN);
  const votes = new Set<StaEdition>();
  if (d?.type === 'starship' && Number.isFinite(shields) && scale > 0) {
    const extra = shields - structure - security - 5 * count(talents, /^Advanced Shields\b/);
    if (extra === 0) votes.add(1);
    else if (extra === scale) votes.add(2);
  }
  const res = num(s.resistance, NaN);
  if (Number.isFinite(res) && scale > 0) {
    const armour = 2 * count(talents, /^Ablative Armou?r\b/) + count(talents, /^Improved Hull Integrity\b/);
    const r1 = scale + armour, r2 = Math.ceil(scale / 2) + armour + ratingBonus(structure);
    if (res === r1 && res !== r2) votes.add(1);
    if (res === r2 && res !== r1) votes.add(2);
  }
  return votes.size === 1 ? [...votes][0] : undefined;
}

// --------------------------------------------------------------------------- the mapping

const QUALITY_NAMES: Record<string, string> = {
  highyield: 'High Yield', nonlethal: 'Non-lethal', persistentx: 'Persistent', piercingx: 'Piercing',
  viciousx: 'Vicious', hiddenx: 'Hidden', versatilex: 'Versatile',
};
const title = (k: string) => QUALITY_NAMES[k] || k.charAt(0).toUpperCase() + k.slice(1);

/** A weapon's qualities in words: "Area, Piercing 2, Versatile 2" (a rank only where it has one). */
export function qualitiesText(q: any, skip: string[] = []): string {
  if (!obj(q)) return '';
  const out: string[] = [];
  for (const [k, v] of Object.entries(q)) {
    if (skip.includes(k) || k === 'opportunity' || k === 'escalation') continue;
    if (v === true) out.push(title(k));
    else if (typeof v === 'number' && v > 0) out.push(k.endsWith('x') ? `${title(k)} ${v}` : title(k));
  }
  return out.join(', ');
}

/** A Foundry item as AOTM keeps it: name, type, its own fields; no Foundry ids, icons or stats. */
function item(name: string, type: string, system: Record<string, any>) {
  return { name, type, system };
}

/** The description to keep for a talent: a custom talent's own words (from the link), else none. */
function customTalents(link: any): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (v: any) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (obj(v)) {
      if (typeof v.customTalentName === 'string' && typeof v.customTalentDescription === 'string' && v.customTalentName.trim()) {
        out.set(v.customTalentName.trim(), v.customTalentDescription.trim());
      }
      Object.values(v).forEach(walk);
    }
  };
  walk(link);
  return out;
}

/** HTML notes as plain text (the description the player wrote), the generator's link kept apart. */
function plainNotes(html: string): string {
  return html
    .replace(/<p><a href="https?:\/\/sta\.bcholmes\.org\/view\?s=[^"]*">[^<]*<\/a><\/p>/g, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*/gi, '\n\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').trim();
}

const block = (keys: string[], from: any, extra: (k: string) => Record<string, any> = () => ({})) =>
  Object.fromEntries(keys.map((k) => [k, { value: valueOf(from, k), ...extra(k) }]));

const track = (t: any) => ({ value: num(t?.value ?? t?.max), max: num(t?.max ?? t?.value) });

/** The generator's character, as an AOTM STA character of that edition. */
function character(d: any, game: string, link: any) {
  const s = d.system || {};
  const own = customTalents(link);
  const list = items(d);
  const traits = [
    ...list.filter((i) => i.type === 'trait').map((i) => str(i.name)),
    ...str(s.traits).split(',').map((t) => t.trim()),
  ].filter((t, i, a) => t && a.indexOf(t) === i);
  const out: any[] = [];
  for (const i of list) {
    const name = str(i.name);
    if (!name) continue;
    const sys = i.system || {};
    if (i.type === 'value' || i.type === 'focus') out.push(item(name, i.type, { description: '' }));
    else if (i.type === 'talent') {
      const base = name.replace(/\s*\[x\d+\]\s*$/, '');
      out.push(item(name, 'talent', { description: own.get(name) ?? own.get(base) ?? '', talenttype: { typeenum: str(sys.talenttype?.typeenum) || 'general' } }));
    } else if (i.type === 'item' || i.type === 'armor') {
      out.push(item(name, 'item', { description: '', quantity: num(sys.quantity, 1), ...(i.type === 'armor' ? { protection: num(sys.protection, 1) } : {}) }));
    } else if (i.type === 'characterweapon' || i.type === 'characterweapon2e') {
      const damage = num(sys.damage ?? sys.severity);
      const words = [`Damage ${damage}`, str(sys.range), qualitiesText(sys.qualities)].filter(Boolean);
      out.push(item(name, 'characterweapon', {
        description: words.join(' · '), damage, severity: num(sys.severity ?? sys.damage), range: str(sys.range), hands: num(sys.hands, 1),
        qualities: obj(sys.qualities) ? { ...sys.qualities } : {},
      }));
    }
  }
  const role = str(s.characterrole), ship = str(s.assignment);
  return {
    name: str(d.name) || 'Unnamed Character',
    game,
    type: 'character',
    system: {
      attributes: block(ATTRS, s.attributes),
      disciplines: block(DEPTS, s.disciplines),
      species: str(s.species),
      rank: str(s.rank),
      upbringing: str(s.upbringing),
      environment: str(s.environment),
      assignment: [role, ship].filter(Boolean).join(', '),
      characterrole: role,
      ship,
      pronouns: str(s.pronouns),
      careerpath: str(s.careerpath),
      careerevents: str(s.careerevents),
      experience: str(s.experience),
      pastimes: str(s.pastimes),
      ...(str(s.house) ? { house: str(s.house) } : {}),
      traits: traits.join(', '),
      reputation: num(s.reputation),
      reprimand: num(s.reprimand),
      stress: track(s.stress),
      determination: { value: num(s.determination?.value, 1), max: num(s.determination?.max, 3) },
      notes: plainNotes(str(s.notes)),
    },
    items: out,
  };
}

/** A ship weapon's kind from the generator's file: its 2e twin says energy or torpedo, else its name. */
function weaponKind(w: any, twin: any): string {
  const q = twin?.system?.qualities;
  if (q?.torpedo || twin?.system?.includescale === 'torpedo') return 'Torpedo';
  if (q?.energy || twin?.system?.includescale === 'energy') return 'Energy';
  const n = str(w.name).toLowerCase();
  if (/torpedo|warhead/.test(n)) return 'Torpedo';
  if (/tractor|grappl/.test(n)) return 'Tractor';
  if (/mine/.test(n)) return 'Mines';
  return 'Energy';
}

/** The generator's starship (or station), as an AOTM STA starship of that edition: one of my prepared ships. */
function starship(d: any, game: string, edition: StaEdition) {
  const s = d.system || {};
  const list = items(d);
  const twins = list.filter((i) => i.type === 'starshipweapon2e');
  const weapons = list.filter((i) => i.type === 'starshipweapon' && str(i.name));
  const talents = list.filter((i) => i.type === 'talent' && str(i.name));
  const shipweapons: Record<string, any> = {};
  const overflow: any[] = [];
  weapons.forEach((w, n) => {
    const twin = twins.find((t) => str(t.name) === str(w.name));
    const range = str(twin?.system?.range ?? w.system?.range);
    const kind = weaponKind(w, twin);
    const row = {
      name: str(w.name),
      type: [kind, range ? range.charAt(0).toUpperCase() + range.slice(1) : ''].filter(Boolean).join(' · '),
      damage: num(twin?.system?.damage ?? w.system?.damage),
      qualities: qualitiesText(twin?.system?.qualities ?? w.system?.qualities, ['energy', 'torpedo']),
    };
    if (n < SHIP_WEAPON_SLOTS) shipweapons[`w${n + 1}`] = row;
    else overflow.push(item(row.name, 'starshipweapon', { description: [row.type, `Damage ${row.damage}`, row.qualities].filter(Boolean).join(' · '), damage: row.damage }));
  });
  const shiptalents: Record<string, any> = {};
  talents.forEach((t, n) => {
    if (n < SHIP_TALENT_SLOTS) shiptalents[`t${n + 1}`] = { name: str(t.name), notes: '' };
    else overflow.push(item(str(t.name), 'talent', { description: '' }));
  });
  const traits = (Array.isArray(s.traits) ? s.traits.map(str) : str(s.traits).split(',').map((x) => x.trim())).filter(Boolean);
  const small = d.type === 'smallcraft';
  const notes = [plainNotes(str(s.notes)), small ? 'Small craft.' : ''].filter(Boolean).join('\n\n');
  return {
    name: str(d.name) || 'Unnamed Starship',
    game,
    type: 'starship',
    system: {
      designation: str(s.designation),
      spaceframe: str(s.spaceframe),
      servicedate: str(s.servicedate),
      missionprofile: str(s.missionprofile),
      refit: str(s.refit),
      scale: num(s.scale),
      traits: traits.join(', '),
      systems: block(SYSTEMS, s.systems, () => ({ breaches: 0 })),
      departments: block(DEPTS, s.departments),
      resistance: num(s.resistance),
      shields: track(s.shields),
      crew: track(s.crew),
      // 1e spends Power; the 2e sheet has none, its number is kept all the same
      ...(edition === 1 || s.power?.max !== undefined || s.power?.value !== undefined ? { power: track(s.power) } : {}),
      shipweapons,
      shiptalents,
      notes,
    },
    items: overflow,
  };
}

export interface StaImport {
  sheet: any;
  edition: StaEdition;
  /** The edition came from the file (not from the game picked on the page). */
  detected: boolean;
  kind: 'character' | 'starship';
}

/**
 * The generator's Foundry export as an AOTM sheet. `picked` is the game chosen on the import page
 * (`sta1e`/`sta2e`), used when the file doesn't tell its edition; without either: undefined.
 */
export async function fromStaGenerator(d: any, picked = ''): Promise<StaImport | undefined> {
  const link = d?.type === 'character' ? await decodeLink(linkInNotes(d)) : undefined;
  const found = staEdition(d, link);
  const fromPick: StaEdition | undefined = picked === 'sta1e' ? 1 : picked === 'sta2e' ? 2 : undefined;
  const edition = found ?? fromPick;
  if (!edition) return undefined;
  const game = edition === 1 ? 'sta1e' : 'sta2e';
  const isChar = d.type === 'character';
  const sheet: any = isChar ? character(d, game, link) : starship(d, game, edition);
  sheet._source = {
    app: 'sta.bcholmes.org',
    file: 'foundry',
    edition,
    ...(isChar && linkInNotes(d) ? { link: 'https://sta.bcholmes.org/view?s=' + linkInNotes(d) } : {}),
  };
  return { sheet, edition, detected: !!found, kind: isChar ? 'character' : 'starship' };
}
