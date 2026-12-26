// The Story lens: acts left to right, one row per thread of scenes, only the flow of play.
//   storyModel(G)        which column and row each scene sits in, and the flow edges
//   layoutStory(model)   coordinates, with every edge routed orthogonally through the gaps
//   storySVG / storyOutline   the drawing, and the list used on phones
// Deterministic: everything is sorted by stable keys, nothing is random, so the same graph gives
// the same picture on every load. A graph whose acts and scenes carry layout x/y (gm-central)
// is drawn at those positions instead.
import { orderedActs } from "./graph.js";
import { esc, wrap, spanText, kindClass, kindLabel, issueBadge, newBtn, handle } from "./ui.js";

export const STORY_EDGES = [
  ["next", "Next scene"],
  ["gated", "Needs a clue or condition first"],
  ["opens", "Where the clue is found"],
];

const FLAG_FIRST = ["start", "opening"];
const FLAG_LAST = ["ending", "finale"];

// ---------------------------------------------------------------- model --

export function storyModel(G) {
  const acts = orderedActs(G);
  const actIdx = new Map(acts.map((a, i) => [a, i]));
  const scenes = G.ofKind("scene");
  const sceneSet = new Set(scenes);

  // the acts each scene belongs to (part_of an act, or of a scene that is)
  const actsOf = new Map();
  const getActs = (s, seen = new Set()) => {
    if (actsOf.has(s)) return actsOf.get(s);
    if (seen.has(s)) return [];
    seen.add(s);
    const r = new Set();
    for (const e of G.outs(s, "part_of")) {
      if (actIdx.has(e.b)) r.add(actIdx.get(e.b));
      else if (sceneSet.has(e.b)) for (const i of getActs(e.b, seen)) r.add(i);
    }
    const v = [...r].sort((x, y) => x - y);
    actsOf.set(s, v);
    return v;
  };
  const col = new Map();
  for (const s of scenes) { const a = getActs(s); if (a.length) col.set(s, a[0]); }

  const columns = acts.map((a) => ({ id: a, label: G.name(a), n: G.d(a, "n") }));
  const after = new Set();
  if (acts.length) {
    // scenes in no act: after the act that leads to them, beside the scene that does
    for (let pass = 0; pass < scenes.length; pass++) {
      let moved = false;
      for (const s of scenes) {
        if (col.has(s)) continue;
        let c = -1;
        for (const e of G.ins(s, "leads_to")) {
          if (actIdx.has(e.a)) c = Math.max(c, actIdx.get(e.a) + 1);
          else if (col.has(e.a)) c = Math.max(c, col.get(e.a));
        }
        if (c >= 0) { col.set(s, c); moved = true; }
      }
      if (!moved) break;
    }
    // what comes after the last act stays in its column (its row says so: an ending, an epilogue)
    for (const [s, c] of col) if (c >= acts.length) { col.set(s, acts.length - 1); after.add(s); }
    const loose = scenes.filter((s) => !col.has(s));
    if (loose.length) {
      for (const [s, c] of col) col.set(s, c + 1);
      for (const s of loose) col.set(s, 0);
      columns.unshift({ id: null, label: "In no act", n: null });
    }
  } else {
    // no acts: columns are the longest path of leads_to between scenes
    const layer = longestPath(scenes, (s) => G.outs(s, "leads_to").map((e) => e.b).filter((b) => sceneSet.has(b)));
    for (const s of scenes) col.set(s, layer.get(s));
    const n = Math.max(0, ...layer.values()) + 1;
    for (let c = 0; c < n; c++) columns.push({ id: null, label: n > 1 ? `Step ${c + 1}` : "Scenes", n: null });
  }
  const offset = columns.length - acts.length > 0 && columns[0].id === null && acts.length ? 1 : 0;
  const spanOf = (s) => getActs(s).map((i) => i + offset);

  // threads: data.thread or data.regular, else a chain of leads_to, else a shared flag, else "other"
  const threadKey = new Map();
  const comp = components(scenes, (s) => [
    ...G.outs(s, "leads_to").map((e) => e.b), ...G.ins(s, "leads_to").map((e) => e.a)].filter((x) => sceneSet.has(x)));
  for (const s of scenes) {
    const t = G.d(s, "thread") ?? G.d(s, "regular");
    if (typeof t === "string" && t) { threadKey.set(s, `t:${t}`); continue; }
    const c = comp.get(s);
    if (c.size > 1) { threadKey.set(s, `c:${[...c].sort()[0]}`); continue; }
    const p = G.nodes.get(s).p;
    const flag = Object.keys(p).filter((k) => /^d_[a-z][a-zA-Z0-9]*$/.test(k) && p[k] === true).map((k) => k.slice(2)).sort()[0];
    threadKey.set(s, flag ? `f:${flag}` : "o:");
  }
  const laneMap = new Map();
  for (const s of scenes) {
    const k = threadKey.get(s);
    if (!laneMap.has(k)) laneMap.set(k, []);
    laneMap.get(k).push(s);
  }
  const lanes = [...laneMap.entries()].map(([key, members]) => {
    const minCol = Math.min(...members.map((s) => col.get(s)));
    return { key, members, minCol, label: laneLabel(G, key, members, col), rank: laneRank(key) };
  }).sort((a, b) => a.rank - b.rank || a.minCol - b.minCol || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0) || (a.key < b.key ? -1 : 1));
  const laneOf = new Map();
  lanes.forEach((l, i) => l.members.forEach((s) => laneOf.set(s, i)));

  // slots: scenes of one row in one column stack, by beat, then id
  const place = new Map();
  const cell = new Map();
  for (const s of [...scenes].sort((a, b) => num(G.d(a, "beat")) - num(G.d(b, "beat")) || (a < b ? -1 : 1))) {
    const k = `${laneOf.get(s)}/${col.get(s)}`;
    const slot = cell.get(k) || 0;
    cell.set(k, slot + 1);
    place.set(s, { col: col.get(s), lane: laneOf.get(s), slot });
  }
  lanes.forEach((l, i) => { l.slots = Math.max(1, ...[...cell.entries()].filter(([k]) => k.startsWith(`${i}/`)).map(([, v]) => v)); });

  return { columns, lanes, place, acts, after, actCol: new Map(acts.map((a, i) => [a, i + offset])), spanOf, edges: storyEdges(G, place), needs: needsOf(G, scenes) };
}

function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }

function laneRank(key) {
  const flag = key.startsWith("f:") ? key.slice(2) : null;
  if (flag && FLAG_FIRST.includes(flag)) return 0;
  if (key.startsWith("t:") || key.startsWith("c:")) return 1;
  if (flag && FLAG_LAST.includes(flag)) return 4;
  if (flag) return 2;
  return 3;
}

function laneLabel(G, key, members, col) {
  const v = key.slice(2);
  if (key.startsWith("t:")) return G.has(v) ? G.name(v) : humanise(v);
  if (key.startsWith("f:")) return humanise(v);
  if (key === "o:") return "Other scenes";
  // a chain: the one character on stage in every scene of it, else its first scene
  const casts = members.map((s) => new Set(G.ins(s, "appears_in").filter((e) => G.kind(e.a) === "npc").map((e) => e.a)));
  const common = [...casts[0]].filter((n) => casts.every((c) => c.has(n))).sort();
  if (common.length === 1) return G.name(common[0]);
  const first = [...members].sort((a, b) => col.get(a) - col.get(b) || (a < b ? -1 : 1))[0];
  return G.name(first);
}

const humanise = (s) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase());

function components(ids, nb) {
  const out = new Map();
  for (const s of ids) {
    if (out.has(s)) continue;
    const c = new Set([s]);
    const stack = [s];
    while (stack.length) for (const x of nb(stack.pop())) if (!c.has(x)) { c.add(x); stack.push(x); }
    for (const x of c) out.set(x, c);
  }
  return out;
}

function longestPath(ids, next) {
  // depth-first, back edges ignored: cycles cannot loop
  const layer = new Map(ids.map((s) => [s, 0]));
  const order = [], state = new Map();
  const visit = (s) => {
    state.set(s, 1);
    for (const t of next(s)) if (!state.has(t)) visit(t);
    state.set(s, 2);
    order.push(s);
  };
  for (const s of ids) if (!state.has(s)) visit(s);
  order.reverse();
  const pos = new Map(order.map((s, i) => [s, i]));
  for (const s of order) for (const t of next(s)) if (pos.get(t) > pos.get(s)) layer.set(t, Math.max(layer.get(t), layer.get(s) + 1));
  return layer;
}

/** What each scene needs first: its requires edges, grouped by data.join (any one clue of a group opens it). */
function needsOf(G, scenes) {
  const out = new Map();
  for (const s of scenes) {
    const groups = new Map();
    const add = (c, join, short) => {
      const k = join || `_${c}`;
      if (!groups.has(k)) groups.set(k, { join, clues: [], short });
      const g = groups.get(k);
      if (!g.clues.includes(c)) g.clues.push(c);
      if (short && !g.short) g.short = short;
    };
    for (const e of G.outs(s, "requires")) add(e.b, e.p.d_join, null);
    for (const e of G.ins(s, "leads_to")) if (G.kind(e.a) === "clue") {
      const short = e.p[`d_short_${G.lang}`] || e.p.d_short_en || e.p.d_short;
      add(e.a, e.p.d_join, typeof short === "string" ? short : null);
    }
    if (groups.size) out.set(s, [...groups.values()].map((g) => ({ ...g, clues: g.clues.sort() })));
  }
  return out;
}

function needsText(G, needs) {
  if (!needs) return "";
  const n = needs.reduce((k, g) => k + g.clues.length, 0);
  if (needs.length === 1 && needs[0].join && n > 1) return `needs 1 of ${n} clues`;
  return n === 1 ? "needs a clue" : `needs ${needs.length === 1 ? n : needs.length} clues`;
}

function storyEdges(G, place) {
  const drawn = (id) => place.has(id) || G.kind(id) === "act";
  const edges = [];
  for (const e of G.edges) {
    if (e.type !== "leads_to") continue;
    const ka = G.kind(e.a), kb = G.kind(e.b);
    if (!(ka === "scene" || ka === "act") || kb !== "scene" || !drawn(e.a) || !drawn(e.b)) continue;
    const pre = e.p.gm_precondition;
    const flow = e.p.d_flow;
    const gated = !!pre || G.outs(e.b, "requires").length > 0 || G.ins(e.b, "leads_to").some((x) => G.kind(x.a) === "clue");
    const label = [e.p[`d_label_${G.lang}`] || e.p.d_label, pre && !String(pre).startsWith("join:") ? `if: ${pre}` : null].filter(Boolean).join(" · ");
    edges.push({ a: e.a, b: e.b, type: gated && ka === "scene" ? "gated" : "next", optional: flow === "optional", label });
  }
  // derived: a scene that reveals a clue another scene needs
  const opens = new Map();
  for (const s of place.keys()) {
    const need = new Set([...G.outs(s, "requires").map((e) => e.b), ...G.ins(s, "leads_to").filter((e) => G.kind(e.a) === "clue").map((e) => e.a)]);
    for (const c of [...need].sort()) for (const r of G.ins(c, "reveals")) {
      if (r.a === s || !place.has(r.a)) continue;
      const k = `${r.a}>${s}`;
      if (!opens.has(k)) opens.set(k, { a: r.a, b: s, type: "opens", clues: [] });
      opens.get(k).clues.push(c);
    }
  }
  for (const o of [...opens.values()].sort((x, y) => (x.a + x.b < y.a + y.b ? -1 : 1))) edges.push({ ...o, label: o.clues.map((c) => G.name(c)).join(", ") });
  return edges.sort((x, y) => order(x.type) - order(y.type) || (x.a < y.a ? -1 : x.a > y.a ? 1 : x.b < y.b ? -1 : x.b > y.b ? 1 : 0));
}
const order = (t) => STORY_EDGES.findIndex(([k]) => k === t);

// --------------------------------------------------------------- layout --

export const CARD = { w: 184, h: 70 };
const SLOT_GAP = 12, LABEL_W = 124, HEADER_H = 58, MARGIN = 22, TRACK = 7, GUTTER_MIN = 44, GAP_MIN = 26;
const PLUS_H = 24;   // edit mode: the "+ scene" row at the foot of each thread

/**
 * Coordinates for every scene and act header, and a polyline for every edge. `edit`: leave a row
 * at the foot of each thread for its "+ scene" buttons (one per act column).
 */
export function layoutStory(G, model, { positions = null, edit = false } = {}) {
  if (positions) return layoutPositioned(G, model, positions);
  const { columns, lanes, place, actCol } = model;
  const L = lanes.length, C = columns.length;
  const edges = model.edges.filter((e) => place.has(e.a) && place.has(e.b));
  const at = (id) => place.has(id) ? { ...place.get(id), header: false } : { col: actCol.get(id), lane: -1, slot: 0, header: true };

  // 1. which gutters (between columns) and gaps (between rows) each edge passes through
  const routes = edges.map((e, i) => {
    const s = at(e.a), t = at(e.b);
    let kind;
    if (t.col === s.col + 1) kind = "z";
    else if (t.col === s.col) kind = "same";
    else kind = "long";
    let gap = null;
    if (kind === "long") gap = s.lane === t.lane ? t.lane + 1 : s.lane < t.lane ? t.lane : t.lane + 1;
    return { e, i, s, t, kind, gap, g1: s.col, g2: t.col - 1 };
  });

  // 2. gap tracks (horizontal runs), by the gutters they span
  const gapTracks = new Map();
  for (const r of routes.filter((r) => r.kind === "long").sort((a, b) => Math.min(a.g1, a.g2) - Math.min(b.g1, b.g2) || a.i - b.i)) {
    const lo = Math.min(r.g1, r.g2), hi = Math.max(r.g1, r.g2);
    r.gapTrack = assign(gapTracks, r.gap, lo, hi);
  }
  const gapH = (g) => Math.max(GAP_MIN, ((gapTracks.get(g) || []).length) * TRACK + 18);
  const plusH = edit ? PLUS_H + SLOT_GAP : 0;
  const laneH = (l) => lanes[l].slots * CARD.h + (lanes[l].slots - 1) * SLOT_GAP + plusH;
  const gapTop = [], laneTop = [];
  let y = MARGIN + HEADER_H;
  for (let l = 0; l <= L; l++) {
    gapTop[l] = y;
    y += gapH(l);
    if (l < L) { laneTop[l] = y; y += laneH(l); }
  }
  const height = y + MARGIN;
  const cardY = (p) => p.header ? MARGIN : laneTop[p.lane] + p.slot * (CARD.h + SLOT_GAP);
  const gapY = (g, k) => { const n = (gapTracks.get(g) || []).length; return gapTop[g] + (gapH(g) - n * TRACK) / 2 + k * TRACK + TRACK / 2; };

  // 3. ports: edges leaving a card spread down its right side, entering ones down its left side
  const ports = new Map();
  const portKey = (id, side) => `${id}|${side}`;
  const push = (id, side, r, otherY) => { const k = portKey(id, side); if (!ports.has(k)) ports.set(k, []); ports.get(k).push({ r, otherY }); };
  for (const r of routes) {
    const sy = cardY(r.s) + CARD.h / 2, ty = cardY(r.t) + CARD.h / 2;
    push(r.e.a, "R", r, ty);
    push(r.e.b, r.kind === "same" ? "R" : "L", r, sy);
  }
  const portY = new Map();
  for (const [k, list] of ports) {
    const [id] = k.split("|");
    const p = at(id);
    const top = cardY(p), h = p.header ? HEADER_H - 12 : CARD.h;
    list.sort((a, b) => a.otherY - b.otherY || a.r.i - b.r.i);
    list.forEach((x, j) => portY.set(`${k}|${x.r.i}`, top + (h * (j + 1)) / (list.length + 1)));
  }
  for (const r of routes) {
    r.sy = portY.get(`${r.e.a}|R|${r.i}`);
    r.ty = portY.get(`${r.e.b}|${r.kind === "same" ? "R" : "L"}|${r.i}`);
  }

  // 4. gutter tracks (vertical runs), by the y they span
  const gutTracks = new Map();
  const vRuns = [];
  for (const r of routes) {
    if (r.kind === "long") {
      const hy = gapY(r.gap, r.gapTrack);
      vRuns.push({ r, which: 1, g: r.g1, y1: r.sy, y2: hy });
      vRuns.push({ r, which: 2, g: r.g2, y1: hy, y2: r.ty });
    } else vRuns.push({ r, which: 1, g: r.g1, y1: r.sy, y2: r.ty });
  }
  for (const v of vRuns.sort((a, b) => a.g - b.g || Math.min(a.y1, a.y2) - Math.min(b.y1, b.y2) || a.r.i - b.r.i)) {
    if (Math.abs(v.y1 - v.y2) < 0.5) { v.track = null; continue; }
    v.track = assign(gutTracks, v.g, Math.min(v.y1, v.y2) - 3, Math.max(v.y1, v.y2) + 3);
  }
  const gutW = (g) => Math.max(GUTTER_MIN, ((gutTracks.get(g) || []).length) * TRACK + 22);
  const colX = [];
  let x = MARGIN + LABEL_W + gutW(-1);
  for (let c = 0; c < C; c++) { colX[c] = x; x += CARD.w + gutW(c); }
  const width = x + MARGIN - Math.max(0, gutW(C - 1) - GUTTER_MIN);
  const gutLeft = (g) => (g < 0 ? MARGIN + LABEL_W : colX[g] + CARD.w);
  const trackX = (g, k) => {
    const n = (gutTracks.get(g) || []).length;
    if (k === null) return gutLeft(g) + gutW(g) / 2;
    return gutLeft(g) + (gutW(g) - n * TRACK) / 2 + k * TRACK + TRACK / 2;
  };

  // 5. the polylines
  const runOf = (r, which) => vRuns.find((v) => v.r === r && v.which === which);
  const paths = routes.map((r) => {
    const sx = colX[r.s.col] + CARD.w, tx = r.kind === "same" ? colX[r.t.col] + CARD.w : colX[r.t.col];
    let pts;
    if (r.kind === "long") {
      const hy = gapY(r.gap, r.gapTrack);
      const x1 = trackX(r.g1, runOf(r, 1).track), x2 = trackX(r.g2, runOf(r, 2).track);
      pts = [[sx, r.sy], [x1, r.sy], [x1, hy], [x2, hy], [x2, r.ty], [tx, r.ty]];
    } else {
      const x1 = trackX(r.g1, runOf(r, 1).track);
      pts = [[sx, r.sy], [x1, r.sy], [x1, r.ty], [tx, r.ty]];
    }
    return { ...r.e, pts: simplify(pts) };
  });

  const nodes = {};
  for (const [id, p] of place) nodes[id] = { x: colX[p.col], y: cardY({ ...p, header: false }), w: CARD.w, h: CARD.h };
  const headers = columns.map((c, i) => ({ ...c, x: colX[i], y: MARGIN, w: CARD.w, h: HEADER_H - 12 }));
  const bands = lanes.map((l, i) => ({ label: l.label, key: l.key, y: laneTop[i] - 8, h: laneH(i) + 16, count: l.members.length }));
  const gaps = gapTop.map((t, g) => t + gapH(g) / 2);   // the free rows between the bands, where labels fit
  // with acts: one in every act column of every row; without (the columns are steps): one per row,
  // under its last scene, for the scene that comes next
  const plusAt = (i, j, after) => ({ lane: i, col: j, after, x: colX[j], y: laneTop[i] + laneH(i) - PLUS_H, w: CARD.w, h: PLUS_H });
  const plus = !edit ? [] : model.acts.length ? lanes.flatMap((l, i) => columns.map((c, j) => plusAt(i, j)))
    : lanes.map((l, i) => {
      const last = [...l.members].sort((a, b) => place.get(b).col - place.get(a).col || place.get(b).slot - place.get(a).slot)[0];
      return l.key.startsWith("c:") ? plusAt(i, place.get(last).col, last) : plusAt(i, 0);
    });
  return { mode: "lanes", width, height, nodes, headers, bands, paths, gaps, plus, colX, gutter: GUTTER_MIN, labelW: LABEL_W, margin: MARGIN };
}

/** Interval colouring: the lowest track in `bucket` free over [lo, hi]. */
function assign(map, bucket, lo, hi) {
  if (!map.has(bucket)) map.set(bucket, []);
  const tracks = map.get(bucket);
  for (let k = 0; k < tracks.length; k++) {
    if (tracks[k].every(([a, b]) => hi < a || lo > b)) { tracks[k].push([lo, hi]); return k; }
  }
  tracks.push([[lo, hi]]);
  return tracks.length - 1;
}

function simplify(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i], q = out[out.length - 1];
    if (Math.abs(p[0] - q[0]) < 0.5 && Math.abs(p[1] - q[1]) < 0.5) continue;
    if (out.length >= 2) {
      const o = out[out.length - 2];
      if ((Math.abs(o[0] - q[0]) < 0.5 && Math.abs(q[0] - p[0]) < 0.5) || (Math.abs(o[1] - q[1]) < 0.5 && Math.abs(q[1] - p[1]) < 0.5)) { out[out.length - 1] = p; continue; }
    }
    out.push(p);
  }
  return out;
}

/** Whether most acts and scenes carry layout x/y (gm-central's positions). */
export function storyPositions(G) {
  const ids = [...G.ofKind("act"), ...G.ofKind("scene")];
  const pos = {};
  for (const id of ids) {
    const p = G.nodes.get(id).p;
    if (typeof p.layout_x === "number" && typeof p.layout_y === "number") pos[id] = [p.layout_x, p.layout_y];
  }
  return ids.length && Object.keys(pos).length >= Math.ceil(ids.length * 0.8) ? pos : null;
}

function layoutPositioned(G, model, positions) {
  const ids = Object.keys(positions).sort();
  // the smallest scale at which no two cards overlap
  let s = 1;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const [ax, ay] = positions[ids[i]], [bx, by] = positions[ids[j]];
    const dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
    const need = Math.min(dx > 0 ? (CARD.w + 110) / dx : Infinity, dy > 0 ? (CARD.h + 60) / dy : Infinity);
    if (Number.isFinite(need)) s = Math.max(s, need);
  }
  s = Math.min(s, 50);
  const xs = ids.map((id) => positions[id][0]), ys = ids.map((id) => positions[id][1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const nodes = {};
  for (const id of ids) nodes[id] = { x: MARGIN + (positions[id][0] - x0) * s, y: MARGIN + (positions[id][1] - y0) * s, w: CARD.w, h: CARD.h };
  // scenes with no position: a row below
  let maxY = Math.max(...Object.values(nodes).map((n) => n.y + n.h));
  let k = 0;
  for (const id of [...model.place.keys()].sort()) if (!nodes[id]) nodes[id] = { x: MARGIN + (k++) * (CARD.w + 28), y: maxY + 40, w: CARD.w, h: CARD.h };
  const edges = [...model.edges];
  for (const e of G.edges) if (e.type === "leads_to" && G.kind(e.a) === "act" && G.kind(e.b) === "act" && nodes[e.a] && nodes[e.b]) edges.push({ a: e.a, b: e.b, type: "next", label: "" });
  const paths = edges.filter((e) => nodes[e.a] && nodes[e.b]).map((e) => {
    const a = nodes[e.a], b = nodes[e.b];
    if (b.x >= a.x + a.w) {
      // forward: right side to left side, in the upper half
      const sx = a.x + a.w, sy = a.y + a.h * 0.38, tx = b.x, ty = b.y + b.h * 0.38, dx = Math.max(40, (tx - sx) / 2);
      return { ...e, curve: [[sx, sy], [sx + dx, sy], [tx - dx, ty], [tx, ty]] };
    }
    // backward: from the bottom, under the cards, into the bottom
    const sx = a.x + a.w * 0.4, sy = a.y + a.h, tx = b.x + b.w * 0.6, ty = b.y + b.h, dy = 60;
    return { ...e, curve: [[sx, sy], [sx, Math.max(sy, ty) + dy], [tx, Math.max(sy, ty) + dy], [tx, ty]] };
  });
  const all = Object.values(nodes);
  const width = Math.max(...all.map((n) => n.x + n.w)) + MARGIN + 40, height = Math.max(...all.map((n) => n.y + n.h)) + MARGIN + 20;
  // how a point of the drawing maps back to the author's coordinates (dragging a card in edit mode)
  return { mode: "positions", width, height, nodes, headers: [], bands: [], paths, plus: [], labelW: 0, margin: MARGIN, origin: { x0, y0, s } };
}

// ------------------------------------------------------------------ SVG --

function roundedPath(pts, r = 7) {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(x - px, y - py), l2 = Math.hypot(nx - x, ny - y);
    const k = Math.min(r, l1 / 2, l2 / 2);
    const ax = x - ((x - px) / l1) * k, ay = y - ((y - py) / l1) * k;
    const bx = x + ((nx - x) / l2) * k, by = y + ((ny - y) / l2) * k;
    d += ` L${ax},${ay} Q${x},${y} ${bx},${by}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L${last[0]},${last[1]}`;
}

/** Where a label may sit on an edge: along its horizontal runs first (longest first), then its vertical ones. */
function labelSpots(p, gaps = []) {
  if (p.curve) {
    const [a, b, c, d] = p.curve, m = [(a[0] + 3 * b[0] + 3 * c[0] + d[0]) / 8, (a[1] + 3 * b[1] + 3 * c[1] + d[1]) / 8];
    return [0, -18, 18, -36, 36, -54, 54].map((o) => [m[0], m[1] + o]);
  }
  const segs = [];
  for (let i = 1; i < p.pts.length; i++) {
    const [x1, y1] = p.pts[i - 1], [x2, y2] = p.pts[i];
    segs.push({ x1, y1, x2, y2, h: Math.abs(y1 - y2) < 0.5, len: Math.hypot(x2 - x1, y2 - y1) });
  }
  segs.sort((a, b) => (b.h - a.h) || b.len - a.len);
  const spots = [];
  for (const s of segs) for (const f of [0.5, 0.3, 0.7, 0.15, 0.85]) spots.push([s.x1 + (s.x2 - s.x1) * f, s.y1 + (s.y2 - s.y1) * f]);
  // where a vertical run crosses a free row between bands
  for (const s of segs.filter((x) => !x.h)) for (const y of gaps) if (y > Math.min(s.y1, s.y2) && y < Math.max(s.y1, s.y2)) spots.push([s.x1, y]);
  return spots;
}
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * The drawing. ui: {sel, near:Set, show:{next,gated,opens}, issues:Map id->[issues], fold:Map id->state}.
 */
export function storySVG(G, model, lay, ui) {
  const focus = !!ui.sel;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" class="story" width="${lay.width}" height="${lay.height}" viewBox="0 0 ${lay.width} ${lay.height}" role="group" aria-label="Story: acts left to right, one row per thread of scenes">`);
  out.push(`<defs>${["next", "gated", "opens", "hot"].map((k) => `<marker id="m-${k}" class="mk mk-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z"/></marker>`).join("")}</defs>`);
  // rows
  lay.bands.forEach((b, i) => {
    const plus = (lay.plus || []).filter((p) => p.lane === i).map((p) => {
      const c = model.columns[p.col];
      const where = `${c.id ? `${c.n != null ? `act ${c.n}` : c.label}` : c.label.toLowerCase()}, row ${b.label}`;
      const attrs = p.after ? `data-after="${esc(p.after)}"` : `data-lane="${i}" data-col="${p.col}"`;
      return `<g class="plus" data-new="scene" ${attrs} tabindex="0" role="button" aria-label="${esc(p.after ? `Add the scene after ${G.name(p.after)}` : `Add a scene: ${where}`)}" transform="translate(${p.x},${p.y})">` +
        `<rect width="${p.w}" height="${p.h}" rx="7"/><text x="${p.w / 2}" y="${p.h / 2 + 4.5}">${p.after ? "+ next scene" : "+ scene"}</text></g>`;
    }).join("");
    out.push(`<g class="lane${i % 2 ? " odd" : ""}"><rect class="lane-bg" x="${lay.margin}" y="${b.y}" width="${lay.width - 2 * lay.margin}" height="${b.h}" rx="10"/>` +
      wrap(b.label, 14, 2).map((l, j) => `<text class="lane-name" x="${lay.margin + 12}" y="${b.y + 24 + j * 17}">${esc(l)}</text>`).join("") +
      `<text class="lane-count" x="${lay.margin + 12}" y="${b.y + 24 + Math.min(2, wrap(b.label, 14, 2).length) * 17}">${b.count} scene${b.count > 1 ? "s" : ""}</text>${plus}</g>`);
  });
  // column heads
  for (const h of lay.headers) {
    const isAct = !!h.id;
    const cls = isAct ? nodeClass(G, h.id, ui, "act") : "colhead";
    out.push(`<g class="${cls} hdr"${isAct ? ` data-id="${esc(h.id)}" data-kind="act" tabindex="0" role="button" aria-label="${esc("Act: " + h.label)}"` : ""} transform="translate(${h.x},${h.y})">` +
      `<rect class="hdr-bg" width="${h.w}" height="${h.h}" rx="8"/>` +
      `<text class="hdr-n" x="12" y="17">${isAct && h.n != null ? `ACT ${esc(h.n)}` : ""}</text>` +
      `<text class="hdr-name" x="12" y="37">${esc(wrap(h.label, 22, 1)[0])}</text>` +
      (isAct ? issueSvg(ui.issues.get(h.id), h.w) + foldSvg(ui.fold.get(h.id), h.w) : "") + (isAct && ui.edit ? handleSvg(h.id, h.w, h.h) : "") + `</g>`);
  }
  // edges
  const hotEdges = [];
  for (const p of lay.paths) {
    const hot = focus && (p.a === ui.sel || p.b === ui.sel || (ui.near.has(p.a) && ui.near.has(p.b)));
    if (!ui.show[p.type] && !(p.type === "opens" && hot)) continue;
    const dim = focus && !hot;
    const d = p.curve ? `M${p.curve[0]} C${p.curve[1]} ${p.curve[2]} ${p.curve[3]}` : roundedPath(p.pts);
    out.push(`<path class="edge e-${p.type}${p.optional ? " optional" : ""}${hot ? " hot" : ""}${dim ? " dim" : ""}" data-a="${esc(p.a)}" data-b="${esc(p.b)}" data-type="${p.type}" d="${d}" marker-end="url(#m-${hot ? "hot" : p.type})"><title>${esc(edgeTitle(G, p))}</title></path>`);
    if (hot) hotEdges.push(p);
  }
  // cards
  for (const [id, n] of Object.entries(lay.nodes)) {
    const kind = G.kind(id);
    const name = wrap(G.name(id), 23, 2);
    const span = model.spanOf ? model.spanOf(id) : [];
    const meta = [];
    if (model.after && model.after.has(id)) meta.push("after the last act");
    if (kind === "scene" && span.length > 1) meta.push(`can be in ${spanWord(model)} ${spanText(span.map((i) => colNumber(model, i)))}`);
    const nd = model.needs.get(id);
    if (nd) meta.push(needsText(G, nd));
    if (kind === "act") meta.push("act");
    out.push(`<g class="${nodeClass(G, id, ui, kind)}" data-id="${esc(id)}" data-kind="${esc(kind)}" tabindex="0" role="button" aria-label="${esc(kindLabel(kind) + ": " + G.name(id))}" transform="translate(${n.x},${n.y})">` +
      `<rect class="card" width="${n.w}" height="${n.h}" rx="8"/><rect class="stripe" width="6" height="${n.h}" rx="3"/>` +
      name.map((l, j) => `<text class="name" x="16" y="${22 + j * 18}">${esc(l)}</text>`).join("") +
      (nd ? `<g class="lock" transform="translate(16,${n.h - 21})">${LOCK}</g>` : "") +
      (meta.length ? `<text class="meta" x="${nd ? 31 : 16}" y="${n.h - 10}">${esc(meta.join(" · "))}</text>` : "") +
      (G.gmOnly(id) && !ui.allGm ? `<g class="gm-pill" transform="translate(${n.w - 64},${n.h - 22})"><rect width="56" height="16" rx="8"/><text x="28" y="12">GM ONLY</text></g>` : "") +
      issueSvg(ui.issues.get(id), n.w) + foldSvg(ui.fold.get(id), n.w) + (ui.edit ? handleSvg(id, n.w, n.h) : "") + `</g>`);
  }
  // labels of the focused edges, on top, kept off each other and off the cards in focus
  const cards = Object.values(lay.nodes);
  const focused = Object.entries(lay.nodes).filter(([id]) => id === ui.sel || ui.near.has(id)).map(([, n]) => n);
  const labels = [];
  for (const p of hotEdges) {
    // the clue on a dotted line; the cards already say what a solid or dashed one means
    const text = p.type === "opens" ? `gives ${p.label}` : p.label;
    if (!text) continue;
    const t = text.length > 46 ? text.slice(0, 45) + "…" : text;
    const w = t.length * 6.6 + 16;
    const spots = labelSpots(p, lay.gaps);
    const box = ([x, y]) => ({ x: x - w / 2, y: y - 11, w, h: 20 });
    // off every card if it can, else off the cards in focus, and never on another label
    const free = (s, avoid) => !labels.some((b) => overlap(box(s), b)) && !avoid.some((b) => overlap(box(s), b));
    const [lx, ly] = spots.find((s) => free(s, cards)) || spots.find((s) => free(s, focused)) || spots[0];
    labels.push(box([lx, ly]));
    out.push(`<g class="edge-label" transform="translate(${lx},${ly})"><rect x="${-w / 2}" y="-11" width="${w}" height="20" rx="10"/><text y="4">${esc(t)}</text></g>`);
  }
  out.push("</svg>");
  return out.join("");
}

function spanWord(model) { return model.acts.length ? "acts" : "steps"; }
function colNumber(model, i) { const c = model.columns[i]; return c && c.n != null ? c.n : i + 1; }

function edgeTitle(G, p) {
  const words = { next: "then", gated: "then, once a clue is found,", opens: "reveals a clue that opens" }[p.type];
  return `${G.name(p.a)} ${words} ${G.name(p.b)}${p.label ? ` (${p.label})` : ""}`;
}

function nodeClass(G, id, ui, kind) {
  const c = ["node", kindClass(kind)];
  if (G.gmOnly(id) && !ui.allGm) c.push("gm");
  if (ui.sel === id) c.push("sel");
  else if (ui.sel && ui.near.has(id)) c.push("near");
  else if (ui.sel) c.push("dim");
  return c.join(" ");
}

/** Edit mode: the round handle on a card's right edge that a link is dragged from. */
function handleSvg(id, w, h) {
  return `<g class="handle" data-handle="${esc(id)}" transform="translate(${w},${h / 2})"><title>Drag to another card to link them, or click to choose</title><circle class="handle-hit" r="13"/><circle r="7"/><circle class="handle-dot" r="2.5"/></g>`;
}

function issueSvg(list, w) {
  if (!list || !list.length) return "";
  const sev = list.some((i) => i.severity === "error") ? "error" : list.some((i) => i.severity === "warning") ? "warning" : "info";
  return `<g class="issue-mark sev-${sev}" transform="translate(${w - 14},0)"><title>${esc(list.map((i) => i.detail).join("\n"))}</title><circle r="11"/><text y="4">${sev === "info" ? "i" : "!"}</text></g>`;
}

function foldSvg(state, w) {
  if (!state) return "";
  const word = { resolved: "played", seen: "seen", revealed: "found", given: "given" }[state] || state;
  return `<g class="fold-mark" transform="translate(${w - 92},-8)"><rect width="60" height="16" rx="8"/><text x="30" y="12">✓ ${esc(word)}</text></g>`;
}

export const LOCK = `<path d="M2.5 5.5V4a3 3 0 0 1 6 0v1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="0.5" y="5.5" width="10" height="7" rx="1.6" fill="currentColor"/>`;
const lockGlyph = () => `<svg class="lock" width="11" height="13" viewBox="0 0 11 13" aria-hidden="true">${LOCK}</svg> `;

// -------------------------------------------------------------- outline --

/** The Story lens as a list: acts, then the scenes of each row, with what each needs. */
export function storyOutline(G, model, ui) {
  const out = [`<div class="outline">`];
  const byCol = model.columns.map(() => []);
  for (const [id, p] of model.place) byCol[p.col].push({ id, ...p });
  model.columns.forEach((c, i) => {
    const items = byCol[i].sort((a, b) => a.lane - b.lane || a.slot - b.slot);
    out.push(`<section class="o-col${c.id ? "" : " no-act"}"${c.id ? ` data-card="1"` : ""}>`);
    out.push(`<h3>${c.id ? `<button type="button" class="o-act ${ui.sel === c.id ? "sel" : ""}" data-sel="${esc(c.id)}" data-id="${esc(c.id)}">${c.n != null ? `<span class="o-n">Act ${esc(c.n)}</span>` : ""}${esc(c.label)}</button>${issueBadge(ui.issues.get(c.id))}` : esc(c.label)}</h3>`);
    if (!items.length) out.push(`<p class="hint">No scene starts here.</p>`);
    const plus = (lane) => (ui.edit ? `<li class="o-plus">${newBtn("scene", model.acts.length ? "scene in this row" : "next scene in this row", { col: i, lane }, "soft")}</li>` : "");
    let lane = null;
    for (const it of items) {
      if (it.lane !== lane) {
        if (lane !== null) out.push(`${plus(lane)}</ul>`);
        lane = it.lane;
        out.push(`<h4 class="o-lane">${esc(model.lanes[lane].label)}</h4><ul class="o-list">`);
      }
      const span = model.spanOf(it.id);
      const nd = model.needs.get(it.id);
      const cls = ["o-scene", "node-row"];
      if (ui.sel === it.id) cls.push("sel"); else if (ui.sel && ui.near.has(it.id)) cls.push("near");
      out.push(`<li class="${cls.join(" ")}" data-id="${esc(it.id)}"><button type="button" class="o-name k-scene${G.gmOnly(it.id) ? " gm" : ""}" data-sel="${esc(it.id)}">${esc(G.name(it.id))}</button>` +
        (G.gmOnly(it.id) ? `<span class="gm-mark">GM ONLY</span>` : "") + issueBadge(ui.issues.get(it.id)) + (ui.edit ? handle(G, it.id) : "") +
        (ui.fold.get(it.id) ? `<span class="fold-chip">✓ ${esc({ resolved: "played", seen: "seen" }[ui.fold.get(it.id)] || ui.fold.get(it.id))}</span>` : "") +
        (span.length > 1 ? `<span class="o-meta">can be in ${spanWord(model)} ${esc(spanText(span.map((k) => colNumber(model, k))))}</span>` : "") +
        (nd ? `<div class="o-needs">${lockGlyph()}Needs ${nd.map((g) => `${g.clues.length > 1 && g.join ? "one of: " : ""}${g.clues.map((c) => {
          const where = G.ins(c, "reveals").map((e) => e.a).filter((x) => G.kind(x) === "scene");
          return `<button type="button" class="link" data-sel="${esc(c)}">${esc(G.name(c))}</button>${where.length ? ` <span class="o-where">(found in ${where.map((w) => `<button type="button" class="link" data-sel="${esc(w)}">${esc(G.name(w))}</button>`).join(", ")})</span>` : ""}`;
        }).join(" or ")}`).join("; ")}</div>` : "") + `</li>`);
    }
    if (lane !== null) out.push(`${plus(lane)}</ul>`);
    if (ui.edit && c.id) out.push(`<p class="o-tools">${newBtn("scene", "scene in this act", { col: i })}</p>`);
    out.push(`</section>`);
  });
  out.push(`</div>`);
  return out.join("");
}
