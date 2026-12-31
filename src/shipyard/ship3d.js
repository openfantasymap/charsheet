// A ship-drawing/1 as a 3D model (three.js): the hull from the kit (each deck's outline extruded and
// stacked, or the kit's solids for the disc-and-nacelles family), the parts' details on its skin
// (engines at the stern, turrets, dishes, bays, the bridge), the openings (airlocks, cargo gates),
// windows along the decks, small details, navigation lights, and procedural textures drawn on a
// canvas at load. Everything comes from the drawing and its model3d parameters, seeded by the
// drawing's id: the same document always makes the same model (no bitmaps, no outside assets).
//
//   buildShip(drawing, opts) → THREE.Group (metres, bow towards +x, up +y, starboard +z)
//   exportGLB(group)         → ArrayBuffer (glTF binary: bow towards +Z, metres, on its keel at y = 0)
//   renderPNG(group, opts)   → data URL of a picture; renderSprite(group, opts) → a top view, north up
//
// Original code (MIT). The idea of a parametric ship generator is common; nothing here comes from
// another generator's code, shapes, textures or parameter files.

import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, CanvasTexture,
  RepeatWrapping, ClampToEdgeWrapping, SRGBColorSpace, Color, ShapeUtils, Vector2, Vector3, Box3, Sprite, SpriteMaterial,
  AdditiveBlending, DoubleSide,
} from './three.bundle.js';
import * as G from './geometry.js';
import { KITS } from './kits.js';
import { frame, skin as skinOf, saucerFoot, hull2Sec, nacRadius, lensT, neckX, podTri } from './spaceframe.js';
import { modelParams, seedOf, rng, metresPerSquare, hash32 } from './model3d.js';
import { PALETTES } from './render.js';

const TILE = 4;              // a texture's tile covers 4 × 4 squares
const DETAIL = {
  low: { seg: 28, rad: 6, tex: 256, greeble: 0.35, stations: 18 },
  medium: { seg: 56, rad: 10, tex: 512, greeble: 1, stations: 30 },
  high: { seg: 96, rad: 16, tex: 1024, greeble: 1.8, stations: 48 },
};
const WORDS = {
  bridge: /bridge|cockpit|helm|pilot|command|flight deck|plancia|comando|cabina di pilotaggio|pilota|timone/i,
  sensor: /sensor|radar|scan|comms|antenna|array|telescope|sensori|comunicazioni|telescopio/i,
  power: /reactor|power|core|fusion|generator|reattore|energia|nucleo|generatore/i,
  shield: /shield|deflector|scud|deflettor/i,
};

// ---------------------------------------------------------------- vectors as arrays

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Two unit vectors square to `n` and to each other. */
function basis(n) {
  const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(t, n));
  return [u, cross(n, u)];
}

// ---------------------------------------------------------------- a batch of triangles (one material)

/** Positions, normals, UVs (and colours) of many shapes, made into one geometry: few draw calls, one mesh per material in a GLB. */
class Batch {
  constructor(colours = false) { this.p = []; this.n = []; this.uv = []; this.c = colours ? [] : null; this.idx = []; }
  get count() { return this.p.length / 3; }
  v(pos, n, uv = [0, 0], col = null) {
    this.p.push(pos[0], pos[1], pos[2]);
    this.n.push(n[0], n[1], n[2]);
    this.uv.push(uv[0], uv[1]);
    if (this.c) this.c.push(...(col || [1, 1, 1]));
    return this.count - 1;
  }
  /** A triangle, turned so that its front faces the way its vertices' normals point. */
  tri(a, b, c) {
    const P = this.p, N = this.n;
    const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], pb = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], pc = [P[c * 3], P[c * 3 + 1], P[c * 3 + 2]];
    const f = cross(sub(pb, pa), sub(pc, pa));
    const nv = [N[a * 3] + N[b * 3] + N[c * 3], N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]];
    if (dot(f, nv) < 0) this.idx.push(a, c, b); else this.idx.push(a, b, c);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  geometry() {
    if (!this.idx.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    if (this.c) g.setAttribute('color', new Float32BufferAttribute(this.c, 3));
    g.setIndex(this.idx);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Appends a batch's triangles to another, its positions and normals mapped (a rotation keeps the faces' turn). */
function mergeBatch(dst, src, P, N) {
  const base = dst.count;
  for (let i = 0; i < src.count; i++) {
    const p = P([src.p[i * 3], src.p[i * 3 + 1], src.p[i * 3 + 2]]), n = N([src.n[i * 3], src.n[i * 3 + 1], src.n[i * 3 + 2]]);
    dst.p.push(p[0], p[1], p[2]); dst.n.push(n[0], n[1], n[2]); dst.uv.push(src.uv[i * 2], src.uv[i * 2 + 1]);
    if (dst.c) dst.c.push(...(src.c ? src.c.slice(i * 3, i * 3 + 3) : [1, 1, 1]));
  }
  for (const k of src.idx) dst.idx.push(base + k);
}

/** A flat rectangle: centre, normal, the "up" of the rectangle on it, width, height. */
function rect(B, c, n, up, w, h, uvBox = null) {
  n = norm(n);
  const u = norm(cross(up, n)), v = cross(n, u);
  const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => add(c, add(mul(u, a * w / 2), mul(v, b * h / 2))));
  const uvs = uvBox ? [[uvBox[0], uvBox[1]], [uvBox[2], uvBox[1]], [uvBox[2], uvBox[3]], [uvBox[0], uvBox[3]]] : [[0, 0], [w / TILE, 0], [w / TILE, h / TILE], [0, h / TILE]];
  const ids = pts.map((p, i) => B.v(p, n, uvs[i]));
  B.quad(...ids);
}

/** A box: centre, half sizes along three unit axes (default x, y, z). Flat faces. */
function box(B, c, half, axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
  for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
    const n = mul(axes[k], s), i = (k + 1) % 3, j = (k + 2) % 3;
    const fc = add(c, mul(axes[k], s * half[k]));
    const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => B.v(add(fc, add(mul(axes[i], a * half[i]), mul(axes[j], b * half[j]))), n, [(a + 1) * half[i] / TILE, (b + 1) * half[j] / TILE]));
    B.quad(...ids);
  }
}

/**
 * A loft: rings of points (each a closed loop, all the same count) joined in order; smooth normals
 * from the neighbours, pointing away from each ring's centre. Ends closed with fans when asked.
 */
function loft(B, rings, { capStart = false, capEnd = false, centre = null, inward = false } = {}) {
  const R = rings.length, N = rings[0].length;
  const cen = rings.map((r) => centre ? centre(r) : mul(r.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / N));
  const ids = [];
  let along = 0;
  for (let i = 0; i < R; i++) {
    if (i) along += len(sub(cen[i], cen[i - 1]));
    const row = [];
    let around = 0;
    for (let j = 0; j < N; j++) {
      const p = rings[i][j];
      const tA = sub(rings[i][(j + 1) % N], rings[i][(j + N - 1) % N]);
      const tL = sub(rings[Math.min(R - 1, i + 1)][j], rings[Math.max(0, i - 1)][j]);
      let n = cross(tA, tL);
      if (len(n) < 1e-9) n = sub(p, cen[i]);
      n = norm(n);
      if (dot(n, sub(p, cen[i])) < 0) n = mul(n, -1);
      if (inward) n = mul(n, -1);
      if (j) around += len(sub(p, rings[i][j - 1]));
      row.push(B.v(p, n, [along / TILE, around / TILE]));
    }
    // the seam: the first point again, with u at the full way round
    const p0 = rings[i][0];
    around += len(sub(p0, rings[i][N - 1]));
    row.push(B.v(p0, [B.n[row[0] * 3], B.n[row[0] * 3 + 1], B.n[row[0] * 3 + 2]], [along / TILE, around / TILE]));
    ids.push(row);
  }
  for (let i = 0; i + 1 < R; i++) for (let j = 0; j < N; j++) B.quad(ids[i][j], ids[i][j + 1], ids[i + 1][j + 1], ids[i + 1][j]);
  const cap = (i, dir) => {
    const c = cen[i], n = norm(dir);
    const ci = B.v(c, n, [0.5, 0.5]);
    const ring = rings[i].map((p) => B.v(p, n, [(p[0] - c[0]) / TILE + 0.5, (p[2] - c[2]) / TILE + 0.5]));
    for (let j = 0; j < N; j++) B.tri(ci, ring[j], ring[(j + 1) % N]);
  };
  if (capStart && R > 1) cap(0, sub(cen[0], cen[1]));
  if (capEnd && R > 1) cap(R - 1, sub(cen[R - 1], cen[R - 2]));
}

/**
 * A prism: rings of a polygon's corners (all the same count) joined in order with flat faces (each
 * face its own four corners and normal), for angular parts; ends closed with fans when asked.
 */
function prism(B, rings, { capStart = false, capEnd = false } = {}) {
  const R = rings.length, N = rings[0].length;
  const cen = rings.map((r) => mul(r.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / N));
  let along = 0;
  for (let i = 0; i + 1 < R; i++) {
    const step = len(sub(cen[i + 1], cen[i]));
    let around = 0;
    for (let j = 0; j < N; j++) {
      const a = rings[i][j], b = rings[i][(j + 1) % N], c = rings[i + 1][(j + 1) % N], d = rings[i + 1][j];
      let n = cross(sub(b, a), sub(d, a));
      if (len(n) < 1e-9) n = cross(sub(c, b), sub(d, b));
      if (len(n) < 1e-9) n = sub(mul(add(a, b), 0.5), cen[i]);
      n = norm(n);
      if (dot(n, sub(mul(add(a, b), 0.5), cen[i])) < 0) n = mul(n, -1);
      const w = len(sub(b, a));
      const ids = [[a, around, along], [b, around + w, along], [c, around + w, along + step], [d, around, along + step]].map(([q, u, v]) => B.v(q, n, [v / TILE, u / TILE]));
      B.quad(...ids);
      around += w;
    }
    along += step;
  }
  const cap = (i, dir) => {
    const c = cen[i], n = norm(dir);
    const ci = B.v(c, n, [0.5, 0.5]);
    const ring = rings[i].map((p) => B.v(p, n, [(p[0] - c[0]) / TILE + 0.5, (p[2] - c[2]) / TILE + 0.5]));
    for (let j = 0; j < N; j++) B.tri(ci, ring[j], ring[(j + 1) % N]);
  };
  if (capStart && R > 1) cap(0, sub(cen[0], cen[1]));
  if (capEnd && R > 1) cap(R - 1, sub(cen[R - 1], cen[R - 2]));
}

/** On an angular section (unit polygon): the top's height at y (`top`), or the half-width at height h (`side`), a touch outside. */
function polyEdge(poly, v, which) {
  let best = which === 'top' ? -Infinity : 0;
  for (let i = 0; i < poly.length; i++) {
    const [ay, ah] = poly[i], [by, bh] = poly[(i + 1) % poly.length];
    if (which === 'top') { if ((ay - v) * (by - v) <= 0 && ay !== by) best = Math.max(best, ah + (bh - ah) * (v - ay) / (by - ay)); }
    else if ((ah - v) * (bh - v) <= 0 && ah !== bh) best = Math.max(best, Math.abs(ay + (by - ay) * (v - ah) / (bh - ah)));
  }
  return (Number.isFinite(best) ? best : 1) * 1.01;
}

/** An ellipse (or superellipse) ring around a centre, in the plane of two axes. */
function ellipseRing(c, ax1, ax2, r1, r2, n, ex = 2) {
  const pts = [];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const k1 = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / ex), k2 = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / ex);
    pts.push(add(c, add(mul(ax1, k1 * r1), mul(ax2, k2 * r2))));
  }
  return pts;
}

/** A cylinder (or cone frustum) from a to b. */
function tube(B, a, b, r0, r1, n, caps = true) {
  const d = norm(sub(b, a)), [u, v] = basis(d);
  loft(B, [ellipseRing(a, u, v, r0, r0, n), ellipseRing(b, u, v, r1, r1, n)], { capStart: caps, capEnd: caps });
}

/** A disc facing `n`, with radial UVs (for the glow's texture). */
function disc(B, c, n, r, seg) {
  n = norm(n);
  const [u, v] = basis(n);
  const ci = B.v(c, n, [0.5, 0.5]);
  const ids = [];
  for (let j = 0; j < seg; j++) {
    const a = (j / seg) * Math.PI * 2;
    ids.push(B.v(add(c, add(mul(u, Math.cos(a) * r), mul(v, Math.sin(a) * r))), n, [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]));
  }
  for (let j = 0; j < seg; j++) B.tri(ci, ids[j], ids[(j + 1) % seg]);
}

/** Half a sphere (a dome) on a point, facing `up`, squashed by `k`. */
function dome(B, c, up, r, seg, k = 1) {
  up = norm(up);
  const [u, v] = basis(up);
  const rings = [];
  const rows = Math.max(3, Math.round(seg / 6));
  for (let i = 0; i <= rows; i++) {
    const t = (i / rows) * Math.PI / 2 * 0.98;
    rings.push(ellipseRing(add(c, mul(up, Math.sin(t) * r * k)), u, v, Math.cos(t) * r, Math.cos(t) * r, seg));
  }
  loft(B, rings, { capStart: true, capEnd: true, centre: () => c });
}

/** An ellipsoid along an axis. */
function ellipsoid(B, c, axis, half, r, seg) {
  axis = norm(axis);
  const [u, v] = basis(axis);
  const rings = [];
  const rows = Math.max(6, Math.round(seg / 3));
  for (let i = 1; i < rows; i++) {
    const t = -Math.PI / 2 + (i / rows) * Math.PI;
    rings.push(ellipseRing(add(c, mul(axis, Math.sin(t) * half)), u, v, Math.cos(t) * r, Math.cos(t) * r, seg));
  }
  loft(B, rings, { capStart: true, capEnd: true, centre: () => c });
}

// ---------------------------------------------------------------- textures, drawn at load

function canvas(size) {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = c.height = size; return c; }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size, size);
  return null;
}

/** A tileable value noise on a size × size lattice (`cells` per side). */
function noise(rand, cells) {
  const g = Array.from({ length: cells * cells }, () => rand());
  const at = (i, j) => g[((j % cells + cells) % cells) * cells + ((i % cells + cells) % cells)];
  return (x, y) => {
    const fx = x * cells, fy = y * cells, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
  };
}

/**
 * The hull's maps for one tile: colour (grey, tinted by the material's colour), roughness and
 * metalness (green, blue) and a normal map from the panel lines. Panels split again and again, each
 * a little lighter or darker; grime and streaks by the weathering.
 */
export function hullTextures(seed, size, weathering = 0.35, normals = true) {
  const c = canvas(size), o = canvas(size);
  if (!c) return null;
  const rand = rng(seed ^ 0x5eed);
  const g = c.getContext('2d'), go = o.getContext('2d');
  const s = size / 256;
  const height = new Float32Array(size * size).fill(1);
  g.fillStyle = '#d2d2d2'; g.fillRect(0, 0, size, size);
  go.fillStyle = 'rgb(255,150,150)'; go.fillRect(0, 0, size, size);
  const panels = [];
  const split = (x, y, w, h, depth) => {
    if (depth > 4 || (depth > 1 && rand() < 0.28) || w < 18 * s || h < 18 * s) { panels.push([x, y, w, h]); return; }
    if (w > h ? rand() < 0.75 : rand() < 0.25) { const k = Math.round(w * (0.3 + rand() * 0.4)); split(x, y, k, h, depth + 1); split(x + k, y, w - k, h, depth + 1); }
    else { const k = Math.round(h * (0.3 + rand() * 0.4)); split(x, y, w, k, depth + 1); split(x, y + k, w, h - k, depth + 1); }
  };
  split(0, 0, size, size, 0);
  for (const [x, y, w, h] of panels) {
    const v = Math.round(200 + (rand() - 0.5) * 34);
    g.fillStyle = `rgb(${v},${v},${v + 2})`;
    g.fillRect(x, y, w, h);
    const rough = Math.round(110 + rand() * 70), metal = Math.round(120 + rand() * 60);
    go.fillStyle = `rgb(255,${rough},${metal})`;
    go.fillRect(x, y, w, h);
  }
  // panel lines (recessed) and rivets
  const line = Math.max(1, Math.round(s * 1.2));
  g.fillStyle = 'rgba(40,44,50,0.55)';
  go.fillStyle = 'rgb(255,215,60)';
  for (const [x, y, w, h] of panels) {
    g.fillRect(x, y, w, line); g.fillRect(x, y, line, h);
    go.fillRect(x, y, w, line); go.fillRect(x, y, line, h);
    for (let yy = y; yy < y + line && yy < size; yy++) for (let xx = x; xx < x + w && xx < size; xx++) height[yy * size + xx] = 0;
    for (let xx = x; xx < x + line && xx < size; xx++) for (let yy = y; yy < y + h && yy < size; yy++) height[yy * size + xx] = 0;
    if (w > 40 * s && rand() < 0.45) {
      g.fillStyle = 'rgba(60,64,70,0.45)';
      for (let k = 1; k < Math.floor(w / (9 * s)); k++) {
        const rx = Math.round(x + k * 9 * s), ry = Math.round(y + 4 * s);
        g.fillRect(rx, ry, line, line);
        if (ry < size && rx < size) height[ry * size + rx] = 1.5;
      }
      g.fillStyle = 'rgba(40,44,50,0.55)';
    }
  }
  // grime: noise and streaks downwards (v grows towards the keel on the walls)
  if (weathering > 0) {
    const nz = noise(rand, 8), nz2 = noise(rand, 32);
    const img = g.getImageData(0, 0, size, size), d = img.data;
    const om = go.getImageData(0, 0, size, size), od = om.data;
    // streaks: a mask of short dark runs downwards
    const streak = new Float32Array(size * size);
    const runs = Math.round(10 + 30 * weathering), sw = Math.max(1, Math.round(1.2 * s));
    for (let k = 0; k < runs; k++) {
      const sx = Math.floor(rand() * size), sy = Math.floor(rand() * size), sl = Math.round((6 + rand() * 40) * s), str = 0.4 + rand() * 0.6;
      for (let dy = 0; dy < sl; dy++) for (let dx = 0; dx < sw; dx++) streak[((sy + dy) % size) * size + ((sx + dx) % size)] += str * (1 - dy / sl) * 0.5;
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let dirt = Math.max(0, nz(u, v) * 0.7 + nz2(u, v) * 0.3 - 0.45) * 1.8 + streak[y * size + x];
      dirt = Math.min(1, dirt * weathering);
      const i = (y * size + x) * 4, f = 1 - dirt * 0.38;
      d[i] *= f; d[i + 1] *= f * 0.99; d[i + 2] *= f * 0.97;
      od[i + 1] = Math.min(255, od[i + 1] + dirt * 70);
      od[i + 2] = Math.max(0, od[i + 2] - dirt * 60);
    }
    g.putImageData(img, 0, 0);
    go.putImageData(om, 0, 0);
  }
  const out = { map: tex(c, true), orm: tex(o, false) };
  if (normals) {
    const n = canvas(size), gn = n.getContext('2d'), img = gn.createImageData(size, size), d = img.data;
    const H = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * 1.6, dy = (H(x, y + 1) - H(x, y - 1)) * 1.6;
      const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
      d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
    gn.putImageData(img, 0, 0);
    out.normal = tex(n, false);
  }
  return out;
}

/** Windows: four panes side by side (warm, cool, dim, dark), framed. */
export function windowTexture(size = 128) {
  const c = canvas(size);
  if (!c) return null;
  const g = c.getContext('2d'), w = size / 4;
  const panes = [['#fff3d6', '#ffd48a'], ['#e8f4ff', '#a8d0ff'], ['#8a7a5c', '#4a4232'], ['#1a1c20', '#0c0d10']];
  panes.forEach(([a, b], i) => {
    const gr = g.createLinearGradient(0, 0, 0, size);
    gr.addColorStop(0, a); gr.addColorStop(1, b);
    g.fillStyle = '#101216'; g.fillRect(i * w, 0, w, size);
    g.fillStyle = gr; g.fillRect(i * w + w * 0.12, size * 0.14, w * 0.76, size * 0.72);
  });
  return tex(c, true, false);
}

/** The glow of engines and lamps: bright in the middle, a ring, darker towards the rim. */
export function glowTexture(size = 128) {
  const c = canvas(size);
  if (!c) return null;
  const g = c.getContext('2d'), r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, '#f0f0f0'); gr.addColorStop(0.6, '#b0b0b0'); gr.addColorStop(0.85, '#5a5a5a'); gr.addColorStop(1, '#303030');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return tex(c, true, false);
}

/** A soft round sprite for the glow behind the engines (the viewer's and the map's, not the GLB's). */
function plumeTexture(size = 64) {
  const c = canvas(size);
  if (!c) return null;
  const g = c.getContext('2d'), r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return tex(c, true, false);
}

function tex(c, srgb, repeat = true) {
  const t = new CanvasTexture(c);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- materials

const texCache = new Map();
function materials(mp, seed, detail, useTextures) {
  const D = DETAIL[detail];
  let T = null;
  if (useTextures) {
    const k = `${seed}|${D.tex}|${mp.weathering}`;
    if (!texCache.has(k)) {
      if (texCache.size > 6) texCache.clear();
      texCache.set(k, { hull: hullTextures(seed, D.tex, mp.weathering, detail !== 'low'), win: windowTexture(128), glow: glowTexture(128), plume: plumeTexture(64) });
    }
    T = texCache.get(k);
    if (!T.hull) T = null;
  }
  const P = mp.palette;
  const surface = (colour, metal, rough) => new MeshStandardMaterial({
    color: new Color(colour), metalness: metal, roughness: rough,
    ...(T ? { map: T.hull.map, roughnessMap: T.hull.orm, metalnessMap: T.hull.orm, ...(T.hull.normal ? { normalMap: T.hull.normal } : {}) } : {}),
  });
  const m = {
    hull: surface(P.hull, 0.45, 0.62),
    accent: surface(P.accent, 0.35, 0.55),
    dark: new MeshStandardMaterial({ color: new Color('#22262c'), metalness: 0.3, roughness: 0.85 }),
    glow: new MeshStandardMaterial({ color: new Color('#0d0f12'), emissive: new Color(P.glow), emissiveIntensity: 2.2, roughness: 0.4, metalness: 0, ...(T ? { emissiveMap: T.glow } : {}) }),
    window: new MeshStandardMaterial({ color: new Color('#0d0f12'), emissive: new Color(P.window), emissiveIntensity: 1.6, roughness: 0.3, metalness: 0, ...(T ? { emissiveMap: T.win } : {}) }),
    lights: new MeshBasicMaterial({ vertexColors: true }),
  };
  m.hull.name = 'hull'; m.accent.name = 'accent'; m.dark.name = 'dark'; m.glow.name = 'glow'; m.window.name = 'window'; m.lights.name = 'lights';
  return { m, T };
}

// ---------------------------------------------------------------- the hull of a kit of outlines

/** Rings with their depth (even: an outline, odd: a hole) and the holes of each outline. */
function nestRings(rings) {
  const depth = rings.map((r, i) => rings.reduce((n, o, j) => n + (j !== i && G.inside(r[0][0], r[0][1], [o]) ? 1 : 0), 0));
  const outs = rings.map((r, i) => ({ r, d: depth[i], holes: [] })).filter((x) => x.d % 2 === 0);
  rings.forEach((r, i) => {
    if (depth[i] % 2 === 0) return;
    const host = outs.filter((o) => o.d === depth[i] - 1 && G.inside(r[0][0], r[0][1], [o.r]))[0];
    if (host) host.holes.push(r);
  });
  return outs;
}

/** Each corner of a ring: its two edges' normals towards the outside of the hull (even-odd over all rings). */
function ringNormals(ring, all) {
  const n = ring.length, out = [];
  let area = 0;
  for (let i = 0; i < n; i++) { const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % n]; area += x0 * y1 - x1 * y0; }
  // the left of an edge for a positive area is its inside; find which side the material is
  const [a, b] = [ring[0], ring[1]];
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey) || 1;
  const leftIn = G.inside(mx - ey / el * 0.02, my + ex / el * 0.02, all);
  void area;
  for (let i = 0; i < n; i++) {
    const p = ring[i], q = ring[(i + 1) % n];
    const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
    // outward = away from the material
    out.push(leftIn ? [dy / l, -dx / l] : [-dy / l, dx / l]);
  }
  return out;
}

/**
 * A slab of the hull between two heights: walls along the rings with a chamfered or rounded edge
 * at the bottom and the top (`bot`, `top`: {h: inset, v: height, round}), and flat caps.
 */
function slab(B, rings, y0, y1, bot, top, seg) {
  const all = rings;
  for (const ring of rings) {
    const n = ring.length, en = ringNormals(ring, all);
    // corners: smooth (one column) or sharp (two)
    const cols = [];
    for (let i = 0; i < n; i++) {
      const nPrev = en[(i + n - 1) % n], nNext = en[i];
      const c = nPrev[0] * nNext[0] + nPrev[1] * nNext[1];
      const mid = [nPrev[0] + nNext[0], nPrev[1] + nNext[1]], ml = Math.hypot(mid[0], mid[1]) || 1;
      const miter = [mid[0] / ml, mid[1] / ml], cosH = Math.max(0.35, miter[0] * nNext[0] + miter[1] * nNext[1]);
      const offset = (d) => [ring[i][0] - miter[0] * d / cosH, ring[i][1] - miter[1] * d / cosH];
      if (c > 0.77) cols.push({ i, ins: [miter], offset });
      else cols.push({ i, ins: [nPrev, nNext], offset });
    }
    // the profile: bands of rows [inset, y, normal-out, normal-up]
    const bands = [];
    const edge = (e, atTop) => {
      const rows = [];
      const steps = e.round ? Math.max(2, Math.round(seg / 14)) : 1;
      for (let k = 0; k <= steps; k++) {
        const t = (k / steps) * Math.PI / 2;    // 0 at the wall, pi/2 at the cap
        const ins = e.round ? e.h * (1 - Math.cos(t)) : e.h * (k / steps);
        const y = atTop ? y1 - e.v + (e.round ? e.v * Math.sin(t) : e.v * (k / steps)) : y0 + e.v - (e.round ? e.v * Math.sin(t) : e.v * (k / steps));
        const nn = e.round ? [Math.cos(t) / Math.max(e.h, 1e-3), Math.sin(t) / Math.max(e.v, 1e-3)] : [e.v, e.h];
        const l = Math.hypot(nn[0], nn[1]) || 1;
        rows.push([ins, y, nn[0] / l, (atTop ? 1 : -1) * nn[1] / l]);
      }
      return rows;
    };
    if (bot.v > 0) bands.push(edge(bot, false).reverse());
    bands.push([[0, y0 + bot.v, 1, 0], [0, y1 - top.v, 1, 0]]);
    if (top.v > 0) bands.push(edge(top, true));
    let along = 0;
    const colAlong = [];
    for (let i = 0; i < n; i++) { colAlong.push(along); along += Math.hypot(ring[(i + 1) % n][0] - ring[i][0], ring[(i + 1) % n][1] - ring[i][1]); }
    for (const band of bands) {
      // per column and per normal: one vertex per row
      const vid = cols.map((col) => col.ins.map((nh) => band.map(([ins, y, no, nu]) => {
        const [x, z] = col.offset(ins);
        return B.v([x, y, z], [nh[0] * no, nu, nh[1] * no], [colAlong[col.i] / TILE, y / TILE]);
      })));
      for (let i = 0; i < n; i++) {
        const a = vid[i][vid[i].length - 1], b = vid[(i + 1) % n][0];
        for (let r = 0; r + 1 < band.length; r++) B.quad(a[r], b[r], b[r + 1], a[r + 1]);
      }
    }
  }
  // caps at the insets of the edges
  const offRing = (ring, d) => {
    if (d <= 0) return ring;
    const n = ring.length, en = ringNormals(ring, all);
    return ring.map((p, i) => {
      const a = en[(i + n - 1) % n], b = en[i], mid = [a[0] + b[0], a[1] + b[1]], ml = Math.hypot(mid[0], mid[1]) || 1;
      const m = [mid[0] / ml, mid[1] / ml], cosH = Math.max(0.35, m[0] * b[0] + m[1] * b[1]);
      return [p[0] - m[0] * d / cosH, p[1] - m[1] * d / cosH];
    });
  };
  for (const [y, inset, up] of [[y1, top.h, 1], [y0, bot.h, -1]]) {
    for (const o of nestRings(rings)) {
      const contour = offRing(o.r, inset).map(([x, z]) => new Vector2(x, z));
      const holes = o.holes.map((h) => offRing(h, inset).map(([x, z]) => new Vector2(x, z)));
      const faces = ShapeUtils.triangulateShape(contour, holes);
      const pts = contour.concat(...holes);
      const ids = pts.map((p) => B.v([p.x, y, p.y], [0, up, 0], [p.x / TILE, p.y / TILE]));
      for (const [a, b, c] of faces) B.tri(ids[a], ids[b], ids[c]);
    }
  }
}

/** Rings scaled about a centre (x by sx, the beam by sz), for ridges and keels. */
const scaleRings = (rings, cx, cz, sx, sz, dx = 0) => rings.map((r) => r.map(([x, z]) => [cx + (x - cx) * sx + dx, cz + (z - cz) * sz]));

// ---------------------------------------------------------------- the model

/**
 * The 3D model of a drawing. opts: {textures: true, detail (overrides the drawing's), xray: false,
 * plumes: true, origin: 'centre' | 'keel'}. Returns a Group in metres (bow +x, up +y, starboard +z;
 * centred on its box, or with 'keel' its lowest point at y = 0, centred in plan), with userData
 * {metres, mps, triangles, seed, origin, nozzles, parts}.
 */
export function buildShip(drawing, opts = {}) {
  const d = G.normalize(drawing);
  const mp = modelParams(d);
  const detail = DETAIL[opts.detail] ? opts.detail : mp.detail;
  const D = DETAIL[detail];
  const seed = seedOf(d);
  const rand = rng(seed);
  const H = G.hull(d);
  const kit = KITS[d.kit.id];
  const solids = !!H.sections;
  const dh = H.params.deckHeight || 1.5;
  const { m, T } = materials(mp, seed, detail, opts.textures !== false);
  const B = { hull: new Batch(), accent: new Batch(), dark: new Batch(), glow: new Batch(), window: new Batch(), lights: new Batch(true) };
  const xray = new Map();     // kind → Batch
  const occupied = [];        // [x, z, r]: places taken on the skin (no small details there)
  const nozzles = [];
  const decks = d.decks.slice().sort((a, b) => a.id - b.id);
  const mainIdx = Math.max(0, decks.findIndex((x) => x.id === G.mainDeck(d)));
  // a deck's band of heights
  const band = (id) => {
    if (solids) { const lv = G.deckLevel(d, id); return [lv - dh / 2, lv + dh / 2]; }
    const r = decks.findIndex((x) => x.id === id) - mainIdx;
    return [r * dh, (r + 1) * dh];
  };
  const stackTop = solids ? 0 : (decks.length - mainIdx) * dh, stackBottom = solids ? 0 : -mainIdx * dh;
  const fr = solids ? frame(H.params) : null;
  const tail = !!(fr && fr.tail);
  // kit space (solids) to the model's: x, height, beam
  const K = (x, yb, h) => [x + H.ox, h, yb + H.oy];
  /** The skin over and under a point of the plan (grid squares), or null. */
  const skin = (x, z) => {
    if (solids) return skinOf(fr, x - H.ox, z - H.oy);
    return G.inside(x, z, H.rings) ? { top: stackTop, bottom: stackBottom } : null;
  };
  /** Whether a point (grid x, z at height y) is inside the hull. */
  const fields = new Map();
  const fieldAt = (y) => { const k = Math.round(y * 1000); if (!fields.has(k)) fields.set(k, kit.sectionField(H.params, y)); return fields.get(k); };
  const solidAt = (x, z, y) => {
    if (solids) return fieldAt(y)(x - H.ox, z - H.oy) < 0;
    return y >= stackBottom && y <= stackTop && G.inside(x, z, H.rings);
  };
  /** The hull's wall between a point inside and a point outside at one height (bisection). */
  const wall = (pin, pout, y) => {
    let a = pin, b = pout;
    for (let k = 0; k < 18; k++) { const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (solidAt(mid[0], mid[1], y)) a = mid; else b = mid; }
    return a;
  };

  // ---- the hull
  if (!solids) {
    const kid = d.kit.id;
    const outer = { wedge: [0.3, 0.32, false], needle: [0.32, 0.34, true], cruiser: [0.26, 0.26, false], hauler: [0.12, 0.14, false], 'lifting-body': [0.9, 0.62, true], ring: [0.42, 0.42, true], dart: [0.45, 0.4, true], tower: [0.3, 0.3, false], platform: [0.2, 0.22, false] }[kid.split('/')[1]] || [0.25, 0.25, false];
    const ev = Math.min(outer[1], dh * 0.45), eh = Math.min(outer[0], 1.2);
    const groove = { h: 0.07, v: 0.07, round: false };
    decks.forEach((dk, i) => {
      const [y0, y1] = band(dk.id);
      const isBot = i === 0, isTop = i === decks.length - 1;
      slab(B.hull, H.rings, y0, y1, isBot ? { h: eh, v: ev, round: outer[2] } : groove, isTop ? { h: eh, v: ev, round: outer[2] } : groove, D.seg);
    });
    const W = H.w, cz = H.h / 2;
    const ridge = (sx, sz, hgt, dx, below = false) => {
      const rr = scaleRings(H.rings, W / 2, cz, sx, sz, dx);
      const y = below ? stackBottom - hgt + 0.02 : stackTop - 0.02;
      slab(B.hull, rr, y, y + hgt, below ? { h: hgt * 0.6, v: hgt * 0.7, round: true } : { h: 0.05, v: 0.05, round: false }, below ? { h: 0.05, v: 0.05, round: false } : { h: hgt * 0.6, v: hgt * 0.7, round: true }, D.seg);
    };
    if (kid === 'generic/wedge') { ridge(0.72, 0.42, dh * 0.42, -W * 0.06); ridge(0.6, 0.3, dh * 0.3, -W * 0.08, true); }
    if (kid === 'generic/needle') {
      ridge(0.86, 0.26, dh * 0.36, -W * 0.02);
      const tipX = Math.max(...H.rings[0].map((p) => p[0]));
      const ym = (stackTop + stackBottom) / 2;
      tube(B.hull, [tipX - 0.5, ym, cz], [tipX + W * 0.1, ym, cz], 0.14, 0.04, 10);
      lamp(B, [tipX + W * 0.1 + 0.05, ym, cz], [1, 0.95, 0.8], 0.06);
    }
    if (kid === 'generic/cruiser') {
      ridge(0.8, 0.36, dh * 0.3, 0);
      const x0 = W * 0.56, x1 = W * 0.7, hw = Math.max(0.8, H.h * 0.12);
      slab(B.hull, [[[x0, cz - hw], [x1, cz - hw * 0.7], [x1, cz + hw * 0.7], [x0, cz + hw]]], stackTop + dh * 0.2, stackTop + dh * 1.15, { h: 0.05, v: 0.05, round: false }, { h: 0.25, v: 0.25, round: false }, D.seg);
      occupied.push([(x0 + x1) / 2, cz, hw * 1.6]);
    }
    if (kid === 'generic/hauler') haulerPods(d, H, B, stackTop, dh, rand, occupied, mp);
    if (kid === 'generic/lifting-body') liftingWings(H, B, stackBottom, dh, D.seg);
    if (kid === 'generic/dart') ridge(0.78, 0.3, dh * 0.35, -W * 0.03);
    if (kid === 'generic/tower') towerParts(H, B, stackTop, stackBottom, D, nozzles, mp);
    if (kid === 'generic/platform') platformParts(H, B, stackTop, stackBottom, dh, D, occupied);
    if (kid === 'generic/ring') {
      const cx = W / 2, hubR = Math.min(H.params.hub, H.params.diameter / 2 - H.params.ring - 2) * 0.55;
      tube(B.hull, [cx, stackBottom - dh * 1.2, cz], [cx, stackTop + dh * 1.6, cz], Math.max(0.6, hubR), Math.max(0.4, hubR * 0.7), D.seg);
      tube(B.accent, [cx, stackTop + dh * 1.6, cz], [cx, stackTop + dh * 3, cz], 0.12, 0.05, 8);
      occupied.push([cx, cz, Math.max(1, hubR * 1.5)]);
    }
  } else if (!tail) {
    solidsBody(fr, K, B, D, H.params, occupied, nozzles, rand);
  } else {
    // a tail-sitter: the solids made as usual (kit x, h, y as the model's x, y, z), then stood on
    // their stern by a half turn: kit (x, y, h) to model (h, x, -y), moved onto the plan's squares
    const B0 = Object.fromEntries(Object.keys(B).map((k) => [k, new Batch(k === 'lights')]));
    const nz0 = [];
    solidsBody(fr, (x, yb, h) => [x, h, yb], B0, D, H.params, [], nz0, rand);
    const P = ([x, y, z]) => [y + H.ox, x, -z + H.oy], Nv = ([x, y, z]) => [y, x, -z];
    for (const k of Object.keys(B)) mergeBatch(B[k], B0[k], P, Nv);
    for (const n of nz0) nozzles.push({ ...n, pos: P(n.pos), dir: Nv(n.dir) });
  }

  // ---- the parts' details
  const bridgeDone = { done: solids || d.kit.id === 'generic/ring' || d.kit.id === 'generic/tower' };
  const partsInfo = [];
  const engines = d.parts.filter((p) => p.kind === 'engine');
  for (const p of d.parts) {
    const xs = p.rects.flatMap(([x, , w]) => [x, x + w]), zs = p.rects.flatMap(([, y, , h]) => [y, y + h]);
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), bz0 = Math.min(...zs), bz1 = Math.max(...zs);
    const big = p.rects.slice().sort((a, b) => b[2] * b[3] - a[2] * a[3])[0];
    const cx = big[0] + big[2] / 2, cz = big[1] + big[3] / 2;
    const [y0, y1] = band(p.deck), ym = (y0 + y1) / 2;
    const area = G.area(p), label = String(p.label || '');
    partsInfo.push({ id: p.id, kind: p.kind, deck: p.deck, box: [bx0, y0, bz0, bx1, y1, bz1] });
    // the rooms inside, for the x-ray view
    if (opts.xray) {
      if (!xray.has(p.kind)) xray.set(p.kind, new Batch());
      for (const [x, z, w, h] of p.rects) box(xray.get(p.kind), [x + w / 2, ym, z + h / 2], [w / 2 - 0.06, (y1 - y0) / 2 - 0.08, h / 2 - 0.06]);
    }
    const sk = skin(cx, cz);
    const side = sk ? (sk.top - ym <= ym - sk.bottom ? 1 : -1) : 1;
    const at = sk ? [cx, side > 0 ? sk.top : sk.bottom, cz] : null;
    const r = clamp(Math.min(big[2], big[3]) * 0.38, 0.3, 1.3);
    if (p.kind === 'engine') { if (!tail) nozzleFor(p, d, ym, dh, B, mp, nozzles, wall, solidAt, D); continue; }
    if (!at) continue;
    // a tail-sitter's skin over a deck is its bow or its stern: details only on the decks next to them
    if (tail && Math.min(Math.abs(sk.top - y1), Math.abs(y0 - sk.bottom)) >= dh * 1.2) continue;
    if (p.kind === 'station' && !bridgeDone.done && (WORDS.bridge.test(label) || p === frontmost(d.parts.filter((q) => q.kind === 'station')))) {
      const sk2 = skin(cx, cz);
      if (sk2) { bridgeBlister(B, [cx, sk2.top, cz], Math.max(1, big[2] * 0.6), Math.max(0.8, big[3] * 0.45), dh, D.seg); occupied.push([cx, cz, 1.6]); bridgeDone.done = true; }
      continue;
    }
    if (p.kind === 'weapon') {
      if (area >= 6) launcher(B, at, side, big, rand); else turret(B, at, side, r, rand, D.seg);
      occupied.push([cx, cz, r * 1.8]);
      continue;
    }
    if (WORDS.sensor.test(label)) { sensorDish(B, at, side, r * 1.3, D.seg); occupied.push([cx, cz, r * 1.8]); continue; }
    if (WORDS.shield.test(label)) { dome(B.glow, at, [0, side, 0], r * 0.8, D.seg, 0.7); dome(B.accent, add(at, [0, -side * 0.05, 0]), [0, side, 0], r * 1.05, D.seg, 0.25); occupied.push([cx, cz, r * 1.4]); continue; }
    if (WORDS.power.test(label) && side > 0) { radiators(B, at, big, rand); occupied.push([cx, cz, Math.max(big[2], big[3]) * 0.6]); continue; }
    if (p.kind === 'system' || p.kind === 'module') {
      const near = Math.min(Math.abs(sk.top - y1), Math.abs(y0 - sk.bottom)) < dh * 1.2;
      if (!near) continue;
      if (rand() < 0.5) sensorDish(B, at, side, r, D.seg);
      else box(B.hull, add(at, [0, side * 0.12, 0]), [big[2] * 0.36, 0.14, big[3] * 0.32]);
      occupied.push([cx, cz, r * 1.6]);
      continue;
    }
    if (p.kind === 'cargo') {
      const near = Math.min(Math.abs(sk.top - y1), Math.abs(y0 - sk.bottom)) < dh * 1.2;
      if (!near) continue;
      const y = (side > 0 ? sk.top : sk.bottom) + side * 0.02;
      rect(B.dark, [cx, y, cz], [0, side, 0], [1, 0, 0], big[3] * 0.7, big[2] * 0.7);
      for (const off of [-1, 1]) rect(B.accent, [cx + off * big[2] * 0.36, y + side * 0.01, cz], [0, side, 0], [1, 0, 0], big[3] * 0.72, 0.12);
      occupied.push([cx, cz, Math.max(big[2], big[3]) * 0.5]);
    }
  }
  // no engine drawn: a pair at the stern of the main deck (not for a station)
  if (!engines.length && !solids && !['generic/ring', 'generic/tower', 'generic/platform'].includes(d.kit.id)) {
    const [y0, y1] = band(decks[mainIdx].id);
    const cz = H.h / 2, gap = Math.max(0.8, H.h * 0.16);
    const rows = H.h >= 7 ? [cz - gap, cz + gap] : [cz];
    for (const z of rows) {
      const xs = [...H.cells].map((c) => c.split(',').map(Number)).filter(([, y]) => Math.abs(y + 0.5 - z) < 0.6).map(([x]) => x);
      if (!xs.length) continue;
      const x0 = Math.min(...xs);
      const p = wall([x0 + 0.8, z], [x0 - 2, z], (y0 + y1) / 2);
      nozzle(B, [p[0], (y0 + y1) / 2, z], [-1, 0, 0], Math.min(dh * 0.38, 0.9), mp.engine, D.seg, nozzles);
    }
  }
  if (!bridgeDone.done) {
    // a bridge on the top deck, two thirds forward on the keel line
    const cz = H.h / 2;
    for (const f of [0.72, 0.62, 0.8, 0.5]) {
      const x = H.w * f, sk = skin(x, cz);
      if (sk) { bridgeBlister(B, [x, sk.top, cz], Math.max(1.2, H.w * 0.06), Math.max(0.9, H.h * 0.12), dh, D.seg); occupied.push([x, cz, 1.8]); break; }
    }
  }

  // ---- the openings
  const gates = [];
  for (const o of d.openings || []) {
    const [a, b] = G.edgeCells(o);
    const deckCells = G.deckHull(d, o.s).cells;
    const ina = deckCells.has(a.join(',')), inb = deckCells.has(b.join(','));
    if (ina === inb) continue;
    const pin = ina ? [a[0] + 0.5, a[1] + 0.5] : [b[0] + 0.5, b[1] + 0.5], pout = ina ? [b[0] + 0.5, b[1] + 0.5] : [a[0] + 0.5, a[1] + 0.5];
    const [y0, y1] = band(o.s), ym = (y0 + y1) / 2;
    const w = wall(pin, pout, ym), n = norm([pout[0] - pin[0], 0, pout[1] - pin[1]]);
    const pos = [w[0], ym, w[1]];
    if (o.t === 'airlock') {
      tube(B.hull, sub(pos, mul(n, 0.2)), add(pos, mul(n, 0.35)), 0.42, 0.42, 16);
      tube(B.accent, add(pos, mul(n, 0.3)), add(pos, mul(n, 0.42)), 0.5, 0.5, 16);
      disc(B.dark, add(pos, mul(n, 0.425)), n, 0.3, 16);
      lamp(B, add(pos, [0, 0.62, 0]), [1, 0.85, 0.4], 0.07);
    } else if (o.t === 'window') {
      rect(B.window, add(pos, mul(n, 0.03)), n, [0, 1, 0], 0.8, Math.min(0.5, (y1 - y0) * 0.4), [0, 0, 0.25, 1]);
    } else if (o.t === 'gate') {
      gates.push({ pos, n, h: (y1 - y0) * 0.78 });
    }
  }
  // cargo gates side by side make one door
  const used = new Set();
  gates.forEach((g, i) => {
    if (used.has(i)) return;
    const run = [g];
    used.add(i);
    let grown = true;
    while (grown) {
      grown = false;
      gates.forEach((q, j) => { if (!used.has(j) && dot(q.n, g.n) > 0.9 && Math.abs(q.pos[1] - g.pos[1]) < 0.1 && run.some((r) => len(sub(r.pos, q.pos)) < 1.3)) { run.push(q); used.add(j); grown = true; } });
    }
    const c = mul(run.reduce((a, q) => add(a, q.pos), [0, 0, 0]), 1 / run.length);
    const along = norm(cross([0, 1, 0], g.n)), span = run.reduce((m2, q) => Math.max(m2, Math.abs(dot(sub(q.pos, c), along))), 0) * 2 + 1;
    rect(B.dark, add(c, mul(g.n, 0.03)), g.n, [0, 1, 0], span * 0.92, g.h);
    rect(B.glow, add(add(c, mul(g.n, 0.04)), [0, -g.h / 2 + 0.05, 0]), g.n, [0, 1, 0], span * 0.92, 0.07, [0.45, 0.45, 0.55, 0.55]);
    for (const s of [-1, 1]) rect(B.accent, add(add(c, mul(g.n, 0.035)), mul(along, s * span * 0.48)), g.n, [0, 1, 0], 0.1, g.h * 1.04);
  });

  // ---- windows along every deck
  windows(d, B, band, solidAt, rand, mp.windows, solids, tail);

  // ---- small details on the skin
  greebles(d, H, B, skin, rand, mp.greebles * D.greeble, occupied);

  // ---- navigation lights: port red, starboard green, white at the stern
  navLights(H, B, skin);

  // ---- meshes
  const ship = new Group();
  ship.name = String(d.name || 'ship');
  for (const [k, b] of Object.entries(B)) {
    const g = b.geometry();
    if (!g) continue;
    const mesh = new Mesh(g, m[k]);
    mesh.name = k;
    ship.add(mesh);
  }
  if (opts.xray) {
    m.hull.transparent = m.accent.transparent = true;
    m.hull.opacity = m.accent.opacity = 0.18;
    m.hull.depthWrite = m.accent.depthWrite = false;
    for (const [kind, b] of xray) {
      const mesh = new Mesh(b.geometry(), new MeshStandardMaterial({ color: new Color(PALETTES.light.kind[kind] || '#888'), roughness: 0.6, metalness: 0, transparent: true, opacity: 0.85 }));
      mesh.name = 'room:' + kind;
      mesh.userData.noExport = true;
      ship.add(mesh);
    }
  }
  // the glow behind the engines: sprites for the screen, never in a GLB
  if (opts.plumes !== false && T?.plume) {
    for (const nz of nozzles) {
      const s = new Sprite(new SpriteMaterial({ map: T.plume, color: new Color(mp.palette.glow), blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 }));
      s.position.set(...add(nz.pos, mul(nz.dir, nz.r * 0.9)));
      s.scale.setScalar(nz.r * 3.2);
      s.userData.noExport = true;
      s.name = 'plume';
      ship.add(s);
    }
  }
  // centred on its box (rooms and sprites aside), or on its keel (the lowest point at 0, centred in plan), in metres
  const bbox = new Box3();
  ship.children.forEach((c) => { if (!c.userData.noExport && c.geometry) bbox.expandByObject(c); });
  const centre = bbox.getCenter(new Vector3()), size = bbox.getSize(new Vector3());
  const origin = opts.origin === 'keel' ? 'keel' : 'centre';
  const anchor = [centre.x, origin === 'keel' ? bbox.min.y : centre.y, centre.z];
  ship.position.set(-anchor[0], -anchor[1], -anchor[2]);
  const root = new Group();
  root.name = ship.name;
  root.add(ship);
  const mps = metresPerSquare(d);
  root.scale.setScalar(mps);
  let triangles = 0;
  ship.children.forEach((c) => { if (c.geometry?.index && !c.userData.noExport) triangles += c.geometry.index.count / 3; });
  root.userData = {
    format: 'starships/3d', drawingId: d.id, seed, detail, mps,
    metres: { length: +(size.x * mps).toFixed(2), height: +(size.y * mps).toFixed(2), beam: +(size.z * mps).toFixed(2) },
    origin, anchor, triangles,
    nozzles: nozzles.map((n) => ({ pos: sub(n.pos, anchor), dir: n.dir, r: n.r })),
    parts: partsInfo.map((p) => ({ ...p, box: [p.box[0] - anchor[0], p.box[1] - anchor[1], p.box[2] - anchor[2], p.box[3] - anchor[0], p.box[4] - anchor[1], p.box[5] - anchor[2]] })),
  };
  return root;
}

const frontmost = (ps) => ps.slice().sort((a, b) => Math.max(...b.rects.map((r) => r[0] + r[2])) - Math.max(...a.rects.map((r) => r[0] + r[2])))[0];

// ---------------------------------------------------------------- details

function nozzle(B, pos, dir, r, style, seg, list) {
  dir = norm(dir);
  const n = Math.max(10, Math.round(seg / 3));
  if (style === 'slot') {
    const up = [0, 1, 0];
    box(B.dark, add(pos, mul(dir, 0.2)), [0.25, r * 0.45, r * 1.3], [dir, up, norm(cross(dir, up))]);
    rect(B.glow, add(pos, mul(dir, 0.46)), dir, up, r * 2.3, r * 0.6, [0.3, 0.45, 0.7, 0.55]);
  } else if (style === 'ring') {
    tube(B.accent, sub(pos, mul(dir, 0.1)), add(pos, mul(dir, r * 0.5)), r * 0.95, r * 1.05, n);
    disc(B.glow, add(pos, mul(dir, r * 0.51)), dir, r * 0.85, n);
    disc(B.dark, add(pos, mul(dir, r * 0.52)), dir, r * 0.4, n);
  } else {
    tube(B.dark, sub(pos, mul(dir, 0.1)), add(pos, mul(dir, r * 0.9)), r * 0.7, r, n, false);
    disc(B.glow, add(pos, mul(dir, r * 0.5)), dir, r * 0.78, n);
    tube(B.accent, add(pos, mul(dir, r * 0.8)), add(pos, mul(dir, r * 0.95)), r * 1.02, r * 1.06, n, false);
  }
  list.push({ pos: add(pos, mul(dir, r * 0.6)), dir, r });
}

/** An engine part: nozzles at the stern of its rows, on its deck. */
function nozzleFor(p, d, ym, dh, B, mp, list, wall, solidAt, D) {
  const cells = G.deckHull(d, p.deck).cells;
  const zs = p.rects.flatMap(([, y, , h]) => [y, y + h]), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const rows = z1 - z0, count = clamp(Math.round(rows / 2.5), 1, 3), r = clamp(Math.min(rows / count / 2 * 0.85, dh * 0.42), 0.25, 1.6);
  for (let k = 0; k < count; k++) {
    const z = z0 + (k + 0.5) * rows / count;
    const xs = [...cells].map((c) => c.split(',').map(Number)).filter(([, y]) => y <= z && y + 1 > z).map(([x]) => x);
    if (!xs.length) continue;
    const x0 = Math.min(...xs);
    const pt = wall([x0 + 0.7, z], [x0 - 3, z], ym);
    if (!solidAt(pt[0] + 0.05, pt[1], ym)) continue;
    nozzle(B, [pt[0], ym, pt[1]], [-1, 0, 0], r, mp.engine, D.seg, list);
  }
}

function turret(B, at, side, r, rand, seg) {
  const up = [0, side, 0], n = Math.max(10, Math.round(seg / 3));
  tube(B.accent, at, add(at, mul(up, r * 0.35)), r, r * 0.9, n);
  const top = add(at, mul(up, r * 0.35));
  box(B.hull, add(top, mul(up, r * 0.28)), [r * 0.7, r * 0.28, r * 0.55]);
  const barrels = 1 + Math.floor(rand() * 3), sp = r * 0.32;
  for (let i = 0; i < barrels; i++) {
    const z = (i - (barrels - 1) / 2) * sp, a = add(top, [r * 0.4, side * r * 0.3, z]);
    tube(B.dark, a, add(a, [r * 1.6, 0, 0]), r * 0.09, r * 0.07, 8);
  }
}

function launcher(B, at, side, big, rand) {
  const up = [0, side, 0], w = big[2] * 0.6, dpt = big[3] * 0.55, h = 0.3;
  box(B.accent, add(at, mul(up, h / 2)), [w / 2, h / 2, dpt / 2]);
  const nx = Math.max(2, Math.round(w / 0.55)), nz = Math.max(1, Math.round(dpt / 0.55));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const c = add(at, [-w / 2 + (i + 0.5) * w / nx, side * (h + 0.01), -dpt / 2 + (j + 0.5) * dpt / nz]);
    disc(rand() < 0.15 ? B.glow : B.dark, c, up, Math.min(w / nx, dpt / nz) * 0.32, 10);
  }
}

function sensorDish(B, at, side, r, seg) {
  const up = [0, side, 0], n = Math.max(12, Math.round(seg / 3));
  tube(B.hull, at, add(at, mul(up, r * 0.6)), r * 0.12, r * 0.1, 8);
  const c = add(at, mul(up, r * 0.6)), axis = norm([0.55, side, 0]);
  const [u, v] = basis(axis);
  const rings = [];
  for (let i = 0; i <= 4; i++) { const t = i / 4; rings.push(ellipseRing(add(c, mul(axis, r * 0.35 * t * t)), u, v, Math.max(0.02, r * t), Math.max(0.02, r * t), n)); }
  loft(B.accent, rings, { centre: () => sub(c, mul(axis, r)) });
  tube(B.dark, c, add(c, mul(axis, r * 0.7)), 0.04, 0.03, 6);
  ellipsoid(B.glow, add(c, mul(axis, r * 0.72)), axis, 0.08, 0.08, 8);
}

function radiators(B, at, big, rand) {
  const n = 3 + Math.floor(rand() * 3), l = big[2] * 0.7, gap = big[3] * 0.7 / n;
  for (let i = 0; i < n; i++) box(B.dark, add(at, [0, 0.35, -big[3] * 0.35 + (i + 0.5) * gap]), [l / 2, 0.35, 0.04]);
}

function bridgeBlister(B, at, lx, lz, dh, seg) {
  const n = Math.max(16, Math.round(seg / 2));
  const c = add(at, [0, -0.05, 0]);
  const h = Math.min(dh * 0.6, 0.9);
  const rings = [];
  for (let i = 0; i <= 6; i++) { const t = (i / 6) * Math.PI / 2; rings.push(ellipseRing(add(c, [0, Math.sin(t) * h, 0]), [1, 0, 0], [0, 0, 1], Math.max(0.05, Math.cos(t) * lx), Math.max(0.05, Math.cos(t) * lz), n)); }
  loft(B.hull, rings, { capEnd: true, centre: () => c });
  // a band of windows facing forward
  const band = [];
  for (let i = 0; i <= 1; i++) {
    const t = (0.35 + i * 0.22) * Math.PI / 2;
    band.push(ellipseRing(add(c, [0.02, Math.sin(t) * h, 0]), [1, 0, 0], [0, 0, 1], Math.cos(t) * lx * 1.01, Math.cos(t) * lz * 1.01, n).filter((p) => p[0] > c[0] + lx * 0.25));
  }
  if (band[0].length > 2 && band[0].length === band[1].length) {
    const ids = band.map((row) => row.map((p) => B.window.v(p, norm(sub(p, c)), [0.05, 0.5])));
    for (let j = 0; j + 1 < ids[0].length; j++) B.window.quad(ids[0][j], ids[0][j + 1], ids[1][j + 1], ids[1][j]);
  }
}

function lamp(B, pos, col, r) {
  const n = 6;
  const rings = [];
  for (let i = 1; i < 4; i++) { const t = -Math.PI / 2 + (i / 4) * Math.PI; rings.push(ellipseRing(add(pos, [0, Math.sin(t) * r, 0]), [1, 0, 0], [0, 0, 1], Math.cos(t) * r, Math.cos(t) * r, n)); }
  const before = B.lights.count;
  loft(B.lights, rings, { capStart: true, capEnd: true, centre: () => pos });
  for (let i = before; i < B.lights.count; i++) B.lights.c.splice(i * 3, 3, ...col);
}

function navLights(H, B, skin) {
  const cells = [...H.cells].map((c) => c.split(',').map(Number));
  if (!cells.length) return;
  const zMin = Math.min(...cells.map((c) => c[1])), zMax = Math.max(...cells.map((c) => c[1])), xMin = Math.min(...cells.map((c) => c[0]));
  const pick = (z) => cells.filter((c) => c[1] === z).sort((a, b) => a[0] - b[0])[Math.floor(cells.filter((c) => c[1] === z).length / 2)];
  for (const [z, col, dz] of [[zMin, [1, 0.15, 0.1], -0.1], [zMax, [0.2, 1, 0.3], 1.1]]) {
    const c = pick(z), sk = c && skin(c[0] + 0.5, c[1] + 0.5);
    if (sk) lamp(B, [c[0] + 0.5, (sk.top + sk.bottom) / 2, c[1] + dz], col, 0.09);
  }
  // the stern light: the hindmost square nearest the keel line
  const mid = H.h / 2;
  const stern = cells.filter((c) => Math.abs(c[1] + 0.5 - mid) < 1.5).sort((a, b) => a[0] - b[0])[0] || cells.filter((c) => c[0] === xMin)[0];
  const sk = stern && skin(stern[0] + 0.5, stern[1] + 0.5);
  if (sk) lamp(B, [stern[0] + 0.5, sk.top + 0.08, stern[1] + 0.5], [1, 1, 1], 0.08);
}

/** Windows: along each deck's outline, at its middle height, where the wall stands upright. */
function windows(d, B, band, solidAt, rand, density, solids, tail = false) {
  if (density <= 0) return;
  const w = 0.34, h = 0.2, step = 0.62;
  for (const dk of d.decks) {
    const DH = G.deckHull(d, dk.id);
    if (!DH.cells.size) continue;
    const [y0, y1] = band(dk.id), y = y0 + (y1 - y0) * 0.55;
    for (const ring of DH.rings) {
      const n = ring.length;
      let run = 0, state = 0;
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const t = [(b[0] - a[0]) / (L || 1), (b[1] - a[1]) / (L || 1)];
        let nrm = [t[1], -t[0]];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (solidAt(m[0] + nrm[0] * 0.15, m[1] + nrm[1] * 0.15, y)) nrm = [-nrm[0], -nrm[1]];
        if (!tail && nrm[0] < -0.75) continue;        // not on the stern (the engines); a tail-sitter's stern is below
        for (let s = step / 2; s < L; s += step) {
          if (run <= 0) { run = 2 + Math.floor(rand() * 7); state = rand() < density ? (rand() < 0.7 ? 0 : rand() < 0.6 ? 1 : 2) : 3; }
          run--;
          if (state === 3) continue;
          const p = [a[0] + t[0] * s, a[1] + t[1] * s];
          const inner = [p[0] - nrm[0] * 0.3, p[1] - nrm[1] * 0.3];
          // upright: solid just inside, above and below the window, and not just outside it
          if (!solidAt(inner[0], inner[1], y + 0.3) || !solidAt(inner[0], inner[1], y - 0.3) || solidAt(p[0] + nrm[0] * 0.2, p[1] + nrm[1] * 0.2, y)) continue;
          const pos = solids ? (() => { const q = [p[0] + nrm[0] * 0.25, p[1] + nrm[1] * 0.25]; let lo = inner, hi = q; for (let k = 0; k < 12; k++) { const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]; if (solidAt(mid[0], mid[1], y)) lo = mid; else hi = mid; } return lo; })() : p;
          const u0 = state * 0.25;
          const off = solids ? 0.07 : 0.025;
          rect(B.window, [pos[0] + nrm[0] * off, y, pos[1] + nrm[1] * off], [nrm[0], 0, nrm[1]], [0, 1, 0], w, h, [u0, 0, u0 + 0.25, 1]);
        }
      }
    }
  }
}

function greebles(d, H, B, skin, rand, amount, occupied) {
  if (amount <= 0) return;
  const cells = [...H.cells].map((c) => c.split(',').map(Number));
  const count = Math.round(cells.length * 0.22 * amount);
  for (let i = 0; i < count; i++) {
    const [cx, cz] = cells[Math.floor(rand() * cells.length)];
    const x = cx + rand(), z = cz + rand(), side = rand() < 0.62 ? 1 : -1;
    const w = 0.12 + rand() * 0.45, l = 0.15 + rand() * 0.8, hgt = 0.04 + rand() * 0.14, acc = rand() < 0.07;
    if (occupied.some(([ox, oz, r]) => Math.hypot(x - ox, z - oz) < r)) continue;
    const s0 = skin(x, z);
    if (!s0) continue;
    const y = side > 0 ? s0.top : s0.bottom;
    // flat enough here
    const probe = [[x + l / 2, z], [x - l / 2, z], [x, z + w / 2], [x, z - w / 2]].map(([px, pz]) => skin(px, pz));
    if (probe.some((s) => !s || Math.abs((side > 0 ? s.top : s.bottom) - y) > 0.12)) continue;
    box(acc ? B.accent : rand() < 0.22 ? B.dark : B.hull, [x, y + side * (hgt / 2 - 0.03), z], [l / 2, hgt / 2, w / 2]);
  }
}

// ---------------------------------------------------------------- kit features (outlines)

function haulerPods(d, H, B, top, dh, rand, occupied, mp) {
  const p = H.params, L = p.length, w = p.beam / 2, eng = L * 0.14, cabL = L * p.cab;
  const n = Math.max(1, Math.round(p.pods)), from = eng + 1, to = L - cabL - 1, each = (to - from) / n, gap = n > 1 ? Math.min(1, each * 0.15) : 0;
  const sp = Math.max(1.5, w * 0.36);
  const raw = KITS['generic/hauler'].shape(p)[0][0];
  const ox = H.rings[0][0][0] - raw[0], oz = H.rings[0][0][1] - raw[1];
  const tints = [mp.palette.accent, '#5f7a8c', '#8c7a4f', '#6f8a5a', '#7d5f73'];
  for (let i = 0; i < n; i++) {
    const a = from + i * each + (i ? gap / 2 : 0), b = from + (i + 1) * each - (i < n - 1 ? gap / 2 : 0);
    for (const s of [-1, 1]) {
      const z0 = s * sp, z1 = s * w * 0.96, cz = (z0 + z1) / 2 + oz, hz = Math.abs(z1 - z0) / 2 - 0.1;
      const k = Math.max(1, Math.floor((b - a) / 2.6)), cl = (b - a) / k;
      for (let j = 0; j < k; j++) {
        const cx = a + (j + 0.5) * cl + ox, levels = 1 + Math.floor(rand() * 2);
        for (let lv = 0; lv < levels; lv++) {
          const hh = dh * 0.36;
          const batch = rand() < 0.5 ? B.accent : B.hull;
          box(batch, [cx, top + hh + lv * hh * 2.05, cz], [cl / 2 - 0.12, hh, hz]);
          rect(B.dark, [cx + cl / 2 - 0.11, top + hh + lv * hh * 2.05, cz], [1, 0, 0], [0, 1, 0], hz * 1.6, hh * 1.4);
          void tints;
        }
        occupied.push([cx, cz, Math.max(cl, hz) * 0.7]);
      }
    }
  }
}

function liftingWings(H, B, bottom, dh, seg) {
  const p = H.params, L = p.length, cz = H.h / 2, span = p.beam * 0.42;
  const xs = H.rings[0].map((q) => q[0]), x0 = Math.min(...xs);
  for (const s of [-1, 1]) {
    const root0 = x0 + L * 0.02, root1 = x0 + L * 0.42;
    const zr = cz + s * (p.beam / 2 * 0.62), zt = zr + s * span;
    const tip0 = root0 - L * 0.02, tip1 = root0 + L * 0.12;
    const y = bottom + dh * 0.35;
    slab(B.hull, [[[root0, zr], [root1, zr], [tip1, zt], [tip0, zt]]], y - 0.12, y + 0.12, { h: 0.08, v: 0.08, round: false }, { h: 0.08, v: 0.08, round: false }, seg);
    // a winglet, up
    box(B.accent, [tip0 + (tip1 - tip0) * 0.45, y + 0.6, zt], [(tip1 - tip0) * 0.42, 0.6, 0.06]);
  }
}

/** Outline kits' parts in kit-like coordinates (x along the plan, y across it, h up) to the model's. */
const KO = (x, y, h) => [x, h, y];

/** The tail-sitter tower: a nose cone over the top deck, a drive bell under the bottom one, landing fins. */
function towerParts(H, B, top, bottom, D, nozzles, mp) {
  const p = H.params, xs = H.rings[0].map((q) => q[0]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = H.h / 2;
  const R = p.diameter / 2, Rz = R * p.aspect, seg = D.seg;
  if (p.nose > 0) {
    const hn = p.nose * p.diameter * 1.2, rings = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10, s = Math.max(0.02, 1 - Math.pow(t, 1.8)); rings.push(ellipseRing([cx, top - 0.02 + t * hn, cz], [1, 0, 0], [0, 0, 1], R * 0.97 * s, Rz * 0.97 * s, seg)); }
    loft(B.hull, rings, { capStart: true, capEnd: true });
    lamp(B, [cx, top + hn + 0.05, cz], [1, 0.3, 0.25], 0.12);
  }
  let dl = 0;
  if (p.drive > 0) {
    dl = p.diameter * (0.15 + 0.35 * p.drive);
    tube(B.hull, [cx, bottom + 0.02, cz], [cx, bottom - 0.5, cz], Math.min(R, Rz) * 0.92, Math.min(R, Rz) * 0.7, seg);
    const r1 = Math.min(R, Rz) * (0.3 + 0.45 * p.drive);
    drawPrim(B, KO, { t: 'cone', a: [cx, cz, bottom - 0.3], b: [cx, cz, bottom - 0.5 - dl], r0: Math.min(R, Rz) * 0.22, r1, mat: 'dark', look: 'bell', flare: 0.6 }, D);
    nozzles.push({ pos: [cx, bottom - 0.5 - dl, cz], dir: [0, -1, 0], r: r1 });
  }
  if (p.fins > 0) {
    const span = 0.5 + R * 0.7 * p.fins, hi = bottom + 1 + R * 1.6 * p.fins, lo = bottom - Math.max(0.6, dl * 0.85);
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2, dx = Math.cos(a), dz = Math.sin(a), r0 = Math.hypot(dx * R, dz * Rz) * 0.93;
      const at = (r, h) => [cx + dx * r, cz + dz * r, h];
      drawPrim(B, KO, { t: 'slab', pts: [at(r0, hi), at(r0, lo), at(r0 + span, lo - 0.2), at(r0 + span, lo + (hi - lo) * 0.3)], th: 0.1 + 0.1 * p.fins, mat: 'hull', look: 'fin' }, D);
    }
  }
  void mp;
}

/** The platform: spires or lattice towers in a grid beneath, towers on top. */
function platformParts(H, B, top, bottom, dh, D, occupied) {
  const p = H.params, xs = H.rings[0].map((q) => q[0]), x0 = Math.min(...xs), cz = H.h / 2, L = p.length, W = p.beam;
  const n = Math.round(p.spires);
  if (n > 0) {
    const rows = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * W / L)))), cols = Math.ceil(n / rows), sx = L * 0.78 / cols, sz = W * 0.78 / rows;
    const r0 = Math.max(0.4, Math.min(sx, sz) * 0.22);
    for (let col = 0; col < cols; col++) {
      const inCol = col < cols - 1 ? rows : n - rows * (cols - 1);
      for (let row = 0; row < inCol; row++) {
        const off = row - (inCol - 1) / 2, x = x0 + L / 2 + (col - (cols - 1) / 2) * sx, z = cz + off * sz;
        if (!G.inside(x, z, H.rings)) continue;
        const centre = 1 - Math.abs(col - (cols - 1) / 2) / Math.max(1, cols / 2);
        const v = Math.sin(col * 127.1 + Math.abs(off) * 2 * 311.7) * 43758.5453, len2 = p.spireLen * (1 - 0.35 * (v - Math.floor(v))) * (1 + 0.2 * centre);
        drawPrim(B, KO, { t: 'cone', a: [x, z, bottom + 0.2], b: [x, z, bottom - len2], r0, r1: p.spireKind === 'lattice' ? r0 * 0.55 : r0 * 0.18, mat: 'hull', look: p.spireKind }, D);
      }
    }
  }
  const PX = [0.3, 0.66, 0.46, 0.8, 0.2, 0.56], PZ = [0.25, -0.3, 0, 0.35, -0.15, 0.1], PH = [3, 2.2, 4, 1.6, 2.6, 3.4];
  for (let i = 0; i < Math.round(p.towers); i++) {
    const x = x0 + PX[i] * L, z = cz + PZ[i] * W / 2, h = PH[i] * dh, half = [L * 0.05 + 0.6, W * 0.04 + 0.5, h / 2];
    if (!G.inside(x, z, H.rings)) continue;
    drawPrim(B, KO, { t: 'box', c: [x, z, top + h / 2 - 0.05], half, mat: i % 2 ? 'accent' : 'hull', look: 'tower' }, D);
    occupied.push([x, z, Math.max(half[0], half[1]) * 1.4]);
  }
}

// ---------------------------------------------------------------- kit of solids (disc and nacelles)

function solidsBody(f, K, B, D, p, occupied, nozzles, rand) {
  const seg = D.seg;
  const S = f.saucer;
  if (S) {
    disc3d(B.hull, K, (x, y) => saucerFoot(S, x, y), 0, 0, Math.max(S.a, S.af, S.b) * 1.05, (rho) => S.top(rho), (rho) => S.bottom(rho), (x, y) => S.rho(x, y), seg, D.rad);
    if (f.bridge) {
      const c = K(f.bridge.x, 0, f.bridge.h - 0.08);
      dome(B.hull, c, [0, 1, 0], f.bridge.r, seg, 0.75);
      const ring = [ellipseRing(add(c, [0, f.bridge.r * 0.25, 0]), [1, 0, 0], [0, 0, 1], f.bridge.r * 0.97, f.bridge.r * 0.97, seg), ellipseRing(add(c, [0, f.bridge.r * 0.38, 0]), [1, 0, 0], [0, 0, 1], f.bridge.r * 0.93, f.bridge.r * 0.93, seg)];
      const ids = ring.map((r) => r.map((q) => B.window.v(add(q, mul(norm(sub(q, c)), 0.02)), norm(sub(q, c)), [0.05, 0.5])));
      for (let j = 0; j < seg; j++) B.window.quad(ids[0][j], ids[0][(j + 1) % seg], ids[1][(j + 1) % seg], ids[1][j]);
      occupied.push([c[0], c[2], f.bridge.r * 1.3]);
    }
    if (f.engineDeck) {
      const E = f.engineDeck, xm = (E.x0 + E.x1) / 2, rho = S.rho(xm, E.w);
      const base = S.top(Math.min(1, rho)) - 0.2;
      const c = K(xm, 0, base + E.hgt / 2);
      box(B.hull, c, [(E.x1 - E.x0) / 2, E.hgt / 2 + 0.1, E.w]);
      for (const s of [-1, 1]) {
        rect(B.glow, K(E.x0 - 0.02, s * E.w * 0.5, base + E.hgt * 0.55), [-1, 0, 0], [0, 1, 0], E.w * 0.8, E.hgt * 0.55, [0.3, 0.4, 0.7, 0.6]);
        nozzles.push({ pos: K(E.x0 - 0.1, s * E.w * 0.5, base + E.hgt * 0.55), dir: [-1, 0, 0], r: Math.min(E.w * 0.4, E.hgt * 0.5) });
      }
      occupied.push([c[0], c[2], Math.max(E.w, E.x1 - E.x0)]);
    }
  }
  if (f.saucer2) {
    const L = f.saucer2;
    disc3d(B.hull, K, (x, y) => Math.hypot((x - L.x) / L.a, y / L.b) - 1, L.x, 0, L.a * 1.05, (rho) => L.h + lensT(L, rho) / 2, (rho) => L.h - lensT(L, rho) / 2, (x, y) => Math.hypot((x - L.x) / L.a, y / L.b), seg, Math.max(4, D.rad / 2));
  }
  if (f.neck) {
    const N = f.neck, rings = [];
    for (let i = 0; i <= 6; i++) {
      const h = N.bot + (N.top - N.bot) * (i / 6);
      rings.push(ellipseRing(K(neckX(N, h), 0, h), [1, 0, 0], [0, 0, 1], N.ca, N.cb, Math.max(16, seg / 2), 4));
    }
    loft(B.hull, rings, { capStart: true, capEnd: true });
  }
  const H2 = f.hull2;
  if (H2) {
    const rings = [], st = D.stations;
    for (let i = 0; i <= st; i++) {
      const t = i / st, u = t < 0.5 ? t : t;      // even stations; the nose and tail get their share
      const x = H2.xr + u * H2.L;
      rings.push(ellipseRing(K(x, 0, H2.hcAt ? H2.hcAt(u) : H2.hc), [0, 0, 1], [0, 1, 0], Math.max(0.03, H2.ry(u)), Math.max(0.03, H2.rh(u)), seg, H2.n));
    }
    loft(B.hull, rings, { capStart: true, capEnd: true });
    if (f.dish) {
      // the front face at the dish's height: walk forward until outside
      let x = f.dish.x;
      for (let k = 0; k < 60 && hull2Sec(H2, x, 0, f.dish.h) < 0; k++) x += 0.05;
      const c = K(x - 0.25, 0, f.dish.h), n = [1, 0, 0];
      tube(B.accent, sub(c, [0.1, 0, 0]), add(c, [0.12, 0, 0]), f.dish.r * 1.08, f.dish.r, seg);
      disc(B.glow, add(c, [0.13, 0, 0]), n, f.dish.r * 0.82, seg);
      ellipsoid(B.dark, add(c, [0.2, 0, 0]), n, 0.18, f.dish.r * 0.25, 12);
      nozzles.push({ pos: add(c, [0.3, 0, 0]), dir: n, r: f.dish.r * 0.6, kind: 'dish' });
    }
    if (f.bay) {
      const c = K(H2.xr - 0.02, 0, H2.hc), n = [-1, 0, 0];
      rect(B.dark, c, n, [0, 1, 0], f.bay.w, f.bay.hgt);
      rect(B.glow, add(c, [-0.01, -f.bay.hgt / 2 + 0.04, 0]), n, [0, 1, 0], f.bay.w, 0.06, [0.45, 0.45, 0.55, 0.55]);
      for (const s of [-1, 1]) rect(B.accent, add(c, [-0.01, 0, s * f.bay.w / 2]), n, [0, 1, 0], 0.1, f.bay.hgt);
    }
  }
  // nacelles
  for (const N of f.nacelles) {
    const rings = [], st = D.stations, x0 = N.x - N.L / 2;
    const ribbed = N.shape === 'segmented';
    // a round nacelle is a loft of ellipses; an angular one (kits' revision 3) a prism of its polygon, flat faces
    const ring = N.poly
      ? (c, ry, rh) => N.poly.map(([a, b]) => add(c, [0, b * rh, a * ry]))
      : (c, ry, rh) => ellipseRing(c, [0, 0, 1], [0, 1, 0], ry, rh, Math.max(12, seg / 2));
    for (let i = 0; i <= st; i++) {
      const u = i / st, s = nacRadius(N, u) * (ribbed && i % 4 === 2 && u > 0.08 && u < 0.9 ? 1.08 : 1);
      rings.push(ring(K(x0 + u * N.L, N.y, N.h), Math.max(0.02, N.R * N.sw * s), Math.max(0.02, N.R * N.sh * s)));
    }
    if (N.poly) prism(B.hull, rings, { capStart: true, capEnd: true });
    else loft(B.hull, rings, { capStart: true, capEnd: true });
    if (p.nCap) {
      const capRings = [];
      for (let i = 0; i <= 5; i++) {
        const u = 0.9 + 0.1 * (i / 5), s = nacRadius(N, u) * 1.025;
        capRings.push(ring(K(x0 + u * N.L + 0.02, N.y, N.h), Math.max(0.02, N.R * N.sw * s), Math.max(0.02, N.R * N.sh * s)));
      }
      if (N.poly) prism(B.glow, capRings, { capEnd: true });
      else loft(B.glow, capRings, { capEnd: true });
    }
    if (p.nGrille) {
      const c = K(x0 - 0.03, N.y, N.h), s = nacRadius(N, 0);
      const ry = N.R * N.sw * s * 0.8, rh = N.R * N.sh * s * 0.8;
      rect(B.dark, c, [-1, 0, 0], [0, 1, 0], ry * 1.9, rh * 1.6);
      for (let k = -2; k <= 2; k++) rect(B.glow, add(c, [-0.01, k * rh * 0.3, 0]), [-1, 0, 0], [0, 1, 0], ry * 1.6, rh * 0.08, [0.4, 0.45, 0.6, 0.55]);
      nozzles.push({ pos: add(c, [-0.2, 0, 0]), dir: [-1, 0, 0], r: Math.min(ry, rh) });
    }
    if (p.nStrip) {
      // on the side towards the keel line (on top for one on the keel line)
      const inward = N.y === 0 ? null : -Math.sign(N.y);
      const rows = [];
      for (const off of [-1, 1]) {
        const row = [];
        for (let i = 0; i <= 10; i++) {
          const u = 0.12 + 0.72 * (i / 10), s = nacRadius(N, u) * 1.01, ang = (inward === null ? Math.PI / 2 : 0) + off * 0.16;
          let yb = inward === null ? Math.cos(ang) * N.R * N.sw * s : inward * Math.cos(ang) * N.R * N.sw * s;
          let hh = inward === null ? Math.sin(ang) * N.R * N.sh * s : Math.sin(ang) * N.R * N.sh * s;
          // on an angular nacelle: on its flat inner face (or its top), just off it
          if (N.poly) {
            if (inward === null) { hh = polyEdge(N.poly, Math.cos(ang), 'top') * N.R * N.sh * s; }
            else { yb = inward * polyEdge(N.poly, Math.sin(ang) * 0.7, 'side') * N.R * N.sw * s; hh = Math.sin(ang) * 0.7 * N.R * N.sh * s; }
          }
          row.push(K(x0 + u * N.L, N.y + yb, N.h + hh));
        }
        rows.push(row);
      }
      const nOut = inward === null ? [0, 1, 0] : [0, 0, inward];
      const ids = rows.map((row) => row.map((q) => B.glow.v(q, nOut, [0.5, 0.5])));
      for (let i = 0; i < 10; i++) B.glow.quad(ids[0][i], ids[0][i + 1], ids[1][i + 1], ids[1][i]);
    }
  }
  // pylons
  for (const P of f.pylons) {
    const a = K(P.from.x, P.from.y, P.from.h), b = K(P.to.x, P.to.y, P.to.h);
    const dir = norm(sub(b, a)), L = len(sub(b, a));
    if (L < 0.2) continue;
    if (P.shape === 'strut' || P.shape === 'twin') {
      for (const off of P.shape === 'twin' ? [-P.chord * 0.3, P.chord * 0.3] : [0]) tube(B.hull, add(a, [off, 0, 0]), add(b, [off, 0, 0]), 0.28, 0.24, 10);
      continue;
    }
    let chordDir = sub([1, 0, 0], mul(dir, dot([1, 0, 0], dir)));
    chordDir = len(chordDir) < 1e-3 ? [0, 0, 1] : norm(chordDir);
    const thick = norm(cross(dir, chordDir));
    const c = mul(add(a, b), 0.5);
    const tp = P.taper ?? 1;
    if (P.shape === 'wing' || (P.shape === 'blade' && tp !== 1)) {
      // a wing, or a blade whose depth changes towards the nacelle (kits' revision 3): a tapered plate
      const t = P.shape === 'wing' ? 0.16 : 0.17, rc = P.chord / 2, tc = (P.shape === 'wing' ? P.chord * 0.3 : P.chord / 2) * tp;
      const pts = [add(a, mul(chordDir, rc)), add(a, mul(chordDir, -rc)), add(b, mul(chordDir, -tc)), add(b, mul(chordDir, tc))];
      for (const s of [1, -1]) {
        const ids = pts.map((q, i) => B.hull.v(add(q, mul(thick, s * t)), mul(thick, s), [i % 2, i > 1 ? 1 : 0]));
        B.hull.quad(...ids);
      }
      for (let i = 0; i < 4; i++) {
        const q0 = pts[i], q1 = pts[(i + 1) % 4], n = norm(cross(sub(q1, q0), thick));
        const outward = dot(n, sub(mul(add(q0, q1), 0.5), c)) < 0 ? mul(n, -1) : n;
        const ids = [add(q0, mul(thick, t)), add(q1, mul(thick, t)), add(q1, mul(thick, -t)), add(q0, mul(thick, -t))].map((q) => B.hull.v(q, outward, [0, 0]));
        B.hull.quad(...ids);
      }
      if (P.shape === 'blade') {
        // the lit leading edge, as on a straight blade
        const e0 = pts[0], e1 = pts[3], ed = norm(sub(e1, e0));
        box(B.accent, mul(add(e0, e1), 0.5), [len(sub(e1, e0)) / 2, 0.19, 0.06], [ed, thick, norm(cross(ed, thick))]);
      }
      continue;
    }
    box(B.hull, c, [L / 2 + 0.2, 0.17, P.chord / 2], [dir, thick, chordDir]);
    box(B.accent, add(c, mul(chordDir, P.chord / 2)), [L / 2, 0.19, 0.06], [dir, thick, chordDir]);
  }
  if (f.rollbar) {
    const R = f.rollbar;
    box(B.hull, K(R.x, 0, R.h), [R.chord / 2, 0.22, R.y], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    for (const s of [-1, 1]) tube(B.hull, K(R.x, s * R.y, R.h), K(R.x, s * R.y, R.h - 0.1), 0.3, 0.3, 8);
  }
  if (f.pod) {
    const P = f.pod, ry = P.ry ?? P.r;
    if ((P.shape || 'ellipsoid') === 'ellipsoid' && ry === P.r) {
      ellipsoid(B.accent, K(P.x, 0, P.h), [1, 0, 0], P.len / 2, P.r, Math.max(12, seg / 2));
      disc(B.glow, K(P.x + P.len / 2 - 0.05, 0, P.h), [1, 0, 0], P.r * 0.35, 12);
    } else if (P.shape === 'box') {
      box(B.accent, K(P.x, 0, P.h), [P.len / 2, P.hr, ry]);
      rect(B.glow, K(P.x + P.len / 2 + 0.02, 0, P.h), [1, 0, 0], [0, 1, 0], ry * 0.8, P.hr * 0.4, [0.3, 0.4, 0.7, 0.6]);
    } else if (P.shape === 'wedge') {
      const ring = podTri(P).map(([x, y]) => { const q = K(x, y, 0); return [q[0], q[2]]; });
      slab(B.accent, [ring], K(0, 0, P.h - P.hr)[1], K(0, 0, P.h + P.hr)[1], { h: P.hr * 0.4, v: P.hr * 0.5, round: true }, { h: P.hr * 0.5, v: P.hr * 0.6, round: true }, seg);
      disc(B.glow, K(P.x + P.len / 2 - P.len * 0.12, 0, P.h + P.hr * 0.4), [0, 1, 0], Math.min(ry, P.hr) * 0.4, 12);
    } else {
      ellipsoid3(B.accent, K(P.x, 0, P.h), P.len / 2, P.hr, ry, Math.max(12, seg / 2));
      disc(B.glow, K(P.x + P.len / 2 - 0.05, 0, P.h), [1, 0, 0], Math.min(P.hr, ry) * 0.35, 12);
    }
  }
  if (f.wings) {
    const W = f.wings;
    for (const s of [1, -1]) {
      const ring = [[W.rootX0, W.y0], [W.rootX1, W.y0], [W.tipX1, W.y1], [W.tipX1 - W.tipC, W.y1]].map(([x, y]) => { const q = K(x, s * y, 0); return [q[0], q[2]]; });
      slab(B.hull, [ring], W.h - W.t / 2, W.h + W.t / 2, { h: 0.06, v: 0.06, round: false }, { h: 0.06, v: 0.06, round: false }, seg);
    }
  }
  // the newer parts (spaceframe.js newParts), after everything else so older ships keep their geometry
  for (const q of f.prims) drawPrim(B, K, q, D);
  for (const n of f.drives) nozzles.push({ pos: K(...n.pos), dir: n.dir, r: n.r });
  void rand;
}

/** A tri-axial ellipsoid: half sizes along the model's x, y (up) and z. */
function ellipsoid3(B, c, rx, ry, rz, seg) {
  const rings = [], rows = Math.max(6, Math.round(seg / 3));
  for (let i = 1; i < rows; i++) {
    const t = -Math.PI / 2 + (i / rows) * Math.PI;
    rings.push(ellipseRing(add(c, [Math.sin(t) * rx, 0, 0]), [0, 0, 1], [0, 1, 0], Math.cos(t) * rz, Math.cos(t) * ry, seg));
  }
  loft(B, rings, { capStart: true, capEnd: true, centre: () => c });
}

/** A flat ring between two radii facing `n` (its front towards n). */
function annulus(B, c, n, R, r, seg) {
  n = norm(n);
  const [u, v] = basis(n);
  const at = (rad, a) => add(c, add(mul(u, Math.cos(a) * rad), mul(v, Math.sin(a) * rad)));
  for (let j = 0; j < seg; j++) {
    const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
    const ids = [at(R, a0), at(R, a1), at(r, a1), at(r, a0)].map((q) => B.v(q, n, [0, 0]));
    B.quad(...ids);
  }
}

/** A thin tube (few sides, no caps): struts, braces, lattice legs. */
const rod = (B, a, b, r, n = 4) => { if (len(sub(b, a)) > 1e-4) tube(B, a, b, r, r, n, false); };

/** One primitive of spaceframe.js in 3D, drawn by its look. K maps kit (x, y, h) to the model. */
function drawPrim(B, K, q, D) {
  const seg = D.seg, n = Math.max(10, Math.round(seg / 3)), M = B[q.mat] || B.hull;
  if (q.t === 'cone') {
    const a = K(...q.a), b = K(...q.b), axis = sub(b, a), L = len(axis), dir = norm(axis);
    if (L < 1e-3) return;
    const at = (t) => add(a, mul(axis, t));
    const [u, v] = basis(dir);
    if (q.look === 'bell') {
      const k = 1 + (q.flare || 0) * 1.5, rings = [], inner = [], rows = 6, nb = Math.max(14, Math.round(seg / 2));
      for (let i = 0; i <= rows; i++) { const t = i / rows, r = q.r0 + (q.r1 - q.r0) * Math.pow(t, k); rings.push(ellipseRing(at(t), u, v, r, r, nb)); inner.push(ellipseRing(at(t), u, v, r * 0.93, r * 0.93, nb)); }
      loft(M, rings);
      loft(B.dark, inner, { inward: true });
      annulus(B.accent, at(1), dir, q.r1 * 1.02, q.r1 * 0.92, nb);
      tube(B.accent, at(0), at(0.12), q.r0 * 1.12, q.r0 * 1.1, nb, false);
      disc(B.glow, at(0.06), dir, q.r0 * 0.95, nb);
      return;
    }
    if (q.look === 'lattice') {
      const levels = clamp(Math.round(L / Math.max(0.6, q.r0 * 1.6)), 2, seg > 60 ? 16 : seg > 40 ? 10 : 5), sides = seg > 40 ? 4 : 3;
      const leg = Math.max(0.04, q.r0 * 0.07), rAt = (t) => (q.r0 + (q.r1 - q.r0) * t) * 0.85;
      const corner = (t, k) => { const ang = Math.PI / 4 + k * Math.PI / 2, r = rAt(t); return add(at(t), add(mul(u, Math.cos(ang) * r), mul(v, Math.sin(ang) * r))); };
      for (let k = 0; k < 4; k++) rod(M, corner(0, k), corner(1, k), leg, sides + 1);
      for (let i = 0; i < levels; i++) {
        const t0 = i / levels, t1 = (i + 1) / levels;
        for (let k = 0; k < 4; k++) { rod(M, corner(t0, k), corner(t1, (k + 1) % 4), leg * 0.6, sides); rod(M, corner(t1, k), corner(t1, (k + 1) % 4), leg * 0.6, sides); }
      }
      // a platform and a light at the end
      lampAt(B, at(1), [1, 0.55, 0.3], Math.max(0.06, leg));
      return;
    }
    if (q.look === 'tank') {
      const rings = [], rows = seg > 40 ? 10 : 6;
      for (let i = 0; i <= rows; i++) { const t = i / rows, s = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * t - 1), 5)), 0.2), r = Math.max(0.02, q.r0 * s); rings.push(ellipseRing(at(t), u, v, r, r, n)); }
      loft(M, rings, { capStart: true, capEnd: true });
      if (seg > 40) for (const t of [0.3, 0.7]) tube(B.dark, at(t - 0.02), at(t + 0.02), q.r0 * 1.02, q.r0 * 1.02, n, false);
      return;
    }
    if (q.look === 'drum') {
      tube(M, a, b, q.r0, q.r1, n);
      for (const t of [0.15, 0.5, 0.85]) tube(B.accent, at(t - 0.03), at(t + 0.03), q.r0 * 1.02, q.r1 * 1.02, n, false);
      return;
    }
    if (q.look === 'spire') {
      tube(M, a, b, q.r0, q.r1, n);
      const rt = (t) => q.r0 + (q.r1 - q.r0) * t;
      for (const t of [0.06, 0.14]) tube(B.accent, at(t), at(t + 0.025), rt(t) * 1.06, rt(t + 0.025) * 1.06, n, false);
      lampAt(B, at(1), [1, 0.4, 0.3], Math.max(0.05, q.r1 * 0.8 + 0.04));
      return;
    }
    tube(M, a, b, q.r0, q.r1, q.look === 'pipe' ? 6 : 8);
    return;
  }
  if (q.t === 'box') {
    const c = K(...q.c), half = [q.half[0], q.half[2], q.half[1]];
    if (q.look === 'truss') {
      const r = Math.max(0.05, Math.min(half[1], half[2]) * 0.11), x0 = c[0] - half[0], x1 = c[0] + half[0];
      const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([sy, sz]) => [sy * half[1] * 0.9, sz * half[2] * 0.9]);
      for (const [dy, dz] of corners) rod(M, [x0, c[1] + dy, c[2] + dz], [x1, c[1] + dy, c[2] + dz], r, 6);
      const bays = clamp(Math.round((x1 - x0) / Math.max(0.6, Math.min(half[1], half[2]) * 2.6)), 1, seg > 60 ? 60 : seg > 40 ? 36 : 20), bl = (x1 - x0) / bays;
      for (let i = 0; i < bays; i++) for (let k = 0; k < 4; k++) {
        const [ay, az] = corners[k], [by, bz] = corners[(k + 1) % 4], xa = x0 + i * bl, xb = xa + bl;
        rod(M, [i % 2 ? xb : xa, c[1] + ay, c[2] + az], [i % 2 ? xa : xb, c[1] + by, c[2] + bz], r * 0.6);
        rod(M, [xb, c[1] + ay, c[2] + az], [xb, c[1] + by, c[2] + bz], r * 0.6);
      }
      return;
    }
    box(M, c, half);
    if (q.look === 'block') {
      // the stern face: a dark recess with a lit seam
      rect(B.dark, add(c, [-half[0] - 0.02, 0, 0]), [-1, 0, 0], [0, 1, 0], half[2] * 1.7, half[1] * 1.6);
      rect(B.accent, add(c, [0, half[1] + 0.02, 0]), [0, 1, 0], [1, 0, 0], half[2] * 1.6, half[0] * 0.25);
    } else if (q.look === 'tower') {
      rect(B.window, add(c, [half[0] + 0.02, half[1] * 0.6, 0]), [1, 0, 0], [0, 1, 0], half[2] * 1.6, Math.min(0.35, half[1] * 0.2), [0, 0, 0.25, 1]);
      tube(B.accent, add(c, [0, half[1], 0]), add(c, [0, half[1] + Math.max(0.6, half[1] * 0.4), 0]), 0.06, 0.04, 6);
    } else if (q.look === 'module') {
      for (const s of [-1, 1]) rect(B.dark, add(c, [s * half[0] * 0.5, 0, half[2] + 0.02]), [0, 0, 1], [0, 1, 0], 0.08, half[1] * 1.8);
    }
    return;
  }
  if (q.t === 'ell') { ellipsoid3(M, K(...q.c), q.r[0], q.r[2], q.r[1], Math.max(12, Math.round(seg / 2))); return; }
  if (q.t === 'slab') {
    const pts = q.pts.map((pt) => K(...pt)), nrm = norm(cross(sub(pts[1], pts[0]), sub(pts[3], pts[0]))), c = mul(pts.reduce((s2, pt) => add(s2, pt), [0, 0, 0]), 0.25);
    for (const s of [1, -1]) B.hull.quad(...pts.map((pt, i) => B.hull.v(add(pt, mul(nrm, s * q.th)), mul(nrm, s), [i % 2, i > 1 ? 1 : 0])));
    for (let i = 0; i < 4; i++) {
      const q0 = pts[i], q1 = pts[(i + 1) % 4], e = norm(cross(sub(q1, q0), nrm));
      const out = dot(e, sub(mul(add(q0, q1), 0.5), c)) < 0 ? mul(e, -1) : e;
      B.hull.quad(...[add(q0, mul(nrm, q.th)), add(q1, mul(nrm, q.th)), add(q1, mul(nrm, -q.th)), add(q0, mul(nrm, -q.th))].map((pt) => B.hull.v(pt, out, [0, 0])));
    }
    return;
  }
  if (q.t === 'band') {
    const a = K(q.x0, q.y, q.h), b = K(q.x1, q.y, q.h), dir = norm(sub(b, a)), nb = Math.max(16, seg);
    if (q.r <= 0) {
      tube(M, a, b, q.R, q.R, nb);
      const L = len(sub(b, a));
      for (const t of [0.2, 0.5, 0.8]) { const m = add(a, mul(dir, L * t)); tube(B.accent, sub(m, mul(dir, 0.08)), add(m, mul(dir, 0.08)), q.R * 1.01, q.R * 1.01, nb, false); }
      return;
    }
    const [u, v] = basis(dir);
    loft(M, [ellipseRing(a, u, v, q.R, q.R, nb), ellipseRing(b, u, v, q.R, q.R, nb)]);
    loft(B.dark, [ellipseRing(a, u, v, q.r, q.r, nb), ellipseRing(b, u, v, q.r, q.r, nb)], { inward: true });
    annulus(B.accent, a, mul(dir, -1), q.R, q.r, nb);
    annulus(B.accent, b, dir, q.R, q.r, nb);
  }
}

/** A small light on the lights batch (lamp with the batch object). */
function lampAt(B, pos, col, r) { lamp(B, pos, col, r); }

/**
 * A disc (the primary hull or a second disc): its outline by rays from (cx, cy), its top and bottom
 * surfaces by the thickness at each point, and a rim between them.
 */
function disc3d(B, K, foot, cx, cy, rMax, top, bottom, rhoOf, seg, rad) {
  const N = seg, R = rad;
  const rays = [];
  for (let j = 0; j < N; j++) {
    const a = (j / N) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    let lo = 0, hi = rMax;
    for (let k = 0; k < 26; k++) { const mid = (lo + hi) / 2; if (foot(cx + dx * mid, cy + dy * mid) < 0) lo = mid; else hi = mid; }
    rays.push([dx, dy, lo]);
  }
  const point = (j, s, surf) => {
    const [dx, dy, r] = rays[j], x = cx + dx * r * s, y = cy + dy * r * s;
    const rho = Math.min(0.999, rhoOf(x, y));
    return K(x, y, surf(rho));
  };
  for (const surf of [top, bottom]) {
    const rings = [];
    for (let i = 1; i <= R; i++) { const s = Math.pow(i / R, 0.8); rings.push(rays.map((_, j) => point(j, s, surf))); }
    const c = K(cx, cy, surf(0));
    // the centre: a fan, then the rings
    const up = surf === top ? [0, 1, 0] : [0, -1, 0];
    const ci = B.v(c, up, [cx / TILE, cy / TILE]);
    const first = rings[0].map((q) => B.v(q, up, [q[0] / TILE, q[2] / TILE]));
    for (let j = 0; j < N; j++) B.tri(ci, first[j], first[(j + 1) % N]);
    // smooth normals by finite differences, then quads
    const ids = rings.map((ring, i) => ring.map((q, j) => {
      const tA = sub(ring[(j + 1) % N], ring[(j + N - 1) % N]);
      const tR = sub(rings[Math.min(R - 1, i + 1)][j], rings[Math.max(0, i - 1)][j]);
      let n = norm(cross(tA, tR));
      if (dot(n, up) < 0) n = mul(n, -1);
      return B.v(q, n, [q[0] / TILE, q[2] / TILE]);
    }));
    for (let i = 0; i + 1 < R; i++) for (let j = 0; j < N; j++) B.quad(ids[i][j], ids[i][(j + 1) % N], ids[i + 1][(j + 1) % N], ids[i + 1][j]);
  }
  // the rim: the edge of the top, a slight bulge, the edge of the bottom
  const rimRows = [point.bind(null), null, null];
  void rimRows;
  const rows = [];
  for (const [s, mix] of [[1, 0], [1 + 0.03 / rMax, 0.5], [1, 1]]) {
    rows.push(rays.map((_, j) => {
      const t = point(j, 1, top), b = point(j, 1, bottom), [dx, dy] = rays[j];
      const p = [t[0] + (b[0] - t[0]) * mix, t[1] + (b[1] - t[1]) * mix, t[2] + (b[2] - t[2]) * mix];
      return mix === 0.5 ? [p[0] + dx * (s - 1) * rMax, p[1], p[2] + dy * (s - 1) * rMax] : p;
    }));
  }
  let around = 0;
  const ids = rows.map((row) => row.map((q, j) => {
    const tA = sub(row[(j + 1) % N], row[(j + N - 1) % N]);
    let n = norm(cross(tA, [0, 1, 0]));
    const [dx, dy] = rays[j];
    if (n[0] * dx + n[2] * dy < 0) n = mul(n, -1);
    if (j) around += 0;
    return B.v(q, n, [j / N * 8, q[1] / TILE]);
  }));
  for (let i = 0; i < 2; i++) for (let j = 0; j < N; j++) B.quad(ids[i][j], ids[i][(j + 1) % N], ids[i + 1][(j + 1) % N], ids[i + 1][j]);
}

// ---------------------------------------------------------------- checks, exports, pictures

/** A short hash of the model's geometry (positions and indices, rounded): the same drawing gives the same hash. */
export function geometryHash(root) {
  let s = '';
  root.traverse((o) => {
    if (!o.isMesh || o.userData.noExport) return;
    const p = o.geometry.attributes.position.array, idx = o.geometry.index.array;
    let h = hash32(o.name + ':' + p.length + ':' + idx.length);
    for (let i = 0; i < p.length; i++) h = Math.imul(h ^ Math.round(p[i] * 1000), 0x01000193) >>> 0;
    for (let i = 0; i < idx.length; i++) h = Math.imul(h ^ idx[i], 0x01000193) >>> 0;
    s += o.name + h.toString(16).padStart(8, '0') + ';';
  });
  return hash32(s).toString(16).padStart(8, '0');
}

/**
 * The parts of the model that a GLB carries: no x-ray rooms, no glow sprites. Bow towards +Z, as
 * glTF faces; on its keel: the lowest point at y = 0, centred in plan (whatever the model's origin).
 */
export function forExport(root) {
  const out = new Group();
  out.name = root.name;
  const turned = root.clone(true);
  turned.traverse((o) => { if (o.userData.noExport) o.visible = false; });
  turned.rotation.y = -Math.PI / 2;
  out.add(turned);
  out.updateMatrixWorld(true);
  const box = new Box3();
  turned.traverse((o) => { if (o.isMesh && !o.userData.noExport) box.expandByObject(o); });
  if (!box.isEmpty()) { const c = box.getCenter(new Vector3()); turned.position.set(-c.x, -box.min.y, -c.z); }
  out.userData = { generator: 'starships/procedural', drawingId: root.userData.drawingId, metres: root.userData.metres };
  return out;
}

/** The model as a glTF binary (GLB), the textures in it. */
export async function exportGLB(root, { maxTextureSize = 1024 } = {}) {
  const { GLTFExporter } = await import('./three-gltf.bundle.js');
  const obj = forExport(root);
  obj.updateMatrixWorld(true);
  return new GLTFExporter().parseAsync(obj, { binary: true, onlyVisible: true, maxTextureSize });
}

/** Loads a GLB (an ArrayBuffer or a URL) and turns it back to the model's frame (bow +x). */
export async function loadGLB(src) {
  const { GLTFLoader } = await import('./three-gltf.bundle.js');
  const loader = new GLTFLoader();
  const gltf = typeof src === 'string' ? await loader.loadAsync(src) : await new Promise((res, rej) => loader.parse(src, '', res, rej));
  const g = new Group();
  const scene = gltf.scene;
  scene.rotation.y = Math.PI / 2;
  // on its keel, centred in plan (a GLB of ours already is; another one may not be)
  g.add(scene);
  g.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene);
  if (!box.isEmpty()) { const c = box.getCenter(new Vector3()); scene.position.set(-c.x, -box.min.y, -c.z); }
  g.remove(scene);
  g.add(scene);
  g.name = scene.name || 'ship';
  return g;
}

export { DETAIL };
export const _internals = { Batch, slab, nestRings, DoubleSide };
