// Sheet adapters: which fields of a team sheet become parts one may place on the plan. The sheet is
// the truth: a part linked to a field takes its label from the field each time the plan opens, so a
// module renamed on the sheet is renamed on the plan too. A field the sheet no longer has (an
// emptied module slot) leaves its part on the plan, marked missing, for the player to remove.
//
// An adapter answers a list of items: {field, kind, group, label, empty, meta}. `field` is a
// Foundry-style path on the sheet (ship-drawing/1 `link.field`), `kind` the part's kind, `group`
// the heading it goes under, `empty` a slot the sheet has not named yet (placeable, labelled with
// its number until it gets a name).

export const get = (o, p) => String(p).split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const str = (v) => (v == null ? '' : String(v)).trim();
const W = (en, it) => ({ en, it });
const say = (w, lang) => (w && (w[lang] || w.en)) || '';

const CORIOLIS_POSTS = [
  ['captain', W('Captain', 'Capitano')],
  ['engineer', W('Engineer', 'Ingegnere')],
  ['pilot', W('Pilot', 'Pilota')],
  ['sensors', W('Sensor operator', 'Operatore sensori')],
  ['gunner', W('Gunner', 'Artigliere')],
];
const SNV_SYSTEMS = [
  ['engines', W('Engines', 'Motori')],
  ['hull', W('Hull (system)', 'Scafo (sistema)')],
  ['comms', W('Comms', 'Comunicazioni')],
  ['weapons', W('Weapons', 'Armi')],
];
const STA_SYSTEMS = [
  ['communications', W('Communications', 'Comunicazioni')],
  ['computers', W('Computers', 'Computer')],
  ['engines', W('Engines', 'Motori')],
  ['sensors', W('Sensors', 'Sensori')],
  ['structure', W('Structure', 'Struttura')],
  ['weapons', W('Weapons', 'Armi')],
];
const STA_DEPTS = [
  ['command', W('Command', 'Comando')],
  ['conn', W('Conn', 'Timoneria')],
  ['engineering', W('Engineering', 'Ingegneria')],
  ['security', W('Security', 'Sicurezza')],
  ['science', W('Science', 'Scienze')],
  ['medicine', W('Medicine', 'Medicina')],
];

/** The words an adapter uses for its headings and its unnamed slots. */
export const ADAPTER_WORDS = {
  modules: W('Modules', 'Moduli'),
  weapons: W('Weapons', 'Armi'),
  posts: W('Crew posts', 'Postazioni'),
  systems: W('Systems', 'Sistemi'),
  upgrades: W('Upgrades', 'Potenziamenti'),
  departments: W('Departments', 'Reparti'),
  craft: W('Small craft', 'Navette e piccoli mezzi'),
  module: W('Module {n}', 'Modulo {n}'),
  weapon: W('Weapon {n}', 'Arma {n}'),
  post: W('Post: {name}', 'Postazione: {name}'),
  dept: W('{name} station', 'Postazione {name}'),
};
const fill = (s, p) => s.replace(/\{(\w+)\}/g, (_, k) => (p[k] ?? ''));

function sta(s, lang) {
  const out = STA_SYSTEMS.map(([k, w]) => ({ field: `system.systems.${k}`, kind: k === 'engines' ? 'engine' : 'system', group: 'systems', label: say(w, lang), meta: metaOf({ value: get(s, `system.systems.${k}.value`) }) }));
  for (const [k, w] of STA_DEPTS) out.push({ field: `system.departments.${k}`, kind: 'station', group: 'departments', label: fill(say(ADAPTER_WORDS.dept, lang), { name: say(w, lang) }), meta: metaOf({ value: get(s, `system.departments.${k}.value`) }) });
  for (let i = 1; i <= 6; i++) {
    const name = str(get(s, `system.shipweapons.w${i}.name`));
    if (name) out.push({ field: `system.shipweapons.w${i}`, kind: 'weapon', group: 'weapons', label: name, meta: metaOf({ damage: get(s, `system.shipweapons.w${i}.damage`) }) });
  }
  // a Foundry import's weapons are items (shown read-only on the sheet): placeable too
  const imported = (Array.isArray(s?.items) ? s.items : []).filter((it) => it?.type === 'starshipweapon');
  imported.forEach((it, n) => { if (str(it.name)) out.push({ field: `items.starshipweapon.${n}`, kind: 'weapon', group: 'weapons', label: str(it.name), meta: { imported: true } }); });
  // small craft is one line of words on the sheet: each name in it (commas, semicolons, new lines)
  str(get(s, 'system.smallcraft')).split(/[,;\n]+/).map(str).filter(Boolean).slice(0, 8)
    .forEach((name, n) => out.push({ field: 'system.smallcraft', index: n, kind: 'cargo', group: 'craft', label: name, meta: { craft: n } }));
  return out;
}

function metaOf(o) {
  const m = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && String(v).trim() !== '') m[k] = typeof v === 'number' || typeof v === 'boolean' ? v : String(v).slice(0, 40);
  return m;
}

export const ADAPTERS = {
  'coriolis2e/ship': {
    label: W('Coriolis ship', 'Nave di Coriolis'),
    groups: ['modules', 'weapons', 'posts'],
    items(s, lang) {
      const out = [];
      for (let i = 1; i <= 8; i++) {
        const name = str(get(s, `system.modules.m${i}.name`));
        out.push({ field: `system.modules.m${i}`, kind: 'module', group: 'modules', label: name || fill(say(ADAPTER_WORDS.module, lang), { n: i }), empty: !name, meta: metaOf({ energy: get(s, `system.modules.m${i}.energy`) }) });
      }
      for (let i = 1; i <= 4; i++) {
        const name = str(get(s, `system.weapons.w${i}.name`));
        out.push({ field: `system.weapons.w${i}`, kind: 'weapon', group: 'weapons', label: name || fill(say(ADAPTER_WORDS.weapon, lang), { n: i }), empty: !name, meta: metaOf({ damage: get(s, `system.weapons.w${i}.damage`), range: get(s, `system.weapons.w${i}.range`) }) });
      }
      for (const [k, w] of CORIOLIS_POSTS) out.push({ field: `system.positions.${k}`, kind: 'station', group: 'posts', label: say(w, lang), meta: {} });
      return out;
    },
  },
  'snv/ship': {
    label: W('Scum and Villainy ship', 'Nave di Scum and Villainy'),
    groups: ['systems', 'upgrades'],
    items(s, lang) {
      const out = SNV_SYSTEMS.map(([k, w]) => ({ field: `system.systems.${k}`, kind: k === 'engines' ? 'engine' : k === 'weapons' ? 'weapon' : 'system', group: 'systems', label: say(w, lang), meta: metaOf({ rating: get(s, `system.systems.${k}.rating`) }) }));
      for (let i = 1; i <= 12; i++) {
        const name = str(get(s, `system.upgrades.u${i}.name`));
        if (name) out.push({ field: `system.upgrades.u${i}`, kind: 'module', group: 'upgrades', label: name, meta: metaOf({ on: get(s, `system.upgrades.u${i}.on`) === true ? true : undefined }) });
      }
      return out;
    },
  },
  'sta2e/starship': { label: W('Starship (STA 2e)', 'Astronave (STA 2e)'), groups: ['systems', 'departments', 'weapons', 'craft'], items: sta },
  'sta1e/starship': { label: W('Starship (STA 1e)', 'Astronave (STA 1e)'), groups: ['systems', 'departments', 'weapons', 'craft'], items: sta },
};

/** The sheet kinds the shipyard draws (`<game>/<type>`). */
export const SHEET_KINDS = Object.keys(ADAPTERS);

/** A link's key: a field, and for a list of names in one field (small craft) the name's place. */
export const linkKey = (link, index) => (link ? `${link.field}${index !== undefined && index !== null ? '#' + index : ''}` : '');

/**
 * The placeable items of a sheet: the adapter's, or the host's own list (`sheet.items`, for hosts
 * without an adapter), each with its link.
 */
export function itemsFor(kind, data, lang = 'en', hostItems = null) {
  if (Array.isArray(hostItems)) {
    return hostItems.slice(0, 200).filter((x) => x && (x.field || x.place)).map((x) => ({
      field: x.field ? String(x.field) : undefined,
      place: x.place ? String(x.place) : undefined,
      holding: x.holding ? String(x.holding) : undefined,
      kind: ['module', 'weapon', 'station', 'system', 'engine', 'cargo', 'other'].includes(x.kind) ? x.kind : 'other',
      group: String(x.group || 'items'),
      label: str(x.label).slice(0, 80) || String(x.field || x.place),
      meta: {},
    }));
  }
  const a = ADAPTERS[kind];
  if (!a || !data) return [];
  return a.items(data, lang);
}

/** The words of a group heading ("Modules"). */
export const groupLabel = (g, lang) => say(ADAPTER_WORDS[g], lang) || g;
export const adapterLabel = (kind, lang) => say(ADAPTERS[kind]?.label, lang) || kind;
