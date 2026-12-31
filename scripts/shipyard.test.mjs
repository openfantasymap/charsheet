// The shipyard's geometry, adapters and document (src/shipyard): node --test scripts/shipyard.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { KITS, KIT_IDS } from '../src/shipyard/kits.js';
import * as G from '../src/shipyard/geometry.js';
import { ADAPTERS, itemsFor } from '../src/shipyard/adapters.js';
import { renderPlan, renderSheet, renderPortrait, describe } from '../src/shipyard/render.js';
import { planPicture } from '../src/shipyard/plan.js';
import { STRINGS } from '../src/shipyard/i18n.js';

const require = createRequire(import.meta.url);
const Ajv2020 = require('ajv/dist/2020.js');
const addFormats = require('ajv-formats');
const schema = JSON.parse(readFileSync(new URL('../src/shipyard/ship-drawing-1.schema.json', import.meta.url)));
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const valid = ajv.compile(schema);
const ok = (d) => { const r = valid(d); assert.ok(r, JSON.stringify(valid.errors, null, 1)); };

const drawing = (kit = 'generic/wedge', params = {}) => ({ ...G.newDrawing({ name: 'Kite', sheetKind: 'coriolis2e/ship', kitId: kit }), params: G.paramsFor(kit, params) });
const withPart = (d, rects, extra = {}) => ({ ...d, parts: [...d.parts, { id: G.nextPartId(d), kind: 'module', deck: 0, rects, label: 'X', meta: {}, ...extra }] });

// the parts that make a hull uneven on purpose (an industrial ship's off-centre block, towers, clutter)
const UNEVEN = ['blockOff', 'towers', 'clutter'];
test('every kit: a hull of squares at its smallest, default and largest, symmetric across the beam', () => {
  for (const id of KIT_IDS) {
    for (const which of ['min', 'def', 'max', 'max-even']) {
      const params = Object.fromEntries(KITS[id].params.map((p) => [p.key, p[which === 'max-even' ? 'max' : which]]));
      if (which === 'max-even') for (const k of UNEVEN) if (k in params) params[k] = 0;
      const d = drawing(id, params);
      const H = G.hull(d);
      assert.ok(H.cells.size >= 40, `${id} ${which}: ${H.cells.size} squares`);
      // a kit of outlines fits 70 squares; a kit of solids with every part at its largest (a spine, a block and bells behind the hull), 240
      const cap = KITS[id].sections ? 240 : 70;
      assert.ok(H.w <= cap && H.h <= cap, `${id} ${which}: ${H.w}×${H.h}`);
      if (which === 'max' && UNEVEN.some((k) => params[k])) continue;
      for (const c of H.cells) {
        const [x, y] = c.split(',').map(Number);
        assert.ok(H.cells.has(x + ',' + (H.h - 1 - y)), `${id} ${which}: (${x},${y}) has no mirror`);
      }
    }
  }
});

test('kits are original and free: CC0, generic ids, no franchise words', () => {
  for (const id of KIT_IDS) {
    assert.match(id, /^generic\/[a-z-]+$/);
    assert.equal(KITS[id].licence, 'CC0-1.0');
    const words = JSON.stringify(KITS[id].label) + JSON.stringify(KITS[id].about);
    assert.doesNotMatch(words, /enterprise|starfleet|federation|klingon|romulan|borg|trek|wars|falcon|imperial|serenity|firefly|nostromo|ncc|uss\b/i);
  }
  assert.ok(KIT_IDS.length >= 6);
});

test('the station ring has courtyards between its spokes and a hub in the middle', () => {
  const d = drawing('generic/ring');
  const H = G.hull(d);
  const cx = Math.floor(H.w / 2), cy = Math.floor(H.h / 2);
  assert.ok(H.cells.has(cx + ',' + cy), 'the hub is hull');
  const R = d.params.diameter / 2, mid = (d.params.hub + (R - d.params.ring)) / 2;
  // between two spokes (they sit at 45°, 135°… for four): along the axes is a courtyard
  const holes = [[cx + Math.round(mid), cy], [cx - Math.round(mid), cy], [cx, cy + Math.round(mid)]].filter(([x, y]) => !H.cells.has(x + ',' + y));
  assert.equal(holes.length, 3);
  assert.ok(H.cells.has((cx + Math.round(R - 1.5)) + ',' + cy), 'the ring is hull');
});

test('inside the hull: a part outside it, or partly outside, is refused', () => {
  const d = drawing();
  assert.deepEqual(G.check(d, [[0, 0, 2, 2]], 0), { why: 'outside' });
  const H = G.hull(d);
  const mid = Math.floor(H.h / 2);
  assert.equal(G.check(d, [[4, mid - 1, 3, 2]], 0), null);
  assert.deepEqual(G.check(d, [[H.w - 2, mid, 4, 1]], 0), { why: 'outside' });
  assert.deepEqual(G.check(d, [[4, mid, 0, 2]], 0), { why: 'outside' });
});

test('overlap: a part over another one is refused and says which; a part may move over its own place', () => {
  const H = G.hull(drawing());
  const mid = Math.floor(H.h / 2);
  const d = withPart(drawing(), [[4, mid - 1, 3, 2]]);
  assert.deepEqual(G.check(d, [[5, mid, 3, 2]], 0), { why: 'overlap', with: 'p1' });
  assert.equal(G.check(d, [[5, mid - 1, 3, 2]], 0, 'p1'), null);
  // other decks are free
  const two = { ...d, decks: [...d.decks, { id: 1, name: 'Upper' }] };
  assert.equal(G.check(two, [[5, mid, 3, 2]], 1), null);
  // a part's own rectangles may not cover each other
  assert.equal(G.check(d, [[8, mid, 2, 1], [9, mid, 2, 1]], 0).why, 'overlap');
  assert.equal(G.partAt(d, 0, 5, mid).id, 'p1');
  assert.equal(G.partAt(d, 1, 5, mid), null);
});

test('prune: a smaller hull takes off the parts that no longer fit, and the openings off its skin', () => {
  const H = G.hull(drawing('generic/wedge', { length: 40 }));
  const mid = Math.floor(H.h / 2);
  let d = withPart(drawing('generic/wedge', { length: 40 }), [[3, mid - 1, 3, 2]]);
  d = withPart(d, [[34, mid, 3, 1]]);
  d = { ...d, openings: [{ s: 0, x: 4, y: mid, d: 'e', t: 'door' }] };
  const small = { ...d, params: G.paramsFor('generic/wedge', { ...d.params, length: 20 }) };
  const r = G.prune(small);
  assert.deepEqual(r.drawing.parts.map((p) => p.id), ['p1']);
  assert.deepEqual(r.removed.map((p) => p.id), ['p2']);
  assert.equal(r.drawing.openings.length, 1);
  assert.equal(r.lostOpenings, 0);
});

test('openings: doors and hatches inside the hull, airlocks and windows on its skin; the nearest edge', () => {
  const d = drawing();
  const H = G.hull(d);
  const mid = Math.floor(H.h / 2);
  assert.ok(G.openingFits(d, { s: 0, x: 6, y: mid, d: 'e', t: 'door' }));
  assert.ok(G.openingFits(d, { s: 0, x: 6, y: mid, d: 's', t: 'hatch' }));
  assert.ok(!G.openingFits(d, { s: 0, x: 6, y: mid, d: 'e', t: 'airlock' }));
  // the stern's edge: x = 0 is outside, the first hull square is at MARGIN
  assert.ok(G.openingFits(d, { s: 0, x: 0, y: mid, d: 'e', t: 'airlock' }));
  assert.ok(!G.openingFits(d, { s: 0, x: 0, y: mid, d: 'e', t: 'door' }));
  assert.ok(G.openingFits(d, { s: 0, x: 0, y: mid, d: 'e', t: 'gate' }));
  assert.deepEqual(G.nearestEdge(3.9, 5.5), { x: 3, y: 5, d: 'e' });
  assert.deepEqual(G.nearestEdge(3.1, 5.5), { x: 2, y: 5, d: 'e' });
  assert.deepEqual(G.nearestEdge(3.5, 5.95), { x: 3, y: 5, d: 's' });
  assert.deepEqual(G.nearestEdge(3.5, 5.05), { x: 3, y: 4, d: 's' });
  assert.deepEqual(G.edgeCells({ x: 3, y: 4, d: 's' }), [[3, 4], [3, 5]]);
});

test('a free spot for a part, near the middle; none when the deck is full', () => {
  const d = drawing('generic/lifting-body', { length: 16, beam: 8 });
  const spot = G.freeSpot(d, 0, 3, 2);
  assert.ok(spot);
  assert.equal(G.check(d, [spot], 0), null);
  const H = G.hull(d);
  const full = { ...d, parts: [...H.cells].map((c, i) => { const [x, y] = c.split(',').map(Number); return { id: 'p' + (i + 1), kind: 'other', deck: 0, rects: [[x, y, 1, 1]], label: 'x', meta: {} }; }) };
  assert.equal(G.freeSpot(full, 0, 1, 1), null);
  assert.deepEqual(G.rectAround(d, 0, 0, 3, 2), [0, 0, 3, 2]);
  assert.deepEqual(G.span([5, 4], [2, 6]), [2, 4, 4, 3]);
  assert.deepEqual(G.resized([[1, 1, 1, 1]], -1, 2), [[1, 1, 1, 3]]);
});

test('decks swap with their parts and openings', () => {
  let d = { ...drawing(), decks: [{ id: 0, name: 'Main' }, { id: 1, name: 'Upper' }] };
  d = withPart(d, [[5, 5, 1, 1]], { deck: 1 });
  d.openings = [{ s: 1, x: 5, y: 5, d: 'e', t: 'door' }];
  const s = G.swapDeck(d, 1, -1);
  assert.equal(s.decks.find((x) => x.name === 'Upper').id, 0);
  assert.equal(s.parts[0].deck, 0);
  assert.equal(s.openings[0].s, 0);
  assert.equal(G.swapDeck(d, 1, 1), d, 'the top deck has nothing above it');
  assert.deepEqual(G.decksTopDown(d).map((x) => x.id), [1, 0]);
  assert.equal(G.mainDeck({ decks: [{ id: 2 }, { id: -1 }] }), -1);
});

test('schema: a new drawing, one with parts, openings and renders, and what normalize makes all validate', () => {
  const d0 = drawing();
  ok(d0);
  const H = G.hull(d0);
  const mid = Math.floor(H.h / 2);
  let d = withPart(d0, [[4, mid - 1, 3, 2], [7, mid - 1, 1, 1]], { link: { sheet: 'coriolis2e/ship', field: 'system.modules.m1' }, meta: { energy: '1' } });
  d = { ...d, openings: [{ s: 0, x: 4, y: mid, d: 'e', t: 'door' }], renders: [{ view: 'top', deck: 0, type: 'image/png', url: 'https://example.org/api/renders/abc.png', made: new Date().toISOString() }] };
  ok(d);
  ok(G.normalize(d));
  for (const id of KIT_IDS) ok(G.normalize({ ...drawing(id) }));
  ok(JSON.parse(readFileSync(new URL('../src/shipyard/ship-drawing-1.schema.json', import.meta.url))).$id ? d : d);
});

test('normalize: a hostile or broken drawing comes out safe and valid', () => {
  const raw = {
    format: 'ship-drawing/1', id: 'x'.repeat(200), name: '<script>alert(1)</script>', kit: { id: 'evil/kit', version: 9, licence: 'x' },
    params: { length: 9999, beam: 'wide' }, grid: { cell: -3, unit: 'parsec' },
    decks: [{ id: 0, name: 'Main' }, { id: 0, name: 'dup' }, { id: 'up', name: 'bad' }],
    parts: [
      { id: 'a b"c', kind: 'bomb', deck: 0, rects: [[2, 2, 2, 2]], label: '<img src=x onerror=alert(1)>', link: { sheet: 's', field: 'system.x; drop' }, meta: { 'bad key': 1, ok: 'yes', obj: { a: 1 } } },
      { id: 'p2', kind: 'module', deck: 7, rects: [[1, 1, 1, 1]], label: 'no deck' },
      { id: 'p3', kind: 'module', deck: 0, rects: [['1', 1, 1, 1], [1, 1, 0, 1], [-1, 0, 1, 1]], label: 'bad rects' },
    ],
    openings: [{ s: 0, x: 1, y: 1, d: 'n', t: 'door' }, { s: 0, x: 1, y: 1, d: 'e', t: 'portal' }, { s: 0, x: 2, y: 2, d: 'e', t: 'door' }, { s: 0, x: 2, y: 2, d: 'e', t: 'hatch' }],
    renders: [{ view: 'top', type: 'image/png', url: 'javascript:alert(1)' }],
    extra: 'nope',
  };
  const d = G.normalize(raw);
  ok(d);
  assert.equal(d.kit.id, 'generic/wedge');
  assert.equal(d.params.length, 48);
  assert.equal(d.grid.unit, 'm');
  assert.equal(d.decks.length, 1);
  assert.equal(d.parts.length, 2);
  assert.equal(d.parts[0].kind, 'other');
  assert.equal(d.parts[0].link, undefined);
  assert.deepEqual(d.parts[0].meta, { ok: 'yes' });
  assert.deepEqual(d.parts[1].rects, [['1', 1, 1, 1]].map((r) => r.map(Number)));
  assert.equal(d.openings.length, 1);
  assert.equal(d.renders, undefined);
  assert.throws(() => G.normalize({ format: 'other' }));
  const svg = renderPlan(d, 0) + renderSheet(d) + renderPortrait(d);
  assert.doesNotMatch(svg, /<script|<img/i);
  assert.match(svg, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(svg, /&lt;script&gt;/);
});

test('adapters: Coriolis 8 modules, 4 weapons, 5 posts; S&V 4 systems and the named upgrades; STA 6 systems, departments, weapons, small craft', () => {
  const cor = itemsFor('coriolis2e/ship', { system: { modules: { m1: { name: 'Cargo hold', energy: '0' }, m3: { name: 'Sick bay' } }, weapons: { w1: { name: 'Twin cannon' } } } }, 'en');
  assert.equal(cor.filter((i) => i.group === 'modules').length, 8);
  assert.equal(cor.filter((i) => i.group === 'weapons').length, 4);
  assert.equal(cor.filter((i) => i.group === 'posts').length, 5);
  assert.equal(cor[0].label, 'Cargo hold');
  assert.equal(cor[1].empty, true);
  assert.equal(cor[1].label, 'Module 2');
  assert.equal(itemsFor('coriolis2e/ship', {}, 'it')[1].label, 'Modulo 2');
  const snv = itemsFor('snv/ship', { system: { systems: { engines: { rating: 2 } }, upgrades: { u1: { name: 'Shuttle' }, u2: { name: '' } } } }, 'en');
  assert.deepEqual(snv.map((i) => i.field), ['system.systems.engines', 'system.systems.hull', 'system.systems.comms', 'system.systems.weapons', 'system.upgrades.u1']);
  assert.equal(snv[0].meta.rating, 2);
  for (const k of ['sta1e/starship', 'sta2e/starship']) {
    const sta = itemsFor(k, { system: { shipweapons: { w1: { name: 'Beam array' }, w4: { name: 'Torpedoes' } }, smallcraft: 'Shuttle, Work bee;\nRunabout' }, items: [{ type: 'starshipweapon', name: 'Imported cannon' }, { type: 'talent', name: 'x' }] }, 'en');
    assert.equal(sta.filter((i) => i.group === 'systems').length, 6);
    assert.equal(sta.filter((i) => i.group === 'departments').length, 6);
    assert.deepEqual(sta.filter((i) => i.group === 'weapons').map((i) => i.field), ['system.shipweapons.w1', 'system.shipweapons.w4', 'items.starshipweapon.0']);
    assert.deepEqual(sta.filter((i) => i.group === 'craft').map((i) => i.label), ['Shuttle', 'Work bee', 'Runabout']);
  }
  assert.deepEqual(Object.keys(ADAPTERS).sort(), ['coriolis2e/ship', 'snv/ship', 'sta1e/starship', 'sta2e/starship']);
  for (const it of [...cor, ...snv]) assert.match(it.field, /^[A-Za-z0-9_.]+$/);
  const host = itemsFor('anything', null, 'en', [{ place: 'r:3', kind: 'cargo', label: 'Stable' }, { kind: 'x' }]);
  assert.deepEqual(host.map((i) => [i.place, i.kind]), [['r:3', 'cargo']]);
});

test('the sheet is the truth: a renamed module renames its part; an emptied one is marked missing', () => {
  const H = G.hull(drawing());
  const mid = Math.floor(H.h / 2);
  let d = withPart(drawing(), [[4, mid - 1, 3, 2]], { label: 'Cargo hold', link: { sheet: 'coriolis2e/ship', field: 'system.modules.m1' }, meta: { energy: '0' } });
  d = withPart(d, [[8, mid - 1, 2, 2]], { label: 'Shuttle', kind: 'cargo', link: { sheet: 'sta2e/starship', field: 'system.smallcraft' }, meta: { craft: 1 } });
  const renamed = G.relabel(d, itemsFor('coriolis2e/ship', { system: { modules: { m1: { name: 'Smuggler’s hold', energy: '1' } } } }, 'en'));
  assert.equal(renamed.drawing.parts[0].label, 'Smuggler’s hold');
  assert.equal(renamed.drawing.parts[0].meta.energy, '1');
  assert.equal(renamed.drawing.parts[1].meta.missing, true);
  const emptied = G.relabel(d, itemsFor('coriolis2e/ship', { system: { modules: { m1: { name: '' } } } }, 'en'));
  assert.equal(emptied.drawing.parts[0].meta.missing, true);
  assert.equal(emptied.drawing.parts[0].label, 'Cargo hold');
  const craft = G.relabel(d, itemsFor('sta2e/starship', { system: { smallcraft: 'Runabout, Captain’s yacht' } }, 'en'));
  assert.equal(craft.drawing.parts[1].label, 'Captain’s yacht');
  ok(renamed.drawing);
  // and the host's picture shows the sheet's words
  const pic = planPicture(d, 'coriolis2e/ship', { name: 'Kite II', system: { modules: { m1: { name: 'Smuggler’s hold' } } } }, { lang: 'en' });
  assert.match(pic.svg, /Smuggler’/);
  assert.match(pic.alt, /Smuggler’s hold/);
  assert.match(pic.alt, /^Kite II/);
  assert.equal(pic.deck, 0);
  assert.match(planPicture(d, 'coriolis2e/ship', {}, { deck: 'all', theme: 'dark' }).svg, /#16171d/);
});

test('renders: the plan, the sheet (every deck, legend), the 4:3 portrait', () => {
  const H = G.hull(drawing());
  const mid = Math.floor(H.h / 2);
  let d = { ...withPart(drawing(), [[4, mid - 1, 3, 2]], { label: 'Bridge', kind: 'station' }), decks: [{ id: 0, name: 'Main deck' }, { id: 1, name: 'Upper deck' }] };
  d.openings = [{ s: 0, x: 0, y: mid, d: 'e', t: 'airlock' }];
  const sheet = renderSheet(d);
  assert.match(sheet, /Main deck/);
  assert.match(sheet, /Upper deck/);
  assert.match(sheet, /Bridge/);
  assert.match(sheet, /CC0-1\.0/);
  const p = renderPortrait(d, { width: 800 });
  assert.match(p, /viewBox="0 0 800 600"/);
  assert.match(describe(d), /Main deck: Bridge/);
});

test('words: English and Italian have the same keys', () => {
  assert.deepEqual(Object.keys(STRINGS.it).sort(), Object.keys(STRINGS.en).sort());
  for (const v of Object.values(STRINGS.it)) assert.doesNotMatch(v, /'/, `straight apostrophe in: ${v}`);
});

test('no ad-like names in the page', () => {
  const html = readFileSync(new URL('../src/shipyard/index.html', import.meta.url), 'utf8') + readFileSync(new URL('../src/shipyard/shipyard.css', import.meta.url), 'utf8') + readFileSync(new URL('../src/shipyard/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /(class|id)="[^"]*(\bad-|-ad\b|\bads\b|banner|sponsor)/i);
  assert.doesNotMatch(html, /\.(ad-|ads\b)|banner|sponsor/i);
});
