// The adventure checks in the browser: adventure_graph/checks.py `evaluate`, ported to work on an
// ofm-adventure/1 document, with the same kinds, severities, messages and issue ids (a SHA-1 of
// the nodes, as the library makes them). The standalone editor runs them after every edit; with a
// host, the host's own checks (the library's) are the ones that count.
// DOM-free: tests/web_smoke.mjs compares them with the issues the library stored.
import { flattenNode } from "./loader.js";

export const SEVERITY = {
  three_clue_rule: "warning", three_clue_rule_rules: "info", no_start: "warning", unreachable_scene: "warning",
  npc_nowhere: "warning", npc_offstage: "info", handout_no_recipient: "warning", clue_no_target: "warning",
  requirement_unrevealable: "warning", dangling_ref: "error", gm_leak: "error", commercial_in_public: "error",
  commercial_dataset_public: "error", missing_translation: "info", source_other_ruleset: "info",
  npc_no_sheet: "info", sheet_other_ruleset: "info",
};
const CONFLICT = ["fight", "opposition"];
const THREE = 3;
const LEAK_MIN = 24;
const WIKILINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g;

// --------------------------------------------------------------- SHA-1 --
function sha1hex(str) {
  const bytes = new TextEncoder().encode(str);
  const ml = bytes.length * 8;
  const n = ((bytes.length + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(n);
  m.set(bytes);
  m[bytes.length] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(n - 4, ml >>> 0);
  dv.setUint32(n - 8, Math.floor(ml / 2 ** 32));
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  for (let off = 0; off < n; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1) | (x >>> 31); }
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      const f = i < 20 ? (b & c) | (~b & d) : i < 40 ? b ^ c ^ d : i < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
      const k = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map((x) => x.toString(16).padStart(8, "0")).join("");
}

const issueId = (kind, nodes, extra = "") => `${kind}:${sha1hex(nodes.join("|") + "#" + extra).slice(0, 10)}`;
const issue = (kind, nodes, detail, extra = "") => ({ id: issueId(kind, nodes, extra), kind, severity: SEVERITY[kind], detail, nodes, status: "open" });
const pname = (p) => p.name_en || Object.keys(p).sort().filter((k) => k.startsWith("name_")).map((k) => p[k]).find(Boolean) || p.id;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Every issue in `doc`, sorted by id: what checks.evaluate would find in its store. */
export function evaluate(doc) {
  const P = new Map(doc.nodes.map((n) => [n.id, flattenNode(n)]));
  const kind = (id) => P.get(id)?.kind;
  const out = new Map(), inn = new Map();
  for (const id of P.keys()) { out.set(id, []); inn.set(id, []); }
  for (const e of doc.edges) if (P.has(e.from) && P.has(e.to)) { out.get(e.from).push(e); inn.get(e.to).push(e); }
  const outs = (id, ...t) => out.get(id).filter((e) => !t.length || t.includes(e.type));
  const ins = (id, ...t) => inn.get(id).filter((e) => !t.length || t.includes(e.type));
  const ofKind = (k) => [...P.keys()].filter((id) => kind(id) === k).sort(byId);
  const adv = doc.adventure || {};
  const found = [];

  // three clue rule
  for (const s of ofKind("secret")) {
    const p = P.get(s);
    if (p.visibility === "gm" || p.d_clueRule === false) continue;
    if (ins(s, "part_of").some((e) => kind(e.from) === "secret")) continue;
    // in the order a freshly loaded store matches them: by type (points_to, reveals), newest edge first
    const src = (t) => ins(s, t).map((e) => e.from).sort(byId).reverse();
    const clues = [...new Set([...src("points_to"), ...src("reveals")].filter((c) => kind(c) !== "secret"))];
    const free = clues.filter((c) => P.get(c).system == null).length;
    const falses = clues.filter((c) => P.get(c).gm_truth === "false");
    const n = clues.length, lst = clues.join(", ") || "none";
    const fl = falses.length ? ` ${falses.length} of them ${falses.length === 1 ? "a false rumour" : "false rumours"} (${falses.join(", ")}).` : "";
    const name = p.name_en || s;
    if (n < THREE) found.push(issue("three_clue_rule", [s, ...clues], `Secret ${name} has ${n} clue${n !== 1 ? "s" : ""} leading to it (${lst}); the three clue rule asks for at least ${THREE}.${fl}`));
    else if (free < THREE) found.push(issue("three_clue_rule_rules", [s, ...clues], `Secret ${name} has ${n} clues (${lst}), but only ${free} without the optional rules checks: a table playing without rules has ${free}.${fl}`));
  }

  // reachability
  const played = [...P.keys()].filter((id) => ["act", "scene"].includes(kind(id))).sort(byId);
  let roots = played.filter((id) => P.get(id).d_start === true);
  if (!roots.length) {
    roots = played.filter((id) => !ins(id, "leads_to").length && !outs(id, "part_of").length);
    if (played.length) found.push(issue("no_start", roots, "No act or scene is marked data.start = true; reachability was counted from every top-level act or scene nothing leads to: " + (roots.join(", ") || "none") + "."));
  }
  const reach = new Set(roots);
  for (let grown = true; grown;) {
    grown = false;
    const add = (id) => { if (!reach.has(id)) { reach.add(id); grown = true; } };
    for (const e of doc.edges) {
      if (!P.has(e.from) || !P.has(e.to)) continue;
      if (["leads_to", "reveals", "offers", "hands_out", "part_of"].includes(e.type) && reach.has(e.from)) add(e.to);
      if (e.type === "part_of" && reach.has(e.to) && !reach.has(e.from) && !ins(e.from, "leads_to").some((x) => ["act", "scene"].includes(kind(x.from)))) add(e.from);
    }
  }
  for (const id of played) {
    if (reach.has(id)) continue;
    const from = ins(id, "leads_to").map((e) => e.from);
    const why = from.length ? `only ${[...from].sort(byId).join(", ")} lead${from.length === 1 ? "s" : ""} to it, and ${from.length === 1 ? "it is" : "they are"} unreachable too` : "nothing leads to it";
    found.push(issue("unreachable_scene", [id], `${cap(kind(id))} ${pname(P.get(id))} cannot be reached from a start (${roots.join(", ") || "none"}): ${why}.`));
  }

  // NPCs in no scene
  for (const n of ofKind("npc")) {
    if (outs(n, "appears_in").some((e) => ["scene", "act"].includes(kind(e.to)))) continue;
    const p = P.get(n), name = p.name_en || n;
    const links = [...new Set([...outs(n).filter((e) => e.type !== "member_of").map((e) => e.to), ...ins(n).filter((e) => e.type !== "member_of").map((e) => e.from)])].sort(byId);
    if (p.d_offstage === true) found.push(issue("npc_offstage", [n], `${name} is offstage (data.offstage): ` + (links.length ? `in no scene, reached only through ${links.join(", ")}.` : "in no scene, and nothing links to them.")));
    else found.push(issue("npc_nowhere", [n], `NPC ${name} appears in no scene or act` + (links.length ? ` (linked from ${links.join(", ")}).` : " and nothing links to them.")));
  }

  // handouts, clues, requirements
  for (const h of ofKind("handout")) if (!outs(h, "given_to").length && !ins(h, "hands_out").length) found.push(issue("handout_no_recipient", [h], `Handout ${P.get(h).name_en || h} is given to nobody: no given_to and no scene hands it out.`));
  for (const c of ofKind("clue")) if (!outs(c, "points_to", "leads_to").length) found.push(issue("clue_no_target", [c], `Clue ${P.get(c).name_en || c} points to no secret and leads to no scene.`));
  for (const s of [...P.keys()].sort(byId)) for (const e of outs(s, "requires")) {
    const c = e.to;
    if (ins(c, "reveals").length || outs(c, "given_to").length || (P.get(c).disclosure || "") === "open") continue;
    found.push(issue("requirement_unrevealable", [s, c], `${P.get(s).name_en || s} requires ${c}, which nothing reveals.`));
  }

  // dangling references and GM-only content where players can see it
  for (const [id, p] of P) {
    for (const k of Object.keys(p)) {
      if (!(k.startsWith("d_") || k.startsWith("gm_")) || !(k.endsWith("Ref") || k.endsWith("Refs"))) continue;
      for (const v of k.endsWith("Refs") ? (Array.isArray(p[k]) ? p[k] : []) : [p[k]]) {
        if (typeof v === "string" && !v.startsWith("adv:") && !P.has(v)) found.push(issue("dangling_ref", [id], `${id}.${k} names ${v}, which is not a node.`, k + v));
      }
    }
    for (const v of p.visible_to || []) if (!P.has(v)) found.push(issue("dangling_ref", [id], `${id} is visible_to ${v}, which is not a node.`, "visible_to" + v));
  }
  for (const e of doc.edges) {
    if (e.visibility !== "players" || !P.has(e.from) || !P.has(e.to)) continue;
    const av = P.get(e.from).visibility, bv = P.get(e.to).visibility;
    if (av !== "gm" && bv !== "gm") continue;
    const T = e.type.toUpperCase();
    found.push(issue("gm_leak", [e.from, e.to], `The ${e.type} edge ${e.from} -> ${e.to} is marked players, but ${bv === "gm" ? e.to : e.from} is GM-only: rendering it for players would name a GM-only node.`, T));
  }
  const rows = [...P.values()].map((p) => ({ id: p.id, vis: p.visibility, disclosure: p.disclosure,
    shown: Object.keys(p).filter((k) => k.startsWith("name_") || k.startsWith("text_") || k.startsWith("d_")).map((k) => [k, p[k]]),
    hidden: Object.keys(p).filter((k) => k.startsWith("gm_")).map((k) => [k, p[k]]) }));
  const vis = new Map(rows.map((r) => [r.id, r.vis]));
  const gmTexts = [], own = new Set();
  for (const r of rows) {
    for (const [, v] of r.hidden) if (typeof v === "string" && v.length >= LEAK_MIN) { gmTexts.push([r.id, v]); own.add(r.id + "\u0000" + v); }
    if (r.vis === "gm") for (const [, v] of r.shown) if (typeof v === "string" && v.length >= LEAK_MIN) gmTexts.push([r.id, v]);
  }
  const strs = (pairs) => pairs.flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : Array.isArray(v) ? v.filter((s) => typeof s === "string").map((s) => [k, s]) : []));
  for (const r of rows) {
    const shown = strs(r.shown), hidden = strs(r.hidden);
    for (const [k, s] of [...shown, ...hidden]) {
      for (const m of s.matchAll(WIKILINK)) {
        const target = m[1].trim();
        if (target.startsWith("adv:")) continue;
        if (!vis.has(target)) found.push(issue("dangling_ref", [r.id], `${r.id}.${k} links [[${target}]], which is not a node.`, k + target));
        else if (r.vis !== "gm" && !k.startsWith("gm_") && vis.get(target) === "gm") found.push(issue("gm_leak", [r.id, target], `Players' text ${r.id}.${k} links [[${target}]], which is GM-only.`, k + target));
      }
    }
    if (r.vis !== "gm") {
      const pool = r.disclosure === "open" ? gmTexts : gmTexts.filter(([src, g]) => src === r.id && own.has(r.id + "\u0000" + g));
      for (const [k, s] of shown) {
        const hit = pool.find(([, g]) => s.includes(g));
        if (hit) found.push(issue("gm_leak", [r.id, hit[0]], `Players' text ${r.id}.${k} repeats GM-only text of ${hit[0]}: “${hit[1].slice(0, 60)}…”`, k + hit[1].slice(0, 40)));
      }
    }
  }
  const langs = adv.languages && adv.languages.length ? adv.languages : ["en"];
  if (langs.length > 1) for (const r of rows) {
    if (r.vis === "gm") continue;
    const have = new Set(r.shown.map(([k]) => k).filter((k) => k.startsWith("name_") || k.startsWith("text_")));
    for (const base of [...new Set([...have].map((k) => k.slice(0, k.lastIndexOf("_"))))].sort(byId)) {
      const lacking = langs.filter((l) => !have.has(`${base}_${l}`));
      if (lacking.length) found.push(issue("missing_translation", [r.id], `${r.id}.${base} has no ${lacking.join(", ")}.`, base));
    }
  }

  // commercial content
  // only the sources the adventure holds text from (use: derived, the default); a source it only
  // cites (use: reference) is not commercial content
  const commercial = (adv.sources || []).filter((s) => s.licence === "commercial" && (s.use || "derived") === "derived").sort((a, b) => byId(a.id, b.id));
  // a source that names no dataset (no repo, no pack, no visibility) has nothing public
  for (const s of commercial) if ((s.dataset || s.packId || s.datasetVisibility) && s.datasetVisibility !== "private") {
    found.push(issue("commercial_dataset_public", [], `Commercial source ${s.title || s.id} (${s.productId}): its dataset repository ${s.dataset || "(none given)"} is ${s.datasetVisibility || "unknown"}; commercial datasets live only in private repositories.`, s.id));
  }
  const tier = adv.tier || (commercial.length ? "entitled" : "public");
  if (tier === "public") {
    for (const s of commercial) found.push(issue("commercial_in_public", [], `Source ${s.title || s.id} (${s.productId}) is commercial, but the adventure is public.`, s.id));
    const ids = new Set(commercial.map((s) => s.id));
    for (const [id, p] of [...P].sort(([a], [b]) => byId(a, b))) {
      if (ids.has(p.prov_source) || p.prov_licence === "commercial") found.push(issue("commercial_in_public", [id], `${id} is commercial-sourced text (${p.prov_source || "licence: commercial"}) in a public adventure.`));
    }
  }
  // a book from another ruleset (rulesets.py): a note per source, on the nodes that cite it
  for (const s of otherRulesetSources(adv).sort((a, b) => byId(a.id, b.id))) {
    const nodes = [...P].filter(([, p]) => p.prov_source === s.id).map(([id]) => id).sort(byId);
    found.push(issue("source_other_ruleset", nodes, `“${s.title || s.id}” is a book from another ruleset (${s.ruleset}); this adventure is for ${rulesetsOf(adv).join(", ")}. Citing it works: if the table mixes rulesets on purpose, say the adventure uses more than one (multiRuleset) and this note goes away.`, s.id));
  }
  // sheets (1.3, checks.py _sheets): an NPC in a fight or an opposition with no sheet; a sheet for
  // a ruleset the adventure is not for
  for (const n of ofKind("npc")) {
    if (P.get(n).sheet_template) continue;
    const scenes = [];
    for (const e of outs(n, "appears_in")) {
      if (kind(e.to) !== "scene") continue;
      const sp = P.get(e.to);
      const what = CONFLICT.includes(sp.d_conflict) ? sp.d_conflict : CONFLICT.find((t) => (sp.tags || []).includes(t));
      if (what) scenes.push([e.to, sp.name_en || e.to, what]);
    }
    if (!scenes.length) continue;
    scenes.sort((a, b) => byId(a[0], b[0]) || byId(a[1], b[1]));
    const words = scenes.map(([, name, what]) => `${name} (${what === "fight" ? "a fight" : "an opposition"})`).join(", ");
    found.push(issue("npc_no_sheet", [n, ...scenes.map((x) => x[0])], `${P.get(n).name_en || n} is in ${words} and has no sheet: give them one, or play them by ear.`));
  }
  const mine = rulesetsOf(adv);
  if (mine.length) for (const [id, p] of [...P].sort(([a], [b]) => byId(a, b))) {
    if (p.sheet_ruleset && !mine.includes(p.sheet_ruleset)) found.push(issue("sheet_other_ruleset", [id], `${p.name_en || id}'s sheet is for ${p.sheet_ruleset}; this adventure is for ${mine.join(", ")}.`, p.sheet_ruleset));
  }
  const uniq = new Map();
  for (const i of found) uniq.set(i.id, i);
  return [...uniq.values()].sort((a, b) => byId(a.id, b.id));
}

// ------------------------------------------------------------ rulesets (1.2) --
// adventure_graph/rulesets.py, ported: the adventure's rulesets (the main one first), the ones
// whose books belong in it, and the sources from another ruleset.
export const rulesetsOf = (adv) => ((adv && adv.rulesets) || []).filter((r) => typeof r === "string");
/** The rulesets whose books belong in the adventure; null: every ruleset (none set, or multiRuleset). */
export function acceptedRulesets(adv) {
  const rs = rulesetsOf(adv);
  if (!rs.length || adv.multiRuleset === true) return null;
  return new Set([...rs, ...((adv.compatibleRulesets || []).filter((r) => typeof r === "string"))]);
}
export function otherRulesetSources(adv) {
  const ok = acceptedRulesets(adv || {});
  if (!ok) return [];
  return ((adv && adv.sources) || []).filter((s) => s.ruleset && !ok.has(s.ruleset));
}

/** The issues `after` has that `before` did not, and the ones it no longer has. */
export function diffIssues(before, after) {
  const b = new Set(before.map((i) => i.id)), a = new Set(after.map((i) => i.id));
  return { added: after.filter((i) => !b.has(i.id)), gone: before.filter((i) => !a.has(i.id)) };
}
