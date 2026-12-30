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

/** The secondary hull's profiles: nose and tail lengths (shares of the length), the section's exponent. */
const HULLS = {
  cigar: { nose: 0.22, tail: 0.35, n: 2 },
  teardrop: { nose: 0.3, tail: 0.7, n: 2 },
  box: { nose: 0.08, tail: 0.06, n: 5 },
  wedge: { nose: 0.14, tail: 0.86, n: 3 },
};

/** Nacelle shapes: the section's half-width and half-height (shares of the radius), the taper to the rear. */
const NACELLES = {
  cylinder: { w: 1, h: 1, taper: 0 },
  flattened: { w: 1.3, h: 0.58, taper: 0 },
  tapered: { w: 1, h: 1, taper: 0.45 },
  segmented: { w: 1, h: 1, taper: 0 },
  blade: { w: 0.55, h: 1.45, taper: 0.15 },
};

export const CHOICES = {
  sProfile: Object.keys(PROFILES),
  hProfile: Object.keys(HULLS),
  nShape: Object.keys(NACELLES),
  nMount: ['hull2', 'saucer'],
  nLevel: ['above', 'level', 'below', 'split'],
  pShape: ['blade', 'strut', 'twin', 'wing'],
};

// ---------------------------------------------------------------- the solids, as numbers

/**
 * The ship's solids from the kit's parameters (already clamped by paramsFor): plain numbers, the
 * same for the plan and the 3D model.
 */
export function frame(p) {
  const f = { p, saucer: null, neck: null, hull2: null, saucer2: null, nacelles: [], pylons: [], rollbar: null, pod: null, wings: null, bridge: null, engineDeck: null, dish: null, bay: null };
  const hasHull2 = p.hull2 || !p.saucer;
  // the disc
  if (p.saucer) {
    const a = p.sLength / 2, b = a * p.sWidth, [up, g] = PROFILES[p.sProfile] || PROFILES.lens;
    const T = p.sThick, rim = p.sRim;
    const t = (rho) => T * (rim + (1 - rim) * g(clamp(rho, 0, 1)));
    const notch = p.sNotch > 0 ? { apex: Math.min(-a + p.sNotch * a * 1.6, -a * 0.12), half: p.sNotchW * b } : null;
    f.saucer = { a, b, up, t, T, notch, front: p.sFront > 0 ? a * (1 - p.sFront) : null };
    f.saucer.top = (rho) => up * t(rho);
    f.saucer.bottom = (rho) => -(1 - up) * t(rho);
    if (p.sBridge > 0) f.bridge = { x: 0, r: Math.max(0.6, p.sBridge * Math.min(a, b) * 0.2), h: f.saucer.top(0) };
    if (p.sEngines > 0) {
      const x1 = notch ? Math.min(notch.apex + 0.5, -a * 0.35) : -a * 0.72, len = Math.max(1, a * 0.28);
      f.engineDeck = { x0: x1 - len, x1, w: Math.max(0.8, p.sEngines * b * 0.32), hgt: 0.5 + p.sEngines * 1.1 };
    }
  }
  const S = f.saucer;
  const rhoAt = (x, y) => (S ? Math.hypot(x / S.a, y / S.b) : 1);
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
    const scale = (u) => {
      u = clamp(u, 0, 1);
      const nose = u > 1 - kind.nose ? Math.sqrt(Math.max(0, 1 - ((u - (1 - kind.nose)) / kind.nose) ** 2)) : 1;
      const tail = u < kind.tail ? (1 - p.hTaper) + p.hTaper * Math.sin((u / kind.tail) * Math.PI / 2) : 1;
      return Math.max(0.04, nose * tail);
    };
    const wedge = p.hProfile === 'wedge';
    f.hull2 = { xr, xf, L, ry0, rh0, hc, n: kind.n, scale, ry: (u) => ry0 * scale(u), rh: (u) => rh0 * scale(u) * (wedge ? 0.6 + 0.4 * clamp(u, 0, 1) : 1) };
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
  // on the disc: the pylons start at its rim, where the nacelles' roots are
  if (mount.disc) { const rx = clamp(xn - p.nLength * 0.1, -S.a * 0.9, S.a * 0.9); mount.w = S.b * Math.sqrt(Math.max(0.04, 1 - (rx / S.a) ** 2)) * 0.92; }
  const ang = (p.nLevel === 'level' ? 0 : p.pAngle) * RAD, sweep = p.pSweep * RAD;
  const pairs = Math.floor(n / 2);
  const tipX = xn - p.nLength * 0.1;
  const rootX = clamp(tipX + p.pLen * Math.tan(sweep), mount.xr + 0.5, Math.max(mount.xr + 0.5, mount.xf - 0.5));
  const chord = Math.max(0.6, p.pChord * p.nLength);
  let same = 0;
  for (let k = 0; k < pairs; k++) {
    const sign = p.nLevel === 'below' ? -1 : p.nLevel === 'level' ? 0 : p.nLevel === 'split' && k % 2 === 1 ? -1 : 1;
    const idx = p.nLevel === 'split' ? Math.floor(k / 2) : same++;
    const yT = mount.w + p.pLen * Math.cos(ang) + idx * p.nSpread + R * shape.w * 0.6;
    const hT = mount.h + sign * (p.pLen * Math.sin(ang) + (sign ? Math.max(0, (sign > 0 ? mount.top : -mount.bottom) - mount.h) * 0.6 : 0));
    for (const side of [1, -1]) {
      f.nacelles.push({ x: xn, y: side * yT, h: hT, L: p.nLength, R, shape: p.nShape, sw: shape.w, sh: shape.h, taper: shape.taper });
      const root = { x: rootX, y: side * mount.w * 0.6, h: mount.h + (sign > 0 ? (mount.top - mount.h) * 0.4 : sign < 0 ? (mount.bottom - mount.h) * 0.4 : 0) };
      f.pylons.push({ from: root, to: { x: tipX, y: side * yT, h: hT }, chord: p.pShape === 'wing' ? Math.max(chord, (mount.xf - mount.xr) * 0.35) : chord, shape: p.pShape });
    }
  }
  if (n % 2 === 1) {
    const sign = p.nLevel === 'below' ? -1 : 1;
    const hT = sign > 0 ? mount.top + p.pLen * 0.7 + R * shape.h : mount.bottom - p.pLen * 0.7 - R * shape.h;
    f.nacelles.push({ x: xn, y: 0, h: hT, L: p.nLength, R, shape: p.nShape, sw: shape.w, sh: shape.h, taper: shape.taper });
    f.pylons.push({ from: { x: rootX, y: 0, h: sign > 0 ? mount.top - 0.3 : mount.bottom + 0.3 }, to: { x: tipX, y: 0, h: hT }, chord, shape: p.pShape === 'twin' ? 'blade' : p.pShape });
  }
  // extras
  const outer = f.nacelles.filter((q) => q.y > 0).sort((a1, b1) => b1.y - a1.y)[0];
  if (p.rollbar && outer) {
    const h = Math.max(outer.h, mount.top + 1);
    f.rollbar = { x: tipX, y: outer.y, h, chord: Math.max(0.8, chord * 0.5) };
  }
  if (p.pod > 0) {
    const len = Math.max(1.5, p.pod * p.nLength * 0.45), r = Math.max(0.5, p.pod * R * 1.4);
    f.pod = f.rollbar ? { x: f.rollbar.x, y: 0, h: f.rollbar.h + r * 0.6, len, r } : { x: (mount.xr + mount.xf) / 2 - (mount.xf - mount.xr) * 0.15, y: 0, h: mount.top + r * 0.7, len, r };
  }
  if (p.wings > 0) {
    const body = H2 ? { xr: H2.xr, xf: H2.xf, w: H2.ry(0.4) * 0.9, h: H2.hc } : { xr: -S.a * 0.9, xf: S.a * 0.1, w: S.b * 0.7, h: 0 };
    const rootC = (body.xf - body.xr) * 0.45, span = 2 + p.wings * 14, sw = p.wSweep * RAD;
    const rx1 = body.xr + rootC * 1.3;
    f.wings = { y0: body.w, y1: body.w + span, h: body.h, rootX0: rx1 - rootC, rootX1: rx1, tipX1: rx1 - span * Math.tan(sw), tipC: rootC * 0.35, t: 0.3 };
  }
  return f;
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

/** The disc seen from above: an ellipse less its notch and its front cut. */
export function saucerFoot(S, x, y) {
  let d = sdEllipse(x, y, S.a, S.b);
  if (S.notch) {
    const { apex, half } = S.notch, depth = apex + S.a, k = half / Math.max(0.3, depth);
    const inN = Math.max(x - apex, (Math.abs(y) - k * (apex - x)) / Math.sqrt(1 + k * k));
    d = Math.max(d, -inN);
  }
  if (S.front !== null) d = Math.max(d, x - S.front);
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
  const ry = H.ry(u), rh = H.rh(u);
  const q = (Math.abs(y) / ry) ** H.n + (Math.abs(h - H.hc) / rh) ** H.n;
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
export function podSec(P, x, y, h) { return (Math.hypot((x - P.x) / (P.len / 2), y / P.r, (h - P.h) / P.r) - 1) * P.r; }
function podFoot(P, x, y) { return (Math.hypot((x - P.x) / (P.len / 2), y / P.r) - 1) * P.r; }
function wingPoly(W, side) {
  return [[W.rootX0, side * W.y0], [W.rootX1, side * W.y0], [W.tipX1, side * W.y1], [W.tipX1 - W.tipC, side * W.y1]];
}

/** The ship seen from above: negative where some solid is under (or over) the point. */
export function footprint(f) {
  const S = f.saucer, H = f.hull2, K = f.neck, B = f.bridge;
  return (x, y) => {
    let d = Infinity;
    if (S) d = Math.min(d, saucerFoot(S, x, y));
    if (H) d = Math.min(d, hull2Foot(H, x, y));
    if (K) d = Math.min(d, neckFoot(K, x, y));
    if (f.saucer2) d = Math.min(d, sdEllipse(x - f.saucer2.x, y, f.saucer2.a, f.saucer2.b));
    for (const N of f.nacelles) d = Math.min(d, nacFoot(N, x, y));
    for (const P of f.pylons) d = Math.min(d, sdSegment(x, y, P.from.x, P.from.y, P.to.x, P.to.y, 0.35), P.shape === 'wing' ? sdConvex(x, y, [[P.from.x - P.chord / 2, P.from.y], [P.from.x + P.chord / 2, P.from.y], [P.to.x + P.chord / 4, P.to.y], [P.to.x - P.chord / 2, P.to.y]]) : Infinity);
    if (f.rollbar) d = Math.min(d, sdBox(x, y, f.rollbar.x, 0, f.rollbar.chord / 2, f.rollbar.y));
    if (f.pod) d = Math.min(d, podFoot(f.pod, x, y));
    if (f.wings) for (const side of [1, -1]) d = Math.min(d, sdConvex(x, y, wingPoly(f.wings, side)));
    if (B) d = Math.min(d, Math.hypot(x - B.x, y) - B.r);
    return d;
  };
}

/** The ship's slice at height h: negative inside a solid that a deck can stand in. */
export function section(f, h) {
  // only the solids that reach this height
  const S = f.saucer && h <= f.saucer.top(0) && h >= f.saucer.bottom(0) ? f.saucer : null;
  const H = f.hull2 && Math.abs(h - f.hull2.hc) < f.hull2.rh0 * 1.05 ? f.hull2 : null;
  const K = f.neck && h <= f.neck.top && h >= f.neck.bot ? f.neck : null;
  const B = f.bridge && h >= f.bridge.h - 0.3 && h <= f.bridge.h + f.bridge.r ? f.bridge : null;
  const L2 = f.saucer2 && Math.abs(h - f.saucer2.h) <= f.saucer2.t2 / 2 ? f.saucer2 : null;
  const P = f.pod && Math.abs(h - f.pod.h) < f.pod.r ? f.pod : null;
  const Ns = f.nacelles.filter((N) => Math.abs(h - N.h) < N.R * N.sh);
  if (!S && !H && !K && !B && !L2 && !P && !Ns.length) return () => 1;
  return (x, y) => {
    let d = Infinity;
    if (S) {
      const foot = saucerFoot(S, x, y), rho = Math.hypot(x / S.a, y / S.b);
      d = Math.min(d, rho >= 1 ? Math.max(foot, 0.01) : Math.max(foot, h - S.top(rho), S.bottom(rho) - h));
    }
    if (H) d = Math.min(d, hull2Sec(H, x, y, h));
    if (K) d = Math.min(d, neckSec(K, x, y, h));
    if (L2) d = Math.min(d, lensSec(L2, x, y, h));
    for (const N of Ns) d = Math.min(d, nacSec(N, x, y, h));
    if (P) d = Math.min(d, podSec(P, x, y, h));
    if (B) d = Math.min(d, Math.max(Math.hypot(x - B.x, y, h - B.h) - B.r, B.h - 0.3 - h));
    return d;
  };
}

/** The highest and lowest solid surface over a point (kit coordinates), or null where there is none. */
export function surfaces(f, x, y) {
  let top = -Infinity, bottom = Infinity;
  const S = f.saucer, H = f.hull2;
  if (S && saucerFoot(S, x, y) < 0) { const r = Math.hypot(x / S.a, y / S.b); top = Math.max(top, S.top(r)); bottom = Math.min(bottom, S.bottom(r)); }
  if (H) {
    const u = hullU(H, x);
    if (u >= 0 && u <= 1 && Math.abs(y) < H.ry(u)) {
      const k = Math.pow(Math.max(0, 1 - (Math.abs(y) / H.ry(u)) ** H.n), 1 / H.n) * H.rh(u);
      top = Math.max(top, H.hc + k); bottom = Math.min(bottom, H.hc - k);
    }
  }
  for (const N of f.nacelles) {
    const [x0] = nacX(N), u = (x - x0) / N.L;
    if (u < 0 || u > 1) continue;
    const s = nacRadius(N, u), ry = N.R * N.sw * s, rh = N.R * N.sh * s;
    if (Math.abs(y - N.y) >= ry) continue;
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
  let x0 = Infinity, x1 = -Infinity, y1 = 0;
  const grow = (a, b, w) => { x0 = Math.min(x0, a); x1 = Math.max(x1, b); y1 = Math.max(y1, w); };
  if (f.saucer) grow(-f.saucer.a, f.saucer.a, f.saucer.b);
  if (f.hull2) grow(f.hull2.xr, f.hull2.xf, f.hull2.ry0);
  if (f.neck) grow(Math.min(f.neck.rx, f.neck.bx) - f.neck.ca * 3, Math.max(f.neck.rx, f.neck.bx) + f.neck.ca * 3, f.neck.cb);
  if (f.saucer2) grow(f.saucer2.x - f.saucer2.a, f.saucer2.x + f.saucer2.a, f.saucer2.b);
  for (const N of f.nacelles) grow(N.x - N.L / 2, N.x + N.L / 2, Math.abs(N.y) + N.R * N.sw);
  for (const P of f.pylons) grow(Math.min(P.from.x, P.to.x) - P.chord, Math.max(P.from.x, P.to.x) + P.chord, Math.max(Math.abs(P.from.y), Math.abs(P.to.y)) + 0.4);
  if (f.rollbar) grow(f.rollbar.x - f.rollbar.chord, f.rollbar.x + f.rollbar.chord, f.rollbar.y);
  if (f.pod) grow(f.pod.x - f.pod.len / 2, f.pod.x + f.pod.len / 2, f.pod.r);
  if (f.wings) grow(Math.min(f.wings.rootX0, f.wings.tipX1 - f.wings.tipC), Math.max(f.wings.rootX1, f.wings.tipX1), f.wings.y1);
  return [x0 - 0.5, -y1 - 0.5, x1 + 0.5, y1 + 0.5];
}
