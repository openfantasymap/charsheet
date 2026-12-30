// Drawing a ship-drawing/1 as SVG text: the editor's plan of one deck, the whole plan to export
// (every deck, a legend, a scale), and the 4:3 picture that becomes the sheet's portrait. One
// renderer for all three, so what the player sees is what the sheet gets. Every word is escaped and
// every number is a number: the drawing may come from someone else's sheet.

import { KITS } from './kits.js';
import { hull, deckHull, decksTopDown, mainDeck } from './geometry.js';

export const PALETTES = {
  light: {
    bg: '#f6f1e6', hull: '#e4ecf1', hullLine: '#1e1a15', grid: '#b3c2cf', ink: '#1e1a15', muted: '#635a4b', select: '#1f5fbf', bad: '#a3231a', ok: '#2d6a39',
    door: '#c29a2e', airlock: '#1f5fbf', window: '#3b8db5', onKind: '#ffffff',
    kind: { module: '#2f6f8f', weapon: '#a3231a', station: '#6a4c93', system: '#2d6a5a', engine: '#8f5a06', cargo: '#4f7232', other: '#5a606b' },
  },
  dark: {
    bg: '#16171d', hull: '#232836', hullLine: '#c9c0ad', grid: '#4b5675', ink: '#ede6d6', muted: '#a69d8c', select: '#7fb0ff', bad: '#ff8a7a', ok: '#8fd19e',
    door: '#d4ad45', airlock: '#7fb0ff', window: '#7fd6d1', onKind: '#16171d',
    kind: { module: '#7fb8d6', weapon: '#f0958b', station: '#b9a3e0', system: '#86cdb5', engine: '#f0c06a', cargo: '#b4d68f', other: '#b7bcc6' },
  },
};

export const KIND_WORDS = {
  module: { en: 'Module', it: 'Modulo' }, weapon: { en: 'Weapon', it: 'Arma' }, station: { en: 'Post', it: 'Postazione' },
  system: { en: 'System', it: 'Sistema' }, engine: { en: 'Engine', it: 'Motore' }, cargo: { en: 'Cargo, craft', it: 'Carico, mezzi' }, other: { en: 'Room', it: 'Locale' },
};
export const OPENING_WORDS = {
  door: { en: 'Door', it: 'Porta' }, hatch: { en: 'Hatch', it: 'Botola' }, airlock: { en: 'Airlock', it: 'Camera stagna' },
  window: { en: 'Window', it: 'Oblò' }, gate: { en: 'Cargo gate', it: 'Portellone' },
};
const WORDS = {
  deck: { en: 'Deck', it: 'Ponte' }, parts: { en: 'Parts', it: 'Parti' }, square: { en: 'one square', it: 'un quadretto' },
  drawn: { en: 'Deck plan drawn with Starships (Agents of the Multiverse)', it: 'Pianta dei ponti disegnata con Starships (Agents of the Multiverse)' }, hull: { en: 'hull', it: 'scafo' },
  missing: { en: 'no longer on the sheet', it: 'non è più sulla scheda' }, openings: { en: 'Openings', it: 'Aperture' },
};
const say = (w, lang) => (w && (w[lang] || w.en)) || '';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (v) => (Number.isFinite(+v) ? (+v).toFixed(1) : '0');
const FONT = 'system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif';

/** A label that fits its box: smaller, turned when the box is tall, else shortened with an ellipsis. */
export function fitLabel(text, x, y, w, h, fill) {
  const t0 = String(text || '');
  const vertical = h > w * 1.4 && w < 60, len = (vertical ? h : w) - 6, thick = (vertical ? w : h) - 4;
  if (len < 6 || thick < 6) return '';
  let fs = Math.min(13, thick * 0.62, len / (0.56 * Math.max(1, t0.length)));
  let t = t0;
  if (fs < 8) {
    fs = Math.min(10, thick * 0.62);
    const max = Math.max(1, Math.floor(len / (0.56 * fs)));
    t = t0.length > max ? t0.slice(0, Math.max(1, max - 1)) + '…' : t0;
  }
  const cx = x + w / 2, cy = y + h / 2;
  return `<text x="${n1(cx)}" y="${n1(cy + fs * 0.35)}" font-size="${n1(fs)}" text-anchor="middle" fill="${fill}" font-weight="600"${vertical ? ` transform="rotate(-90 ${n1(cx)} ${n1(cy)})"` : ''}>${esc(t)}</text>`;
}

function hullPath(rings, C) {
  return rings.map((r) => 'M' + r.map(([x, y]) => `${n1(x * C)} ${n1(y * C)}`).join('L') + 'Z').join('');
}

function gridPath(cells, C) {
  let s = '';
  for (const c of cells) { const [x, y] = c.split(',').map(Number); s += `M${x * C} ${y * C}h${C}v${C}h-${C}z`; }
  return s;
}

function openingSvg(o, C, pal) {
  const vertical = o.d === 'e';
  const mx = vertical ? (o.x + 1) * C : (o.x + 0.5) * C, my = vertical ? (o.y + 0.5) * C : (o.y + 1) * C;
  const box = (len, th, fill, stroke = pal.ink, extra = '') => {
    const w = vertical ? th : len, h = vertical ? len : th;
    return `<rect x="${n1(mx - w / 2)}" y="${n1(my - h / 2)}" width="${n1(w)}" height="${n1(h)}" rx="1.5" fill="${fill}" stroke="${stroke}" stroke-width="1"${extra}/>`;
  };
  if (o.t === 'door') return box(C * 0.72, C * 0.24, pal.door);
  if (o.t === 'gate') return box(C * 0.96, C * 0.3, pal.ink, pal.ink);
  if (o.t === 'window') return box(C * 0.8, C * 0.16, pal.window, pal.window);
  if (o.t === 'airlock') {
    const inner = vertical ? `<line x1="${n1(mx)}" y1="${n1(my - C * 0.34)}" x2="${n1(mx)}" y2="${n1(my + C * 0.34)}" stroke="${pal.bg}" stroke-width="1.2"/>` : `<line x1="${n1(mx - C * 0.34)}" y1="${n1(my)}" x2="${n1(mx + C * 0.34)}" y2="${n1(my)}" stroke="${pal.bg}" stroke-width="1.2"/>`;
    return box(C * 0.84, C * 0.38, pal.airlock) + inner;
  }
  // hatch: a square on the edge with a cross (a way to the deck above or below)
  const s = C * 0.46;
  return `<rect x="${n1(mx - s / 2)}" y="${n1(my - s / 2)}" width="${n1(s)}" height="${n1(s)}" fill="${pal.bg}" stroke="${pal.ink}" stroke-width="1.2"/><path d="M${n1(mx - s / 2)} ${n1(my - s / 2)}L${n1(mx + s / 2)} ${n1(my + s / 2)}M${n1(mx + s / 2)} ${n1(my - s / 2)}L${n1(mx - s / 2)} ${n1(my + s / 2)}" stroke="${pal.ink}" stroke-width="1"/>`;
}

/** The parts and openings of one deck, the hull under them, as SVG elements (no <svg> around them). */
export function deckLayer(d, deck, { C = 24, pal = PALETTES.light, selected = null, grid = true, preview = null, uid = 'h' } = {}) {
  const H = deckHull(d, deck);
  const path = hullPath(H.rings, C);
  let s = '';
  // a kit of solids: the whole ship seen from above, faint, under this deck's slice of it
  if (H.sections) s += `<path d="${hullPath(hull(d).rings, C)}" fill="${pal.grid}" fill-opacity=".16" fill-rule="evenodd" stroke="${pal.hullLine}" stroke-opacity=".45" stroke-width="1.2" stroke-dasharray="4 3" stroke-linejoin="round"/>`;
  s += `<path d="${path}" fill="${pal.hull}" fill-rule="evenodd" stroke="none"/>`;
  if (grid) s += `<clipPath id="${uid}-clip"><path d="${path}" clip-rule="evenodd"/></clipPath><path d="${gridPath(H.cells, C)}" fill="none" stroke="${pal.grid}" stroke-width="0.6" clip-path="url(#${uid}-clip)"/>`;
  s += `<path d="${path}" fill="none" fill-rule="evenodd" stroke="${pal.hullLine}" stroke-width="2.4" stroke-linejoin="round"/>`;
  for (const p of d.parts.filter((q) => q.deck === deck)) {
    const col = pal.kind[p.kind] || pal.kind.other, sel = selected === p.id, missing = !!p.meta?.missing;
    for (const [x, y, w, h] of p.rects) {
      s += `<rect x="${x * C + 1.5}" y="${y * C + 1.5}" width="${w * C - 3}" height="${h * C - 3}" rx="4" fill="${missing ? pal.bg : col}" stroke="${sel ? pal.select : missing ? col : pal.hullLine}" stroke-width="${sel ? 3 : missing ? 2 : 0.8}"${missing ? ' stroke-dasharray="5 3"' : ''}/>`;
    }
    const big = p.rects.slice().sort((a, b) => b[2] * b[3] - a[2] * a[3])[0];
    s += fitLabel(missing ? p.label + ' ?' : p.label, big[0] * C, big[1] * C, big[2] * C, big[3] * C, missing ? col : pal.onKind);
  }
  for (const o of (d.openings || []).filter((q) => q.s === deck)) s += openingSvg(o, C, pal);
  if (preview?.rect) {
    const [x, y, w, h] = preview.rect;
    s += `<rect x="${x * C}" y="${y * C}" width="${w * C}" height="${h * C}" rx="4" fill="${preview.bad ? pal.bad : pal.kind[preview.kind] || pal.select}" fill-opacity=".32" stroke="${preview.bad ? pal.bad : pal.ink}" stroke-width="2" stroke-dasharray="5 3"/>`;
  }
  if (preview?.edge) s += `<g opacity="${preview.bad ? 0.5 : 0.85}">${openingSvg({ ...preview.edge, t: preview.t }, C, preview.bad ? { ...pal, door: pal.bad, airlock: pal.bad, window: pal.bad, ink: pal.bad } : pal)}</g>`;
  return s;
}

/** The editor's view of one deck: an <svg> in pixels of C per square. */
export function renderPlan(d, deck, opts = {}) {
  const C = opts.C || 24, H = hull(d), pal = opts.pal || PALETTES.light;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${H.w * C} ${H.h * C}" font-family="${FONT}"><rect width="${H.w * C}" height="${H.h * C}" fill="${pal.bg}"/>${deckLayer(d, deck, { ...opts, C, pal })}</svg>`;
}

function scaleBar(d, x, y, C, pal, lang) {
  const g = d.grid || { cell: 1, unit: 'square' };
  if (g.unit === 'square') return `<text x="${x}" y="${y}" font-size="11" fill="${pal.muted}">▢ = ${esc(say(WORDS.square, lang))}</text>`;
  const target = 10 * Math.max(1, Math.round((hull(d).w * g.cell) / 60));
  const squares = Math.max(1, Math.round(target / g.cell));
  const len = squares * C;
  return `<g><path d="M${x} ${y - 4}v6h${len}v-6" fill="none" stroke="${pal.ink}" stroke-width="1.4"/><text x="${x + len + 6}" y="${y + 2}" font-size="11" fill="${pal.muted}">${esc(String(+(squares * g.cell).toFixed(1)))} ${esc(g.unit)}</text></g>`;
}

/**
 * The whole plan to keep and share: the name, every deck from the top down with its name, the
 * openings, a legend of the parts (and the sheet field each stands for), a scale and the credits.
 */
export function renderSheet(d, { lang = 'en', pal = PALETTES.light, C = 22 } = {}) {
  const H = hull(d), W = Math.max(H.w * C + 32, 520), decks = decksTopDown(d);
  const kit = KITS[d.kit.id];
  let y = 46, body = '';
  for (const dk of decks) {
    body += `<text x="16" y="${y + 14}" font-size="13" font-weight="700" fill="${pal.ink}">${esc(dk.name)}</text>`;
    body += `<g transform="translate(${n1((W - H.w * C) / 2)} ${y + 22})">${deckLayer(d, dk.id, { C, pal, uid: 'd' + (dk.id < 0 ? 'm' + -dk.id : dk.id) })}</g>`;
    y += 22 + H.h * C + 14;
  }
  const parts = d.parts.slice().sort((a, b) => b.deck - a.deck);
  const cols = W > 760 ? 3 : 2, colW = (W - 32) / cols;
  body += `<text x="16" y="${y + 12}" font-size="10" letter-spacing="1.2" fill="${pal.muted}">${esc(say(WORDS.parts, lang).toUpperCase())}</text>`;
  y += 26;
  parts.forEach((p, i) => {
    const lx = 16 + (i % cols) * colW, ly = y + Math.floor(i / cols) * 17;
    const dn = decks.length > 1 ? ` · ${esc(d.decks.find((x) => x.id === p.deck)?.name || '')}` : '';
    const max = Math.floor((colW - 22) / 6);
    const words = (p.label + (p.meta?.missing ? ` (${say(WORDS.missing, lang)})` : '')).slice(0, max);
    body += `<rect x="${n1(lx)}" y="${ly - 9}" width="11" height="11" rx="2" fill="${pal.kind[p.kind] || pal.kind.other}"/><text x="${n1(lx + 16)}" y="${ly}" font-size="11" fill="${pal.ink}">${esc(words)}<tspan fill="${pal.muted}">${dn}</tspan></text>`;
  });
  y += Math.ceil(parts.length / cols) * 17 + 10;
  const kinds = [...new Set(d.parts.map((p) => p.kind))];
  let kx = 16;
  for (const k of kinds) {
    const label = say(KIND_WORDS[k], lang);
    body += `<rect x="${kx}" y="${y - 9}" width="11" height="11" rx="2" fill="${pal.kind[k]}"/><text x="${kx + 15}" y="${y}" font-size="10.5" fill="${pal.muted}">${esc(label)}</text>`;
    kx += 26 + label.length * 6;
  }
  const ops = [...new Set((d.openings || []).map((o) => o.t))];
  for (const t of ops) {
    const label = say(OPENING_WORDS[t], lang);
    body += `<g transform="translate(${kx - 6} ${y - 15})">${openingSvg({ x: 0, y: 0, d: 'e', t }, 18, pal)}</g><text x="${kx + 15}" y="${y}" font-size="10.5" fill="${pal.muted}">${esc(label)}</text>`;
    kx += 26 + label.length * 6;
  }
  if (kinds.length || ops.length) y += 18;
  body += scaleBar(d, 16, y + 6, C, pal, lang);
  y += 22;
  body += `<text x="16" y="${y + 4}" font-size="9.5" fill="${pal.muted}">${esc(say(WORDS.drawn, lang))} · ${esc(say(kit?.label, lang))} (${esc(d.kit.licence)}) · ${esc(d.licence?.drawing || 'CC-BY-4.0')}</text>`;
  y += 16;
  const head = `<text x="16" y="28" font-size="19" font-weight="700" fill="${pal.ink}">${esc(d.name)}</text><text x="${W - 16}" y="28" font-size="11" text-anchor="end" fill="${pal.muted}">${esc(say(kit?.label, lang))}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n1(W)} ${y}" width="${n1(W)}" height="${y}" font-family="${FONT}"><rect width="100%" height="100%" fill="${pal.bg}"/>${head}${body}</svg>`;
}

/** The sheet's portrait: the main deck in a 4:3 frame, with the ship's name. */
export function renderPortrait(d, { lang = 'en', pal = PALETTES.light, width = 1200 } = {}) {
  const W = width, Hh = Math.round(width * 0.75), H = hull(d), deck = mainDeck(d), C = 24;
  const top = Math.round(Hh * 0.12), pad = Math.round(W * 0.04);
  const sc = Math.min((W - 2 * pad) / (H.w * C), (Hh - top - pad) / (H.h * C));
  const gx = (W - H.w * C * sc) / 2, gy = top + (Hh - top - pad - H.h * C * sc) / 2;
  const kit = KITS[d.kit.id];
  const name = String(d.name || '').slice(0, 60);
  const fs = Math.round(Math.min(Hh * 0.07, (W - 2 * pad) / (0.6 * Math.max(8, name.length))));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" font-family="${FONT}"><rect width="100%" height="100%" fill="${pal.bg}"/>`
    + `<text x="${pad}" y="${Math.round(top * 0.68)}" font-size="${fs}" font-weight="700" fill="${pal.ink}">${esc(name)}</text>`
    + `<text x="${W - pad}" y="${Math.round(top * 0.68)}" font-size="${Math.round(fs * 0.45)}" text-anchor="end" fill="${pal.muted}">${esc(say(kit?.label, lang))}</text>`
    + `<g transform="translate(${n1(gx)} ${n1(gy)}) scale(${sc.toFixed(4)})">${deckLayer(d, deck, { C, pal, grid: true, uid: 'pt' })}</g></svg>`;
}

/** A small picture of a kit for its button (no grid, no parts). */
export function kitThumb(kitId, pal = PALETTES.light) {
  const d = { kit: { id: kitId }, params: {}, parts: [], openings: [], decks: [{ id: 0, name: '' }] };
  const H = hull(d), C = 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${H.w * C} ${H.h * C}" aria-hidden="true" focusable="false"><path d="${hullPath(H.rings, C)}" fill="${pal.hull}" fill-rule="evenodd" stroke="${pal.hullLine}" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
}

/** Words for a picture of the plan (its alt text): the name, the decks, the parts on them. */
export function describe(d, lang = 'en') {
  const kit = KITS[d.kit.id];
  const decks = decksTopDown(d).map((dk) => {
    const ps = d.parts.filter((p) => p.deck === dk.id).map((p) => p.label);
    return `${dk.name}: ${ps.length ? ps.join(', ') : '—'}`;
  });
  return `${d.name} (${say(kit?.label, lang)}). ${decks.join('. ')}.`;
}
