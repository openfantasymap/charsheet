# The viewer's editing mode (`?edit`)

The viewer in `web/` can also write an adventure: `?edit` opens the GM's workshop on the loaded
document, `?edit&new` on a blank one. It is opt-in and for the GM only: the players' view (and
"Try as a player") never shows an editing control or GM-only text.

- **Create in place:** Story: `+ scene` in each act column and row (thread), `+ act`; Mystery:
  `+ secret`, `+ clue` and `+ rules check` on a secret (a new clue points to it and asks where it is
  found: a scene or an NPC, or a new one); Cast: `+ NPC` in a faction or none, `+ faction`;
  Places: `+ place`, `+ place inside`. The Details panel adds from the selected node too
  (next scene, clue found here, NPC in this scene...).
- **Connect:** drag a card's round handle onto another card, or *Link to…* in the panel. Only the
  relationship types MODEL.md §3 allows between those two kinds are offered (`web/ops.js`
  `RELATIONS`), the specific ones first.
- **Write:** name, description and GM text, in each of the adventure's languages; who can see it
  (GM, players once found, players from the start, some characters); a clue's truth; "play starts
  here"; a rules check's SRD 5.2.1 check and DC. Remove, with confirmation. In Story, dragging a
  scene onto another act or row moves it there; in an adventure laid out by hand (gm-central's x/y),
  dragging a card sets its `layout`.
- **Honours** (revision 1.1, MODEL.md §2.3): under the Cast lens, the honours the GM may give
  players at the end, each with its icon and what earns it; **+ honour** adds one (name, what earns
  it, an icon of the fixed set), and its Details have **What earns it** (`data.criteria`, in the
  language being written) and **Icon** (`data.icon`, twelve pictures). Players see an honour only once
  the log says it was given.
- **Source** (GM only): the book a card comes from, and where in it: a **Book** select (None; the
  adventure's own `sources`; then, with a host, the GM's other books from the host's `books`
  message, under "Your other books (adds it to this adventure's sources)"), **Page** and
  **Section**. They are the node's `provenance.source`, `provenance.pageLabel` (the printed page, a
  string) and `provenance.section` (a heading path, `Part 1 > The Lamp Room`): an `update_node` of
  `provenance`, undone like any other edit; None removes all three. A book that is not a source yet
  is added by the host (`source-add`, below), never by an operation: the adventure's sources are the
  host's to change. A host adds a book the GM writes from as a citation (`use: reference`: no text of
  it in the adventure, so nothing about the adventure's tier changes) unless it knows the text is
  derived from it (gm-central's platform adventures). With a host and a source that has a `productId` or a `packId`, **Look it up in
  the book** asks the host for the passages (`source-lookup`); the host shows them in its own page
  (gm-central: only to a GM who owns the book; anyone else gets the reference and the store page).
  The players' view and Try as a player never show the field. Its labels follow the host's
  language (`books.lang`: `en`, `it`); the rest of the editor stays in English.
- **Rulesets** (revision 1.2, MODEL.md §5.1): a source whose book is from another ruleset than the
  adventure's is marked in the Book select ("… (another ruleset: Savage Worlds)") and the card says
  "This book is from another ruleset. You can cite it all the same: the checks only add a note."
  (read from the record: `sources[].ruleset`, `adventure.rulesets`, `compatibleRulesets`,
  `multiRuleset`). When the host says its list is narrowed (`books.scope: "rulesets"`), the field
  has a box, **Show books from every ruleset**; ticking it asks the host for the rest
  (`books-scope`), which come in their own group, "Books from other rulesets", each marked. Nothing
  is ever refused because of a ruleset.
- **Sheets** (revision 1.3, MODEL.md §2.4): a card with a character sheet has a small sheet mark
  (in the Cast lens and in Details), and Details has a **Character sheet** box. The viewer never
  reads a sheet's `data` (its format is the application's): the box shows the compact read-only
  summary the host sends (`sheets`: a name, tracks, a few stats), which sheet it is, and with a host
  **Open the sheet**, or, on an NPC or a pregen with none, **Give them a sheet**: both only ask the
  host (`sheet-open`), which opens its own sheet editor in its own page (AOTM: a full page with a way
  back) and writes `sheet` itself. Two things are edits made here: **Who can see the sheet** (Only
  the GM / The players too: `update_node` with `set.sheet.visibility`) and **Remove the sheet…**
  (`set.sheet: null`, after a confirmation; undo puts it back whole). Standalone, a sheet is kept and
  said to be there, and cannot be made. The players' view shows a mark and a box only for a sheet
  whose visibility is `players`; of a GM-only sheet its rows carry nothing, not even that it exists.
  The box's words follow the host's language (`sheets.lang`).
- **Checks, live:** after every edit the issues are recomputed, the Mystery lens's n/3 counts move,
  and "What's missing" lists the top issues, each a button to the node.
- **Undo / redo** (also Ctrl+Z, Ctrl+Shift+Z): the GM's own edits, sent as their inverse operations.
- **Try as a player:** pick the scenes played (and, with a play log, a player): the players' view
  shows what they would know after them: the scenes, their acts and places, what they reveal,
  hand out and offer, and who and what is on stage.

![Editing the Mystery lens: two secrets at 3/3, the Details panel in English and Italian](screenshots/editor-desktop-mystery.png)

![A host's suggestion as a dashed ghost preview, with its model, sources and licence](screenshots/editor-host-proposal.png)

![At 390 px: a new clue, and where it is found, in a bottom sheet](screenshots/editor-phone-clue.png)

## Operations

Every change is a list of operations in the vocabulary of the library's `propose_edit`
(`adventure_graph/edits.py`), so a host can apply them as one checked edit:

```json
{"op": "add_node",    "node": {"id": "mud-on-the-boots", "kind": "clue", "name": {"en": "Mud on the boots"},
                               "visibility": "players", "disclosure": "revealed", "gm": {"truth": "true"}}}
{"op": "update_node", "id": "mud-on-the-boots", "set": {"name": {"it": "Fango sugli stivali"}, "gm": {"behind": {"en": "..."}}}}
{"op": "update_node", "id": "the-cellar", "set": {"layout": {"x": 420, "y": 180}}}
{"op": "remove_node", "id": "mud-on-the-boots"}
{"op": "add_edge",    "edge": {"from": "mud-on-the-boots", "type": "points_to", "to": "the-miller-lied", "visibility": "gm"}}
{"op": "remove_edge", "from": "the-cellar", "type": "reveals", "to": "mud-on-the-boots"}
```

- `update_node` merges `set` into the node. A `null` removes: a field, a language of `name` or
  `text`, a key of `data`, `gm`, `layout`. A localised value inside `data` or `gm` is sent whole
  (`{"en": ..., "it": ...}`). This is how an undo puts a node back exactly.
- A node's source is `update_node` with `set.provenance` (`{"source": "lantern", "pageLabel": "13",
  "section": "Part 1 > The Lamp Room"}`); its `source` must be one of `adventure.sources`, or the
  operation is refused (the library and `web/ops.js` alike).
- A sheet (1.3) is `update_node` with `set.sheet`: its fields merge one by one, its `data` is
  replaced whole, `"sheet": null` removes it. The viewer itself only ever sends
  `{"sheet": {"visibility": …}}` and `{"sheet": null}`; a host's sheet editor sends the rest.
- A layout position is `update_node` with `set.layout`; a change of visibility to GM-only also turns
  the node's players' edges GM-only (`remove_edge` then `add_edge`), so the edit leaks nothing.
- New ids are the name as a slug (`the-cellar`, then `the-cellar-2`), never one used in the session.
- New nodes are players-visible and `revealed` (rules checks GM-only, `system: srd-5.2.1`, with the
  SRD 5.2.1 ruleset node added if missing); new edges are players-visible unless an end is GM-only or
  the edge says what a clue means (`points_to`, `at`, `in_rules`).
- An undo is the inverse list, computed against the document the edit was made on: an `add_node`
  becomes its `remove_node` (after the `remove_edge`s of its links), a `remove_node` becomes the
  node and every edge it had, an `update_node` sets back each field it changed (`null` where there
  was none).

`tests/test_editor_ops.py` replays what the browser test recorded through `propose_edit` and checks
the library ends with the same adventure and the same issues as the page.

## postMessage contract

The page talks only to its parent window, at `?origin` (default: its own origin), and takes
messages only from there, as for viewing (README, "In the browser"). In edit mode:

**Viewer → host**

| message | when |
|---|---|
| `{advgraph: "ready", adventure, edit: true, protocol: 1}` | loaded (and after every `load`); `edit`/`protocol` say it speaks this contract |
| `{advgraph: "selected", id, kind, name}` | as when viewing |
| `{advgraph: "edit", clientId, ops, label, kind: "do"\|"undo"\|"redo", acceptWarnings: true}` | every change; `label` is the change in words; `acceptWarnings`: the GM is the designer, new warnings are expected while writing (errors are refused before they are sent) |
| `{advgraph: "suggest", kind: "clues"\|"next-scene"\|"npc", nodeId, requestId}` | "Suggest clues" on a secret, "Suggest the next scene" on a scene, "Suggest an NPC" on a faction (shown only with a host) |
| `{advgraph: "proposal-accept", proposalId, clientId, ops}` | the GM accepts a suggestion: answer it as an edit (`applied` or `refused` with that `clientId`) |
| `{advgraph: "proposal-dismiss", proposalId}` | the GM dismisses it (also sent, with `replaced: true`, when a new proposal replaces one not yet answered) |
| `{advgraph: "source-add", requestId, productId, nodeId, pageLabel?, section?}` | the GM picked one of the host's books that is not a source of the adventure yet, for that node: add it to `adventure.sources`, set the node's `provenance` (`source`, and the page and section if given), then answer `applied` (`clientId: null`) and `source-added`, or `source-refused` |
| `{advgraph: "books-scope", scope: "all"\|"rulesets"}` | the GM ticked (or unticked) "Show books from every ruleset": answer with a new `books` of that scope |
| `{advgraph: "source-lookup", requestId, nodeId, sourceId, productId, packId, pageLabel, section, query}` | "Look it up in the book": show the passages of that source's dataset near `query` (the section, else the node's name) to a GM who owns the book, and the reference to anyone else; nothing is answered to the viewer |
| `{advgraph: "sheet-open", nodeId, kind: "npc"\|"pregen", has}` | (1.3) "Give them a sheet" (`has: false`) or "Open the sheet" on that node, also when only viewing as the GM: open the host's own sheet editor for it. Nothing is answered to the viewer; when the host has written the sheet it sends the new document (`applied` with no `clientId`) and `sheets` again |

**Host → viewer**

| message | |
|---|---|
| `{advgraph: "load", doc, fold?}` | the document to edit (the host's is the truth); resets undo |
| `{advgraph: "applied", clientId, doc, issues}` | the edit was applied: `doc` is the new document, `issues` its check results (default `doc.issues`). Without a known `clientId` (another device's edit) it is taken as the new document |
| `{advgraph: "refused", clientId, reason, newIssues}` | not applied: the viewer rolls its optimistic change back, undoes its undo/redo bookkeeping, and shows `reason` with each of `newIssues` in words, each a button to its node |
| `{advgraph: "proposal", proposalId, ops, summary?, provenance, licence, issues?}` | a suggestion, shown as a dashed ghost preview with Accept / Dismiss. `provenance: {model, sources: [{title, id?, page?, licence?, url?, purchased?}], usesPurchased, external}`; the viewer shows the model, the sources (a purchased one marked "your purchased book"), "Uses your purchased book: yes/no", "Sent to an external model: yes/no" and the licence. `issues`: the document's issues after the proposal (default: the viewer's own checks) |
| `{advgraph: "books", books: [{productId, title, ruleset?, other?}], lang?, scope?, rulesetTitles?}` | the GM's books (send it after `load`): offered in the Source field beside the adventure's own sources; `lang` (`en`, `it`) is the language of that field's labels. Rulesets (1.2), all optional: a book's `ruleset` is its ruleset **in words** (shown after its title) and `other: true` marks a book from another ruleset than the adventure's (listed last, in its own group); `scope` says what the list holds, `"rulesets"` (the adventure's rulesets, the compatible ones, the unassigned) or `"all"`, and makes the field show "Show books from every ruleset"; `rulesetTitles: {id: title}` names the rulesets of the adventure's own sources. Without `scope` nothing changes |
| `{advgraph: "sheets", lang?, template?: {id, title}, summaries: {<nodeId>: {name?, template?, tracks?: [{label, value, max?}], stats?: [{label, value}], note?}}}` | (1.3) the read-only summaries Details shows for the nodes that have a sheet (send it after `load`, and again whenever a sheet changes): at most 6 tracks and 8 stats are shown, as text. `template.title` names the sheet a new one would be ("Sheet: D&D 5e"); a summary's `template` is that sheet's own name. `lang` (`en`, `it`) is the language of the box. A node with a sheet and no summary says only that it has one. Taken when viewing too |
| `{advgraph: "source-added", requestId, sourceId}` | the book is now a source (send it after the `applied` that carries the new document) |
| `{advgraph: "source-refused", requestId, reason}` | not added: `reason` is shown in the Source field and the select goes back. With no answer in 20 seconds the viewer says so |
| `select`, `lens`, `audience`, `theme` | as when viewing |

The viewer applies each edit at once (optimistically) and keeps the edits not yet answered in order;
when an answer comes, it rebuilds the document from the host's last one plus those still pending. An
edit with no answer in 20 seconds is rolled back and said so.

**Standalone** (no parent window), the viewer applies the operations itself (`web/ops.js`, the
library's `_apply` ported) and runs the checks itself (`web/checks.js`, `checks.evaluate` ported:
same kinds, words and issue ids), refuses an edit that adds an error, keeps a draft in this browser
(`localStorage`), and offers **Download JSON** (`ofm-adventure/1`, in the library's canonical
order), **Open a file…** and **Rename**. A blank adventure is `private` to the owner `local`; a host
that creates adventures sends its own document instead.

## Tests

- `tests/web_smoke.mjs` (Node): the browser checks find exactly the issues the library stored;
  every operation's inverse gives the document back; invalid operations are refused with the
  library's reasons; the relationship types offered follow MODEL.md; the edit layout's `+ scene`
  buttons sit on no card.
- `tests/viewer.e2e.mjs` → `tests/rulesets.e2e.part.mjs` (Playwright, `ONLY=rulesets`): at 390 px,
  light in English and dark in Italian, a host page that narrows its books: the marked source, the
  note on the card, the box and its `books-scope`, the other rulesets' group; the Issues tab names
  the note.
- `tests/viewer.e2e.mjs` → `tests/sheets.e2e.part.mjs` (Playwright, `ONLY=sheets`): at 390 px, light
  in English and dark in Italian, a host page that sends `sheets`: the mark in the Cast lens, the
  summary in Details (and no string of the raw sheet in the page), `sheet-open` for a card with a
  sheet and for one without, the visibility as one `update_node`, removal and its undo, and the
  players' view with no mark, box or string of a GM-only sheet. `tests/web_smoke.mjs` has the same
  for the rows, the checks and the operations under Node.
- `tests/viewer.e2e.mjs` → `tests/editor.e2e.part.mjs` (Playwright): at 390 px, light and dark, a host
  page sends `books`; a page on an existing source is one `update_node`; a new book posts
  `source-add`, refused then added; the lookup posts `source-lookup`; None clears all three; the
  players' view has no Source field; the labels in Italian. Then a mystery built from a blank page
  (two secrets with three clues each, four scenes, two NPCs) until both counts read 3/3, links by
  drag and by *Link to…*, undo and redo, text in two languages, a refused GM leak, a rules check,
  removal and its undo, download, try as a player (and the GM-only scan on the Crooked Milestone), a
  phone at 390 px, and a host page that fakes gm-central: an optimistic edit refused and rolled back,
  a suggestion previewed, accepted, undone, and another dismissed.
