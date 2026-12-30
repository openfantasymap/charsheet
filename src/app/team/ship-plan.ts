/**
 * The deck plan of a ship sheet, on AOTM's side (pure; specs in ship-plan.spec.ts). The plan is
 * drawn in the shipyard (/shipyard/, a page of its own, outside the app's bundle, opened in a dialog
 * through postMessage: src/shipyard/app.js has the contract) and kept on the sheet as
 * `system.drawing` (ship-drawing/1). Its pictures are uploaded to the API (`PUT
 * /api/characters/{cid}/render`) and the sheet points at them by URL: the PNG becomes the sheet's
 * portrait unless the player has a picture of their own (asked once, the answer kept in the
 * drawing's `sheet.portrait`).
 */

/** As imagefield's loadableImage (kept here so this file needs no component): a path that can load. */
const loadableImage = (src: string) => /^(\/|https?:\/\/|data:image\/|blob:)/i.test(src);

/** The sheets the shipyard draws: `<game>/<type>` (src/shipyard/adapters.js ADAPTERS). */
export const PLAN_KINDS = ['coriolis2e/ship', 'snv/ship', 'sta1e/starship', 'sta2e/starship'];

export const DRAWING_PATH = 'system.drawing';
const MAX_DRAWING = 128 * 1024;
const MAX_SVG = 512 * 1024;
const MAX_PNG_URL = Math.ceil((1024 * 1024 * 4) / 3) + 40;

/** The shipyard's adapter for a sheet, or null when it draws no plan for it. */
export function planKind(game: string | undefined, type: string | undefined): string | null {
  const k = `${game || ''}/${type || ''}`;
  return PLAN_KINDS.includes(k) ? k : null;
}

/** The drawing kept on a sheet, when it is one. */
export function drawingOf(sheet: any): any | null {
  const d = sheet?.system?.drawing;
  return d && typeof d === 'object' && d.format === 'ship-drawing/1' ? d : null;
}

/** An address of a picture the API made from a sheet (`…/api/renders/<key>.png`). */
export function isRenderUrl(url: unknown): boolean {
  return typeof url === 'string' && /\/api\/renders\/[A-Za-z0-9_-]{20,48}\.(png|svg)$/.test(url.trim());
}

/** Foundry's and the importers' stand-ins: no picture of the player's own. */
const STAND_INS = /(^|\/)(icons\/svg\/mystery-man\.svg|icons\/svg\/item-bag\.svg|systems\/[^/]+\/assets\/[^?]*default[^/]*)$/i;

/**
 * What saving a plan does to the sheet's portrait: `set` it to the plan (no picture of the player's
 * own, a stand-in, or already a plan's), `keep` it (the player said so before), or `ask`.
 */
export function portraitMove(img: unknown, before: any | null): 'set' | 'keep' | 'ask' {
  const src = typeof img === 'string' ? img.trim() : '';
  if (!src || !loadableImage(src) || STAND_INS.test(src) || isRenderUrl(src)) return 'set';
  const said = before?.sheet?.portrait;
  if (said === 'keep') return 'keep';
  if (said === 'plan') return 'set';
  return 'ask';
}

/**
 * The message that opens the shipyard: the drawing (if any) and the fields snapshot (the sheet's
 * name, its `system` without the drawing itself, the imported weapons), the page's language and theme.
 */
export function openMessage(sheet: any, kind: string, lang: string, theme: 'light' | 'dark', readOnly: boolean) {
  const system = { ...(sheet?.system || {}) };
  delete system.drawing;
  const items = (Array.isArray(sheet?.items) ? sheet.items : []).filter((i: any) => i?.type === 'starshipweapon').map((i: any) => ({ type: i.type, name: String(i.name || '') }));
  return {
    type: 'ship-drawing:open',
    version: 1,
    ...(drawingOf(sheet) ? { drawing: drawingOf(sheet) } : {}),
    sheet: { kind, name: String(sheet?.name || ''), data: { name: String(sheet?.name || ''), system, items } },
    lang: lang === 'it' ? 'it' : 'en',
    theme,
    readOnly,
  };
}

export interface PlanSave { drawing: any; svg: string; png: string }

/** A save from the shipyard, checked before anything is uploaded: the plan, or why not. */
export function checkSave(m: any): PlanSave | string {
  if (!m || m.type !== 'ship-drawing:save') return 'not a save';
  const d = m.drawing;
  if (!d || typeof d !== 'object' || d.format !== 'ship-drawing/1' || !Array.isArray(d.parts) || !Array.isArray(d.decks)) return 'not a ship-drawing/1 plan';
  if (JSON.stringify(d).length > MAX_DRAWING) return 'the plan is too large';
  if (typeof m.svg !== 'string' || !m.svg.startsWith('<svg') || m.svg.length > MAX_SVG) return 'the plan’s picture (SVG) is missing or too large';
  if (typeof m.png !== 'string' || !m.png.startsWith('data:image/png;base64,') || m.png.length > MAX_PNG_URL) return 'the portrait (PNG) is missing or too large';
  return { drawing: d, svg: m.svg, png: m.png };
}

/** The drawing with the addresses of its pictures (the newest top view is the portrait). */
export function withRenders(d: any, urls: { png?: string | null; svg?: string | null }, made: string, portrait: 'keep' | 'plan' | null) {
  const deck = (d.decks || []).some((x: any) => x.id === 0) ? 0 : d.decks?.[0]?.id ?? 0;
  const renders = [
    ...(urls.png ? [{ view: 'top', deck, type: 'image/png', url: urls.png, made }] : []),
    ...(urls.svg ? [{ view: 'top', type: 'image/svg+xml', url: urls.svg, made }] : []),
  ];
  const sheet = { ...(d.sheet || {}), ...(portrait ? { portrait } : {}) };
  return { ...d, renders, sheet };
}

/** An API address (`renders/<key>.png`) as an absolute URL on this origin's /api. */
export function absoluteApi(apiBase: string, path: string, origin: string): string {
  return new URL(apiBase.replace(/\/?$/, '/') + path.replace(/^\//, ''), origin + '/').href;
}

/** "7 parts on 2 decks". */
export function planCounts(d: any): { parts: number; decks: number } {
  return { parts: Array.isArray(d?.parts) ? d.parts.length : 0, decks: Array.isArray(d?.decks) ? d.decks.length : 0 };
}
