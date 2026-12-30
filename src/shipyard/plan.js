// For hosts (AOTM's sheet page, any page): a stored drawing as a picture, with the labels the sheet
// has now. A host loads it at run time (`import('<editor>/plan.js')`), so none of the editor is in
// its own download.

import { normalize, relabel, decksTopDown, mainDeck } from './geometry.js';
import { itemsFor } from './adapters.js';
import { renderSheet, renderPlan, PALETTES, describe } from './render.js';

/**
 * {svg, alt, decks, deck} for a drawing kept on a sheet: one deck (`deck`, else the main one) or
 * every deck (`deck: 'all'`), in the light or dark palette. Linked parts take the sheet's labels.
 */
export function planPicture(drawing, sheetKind, sheetData, { lang = 'en', theme = 'light', deck = null } = {}) {
  let d = normalize(drawing);
  d = relabel(d, itemsFor(sheetKind, sheetData, lang)).drawing;
  if (sheetData?.name) d = { ...d, name: String(sheetData.name).slice(0, 120) };
  const pal = theme === 'dark' ? PALETTES.dark : PALETTES.light;
  const decks = decksTopDown(d).map((x) => ({ id: x.id, name: x.name, parts: d.parts.filter((p) => p.deck === x.id).length }));
  const which = deck === 'all' ? 'all' : decks.some((x) => x.id === deck) ? deck : mainDeck(d);
  const svg = which === 'all' ? renderSheet(d, { lang, pal }) : renderPlan(d, which, { pal, C: 22, uid: 'v' });
  return { svg, alt: describe(d, lang), decks, deck: which, parts: d.parts.length };
}

export { SHEET_KINDS } from './adapters.js';
