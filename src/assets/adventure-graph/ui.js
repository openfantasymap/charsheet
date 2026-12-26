// Small helpers shared by the lenses. DOM-free (they build strings).
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const KIND_LABEL = {
  act: "Act", scene: "Scene", location: "Place", npc: "NPC", faction: "Faction", clue: "Clue", secret: "Secret",
  item: "Item", handout: "Handout", map: "Map", pregen: "Pregen", hook: "Hook", lever: "Lever", clock: "Clock",
  tracker: "Tracker", asset: "File", honour: "Honour", ruleset: "Rules", check: "Rules check", statblock: "Statblock",
};
/** The honour icons (MODEL.md §2.3; drawn by adventure_graph/honour_icons.py, CC0, in icons/honours/). */
export const HONOUR_ICONS = [["laurel", "Laurel"], ["star", "Star"], ["shield", "Shield"], ["key", "Key"], ["lantern", "Lantern"],
  ["quill", "Quill"], ["boot", "Boot"], ["candle", "Candle"], ["compass", "Compass"], ["crown", "Crown"], ["heart", "Heart"], ["eye", "Eye"]];
export const honourIcon = (k) => (HONOUR_ICONS.some(([x]) => x === k) ? k : "laurel");
export const kindLabel = (k) => KIND_LABEL[k] || (k ? k.charAt(0).toUpperCase() + k.slice(1) : "");
export const KNOWN_KINDS = Object.keys(KIND_LABEL);
export const kindClass = (k) => `k-${KNOWN_KINDS.includes(k) ? k : "other"}`;

/** "1", "1–2", "1, 3" */
export function spanText(ns) {
  if (!ns.length) return "";
  const contiguous = ns.every((n, i) => i === 0 || n === ns[i - 1] + 1);
  return contiguous && ns.length > 1 ? `${ns[0]}–${ns[ns.length - 1]}` : ns.join(", ");
}

/** Split words into at most `lines` lines of about `width` characters, with an ellipsis if cut. */
export function wrap(text, width, lines = 2) {
  const out = [];
  let cur = "";
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= width) cur += " " + w;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) out.splice(lines - 1, out.length, out.slice(lines - 1).join(" "));
  return out.map((l) => clip(l, width));
}
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** A clickable chip for a node. */
export function chip(G, id, extra = "", label) {
  const gm = G.gmOnly(id);
  return `<button type="button" class="chip-node ${kindClass(G.kind(id))}${gm ? " gm" : ""}" data-sel="${esc(id)}" data-id="${esc(id)}" title="${esc(kindLabel(G.kind(id)))}">` +
    `<span class="dot" aria-hidden="true"></span>${esc(label ?? G.name(id))}${extra}${gm ? `<span class="gm-mark">GM</span>` : ""}</button>`;
}

export function issueBadge(list) {
  if (!list || !list.length) return "";
  const sev = list.some((i) => i.severity === "error") ? "error" : list.some((i) => i.severity === "warning") ? "warning" : "info";
  const title = list.map((i) => `${i.kind}: ${i.detail}`).join("\n");
  return `<span class="issue-mark sev-${sev}" title="${esc(title)}" aria-label="${list.length} check result${list.length > 1 ? "s" : ""}">${sev === "info" ? "i" : "!"}${list.length > 1 ? list.length : ""}</span>`;
}

/** In edit mode: the handle a link is dragged from (a click opens "link to…" instead). */
export function handle(G, id) {
  return `<button type="button" class="handle" data-handle="${esc(id)}" title="Drag to another card to link them, or click to choose" aria-label="Link ${esc(G.name(id))} to…">` +
    `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5"/><circle class="handle-dot" cx="7" cy="7" r="2"/></svg></button>`;
}

/** In edit mode: a "+ <what>" button; `data` becomes data-* attributes the editor reads. */
export function newBtn(kind, label, data = {}, extra = "", title = "") {
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("") + (title ? ` title="${esc(title)}"` : "");
  return `<button type="button" class="new-btn${extra ? " " + extra : ""}" data-new="${esc(kind)}"${attrs}><span aria-hidden="true">+</span> ${esc(label)}</button>`;
}
