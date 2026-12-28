// Load an ofm-adventure/1 document into an in-memory Relate (WASM) database, with the same flat
// properties the Python store uses (adventure_graph/model.py: flatten_node, flatten_edge).
// Used by app.js in the browser and by tests/web_smoke.mjs under Node.

export const KINDS = {
  act: "Act", scene: "Scene", location: "Location", npc: "NPC", faction: "Faction", clue: "Clue",
  secret: "Secret", item: "Item", handout: "Handout", map: "Map", pregen: "Pregen", hook: "Hook",
  lever: "Lever", clock: "Clock", tracker: "Tracker", asset: "Asset", honour: "Honour", ruleset: "Ruleset", check: "Check",
  statblock: "Statblock",
};
const ident = (s) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) throw new Error(`unexpected identifier ${s}`);
  return s;
};
export const labelOf = (kind) => KINDS[kind] || kind.charAt(0).toUpperCase() + kind.slice(1);
const CORE = ["id", "kind", "visibility", "visible_to", "disclosure", "system", "tags"];

function flatFields(ns, fields, out) {
  for (const [k, v] of Object.entries(fields || {})) {
    if (v && typeof v === "object" && !Array.isArray(v)) for (const [l, s] of Object.entries(v)) out[`${ns}_${k}_${l}`] = s;
    else out[`${ns}_${k}`] = v;
  }
}

export function flattenNode(n) {
  const p = {};
  for (const k of CORE) if (n[k] !== undefined && n[k] !== null) p[k] = n[k];
  if (p.visibility === undefined) p.visibility = "gm";
  if (p.visibility !== "gm" && p.disclosure === undefined) p.disclosure = "revealed";
  for (const [l, s] of Object.entries(n.name || {})) p[`name_${l}`] = s;
  for (const [l, s] of Object.entries(n.text || {})) p[`text_${l}`] = s;
  for (const [k, v] of Object.entries(n.layout || {})) p[`layout_${k}`] = v;
  flatFields("d", n.data, p);
  flatFields("gm", n.gm, p);
  flatFields("play", n.play, p);
  if (n.sheet && typeof n.sheet === "object") {
    // 1.3: what the lenses and the checks need of a sheet. Its `data` stays in the document: the
    // viewer never reads it (its format is the application's), so it is in no query's rows.
    if (n.sheet.template) p.sheet_template = n.sheet.template;
    if (n.sheet.ruleset) p.sheet_ruleset = n.sheet.ruleset;
    p.sheet_visibility = n.sheet.visibility || (n.kind === "pregen" ? "players" : "gm");
  }
  for (const [k, v] of Object.entries(n.provenance || {})) p[`prov_${k}`] = v;
  return p;
}

export function flattenEdge(e) {
  const p = { visibility: e.visibility || "gm" };
  if (e.id) p.id = e.id;
  flatFields("d", e.data, p);
  flatFields("gm", e.gm, p);
  flatFields("play", e.play, p);
  return p;
}

function run(db, query, params) {
  const res = JSON.parse(db.execute(query, params ? JSON.stringify(params) : null));
  if (res.error) throw new Error(`${res.error}\n  in: ${query.slice(0, 120)}`);
  return res;
}

/** Load `doc` (ofm-adventure/1) into `db`. Returns {nodes, edges, issues}. */
export function loadDocument(db, doc) {
  if (!doc || doc.format !== "ofm-adventure/1") throw new Error("not an ofm-adventure/1 document");
  for (const s of [
    "CREATE CONSTRAINT node_id IF NOT EXISTS FOR (n:Node) REQUIRE n.id IS UNIQUE",
    "CREATE INDEX node_kind IF NOT EXISTS FOR (n:Node) ON (n.kind)",
  ]) {
    const r = JSON.parse(db.execute(s, null));
    if (r.error && !/already exists/i.test(r.error)) throw new Error(r.error);
  }
  const adv = doc.adventure;
  run(db, "CREATE (a:Adventure) SET a = $p", { p: { id: adv.id, meta: JSON.stringify(adv), ...Object.fromEntries(Object.entries(adv.title).map(([l, s]) => [`title_${l}`, s])) } });
  const byLabel = new Map();
  for (const n of doc.nodes) {
    const l = ident(labelOf(n.kind));
    if (!byLabel.has(l)) byLabel.set(l, []);
    byLabel.get(l).push(flattenNode(n));
  }
  for (const [label, rows] of byLabel) run(db, `UNWIND $rows AS r CREATE (n:Node:${label}) SET n = r`, { rows });
  const byType = new Map();
  for (const e of doc.edges) {
    const t = ident(e.type.toUpperCase());
    if (!byType.has(t)) byType.set(t, []);
    byType.get(t).push({ a: e.from, b: e.to, p: flattenEdge(e) });
  }
  for (const [t, rows] of byType) {
    run(db, `UNWIND $rows AS r MATCH (a:Node {id: r.a}) MATCH (b:Node {id: r.b}) CREATE (a)-[x:${t}]->(b) SET x = r.p`, { rows });
  }
  const issues = doc.issues || [];
  if (issues.length) {
    run(db, "UNWIND $rows AS r CREATE (i:Issue {id: r.id, kind: r.kind, severity: r.severity, detail: r.detail, status: r.status, nodes: r.nodes})", { rows: issues });
    run(db, "MATCH (i:Issue) UNWIND range(0, size(i.nodes) - 1) AS k MATCH (n:Node {id: i.nodes[k]}) CREATE (i)-[:INVOLVES {position: k}]->(n)");
  }
  return { nodes: doc.nodes.length, edges: doc.edges.length, issues: issues.length };
}
