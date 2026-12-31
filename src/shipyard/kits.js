// Hull kits: original, generic outlines drawn for the shipyard (CC0-1.0). Top view, the bow to the
// right (x towards the bow), y across the beam, all in grid squares. Nothing here comes from a
// franchise or another ship creator: wedges, needles, bricks and rings are shapes anyone draws.
//
// A kit is data: its id (`namespace/name`, the drawing's `kit.id`), its version and licence, its
// words (EN, IT), its parameters (the sliders: key, range, step, default) and `shape(p)`, which
// returns the hull as closed rings of points. A square of the grid belongs to the hull when its
// centre is inside the rings by the even-odd rule, so a ring inside another one is a hole (the
// station's courtyards between its spokes).
//
// A parameter is a number (a slider: min, max, step, def), a choice (`type: 'choice'`, `options`,
// def: a select) or a yes/no (`type: 'bool'`, def: a checkbox); `group` puts it in a section of the
// hull card and `fmt` says how to show it ('sq' squares, 'deg' degrees, 'pct' a share, 'n' a count).
//
// A kit with `sections` (the disc-and-hull family, spaceframe.js) is made of solids: each deck is
// the slice of the solids at its height, so its squares differ from deck to deck; `shape` is the
// ship seen from above. Such a kit also has `presets` (generic archetypes with our own names).

import { frame, footprint, section, contours, extents, levelRange, CHOICES } from './spaceframe.js';

/**
 * The kits' revision a drawing of solids was made with, kept in its params (hidden, no slider):
 * missing, it is 2 (a drawing made before revision 3 makes the very same ship); a new drawing
 * takes KITS_REVISION. Revision 3 counts wings and wing-shaped pylons in the top view.
 */
const KIT_REVISION_PARAM = Object.freeze({ key: 'kitsRevision', min: 1, max: 3, step: 1, def: 2, fmt: 'n', hidden: true, label: { en: 'Kits revision', it: 'Revisione dei kit' } });

/** Every kit's deck height, in squares: how tall a deck is in the 3D model (and, for a kit of solids, where each deck is sliced). */
const DECK_HEIGHT = Object.freeze({ key: 'deckHeight', min: 0.75, max: 3, step: 0.25, def: 1.5, fmt: 'sq', label: { en: 'Deck height', it: 'Altezza dei ponti' } });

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
      DECK_HEIGHT,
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
      DECK_HEIGHT,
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
      DECK_HEIGHT,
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
      DECK_HEIGHT,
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
      DECK_HEIGHT,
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
      DECK_HEIGHT,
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

  'generic/dart': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Pointed dart', it: 'Dardo a punta' },
    about: { en: 'A hull with a long pointed bow (an ogive or straight sides), a broad stern and an optional notch between the stern’s corners.', it: 'Uno scafo con una lunga prua a punta (ogiva o lati dritti), una poppa larga e, se vuoi, un intaglio tra gli spigoli di poppa.' },
    params: [
      { key: 'length', min: 12, max: 60, step: 1, def: 28, label: { en: 'Length', it: 'Lunghezza' } },
      { key: 'beam', min: 4, max: 30, step: 1, def: 12, label: { en: 'Beam', it: 'Larghezza' } },
      { key: 'bow', min: 0.15, max: 0.85, step: 0.05, def: 0.45, fmt: 'pct', label: { en: 'Bow length (share of the length)', it: 'Lunghezza della prua (quota della lunghezza)' } },
      { key: 'point', min: 0, max: 1, step: 0.05, def: 0.7, fmt: 'pct', label: { en: 'Point (0 round, 100% straight sides)', it: 'Punta (0 rotonda, 100% lati dritti)' } },
      { key: 'stern', min: 0.3, max: 1, step: 0.05, def: 0.85, fmt: 'pct', label: { en: 'Stern width', it: 'Larghezza della poppa' } },
      { key: 'notch', min: 0, max: 0.4, step: 0.05, def: 0, fmt: 'pct', label: { en: 'Notch at the stern', it: 'Intaglio a poppa' } },
      DECK_HEIGHT,
    ],
    shape({ length: L, beam: B, bow, point, stern, notch }) {
      const xb = L * (1 - bow), w = B / 2, N = 28;
      const hw = (x) => {
        if (x <= xb) return w * (stern + (1 - stern) * Math.sin(Math.min(1, x / Math.max(0.5, xb * 0.6)) * Math.PI / 2));
        const v = (x - xb) / (L - xb);
        return Math.max(0.3, w * ((1 - point) * Math.sqrt(Math.max(0, 1 - v * v)) + point * (1 - Math.pow(v, 1.15))));
      };
      const top = [];
      const w0 = hw(0), nd = notch * L;
      if (nd > 0) top.push([nd, 0], [0, -w0 * 0.45]);
      top.push([0, -w0]);
      for (let i = 1; i <= N; i++) { const x = xb * 0.6 * i / N; top.push([x, -hw(x)]); }
      top.push([xb, -hw(xb)]);
      for (let i = 1; i <= N; i++) { const x = xb + (L - xb) * i / N; top.push([x, -hw(x)]); }
      return [top.concat(top.slice(nd > 0 ? 1 : 0).reverse().map(([x, y]) => [x, -y]))];
    },
  },
  'generic/tower': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Tail-sitter tower', it: 'Torre a coda in giù' },
    about: { en: 'A ship that stands on its drive: every deck is a round (or oval, or many-sided) floor across the thrust, stacked from the drive up to the nose.', it: 'Una nave che sta in piedi sul suo motore: ogni ponte è un piano rotondo (o ovale, o poligonale) trasversale alla spinta, impilato dal motore fino al muso.' },
    params: [
      { key: 'diameter', min: 10, max: 40, step: 1, def: 12, label: { en: 'Diameter', it: 'Diametro' } },
      { key: 'aspect', min: 0.6, max: 1, step: 0.05, def: 1, fmt: 'pct', label: { en: 'Width (100% = round)', it: 'Larghezza (100% = rotonda)' } },
      { key: 'sides', min: 0, max: 12, step: 1, def: 0, fmt: 'n', label: { en: 'Sides (0 = round)', it: 'Lati (0 = rotonda)' } },
      { key: 'core', min: 0, max: 8, step: 1, def: 0, fmt: 'sq', label: { en: 'Central shaft (diameter; 0 = none)', it: 'Pozzo centrale (diametro; 0 = nessuno)' } },
      { key: 'nose', min: 0, max: 1, step: 0.05, def: 0.6, fmt: 'pct', label: { en: 'Nose cone (3D)', it: 'Ogiva (3D)' } },
      { key: 'drive', min: 0, max: 1, step: 0.05, def: 0.6, fmt: 'pct', label: { en: 'Drive bell (3D)', it: 'Ugello (3D)' } },
      { key: 'fins', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', label: { en: 'Landing fins (3D)', it: 'Pinne di atterraggio (3D)' } },
      DECK_HEIGHT,
    ],
    shape({ diameter, aspect, sides, core }) {
      const R = diameter / 2, n = sides >= 3 ? Math.round(sides) : 72, a0 = sides >= 3 ? Math.PI / n : 0;
      const ring = (r, k) => Array.from({ length: k }, (_, i) => { const a = a0 + (i / k) * Math.PI * 2; return [R + r * Math.cos(a), r * aspect * Math.sin(a)]; });
      const rings = [ring(R, n)];
      if (core >= 1 && core <= diameter * aspect - 3) rings.push(ring(core / 2, 36).reverse());
      return rings;
    },
  },
  'generic/platform': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Platform with spires', it: 'Piattaforma con guglie' },
    about: { en: 'A broad platform, its corners cut, with spires or lattice towers hanging beneath it and towers on top (a refinery, a dock, a station).', it: 'Un’ampia piattaforma dagli angoli smussati, con guglie o torri a traliccio appese sotto e torri sopra (una raffineria, un molo, una stazione).' },
    params: [
      { key: 'length', min: 16, max: 60, step: 1, def: 36, label: { en: 'Length', it: 'Lunghezza' } },
      { key: 'beam', min: 10, max: 60, step: 1, def: 28, label: { en: 'Beam', it: 'Larghezza' } },
      { key: 'chamfer', min: 0, max: 0.45, step: 0.05, def: 0.2, fmt: 'pct', label: { en: 'Corners cut', it: 'Angoli smussati' } },
      { key: 'spires', min: 0, max: 24, step: 1, def: 9, fmt: 'n', label: { en: 'Spires beneath (3D)', it: 'Guglie sotto (3D)' } },
      { key: 'spireLen', min: 2, max: 60, step: 1, def: 18, fmt: 'sq', label: { en: 'Spire length (3D)', it: 'Lunghezza delle guglie (3D)' } },
      { key: 'spireKind', type: 'choice', def: 'spire', options: [
        { v: 'spire', label: { en: 'Solid spires', it: 'Guglie piene' } },
        { v: 'lattice', label: { en: 'Lattice towers', it: 'Torri a traliccio' } },
      ], label: { en: 'Spire kind', it: 'Tipo di guglia' } },
      { key: 'towers', min: 0, max: 6, step: 1, def: 2, fmt: 'n', label: { en: 'Towers on top (3D)', it: 'Torri sopra (3D)' } },
      DECK_HEIGHT,
    ],
    shape({ length: L, beam: B, chamfer }) {
      const c = Math.min(L, B) * chamfer, w = B / 2;
      if (c < 0.5) return [[[0, -w], [L, -w], [L, w], [0, w]]];
      return [[[c, -w], [L - c, -w], [L, -w + c], [L, w - c], [L - c, w], [c, w], [0, w - c], [0, -w + c]]];
    },
  },

  'generic/saucer': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Disc and nacelles', it: 'Disco e gondole' },
    about: { en: 'A disc-shaped primary hull, a secondary hull on a neck and drive nacelles on pylons, each part with its own controls, and parts to add: an arch, a pod on a frame, fins, drive bells, an engine block, a spine with modules, rings, spires, towers. Each deck is the slice of the ship at its height; a tail-sitter stands on its drive, its decks across the thrust.', it: 'Uno scafo primario a disco, uno scafo secondario su un collo e gondole motrici su piloni, ogni parte con i suoi comandi, e parti da aggiungere: un arco, un modulo su telaio, pinne, ugelli, un blocco motori, una trave con moduli, anelli, guglie, torri. Ogni ponte è la sezione della nave alla sua altezza; una nave a torre sta in piedi sul motore, con i ponti trasversali alla spinta.' },
    sections: true,
    groups: [
      { id: 'saucer', label: { en: 'Disc (primary hull)', it: 'Disco (scafo primario)' } },
      { id: 'neck', label: { en: 'Neck', it: 'Collo' } },
      { id: 'hull2', label: { en: 'Secondary hull', it: 'Scafo secondario' } },
      { id: 'nacelles', label: { en: 'Nacelles', it: 'Gondole' } },
      { id: 'pylons', label: { en: 'Pylons and placement', it: 'Piloni e posizione' } },
      { id: 'extras', label: { en: 'Extra modules', it: 'Moduli extra' } },
      { id: 'frame', label: { en: 'Arch and pod frame', it: 'Arco e telaio del modulo' } },
      { id: 'fins', label: { en: 'Fins and sponsons', it: 'Pinne e controcarene' } },
      { id: 'drive', label: { en: 'Drive bells and engine block', it: 'Ugelli e blocco motori' } },
      { id: 'spine', label: { en: 'Spine and modules', it: 'Trave e moduli' } },
      { id: 'rings', label: { en: 'Rings and drums', it: 'Anelli e tamburi' } },
      { id: 'spires', label: { en: 'Spires and lattice towers', it: 'Guglie e torri a traliccio' } },
      { id: 'industrial', label: { en: 'Towers and clutter', it: 'Torri e ingombri' } },
      { id: 'decks', label: { en: 'Decks and orientation', it: 'Ponti e orientamento' } },
    ],
    params: [
      { key: 'saucer', type: 'bool', def: true, group: 'saucer', label: { en: 'Disc', it: 'Disco' } },
      { key: 'sLength', min: 10, max: 36, step: 1, def: 24, fmt: 'sq', group: 'saucer', label: { en: 'Diameter', it: 'Diametro' } },
      { key: 'sWidth', min: 0.5, max: 2, step: 0.05, def: 1, fmt: 'pct', group: 'saucer', label: { en: 'Width (100% = round)', it: 'Larghezza (100% = rotondo)' } },
      { key: 'sBow', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'saucer', label: { en: 'Pointed bow (0 = round)', it: 'Prua a punta (0 = rotonda)' } },
      { key: 'sBowLen', min: 0.5, max: 2.5, step: 0.05, def: 1, fmt: 'pct', group: 'saucer', label: { en: 'Bow half against the stern half (100% = even, more = teardrop)', it: 'Metà di prua rispetto a quella di poppa (100% = uguali, di più = goccia)' } },
      { key: 'sThick', min: 1, max: 10, step: 0.5, def: 4, fmt: 'sq', group: 'saucer', label: { en: 'Thickness at the centre', it: 'Spessore al centro' } },
      { key: 'sRim', min: 0.1, max: 1, step: 0.05, def: 0.35, fmt: 'pct', group: 'saucer', label: { en: 'Thickness at the rim', it: 'Spessore al bordo' } },
      { key: 'sProfile', type: 'choice', def: 'lens', group: 'saucer', options: [
        { v: 'lens', label: { en: 'Lens (both faces curved)', it: 'Lente (due facce curve)' } },
        { v: 'dome', label: { en: 'Dome on top', it: 'Cupola sopra' } },
        { v: 'bowl', label: { en: 'Dome underneath', it: 'Cupola sotto' } },
        { v: 'slab', label: { en: 'Flat, rounded rim', it: 'Piatto, bordo arrotondato' } },
      ], label: { en: 'Profile', it: 'Profilo' } },
      { key: 'sNotch', min: 0, max: 0.8, step: 0.05, def: 0, fmt: 'pct', group: 'saucer', label: { en: 'Notch at the rear', it: 'Intaglio a poppa' } },
      { key: 'sNotchW', min: 0.1, max: 0.9, step: 0.05, def: 0.4, fmt: 'pct', group: 'saucer', label: { en: 'Notch width', it: 'Larghezza dell’intaglio' } },
      { key: 'sFront', min: 0, max: 0.4, step: 0.05, def: 0, fmt: 'pct', group: 'saucer', label: { en: 'Flat cut at the front', it: 'Taglio dritto a prua' } },
      { key: 'sRear', min: 0, max: 0.6, step: 0.05, def: 0, fmt: 'pct', group: 'saucer', label: { en: 'Flat cut at the rear', it: 'Taglio dritto a poppa' } },
      { key: 'sBridge', min: 0, max: 1, step: 0.05, def: 0.5, fmt: 'pct', group: 'saucer', label: { en: 'Bridge dome on top', it: 'Cupola di comando' } },
      { key: 'sEngines', min: 0, max: 1, step: 0.05, def: 0.5, fmt: 'pct', group: 'saucer', label: { en: 'Engine deck at the rear edge', it: 'Ponte motori sul bordo di poppa' } },
      { key: 'neck', min: 0, max: 12, step: 0.5, def: 5, fmt: 'sq', group: 'neck', label: { en: 'Length (0 = no neck)', it: 'Lunghezza (0 = nessun collo)' } },
      { key: 'neckAngle', min: -30, max: 75, step: 5, def: 35, fmt: 'deg', group: 'neck', label: { en: 'Lean back', it: 'Inclinazione all’indietro' } },
      { key: 'neckChord', min: 1, max: 10, step: 0.5, def: 4, fmt: 'sq', group: 'neck', label: { en: 'Depth, bow to stern', it: 'Profondità, da prua a poppa' } },
      { key: 'neckWidth', min: 0.5, max: 8, step: 0.5, def: 2, fmt: 'sq', group: 'neck', label: { en: 'Thickness', it: 'Spessore' } },
      { key: 'neckPos', min: 0, max: 0.9, step: 0.05, def: 0.35, fmt: 'pct', group: 'neck', label: { en: 'Under the disc: centre to rear', it: 'Sotto il disco: dal centro a poppa' } },
      { key: 'hull2', type: 'bool', def: true, group: 'hull2', label: { en: 'Secondary hull', it: 'Scafo secondario' } },
      { key: 'hLength', min: 8, max: 40, step: 1, def: 24, fmt: 'sq', group: 'hull2', label: { en: 'Length', it: 'Lunghezza' } },
      { key: 'hWidth', min: 2, max: 14, step: 0.5, def: 5, fmt: 'sq', group: 'hull2', label: { en: 'Beam', it: 'Larghezza' } },
      { key: 'hHeight', min: 2, max: 12, step: 0.5, def: 5, fmt: 'sq', group: 'hull2', label: { en: 'Height', it: 'Altezza' } },
      { key: 'hProfile', type: 'choice', def: 'cigar', group: 'hull2', options: [
        { v: 'cigar', label: { en: 'Cigar', it: 'Sigaro' } },
        { v: 'teardrop', label: { en: 'Teardrop', it: 'Goccia' } },
        { v: 'box', label: { en: 'Box', it: 'Scatola' } },
        { v: 'wedge', label: { en: 'Wedge, low at the rear', it: 'Cuneo, basso a poppa' } },
        { v: 'ogive', label: { en: 'Ogive, a pointed bow', it: 'Ogiva, prua a punta' } },
        { v: 'arrow', label: { en: 'Arrowhead, flat', it: 'Punta di freccia, piatta' } },
        { v: 'block', label: { en: 'Industrial block, sloping nose', it: 'Blocco industriale, muso inclinato' } },
      ], label: { en: 'Profile', it: 'Profilo' } },
      { key: 'hBow', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'hull2', label: { en: 'Pointed bow (0 = the profile’s own)', it: 'Prua a punta (0 = quella del profilo)' } },
      { key: 'hTaper', min: 0, max: 1, step: 0.05, def: 0.4, fmt: 'pct', group: 'hull2', label: { en: 'Taper to the rear', it: 'Rastremazione a poppa' } },
      { key: 'hJoin', min: 0, max: 1, step: 0.05, def: 0.3, fmt: 'pct', group: 'hull2', label: { en: 'The neck joins it: front to rear', it: 'Il collo lo unisce: da prua a poppa' } },
      { key: 'dish', min: 0, max: 1, step: 0.05, def: 0.6, fmt: 'pct', group: 'hull2', label: { en: 'Deflector dish at the bow', it: 'Parabola deflettrice a prua' } },
      { key: 'dishPos', min: -1, max: 1, step: 0.1, def: 0, fmt: 'n', group: 'hull2', label: { en: 'Dish height (−1 low, 1 high)', it: 'Altezza della parabola (−1 bassa, 1 alta)' } },
      { key: 'bay', min: 0, max: 1, step: 0.05, def: 0.5, fmt: 'pct', group: 'hull2', label: { en: 'Shuttle bay at the stern', it: 'Hangar navette a poppa' } },
      { key: 'nacelles', min: 0, max: 6, step: 1, def: 2, fmt: 'n', group: 'nacelles', label: { en: 'Number', it: 'Numero' } },
      { key: 'nLength', min: 4, max: 40, step: 1, def: 20, fmt: 'sq', group: 'nacelles', label: { en: 'Length', it: 'Lunghezza' } },
      { key: 'nDiam', min: 0.6, max: 8, step: 0.2, def: 2.4, fmt: 'sq', group: 'nacelles', label: { en: 'Diameter', it: 'Diametro' } },
      { key: 'nShape', type: 'choice', def: 'cylinder', group: 'nacelles', options: [
        { v: 'cylinder', label: { en: 'Cylinder', it: 'Cilindro' } },
        { v: 'flattened', label: { en: 'Flattened', it: 'Schiacciata' } },
        { v: 'tapered', label: { en: 'Tapered to the rear', it: 'Rastremata a poppa' } },
        { v: 'segmented', label: { en: 'Segmented', it: 'A segmenti' } },
        { v: 'blade', label: { en: 'Tall blade', it: 'Lama alta' } },
      ], label: { en: 'Shape', it: 'Forma' } },
      { key: 'nSection', type: 'choice', def: 'round', group: 'nacelles', options: [
        { v: 'round', label: { en: 'Round', it: 'Tonda' } },
        { v: 'slab', label: { en: 'Angular slab (rectangular)', it: 'Lastra squadrata (rettangolare)' } },
        { v: 'trapezoid', label: { en: 'Angular, trapezoidal', it: 'Squadrata, trapezoidale' } },
      ], label: { en: 'Cross-section', it: 'Sezione' } },
      { key: 'nBevel', min: 0, max: 0.5, step: 0.05, def: 0.15, fmt: 'pct', group: 'nacelles', label: { en: 'Angular section: corners cut', it: 'Sezione squadrata: angoli smussati' } },
      { key: 'nTop', min: 0.3, max: 1.7, step: 0.05, def: 0.6, fmt: 'pct', group: 'nacelles', label: { en: 'Trapezoid: top width against the bottom', it: 'Trapezio: larghezza in alto rispetto al basso' } },
      { key: 'nCap', type: 'bool', def: true, group: 'nacelles', label: { en: 'Glowing front caps', it: 'Calotte anteriori luminose' } },
      { key: 'nGrille', type: 'bool', def: true, group: 'nacelles', label: { en: 'Rear grilles', it: 'Griglie posteriori' } },
      { key: 'nStrip', type: 'bool', def: true, group: 'nacelles', label: { en: 'Glowing strip on the inner side', it: 'Striscia luminosa sul lato interno' } },
      { key: 'nEmbed', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'nacelles', label: { en: 'Faired into the hull (0 on pylons)', it: 'Raccordate allo scafo (0 su piloni)' } },
      { key: 'nMount', type: 'choice', def: 'hull2', group: 'pylons', options: [
        { v: 'hull2', label: { en: 'On the secondary hull', it: 'Sullo scafo secondario' } },
        { v: 'saucer', label: { en: 'On the disc', it: 'Sul disco' } },
      ], label: { en: 'Pylons start from', it: 'I piloni partono da' } },
      { key: 'nLevel', type: 'choice', def: 'above', group: 'pylons', options: [
        { v: 'above', label: { en: 'Above', it: 'Sopra' } },
        { v: 'level', label: { en: 'Level', it: 'In piano' } },
        { v: 'below', label: { en: 'Below', it: 'Sotto' } },
        { v: 'split', label: { en: 'Pairs above and below', it: 'Coppie sopra e sotto' } },
      ], label: { en: 'Nacelles sit', it: 'Le gondole stanno' } },
      { key: 'pLen', min: 0, max: 14, step: 0.5, def: 6, fmt: 'sq', group: 'pylons', label: { en: 'Pylon length', it: 'Lunghezza dei piloni' } },
      { key: 'pAngle', min: 0, max: 90, step: 5, def: 30, fmt: 'deg', group: 'pylons', label: { en: 'Pylon angle (0 flat, 90 upright)', it: 'Angolo dei piloni (0 piatto, 90 verticale)' } },
      { key: 'pSweep', min: -45, max: 60, step: 5, def: 20, fmt: 'deg', group: 'pylons', label: { en: 'Pylon sweep back', it: 'Freccia dei piloni' } },
      { key: 'pShape', type: 'choice', def: 'blade', group: 'pylons', options: [
        { v: 'blade', label: { en: 'Blade', it: 'Lama' } },
        { v: 'strut', label: { en: 'Strut', it: 'Puntone' } },
        { v: 'twin', label: { en: 'Twin struts', it: 'Puntoni doppi' } },
        { v: 'wing', label: { en: 'Wing', it: 'Ala' } },
      ], label: { en: 'Pylon shape', it: 'Forma dei piloni' } },
      { key: 'pChord', min: 0.05, max: 0.8, step: 0.05, def: 0.35, fmt: 'pct', group: 'pylons', label: { en: 'Pylon depth (share of the nacelle)', it: 'Profondità dei piloni (quota della gondola)' } },
      { key: 'pTaper', min: 0.2, max: 1.5, step: 0.05, def: 1, fmt: 'pct', group: 'pylons', label: { en: 'Pylon depth at the nacelle (share of the root’s)', it: 'Profondità dei piloni alla gondola (quota della radice)' } },
      { key: 'pAt', min: 0, max: 1, step: 0.05, def: 0.4, fmt: 'pct', group: 'pylons', label: { en: 'Pylons meet the nacelles: rear to front', it: 'I piloni incontrano le gondole: da poppa a prua' } },
      { key: 'pRoot', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'pylons', label: { en: 'Pylons meet the hull: rear to front (0 = from the sweep)', it: 'I piloni incontrano lo scafo: da poppa a prua (0 = dalla freccia)' } },
      { key: 'nFore', min: -16, max: 16, step: 0.5, def: 0, fmt: 'sq', group: 'pylons', label: { en: 'Nacelles forward or aft', it: 'Gondole avanti o indietro' } },
      { key: 'nSpread', min: 1, max: 8, step: 0.5, def: 3, fmt: 'sq', group: 'pylons', label: { en: 'Spacing, two on a side', it: 'Distanza, due per lato' } },
      { key: 'rollbar', type: 'bool', def: false, group: 'extras', label: { en: 'Bar between the nacelles', it: 'Barra tra le gondole' } },
      { key: 'pod', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'extras', label: { en: 'Pod on top (size)', it: 'Modulo in cima (dimensione)' } },
      { key: 'wings', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'extras', label: { en: 'Wings (span)', it: 'Ali (apertura)' } },
      { key: 'wSweep', min: -10, max: 60, step: 5, def: 30, fmt: 'deg', group: 'extras', label: { en: 'Wing sweep', it: 'Freccia delle ali' } },
      { key: 'saucer2', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'extras', label: { en: 'Second disc (size)', it: 'Secondo disco (dimensione)' } },
      { key: 's2Pos', min: 0, max: 1, step: 0.05, def: 0.5, fmt: 'pct', group: 'extras', label: { en: 'Second disc: rear to front', it: 'Secondo disco: da poppa a prua' } },
      // arch and pod frame
      { key: 'arch', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'frame', label: { en: 'Arch over the top (span; 0 = none)', it: 'Arco sopra (apertura; 0 = nessuno)' } },
      { key: 'archH', min: 0.5, max: 10, step: 0.5, def: 2, fmt: 'sq', group: 'frame', label: { en: 'Arch height', it: 'Altezza dell’arco' } },
      { key: 'archPos', min: -2, max: 2, step: 0.05, def: -0.5, fmt: 'n', group: 'frame', label: { en: 'Arch position (−1 rear, 1 front; beyond: past the disc)', it: 'Posizione dell’arco (−1 poppa, 1 prua; oltre: fuori dal disco)' } },
      { key: 'archChord', min: 0.5, max: 8, step: 0.5, def: 1.5, fmt: 'sq', group: 'frame', label: { en: 'Arch depth', it: 'Profondità dell’arco' } },
      { key: 'archSpan', min: 0, max: 1.2, step: 0.05, def: 0, fmt: 'pct', group: 'frame', label: { en: 'Wide arch: half-span, share of the beam (0 = over the disc only)', it: 'Arco largo: semiapertura, quota della larghezza (0 = solo sul disco)' } },
      { key: 'archSweep', min: -45, max: 60, step: 5, def: 0, fmt: 'deg', group: 'frame', label: { en: 'Arch sweep back', it: 'Freccia dell’arco' } },
      { key: 'archFoot', type: 'choice', def: 'surface', group: 'frame', options: [
        { v: 'surface', label: { en: 'On the surface below', it: 'Sulla superficie sotto' } },
        { v: 'hull2', label: { en: 'On the secondary hull', it: 'Sullo scafo secondario' } },
        { v: 'pylons', label: { en: 'On the nacelle pylons', it: 'Sui piloni delle gondole' } },
      ], label: { en: 'Arch legs stand', it: 'Le gambe dell’arco poggiano' } },
      { key: 'podShape', type: 'choice', def: 'ellipsoid', group: 'frame', options: [
        { v: 'ellipsoid', label: { en: 'Rounded', it: 'Arrotondato' } },
        { v: 'box', label: { en: 'Box', it: 'Scatola' } },
        { v: 'wedge', label: { en: 'Flat wedge, pointing forward', it: 'Cuneo piatto, verso prua' } },
        { v: 'disc', label: { en: 'Flat disc', it: 'Disco piatto' } },
      ], label: { en: 'Pod shape', it: 'Forma del modulo' } },
      { key: 'podW', min: 0.5, max: 4, step: 0.1, def: 1, fmt: 'n', group: 'frame', label: { en: 'Pod width (×)', it: 'Larghezza del modulo (×)' } },
      { key: 'podLength', min: 0, max: 40, step: 0.5, def: 0, fmt: 'sq', group: 'frame', label: { en: 'Pod length (0 = from the nacelles)', it: 'Lunghezza del modulo (0 = dalle gondole)' } },
      { key: 'podWidth', min: 0, max: 60, step: 0.5, def: 0, fmt: 'sq', group: 'frame', label: { en: 'Pod width (0 = from the nacelles, times the width above)', it: 'Larghezza del modulo (0 = dalle gondole, per la larghezza sopra)' } },
      { key: 'podHeight', min: 0, max: 16, step: 0.25, def: 0, fmt: 'sq', group: 'frame', label: { en: 'Pod height (0 = from the nacelles)', it: 'Altezza del modulo (0 = dalle gondole)' } },
      { key: 'podFrame', min: 0, max: 8, step: 0.5, def: 0, fmt: 'sq', group: 'frame', label: { en: 'Pod raised on a frame (height; 0 = on the hull)', it: 'Modulo sollevato su un telaio (altezza; 0 = sullo scafo)' } },
      { key: 'podFore', min: -16, max: 16, step: 0.5, def: 0, fmt: 'sq', group: 'frame', label: { en: 'Pod forward or aft', it: 'Modulo avanti o indietro' } },
      // fins and sponsons
      { key: 'fins', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'fins', label: { en: 'Fins (size; 0 = none)', it: 'Pinne (dimensione; 0 = nessuna)' } },
      { key: 'finDir', type: 'choice', def: 'down', group: 'fins', options: [
        { v: 'down', label: { en: 'A pair below', it: 'Una coppia sotto' } },
        { v: 'up', label: { en: 'A pair above', it: 'Una coppia sopra' } },
        { v: 'side', label: { en: 'A pair at the sides', it: 'Una coppia ai lati' } },
        { v: 'cross', label: { en: 'Four, in a cross', it: 'Quattro, a croce' } },
        { v: 'keel', label: { en: 'One above, one below', it: 'Una sopra, una sotto' } },
      ], label: { en: 'Fins go', it: 'Le pinne stanno' } },
      { key: 'finCant', min: 0, max: 80, step: 5, def: 30, fmt: 'deg', group: 'fins', label: { en: 'Fin cant (from upright; at the sides: tilt up)', it: 'Inclinazione delle pinne (dalla verticale; ai lati: verso l’alto)' } },
      { key: 'finSweep', min: 0, max: 70, step: 5, def: 40, fmt: 'deg', group: 'fins', label: { en: 'Fin sweep back', it: 'Freccia delle pinne' } },
      { key: 'finPos', min: 0, max: 1, step: 0.05, def: 0.15, fmt: 'pct', group: 'fins', label: { en: 'Fins: rear to front', it: 'Pinne: da poppa a prua' } },
      { key: 'sponsons', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'fins', label: { en: 'Sponsons on the flanks (size; 0 = none)', it: 'Controcarene sui fianchi (dimensione; 0 = nessuna)' } },
      { key: 'spPos', min: 0, max: 1, step: 0.05, def: 0.5, fmt: 'pct', group: 'fins', label: { en: 'Sponsons: rear to front', it: 'Controcarene: da poppa a prua' } },
      { key: 'spLevel', min: -1, max: 1, step: 0.1, def: 0, fmt: 'n', group: 'fins', label: { en: 'Sponsons’ height (−1 low, 1 high)', it: 'Altezza delle controcarene (−1 basse, 1 alte)' } },
      // drive bells and engine block
      { key: 'drives', min: 0, max: 7, step: 1, def: 0, fmt: 'n', group: 'drive', label: { en: 'Drive bells at the stern (0 = none)', it: 'Ugelli a poppa (0 = nessuno)' } },
      { key: 'dDiam', min: 0.5, max: 16, step: 0.25, def: 3, fmt: 'sq', group: 'drive', label: { en: 'Bell diameter', it: 'Diametro dell’ugello' } },
      { key: 'dLength', min: 0.5, max: 16, step: 0.25, def: 3, fmt: 'sq', group: 'drive', label: { en: 'Bell length', it: 'Lunghezza dell’ugello' } },
      { key: 'dFlare', min: 0, max: 1, step: 0.05, def: 0.5, fmt: 'pct', group: 'drive', label: { en: 'Bell flare (0 = a straight tube)', it: 'Svasatura dell’ugello (0 = tubo dritto)' } },
      { key: 'block', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'drive', label: { en: 'Engine block at the stern (size; 0 = none)', it: 'Blocco motori a poppa (dimensione; 0 = nessuno)' } },
      { key: 'blockOff', min: -1, max: 1, step: 0.05, def: 0, fmt: 'n', group: 'drive', label: { en: 'Engine block off the keel line (−1 port, 1 starboard)', it: 'Blocco motori fuori asse (−1 sinistra, 1 dritta)' } },
      { key: 'blockH', min: -1, max: 1, step: 0.05, def: 0, fmt: 'n', group: 'drive', label: { en: 'Engine block’s height (−1 low, 1 high)', it: 'Altezza del blocco motori (−1 basso, 1 alto)' } },
      // spine and modules
      { key: 'spine', min: 0, max: 60, step: 1, def: 0, fmt: 'sq', group: 'spine', label: { en: 'Spine behind the hull (length; 0 = none)', it: 'Trave dietro lo scafo (lunghezza; 0 = nessuna)' } },
      { key: 'spineW', min: 0.4, max: 6, step: 0.2, def: 1.2, fmt: 'sq', group: 'spine', label: { en: 'Spine thickness', it: 'Spessore della trave' } },
      { key: 'spineOpen', type: 'bool', def: true, group: 'spine', label: { en: 'An open lattice (else a closed beam)', it: 'Un traliccio aperto (altrimenti una trave chiusa)' } },
      { key: 'modules', min: 0, max: 16, step: 1, def: 0, fmt: 'n', group: 'spine', label: { en: 'Modules along it (0 = none; on the hull with no spine)', it: 'Moduli lungo la trave (0 = nessuno; sullo scafo senza trave)' } },
      { key: 'modAround', min: 1, max: 6, step: 1, def: 1, fmt: 'n', group: 'spine', label: { en: 'Modules round each station', it: 'Moduli attorno a ogni stazione' } },
      { key: 'modShape', type: 'choice', def: 'tank', group: 'spine', options: [
        { v: 'tank', label: { en: 'Tank, rounded ends', it: 'Serbatoio, estremità arrotondate' } },
        { v: 'box', label: { en: 'Box, a container', it: 'Scatola, un container' } },
        { v: 'drum', label: { en: 'Drum, flat ends', it: 'Tamburo, estremità piatte' } },
      ], label: { en: 'Module shape', it: 'Forma dei moduli' } },
      { key: 'modDiam', min: 0.5, max: 14, step: 0.25, def: 3, fmt: 'sq', group: 'spine', label: { en: 'Module diameter', it: 'Diametro dei moduli' } },
      { key: 'modLen', min: 0.5, max: 20, step: 0.25, def: 4, fmt: 'sq', group: 'spine', label: { en: 'Module length', it: 'Lunghezza dei moduli' } },
      // rings and drums
      { key: 'rings', min: 0, max: 3, step: 1, def: 0, fmt: 'n', group: 'rings', label: { en: 'Rings round the thrust axis (0 = none)', it: 'Anelli attorno all’asse di spinta (0 = nessuno)' } },
      { key: 'ringKind', type: 'choice', def: 'ring', group: 'rings', options: [
        { v: 'ring', label: { en: 'Ring on spokes (a rotating habitat)', it: 'Anello su raggi (un habitat rotante)' } },
        { v: 'drum', label: { en: 'Solid drum', it: 'Tamburo pieno' } },
      ], label: { en: 'Kind', it: 'Tipo' } },
      { key: 'ringR', min: 1, max: 30, step: 0.5, def: 8, fmt: 'sq', group: 'rings', label: { en: 'Outer radius', it: 'Raggio esterno' } },
      { key: 'ringT', min: 0.5, max: 10, step: 0.25, def: 2, fmt: 'sq', group: 'rings', label: { en: 'Ring thickness (inward)', it: 'Spessore dell’anello (verso l’interno)' } },
      { key: 'ringW', min: 0.5, max: 30, step: 0.5, def: 3, fmt: 'sq', group: 'rings', label: { en: 'Width along the axis', it: 'Larghezza lungo l’asse' } },
      { key: 'ringPos', min: 0, max: 1, step: 0.05, def: 0.5, fmt: 'pct', group: 'rings', label: { en: 'Position: rear to front', it: 'Posizione: da poppa a prua' } },
      { key: 'ringGap', min: 0.5, max: 20, step: 0.5, def: 3, fmt: 'sq', group: 'rings', label: { en: 'Gap between rings', it: 'Distanza tra gli anelli' } },
      { key: 'ringSpokes', min: 0, max: 8, step: 1, def: 4, fmt: 'n', group: 'rings', label: { en: 'Spokes', it: 'Raggi' } },
      // spires and lattice towers
      { key: 'spires', min: 0, max: 32, step: 1, def: 0, fmt: 'n', group: 'spires', label: { en: 'Spires (0 = none)', it: 'Guglie (0 = nessuna)' } },
      { key: 'spDir', type: 'choice', def: 'down', group: 'spires', options: [
        { v: 'down', label: { en: 'Hanging below', it: 'Appese sotto' } },
        { v: 'up', label: { en: 'Rising above', it: 'Erette sopra' } },
        { v: 'both', label: { en: 'Both (shorter above)', it: 'Entrambe (più corte sopra)' } },
      ], label: { en: 'Spires go', it: 'Le guglie vanno' } },
      { key: 'spKind', type: 'choice', def: 'spire', group: 'spires', options: [
        { v: 'spire', label: { en: 'Solid spires', it: 'Guglie piene' } },
        { v: 'lattice', label: { en: 'Lattice towers', it: 'Torri a traliccio' } },
      ], label: { en: 'Spire kind', it: 'Tipo di guglia' } },
      { key: 'spLen', min: 1, max: 60, step: 0.5, def: 8, fmt: 'sq', group: 'spires', label: { en: 'Spire length', it: 'Lunghezza delle guglie' } },
      { key: 'spDiam', min: 0.3, max: 8, step: 0.1, def: 1.2, fmt: 'sq', group: 'spires', label: { en: 'Spire base diameter', it: 'Diametro alla base' } },
      { key: 'spTaper', min: 0, max: 1, step: 0.05, def: 0.7, fmt: 'pct', group: 'spires', label: { en: 'Spire taper (100% = to a point)', it: 'Rastremazione (100% = a punta)' } },
      { key: 'spSpacing', min: 1, max: 12, step: 0.5, def: 3, fmt: 'sq', group: 'spires', label: { en: 'Spacing', it: 'Distanza tra le guglie' } },
      { key: 'spRows', min: 1, max: 6, step: 1, def: 2, fmt: 'n', group: 'spires', label: { en: 'Rows across the beam', it: 'File lungo la larghezza' } },
      { key: 'spVary', min: 0, max: 1, step: 0.05, def: 0.3, fmt: 'pct', group: 'spires', label: { en: 'Length variety', it: 'Varietà delle lunghezze' } },
      // towers and clutter
      { key: 'towers', min: 0, max: 4, step: 1, def: 0, fmt: 'n', group: 'industrial', label: { en: 'Superstructure towers on top (0 = none)', it: 'Torri di sovrastruttura sopra (0 = nessuna)' } },
      { key: 'towerH', min: 0.5, max: 12, step: 0.5, def: 3, fmt: 'sq', group: 'industrial', label: { en: 'Tower height', it: 'Altezza delle torri' } },
      { key: 'clutter', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'industrial', label: { en: 'Industrial clutter: boxes, pipes, tanks (density)', it: 'Ingombri industriali: casse, tubi, serbatoi (densità)' } },
      { ...DECK_HEIGHT, group: 'decks' },
      { key: 'orient', type: 'choice', def: 'level', group: 'decks', options: [
        { v: 'level', label: { en: 'Level: decks along the thrust (the bow ahead)', it: 'In piano: ponti lungo la spinta (la prua avanti)' } },
        { v: 'tail', label: { en: 'Tail-sitter: decks across the thrust (the bow up)', it: 'Torre: ponti trasversali alla spinta (la prua in alto)' } },
      ], label: { en: 'Orientation', it: 'Orientamento' } },
      // not a control: the kits' revision the drawing was made with (newDrawing sets it); what
      // the shapes do differently since (revision 3: wings counted in the top view)
      KIT_REVISION_PARAM,
    ],
    // Generic archetypes with our own names and proportions, to start from. A user's own presets are
    // their files (starships-preset/1), never shipped here.
    presets: [
      { id: 'explorer', label: { en: 'Explorer', it: 'Esploratore' }, params: { sLength: 30, sThick: 5, sRim: 0.3, sProfile: 'lens', sBridge: 0.6, sEngines: 0.6, neck: 5, neckAngle: 30, neckChord: 5, neckWidth: 2.5, neckPos: 0.4, hLength: 26, hWidth: 6, hHeight: 6, hProfile: 'cigar', hTaper: 0.45, hJoin: 0.25, dish: 0.7, bay: 0.6, nacelles: 2, nLength: 24, nDiam: 2.6, nShape: 'cylinder', nMount: 'hull2', nLevel: 'above', pLen: 7, pAngle: 35, pSweep: 25, pShape: 'blade', pChord: 0.3, nFore: -2 } },
      { id: 'heavy-cruiser', label: { en: 'Heavy cruiser', it: 'Incrociatore pesante' }, params: { sLength: 26, sWidth: 1.1, sThick: 4.5, sRim: 0.5, sProfile: 'slab', sNotch: 0.25, sNotchW: 0.3, sBridge: 0.4, sEngines: 0.8, neck: 2.5, neckAngle: 10, neckChord: 8, neckWidth: 4, neckPos: 0.5, hLength: 30, hWidth: 7, hHeight: 6, hProfile: 'box', hTaper: 0.3, hJoin: 0.2, dish: 0.5, bay: 0.8, nacelles: 4, nLength: 22, nDiam: 2.2, nShape: 'flattened', nMount: 'hull2', nLevel: 'split', pLen: 6, pAngle: 40, pSweep: 10, pShape: 'blade', pChord: 0.45, nFore: 0, nSpread: 3 } },
      { id: 'frigate', label: { en: 'Frigate', it: 'Fregata' }, params: { sLength: 20, sThick: 3.5, sProfile: 'lens', sBridge: 0.5, sEngines: 0.4, neck: 1.5, neckAngle: 20, neckChord: 5, neckWidth: 3, hLength: 18, hWidth: 5, hHeight: 4, hProfile: 'wedge', hTaper: 0.5, hJoin: 0.4, dish: 0.4, bay: 0.3, nacelles: 2, nLength: 15, nDiam: 2, nShape: 'tapered', nMount: 'hull2', nLevel: 'below', pLen: 5, pAngle: 20, pSweep: 35, pShape: 'wing', pChord: 0.5, nFore: -1 } },
      { id: 'escort', label: { en: 'Escort', it: 'Scorta' }, params: { sLength: 15, sWidth: 1.25, sThick: 3, sRim: 0.6, sProfile: 'slab', sFront: 0.2, sBridge: 0.3, sEngines: 0.9, hull2: false, neck: 0, nacelles: 2, nLength: 11, nDiam: 1.6, nShape: 'blade', nMount: 'saucer', nLevel: 'level', pLen: 1, pSweep: 0, pShape: 'wing', pChord: 0.7, nFore: 2, wings: 0.15, wSweep: 40 } },
      { id: 'science-vessel', label: { en: 'Science vessel', it: 'Nave scientifica' }, params: { sLength: 18, sThick: 4, sRim: 0.25, sProfile: 'dome', sBridge: 0.8, sEngines: 0.3, neck: 6, neckAngle: 50, neckChord: 3, neckWidth: 1.5, neckPos: 0.2, hLength: 20, hWidth: 4.5, hHeight: 4.5, hProfile: 'teardrop', hTaper: 0.6, hJoin: 0.15, dish: 0.95, dishPos: -0.3, bay: 0.4, nacelles: 3, nLength: 16, nDiam: 1.8, nShape: 'segmented', nMount: 'hull2', nLevel: 'below', pLen: 4, pAngle: 25, pSweep: 30, pShape: 'strut', pod: 0.5, saucer2: 0.45, s2Pos: 0.35 } },
      { id: 'sleeper', label: { en: 'Sleeper ship', it: 'Nave dormitorio' }, params: { saucer: false, hLength: 36, hWidth: 6, hHeight: 5, hProfile: 'box', hTaper: 0.2, hJoin: 0.5, dish: 0, bay: 0.4, nacelles: 2, nLength: 9, nDiam: 2.4, nShape: 'cylinder', nGrille: false, nStrip: false, nCap: false, nMount: 'hull2', nLevel: 'level', pLen: 1.5, pSweep: 0, pShape: 'strut', nFore: -1, rollbar: false, wings: 0.1, wSweep: 0 } },
      { id: 'arrowhead', label: { en: 'Arrowhead escort', it: 'Scorta a punta di freccia' }, params: { saucer: false, hLength: 20, hWidth: 12, hHeight: 3, hProfile: 'arrow', hTaper: 0, hJoin: 0.5, dish: 0, bay: 0.4, nacelles: 2, nLength: 11, nDiam: 2, nShape: 'flattened', nMount: 'hull2', nLevel: 'level', pLen: 1, pSweep: 0, pShape: 'wing', pChord: 0.6, nFore: 0, nEmbed: 0.85, deckHeight: 1 } },
      { id: 'torch-ship', label: { en: 'Torch ship (tail-sitter)', it: 'Nave torcia (a coda in giù)' }, params: { saucer: false, hLength: 26, hWidth: 7, hHeight: 7, hProfile: 'ogive', hTaper: 0.2, hJoin: 0.5, dish: 0, bay: 0, nacelles: 0, drives: 1, dDiam: 5, dLength: 4, dFlare: 0.7, fins: 0.25, finDir: 'cross', finCant: 45, finSweep: 30, finPos: 0.05, clutter: 0, orient: 'tail', deckHeight: 2 } },
      { id: 'long-hauler', label: { en: 'Long hauler', it: 'Trasporto a lungo raggio' }, params: { saucer: false, hLength: 10, hWidth: 6, hHeight: 6, hProfile: 'box', hTaper: 0, hJoin: 0.5, dish: 0, bay: 0, nacelles: 0, spine: 40, spineW: 1.6, spineOpen: true, modules: 5, modAround: 4, modShape: 'tank', modDiam: 4.5, modLen: 6, drives: 3, dDiam: 3, dLength: 3, deckHeight: 1.5 } },
      { id: 'ring-ship', label: { en: 'Ring ship', it: 'Nave ad anello' }, params: { saucer: false, hLength: 36, hWidth: 6, hHeight: 6, hProfile: 'ogive', hTaper: 0.1, hJoin: 0.5, dish: 0, bay: 0, nacelles: 0, rings: 1, ringKind: 'ring', ringR: 14, ringT: 3, ringW: 5, ringPos: 0.55, ringSpokes: 4, drives: 4, dDiam: 3, dLength: 4, orient: 'tail', deckHeight: 2.5 } },
      { id: 'ore-tug', label: { en: 'Ore tug', it: 'Rimorchiatore minerario' }, params: { saucer: false, hLength: 24, hWidth: 10, hHeight: 5, hProfile: 'block', hTaper: 0, hJoin: 0.5, dish: 0, bay: 0, nacelles: 0, block: 0.6, blockOff: 0, drives: 4, dDiam: 2.5, dLength: 2.5, dFlare: 0.4, towers: 2, towerH: 3, clutter: 0.6, deckHeight: 1.5 } },
      { id: 'refinery', label: { en: 'Refinery platform', it: 'Piattaforma di raffinazione' }, params: { saucer: false, hLength: 36, hWidth: 14, hHeight: 3, hProfile: 'box', hTaper: 0, hJoin: 0.5, dish: 0, bay: 0, nacelles: 0, spires: 12, spDir: 'down', spKind: 'lattice', spLen: 22, spDiam: 2.6, spTaper: 0.4, spSpacing: 4.5, spRows: 3, spVary: 0.4, towers: 3, towerH: 4, clutter: 0.4, drives: 2, dDiam: 2, dLength: 2, deckHeight: 1.5 } },
    ],
    shape(p) {
      const f = frame(p);
      return contours(footprint(f), extents(f), 0.3);
    },
    /** The field of the deck at height h (kit coordinates), negative inside. */
    sectionField(p, h) { return section(frame(p), h); },
    footprintField(p) { return footprint(frame(p)); },
    /** The heights (squares) where decks may be: wider for a tall tail-sitter. */
    levelRange(p) { return levelRange(frame(p)); },
  },
};

export { CHOICES };
export const KIT_IDS = Object.keys(KITS);
/**
 * The kits' revision: 1 the first seven kits; 2 the dart, the tower, the platform and the
 * disc-and-nacelles kit's newer parts (pointed discs, more hull profiles, faired nacelles, an arch,
 * pods on frames, fins, sponsons, drive bells, an engine block, a spine with modules, rings, spires,
 * towers, clutter, the tail-sitter); 3 a wide arch (past the disc, swept, its legs on the hull or
 * the pylons), a pod of its own size, where the pylons meet the nacelles and the hull (and their
 * taper), angular nacelles (slabs, trapezoids), and wings counted in the top view (a drawing's
 * `kitsRevision`). A preset that uses them says so (`requires.kitsRevision`).
 */
export const KITS_REVISION = 3;
export const DEFAULT_KIT = 'generic/wedge';
