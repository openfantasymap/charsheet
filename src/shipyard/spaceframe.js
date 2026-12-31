// The "disc and hull" kit family (generic/saucer): a ship made of parametric solids (a disc-shaped
// primary hull, a neck, a secondary hull, drive nacelles on pylons, a few extra modules), described
// so that both views come from one source:
//   - the deck plan: each deck is the horizontal slice of the solids at the deck's height
//     (`section`), its squares those whose centre is inside the slice;
//   - the top view (the hull's box, the kit's picture): the solids seen from above (`footprint`);
//   - the 3D model (ship3d.js): the same solids as meshes, with the same numbers (`frame`).
// Every shape is a signed field (negative inside, about a distance in squares), so slices and
// outlines are found by sampling it; `contours` traces an outline (marching squares).
//
// Kit coordinates: x towards the bow, y across the beam (starboard +), h up, all in grid squares.
// The disc's rim plane is h = 0 (deck 0 slices it); with no disc, the secondary hull's axis is.
// Clean-room work: our own parameter set and shapes, from the general idea of "a disc, a hull, two
// engines on pylons" that any child draws. No franchise shapes, names or numbers.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180;

/** The disc's thickness profile: [share of the thickness above the rim plane, g(rho) in 0..1]. */
const PROFILES = {
  lens: [0.5, (r) => 1 - r * r],
  dome: [0.8, (r) => Math.sqrt(Math.max(0, 1 - r * r))],
  bowl: [0.2, (r) => Math.sqrt(Math.max(0, 1 - r * r))],
  slab: [0.5, (r) => 1 - smooth((r - 0.72) / 0.28)],
};

/**
 * The secondary hull's profiles: nose and tail lengths (shares of the length), the section's
 * exponent; `point` makes the nose pointed (1 an ogive, 2 straight sides: an arrowhead from above),
 * `slope` a nose whose top slopes down to a flat bottom (an industrial block).
 */
const HULLS = {
  cigar: { nose: 0.22, tail: 0.35, n: 2 },
  teardrop: { nose: 0.3, tail: 0.7, n: 2 },
  box: { nose: 0.08, tail: 0.06, n: 5 },
  wedge: { nose: 0.14, tail: 0.86, n: 3 },
  ogive: { nose: 0.42, tail: 0.2, n: 2, point: 1 },
  arrow: { nose: 0.82, tail: 0.04, n: 4, point: 2 },
  block: { nose: 0.3, tail: 0.05, n: 6, slope: 0.35 },
};

/** Nacelle shapes: the section's half-width and half-height (shares of the radius), the taper to the rear. */
const NACELLES = {
  cylinder: { w: 1, h: 1, taper: 0 },
  flattened: { w: 1.3, h: 0.58, taper: 0 },
  tapered: { w: 1, h: 1, taper: 0.45 },
  segmented: { w: 1, h: 1, taper: 0 },
  blade: { w: 0.55, h: 1.45, taper: 0.15 },
};

/**
 * An angular nacelle's cross-section (kits' revision 3): a convex polygon in unit coordinates (y
 * across, h up, the widest half-width 1, the half-height 1), scaled by the nacelle's half-width and
 * half-height. `slab` a rectangle, `trapezoid` its top `top` times as wide as its bottom (the wider
 * of the two is 1); each corner cut by `bevel` (a share of the half-size). Counter-clockwise.
 */
export function nacellePoly(kind, bevel = 0, top = 1) {
  const t = kind === 'trapezoid' ? top : 1;
  const wb = t <= 1 ? 1 : 1 / t, wt = t <= 1 ? t : 1;
  const corners = [[wb, -1], [wt, 1], [-wt, 1], [-wb, -1]];
  if (!(bevel > 0)) return corners;
  const out = [];
  for (let i = 0; i < 4; i++) {
    const c = corners[i], prev = corners[(i + 3) % 4], next = corners[(i + 1) % 4];
    for (const o of [prev, next]) {
      const dx = o[0] - c[0], dy = o[1] - c[1], l = Math.hypot(dx, dy) || 1;
      out.push([c[0] + dx / l * bevel, c[1] + dy / l * bevel]);
    }
  }
  return out;
}
/** Where a vertical line at y crosses a convex polygon: [lowest h, highest h], or null. */
function polySpan(pts, y) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    if ((ax - y) * (bx - y) > 0 || ax === bx) continue;
    const h = ay + (by - ay) * (y - ax) / (bx - ax);
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  return hi >= lo ? [lo, hi] : null;
}

export const CHOICES = {
  sProfile: Object.keys(PROFILES),
  hProfile: Object.keys(HULLS),
  nShape: Object.keys(NACELLES),
  nSection: ['round', 'slab', 'trapezoid'],
  nMount: ['hull2', 'saucer'],
  nLevel: ['above', 'level', 'below', 'split'],
  pShape: ['blade', 'strut', 'twin', 'wing'],
  podShape: ['ellipsoid', 'box', 'wedge', 'disc'],
  archFoot: ['surface', 'hull2', 'pylons'],
  finDir: ['down', 'up', 'side', 'cross', 'keel'],
  modShape: ['tank', 'box', 'drum'],
  ringKind: ['ring', 'drum'],
  spDir: ['down', 'up', 'both'],
  spKind: ['spire', 'lattice'],
  orient: ['level', 'tail'],
};

/** A small, repeatable pseudo-random sequence (the kit's own clutter: the same parameters, the same ship). */
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
/** A repeatable number in 0..1 from two integers. */
const hash01 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

// ---------------------------------------------------------------- the solids, as numbers

/**
 * The ship's solids from the kit's parameters (already clamped by paramsFor): plain numbers, the
 * same for the plan and the 3D model.
 */
const frames = new Map();
/**
 * The ship's solids from the kit's parameters (already clamped by paramsFor): plain numbers, the
 * same for the plan and the 3D model. Kept for a few parameter sets (it is pure; callers only read it).
 */
export function frame(p) {
  const k = JSON.stringify(p);
  if (frames.has(k)) return frames.get(k);
  const f = makeFrame(p);
  if (frames.size > 24) frames.clear();
  frames.set(k, f);
  return f;
}

function makeFrame(p) {
  const f = { p, rev3: p.kitsRevision >= 3, saucer: null, neck: null, hull2: null, saucer2: null, nacelles: [], pylons: [], rollbar: null, pod: null, wings: null, bridge: null, engineDeck: null, dish: null, bay: null, arch: null, prims: [], drives: [], tail: p.orient === 'tail' };
  const hasHull2 = p.hull2 || !p.saucer;
  // the disc
  if (p.saucer) {
    // a: the rear half-length, af: the front one (the bow longer than the stern with sBowLen > 1)
    const kb = p.sBowLen ?? 1, bow = p.sBow || 0;
    const a = kb === 1 ? p.sLength / 2 : p.sLength / (1 + kb), af = kb === 1 ? a : a * kb;
    const b = p.sLength / 2 * p.sWidth, [up, g] = PROFILES[p.sProfile] || PROFILES.lens;
    const T = p.sThick, rim = p.sRim;
    const t = (rho) => T * (rim + (1 - rim) * g(clamp(rho, 0, 1)));
    const notch = p.sNotch > 0 ? { apex: Math.min(-a + p.sNotch * a * 1.6, -a * 0.12), half: p.sNotchW * b } : null;
    const plain = bow === 0 && kb === 1;
    // rho: 0 at the centre, 1 on the outline. The bow's half is narrowed towards a point:
    // half-width (1 - t²)^e instead of the ellipse's (1 - t²)^0.5, by stretching y.
    const e = 0.5 + 0.9 * bow;
    const rho = plain ? (x, y) => Math.hypot(x / a, y / b) : (x, y) => {
      if (x <= 0) return Math.hypot(x / a, y / b);
      if (x >= af) return Math.hypot(x / af, y / b);
      const u = x / af, w = bow > 0 ? Math.pow(Math.max(1e-9, 1 - u * u), e - 0.5) : 1;
      return Math.hypot(u, y / (b * Math.max(w, 1e-6)));
    };
    f.saucer = { a, af, b, up, t, T, notch, plain, rho, front: p.sFront > 0 ? af * (1 - p.sFront) : null, rear: p.sRear > 0 ? -a * (1 - p.sRear) : null };
    f.saucer.top = (rho) => up * t(rho);
    f.saucer.bottom = (rho) => -(1 - up) * t(rho);
    if (p.sBridge > 0) f.bridge = { x: 0, r: Math.max(0.6, p.sBridge * Math.min(a, b) * 0.2), h: f.saucer.top(0) };
    if (p.sEngines > 0) {
      const x1 = notch ? Math.min(notch.apex + 0.5, -a * 0.35) : -a * 0.72, len = Math.max(1, a * 0.28);
      f.engineDeck = { x0: x1 - len, x1, w: Math.max(0.8, p.sEngines * b * 0.32), hgt: 0.5 + p.sEngines * 1.1 };
    }
  }
  const S = f.saucer;
  const rhoAt = (x, y) => (S ? S.rho(x, y) : 1);
  // the secondary hull, joined to the disc by the neck
  if (hasHull2) {
    const L = p.hLength, kind = HULLS[p.hProfile] || HULLS.cigar;
    let xj, topH;
    if (S) {
      const rx = -S.a * p.neckPos, sb = S.bottom(rhoAt(rx, 0));
      if (p.neck > 0) {
        const A = p.neckAngle * RAD;
        const bx = rx - p.neck * Math.sin(A), bh = sb - p.neck * Math.cos(A);
        f.neck = { rx, sb, bx, bh, A, ca: p.neckChord / 2, cb: p.neckWidth / 2, top: sb + 0.6, bot: bh - 0.6 };
        xj = bx; topH = bh;
      } else { xj = rx; topH = sb + Math.min(1, p.hHeight * 0.25); }
    } else { xj = L * (0.5 - p.hJoin) ; topH = p.hHeight / 2; }
    const xf = xj + p.hJoin * L, xr = xf - L;
    const ry0 = p.hWidth / 2, rh0 = p.hHeight / 2;
    const hc = topH - rh0 + (S ? 0.35 : 0);
    // the nose: round (a quarter ellipse), an ogive (1 - v^1.8: tangent to the body, a point at the
    // tip) or straight sides; hBow lengthens a round nose and turns it into an ogive
    const hBow = p.hBow || 0;
    const noseL = hBow > 0 ? Math.max(kind.nose, kind.nose + hBow * (0.5 - kind.nose)) : kind.nose;
    const noseF = (v) => {
      const round = Math.sqrt(Math.max(0, 1 - v ** 2));
      if (kind.slope) return 1 - 0.3 * v * v;
      const k = kind.point ? 1 : hBow;
      if (k <= 0) return round;
      const pointed = kind.point === 2 ? 1 - v : 1 - Math.pow(v, 1.8);
      return k >= 1 ? pointed : round * (1 - k) + pointed * k;
    };
    const scale = (u) => {
      u = clamp(u, 0, 1);
      const nose = u > 1 - noseL ? noseF((u - (1 - noseL)) / noseL) : 1;
      const tail = u < kind.tail ? (1 - p.hTaper) + p.hTaper * Math.sin((u / kind.tail) * Math.PI / 2) : 1;
      return Math.max(0.04, nose * tail);
    };
    const wedge = p.hProfile === 'wedge', arrow = p.hProfile === 'arrow';
    // a block's nose: its top slopes down to the bow, its bottom stays flat
    const slopeV = (u) => (u > 1 - noseL ? (clamp(u, 0, 1) - (1 - noseL)) / noseL : 0);
    const rh = kind.slope ? (u) => rh0 * scale(u) / noseF(slopeV(u)) * (1 - kind.slope * slopeV(u))
      : arrow ? (u) => rh0 * (0.3 + 0.7 * scale(u))
        : (u) => rh0 * scale(u) * (wedge ? 0.6 + 0.4 * clamp(u, 0, 1) : 1);
    f.hull2 = { xr, xf, L, ry0, rh0, hc, n: kind.n, scale, ry: (u) => ry0 * scale(u), rh };
    if (kind.slope) f.hull2.hcAt = (u) => hc - rh0 * kind.slope * slopeV(u);
    if (p.dish > 0) {
      const H2 = f.hull2, u = 1 - kind.nose * 0.55;
      f.dish = { x: xr + u * L, h: hc + p.dishPos * H2.rh(u) * 0.45, r: Math.max(0.4, p.dish * Math.min(H2.ry(u), H2.rh(u)) * 0.95) };
    }
    if (p.bay > 0) {
      const H2 = f.hull2;
      f.bay = { x: xr, h: hc, w: Math.max(0.4, H2.ry(0) * 1.6 * p.bay), hgt: Math.max(0.4, H2.rh(0) * 1.3 * p.bay) };
    }
    if (p.saucer2 > 0) {
      const H2 = f.hull2, u = p.s2Pos, x = xr + u * L, a2 = Math.max(1.2, (S ? S.a : ry0 * 2.4) * 0.55 * p.saucer2), t2 = Math.max(0.5, (S ? S.T : rh0) * 0.45 * p.saucer2 + 0.3);
      f.saucer2 = { x, a: a2, b: a2, t2, h: hc + H2.rh(u) * 0.85 + t2 * 0.35 };
    }
  } else if (p.saucer2 > 0 && S) {
    const a2 = Math.max(1.2, S.a * 0.5 * p.saucer2), t2 = Math.max(0.5, S.T * 0.45 * p.saucer2 + 0.3);
    f.saucer2 = { x: -S.a * 0.25, a: a2, b: a2, t2, h: S.bottom(0.3) - t2 * 0.35 };
  }
  // the mount: where pylons start
  const H2 = f.hull2;
  const onHull = p.nMount === 'hull2' && H2;
  const mount = onHull
    ? { xr: H2.xr, xf: H2.xf, w: H2.ry(0.3) * 0.8, h: H2.hc, top: H2.hc + H2.rh(0.3), bottom: H2.hc - H2.rh(0.3) }
    : S ? { xr: -S.a * 0.95, xf: S.a * 0.2, w: S.b * 0.55, h: 0, top: S.top(0.6), bottom: S.bottom(0.6), disc: true }
      : { xr: H2.xr, xf: H2.xf, w: H2.ry(0.3) * 0.8, h: H2.hc, top: H2.hc + H2.rh(0.3), bottom: H2.hc - H2.rh(0.3) };
  f.mount = mount;
  // the nacelles: pairs, then one on the keel line if their number is odd
  const n = Math.round(p.nacelles), R = p.nDiam / 2, shape = NACELLES[p.nShape] || NACELLES.cylinder;
  const xn = mount.xr + p.nLength / 2 - 2 + p.nFore;
  // where the pylons meet the nacelles: pAt along them, rear to front (0.4, the old place, by default)
  const pAt = p.pAt ?? 0.4;
  const tipX = pAt === 0.4 ? xn - p.nLength * 0.1 : xn + (pAt - 0.5) * p.nLength;
  // and the hull: from the sweep, or pRoot along the mount (rear to front)
  const rootAt = (m) => (p.pRoot > 0 ? m.xr + p.pRoot * (m.xf - m.xr) : tipX + p.pLen * Math.tan(p.pSweep * RAD));
  // on the disc: the pylons start at its rim, where the nacelles' roots are
  if (mount.disc) { const rx = clamp(p.pRoot > 0 ? rootAt(mount) : tipX, -S.a * 0.9, S.a * 0.9); mount.w = S.b * Math.sqrt(Math.max(0.04, 1 - (rx / S.a) ** 2)) * 0.92; }
  const ang = (p.nLevel === 'level' ? 0 : p.pAngle) * RAD;
  const pairs = Math.floor(n / 2);
  const rootX = clamp(rootAt(mount), mount.xr + 0.5, Math.max(mount.xr + 0.5, mount.xf - 0.5));
  const chord = Math.max(0.6, p.pChord * p.nLength);
  const taper = p.pTaper ?? 1;
  // an angular section (slab, trapezoid): its polygon; round nacelles have none
  const sec = p.nSection && p.nSection !== 'round' ? p.nSection : null;
  const poly = sec ? nacellePoly(sec, p.nBevel ?? 0.15, p.nTop ?? 0.6) : null;
  const nac = (x, y, h) => ({ x, y, h, L: p.nLength, R, shape: p.nShape, sw: shape.w, sh: shape.h, taper: shape.taper, ...(poly ? { sec, poly } : {}) });
  let same = 0;
  for (let k = 0; k < pairs; k++) {
    const sign = p.nLevel === 'below' ? -1 : p.nLevel === 'level' ? 0 : p.nLevel === 'split' && k % 2 === 1 ? -1 : 1;
    const idx = p.nLevel === 'split' ? Math.floor(k / 2) : same++;
    let yT = mount.w + p.pLen * Math.cos(ang) + idx * p.nSpread + R * shape.w * 0.6;
    let hT = mount.h + sign * (p.pLen * Math.sin(ang) + (sign ? Math.max(0, (sign > 0 ? mount.top : -mount.bottom) - mount.h) * 0.6 : 0));
    // faired in: towards the hull's side, at the hull's height (1: the nacelle's axis on the side)
    const embed = p.nEmbed || 0;
    if (embed > 0) {
      const side0 = (mount.disc ? mount.w : mount.w / 0.8) + idx * p.nSpread;
      yT += embed * (side0 - yT);
      hT += embed * (mount.h - hT);
    }
    for (const side of [1, -1]) {
      f.nacelles.push(nac(xn, side * yT, hT));
      if (embed >= 0.25) {
        // a fairing: the nacelle's flank blended into the hull's
        const inner = Math.max(0.2, mount.w * 0.55);
        f.prims.push({ t: 'ell', c: [xn - p.nLength * 0.06, side * (yT + inner) / 2, (hT + mount.h) / 2], r: [p.nLength * 0.42, Math.max(0.3, (yT - inner) / 2 + R * 0.25), Math.max(0.3, R * shape.h * 0.75 * Math.min(1, embed + 0.2))], floor: true, mat: 'hull', look: 'fairing' });
      }
      const root = { x: rootX, y: side * mount.w * 0.6, h: mount.h + (sign > 0 ? (mount.top - mount.h) * 0.4 : sign < 0 ? (mount.bottom - mount.h) * 0.4 : 0) };
      f.pylons.push({ from: root, to: { x: tipX, y: side * yT, h: hT }, chord: p.pShape === 'wing' ? Math.max(chord, (mount.xf - mount.xr) * 0.35) : chord, shape: p.pShape, taper });
    }
  }
  if (n % 2 === 1) {
    const sign = p.nLevel === 'below' ? -1 : 1;
    const hT = sign > 0 ? mount.top + p.pLen * 0.7 + R * shape.h : mount.bottom - p.pLen * 0.7 - R * shape.h;
    f.nacelles.push(nac(xn, 0, hT));
    f.pylons.push({ from: { x: rootX, y: 0, h: sign > 0 ? mount.top - 0.3 : mount.bottom + 0.3 }, to: { x: tipX, y: 0, h: hT }, chord, shape: p.pShape === 'twin' ? 'blade' : p.pShape, taper });
  }
  // extras
  const outer = f.nacelles.filter((q) => q.y > 0).sort((a1, b1) => b1.y - a1.y)[0];
  if (p.rollbar && outer) {
    const h = Math.max(outer.h, mount.top + 1);
    f.rollbar = { x: tipX, y: outer.y, h, chord: Math.max(0.8, chord * 0.5) };
  }
  // an arch (a rollbar over the disc or the hull): two legs and a bar
  const wideArch = p.arch > 0 && (p.archSpan > 0 || (p.archSweep || 0) !== 0 || (p.archFoot || 'surface') !== 'surface');
  if (wideArch) archWide(f, p, mount);
  else if (p.arch > 0) {
    const over = S || H2;
    const span = (x) => (S ? S.b * Math.sqrt(Math.max(0.05, 1 - (x / (x > 0 ? S.af : S.a)) ** 2)) : H2.ry(hullU(H2, x)));
    const x = S ? p.archPos * (p.archPos > 0 ? S.af : S.a) * 0.8 : (H2.xr + H2.xf) / 2 + p.archPos * H2.L * 0.4;
    const yS = Math.max(0.6, p.arch * span(x) * 0.98);
    const ch = p.archChord;
    const s0 = surfaces(f, x, yS), s1 = surfaces(f, x, 0);
    const base = s0 ? s0.top - 0.15 : (S ? S.top(0.95) : H2.hc);
    const top = (s1 ? s1.top : base) + p.archH;
    const legW = 0.25 + ch * 0.1, barH = 0.3 + ch * 0.06;
    for (const side of [1, -1]) f.prims.push({ t: 'box', c: [x, side * yS, (base + top) / 2], half: [ch / 2, legW, Math.max(0.2, (top - base) / 2)], floor: false, mat: 'hull', look: 'plain' });
    f.prims.push({ t: 'box', c: [x, 0, top], half: [ch / 2, yS + legW, barH], floor: false, mat: 'hull', look: 'plain' });
    f.arch = { x, y: yS, h: top + barH, chord: ch };
    void over;
  }
  if (p.pod > 0) {
    // its size from the nacelles' (the old coupling), unless podLength, podWidth, podHeight say
    let len = Math.max(1.5, p.pod * p.nLength * 0.45), r = Math.max(0.5, p.pod * R * 1.4);
    let ry = r * (p.podW ?? 1);
    const shape = p.podShape || 'ellipsoid', fore = p.podFore || 0;
    let hr = shape === 'ellipsoid' ? r : shape === 'box' ? r * 0.7 : shape === 'wedge' ? r * 0.55 : r * 0.5;   // its half-height
    if (p.podLength > 0) len = p.podLength;
    if (p.podWidth > 0) ry = p.podWidth / 2;
    if (p.podHeight > 0) { const k = hr / r; hr = p.podHeight / 2; r = hr / k; }
    if (f.arch) f.pod = { x: f.arch.x + fore, y: 0, h: f.arch.h + hr * 0.85, len, r, ry, shape, hr };
    else if (f.rollbar) f.pod = { x: f.rollbar.x + fore, y: 0, h: f.rollbar.h + r * 0.6, len, r, ry, shape, hr };
    else {
      const x = (mount.xr + mount.xf) / 2 - (mount.xf - mount.xr) * 0.15 + fore;
      f.pod = { x, y: 0, h: mount.top + r * 0.7 + (p.podFrame || 0), len, r, ry, shape, hr };
      if (p.podFrame > 0) {
        // raised on a frame: two struts on each side, from the hull's top to the pod's underside
        const s = surfaces(f, x, 0), base = s ? s.top - 0.2 : mount.top;
        const under = f.pod.h - hr * 0.6, sy = Math.max(0.3, Math.min(ry * 0.55, 3));
        for (const dx of [-len * 0.22, len * 0.22]) for (const side of [1, -1]) {
          const sb = surfaces(f, x + dx * 1.3, side * sy * 1.15);
          f.prims.push({ t: 'cone', a: [x + dx * 1.3, side * sy * 1.15, sb ? sb.top - 0.2 : base], b: [x + dx, side * sy, under], r0: 0.32 + r * 0.05, r1: 0.26 + r * 0.04, floor: false, mat: 'hull', look: 'strut' });
        }
      }
    }
  }
  if (p.wings > 0) {
    const body = H2 ? { xr: H2.xr, xf: H2.xf, w: H2.ry(0.4) * 0.9, h: H2.hc } : { xr: -S.a * 0.9, xf: S.a * 0.1, w: S.b * 0.7, h: 0 };
    const rootC = (body.xf - body.xr) * 0.45, span = 2 + p.wings * 14, sw = p.wSweep * RAD;
    const rx1 = body.xr + rootC * 1.3;
    f.wings = { y0: body.w, y1: body.w + span, h: body.h, rootX0: rx1 - rootC, rootX1: rx1, tipX1: rx1 - span * Math.tan(sw), tipC: rootC * 0.35, t: 0.3 };
  }
  newParts(f, p);
  return f;
}

/**
 * A wide arch (kits' revision 3): a bar over the ship whose half-span is `archSpan` times the
 * ship's half-beam (nacelles included), so it can reach past the disc; its two halves swept back by
 * `archSweep` (a chevron from above); its legs down to `archFoot`: the surface under the bar's ends
 * (`surface`), the secondary hull's flanks (`hull2`) or the outer nacelle pylons near the nacelles
 * (`pylons`). Each half of the bar and each leg is a flat plate (a `slab` primitive).
 */
function archWide(f, p, mount) {
  const S = f.saucer, H2 = f.hull2;
  const x = S ? p.archPos * (p.archPos > 0 ? S.af : S.a) * 0.8 : (H2.xr + H2.xf) / 2 + p.archPos * H2.L * 0.4;
  const span = (xx) => (S ? S.b * Math.sqrt(Math.max(0.05, 1 - (xx / (xx > 0 ? S.af : S.a)) ** 2)) : H2.ry(hullU(H2, xx)));
  let half = S ? S.b : H2.ry0;
  for (const N of f.nacelles) half = Math.max(half, Math.abs(N.y) + N.R * N.sw);
  const yS = p.archSpan > 0 ? Math.max(0.6, p.archSpan * half) : Math.max(0.6, p.arch * span(x) * 0.98);
  const xe = x - yS * Math.tan((p.archSweep || 0) * RAD);
  const ch = p.archChord, legW = 0.25 + ch * 0.1, barH = 0.3 + ch * 0.06;
  // the feet, starboard (the port ones mirror them)
  const surfaceFoot = () => { const s0 = surfaces(f, xe, yS); return [xe, yS, s0 ? s0.top - 0.15 : (S ? S.top(0.95) : H2.hc)]; };
  let foot = null;
  if (p.archFoot === 'pylons') {
    const P = f.pylons.filter((q) => q.to.y > 0).sort((a, b) => b.to.y - a.to.y)[0];
    if (P) foot = [0, 1, 2].map((k) => { const a = [P.from.x, P.from.y, P.from.h][k], b = [P.to.x, P.to.y, P.to.h][k]; return a + (b - a) * 0.85; });
  } else if (p.archFoot === 'hull2' && H2) {
    const u = clamp(hullU(H2, xe), 0, 1), hc = H2.hcAt ? H2.hcAt(u) : H2.hc;
    foot = [clamp(xe, H2.xr + 0.3, H2.xf - 0.3), H2.ry(u) * 0.85, hc + H2.rh(u) * 0.35];
  }
  if (!foot) foot = surfaceFoot();
  const s1 = surfaces(f, x, 0);
  const top = Math.max(s1 ? s1.top : foot[2], foot[2] + 0.3) + p.archH;
  for (const side of [1, -1]) {
    f.prims.push({ t: 'slab', pts: [[x + ch / 2, 0, top], [x - ch / 2, 0, top], [xe - ch / 2, side * yS, top], [xe + ch / 2, side * yS, top]], th: barH, floor: false, mat: 'hull', look: 'arch' });
    const [fx, fy, fh] = foot;
    f.prims.push({ t: 'slab', pts: [[xe + ch / 2, side * yS, top], [xe - ch / 2, side * yS, top], [fx - ch / 2, side * fy, fh], [fx + ch / 2, side * fy, fh]], th: legW, floor: false, mat: 'hull', look: 'arch' });
  }
  f.arch = { x, y: yS, h: top + barH, chord: ch, xe, foot };
  void mount;
}

/**
 * The newer parts, as primitives (`f.prims`): fins and sponsons, a spine with modules, an engine
 * block, drive bells, rings and drums, spires and lattice towers, superstructure towers and
 * industrial clutter. Each is {t, …shape, floor, mat, look}: `floor` when decks can stand in it,
 * `mat` its material, `look` how the 3D model draws it.
 */
function newParts(f, p) {
  const S = f.saucer, H2 = f.hull2;
  // the main body: the secondary hull, else the disc
  const body = H2
    ? { x0: H2.xr, x1: H2.xf, hc: H2.hcAt ? H2.hcAt(0) : H2.hc, ry: H2.ry0, rh: H2.rh0, ryAt: (x) => H2.ry(hullU(H2, x)), rhAt: (x) => H2.rh(hullU(H2, x)), hcAt: (x) => (H2.hcAt ? H2.hcAt(hullU(H2, x)) : H2.hc) }
    : { x0: -S.a, x1: S.af, hc: 0, ry: S.b, rh: S.T / 2, ryAt: (x) => S.b * Math.sqrt(Math.max(0, 1 - (x / (x > 0 ? S.af : S.a)) ** 2)), rhAt: (x) => Math.max(0.2, S.t(Math.min(1, Math.abs(x) / (x > 0 ? S.af : S.a))) / 2), hcAt: () => 0 };
  const P = f.prims;
  // fins: thin plates on the body at finPos, in the directions finDir says
  if (p.fins > 0) {
    const x = body.x0 + p.finPos * (body.x1 - body.x0);
    const ry = Math.max(0.3, body.ryAt(x)), rh = Math.max(0.3, body.rhAt(x)), hc = body.hcAt(x);
    const rc = Math.max(1, (body.x1 - body.x0) * 0.16) * (0.6 + p.fins * 0.6), span = 0.8 + p.fins * 10, tc = rc * 0.5;
    const back = span * Math.tan(p.finSweep * RAD), th = 0.12 + p.fins * 0.16, c = Math.cos(p.finCant * RAD), s = Math.sin(p.finCant * RAD);
    const dirs = { down: [[s, -c], [-s, -c]], up: [[s, c], [-s, c]], side: [[c, s], [-c, s]], cross: [[s, c], [-s, c], [s, -c], [-s, -c]], keel: [[0, 1], [0, -1]] }[p.finDir] || [];
    for (const [dy, dh] of dirs) {
      const k = 0.9 / Math.hypot(dy / ry, dh / rh);
      const r0 = [x, dy * k, hc + dh * k], t0 = [x, dy * (k + span), hc + dh * (k + span)];
      P.push({ t: 'slab', pts: [[r0[0] + rc / 2, r0[1], r0[2]], [r0[0] - rc / 2, r0[1], r0[2]], [t0[0] - back - tc / 2, t0[1], t0[2]], [t0[0] - back + tc / 2, t0[1], t0[2]]], th, floor: false, mat: 'hull', look: 'fin' });
    }
  }
  // sponsons: blisters on the body's flanks
  if (p.sponsons > 0) {
    const x = body.x0 + p.spPos * (body.x1 - body.x0), L = body.x1 - body.x0;
    const ry = body.ryAt(x), rh = body.rhAt(x), hc = body.hcAt(x);
    const r = [Math.max(1, L * (0.06 + 0.12 * p.sponsons)), Math.max(0.4, body.ry * (0.15 + 0.3 * p.sponsons)), Math.max(0.4, body.rh * (0.2 + 0.35 * p.sponsons))];
    for (const side of [1, -1]) P.push({ t: 'ell', c: [x, side * Math.max(0.3, ry * 0.9), hc + p.spLevel * rh * 0.6], r, floor: true, mat: 'hull', look: 'sponson' });
  }
  // the stern: the spine's end, then an engine block, then the drive bells
  let stern = body.x0, sy = 0, sh = body.hc;
  if (p.spine > 0) {
    const x0 = body.x0 - p.spine, x1 = body.x0 + Math.min(1, (body.x1 - body.x0) * 0.2);
    P.push({ t: 'box', c: [(x0 + x1) / 2, 0, body.hc], half: [(x1 - x0) / 2, p.spineW / 2, p.spineW / 2], floor: !p.spineOpen, mat: p.spineOpen ? 'dark' : 'hull', look: p.spineOpen ? 'truss' : 'beam' });
    stern = x0;
  }
  // modules: along the spine (or the body with no spine), one on the axis or several around it
  if (p.modules > 0) {
    const onSpine = p.spine > 0;
    const c0 = onSpine ? stern + p.modLen * 0.1 : body.x0, c1 = onSpine ? body.x0 - 0.3 : body.x1;
    const m = Math.round(p.modules), k = Math.round(p.modAround), each = (c1 - c0) / m;
    const len = Math.max(0.6, Math.min(p.modLen, each * 0.92)), rad = p.modDiam / 2;
    const around = k === 1 && onSpine ? 0 : (onSpine ? p.spineW / 2 : Math.min(body.ry, body.rh)) + rad * 0.9;
    const a0 = k === 2 ? 0 : k % 2 === 0 ? Math.PI / k : Math.PI / 2;
    for (let i = 0; i < m; i++) {
      const x = c0 + (i + 0.5) * each;
      for (let j = 0; j < (around ? k : 1); j++) {
        const an = a0 + (j / k) * Math.PI * 2, y = around * Math.cos(an), h = body.hc + around * Math.sin(an);
        if (p.modShape === 'box') P.push({ t: 'box', c: [x, y, h], half: [len / 2, rad, rad], floor: true, mat: (i + j) % 3 === 1 ? 'accent' : 'hull', look: 'module' });
        else P.push({ t: 'cone', a: [x - len / 2, y, h], b: [x + len / 2, y, h], r0: rad, r1: rad, floor: true, mat: p.modShape === 'tank' && (i + j) % 2 ? 'accent' : 'hull', look: p.modShape });
      }
    }
  }
  if (p.block > 0) {
    const hx = 1 + p.block * 5, hy = Math.max(0.8, body.ry * (0.6 + p.block * 0.9)), hh = Math.max(0.8, body.rh * (0.6 + p.block * 0.7));
    sy = p.blockOff * hy * 0.7; sh = body.hc + p.blockH * hh * 0.7;
    P.push({ t: 'box', c: [stern - hx * 0.6, sy, sh], half: [hx, hy, hh], floor: true, mat: 'hull', look: 'block' });
    stern -= hx * 1.6;
  }
  if (p.drives > 0) {
    const n = Math.round(p.drives), R = p.dDiam / 2, r0 = Math.max(0.15, R * (1 - 0.75 * p.dFlare));
    // one on the axis; two to six in a ring, just touching; seven: six round one
    let at = [[0, 0]];
    if (n > 1) {
      const m = n === 7 ? 6 : n, rc = n === 7 ? R * 2.1 : R * 1.08 / Math.sin(Math.PI / m), a0 = m === 2 ? 0 : Math.PI / 2;
      at = Array.from({ length: m }, (_, j) => [rc * Math.cos(a0 + (j / m) * Math.PI * 2), rc * Math.sin(a0 + (j / m) * Math.PI * 2)]);
      if (n === 7) at.unshift([0, 0]);
    }
    for (const [dy, dh] of at) {
      const y = sy + dy, h = sh + dh, a = [stern + 0.3, y, h], b = [stern - p.dLength, y, h];
      P.push({ t: 'cone', a, b, r0, r1: R, floor: false, mat: 'dark', look: 'bell', flare: p.dFlare });
      f.drives.push({ pos: b, dir: [-1, 0, 0], r: R, throat: [stern + 0.1, y, h], r0 });
    }
  }
  // rings and drums round the thrust axis, along the whole ship
  const shipX0 = Math.min(...P.filter((q) => q.look === 'bell').map((q) => q.b[0]), stern), shipX1 = S ? Math.max(S.af, body.x1) : body.x1;
  if (p.rings > 0) {
    const n = Math.round(p.rings), step = p.ringW + p.ringGap, xc = shipX0 + (shipX1 - shipX0) * p.ringPos;
    const r = p.ringKind === 'drum' ? 0 : Math.max(0.3, p.ringR - p.ringT);
    for (let i = 0; i < n; i++) {
      const x = xc + (i - (n - 1) / 2) * step;
      P.push({ t: 'band', x0: x - p.ringW / 2, x1: x + p.ringW / 2, y: 0, h: body.hc, R: p.ringR, r, floor: true, mat: 'hull', look: p.ringKind });
      if (r > 0 && p.ringSpokes > 0) {
        const hub = Math.max(0.3, Math.min(body.ryAt(x) || body.ry, body.rhAt(x) || body.rh) * 0.6), m = Math.round(p.ringSpokes);
        for (let j = 0; j < m; j++) {
          const an = Math.PI / 2 + (j / m) * Math.PI * 2, cy = Math.cos(an), ch = Math.sin(an);
          P.push({ t: 'cone', a: [x, cy * hub, body.hc + ch * hub], b: [x, cy * (r + 0.2), body.hc + ch * (r + 0.2)], r0: 0.2 + p.ringW * 0.05, r1: 0.2 + p.ringW * 0.05, floor: false, mat: 'hull', look: 'strut' });
        }
      }
    }
  }
  // spires and lattice towers in a grid under (or over) the body
  if (p.spires > 0) {
    const n = Math.round(p.spires), rows = Math.min(Math.round(p.spRows), n), cols = Math.ceil(n / rows), sp = p.spSpacing;
    const pc = (body.x0 + body.x1) / 2, r0 = p.spDiam / 2, r1 = Math.max(0.04, r0 * (1 - p.spTaper));
    const dirs = p.spDir === 'both' ? [-1, 1] : p.spDir === 'up' ? [1] : [-1];
    for (let col = 0; col < cols; col++) {
      const inCol = col < cols - 1 ? rows : n - rows * (cols - 1);
      for (let row = 0; row < inCol; row++) {
        const x = pc + (col - (cols - 1) / 2) * sp, off = row - (inCol - 1) / 2, y = off * sp;
        const centre = 1 - Math.abs(col - (cols - 1) / 2) / Math.max(1, cols / 2);
        const len = p.spLen * (1 - p.spVary * hash01(col, Math.abs(off) * 2)) * (1 + 0.25 * p.spVary * centre);
        const s = surfaces(f, x, y);
        for (const dir of dirs) {
          const base = s ? (dir < 0 ? s.bottom + 0.3 : s.top - 0.3) : body.hc + dir * body.rh * 0.8;
          const l = dir > 0 && dirs.length > 1 ? len * 0.5 : len;
          P.push({ t: 'cone', a: [x, y, base], b: [x, y, base + dir * l], r0, r1, floor: p.spKind === 'spire' && r0 >= 1, mat: 'hull', look: p.spKind });
        }
      }
    }
  }
  // superstructure towers on top, set unevenly as on a working ship
  if (p.towers > 0) {
    const PX = [0.25, 0.62, 0.42, 0.8], PY = [0.35, -0.3, -0.05, 0.5], HK = [1, 0.75, 1.35, 0.6];
    for (let i = 0; i < Math.round(p.towers); i++) {
      const x = body.x0 + PX[i] * (body.x1 - body.x0), y = PY[i] * body.ry, ht = p.towerH * HK[i];
      const s = surfaces(f, x, y), base = s ? s.top - 0.3 : body.hc + body.rh;
      P.push({ t: 'box', c: [x, y, base + ht / 2], half: [0.8 + p.towerH * 0.1 + body.ry * 0.1, 0.6 + body.ry * 0.14, ht / 2 + 0.15], floor: true, mat: i % 2 ? 'accent' : 'hull', look: 'tower' });
    }
  }
  // industrial clutter: boxes, pipes and tanks on the top, the flanks and the bottom
  if (p.clutter > 0) {
    const rand = lcg(0x51ee + Math.round(p.clutter * 100) * 7919 + Math.round((body.x1 - body.x0) * 10));
    const area = (body.x1 - body.x0) * body.ry * 2, count = Math.round(p.clutter * clamp(area / 3, 4, 90));
    for (let i = 0; i < count; i++) {
      const x = body.x0 + 0.5 + rand() * Math.max(0.1, body.x1 - body.x0 - 1), side = rand();
      const kind = rand(), mat = rand() < 0.6 ? 'hull' : rand() < 0.6 ? 'dark' : 'accent';
      const ry = body.ryAt(x), y = (rand() * 2 - 1) * ry * 0.85;
      if (ry < 0.3) continue;
      const s = surfaces(f, x, y);
      if (!s) continue;
      const hx = 0.3 + rand() * 1.2, hy = 0.2 + rand() * 0.6, hh = 0.15 + rand() * 0.45;
      if (side < 0.72) {
        const top = side < 0.6, h = top ? s.top + hh - 0.08 : s.bottom - hh + 0.08;
        if (kind < 0.6) P.push({ t: 'box', c: [x, y, h], half: [hx, hy, hh], floor: false, mat, look: 'plain' });
        else if (kind < 0.85) { const r = 0.08 + rand() * 0.16; P.push({ t: 'cone', a: [x - hx * 2, y, (top ? s.top : s.bottom) + (top ? r : -r)], b: [x + hx * 2, y, (top ? s.top : s.bottom) + (top ? r : -r)], r0: r, r1: r, floor: false, mat: 'dark', look: 'pipe' }); }
        else P.push({ t: 'cone', a: [x - hx, y, h + (top ? hy : -hy) * 0.5], b: [x + hx, y, h + (top ? hy : -hy) * 0.5], r0: hy, r1: hy, floor: false, mat, look: 'tank' });
      } else {
        const sg = side < 0.86 ? 1 : -1, yy = sg * (ry + hy - 0.1), hc = body.hcAt(x) + (rand() - 0.5) * body.rhAt(x);
        P.push({ t: 'box', c: [x, yy, hc], half: [hx, hy, hh], floor: false, mat, look: 'plain' });
      }
    }
  }
  for (const q of P) q.bb = primBounds(q);
}

// ---------------------------------------------------------------- fields

const sdEllipse = (x, y, a, b) => (Math.hypot(x / a, y / b) - 1) * Math.min(a, b);
const sdBox = (x, y, cx, cy, hx, hy) => Math.max(Math.abs(x - cx) - hx, Math.abs(y - cy) - hy);
function sdSegment(x, y, ax, ay, bx, by, r) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1);
  return Math.hypot(x - ax - t * dx, y - ay - t * dy) - r;
}
/** A convex polygon (counter-clockwise or not): the largest signed distance to its edges' lines. */
function sdConvex(x, y, pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    s += (bx - ax) * (by + ay);
  }
  const sign = s > 0 ? 1 : -1;
  let d = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const ex = bx - ax, ey = by - ay, len = Math.hypot(ex, ey) || 1e-9;
    d = Math.max(d, sign * ((x - ax) * ey - (y - ay) * ex) / len);
  }
  return d;
}

/** A convex polygon, either way round: the largest signed distance to its edges' lines (negative inside). */
function sdPoly(x, y, pts) {
  let a2 = 0;
  for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; a2 += ax * by - bx * ay; }
  const sign = a2 > 0 ? 1 : -1;
  let d = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey) || 1e-9;
    d = Math.max(d, sign * ((x - ax) * ey - (y - ay) * ex) / l);
  }
  return d;
}

/** The disc seen from above: an ellipse less its notch and its front cut. */
export function saucerFoot(S, x, y) {
  let d = S.plain ? sdEllipse(x, y, S.a, S.b) : (S.rho(x, y) - 1) * Math.min(S.a, S.af, S.b);
  if (S.notch) {
    const { apex, half } = S.notch, depth = apex + S.a, k = half / Math.max(0.3, depth);
    const inN = Math.max(x - apex, (Math.abs(y) - k * (apex - x)) / Math.sqrt(1 + k * k));
    d = Math.max(d, -inN);
  }
  if (S.front !== null) d = Math.max(d, x - S.front);
  if (S.rear !== null) d = Math.max(d, S.rear - x);
  return d;
}

export const hullU = (H, x) => (x - H.xr) / H.L;
function hull2Foot(H, x, y) {
  const u = hullU(H, x);
  if (u < 0 || u > 1) return Math.max(H.xr - x, x - H.xf, Math.abs(y) - H.ry0);
  return Math.max(Math.abs(y) - H.ry(u), H.xr - x, x - H.xf);
}
export function hull2Sec(H, x, y, h) {
  const u = hullU(H, x);
  const ends = Math.max(H.xr - x, x - H.xf);
  if (u < 0 || u > 1) return Math.max(ends, 0.01);
  const ry = H.ry(u), rh = H.rh(u), hc = H.hcAt ? H.hcAt(u) : H.hc;
  const q = (Math.abs(y) / ry) ** H.n + (Math.abs(h - hc) / rh) ** H.n;
  return Math.max((Math.pow(q, 1 / H.n) - 1) * Math.min(ry, rh), ends);
}
export function nacRadius(N, u) {
  const front = u > 0.93 ? Math.sqrt(Math.max(0, 1 - ((u - 0.93) / 0.07) ** 2)) : 1;
  const rear = 1 - N.taper * (1 - clamp(u / 0.7, 0, 1));
  return Math.max(0.05, front * rear);
}
const nacX = (N) => [N.x - N.L / 2, N.x + N.L / 2];
function nacFoot(N, x, y) {
  const [x0, x1] = nacX(N), u = (x - x0) / N.L;
  const ends = Math.max(x0 - x, x - x1);
  if (u < 0 || u > 1) return Math.max(ends, Math.abs(y - N.y) - N.R * N.sw);
  return Math.max(Math.abs(y - N.y) - N.R * N.sw * nacRadius(N, u), ends);
}
export function nacSec(N, x, y, h) {
  const [x0, x1] = nacX(N), u = (x - x0) / N.L;
  const ends = Math.max(x0 - x, x - x1);
  if (u < 0 || u > 1) return Math.max(ends, 0.01);
  const s = nacRadius(N, u), ry = N.R * N.sw * s, rh = N.R * N.sh * s;
  if (N.poly) return Math.max(sdPoly((y - N.y) / ry, (h - N.h) / rh, N.poly) * Math.min(ry, rh), ends);
  return Math.max((Math.hypot((y - N.y) / ry, (h - N.h) / rh) - 1) * Math.min(ry, rh), ends);
}
export function neckX(K, h) { return K.rx - (K.sb - h) * Math.tan(K.A); }
export function neckSec(K, x, y, h) {
  if (h > K.top || h < K.bot) return Math.max(h - K.top, K.bot - h, 0.01);
  const dx = Math.abs(x - neckX(K, h)) / K.ca, dy = Math.abs(y) / K.cb;
  return (Math.pow(dx ** 4 + dy ** 4, 0.25) - 1) * Math.min(K.ca, K.cb);
}
function neckFoot(K, x, y) {
  const xa = neckX(K, K.top), xb = neckX(K, K.bot);
  return Math.max(x - Math.max(xa, xb) - K.ca, Math.min(xa, xb) - K.ca - x, Math.abs(y) - K.cb);
}
export const lensT = (L, rho) => L.t2 * (0.3 + 0.7 * (1 - rho * rho));
export function lensSec(L, x, y, h) {
  const rho = Math.hypot((x - L.x) / L.a, y / L.b), d = sdEllipse(x - L.x, y, L.a, L.b);
  if (rho >= 1) return Math.max(d, 0.01);
  const t = lensT(L, rho);
  return Math.max(d, h - (L.h + t / 2), L.h - t / 2 - h);
}
/** The pod's outline from above: a wedge points at the bow. */
export const podTri = (P) => [[P.x - P.len / 2, -P.ry], [P.x + P.len / 2, 0], [P.x - P.len / 2, P.ry]];
export function podSec(P, x, y, h) {
  const ry = P.ry ?? P.r;
  if (P.shape === 'box') return Math.max(Math.abs(x - P.x) - P.len / 2, Math.abs(y) - ry, Math.abs(h - P.h) - P.hr);
  if (P.shape === 'wedge') return Math.max(sdPoly(x, y, podTri(P)), Math.abs(h - P.h) - P.hr);
  if (P.shape === 'disc') return Math.max((Math.hypot((x - P.x) / (P.len / 2), y / ry) - 1) * Math.min(P.len / 2, ry), Math.abs(h - P.h) - P.hr);
  return (Math.hypot((x - P.x) / (P.len / 2), y / ry, (h - P.h) / P.r) - 1) * P.r;
}
function podFoot(P, x, y) {
  const ry = P.ry ?? P.r;
  if (P.shape === 'box') return Math.max(Math.abs(x - P.x) - P.len / 2, Math.abs(y) - ry);
  if (P.shape === 'wedge') return sdPoly(x, y, podTri(P));
  if (P.shape === 'disc') return (Math.hypot((x - P.x) / (P.len / 2), y / ry) - 1) * Math.min(P.len / 2, ry);
  return (Math.hypot((x - P.x) / (P.len / 2), y / ry) - 1) * P.r;
}
function wingPoly(W, side) {
  return [[W.rootX0, side * W.y0], [W.rootX1, side * W.y0], [W.tipX1, side * W.y1], [W.tipX1 - W.tipC, side * W.y1]];
}

/**
 * The ship seen from above: negative where some solid is under (or over) the point. For a
 * tail-sitter (orient: tail), "above" is along the thrust axis from the bow (tailFootprint).
 */
export function footprint(f) {
  if (f.tail) return tailFootprint(f);
  const S = f.saucer, H = f.hull2, K = f.neck, B = f.bridge;
  // before the kits' revision 3, sdConvex had its sign the wrong way round: wings and wing-shaped
  // pylons never counted in the top view. Drawings made before keep that (the same squares).
  const convex = f.rev3 ? sdPoly : sdConvex;
  const wingPylon = f.rev3
    ? (P) => [[P.from.x - P.chord / 2, P.from.y], [P.from.x + P.chord / 2, P.from.y], [P.to.x + P.chord * 0.3 * (P.taper ?? 1), P.to.y], [P.to.x - P.chord * 0.3 * (P.taper ?? 1), P.to.y]]
    : (P) => [[P.from.x - P.chord / 2, P.from.y], [P.from.x + P.chord / 2, P.from.y], [P.to.x + P.chord / 4, P.to.y], [P.to.x - P.chord / 2, P.to.y]];
  return (x, y) => {
    let d = Infinity;
    if (S) d = Math.min(d, saucerFoot(S, x, y));
    if (H) d = Math.min(d, hull2Foot(H, x, y));
    if (K) d = Math.min(d, neckFoot(K, x, y));
    if (f.saucer2) d = Math.min(d, sdEllipse(x - f.saucer2.x, y, f.saucer2.a, f.saucer2.b));
    for (const N of f.nacelles) d = Math.min(d, nacFoot(N, x, y));
    for (const P of f.pylons) d = Math.min(d, sdSegment(x, y, P.from.x, P.from.y, P.to.x, P.to.y, 0.35), P.shape === 'wing' ? convex(x, y, wingPylon(P)) : Infinity);
    if (f.rollbar) d = Math.min(d, sdBox(x, y, f.rollbar.x, 0, f.rollbar.chord / 2, f.rollbar.y));
    if (f.pod) d = Math.min(d, podFoot(f.pod, x, y));
    if (f.wings) for (const side of [1, -1]) d = Math.min(d, convex(x, y, wingPoly(f.wings, side)));
    if (B) d = Math.min(d, Math.hypot(x - B.x, y) - B.r);
    for (const q of f.prims) d = Math.min(d, primTop(q, x, y));
    return d;
  };
}

/**
 * The ship's slice at height h: negative inside a solid that a deck can stand in. For a
 * tail-sitter, the slice across the thrust axis at h along it (tailSection).
 */
export function section(f, h) {
  if (f.tail) return tailSection(f, h);
  // only the solids that reach this height
  const S = f.saucer && h <= f.saucer.top(0) && h >= f.saucer.bottom(0) ? f.saucer : null;
  const H = f.hull2 && Math.abs(h - f.hull2.hc) < f.hull2.rh0 * 1.05 ? f.hull2 : null;
  const K = f.neck && h <= f.neck.top && h >= f.neck.bot ? f.neck : null;
  const B = f.bridge && h >= f.bridge.h - 0.3 && h <= f.bridge.h + f.bridge.r ? f.bridge : null;
  const L2 = f.saucer2 && Math.abs(h - f.saucer2.h) <= f.saucer2.t2 / 2 ? f.saucer2 : null;
  const P = f.pod && Math.abs(h - f.pod.h) < f.pod.r ? f.pod : null;
  const Ns = f.nacelles.filter((N) => Math.abs(h - N.h) < N.R * N.sh);
  const Q = f.prims.filter((q) => q.floor && h >= q.bb[4] && h <= q.bb[5]);
  if (!S && !H && !K && !B && !L2 && !P && !Ns.length && !Q.length) return () => 1;
  return (x, y) => {
    let d = Infinity;
    if (S) {
      const foot = saucerFoot(S, x, y), rho = S.rho(x, y);
      d = Math.min(d, rho >= 1 ? Math.max(foot, 0.01) : Math.max(foot, h - S.top(rho), S.bottom(rho) - h));
    }
    if (H) d = Math.min(d, hull2Sec(H, x, y, h));
    if (K) d = Math.min(d, neckSec(K, x, y, h));
    if (L2) d = Math.min(d, lensSec(L2, x, y, h));
    for (const N of Ns) d = Math.min(d, nacSec(N, x, y, h));
    if (P) d = Math.min(d, podSec(P, x, y, h));
    if (B) d = Math.min(d, Math.max(Math.hypot(x - B.x, y, h - B.h) - B.r, B.h - 0.3 - h));
    for (const q of Q) d = Math.min(d, primField(q, x, y, h));
    return d;
  };
}

/** The highest and lowest solid surface over a point (kit coordinates), or null where there is none. */
export function surfaces(f, x, y) {
  let top = -Infinity, bottom = Infinity;
  const S = f.saucer, H = f.hull2;
  if (S && saucerFoot(S, x, y) < 0) { const r = S.rho(x, y); top = Math.max(top, S.top(r)); bottom = Math.min(bottom, S.bottom(r)); }
  if (H) {
    const u = hullU(H, x);
    if (u >= 0 && u <= 1 && Math.abs(y) < H.ry(u)) {
      const k = Math.pow(Math.max(0, 1 - (Math.abs(y) / H.ry(u)) ** H.n), 1 / H.n) * H.rh(u), hc = H.hcAt ? H.hcAt(u) : H.hc;
      top = Math.max(top, hc + k); bottom = Math.min(bottom, hc - k);
    }
  }
  for (const N of f.nacelles) {
    const [x0] = nacX(N), u = (x - x0) / N.L;
    if (u < 0 || u > 1) continue;
    const s = nacRadius(N, u), ry = N.R * N.sw * s, rh = N.R * N.sh * s;
    if (Math.abs(y - N.y) >= ry) continue;
    if (N.poly) {
      const span = polySpan(N.poly, (y - N.y) / ry);
      if (span) { top = Math.max(top, N.h + span[1] * rh); bottom = Math.min(bottom, N.h + span[0] * rh); }
      continue;
    }
    const k = rh * Math.sqrt(1 - ((y - N.y) / ry) ** 2);
    top = Math.max(top, N.h + k); bottom = Math.min(bottom, N.h - k);
  }
  return top > bottom ? { top, bottom } : null;
}

// ---------------------------------------------------------------- outlines (marching squares)

/**
 * The outline of a field's negative part inside a box, as closed rings ([[x, y], ...]), for the
 * even-odd rule. Samples every `res` squares on a lattice through x0, 0 (so a field symmetric
 * across y = 0 gives a symmetric outline).
 */
export function contours(field, [x0, y0, x1, y1], res = 0.25) {
  const ox = Math.floor(x0 / res) - 1, oy = Math.floor(y0 / res) - 1;
  const nx = Math.ceil(x1 / res) - ox + 2, ny = Math.ceil(y1 / res) - oy + 2;
  const v = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const edge = i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
    const val = field((ox + i) * res, (oy + j) * res);
    v[j * nx + i] = edge ? Math.max(val, 1e-6) : val === 0 ? 1e-9 : val;
  }
  const at = (i, j) => v[j * nx + i];
  const pt = new Map();
  const point = (key, i0, j0, i1, j1) => {
    if (!pt.has(key)) {
      const a = at(i0, j0), b = at(i1, j1), t = a / (a - b);
      pt.set(key, [(ox + i0 + (i1 - i0) * t) * res, (oy + j0 + (j1 - j0) * t) * res]);
    }
    return key;
  };
  const links = new Map();
  const link = (a, b) => {
    if (!links.has(a)) links.set(a, []);
    if (!links.has(b)) links.set(b, []);
    links.get(a).push(b);
    links.get(b).push(a);
  };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = (at(i, j) < 0 ? 1 : 0) | (at(i + 1, j) < 0 ? 2 : 0) | (at(i + 1, j + 1) < 0 ? 4 : 0) | (at(i, j + 1) < 0 ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const B = () => point(`h${i},${j}`, i, j, i + 1, j);
    const R = () => point(`v${i + 1},${j}`, i + 1, j, i + 1, j + 1);
    const T = () => point(`h${i},${j + 1}`, i, j + 1, i + 1, j + 1);
    const L = () => point(`v${i},${j}`, i, j, i, j + 1);
    const centre = (at(i, j) + at(i + 1, j) + at(i + 1, j + 1) + at(i, j + 1)) / 4 < 0;
    switch (c) {
      case 1: case 14: link(L(), B()); break;
      case 2: case 13: link(B(), R()); break;
      case 3: case 12: link(L(), R()); break;
      case 4: case 11: link(R(), T()); break;
      case 6: case 9: link(B(), T()); break;
      case 7: case 8: link(L(), T()); break;
      case 5: if (centre) { link(B(), R()); link(T(), L()); } else { link(L(), B()); link(R(), T()); } break;
      case 10: if (centre) { link(L(), B()); link(R(), T()); } else { link(B(), R()); link(T(), L()); } break;
      default: break;
    }
  }
  const rings = [], seen = new Set();
  for (const start of [...links.keys()].sort()) {
    if (seen.has(start)) continue;
    const ring = [];
    let prev = null, cur = start;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      ring.push(pt.get(cur));
      const next = links.get(cur).find((k) => k !== prev && !seen.has(k));
      prev = cur;
      cur = next;
    }
    if (ring.length >= 3) rings.push(simplify(ring));
  }
  return rings;
}

/** Douglas-Peucker on a closed ring: keeps the points that lie more than `tol` squares off the outline. */
function simplify(ring, tol = 0.03) {
  const n = ring.length;
  if (n < 8) return ring.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]);
  // split at the first point and the one farthest from it
  let far = 0, best = -1;
  for (let i = 1; i < n; i++) { const dd = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (dd > best) { best = dd; far = i; } }
  const keep = new Uint8Array(n);
  keep[0] = keep[far] = 1;
  const stack = [[0, far], [far, n]];
  while (stack.length) {
    const [i0, i1] = stack.pop();
    const a = ring[i0], b = ring[i1 % n];
    const ex = b[0] - a[0], ey = b[1] - a[1], len = Math.hypot(ex, ey) || 1e-9;
    let worst = -1, at = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const dd = Math.abs((ring[i][0] - a[0]) * ey - (ring[i][1] - a[1]) * ex) / len;
      if (dd > worst) { worst = dd; at = i; }
    }
    if (worst > tol) { keep[at] = 1; stack.push([i0, at], [at, i1]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push([+ring[i][0].toFixed(3), +ring[i][1].toFixed(3)]);
  return out;
}

/** The box of the footprint: [minX, minY, maxX, maxY], from the solids' extents (generous). */
export function extents(f) {
  if (f.tail) { const [, , y0, y1, h0, h1] = bounds3(f), w = Math.max(-y0, y1); return [h0 - 0.5, -w - 0.5, h1 + 0.5, w + 0.5]; }
  let x0 = Infinity, x1 = -Infinity, y1 = 0;
  const grow = (a, b, w) => { x0 = Math.min(x0, a); x1 = Math.max(x1, b); y1 = Math.max(y1, w); };
  if (f.saucer) grow(-f.saucer.a, f.saucer.af, f.saucer.b);
  if (f.hull2) grow(f.hull2.xr, f.hull2.xf, f.hull2.ry0);
  if (f.neck) grow(Math.min(f.neck.rx, f.neck.bx) - f.neck.ca * 3, Math.max(f.neck.rx, f.neck.bx) + f.neck.ca * 3, f.neck.cb);
  if (f.saucer2) grow(f.saucer2.x - f.saucer2.a, f.saucer2.x + f.saucer2.a, f.saucer2.b);
  for (const N of f.nacelles) grow(N.x - N.L / 2, N.x + N.L / 2, Math.abs(N.y) + N.R * N.sw);
  for (const P of f.pylons) grow(Math.min(P.from.x, P.to.x) - P.chord, Math.max(P.from.x, P.to.x) + P.chord, Math.max(Math.abs(P.from.y), Math.abs(P.to.y)) + 0.4);
  if (f.rollbar) grow(f.rollbar.x - f.rollbar.chord, f.rollbar.x + f.rollbar.chord, f.rollbar.y);
  if (f.pod) grow(f.pod.x - f.pod.len / 2, f.pod.x + f.pod.len / 2, f.rev3 || f.p.podWidth > 0 ? Math.max(f.pod.r, f.pod.ry ?? 0) : f.pod.r);
  if (f.wings) grow(Math.min(f.wings.rootX0, f.wings.tipX1 - f.wings.tipC), Math.max(f.wings.rootX1, f.wings.tipX1), f.wings.y1);
  for (const q of f.prims) grow(q.bb[0], q.bb[1], Math.max(-q.bb[2], q.bb[3]));
  return [x0 - 0.5, -y1 - 0.5, x1 + 0.5, y1 + 0.5];
}

// ---------------------------------------------------------------- primitives (the newer parts)

/** A 2D tapered capsule: the distance to the segment a–b less the radius there (r0 at a, r1 at b). */
function sdCone2(px, py, ax, ay, bx, by, r0, r1) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return Math.hypot(px - ax, py - ay) - Math.max(r0, r1);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(px - ax - t * dx, py - ay - t * dy) - (r0 + (r1 - r0) * t);
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const area2 = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; s += ax * by - bx * ay; } return Math.abs(s) / 2; };
/** A flat convex polygon (of 2D points) thickened by th: inside it, or within th of its edges. */
function sdThickPoly(px, py, pts, th) {
  let d = area2(pts) > 1e-4 ? sdPoly(px, py, pts) - th : Infinity;
  for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; d = Math.min(d, sdSegment(px, py, ax, ay, bx, by, th)); }
  return d;
}

/** A primitive's box: [x0, x1, y0, y1, h0, h1]. */
export function primBounds(q) {
  if (q.t === 'cone') { const r = Math.max(q.r0, q.r1); return [0, 1, 2].flatMap((k) => [Math.min(q.a[k], q.b[k]) - r, Math.max(q.a[k], q.b[k]) + r]); }
  if (q.t === 'box') return [0, 1, 2].flatMap((k) => [q.c[k] - q.half[k], q.c[k] + q.half[k]]);
  if (q.t === 'ell') return [0, 1, 2].flatMap((k) => [q.c[k] - q.r[k], q.c[k] + q.r[k]]);
  if (q.t === 'slab') return [0, 1, 2].flatMap((k) => [Math.min(...q.pts.map((v) => v[k])) - q.th, Math.max(...q.pts.map((v) => v[k])) + q.th]);
  if (q.t === 'band') return [q.x0, q.x1, q.y - q.R, q.y + q.R, q.h - q.R, q.h + q.R];
  return [0, 0, 0, 0, 0, 0];
}

/** A primitive's signed field in 3D (negative inside; about a distance). */
export function primSd(q, x, y, h) {
  if (q.t === 'cone') {
    const ax = q.b[0] - q.a[0], ay = q.b[1] - q.a[1], ah = q.b[2] - q.a[2], L = Math.hypot(ax, ay, ah) || 1e-9;
    const s = ((x - q.a[0]) * ax + (y - q.a[1]) * ay + (h - q.a[2]) * ah) / L, t = s / L;
    const radial = Math.hypot(x - q.a[0] - t * ax, y - q.a[1] - t * ay, h - q.a[2] - t * ah);
    return Math.max(radial - (q.r0 + (q.r1 - q.r0) * clamp(t, 0, 1)), -s, s - L);
  }
  if (q.t === 'box') return Math.max(Math.abs(x - q.c[0]) - q.half[0], Math.abs(y - q.c[1]) - q.half[1], Math.abs(h - q.c[2]) - q.half[2]);
  if (q.t === 'ell') return (Math.hypot((x - q.c[0]) / q.r[0], (y - q.c[1]) / q.r[1], (h - q.c[2]) / q.r[2]) - 1) * Math.min(...q.r);
  if (q.t === 'slab') {
    const [p0, p1, , p3] = q.pts, n = norm3(cross3(sub3(p1, p0), sub3(p3, p0))), u = norm3(sub3(p1, p0)), v = cross3(n, u);
    const w = sub3([x, y, h], p0), flat = q.pts.map((pt) => { const r = sub3(pt, p0); return [dot3(r, u), dot3(r, v)]; });
    return Math.max(Math.abs(dot3(w, n)) - q.th, sdPoly(dot3(w, u), dot3(w, v), flat));
  }
  if (q.t === 'band') { const r = Math.hypot(y - q.y, h - q.h); return Math.max(r - q.R, q.r > 0 ? q.r - r : -Infinity, q.x0 - x, x - q.x1); }
  return 1;
}

/** A primitive seen from above (along h), or along the thrust axis (along x) with `axial`. */
function primProj(q, u, v, axial) {
  const [i, j] = axial ? [1, 2] : [0, 1];
  if (q.t === 'cone') return sdCone2(u, v, q.a[i], q.a[j], q.b[i], q.b[j], q.r0, q.r1);
  if (q.t === 'box') return Math.max(Math.abs(u - q.c[i]) - q.half[i], Math.abs(v - q.c[j]) - q.half[j]);
  if (q.t === 'ell') return (Math.hypot((u - q.c[i]) / q.r[i], (v - q.c[j]) / q.r[j]) - 1) * Math.min(q.r[i], q.r[j]);
  if (q.t === 'slab') return sdThickPoly(u, v, q.pts.map((pt) => [pt[i], pt[j]]), q.th);
  if (q.t === 'band') {
    if (!axial) return Math.max(q.x0 - u, u - q.x1, Math.abs(v - q.y) - q.R);
    const r = Math.hypot(u - q.y, v - q.h);
    return Math.max(r - q.R, q.r > 0 ? q.r - r : -Infinity);
  }
  return 1;
}
// far from a primitive's box, its distance to the box will do (a field only needs its sign and,
// near the outline, its value): the many small parts cost little where they are not
const FAR = 0.5;
export function primTop(q, x, y) {
  const o = Math.max(q.bb[0] - x, x - q.bb[1], q.bb[2] - y, y - q.bb[3]);
  return o > FAR ? o : primProj(q, x, y, false);
}
export function primAxial(q, y, h) {
  const o = Math.max(q.bb[2] - y, y - q.bb[3], q.bb[4] - h, h - q.bb[5]);
  return o > FAR ? o : primProj(q, y, h, true);
}
export function primField(q, x, y, h) {
  const o = Math.max(q.bb[0] - x, x - q.bb[1], q.bb[2] - y, y - q.bb[3], q.bb[4] - h, h - q.bb[5]);
  return o > FAR ? o : primSd(q, x, y, h);
}

// ---------------------------------------------------------------- the tail-sitter (orient: tail)
//
// The same solids, stood on their stern: the thrust axis (kit x) is up. A deck is the slice
// across the thrust axis at x = its level; the plan's "x" is the kit's h (the dorsal side towards
// the plan's right) and its "y" the kit's -y. So plan (u, v) at level L is the solid point
// (x = L, y = -v, h = u); the 3D model maps kit (x, y, h) to model (h, x, -y) (a half turn,
// no mirror: ship3d.js).

/** Every solid that a deck can stand in, as one field in kit space (the union of section's). */
export function solid3(f) {
  const S = f.saucer, H = f.hull2, K = f.neck, B = f.bridge, L2 = f.saucer2, P = f.pod;
  const Q = f.prims.filter((q) => q.floor);
  return (x, y, h) => {
    let d = Infinity;
    if (S) { const foot = saucerFoot(S, x, y), rho = S.rho(x, y); d = Math.min(d, rho >= 1 ? Math.max(foot, 0.01) : Math.max(foot, h - S.top(rho), S.bottom(rho) - h)); }
    if (H) d = Math.min(d, hull2Sec(H, x, y, h));
    if (K) d = Math.min(d, neckSec(K, x, y, h));
    if (L2) d = Math.min(d, lensSec(L2, x, y, h));
    for (const N of f.nacelles) d = Math.min(d, nacSec(N, x, y, h));
    if (P) d = Math.min(d, podSec(P, x, y, h));
    if (B) d = Math.min(d, Math.max(Math.hypot(x - B.x, y, h - B.h) - B.r, B.h - 0.3 - h));
    for (const q of Q) d = Math.min(d, primField(q, x, y, h));
    return d;
  };
}

/** The kit-space box of every solid: [x0, x1, y0, y1, h0, h1]. */
export function bounds3(f) {
  const b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  const grow = (x0, x1, y0, y1, h0, h1) => { b[0] = Math.min(b[0], x0); b[1] = Math.max(b[1], x1); b[2] = Math.min(b[2], y0); b[3] = Math.max(b[3], y1); b[4] = Math.min(b[4], h0); b[5] = Math.max(b[5], h1); };
  const S = f.saucer, H = f.hull2;
  if (S) grow(-S.a, S.af, -S.b, S.b, S.bottom(0) - 0.1, Math.max(S.top(0), f.bridge ? f.bridge.h + f.bridge.r : -Infinity));
  if (H) for (let i = 0; i <= 20; i++) { const u = i / 20, hc = H.hcAt ? H.hcAt(u) : H.hc; grow(H.xr, H.xf, -H.ry(u), H.ry(u), hc - H.rh(u), hc + H.rh(u)); }
  if (f.neck) { const K = f.neck; grow(Math.min(neckX(K, K.top), neckX(K, K.bot)) - K.ca, Math.max(neckX(K, K.top), neckX(K, K.bot)) + K.ca, -K.cb, K.cb, K.bot, K.top); }
  if (f.saucer2) { const L = f.saucer2; grow(L.x - L.a, L.x + L.a, -L.b, L.b, L.h - L.t2 / 2, L.h + L.t2 / 2); }
  for (const N of f.nacelles) grow(N.x - N.L / 2, N.x + N.L / 2, N.y - N.R * N.sw, N.y + N.R * N.sw, N.h - N.R * N.sh, N.h + N.R * N.sh);
  for (const P of f.pylons) grow(Math.min(P.from.x, P.to.x) - P.chord, Math.max(P.from.x, P.to.x) + P.chord, Math.min(P.from.y, P.to.y) - 0.4, Math.max(P.from.y, P.to.y) + 0.4, Math.min(P.from.h, P.to.h) - 0.4, Math.max(P.from.h, P.to.h) + 0.4);
  if (f.rollbar) grow(f.rollbar.x - f.rollbar.chord, f.rollbar.x + f.rollbar.chord, -f.rollbar.y, f.rollbar.y, f.rollbar.h - 0.3, f.rollbar.h + 0.3);
  if (f.pod) { const P = f.pod; grow(P.x - P.len / 2, P.x + P.len / 2, -(P.ry ?? P.r), P.ry ?? P.r, P.h - P.r, P.h + P.r); }
  if (f.wings) { const W = f.wings; grow(Math.min(W.rootX0, W.tipX1 - W.tipC), Math.max(W.rootX1, W.tipX1), -W.y1, W.y1, W.h - W.t, W.h + W.t); }
  for (const q of f.prims) grow(...q.bb);
  return b;
}

/** Seen along the thrust axis (from the bow): the solids' projections on the (y, h) plane. */
function axialFoot(f) {
  const S = f.saucer, H = f.hull2, K = f.neck, B = f.bridge, L2 = f.saucer2, P = f.pod, W = f.wings, R = f.rollbar;
  return (y, h) => {
    let d = Infinity;
    if (S) { const r = Math.min(1, Math.abs(y) / S.b); d = Math.min(d, Math.max((Math.abs(y) / S.b - 1) * S.b, h - S.top(r), S.bottom(r) - h)); }
    if (H) {
      const hc = H.hcAt ? H.hcAt(0) : H.hc;
      d = Math.min(d, (Math.pow((Math.abs(y) / H.ry0) ** H.n + (Math.abs(h - hc) / H.rh0) ** H.n, 1 / H.n) - 1) * Math.min(H.ry0, H.rh0));
    }
    if (K) d = Math.min(d, Math.max(Math.abs(y) - K.cb, K.bot - h, h - K.top));
    if (L2) { const r = Math.min(1, Math.abs(y) / L2.b); d = Math.min(d, Math.max((Math.abs(y) / L2.b - 1) * L2.b, Math.abs(h - L2.h) - lensT(L2, r) / 2)); }
    for (const N of f.nacelles) d = Math.min(d, (N.poly ? sdPoly((y - N.y) / (N.R * N.sw), (h - N.h) / (N.R * N.sh), N.poly) : Math.hypot((y - N.y) / (N.R * N.sw), (h - N.h) / (N.R * N.sh)) - 1) * N.R * Math.min(N.sw, N.sh));
    for (const Y of f.pylons) d = Math.min(d, sdSegment(y, h, Y.from.y, Y.from.h, Y.to.y, Y.to.h, 0.35));
    if (R) d = Math.min(d, Math.max(Math.abs(y) - R.y, Math.abs(h - R.h) - 0.22));
    if (P) { const ry = P.ry ?? P.r; d = Math.min(d, (Math.hypot(y / ry, (h - P.h) / (P.hr ?? P.r)) - 1) * Math.min(ry, P.hr ?? P.r)); }
    if (W) d = Math.min(d, Math.max(W.y0 * 0.5 - Math.abs(y), Math.abs(y) - W.y1, Math.abs(h - W.h) - W.t / 2));
    if (B) d = Math.min(d, Math.max(Math.hypot(y, h - B.h) - B.r, B.h - 0.3 - h));
    for (const q of f.prims) d = Math.min(d, primAxial(q, y, h));
    return d;
  };
}

/** The tail-sitter seen from above (the bow): plan (u, v) is kit (y = -v, h = u). */
export function tailFootprint(f) {
  const a = axialFoot(f);
  return (u, v) => a(-v, u);
}

/** The tail-sitter's deck at level L along the thrust axis: plan (u, v) is the solid point (L, -v, u). */
export function tailSection(f, L) {
  const [x0, x1] = bounds3(f);
  if (L < x0 || L > x1) return () => 1;
  const g = solid3(f);
  return (u, v) => g(L, -v, u);
}

/**
 * The highest and lowest solid surface over a point of the plan, in the model's up (for a
 * tail-sitter: the kit's x, found along the thrust axis), or null where there is none.
 */
export function skin(f, u, v) {
  if (!f.tail) return surfaces(f, u, v);
  const g = solid3(f), [x0, x1] = bounds3(f), y = -v, h = u, step = 0.25;
  const find = (from, to) => {
    const dir = Math.sign(to - from);
    for (let x = from; dir > 0 ? x <= to : x >= to; x += dir * step) {
      if (g(x, y, h) < 0) { let lo = x - dir * step, hi = x; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (g(m, y, h) < 0) hi = m; else lo = m; } return hi; }
    }
    return null;
  };
  const top = find(x1, x0);
  if (top === null) return null;
  return { top, bottom: find(x0, x1) };
}

/** The range of deck levels a kit of solids may have (squares, along the up of the plan's decks). */
export function levelRange(f) {
  if (!f.tail) return [-40, 40];
  const [x0, x1] = bounds3(f);
  return [Math.min(-40, x0), Math.max(40, x1)];
}
