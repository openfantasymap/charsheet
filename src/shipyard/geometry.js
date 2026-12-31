// The shipyard's geometry and its document (ship-drawing/1), without a page: what is inside the
// hull, what fits where, what a change of hull leaves out, the openings' edges, a drawing made safe
// to show. Pure functions on plain data, tested in Node (test/shipyard.test.mjs).

import { KITS, DEFAULT_KIT, KITS_REVISION } from './kits.js';
import { contours } from './spaceframe.js';
import { GENERATOR, procParams, model3dBlock } from './model3d.js';
import { linkKey } from './adapters.js';

export const FORMAT = 'ship-drawing/1';
export const MARGIN = 1;
export const KINDS = ['module', 'weapon', 'station', 'system', 'engine', 'cargo', 'other'];
export const OPENINGS = ['door', 'hatch', 'airlock', 'window', 'gate'];
export const UNITS = ['square', 'm', 'ft'];
/** What a render may be: a picture, or (view `3d`) a glTF binary model. */
export const RENDER_TYPES = ['image/svg+xml', 'image/png', 'image/webp', 'model/gltf-binary'];
/** The size a part gets when it is placed with a tap or "Place it for me". */
export const DEFAULT_SIZE = { module: [4, 3], weapon: [2, 2], station: [3, 2], system: [3, 3], engine: [4, 3], cargo: [4, 3], other: [3, 3] };
export const LIMITS = { parts: 400, rects: 16, decks: 12, openings: 600, label: 80, name: 120, deckName: 60 };

export const kitOf = (id) => KITS[id] || null;

/** The kit's parameters: each number in its range and on its step, each choice one of its options, each yes/no a boolean (missing or broken ones at their default). */
export function paramsFor(kitId, params = {}) {
  const kit = kitOf(kitId) || KITS[DEFAULT_KIT];
  const out = {};
  for (const p of kit.params) {
    const raw = params?.[p.key];
    if (p.type === 'choice') { out[p.key] = p.options.some((o) => o.v === raw) ? raw : p.def; continue; }
    if (p.type === 'bool') { out[p.key] = typeof raw === 'boolean' ? raw : raw === 'true' ? true : raw === 'false' ? false : p.def; continue; }
    let v = Number(raw);
    if (raw === null || raw === '' || typeof raw === 'boolean' || !Number.isFinite(v)) v = p.def;
    v = Math.min(p.max, Math.max(p.min, v));
    out[p.key] = Math.round(v / p.step) * p.step;
    out[p.key] = Number(out[p.key].toFixed(4));
  }
  return out;
}

/**
 * A new hull's parameters: as paramsFor, and a kit of solids takes the kits' revision of this
 * editor (its `kitsRevision`, unless the parameters give their own), so new drawings get what the
 * revision changed while old ones, without it, keep their shapes.
 */
export function freshParams(kitId, params = {}) {
  const kit = kitOf(kitId) || KITS[DEFAULT_KIT];
  const rev = kit.params.some((p) => p.key === 'kitsRevision') && params?.kitsRevision === undefined ? { kitsRevision: KITS_REVISION } : {};
  return paramsFor(kitId, { ...rev, ...(params || {}) });
}

/**
 * A preset file's parameters (starships-preset/1): its own `kitsRevision` if it has one, else the
 * one its `requires` names; without either, a preset made before the kits' revision 3 (the old shapes).
 */
export function presetParams(pr) {
  const req = Number(pr?.requires?.kitsRevision);
  const rev = pr?.params?.kitsRevision === undefined && req >= 1 ? { kitsRevision: Math.min(req, KITS_REVISION) } : {};
  return paramsFor(pr.kit, { ...rev, ...(pr.params || {}) });
}

const cache = new Map();
function key(d) { return `${d.kit.id}|${JSON.stringify(paramsFor(d.kit.id, d.params))}`; }

/** The hull as rings in grid squares, moved so that the grid starts at 0 with a margin. */
export function hull(d) {
  const k = key(d);
  if (cache.has(k)) return cache.get(k);
  const kit = kitOf(d.kit.id) || KITS[DEFAULT_KIT];
  const p = paramsFor(d.kit.id, d.params);
  const raw = kit.shape(p);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of raw) for (const [x, y] of r) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  // a kit of solids is symmetric by construction: its traced outline may lose a point on one side
  if (kit.sections) { const m = Math.max(-minY, maxY); minY = -m; maxY = m; }
  const w = Math.ceil(maxX - minX) + 2 * MARGIN, h = Math.ceil(maxY - minY) + 2 * MARGIN;
  // centred across the beam, so a symmetric hull stays symmetric on the squares
  const ox = MARGIN - minX, oy = (h - (maxY - minY)) / 2 - minY;
  const rings = raw.map((r) => r.map(([x, y]) => [x + ox, y + oy]));
  // a kit of solids: a square is hull when its centre is over (or under) a solid
  const foot = kit.sections ? kit.footprintField(p) : null;
  const cells = squares(w, h, foot ? (x, y) => foot(x - ox, y - oy) < 0 : (x, y) => inside(x, y, rings));
  const out = { rings, w, h, cells, ox, oy, sections: !!kit.sections, params: p };
  if (cache.size > 64) cache.clear();
  cache.set(k, out);
  return out;
}

/** The squares of a w×h box whose centre passes the test (a centre right on an edge counts the same on both sides of the keel line). */
function squares(w, h, test) {
  const cells = new Set();
  for (let y = 0; y < h; y++) {
    const cy = y + 0.5 + (y + 0.5 < h / 2 ? 1e-7 : y + 0.5 > h / 2 ? -1e-7 : 0);
    for (let x = 0; x < w; x++) if (test(x + 0.5 + 1e-7, cy)) cells.add(x + ',' + y);
  }
  return cells;
}

/** For a kit of solids, the height (in squares) where a deck is sliced, its middle: deck 0 at the disc's rim plane, one deck height per deck. */
export const deckLevel = (d, deck) => deck * deckHeightOf(d);

/** A deck's height in squares (every kit has it in its params; 1.5 by default). */
export const deckHeightOf = (d) => paramsFor(d.kit.id, d.params).deckHeight || 1.5;

const deckCache = new Map();
/**
 * One deck's hull: for most kits the same as hull(d) (every deck has the whole outline); for a
 * kit of solids, the slice of the solids at the deck's height ({rings, cells, w, h, level}).
 */
export function deckHull(d, deck) {
  const H = hull(d);
  if (!H.sections) return H;
  const k = key(d) + '|' + deck;
  if (deckCache.has(k)) return deckCache.get(k);
  const kit = kitOf(d.kit.id);
  const level = deckLevel(d, deck);
  const field = kit.sectionField(H.params, level);
  const cells = squares(H.w, H.h, (x, y) => field(x - H.ox, y - H.oy) < 0);
  // the outline only when it is drawn (finding the squares needs none)
  let rings = null;
  const out = {
    cells, w: H.w, h: H.h, level, sections: true,
    get rings() {
      if (!rings) rings = cells.size ? contours(field, [-H.ox, -H.oy, H.w - H.ox, H.h - H.oy], 0.3).map((r) => r.map(([x, y]) => [x + H.ox, y + H.oy])) : [];
      return rings;
    },
  };
  if (deckCache.size > 256) deckCache.clear();
  deckCache.set(k, out);
  return out;
}

/**
 * The decks a kit of solids has room for: the ids whose slice holds at least `min` squares, from
 * the top down (at most LIMITS.decks, the biggest middle run). For other kits, null.
 */
export function suggestDecks(d, min = 6) {
  const H = hull(d);
  if (!H.sections) return null;
  const dh = H.params.deckHeight;
  const ids = [];
  const kit = kitOf(d.kit.id), [lo, hi] = kit.levelRange ? kit.levelRange(H.params) : [-40, 40];
  for (let id = Math.ceil(hi / dh); id >= -Math.ceil(-lo / dh); id--) if (deckHull(d, id).cells.size >= min) ids.push(id);
  while (ids.length > LIMITS.decks) {
    const top = deckHull(d, ids[0]).cells.size, bottom = deckHull(d, ids[ids.length - 1]).cells.size;
    if (top < bottom) ids.shift(); else ids.pop();
  }
  return ids;
}

/** Even-odd: inside an odd number of rings. */
export function inside(x, y, rings) {
  let ins = false;
  for (const poly of rings) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
    }
  }
  return ins;
}

export const cellsOfRect = ([x, y, w, h]) => { const o = []; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) o.push(i + ',' + j); return o; };
export const partCells = (p) => p.rects.flatMap(cellsOfRect);
export const area = (p) => p.rects.reduce((a, r) => a + r[2] * r[3], 0);

/**
 * Whether rectangles fit on a deck: inside the hull, not over another part (nor over each other).
 * Answers null, or why not: {why: 'outside'} or {why: 'overlap', with: <part id>}.
 */
export function check(d, rects, deck, ignoreId = null) {
  const { cells } = deckHull(d, deck);
  const mine = new Set();
  for (const r of rects) {
    if (!(r[2] >= 1 && r[3] >= 1)) return { why: 'outside' };
    for (const c of cellsOfRect(r)) {
      if (!cells.has(c)) return { why: 'outside' };
      if (mine.has(c)) return { why: 'overlap', with: ignoreId };
      mine.add(c);
    }
  }
  for (const p of d.parts) {
    if (p.deck !== deck || p.id === ignoreId) continue;
    for (const c of partCells(p)) if (mine.has(c)) return { why: 'overlap', with: p.id };
  }
  return null;
}

/** The part on a deck covering a square. */
export function partAt(d, deck, x, y) {
  return d.parts.find((p) => p.deck === deck && p.rects.some(([rx, ry, rw, rh]) => x >= rx && x < rx + rw && y >= ry && y < ry + rh)) || null;
}

/** A free place for a w×h part on a deck: nearest the middle of the hull, else smaller, else null. */
export function freeSpot(d, deck, w, h) {
  const { w: W, h: H } = hull(d);
  for (const [ww, hh] of [[w, h], [h, w], [Math.max(1, w - 1), h], [Math.max(1, w - 1), Math.max(1, h - 1)], [1, 1]]) {
    const spots = [];
    for (let y = 0; y + hh <= H; y++) for (let x = 0; x + ww <= W; x++) spots.push([x, y]);
    const cx = W / 2, cy = H / 2;
    spots.sort((a, b) => Math.hypot(a[0] + ww / 2 - cx, a[1] + hh / 2 - cy) - Math.hypot(b[0] + ww / 2 - cx, b[1] + hh / 2 - cy));
    for (const [x, y] of spots) if (!check(d, [[x, y, ww, hh]], deck)) return [x, y, ww, hh];
  }
  return null;
}

/** A w×h rectangle around a square, moved into the hull's box. */
export function rectAround(d, x, y, w, h) {
  const { w: W, h: H } = hull(d);
  const rx = Math.min(Math.max(0, x - Math.floor((w - 1) / 2)), Math.max(0, W - w));
  const ry = Math.min(Math.max(0, y - Math.floor((h - 1) / 2)), Math.max(0, H - h));
  return [rx, ry, w, h];
}

/** A rectangle spanning two squares (a drag). */
export const span = ([x0, y0], [x1, y1]) => [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) + 1, Math.abs(y1 - y0) + 1];

export const moved = (rects, dx, dy) => rects.map(([x, y, w, h]) => [x + dx, y + dy, w, h]);

/** The first rectangle grown or shrunk by dw, dh (never under one square). */
export function resized(rects, dw, dh) {
  const [first, ...rest] = rects;
  return [[first[0], first[1], Math.max(1, first[2] + dw), Math.max(1, first[3] + dh)], ...rest];
}

// ---------------------------------------------------------------- openings (OpenBastion's plan.open)

/** The two squares an opening lies between: `e` the east edge of (x, y), `s` its south edge. */
export const edgeCells = (o) => (o.d === 'e' ? [[o.x, o.y], [o.x + 1, o.y]] : [[o.x, o.y], [o.x, o.y + 1]]);

/** Whether an opening may go on its edge: doors and hatches inside the hull, airlocks and windows on its skin. */
export function openingFits(d, o) {
  const { cells } = deckHull(d, o.s);
  const [a, b] = edgeCells(o).map(([x, y]) => cells.has(x + ',' + y));
  if (o.t === 'airlock' || o.t === 'window') return a !== b;
  if (o.t === 'gate') return a || b;
  return a && b;
}

/** The edge nearest a point given in squares (fractions): {x, y, d}. */
export function nearestEdge(fx, fy) {
  const cx = Math.floor(fx), cy = Math.floor(fy), u = fx - cx, v = fy - cy;
  const best = [[u, 'w'], [1 - u, 'e'], [v, 'n'], [1 - v, 's']].sort((a, b) => a[0] - b[0])[0][1];
  if (best === 'e') return { x: cx, y: cy, d: 'e' };
  if (best === 'w') return { x: cx - 1, y: cy, d: 'e' };
  if (best === 's') return { x: cx, y: cy, d: 's' };
  return { x: cx, y: cy - 1, d: 's' };
}

export const sameEdge = (a, b) => a.s === b.s && a.x === b.x && a.y === b.y && a.d === b.d;

// ---------------------------------------------------------------- the document

/** What a change of hull (a kit, a slider) leaves outside: those parts and openings go. */
export function prune(d) {
  const keep = [], removed = [];
  for (const p of d.parts) { const { cells } = deckHull(d, p.deck); (partCells(p).every((c) => cells.has(c)) ? keep : removed).push(p); }
  const doors = (d.openings || []).filter((o) => openingFits(d, o));
  const lost = (d.openings || []).length - doors.length;
  return { drawing: { ...d, parts: keep, openings: doors }, removed, lostOpenings: lost };
}

export function newId(prefix = 'sd') {
  const a = new Uint8Array(8);
  (globalThis.crypto?.getRandomValues ? globalThis.crypto.getRandomValues(a) : a.forEach((_, i) => (a[i] = Math.floor(Math.random() * 256))));
  return prefix + '-' + [...a].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
}

export function nextPartId(d) {
  return 'p' + (d.parts.reduce((m, p) => Math.max(m, parseInt(String(p.id).replace(/\D/g, ''), 10) || 0), 0) + 1);
}

export function newDrawing({ name = '', sheetKind = '', kitId = DEFAULT_KIT, deckName = 'Main deck', app = 'starships', version = '1' } = {}) {
  const kit = kitOf(kitId) || KITS[DEFAULT_KIT];
  const id = kitOf(kitId) ? kitId : DEFAULT_KIT;
  return {
    format: FORMAT,
    id: newId(),
    name: String(name || '').slice(0, LIMITS.name) || 'Unnamed',
    kit: { id, version: kit.version, licence: kit.licence },
    params: freshParams(id, {}),
    grid: { cell: 2, unit: 'm' },
    decks: [{ id: 0, name: deckName }],
    parts: [],
    openings: [],
    ...(sheetKind ? { sheet: { kind: sheetKind } } : {}),
    licence: { drawing: 'CC-BY-4.0', kit: kit.licence },
    provenance: { app, version, updated: new Date().toISOString() },
  };
}

const int = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : NaN);
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const FIELD_RE = /^[A-Za-z0-9_.]{1,200}$/;

/**
 * A drawing made safe to show and edit: the right types, known kit (else the default), numbers in
 * their ranges, parts on known decks inside the hull's box, at most the schema's counts. Anything
 * that can't be made right is left out. Throws only when it is not a ship-drawing/1 document.
 */
export function normalize(raw) {
  if (!raw || typeof raw !== 'object' || raw.format !== FORMAT) throw new Error('not-a-drawing');
  const kitId = kitOf(raw.kit?.id) ? raw.kit.id : DEFAULT_KIT;
  const kit = KITS[kitId];
  const decks = [];
  for (const dk of Array.isArray(raw.decks) ? raw.decks : []) {
    const id = int(dk?.id);
    if (Number.isNaN(id) || decks.some((x) => x.id === id) || decks.length >= LIMITS.decks) continue;
    decks.push({ id, name: text(dk.name, LIMITS.deckName) || `Deck ${id}` });
  }
  if (!decks.length) decks.push({ id: 0, name: 'Main deck' });
  const d = {
    format: FORMAT,
    id: text(raw.id, 64) || newId(),
    name: text(raw.name, LIMITS.name) || 'Unnamed',
    kit: { id: kitId, version: kit.version, licence: kit.licence, ...(typeof raw.kit?.source === 'string' && /^https?:\/\//.test(raw.kit.source) ? { source: raw.kit.source.slice(0, 300) } : {}) },
    // the deck height was model3d's own before it was every kit's: carried over from there
    params: paramsFor(kitId, { ...(raw.model3d?.generator === GENERATOR && raw.params?.deckHeight === undefined && raw.model3d?.params?.deckHeight !== undefined ? { deckHeight: raw.model3d.params.deckHeight } : {}), ...(raw.params || {}) }),
    grid: { cell: Number(raw.grid?.cell) > 0 ? Math.min(1000, Number(raw.grid.cell)) : 2, unit: UNITS.includes(raw.grid?.unit) ? raw.grid.unit : 'm' },
    decks,
    parts: [],
    openings: [],
    licence: { drawing: text(raw.licence?.drawing, 40) || 'CC-BY-4.0', kit: kit.licence, ...(raw.licence?.attribution ? { attribution: text(raw.licence.attribution, 400) } : {}), ...(raw.licence?.model3d ? { model3d: text(raw.licence.model3d, 40) } : {}) },
  };
  const { w, h } = hull(d);
  const ids = new Set();
  for (const p of Array.isArray(raw.parts) ? raw.parts : []) {
    if (d.parts.length >= LIMITS.parts || !p || typeof p !== 'object') continue;
    const deck = int(p.deck);
    if (!decks.some((x) => x.id === deck)) continue;
    const rects = (Array.isArray(p.rects) ? p.rects : []).slice(0, LIMITS.rects).map((r) => (Array.isArray(r) ? r.slice(0, 4).map(int) : []))
      .filter((r) => r.length === 4 && r.every((n) => !Number.isNaN(n)) && r[2] >= 1 && r[3] >= 1 && r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= w && r[1] + r[3] <= h);
    if (!rects.length) continue;
    let id = text(p.id, 32).replace(/[^A-Za-z0-9_-]/g, '') || nextPartId(d);
    if (ids.has(id)) id = nextPartId(d);
    ids.add(id);
    const part = { id, kind: KINDS.includes(p.kind) ? p.kind : 'other', deck, rects, label: text(p.label, LIMITS.label) || '—' };
    if (p.link && typeof p.link === 'object') {
      if (typeof p.link.field === 'string' && FIELD_RE.test(p.link.field)) part.link = { sheet: text(p.link.sheet, 80), field: p.link.field };
      else if (typeof p.link.place === 'string') part.link = { holding: text(p.link.holding, 80), place: text(p.link.place, 80) };
    }
    const meta = {};
    for (const [k, v] of Object.entries(p.meta && typeof p.meta === 'object' ? p.meta : {}).slice(0, 12)) {
      if (!/^[A-Za-z0-9_]{1,24}$/.test(k)) continue;
      if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) meta[k] = v;
      else if (typeof v === 'string') meta[k] = text(v, 60);
    }
    part.meta = meta;
    d.parts.push(part);
  }
  for (const o of Array.isArray(raw.openings) ? raw.openings : []) {
    if (d.openings.length >= LIMITS.openings || !o) continue;
    const op = { s: int(o.s), x: int(o.x), y: int(o.y), d: o.d === 's' ? 's' : o.d === 'e' ? 'e' : '', t: OPENINGS.includes(o.t) ? o.t : '' };
    if (!op.d || !op.t || [op.s, op.x, op.y].some(Number.isNaN) || !decks.some((x) => x.id === op.s)) continue;
    if (d.openings.some((q) => sameEdge(q, op))) continue;
    d.openings.push(op);
  }
  if (raw.model3d && typeof raw.model3d === 'object' && raw.model3d.generator === GENERATOR) {
    // our own generator: its parameters made safe (unknown keys dropped, numbers clamped)
    const m = model3dBlock(d, procParams(raw.model3d.params));
    d.model3d = { ...m, version: text(raw.model3d.version, 20) || m.version, licence: text(raw.model3d.licence, 40) || m.licence, ...(typeof raw.model3d.glb === 'string' && /^https?:\/\//.test(raw.model3d.glb) ? { glb: raw.model3d.glb.slice(0, 500) } : {}) };
  } else if (raw.model3d && typeof raw.model3d === 'object' && raw.model3d.generator) {
    d.model3d = { generator: text(raw.model3d.generator, 80), version: text(raw.model3d.version, 20), params: raw.model3d.params && typeof raw.model3d.params === 'object' ? raw.model3d.params : {}, licence: text(raw.model3d.licence, 40) || 'NOASSERTION', ...(typeof raw.model3d.glb === 'string' && /^https?:\/\//.test(raw.model3d.glb) ? { glb: raw.model3d.glb.slice(0, 500) } : {}) };
  }
  const renders = (Array.isArray(raw.renders) ? raw.renders : []).filter((r) => r && ['top', 'side', '3d'].includes(r.view) && RENDER_TYPES.includes(r.type) && (r.type !== 'model/gltf-binary' || r.view === '3d') && typeof r.url === 'string' && /^(https?:\/\/|\/)/.test(r.url))
    .slice(0, 8).map((r) => ({ view: r.view, type: r.type, url: r.url.slice(0, 500), ...(Number.isInteger(r.deck) ? { deck: r.deck } : {}), ...(typeof r.made === 'string' ? { made: r.made.slice(0, 40) } : {}) }));
  if (renders.length) d.renders = renders;
  if (raw.sheet && typeof raw.sheet === 'object') {
    const s = {};
    for (const [k, v] of Object.entries(raw.sheet).slice(0, 8)) if (/^[A-Za-z0-9_]{1,24}$/.test(k) && ['string', 'number', 'boolean'].includes(typeof v)) s[k] = typeof v === 'string' ? text(v, 80) : v;
    d.sheet = s;
  }
  const pv = raw.provenance && typeof raw.provenance === 'object' ? raw.provenance : {};
  d.provenance = { app: text(pv.app, 60) || 'starships', version: text(pv.version, 20) || '1', updated: text(pv.updated, 40) || new Date().toISOString(), ...(pv.by ? { by: text(pv.by, 120) } : {}) };
  return d;
}

/**
 * The linked parts' labels and snapshots from the sheet as it is now: the field is the truth. A
 * part whose field the sheet no longer names is marked `meta.missing`.
 */
export function relabel(d, items) {
  const byKey = new Map(items.map((it) => [linkKey({ field: it.field || it.place }, it.index), it]));
  let changed = 0;
  const parts = d.parts.map((p) => {
    if (!p.link) return p;
    const it = byKey.get(linkKey({ field: p.link.field || p.link.place }, p.meta?.craft));
    const meta = { ...(p.meta || {}) };
    let label = p.label;
    if (!it || it.empty) meta.missing = true; else delete meta.missing;
    if (it && !it.empty) {
      label = it.label;
      for (const [k, v] of Object.entries(it.meta || {})) meta[k] = v;
    }
    if (label !== p.label || JSON.stringify(meta) !== JSON.stringify(p.meta || {})) changed++;
    return { ...p, label, meta };
  });
  return { drawing: { ...d, parts }, changed };
}

/** Part counts per deck. */
export const deckCount = (d, deck) => d.parts.filter((p) => p.deck === deck).length;

/** The decks from the top one down (as a cross-section reads). */
export const decksTopDown = (d) => d.decks.slice().sort((a, b) => b.id - a.id);

/** The deck a plan shows first: the main one (0), else the highest under it, else the lowest. */
export function mainDeck(d) {
  const ids = d.decks.map((x) => x.id);
  if (ids.includes(0)) return 0;
  return ids.sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? 0;
}

/** Swaps a deck with its neighbour above (+1) or below (-1); parts and openings follow. */
export function swapDeck(d, id, dir) {
  const order = decksTopDown(d);
  const i = order.findIndex((x) => x.id === id), j = i - dir;
  if (i < 0 || j < 0 || j >= order.length) return d;
  const a = order[i].id, b = order[j].id;
  const map = (s) => (s === a ? b : s === b ? a : s);
  return {
    ...d,
    decks: d.decks.map((x) => (x.id === a ? { ...x, id: b } : x.id === b ? { ...x, id: a } : x)),
    parts: d.parts.map((p) => ({ ...p, deck: map(p.deck) })),
    openings: (d.openings || []).map((o) => ({ ...o, s: map(o.s) })),
  };
}
