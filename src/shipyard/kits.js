// Hull kits: original, generic outlines drawn for the shipyard (CC0-1.0). Top view, the bow to the
// right (x towards the bow), y across the beam, all in grid squares. Nothing here comes from a
// franchise or another ship creator: wedges, needles, bricks and rings are shapes anyone draws.
//
// A kit is data: its id (`namespace/name`, the drawing's `kit.id`), its version and licence, its
// words (EN, IT), its parameters (the sliders: key, range, step, default) and `shape(p)`, which
// returns the hull as closed rings of points. A square of the grid belongs to the hull when its
// centre is inside the rings by the even-odd rule, so a ring inside another one is a hole (the
// station's courtyards between its spokes).

const mirror = (top) => top.concat(top.slice().reverse().map(([x, y]) => [x, -y]));

function circle(cx, cy, r, n = 72, a0 = 0, a1 = Math.PI * 2) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * (i / n);
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

export const KITS = {
  'generic/wedge': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Wedge freighter', it: 'Cargo a cuneo' },
    about: { en: 'A broad stern tapering to a pointed bow.', it: 'Poppa larga che si stringe in una prua a punta.' },
    params: [
      { key: 'length', min: 16, max: 48, step: 1, def: 24, label: { en: 'Length', it: 'Lunghezza' } },
      { key: 'beam', min: 8, max: 24, step: 1, def: 12, label: { en: 'Beam', it: 'Larghezza' } },
      { key: 'nose', min: 0, max: 1, step: 0.05, def: 0.5, label: { en: 'Bow taper', it: 'Rastremazione della prua' } },
      { key: 'stern', min: 0.4, max: 1, step: 0.05, def: 0.75, label: { en: 'Stern width', it: 'Larghezza della poppa' } },
    ],
    shape({ length: L, beam: B, nose, stern }) {
      const t = 0.25 + 0.5 * nose;
      return [mirror([[0, -B / 2 * stern], [L * (1 - t), -B / 2], [L, -Math.max(0.4, B * 0.05)]])];
    },
  },
  'generic/needle': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Needle courier', it: 'Corriere ad ago' },
    about: { en: 'A long, slim hull with swept fins at the stern.', it: 'Scafo lungo e sottile con alette inclinate a poppa.' },
    params: [
      { key: 'length', min: 20, max: 60, step: 1, def: 30, label: { en: 'Length', it: 'Lunghezza' } },
      { key: 'beam', min: 4, max: 12, step: 1, def: 6, label: { en: 'Beam', it: 'Larghezza' } },
      { key: 'fins', min: 0, max: 1, step: 0.05, def: 0.5, label: { en: 'Fin span', it: 'Apertura delle alette' } },
      { key: 'nose', min: 0, max: 1, step: 0.05, def: 0.5, label: { en: 'Nose length', it: 'Lunghezza del muso' } },
    ],
    shape({ length: L, beam: B, fins, nose }) {
      const w = B / 2, span = w * (1 + 1.8 * fins), root = L * (0.14 + 0.12 * fins), tip = L * (0.18 + 0.3 * nose);
      return [mirror([[0, -w * 0.75], [0, -span], [L * 0.04, -span], [root, -w], [L - tip, -w], [L, -Math.max(0.35, w * 0.12)]])];
    },
  },
  'generic/cruiser': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Long cruiser', it: 'Incrociatore lungo' },
    about: { en: 'A long hull: a wide prow block, a narrow waist and a flared engine section.', it: 'Scafo lungo: un blocco di prua largo, una vita stretta e una sezione motori svasata.' },
    params: [
      { key: 'length', min: 24, max: 60, step: 1, def: 34, label: { en: 'Length', it: 'Lunghezza' } },
      { key: 'beam', min: 10, max: 28, step: 1, def: 14, label: { en: 'Beam', it: 'Larghezza' } },
      { key: 'prow', min: 0.3, max: 1, step: 0.05, def: 0.75, label: { en: 'Prow width', it: 'Larghezza della prua' } },
      { key: 'waist', min: 0.3, max: 0.85, step: 0.05, def: 0.5, label: { en: 'Waist', it: 'Vita' } },
    ],
    shape({ length: L, beam: B, prow, waist }) {
      const h = B / 2, W = h * waist, P = h * prow;
      return [mirror([[0, -h * 0.8], [L * 0.16, -h], [L * 0.3, -h], [L * 0.36, -W], [L * 0.6, -W], [L * 0.66, -P], [L * 0.9, -P], [L, -P * 0.4]])];
    },
  },
  'generic/hauler': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Brick hauler', it: 'Cargo modulare' },
    about: { en: 'A spine carrying boxy cargo pods, a cab at the bow, engines at the stern.', it: 'Una spina dorsale con moduli cargo squadrati, la cabina a prua, i motori a poppa.' },
    params: [
      { key: 'length', min: 18, max: 56, step: 1, def: 28, label: { en: 'Length', it: 'Lunghezza' } },
      { key: 'beam', min: 8, max: 24, step: 1, def: 12, label: { en: 'Beam', it: 'Larghezza' } },
      { key: 'pods', min: 1, max: 4, step: 1, def: 2, label: { en: 'Cargo pods', it: 'Moduli cargo' } },
      { key: 'cab', min: 0.1, max: 0.3, step: 0.02, def: 0.18, label: { en: 'Cab length', it: 'Lunghezza della cabina' } },
    ],
    shape({ length: L, beam: B, pods, cab }) {
      const w = B / 2, sp = Math.max(1.5, w * 0.36), eng = L * 0.14, cabL = L * cab, cabW = w * 0.62;
      const n = Math.max(1, Math.round(pods)), from = eng + 1, to = L - cabL - 1, each = (to - from) / n, gap = n > 1 ? Math.min(1, each * 0.15) : 0;
      const top = [[0, -w * 0.85], [eng, -w * 0.85], [eng, -sp]];
      for (let i = 0; i < n; i++) {
        const a = from + i * each + (i ? gap / 2 : 0), b = from + (i + 1) * each - (i < n - 1 ? gap / 2 : 0);
        top.push([a, -sp], [a, -w], [b, -w], [b, -sp]);
      }
      top.push([L - cabL, -sp], [L - cabL, -cabW], [L - 1, -cabW], [L, -cabW * 0.45]);
      return [mirror(top)];
    },
  },
  'generic/lifting-body': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Lifting body', it: 'Corpo portante' },
    about: { en: 'A smooth teardrop that can fly in an atmosphere.', it: 'Una goccia liscia, adatta al volo in atmosfera.' },
    params: [
      { key: 'length', min: 16, max: 44, step: 1, def: 24, label: { en: 'Length', it: 'Lunghezza' } },
      { key: 'beam', min: 8, max: 24, step: 1, def: 14, label: { en: 'Beam', it: 'Larghezza' } },
      { key: 'blunt', min: 0, max: 1, step: 0.05, def: 0.5, label: { en: 'Bluntness', it: 'Muso arrotondato' } },
    ],
    shape({ length: L, beam: B, blunt }) {
      const pts = [], N = 36, a = 1.8 - 1.2 * blunt;
      const hw = (u) => B / 2 * (u < 0.45 ? 0.62 + 0.38 * Math.sin(u / 0.45 * Math.PI / 2) : Math.pow(Math.cos((u - 0.45) / 0.55 * Math.PI / 2), a));
      for (let i = 0; i <= N; i++) { const u = i / N; pts.push([u * L, -Math.max(hw(u), i === N ? 0.2 : 0.4)]); }
      return [mirror(pts)];
    },
  },
  'generic/ring': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Station ring', it: 'Anello di stazione' },
    about: { en: 'A ring around a hub, joined by spokes. Seen from above, there is no bow.', it: 'Un anello attorno a un mozzo, unito da raggi. Vista dall’alto: non ha prua.' },
    params: [
      { key: 'diameter', min: 20, max: 60, step: 1, def: 30, label: { en: 'Diameter', it: 'Diametro' } },
      { key: 'ring', min: 3, max: 10, step: 1, def: 5, label: { en: 'Ring width', it: 'Larghezza dell’anello' } },
      { key: 'hub', min: 3, max: 12, step: 1, def: 6, label: { en: 'Hub radius', it: 'Raggio del mozzo' } },
      { key: 'spokes', min: 2, max: 6, step: 1, def: 4, label: { en: 'Spokes', it: 'Raggi' } },
    ],
    shape({ diameter, ring, hub, spokes }) {
      const R = diameter / 2, sw = 2.2, ri = Math.max(R - ring, 2), rh = Math.min(Math.max(hub, sw), ri - 2);
      const rings = [circle(R, 0, R)];
      const n = Math.max(2, Math.round(spokes));
      if (ri - rh < 1.5) return rings;
      for (let k = 0; k < n; k++) {
        const t0 = (k / n) * Math.PI * 2 + Math.PI / n, t1 = ((k + 1) / n) * Math.PI * 2 + Math.PI / n;
        const off = (r) => Math.asin(Math.min(0.95, sw / 2 / r));
        const outer = circle(R, 0, ri, 24, t0 + off(ri), t1 - off(ri));
        const inner = circle(R, 0, rh, 12, t1 - off(rh), t0 + off(rh));
        rings.push(outer.concat(inner));
      }
      return rings;
    },
  },
};

export const KIT_IDS = Object.keys(KITS);
export const DEFAULT_KIT = 'generic/wedge';
