// The GM's editing mode (?edit): create and write an adventure in the four lenses.
//
// Every change is an operation in the library's propose_edit vocabulary (ops.js). With a host
// (the viewer in an iframe: AOTM, gm-central), the viewer shows the change at once and posts
//   {advgraph: "edit", clientId, ops, label, kind: "do"|"undo"|"redo", acceptWarnings: true}
// and waits for {advgraph: "applied", clientId, doc, issues} (the host's document becomes the
// truth) or {advgraph: "refused", clientId, reason, newIssues} (the change is rolled back and the
// refusal shown in words). Standalone, it applies the operations here, runs the checks here
// (checks.js), keeps a draft in this browser, and offers the file as JSON.
//
// Suggestions (host only): {advgraph: "suggest", kind: "clues"|"next-scene"|"npc", nodeId, requestId}
// out; {advgraph: "proposal", proposalId, ops, provenance, licence, issues, summary} in, shown as a
// ghost preview; {advgraph: "proposal-accept", proposalId, clientId, ops} or
// {advgraph: "proposal-dismiss", proposalId} out. An accepted proposal is answered like an edit.
//
// Rulesets (1.2): `books` may mark each book's ruleset ({ruleset: "its title", other: true} for a
// book from another ruleset than the adventure's), name the rulesets (`rulesetTitles: {id: title}`)
// and say what the list holds (`scope: "rulesets" | "all"`): the Source field then has "Show books
// from every ruleset", which posts {advgraph: "books-scope", scope}; the host answers with `books`.
// Sheets (1.3): an NPC or a pregen has "Give them a sheet" / "Open the sheet" with a host, which
// posts {advgraph: "sheet-open", nodeId, kind, has}; the host opens its own sheet editor and writes
// `sheet` itself (a checked edit), then sends the new document (`applied` with clientId null) and
// {advgraph: "sheets", lang, template, summaries} for the read-only summary Details shows. "Who can
// see the sheet" and "Remove the sheet" are edits made here (update_node, set.sheet).
// A node's source (GM only): {advgraph: "books", books: [{productId, title}], lang} in (the GM's
// books, offered beside the adventure's sources); picking one that is not a source yet posts
// {advgraph: "source-add", requestId, productId, nodeId, pageLabel?, section?}, answered by
// applied {clientId: null, doc} then {advgraph: "source-added", requestId, sourceId} or
// {advgraph: "source-refused", requestId, reason}; "Look it up in the book" posts
// {advgraph: "source-lookup", requestId, nodeId, sourceId, productId, packId, pageLabel, section, query}.
import * as O from "./ops.js";
import { evaluate, diffIssues, otherRulesetSources } from "./checks.js";
import { esc, kindLabel, kindClass, newBtn, HONOUR_ICONS, honourIcon } from "./ui.js";
import { sheetBoxHTML, sheetMark, sheetWords, sheetVisibility } from "./sheets.js";

const TIMEOUT = 20000;
const DRAFT = "advgraph.draft";
const HOME_OF = { scene: "story", act: "story", secret: "mystery", clue: "mystery", check: "mystery", npc: "cast", faction: "cast", honour: "cast", location: "places" };
const GM_KEY = { clue: "behind", npc: "wants", hook: "text", lever: "condition", honour: "notes" };
const GM_LABEL = { behind: "What is really behind it", wants: "What they want", text: "Where it leads", condition: "On what condition", notes: "Notes" };
const NAME_LABEL = { clue: "What the players find", secret: "The secret, in a few words", scene: "Scene", act: "Act", npc: "Name", faction: "Faction", location: "Place", honour: "The honour's name" };
const TEXT_LABEL = { clue: "The clue as the players get it", secret: "What is really going on", scene: "What happens", npc: "Who they are, as the players see them", location: "What the place is like", honour: "What it means, as the player reads it once given" };
const LANG_NAME = { en: "English", it: "Italiano" };
const REL_HINT = {
  leads_to: "comes next in play", reveals: "the players can learn it there", points_to: "it suggests that secret", knows: "can tell it", hides: "keeps it secret",
  appears_in: "on stage there", part_of: "inside it", is_in: "it is there", requires: "must be found first", member_of: "belongs to it", relates_to: "any other way",
  at: "rolled there", hands_out: "given to the players there", offers: "the players can take it up",
};
// The Source field's own words, in the host's language ({advgraph: "books", lang}); the rest of the
// editor is in English.
const SRC_T = {
  en: {
    legend: "Source", help: "The book this card comes from, and where in it (GM only: players never see it).",
    book: "Book", none: "None", ours: "This adventure's sources", theirs: "Your other books (adds it to this adventure's sources)",
    page: "Page", section: "Section", sectionPh: "Part 1 > The Lamp Room", lookup: "Look it up in the book",
    lookupHelp: "Shows the book's passages around the page or section if you own the book; otherwise, the reference and where to find it.",
    adding: (t) => `Adding “${t}” to this adventure's sources…`, added: (t) => `“${t}” is now one of this adventure's sources.`,
    notAdded: "Not added", noAnswer: "The page around this one did not answer within 20 seconds. Try again.",
    pickFirst: "Pick the book first.", asked: "Looking it up: the passages show above the adventure.",
    other: (r) => (r ? `another ruleset: ${r}` : "another ruleset"), others: "Books from other rulesets (adds it to this adventure's sources)",
    showAll: "Show books from every ruleset",
    showAllHelp: "The list offers your books for this adventure's rulesets, beside the books it already cites. Tick this to pick a book from any other ruleset.",
    otherNote: (r) => `This book is from another ruleset${r ? ` (${r})` : ""}. You can cite it all the same: the checks only add a note.`,
  },
  it: {
    legend: "Fonte", help: "Il libro da cui viene questa scheda, e dove (solo per il GM: i giocatori non la vedono mai).",
    book: "Libro", none: "Nessuna", ours: "Le fonti di questa avventura", theirs: "I tuoi altri libri (lo aggiunge alle fonti dell'avventura)",
    page: "Pagina", section: "Sezione", sectionPh: "Parte 1 > La sala delle lanterne", lookup: "Cerca nel libro",
    lookupHelp: "Mostra i passi del libro intorno alla pagina o alla sezione se lo possiedi; altrimenti, il riferimento e dove trovarlo.",
    adding: (t) => `Aggiungo “${t}” alle fonti di questa avventura…`, added: (t) => `“${t}” è ora una delle fonti di questa avventura.`,
    notAdded: "Non aggiunto", noAnswer: "La pagina intorno a questa non ha risposto entro 20 secondi. Riprova.",
    pickFirst: "Scegli prima il libro.", asked: "Cerco: i brani compaiono sopra l'avventura.",
    other: (r) => (r ? `altro regolamento: ${r}` : "altro regolamento"), others: "Libri di altri regolamenti (lo aggiunge alle fonti dell'avventura)",
    showAll: "Mostra i libri di ogni regolamento",
    showAllHelp: "L'elenco propone i tuoi libri per i regolamenti di questa avventura, oltre a quelli che cita già. Spunta qui per scegliere un libro di un altro regolamento.",
    otherNote: (r) => `Questo libro è di un altro regolamento${r ? ` (${r})` : ""}. Puoi citarlo comunque: i controlli aggiungono solo una nota.`,
  },
};
const SUGGEST = { secret: ["clues", "Suggest clues"], scene: ["next-scene", "Suggest the next scene"], faction: ["npc", "Suggest an NPC"] };

export function initEditor(app) {
  const S = app.state, $ = app.$;
  const ed = {
    host: app.host, doc: S.doc, confirmed: S.doc, pending: [], undo: [], redo: [], retired: new Set(),
    proposal: null, notice: null, status: null, lang: S.lang, session: Math.random().toString(36).slice(2, 8), n: 0, req: 0,
    drag: null, suppressClick: false, asked: null,
    books: [], uiLang: "en", sourceReq: null, sourceNotice: null, bookScope: null, rulesetTitles: {},
  };
  const T = () => SRC_T[ed.uiLang] || SRC_T.en;
  document.body.classList.add("editing");

  // the checks, as this page runs them (a host's own answer replaces them)
  if (!ed.host) {
    const issues = evaluate(S.doc);
    if (JSON.stringify(issues.map((i) => i.id)) !== JSON.stringify((S.doc.issues || []).map((i) => i.id).sort())) {
      ed.doc = ed.confirmed = { ...S.doc, issues };
      app.loadDoc(ed.doc);
    }
  }

  // ------------------------------------------------------------- helpers --
  const node = (id) => O.nodeOf(ed.doc, id);
  const nm = (id) => { const n = node(id); return n ? n.name[S.lang] || n.name.en || Object.values(n.name)[0] || id : id; };
  const langs = () => ed.doc.adventure.languages || ["en"];
  const G = () => S.G;
  const words = (s) => String(s).replace(/^Operation \d+ \([^)]*\) is not valid: /, "").replace(/^Operation \d+: /, "")
    .replace(/node '([a-z0-9][a-z0-9._-]*)'/g, (m, id) => (node(id) ? `“${nm(id)}”` : m));

  function show(doc, ghost = null) { app.showDoc(doc, { ghost }); }

  // ------------------------------------------------------------- commit --
  /** Apply `built.ops` (a do, an undo or a redo): locally at once, and through the host if there is one. */
  function commit(built, { kind = "do", entry = null, proposalId = null, select = true } = {}) {
    if (!built.ops || !built.ops.length) return false;
    const base = ed.doc;
    let next;
    try { next = O.applyOps(base, built.ops).doc; } catch (e) {
      if (!(e instanceof O.Rejected)) throw e;
      refuse(built.label, words(e.reason), [], true);
      return false;
    }
    const after = evaluate(next);
    const { added, gone } = diffIssues(base.issues || [], after);
    const errors = added.filter((i) => i.severity === "error");
    if (errors.length) { refuse(built.label, "It would break a rule the checks enforce.", errors, true); return false; }
    const inverse = O.inverseOps(base, built.ops);
    next.issues = after;
    for (const op of built.ops) if (op.op === "remove_node") ed.retired.add(op.id);
    const e = entry || { ops: built.ops, inverse, label: built.label };
    if (kind === "do") { ed.undo.push(e); ed.redo = []; } else if (kind === "undo") ed.redo.push(e); else ed.undo.push(e);
    ed.doc = next;
    ed.notice = null;
    const warn = added.filter((i) => i.severity === "warning").length, fixed = gone.filter((i) => i.severity !== "info").length;
    ed.status = { text: `${kind === "undo" ? "Undone" : kind === "redo" ? "Redone" : "Done"}: ${built.label}.` +
      (fixed ? ` ${fixed} issue${fixed > 1 ? "s" : ""} fixed.` : "") + (warn ? ` ${warn} new thing${warn > 1 ? "s" : ""} to fix (see What's missing).` : ""), tone: "ok" };
    if (ed.host) {
      const clientId = `${ed.session}-${++ed.n}`;
      const p = { clientId, ops: built.ops, label: built.label, kind, entry: e, timer: setTimeout(() => timeout(clientId), TIMEOUT) };
      ed.pending.push(p);
      app.post(proposalId ? { advgraph: "proposal-accept", proposalId, clientId, ops: built.ops }
        : { advgraph: "edit", clientId, ops: built.ops, label: built.label, kind, acceptWarnings: true });
    } else {
      ed.confirmed = next;
      ed.unsaved = true;
      saveDraft();
    }
    if (ed.proposal && !proposalId) preview(ed.proposal); else show(next);
    if (select && built.id && kind === "do" && S.G.has(built.id)) {
      const home = HOME_OF[node(built.id)?.kind];
      if (home && home !== S.lens && !built.stay) S.lens = home;
      app.select(built.id, { scroll: true });
    }
    renderBar();
    return true;
  }

  function rebase() {
    let d = ed.confirmed;
    for (const p of ed.pending) { try { d = O.applyOps(d, p.ops).doc; } catch { /* the host will say */ } }
    if (ed.pending.length) d.issues = evaluate(d);
    ed.doc = d;
    if (ed.proposal) preview(ed.proposal); else show(d);
    renderBar();
  }

  function unstack(p) {
    const drop = (list, x) => { const k = list.lastIndexOf(x); if (k >= 0) list.splice(k, 1); };
    if (p.kind === "do") drop(ed.undo, p.entry);
    else if (p.kind === "undo") { drop(ed.redo, p.entry); ed.undo.push(p.entry); } else { drop(ed.undo, p.entry); ed.redo.push(p.entry); }
  }

  function applied(m) {
    const p = ed.pending.find((x) => x.clientId === m.clientId);
    if (p) { clearTimeout(p.timer); ed.pending = ed.pending.filter((x) => x !== p); }
    if (m.doc && m.doc.format === "ofm-adventure/1") {
      const issues = Array.isArray(m.issues) ? m.issues : Array.isArray(m.doc.issues) ? m.doc.issues : evaluate(m.doc);
      ed.confirmed = { ...m.doc, issues };
    }
    if (p && !ed.pending.length) ed.status = { text: `Saved: ${p.label}.`, tone: "ok" };
    rebase();
  }

  function refused(m) {
    const p = ed.pending.find((x) => x.clientId === m.clientId);
    if (!p) return;
    clearTimeout(p.timer);
    ed.pending = ed.pending.filter((x) => x !== p);
    unstack(p);
    rebase();
    refuse(p.label, m.reason || "The host refused the change.", Array.isArray(m.newIssues) ? m.newIssues : [], false);
  }

  function timeout(clientId) {
    refused({ clientId, reason: "The page around this one did not answer within 20 seconds, so the change was undone. Check the connection and try again." });
  }

  /** A change that did not happen, in words, with the issues it would have made. */
  function refuse(label, reason, issues, local) {
    ed.notice = { type: "refusal", label, reason, issues, local };
    ed.status = { text: `Not saved: ${label}.`, tone: "bad" };
    renderBar();
    renderNotice();
    app.openSheet(true);
  }

  // ------------------------------------------------------------ undo, redo --
  function undo() {
    const e = ed.undo.pop();
    if (!e) return;
    if (!commit({ ops: e.inverse, label: e.label }, { kind: "undo", entry: e, select: false })) ed.undo.push(e);
  }
  function redo() {
    const e = ed.redo.pop();
    if (!e) return;
    if (!commit({ ops: e.ops, label: e.label }, { kind: "redo", entry: e, select: false })) ed.redo.push(e);
  }

  // ------------------------------------------------------------ suggestions --
  function suggest(kind, nodeId) {
    const requestId = `${ed.session}-q${++ed.req}`;
    ed.asked = { kind, nodeId, requestId };
    app.post({ advgraph: "suggest", kind, nodeId, requestId });
    ed.status = { text: `Asked for a suggestion: ${SUGGEST[node(nodeId)?.kind]?.[1].toLowerCase() || kind} for “${nm(nodeId)}”…`, tone: "wait" };
    renderBar();
  }

  function proposal(m) {
    if (!m.proposalId || !Array.isArray(m.ops)) return;
    if (ed.proposal && ed.proposal.proposalId !== m.proposalId) app.post({ advgraph: "proposal-dismiss", proposalId: ed.proposal.proposalId, replaced: true });
    ed.asked = null;
    ed.proposal = { ...m };
    ed.status = { text: "A suggestion is shown, dashed, in the lens: accept or dismiss it in Details.", tone: "wait" };
    preview(ed.proposal);
    renderBar();
    app.showTab("node");
    app.openSheet(true);
  }

  function preview(p) {
    try {
      const r = O.applyOps(ed.doc, p.ops);
      p.error = null;
      p.after = Array.isArray(p.issues) ? p.issues : evaluate(r.doc);
      r.doc.issues = p.after;
      p.ghost = new Set(p.ops.filter((o) => o.op === "add_node").map((o) => o.node.id));
      for (const o of p.ops) if (o.op === "update_node") p.ghost.add(o.id);
      p.first = p.ops.find((o) => o.op === "add_node")?.node.id;
      show(r.doc, p.ghost);
      const g = $("view").querySelector(".ghost");
      if (g && !p.scrolled) { g.scrollIntoView({ block: "center", behavior: "instant" }); p.scrolled = true; }
    } catch (e) {
      p.error = e instanceof O.Rejected ? words(e.reason) : String(e);
      show(ed.doc);
    }
    renderNotice();
  }

  function acceptProposal() {
    const p = ed.proposal;
    if (!p || p.error) return;
    ed.proposal = null;
    if (!commit({ ops: p.ops, label: p.summary ? `suggestion: ${p.summary}` : "the suggestion", id: p.first, stay: true }, { proposalId: p.proposalId })) {
      ed.proposal = p;
      preview(p);
    }
  }
  function dismissProposal() {
    const p = ed.proposal;
    if (!p) return;
    app.post({ advgraph: "proposal-dismiss", proposalId: p.proposalId });
    ed.proposal = null;
    ed.status = { text: "Suggestion dismissed.", tone: "ok" };
    show(ed.doc);
    renderBar();
    renderNotice();
  }

  // --------------------------------------------------------------- notices --
  // A refusal or a suggestion, at the top of the Details panel.
  function renderNotice() {
    const box = $("ed-notice");
    if (!box) return;
    if (S.audience !== "gm") { box.innerHTML = ""; box.hidden = true; return; }
    const out = [];
    const n = ed.notice;
    if (n && n.type === "refusal") {
      const reason = String(n.reason).replace(/\b([a-z]+(?:_[a-z]+)+)\b/g, (m) => (app.checkWords(m) !== m.replace(/_/g, " ") ? `“${app.checkWords(m).toLowerCase()}”` : m)).replace(/ issue\(s\)/g, " issue(s):");
      out.push(`<div class="refusal" role="alert"><b>Not saved: ${esc(n.label)}</b><p>${esc(n.issues.length && n.local ? "It would break a rule the checks enforce:" : reason)}</p>` +
        (n.issues.length ? n.issues.map((i) => issueButton(i)).join("") : "") +
        `<p class="small">${n.local ? "Nothing was changed. What you typed is still in its field: change it and try again." : "The change was rolled back: the adventure is as it was."}</p>` +
        `<button type="button" class="btn" data-notice-ok="1">OK</button></div>`);
    }
    const p = ed.proposal;
    if (p) out.push(proposalHTML(p));
    box.innerHTML = out.join("");
    box.hidden = !out.length;
  }

  function issueButton(i) {
    const names = [...new Set((i.nodes || []).filter((x) => node(x)).slice(0, 2).map(nm))].join(", ");
    return `<button type="button" class="issue ${esc(i.severity)} jump" data-issue-go="${esc((i.nodes || [])[0] || "")}" title="${esc(i.detail)}"><b>${esc(app.checkWords(i.kind))}</b> ${friendly(i)}${names ? `<span class="go">Show ${esc(names)} →</span>` : ""}</button>`;
  }

  /** "Fewer than three clues, a missing translation (×2)" */
  function kinds(list) {
    const n = new Map();
    for (const i of list) n.set(i.kind, (n.get(i.kind) || 0) + 1);
    return [...n].map(([k, c], j) => { const w = app.checkWords(k); return esc((j ? w.charAt(0).toLowerCase() + w.slice(1) : w) + (c > 1 ? ` (×${c})` : "")); }).join(", ");
  }

  /** An issue on the node being written, as what to do about it. */
  function friendly(i, id) {
    const L2 = (l) => LANG_NAME[l] || l;
    if (i.kind === "missing_translation") {
      const m = i.detail.match(/\.(name|text) has no ([a-z, ]+)\.$/);
      const ls = m ? m[2].split(", ") : [];
      return `Not written in ${esc(ls.map(L2).join(", ") || "every language")} yet: ${m && m[1] === "text" ? "what the players see" : "the name"}.` +
        ls.filter((l) => l !== ed.lang).slice(0, 1).map((l) => ` <button type="button" class="link" data-ed-lang="${esc(l)}">Write it in ${esc(L2(l))}</button>`).join("");
    }
    if (i.kind === "gm_leak" && /repeats GM-only text/.test(i.detail)) {
      const q = (i.detail.match(/“(.*)…”/) || [])[1] || "";
      return `What the players see would repeat GM-only text${q ? ` (“${esc(q.slice(0, 50))}…”)` : ""}. Keep your notes in the GM-only field.`;
    }
    if (i.kind === "gm_leak") return "The players could see a link to something only the GM may know. Make the link GM-only, or the other card visible to the players.";
    const t = {
      no_start: "Nothing is marked as where play starts: tick “Play starts here” on the first scene or act.",
      three_clue_rule: `${Math.max(0, (i.nodes || []).length - 1)}/3 clues lead here: add clues with “+ clue”, and say where each is found.`,
      three_clue_rule_rules: "Three clues only if the table plays with the rules checks: add a clue that needs no roll.",
      npc_nowhere: "In no scene yet: link them to a scene they appear in (Link to…, or drag the round handle onto a scene).",
      unreachable_scene: "Nothing leads here from where play starts: link a scene before it (leads to), or a clue that opens it.",
      clue_no_target: "Points to no secret: drag its round handle onto a secret, or use Link to…",
      handout_no_recipient: "Nobody gets it: link a scene that hands it out.",
      requirement_unrevealable: "It needs a clue that nothing reveals: say where that clue is found.",
    }[i.kind];
    return t ? `${esc(t)}` : app.detailText(i.detail);
  }

  function proposalHTML(p) {
    const pv = p.provenance || {};
    const yes = (v) => (v ? "yes" : "no");
    const ext = pv.external ?? pv.externalModel ?? pv.sentToExternalModel;
    const bought = pv.usesPurchased ?? pv.usesPurchasedBook ?? (pv.sources || []).some((s) => s.purchased);
    const adds = p.ops.filter((o) => o.op === "add_node").map((o) => o.node);
    const links = p.ops.filter((o) => o.op === "add_edge").length;
    const { added, gone } = p.after ? diffIssues(ed.doc.issues || [], p.after) : { added: [], gone: [] };
    return `<div class="proposal" role="region" aria-label="A suggestion"><div class="p-head"><span class="kind-word">Suggestion</span>${p.summary ? `<b>${esc(p.summary)}</b>` : ""}</div>` +
      `<div class="ed-row">${p.error ? "" : `<button type="button" class="btn primary" data-proposal="accept">Accept</button>`}<button type="button" class="btn" data-proposal="dismiss">Dismiss</button></div>` +
      (p.error ? `<p class="refusal-inline">This suggestion no longer fits the adventure: ${esc(p.error)}</p>` :
        `<p class="small">Shown dashed in the lens. It adds ${adds.length ? adds.map((n) => `<span class="${kindClass(n.kind)}"><span class="dot"></span> ${esc(kindLabel(n.kind))} “${esc(n.name[S.lang] || n.name.en || n.id)}”</span>`).join(", ") : "no card"}${links ? ` and ${links} link${links > 1 ? "s" : ""}` : ""}.</p>`) +
      `<dl class="prov"><dt>Made by</dt><dd>${esc(pv.model || "not said")}</dd>` +
      `<dt>Sources</dt><dd>${(pv.sources || []).length ? pv.sources.map((s) => `${esc(s.title || s.id || "a source")}${s.page ? `, p. ${esc(s.page)}` : ""}${s.licence ? ` <small>(${esc(s.licence)})</small>` : ""}${s.purchased ? ` <span class="tag-soft">your purchased book</span>` : ""}`).join("<br>") : "none given"}</dd>` +
      `<dt>Uses your purchased book</dt><dd class="${bought ? "flag-on" : ""}">${yes(bought)}</dd>` +
      `<dt>Sent to an external model</dt><dd class="${ext ? "flag-on" : ""}">${ext === undefined ? "not said" : yes(ext)}</dd>` +
      `<dt>Licence</dt><dd>${esc(p.licence || pv.licence || "not said")}</dd></dl>` +
      (gone.length ? `<p class="small ok-text">It would fix: ${kinds(gone)}.</p>` : "") +
      (added.length ? `<p class="small">It would add: ${kinds(added)}.</p>` : "") + `</div>`;
  }

  // ------------------------------------------------------------- the bar --
  function renderBar() {
    const bar = $("editbar");
    if (S.audience !== "gm") { bar.innerHTML = ""; bar.hidden = true; return; }
    bar.hidden = false;
    bar.classList.toggle("more-open", !!ed.more);
    const st = ed.pending.length ? { text: `Saving ${ed.pending.length} change${ed.pending.length > 1 ? "s" : ""}…`, tone: "wait" } : ed.status;
    const where = ed.host ? "Each change is saved by the page around this one." : "Changes stay in this browser until you save them to a file.";
    const issues = (S.issues || []).filter((i) => i.severity !== "info");
    const top = [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1)).slice(0, 3);
    bar.innerHTML = draftRow() +
      `<div class="eb-row"><span class="eb-mode">Editing</span>` +
      `<button type="button" class="btn small" id="ed-undo" ${ed.undo.length ? "" : "disabled"} aria-label="Undo" title="${ed.undo.length ? esc("Undo: " + ed.undo[ed.undo.length - 1].label) : "Nothing to undo"}">↶<span class="eb-word"> Undo</span></button>` +
      `<button type="button" class="btn small" id="ed-redo" ${ed.redo.length ? "" : "disabled"} aria-label="Redo" title="${ed.redo.length ? esc("Redo: " + ed.redo[ed.redo.length - 1].label) : "Nothing to redo"}">↷<span class="eb-word"> Redo</span></button>` +
      `<span class="eb-status ${st ? `tone-${st.tone}` : ""}" role="status">${esc(st ? st.text : where)}</span>` +
      `<span class="eb-gap"></span>` +
      `<button type="button" class="btn small" id="ed-try" title="See the adventure as a player would after the scenes you pick">Try as a player</button>` +
      (ed.host ? "" : `<button type="button" class="btn small eb-extra" id="ed-rename">Rename</button><button type="button" class="btn small eb-extra" id="ed-open">Open a file…</button>` +
        `<button type="button" class="btn small primary" id="ed-save" title="Save the adventure to a file (ofm-adventure JSON)">Save<span class="eb-word"> to a file</span></button><button type="button" class="btn small eb-more" id="ed-more" aria-expanded="${ed.more ? "true" : "false"}" aria-label="More: rename, open a file">⋯</button>`) +
      `</div>` +
      `<div class="eb-row missing" aria-label="What's missing"><span class="eb-label">What's missing:</span>` +
      (top.length ? top.map((i) => `<button type="button" class="miss sev-${esc(i.severity)}" data-issue="${esc(i.id)}" title="${esc(i.detail)}">${esc(missText(i))} <span aria-hidden="true">→</span></button>`).join("") +
        (issues.length > top.length ? `<button type="button" class="link" id="ed-all">${issues.length - top.length} more in Issues</button>` : "")
        : `<span class="eb-ok">${ed.doc.nodes.length ? "nothing: every check passes." : "everything: start with a secret or a scene."}</span>`) + `</div>`;
  }

  function missText(i) {
    const first = (i.nodes || [])[0];
    const name = first && node(first) ? nm(first) : "";
    if (i.kind === "three_clue_rule") return `${name}: ${Math.max(0, (i.nodes || []).length - 1)}/3 clues`;
    if (i.kind === "unreachable_scene") return `${name}: nothing leads here`;
    if (i.kind === "npc_nowhere") return `${name}: in no scene`;
    if (i.kind === "clue_no_target") return `${name}: points to no secret`;
    if (i.kind === "no_start") return "where play starts";
    return `${app.checkWords(i.kind)}${name ? `: ${name}` : ""}`;
  }

  // -------------------------------------------------------------- the lens --
  const HINTS = {
    story: "Editing: + scene adds a scene to an act and a row; drag a card's round handle onto another card to link them, or drag a scene onto another act to move it.",
    storyNoActs: "Editing: with no acts yet, the columns are steps of play and each row is a run of scenes that lead to each other. + act groups scenes into an evening or chapter; drag a card's round handle onto another card to link them.",
    storyPositions: "Editing: + scene adds a scene; drag a card to move it, or its round handle onto another card to link them.",
    storyOutline: "Editing: + scene adds a scene to an act or a row; pick a scene to write it, and link it from its Details.",
    mystery: "Editing: start with a secret, give it three clues, and say where each clue is found. The count on each secret turns green at 3/3.",
    cast: "Editing: add NPCs to a faction (or to none), then link each one to the scenes they appear in with the round handle. Honours, below, are what the GM may give players at the end.",
    places: "Editing: add places, and places inside places; link who and what is there with the round handle.",
  };
  function lensHint(lens) {
    if (S.audience !== "gm") return null;
    if (lens === "story") {
      const outline = S.storyView === "outline" || (!S.storyView && app.phone.matches);
      return outline ? HINTS.storyOutline : S.layout && S.layout.mode === "positions" ? HINTS.storyPositions : S.model && !S.model.acts.length ? HINTS.storyNoActs : HINTS.story;
    }
    return HINTS[lens];
  }

  function toolsHTML(lens) {
    const b = { story: [["scene", "scene"], ["act", "act"]], mystery: [["secret", "secret"]], cast: [["npc", "NPC"], ["faction", "faction"], ["honour", "honour"]], places: [["location", "place"]] }[lens];
    return `<div class="new-tools" role="group" aria-label="Add">${b.map(([k, l]) => newBtn(k, l, {}, "tool")).join("")}</div>`;
  }

  function emptyHTML(lens) {
    if (!ed.doc.nodes.length) {
      return `<div class="empty-state ed-empty"><p class="empty-title">A new adventure: start with a secret or a scene.</p>` +
        `<p>A <b>secret</b> is a truth the players can uncover; a <b>scene</b> is a moment of play. Add one and build out from it: clues for the secret, scenes where the clues are found, the people in them.</p>` +
        `<div class="ed-row center">${newBtn("secret", "secret", {}, "big")}${newBtn("scene", "scene", {}, "big")}</div></div>`;
    }
    const E = {
      story: ["No scenes yet.", "A scene is a moment of play; an act groups the scenes of one evening or chapter.", [["scene", "scene"], ["act", "act"]]],
      mystery: ["No secrets yet.", "A mystery starts with a secret: what the players can find out. Then give it three clues, and say where each is found.", [["secret", "secret"]]],
      cast: ["No NPCs yet.", "Add the people the GM plays, in a faction or on their own; honours are what the GM may give players at the end.", [["npc", "NPC"], ["faction", "faction"], ["honour", "honour"]]],
      places: ["No places yet.", "Add the places of the adventure; a place can be inside another.", [["location", "place"]]],
    }[lens];
    return `<div class="empty-state ed-empty"><p class="empty-title">${esc(E[0])}</p><p>${esc(E[1])}</p><div class="ed-row center">${E[2].map(([k, l]) => newBtn(k, l, {}, "big")).join("")}</div></div>`;
  }

  function afterRender() {
    renderBar();
  }

  // ------------------------------------------------------------ the panel --
  function panelHint() {
    return `<p class="hint">Pick anything in the lens to write it here: its name, what the players see, your notes, who can see it, and its links. Or add something new with the + buttons.</p>`;
  }

  /** The GM's text fields of a node (localised text or a string; not `truth`, not lists). */
  function gmTextKeys(n) {
    return Object.keys(n.gm || {}).filter((k) => k !== "truth" && (typeof n.gm[k] === "string" || (n.gm[k] && typeof n.gm[k] === "object" && !Array.isArray(n.gm[k]))));
  }
  /** The GM field the panel leads with: the kind's own (an NPC's wants, a clue's truth behind it),
   *  else "notes", else the first there is. Keys are sorted in a saved file, so "the first" alone
   *  would lead with "momentum" over a scene's "notes". */
  function gmKeyOf(n) {
    const keys = gmTextKeys(n), own = GM_KEY[n.kind] || "notes";
    if (keys.includes(own)) return own;
    if (keys.includes("notes")) return "notes";
    return keys[0] || own;
  }
  /** A check written for the SRD (or for no system): the SRD's skills and DCs apply. */
  const srdCheck = (n) => !n.system || /^srd-/.test(n.system);
  const otherCheck = (n) => n.kind === "check" && !srdCheck(n);
  const textIn = (v, l) => (v == null ? "" : typeof v === "string" ? (l === "en" ? v : "") : v[l] || "");
  const otherLang = (v, l) => { const o = langs().find((x) => x !== l && textIn(v, x)); return o ? `<small class="other-lang">${esc(o.toUpperCase())}: ${esc(textIn(v, o))}</small>` : ""; };

  function renderPanel(id) {
    const tab = $("tab-node");
    const n = node(id);
    if (!n) { tab.innerHTML = panelHint(); return; }
    // keep what the GM is typing (and where) across a re-render
    const active = document.activeElement && tab.contains(document.activeElement) ? document.activeElement.dataset.field : null;
    const caret = active && document.activeElement.selectionStart != null ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
    const dirty = {};
    if (tab.dataset.node === id) tab.querySelectorAll("[data-field]").forEach((f) => { if ((f.type === "text" || f.tagName === "TEXTAREA") && f.value !== f.defaultValue) dirty[f.dataset.field] = f.value; });
    const L = ed.lang;
    const k = n.kind;
    const gk = gmKeyOf(n);
    const gm = (n.gm || {})[gk];
    const issues = (S.issues || []).filter((i) => (i.nodes || [])[0] === id);
    const vis = n.visibility === "players" ? `players:${n.disclosure || "revealed"}` : n.visibility;
    const pregens = ed.doc.nodes.filter((x) => x.kind === "pregen");
    const out = [];
    out.push(`<div class="kind ${kindClass(k)}"><span class="dot"></span>${esc(kindLabel(k))}${n.system ? " · " + esc(n.system) : ""}${n.visibility === "gm" ? `<span class="gm-mark">GM ONLY</span>` : ""}<code class="ed-id" title="Its id: play logs cite it">${esc(id)}</code></div>`);
    if (langs().length > 1) out.push(`<div class="seg small ed-lang" role="group" aria-label="Language you are writing in">${langs().map((l) => `<button type="button" data-ed-lang="${esc(l)}" class="${l === L ? "on" : ""}" aria-pressed="${l === L}">${esc(LANG_NAME[l] || l.toUpperCase())}</button>`).join("")}</div>`);
    out.push(field("name", NAME_LABEL[k] || "Name", `<input type="text" data-field="name" value="${esc(n.name[L] || "")}" placeholder="${esc(n.name.en || "")}" lang="${esc(L)}">`, otherLang(n.name, L)));
    for (const i of issues) out.push(`<div class="issue ${esc(i.severity)}" title="${esc(i.detail)}"><b>${esc(app.checkWords(i.kind))}</b> ${friendly(i, id)}</div>`);
    if (k === "check" && srdCheck(n)) {
      const d = n.data || {};
      out.push(`<div class="ed-pair">${field("check", "Check (SRD 5.2.1)", `<select data-field="check">${O.SRD_CHECKS.map((c) => `<option ${c === d.check ? "selected" : ""}>${esc(c)}</option>`).join("")}${d.check && !O.SRD_CHECKS.includes(d.check) ? `<option selected>${esc(d.check)}</option>` : ""}</select>`)}` +
        field("dc", "DC", `<select data-field="dc">${dcOptions(d.dc)}</select>`) + `</div>`);
    } else if (k === "check") {
      const d = n.data || {};
      out.push(`<div class="ed-pair">${field("check", `Check (${n.system})`, `<input type="text" data-field="check" value="${esc(d.check || "")}" maxlength="200">`)}` +
        field("difficulty", "Difficulty", `<input type="number" data-field="difficulty" min="0" max="20" value="${esc(d.difficulty ?? "")}">`) + `</div>`);
    }
    out.push(field("text", n.visibility === "gm" ? "Description (GM only, as the whole card is)" : TEXT_LABEL[k] || "Description: what the players see once they find it",
      `<textarea data-field="text" rows="3" lang="${esc(L)}">${esc((n.text || {})[L] || "")}</textarea>`, otherLang(n.text, L)));
    out.push(`<div class="gmbox ed-gm">${field("gm", `For the GM only: ${GM_LABEL[gk] || gk}`, `<textarea data-field="gm" rows="3" lang="${esc(L)}">${esc(textIn(gm, L))}</textarea>`, otherLang(gm, L))}` +
      gmTextKeys(n).filter((x) => x !== gk).map((x) => field(`gm:${x}`, `For the GM only: ${GM_LABEL[x] || x}`, `<textarea data-field="gm:${esc(x)}" rows="2" lang="${esc(L)}">${esc(textIn(n.gm[x], L))}</textarea>`, otherLang(n.gm[x], L))).join("") + `</div>`);
    out.push(field("vis", "Who can see it", `<select data-field="vis">` +
      [["gm", "Only the GM"], ["players:revealed", "The players, once they find it"], ["players:open", "The players, from the start"], ["pcs", pregens.length ? "Only some characters" : "Only some characters (add a pregen first)"]]
        .map(([v, l]) => `<option value="${v}" ${v === vis ? "selected" : ""} ${v === "pcs" && !pregens.length ? "disabled" : ""}>${esc(l)}</option>`).join("") + `</select>`));
    if (n.visibility === "pcs" || vis === "pcs") out.push(`<fieldset class="ed-pcs"><legend>Which characters</legend>${pregens.map((p) => `<label><input type="checkbox" data-field="pc" value="${esc(p.id)}" ${(n.visible_to || []).includes(p.id) ? "checked" : ""}> ${esc(p.name[S.lang] || p.name.en)}</label>`).join("")}</fieldset>`);
    if (k === "clue") {
      const t = (n.gm || {}).truth || "true";
      out.push(field("truth", "Is it true? (GM only)", `<select data-field="truth">${[["true", "True"], ["half", "Half true"], ["false", "A false rumour"]].map(([v, l]) => `<option value="${v}" ${v === t ? "selected" : ""}>${l}</option>`).join("")}</select>`));
    }
    if (k === "scene" || k === "act") out.push(`<label class="ed-check"><input type="checkbox" data-field="start" ${(n.data || {}).start === true ? "checked" : ""}> Play starts here</label>`);
    if (k === "honour") {
      const crit = (n.data || {}).criteria;
      out.push(field("criteria", "What earns it", `<textarea data-field="criteria" rows="2" lang="${esc(L)}">${esc(textIn(crit, L))}</textarea>`, otherLang(crit, L)));
      out.push(`<fieldset class="ed-icons-box"><legend>Icon</legend>${iconsHTML(honourIcon((n.data || {}).icon), "icon")}</fieldset>`);
    }
    out.push(sheetBoxHTML(n, { mode: "edit", host: ed.host, info: S.sheets }));
    out.push(sourceHTML(n));
    // add from here
    const here = {
      secret: [newBtn("clue", "clue for this secret", { secret: id }), newBtn("check", "rules check", { secret: id }, "soft")],
      clue: [newBtn("found", "where it is found", { clue: id }, "soft")],
      scene: [newBtn("scene", "next scene", { after: id }), `<button type="button" class="new-btn" data-link="${esc(id)}">Link it to a scene…</button>`, newBtn("clue", "clue found here", { found: id }, "soft"), newBtn("npc", "NPC in this scene", { scene: id }, "soft"), newBtn("check", "rules check here", { at: id }, "soft")],
      act: [newBtn("scene", "scene in this act", { act: id })],
      faction: [newBtn("npc", "NPC in this faction", { faction: id })],
      npc: [`<button type="button" class="new-btn" data-link="${esc(id)}">Put them in a scene…</button>`, newBtn("clue", "clue they can tell", { found: id }, "soft")],
      location: [newBtn("location", "place inside", { in: id }, "soft")],
    }[k];
    if (here) out.push(`<div class="ed-here"><span class="lword">Add from here</span><div class="ed-row">${here.join("")}</div></div>`);
    if (ed.host && SUGGEST[k]) out.push(`<div class="ed-here"><span class="lword">Ask AOTM's assistant for ideas (shown first, added only if you accept)</span><div class="ed-row"><button type="button" class="btn small" data-suggest="${SUGGEST[k][0]}">✦ ${esc(SUGGEST[k][1])}</button></div>${ed.asked && ed.asked.nodeId === id ? `<p class="small">Waiting for a suggestion…</p>` : ""}</div>`);
    // read-only fields the editor does not write
    const shown = Object.entries(n.data || {}).filter(([key]) => !["start", "check", "dc", ...(k === "check" ? ["difficulty"] : [])].includes(key));
    if (shown.length) out.push(`<details class="fields"><summary>Other fields (${shown.length})</summary><dl>${shown.map(([key, v]) => `<dt>${esc(key)}</dt><dd>${esc(typeof v === "object" && !Array.isArray(v) ? v[S.lang] || v.en || JSON.stringify(v) : Array.isArray(v) ? v.join(", ") : v)}</dd>`).join("")}</dl></details>`);
    out.push(linksHTML(id));
    out.push(`<div class="ed-row ed-danger"><button type="button" class="btn danger" data-remove="${esc(id)}">Remove this ${esc(kindLabel(k).toLowerCase())}…</button></div>`);
    out.push(`<p class="cite">Cited in play logs as <code>adv:${esc(ed.doc.adventure.id)}/${esc(id)}</code></p>`);
    tab.innerHTML = out.join("");
    tab.dataset.node = id;
    for (const [f, v] of Object.entries(dirty)) { const el = tab.querySelector(`[data-field="${f}"]`); if (el) el.value = v; }
    if (active) {
      const el = tab.querySelector(`[data-field="${active}"]`);
      if (el) { el.focus({ preventScroll: true }); if (caret && el.setSelectionRange) try { el.setSelectionRange(...caret); } catch { /* select */ } }
    }
    renderNotice();
  }

  // ------------------------------------------------------------ the node's source --
  const sources = () => ed.doc.adventure.sources || [];
  const sourceOf = (sid) => sources().find((x) => x.id === sid);
  const otherBooks = () => {
    const have = new Set(sources().map((x) => x.productId).filter(Boolean));
    return ed.books.filter((b) => b && b.productId && !have.has(b.productId));
  };

  /** Book (a source of the adventure, or one of the host's books), page and section: provenance. */
  function sourceHTML(n) {
    const t = T(), pv = n.provenance || {};
    const req = ed.sourceReq && ed.sourceReq.nodeId === n.id ? ed.sourceReq : null;
    const cur = req ? `book:${req.productId}` : pv.source ? `src:${pv.source}` : "";
    const opt = (v, label) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(label)}</option>`;
    const ours = sources(), all = otherBooks(), theirs = all.filter((b) => !b.other), others = all.filter((b) => b.other);
    // rulesets (1.2): a source of another ruleset says so (the record's own sources[].ruleset)
    const foreign = new Set(otherRulesetSources(ed.doc.adventure).map((x) => x.id));
    const rsName = (id) => ed.rulesetTitles[id] || id;
    const bookLabel = (b) => (b.title || b.productId) + (b.other ? ` (${t.other(b.ruleset)})` : b.ruleset ? ` (${b.ruleset})` : "");
    let opts = opt("", t.none);
    if (pv.source && !sourceOf(pv.source)) opts += opt(`src:${pv.source}`, pv.source);
    if (ours.length) opts += `<optgroup label="${esc(t.ours)}">${ours.map((x) => opt(`src:${x.id}`, (x.title || x.id) + (foreign.has(x.id) ? ` (${t.other(rsName(x.ruleset))})` : ""))).join("")}</optgroup>`;
    if (theirs.length) opts += `<optgroup label="${esc(t.theirs)}">${theirs.map((b) => opt(`book:${b.productId}`, bookLabel(b))).join("")}</optgroup>`;
    if (others.length) opts += `<optgroup label="${esc(t.others)}">${others.map((b) => opt(`book:${b.productId}`, bookLabel(b))).join("")}</optgroup>`;
    const off = !pv.source || req ? "disabled" : "";
    const src = pv.source ? sourceOf(pv.source) : null;
    const lookup = ed.host && src && !req && (src.productId || src.packId);
    const note = ed.sourceNotice && ed.sourceNotice.nodeId === n.id ? ed.sourceNotice : null;
    const reqBook = req ? ed.books.find((b) => b.productId === req.productId) : null;
    const otherNote = src && foreign.has(src.id) ? t.otherNote(rsName(src.ruleset)) : reqBook && reqBook.other ? t.otherNote(reqBook.ruleset) : "";
    const scopeBox = ed.host && ed.bookScope ? `<label class="ed-source-scope"><input type="checkbox" data-books-scope="1" ${ed.bookScope === "all" ? "checked" : ""}> <span>${esc(t.showAll)}</span></label>` +
      (ed.bookScope === "rulesets" ? `<p class="hint small">${esc(t.showAllHelp)}</p>` : "") : "";
    return `<fieldset class="ed-source" data-for="source" lang="${esc(ed.uiLang)}"><legend class="ed-label">${esc(t.legend)}</legend>` +
      `<p class="hint small">${esc(t.help)}</p>` +
      `<label class="ed-field"><span class="ed-label">${esc(t.book)}</span><select data-field="source" id="ed-source" ${req ? "disabled" : ""}>${opts}</select></label>` +
      (otherNote ? `<p class="small ed-source-other" role="note" data-source-other>${esc(otherNote)}</p>` : "") +
      scopeBox +
      `<div class="ed-pair ed-source-where">` +
      `<label class="ed-field"><span class="ed-label">${esc(t.page)}</span><input type="text" data-field="pageLabel" id="ed-source-page" value="${esc(req ? req.pageLabel || "" : pv.pageLabel || "")}" inputmode="text" autocomplete="off" ${off}></label>` +
      `<label class="ed-field"><span class="ed-label">${esc(t.section)}</span><input type="text" data-field="section" id="ed-source-section" value="${esc(req ? req.section || "" : pv.section || "")}" placeholder="${esc(t.sectionPh)}" autocomplete="off" ${off}></label>` +
      `</div>` +
      (req ? `<p class="small tone-wait" role="status" data-source-wait>${esc(t.adding(req.title))}</p>` : "") +
      (note ? `<div class="refusal" role="alert" data-source-refused><b>${esc(note.title)}</b><p>${esc(note.text)}</p><button type="button" class="btn small" data-source-ok="1">OK</button></div>` : "") +
      (lookup ? `<div class="ed-row"><button type="button" class="btn small" id="ed-source-lookup" data-source-lookup="${esc(n.id)}">${esc(t.lookup)}</button></div><p class="hint small">${esc(t.lookupHelp)}</p>` : "") +
      `</fieldset>`;
  }

  function onSourceChange(id, f, v) {
    const n = node(id), pv = n.provenance || {}, t = T();
    ed.sourceNotice = null;
    if (f === "source") {
      if (!v) {
        if (!pv.source && !pv.pageLabel && !pv.section) return;
        commit(O.updateOps(ed.doc, id, { provenance: { source: null, pageLabel: null, section: null } }, `no source for “${nm(id)}”`), { select: false });
      } else if (v.startsWith("src:")) {
        const sid = v.slice(4);
        if (sid === pv.source) return;
        commit(O.updateOps(ed.doc, id, { provenance: { source: sid } }, `the source of “${nm(id)}”: ${sourceOf(sid)?.title || sid}`), { select: false });
      } else if (v.startsWith("book:")) {
        const productId = v.slice(5), book = ed.books.find((b) => b.productId === productId);
        if (!ed.host || !book) return;
        const tab = $("tab-node");
        const pageLabel = tab.querySelector('[data-field="pageLabel"]')?.value.trim() || undefined;
        const section = tab.querySelector('[data-field="section"]')?.value.trim() || undefined;
        const requestId = `${ed.session}-s${++ed.req}`;
        ed.sourceReq = { requestId, productId, nodeId: id, title: book.title || productId, pageLabel, section,
          timer: setTimeout(() => sourceRefused({ requestId, reason: T().noAnswer }), TIMEOUT) };
        app.post({ advgraph: "source-add", requestId, productId, nodeId: id, ...(pageLabel ? { pageLabel } : {}), ...(section ? { section } : {}) });
        ed.status = { text: t.adding(ed.sourceReq.title), tone: "wait" };
        renderBar();
      }
      renderPanel(id);
      return;
    }
    // page or section
    const val = v.trim();
    if (!pv.source) return;
    if (val === (pv[f] || "")) return;
    commit(O.updateOps(ed.doc, id, { provenance: { [f]: val || null } }, `the ${f === "pageLabel" ? "page" : "section"} of “${nm(id)}” in its source`), { select: false });
  }

  function sourceAdded(m) {
    const r = ed.sourceReq;
    if (!r || r.requestId !== m.requestId) return;
    clearTimeout(r.timer);
    ed.sourceReq = null;
    ed.status = { text: T().added(r.title), tone: "ok" };
    renderBar();
    if ($("tab-node").dataset.node === r.nodeId) renderPanel(r.nodeId);
  }

  function sourceRefused(m) {
    const r = ed.sourceReq;
    if (!r || r.requestId !== m.requestId) return;
    clearTimeout(r.timer);
    ed.sourceReq = null;
    ed.sourceNotice = { nodeId: r.nodeId, title: `${T().notAdded}: ${r.title}`, text: String(m.reason || T().noAnswer) };
    ed.status = { text: `${T().notAdded}: ${r.title}.`, tone: "bad" };
    renderBar();
    if ($("tab-node").dataset.node === r.nodeId) renderPanel(r.nodeId);
  }

  function sourceLookup(id) {
    const n = node(id), pv = (n && n.provenance) || {}, src = sourceOf(pv.source);
    if (!src) return;
    const query = pv.section || nm(id);
    app.post({ advgraph: "source-lookup", requestId: `${ed.session}-l${++ed.req}`, nodeId: id, sourceId: src.id,
      productId: src.productId || null, packId: src.packId || null, pageLabel: pv.pageLabel || null, section: pv.section || null, query });
    ed.status = { text: T().asked, tone: "wait" };
    renderBar();
  }

  function setBooks(m) {
    ed.books = (Array.isArray(m.books) ? m.books : []).filter((b) => b && typeof b.productId === "string")
      .map((b) => ({ productId: b.productId, title: String(b.title || b.productId),
        ...(b.ruleset ? { ruleset: String(b.ruleset) } : {}), ...(b.other === true ? { other: true } : {}) }));
    if (m.lang && SRC_T[m.lang]) ed.uiLang = m.lang;
    ed.bookScope = m.scope === "rulesets" || m.scope === "all" ? m.scope : null;
    ed.rulesetTitles = m.rulesetTitles && typeof m.rulesetTitles === "object" ? m.rulesetTitles : {};
    const id = $("tab-node").dataset.node;
    if (id && node(id) && S.audience === "gm") renderPanel(id);
  }

  const field = (f, label, control, after = "") => `<label class="ed-field" data-for="${f}"><span class="ed-label">${esc(label)}</span>${control}${after}</label>`;
  const dcOptions = (cur) => O.SRD_DCS.map(([v, l]) => `<option value="${v}" ${Number(cur) === v ? "selected" : ""}>${v}: ${l}</option>`).join("") +
    (cur != null && !O.SRD_DCS.some(([v]) => v === Number(cur)) ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : "");

  const LINK_WORDS = {
    leads_to: ["leads to", "comes after"], reveals: ["reveals", "found in"], points_to: ["points to", "pointed to by"],
    knows: ["knows", "known by"], hides: ["keeps", "kept by"], is_in: ["is in", "holds"], appears_in: ["appears in", "has on stage"],
    part_of: ["is part of", "has part"], member_of: ["member of", "has member"], offers: ["offers", "offered by"], has: ["has", "held by"],
    given_to: ["given to", "receives"], hands_out: ["hands out", "handed out in"], requires: ["needs", "needed by"], depicts: ["shows", "shown on"],
    uses_stats: ["uses stats", "stats of"], at: ["rolled at", "rules checks here"], in_rules: ["in rules", "rules of"], attached_to: ["attached to", "has attached"],
    relates_to: ["relates to", "related from"],
  };
  function linksHTML(id) {
    const groups = new Map();
    const add = (k, v) => { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v); };
    for (const e of ed.doc.edges) {
      if (e.from === id) add(`${e.type}|0`, [e.to, e]);
      else if (e.to === id) add(`${e.type}|1`, [e.from, e]);
    }
    const list = [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, items]) => {
      const [t, dir] = key.split("|");
      const w = (LINK_WORDS[t] || [t.replace(/_/g, " "), `← ${t.replace(/_/g, " ")}`])[+dir];
      return `<div class="lgroup"><span class="lword">${esc(w)}</span><ul class="links">${items.sort(([a], [b]) => (nm(a) < nm(b) ? -1 : 1)).map(([o, e]) =>
        `<li><a data-go="${esc(o)}" class="${kindClass(node(o)?.kind)}"><span class="dot"></span>${esc(nm(o))}</a>${e.visibility === "gm" ? `<span class="gm-mark">GM</span>` : ""}` +
        `<button type="button" class="unlink" data-unlink="${esc(JSON.stringify([e.from, e.type, e.to, e.id || ""]))}" aria-label="${esc(`Remove the link: ${nm(e.from)} ${LINK_WORDS[t]?.[0] || t} ${nm(e.to)}`)}" title="Remove this link">✕</button></li>`).join("")}</ul></div>`;
    }).join("");
    return `<h3>Links</h3>${list || `<p class="none">No links yet.</p>`}<button type="button" class="btn small" data-link="${esc(id)}">＋ Link to…</button>`;
  }

  function onPanelChange(e) {
    const f = e.target.dataset.field;
    const id = $("tab-node").dataset.node;
    const n = node(id);
    if (!f || !n) return;
    const L = ed.lang, v = e.target.value;
    if (f === "source" || f === "pageLabel" || f === "section") { onSourceChange(id, f, v); return; }
    if (f === "sheetVis") {
      if (n.sheet && ["gm", "players"].includes(v) && v !== sheetVisibility(n)) commit(O.updateOps(ed.doc, id, { sheet: { visibility: v } }, sheetWords(S.sheets?.lang).visLabel(nm(id))), { select: false });
      return;
    }
    if (f === "name") {
      const t = v.trim();
      if (!t) { e.target.value = n.name[L] || ""; refuse(`rename ${nm(id)}`, "A name cannot be empty.", [], true); return; }
      if (t !== n.name[L]) commit(O.updateOps(ed.doc, id, { name: { [L]: t } }, `rename to “${t}”`), { select: false });
    } else if (f === "text") {
      const t = v.trim();
      if (t === ((n.text || {})[L] || "")) return;
      commit(O.updateOps(ed.doc, id, { text: { [L]: t || null } }, `the text of “${nm(id)}”`), { select: false });
    } else if (f === "gm" || f.startsWith("gm:")) {
      const key = f === "gm" ? gmKeyOf(n) : f.slice(3), cur = (n.gm || {})[key];
      const t = v.trim();
      if (t === textIn(cur, L)) return;
      const obj = typeof cur === "string" ? { en: cur } : { ...(cur || {}) };
      if (t) obj[L] = t; else delete obj[L];
      if (!Object.keys(obj).length && !n.gm) return;
      commit(O.updateOps(ed.doc, id, { gm: { [key]: Object.keys(obj).length ? obj : null } }, `the GM's notes on “${nm(id)}”`), { select: false });
    } else if (f === "vis") {
      if (v === "pcs") { renderPanelPcs(id); return; }
      const [visibility, disclosure] = v.split(":");
      commit(O.visibilityOps(ed.doc, id, visibility, disclosure), { select: false });
    } else if (f === "pc") {
      const chosen = [...$("tab-node").querySelectorAll('[data-field="pc"]:checked')].map((x) => x.value);
      if (chosen.length) commit(O.visibilityOps(ed.doc, id, "pcs", "revealed", chosen), { select: false });
    } else if (f === "truth") {
      commit(O.updateOps(ed.doc, id, { gm: { truth: v } }, `whether “${nm(id)}” is true`), { select: false });
    } else if (f === "criteria") {
      const cur = (n.data || {}).criteria, t = v.trim();
      if (t === textIn(cur, L)) return;
      const obj = typeof cur === "string" ? { en: cur } : { ...(cur || {}) };
      if (t) obj[L] = t; else delete obj[L];
      commit(O.updateOps(ed.doc, id, { data: { criteria: Object.keys(obj).length ? obj : null } }, `what earns “${nm(id)}”`), { select: false });
    } else if (f === "icon") {
      if (v !== (n.data || {}).icon) commit(O.updateOps(ed.doc, id, { data: { icon: v } }, `the icon of “${nm(id)}”`), { select: false });
    } else if (f === "start") {
      if (e.target.checked) commit(O.updateOps(ed.doc, id, { data: { start: true } }, `play starts at “${nm(id)}”`), { select: false });
      else if (n.data && n.data.start !== undefined) commit(O.updateOps(ed.doc, id, { data: { start: null } }, `play no longer starts at “${nm(id)}”`), { select: false });
    } else if (otherCheck(n) && (f === "check" || f === "difficulty")) {
      // another system's check: its own words and Difficulty; the card's name is the GM's and stays
      const tab = $("tab-node");
      const check = tab.querySelector('[data-field="check"]').value.trim(), raw = tab.querySelector('[data-field="difficulty"]').value;
      const difficulty = raw === "" ? null : Number(raw);
      if (!check || (difficulty !== null && !Number.isFinite(difficulty))) return;
      commit(O.updateOps(ed.doc, id, { data: { check, difficulty } }, `the check: ${check}${difficulty !== null ? `, Difficulty ${difficulty}` : ""}`), { select: false });
    } else if (f === "check" || f === "dc") {
      const tab = $("tab-node");
      const check = tab.querySelector('[data-field="check"]').value, dc = Number(tab.querySelector('[data-field="dc"]').value);
      const label = `${check}, DC ${dc}`;
      commit(O.updateOps(ed.doc, id, { data: { check, dc }, name: Object.fromEntries(Object.keys(n.name).map((l) => [l, label])) }, `the check: ${label}`), { select: false });
    }
  }

  /** "Remove the sheet…": the card stays; an edit like any other, so undo puts the sheet back. */
  function removeSheet(id) {
    const n = node(id);
    if (!n || !n.sheet) return;
    const t = sheetWords(S.sheets?.lang);
    if (!window.confirm(t.removeAsk(nm(id)))) return;
    commit(O.updateOps(ed.doc, id, { sheet: null }, t.removed(nm(id))), { select: false });
  }

  function renderPanelPcs(id) {
    // show the characters to pick; the change is made when one is ticked
    const tab = $("tab-node");
    if (tab.querySelector(".ed-pcs")) return;
    const pregens = ed.doc.nodes.filter((x) => x.kind === "pregen");
    tab.querySelector('[data-for="vis"]').insertAdjacentHTML("afterend", `<fieldset class="ed-pcs"><legend>Which characters (tick at least one)</legend>${pregens.map((p) => `<label><input type="checkbox" data-field="pc" value="${esc(p.id)}"> ${esc(p.name[S.lang] || p.name.en)}</label>`).join("")}</fieldset>`);
  }

  // -------------------------------------------------------------- dialogs --
  const dlg = () => $("ed-dialog");
  function closeDialog() { const d = dlg(); if (d.open) d.close(); d.innerHTML = ""; }

  /**
   * A small form in a dialog. fields: [{name, label, type: text|textarea|select|radio, options:[[value, label, group?]], value, hint, when(values)}]
   * onSubmit(values) returns nothing to close, or a message to show.
   */
  function form({ title, intro = "", fields, submit = "Add", onSubmit }) {
    const d = dlg();
    const draw = (values) => {
      const visible = fields.filter((f) => !f.when || f.when(values));
      d.innerHTML = `<form method="dialog" class="ed-form"><h2>${esc(title)}</h2>${intro ? `<p class="hint">${intro}</p>` : ""}` +
        visible.map((f) => control(f, values[f.name])).join("") +
        `<p class="ed-error" role="alert" hidden></p><div class="ed-row end"><button type="button" class="btn" data-cancel="1">Cancel</button><button type="submit" class="btn primary">${esc(submit)}</button></div></form>`;
    };
    const values = Object.fromEntries(fields.map((f) => [f.name, f.value ?? (f.type === "select" || f.type === "radio" ? (f.options[0] || [""])[0] : "")]));
    draw(values);
    const read = () => { d.querySelectorAll("[name]").forEach((el) => { if (el.type === "radio") { if (el.checked) values[el.name] = el.value; } else values[el.name] = el.value; }); return values; };
    d.onchange = (e) => {
      if (!e.target.name) return;
      read();
      // only a choice can show or hide another field; redrawing on a text field's change would eat the click that caused it
      if (fields.some((f) => f.when) && (e.target.tagName === "SELECT" || e.target.type === "radio")) {
        const focus = e.target.name;
        draw(values);
        const el = d.querySelector(`[name="${focus}"]`);
        if (el) el.focus();
      }
    };
    d.onclick = (e) => { if (e.target.closest("[data-cancel]")) closeDialog(); };
    d.onsubmit = (e) => {
      e.preventDefault();
      read();
      for (const f of fields) if (f.required && (!f.when || f.when(values)) && !String(values[f.name] || "").trim()) return showError(`${f.label.replace(/\s*\(.*\)$/, "")}: please write something.`);
      const msg = onSubmit(values);
      if (msg) return showError(msg);
      closeDialog();
    };
    const showError = (m) => { const p = d.querySelector(".ed-error"); p.textContent = m; p.hidden = false; };
    if (!d.open) d.showModal();
    const first = d.querySelector("input[type=text], textarea, select");
    if (first) first.focus();
  }

  function control(f, v) {
    const id = `edf-${f.name}`;
    const label = `<label for="${id}" class="ed-label">${esc(f.label)}</label>`;
    const hint = f.hint ? `<small class="hint">${esc(f.hint)}</small>` : "";
    if (f.type === "textarea") return `<div class="ed-field">${label}<textarea id="${id}" name="${f.name}" rows="3">${esc(v || "")}</textarea>${hint}</div>`;
    if (f.type === "select") {
      const groups = new Map();
      for (const [val, l, g = ""] of f.options) { if (!groups.has(g)) groups.set(g, []); groups.get(g).push([val, l]); }
      const opts = [...groups.entries()].map(([g, list]) => {
        const o = list.map(([val, l]) => `<option value="${esc(val)}" ${String(val) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("");
        return g ? `<optgroup label="${esc(g)}">${o}</optgroup>` : o;
      }).join("");
      return `<div class="ed-field">${label}<select id="${id}" name="${f.name}">${opts}</select>${hint}</div>`;
    }
    if (f.type === "radio") {
      return `<fieldset class="ed-field ed-radio"><legend class="ed-label">${esc(f.label)}</legend>${f.options.map(([val, l]) =>
        `<label><input type="radio" name="${f.name}" value="${esc(val)}" ${String(val) === String(v) ? "checked" : ""}> ${l}</label>`).join("")}${hint}</fieldset>`;
    }
    return `<div class="ed-field">${label}<input type="text" id="${id}" name="${f.name}" value="${esc(v || "")}" autocomplete="off" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ""}>${hint}</div>`;
  }

  // the choices a form offers
  const ofKind = (k) => ed.doc.nodes.filter((n) => n.kind === k).sort((a, b) => (nm(a.id) < nm(b.id) ? -1 : 1));
  const actsInOrder = () => [...(S.model ? S.model.acts : [])].filter((a) => node(a)).concat(ofKind("act").map((n) => n.id).filter((a) => !(S.model?.acts || []).includes(a)));
  const opt = (list, group) => list.map((n) => [typeof n === "string" ? n : n.id, nm(typeof n === "string" ? n : n.id), group]);
  const roles = () => ({ retired: ed.retired, lang: ed.lang });

  function nextActNumber() {
    const ns = ofKind("act").map((a) => Number((a.data || {}).n)).filter(Number.isFinite);
    return ns.length ? Math.max(...ns) + 1 : ofKind("act").length + 1;
  }
  const nothingStarts = () => !ed.doc.nodes.some((n) => (n.kind === "scene" || n.kind === "act") && (n.data || {}).start === true);
  /** The first scene of an adventure without acts is where play starts. */
  const firstPlay = (kind) => (kind === "scene" && nothingStarts() && !ofKind("scene").length && !ofKind("act").length ? { start: true } : undefined);

  /** The honour icons as radio buttons (the details panel's `icon` field). */
  function iconsHTML(current, field) {
    return `<div class="ed-icons" role="radiogroup" aria-label="Icon">${HONOUR_ICONS.map(([k, label]) =>
      `<label title="${esc(label)}"><input type="radio" name="${esc(field)}-honour-icon" data-field="${esc(field)}" value="${esc(k)}" ${k === current ? "checked" : ""}>` +
      `<img src="icons/honours/${esc(k)}.svg" alt="">${esc(label)}</label>`).join("")}</div>`;
  }

  function newHonour() {
    form({ title: "New honour", intro: "Something the GM may give a player at the end of the adventure, for what their character did. Players see it only once it is given.", submit: "Add the honour",
      fields: [{ name: "name", label: "The honour's name", required: true, placeholder: "Walked the Low Road" },
        { name: "criteria", label: "What earns it (optional)", type: "textarea", placeholder: "Travelled the Low Road to the ninth arch" },
        { name: "icon", label: "Icon", type: "select", options: HONOUR_ICONS.map(([k, l]) => [k, l]), value: "laurel" }],
      onSubmit: (v) => {
        const data = { icon: honourIcon(v.icon) };
        if (v.criteria.trim()) data.criteria = { [ed.lang]: v.criteria.trim() };
        commit(O.addOps(ed.doc, "honour", v.name.trim(), {}, { ...roles(), data }));
      } });
  }

  function newSecret() {
    form({ title: "New secret", intro: "A truth the players can uncover. Then give it three clues.", submit: "Add the secret",
      fields: [{ name: "name", label: "The secret, in a few words", required: true, placeholder: "The miller poisoned the well" },
        { name: "text", label: "What is really going on (optional)", type: "textarea" },
        { name: "vis", label: "Can the players find it out?", type: "radio", options: [["players", "Yes: they can uncover it (it needs three clues)"], ["gm", "No: background for the GM only"]], value: "players" }],
      onSubmit: (v) => { commit(O.addOps(ed.doc, "secret", v.name.trim(), {}, { ...roles(), text: v.text.trim() || undefined, visibility: v.vis })); } });
  }

  function newClue(ctx = {}) {
    const scenes = ofKind("scene"), npcs = ofKind("npc");
    const where = [["", "Decide later"], ...opt(scenes, "A scene"), ...opt(npcs, "An NPC (who can tell it)"), ["new:scene", "A new scene…", "Something new"], ["new:npc", "A new NPC…", "Something new"]];
    const secrets = ofKind("secret");
    const fields = [{ name: "name", label: "What the players find", required: true, placeholder: "Mud on the courier's boots" }];
    if (!ctx.secret) fields.push({ name: "secret", label: "Which secret it points to", type: "select", options: [["", "None yet"], ...opt(secrets)], value: secrets.length === 1 ? secrets[0].id : "" });
    if (!ctx.found) {
      fields.push({ name: "where", label: "Where is it found?", type: "select", options: where, value: "", hint: "A scene where the players can learn it, or an NPC who can tell it." });
      fields.push({ name: "newName", label: "Name of the new scene or NPC", required: true, when: (v) => String(v.where).startsWith("new:") });
      if (ofKind("act").length) fields.push({ name: "newAct", label: "In which act", type: "select", options: [["", "No act yet"], ...opt(actsInOrder())], when: (v) => v.where === "new:scene" });
    }
    fields.push({ name: "truth", label: "Is it true?", type: "radio", options: [["true", "True"], ["half", "Half true"], ["false", "A false rumour"]], value: "true" });
    form({ title: ctx.secret ? `New clue for “${nm(ctx.secret)}”` : ctx.found ? `New clue found in “${nm(ctx.found)}”` : "New clue", submit: "Add the clue",
      intro: ctx.secret ? "It points to that secret. Say where the players can find it, so it counts." : "", fields,
      onSubmit: (v) => {
        const w = { secret: ctx.secret || v.secret || undefined, foundIn: ctx.found || (v.where && !v.where.startsWith("new:") ? v.where : undefined) };
        if (String(v.where).startsWith("new:")) w.newFoundIn = { kind: v.where.slice(4), name: v.newName.trim(), act: v.newAct || undefined, data: firstPlay(v.where.slice(4)) };
        const b = O.addOps(ed.doc, "clue", v.name.trim(), w, { ...roles(), gm: { truth: v.truth } });
        b.stay = true;
        commit(b);
      } });
  }

  function whereFound(clue) {
    form({ title: `Where is “${nm(clue)}” found?`, submit: "Save",
      fields: [{ name: "where", label: "A scene or an NPC", type: "select", options: [...opt(ofKind("scene"), "A scene"), ...opt(ofKind("npc"), "An NPC (who can tell it)"), ["new:scene", "A new scene…", "Something new"], ["new:npc", "A new NPC…", "Something new"]] },
        { name: "newName", label: "Name of the new scene or NPC", required: true, when: (v) => String(v.where).startsWith("new:") }],
      onSubmit: (v) => {
        let d = ed.doc;
        const ops = [];
        let at = v.where;
        if (at.startsWith("new:")) { const n = O.makeNode(d, at.slice(4), v.newName.trim(), { ...roles(), data: firstPlay(at.slice(4)) }); ops.push({ op: "add_node", node: n }); d = O.applyOps(d, ops).doc; at = n.id; }
        if (!at) return "Pick a scene or an NPC.";
        ops.push(O.edge(d, at, "reveals", clue));
        commit({ ops, id: clue, label: `“${nm(clue)}” is found in “${at === v.where ? nm(at) : v.newName.trim()}”`, stay: true });
      } });
  }

  function newScene(ctx = {}) {
    const acts = actsInOrder();
    const scenes = ofKind("scene");
    const fields = [{ name: "name", label: "Scene", required: true, placeholder: "The courier arrives soaked" }];
    if (acts.length) fields.push({ name: "act", label: "In which act", type: "select", options: [["", "No act"], ...opt(acts)], value: ctx.act ?? (acts.length === 1 ? acts[0] : "") });
    fields.push({ name: "after", label: "Comes after (optional)", type: "select", options: [["", "Nothing: it opens on its own"], ...opt(scenes)], value: ctx.after || "" });
    const starts = nothingStarts() && !scenes.length && !acts.length;
    form({ title: ctx.label || "New scene", intro: starts ? "The first scene: play starts here (you can change it in its Details)." : "", submit: "Add the scene", fields,
      onSubmit: (v) => {
        const data = { ...(ctx.data || {}) };
        if (starts) data.start = true;
        commit(O.addOps(ed.doc, "scene", v.name.trim(), { act: v.act || undefined, after: v.after || undefined, data }, { ...roles() }));
      } });
  }

  function newAct() {
    const n = nextActNumber();
    const starts = nothingStarts() && !ofKind("act").length;
    form({ title: `New act (act ${n})`, intro: "An act groups the scenes of one evening, session or chapter." + (starts ? " The first act is where play starts." : ""), submit: "Add the act",
      fields: [{ name: "name", label: "Act", required: true, placeholder: n === 1 ? "The first evening" : `Evening ${n}` }],
      onSubmit: (v) => {
        const prev = actsInOrder().slice(-1)[0];
        const b = O.addOps(ed.doc, "act", v.name.trim(), { after: prev }, { ...roles(), data: { n, ...(starts ? { start: true } : {}) } });
        commit(b);
      } });
  }

  function newNpc(ctx = {}) {
    const factions = ofKind("faction"), scenes = ofKind("scene");
    const fields = [{ name: "name", label: "Name", required: true, placeholder: "Sefa, the courier" },
      { name: "role", label: "Role (optional)", placeholder: "a courier who came the wrong way" }];
    if (ctx.faction === undefined && factions.length) fields.push({ name: "faction", label: "Faction", type: "select", options: [["", "None"], ...opt(factions)] });
    if (!ctx.scene && scenes.length) fields.push({ name: "scene", label: "Appears in (optional)", type: "select", options: [["", "No scene yet"], ...opt(scenes)], hint: "An NPC in no scene is flagged as missing." });
    form({ title: ctx.faction ? `New NPC in “${nm(ctx.faction)}”` : ctx.scene ? `New NPC in “${nm(ctx.scene)}”` : "New NPC", submit: "Add the NPC", fields,
      onSubmit: (v) => commit(O.addOps(ed.doc, "npc", v.name.trim(), { faction: ctx.faction || v.faction || undefined, scene: ctx.scene || v.scene || undefined },
        { ...roles(), data: v.role.trim() ? { role: { [ed.lang]: v.role.trim() } } : undefined })) });
  }

  function newFaction() {
    form({ title: "New faction", intro: "A group: a guild, a family, the town watch.", submit: "Add the faction",
      fields: [{ name: "name", label: "Faction", required: true, placeholder: "The toll-keepers" }],
      onSubmit: (v) => commit(O.addOps(ed.doc, "faction", v.name.trim(), {}, roles())) });
  }

  function newPlace(ctx = {}) {
    const places = ofKind("location");
    const fields = [{ name: "name", label: "Place", required: true, placeholder: "The cellar" }];
    if (!ctx.in && places.length) fields.push({ name: "in", label: "Inside (optional)", type: "select", options: [["", "Nowhere: a place of its own"], ...opt(places)] });
    form({ title: ctx.in ? `New place inside “${nm(ctx.in)}”` : "New place", submit: "Add the place", fields,
      onSubmit: (v) => commit(O.addOps(ed.doc, "location", v.name.trim(), { inPlace: ctx.in || v.in || undefined }, roles())) });
  }

  function newCheck(ctx = {}) {
    const fields = [{ name: "check", label: "The check (SRD 5.2.1)", type: "select", options: O.SRD_CHECKS.map((c) => [c, c]), value: "Wisdom (Insight)" },
      { name: "dc", label: "Difficulty class", type: "select", options: O.SRD_DCS.map(([v, l]) => [v, `${v}: ${l}`]), value: 15 }];
    if (!ctx.at) fields.push({ name: "at", label: "Rolled in which scene", type: "select", options: [["", "Any scene"], ...opt(ofKind("scene"))] });
    if (!ctx.secret) fields.push({ name: "secret", label: "What it reveals: a secret (optional)", type: "select", options: [["", "None"], ...opt(ofKind("secret"))] });
    fields.push({ name: "text", label: "What a success shows (GM only)", type: "textarea" });
    form({ title: "New rules check", intro: "Optional rules for tables that play with them. The three clue count shows them apart: a table without rules does not have them.", submit: "Add the check", fields,
      onSubmit: (v) => {
        const b = O.checkOps(ed.doc, { check: v.check, dc: v.dc, at: ctx.at || v.at || undefined, pointsTo: ctx.secret || v.secret || undefined, lang: ed.lang, text: v.text.trim() || undefined, retired: ed.retired });
        b.stay = true;
        commit(b);
      } });
  }

  /** "+ scene" in a row (thread) and column (act) of the Story lens. */
  function sceneInCell(col, lane) {
    const m = S.model;
    const c = m.columns[col];
    const ctx = { act: c && c.id ? c.id : "" };
    if (lane != null && m.lanes[lane]) {
      const L = m.lanes[lane];
      const key = L.key;
      if (key.startsWith("t:")) {
        const field = L.members.some((s) => (node(s)?.data || {}).thread !== undefined) ? "thread" : "regular";
        ctx.data = { [field]: key.slice(2) };
      } else if (key.startsWith("f:")) ctx.data = { [key.slice(2)]: true };
      else if (key.startsWith("c:")) {
        // a chain: after its last scene up to this column, so the new one joins the chain
        const before = L.members.filter((s) => m.place.get(s).col <= col).sort((a, b) => m.place.get(b).col - m.place.get(a).col || m.place.get(b).slot - m.place.get(a).slot);
        if (before[0]) ctx.after = before[0];
      }
      ctx.label = `New scene${c && c.id ? ` in ${c.n != null ? `act ${c.n}` : `“${c.label}”`}` : ""}, row “${L.label}”`;
    } else if (c && c.id) ctx.label = `New scene in ${c.n != null ? `act ${c.n}` : `“${c.label}”`}`;
    newScene(ctx);
  }

  function onNew(b) {
    const k = b.dataset.new, d = b.dataset;
    if (k === "secret") newSecret();
    else if (k === "clue") newClue({ secret: d.secret, found: d.found });
    else if (k === "found") whereFound(d.clue);
    else if (k === "scene") { if (d.col !== undefined) sceneInCell(+d.col, d.lane !== undefined ? +d.lane : null); else newScene({ act: d.act, after: d.after }); }
    else if (k === "act") newAct();
    else if (k === "npc") newNpc({ faction: d.faction, scene: d.scene });
    else if (k === "faction") newFaction();
    else if (k === "location") newPlace({ in: d.in });
    else if (k === "check") newCheck({ secret: d.secret, at: d.at });
    else if (k === "honour") newHonour();
  }

  // ------------------------------------------------------------- linking --
  function linkDialog(from, to) {
    const choices = O.linkChoices(ed.doc, from, to);
    const d = dlg();
    if (!choices.length) {
      d.innerHTML = `<div class="ed-form"><h2>Already linked</h2><p>“${esc(nm(from))}” and “${esc(nm(to))}” are linked in every way the model allows.</p><div class="ed-row end"><button type="button" class="btn primary" data-cancel="1">OK</button></div></div>`;
      d.onclick = (e) => { if (e.target.closest("[data-cancel]")) closeDialog(); };
      d.onsubmit = null;
      if (!d.open) d.showModal();
      return;
    }
    form({ title: "How are they linked?", intro: `Between the ${kindLabel(node(from).kind).toLowerCase()} “${esc(nm(from))}” and the ${kindLabel(node(to).kind).toLowerCase()} “${esc(nm(to))}”. These are the ways a ${kindLabel(node(from).kind).toLowerCase()} and a ${kindLabel(node(to).kind).toLowerCase()} can be linked.`, submit: "Link them",
      fields: [{ name: "c", label: "The link", type: "radio", value: "0", options: choices.map((c, i) => [String(i), `<b>${esc(nm(c.from))}</b> ${esc(O.REL_WORDS[c.type] || c.type)} <b>${esc(nm(c.to))}</b>${REL_HINT[c.type] ? ` <small>(${esc(REL_HINT[c.type])})</small>` : ""}`]) }],
      onSubmit: (v) => { const c = choices[+v.c]; commit({ ...O.linkOps(ed.doc, c.from, c.type, c.to), label: `${nm(c.from)} ${O.REL_WORDS[c.type]} ${nm(c.to)}` }, { select: false }); } });
  }

  function linkPicker(from) {
    const d = dlg();
    const cands = ed.doc.nodes.filter((n) => n.id !== from && O.linkChoices(ed.doc, from, n.id).some((c) => c.type !== "relates_to"));
    const order = ["scene", "act", "secret", "clue", "npc", "faction", "location", "item", "handout", "check"];
    cands.sort((a, b) => ((order.indexOf(a.kind) + 1 || 99) - (order.indexOf(b.kind) + 1 || 99)) || (nm(a.id) < nm(b.id) ? -1 : 1));
    const draw = (s) => {
      const hits = cands.filter((n) => !s || nm(n.id).toLowerCase().includes(s) || n.id.includes(s));
      return hits.slice(0, 80).map((n) => `<li><button type="button" class="pick ${kindClass(n.kind)}" data-pick="${esc(n.id)}"><span class="dot"></span>${esc(nm(n.id))} <small>${esc(kindLabel(n.kind))}</small></button></li>`).join("") ||
        `<li class="none">Nothing to link to${s ? " by that name" : " yet: add it first"}.</li>`;
    };
    d.innerHTML = `<div class="ed-form"><h2>Link “${esc(nm(from))}” to…</h2><div class="ed-field"><label class="ed-label" for="ed-find">Find</label><input id="ed-find" type="search" autocomplete="off" placeholder="a scene, a clue, a person…"></div>` +
      `<ul class="picks">${draw("")}</ul><div class="ed-row end"><button type="button" class="btn" data-cancel="1">Cancel</button></div></div>`;
    d.onsubmit = null;
    d.onchange = null;
    d.oninput = (e) => { if (e.target.id === "ed-find") d.querySelector(".picks").innerHTML = draw(e.target.value.trim().toLowerCase()); };
    d.onclick = (e) => {
      if (e.target.closest("[data-cancel]")) { closeDialog(); return; }
      const p = e.target.closest("[data-pick]");
      if (p) { d.oninput = null; linkDialog(from, p.dataset.pick); }
    };
    if (!d.open) d.showModal();
    d.querySelector("#ed-find").focus();
  }

  function confirmRemove(id) {
    const n = node(id);
    const links = O.edgesTouching(ed.doc, id).length;
    const d = dlg();
    d.innerHTML = `<div class="ed-form"><h2>Remove the ${esc(kindLabel(n.kind).toLowerCase())} “${esc(nm(id))}”?</h2>` +
      `<p>${links ? `Its ${links} link${links > 1 ? "s go" : " goes"} with it. ` : ""}You can undo it.</p><div class="ed-row end"><button type="button" class="btn" data-cancel="1">Keep it</button><button type="button" class="btn danger" data-yes="1">Remove</button></div></div>`;
    d.onsubmit = null;
    d.onclick = (e) => {
      if (e.target.closest("[data-cancel]")) closeDialog();
      if (e.target.closest("[data-yes]")) {
        closeDialog();
        const name = nm(id);
        if (commit({ ...O.removeOps(ed.doc, id), label: `remove “${name}”` }, { select: false })) app.clearFocus();
      }
    };
    if (!d.open) d.showModal();
    d.querySelector("[data-cancel]").focus();
  }

  // ------------------------------------------------------- try as a player --
  function tryAsPlayer() {
    const m = S.model;
    const scenes = m ? [...m.place.keys()].sort((a, b) => m.place.get(a).col - m.place.get(b).col || m.place.get(a).lane - m.place.get(b).lane || m.place.get(a).slot - m.place.get(b).slot) : [];
    const seats = Object.keys((S.fold && S.fold.seats) || {}).sort();
    const d = dlg();
    const colName = (s) => { const c = m.columns[m.place.get(s).col]; return c ? (c.n != null ? `Act ${c.n}` : c.label) : ""; };
    d.innerHTML = `<form class="ed-form" method="dialog"><h2>Try as a player</h2><p class="hint">Pick the scenes a player has played: the players' view then shows what they would know after them (what those scenes reveal, hand out and put on stage), and nothing GM-only.</p>` +
      (seats.length ? `<div class="ed-field"><label class="ed-label" for="ed-seat">Which player</label><select id="ed-seat" name="seat"><option value="">A new player (no play log)</option>${seats.map((s) => `<option value="${esc(s)}">Player ${esc(s)}, with the example play log</option>`).join("")}</select></div>` : "") +
      (scenes.length ? `<fieldset class="ed-field ed-scenes"><legend class="ed-label">Scenes played</legend>${scenes.map((s) => `<label><input type="checkbox" name="scene" value="${esc(s)}"> ${esc(nm(s))} <small>${esc(colName(s))}</small></label>`).join("")}</fieldset>`
        : `<p class="none">There are no scenes yet: the view will show only what is open from the start.</p>`) +
      `<div class="ed-row end"><button type="button" class="btn" data-cancel="1">Cancel</button><button type="submit" class="btn primary">Show the players' view</button></div></form>`;
    d.onchange = null;
    d.onclick = (e) => { if (e.target.closest("[data-cancel]")) closeDialog(); };
    d.onsubmit = (e) => {
      e.preventDefault();
      const picked = [...d.querySelectorAll('input[name="scene"]:checked')].map((x) => x.value);
      const seat = d.querySelector("#ed-seat")?.value || "";
      closeDialog();
      startTry(picked, seat);
    };
    if (!d.open) d.showModal();
  }

  /** What a player knows after `scenes`: each scene, its act, what it reveals, hands out and offers, who and what is on stage. */
  function knownAfter(doc, scenes) {
    const known = new Set();
    const set = new Set(scenes);
    for (const s of scenes) known.add(s);
    for (const e of doc.edges) {
      if (set.has(e.from) && ["reveals", "hands_out", "offers", "part_of", "is_in"].includes(e.type)) known.add(e.to);
      if (set.has(e.to) && ["appears_in", "depicts"].includes(e.type)) known.add(e.from);
    }
    return [...known].sort();
  }

  function startTry(scenes, seat) {
    S.tryAs = { known: knownAfter(ed.doc, scenes), seat: seat || null, label: scenes.length ? `the ${scenes.length} scene${scenes.length > 1 ? "s" : ""} you picked` : "no scene played" };
    app.setAudience("players", seat || undefined);
  }

  // ------------------------------------------------- standalone: the file --
  function download() {
    const doc = O.canonical({ ...ed.doc, issues: evaluate(ed.doc) });
    const blob = new Blob([JSON.stringify(doc, null, 1) + "\n"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${doc.adventure.id}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    ed.unsaved = false;
    ed.status = { text: `Downloaded ${doc.adventure.id}.json: ${doc.nodes.length} nodes, ${doc.edges.length} links.`, tone: "ok" };
    renderBar();
    return doc;
  }

  function openFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = async () => {
      const f = input.files[0];
      if (!f) return;
      try {
        const doc = JSON.parse(await f.text());
        if (doc.format !== "ofm-adventure/1") throw new Error("this is not an ofm-adventure/1 file");
        replaceDoc({ ...doc, issues: evaluate(doc) });
        ed.status = { text: `Opened ${f.name}.`, tone: "ok" };
        renderBar();
      } catch (e) { refuse(`open ${f.name}`, String(e.message || e), [], true); }
    };
    input.click();
  }

  function rename() {
    const adv = ed.doc.adventure;
    form({ title: "The adventure's title", submit: "Save", fields: [{ name: "t", label: `Title (${(LANG_NAME[ed.lang] || ed.lang)})`, required: true, value: adv.title[ed.lang] || adv.title.en || "" },
      { name: "slug", label: "Its id, in file names and play logs", value: adv.id, hint: "lower-case letters, digits and dashes" }],
      onSubmit: (v) => {
        const slug = v.slug.trim();
        if (!O.ID_RE.test(slug)) return "The id takes lower-case letters, digits, '.', '_' and '-'.";
        ed.doc = { ...ed.doc, adventure: { ...adv, id: slug, title: { ...adv.title, [ed.lang]: v.t.trim() } } };
        ed.confirmed = ed.doc;
        saveDraft();
        show(ed.doc);
      } });
  }

  function replaceDoc(doc) {
    ed.doc = ed.confirmed = doc;
    ed.undo = []; ed.redo = []; ed.pending = []; ed.proposal = null; ed.notice = null;
    S.sel = null;
    show(doc);
    app.clearFocus();
    renderBar();
  }

  function saveDraft() {
    try { localStorage.setItem(DRAFT, JSON.stringify({ savedAt: new Date().toISOString(), doc: ed.doc })); } catch { /* private window, or full */ }
  }
  function offerDraft() {
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem(DRAFT) || "null"); } catch { draft = null; }
    if (!draft || !draft.doc || draft.doc.format !== "ofm-adventure/1") return;
    if (JSON.stringify(draft.doc.nodes) === JSON.stringify(ed.doc.nodes)) return;
    ed.draft = draft;
  }
  function draftRow() {
    const d = ed.draft;
    if (!d) return "";
    return `<div class="eb-row draft" role="status">A draft of “${esc(d.doc.adventure.title.en || d.doc.adventure.id)}” (${d.doc.nodes.length} cards, saved ${esc(new Date(d.savedAt).toLocaleString())}) is kept in this browser. ` +
      `<button type="button" class="btn small primary" id="ed-draft-open">Open the draft</button><button type="button" class="btn small" id="ed-draft-drop">Discard it</button></div>`;
  }

  // ---------------------------------------------------- pointer: drag links --
  const view = $("view");
  const line = $("ed-line");
  function overTarget(x, y) {
    const el = document.elementFromPoint(x, y);
    const t = el && el.closest("#view [data-id]");
    return t && node(t.dataset.id) ? t : null;
  }
  view.addEventListener("pointerdown", (e) => {
    if (S.audience !== "gm" || e.button > 0) return;
    const h = e.target.closest("[data-handle]");
    if (h) {
      e.preventDefault();
      ed.drag = { type: "link", from: h.dataset.handle, x0: e.clientX, y0: e.clientY, moved: false, over: null };
      return;
    }
    const g = e.target.closest("svg.story .node[data-id]");
    if (g && e.pointerType !== "touch" && S.layout && (S.layout.mode === "positions" || g.dataset.kind === "scene") && !g.classList.contains("hdr")) {
      const n = S.layout.nodes[g.dataset.id];
      if (n) ed.drag = { type: "card", id: g.dataset.id, el: g, x0: e.clientX, y0: e.clientY, moved: false, box: { ...n } };
    }
  });
  window.addEventListener("pointermove", (e) => {
    const d = ed.drag;
    if (!d) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    d.moved = true;
    if (d.type === "link") {
      line.hidden = false;
      const l = line.querySelector("line");
      l.setAttribute("x1", d.x0); l.setAttribute("y1", d.y0); l.setAttribute("x2", e.clientX); l.setAttribute("y2", e.clientY);
      const t = overTarget(e.clientX, e.clientY);
      if (d.over && d.over !== t) d.over.classList.remove("link-target");
      if (t && t.dataset.id !== d.from) { t.classList.add("link-target"); d.over = t; } else d.over = null;
    } else {
      const z = S.zoom || 1;
      d.el.setAttribute("transform", `translate(${d.box.x + dx / z},${d.box.y + dy / z})`);
      d.el.classList.add("lifted");
      view.classList.add("moving");
    }
  });
  window.addEventListener("pointerup", (e) => {
    const d = ed.drag;
    ed.drag = null;
    if (!d) return;
    line.hidden = true;
    if (d.over) d.over.classList.remove("link-target");
    view.classList.remove("moving");
    if (!d.moved) return;
    ed.suppressClick = true;
    setTimeout(() => { ed.suppressClick = false; }, 0);
    if (d.type === "link") {
      const t = overTarget(e.clientX, e.clientY);
      if (t && t.dataset.id !== d.from) linkDialog(d.from, t.dataset.id);
      return;
    }
    const z = S.zoom || 1;
    const x = d.box.x + (e.clientX - d.x0) / z, y = d.box.y + (e.clientY - d.y0) / z;
    const lay = S.layout;
    let built = null;
    if (lay.mode === "positions") {
      const { x0, y0, s } = lay.origin;
      built = O.layoutOps(ed.doc, d.id, x0 + (x - lay.margin) / s, y0 + (y - lay.margin) / s);
    } else {
      const cx = x + d.box.w / 2, cy = y + d.box.h / 2;
      const col = lay.headers.map((h, i) => [Math.abs(h.x + h.w / 2 - cx), i]).sort((a, b) => a[0] - b[0])[0]?.[1];
      const lane = lay.bands.findIndex((b) => cy >= b.y && cy <= b.y + b.h);
      const m = S.model;
      const where = {};
      if (col !== undefined && m.acts.length) where.act = m.columns[col].id || null;
      const L = lane >= 0 ? m.lanes[lane] : null;
      if (L && L.key.startsWith("t:") && !L.members.includes(d.id)) {
        where.thread = L.key.slice(2);
        where.threadField = L.members.some((s) => (node(s)?.data || {}).thread !== undefined) ? "thread" : "regular";
      }
      built = O.moveSceneOps(ed.doc, d.id, where);
      if (built.ops.length) built.label = `move “${nm(d.id)}”${where.act ? ` to ${nm(where.act)}` : where.act === null ? " out of its act" : ""}`;
    }
    if (built && built.ops.length) commit(built, { select: false }); else app.render();
  });
  // a click that ends a drag picks nothing; a click on a handle opens "link to…"
  view.addEventListener("click", (e) => {
    if (ed.suppressClick) { e.stopPropagation(); e.preventDefault(); ed.suppressClick = false; return; }
    const h = e.target.closest("[data-handle]");
    if (h && S.audience === "gm") { e.stopPropagation(); e.preventDefault(); linkPicker(h.dataset.handle); return; }
    const b = e.target.closest("[data-new]");
    if (b && S.audience === "gm") { e.stopPropagation(); onNew(b); }
  }, true);
  view.addEventListener("keydown", (e) => {
    const b = e.target.closest("g.plus[data-new]");
    if (b && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onNew(b); }
  });

  // ------------------------------------------------------------- wiring --
  $("stage-tools").addEventListener("click", (e) => { const b = e.target.closest("[data-new]"); if (b) onNew(b); });
  $("editbar").addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.id === "ed-undo") undo();
    else if (t.id === "ed-redo") redo();
    else if (t.id === "ed-try") tryAsPlayer();
    else if (t.id === "ed-save") download();
    else if (t.id === "ed-open") openFile();
    else if (t.id === "ed-rename") rename();
    else if (t.id === "ed-more") { ed.more = !ed.more; renderBar(); }
    else if (t.id === "ed-all") { app.showTab("checks"); app.openSheet(true); }
    else if (t.id === "ed-draft-open") { const d = ed.draft; ed.draft = null; replaceDoc({ ...d.doc, issues: evaluate(d.doc) }); }
    else if (t.id === "ed-draft-drop") { ed.draft = null; try { localStorage.removeItem(DRAFT); } catch { /* private window */ } renderBar(); }
    else if (t.dataset.issue) app.jumpToIssue(t.dataset.issue);
  });
  const tab = $("tab-node");
  tab.addEventListener("change", (e) => { if (S.audience === "gm") onPanelChange(e); });
  tab.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches('input[type="text"][data-field]')) { e.preventDefault(); e.target.blur(); } });
  tab.addEventListener("click", (e) => {
    if (S.audience !== "gm") return;
    const t = e.target;
    const l = t.closest("[data-ed-lang]");
    if (l) { ed.lang = l.dataset.edLang; renderPanel(tab.dataset.node); return; }
    const u = t.closest("[data-unlink]");
    if (u) { e.stopPropagation(); const [a, ty, b, id] = JSON.parse(u.dataset.unlink); commit({ ...O.unlinkOps(ed.doc, a, ty, b, id), label: `unlink ${nm(a)} and ${nm(b)}` }, { select: false }); return; }
    const k = t.closest("[data-link]");
    if (k) { linkPicker(k.dataset.link); return; }
    const so = t.closest("[data-sheet-open]");
    if (so) { e.stopPropagation(); app.openNodeSheet(so.dataset.sheetOpen); return; }
    const sr = t.closest("[data-sheet-remove]");
    if (sr) { removeSheet(sr.dataset.sheetRemove); return; }
    const r = t.closest("[data-remove]");
    if (r) { confirmRemove(r.dataset.remove); return; }
    const s = t.closest("[data-suggest]");
    if (s) { suggest(s.dataset.suggest, tab.dataset.node); renderPanel(tab.dataset.node); return; }
    const sl = t.closest("[data-source-lookup]");
    if (sl) { sourceLookup(sl.dataset.sourceLookup); return; }
    if (t.closest("[data-source-ok]")) { ed.sourceNotice = null; renderPanel(tab.dataset.node); return; }
    const bs = t.closest("input[data-books-scope]");
    if (bs) { app.post({ advgraph: "books-scope", scope: bs.checked ? "all" : "rulesets" }); return; }
    const n = t.closest("[data-new]");
    if (n) { e.stopPropagation(); onNew(n); }
  }, true);
  const notice = $("ed-notice");
  notice.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.noticeOk) { ed.notice = null; renderNotice(); }
    else if (t.dataset.proposal === "accept") acceptProposal();
    else if (t.dataset.proposal === "dismiss") dismissProposal();
    else if (t.dataset.issueGo && S.G.has(t.dataset.issueGo)) { const h = HOME_OF[node(t.dataset.issueGo)?.kind]; if (h) S.lens = h; app.select(t.dataset.issueGo, { scroll: true }); }
  });
  document.addEventListener("keydown", (e) => {
    if (S.audience !== "gm" || dlg().open) return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
  });
  dlg().addEventListener("close", () => { if (!dlg().open) dlg().innerHTML = ""; });

  if (!ed.host) offerDraft();
  renderBar();
  // standalone, the file is the only copy outside this browser: say so before the tab closes
  window.addEventListener("beforeunload", (e) => { if (!ed.host && ed.unsaved) { e.preventDefault(); e.returnValue = ""; } });

  // ------------------------------------------------------------ the API --
  return {
    lensHint, toolsHTML, emptyHTML, afterRender, renderPanel, panelHint,
    beforeSelect() { /* the panel keeps typed text through renderPanel */ },
    audienceChanged(a) {
      if (a !== "gm") {
        closeDialog();
        if (S.preview) app.loadDoc(ed.doc);
        S.ghost = new Set();
        S.preview = false;
        renderBar();
        renderNotice();
      } else if (ed.proposal && !ed.proposal.error) {
        try { const r = O.applyOps(ed.doc, ed.proposal.ops); r.doc.issues = ed.proposal.after; app.loadDoc(r.doc); S.ghost = ed.proposal.ghost; S.preview = true; } catch { /* shown as not fitting */ }
      }
    },
    loaded(doc) { ed.doc = ed.confirmed = doc; ed.undo = []; ed.redo = []; for (const p of ed.pending) clearTimeout(p.timer); ed.pending = []; ed.proposal = null; ed.notice = null; renderBar(); },
    message(m) {
      if (m.advgraph === "applied") applied(m);
      else if (m.advgraph === "refused") refused(m);
      else if (m.advgraph === "proposal") proposal(m);
      else if (m.advgraph === "books") setBooks(m);
      else if (m.advgraph === "source-added") sourceAdded(m);
      else if (m.advgraph === "source-refused") sourceRefused(m);
    },
    // for tests and for a host that drives the editor
    get doc() { return ed.doc; }, get pending() { return ed.pending.length; }, get undoDepth() { return ed.undo.length; },
    commit, undo, redo, download, knownAfter: (scenes) => knownAfter(ed.doc, scenes), startTry, suggest,
    get books() { return ed.books; },
    /** the GM's own edits, oldest first, as they were sent (tests replay them through the library) */
    history: () => ed.undo.map((e) => ({ label: e.label, ops: e.ops })),
  };
}
