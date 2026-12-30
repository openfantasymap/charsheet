// The 3D model's own parameters (ship-drawing/1 `model3d` with generator `starships/procedural`):
// a palette, a level of detail, how many small details, the engines' style, the weathering, the
// windows, a seed (the deck height is the kit's: params.deckHeight). Pure data, no three.js: normalize() and the page read it without
// loading the 3D code. The model itself is always made again from the drawing and these (ship3d.js).

export const GENERATOR = 'starships/procedural';
export const GENERATOR_VERSION = '1';
export const DETAILS = ['low', 'medium', 'high'];
export const ENGINES = ['bell', 'ring', 'slot'];
const HEX = /^#[0-9a-f]{6}$/i;

export const DEFAULTS = Object.freeze({
  palette: Object.freeze({ hull: '#a9b0b8', accent: '#b4553c', glow: '#6fd6ff', window: '#ffd48a' }),
  detail: 'medium',
  greebles: 0.5,
  weathering: 0.35,
  windows: 0.7,
  engine: 'bell',
});

/** Ranges of the numbers (min, max, step), for the page's sliders and for clamping. */
export const RANGES = { greebles: [0, 1, 0.05], weathering: [0, 1, 0.05], windows: [0, 1, 0.05] };

const num = (v, [min, max, step], def) => {
  const n = Number(v);
  if (v === null || v === '' || typeof v === 'boolean' || !Number.isFinite(n)) return def;
  return Number((Math.round(Math.min(max, Math.max(min, n)) / step) * step).toFixed(4));
};

/** FNV-1a of a string: a 32-bit unsigned integer. */
export function hash32(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** A small seeded random generator (mulberry32): () => a number in [0, 1). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The procedural generator's parameters made safe and complete (defaults for what is missing or wrong). */
export function procParams(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const pal = r.palette && typeof r.palette === 'object' ? r.palette : {};
  const out = {
    palette: Object.fromEntries(Object.entries(DEFAULTS.palette).map(([k, v]) => [k, typeof pal[k] === 'string' && HEX.test(pal[k]) ? pal[k].toLowerCase() : v])),
    detail: DETAILS.includes(r.detail) ? r.detail : DEFAULTS.detail,
    greebles: num(r.greebles, RANGES.greebles, DEFAULTS.greebles),
    weathering: num(r.weathering, RANGES.weathering, DEFAULTS.weathering),
    windows: num(r.windows, RANGES.windows, DEFAULTS.windows),
    engine: ENGINES.includes(r.engine) ? r.engine : DEFAULTS.engine,
  };
  if (Number.isInteger(r.seed) && r.seed >= 0 && r.seed <= 0xffffffff) out.seed = r.seed;
  return out;
}

/** The drawing's model3d parameters for this generator (defaults when it has none or another generator's). */
export function modelParams(d) {
  return d?.model3d?.generator === GENERATOR ? procParams(d.model3d.params) : procParams({});
}

/** The seed: the one stored, else one from the drawing's id (so the same drawing gives the same details). */
export function seedOf(d) {
  const p = modelParams(d);
  return p.seed ?? hash32(String(d?.id || 'ship'));
}

/** A model3d block for a drawing, with these parameters (only what differs from the defaults is kept). */
export function model3dBlock(d, params) {
  const p = procParams(params);
  const keep = {};
  const pal = {};
  for (const [k, v] of Object.entries(p.palette)) if (v !== DEFAULTS.palette[k]) pal[k] = v;
  if (Object.keys(pal).length) keep.palette = pal;
  for (const k of ['detail', 'greebles', 'weathering', 'windows', 'engine']) if (p[k] !== DEFAULTS[k]) keep[k] = p[k];
  if (p.seed !== undefined) keep.seed = p.seed;
  const glb = d?.model3d?.generator === GENERATOR && typeof d.model3d.glb === 'string' ? { glb: d.model3d.glb } : {};
  return { generator: GENERATOR, version: GENERATOR_VERSION, params: keep, licence: d?.licence?.drawing || 'CC-BY-4.0', ...glb };
}

/** Metres in one square: the grid's cell in m or ft; a plain square counts as 1.5 m. */
export function metresPerSquare(d) {
  const g = d?.grid || {};
  const cell = Number(g.cell) > 0 ? Number(g.cell) : 2;
  return g.unit === 'ft' ? cell * 0.3048 : g.unit === 'square' ? 1.5 : cell;
}
