// Edits as operations, in the vocabulary of the library's propose_edit (adventure_graph/edits.py):
//
//   {op: "add_node", node: {...}}                      a node in the interchange shape
//   {op: "update_node", id, set: {...}}                merge fields; a null removes one (in name and
//                                                      text: that language; in data, gm, layout: that key)
//   {op: "remove_node", id}                            and every edge it has
//   {op: "add_edge", edge: {from, type, to, visibility, data?, gm?, id?}}
//   {op: "remove_edge", from, type, to, id?}
//
// A layout position is update_node {set: {layout: {x, y}}}. This module applies operations to an
// ofm-adventure/1 document in the browser (the standalone page's local preview), computes their
// inverse (undo), and builds the operations the editor emits. DOM-free: tests/web_smoke.mjs runs it.

export const ID_RE = /^[a-z0-9][a-z0-9._-]{0,127}$/;
const KIND_RE = /^[a-z][a-z0-9]*$/;
const REL_RE = /^[a-z][a-z_]*[a-z]$/;
const KEY_RE = /^[a-z][a-zA-Z0-9]*$/;
const LANG_RE = /^[a-z]{2}$/;
const VISIBILITY = ["gm", "players", "pcs"];
const DISCLOSURE = ["open", "revealed"];
const SYSTEM_KINDS = ["ruleset", "check", "statblock"];
const NODE_FIELDS = ["id", "kind", "name", "text", "visibility", "visible_to", "disclosure", "system", "tags", "layout", "data", "gm", "play", "sheet", "provenance"];
const EDGE_FIELDS = ["id", "from", "type", "to", "visibility", "data", "gm", "play"];
const PROVENANCE_KEYS = ["origin", "source", "credit", "licence", "url", "changes", "page", "pageEnd", "pageLabel", "section", "chunk"];
export const SRD = "srd-5.2.1";

export class Rejected extends Error {
  constructor(reason, evidence = {}) { super(reason); this.reason = reason; this.evidence = evidence; }
}

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

// ------------------------------------------------------------ relationships --
// MODEL.md §3: which relationship types are valid from one kind to another. "*" is any kind.
export const RELATIONS = {
  leads_to: [[["scene", "act"], ["scene", "act"]], [["clue"], ["scene"]], [["hook"], ["*"]]],
  reveals: [[["scene", "check", "npc", "handout", "item"], ["clue", "secret", "handout", "item"]]],
  points_to: [[["clue", "check", "item", "handout"], ["secret"]]],
  knows: [[["npc", "faction"], ["clue", "secret"]]],
  hides: [[["npc", "faction"], ["secret"]]],
  is_in: [[["*"], ["location"]]],
  appears_in: [[["npc", "faction", "item"], ["scene", "act"]]],
  part_of: [[["scene"], ["act", "scene"]], [["secret"], ["secret"]], [["location"], ["location"]]],
  member_of: [[["npc"], ["faction"]]],
  offers: [[["npc", "scene", "act", "location"], ["hook", "lever"]]],
  has: [[["npc", "faction", "location"], ["item"]]],
  given_to: [[["handout", "item"], ["pregen"]]],
  hands_out: [[["scene", "act"], ["handout"]]],
  requires: [[["scene", "hook"], ["clue", "item"]]],
  depicts: [[["map", "asset"], ["location", "scene"]]],
  uses_stats: [[["npc"], ["statblock"]]],
  at: [[["check"], ["scene"]]],
  in_rules: [[["check", "statblock"], ["ruleset"]]],
  attached_to: [[["clock", "tracker", "asset"], ["*"]]],
  relates_to: [[["*"], ["*"]]],
};
// the order a picker offers them in: the specific first, the generic last
const REL_ORDER = ["points_to", "reveals", "leads_to", "requires", "appears_in", "member_of", "knows", "hides", "is_in", "part_of",
  "hands_out", "offers", "has", "given_to", "at", "in_rules", "uses_stats", "depicts", "attached_to", "relates_to"];
/** How each relationship reads, as a sentence: "<a> reveals <b>". */
export const REL_WORDS = {
  leads_to: "leads to", reveals: "reveals", points_to: "points to", knows: "knows", hides: "keeps the secret", is_in: "is in",
  appears_in: "appears in", part_of: "is part of", member_of: "is a member of", offers: "offers", has: "has", given_to: "is given to",
  hands_out: "hands out", requires: "needs first", depicts: "shows", uses_stats: "uses the stats of", at: "is rolled at",
  in_rules: "belongs to the rules", attached_to: "is attached to", relates_to: "relates to",
};
const fits = (list, k) => list.includes("*") || list.includes(k);

/** The relationship types valid from a node of kind `a` to one of kind `b`, most specific first. */
export function relationsFor(a, b) {
  return REL_ORDER.filter((t) => RELATIONS[t].some(([from, to]) => fits(from, a) && fits(to, b)));
}

/** Every valid {from, type, to} between two nodes, in either direction, the usual ones first. */
export function linkChoices(doc, x, y) {
  const k = (id) => nodeOf(doc, id)?.kind;
  if (!k(x) || !k(y) || x === y) return [];
  const out = [];
  for (const t of relationsFor(k(x), k(y))) out.push({ from: x, type: t, to: y });
  for (const t of relationsFor(k(y), k(x))) out.push({ from: y, type: t, to: x });
  const rank = (c) => (c.type === "relates_to" ? 100 : 0) + REL_ORDER.indexOf(c.type) + (c.from === x ? 0 : 0.5);
  return out.sort((p, q) => rank(p) - rank(q)).filter((c) => !edgesOf(doc, c.from, c.type, c.to).length);
}

// --------------------------------------------------------------- validation --
// adventure_graph/model.py validate_node / validate_edge, with the same messages.

const isLocalised = (v) => isObj(v) && Object.keys(v).length > 0 && Object.keys(v).every((k) => LANG_RE.test(k)) && Object.values(v).every((s) => typeof s === "string");
const isScalar = (v) => typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && !Number.isNaN(v));

// ---------------------------------------------------------------- sheets --
// model.py validate_sheet / normalise_sheet (1.3, MODEL.md §2.4): the shape and the bounds only.
const SHEET_KINDS = ["npc", "pregen"];
const SHEET_FIELDS = ["ruleset", "template", "visibility", "public", "data"];
const SHEET_MAX_BYTES = 256 * 1024, SHEET_MAX_DEPTH = 32, SHEET_MAX_PUBLIC = 32;
const TEMPLATE_RE = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const PUBLIC_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const SHEET_RULESET_RE = /^[a-z0-9][a-z0-9_.-]{0,40}(?::[a-z0-9][a-z0-9_.-]{0,40})?$/;
const sortDeep = (v) => (Array.isArray(v) ? v.map(sortDeep) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])])) : v);
const jsonDepth = (v, limit, d = 1) => d <= limit && (Array.isArray(v) ? v.every((x) => jsonDepth(x, limit, d + 1))
  : v && typeof v === "object" ? Object.values(v).every((x) => jsonDepth(x, limit, d + 1))
    : v === null || ["string", "boolean"].includes(typeof v) || (typeof v === "number" && Number.isFinite(v)));

export function validateSheet(where, kind, s, problems) {
  if (!SHEET_KINDS.includes(kind)) { problems.push(`${where}: only an npc or a pregen has a sheet`); return; }
  if (!isObj(s)) { problems.push(`${where}: sheet is an object {ruleset, template, data}`); return; }
  for (const k of Object.keys(s)) if (!SHEET_FIELDS.includes(k)) problems.push(`${where}: sheet has no field '${k}' (ruleset, template, visibility, public, data)`);
  if (typeof s.template !== "string" || !TEMPLATE_RE.test(s.template)) problems.push(`${where}: sheet.template names the application's sheet template (a slug, or 'essential')`);
  if (s.ruleset != null && !(typeof s.ruleset === "string" && SHEET_RULESET_RE.test(s.ruleset))) problems.push(`${where}: sheet.ruleset is a ruleset id`);
  if (s.visibility != null && !["gm", "players"].includes(s.visibility)) problems.push(`${where}: sheet.visibility is one of ('gm', 'players')`);
  if (s.public != null && (!Array.isArray(s.public) || s.public.length > SHEET_MAX_PUBLIC || new Set(s.public.map(String)).size !== s.public.length || !s.public.every((x) => typeof x === "string" && PUBLIC_RE.test(x)))) {
    problems.push(`${where}: sheet.public lists at most ${SHEET_MAX_PUBLIC} field names, each once`);
  }
  if (!isObj(s.data)) { problems.push(`${where}: sheet.data is an object (the raw sheet, in its template's format)`); return; }
  if (!jsonDepth(s.data, SHEET_MAX_DEPTH)) { problems.push(`${where}: sheet.data is plain JSON, nested at most ${SHEET_MAX_DEPTH} deep`); return; }
  const size = new TextEncoder().encode(JSON.stringify(sortDeep(s.data))).length;
  if (size > SHEET_MAX_BYTES) problems.push(`${where}: sheet.data is ${size} bytes; a sheet holds at most ${SHEET_MAX_BYTES} (keep pictures as links)`);
}

export function normaliseSheet(s, kind) {
  const out = {};
  if (s.ruleset) out.ruleset = s.ruleset;
  out.template = s.template;
  out.visibility = s.visibility || (kind === "pregen" ? "players" : "gm");
  if (s.public && s.public.length) out.public = [...new Set(s.public)].sort();
  out.data = sortDeep(s.data || {});
  return out;
}

function checkValue(where, v, problems) {
  if (isScalar(v) || isLocalised(v)) return;
  if (Array.isArray(v) && v.every(isScalar)) {
    if (new Set(v.map((x) => typeof x)).size > 1) problems.push(`${where}: a list must hold one type of value`);
    return;
  }
  problems.push(`${where}: values are text, numbers, booleans, lists of those, or localised text {en, it}`);
}

export function validateNode(n, problems = []) {
  const where = `node '${n.id ?? "?"}'`;
  if (typeof n.id !== "string" || !ID_RE.test(n.id)) problems.push(`${where}: id must be lower-case letters, digits, '.', '_' or '-' (at most 128)`);
  if (typeof n.kind !== "string" || !KIND_RE.test(n.kind)) problems.push(`${where}: kind must be a lower-case word`);
  for (const k of Object.keys(n)) if (!NODE_FIELDS.includes(k)) problems.push(`${where}: unknown field '${k}'`);
  if (!isLocalised(n.name)) problems.push(`${where}: name must be localised text, e.g. {"en": "..."}`);
  if (n.text && !isLocalised(n.text)) problems.push(`${where}: text must be localised text`);
  const vis = n.visibility ?? "gm";
  if (!VISIBILITY.includes(vis)) problems.push(`${where}: visibility is one of gm, players, pcs`);
  if (vis === "pcs" && !(n.visible_to || []).length) problems.push(`${where}: visibility 'pcs' needs visible_to (the pregen or character ids)`);
  if (n.disclosure && !DISCLOSURE.includes(n.disclosure)) problems.push(`${where}: disclosure is one of open, revealed`);
  if (SYSTEM_KINDS.includes(n.kind) && !n.system) problems.push(`${where}: a ${n.kind} belongs to a rules system: set system (e.g. 'srd-5.2.1')`);
  for (const ns of ["data", "gm", "play"]) for (const [key, v] of Object.entries(n[ns] || {})) {
    if (!KEY_RE.test(key)) problems.push(`${where}: ${ns} key '${key}' must be [a-z][a-zA-Z0-9]* (no underscores)`);
    checkValue(`${where}: ${ns}.${key}`, v, problems);
  }
  if (n.sheet != null) validateSheet(where, n.kind, n.sheet, problems);
  for (const [k, v] of Object.entries(n.layout || {})) if (!["x", "y", "w", "h"].includes(k) || typeof v !== "number") problems.push(`${where}: layout has numbers x, y, w, h`);
  for (const [k, v] of Object.entries(n.provenance || {})) {
    const ok = ["page", "pageEnd"].includes(k) ? Number.isInteger(v) : typeof v === "string";
    if (!PROVENANCE_KEYS.includes(k) || !ok) problems.push(`${where}: provenance has fields ${PROVENANCE_KEYS.join(", ")} (page numbers are integers)`);
  }
  return problems;
}

export function validateEdge(e, ids, problems = []) {
  const where = `edge ${e.from}-${e.type}->${e.to}`;
  for (const k of Object.keys(e)) if (!EDGE_FIELDS.includes(k)) problems.push(`${where}: unknown field '${k}'`);
  if (typeof e.type !== "string" || !REL_RE.test(e.type)) problems.push(`${where}: type must be lower_snake_case`);
  for (const end of ["from", "to"]) if (!ids.has(e[end])) problems.push(`${where}: ${end} '${e[end]}' is not a node of this adventure`);
  if (!["gm", "players"].includes(e.visibility ?? "gm")) problems.push(`${where}: an edge's visibility is gm or players`);
  if (e.id != null && (typeof e.id !== "string" || !ID_RE.test(e.id))) problems.push(`${where}: id must be like a node id`);
  for (const ns of ["data", "gm", "play"]) for (const [key, v] of Object.entries(e[ns] || {})) {
    if (!KEY_RE.test(key)) problems.push(`${where}: ${ns} key '${key}' must be [a-z][a-zA-Z0-9]*`);
    checkValue(`${where}: ${ns}.${key}`, v, problems);
  }
  return problems;
}

// ---------------------------------------------------------------- canonical --
// model.py normalise_node / normalise_edge: the order and defaults the library writes.

const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const nsCanon = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, isObj(v) ? sortObj(v) : v]));

export function normaliseNode(n) {
  const out = { id: n.id, kind: n.kind, name: sortObj(n.name || {}) };
  if (n.text && Object.keys(n.text).length) out.text = sortObj(n.text);
  out.visibility = n.visibility || "gm";
  if (n.visible_to && n.visible_to.length) out.visible_to = [...n.visible_to].sort();
  if (out.visibility !== "gm") out.disclosure = n.disclosure || "revealed";
  if (n.system) out.system = n.system;
  if (n.tags && n.tags.length) out.tags = [...n.tags].sort();
  if (n.layout && Object.keys(n.layout).length) {
    const l = {};
    for (const k of ["x", "y", "w", "h"]) if (n.layout[k] != null) l[k] = n.layout[k];
    if (Object.keys(l).length) out.layout = l;
  }
  for (const ns of ["data", "gm", "play"]) if (n[ns] && Object.keys(n[ns]).length) out[ns] = nsCanon(n[ns]);
  if (isObj(n.sheet)) out.sheet = normaliseSheet(n.sheet, n.kind);
  if (n.provenance) {
    const p = {};
    for (const k of PROVENANCE_KEYS) if (n.provenance[k]) p[k] = n.provenance[k];
    if (Object.keys(p).length) out.provenance = p;
  }
  return out;
}

export function normaliseEdge(e) {
  const out = {};
  if (e.id) out.id = e.id;
  Object.assign(out, { from: e.from, type: e.type, to: e.to, visibility: e.visibility || "gm" });
  for (const ns of ["data", "gm", "play"]) if (e[ns] && Object.keys(e[ns]).length) out[ns] = nsCanon(e[ns]);
  return out;
}

const edgeKey = (e) => [e.from, e.type, e.to, e.id || ""];
const cmpKey = (a, b) => { for (let i = 0; i < a.length; i++) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; } return 0; };

/** The document in the library's canonical order (what `advgraph export` would write). */
export function canonical(doc) {
  // a document with a sheet says 1.3 at least (interchange.revision_of)
  const minor = Number(String(doc.revision || "").split(".")[1] || 0);
  const out = { format: "ofm-adventure/1", revision: doc.nodes.some((n) => n.sheet) && minor < 3 ? "1.3" : doc.revision || "1.0", adventure: doc.adventure,
    nodes: doc.nodes.map(normaliseNode).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    edges: doc.edges.map(normaliseEdge).sort((a, b) => cmpKey(edgeKey(a), edgeKey(b))) };
  if (doc.issues && doc.issues.length) out.issues = [...doc.issues].sort((a, b) => (a.id < b.id ? -1 : 1));
  if (doc.edits && doc.edits.length) out.edits = doc.edits;
  return out;
}

// ------------------------------------------------------------------- apply --

export const nodeOf = (doc, id) => doc.nodes.find((n) => n.id === id);
export const edgesOf = (doc, a, t, b) => doc.edges.filter((e) => e.from === a && e.type === t && e.to === b);
export const edgesTouching = (doc, id) => doc.edges.filter((e) => e.from === id || e.to === id);

/** edits.py _merge: nested merge of `set` into a node; a null removes a field, a language or a key. */
export function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v === null || v === undefined) delete out[k];
    else if (k === "sheet" && isObj(v)) {
      // a sheet merges by its own fields: `data` is replaced whole, a null removes a field
      const sheet = { ...(out.sheet || {}) };
      for (const [sk, sv] of Object.entries(v)) { if (sv === null || sv === undefined) delete sheet[sk]; else sheet[sk] = clone(sv); }
      out.sheet = sheet;
    } else if (isObj(v) && isObj(out[k]) && ["data", "gm", "play", "provenance", "layout"].includes(k)) out[k] = merge(out[k], v);
    else if (isObj(v) && (k === "name" || k === "text")) {
      out[k] = Object.fromEntries(Object.entries({ ...(out[k] || {}), ...v }).filter(([, s]) => s !== null && s !== undefined));
      if (!Object.keys(out[k]).length && k === "text") delete out[k];
    } else out[k] = clone(v);
  }
  return out;
}

/**
 * Apply `ops` to a copy of `doc`, as edits.py _apply does to the store: every operation validated,
 * a Rejected with the reason (and the problems) on the first that is not. Returns {doc, touched}.
 */
export function applyOps(doc, ops) {
  if (!Array.isArray(ops) || !ops.length) throw new Rejected("An edit needs at least one operation.");
  const d = { ...doc, nodes: doc.nodes.map(clone), edges: doc.edges.map(clone) };
  const ids = new Set(d.nodes.map((n) => n.id));
  const touched = new Set();
  const sourceIds = new Set(((doc.adventure || {}).sources || []).map((x) => x.id));
  // edits.py: a node's provenance.source is one of the adventure's sources
  const checkSource = (n, problems) => {
    const src = (n.provenance || {}).source;
    if (src && !sourceIds.has(src)) problems.push(`provenance.source '${src}' is not one of the adventure's sources`);
  };
  ops.forEach((op, i) => {
    const kind = op && op.op;
    const problems = [];
    if (kind === "add_node") {
      const node = op.node || {};
      validateNode(node, problems);
      checkSource(node, problems);
      if (ids.has(node.id)) problems.push(`node '${node.id}' already exists (use update_node)`);
      if (problems.length) throw new Rejected(`Operation ${i} (${kind}) is not valid: ${problems.join("; ")}`, { problems });
      d.nodes.push(normaliseNode(clone(node)));
      ids.add(node.id);
      touched.add(node.id);
    } else if (kind === "update_node") {
      const k = d.nodes.findIndex((n) => n.id === op.id);
      if (k < 0) throw new Rejected(`Operation ${i}: no node '${op.id}'.`);
      const cur = d.nodes[k];
      const next = merge(cur, op.set || {});
      if (next.kind !== cur.kind || next.id !== cur.id) throw new Rejected(`Operation ${i}: a node's id and kind cannot change (remove it and add another).`);
      validateNode(next, problems);
      if ((next.provenance || {}).source !== (cur.provenance || {}).source) checkSource(next, problems);
      if (problems.length) throw new Rejected(`Operation ${i} (update_node ${cur.id}) is not valid: ${problems.join("; ")}`, { problems });
      d.nodes[k] = normaliseNode(next);
      touched.add(cur.id);
    } else if (kind === "remove_node") {
      if (!ids.has(op.id)) throw new Rejected(`Operation ${i}: no node '${op.id}'.`);
      d.nodes = d.nodes.filter((n) => n.id !== op.id);
      d.edges = d.edges.filter((e) => e.from !== op.id && e.to !== op.id);
      ids.delete(op.id);
      touched.add(op.id);
    } else if (kind === "add_edge") {
      const e = op.edge || {};
      validateEdge(e, ids, problems);
      if (problems.length) throw new Rejected(`Operation ${i} (add_edge) is not valid: ${problems.join("; ")}`, { problems });
      if (edgesOf(d, e.from, e.type, e.to).some((x) => (x.id || "") === (e.id || ""))) throw new Rejected(`Operation ${i}: ${e.from} -${e.type}-> ${e.to} already exists.`);
      d.edges.push(normaliseEdge(clone(e)));
      touched.add(e.from); touched.add(e.to);
    } else if (kind === "remove_edge") {
      const ok = ids.has(op.from) && ids.has(op.to) && REL_RE.test(op.type || "");
      const hit = ok ? edgesOf(d, op.from, op.type, op.to) : [];
      if (!hit.length) throw new Rejected(`Operation ${i}: there is no edge ${op.from} -${op.type}-> ${op.to}.`);
      d.edges = d.edges.filter((e) => !(e.from === op.from && e.type === op.type && e.to === op.to && (!op.id || e.id === op.id)));
      touched.add(op.from); touched.add(op.to);
    } else {
      throw new Rejected(`Operation ${i}: unknown op '${kind}' (add_node, update_node, remove_node, add_edge, remove_edge).`);
    }
  });
  return { doc: d, touched: [...touched].sort() };
}

/** The operations that undo `ops` applied to `doc` (computed step by step, in reverse). */
export function inverseOps(doc, ops) {
  let d = doc;
  const inv = [];
  for (const op of ops) {
    const step = [];
    if (op.op === "add_node") step.push({ op: "remove_node", id: op.node.id });
    else if (op.op === "update_node") {
      const cur = nodeOf(d, op.id);
      const back = {};
      for (const [k, v] of Object.entries(op.set || {})) {
        if (isObj(v) && ["data", "gm", "play", "provenance", "layout", "name", "text", "sheet"].includes(k) && isObj(cur[k])) {
          back[k] = Object.fromEntries(Object.keys(v).map((kk) => [kk, cur[k][kk] === undefined ? null : clone(cur[k][kk])]));
        } else back[k] = cur[k] === undefined ? null : clone(cur[k]);
      }
      step.push({ op: "update_node", id: op.id, set: back });
    } else if (op.op === "remove_node") {
      step.push({ op: "add_node", node: clone(nodeOf(d, op.id)) });
      for (const e of edgesTouching(d, op.id)) step.push({ op: "add_edge", edge: clone(e) });
    } else if (op.op === "add_edge") {
      const e = op.edge;
      step.push({ op: "remove_edge", from: e.from, type: e.type, to: e.to, ...(e.id ? { id: e.id } : {}) });
    } else if (op.op === "remove_edge") {
      for (const e of edgesOf(d, op.from, op.type, op.to)) if (!op.id || e.id === op.id) step.push({ op: "add_edge", edge: clone(e) });
    }
    inv.unshift(...step);
    d = applyOps(d, [op]).doc;
  }
  return inv;
}

// ----------------------------------------------------------------- builders --
// The operations the editor emits. Each returns {ops, id?, label}: `id` is the node to select after.

/** A fresh, readable id: the name as a slug, unique in the document and among `retired` ids. */
export function newId(doc, name, kind, retired = new Set()) {
  const slug = String(name || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  const base = slug || kind;
  const taken = new Set([...doc.nodes.map((n) => n.id), ...retired]);
  let id = base;
  for (let k = 2; taken.has(id); k++) id = `${base}-${k}`;
  return id;
}

/** The visibility a new edge gets: GM-only if either end is, or if it says what a clue means. */
export function edgeVisibility(doc, from, type, to) {
  const v = (id) => nodeOf(doc, id)?.visibility || "gm";
  return v(from) === "gm" || v(to) === "gm" || type === "points_to" || type === "at" || type === "in_rules" ? "gm" : "players";
}
export const edge = (doc, from, type, to, extra = {}) => ({ op: "add_edge", edge: { from, type, to, visibility: edgeVisibility(doc, from, type, to), ...extra } });

const DEFAULT_VIS = { check: "gm", statblock: "gm", ruleset: "players" };
/** A new node of `kind` named `name` in `lang`. */
export function makeNode(doc, kind, name, { lang = "en", retired, text, data, gm, visibility, disclosure, system } = {}) {
  const id = newId(doc, name, kind, retired);
  const n = { id, kind, name: { [lang]: name || kindWord(kind) }, visibility: visibility || DEFAULT_VIS[kind] || "players" };
  if (n.visibility !== "gm") n.disclosure = disclosure || (kind === "ruleset" ? "open" : "revealed");
  if (text) n.text = { [lang]: text };
  if (data && Object.keys(data).length) n.data = data;
  if (gm && Object.keys(gm).length) n.gm = gm;
  if (system || SYSTEM_KINDS.includes(kind)) n.system = system || SRD;
  return n;
}
const kindWord = (k) => ({ npc: "NPC", location: "place" })[k] || k;

/** Add a node, and the edges that put it where it was created. A doc that grows as it goes. */
export function addOps(doc, kind, name, where = {}, opts = {}) {
  let d = doc;
  const ops = [];
  const push = (op) => { ops.push(op); d = applyOps(d, [op]).doc; };
  const node = makeNode(d, kind, name, { ...opts, data: { ...(opts.data || {}), ...(where.data || {}) } });
  push({ op: "add_node", node });
  const id = node.id;
  if (where.act) push(edge(d, id, "part_of", where.act));
  if (where.after) push(edge(d, where.after, "leads_to", id));
  if (where.secret && kind === "clue") push(edge(d, id, "points_to", where.secret));
  if (where.secret && kind === "secret") push(edge(d, id, "part_of", where.secret));
  if (where.faction) push(edge(d, id, "member_of", where.faction));
  if (where.inPlace) push(edge(d, id, "is_in", where.inPlace));
  if (where.scene && kind === "npc") push(edge(d, id, "appears_in", where.scene));
  // a clue: where it is found (an existing scene or NPC, or a new one)
  let found = where.foundIn;
  if (where.newFoundIn && where.newFoundIn.name) {
    const f = makeNode(d, where.newFoundIn.kind, where.newFoundIn.name, { lang: opts.lang, retired: opts.retired, data: where.newFoundIn.data });
    push({ op: "add_node", node: f });
    if (where.newFoundIn.act) push(edge(d, f.id, "part_of", where.newFoundIn.act));
    found = f.id;
  }
  if (found && kind === "clue") push(edge(d, found, "reveals", id));
  return { ops, id, doc: d, label: `add ${kindWord(kind)} “${name}”` };
}

/** A rules check (SRD 5.2.1 by default): rolled at a scene, pointing to a secret, in its ruleset. */
export function checkOps(doc, { check, dc, at, pointsTo, lang = "en", text, retired }) {
  let d = doc;
  const ops = [];
  const push = (op) => { ops.push(op); d = applyOps(d, [op]).doc; };
  if (!nodeOf(d, SRD)) {
    push({ op: "add_node", node: { id: SRD, kind: "ruleset", name: { en: "SRD 5.2.1", it: "SRD 5.2.1" }, visibility: "players", disclosure: "open", system: SRD,
      text: { en: "This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode." } } });
  }
  const label = `${check}, DC ${dc}`;
  const n = makeNode(d, "check", label, { lang, retired, text, data: { check, dc: Number(dc) } });
  n.name = { en: label, it: label };
  push({ op: "add_node", node: n });
  push(edge(d, n.id, "in_rules", SRD));
  if (at) push(edge(d, n.id, "at", at));
  if (pointsTo) push(edge(d, n.id, "points_to", pointsTo));
  return { ops, id: n.id, doc: d, label: `add the rules check ${label}` };
}

/** Change a node's fields. `set` as update_node takes it. */
export function updateOps(doc, id, set, label) {
  return { ops: [{ op: "update_node", id, set }], id, label: label || `Edit ${nodeOf(doc, id)?.name?.en || id}` };
}

/**
 * Who may see a node. Making it GM-only also makes its players-visible links GM-only (a players'
 * link to a GM-only node would be a leak, which the checks refuse).
 */
export function visibilityOps(doc, id, visibility, disclosure, visibleTo) {
  const set = { visibility, disclosure: visibility === "gm" ? null : disclosure || "revealed", visible_to: visibility === "pcs" ? visibleTo : null };
  const ops = [{ op: "update_node", id, set }];
  if (visibility === "gm") {
    for (const e of edgesTouching(doc, id)) if (e.visibility === "players") {
      ops.push({ op: "remove_edge", from: e.from, type: e.type, to: e.to, ...(e.id ? { id: e.id } : {}) });
      ops.push({ op: "add_edge", edge: { ...clone(e), visibility: "gm" } });
    }
  }
  return { ops, id, label: `Visibility of ${nodeOf(doc, id)?.name?.en || id}: ${visibility}` };
}

export function linkOps(doc, from, type, to) {
  return { ops: [edge(doc, from, type, to)], id: from, label: `Link: ${from} ${REL_WORDS[type] || type} ${to}` };
}

export function unlinkOps(doc, from, type, to, id) {
  return { ops: [{ op: "remove_edge", from, type, to, ...(id ? { id } : {}) }], id: from, label: `Unlink ${from} ${type} ${to}` };
}

export function removeOps(doc, id) {
  return { ops: [{ op: "remove_node", id }], id: null, label: `Remove ${nodeOf(doc, id)?.name?.en || id}` };
}

/** Move a scene to another act (its part_of an act) and/or another thread (data.thread). */
export function moveSceneOps(doc, id, { act, thread, threadField = "thread" }) {
  const ops = [];
  if (act !== undefined) {
    const cur = doc.edges.filter((e) => e.from === id && e.type === "part_of" && nodeOf(doc, e.to)?.kind === "act");
    if (!(cur.length === 1 && cur[0].to === act)) {
      for (const e of cur) ops.push({ op: "remove_edge", from: id, type: "part_of", to: e.to });
      if (act) ops.push(edge(doc, id, "part_of", act));
    }
  }
  if (thread !== undefined) {
    const n = nodeOf(doc, id);
    if ((n.data || {})[threadField] !== thread) ops.push({ op: "update_node", id, set: { data: { [threadField]: thread } } });
  }
  return { ops, id, label: `Move ${nodeOf(doc, id)?.name?.en || id}` };
}

export function layoutOps(doc, id, x, y) {
  return { ops: [{ op: "update_node", id, set: { layout: { x: Math.round(x), y: Math.round(y) } } }], id, label: `Move ${nodeOf(doc, id)?.name?.en || id}` };
}

/**
 * A new, empty adventure: private to `owner`. Standalone there is no account, so the owner is
 * "local"; a host that creates adventures (AOTM, gm-central) sends its own document with its user.
 */
export function blankDocument({ id = "new-adventure", title = "A new adventure", languages = ["en", "it"], owner = "local" } = {}) {
  return { format: "ofm-adventure/1", revision: "1.0",
    adventure: { id, title: { en: title }, version: "1", languages, tier: "private", owner, systems: [SRD] },
    nodes: [], edges: [], issues: [] };
}

/** SRD 5.2.1 ability checks with a skill, and its typical difficulty classes. */
export const SRD_CHECKS = [
  "Strength (Athletics)", "Dexterity (Acrobatics)", "Dexterity (Sleight of Hand)", "Dexterity (Stealth)",
  "Intelligence (Arcana)", "Intelligence (History)", "Intelligence (Investigation)", "Intelligence (Nature)", "Intelligence (Religion)",
  "Wisdom (Animal Handling)", "Wisdom (Insight)", "Wisdom (Medicine)", "Wisdom (Perception)", "Wisdom (Survival)",
  "Charisma (Deception)", "Charisma (Intimidation)", "Charisma (Performance)", "Charisma (Persuasion)",
];
export const SRD_DCS = [[5, "very easy"], [10, "easy"], [15, "medium"], [20, "hard"], [25, "very hard"], [30, "nearly impossible"]];
