#!/usr/bin/env node
// Generates the slot table (`slots`, `tabula`) of every system's rules.json: the named things of
// a sheet that the master and the table talk about (Tabula SPEC §13.3, schemas/slots.schema.json).
//
//   node scripts/gen-slots.mjs [--force] [--only bitd,dnd5e] [--check]
//
// Sources, in order:
//   * the system's Tabula model (src/assets/tabula/models), when it has one: its canonical fields
//     (currencies, stash, tracks with their bounds, experience, inventory), with the paths of its
//     Foundry, Roll20 and AOTM formats' write maps;
//   * the old master grid's columns (`master` in rules.json: editable counters, rollables);
//   * the character sheet's widgets (charsheet-boxed: tracks; charsheet-toggle: flags;
//     charsheet-rollable: rollables; charsheet-table over items: the inventory);
//   * CURATED below, for what none of those says (Roll20 attribute names, D&D's saves...);
//   * a whole curated table, scripts/slots-curated/<system>.json ({ tabula, slots }): written by
//     hand from the system's Foundry data model and its Roll20 sheet, it is the table (after the
//     model's slots, when there is a model); the sheet's widgets and master columns add nothing.
// A rules.json whose slot table was checked by hand (`slotsChecked`) is left alone unless --force.
// --check exits 1 if running the generator would change a file (for CI).
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const T = join(ROOT, 'src/assets/templates');
const MODELS = join(ROOT, 'src/assets/tabula/models');
const CURATED_DIR = join(ROOT, 'scripts/slots-curated');
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));

/** AOTM ruleset → Tabula model (as the models' `rulesets` say). */
export function modelIndex() {
  const out = {};
  if (!existsSync(MODELS)) return out;
  for (const f of readdirSync(MODELS).filter((x) => x.endsWith('.json'))) {
    const m = json(join(MODELS, f));
    for (const r of m.rulesets || []) out[r] = m;
  }
  return out;
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const title = (s) => String(s).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** A write map entry as a slot path: a JSON Pointer as dotted keys, a Roll20 attribute as @name. */
export function pathOfWrite(w, key = '') {
  if (!w) return undefined;
  if (w.pointer) {
    const ptr = w.pointer.replace('${key}', key);
    if (ptr.includes('${') || (w.pointer.includes('${key}') && !key)) return undefined;
    return ptr.slice(1).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~')).join('.');
  }
  if (w.r20) {
    const name = w.r20.replace('${key}', key);
    if (name.includes('${') || (w.r20.includes('${key}') && !key)) return undefined;
    return `@${name}${w.field === 'max' ? '.max' : ''}`;
  }
  return undefined;
}

const originOfFormat = (id) => id.split(':')[0];

/** Slots of a Tabula model's canonical fields, with the paths its formats write them at. */
export function slotsFromModel(model, { aotmIsFoundry = null } = {}) {
  const fmts = {};
  for (const f of model.formats) {
    const o = originOfFormat(f.id);
    if (!fmts[o]) fmts[o] = f; // the first Foundry format is the official system's
  }
  if (aotmIsFoundry) fmts.foundry = model.formats.find((f) => f.id === `foundry:${aotmIsFoundry}`) || fmts.foundry;
  const self = new Set((fmts.foundry?.selfService || fmts.aotm?.selfService || []).filter((p) => p.startsWith('/')));
  const at = (field) => {
    const out = {};
    const [group, key = ''] = field.split('.');
    for (const [o, f] of Object.entries(fmts)) {
      const p = f.write?.[field] ? pathOfWrite(f.write[field]) : pathOfWrite(f.write?.[group], key);
      if (p !== undefined) out[o] = p;
    }
    return out;
  };
  const control = (field) => {
    const f = fmts.foundry || fmts.aotm;
    const w = f?.write?.[field];
    return w?.pointer && self.has(w.pointer) ? 'player' : 'master';
  };
  const c = model.canonical;
  const slots = [];
  for (const x of c.currencies || []) slots.push({ id: `currencies.${x.id}`, label: title(x.label || x.id), kind: 'counter', group: 'Money', min: x.min ?? 0, control: control(`currencies.${x.id}`), at: at(`currencies.${x.id}`) });
  for (const x of c.stash || []) slots.push({ id: `stash.${x.id}`, label: title(x.label || x.id), kind: 'counter', group: 'Money', min: x.min ?? 0, control: 'master', at: at(`stash.${x.id}`) });
  for (const x of c.tracks || []) {
    slots.push({ id: `tracks.${x.id}`, label: title(x.label || x.id), kind: x.max !== undefined ? 'track' : 'counter', group: 'Tracks', ...(x.min !== undefined ? { min: x.min } : {}), ...(x.max !== undefined ? { max: x.max } : {}), ...(x.overflow ? { overflow: x.overflow } : {}), control: control(`tracks.${x.id}`), at: at(`tracks.${x.id}`) });
  }
  if (c.experience) {
    const a = at('experience');
    if (Object.keys(a).length) slots.push({ id: 'experience', label: title(c.experience.label || 'Experience'), kind: 'counter', group: 'Experience', min: 0, control: 'master', at: a });
    for (const x of c.experience.tracks || []) slots.push({ id: `experience.${x.id}`, label: title(x.label || x.id), kind: 'counter', group: 'Experience', min: 0, control: 'master', at: at(`experience.${x.id}`) });
  }
  if (Object.values(fmts).some((f) => f.write?.['inventory.add'])) slots.push({ id: 'inventory', label: 'Items', kind: 'list', group: 'Items', control: 'master', at: {} });
  return { slots: slots.filter((s) => s.kind === 'list' || Object.keys(s.at).length), fmts };
}

/** Columns of the old master grid, with their group. */
function masterColumns(rules) {
  const out = [];
  const walk = (cols, group = '') => {
    for (const c of cols || []) {
      if (c.children) walk(c.children, c.headerName || group);
      else if (c.field && c.field !== 'name') out.push({ field: c.field, label: c.headerName || title(c.field.split('.').slice(-2)[0]), group, type: (c.type || [])[0] || 'value' });
    }
  };
  walk(rules.master);
  return out;
}

/** The sheet's widgets and their attributes. */
function widgets(html) {
  const out = [];
  // Widgets inside a repeated block name their field through a placeholder ({{key}}, $): not a slot.
  const plain = (w) => !w.field || !/[{}$]/.test(w.field);
  for (const m of html.matchAll(/<charsheet-(boxed|rollable|rollable-field|toggle|table|field)\b([^>]*)>/g)) {
    const attrs = Object.fromEntries([...m[2].matchAll(/([a-z-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    out.push({ tag: m[1], ...attrs });
  }
  return out.filter(plain);
}

const NAME_OF = (field) => {
  const parts = field.split('.').filter((p) => !['system', 'value', 'skills', 'attributes', 'characteristics', 'disciplines', 'list'].includes(p));
  return parts[parts.length - 1] || field.split('.').pop();
};

/** The canonical id a counter's path suggests (stress → tracks.stress, coins → currencies.coin...). */
export function canonicalGuess(field, label = '') {
  const s = `${field} ${label}`.toLowerCase();
  if (/stash|stashed/.test(s)) return 'stash.coin';
  if (/\bcoins?\b|coins?_?$|\.coins?\b/.test(s)) return 'currencies.coin';
  if (/credits/.test(s)) return 'currencies.credits';
  if (/\bgold\b|\.gp\b/.test(s)) return 'currencies.gp';
  if (/experience|\bxp\b|\.exp\b/.test(s)) return 'experience';
  return `tracks.${slug(NAME_OF(field))}`;
}

const DICE_OF = (rules) => {
  const mode = rules?.rules?.roll?.default?.mode;
  if (mode === 'highest') return 'pool:d6';
  if (mode === 'separate' || mode === '2d20') return '2d20<=';
  if (mode === 'percentile') return '1d100<=';
  if (mode === 'druk') return '2dX';   // Drukmahora: two dice of the characteristic's size (live/slots.ts)
  if (mode === 'tripod') return 'tripod';   // Gran Meccanismo: a pool of d6, 4-5 one success, 6 two (live/slots.ts)
  if (mode === 'pool') return `pool:${rules?.rules?.dice?.roll || 'd10'}`;
  return '1d20+';
};

/** Hand-written additions: what no model, column or widget says. */
export const CURATED = {
  bitd: {
    rollables: ['hunt', 'study', 'survey', 'tinker', 'finesse', 'prowl', 'skirmish', 'wreck', 'attune', 'command', 'consort', 'sway'],
    roll20: (name) => `@${name}`,
    // Roll20's Blades sheet keeps each trauma as a checkbox attribute, trauma_<name>.
    toggleRoll20: (name) => `@trauma_${name}`,
  },
  snv: { roll20: (name) => `@${name}` },
  dnd5e: {
    maxAt: { 'tracks.hp': { foundry: 'system.attributes.hp.max', roll20: '@hp.max' } },
    abilities: [['str', 'strength', 'Strength'], ['dex', 'dexterity', 'Dexterity'], ['con', 'constitution', 'Constitution'], ['int', 'intelligence', 'Intelligence'], ['wis', 'wisdom', 'Wisdom'], ['cha', 'charisma', 'Charisma']],
    skills: [['acr', 'acrobatics', 'Acrobatics'], ['ath', 'athletics', 'Athletics'], ['ins', 'insight', 'Insight'], ['inv', 'investigation', 'Investigation'], ['prc', 'perception', 'Perception'], ['ste', 'stealth', 'Stealth'], ['sur', 'survival', 'Survival'], ['prf', 'performance', 'Performance'], ['per', 'persuasion', 'Persuasion'], ['dec', 'deception', 'Deception'], ['arc', 'arcana', 'Arcana'], ['his', 'history', 'History'], ['med', 'medicine', 'Medicine'], ['nat', 'nature', 'Nature'], ['rel', 'religion', 'Religion'], ['itm', 'intimidation', 'Intimidation'], ['slt', 'sleight_of_hand', 'Sleight of Hand'], ['ani', 'animal_handling', 'Animal Handling']],
    conditions: ['blinded', 'charmed', 'frightened', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'],
  },
  sta1e: { roll20: (name) => `@${name}` },
  sta2e: { roll20: (name) => `@${name}` },
};

function dnd5eSlots() {
  const c = CURATED.dnd5e; const out = [];
  for (const [k, r20, label] of c.abilities) {
    out.push({ id: `roll.${k}`, label, kind: 'rollable', group: 'Abilities', dice: '1d20+', bonus: 'ability', at: { foundry: `system.abilities.${k}.value`, roll20: `@${r20}` } });
  }
  for (const [k, r20, label] of c.abilities) {
    out.push({ id: `roll.save-${k}`, label: `${label} save`, kind: 'rollable', group: 'Saves', dice: '1d20+', at: { foundry: `system.abilities.${k}.save`, roll20: `@${r20}_save_bonus` } });
  }
  for (const [k, r20, label] of c.skills) {
    out.push({ id: `roll.${slug(label)}`, label, kind: 'rollable', group: 'Skills', dice: '1d20+', at: { foundry: `system.skills.${k}.total`, roll20: `@${r20}_bonus` } });
  }
  for (const k of c.conditions) out.push({ id: `conditions.${k}`, label: title(k), kind: 'flag', group: 'Conditions', control: 'master', at: { foundry: `system.conditions.${k}`, roll20: `@condition_${k}` } });
  return out;
}

/** A system's whole curated slot table, or null. */
export function curatedTable(slugName) {
  const f = join(CURATED_DIR, `${slugName}.json`);
  return existsSync(f) ? json(f) : null;
}

export function generate(slugName, rules, { models = modelIndex() } = {}) {
  const table = curatedTable(slugName);
  if (table) {
    const model = models[slugName] || null;
    const base = model ? slotsFromModel(model) : { slots: [], fmts: {} };
    const tabula = { ...(model ? { model: model.id } : {}), ...(table.tabula || {}) };
    const slots = [...base.slots];
    for (const s of table.slots || []) if (!slots.some((x) => x.id === s.id)) slots.push(structuredClone(s));
    return { tabula, slots };
  }
  const dir = join(T, slugName);
  const tpl = existsSync(join(dir, 'character/template.json')) ? json(join(dir, 'character/template.json')) : null;
  const html = existsSync(join(dir, 'character/sheet.html')) ? readFileSync(join(dir, 'character/sheet.html'), 'utf8') : '';
  const model = models[slugName] || null;
  const systemId = tpl?._stats?.systemId || null;
  const native = systemId ? 'foundry' : 'aotm';
  const tabula = {};
  let slots = [];
  if (model) {
    tabula.model = model.id;
    const r = slotsFromModel(model, { aotmIsFoundry: systemId });
    slots = r.slots;
    if (r.fmts.foundry) tabula.foundry = r.fmts.foundry.id.slice('foundry:'.length);
    if (r.fmts.roll20) tabula.roll20 = r.fmts.roll20.id.slice('roll20:'.length);
  } else if (systemId) tabula.foundry = systemId;
  const has = (id) => slots.some((s) => s.id === id);
  const curated = CURATED[slugName] || {};

  for (const [id, m] of Object.entries(curated.maxAt || {})) { const x = slots.find((y) => y.id === id); if (x) x.maxAt = m; }
  // Counters and tracks: the old grid's editable columns, the sheet's boxes (not the action
  // ratings a rollable already names).
  const rollFields = new Set([...masterColumns(rules).filter((c) => c.type === 'rollable').map((c) => c.field), ...widgets(html).filter((w) => w.tag.startsWith('rollable')).map((w) => w.field)]);
  const counters = [
    ...masterColumns(rules).filter((c) => c.type === 'editable').map((c) => ({ field: c.field, label: c.label })),
    ...widgets(html).filter((w) => w.tag === 'boxed' && w.field).map((w) => ({ field: w.field, label: w.title || title(NAME_OF(w.field)), max: Number(w.maxvalue) || undefined, maxAt: w.max })),
  ];
  for (const c of counters) {
    if (rollFields.has(c.field) || /\.skills\./.test(c.field)) continue;
    let id = canonicalGuess(c.field, c.label);
    // two boxes whose fields end alike (Drukmahora's two oaths' "advancement"): the second by its title
    const taken = slots.find((s) => s.id === id);
    if (taken && taken.at[native] && taken.at[native] !== c.field && c.label) id = `tracks.${slug(c.label)}`;
    const known = slots.find((s) => s.id === id);
    if (known) { if (!known.at[native] && !model) known.at[native] = c.field; continue; }
    if (slots.some((s) => Object.values(s.at).includes(c.field))) continue;
    const group = id.split('.')[0];
    slots.push({
      id, label: c.label, kind: c.max || c.maxAt ? 'track' : 'counter', group: group === 'tracks' ? 'Tracks' : group === 'experience' ? 'Experience' : 'Money', min: 0,
      ...(c.maxAt && !c.maxAt.includes(' ') ? { maxAt: { [native]: c.maxAt } } : c.max ? { max: c.max } : {}),
      control: id === 'tracks.stress' ? 'player' : 'master', at: { [native]: c.field },
    });
  }
  // Flags: the sheet's toggles (Blades' traumas...).
  for (const w of widgets(html).filter((x) => x.tag === 'toggle' && x.field)) {
    // one flag per field: a sheet with a toggle per language (Drukmahora's) names it once, by its first
    if (slots.some((s) => Object.values(s.at).includes(w.field))) continue;
    const id = `conditions.${slug(w.label || NAME_OF(w.field))}`;
    const at = { [native]: w.field };
    if (curated.toggleRoll20) at.roll20 = curated.toggleRoll20(NAME_OF(w.field));
    if (!has(id)) slots.push({ id, label: w.label || title(NAME_OF(w.field)), kind: 'flag', group: 'Conditions', control: 'master', at });
  }
  // The inventory: a table over items of a type, when no model gives one.
  if (!has('inventory')) {
    const t = widgets(html).find((w) => w.tag === 'table' && /^items\.(item|gear|equipment|weapon)$/.test(w.field || ''));
    if (t) slots.push({ id: 'inventory', label: 'Items', kind: 'list', group: 'Items', control: 'master', at: { [native]: { array: 'items', type: t.field.split('.')[1], name: 'name' } } });
  }
  // Rollables: the old grid's rollable columns, the sheet's rollables, curated ones.
  const dice = DICE_OF(rules);
  const rollables = [
    ...masterColumns(rules).filter((c) => c.type === 'rollable').map((c) => ({ field: c.field, label: c.label, group: c.group })),
    ...widgets(html).filter((w) => (w.tag === 'rollable' || w.tag === 'rollable-field') && w.field && w.field !== 'name').map((w) => ({ field: w.field, label: title(NAME_OF(w.field)), group: '', dice: w.dice })),
  ];
  for (const r of rollables) {
    const name = NAME_OF(r.field);
    const id = `roll.${slug(name)}`;
    if (has(id)) continue;
    const at = { [native]: r.field };
    if (curated.roll20) at.roll20 = curated.roll20(name);
    const d = r.dice ? (/d100/.test(r.dice) ? '1d100<=' : r.dice) : dice;
    slots.push({ id, label: title(r.label), kind: 'rollable', group: r.group || 'Rolls', dice: d, at });
  }
  if (slugName === 'dnd5e') for (const s of dnd5eSlots()) if (!has(s.id)) slots.push(s);
  // Without a template of its own, AOTM's sheets of a system with a Foundry system are shaped
  // like its Foundry actors (system.*): the same paths serve both.
  if (!tpl && tabula.foundry) {
    for (const x of slots) {
      if (typeof x.at.foundry === 'string' && x.at.aotm === undefined && !(model?.formats || []).some((f) => f.id.startsWith('aotm:'))) x.at.aotm = x.at.foundry;
      if (typeof x.at.aotm === 'string' && x.at.foundry === undefined && x.at.aotm.startsWith('system.')) x.at.foundry = x.at.aotm;
    }
  }
  return { tabula, slots };
}

function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const check = args.includes('--check');
  const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  const supported = json(join(T, 'supported.json'));
  const models = modelIndex();
  let changed = 0;
  const report = [];
  for (const d of readdirSync(T, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name).sort()) {
    if (only.length && !only.includes(d)) continue;
    const file = join(T, d, 'rules.json');
    const before = existsSync(file) ? readFileSync(file, 'utf8') : null;
    const rules = before ? JSON.parse(before) : { id: d, name: supported.find((s) => s.id === d)?.name || title(d) };
    if (rules.slotsChecked && !force) { report.push(`${d}: checked by hand (${rules.slotsChecked}), kept`); continue; }
    const { tabula, slots } = generate(d, rules, { models });
    rules.tabula = tabula;
    rules.slots = slots;
    rules.slotsGenerated = 'scripts/gen-slots.mjs';
    const after = `${JSON.stringify(rules, null, 2)}\n`;
    if (after !== before) {
      changed++;
      if (!check) writeFileSync(file, after);
    }
    report.push(`${d}: ${slots.length} slots${tabula.model ? ` (model ${tabula.model})` : ''}`);
  }
  console.log(report.join('\n'));
  if (check && changed) { console.error(`${changed} rules.json would change`); process.exit(1); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
