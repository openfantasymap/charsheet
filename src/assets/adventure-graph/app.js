// The adventure graph viewer: an ofm-adventure/1 export loaded into Relate's WASM build, read in
// four lenses (story, mystery, cast, places) for the GM or for the players, with the checks and a
// Cypher console.
//   ?data=<url of an ofm-adventure/1 file>   (default: data/<first dataset>.json)
//   ?lens=story|mystery|cast|places  ?players  ?seat=s1  ?lang=it  ?node=<id>  ?theme=light|dark
//   ?embed (no title bar)  ?lock (no GM / players switch)  ?origin=<parent origin> (postMessage API)
//   ?edit (the GM's editing mode: editor.js)  ?new (start from a blank adventure)
import init, { RelateDb } from "./vendor/relate-wasm/relate.js";
import { loadDocument } from "./loader.js";
import { Q, EXAMPLES } from "./queries.js";
import { readGraph, linkParts } from "./graph.js";
import { storyModel, layoutStory, storyPositions, storySVG, storyOutline, STORY_EDGES, LOCK } from "./story.js";
import { mysteryHTML, castHTML, placesHTML, empty } from "./lenses.js";
import { esc, kindLabel, kindClass } from "./ui.js";
import { blankDocument } from "./ops.js";
import { sheetBoxHTML, sheetMark, nodeFromProps } from "./sheets.js";

const $ = (id) => document.getElementById(id);
const LENSES = ["story", "mystery", "cast", "places"];
const HOME = { scene: "story", act: "story", secret: "mystery", clue: "mystery", check: "mystery", npc: "cast", faction: "cast", honour: "cast", location: "places", map: "places", item: "places" };
const params = new URLSearchParams(location.search);
const phone = window.matchMedia("(max-width: 760px)");
const HINT_GM = "Pick anything in the view, or find it by name, to see it here with everything it links to.";
const HINT_PLAYERS = "Pick anything in the view to see what the players know about it.";
const state = {
  db: null, doc: null, fold: null, checks: [], audience: "gm", lang: "en", lens: "story", sel: null, seat: "s1",
  known: [], G: null, model: null, layout: null, issues: [], issuesBy: new Map(), foldBy: new Map(), sheets: null,
  show: { next: true, gated: true, opens: false }, storyView: null, zoom: null, theme: "auto",
  edit: params.has("edit"), tryAs: null, ghost: new Set(), preview: false,
};
let dragged = false;
let editor = null;   // editor.js, in ?edit mode

function q(cypher, p) {
  const res = JSON.parse(state.db.execute(cypher, p ? JSON.stringify(p) : null));
  if (res.error) throw new Error(res.error);
  return res.rows;
}

async function fetchJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

async function start() {
  await init({ module_or_path: new URL("./vendor/relate-wasm/relate_bg.wasm", import.meta.url) });
  setTheme(params.get("theme") || readPref("theme") || "auto", false);
  if (params.has("embed")) document.body.classList.add("embedded");
  if (params.has("lock")) document.body.classList.add("locked");
  let doc, fold = null;
  if (state.edit && params.has("new")) doc = blankDocument();
  else {
    let url = params.get("data");
    if (!url) {
      const ds = await fetchJson("data/datasets.json");
      url = `data/${ds.datasets[0]}.json`;
    }
    doc = await fetchJson(url);
    fold = await fetchJson(`${url.replace(/\.json$/, "")}.fold.json`).catch(() => null);
  }
  state.checks = await fetchJson("data/checks.json").catch(() => []);
  wire();
  loadDoc(doc, fold);
  if (state.edit) {
    const { initEditor } = await import("./editor.js");
    editor = initEditor(app);
  }
  const lens = params.get("lens");
  if (LENSES.includes(lens)) state.lens = lens;
  if (params.get("players") !== null || params.get("audience") === "players") state.audience = "players";
  if (params.get("seat")) state.seat = params.get("seat");
  setAudience(state.audience);
  const pick = params.get("node") || decodeURIComponent(location.hash.slice(1));
  if (pick) select(pick, { scroll: true });
  window.__advgraph = { q, select, setAudience, setLens, setTheme, clearFocus, state, editor };
  document.body.dataset.ready = "1";
  post({ advgraph: "ready", adventure: state.doc.adventure.id, ...(editor ? { edit: true, protocol: 1 } : {}) });
}

/** Load an ofm-adventure/1 document (and optionally a Tabula fold) into a fresh Relate database. */
function loadDoc(doc, fold, { keep = false } = {}) {
  const db = new RelateDb();
  const t = performance.now();
  const counts = loadDocument(db, doc);   // throws before anything is replaced
  if (state.db && state.db.free) state.db.free();
  state.db = db;
  state.doc = doc;
  if (!keep) state.fold = fold || null;
  const adv = doc.adventure;
  if (!keep || !adv.languages.includes(state.lang)) state.lang = params.get("lang") && adv.languages.includes(params.get("lang")) ? params.get("lang") : adv.languages[0];
  $("lang").innerHTML = adv.languages.map((l) => `<option ${l === state.lang ? "selected" : ""}>${esc(l)}</option>`).join("");
  $("lang").hidden = adv.languages.length < 2;
  $("title").textContent = adv.title[state.lang] || adv.title.en || adv.id;
  document.title = `${adv.title.en || adv.id} · adventure graph`;
  $("dataset").textContent = `${counts.nodes} nodes, ${counts.edges} edges, ${counts.issues} stored check results; loaded into Relate's WebAssembly build in ${Math.round(performance.now() - t)} ms.`;
  const seats = Object.keys((state.fold && state.fold.seats) || {}).sort();
  if (!seats.includes(state.seat)) state.seat = seats[0] || null;
  $("seat").innerHTML = seats.map((s) => `<option value="${esc(s)}" ${s === state.seat ? "selected" : ""}>player ${esc(s)}</option>`).join("");
  $("examples").innerHTML = `<option value="">Example queries…</option>` + EXAMPLES.map(([l], i) => `<option value="${i}">${esc(l)}</option>`).join("");
  state.issues = q(Q.issues);
  if (keep) return;
  $("cypher").value = EXAMPLES[0][1];
  state.sel = null;
  state.zoom = null;
}

/**
 * Show another version of the document (an edit, the host's answer, a suggestion's preview)
 * where the GM is: same lens, selection, zoom and scroll. `ghost`: the ids a preview adds.
 */
function showDoc(doc, { ghost = null } = {}) {
  const view = $("view");
  const keep = [view.scrollLeft, view.scrollTop, window.scrollY];
  loadDoc(doc, null, { keep: true });
  state.ghost = ghost || new Set();
  state.preview = !!ghost;
  rebuild();
  render();
  renderChecks();
  if (state.sel && state.G.has(state.sel)) renderPanel(state.sel);
  else if (state.sel === null || !state.G.has(state.sel)) { state.sel = null; $("tab-node").innerHTML = panelHint(); }
  view.scrollLeft = keep[0];
  view.scrollTop = keep[1];
  if (phone.matches) window.scrollTo(0, keep[2]);
}
const panelHint = () => (editor && state.audience === "gm" ? editor.panelHint() : `<p class="hint">${state.audience === "gm" ? HINT_GM : HINT_PLAYERS}</p>`);

function rebuild() {
  const f = state.fold;
  const seat = (f && state.seat && f.seats[state.seat]) || {};
  state.known = f ? [...new Set([...Object.keys(f.table || {}), ...Object.keys(seat)])] : [];
  // "try as a player": what a player would know after the scenes the GM picked
  if (state.tryAs && state.audience === "players") state.known = [...new Set([...(state.tryAs.seat && f ? state.known : []), ...state.tryAs.known])];
  state.G = readGraph(q, { audience: state.audience, lang: state.lang, known: state.known });
  state.model = storyModel(state.G);
  state.layout = layoutStory(state.G, state.model, { positions: storyPositions(state.G), edit: !!editor && state.audience === "gm" });
  const gm = state.audience === "gm";
  state.issuesBy = new Map();
  // an issue shows on the node it is about (the first it names); the rest are its evidence
  if (gm) for (const i of state.issues) {
    const n = (i.nodes || [])[0];
    if (!n) continue;
    if (editor && i.kind === "missing_translation") continue;   // writing: said in Details, not marked on every card
    if (!state.issuesBy.has(n)) state.issuesBy.set(n, []);
    state.issuesBy.get(n).push(i);
  }
  state.foldBy = new Map();
  if (f) for (const [id, v] of Object.entries({ ...(gm ? f.gm : {}), ...seat, ...(f.table || {}) })) if (state.G.has(id)) state.foldBy.set(id, v.state);
  $("names").innerHTML = [...state.G.nodes.keys()].map((id) => `<option value="${esc(state.G.name(id))}">${esc(kindLabel(state.G.kind(id)))}</option>`).join("");
  if (state.sel && !state.G.has(state.sel)) state.sel = null;
  state.allGm = gm && state.G.nodes.size > 0 && [...state.G.nodes.keys()].every((id) => state.G.gmOnly(id));
  if (state.allGm) state.G.gmOnly = () => false;
}

function ui() {
  const G = state.G, m = state.model;
  const near = new Set();
  if (state.sel) {
    for (const x of G.around(state.sel)) near.add(x);
    for (const e of m.edges) { if (e.a === state.sel) near.add(e.b); if (e.b === state.sel) near.add(e.a); }
  }
  const sceneCol = new Map([...m.place].map(([id, p]) => [id, p.col]));
  const gm = state.audience === "gm";
  return { sel: state.sel, near, show: state.show, allGm: state.allGm, issues: state.issuesBy, fold: state.tryAs ? new Map() : state.foldBy, gm,
    columns: m.columns, actCol: m.actCol, sceneCol, edit: !!editor && gm, ghost: state.ghost, model: m, sheetLang: state.sheets?.lang };
}

// ------------------------------------------------------------- the lens --

const ABOUT = {
  story: {
    gm: "The flow of play: acts left to right, a row per thread of scenes. Pick a scene to see what it needs and where its clues are found.",
    players: "The scenes your table has played so far, act by act.",
  },
  mystery: {
    gm: "Each secret, the clues that point to it, and where the players can find each clue.",
    players: "What the players have found so far: the clues, and any secret they have worked out.",
  },
  cast: {
    gm: "Who is in which scene, act by act, grouped by faction.",
    players: "The people the players have met, and where.",
  },
  places: {
    gm: "Every place, the places inside it, and who and what is there.",
    players: "The places the players know, and who and what they found there.",
  },
};

function render() {
  const G = state.G, u = ui(), gm = state.audience === "gm";
  const view = $("view");
  const keep = [view.scrollLeft, view.scrollTop];
  let about = ABOUT[state.lens][gm ? "gm" : "players"];
  if (state.lens === "story" && gm && storyViewMode() === "outline") about = "The flow of play, act by act: each scene under the thread it belongs to, with the clues it needs. Pick one to see what leads to it.";
  else if (state.lens === "story" && gm && state.layout.mode === "positions") about = "The flow of play, laid out where its author placed each act and scene. Pick a scene to see what leads to it.";
  if (state.allGm) about += " Everything in this adventure is GM-only.";
  if (editor && gm) about = editor.lensHint(state.lens) || about;
  $("lens-about").textContent = about;
  document.querySelectorAll(".lenses button").forEach((b) => {
    const on = b.dataset.lens === state.lens;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on);
  });
  document.body.dataset.lens = state.lens;
  let html;
  if (state.lens === "story") {
    const outline = storyViewMode() === "outline";
    if (!state.model.place.size && !state.model.acts.length) {
      html = editor && gm ? editor.emptyHTML("story") : empty(gm ? "This adventure has no acts or scenes yet." : "The players have not played a scene yet.",
        gm ? "Add act and scene nodes, part_of edges from scenes to acts and leads_to edges between scenes." : "Scenes appear here as the Tabula log records them.");
    } else if (outline) html = storyOutline(G, state.model, u);
    else html = storySVG(G, state.model, state.layout, u);
    view.classList.toggle("diagram", !outline && state.model.place.size > 0);
  } else {
    view.classList.remove("diagram");
    html = { mystery: mysteryHTML, cast: castHTML, places: placesHTML }[state.lens](G, u);
    if (editor && gm && /class="empty-state"/.test(html) && !html.includes("data-new")) html = editor.emptyHTML(state.lens);
  }
  view.innerHTML = html;
  if (state.ghost.size) view.querySelectorAll("[data-id]").forEach((el) => { if (state.ghost.has(el.dataset.id)) el.classList.add("ghost"); });
  view.classList.toggle("focus", !!state.sel);
  if (state.sel && state.lens !== "story") {
    // fade the cards that hold neither the selection nor its neighbours
    view.querySelectorAll("[data-card]").forEach((c) => c.classList.toggle("faded", !c.querySelector(".sel, .near") && !c.matches(".sel, .near")));
  }
  applyZoom();
  view.scrollLeft = keep[0];
  view.scrollTop = keep[1];
  renderTools();
  renderLegend();
  if (editor) editor.afterRender();
}

function storyViewMode() { return state.storyView || (phone.matches ? "outline" : "diagram"); }

function renderTools() {
  const t = $("stage-tools");
  const parts = [];
  if (state.lens === "story" && state.model.place.size) {
    const mode = storyViewMode();
    parts.push(`<div class="seg small" role="group" aria-label="Story as"><button data-view="diagram" class="${mode === "diagram" ? "on" : ""}" aria-pressed="${mode === "diagram"}">Diagram</button><button data-view="outline" class="${mode === "outline" ? "on" : ""}" aria-pressed="${mode === "outline"}">List</button></div>`);
    if (mode === "diagram") parts.push(`<div class="seg small" role="group" aria-label="Zoom"><button data-zoom="out" aria-label="Zoom out">−</button><button data-zoom="fit">Fit</button><button data-zoom="in" aria-label="Zoom in">+</button></div>`);
  }
  if (editor && state.audience === "gm") parts.unshift(editor.toolsHTML(state.lens));
  if (state.sel) parts.push(`<button class="clear" data-clear="1">Clear focus: ${esc(state.G.name(state.sel))} ✕</button>`);
  t.innerHTML = parts.join("");
  t.hidden = !parts.length;
}

function renderLegend() {
  const gm = state.audience === "gm";
  const kinds = { story: ["act", "scene"], mystery: ["secret", "clue", "check"], cast: ["faction", "npc", "scene", "honour"], places: ["location", "npc", "faction", "item", "map"] }[state.lens];
  const present = kinds.filter((k) => state.G.ofKind(k).length);
  const out = present.map((k) => `<span class="key ${kindClass(k)}"><span class="dot"></span>${esc(kindLabel(k))}</span>`);
  if (state.lens === "story" && storyViewMode() === "diagram" && state.model.place.size) {
    const drawn = new Set(state.layout.paths.map((p) => p.type));
    if (drawn.size) out.push(`<span class="sep"></span>`);
    for (const [k, label] of STORY_EDGES.filter(([k]) => drawn.has(k))) {
      const hint = k === "opens" && !state.show[k] ? ": on focus (click to show all)" : "";
      out.push(`<button class="key edge-toggle${state.show[k] ? " on" : ""}${hint ? " soft" : ""}" data-edge="${k}" aria-pressed="${state.show[k]}" title="Show or hide these lines">` +
        `<svg width="30" height="10" aria-hidden="true"><line class="edge e-${k}" x1="1" y1="5" x2="29" y2="5"/></svg>${esc(label)}${hint}</button>`);
    }
  }
  if (state.lens === "story" && state.model.needs.size) out.push(`<span class="key"><svg class="lock" width="11" height="13" viewBox="0 0 11 13" aria-hidden="true">${LOCK}</svg>the clues a scene needs</span>`);
  if (state.lens === "mystery" && gm) out.push(`<span class="key"><span class="three three-ok"><b>3/3</b> clues</span> enough</span><span class="key"><span class="three three-short"><b>1/3</b> clue</span> too few: aim for three</span>`);
  if (gm) out.push(`<span class="key"><span class="gm-mark">GM ONLY</span> players never see it</span>`);
  if (editor && gm) out.push(`<span class="key"><span class="handle" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5"/><circle class="handle-dot" cx="7" cy="7" r="2"/></svg></span> drag onto another card to link them (or click it)</span>`);
  if (gm && state.issues.length) out.push(`<span class="key"><span class="issue-mark sev-warning">!</span> a design issue</span><span class="key"><span class="issue-mark sev-info">i</span> a design note (both in Issues)</span>`);
  if (state.foldBy.size) out.push(`<span class="key"><span class="fold-chip">✓ played</span> in the example evening's play log</span>`);
  $("legend").innerHTML = out.join("");
}

function applyZoom() {
  const svg = $("view").querySelector("svg.story");
  if (!svg) return;
  const lay = state.layout;
  if (state.zoom === null) state.zoom = fitZoom(true);
  svg.setAttribute("width", Math.round(lay.width * state.zoom));
  svg.setAttribute("height", Math.round(lay.height * state.zoom));
}

function fitZoom(widthOnly) {
  const v = $("view"), lay = state.layout;
  const w = (v.clientWidth || 900) - 8, h = (v.clientHeight || 600) - 8;
  const z = widthOnly ? w / lay.width : Math.min(w / lay.width, h / lay.height);
  return Math.max(widthOnly ? 0.8 : 0.3, Math.min(1, z));
}

// ------------------------------------------------------------ selection --

function select(id, { scroll = false, from = "" } = {}) {
  if (!state.G || !state.G.has(id)) return false;
  if (editor) editor.beforeSelect();
  state.sel = id;
  render();
  renderPanel(id);
  showTab("node");
  openSheet(true);
  if (phone.matches && !scroll) {
    // keep what was picked above the sheet
    const el = $("view").querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (el && el.getBoundingClientRect().bottom > window.innerHeight * 0.4) el.scrollIntoView({ block: "start", behavior: "instant" });
  }
  if (scroll) {
    const el = $("view").querySelector(`.sel[data-id="${CSS.escape(id)}"]`) || $("view").querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (el) el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  }
  if (from !== "message") post({ advgraph: "selected", id, kind: state.G.kind(id), name: state.G.name(id) });
  return true;
}

function clearFocus() {
  state.sel = null;
  render();
  $("tab-node").innerHTML = panelHint();
  post({ advgraph: "selected", id: null });
}

const LINK_WORDS = {
  leads_to: ["leads to", "comes after"], reveals: ["reveals", "revealed by"], points_to: ["points to", "pointed to by"],
  knows: ["knows", "known by"], hides: ["keeps", "kept by"], is_in: ["is in", "holds"], appears_in: ["appears in", "has on stage"],
  part_of: ["is part of", "has part"], member_of: ["member of", "has member"], offers: ["offers", "offered by"], has: ["has", "held by"],
  given_to: ["given to", "receives"], hands_out: ["hands out", "handed out in"], requires: ["needs", "needed by"], depicts: ["shows", "shown on"],
  uses_stats: ["uses stats", "stats of"], at: ["at", "rules checks here"], in_rules: ["in rules", "rules of"], attached_to: ["attached to", "has attached"],
  relates_to: ["relates to", "related from"],
};

function richText(text) {
  return linkParts(text).map((p) => (p.id && state.G.has(p.id) ? `<a data-go="${esc(p.id)}">${esc(p.text)}</a>` : esc(p.text))).join("");
}

const human = (k) => k.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
function valueHTML(v) {
  const one = (x) => (typeof x === "string" && state.G.has(x) ? `<a data-go="${esc(x)}">${esc(state.G.name(x))}</a>` : esc(x));
  if (Array.isArray(v)) {
    const u = [...new Set(v)];
    if (u.length && u.every((x) => Number.isInteger(x)) && u.length === v.length && v.every((x, i) => i === 0 || x === v[i - 1] + 1) && v.length > 1) return `${v[0]}–${v[v.length - 1]}`;
    return u.map(one).join(", ");
  }
  if (typeof v === "boolean") return v ? "yes" : "no";
  return typeof v === "string" ? richText(v).replace(/^([a-z0-9][a-z0-9._-]*)$/, (m) => (state.G.has(m) ? one(m) : m)) : esc(v);
}
// what each check is about, in words (adventure_graph/checks.py)
const CHECK_WORDS = {
  three_clue_rule: "Fewer than three clues", three_clue_rule_rules: "Three clues only with the rules checks", no_start: "No starting point",
  unreachable_scene: "A scene play never reaches", npc_nowhere: "An NPC in no scene", npc_offstage: "Offstage by design",
  handout_no_recipient: "A handout nobody gets", clue_no_target: "A clue that leads nowhere", requirement_unrevealable: "A need nothing can meet",
  dangling_ref: "A link to nothing", gm_leak: "GM-only content visible to players", commercial_in_public: "Commercial content in a public file",
  commercial_dataset_public: "A commercial dataset in public", missing_translation: "A missing translation",
  source_other_ruleset: "A book from another ruleset", npc_no_sheet: "In a fight with no sheet", sheet_other_ruleset: "A sheet for another ruleset",
};
const checkWords = (k) => CHECK_WORDS[k] || k.replace(/_/g, " ");
/** a check's message with node ids turned into names */
const detailText = (s) => esc(String(s).replace(/\(([a-z0-9][a-z0-9._-]*(?:, [a-z0-9][a-z0-9._-]*)*)\)/g, (m, list) =>
  `(${list.split(", ").map((x) => (state.G.has(x) ? state.G.name(x) : x)).join(", ")})`));

function fieldRows(p, prefix) {
  const out = [];
  for (const [k, v] of Object.entries(p).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!k.startsWith(prefix)) continue;
    const rest = k.slice(prefix.length);
    const m = rest.match(/^(.*)_([a-z]{2})$/);
    if (m && m[2] !== state.lang) continue;
    out.push([human(m ? m[1] : rest), v]);
  }
  return out;
}

function renderPanel(id) {
  if (editor && state.audience === "gm") { editor.renderPanel(id); return; }
  const G = state.G, gm = state.audience === "gm";
  const p = G.nodes.get(id).p;   // from the audience's graph: the players' rows hold nothing GM-only
  const text = p[`text_${state.lang}`] || p.text_en || "";
  const data = fieldRows(p, "d_");
  const gmRows = gm ? fieldRows(p, "gm_").concat(fieldRows(p, "play_").map(([k, v]) => [`play: ${k}`, v])) : [];
  const issues = state.issuesBy.get(id) || [];
  const fold = state.foldBy.get(id);
  const groups = new Map();
  const add = (k, v) => { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v); };
  const opener = (e, other) => e.type === "leads_to" && G.kind(other) === "clue";
  for (const e of G.outs(id)) add(G.kind(id) === "clue" && e.type === "leads_to" ? "opens|x" : `${e.type}|out`, [e.b, e]);
  for (const e of G.ins(id)) add(opener(e, e.a) ? "opened|x" : `${e.type}|in`, [e.a, e]);
  const lenses = LENSES.filter((l) => l !== state.lens && appearsIn(l, id));
  $("tab-node").innerHTML =
    `<div class="kind ${kindClass(G.kind(id))}"><span class="dot"></span>${esc(kindLabel(G.kind(id)))}${p.system ? " · " + esc(p.system) : ""}${G.gmOnly(id) ? `<span class="gm-mark">GM ONLY</span>` : ""}</div>` +
    `<h2>${esc(G.name(id))}${sheetMark(p, state.sheets?.lang)}</h2>` +
    issues.map((i) => `<div class="issue ${esc(i.severity)}"><b>${esc(checkWords(i.kind))}</b> ${detailText(i.detail)}</div>`).join("") +
    (text ? `<p>${richText(text)}</p>` : "") +
    // the sheet: the GM's from the document; the players' only what their rows carry (a players' sheet)
    sheetBoxHTML(gm ? state.doc.nodes.find((n) => n.id === id) : nodeFromProps(id, p), { mode: gm ? "gm" : "players", host: app.host, info: state.sheets }) +
    (data.length ? `<details class="fields"${data.length <= 4 ? " open" : ""}><summary>Fields (${data.length})</summary><dl>${data.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${valueHTML(v)}</dd>`).join("")}</dl></details>` : "") +
    (gmRows.length ? `<div class="gmbox"><h3>For the GM only</h3><dl>${gmRows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${valueHTML(v)}</dd>`).join("")}</dl></div>` : "") +
    (fold ? `<p class="hint">In the example evening's play log (Tabula): <b>${esc(fold)}</b></p>` : "") +
    (lenses.length ? `<p class="also">Also in: ${lenses.map((l) => `<button type="button" class="link" data-lens-go="${l}">${l[0].toUpperCase() + l.slice(1)}</button>`).join(" · ")}</p>` : "") +
    (groups.size ? `<h3>Links</h3>` + [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, list]) => {
      const [type, dir] = k.split("|");
      const w = type === "opens" ? "opens the scene" : type === "opened" ? "opened by the clue" : (LINK_WORDS[type] || [type.replace(/_/g, " "), `← ${type.replace(/_/g, " ")}`])[dir === "out" ? 0 : 1];
      return `<div class="lgroup"><span class="lword">${esc(w)}</span><ul class="links">${list.sort(([a], [b]) => (G.name(a) < G.name(b) ? -1 : 1)).map(([o, e]) =>
        `<li><a data-go="${esc(o)}" class="${kindClass(G.kind(o))}"><span class="dot"></span>${esc(G.name(o))}</a>${gm && !state.allGm && e.p.visibility === "gm" ? `<span class="gm-mark">GM</span>` : ""}</li>`).join("")}</ul></div>`;
    }).join("") : "") +
    `<p class="cite">Cited in play logs as <code>adv:${esc(state.doc.adventure.id)}/${esc(id)}</code></p>`;
}

function appearsIn(lens, id) {
  const k = state.G.kind(id);
  if (lens === "story") return state.model.place.has(id) || k === "act";
  if (lens === "mystery") return ["secret", "clue", "check"].includes(k);
  if (lens === "cast") return ["npc", "faction"].includes(k);
  if (lens === "places") return k === "location" || state.G.outs(id, "is_in").length > 0;
  return false;
}

// --------------------------------------------------------------- checks --

function renderChecks() {
  const issues = state.issues;
  const gm = state.audience === "gm";
  // writing, the count is what is worth fixing; the notes (a missing translation...) are listed below it
  const counted = editor ? issues.filter((i) => i.severity !== "info") : issues;
  $("issue-count").textContent = gm && counted.length ? `(${counted.length})` : "";
  if (!gm) { $("tab-checks").innerHTML = `<p class="hint">The checks are the GM's: switch to GM to see them.</p>`; return; }
  const sev = { error: "Errors", warning: "Warnings: worth fixing", info: "Notes: by design, or for information" };
  const out = [`<p class="hint">Design issues the checks (<code>advgraph check</code>) found in the adventure: feedback for the writer, not dice rolls. Pick one to see it where it is.</p>`];
  if (!issues.length) out.push(`<p>No check found anything.</p>`);
  for (const s of ["error", "warning", "info"]) {
    const list = issues.filter((i) => i.severity === s);
    if (!list.length) continue;
    out.push(`<h3>${sev[s]} (${list.length})</h3>`);
    for (const i of list) {
      const names = (i.nodes || []).map((n) => (state.G.has(n) ? state.G.name(n) : n)).slice(0, 2).join(", ");
      out.push(`<button type="button" class="issue ${s} jump" data-issue="${esc(i.id)}"><b>${esc(checkWords(i.kind))}</b> ${detailText(i.detail)}<span class="go">Show ${esc(names)} →</span></button>`);
    }
  }
  out.push(`<h3>Run the same checks in the browser</h3><button class="runall" id="runall">Run in the browser</button><div id="live"></div>`);
  $("tab-checks").innerHTML = out.join("");
  $("runall").onclick = () => {
    $("live").innerHTML = state.checks.map((c) => {
      let n;
      try { n = q(c.cypher).length; } catch (e) { n = "error: " + e.message; }
      return `<div class="issue ${esc(c.severity)}"><b>${esc(c.name)}</b>: ${esc(n)} row(s)<div class="cy">${esc(c.cypher)}</div></div>`;
    }).join("");
  };
}

function jumpToIssue(issueId) {
  const i = state.issues.find((x) => x.id === issueId);
  const id = i && (i.nodes || []).find((n) => state.G.has(n));
  if (!id) return;
  const home = HOME[state.G.kind(id)];
  if (home) state.lens = home;
  $("view").scrollTo(0, 0);
  select(id, { scroll: true });
}

function showTab(t) {
  document.querySelectorAll(".tabs button[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  for (const x of ["node", "checks", "cypher"]) $(`tab-${x}`).hidden = x !== t;
}

function openSheet(open) {
  $("panel").classList.toggle("open", open);
  document.body.classList.toggle("sheet-open", open);
}

// ------------------------------------------------------- who is looking --

function setAudience(a, seat) {
  state.audience = a === "players" ? "players" : "gm";
  if (seat && state.fold && state.fold.seats[seat]) state.seat = seat;
  const gm = state.audience === "gm";
  $("as-gm").classList.toggle("on", gm);
  $("as-players").classList.toggle("on", !gm);
  $("as-gm").setAttribute("aria-pressed", gm);
  $("as-players").setAttribute("aria-pressed", !gm);
  $("seat").hidden = gm || !$("seat").options.length || (!!state.tryAs && !state.tryAs.seat);
  $("seat").value = state.seat || "";
  document.body.dataset.audience = state.audience;
  const w = $("who");
  w.className = "who " + (gm ? "is-gm" : "is-players");
  if (gm) state.tryAs = null;
  if (!gm) for (const x of ["result", "live"]) if ($(x)) $(x).innerHTML = "";   // nothing the GM ran stays in the page
  w.innerHTML = gm
    ? `<b>GM view${editor ? ", editing" : ""}:</b> everything, including what only the GM knows (marked <span class="gm-mark">GM ONLY</span>). Don't show this screen to the players.`
    : state.tryAs
      ? `<b>Trying as a player:</b> what a player would know after ${esc(state.tryAs.label)}. Nothing GM-only is in this view. <button type="button" class="link" id="try-back">Back to editing</button>`
    : state.fold
      ? `<b>Players' view, for player ${esc(state.seat)}:</b> only what is open to everyone, and what the table and that player have found so far (the example evening's play log, through entry ${esc(state.fold.through)}).`
      : `<b>Players' view:</b> only what is open to everyone.`;
  document.querySelector('[data-tab="cypher"]').hidden = !gm;
  document.querySelector('[data-tab="checks"]').hidden = !gm;
  if (!gm) showTab("node");
  if (editor) editor.audienceChanged(state.audience);
  rebuild();
  render();
  renderChecks();
  if (state.sel && state.G.has(state.sel)) renderPanel(state.sel);
  else { state.sel = null; $("tab-node").innerHTML = panelHint(); }
  const back = $("try-back");
  if (back) back.onclick = () => setAudience("gm");
}

function setLens(l) {
  if (!LENSES.includes(l)) return;
  state.lens = l;
  $("view").scrollTo(0, 0);
  render();
}

function setTheme(t, save = true) {
  state.theme = ["light", "dark"].includes(t) ? t : "auto";
  if (state.theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = state.theme;
  const label = { auto: "automatic", light: "light", dark: "dark" }[state.theme];
  $("theme").setAttribute("aria-label", `Colour theme: ${label}. Change it`);
  $("theme").title = `Theme: ${label}`;
  $("theme").textContent = { auto: "◐", light: "☀", dark: "☾" }[state.theme];
  if (save) writePref("theme", state.theme);
}

function readPref(k) { try { return localStorage.getItem(`advgraph.${k}`); } catch { return null; } }
function writePref(k, v) { try { localStorage.setItem(`advgraph.${k}`, v); } catch { /* private window */ } }

// ------------------------------------------------- the embedding page --
// An embedding page (gm-central, AOTM) talks to the viewer with postMessage:
//   {advgraph: "select", id} | {advgraph: "lens", lens} | {advgraph: "audience", audience, seat}
//   {advgraph: "theme", theme} | {advgraph: "load", doc, fold}
// and hears {advgraph: "ready"} and {advgraph: "selected", id, kind, name}. Messages are taken only
// from the parent window at ?origin (or this page's own origin), and sent only there.
const ORIGIN = params.get("origin") || location.origin;
function post(msg) { if (window.parent !== window) window.parent.postMessage(msg, ORIGIN); }
window.addEventListener("message", (e) => {
  if (window.parent === window || e.source !== window.parent || e.origin !== ORIGIN) return;
  const m = e.data;
  if (!m || typeof m !== "object" || typeof m.advgraph !== "string" || !state.db) return;
  if (m.advgraph === "select") select(String(m.id), { scroll: true, from: "message" });
  else if (m.advgraph === "lens") setLens(m.lens);
  else if (m.advgraph === "audience") setAudience(m.audience, m.seat);
  else if (m.advgraph === "theme") setTheme(m.theme, false);
  else if (m.advgraph === "sheets") setSheets(m);
  else if (m.advgraph === "load" && m.doc) {
    loadDoc(m.doc, m.fold);
    if (editor) editor.loaded(m.doc);
    setAudience(state.audience);
    post({ advgraph: "ready", adventure: m.doc.adventure.id, ...(editor ? { edit: true, protocol: 1 } : {}) });
  } else if (editor) editor.message(m);
});

/** The host's summaries of the nodes' sheets (sheets.js): kept, and Details drawn again. */
function setSheets(m) {
  const sums = m.summaries && typeof m.summaries === "object" ? m.summaries : {};
  state.sheets = { lang: m.lang === "it" ? "it" : "en", template: m.template && typeof m.template === "object" ? { id: String(m.template.id || ""), title: String(m.template.title || m.template.id || "") } : null, summaries: sums };
  if (state.G) { render(); if (state.sel && state.G.has(state.sel)) renderPanel(state.sel); }
}
/** "Give them a sheet" / "Open the sheet": the host opens its own sheet editor. */
function openNodeSheet(id) {
  const n = state.doc.nodes.find((x) => x.id === id);
  if (n) post({ advgraph: "sheet-open", nodeId: id, kind: n.kind, has: !!n.sheet });
}

// ---------------------------------------------------------------- wiring --

function wire() {
  $("as-gm").onclick = () => setAudience("gm");
  $("as-players").onclick = () => setAudience("players");
  $("seat").onchange = (e) => setAudience("players", e.target.value);
  $("lang").onchange = (e) => {
    state.lang = e.target.value;
    $("title").textContent = state.doc.adventure.title[state.lang] || state.doc.adventure.title.en;
    setAudience(state.audience);
  };
  $("theme").onclick = () => setTheme({ auto: "light", light: "dark", dark: "auto" }[state.theme]);
  document.querySelectorAll(".lenses button").forEach((b) => (b.onclick = () => setLens(b.dataset.lens)));
  document.querySelectorAll(".tabs button[data-tab]").forEach((b) => (b.onclick = () => { showTab(b.dataset.tab); openSheet(true); }));
  $("sheet-close").onclick = () => openSheet(false);
  $("key-toggle").onclick = () => {
    const open = !document.body.classList.contains("key-open");
    document.body.classList.toggle("key-open", open);
    $("key-toggle").setAttribute("aria-expanded", open);
  };
  const view = $("view");
  view.addEventListener("click", (e) => {
    const t = e.target.closest("[data-sel], svg .node[data-id]");
    if (t) { select(t.dataset.sel || t.dataset.id); return; }
    if (state.sel && !dragged && (e.target === view || e.target.matches("svg.story, .lane-bg"))) clearFocus();
  });
  view.addEventListener("keydown", (e) => {
    const g = e.target.closest("svg .node[data-id]");
    if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(g.dataset.id); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.sel && !["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) && !document.querySelector("dialog[open]")) clearFocus(); });
  $("stage-tools").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.view) { state.storyView = b.dataset.view; render(); }
    if (b.dataset.zoom) {
      state.zoom = b.dataset.zoom === "fit" ? fitZoom(false) : Math.max(0.3, Math.min(2, state.zoom * (b.dataset.zoom === "in" ? 1.25 : 0.8)));
      applyZoom();
    }
    if (b.dataset.clear) clearFocus();
  });
  $("legend").addEventListener("click", (e) => {
    const b = e.target.closest("[data-edge]");
    if (b) { state.show[b.dataset.edge] = !state.show[b.dataset.edge]; render(); }
  });
  $("tab-node").addEventListener("click", (e) => {
    const a = e.target.closest("[data-go]");
    if (a) { select(a.dataset.go, { scroll: true }); return; }
    const so = e.target.closest("[data-sheet-open]");
    if (so) { openNodeSheet(so.dataset.sheetOpen); return; }
    const l = e.target.closest("[data-lens-go]");
    if (l) { state.lens = l.dataset.lensGo; $("view").scrollTo(0, 0); select(state.sel, { scroll: true }); }
  });
  $("tab-checks").addEventListener("click", (e) => { const b = e.target.closest("[data-issue]"); if (b) jumpToIssue(b.dataset.issue); });
  const find = () => {
    const s = $("search").value.trim().toLowerCase();
    if (!s) return;
    const G = state.G;
    const ids = [...G.nodes.keys()];
    const hit = ids.find((id) => G.name(id).toLowerCase() === s) || ids.find((id) => G.name(id).toLowerCase().includes(s)) || ids.find((id) => id.includes(s));
    if (hit) select(hit, { scroll: true });
  };
  $("search").addEventListener("change", find);
  $("search").addEventListener("keydown", (e) => { if (e.key === "Enter") find(); });
  $("examples").onchange = (e) => { if (e.target.value !== "") $("cypher").value = EXAMPLES[+e.target.value][1]; };
  $("run").onclick = () => {
    try {
      const rows = q($("cypher").value);
      const cols = rows.length ? Object.keys(rows[0]) : [];
      $("result").innerHTML = `<p>${rows.length} row(s)</p><table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>` +
        rows.slice(0, 200).map((r) => `<tr>${cols.map((c) => `<td>${esc(typeof r[c] === "object" ? JSON.stringify(r[c]) : r[c])}</td>`).join("")}</tr>`).join("") + "</table>";
    } catch (err) { $("result").textContent = err.message; }
  };
  // drag the diagram with the mouse; touch scrolls natively
  let drag = null;
  view.addEventListener("pointerdown", (e) => {
    dragged = false;
    if (e.pointerType !== "mouse" || !view.classList.contains("diagram") || e.target.closest(".node")) return;
    drag = [e.clientX, e.clientY, view.scrollLeft, view.scrollTop];
  });
  window.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (Math.abs(e.clientX - drag[0]) + Math.abs(e.clientY - drag[1]) > 4) { dragged = true; view.classList.add("dragging"); }
    view.scrollLeft = drag[2] - (e.clientX - drag[0]);
    view.scrollTop = drag[3] - (e.clientY - drag[1]);
  });
  window.addEventListener("pointerup", () => { drag = null; view.classList.remove("dragging"); setTimeout(() => (dragged = false), 0); });
  phone.addEventListener("change", () => { if (!state.storyView) render(); });
}

// what editor.js may use
const app = {
  state, $, q, post, select, clearFocus, render, renderPanel, showDoc, setAudience, setLens, jumpToIssue, showTab, openSheet, checkWords, detailText,
  loadDoc: (doc) => loadDoc(doc, null, { keep: true }),
  host: window.parent !== window, phone, params, LENSES, HOME, openNodeSheet,
};

start().catch((err) => {
  console.error(err);
  $("view").innerHTML = `<div class="empty-state"><p class="empty-title">The adventure could not be loaded.</p><p class="issue error">${esc(err.message)}</p></div>`;
  document.body.dataset.ready = "failed";
});
