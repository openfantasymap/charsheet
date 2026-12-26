// The graph the lenses draw: nodes and edges for one audience, read from Relate, with indexes.
// DOM-free, so tests/web_smoke.mjs can run it under Node.
//
// The players' graph is built from rows that never carry a gm_* or play_* property (queries.js,
// graphNodesPlayers / graphEdgesPlayers): what is not in the rows cannot reach the page.
import { Q } from "./queries.js";

const kvToProps = (kv) => Object.fromEntries(kv);

/** Run the graph queries for `audience` ("gm" or "players") and index the result. */
export function readGraph(q, { audience, lang, known }) {
  const p = { lang, known };
  const players = audience !== "gm";
  const nodeRows = players ? q(Q.graphNodesPlayers, p).map((r) => kvToProps(r.kv)) : q(Q.graphNodesGM, p).map((r) => r.p);
  const edgeRows = players
    ? q(Q.graphEdgesPlayers, p).map((r) => ({ a: r.a, b: r.b, type: r.type, p: kvToProps(r.kv) }))
    : q(Q.graphEdgesGM, p).map((r) => ({ a: r.a, b: r.b, type: r.type, p: r.p }));
  return buildGraph(nodeRows, edgeRows, { lang, audience });
}

export function buildGraph(nodeRows, edgeRows, { lang = "en", audience = "gm" } = {}) {
  const nodes = new Map();
  for (const p of nodeRows) nodes.set(p.id, { id: p.id, kind: p.kind, p });
  const edges = [];
  const out = new Map(), inn = new Map();
  for (const n of nodes.keys()) { out.set(n, []); inn.set(n, []); }
  for (const e of edgeRows) {
    if (!nodes.has(e.a) || !nodes.has(e.b)) continue;
    const x = { a: e.a, b: e.b, type: e.type, p: e.p || {} };
    edges.push(x);
    out.get(e.a).push(x);
    inn.get(e.b).push(x);
  }
  const G = {
    lang, audience, nodes, edges, out, in: inn,
    has: (id) => nodes.has(id),
    kind: (id) => nodes.get(id)?.kind,
    /** the node's name in the current language */
    name: (id) => { const p = nodes.get(id)?.p || {}; return p[`name_${lang}`] || p.name_en || firstLocalised(p, "name_") || id; },
    /** a data field: d_<key>_<lang>, d_<key>_en, or d_<key> */
    d: (id, key) => field(nodes.get(id)?.p, "d_", key, lang),
    gm: (id, key) => field(nodes.get(id)?.p, "gm_", key, lang),
    ofKind: (kind) => [...nodes.values()].filter((n) => n.kind === kind).map((n) => n.id).sort(),
    outs: (id, type) => (out.get(id) || []).filter((e) => !type || e.type === type),
    ins: (id, type) => (inn.get(id) || []).filter((e) => !type || e.type === type),
    gmOnly: (id) => nodes.get(id)?.p.visibility === "gm",
    /** every node one edge away, any type */
    around: (id) => {
      const s = new Set();
      for (const e of out.get(id) || []) s.add(e.b);
      for (const e of inn.get(id) || []) s.add(e.a);
      return s;
    },
  };
  return G;
}

function firstLocalised(p, prefix) {
  const k = Object.keys(p).sort().find((k) => k.startsWith(prefix));
  return k ? p[k] : undefined;
}

export function field(p, ns, key, lang) {
  if (!p) return undefined;
  for (const k of [`${ns}${key}_${lang}`, `${ns}${key}_en`, `${ns}${key}`]) if (p[k] !== undefined && p[k] !== null) return p[k];
  return undefined;
}

/** Acts in play order: data.n, then the leads_to chain between acts, then id. */
export function orderedActs(G) {
  const acts = G.ofKind("act");
  const rank = new Map(acts.map((a) => [a, 0]));
  for (let pass = 0; pass < acts.length; pass++) {
    let moved = false;
    for (const a of acts) for (const e of G.outs(a, "leads_to")) {
      if (G.kind(e.b) === "act" && rank.get(e.b) < rank.get(a) + 1 && rank.get(a) + 1 < acts.length) { rank.set(e.b, rank.get(a) + 1); moved = true; }
    }
    if (!moved) break;
  }
  const num = (a) => { const n = Number(G.d(a, "n")); return Number.isFinite(n) ? n : Infinity; };
  return acts.sort((x, y) => num(x) - num(y) || rank.get(x) - rank.get(y) || (x < y ? -1 : 1));
}

/** The three clue count of a secret, as the check counts it (checks.py three_clue_rule). */
export function clueCount(G, secret) {
  const src = new Map();
  for (const e of G.ins(secret)) {
    if (e.type !== "points_to" && e.type !== "reveals") continue;
    const k = G.kind(e.a);
    if (k === "secret") continue;
    src.set(e.a, k);
  }
  const rules = [...src.values()].filter((k) => k === "check").length;
  return { clues: src.size - rules, rules, sources: [...src.keys()] };
}

/** Whether a secret is one the three clue rule applies to: discoverable, no parts of its own. */
export function discoverable(G, secret) {
  const vis = G.nodes.get(secret)?.p.visibility;
  return vis !== "gm" && !G.ins(secret, "part_of").some((e) => G.kind(e.a) === "secret");
}

/** Text with [[node-id]] / [[node-id|words]] links split into parts. */
export function linkParts(text) {
  const parts = [];
  const re = /\[\[([a-z0-9][a-z0-9._-]*)(?:\|([^\]]+))?\]\]/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ id: m[1], text: m[2] || m[1] });
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
