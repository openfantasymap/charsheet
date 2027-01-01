/**
 * State icons: one table for the states a table talks about (conditions, wounds and stress, a
 * roll's outcome), so that every page draws the same icon for the same state, always beside its
 * word (never the icon or a colour alone). Pure module (no Angular).
 *
 * The glyphs come from RPG Awesome (© 2014 Daniela Howe; font SIL OFL 1.1), drawn from
 * game-icons.net SVGs (Lorc, Delapouite and others, CC BY 3.0): scripts/gen-state-icons.mjs
 * takes the ones named here out of the font into one small SVG sprite,
 * /assets/icons/states/states.svg (credits in that folder's LICENSE.md and in the terms, §6). The
 * sprite is fetched by the browser the first time an icon shows, never with the app; an icon is
 * inline SVG in currentColor, aria-hidden, next to its visible word.
 */

export interface StateIcon {
  /** The RPG Awesome glyph (its `ra-<name>` class without `ra-`); the sprite's symbol id. */
  glyph: string;
  en: string;
  it: string;
  /** Other ids and words (English, Italian, the systems' own) that mean this state. */
  also?: string[];
}

export const STATE_SPRITE = '/assets/icons/states/states.svg';

export const STATE_ICONS: Record<string, StateIcon> = {
  // ---- conditions (D&D 5e's fifteen, Pathfinder's, and the usual others)
  poisoned: { glyph: 'skull', en: 'Poisoned', it: 'Avvelenato', also: ['poison', 'sickened', 'nauseated', 'avvelenata', 'nauseato', 'infermo'] },
  stunned: { glyph: 'player-thunder-struck', en: 'Stunned', it: 'Stordito', also: ['stun', 'dazed', 'stordita', 'frastornato', 'confused', 'confuso'] },
  frightened: { glyph: 'aware', en: 'Frightened', it: 'Spaventato', also: ['afraid', 'fear', 'scared', 'panicked', 'terrified', 'spaventata', 'paura', 'terrorizzato', 'in preda al panico'] },
  shaken: { glyph: 'player-despair', en: 'Shaken', it: 'Scosso', also: ['rattled', 'scossa'] },
  prone: { glyph: 'falling', en: 'Prone', it: 'Prono', also: ['knocked down', 'prona', 'a terra'] },
  blinded: { glyph: 'bleeding-eye', en: 'Blinded', it: 'Accecato', also: ['blind', 'accecata', 'cieco'] },
  unconscious: { glyph: 'heavy-fall', en: 'Unconscious', it: 'Privo di sensi', also: ['knocked out', 'ko', 'priva di sensi', 'svenuto', 'incosciente'] },
  incapacitated: { glyph: 'cancel', en: 'Incapacitated', it: 'Incapacitato', also: ['helpless', 'incapacitata', 'indifeso'] },
  charmed: { glyph: 'two-hearts', en: 'Charmed', it: 'Affascinato', also: ['fascinated', 'affascinata', 'ammaliato'] },
  grappled: { glyph: 'grappling-hook', en: 'Grappled', it: 'Afferrato', also: ['grabbed', 'afferrata', 'in lotta'] },
  restrained: { glyph: 'chain', en: 'Restrained', it: 'Trattenuto', also: ['entangled', 'immobilized', 'trattenuta', 'intralciato', 'immobilizzato'] },
  paralyzed: { glyph: 'frost-emblem', en: 'Paralyzed', it: 'Paralizzato', also: ['paralysed', 'paralizzata'] },
  petrified: { glyph: 'rune-stone', en: 'Petrified', it: 'Pietrificato', also: ['pietrificata'] },
  invisible: { glyph: 'hood', en: 'Invisible', it: 'Invisibile', also: ['hidden', 'nascosto', 'nascosta', 'unseen'] },
  exhausted: { glyph: 'battery-25', en: 'Exhausted', it: 'Esausto', also: ['exhaustion', 'fatigued', 'tired', 'esausta', 'affaticato', 'indebolimento', 'stanco'] },
  bleeding: { glyph: 'droplet', en: 'Bleeding', it: 'Sanguinante', also: ['bleed', 'persistent bleed', 'dissanguamento'] },
  burning: { glyph: 'fire', en: 'Burning', it: 'In fiamme', also: ['on fire', 'burned', 'ustionato'] },
  frozen: { glyph: 'snowflake', en: 'Frozen', it: 'Congelato', also: ['chilled', 'congelata'] },
  // ---- wounds, stress, harm
  wounded: { glyph: 'health-decrease', en: 'Wounded', it: 'Ferito', also: ['injured', 'hurt', 'wound', 'wounds', 'ferita', 'ferite', 'major wound', 'ferita grave', 'dramatic wound', 'ferita drammatica'] },
  dying: { glyph: 'broken-heart', en: 'Dying', it: 'Morente', also: ['mortally wounded', 'death saves', 'bleeding out', 'in fin di vita'] },
  dead: { glyph: 'tombstone', en: 'Dead', it: 'Morto', also: ['deceased', 'morta'] },
  stressed: { glyph: 'lightning-bolt', en: 'Stress', it: 'Stress', also: ['stress', 'stressed', 'stressato', 'stressata'] },
  harm: { glyph: 'broken-bone', en: 'Harm', it: 'Danno', also: ['harmed', 'danni', 'lesione'] },
  trauma: { glyph: 'broken-skull', en: 'Trauma', it: 'Trauma', also: ['traumatized', 'traumatizzato', 'insanity', 'follia', 'indefinite insanity', 'temporary insanity'] },
  // ---- a roll's outcome
  'critical-success': { glyph: 'trophy', en: 'Critical success', it: 'Successo critico', also: ['critical', 'crit', 'natural 20', 'successo critico', 'critico'] },
  success: { glyph: 'on-target', en: 'Success', it: 'Successo', also: ['hit', 'successo', 'riuscito', 'colpito'] },
  failure: { glyph: 'x-mark', en: 'Failure', it: 'Fallimento', also: ['miss', 'fail', 'fallito', 'mancato'] },
  'critical-failure': { glyph: 'bomb-explosion', en: 'Critical failure', it: 'Fallimento critico', also: ['fumble', 'natural 1', 'botch', 'fallimento critico', 'disastro'] },
  'messy-critical': { glyph: 'bleeding-hearts', en: 'Messy critical', it: 'Critico caotico', also: ['messy'] },
  'bestial-failure': { glyph: 'death-skull', en: 'Bestial failure', it: 'Fallimento bestiale', also: ['bestial'] },
  complication: { glyph: 'uncertainty', en: 'Complication', it: 'Complicazione', also: ['complications', 'complicazioni', 'partial', 'mixed'] },
  advantage: { glyph: 'perspective-dice-six', en: 'Advantage', it: 'Vantaggio', also: ['vantaggio'] },
  disadvantage: { glyph: 'perspective-dice-one', en: 'Disadvantage', it: 'Svantaggio', also: ['svantaggio'] },
};

/** Lower case, no accents, separators as spaces (so `conditions.knocked_out` meets "Knocked out"). */
function norm(s: string): string {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

let INDEX: Map<string, string> | null = null;
function index(): Map<string, string> {
  if (INDEX) return INDEX;
  INDEX = new Map();
  for (const [key, v] of Object.entries(STATE_ICONS)) {
    for (const w of [key, v.en, v.it, ...(v.also ?? [])]) if (!INDEX.has(norm(w))) INDEX.set(norm(w), key);
  }
  return INDEX;
}

/**
 * The state a condition id, field path or word names, or null: `conditions.poisoned`,
 * `system.conditions.prone`, "Avvelenato", "Critical success". A path counts by its last part;
 * "Exhaustion 2" or "Frightened (3)" by its words without the number.
 */
export function stateKey(idOrWord: string | null | undefined): string | null {
  if (!idOrWord) return null;
  const raw = String(idOrWord);
  const ix = index();
  const tries = [raw, raw.split('.').pop() || '', raw.replace(/[\s(:]*\d+\)?\s*$/, '')];
  for (const t of tries) {
    const k = ix.get(norm(t));
    if (k) return k;
  }
  return null;
}

/** The glyph for a state (key, id or word), or null when the table has none. */
export function stateGlyph(idOrWord: string | null | undefined): string | null {
  const k = stateKey(idOrWord);
  return k ? STATE_ICONS[k].glyph : null;
}

/** The state's word in a language (the table's own; a sheet's label, when it has one, wins where shown). */
export function stateWord(key: string, lang: 'en' | 'it'): string {
  const v = STATE_ICONS[key];
  return v ? v[lang] : key;
}

/** Every glyph the table uses (the sprite must hold each). */
export function stateGlyphs(): string[] {
  return [...new Set(Object.values(STATE_ICONS).map((v) => v.glyph))].sort();
}

/**
 * A roll's outcome word (the app's own, "critical", "fumble", a PF2e degree, a 2d20 result…) as a
 * state key among the outcomes, or null.
 */
export function outcomeKey(outcome: string | null | undefined): string | null {
  const k = stateKey(outcome);
  return k && ['critical-success', 'success', 'failure', 'critical-failure', 'messy-critical', 'bestial-failure', 'complication'].includes(k) ? k : null;
}
