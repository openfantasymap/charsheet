#!/usr/bin/env node
// Writes src/assets/templates/systems.json: every system with its name (rules.json), its tile
// image, the sheet types it has (<type>/sheet.html), guided creation (<type>/creation.json), an
// external builder (rules.characterCreation.mode "external") and the party's team sheets (`teams`). Pages flagged
// `sheetBound: false` (they show no character data) don't count as sheets. The app's "New character",
// "New party" and system labels read it. Run after adding or moving a template:
//   node scripts/gen-systems.mjs
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
const root = new URL('../src/assets/templates/', import.meta.url).pathname;
const out = [];
for (const id of readdirSync(root).sort()) {
  const dir = join(root, id);
  if (!statSync(dir).isDirectory()) continue;
  let rules = {};
  try { rules = JSON.parse(readFileSync(join(dir, 'rules.json'), 'utf8')); } catch { /* no rules */ }
  // The essential sheet (generic: true) is any ruleset's without a sheet, not a system of its own.
  if (rules.generic) continue;
  const types = readdirSync(dir).filter((t) => statSync(join(dir, t)).isDirectory() && existsSync(join(dir, t, 'sheet.html')));
  // Team sheets (rules.json `teams`: a starship, a crew) belong to a party, not to one player: the
  // party page makes them, so they are listed apart and are never a "New character" choice.
  const teamKinds = Object.keys(rules.teams || {});
  const teams = types.filter((t) => teamKinds.includes(t)).sort();
  // A sheet page that binds no character data (sheetBound: false) is not a sheet for the app.
  const sheets = rules.sheetBound === false ? [] : types.filter((t) => !teams.includes(t)).sort((a, b) => (a === 'character' ? -1 : b === 'character' ? 1 : a.localeCompare(b)));
  const guided = sheets.filter((t) => existsSync(join(dir, t, 'creation.json')) && existsSync(join(dir, t, 'template.json')));
  const cc = rules.characterCreation || {};
  out.push({
    id,
    name: rules.name || id,
    tile: existsSync(join(dir, 'tile.webp')) ? `/assets/templates/${id}/tile.webp` : '',
    sheets,
    guided,
    external: cc.mode === 'external' && cc.url ? cc.url : '',
    // how to bring the external builder's file here, and the Import button's words for it
    ...(cc.mode === 'external' && cc.how ? { externalHow: cc.how } : {}),
    ...(cc.importLabel ? { importLabel: cc.importLabel } : {}),
    ...(cc.mode === 'external' && cc.externalLabel ? { externalLabel: cc.externalLabel } : {}),
    ...(teams.length ? { teams } : {}),
    // characters made on the essential sheet before the game had a sheet keep it (essential.ts usesEssential)
    ...(rules.keepEssential ? { keepEssential: true } : {}),
    // each kind's name, icon and a new one's name (the archive, "New ship or crew", the importer)
    ...(teams.length ? { teamInfo: Object.fromEntries(teams.map((t) => [t, pick(rules.teams[t], ['label', 'create', 'add', 'icon', 'newName'])])) } : {}),
  });
}
writeFileSync(join(root, 'systems.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${out.length} systems, ${out.filter((s) => s.sheets.length).length} with a sheet`);
