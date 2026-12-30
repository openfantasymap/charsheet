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

import { frame, footprint, section, contours, extents, CHOICES } from './spaceframe.js';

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

  'generic/saucer': {
    version: 1,
    licence: 'CC0-1.0',
    label: { en: 'Disc and nacelles', it: 'Disco e gondole' },
    about: { en: 'A disc-shaped primary hull, a secondary hull on a neck and drive nacelles on pylons, each part with its own controls. Each deck is the slice of the ship at its height.', it: 'Uno scafo primario a disco, uno scafo secondario su un collo e gondole motrici su piloni, ogni parte con i suoi comandi. Ogni ponte è la sezione della nave alla sua altezza.' },
    sections: true,
    groups: [
      { id: 'saucer', label: { en: 'Disc (primary hull)', it: 'Disco (scafo primario)' } },
      { id: 'neck', label: { en: 'Neck', it: 'Collo' } },
      { id: 'hull2', label: { en: 'Secondary hull', it: 'Scafo secondario' } },
      { id: 'nacelles', label: { en: 'Nacelles', it: 'Gondole' } },
      { id: 'pylons', label: { en: 'Pylons and placement', it: 'Piloni e posizione' } },
      { id: 'extras', label: { en: 'Extra modules', it: 'Moduli extra' } },
      { id: 'decks', label: { en: 'Decks', it: 'Ponti' } },
    ],
    params: [
      { key: 'saucer', type: 'bool', def: true, group: 'saucer', label: { en: 'Disc', it: 'Disco' } },
      { key: 'sLength', min: 10, max: 36, step: 1, def: 24, fmt: 'sq', group: 'saucer', label: { en: 'Diameter', it: 'Diametro' } },
      { key: 'sWidth', min: 0.6, max: 1.4, step: 0.05, def: 1, fmt: 'pct', group: 'saucer', label: { en: 'Width (100% = round)', it: 'Larghezza (100% = rotondo)' } },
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
      ], label: { en: 'Profile', it: 'Profilo' } },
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
      { key: 'nCap', type: 'bool', def: true, group: 'nacelles', label: { en: 'Glowing front caps', it: 'Calotte anteriori luminose' } },
      { key: 'nGrille', type: 'bool', def: true, group: 'nacelles', label: { en: 'Rear grilles', it: 'Griglie posteriori' } },
      { key: 'nStrip', type: 'bool', def: true, group: 'nacelles', label: { en: 'Glowing strip on the inner side', it: 'Striscia luminosa sul lato interno' } },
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
      { key: 'pChord', min: 0.1, max: 0.8, step: 0.05, def: 0.35, fmt: 'pct', group: 'pylons', label: { en: 'Pylon depth (share of the nacelle)', it: 'Profondità dei piloni (quota della gondola)' } },
      { key: 'nFore', min: -16, max: 16, step: 0.5, def: 0, fmt: 'sq', group: 'pylons', label: { en: 'Nacelles forward or aft', it: 'Gondole avanti o indietro' } },
      { key: 'nSpread', min: 1, max: 8, step: 0.5, def: 3, fmt: 'sq', group: 'pylons', label: { en: 'Spacing, two on a side', it: 'Distanza, due per lato' } },
      { key: 'rollbar', type: 'bool', def: false, group: 'extras', label: { en: 'Bar between the nacelles', it: 'Barra tra le gondole' } },
      { key: 'pod', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'extras', label: { en: 'Pod on top (size)', it: 'Modulo in cima (dimensione)' } },
      { key: 'wings', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'extras', label: { en: 'Wings (span)', it: 'Ali (apertura)' } },
      { key: 'wSweep', min: -10, max: 60, step: 5, def: 30, fmt: 'deg', group: 'extras', label: { en: 'Wing sweep', it: 'Freccia delle ali' } },
      { key: 'saucer2', min: 0, max: 1, step: 0.05, def: 0, fmt: 'pct', group: 'extras', label: { en: 'Second disc (size)', it: 'Secondo disco (dimensione)' } },
      { key: 's2Pos', min: 0, max: 1, step: 0.05, def: 0.5, fmt: 'pct', group: 'extras', label: { en: 'Second disc: rear to front', it: 'Secondo disco: da poppa a prua' } },
      { ...DECK_HEIGHT, group: 'decks' },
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
    ],
    shape(p) {
      const f = frame(p);
      return contours(footprint(f), extents(f), 0.3);
    },
    /** The field of the deck at height h (kit coordinates), negative inside. */
    sectionField(p, h) { return section(frame(p), h); },
    footprintField(p) { return footprint(frame(p)); },
  },
};

export { CHOICES };
export const KIT_IDS = Object.keys(KITS);
export const DEFAULT_KIT = 'generic/wedge';
