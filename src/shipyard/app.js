// Starships: a 2D deck-plan editor for ships (ship-drawing/1), by Agents of the Multiverse. Plain
// ES modules, no build. Standalone (index.html: draw, open and save the JSON, export SVG and PNG,
// a draft kept in the browser) or inside a host's iframe (`?embed=1`, or embed.html): AOTM's sheet
// page, OpenBastion, any page in hosts.json, which opens it with a sheet and gets the plan back.
//
// The embedding contract (postMessage, version 1). Messages are objects with a `type`:
//   editor → host  {type: 'ship-drawing:ready', version: 1}               on load (no data in it)
//   host → editor  {type: 'ship-drawing:open', version: 1,
//                   drawing?,                  a ship-drawing/1 document to edit (else a new one)
//                   sheet: {kind, name?, data?, items?},
//                                              kind `<game>/<type>` (coriolis2e/ship, snv/ship,
//                                              sta1e/starship, sta2e/starship) picks the adapter,
//                                              `free` (or none) no sheet: parts of the user's own;
//                                              data is the fields snapshot (the sheet's own
//                                              {name, system, items}, read only); items, instead of
//                                              an adapter, the host's own [{field|place, kind, label}]
//                   lang?: 'en'|'it', theme?: 'light'|'dark', readOnly?: boolean}
//   editor → host  {type: 'ship-drawing:dirty', dirty}                   when unsaved changes start or end
//   editor → host  {type: 'ship-drawing:save', version: 1, drawing, svg, png}
//                                              drawing: ship-drawing/1; svg: the whole plan (every deck,
//                                              legend); png: the 4:3 portrait as a data:image/png URL
//   host → editor  {type: 'ship-drawing:saved'} | {type: 'ship-drawing:error', message}
//   editor → host  {type: 'ship-drawing:cancel'}                         closed without saving
// Version 1.1 adds, optionally (`ready` says {minor: 1, features: ['render3d']}; a v1 host ignores it):
//   host → editor  {type: 'ship-drawing:render3d', version: 1, id?, drawing?, model3d?,
//                   what?: ['glb', 'png', 'sprite'], detail?, width?, height?, transparent?, size?}
//                                              drawing: else the one open; model3d: its parameters
//   editor → host  {type: 'ship-drawing:rendered3d', version: 1, minor: 1, id, metres,
//                   glb?: ArrayBuffer (transferred), png?: data URL, sprite?: {png, width, height,
//                   metresPerPixel}} | {type: 'ship-drawing:rendered3d', id, error}
// Version 1.2 adds, optionally (`ready` says {minor: 2, features: ['render3d', 'load']}):
//   host → editor  {type: 'ship-drawing:load', version: 1, preset?, drawing?, name?}
//                                              preset: a starships-preset/1 ({kit, params, grid?,
//                                              model3d?}) for the open plan's hull, as "Open a preset
//                                              file" does; drawing: a ship-drawing/1 whose hull,
//                                              decks, parts and openings replace the open plan's (the
//                                              plan keeps its name, id and sheet). One change: Undo
//                                              takes it back; the plan is unsaved until the host saves
//   editor → host  {type: 'ship-drawing:loaded', version: 1, minor: 2, ok: true}
//                  | {type: 'ship-drawing:loaded', version: 1, minor: 2, error}   (read only, not open yet, not a preset)
// The editor answers only its parent window, and only from the allowed origins: its own and those
// in hosts.json next to the page (hosts.js; `?host=<origin>` narrows them to that one, which must
// be listed). Linked parts take their labels from the snapshot each time the plan opens: the
// sheet's field is the truth. The `ready` message carries no data, so it goes to any parent ('*')
// unless `?host=` named one.

import { KITS, KIT_IDS } from './kits.js';
import { ADAPTERS, itemsFor, groupLabel, adapterLabel, linkKey } from './adapters.js';
import * as G from './geometry.js';
import { PALETTES, KIND_WORDS, OPENING_WORDS, renderPlan, renderSheet, renderPortrait, kitThumb, esc } from './render.js';
import { STRINGS, ROOMS, t as tr } from './i18n.js';
import { allowedHosts, isHost } from './hosts.js';
import * as M3 from './model3d.js';

let HOSTS = null;       // the allowed origins, once hosts.json is read (null: not yet)
const early = [];       // messages that came before it was read
const FREE = 'free';    // the sheet kind of a plan with no sheet: parts of one's own
const APP = 'starships';
const VERSION = '1';
const C = 24;
const PNG_MAX = 1024 * 1024;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const EMBED = params.has('embed') && window.parent !== window;

// Samples for the standalone page: words of our own, no book's text.
const SAMPLES = {
  'coriolis2e/ship': { name: 'Kite', system: { modules: { m1: { name: 'Cargo hold', energy: '0' }, m2: { name: 'Sick bay', energy: '1' }, m3: { name: 'Workshop', energy: '1' }, m4: { name: 'Passenger cabins', energy: '0' }, m5: { name: 'Long-range sensors', energy: '2' } }, weapons: { w1: { name: 'Twin cannon' }, w2: { name: 'Torpedo tube' } } } },
  'snv/ship': { name: 'Rust Bucket', system: { systems: { engines: { rating: 2 }, hull: { rating: 1 }, comms: { rating: 1 }, weapons: { rating: 2 } }, upgrades: { u1: { name: 'Hidden compartments' }, u2: { name: 'Shuttle' }, u3: { name: 'Galley' } } } },
  'sta2e/starship': { name: 'Wayfarer', system: { systems: { engines: { value: 9 }, sensors: { value: 10 } }, shipweapons: { w1: { name: 'Beam array' }, w2: { name: 'Torpedo launcher' } }, smallcraft: 'Shuttle, Work bee' } },
};

const st = {
  lang: 'en', theme: 'light', readOnly: false,
  kind: '', sheet: null, hostItems: null, sheetName: '',
  d: null, deck: 0,
  armed: null,          // {type: 'part', item} | {type: 'opening', t} | {type: 'area', id}
  selected: null, drag: null, cursor: null, hover: null,
  zoom: 1, panel: 'hull', left: 'hull', view: 'plan', openGroups: new Set(['saucer']),
  history: [], at: -1, baseline: '', saving: false, opened: !EMBED,
  free: { label: '', kind: 'other' },   // the part of one's own being typed
};
const t = (k, p) => tr(st.lang, k, p);
const say = (w) => (w && (w[st.lang] || w.en)) || '';
const partsN = (n) => (n === 1 ? t('nPart') : t('nParts', { n }));
const pal = () => (st.theme === 'dark' ? PALETTES.dark : PALETTES.light);
const deckName = (id) => st.d.decks.find((x) => x.id === id)?.name || '';
const partOf = (id) => st.d.parts.find((p) => p.id === id) || null;

// ---------------------------------------------------------------- history (undo, redo)

function commit() {
  const s = JSON.stringify(st.d);
  if (st.history[st.at] === s) return;
  st.history = st.history.slice(0, st.at + 1);
  st.history.push(s);
  if (st.history.length > 120) st.history.shift();
  st.at = st.history.length - 1;
  dirtyTell();
  autosave();
}
function restore(i) {
  st.at = i;
  st.d = JSON.parse(st.history[i]);
  if (!st.d.decks.some((x) => x.id === st.deck)) st.deck = G.mainDeck(st.d);
  if (st.selected && !partOf(st.selected)) st.selected = null;
  draw();
  dirtyTell();
  autosave();
}
const undo = () => { if (st.at > 0 && !st.readOnly) { restore(st.at - 1); status(t('undone')); } };
const redo = () => { if (st.at < st.history.length - 1 && !st.readOnly) { restore(st.at + 1); status(t('redone')); } };
let lastDirty = false;
function dirtyTell() {
  const dirty = JSON.stringify(st.d) !== st.baseline;
  if (dirty !== lastDirty && EMBED) post({ type: 'ship-drawing:dirty', dirty });
  lastDirty = dirty;
}

// ---------------------------------------------------------------- the document

function load(raw, { fresh = false } = {}) {
  void fresh;
  let d = G.normalize(raw);
  if (st.sheetName) d.name = st.sheetName;
  const items = sheetItems();
  if (items.length) d = G.relabel(d, items).drawing;
  if (st.kind) d.sheet = { ...(d.sheet || {}), kind: st.kind };
  st.d = d;
  st.deck = G.mainDeck(d);
  st.selected = null;
  st.armed = null;
  st.history = [JSON.stringify(d)];
  st.at = 0;
  // what the host has: a drawing opened as it was, or nothing yet (a new one is a change once touched)
  st.baseline = JSON.stringify(d);
  st.fresh = fresh;
  lastDirty = false;
  showLeft(d.parts.length ? 'parts' : 'hull');
  draw();
  fit();
}

function sheetItems() {
  return itemsFor(st.kind, st.sheet, st.lang, st.hostItems);
}

function setDrawing(next, msg) {
  st.d = next;
  commit();
  draw();
  if (msg) status(msg);
}

function changeHull(mut) {
  const before = st.d.parts.length, beforeOps = (st.d.openings || []).length;
  const next = mut({ ...st.d, params: { ...st.d.params } });
  const pr = G.prune(next);
  st.d = pr.drawing;
  if (st.selected && !partOf(st.selected)) st.selected = null;
  drawPlan();
  drawSel();
  drawDeckList();
  drawPalette();
  const lost = before - st.d.parts.length;
  if (lost) status(t('pruned', { n: lost }), { undo: true, bad: true });
  else if (beforeOps > st.d.openings.length) status(t('prunedOpenings'), { undo: true });
}

// ---------------------------------------------------------------- placing, moving

function itemKey(it) { return linkKey({ field: it.field || it.place }, it.index); }
function placedOf(it) {
  if (!it.field && !it.place) return [];
  const k = itemKey(it);
  return st.d.parts.filter((p) => p.link && linkKey({ field: p.link.field || p.link.place }, p.meta?.craft) === k);
}

function arm(a) {
  if (st.readOnly) return;
  if (a?.type === 'part' && a.item.link !== false) {
    const there = placedOf(a.item)[0];
    if (there) {
      st.armed = null;
      select(there.id, true);
      status(t('already', { label: there.label }));
      return;
    }
  }
  st.armed = a;
  st.cursor = null;
  st.drag = null;
  drawTool();
  drawPalette();
  drawPlan();
  if (a && window.matchMedia('(max-width: 760px)').matches) $('stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function partFrom(item, rects, deck) {
  const id = G.nextPartId(st.d);
  const p = { id, kind: item.kind, deck, rects, label: item.label, meta: { ...(item.meta || {}) } };
  if (item.field) p.link = { sheet: st.kind, field: item.field };
  else if (item.place) p.link = { holding: item.holding || '', place: item.place };
  if (item.index !== undefined) p.meta.craft = item.index;
  if (item.empty) p.meta.missing = true;
  return p;
}

function tryPlace(rect) {
  const a = st.armed;
  if (!a) return false;
  if (a.type === 'area') {
    const p = partOf(a.id);
    if (!p) return false;
    const bad = G.check(st.d, [...p.rects, rect], p.deck, p.id);
    if (bad) { refuse(bad); return false; }
    setDrawing({ ...st.d, parts: st.d.parts.map((q) => (q.id === p.id ? { ...q, rects: [...q.rects, rect].slice(0, G.LIMITS.rects) } : q)) }, t('placedMsg', { label: p.label, deck: deckName(p.deck) }));
    st.armed = null;
    drawTool();
    drawSel();
    return true;
  }
  const bad = G.check(st.d, [rect], st.deck);
  if (bad) { refuse(bad); return false; }
  if (st.d.parts.length >= G.LIMITS.parts) return false;
  const p = partFrom(a.item, [rect], st.deck);
  st.selected = p.id;
  st.armed = null;
  if (a.key === 'free') st.free = { ...st.free, label: '' };
  setDrawing({ ...st.d, parts: [...st.d.parts, p] }, t('placedMsg', { label: p.label, deck: deckName(st.deck) }));
  drawTool();
  return true;
}

function placeForMe() {
  const a = st.armed;
  if (!a || a.type === 'opening') return;
  const kind = a.type === 'area' ? partOf(a.id)?.kind : a.item.kind;
  const [w, h] = G.DEFAULT_SIZE[kind] || [2, 2];
  const spot = G.freeSpot(st.d, a.type === 'area' ? partOf(a.id).deck : st.deck, w, h);
  if (!spot) { status(t('noRoom'), { bad: true }); return; }
  tryPlace(spot);
}

function refuse(bad) {
  if (bad.why === 'overlap') status(t('cantOverlap', { label: partOf(bad.with)?.label || '' }), { bad: true });
  else status(t('cantOutside'), { bad: true });
}

function select(id, scroll = false) {
  st.selected = id;
  const p = partOf(id);
  if (p && p.deck !== st.deck) st.deck = p.deck;
  draw();
  if (p && scroll) showPanel('sel');
}

function nudge(dx, dy) {
  const p = partOf(st.selected);
  if (!p || st.readOnly) return;
  const rects = G.moved(p.rects, dx, dy);
  const bad = G.check(st.d, rects, p.deck, p.id);
  if (bad) { refuse(bad); return; }
  setDrawing({ ...st.d, parts: st.d.parts.map((q) => (q.id === p.id ? { ...q, rects } : q)) }, t('movedMsg', { label: p.label }));
}

function grow(dw, dh) {
  const p = partOf(st.selected);
  if (!p || st.readOnly) return;
  const rects = G.resized(p.rects, dw, dh);
  if (JSON.stringify(rects) === JSON.stringify(p.rects)) return;
  const bad = G.check(st.d, rects, p.deck, p.id);
  if (bad) { refuse(bad); return; }
  setDrawing({ ...st.d, parts: st.d.parts.map((q) => (q.id === p.id ? { ...q, rects } : q)) }, `${p.label}: ${rects[0][2]}×${rects[0][3]}`);
}

function removePart(id) {
  const p = partOf(id);
  if (!p) return;
  st.selected = null;
  setDrawing({ ...st.d, parts: st.d.parts.filter((q) => q.id !== id) });
  status(t('removedMsg', { label: p.label }), { undo: true });
}

function toggleOpening(edge) {
  const op = { s: st.deck, x: edge.x, y: edge.y, d: edge.d, t: st.armed.t };
  const there = st.d.openings.find((o) => G.sameEdge(o, op));
  if (there) {
    setDrawing({ ...st.d, openings: st.d.openings.filter((o) => o !== there) });
    status(t('removedMsg', { label: say(OPENING_WORDS[there.t]) }), { undo: true });
    return;
  }
  if (!G.openingFits(st.d, op)) {
    status(t('cantOpening', { t: say(OPENING_WORDS[op.t]).toLowerCase(), why: t(op.t === 'airlock' || op.t === 'window' ? 'whySkin' : 'whyInside') }), { bad: true });
    return;
  }
  if (st.d.openings.length >= G.LIMITS.openings) return;
  setDrawing({ ...st.d, openings: [...st.d.openings, op] }, `${say(OPENING_WORDS[op.t])} · ${deckName(st.deck)}`);
}

// ---------------------------------------------------------------- pointer, touch, keys on the plan

const svg = $('plan');
const wrap = $('plan-wrap');

function svgPoint(ev) {
  const m = svg.getScreenCTM();
  if (!m) return [0, 0];
  const pt = svg.createSVGPoint();
  pt.x = ev.clientX; pt.y = ev.clientY;
  const p = pt.matrixTransform(m.inverse());
  return [p.x / C, p.y / C];
}
const cellOf = (ev) => svgPoint(ev).map(Math.floor);

svg.addEventListener('pointerdown', (ev) => {
  if (!st.d || ev.button > 0) return;
  const [fx, fy] = svgPoint(ev), x = Math.floor(fx), y = Math.floor(fy);
  if (st.readOnly) { const hit = G.partAt(st.d, st.deck, x, y); select(hit ? hit.id : null, !!hit); return; }
  if (st.armed?.type === 'opening') { toggleOpening(G.nearestEdge(fx, fy)); return; }
  svg.setPointerCapture?.(ev.pointerId);
  if (st.armed) {
    st.drag = { mode: 'new', from: [x, y], rect: [x, y, 1, 1], moved: false, touch: ev.pointerType !== 'mouse' };
    drawPlan();
    return;
  }
  const hit = G.partAt(st.d, st.deck, x, y);
  if (hit) {
    // a touch picks first, then drags; a mouse drags at once
    const already = st.selected === hit.id;
    st.selected = hit.id;
    if (ev.pointerType === 'mouse' || already) st.drag = { mode: 'move', id: hit.id, from: [x, y], orig: hit.rects.map((r) => r.slice()), moved: false };
    draw();
    return;
  }
  if (st.selected) { st.selected = null; draw(); }
});

svg.addEventListener('pointermove', (ev) => {
  if (!st.d) return;
  if (!st.drag) {
    if (st.armed?.type === 'opening' && ev.pointerType === 'mouse') {
      const [fx, fy] = svgPoint(ev);
      const e = G.nearestEdge(fx, fy);
      if (!st.hover || !G.sameEdge({ ...st.hover, s: 0 }, { ...e, s: 0 })) { st.hover = e; drawPlan(); }
    }
    return;
  }
  const [x, y] = cellOf(ev);
  if (st.drag.mode === 'new') {
    const r = G.span(st.drag.from, [x, y]);
    if (JSON.stringify(r) !== JSON.stringify(st.drag.rect)) { st.drag.rect = r; st.drag.moved = true; drawPlan(); }
    return;
  }
  const p = partOf(st.drag.id);
  const dx = x - st.drag.from[0], dy = y - st.drag.from[1];
  const rects = G.moved(st.drag.orig, dx, dy);
  if (!G.check(st.d, rects, p.deck, p.id) && JSON.stringify(rects) !== JSON.stringify(p.rects)) {
    st.d = { ...st.d, parts: st.d.parts.map((q) => (q.id === p.id ? { ...q, rects } : q)) };
    st.drag.moved = true;
    drawPlan();
  }
});

function endDrag() {
  const dr = st.drag;
  st.drag = null;
  if (!dr) return;
  if (dr.mode === 'new') {
    let rect = dr.rect;
    // a tap (no drag) gives the part its usual size around the square
    if (!dr.moved) {
      const kind = st.armed?.type === 'area' ? partOf(st.armed.id)?.kind : st.armed?.item?.kind;
      const [w, h] = G.DEFAULT_SIZE[kind] || [2, 2];
      rect = G.rectAround(st.d, dr.from[0], dr.from[1], w, h);
      if (G.check(st.d, st.armed?.type === 'area' ? [...partOf(st.armed.id).rects, rect] : [rect], st.deck, st.armed?.type === 'area' ? st.armed.id : null)) rect = [dr.from[0], dr.from[1], 1, 1];
    }
    tryPlace(rect);
    drawPlan();
    return;
  }
  if (dr.moved) { commit(); status(t('movedMsg', { label: partOf(dr.id)?.label })); draw(); }
}
svg.addEventListener('pointerup', endDrag);
svg.addEventListener('pointercancel', () => { if (st.drag?.mode === 'move') { st.d = JSON.parse(st.history[st.at]); } st.drag = null; drawPlan(); });
svg.addEventListener('pointerleave', () => { if (st.hover) { st.hover = null; drawPlan(); } });
svg.addEventListener('dblclick', (ev) => { const [x, y] = cellOf(ev); const hit = G.partAt(st.d, st.deck, x, y); if (hit) select(hit.id, true); });

wrap.addEventListener('keydown', (ev) => {
  if (!st.d || st.readOnly) return;
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
  if (st.armed && st.armed.type !== 'opening') {
    if (dir) {
      ev.preventDefault();
      const H = G.hull(st.d);
      const c = st.cursor || [Math.floor(H.w / 2), Math.floor(H.h / 2)];
      st.cursor = [Math.min(H.w - 1, Math.max(0, c[0] + dir[0])), Math.min(H.h - 1, Math.max(0, c[1] + dir[1]))];
      drawPlan();
      return;
    }
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      const kind = st.armed.type === 'area' ? partOf(st.armed.id)?.kind : st.armed.item.kind;
      const [w, h] = G.DEFAULT_SIZE[kind] || [2, 2];
      if (st.cursor) tryPlace(G.rectAround(st.d, st.cursor[0], st.cursor[1], w, h)); else placeForMe();
      drawPlan();
      return;
    }
  }
  if (dir && st.selected) { ev.preventDefault(); if (ev.shiftKey) grow(dir[0], dir[1]); else nudge(dir[0], dir[1]); return; }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && st.selected) { ev.preventDefault(); removePart(st.selected); }
});

document.addEventListener('keydown', (ev) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if ((ev.ctrlKey || ev.metaKey) && !typing && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && !typing && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
  if (ev.key === 'Escape' && !$('ask').open) {
    if (st.armed) { arm(null); status(''); }
    else if (st.selected) { st.selected = null; draw(); }
  }
});

// ---------------------------------------------------------------- drawing the page

function draw() {
  if (!st.d) return;
  drawHeader();
  drawKits();
  drawSliders();
  drawPalette();
  drawDecks();
  drawTool();
  drawPlan();
  drawSel();
  drawDeckList();
  drawLegend();
}

function drawHeader() {
  const name = $('ship-name');
  if (document.activeElement !== name) name.value = st.d.name;
  const fromSheet = EMBED && !!st.sheetName;
  name.readOnly = fromSheet || st.readOnly;
  name.title = fromSheet ? t('nameFromSheet') : '';
  $('undo').disabled = st.at <= 0 || st.readOnly;
  $('redo').disabled = st.at >= st.history.length - 1 || st.readOnly;
  const steps = $('steps').children;
  const placed = st.d.parts.length > 0;
  steps[0].className = placed || st.left === 'parts' ? 'done' : 'on';
  steps[1].className = placed ? 'done' : st.left === 'parts' ? 'on' : '';
  steps[2].className = placed ? 'on' : '';
  for (const li of steps) li.querySelector('.step')?.setAttribute('aria-current', li.className === 'on' ? 'step' : 'false');
}

function drawKits() {
  const box = $('kits');
  if (box.dataset.for !== st.lang + st.theme) {
    box.innerHTML = KIT_IDS.map((id) => `<button type="button" class="kit" role="radio" data-kit="${id}">${kitThumb(id, pal())}<span>${esc(say(KITS[id].label))}</span></button>`).join('') + '<p class="kit-about" id="kit-about"></p>';
    box.dataset.for = st.lang + st.theme;
    for (const b of box.querySelectorAll('[data-kit]')) b.onclick = () => chooseKit(b.dataset.kit);
    box.onkeydown = (ev) => {
      const ids = KIT_IDS, i = ids.indexOf(st.d.kit.id);
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
      if (!step) return;
      ev.preventDefault();
      const next = ids[(i + step + ids.length) % ids.length];
      chooseKit(next);
      box.querySelector(`[data-kit="${next}"]`)?.focus();
    };
  }
  for (const b of box.querySelectorAll('[data-kit]')) {
    const on = b.dataset.kit === st.d.kit.id;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
    b.disabled = st.readOnly;
  }
  $('kit-about').textContent = say(KITS[st.d.kit.id].about);
}

function chooseKit(id) {
  if (st.readOnly || id === st.d.kit.id || !KITS[id]) return;
  const kit = KITS[id];
  changeHull((d) => ({ ...d, kit: { id, version: kit.version, licence: kit.licence }, params: G.freshParams(id, kit.presets ? kit.presets[0].params : {}), licence: { ...d.licence, kit: kit.licence } }));
  decksForSolids();
  commit();
  drawKits();
  drawSliders();
  draw();
  fit();
}

/** A kit of solids on a plan of one empty deck: the decks its hull has room for. */
function decksForSolids() {
  if (!KITS[st.d.kit.id]?.sections || st.d.decks.length > 1 || st.d.parts.length) return;
  const ids = G.suggestDecks(st.d) || [];
  if (!ids.length) return;
  st.d = { ...st.d, decks: ids.map((x, i) => ({ id: x, name: x === 0 && st.d.decks[0]?.id === 0 ? st.d.decks[0].name : t('deckNumbered', { n: i + 1 }) })) };
  st.deck = ids.includes(0) ? 0 : ids[0];
  status(t('decksMade', { n: ids.length }));
}

function drawSliders() {
  const box = $('sliders');
  const kit = KITS[st.d.kit.id];
  if (box.dataset.for !== st.d.kit.id + st.lang + st.readOnly) {
    const control = (p) => {
      if (p.type === 'choice') return `<label class="field param"><span>${esc(say(p.label))}</span><select data-p="${p.key}">${p.options.map((o) => `<option value="${esc(o.v)}">${esc(say(o.label))}</option>`).join('')}</select></label>`;
      if (p.type === 'bool') return `<label class="check param"><input type="checkbox" data-p="${p.key}"> <span>${esc(say(p.label))}</span></label>`;
      return `<label class="slider"><span>${esc(say(p.label))}</span><output id="o-${p.key}"></output><input type="range" data-p="${p.key}" min="${p.min}" max="${p.max}" step="${p.step}"></label>`;
    };
    let html = '';
    if (kit.presets) {
      html += `<div class="presets"><label class="field"><span>${esc(t('presetPick'))}</span><select id="preset-pick"></select></label>`
        + `<div class="row"><button type="button" class="btn small" id="preset-save">${esc(t('presetSave'))}</button><button type="button" class="btn small" id="preset-open">${esc(t('presetOpen'))}</button><input type="file" id="preset-file" accept=".json,application/json" hidden></div>`
        + `<p class="hint">${esc(t('presetLede'))}</p></div>`;
    }
    if (kit.groups) {
      for (const g of kit.groups) {
        const ps = kit.params.filter((p) => p.group === g.id && !p.hidden);
        html += `<details class="pgroup" data-group="${g.id}"${st.openGroups.has(g.id) ? ' open' : ''}><summary>${esc(say(g.label))}</summary>${ps.map(control).join('')}</details>`;
      }
    } else html += kit.params.filter((p) => !p.hidden).map(control).join('');
    if (kit.sections) html += `<div class="decks-hint"><p class="hint">${esc(t('sectionsLede'))}</p><button type="button" class="btn small" id="make-decks">${esc(t('makeDecks'))}</button></div>`;
    box.innerHTML = html;
    box.dataset.for = st.d.kit.id + st.lang + st.readOnly;
    for (const det of box.querySelectorAll('details.pgroup')) det.ontoggle = () => { if (det.open) st.openGroups.add(det.dataset.group); else st.openGroups.delete(det.dataset.group); };
    const setParam = (key, v) => changeHull((d) => { d.params[key] = v; d.params = G.paramsFor(d.kit.id, d.params); return d; });
    for (const inp of box.querySelectorAll('[data-p]')) {
      const def = kit.params.find((p) => p.key === inp.dataset.p);
      if (def.type === 'choice' || def.type === 'bool') {
        inp.onchange = () => { setParam(def.key, def.type === 'bool' ? inp.checked : inp.value); commit(); fit(); drawHeader(); drawSliders(); };
        continue;
      }
      inp.oninput = () => { setParam(def.key, Number(inp.value)); showValue(inp); };
      inp.onchange = () => { commit(); fit(); drawHeader(); };
    }
    if (kit.presets) wirePresets(kit);
    if ($('make-decks')) $('make-decks').onclick = makeDecks;
  }
  for (const inp of box.querySelectorAll('[data-p]')) {
    const def = kit.params.find((p) => p.key === inp.dataset.p);
    if (def.type === 'bool') inp.checked = !!st.d.params[def.key];
    else if (document.activeElement !== inp) inp.value = st.d.params[def.key];
    inp.disabled = st.readOnly;
    if (!def.type) showValue(inp);
  }
  if ($('preset-pick')) presetOptions(kit);
  $('cell').value = st.d.grid.cell;
  $('unit').value = st.d.grid.unit;
  $('cell').disabled = $('unit').disabled = st.readOnly;
}

function showValue(inp) {
  const p = KITS[st.d.kit.id].params.find((x) => x.key === inp.dataset.p);
  const v = st.d.params[p.key];
  const fmt = p.fmt || (['length', 'beam', 'diameter', 'ring', 'hub'].includes(p.key) ? 'sq' : p.step < 1 ? 'pct' : 'n');
  const sq = (n) => (st.d.grid.unit !== 'square' ? t('sliderSq', { v: n, m: +(n * st.d.grid.cell).toFixed(1), u: st.d.grid.unit }) : t('squares', { n }));
  $('o-' + p.key).textContent = fmt === 'pct' ? Math.round(v * 100) + '%' : fmt === 'deg' ? v + '°' : fmt === 'sq' ? sq(v) : String(v);
  inp.setAttribute('aria-valuetext', $('o-' + p.key).textContent);
}

// ---------------------------------------------------------------- presets (kits that have them)

const PRESETS = 'starships:presets';
const PRESET_FORMAT = 'starships-preset/1';
function myPresets(kitId) {
  try { return (JSON.parse(localStorage.getItem(PRESETS) || '[]') || []).filter((x) => x && x.kit === kitId && typeof x.name === 'string' && x.params && typeof x.params === 'object').slice(0, 50); } catch { return []; }
}
function keepPreset(pr) {
  try {
    const all = (JSON.parse(localStorage.getItem(PRESETS) || '[]') || []).filter((x) => !(x.kit === pr.kit && x.name === pr.name));
    all.unshift(pr);
    localStorage.setItem(PRESETS, JSON.stringify(all.slice(0, 50)));
  } catch { /* private window: the file is still saved */ }
}
function presetOptions(kit) {
  const sel = $('preset-pick');
  const mine = myPresets(st.d.kit.id);
  const key = JSON.stringify(st.d.params);
  const match = kit.presets.find((p) => JSON.stringify(G.freshParams(st.d.kit.id, p.params)) === key);
  const mineMatch = mine.find((p) => JSON.stringify(G.presetParams({ ...p, kit: st.d.kit.id })) === key);
  sel.innerHTML = `<option value="">${esc(t('presetNone'))}</option><optgroup label="${esc(t('presetOurs'))}">${kit.presets.map((p) => `<option value="k:${esc(p.id)}">${esc(say(p.label))}</option>`).join('')}</optgroup>`
    + (mine.length ? `<optgroup label="${esc(t('presetMine'))}">${mine.map((p, i) => `<option value="m:${i}">${esc(p.name)}</option>`).join('')}</optgroup>` : '');
  sel.value = match ? 'k:' + match.id : mineMatch ? 'm:' + mine.indexOf(mineMatch) : '';
  sel.disabled = st.readOnly;
  $('preset-save').disabled = st.readOnly;
  $('preset-open').disabled = st.readOnly;
}
function applyParams(params, msg) {
  changeHull((d) => ({ ...d, params: G.freshParams(d.kit.id, params) }));
  commit();
  drawSliders();
  fit();
  if (msg) status(msg);
}

/** A preset file's own: a known kit, its parameters as an object (else null). The rest is optional. */
function presetOf(pr) {
  if (!pr || typeof pr !== 'object' || pr.format !== PRESET_FORMAT || !KITS[pr.kit] || !pr.params || typeof pr.params !== 'object') return null;
  return pr;
}

/**
 * A preset on the open plan, as one change: its kit (switching if it differs) and parameters, and
 * its grid (the ship's real size) and 3D colours when it has them. Parts that no longer fit are
 * taken off (Undo brings them back).
 */
function applyPreset(pr, name) {
  const kit = KITS[pr.kit];
  changeHull((d) => G.normalize({
    ...d,
    kit: { id: pr.kit, version: kit.version, licence: kit.licence },
    params: G.presetParams(pr),
    licence: { ...d.licence, kit: kit.licence },
    ...(pr.grid && typeof pr.grid === 'object' ? { grid: pr.grid } : {}),
    ...(pr.model3d && typeof pr.model3d === 'object' ? { model3d: pr.model3d } : {}),
  }));
  decksForSolids();
  if (!st.d.decks.some((x) => x.id === st.deck)) st.deck = G.mainDeck(st.d);
  commit();
  draw();
  fit();
  status(t('presetApplied', { name }));
}

/** A whole drawing's hull, decks, parts and openings on the open plan (its name, id and sheet stay), as one change. */
function applyDrawing(raw, name) {
  const inc = G.normalize(raw);
  const next = { ...st.d, kit: inc.kit, params: inc.params, grid: inc.grid, decks: inc.decks, parts: inc.parts, openings: inc.openings, licence: { ...st.d.licence, kit: inc.licence.kit } };
  if (inc.model3d) next.model3d = inc.model3d; else delete next.model3d;
  const items = sheetItems();
  st.d = items.length ? G.relabel(next, items).drawing : next;
  st.deck = G.mainDeck(st.d);
  st.selected = null;
  st.armed = null;
  commit();
  draw();
  fit();
  status(t('drawingLoaded', { name }));
}

/** The host's `ship-drawing:load`: null when done, else why not. */
function loadFromHost(m) {
  const name = String(m.name || m.preset?.name || m.drawing?.name || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 80) || t('newShip');
  try {
    if (m.preset) {
      const pr = presetOf(m.preset);
      if (!pr) return 'not a preset';
      applyPreset(pr, name);
      return null;
    }
    if (m.drawing) { applyDrawing(m.drawing, name); return null; }
  } catch { return 'not a drawing'; }
  return 'nothing to load';
}
function wirePresets(kit) {
  $('preset-pick').onchange = (e) => {
    const v = e.target.value;
    if (v.startsWith('k:')) { const p = kit.presets.find((x) => x.id === v.slice(2)); if (p) applyParams(p.params, t('presetApplied', { name: say(p.label) })); }
    else if (v.startsWith('m:')) { const p = myPresets(st.d.kit.id)[+v.slice(2)]; if (p) applyPreset({ ...p, format: PRESET_FORMAT, kit: st.d.kit.id }, p.name); }
  };
  $('preset-save').onclick = () => {
    const name = (st.d.name || t('newShip')).slice(0, 80);
    const pr = { format: PRESET_FORMAT, kit: st.d.kit.id, name, params: { ...st.d.params }, licence: st.d.licence?.drawing || 'CC-BY-4.0' };
    keepPreset(pr);
    download(`${fileName()}.starships-preset.json`, JSON.stringify(pr, null, 2), 'application/json');
    presetOptions(kit);
    status(t('presetSaved', { name }));
  };
  $('preset-open').onclick = () => $('preset-file').click();
  $('preset-file').onchange = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    let pr;
    try { pr = presetOf(JSON.parse(await f.text())); } catch { pr = null; }
    if (!pr) { status(t('presetBad'), { bad: true }); return; }
    const name = String(pr.name || f.name).replace(/[\u0000-\u001f]/g, ' ').slice(0, 80);
    keepPreset({ format: PRESET_FORMAT, kit: pr.kit, name, params: G.presetParams(pr), ...(pr.grid ? { grid: pr.grid } : {}), ...(pr.model3d ? { model3d: pr.model3d } : {}) });
    applyPreset(pr, name);
  };
}

/** A kit of solids: one deck for each height the hull has room at (the decks already drawn keep their names). */
function makeDecks() {
  if (st.readOnly) return;
  const ids = G.suggestDecks(st.d);
  if (!ids?.length) return;
  const keepIds = new Set(st.d.decks.map((x) => x.id));
  const all = [...new Set([...ids, ...st.d.decks.filter((x) => G.deckCount(st.d, x.id)).map((x) => x.id)])].sort((a, b) => b - a).slice(0, G.LIMITS.decks);
  // a new deck takes its place's number, or the next one no kept deck already has
  const used = new Set(st.d.decks.filter((x) => all.includes(x.id)).map((x) => x.name));
  const fresh = (i) => { let n = i + 1, name = t('deckNumbered', { n }); while (used.has(name)) name = t('deckNumbered', { n: ++n }); used.add(name); return name; };
  const decks = all.map((id, i) => st.d.decks.find((x) => x.id === id) || { id, name: fresh(i) });
  const added = decks.filter((x) => !keepIds.has(x.id)).length;
  if (!decks.some((x) => x.id === st.deck)) st.deck = decks.find((x) => x.id === 0)?.id ?? decks[0].id;
  setDrawing({ ...st.d, decks }, t('decksMade', { n: added }));
}

function swatch(kind) { return `<span class="sw" style="background:${pal().kind[kind] || pal().kind.other}" aria-hidden="true"></span>`; }

function drawPalette() {
  const items = sheetItems();
  const out = [];
  const armedKey = st.armed?.type === 'part' ? st.armed.key : st.armed?.type === 'opening' ? 'op:' + st.armed.t : '';
  const pickBtn = (key, kind, label, sub, extra = '', cls = '') => `<button type="button" class="pick ${cls}" data-key="${esc(key)}" aria-pressed="${armedKey === key}"${st.readOnly ? ' disabled' : ''}>${swatch(kind)}<span class="nm"><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${extra}</button>`;
  if (st.kind || st.hostItems) {
    out.push(`<div class="group"><h3>${esc(t('fromSheet'))}${st.kind ? ' · ' + esc(adapterLabel(st.kind, st.lang)) : ''}</h3>`);
    if (!items.length) out.push(`<p class="muted">${esc(t('fromSheetNone'))}</p>`);
    const groups = [...new Set(items.map((i) => i.group))];
    for (const g of groups) {
      out.push(`<h4>${esc(groupLabel(g, st.lang))}</h4>`);
      const named = items.filter((i) => i.group === g && (!i.empty || placedOf(i).length));
      const empties = items.filter((i) => i.group === g && i.empty && !placedOf(i).length);
      for (const it of [...named, ...empties]) {
        if (it === empties[0]) out.push(`<details class="empties"><summary>${esc(t('emptySlots', { n: empties.length }))}</summary>`);
        const k = 's:' + itemKey(it);
        const there = placedOf(it)[0];
        const sub = there ? `✓ ${t('placed')}${st.d.decks.length > 1 ? ' ' + t('onDeck', { deck: deckName(there.deck) }) : ''}` : it.empty ? t('emptySlot') : '';
        out.push(pickBtn(k, it.kind, it.label, sub, '', (it.empty ? 'empty' : '') + (there ? ' done' : '')));
      }
      if (empties.length) out.push('</details>');
    }
    out.push('</div>');
  }
  const kindOpts = G.KINDS.map((k) => `<option value="${k}"${k === st.free.kind ? ' selected' : ''}>${esc(say(KIND_WORDS[k]))}</option>`).join('');
  const freeGroup = `<div class="group own"><h3>${esc(t('freeParts'))}</h3><p class="muted">${esc(t('freeLede'))}</p>`
    + `<form class="own-form" id="free-form"><input type="text" id="free-label" maxlength="80" autocomplete="off" value="${esc(st.free.label)}" placeholder="${esc(t('labelPh'))}" aria-label="${esc(t('freeLabel'))}"${st.readOnly ? ' disabled' : ''}>`
    + `<select id="free-kind" aria-label="${esc(t('kind'))}"${st.readOnly ? ' disabled' : ''}>${kindOpts}</select>`
    + `<button type="submit" class="btn small primary" id="free-place" aria-pressed="${armedKey === 'free'}"${st.readOnly ? ' disabled' : ''}>${esc(t('freePlace'))}</button></form></div>`;
  // with no sheet, one's own parts come first; with a sheet, after the sheet's
  if (st.kind || st.hostItems) out.push(freeGroup); else out.unshift(freeGroup);
  out.push(`<div class="group"><h3>${esc(t('rooms'))}</h3>`);
  ROOMS.forEach(([kind, w], i) => out.push(pickBtn('r:' + i, kind, say(w), '')));
  out.push('</div>');
  out.push(`<div class="group"><h3>${esc(t('openings'))}</h3><p class="muted">${esc(t('openingsLede'))}</p>`);
  for (const o of ['door', 'hatch', 'airlock', 'window', 'gate']) {
    const icon = `<svg class="op" viewBox="0 0 22 16" aria-hidden="true">${openingIcon(o)}</svg>`;
    out.push(`<button type="button" class="pick" data-key="op:${o}" aria-pressed="${armedKey === 'op:' + o}"${st.readOnly ? ' disabled' : ''}>${icon}<span class="nm"><b>${esc(say(OPENING_WORDS[o]))}</b></span></button>`);
  }
  out.push('</div>');
  const box = $('palette');
  const keep = document.activeElement?.closest?.('#palette') ? document.activeElement.dataset.key : null;
  const keepFree = document.activeElement?.closest?.('#free-form') ? document.activeElement.id : null;
  box.innerHTML = out.join('');
  if (keep) box.querySelector(`[data-key="${CSS.escape(keep)}"]`)?.focus();
  if (keepFree) $(keepFree)?.focus();
  $('free-label').oninput = (e) => { st.free = { ...st.free, label: e.target.value.slice(0, 80) }; };
  $('free-kind').onchange = (e) => { st.free = { ...st.free, kind: G.KINDS.includes(e.target.value) ? e.target.value : 'other' }; };
  $('free-form').onsubmit = (e) => {
    e.preventDefault();
    if (st.readOnly) return;
    const kind = st.free.kind;
    const label = st.free.label.trim().slice(0, 80) || say(KIND_WORDS[kind]);
    arm({ type: 'part', key: 'free', item: { kind, label, meta: {}, link: false } });
    status(t('placingHow'));
  };
  for (const b of box.querySelectorAll('[data-key]')) {
    b.onclick = () => {
      const key = b.dataset.key;
      if (armedKey === key) { arm(null); status(''); return; }
      if (key.startsWith('op:')) { arm({ type: 'opening', t: key.slice(3), key }); status(t('openingHow')); return; }
      if (key.startsWith('r:')) {
        const [kind, w] = ROOMS[+key.slice(2)];
        arm({ type: 'part', key, item: { kind, label: say(w), meta: {}, link: false } });
      } else {
        const it = items.find((i) => 's:' + itemKey(i) === key);
        if (it) arm({ type: 'part', key, item: it });
      }
      if (st.armed) status(t('placingHow'));
    };
  }
}

function openingIcon(o) {
  const p = pal();
  if (o === 'door') return `<rect x="3" y="5" width="16" height="6" rx="1.5" fill="${p.door}" stroke="${p.ink}"/>`;
  if (o === 'gate') return `<rect x="1" y="4" width="20" height="8" rx="1.5" fill="${p.ink}"/>`;
  if (o === 'window') return `<rect x="3" y="6" width="16" height="4" fill="${p.window}"/>`;
  if (o === 'airlock') return `<rect x="2" y="3" width="18" height="10" rx="1.5" fill="${p.airlock}" stroke="${p.ink}"/><path d="M5 8h12" stroke="${p.bg}" stroke-width="1.4"/>`;
  return `<rect x="6" y="3" width="10" height="10" fill="${p.bg}" stroke="${p.ink}" stroke-width="1.3"/><path d="M6 3l10 10M16 3 6 13" stroke="${p.ink}"/>`;
}

function drawDecks() {
  const tabs = $('deck-tabs');
  tabs.setAttribute('aria-label', t('deckTabs'));
  tabs.innerHTML = G.decksTopDown(st.d).map((dk) => `<button type="button" role="tab" class="tab" data-deck="${dk.id}" aria-selected="${dk.id === st.deck}" tabindex="${dk.id === st.deck ? 0 : -1}">${esc(dk.name)}<span class="ct">${esc(partsN(G.deckCount(st.d, dk.id)))}</span></button>`).join('');
  for (const b of tabs.querySelectorAll('[data-deck]')) b.onclick = () => { st.deck = +b.dataset.deck; st.selected = null; draw(); };
  tabs.onkeydown = (ev) => {
    const order = G.decksTopDown(st.d).map((x) => x.id), i = order.indexOf(st.deck);
    const step = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
    if (!step) return;
    st.deck = order[(i + step + order.length) % order.length];
    st.selected = null;
    draw();
    tabs.querySelector(`[data-deck="${st.deck}"]`)?.focus();
  };
  // the decks' card: rename, reorder, add, remove
  const box = $('decks');
  const order = G.decksTopDown(st.d);
  const ro = st.readOnly ? ' disabled' : '';
  box.innerHTML = `<ul class="list decks">${order.map((dk, i) => `<li data-deck="${dk.id}"><input type="text" maxlength="60" value="${esc(dk.name)}" aria-label="${esc(t('deckName'))}"${ro}><span class="ct">${esc(partsN(G.deckCount(st.d, dk.id)))}</span>`
    + `<button type="button" class="icon-btn small" data-up aria-label="${esc(t('deckUp', { deck: dk.name }))}"${i === 0 || st.readOnly ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2"/></svg></button>`
    + `<button type="button" class="icon-btn small" data-down aria-label="${esc(t('deckDown', { deck: dk.name }))}"${i === order.length - 1 || st.readOnly ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2"/></svg></button>`
    + `<button type="button" class="icon-btn small" data-del aria-label="${esc(t('deckRemove', { deck: dk.name }))}"${order.length < 2 || st.readOnly ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2"/></svg></button></li>`).join('')}</ul>`
    + `<div class="row"><button type="button" class="btn small" id="add-above"${ro || (st.d.decks.length >= G.LIMITS.decks ? ' disabled' : '')}>${esc(t('addAbove'))}</button><button type="button" class="btn small" id="add-below"${ro || (st.d.decks.length >= G.LIMITS.decks ? ' disabled' : '')}>${esc(t('addBelow'))}</button></div>`;
  for (const li of box.querySelectorAll('li[data-deck]')) {
    const id = +li.dataset.deck;
    li.querySelector('input').onchange = (e) => { const name = e.target.value.trim().slice(0, 60) || t('deckNew', { n: id }); setDrawing({ ...st.d, decks: st.d.decks.map((x) => (x.id === id ? { ...x, name } : x)) }); };
    li.querySelector('[data-up]').onclick = () => moveDeck(id, 1);
    li.querySelector('[data-down]').onclick = () => moveDeck(id, -1);
    li.querySelector('[data-del]').onclick = async () => {
      const n = G.deckCount(st.d, id);
      if (n && !(await ask(t('deckRemoveAsk', { deck: deckName(id), n }), t('deckRemoveYes')))) return;
      const decks = st.d.decks.filter((x) => x.id !== id);
      if (!decks.length) { status(t('deckLast'), { bad: true }); return; }
      const gone = deckName(id);
      if (st.deck === id) st.deck = decks[0].id;
      setDrawing({ ...st.d, decks, parts: st.d.parts.filter((p) => p.deck !== id), openings: st.d.openings.filter((o) => o.s !== id) });
      status(t('removedMsg', { label: gone }), { undo: true });
    };
  }
  const add = (above) => {
    const ids = st.d.decks.map((x) => x.id);
    const id = above ? Math.max(...ids) + 1 : Math.min(...ids) - 1;
    const name = above ? (ids.length === 1 ? t('deckUpper') : t('deckNew', { n: id })) : (ids.length === 1 ? t('deckLower') : t('deckNew', { n: id }));
    st.deck = id;
    st.selected = null;
    setDrawing({ ...st.d, decks: [...st.d.decks, { id, name }] });
  };
  if ($('add-above')) $('add-above').onclick = () => add(true);
  if ($('add-below')) $('add-below').onclick = () => add(false);
}

function moveDeck(id, dir) {
  const order = G.decksTopDown(st.d), i = order.findIndex((x) => x.id === id), other = order[i - dir]?.id;
  if (other === undefined) return;
  const d = G.swapDeck(st.d, id, dir);
  if (st.deck === id) st.deck = other; else if (st.deck === other) st.deck = id;
  setDrawing(d);
}

function drawTool() {
  const box = $('tool');
  const a = st.armed;
  wrap.classList.toggle('arming', !!a);
  wrap.classList.toggle('grab', !!a || !!st.selected);
  const p = !a && partOf(st.selected);
  if (p && !st.readOnly) {
    // the picked part, near the plan (on a phone its card is further down)
    box.hidden = false;
    box.innerHTML = `${swatch(p.kind)}<b>${esc(p.label)}</b><span class="grow">${esc(t('pickedHow'))}</span><button type="button" class="btn small" id="tool-more">${esc(t('details'))}</button><button type="button" class="btn small" id="tool-off">${esc(t('remove'))}</button>`;
    $('tool-more').onclick = () => { showPanel('sel'); $('sel-card').querySelector('button, input, select')?.focus({ preventScroll: true }); };
    $('tool-off').onclick = () => removePart(p.id);
    return;
  }
  if (!a) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  if (a.type === 'opening') {
    box.innerHTML = `<svg class="op" viewBox="0 0 22 16" width="22" height="16" aria-hidden="true">${openingIcon(a.t)}</svg><b>${esc(t('placing', { label: say(OPENING_WORDS[a.t]).toLowerCase() }))}</b><span class="grow">${esc(t('openingHow'))}</span><button type="button" class="btn small" id="tool-stop">${esc(t('stopPlacing'))}</button>`;
  } else {
    const label = a.type === 'area' ? partOf(a.id)?.label : a.item.label;
    const kind = a.type === 'area' ? partOf(a.id)?.kind : a.item.kind;
    box.innerHTML = `${swatch(kind)}<b>${esc(a.type === 'area' ? t('addingArea', { label }) : t('placing', { label }))}</b><span class="grow">${esc(t('placingHow'))} ${esc(t('placingKeys'))}</span><button type="button" class="btn small primary" id="tool-auto">${esc(t('placeForMe'))}</button><button type="button" class="btn small" id="tool-stop">${esc(t('stopPlacing'))}</button>`;
    $('tool-auto').onclick = placeForMe;
  }
  $('tool-stop').onclick = () => { arm(null); status(''); };
}

function drawPlan() {
  if (!st.d) return;
  const H = G.hull(st.d);
  svg.setAttribute('viewBox', `0 0 ${H.w * C} ${H.h * C}`);
  let preview = null;
  if (st.drag?.mode === 'new') {
    const a = st.armed;
    const rects = a?.type === 'area' ? [...partOf(a.id).rects, st.drag.rect] : [st.drag.rect];
    preview = { rect: st.drag.rect, kind: a?.type === 'area' ? partOf(a.id)?.kind : a?.item?.kind, bad: !!G.check(st.d, rects, st.deck, a?.type === 'area' ? a.id : null) };
  } else if (st.armed && st.armed.type !== 'opening' && st.cursor) {
    const kind = st.armed.type === 'area' ? partOf(st.armed.id)?.kind : st.armed.item.kind;
    const [w, h] = G.DEFAULT_SIZE[kind] || [2, 2];
    const rect = G.rectAround(st.d, st.cursor[0], st.cursor[1], w, h);
    preview = { rect, kind, bad: !!G.check(st.d, [rect], st.deck) };
  } else if (st.armed?.type === 'opening' && st.hover) {
    const op = { ...st.hover, s: st.deck, t: st.armed.t };
    preview = { edge: st.hover, t: st.armed.t, bad: !G.openingFits(st.d, op) };
  }
  const full = renderPlan(st.d, st.deck, { C, pal: pal(), selected: st.selected, preview, uid: 'ed' });
  svg.innerHTML = full.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  svg.style.width = `${Math.round(st.zoom * 100)}%`;
  svg.style.minWidth = `${Math.round(st.zoom * 100)}%`;
  wrap.setAttribute('aria-label', t('planLabel', { deck: deckName(st.deck), n: G.deckCount(st.d, st.deck) }));
  const empty = $('empty-plan');
  empty.hidden = st.readOnly || !!st.armed || G.deckCount(st.d, st.deck) > 0;
  const noFloor = G.deckHull(st.d, st.deck).cells.size === 0;
  if (noFloor) empty.hidden = st.readOnly;
  empty.dataset.left = noFloor ? 'hull' : 'parts';
  if (!empty.hidden) empty.textContent = t(noFloor ? 'noFloor' : st.d.parts.length ? 'emptyDeck' : 'emptyPlan');
  if (st.view === '3d') schedule3d();
  drawLegend();
  $('bow').textContent = st.d.kit.id === 'generic/ring' ? '' : (st.lang === 'it' ? 'prua →' : 'bow →');
}

function drawSel() {
  const box = $('sel');
  const p = partOf(st.selected);
  if (!p) { box.innerHTML = `<p class="muted">${esc(t('nothingSelected'))}</p><p class="hint">${esc(t('tips'))}</p>`; return; }
  const ro = st.readOnly ? ' disabled' : '';
  const cells = G.area(p);
  void cells;
  const sq = areaText(p);
  const linked = p.link?.field || p.link?.place;
  const [r0] = p.rects;
  const kindSel = `<select id="sel-kind"${ro}>${G.KINDS.map((k) => `<option value="${k}"${k === p.kind ? ' selected' : ''}>${esc(say(KIND_WORDS[k]))}</option>`).join('')}</select>`;
  const arrow = (dir, path, label) => `<button type="button" class="icon-btn" data-move="${dir}" aria-label="${esc(label)}"${ro}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  box.innerHTML = `<div class="sel">
    <p class="title">${swatch(p.kind)}<span>${esc(p.label)}</span></p>
    <p class="sub">${esc(say(KIND_WORDS[p.kind]))} · ${esc(deckName(p.deck))} · ${esc(sq)}</p>
    ${p.meta?.missing && linked ? `<p class="warn">${esc(t('missing'))}</p><div class="row"><button type="button" class="btn small" id="sel-unlink"${ro}>${esc(t('unlink'))}</button></div>` : ''}
    ${linked ? `<p class="sub">${t('linkedTo', { field: `<code>${esc(linked)}</code>` })}. ${esc(t('linkedHow'))}</p>` : `<p class="sub">${esc(t('notLinked'))}</p>
      <label class="field">${esc(t('label'))}<input type="text" id="sel-label" maxlength="80" value="${esc(p.label)}" placeholder="${esc(t('labelPh'))}"${ro}></label>
      <label class="field">${esc(t('kind'))}${kindSel}</label>`}
    <div class="ctl">
      <div><span>${esc(t('move'))}</span><div class="pad">
        <span></span>${arrow('u', 'M12 18V6M6 12l6-6 6 6', t('moveU'))}<span></span>
        ${arrow('l', 'M18 12H6M12 6l-6 6 6 6', t('moveL'))}${arrow('d', 'M12 6v12M6 12l6 6 6-6', t('moveD'))}${arrow('r', 'M6 12h12M12 6l6 6-6 6', t('moveR'))}
      </div></div>
      <div><span>${esc(t('size'))}</span><div class="sizes">
        <span>${esc(t('width'))}</span><button type="button" class="icon-btn small" data-grow="-1,0" aria-label="${esc(t('narrower'))}"${ro}>−</button><output>${r0[2]}</output><button type="button" class="icon-btn small" data-grow="1,0" aria-label="${esc(t('wider'))}"${ro}>+</button>
        <span>${esc(t('height'))}</span><button type="button" class="icon-btn small" data-grow="0,-1" aria-label="${esc(t('shallower'))}"${ro}>−</button><output>${r0[3]}</output><button type="button" class="icon-btn small" data-grow="0,1" aria-label="${esc(t('deeper'))}"${ro}>+</button>
      </div></div>
    </div>
    ${st.d.decks.length > 1 ? `<label class="field">${esc(t('toDeck'))}<select id="sel-deck"${ro}>${G.decksTopDown(st.d).map((dk) => `<option value="${dk.id}"${dk.id === p.deck ? ' selected' : ''}>${esc(dk.name)}</option>`).join('')}</select></label>` : ''}
    <div class="row"><button type="button" class="btn small" id="sel-area"${ro || (p.rects.length >= G.LIMITS.rects ? ' disabled' : '')}>${esc(t('addArea'))}</button></div>
    <div class="row"><button type="button" class="btn small danger" id="sel-remove"${ro}>${esc(t('remove'))}</button></div>
  </div>`;
  for (const b of box.querySelectorAll('[data-move]')) b.onclick = () => nudge(...{ u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] }[b.dataset.move]);
  for (const b of box.querySelectorAll('[data-grow]')) b.onclick = () => grow(...b.dataset.grow.split(',').map(Number));
  $('sel-remove').onclick = () => removePart(p.id);
  $('sel-area').onclick = () => arm({ type: 'area', id: p.id, key: 'area' });
  if ($('sel-label')) $('sel-label').onchange = (e) => setDrawing({ ...st.d, parts: st.d.parts.map((q) => (q.id === p.id ? { ...q, label: e.target.value.trim().slice(0, 80) || q.label } : q)) });
  if ($('sel-kind')) $('sel-kind').onchange = (e) => setDrawing({ ...st.d, parts: st.d.parts.map((q) => (q.id === p.id ? { ...q, kind: e.target.value } : q)) });
  if ($('sel-unlink')) $('sel-unlink').onclick = () => setDrawing({ ...st.d, parts: st.d.parts.map((q) => { if (q.id !== p.id) return q; const { link, ...rest } = q; const meta = { ...q.meta }; delete meta.missing; delete meta.craft; return { ...rest, meta }; }) });
  if ($('sel-deck')) $('sel-deck').onchange = (e) => {
    const deck = +e.target.value;
    let rects = p.rects;
    if (G.check(st.d, rects, deck, p.id)) {
      const spot = G.freeSpot({ ...st.d, parts: st.d.parts.filter((q) => q.id !== p.id) }, deck, r0[2], r0[3]);
      if (!spot) { status(t('noRoom'), { bad: true }); e.target.value = String(p.deck); return; }
      rects = [spot];
    }
    st.deck = deck;
    setDrawing({ ...st.d, parts: st.d.parts.map((q) => (q.id === p.id ? { ...q, deck, rects } : q)), }, t('placedMsg', { label: p.label, deck: deckName(deck) }));
  };
}

function areaText(p) {
  const cells = G.area(p);
  return st.d.grid.unit === 'square' ? t('squares', { n: cells }) : t('areaM', { n: cells, a: +(cells * st.d.grid.cell * st.d.grid.cell).toFixed(1), u: st.d.grid.unit });
}

/** The colours and marks on this deck, in words. */
function drawLegend() {
  const ps = st.d.parts.filter((p) => p.deck === st.deck), ops = st.d.openings.filter((o) => o.s === st.deck);
  const kinds = [...new Set(ps.map((p) => p.kind))], types = [...new Set(ops.map((o) => o.t))];
  $('legend').innerHTML = kinds.map((k) => `<span>${swatch(k)}${esc(say(KIND_WORDS[k]))}</span>`).join('')
    + types.map((o) => `<span><svg class="op" viewBox="0 0 22 16" width="22" height="16" aria-hidden="true">${openingIcon(o)}</svg>${esc(say(OPENING_WORDS[o]))}</span>`).join('');
  const solids = G.hull(st.d).sections;
  if (solids) $('legend').innerHTML += `<span><svg class="op" viewBox="0 0 22 16" width="22" height="16" aria-hidden="true"><rect x="2" y="3" width="18" height="10" rx="2" fill="none" stroke="currentColor" stroke-dasharray="3 2"/></svg>${esc(t('footprintLegend'))}</span>`;
  $('legend').hidden = !kinds.length && !types.length && !solids;
}

function showLeft(which) {
  st.left = which;
  for (const [id, card, tab] of [['hull', 'hull-card', 'tab-hull'], ['parts', 'parts-card', 'tab-parts']]) {
    $(card).hidden = st.readOnly || id !== which;
    $(tab).setAttribute('aria-selected', String(id === which));
    $(tab).tabIndex = id === which ? 0 : -1;
  }
}
for (const b of document.querySelectorAll('[data-left]')) b.addEventListener('click', () => {
  showLeft(b.dataset.left);
  if (window.matchMedia('(max-width: 760px)').matches) $('left').scrollIntoView({ behavior: 'smooth', block: 'start' });
  else $(st.left === 'parts' ? 'parts-card' : 'hull-card').querySelector('button, input')?.focus({ preventScroll: true });
});
$('left-tabs').addEventListener('keydown', (ev) => {
  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
  showLeft(st.left === 'hull' ? 'parts' : 'hull');
  $(st.left === 'hull' ? 'tab-hull' : 'tab-parts').focus();
});

function drawDeckList() {
  const box = $('deck-list');
  const ps = st.d.parts.filter((p) => p.deck === st.deck);
  const ops = st.d.openings.filter((o) => o.s === st.deck);
  let html = ps.length ? `<ul class="list">${ps.map((p) => `<li><button type="button" class="pick" data-part="${esc(p.id)}" aria-pressed="${st.selected === p.id}">${swatch(p.kind)}<span class="nm"><b>${esc(p.label)}${p.meta?.missing ? ' ?' : ''}</b><small>${esc(say(KIND_WORDS[p.kind]))} · ${esc(areaText(p))}</small></span></button></li>`).join('')}</ul>` : `<p class="muted">${esc(t('noneOnDeck'))}</p>`;
  if (ops.length) {
    html += `<h3 class="muted" style="margin-top:10px">${esc(t('openingsHere'))}</h3><ul class="list">${ops.map((o, i) => `<li><span class="pick" style="cursor:default"><svg class="op" viewBox="0 0 22 16" aria-hidden="true">${openingIcon(o.t)}</svg><span class="nm"><b>${esc(t('openingN', { t: say(OPENING_WORDS[o.t]), n: ops.filter((q, j) => q.t === o.t && j <= i).length }))}</b></span></span><button type="button" class="icon-btn small" data-op="${i}" aria-label="${esc(t('removeOpening', { t: say(OPENING_WORDS[o.t]), x: o.x, y: o.y }))}"${st.readOnly ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2"/></svg></button></li>`).join('')}</ul>`;
  }
  box.innerHTML = html;
  for (const b of box.querySelectorAll('[data-part]')) b.onclick = () => select(b.dataset.part, true);
  for (const b of box.querySelectorAll('[data-op]')) b.onclick = () => { const o = ops[+b.dataset.op]; setDrawing({ ...st.d, openings: st.d.openings.filter((q) => q !== o) }); };
}

let statusTimer;
function status(msg, { undo: withUndo = false, bad = false } = {}) {
  const el = $('status');
  clearTimeout(statusTimer);
  el.className = 'status' + (bad ? ' bad' : '');
  el.innerHTML = esc(msg) + (withUndo ? ` <button type="button" id="status-undo">${esc(t('undoIt'))}</button>` : '');
  if (withUndo) $('status-undo').onclick = undo;
  if (msg) statusTimer = setTimeout(() => { if (el.textContent.startsWith(msg)) { el.textContent = ''; el.className = 'status'; } }, bad ? 9000 : 7000);
}

function ask(text, yes) {
  const dlg = $('ask');
  $('ask-text').textContent = text;
  $('ask-yes').textContent = yes;
  $('ask-no').textContent = t('keepEditing');
  return new Promise((res) => {
    dlg.onclose = () => res(dlg.returnValue === 'yes');
    dlg.returnValue = '';
    dlg.showModal();
  });
}

// ---------------------------------------------------------------- zoom, panels on a phone

function fit() { st.zoom = 1; drawPlan(); }
$('zoom-in').onclick = () => { st.zoom = Math.min(4, st.zoom * 1.25); drawPlan(); };
$('zoom-out').onclick = () => { st.zoom = Math.max(0.5, st.zoom / 1.25); drawPlan(); };
$('zoom-fit').onclick = fit;

function showPanel(name) {
  st.panel = name;
  const card = { hull: 'hull-card', parts: 'parts-card', sel: 'sel-card', decks: 'decks-card' }[name];
  if (window.matchMedia('(max-width: 760px)').matches && card) $(card).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ---------------------------------------------------------------- export, save

function exportSvg() { return renderSheet(st.d, { lang: st.lang, pal: PALETTES.light }); }

function svgToPng(svgText, width) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = width / img.width;
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('png'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
  });
}

async function portraitPng() {
  for (const w of [1200, 960, 720]) {
    const png = await svgToPng(renderPortrait(st.d, { lang: st.lang, pal: PALETTES.light, width: w }), w);
    if ((png.length - 22) * 0.75 <= PNG_MAX) return png;
  }
  return svgToPng(renderPortrait(st.d, { lang: st.lang, pal: PALETTES.light, width: 600 }), 600);
}

function download(name, data, type) {
  const a = document.createElement('a');
  a.href = typeof data === 'string' && data.startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
const fileName = () => (st.d.name || 'ship').replace(/[^\p{L}\p{N} _.-]+/gu, '').trim() || 'ship';
$('dl-json').onclick = () => download(`${fileName()}.ship-drawing.json`, JSON.stringify(finished(), null, 2), 'application/json');
$('dl-svg').onclick = () => download(`${fileName()}-plan.svg`, exportSvg(), 'image/svg+xml');
$('dl-png').onclick = async () => download(`${fileName()}-plan.png`, await svgToPng(exportSvg(), 1600), 'image/png');
$('load').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  try { load(JSON.parse(await f.text())); commit(); autosave(); status(t('opened', { name: st.d.name })); } catch { status(t('notDrawing'), { bad: true }); }
};
$('restart').onclick = async () => {
  if (!(await ask(t('newAsk'), t('newYes')))) return;
  const d = G.newDrawing({ name: EMBED ? st.d.name : st.sheet?.name || t('newShip'), sheetKind: st.kind, deckName: t('deckMain'), app: APP });
  st.selected = null;
  st.deck = 0;
  setDrawing(d);
  fit();
};

/** The drawing as it goes out: provenance stamped. */
function finished() {
  return { ...st.d, provenance: { ...(st.d.provenance || {}), app: APP, version: VERSION, updated: new Date().toISOString() } };
}

$('save').onclick = async () => {
  if (st.saving || st.readOnly) return;
  st.saving = true;
  $('save').disabled = true;
  $('save').textContent = t('saving');
  try {
    const drawing = finished();
    post({ type: 'ship-drawing:save', version: 1, drawing, svg: exportSvg(), png: await portraitPng() });
  } catch (e) {
    saveDone(String(e?.message || e));
  }
};
function saveDone(error) {
  st.saving = false;
  $('save').disabled = false;
  $('save').textContent = t('save');
  if (error) { status(t('saveFailed', { why: error }), { bad: true }); return; }
  st.baseline = JSON.stringify(st.d);
  dirtyTell();
  status(t('saved'));
}
$('close').onclick = async () => {
  if (JSON.stringify(st.d) !== st.baseline && !st.readOnly && !(await ask(t('closeAsk'), t('closeYes')))) return;
  post({ type: 'ship-drawing:cancel' });
};

const nameFree = () => !st.readOnly && !(EMBED && st.sheetName);
$('ship-name').oninput = (e) => { if (nameFree()) { st.d = { ...st.d, name: e.target.value.slice(0, 120) }; drawPlan(); } };
$('ship-name').onchange = () => { if (nameFree()) commit(); };
$('cell').onchange = (e) => { const v = Number(e.target.value); if (v > 0) setDrawing({ ...st.d, grid: { ...st.d.grid, cell: Math.min(1000, v) } }); drawSliders(); };
$('unit').onchange = (e) => { setDrawing({ ...st.d, grid: { ...st.d.grid, unit: e.target.value } }); drawSliders(); };
$('undo').onclick = undo;
$('redo').onclick = redo;

// ---------------------------------------------------------------- the 3D model (loaded on demand)

let ui3d = null, ui3dLoading = null, t3d = 0;
function load3d() {
  if (!ui3dLoading) ui3dLoading = import('./ship3d-ui.js');
  return ui3dLoading;
}
const api3d = {
  drawing: () => st.d,
  setModel: (params, keep) => {
    st.d = { ...st.d, model3d: { ...M3.model3dBlock(st.d, params) } };
    if (keep) commit();
  },
  t: (k, p) => t(k, p),
  status: (m, o) => status(m, o),
  download: (name, data, type) => download(name, data instanceof ArrayBuffer ? data : data, type),
  fileName: () => fileName(),
  readOnly: () => st.readOnly,
};
async function showView(which) {
  st.view = which === '3d' ? '3d' : 'plan';
  for (const [id, v] of [['view-plan', 'plan'], ['view-3d', '3d']]) { $(id).setAttribute('aria-selected', String(st.view === v)); $(id).tabIndex = st.view === v ? 0 : -1; }
  document.body.classList.toggle('in3d', st.view === '3d');
  $('view3d').hidden = st.view !== '3d';
  $('plan-view').hidden = st.view === '3d';
  if (st.view !== '3d') return;
  if (!ui3d) {
    $('view3d').innerHTML = `<p class="hint v3d-loading">${esc(t('v3dLoading'))}</p>`;
    try {
      const mod = await load3d();
      if (st.view !== '3d' && ui3d) return;
      if (!ui3d) ui3d = mod.mount3d($('view3d'), api3d);
    } catch (e) {
      $('view3d').innerHTML = `<p class="warn">${esc(t('v3dFailed', { why: String(e?.message || e) }))}</p>`;
      ui3dLoading = null;
      return;
    }
  }
  ui3d.show();
}
function schedule3d() {
  if (!ui3d) return;
  clearTimeout(t3d);
  t3d = setTimeout(() => ui3d?.update(), 60);
}
$('view-plan').onclick = () => showView('plan');
$('view-3d').onclick = () => showView('3d');
$('view-tabs').addEventListener('keydown', (ev) => {
  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
  showView(st.view === '3d' ? 'plan' : '3d');
  $(st.view === '3d' ? 'view-3d' : 'view-plan').focus();
});

/**
 * The host asks for a 3D model or pictures of a drawing (contract v1.1, optional): builds them off
 * screen, answers {type: 'ship-drawing:rendered3d', id, glb?, png?, sprite?} or an error.
 */
async function render3dFor(m, origin) {
  const id = typeof m.id === 'string' || typeof m.id === 'number' ? m.id : null;
  const reply = (msg) => window.parent.postMessage({ type: 'ship-drawing:rendered3d', version: 1, minor: 1, id, ...msg }, origin);
  try {
    let d = m.drawing ? G.normalize(m.drawing) : st.d;
    if (!d) throw new Error('no-drawing');
    if (m.model3d && typeof m.model3d === 'object') d = { ...d, model3d: M3.model3dBlock(d, m.model3d) };
    const want = new Set((Array.isArray(m.what) ? m.what : ['glb']).filter((w) => ['glb', 'png', 'sprite'].includes(w)));
    const [{ buildShip, exportGLB }, view] = await Promise.all([import('./ship3d.js'), import('./ship3d-view.js')]);
    const detail = ['low', 'medium', 'high'].includes(m.detail) ? m.detail : undefined;
    const out = {}, transfer = [];
    if (want.has('glb')) { out.glb = await exportGLB(buildShip(d, { detail, plumes: false })); transfer.push(out.glb); }
    if (want.has('png')) { const w = Math.min(2048, Math.max(64, Number(m.width) || 1200)), h = Math.min(2048, Math.max(64, Number(m.height) || Math.round(w * 0.75))); out.png = view.renderPNG(buildShip(d, { detail }), { width: w, height: h, transparent: !!m.transparent }); }
    if (want.has('sprite')) out.sprite = view.renderSprite(buildShip(d, { detail }), { size: Math.min(2048, Math.max(32, Number(m.size) || 512)) });
    out.metres = buildShip(d, { detail: 'low', textures: false }).userData.metres;
    window.parent.postMessage({ type: 'ship-drawing:rendered3d', version: 1, minor: 1, id, ...out }, origin, transfer);
  } catch (e) {
    reply({ error: String(e?.message || e).slice(0, 300) });
  }
}

// ---------------------------------------------------------------- the host

let hostOrigin = null;
function post(msg) {
  if (EMBED && hostOrigin) window.parent.postMessage(msg, hostOrigin);
}

window.addEventListener('message', (ev) => {
  if (!EMBED || ev.source !== window.parent) return;
  if (HOSTS === null) { if (early.length < 8) early.push(ev); return; }
  onMessage(ev);
});

function onMessage(ev) {
  if (!isHost(HOSTS, ev.origin)) return;
  const m = ev.data;
  if (!m || typeof m !== 'object') return;
  if (m.type === 'ship-drawing:open') {
    hostOrigin = ev.origin;
    setLang(m.lang);
    setTheme(m.theme);
    st.readOnly = !!m.readOnly;
    // an adapter's kind; `free`, an unknown kind or none: no sheet, parts of one's own
    st.kind = typeof m.sheet?.kind === 'string' && m.sheet.kind !== FREE && ADAPTERS[m.sheet.kind] ? m.sheet.kind : '';
    st.sheet = m.sheet?.data && typeof m.sheet.data === 'object' ? m.sheet.data : null;
    st.hostItems = Array.isArray(m.sheet?.items) ? m.sheet.items : null;
    st.sheetName = String(m.sheet?.name || st.sheet?.name || '').slice(0, 120);
    let raw = null;
    try { if (m.drawing) raw = G.normalize(m.drawing); } catch { raw = null; }
    load(raw || G.newDrawing({ name: st.sheetName, sheetKind: st.kind, deckName: t('deckMain'), app: APP }), { fresh: !raw });
    st.opened = true;
    chrome();
    status('');
  } else if (m.type === 'ship-drawing:render3d') {
    render3dFor(m, ev.origin);
  } else if (m.type === 'ship-drawing:load') {
    const why = !st.opened || !st.d ? 'not open yet' : st.readOnly ? 'read only' : loadFromHost(m);
    window.parent.postMessage({ type: 'ship-drawing:loaded', version: 1, minor: 2, ...(why ? { error: why } : { ok: true }) }, ev.origin);
  } else if (m.type === 'ship-drawing:saved') {
    saveDone('');
  } else if (m.type === 'ship-drawing:error') {
    saveDone(String(m.message || '').slice(0, 300) || '?');
  }
}

/** Reads hosts.json (next to the page) and answers the hosts the editor talks to. */
async function loadHosts() {
  let config = null;
  try {
    const r = await fetch(new URL('hosts.json', location.href), { cache: 'no-cache', credentials: 'omit' });
    if (r.ok) config = await r.json();
  } catch { config = null; }
  return allowedHosts(config, location.origin, params.get('host'));
}

// ---------------------------------------------------------------- language, theme, the page's frame

function setLang(l) {
  const saved = stored('starships:lang') || stored('aotm:lang');
  const want = l || params.get('lang') || saved || (navigator.language || 'en').slice(0, 2);
  st.lang = STRINGS[want] ? want : 'en';
  document.documentElement.lang = st.lang;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-tip]')) el.title = t(el.dataset.tip);
  document.title = `${t('title')} · Starships · Agents of the Multiverse`;
  if ($('lang-pick')) $('lang-pick').value = st.lang;
  $('steps').setAttribute('aria-label', t('help'));
}

function setTheme(th) {
  const saved = stored('starships:theme') || stored('aotm:theme');
  const want = th || params.get('theme') || saved || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  st.theme = want === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = st.theme;
  $('theme-pick')?.setAttribute('aria-pressed', String(st.theme === 'dark'));
}

function stored(k) { try { return localStorage.getItem(k); } catch { return null; } }
function keep(k, v) { try { localStorage.setItem(k, v); } catch { /* private window, blocked storage */ } }

function chrome() {
  $('save').hidden = !EMBED || st.readOnly;
  $('close').hidden = !EMBED;
  $('step3').textContent = EMBED ? t('step3') : t('step3alone');
  $('ro-note').hidden = !st.readOnly;
  $('file-row').hidden = EMBED;
  $('sample-row').hidden = EMBED;
  // standalone: the file buttons in the bar, the language and theme, the credits; a host has its own
  $('file-actions').hidden = EMBED;
  $('prefs').hidden = EMBED;
  $('export-card').hidden = !EMBED;
  $('foot').hidden = EMBED;
  $('left-tabs').hidden = st.readOnly;
  showLeft(st.left);
  $('steps').hidden = st.readOnly;
  document.body.classList.toggle('embedded', EMBED);
}

// ---------------------------------------------------------------- standalone: a sample sheet, a draft kept

const DRAFT = 'starships:draft';
let draftTimer;
function autosave() {
  if (EMBED) return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => { try { localStorage.setItem(DRAFT, JSON.stringify({ kind: st.kind, drawing: st.d })); } catch { /* private window */ } }, 400);
}

function sampleOptions() {
  const sel = $('sample');
  sel.innerHTML = `<option value="">${esc(t('sampleNone'))}</option>` + Object.keys(SAMPLES).map((k) => `<option value="${k}">${esc(adapterLabel(k, st.lang))} · ${esc(SAMPLES[k].name)}</option>`).join('');
  sel.value = st.kind;
}

function standalone() {
  const sel = $('sample');
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch { draft = null; }
  // free (no sheet) unless the draft was drawn against a sample sheet
  st.kind = typeof draft?.kind === 'string' && SAMPLES[draft.kind] ? draft.kind : '';
  st.sheet = SAMPLES[st.kind] || null;
  sampleOptions();
  let raw = null;
  try { if (draft?.drawing) raw = G.normalize(draft.drawing); } catch { raw = null; }
  load(raw || G.newDrawing({ name: st.sheet?.name || t('newShip'), sheetKind: st.kind, deckName: t('deckMain'), app: APP }), { fresh: true });
  if (raw) status(t('draftKept'));
  sel.onchange = () => {
    st.kind = sel.value;
    st.sheet = SAMPLES[st.kind] || null;
    load(G.newDrawing({ name: st.sheet?.name || st.d.name, sheetKind: st.kind, deckName: t('deckMain'), app: APP }), { fresh: true });
    showLeft('parts');   // the picker is on the parts' card: stay there
    autosave();
  };
  // the bar: New, Open JSON, Save JSON, Export SVG, Export PNG; language; light or dark
  $('fa-new').onclick = () => $('restart').click();
  $('fa-open').onclick = () => $('file').click();
  $('fa-save').onclick = () => $('dl-json').click();
  $('fa-svg').onclick = () => $('dl-svg').click();
  $('fa-png').onclick = () => $('dl-png').click();
  // a choice made here wins over the address's ?lang= / ?theme= (taken off it) and is remembered
  const unparam = (k) => { if (!params.has(k)) return; params.delete(k); try { history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash); } catch { /* sandboxed */ } };
  $('lang-pick').onchange = (e) => {
    unparam('lang');
    keep('starships:lang', e.target.value);
    setLang(e.target.value);
    chrome();
    sampleOptions();
    draw();
  };
  $('theme-pick').onclick = () => {
    const next = st.theme === 'dark' ? 'light' : 'dark';
    unparam('theme');
    keep('starships:theme', next);
    setTheme(next);
    draw();
  };
}

setLang();
setTheme();
chrome();
if (EMBED) {
  status(t('waiting'));
  loadHosts().then(({ hosts, target, refused }) => {
    HOSTS = hosts;
    if (refused || !hosts.length) {
      early.length = 0;
      $('ro-note').textContent = t('hostRefused', { host: refused || '' });
      $('ro-note').hidden = false;
      status('');
      return;
    }
    for (const ev of early.splice(0)) onMessage(ev);
    window.parent.postMessage({ type: 'ship-drawing:ready', version: 1, minor: 2, features: ['render3d', 'load'] }, target);
  });
} else {
  standalone();
}

// for the walk-through tests (scripted checks only read it)
window.__shipyard = window.__starships = { st, G, exportSvg, portraitPng, finished, hosts: () => HOSTS, load, showView, ui3d: () => ui3d };
