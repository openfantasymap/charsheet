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

**Host → viewer**

| message | |
|---|---|
| `{advgraph: "load", doc, fold?}` | the document to edit (the host's is the truth); resets undo |
| `{advgraph: "applied", clientId, doc, issues}` | the edit was applied: `doc` is the new document, `issues` its check results (default `doc.issues`). Without a known `clientId` (another device's edit) it is taken as the new document |
| `{advgraph: "refused", clientId, reason, newIssues}` | not applied: the viewer rolls its optimistic change back, undoes its undo/redo bookkeeping, and shows `reason` with each of `newIssues` in words, each a button to its node |
| `{advgraph: "proposal", proposalId, ops, summary?, provenance, licence, issues?}` | a suggestion, shown as a dashed ghost preview with Accept / Dismiss. `provenance: {model, sources: [{title, id?, page?, licence?, url?, purchased?}], usesPurchased, external}`; the viewer shows the model, the sources (a purchased one marked "your purchased book"), "Uses your purchased book: yes/no", "Sent to an external model: yes/no" and the licence. `issues`: the document's issues after the proposal (default: the viewer's own checks) |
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
- `tests/viewer.e2e.mjs` → `tests/editor.e2e.part.mjs` (Playwright): a mystery built from a blank page
  (two secrets with three clues each, four scenes, two NPCs) until both counts read 3/3, links by
  drag and by *Link to…*, undo and redo, text in two languages, a refused GM leak, a rules check,
  removal and its undo, download, try as a player (and the GM-only scan on the Crooked Milestone), a
  phone at 390 px, and a host page that fakes gm-central: an optimistic edit refused and rolled back,
  a suggestion previewed, accepted, undone, and another dismissed.
