// Character sheets on NPC and pregen nodes (revision 1.3, MODEL.md §2.4): the small mark on a
// card, and the box Details shows. DOM-free (it builds strings), so tests/web_smoke.mjs runs it.
//
// The viewer never reads a sheet's `data`: its format is the application's. A host (AOTM's
// workshop) sends a compact read-only summary per node,
//   {advgraph: "sheets", lang?, template?: {id, title}, summaries: {<nodeId>: {name?, template?, portrait?,
//      tracks?: [{label, value, max?}], stats?: [{label, value}], note?}}}
// and opens its own sheet editor when the GM asks:
//   {advgraph: "sheet-open", nodeId, kind, has}        viewer -> host
// "Who can see the sheet" and "Remove the sheet" are ordinary edits (update_node, set.sheet).
import { esc } from "./ui.js";

export const SHEET_KINDS = ["npc", "pregen"];
export const sheetDefaultVisibility = (kind) => (kind === "pregen" ? "players" : "gm");
/** "gm" or "players" for a node with a sheet, null without one. */
export const sheetVisibility = (n) => (n && n.sheet && typeof n.sheet === "object" ? n.sheet.visibility || sheetDefaultVisibility(n.kind) : null);

const T = {
  en: {
    legend: "Character sheet", mark: "Has a character sheet", markPlayers: "Has a character sheet the players can read",
    none: { npc: "No sheet yet. Give this NPC a real character sheet to play them at the table: hit points, stats, what they carry.", pregen: "No sheet yet. Give this ready-made character a real character sheet: a player can then pick it up and play." },
    noneHere: "No sheet yet. Sheets are made in the application around this page (AOTM's workshop).",
    give: "Give them a sheet", open: "Open the sheet", remove: "Remove the sheet…", removeAsk: (n) => `Remove ${n}'s sheet? The card stays; only the sheet goes. You can undo it.`,
    inTemplate: (t) => `Sheet: ${t}`, vis: "Who can see the sheet", gm: "Only the GM", players: "The players too",
    visHelp: { gm: "Players never see this sheet. At the table you can still show them a card with the fields you choose.", players: "Players can read this sheet when they can see the card." },
    has: "This card has a sheet.", hasHere: "Open it in the application around this page to read or change it.",
    yours: "A sheet you can read.", removed: (n) => `the sheet of “${n}” removed`, visLabel: (n) => `who can see the sheet of “${n}”`,
  },
  it: {
    legend: "Scheda del personaggio", mark: "Ha una scheda del personaggio", markPlayers: "Ha una scheda che i giocatori possono leggere",
    none: { npc: "Nessuna scheda. Dai a questo PNG una vera scheda per giocarlo al tavolo: punti ferita, caratteristiche, cosa porta con sé.", pregen: "Nessuna scheda. Dai a questo personaggio pronto una vera scheda: un giocatore potrà sceglierlo e giocarlo." },
    noneHere: "Nessuna scheda. Le schede si creano nell'applicazione intorno a questa pagina (l'officina di AOTM).",
    give: "Dagli una scheda", open: "Apri la scheda", remove: "Togli la scheda…", removeAsk: (n) => `Togliere la scheda di ${n}? La carta resta; va via solo la scheda. Puoi annullare.`,
    inTemplate: (t) => `Scheda: ${t}`, vis: "Chi può vedere la scheda", gm: "Solo il GM", players: "Anche i giocatori",
    visHelp: { gm: "I giocatori non vedono mai questa scheda. Al tavolo puoi comunque mostrare loro una carta con i campi che scegli.", players: "I giocatori possono leggere questa scheda quando vedono la carta." },
    has: "Questa carta ha una scheda.", hasHere: "Aprila nell'applicazione intorno a questa pagina per leggerla o cambiarla.",
    yours: "Una scheda che puoi leggere.", removed: (n) => `tolta la scheda di “${n}”`, visLabel: (n) => `chi può vedere la scheda di “${n}”`,
  },
};
export const sheetWords = (lang) => T[lang] || T.en;

/** The small mark on a card that has a sheet. `p`: the node's flat properties (loader.js). */
export function sheetMark(p, lang = "en") {
  if (!p || !p.sheet_template) return "";
  const t = sheetWords(lang);
  const title = p.sheet_visibility === "players" ? t.markPlayers : t.mark;
  return `<span class="sheet-mark" data-sheet-mark="1" title="${esc(title)}" aria-label="${esc(title)}" role="img">` +
    `<svg width="11" height="13" viewBox="0 0 11 13" aria-hidden="true"><path d="M1 .5h6l3 3v9H1z" fill="none" stroke="currentColor"/><path d="M3 5.5h5M3 7.5h5M3 9.5h3" stroke="currentColor"/></svg></span>`;
}

const pair = (x) => `<li><span class="sheet-k">${esc(x.label)}</span> <b>${esc(x.value)}${x.max !== undefined && x.max !== null && x.max !== "" ? ` / ${esc(x.max)}` : ""}</b></li>`;

/** A host's summary, compact and read-only: name, tracks, a few stats. Nothing of it is trusted as HTML. */
export function summaryHTML(sum) {
  if (!sum || typeof sum !== "object") return "";
  const tracks = Array.isArray(sum.tracks) ? sum.tracks.slice(0, 6) : [];
  const stats = Array.isArray(sum.stats) ? sum.stats.slice(0, 8) : [];
  return `<div class="sheet-sum" data-sheet-summary="1">` +
    (sum.name ? `<div class="sheet-name">${esc(sum.name)}</div>` : "") +
    (tracks.length ? `<ul class="sheet-tracks">${tracks.map(pair).join("")}</ul>` : "") +
    (stats.length ? `<ul class="sheet-stats">${stats.map(pair).join("")}</ul>` : "") +
    (sum.note ? `<p class="small">${esc(sum.note)}</p>` : "") + `</div>`;
}

/**
 * The box Details shows for an NPC or a pregen. `node`: the document's node (GM), or
 * `{id, kind, sheet: {template, visibility}}` rebuilt from the players' rows. `mode`: "edit" (the
 * GM writing), "gm" (the GM reading), "players". `host`: a page around this one answers
 * `sheet-open`. `info`: the host's last `sheets` message.
 */
export function sheetBoxHTML(node, { mode = "gm", host = false, info = null } = {}) {
  if (!node || !SHEET_KINDS.includes(node.kind)) return "";
  const lang = (info && info.lang) || "en";
  const t = sheetWords(lang);
  const sh = node.sheet && typeof node.sheet === "object" ? node.sheet : null;
  if (mode === "players") {
    if (!sh || sheetVisibility(node) !== "players") return "";
    const sum = info && info.summaries ? info.summaries[node.id] : null;
    return `<div class="sheet-box" data-sheet-box="players"><h3>${esc(t.legend)}</h3>${summaryHTML(sum) || `<p class="small">${esc(t.yours)}</p>`}</div>`;
  }
  const out = [`<fieldset class="sheet-box" data-sheet-box="${sh ? "has" : "none"}" lang="${esc(lang)}"><legend class="ed-label">${esc(t.legend)}</legend>`];
  const openBtn = (label) => `<button type="button" class="btn small" data-sheet-open="${esc(node.id)}">${esc(label)}</button>`;
  if (!sh) {
    if (mode === "edit" && host) out.push(`<p class="small">${esc(t.none[node.kind] || t.none.npc)}${info && info.template && info.template.title ? ` ${esc(t.inTemplate(info.template.title))}.` : ""}</p><div class="ed-row">${openBtn(t.give)}</div>`);
    else if (mode === "edit") out.push(`<p class="small">${esc(t.noneHere)}</p>`);
    else return "";
  } else {
    const sum = info && info.summaries ? info.summaries[node.id] : null;
    const vis = sheetVisibility(node);
    const tpl = (sum && sum.template) || sh.template;
    out.push(summaryHTML(sum) || `<p class="small">${esc(t.has)}${host ? "" : ` ${esc(t.hasHere)}`}</p>`);
    out.push(`<p class="small sheet-tpl">${esc(t.inTemplate(tpl))}${mode !== "edit" ? ` · ${esc(vis === "players" ? t.players : t.gm)}` : ""}</p>`);
    if (mode === "edit") {
      out.push(`<label class="ed-field"><span class="ed-label">${esc(t.vis)}</span><select data-field="sheetVis">` +
        [["gm", t.gm], ["players", t.players]].map(([v, l]) => `<option value="${v}" ${v === vis ? "selected" : ""}>${esc(l)}</option>`).join("") + `</select></label>` +
        `<p class="hint small">${esc(t.visHelp[vis])}</p>`);
    }
    const row = [];
    if (host) row.push(openBtn(t.open));
    if (mode === "edit") row.push(`<button type="button" class="btn small quiet" data-sheet-remove="${esc(node.id)}">${esc(t.remove)}</button>`);
    if (row.length) out.push(`<div class="ed-row">${row.join("")}</div>`);
  }
  out.push(`</fieldset>`);
  return out.join("");
}

/** A node as the box wants it, from the flat properties the players' rows carry. */
export const nodeFromProps = (id, p) => ({ id, kind: p.kind, ...(p.sheet_template ? { sheet: { template: p.sheet_template, visibility: p.sheet_visibility } } : {}) });
