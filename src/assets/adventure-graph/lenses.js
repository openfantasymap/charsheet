// The Mystery, Cast and Places lenses: HTML, built from the audience's graph (graph.js).
// ui: {sel, near:Set, issues:Map id->[issue], fold:Map id->state, gm:boolean, columns:[{id,label,n}], actCol:Map}
import { clueCount, discoverable } from "./graph.js";
import { esc, chip, issueBadge, kindLabel, kindClass, handle, newBtn, honourIcon } from "./ui.js";
import { sheetMark } from "./sheets.js";

const focusCls = (ui, id) => (ui.sel === id ? " sel" : ui.sel && ui.near.has(id) ? " near" : "");
const nameBtn = (G, id, ui, tag = "span") =>
  `<button type="button" class="name-btn ${kindClass(G.kind(id))}${focusCls(ui, id)}" data-sel="${esc(id)}" data-id="${esc(id)}">${esc(G.name(id))}</button>` +
  (G.gmOnly(id) ? `<span class="gm-mark">GM ONLY</span>` : "") + sheetMark(G.nodes.get(id)?.p, ui.sheetLang) + issueBadge(ui.issues.get(id)) + (ui.edit ? handle(G, id) : "");

const TRUTH = { true: ["true", "truth-true"], half: ["half true", "truth-half"], false: ["false rumour", "truth-false"] };

/** Where a clue can be found: who or what reveals it, who knows it. Scenes first, in story order. */
function foundIn(G, clue, ui) {
  const where = new Map();
  for (const e of G.ins(clue)) {
    if (!["reveals", "knows", "has", "hands_out"].includes(e.type)) continue;
    if (!where.has(e.a)) where.set(e.a, e.type);
  }
  for (const e of G.outs(clue, "is_in")) where.set(e.b, "is_in");
  for (const e of G.outs(clue, "at")) where.set(e.b, "at");
  const col = (id) => (ui.sceneCol && ui.sceneCol.has(id) ? ui.sceneCol.get(id) : 99);
  const rank = { scene: 0, act: 0, handout: 1, item: 1, npc: 2, location: 3 };
  return [...where.entries()].sort(([a], [b]) => (rank[G.kind(a)] ?? 4) - (rank[G.kind(b)] ?? 4) || col(a) - col(b) || (G.name(a) < G.name(b) ? -1 : 1));
}

function whereChips(G, clue, ui) {
  const w = foundIn(G, clue, ui);
  if (!w.length) return `<span class="none">${ui.gm ? "nowhere yet" : ""}</span>`;
  return w.map(([id, how]) => {
    const c = ui.sceneCol && ui.sceneCol.has(id) && ui.columns[ui.sceneCol.get(id)];
    const when = c && c.n != null ? ` <small>act ${esc(c.n)}</small>` : "";
    const verb = how === "knows" ? "told by " : "";
    return chip(G, id, when, `${verb}${G.name(id)}`);
  }).join(" ");
}

function clueText(G, id) {
  if (G.kind(id) !== "clue") return "";
  const p = G.nodes.get(id).p, t = p[`text_${G.lang}`] || p.text_en;
  const cut = t && t.length > 120 ? t.slice(0, 120).replace(/\s+\S*$/, "") + "…" : t;
  return t ? `<div class="clue-text">${esc(cut)}</div>` : "";
}

function clueRow(G, id, ui) {
  const k = G.kind(id);
  const truth = ui.gm ? TRUTH[G.gm(id, "truth")] : null;
  const label = k === "check" ? `${G.d(id, "check") || G.name(id)}${G.d(id, "dc") ? ` DC ${G.d(id, "dc")}` : ""}` : null;
  return `<li class="clue-row node-row${focusCls(ui, id)}" data-id="${esc(id)}">` +
    `<div class="clue-name">${k === "clue" ? "" : `<span class="kind-word">${esc(k === "check" ? "rules check" : kindLabel(k))}</span>`}` +
    `<button type="button" class="name-btn ${kindClass(k)}" data-sel="${esc(id)}">${esc(label || G.name(id))}</button>` +
    (truth ? `<span class="truth ${truth[1]}">${truth[0]}</span>` : "") +
    (G.gmOnly(id) ? `<span class="gm-mark">GM ONLY</span>` : "") + issueBadge(ui.issues.get(id)) + (ui.edit ? handle(G, id) : "") + `</div>` + clueText(G, id) +
    (k === "scene" ? `<div class="where"><span class="where-word">revealed in the scene itself</span></div>`
      : `<div class="where"><span class="where-word">found:</span> ${whereChips(G, id, ui)}${ui.edit && k === "clue" && !foundIn(G, id, ui).length ? newBtn("found", "say where", { clue: id }) : ""}</div>`) + `</li>`;
}

export function mysteryHTML(G, ui) {
  const secrets = G.ofKind("secret");
  const clues = G.ofKind("clue");
  if (!secrets.length && !clues.length) {
    return empty(ui.gm ? "This adventure has no secrets or clues yet." : "The players have not found any clues yet.",
      ui.gm ? "Add secret and clue nodes, and points_to edges from each clue to the secret it suggests." : "Clues appear here as the Tabula log records them.");
  }
  // secrets grouped under the secret they are part of
  const parentOf = new Map();
  for (const s of secrets) {
    const p = G.outs(s, "part_of").find((e) => G.kind(e.b) === "secret");
    if (p) parentOf.set(s, p.b);
  }
  const parents = [...new Set(parentOf.values())];
  const firstCol = (s) => {
    const cols = clueCount(G, s).sources.flatMap((c) => [c, ...foundIn(G, c, ui).map(([id]) => id)]).map((id) => ui.sceneCol?.get(id)).filter((x) => x !== undefined);
    return cols.length ? Math.min(...cols) : 99;
  };
  const sortS = (list) => list.sort((a, b) => firstCol(a) - firstCol(b) || (G.name(a) < G.name(b) ? -1 : 1));
  const groups = [];
  for (const p of sortS([...parents])) groups.push({ head: p, members: sortS(secrets.filter((s) => parentOf.get(s) === p)) });
  const rest = sortS(secrets.filter((s) => !parentOf.has(s) && !parents.includes(s)));
  if (rest.length) groups.push({ head: null, members: rest });

  const out = [`<div class="mystery">`];
  for (const g of groups) {
    out.push(`<section class="m-group">`);
    if (g.head) {
      const t = G.nodes.get(g.head).p[`text_${G.lang}`] || G.nodes.get(g.head).p.text_en;
      out.push(`<h3 class="m-head${focusCls(ui, g.head)}" data-id="${esc(g.head)}">${nameBtn(G, g.head, ui)}<span class="m-sub">${g.members.length} secrets are part of it</span></h3>${t ? `<p class="m-lede">${esc(t)}</p>` : ""}`);
    } else if (groups.length > 1) out.push(`<h3 class="m-head">Other secrets</h3>`);
    out.push(`<div class="cards">`);
    for (const s of g.members) out.push(secretCard(G, s, ui));
    out.push(`</div></section>`);
  }
  // clues that point to no secret: they open scenes, or lead nowhere
  const loose = clues.filter((c) => !G.outs(c, "points_to").some((e) => G.kind(e.b) === "secret") && !G.outs(c, "reveals").some((e) => G.kind(e.b) === "secret"));
  if (loose.length) {
    out.push(`<section class="m-group"><h3 class="m-head">${ui.gm ? "Clues that point to no secret" : secrets.length ? "Other clues" : "Clues found so far"}</h3>` +
      `<p class="m-lede">${ui.gm ? "They open a scene (see Story), or lead nowhere yet." : "What the players have learned."}</p><ul class="clue-list card-like" data-card="1">`);
    for (const c of loose) {
      const opens = G.outs(c, "leads_to").map((e) => e.b);
      out.push(clueRow(G, c, ui).replace(/<\/li>$/, (opens.length ? `<div class="where"><span class="where-word">opens:</span> ${opens.map((o) => chip(G, o)).join(" ")}</div>` : "") + "</li>"));
    }
    out.push(`</ul></section>`);
  }
  out.push(`</div>`);
  return out.join("");
}

function secretCard(G, s, ui) {
  const cc = clueCount(G, s);
  const rule = ui.gm && discoverable(G, s);
  let badge = "";
  if (rule) {
    const st = cc.clues >= 3 ? "ok" : cc.clues + cc.rules >= 3 ? "rules" : "short";
    const title = st === "ok" ? "At least three clues lead here" : st === "rules" ? `Three only with the optional rules checks (${cc.rules})` : "Fewer than three clues lead here: the players may never get it";
    const count = st === "ok" ? (cc.clues === 3 ? `<b>3/3</b> clues ✓` : `<b>${cc.clues}</b> clues ✓`) : `<b>${cc.clues}/3</b> clue${cc.clues === 1 ? "" : "s"}`;
    badge = `<span class="three three-${st}" title="${esc(title)}">${count}${cc.rules ? ` <small>+${cc.rules} rules check${cc.rules > 1 ? "s" : ""}</small>` : ""}</span>`;
  }
  const t = G.nodes.get(s).p[`text_${G.lang}`] || G.nodes.get(s).p.text_en;
  const hiders = G.ins(s, "hides").map((e) => e.a);
  return `<article class="s-card${focusCls(ui, s)}${G.gmOnly(s) ? " gm" : ""}" data-card="1" data-id="${esc(s)}">` +
    `<header><span class="kind-word k-secret">Secret</span>${badge}</header>` +
    `<h4>${nameBtn(G, s, ui)}</h4>${t ? `<p class="s-text">${esc(t)}</p>` : ""}` +
    (hiders.length ? `<p class="s-hid">Kept by ${hiders.map((h) => chip(G, h)).join(" ")}</p>` : "") +
    (cc.sources.length ? `<ul class="clue-list">${cc.sources.sort((a, b) => (G.kind(a) === "check") - (G.kind(b) === "check") || (G.name(a) < G.name(b) ? -1 : 1)).map((c) => clueRow(G, c, ui)).join("")}</ul>`
      : `<p class="none">${ui.gm ? "No clue leads here yet." : "No clue found yet."}</p>`) +
    (ui.edit ? `<div class="card-tools">${newBtn("clue", "clue", { secret: s })}${newBtn("check", "rules check", { secret: s }, "soft", "An optional SRD 5.2.1 ability check that can reveal the secret")}</div>` : "") + `</article>`;
}

// ------------------------------------------------------------------ cast --

/** The honours the adventure suggests (MODEL.md §2.3): the GM may give them at the end. */
export function honoursHTML(G, ui) {
  const hs = G.ofKind("honour").sort((a, b) => (G.name(a) < G.name(b) ? -1 : 1));
  if (!hs.length && !ui.edit) return "";
  const items = hs.map((h) => {
    const crit = G.d(h, "criteria");
    return `<li class="${focusCls(ui, h).trim()}" data-id="${esc(h)}" data-card="1"><img src="icons/honours/${honourIcon(G.d(h, "icon"))}.svg" alt="" width="40" height="40">` +
      `<div>${nameBtn(G, h, ui)}${typeof crit === "string" && crit ? `<div class="h-crit">${esc(crit)}</div>` : ""}</div></li>`;
  });
  const lede = ui.gm ? "the GM may give them to players at the end of the adventure" : "given at this table";
  return `<section class="honours" aria-label="Honours"><h3>Honours<small>${esc(lede)}</small></h3>` +
    (items.length ? `<ul class="honour-list">${items.join("")}</ul>` : `<p class="none">No honours yet: suggest one or two the players can earn.</p>`) +
    (ui.edit ? `<div class="card-tools">${newBtn("honour", "honour", {}, "soft")}</div>` : "") + `</section>`;
}

export function castHTML(G, ui) {
  const npcs = G.ofKind("npc");
  const factions = G.ofKind("faction");
  if (!npcs.length && !(ui.edit && factions.length)) return empty(ui.gm ? "This adventure has no NPCs yet." : "The players have not met anyone yet.", "") + honoursHTML(G, ui);
  const cols = ui.columns.length ? ui.columns : [{ id: null, label: "Scenes", n: null }];
  const colOf = (id) => {
    if (ui.sceneCol?.has(id)) return ui.sceneCol.get(id);
    if (ui.actCol?.has(id)) return ui.actCol.get(id);
    return cols.length === 1 ? 0 : null;
  };
  const memberOf = (n) => G.outs(n, "member_of").map((e) => e.b).sort();
  const groups = factions.map((f) => ({ f, members: npcs.filter((n) => memberOf(n)[0] === f) }));
  const none = npcs.filter((n) => !memberOf(n).length);
  if (none.length || ui.edit) groups.push({ f: null, members: none });
  const firstSeen = (n) => Math.min(99, ...G.outs(n, "appears_in").map((e) => colOf(e.b)).filter((c) => c !== null));
  const grid = `grid-template-columns: minmax(180px, 1.3fr) repeat(${cols.length}, minmax(120px, 1fr)) minmax(160px, 1fr)`;
  const out = [`<div class="cast" role="table" aria-label="Who is in which scene"><div class="c-row c-headrow" role="row" style="${grid}"><div class="c-cell" role="columnheader">Who</div>`];
  for (const c of cols) out.push(`<div class="c-cell" role="columnheader">${c.id ? `<button type="button" class="link" data-sel="${esc(c.id)}">${c.n != null ? `Act ${esc(c.n)}: ` : ""}${esc(c.label)}</button>` : esc(c.label)}</div>`);
  out.push(`<div class="c-cell" role="columnheader">Where they are</div></div>`);
  for (const g of groups) {
    out.push(`<div class="c-group" role="row" data-card="1"${g.f ? ` data-id="${esc(g.f)}"` : ""}>${g.f ? `<span class="kind-word k-faction">Faction</span> ${nameBtn(G, g.f, ui)}${factionLinks(G, g.f, ui)}` : `<span class="kind-word">No faction</span>`}` +
      `${g.members.length ? "" : `<span class="none">no member listed</span>`}${ui.edit ? newBtn("npc", "NPC", { faction: g.f || "" }) : ""}</div>`);
    for (const n of g.members.sort((a, b) => firstSeen(a) - firstSeen(b) || (G.name(a) < G.name(b) ? -1 : 1))) {
      const cells = cols.map(() => []);
      const elsewhere = [];
      for (const e of G.outs(n, "appears_in")) {
        const c = colOf(e.b);
        if (c === null) elsewhere.push(e.b); else cells[c].push(e.b);
      }
      for (const e of G.outs(n, "is_in")) elsewhere.push(e.b);
      const role = G.d(n, "role");
      const off = G.d(n, "offstage") === true;
      const also = memberOf(n).slice(g.f ? 1 : 0);
      const knows = G.outs(n, "knows").length, hides = G.outs(n, "hides").map((e) => e.b);
      out.push(`<div class="c-row node-row${focusCls(ui, n)}" role="row" data-id="${esc(n)}" data-card="1" style="${grid}">` +
        `<div class="c-cell c-who" role="rowheader">${nameBtn(G, n, ui)}${off ? `<span class="tag-soft">offstage</span>` : ""}` +
        (typeof role === "string" ? `<div class="c-role">${esc(role)}</div>` : "") +
        `<div class="c-facts">${[also.length ? `also in ${also.map((f) => chip(G, f)).join(" ")}` : "", knows ? `knows ${knows} clue${knows > 1 ? "s" : ""}` : "",
          hides.length ? `<span class="keep">keeps ${hides.map((h) => chip(G, h)).join(" ")}</span>` : ""].filter(Boolean).join(" · ")}</div></div>`);
      cells.forEach((list, i) => {
        const c = cols[i];
        out.push(`<div class="c-cell${list.length ? "" : " empty"}" role="cell" data-col="${esc(c.n != null ? `Act ${c.n}: ${c.label}` : c.label)}">${list.sort((a, b) => (G.name(a) < G.name(b) ? -1 : 1)).map((s) => chip(G, s, "", G.kind(s) === "act" ? "the whole act" : undefined)).join(" ")}</div>`);
      });
      out.push(`<div class="c-cell${elsewhere.length ? "" : " empty"}" role="cell" data-col="Where they are">${[...new Set(elsewhere)].map((s) => chip(G, s, seatOf(G, n, s))).join(" ")}</div></div>`);
    }
  }
  out.push(`</div>`);
  out.push(honoursHTML(G, ui));
  return out.join("");
}

function seatOf(G, n, place) {
  const e = G.outs(n, "is_in").find((x) => x.b === place);
  return e && e.p.d_seat != null ? ` <small>seat ${esc(e.p.d_seat)}</small>` : "";
}

function factionLinks(G, f, ui) {
  const rel = G.outs(f, "relates_to").map((e) => `${esc(e.p.d_relation || "relates to")} ${chip(G, e.b)}`);
  const at = G.outs(f, "is_in").map((e) => `at ${chip(G, e.b)}`);
  const all = [...at, ...rel];
  return all.length ? ` <span class="c-facts">${all.join(" · ")}</span>` : "";
}

// ---------------------------------------------------------------- places --

export function placesHTML(G, ui) {
  const locs = G.ofKind("location");
  if (!locs.length) return empty(ui.gm ? "This adventure has no places yet." : "The players know no places yet.", "");
  const parentOf = new Map();
  for (const l of locs) {
    const p = [...G.outs(l, "is_in"), ...G.outs(l, "part_of")].find((e) => G.kind(e.b) === "location");
    if (p) parentOf.set(l, p.b);
  }
  const kids = (l) => locs.filter((x) => parentOf.get(x) === l);
  const size = (l) => 1 + kids(l).reduce((k, x) => k + size(x), 0);
  const roots = locs.filter((l) => !parentOf.has(l)).sort((a, b) => size(b) - size(a) || (G.name(a) < G.name(b) ? -1 : 1));
  const order = ["npc", "faction", "item", "scene", "act", "map", "handout", "lever", "hook", "asset"];
  const box = (l, depth) => {
    const things = G.ins(l).filter((e) => e.type === "is_in" || e.type === "depicts").map((e) => e.a).filter((x) => G.kind(x) !== "location");
    const offers = G.outs(l, "offers").map((e) => e.b);
    const items = [...new Set([...things, ...offers])].sort((a, b) => order.indexOf(G.kind(a)) - order.indexOf(G.kind(b)) || (G.name(a) < G.name(b) ? -1 : 1));
    const rel = G.outs(l, "relates_to").filter((e) => G.kind(e.b) === "location");
    const seats = G.d(l, "seats");
    return `<section class="place depth-${Math.min(depth, 3)}${focusCls(ui, l)}${G.gmOnly(l) ? " gm" : ""}" data-id="${esc(l)}"${depth === 0 ? ` data-card="1"` : ""}>` +
      `<h4>${nameBtn(G, l, ui)}${Array.isArray(seats) ? `<small class="p-seats">seats ${esc(seats.join(", "))}</small>` : typeof seats === "number" ? `<small class="p-seats">${seats} seats</small>` : ""}</h4>` +
      (items.length ? `<div class="p-things">${items.map((x) => chip(G, x, G.kind(x) === "npc" ? seatOf(G, x, l) : "")).join(" ")}</div>` : "") +
      (rel.length ? `<div class="p-rel">${rel.map((e) => `${esc(e.p.d_relation || "relates to")} ${chip(G, e.b)}`).join(" · ")}</div>` : "") +
      kids(l).sort((a, b) => (G.name(a) < G.name(b) ? -1 : 1)).map((k) => box(k, depth + 1)).join("") +
      (ui.edit ? `<div class="card-tools">${newBtn("location", "place inside", { in: l }, "soft")}</div>` : "") + `</section>`;
  };
  return `<div class="places">${roots.map((r) => box(r, 0)).join("")}</div>`;
}

export function empty(title, more) {
  return `<div class="empty-state"><p class="empty-title">${esc(title)}</p>${more ? `<p>${esc(more)}</p>` : ""}</div>`;
}
