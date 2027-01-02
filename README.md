# Charsheet (Agents of the Multiverse)

Angular 17 frontend for AotM: character sheets rendered from per-game templates in
`src/assets/templates/<game>/<type>/` (sheet.html/css, rules.json, creation.json,
template.json), live party play over MQTT, and the AotM API (`/api`).

## The agent ID card

`/agent` shows the signed-in agent's ID card, one per agency they hold (AOTM, F.U.S.A., …),
themed by the agency's profile in the API; `/agent/{code}` is anyone's public card (no sign-in),
`/agent/print` prints cards at CR80 size (front and back, or A4 sheets with crop marks, a
party's players too), `/verify` checks an Open Badges 3.0 badge. The card is the framework-free
`<agent-card>` web component, also served at `/agent-card.js` for other tools:
`src/agent-card/README.md`.

## Runtime configuration

Defaults (`src/app/config.service.ts`) assume a same-origin proxy:

| Setting | Default | Container env var |
|---|---|---|
| API base URL | `/api/` | `AOTM_API_URL` |
| Archives (compendium) URL | `/archives/` | `AOTM_ARCHIVES_URL` |
| Public URL (QR join links) | `window.location.origin` | `AOTM_PUBLIC_URL` |
| OIDC issuer / client id | `https://auth.fantasymaps.org` / `336784454796257311` | `AOTM_AUTH_ISSUER`, `AOTM_AUTH_CLIENT_ID` |
| No-login test mode (API needs `AOTM_AUTH_DISABLED=1` too; never in production) | off | `AOTM_AUTH_DISABLED=1` |
| MQTT broker (old channel only: connects only when a party on it is open) | public `broker.hivemq.com` (**not private**) | `AOTM_MQTT_HOST`, `AOTM_MQTT_PORT`, `AOTM_MQTT_PATH`, `AOTM_MQTT_PROTOCOL`, `AOTM_MQTT_TOPIC_ROOT` |
| Tabula server (Lilienstern: party logs and live rooms) | `https://lilienstern.fantasymaps.org` | `AOTM_TABULA_URL` |
| Scribe (live transcripts that know who speaks; `off` hides the master's Scribe panel) | `https://scribe.fantasymaps.org` | `AOTM_SCRIBE_URL` |
| gm-central (the GM's workshop and library; `off` hides them) | `https://gm.fantasymaps.org/api/v1` | `AOTM_GMC_URL` |
| Shipyard presets service (an account's own presets in the shipyard; `off` asks only the API) | `https://starships-presets.fantasymaps.org` | `AOTM_SHIPYARD_PRESETS_URL` |
| Handout maker (its own web tool; "Create with the handout maker" on the master's Handouts panel; `off` hides it) | `https://handouts.ofthemultiverse.org/` | `AOTM_HANDOUT_MAKER_URL` (env.json `handoutMaker.url`) |
| Handout files' API (uploads and the files themselves, at the API's own origin: Netlify's `/api` proxy cuts bodies at ~10 MB; `proxy`: through the API URL, files up to 9 MB) | `https://aotm-api.fantasymaps.org/api/` (an absolute API URL when env.json gives one) | `AOTM_FILES_API_URL` (env.json `filesApiUrl`) |
| GrapesJS Studio licence | empty | `AOTM_GRAPES_LICENSE_KEY` |
| Easy reading (reading support for dyslexia; `off` hides its switches and settings) | on | `AOTM_READING_MODE` |

- **Netlify**: `src/_redirects` proxies `/api/*` to `https://aotm-api.fantasymaps.org/api/` and
  `/archives/*` to `https://aotm-archives.fantasymaps.org/` (the API's and the archives' own
  hosts, on fantasymaps.org), so the app stays same-origin and needs no CORS.
- **Docker**: `docker-entrypoint.sh` writes `/assets/env.json` from the `AOTM_*` variables
  (it is public: no secrets) and, if `AOTM_API_UPSTREAM` / `AOTM_ARCHIVES_UPSTREAM` are set,
  proxies `/api/` and `/archives/` in nginx.

The OIDC redirect URI is `<origin>/auth/callback`; register it in Zitadel for every deployed origin.

## Sheet widgets

`<charsheet-field>`, `<charsheet-boxed>`, `<charsheet-toggle>`, `<charsheet-rollable>`,
`<charsheet-table>`, `<charsheet-image>` read Foundry-style field paths
(`system.attributes.x.value`, `items.<type>.name`, `list.0.name`). Track boxes and toggles
write back through `CharacterService.setField()`, which saves to the API (debounced).
Rollables accept `target="a.b + c.d"` for the number rolls are judged against (its paths read as the
sheet keeps them: Roll20 names, derived values), read when the roll is made. Roll outcomes come from
`rules.roll.default` in the game's `rules.json` (modes `separate`, `highest`, `pool`, `percentile`,
`d20`, `2d20`; see `src/app/roll-eval.ts`). The `2d20` mode (Fallout, ArmaKitten) counts a success
per die at or under the target, two at or under the rollable's `crit` (a tag skill's rank), a
complication from `complicationAt`, and judges the difficulty and dice the sheet sets
(`difficultyAt`, `diceAt`). With a `pick` next to it (STA 1e/2e, Fallout; see
`src/app/roll-2d20.ts`) a click opens the **2d20 roll dialog** instead: the player picks one rating
in each of the two groups the template names (Attribute + Discipline/Department, S.P.E.C.I.A.L. +
Skill), their sum is the target number; the dice (2d20, up to 5d20; `pools` names where extra dice
come from), the difficulty (0–5) and the complication range (20 down to 16–20) are set per roll;
crits on a 1, on the skill's rating (`critOn: "skill"`), or on it when a Focus/Tag applies
(`"focus-skill"`, a per-roll checkbox ticked by the skill's `tag`); `reroll` offers rerolling chosen
dice. The clicked rating is picked and its partner preselected (`pair`, else the last used); a
rollable with a `target` (a weapon's TN) rolls that target; `pick="off"` keeps a one-click roll. The
essential sheet has it as the roll `2d20<=`. A requested roll at the live table goes through the same
dialog and its result is sent to the log. `<charsheet-toggle group="g">` makes toggles one choice among several.

**Vampire 5e** (`mode: "v5"`, `hungerAt`; `src/app/roll-v5.ts`): a rollable with `pool="attributes.x +
skills.y"` opens the **V5 roll dialog** (its own chunk, loaded with the first roll): attribute and skill
preselected and changeable, a specialty (+1), a Discipline (its dots, or its highest power's level),
other dice, the difficulty (0: not told). As many dice as the sheet's Hunger are Hunger dice, rolled
in red; the result says success, critical (pairs of 10s: 4), messy critical (a 10 on a Hunger die in
a critical) or bestial failure (a failure with a 1 on a Hunger die), with the margin; Willpower
re-rolls up to three non-Hunger dice once and marks one superficial Willpower damage on the sheet.
`rouse="true"` makes a rollable a Rouse check (one die; under 6, Hunger +1 on the sheet).
`<charsheet-boxed>` follows its field when something else writes it (the dialog). Row templates of
`<charsheet-table>` get `{{$index}}` (so `disciplines.{{$index}}.level` binds the row's own value).

**Languages in a sheet.** Labels written twice, `<span class="l-en">…</span><span class="l-it">…</span>`,
with the sheet's CSS showing the one of `<html lang>` (Daggerheart, VtM 5).

**Blank sheets.** "New character → Blank sheet" starts from `<type>/blank.json` when the template has
one (VtM 5: attributes at 1, the 27 skills at 0, Hunger 1, empty damage), else from a name only.
`template.json` stays the guided creation's sample actor (Blades' is a ready Whisper).

**A Nocturne** (`templates/nocturne/character/`, generated by `scripts/nocturne/gen_character.py` from
`scripts/nocturne/data.py`): the official v1.2 sheet's layout in AOTM's own CSS (Share Tech Mono and Crimson Pro, OFL):
Guts, Savvy and Systems with four actions each as hexagon dots that roll (Forged in the Dark's pool), stress as slanted
boxes, trauma and the ten traumas, name, craft, clade, background and outlet to ring, items with load (the playbook's own
and the common ones, two joined boxes for 2 load), armour, the special abilities, Veteran, xp and its triggers, the shell
(type, look, harm, edges and flaws, auto-doc time, scale), notes. The playbook is one toggle of six (`system.playbooks.*`,
one group): what it brings (its abilities' names, items, xp trigger, the name bar) shows with `:has()`, so a blank sheet
picks it in place. The guided creation (`creation.json`, `playbooks.json`) writes the playbook, its starting dots plus
four, one of its abilities, clade, background, outlet, name. A ticked ability gets a note line: the ability's text is the
book's, not ours. Its slot table is curated (`scripts/slots-curated/nocturne.json`).

**Vaesen** (`templates/vaesen/`, written by `scripts/vaesen/gen_vaesen.py` except `character/sheet.css`, the icon and
the tile, from `scripts/vaesen/emblem.svg`; Free League's game, under no open licence: field names, numbers and terms only,
no text, art, logo or fonts of the book; EB Garamond and Cormorant Garamond, OFL): name, archetype, age group and age,
key attribute and skill; the four attributes (2–5) with their three skills each (0–5), each skill a roll button
`pool="attribute + skill"`; three physical and three mental Conditions and Broken for each; Resources (1–8, a Resources
test), experience; the Fear test (Logic or Empathy, + the characters present, up to 3); Advantage (+2 dice, once per
session, "used"); motivation and memento; trauma, dark secret and relationships **private** (`visibility="owner"`, below);
six talents, four weapons (damage, range, bonus), ten items with their bonus, four critical injuries (D66, injury, lethal,
time limit, effect), Insights, Afflictions, notes. **The roll** (`rules.roll.default`: `mode: "pool"`, `dialog: "before"`,
`push.onPush: "condition"`): a roll button opens the pool dialog *before* rolling: the dice are attribute + skill, a die
less for each marked Condition of the roll's track (`push.tracks`: Physique and Precision are physical, Logic and Empathy
mental; `penalty: true`), the player adds dice (Advantage, gear) or takes them, rolls on the 3D dice and may push once:
every die that isn't a 6 again, the 1s don't matter, and the push **marks the track's next Condition on the sheet** (Broken
when all three are; "Mark one physical Condition" when the one rolling can't change the sheet), said in the dialog and in
the log's line. At the live table a skill's slot (`pool:d6>=6`, `at` the attribute, `plus` the skill) opens the same
dialog with the same penalty and the same push (`live-player.component.ts`). Logic in `team/team-pool.ts` (`pushOf`,
`trackOf`, `conditionPenalty`, `nextCondition`, `pushCost`). **The Society** (`vaesen/society`, a team sheet: `teams.society`,
aotm `TEAM_KINDS`): headquarters and where, development points (a track at the table), creed, upgrades in the party's own
words (facilities, contacts, personnel: cost, what it needs first, notes), the **threats, the master's alone**
(`visibility="gm"`), notes; the roster is "Members" with a role. **The guided creation** (`src/app/vaesen`, the route
`create/vaesen/character`, the generic route: creation.json `wizard: "vaesen"` loads it in its own chunk; `character/creation.json` has the book's twelve steps in our words, the age groups' points
15/14/13 and 10/12/14, the limits: key attribute 5, others 4, key skill 3, others 2): the archetypes and talents come from
the compendium at run time (gm-central `GET /compendium/vaesen?class=Archetype|Talent&fields=true`, §7.46: the key attribute
and key skill of an archetype and each talent's archetype, for who owns the book; names only otherwise, and the player
picks the key attribute and skill, or types an archetype of their own when gm-central has none). The character keeps
names and numbers, and the entries' references (`system.creation.refs`), never their text. Specs: `src/app/vaesen/vaesen.spec.ts`.

**Private parts of a sheet** (`src/app/visibility.ts`, aotm `core/visibility.py`): rules.json `private` names, per kind of
sheet, what only the character's player and the game master see (`owner`) and what only the master sees (`gm`), with their
names (`labels`); the sheet marks the same parts with `visibility="owner"` or `"gm"` on the section or row around the widgets.
**The API keeps them**: a reader who may not see a part gets the sheet without it and the list of what was left out
(`_hidden`), so the other players at the live table, public and shared sheets, exports, print, the Roll20 and Foundry bridges
(which read as their user) never have it; a save keeps what the writer couldn't see; `_hidden` and `_shared` are never saved
(the API drops them; `visibility.ts` `withoutView` for a page that hands a sheet on). The sheet page says, in place of a part left out, who sees it, and on a part the reader sees
that it is private (`sheet-stage.component.ts` `markPrivate`). **House rule** (the party page, `party-detail/house-rules.component.ts`):
the master may share the players' private parts with everyone seated ("open secrets", `PUT /api/parties/{pid}/house-rules
{private_fields: "table"}`); a part shown by it says so; the master's own parts are never shared. No slot may point into a
private part (the Tabula log is the whole table's): `visibility.spec` in `vaesen.spec.ts` checks every system.

**Progeny** (progeny.odin-matthias.de, a fan-made VtM 5 creator, AGPL): the importer recognises its
saved JSON and keeps it as it is (the VtM 5 sheet uses Progeny's field names: `attributes`, `skills`,
`disciplines`, `ephemeral.hunger`...), naming the game (`src/app/import/progeny.ts`; nothing of
Progeny's code or data is used). Its Foundry export gets a message saying which file to pick. The
sheet's ⋮ menu has "Export for Progeny" (the same JSON back). Progeny is VtM 5's external builder.

**Mothership 1e** (`src/app/import/mothership.ts`, loaded only when a file looks like one:
`mothership-sniff.ts`): a **Mothership Companion** character (mothershipcompanion.com; AOTM is not affiliated with it
or with Tuesday Knight Games) saved as JSON, or a **Foundry VTT MoSh** character actor (system id `mosh`,
Futil/foundry-mothership, MIT; only the shape of its template.json is followed). No public description of a
Companion file exists and no real one was at hand: the reader takes the flat camelCase shape of AOTM's older
Mothership JSON (`characterClass`, `strength`…`body`, `stress`/`minStress`, `health`/`maxHealth`,
`wounds`/`maxWounds`, `credits`, `skills`, `equipment`, `weapons`, `armor`, `conditions`…), tolerates stats
nested under `stats`/`saves`, `{value}` numbers, ranked skills and `{character}`/`{characters: […]}` wrappers
(the module's comment documents the shape), and turns it into a MoSh character actor (`_stats.systemId: "mosh"`,
items of type skill, item, weapon, armor, condition), so both land on the paths `templates/mothership1e` slots
read (`system.other.stress.value`, `system.health.value`, `system.hits.value`, `system.credits.value`,
`system.xp.value`). Left out: the rulebook words the app fills in (a catalogue item's description and special
words, the class's trauma response), its bookkeeping, app-internal picture paths, ids and any owner; every
field it doesn't know is listed back on the import page, never imported. A MoSh actor is kept as it is; what
its system's template lacks is listed (kept, not shown). MoSh creatures and ships import as before. The tests'
files (`src/app/import/testing/*.sample.json`) are invented. The import page also takes pasted JSON.

**Roll20** characters come from the VTT Enhancement Suite's character export (justas-d/roll20-enhancement-suite,
CharacterIO; only its file formats are read, `src/app/import/roll20.ts`): schema versions 1 and 2 (and older
files without a version) keep the character at the top (`name`, `avatar`, `bio`, `attribs: [{name, current, max,
id}]`, `abilities`); version 3 wraps it (`{schema_version: 3, type: "character", character: {oldId, name, avatar,
bio, gmnotes, defaulttoken, tags, controlledby, inplayerjournals, attribs, abilities}}`). Every version lands the same
way: the Roll20 character object as it is (sheets read its `attribs` with `@name` paths) and the game picked on the
import page. A v3 handout, an abilities or components bundle, a version AOTM doesn't know (it names it) or a file cut
short each get their own message.

## The live table (master ↔ sheets)

A party talks over one of two channels, chosen per party by its master (`GET/PUT /api/parties/{pid}/table`):

- **Tabula** (the live table): a hash-chained party log on a Lilienstern server (`tabula.url`),
  [Tabula](https://github.com/openfantasymap/table-protocol)'s protocol. The master's view
  (`/parties/{pid}/master`) has an action bar (change a slot, ask a roll, give or take an item or
  coin, a condition, XP, a handout, sealed or public, a message), the players' requests to accept
  or refuse, a grid of the characters' slots, and the session's timeline with each message's state
  per player (sent, seen, applied, refused, disputed). The player's sheet applies the master's
  changes at once, saves the sheet (with a `_tabula` stamp of the last log entry it reflects) and
  shows a card for each, with a "That's wrong" reply; changes to slots the master controls become
  requests. Everything is kept: a reload or an offline player catches up from the log. Sign-in is
  AOTM's own (its Zitadel ID token; on test stacks an unsigned token, for a server started with
  `LIL_TABULA_DEV_UNSIGNED=1`).
- **MQTT** (legacy, `mqtt`): the old public broker; changes, rolls and messages only, nothing kept.

The master's app creates the Tabula party (the server makes its random id, so nobody can create it
first and become its master) and keeps each seat's one-time invite in AOTM, readable only by that
seat's player, whose sheet takes the seat with it.

**Slots.** Each system's `rules.json` has a slot table (`slots`, `tabula`; Tabula SPEC §13.3): the
named things of its sheets (stress, coin, hit points, xp, conditions, inventory, rollable skills
and saves) with their path in Foundry (`system.stress.value`), Roll20 (`@stress`) and AOTM sheets,
so one command works on any of them. Systems with a Tabula model (`bitd`, `snv`, `dnd5e`, `sta1e`,
`sta2e`, `mothership1e`) use the model's canonical names and rules (bounds, stress into trauma);
the others derive a model from their slots. `node scripts/gen-slots.mjs` generates the tables
(from the models, the old master columns and the sheets' widgets); tables checked by hand carry
`slotsChecked` and are kept. `sh scripts/vendor-tabula.sh` refreshes the vendored Tabula library
(`src/app/live/tabula/`) and models (`src/assets/tabula/models/`).

### Handouts: pictures, recordings, the Documents folder

The master's **Handouts** panel (`src/app/handouts/handouts-panel.component`, in the master view
next to the adventure) lists the current scene's handouts first, then the adventure's others
(gm-central `GET /parties/{pid}/handouts`: the players' view, with their files), then the table's
own files (AOTM's API, `core/handout_views.py`: uploaded here, or made with the handout maker).
Each is shown to everyone, given to some players (sealed for them on the master's device) or sealed
for every player; the panel says from the log when and to whom each was given, and previews it. A
recording's transcript goes only when the master ticks it. Sending an adventure file copies it into
the table's own files first; the log entry is an ordinary `handout.send` whose `media` holds
**references** only (`aotm-file:<party>/<id>`, `src/app/handouts/handouts.ts`), which each reader
turns into a short-lived signed address (`handout-files.service.ts`): AOTM's API answers only the
master and the players the file was given to. Players find everything they received in their
**Documents** folder on the sheet (newest first, new ones marked, sealed ones opened on their
device, printable). An adventure's own files are managed at `/adventures/:id/handouts` (the
workshop's "Handout files"): who edits the adventure uploads them, each with its source; for a
book's adventure only the publisher's own handout files.

**The handout maker** (https://handouts.ofthemultiverse.org, repository handout-maker, its
`docs/CONTRACT.md`, version 1): AOTM opens `<url>index.html?embed=1&origin=<AOTM's origin>&lang=…` in a
new window; the maker sends `handout-maker:ready`, AOTM answers `handout-maker:open {lang, config?}`
(`config`: a handout's settings, to edit it again); each `handout-maker:result` (`kind: 'image'`, or
missing, with `png`; `kind: 'audio'` with `audio` and `mime`; `title`, `text`, `config`) is taken only
from that window and the maker's origin, checked field by field, uploaded as a table file (the API
cleans it again; `config` kept for "Edit in the handout maker") and answered `handout-maker:received`
or `handout-maker:error {message}`; `handout-maker:cancel` closes it. AOTM's origins are in the
maker's `web/hosts.json`.

## The GM's workshop and the library (gm-central)

`src/app/workshop/`. The browser calls gm-central (`gmCentral.url`) directly, with the same Zitadel
ID token as our API (gm-central answers CORS for AOTM's origins; no cookies). Nothing of it is
kept in the browser; a marketplace key typed into the library goes in one request to gm-central.

- **Adventures** (`/adventures`, from the user menu and from the master view): the GM's own, the
  purchased and the open adventures (`GET /adventures`); New adventure: blank, a template, a copy
  of a catalogue adventure, an import (`POST /adventures`; ofm-adventure/1 JSON, gm-central graph
  JSON, an OpenIzakaya module folder or zip, read in `importer.ts`); rename, first language,
  delete (`PATCH`/`DELETE /adventures/{id}`), attach to a party (`PUT /parties/{id}/adventure`).
- **The workshop** (`/adventures/:id`): the adventure-graph viewer in edit mode, vendored by
  `sh scripts/vendor-adventure-graph.sh` into `src/assets/adventure-graph/` (Apache-2.0, its
  LICENSE and NOTICE) and hosted same-origin in an iframe. `bridge.ts` speaks its postMessage
  contract (`src/assets/adventure-graph/EDITOR.md`): `edit` → `POST /adventures/{id}/edits`, then
  `render/json` → `applied`, or `refused` with gm-central's reason and issues; `suggest` → the
  party's AI proposals → `proposal` (licence as gm-central gives it); accept and dismiss. Export
  (Foundry, Obsidian vault zip, JSON) is `render/{kind}`. `?party=` names the party; with
  `&view=players` the page shows that party's players' view (`render/json?audience=players`).
- **AI help**: the per-GM switch `GET/PUT /settings/ai` (off by default; local model option).
- **Library** (`/account/library`): accounts per platform with labels (`/settings/tokens`), sync,
  itch.io through OAuth (`/sync/itchio/oauth/start`), products with their accounts
  (`/me/entitlements`); after a sync AOTM's own copy follows (`POST /api/me/library/sync`).
  gm-central sends the browser back to `GMC_OAUTH_DONE_URL?itchio=connected|error`; set it to
  `https://agents.ofthemultiverse.org/account/library` (the site's root works too: it forwards).
- **Rulesets** (gm-central §7.15; `workshop/adv-rulesets.ts`, `adv-rulesets-strings.ts`,
  `ruleset.dialog.ts`): an adventure names the rulesets it is for. The Adventures page shows them,
  filters by them and asks for one in "New adventure" (prefilled from `?party=`, `?work=` or
  `?ruleset=`; "No ruleset (system-neutral)" is a choice); the workshop has the ruleset chips,
  "Change…" and the switch "More than one ruleset"; the Sources panel and the viewer's Source field
  offer the books of those rulesets with "Show books from every ruleset" (`books.scope`,
  `books-scope`); "Look up" and AI help say which rulesets they read; attaching to a table of
  another ruleset says so first ("Attach anyway"); a party's adventures come as its ruleset's
  first, the others collapsed. Nothing is refused because of a ruleset.
- **Lookups name the book** (gm-central §7.17; `workshop/passages.ts`): a passage of "Look up" or of a node's source
  lookup is cited as "<Book title> · p. 42 · <section › path>" from the passage's `title`, `page` and `section`, with
  the edition mark for a compatible ruleset's book and, for an open dataset, its licence and attribution; an untitled
  open list is "Open content". The pack id (a technical field) is never shown, nor put in the page.
- Strings are in `workshop/strings.ts` (EN, IT), added to the dictionaries when the chunk loads.

## Rulesets that don't exist yet, and the essential sheet

gm-central §7.14. Editors: Editorial → Rulesets has **New ruleset** (`compendium/new-ruleset-form.component.ts`; the id
`gmc:<slug>` is minted from the title and kept), the GMs' proposals (`ruleset-proposals.component.ts`) and "Games without
a ruleset yet" (missing-ruleset suggestions, accepted in bulk); the library's **Assign…** has "None of these: create a
ruleset from this book". GMs: **Suggest a ruleset** on each book (`suggest-ruleset.dialog.ts`), their suggestions and
outcomes in the library, decided ones as notices on the agent page. The work page edits three relations (Requires /
Adds to / Includes); the library nests a quickstart under the core book that includes it; compendium entries say
"Also in: …".

**The essential sheet** (`src/assets/templates/essential/`, `generic: true`, so `gen-systems.mjs` and gm-central's
`aotm_systems.py` skip it; logic in `src/app/essential.ts`, the `<charsheet-essential>` element in `src/app/essential/`):
the sheet of any ruleset without its own (a gm-central ruleset, or an AOTM system with no sheet) for AOTM's own
characters; Foundry and Roll20 imports of a sheetless system keep their readable list. Name, portrait, concept, free
tracks (current/max, optionally master-controlled), free stats, spells and powers / items / features and talents with
"Add from the compendium", conditions, notes. At a live table its tracks, stats and conditions are **generic slots**
(`tracks.<key>`, `values.<key>`, `roll.<key>`, `conditions.<key>`, keyed by the label's slug: the same label on two
sheets is one column of the master's grid), built from the seated sheets (`LiveService.book(game, sheets)`); the items
list is the `inventory` slot. Party creation offers every gm-central ruleset ("This ruleset has no dedicated sheet yet:
characters use the essential sheet"). Tabula's party ruleset is AOTM's slug made a slug (`tabulaRuleset`:
`gmc:savage-worlds` → `gmc-savage-worlds`, `cyberpunk_red` → `cyberpunk-red`). Specs: `src/app/essential.spec.ts`.

## Base rulesets and the merged compendium

gm-central §7.18. A **base** is a ruleset marked `kind: base`: an engine or a family (2d20, Forged in the Dark, Year Zero
Engine, d20 System, BRP, PbtA), with or without open rules of its own; a game **extends** one (one parent, chains allowed).
Editors (Editorial → Rulesets, `compendium/editorial-rulesets.component.ts`): the list grouped by family, "This is a base",
"Extends" (bases first, then games; gm-central refuses loops), what the compendium also shows from the base, the games
of a base, and the **starting sheet** (the essential sheet's tracks, stats, conditions and roll, one per line: `Stress: 9`,
`Momentum: 6 (gm)`; a game with none inherits its base's). **New ruleset** starts from a family ("Start from a family",
`new-ruleset-form.component.ts`); GMs may name the family in "Suggest a ruleset". New characters of a ruleset without a
sheet start from its starting sheet (`essential.ts` `blankEssential(name, game, preset)`, the add dialog says so). The
library's ruleset filter, the Adventures pickers (also `?ruleset=family:<base>`) and party creation show rulesets by family.
**The compendium is one merged view** (`compendium/entry-view.component.ts`, `compendium-page.component.ts`): the same thing
from several sources (a core book, its SRD, a base's rules, a compatible edition) is one entry; the list says "Also from:
Base rules: 2d20 System"; the entry page lists every source with its provenance chip ("Core book", "Open rules (SRD)",
"Base rules: 2d20 System" / "Regola base 2d20 System"), book, page and section, then what each says; a source the reader
may not read is locked, with where to get it. Editors get "Not the same thing: make it a separate entry" per source and
"the same thing under another name" (search, join). Both features follow gm-central's switches (`GMC_RULESET_BASES`,
`GMC_COMPENDIUM_MERGE`): with them off the answers carry no family or `sources` and the pages look as before. Specs:
`src/app/compendium/bases.spec.ts`.

## Official SRD references

gm-central §7.19. A ruleset (or its base) may name its publisher's **official SRD** with its licence: the compendium
page shows "Official SRD: System Reference Document 5.2 (CC BY 4.0) · its rules are already in this compendium" when an
open dataset built from it is part of that compendium, and the bare link otherwise; a game without its own shows its
base's ("shared by the 2d20 System family"); "Official open licence: …" where the publisher releases the rules openly but
publishes no SRD (Ars Magica). Only http(s) links are links. Editors set it in Editorial → Rulesets → "Official SRD"
(kind, titles EN/IT, link, licence and its link, notes, the open dataset built from it; checked before saving; "Remove
the reference"). Follows gm-central's `GMC_RULESET_SRD`: off, nothing shows. `compendium/srd.ts`,
`srd-reference.component.ts`, `srd-strings.ts`; specs: `src/app/compendium/srd.spec.ts`.

## NPC and ready-made character sheets

Prep lives in the adventure; play does not. An `npc` or `pregen` node of the graph may carry a sheet
(`sheet: {template, ruleset?, visibility, public, data}`, ofm-adventure/1 revision 1.3): the raw AOTM character JSON of the
adventure's template (`AdventureRecord.sheet.aotm`: a system's slug, or `essential`). At a table the master works on
**copies** held for the party; the adventure's own sheet is never written by play.

- **In the workshop.** The viewer's "Give them a sheet" / "Open the sheet" (`sheet-open`) opens the sheet as a page of
  its own, `/adventures/:id/sheets/:node` (`npcs/prep-sheet.component.ts`), never in the iframe; Back returns to the
  workshop with `?node=`, which selects that node again. The page offers two starts (a blank sheet; "Start from a
  compendium entry": a monster or a character of the template's ruleset gives its name, its kind and its summary, and its
  reference is kept as `data.compendium`, never its text), then shows the same sheet the archive shows
  (`char-view/sheet-stage.component.ts`, shared with the character's page), saved to gm-central a few seconds after the
  last change (`PUT /adventures/{id}/nodes/{node}/sheet`, the whole sheet; every save is one checked edit of the
  adventure, so they are held back 2.5 s, and leaving the page or hiding the tab sends what is waiting first:
  the route's `canDeactivate`; `CharacterService.store` is where a sheet that is not an archive character is saved).
  A refused or failed save is said in words with "Try again"; the sheet stays on the page. Around
  the sheet: "Add from the compendium", "Who can see this sheet" (the GM, or the players too; an NPC starts as the GM's, a
  ready-made character as the players'), on an NPC "On a card you show the players" (the `public` list: the portrait,
  each track, each stat) and "Remove the sheet". The workshop sends the viewer each sheet's summary (`sheets`) after `load` and
  after every change.
- **The summary** (`src/app/sheet-summary.ts`, pure): the name, the portrait, a few tracks and stats and the conditions
  of a raw sheet, each under its live-table slot id (`tracks.hp`, `values.ac`, `conditions.prone`; `portrait`). The
  essential sheet gives them directly, a dedicated sheet through its slot table (`SlotBook`). The viewer's summaries, the
  roster's rows, the join page's preview and the card are all made from it; `cardFor` holds only the public fields of a
  GM-only sheet (the name alone when none is marked), the whole summary of a sheet the players may see, and the
  portrait only as an http(s) address.
- **At the table** (`npcs/npc-roster.component.ts`, on the master's live view): the attached adventure's NPCs that have a
  sheet (`GET /adventures/{id}/sheets`, "In the current scene" from the graph's active scene), each with **Bring in**:
  the node's sheet is read from gm-central and copied into an instance (`POST /api/parties/{pid}/npcs`; the API numbers
  several of one node, "Goblin 1", "Goblin 2"). The roster (`GET /api/parties/{pid}/npcs`) shows each instance's tracks
  with − / + and a number, and its conditions, saved on the instance (`PUT /api/characters/{cid}`); "Open the sheet" is
  the ordinary sheet page, editable by the master; "Show the players a card" previews the card and sends it as a public
  handout (`handout.send`, to the table); Remove. Only the master's pages ask for the roster: nothing of an NPC is in what
  a player's page loads. The roster works on the old channel too; only the card needs the live table.
- **Ready-made characters** (`npcs/pregen-offer.component.ts` on the party hub; the join page): the master offers the
  adventure's `pregen` nodes that have a sheet the players may see (`POST`/`DELETE /api/parties/{pid}/pregens…`); the
  join page lists `party.adventure_pregens` under "Choose a ready-made character" with a short summary, and "Play {name}"
  claims one (`…/claim`): the player gets a copy of their own and joins with it.
- `data.game` is the template's slug for a dedicated sheet; for the essential sheet the sheet's ruleset, else the party's
  game when the party plays on the essential sheet, else `essential` (`gameFor`). Strings: `npcs/npc-strings.ts` (EN, IT).
  Specs: `src/app/sheet-summary.spec.ts`, and the bridge's and the client's part in `workshop.spec.ts`.

## Team sheets (the party's starship, ship, crew)

A sheet that belongs to a **party**, not to one player: a starship (Star Trek Adventures 1e and 2e), a Coriolis ship,
a Forged in the Dark crew (Blades in the Dark, Nocturne), a Scum and Villainy ship, later a settlement. AOTM keeps it as a character held for the party (`team`, aotm `core/team_views.py`);
its kind is the sheet's `type` and its template `<system>/<kind>/sheet.html`. A system names its kinds in rules.json
`teams` (`label`, `add`, `newName`, `icon`, the kind's own `roll`, its `slots`; optionally `stations`, the posts the
crew roster offers, and `roster`, the roster's own words); `gen-systems.mjs` lists them as
`teams` (and `teamInfo`) in systems.json and leaves them out of `sheets` (not a character type: "New character" has a "New starship" button of its own, below). Logic in `src/app/team/team.ts`
(pure), strings in `team/team-strings.ts` (EN, IT, loaded with the pages that use them).

- **Party page** (`team/team-section.component.ts`): "The party's sheets": everyone seated sees and opens them; the
  master adds one ("Add the party's ship", starting from `<kind>/blank.json` like a blank character), switches
  **Players can edit** per sheet, renames it, removes it (delete, or keep it as one of the master's own characters).
  Each row says who edits it and who changed it last. Leaving the party doesn't touch them.
- **The sheet page** (`/parties/:party/:sheet`, `team/team-frame.component.ts`): what it is and who edits it; the
  **crew roster** (the seated characters, each with a station or role kept on the sheet,
  `system.roster.<character>.station`); the **changes** (who changed what, from the API's trail). Editors save path by
  path (`PATCH /api/parties/{pid}/team/{cid}`, `PatchQueue` behind `CharacterService.store`), so two editors never undo
  each other; the page looks for others' changes every 12 s and shows them at once unless something is being typed.
- **Rolls**: `GamerulesService.sheetType` makes a team sheet roll with its kind's rule (`teams.<kind>.roll`). The
  starship's is the 2d20 pick of a **System + Department**, one die by default (`pick.minDice`/`dice`: 1, up to 5), the
  same dialog, crits and complications as the characters' (`critOn: "focus-skill"`: "Criticals up to the Department",
  ticked by the player when it applies). The Coriolis ship's (`mode: "pool"`, a 6 is a success) and the crew's
  (`mode: "highest"`, Forged in the Dark: 6 success, 4–5 partial, two 6s critical, 0 dice roll two and keep the lowest)
  are the sheet's roll buttons with a `pool` expression (`system.positions.pilot.dice + system.positions.pilot.mod`,
  `system.tier`), the same rules the characters' one-click rolls use.
- **Year Zero's push** (`team/team-pool.ts` `pushOf`, `pushFaces`, `pushCost`; the dialog `team-pool.dialog.ts`): a pool
  rule where a 6 succeeds and that has `push` (rules.json `rules.roll.default.push`, `teams.<kind>.roll.push`:
  `{label, onPush}`, `onPush` `darkness` | `stress` | `none`; `true` the generic push) may be pushed once after the
  roll: every die that isn't a 6 is rolled again, both rolls shown, the 1s counted, the game's cost said (Coriolis:
  "Pray to the Icons", "+1 Darkness point for the GM"; generic: each 1 costs stress or damage, as the game says).
  Where: the pool dialog at the live table (a ship's roll asked by the master), a Year Zero roll button on a sheet
  (`charsheet-rollable`: the 3D dice, then the result in the dialog instead of the snackbar, the push on the 3D dice
  too), and the essential sheet (below). At the live table the pushed roll is a second `roll.result` for the same
  request, the push in its `text` ("Pray to the Icons: 2, 5, 1 → 6, 5, 1 (one 1) · +1 Darkness point for the GM");
  Tabula's state keeps the latest, the player's card shows it. Forged in the Dark (`highest`) is never pushed. The
  Coriolis ship keeps **the GM's Darkness points** (`system.darkness`, a counter on the master's panel). By default
  the master moves it by hand (a push tells the table). The master's panel has a switch per ship, off by default:
  **Each pushed roll adds a Darkness point by itself** (`system.darkness_auto`; logic in `team/darkness.ts`). On, the
  master's view counts the pushes in the party's log (a second `roll.result` of the same seat for the same request),
  from the entry it was switched on at (`system.darkness_seq`, so a page opened again never counts twice and pushes
  made before don't count), adds them to the first ship that has it on (the GM has one pool) and says so in the log
  ("+1 Darkness point, added automatically (a pushed roll): Kite has 3"); a push made while the master's view is
  closed is counted when it opens. A push on the ship sheet's own buttons (not in the log) adds it on the sheet when
  the one rolling may edit it. Without a Coriolis ship sheet there is no counter: nothing is added, the push's line
  still tells the master.
- **The essential sheet's Year Zero dice**: the roll `pool:d6>=6` ("as many d6 as the stat, each 6 a success";
  `pool:d6` stays Forged in the Dark's highest die). The sheet gets a **Roll a stat** button (pick a number stat, add
  dice for a skill or gear, roll, push); at the live table a stat's slot (`dice: "pool:d6>=6"`, `live/slots.ts`
  `YZE_DICE`) opens the same dialog. The push's words are the game's when AOTM has its rules (a Coriolis character:
  `coriolis2e/rules.json`; at the table `essentialRules` carries `rules.roll.default.push`), else the generic push
  (an editor's game such as `gmc:symbaroum`). gm-central's `gmc:yze` preset rolls `pool:d6>=6` (ECOSYSTEM §7.27);
  characters made before keep the roll they have until the player switches it.
- **At the live table** (`team/team-panel.component.ts` on the master view): each team sheet's tracks (shields, power on
  1e, crew support, each system's breaches, reserve power) with − / +, saved on the sheet; **Ask … for a roll with
  Lantern** sends `roll.request` with the check slot `team.<sheet id>` (Tabula's check is a slot and a label only) to the
  players picked in the action bar; the player's card opens the 2d20 dialog with the ship's ratings
  (`team/team-roll.ts`), or, for a pool kind, the dice-pool dialog (`team/team-pool.dialog.ts`, logic in
  `team-pool.ts`): pick one of the kind's `roll.choose` (a post's dice + the ship's bonus; the crew's tier, wanted
  level or a cohort's quality), the post the player's character holds in the roster picked first, add or take dice,
  roll and send. The result goes to the log as any requested roll. The tracks are not in the Tabula log.
- **The STA starship sheet** (`sta1e/starship`, `sta2e/starship`): field names and numbers only, no rulebook text:
  registry, class, service entry, mission profile, refits, scale, traits, the six Systems (each a roll button, a
  rating and a breach track), the six Departments, resistance, small craft, reserve power, shields, power (1e), crew
  support, six weapons and eight talents in the party's own words (a Foundry import's items shown read-only), cargo,
  notes. EN/IT labels, tuned dark palette, no art or logo. Specs: `src/app/team/team.spec.ts`.
- **The Coriolis ship** (`coriolis2e/ship`; Coriolis: The Third Horizon, AOTM's only Coriolis): class, armour,
  signature, maneuverability, hull and energy points (boxes that follow their maximum), five crew posts (Captain,
  Engineer, Pilot, Sensor Operator, Gunner: each a roll button, its dice, the ship's bonus and the energy it has this
  turn, notes; the roster's post is a choice of these), eight modules (name, energy cost, notes), four weapons
  (name, damage, crit, range, notes), birr, debts, features, problems, cargo, notes. The characters keep the essential
  sheet (`usesEssential` never gives it to a team sheet). Tracks at the table: hull, energy, birr.
- **The crew** (`bitd/crew`): crew type, reputation, lair, tier (a fortune roll), hold (strong or
  weak), wanted level (an entanglement roll), rep, heat, coin (room for 4 until another number is typed), fifteen
  named claims to tick, six crew abilities (name, notes), upgrades (its upgrade names to tick, and four of the
  party's own), six contacts with the favourite, four cohorts (name, type, quality with its roll, edges, flaws),
  notes; it ends with the SRD credit. Tracks at the table: tier, rep, heat, wanted, coin. Scum and Villainy has its
  own (a ship, below), and so has A Nocturne:
- **A Nocturne's crew and craft** (`nocturne/crew`, after the official v1.2 craft sheet's layout): the craft type
  picked from four (Cannibal Craft, Dark Orb, Planet-Splitter, God-Machine: toggles in one group, and what the type
  brings shows with `:has()`), name, look, background, AI (two), profit (14), stress (16, rolled: the Witch's The
  Churn rolls it), trauma (4 and Hardened's fifth) with the ten traumas, harm, the type's modules as hexagons around
  its core, xp (8) with its triggers, the type's special abilities (names, a note under each ticked one), Veteran, the
  core's name and a note, upgrades (the type's harness and elites, Hardened, the common ones, training, mastery, the
  type's starting ones said), three cohorts (gang or expert, weak, impaired, broken, armour, type, notes), notes.
  Tracks at the table: profit, stress, trauma, xp.
- **The Scum and Villainy ship** (`snv/ship`): ship name, crew type (the ship), reputation, the four ship systems
  (Engines, Hull, Comms, Weapons: a rating in dots that is the roll's dice, damage boxes, notes), tier (a fortune
  roll), hold, wanted level (an entanglement roll), rep, heat, gambits (current, and a maximum typed in: 4 boxes until
  then), coin (room for 4 until another number), six crew abilities (name, notes), twelve upgrades named by the party
  (none of the book's list), six contacts with the favourite, four cohorts (name, type, quality with its roll, edges,
  flaws), cargo, notes. Rolls: Forged in the Dark's highest die, the same rule as the characters'. The crew roster is
  "Crew", each with a role (the playbooks' names, or the party's own word). Tracks at the table: tier, rep, heat,
  wanted, gambits, coin. Field names and numbers only: no text of the book, so no credit (Scum and Villainy is Evil
  Hat's, under no open licence that we know of; the Blades SRD credit is for reused SRD text, and this sheet reuses none).
- **Prepared ships and crews** (`team/prep.ts`, pure; words in `team/prep-strings.ts`; the sheet page's
  `team/team-prep.component.ts`): anyone may make a ship or a crew of their own before there is a party for it, from
  **New → New ship or crew** (`/sheets/new?teams=1`: only the games with a team kind) or the "New starship" button
  on its game's card of "New character" (the kind's `blank.json`, named with its `newName`). It is one of their
  characters (`type` the kind, no party): in the archive with the kind's icon and name (systems.json `teamInfo`:
  `label`, `create` "New starship", `icon`, `newName`, copied from rules.json by `gen-systems.mjs`), opened on the
  kind's template, edited and rolled like the others, never a seat (the join page leaves it out; the API answers 400)
  nor a pregen. Its page says it is not with a party yet and offers **Give it to a party…** (also in the ⋮ menus;
  `?give=1` opens it at once): the parties of its game I run (it goes in at once: `POST /parties/{pid}/team/adopt`,
  data kept, the trail starting with "… brought it to the party") or play in (an **offer**: `POST
  /parties/{pid}/team/offers`; the master accepts or declines it on the party page; the player may withdraw
  it), or, with none, **Create a party with it** (`/parties/new?game=&bring=`). Removing a sheet a player brought
  also offers **Give it back to …** (`DELETE …/team/{cid}?back=true`). The Foundry importer recognises an actor of a
  team kind of its game (Foundry STA's `starship`) and says so ("Starship: open it and give it to a party").
- **The party page** shows the master, while the party has no sheet and its game has a kind, a card near the top
  ("This game has a sheet for the whole party", the kind's `about`, **Add the party's ship** and **Use USS
  Kestrel from your archive**); a seated player sees **Offer Dart to the party** for their prepared ones, or how
  to prepare one. **New party** offers, for a game with a kind, the kind's **Add the party's crew** with its name, and
  **Use … from your archive** for each prepared one (made right after the party; a failure is said, the party stays).
- **Deck plans: the shipyard** (`src/shipyard/`, served at **`/shipyard/`**: a static page of its own, plain ES modules,
  copied by `angular.json`'s assets and never in the app's bundle; a page anyone may open to try it and download the plan).
  It is **vendored from Starships** (github.com/agents-of-the-multiverse/starships, MIT code, CC0 kits and format; also
  live at https://starships.ofthemultiverse.org/): `sh scripts/vendor-starships.sh [<commit>]` copies its `web/` at the
  pinned commit with AOTM's own `src/shipyard/hosts.json` (the origins besides this one that may embed it). Don't edit
  `src/shipyard/`: change Starships and vendor again.
  A ship sheet (Coriolis ship, S&V ship, STA 1e/2e starship; a party's or one prepared for a party) has a **Deck plan**
  section above the sheet (`team/ship-plan.component.ts`, logic in `team/ship-plan.ts`, words in `team/plan-strings.ts`):
  **Draw the ship** / **Edit the plan** for who may edit the sheet (also in the ⋮ menu), **Open the plan** (read-only)
  for the others. It opens the shipyard in a dialog (`team/shipyard.dialog.ts`, its own chunk; an iframe on the same
  origin): six original hull kits (wedge freighter, needle courier, long cruiser, brick hauler, lifting body, station
  ring; CC0 outlines of our own, `src/shipyard/kits.js`) with their sliders, decks (add above/below, rename, reorder,
  remove), the sheet's parts through adapters (`adapters.js`: Coriolis 8 modules, 4 weapons, 5 posts; S&V 4 systems and
  the named upgrades; STA 6 systems, 6 departments, the weapons, each small craft), rooms of one's own, doors, hatches,
  airlocks, windows and cargo gates on the squares' edges, undo/redo, touch, arrow keys (Shift: size), EN/IT, dark.
  A part never leaves the hull nor covers another (`geometry.js`); a smaller hull takes off what no longer fits
  (Undo brings it back). **The sheet is the truth**: a linked part takes its label from its field each time the plan
  is drawn (a module renamed on the sheet is renamed on the plan; one emptied is marked, for the player to remove).
  Saving uploads a 4:3 PNG (the portrait) and the whole plan as SVG (`PUT /api/characters/{cid}/render`, aotm
  `core/render_views.py`), writes `system.drawing` (ship-drawing/1, `src/shipyard/ship-drawing-1.schema.json`)
  through the team sheet's PATCH or the ordinary save, and points `img` at the PNG unless the sheet has a picture of
  the player's own (asked once: "Keep my picture" / "Use the plan", kept as the drawing's `sheet.portrait`). The inline
  plan is drawn from the stored drawing by the shipyard's own `/shipyard/plan.js`, loaded at run time.
  The **postMessage contract** (version 1; the comment at the top of `src/shipyard/app.js`): the editor says
  `{type:'ship-drawing:ready'}`; the host answers `{type:'ship-drawing:open', version:1, drawing?, sheet:{kind, name,
  data}, lang, theme, readOnly}` (`data` the fields snapshot: the sheet's name, `system`, imported weapons; or
  `sheet.items`, a host's own `[{field|place, kind, label}]`); the editor sends `{type:'ship-drawing:save', version:1,
  drawing, svg, png}` (png a data URL) and `ship-drawing:dirty` / `ship-drawing:cancel`; the host answers
  `ship-drawing:saved` or `{type:'ship-drawing:error', message}`. Only the parent window, only from this origin and
  those in `src/shipyard/hosts.json`. Format: Starships' `docs/FORMAT.md`. Specs: `scripts/shipyard.test.mjs` (kits, inside the hull, overlap, prune, openings, the
  schema with ajv, hostile drawings, adapters, relabelling), `src/app/team/ship-plan.spec.ts`.
- **Vaesen's Society** (`vaesen/society`): see Vaesen above; its threats are the master's alone (`visibility="gm"`).
- **More kinds** need a `teams.<kind>` block and a template: a Fallout settlement, a Mothership ship. The API
  knows AOTM's kinds too (aotm `core/team_views.py` `TEAM_KINDS`, or a ruleset's `rules.teams`): add the new one there.

## D&D Beyond characters (Beyond20)

A fifth-edition character kept on D&D Beyond can be played at an AOTM table through
[Beyond20](https://github.com/kakaroto/Beyond20), the player's own browser extension (desktop Chrome, Edge or
Firefox). AOTM never calls D&D Beyond, reads no cookies and scrapes nothing: it only takes the DOM events
Beyond20 sends to a page of a site the player added to its **custom domains** (Beyond20's docs/api.md, "The DOM
API"; nothing of its GPL code is used). Code: `src/app/ddb/` (`beyond20.ts` pure logic and its spec, `hub.ts`,
`ddb-panel.component.ts`, `ddb-page.component.ts`, `testing/fake-beyond20.ts` for tests only).

- **Events used** (Beyond20 `src/common/utils.js` forwardMessageToDOM, generic-site content script):
  `Beyond20_Loaded` (Beyond20 runs here: "Beyond20 connected"; its settings, which may hold Discord secrets, are
  dropped), `Beyond20_UpdateHP(request, name, hp, max, temp)`, `Beyond20_UpdateConditions(request, name,
  conditions, exhaustion)` and `Beyond20_RenderedRoll(request)` (a `rendered-roll`: Beyond20's roll, either D&D
  Beyond's digital dice or rolled by Beyond20 in this page, `rendered: "fallback"`). Each carries the whole
  character (`character.js` getDict). Not used: `UpdateCombat`, `NewSettings`. `Beyond20_SendMessage` is used the
  other way, for AOTM's own rolls (below).
  `src/main.ts` listens from the start (a few bytes) and keeps early events in `window.__b20` until the lazy part
  loads.
- **Linked character**: an AOTM `dnd5e` character with a `ddb` block (`source: "ddb"`, D&D Beyond's character
  `id` and `url`, `sync`, `syncedAt`, and the snapshot: name, level, classes, species, AC, HP current/max/temp,
  speed, proficiency, abilities, conditions, exhaustion, spell save DC/attack/modifier per class, edition, the
  portrait's https address as a link). Numbers and names only: never feature, spell, item or action texts, nor
  feature names. The numbers are also written where the dnd5e sheet and the live table read them
  (`system.attributes.hp`, `ac.value`, `movement.walk`, `prof`, `exhaustion`, `system.abilities.*.value`,
  `system.conditions.*`, class items with `system.levels`; coins start at 0 so the Tabula dnd5e format knows the
  sheet). Everything else (coins, notes, equipment typed in AOTM) stays AOTM's. While syncing, those fields are
  read-only on the sheet (`CharacterService.locked`). No API change: it is the character's JSON; before every save
  the `ddb` block is checked against its shape (`src/app/ddb/link-shape.ts`: known keys, numbers and short names only).
- **Linking**: `/ddb` ("Use D&D Beyond with AOTM": status chip, setup steps, "Heard from D&D Beyond" with "Link
  this D&D Beyond character", linking by pasting the D&D Beyond address, the player's linked characters). Also
  from New character → D&D 5e → "From D&D Beyond", and the ⋮ menu of an unlinked dnd5e sheet. AOTM matches
  by the D&D Beyond id (the number in the address), not by name.
- **Syncing** happens on the player's own sheet page (and on `/ddb` while it is open): each event about the
  character writes its numbers (saved) and, at a live table, tells the room (`aotm-sheet`, not the log) so the
  master's view reads the sheet again: HP and conditions update in the master's grid live. "Stop syncing" on the
  sheet stops it (fields editable again, rolls not sent).
- **Rolls**: at a live table, each roll made on D&D Beyond is a `roll.result` of the character's seat (declared
  dice: the d20s of the check or attack, both for advantage, read highest/lowest; a modifier; the total; outcome
  `critical`/`fumble`/`rolled`; damage by type and Beyond20's totals, a target's save DC, in `text`). Beyond20's
  whisper goes `to: ['master', 'seat:<s>']` (other players get a redacted stub); otherwise `['table']`. A roll
  that matches an open request of the master for this seat (same slot: Stealth for `roll.stealth`, a save for
  `roll.save-dex`) answers it, judged against its DC. The entry id is derived from the roll, so two AOTM tabs of
  the same sheet make one entry. Cards (spells, items, features) are never sent.
- **Switch**: env.json `beyond20: "off"` (container `AOTM_BEYOND20=off`) turns it all off; default on.
- **Setup** (the page says it): install Beyond20; its Options → Advanced Options → "List of custom domains to load
  Beyond20" gets `https://agents.ofthemultiverse.org/*` (this site's origin), then Apply and allow the permission;
  reload; open the character on D&D Beyond in another tab of the same browser (reload it); link it; at the table
  open it from the party's page. Beyond20's "Select the VTT tab or Game to send rolls to" must not be "D&D Beyond
  Dice Roller & Discord".
- **AOTM rolls to Roll20 or Foundry** (AOTM as a Beyond20 *character sheet site*; `src/app/ddb/vtt.ts`, pure, its
  spec `vtt.spec.ts`; `vtt-bar.component.ts`): any game's sheet, once Beyond20 runs in the page, shows "Send my rolls
  to my VTT (via Beyond20)", off until the player turns it on, per character, in this browser (`localStorage`
  `aotm:b20-send:<cid>`; also on `/ddb#vtt`, "Use AOTM rolls in Roll20 or Foundry via Beyond20", for every character
  of the player). When on, every roll made on the sheet (`DiceTowerService.rolled`: d20 with advantage, 2d20, V5
  with Hunger dice, pools and Year Zero with the push, Forged in the Dark, d100 with bonus dice, damage, essential
  sheet rolls) and every roll the live table asked of it (`DiceTowerService.tableRolled`: requested rolls, team ship
  rolls) is dispatched as `Beyond20_SendMessage` with a `rendered-roll` (docs/api.md "rendered-roll"; the generic-site
  content script passes it on): `title`, `character` (the name), AOTM's dice as Beyond20 Rolls in `attack_rolls`
  (`dice.js` toJSON shape: `formula`, `parts` with `rolls`, `total`, `critical-success`/`-failure`, `discarded` for the
  other die of an advantage roll), `damage_rolls` for a damage roll, the outcome in words in `roll_info`, AOTM's own
  escaped `html` card, `whisper: 0` (AOTM rolls are never whispers), `request` a `custom` roll whose character is
  `{source: "AOTM", type: "Character", id: "aotm-<cid>", url, settings: {}}` and which carries `aotm: {sheet, id}`.
  Roll20 (`roll20/content-script.js` handleRenderedRoll) posts a default-template table titled with the character's
  name, the roll's inline results and the `roll_info` rows (with the OGL 5e sheet, its simple/atkdmg templates);
  Foundry (`fvtt/page-script.js` postHTML) posts the `html` as a chat message speaking as the actor of that name, with
  the dice as Foundry rolls. A total without its dice is sent as that total; only a bare notation (no dice, no
  total) falls back to `roll` type `custom` (`name`, `roll`), which the VTT rolls itself. Titles and words are made
  safe for Roll20's chat (`{{`, `[[`, `@{`, `%{`, `?{` broken; no `=` in a row's name). Beyond20 returns nothing to a sending page, but hands the message back
  to every custom-domain tab, this one too: that copy (known by `request.aotm`) confirms "Handed to Beyond20" (only that:
  Beyond20 hands it back even with no VTT tab open); none within 3 s (Beyond20's VTT choice "D&D Beyond Dice Roller
  & Discord", or Beyond20 gone), the sheet says what to check. `hub.ts` keeps such copies out of its D&D Beyond events, so they never
  reach a live table (which already has the roll).
- **Limits**: desktop only; the AOTM tab must be open (Beyond20 talks to open tabs); no spell slots, inventory or
  feature texts; a change the master makes to synced numbers shows until the next change on D&D Beyond (the master's
  action bar says so for a linked character, without blocking it); the dnd5e
  template shows one class (a multiclass character's classes are on the D&D Beyond panel).

## Licences and credits

Each template folder that carries a game's open-licence text says so in its `LICENSE.md` (coc7, daggerheart,
fallout, pf1e, pf2e, bitd). **Blades in the Dark** (`templates/bitd/`): `character/template.json` and
`creation.json` carry text from its SRD and the crew sheet its upgrade names, under CC BY 3.0. The credit its
licence page (bladesinthedark.com/licensing) asks for, shown under the character sheet, the creation wizard
(`creation.json` `credit`, rendered by `char-creation`) and the crew sheet:

> This work is based on Blades in the Dark (found at http://www.bladesinthedark.com/), product of One Seven Design,
> developed and authored by John Harper, and licensed for our use under the Creative Commons Attribution 3.0
> Unported license (http://creativecommons.org/licenses/by/3.0/). Blades in the Dark™ is a trademark of One Seven
> Design.

Scum and Villainy's sheets carry field names only (no SRD text), so no credit is shown there. **A Nocturne**
(`templates/nocturne/`, a game by Calum Grace sold on itch.io with no open licence): AOTM's own layout after the
official sheets' structure, its game terms and the names of its abilities, cores and modules only (no rules text, art,
maps or fonts of the book; `nocturne/LICENSE.md`), with the Blades SRD credit for the xp triggers' common sentences. The
old sample sheets in `src/assets/character/` are left as they are for now.

**5e (SRD 5.2)** (`templates/dnd5e/`): the guided creation's data (`character/data/`, generated by
`scripts/gen-dnd5e-creation.mjs` from the open dataset openfantasymap/srd52-ontorag) and the sheet's game terms come
from the System Reference Document 5.2 under CC BY 4.0, SRD content only. The attribution the SRD's legal page asks
for is shown under the creation wizard and the character sheet and quoted in its `LICENSE.md`; no other attribution
to Wizards of the Coast, and no logo. The sheet (`character/sheet.html`) and the wizard (`character/creation.json`)
are written by `scripts/dnd5e/gen-sheet.py` and `gen-creation.py`: edit those and run them (see `scripts/dnd5e/README.md`).

**PF1e (PRD Core Rulebook, OGL 1.0a)** (`templates/pf1e/`): the guided creation and the level-up are pages of their
own (`src/app/pf1e`: `create/pf1e/character`, `sheets/:id/level-up/pf1e`), their arithmetic in `pf1e-rules.ts`
(a first level is the same level-up from nothing), their data (`character/data/`) generated by
`scripts/gen-pf1e-creation.mjs` from the open dataset openfantasymap/pf1e-prd-ontorag (`--check` in
`scripts/test-logic.sh` when the dataset is on the machine). The OGL's Section 15 notice is shown under both pages
and in `LICENSE.md` with the licence's full text. No Product Identity: no deity (free text), no setting, the
prestige class kept as the Chronicler; the pages say "PF1e" and "d20 fantasy (PRD)". `character/creation.json`
only marks the system as having a guided creation.

**Fonts and icons.** Easy reading's fonts (`src/assets/reading/fonts/`): Atkinson Hyperlegible, Lexend, OpenDyslexic,
each SIL OFL 1.1, unmodified, licence beside each. State icons (`src/assets/icons/states/`): RPG Awesome glyphs
(© 2014 Daniela Howe; font SIL OFL 1.1, CSS MIT, docs CC BY 3.0, repository BSD-2), made from game-icons.net icons
(Lorc, Delapouite and others, CC BY 3.0): credited in that folder's `LICENSE.md` and in the terms (§6).

## Guided creation: step types

`creation.json` lists `steps` and their `sequence`. Words may be `{en, it}` (the page's language is picked when the
file and its data files load). Step modes: `choice` (cards from a data file; `set`, `setEach`, `items` write what the
pick brings), `form`, `dots`, `scores`, `points`, `boosts`, `summary` (rows of `{path}`/`{path|signed}` words, lists,
headings, hints), and two added for 5e that any system can use:

- `abilities`: six scores from a fixed array, a point cost table (`methods.pointBuy.costs`) or rolled sets
  (`"4d6kh3"`: keep the highest three), each value assigned once (`suggest`: a layout from an earlier choice), then
  `increases` from an earlier choice (patterns such as +2/+1 or +1/+1/+1) under a `cap`.
- `pick`: sections of "choose N from a list". A section's `count`, `options`, `granted` (given, shown ticked, never
  counted), `label` and `help` can come from earlier choices (`{from: "class", path: …}`, `{pick: "step.section"}`,
  `{group: …}`, `{add: […]}`, `{concat: […]}`, `{if: …, eq|in|has, then, else}`) or from a data file filtered
  (`options.ref` + `filter`); `source` takes the whole section from an earlier choice. Keys of one `group` are taken
  once across the step's sections. What a pick gives: `target` (a value at a path per key), `append` (words to a
  list), `asItem`/option `items` (items, with `itemSet`), option `add`/`set` (numbers and values).

A step with `after: [steps]` is done only once those are (its lists come from them).

## Player safety

Around every party, whatever its ruleset (`src/app/safety`, AOTM's `core/safety.py`). Each tool can be
switched off for the platform (AOTM's `AOTM_SAFETY_*`) and the first two by the party's master.

- **Session-zero survey** (`/safety/<party>`): each seated player marks themes as fine, veil (off-screen
  only) or line (not in this game), plus a note. At an open table the player lands here right after
  sitting (`?then=<their sheet>`); in a group, the party page offers it. The master's **session prep**
  (party page, and folded on the master view) shows the table's lines and veils, never who: the API
  releases changes in batches and shows counts only from 3 answers; the survey warns a player at a
  table of one or two.
- **Safety buttons** on the player's sheet at a party (skip this, pause, slow down, rewind,
  fast-forward): to the master over AOTM's API (polled every 10 s on the master view), never through
  the Tabula log; the master sees "Someone asked to skip this" and marks it seen.
- **Reports about the master** (`/safety/<party>/report`): to AOTM's moderators and the officers of
  the agency the table runs under, never to the master; anonymous if the player likes; optionally
  "don't seat me with this master again" (confidential). **My safety settings** (`/safety`): my
  reports and the replies, that list, and the limits an agency set on the tables I run.
- **Moderation** (`/safety/moderation`, for the administration panel to link): the queue, notes,
  in-app messages to the reporter, limits on a master's tables (classic, by invitation, adults,
  experienced), an agency's tables, and (admins) the survey's themes.
- **About** (`/safety/about`): the tools' designers credited; our own words throughout.

All of it is one lazy route (`safety/safety.routes.ts`) and its styles travel with it
(`safety-styles.component.ts`), out of the initial bundle (see [Bundle size](#bundle-size)).

## Words (glossary, EN · IT)

The app pairs each theme word with a plain one, the same everywhere (menus, titles, messages):

| Theme word · plain word (EN) | Italiano | What it is |
|---|---|---|
| **Archive · Characters** | **Archivio · Personaggi** | your characters; each one is a **dossier** (*fascicolo*) |
| **Missions · Parties** | **Missioni · Gruppi** | your parties; each one is a **mission file** (*dossier di missione*) |
| **Master** | **Master** | who runs a party |
| **Live table** | **Tavolo dal vivo** | a party on Tabula/Lilienstern: everything kept, per-player states |
| **Old channel** | **Canale vecchio** | the legacy MQTT channel: changes, rolls and messages only, nothing kept |

The Vault is hidden until it exists.

## Languages (i18n)

English and Italian, switched at run time (no separate builds): `src/app/i18n/`.

- `en.ts` and `it.ts` hold every string, keyed (`nav.archive`, `hub.requests`...), as ICU-style
  messages: `{name}` arguments, `{n, plural, one {...} other {...}}`, `{x, select, ...}`
  (`format.ts`, a small formatter with `Intl.PluralRules`; no dependency). In Italian use the
  typographic apostrophe (’): a straight one before `{` is an ICU escape.
- English is in the first bundle (every key falls back to it); Italian is a chunk of its own
  (`loadLang('it')`): an `APP_INITIALIZER` loads the start language next to `env.json`, and a switch
  to Italian waits for it, then re-renders. A spec that reads Italian starts with
  `beforeAll(() => loadLang('it'))`.
- Strings of lazily loaded parts live with them and join the dictionaries when their chunk loads
  (`addStrings`): e.g. `live/scribe-tavern-strings.ts` (the scribe and the tavern), `ddb/ddb-strings.ts`,
  the workshop's, safety's. The first bundle keeps only what the shell and the titles need.
- `i18n.ts` is plain TypeScript (no Angular), so logic modules translate too (`live/messages.ts`,
  snackbars, dialogs): `t('key', params)`. `I18nService` adds a signal, keeps `<html lang>` and the
  tab title in step; templates use the `t` and `ldate` pipes (dates follow the language).
- The language follows the browser (`navigator.languages`); the language menu in the top bar can pin
  one (`localStorage['aotm:lang']`) or go back to "same as the browser".
- `src/app/i18n/i18n.spec.ts` (in `scripts/test-logic.sh`) checks that both dictionaries have the
  same keys and that every message formats. Route titles are keys too (`app.routes.ts`).

Why not Angular's `@angular/localize`: it translates at build time, one bundle per language, and
can't switch while the app runs; ngx-translate/Transloco would add a dependency for what a
150-line module does, and wouldn't reach the plain-TypeScript live table code as easily.

## Bundle size

The first download (the "initial" chunks: `main`, what it imports, polyfills, `styles.css`) is the
shell only: the top bar, the router, auth, the English strings, the theme. Every page is a lazy
route (`loadComponent`/`loadChildren` in `app.routes.ts`); heavy engines load when used (the dice
box with the first roll, MQTT with a party on the old channel, GrapesJS with the sheet editor,
Tabula with the live table, the game's rules and roll evaluation with a sheet). The budgets in
`angular.json` (production) keep it so: **initial** warns at 950 kB and fails at 1 MB (it was
1.10 MB, 38 bytes under the old warning, before the diet of January 2027; now about 860 kB, so the
warning leaves ~10% headroom).

What to keep out of the first bundle:

- Anything `app.config.ts`, `app.component.ts` or a service they inject imports is initial, **whole
  file**: esbuild splits chunks by module, so importing one token from `@angular/material/form-field`
  ships all of form-field. Outlined form fields are therefore a component provider
  (`providers: [OUTLINED_FIELDS]` from `ui/form-fields.ts`) on each component with a
  `<mat-form-field>`, not an app-wide default; a root service that needs something heavy only
  sometimes gets it with `import()` (`dice-tower.service.ts` → `GamerulesService`).
- Strings of a lazy part go in its own `*-strings.ts` with `addStrings`, not in `en.ts`/`it.ts`.
- Global styles are initial too. The Material theme (`styles/_theme.scss`) includes only the
  components the app imports (`used-component-themes`/`-colors`; the sheet's `.folder` only those
  that can sit on a sheet): using a new Material component means adding it there. Big styles of a
  single page go with that page.

To look: `npx ng build --configuration production --stats-json`, then open
`dist/charsheet/stats.json` in https://esbuild.github.io/analyze/ (or `npx esbuild-visualizer
--metadata dist/charsheet/stats.json`).

## Look (Bureau dossier)

The agency's case files: warm paper, ink-black text, the seal's gold as the one accent, stamp red
for alerts. Tokens in `src/styles/_tokens.scss` (the live table's `--live-*` too), one light
Material theme in `src/styles/_theme.scss`, shared pieces (page heads, dossier cards, badges,
stamps, empty and error states, forms) in `src/styles/_components.scss`. Headings: Zilla Slab;
UI: the system sans; typed labels: Courier. One icon font (Material Icons); sheets that use Font
Awesome import it in their own `sheet.css`. Sheets keep their own skins inside a neutral folder
frame (the sheet chrome: name, system, party, save state, ⋮ menu, Back).

**Dark mode** ("Bureau at night"): the same tokens redefined (`dark-tokens` in `_tokens.scss`)
and a dark Material theme, on `html[data-theme="dark"]`. `ThemeService` follows
`prefers-color-scheme` unless the user picks Light or Dark in the user menu (signed out: the
language menu); the choice is kept in `localStorage['aotm:theme']`.

**Dark sheets.** Sheets have their own setting (user menu, and the sheet chrome's ⋮ menu): *Paper
(light)*, *Dark*, or *Same as the app* (the default), kept in `localStorage['aotm:sheet-theme']`.
Each system says how its sheet goes dark in `rules.json` → `sheetDark`:

- `"tuned"`: `#rollcontainer` gets `.sheet-dark`, and the sheet's own `sheet.css` redefines its
  palette (its variables, textures, accents) under `:scope.sheet-dark` inside `@media screen`
  (bitd, snv, nocturne, dnd5e, sta1e, sta2e, coc7, pf1e, pf2e, fallout, armakitten);
- `"auto"`: `.sheet-auto-dark`, the generic pass in `src/styles/_sheet-dark.scss` and
  `src/app/sheet-night.ts`: the sheet itself is not filtered; a lens over it
  (`backdrop-filter: invert(1) hue-rotate(180deg) contrast(.86)`) turns its paper over, with a hole
  over every character picture (`img`, `picture`, `video`, `canvas`, `iframe`, `.sheet-photo`,
  `.keep-colors`, a CSS background sized to cover or contain), whatever its file name, so photos
  and portraits are never filtered. Only line art marked `.sheet-line-art` (and the portrait
  placeholder, which `charsheet-image` marks) turns over with the page. A sheet may add small fixes
  under `:scope.sheet-auto-dark` (vtm5). Browsers without
  `backdrop-filter` get the old filter with pictures turned back;
- `"off"` or nothing: the sheet stays on paper, in its light folder (the ⋮ menu says so).

The folder frame goes dark with the sheet (`.folder-dark`). Printing keeps the paper look (all dark
rules are `@media screen`). `src/app/sheet-theme.spec.ts` checks every system's setting and that
its dark rules stay under the class and on screens; that no sheet filters a portrait or photo, and
that the generic pass's logos and icons are marked line art. Tuned sheets never filter portraits
either.

**Systems.** `node scripts/gen-systems.mjs` writes `src/assets/templates/systems.json` (names,
tiles, which sheet types exist, guided creation, external builders), which "New character",
"New party" and the labels read. A page flagged `"sheetBound": false` in `rules.json` is not
counted as a sheet: such characters show as a readable list.
Green Oaks, Coriolis and Drukmahora have no sheet of their own (theirs were stubs or showed one
hard-coded character), so their characters use the essential sheet; Star Trek Adventures' old
starship page (a static mock-up) is gone: the party's starship is a team sheet now (see "Team sheets"). `tile.webp` (160 px) is each system's
small image.

**Daggerheart** (`templates/daggerheart/`, gm-central §7.23): AOTM's own sheet with the game's field names
and numbers only, empty for the player to fill in (no rules or card text, no lists of its content: its SRD's
licence, the DPCGL 2.0, does not cover a digital tool without the publisher's permission; see its
`LICENSE.md`). Labels in English and Italian in one page (`<span class="l-en">`/`l-it`, picked by
`:lang()` from `<html lang>`). No dice roller (no roll mode for two d12s). A `<charsheet-boxed max="…">`
track follows its size field as it is typed (Hit Points, Stress, Armor Slots).

**7th Sea (second edition)** (`templates/7s2e/`, `src/app/seventh/`): AOTM's own sheet, one element
(`<charsheet-7s2e>`, a chunk of its own loaded when such a sheet is shown) for the game's three kinds of sheet:
a **Hero** (name, concept, Nation, Religion, languages, Reputations, Wealth, Hero Points, the five Traits 2–5 and
the sixteen Skills 0–5 with what ranks 3/4/5 add, the Death Spiral, Arcana, two Backgrounds with their Quirks,
Advantages with their cost, Stories with ending, reward and steps, Sorcery and powers, a Duelist Style, a Secret
Society and its Favor, Corruption with the Evil Acts and the fall roll, an optional ship), a **Villain**
(Strength, Influence, Villainy and its rank, its own Death Spiral: Wounds up to its Strength, the next a Dramatic
Wound) and a **Brute Squad** (Strength, Raises spent on it, the Wounds it deals). A blank NPC sheet asks which.
Game terms and numbers only, in our own words: no rules text and no lists of the book's options (see its
`LICENSE.md`). **Making a Hero**: a checklist on a new Hero's sheet (`creationChecks`: 13 Trait dots, two
Backgrounds, 10 Skill points over the ranks the Backgrounds give, none above 3, 5 Advantage points, a Virtue and a
Hubris, a Story, languages), hidden with "Done". **Raises** (`s7.ts`, `s7-raises.dialog.ts`): Trait + Skill d10s,
bonus dice (Hero Points, spent from the sheet when the dice are rolled; a helper's three; others; one for a
Dramatic Wound), grouped the best way into sets of 10 (15 after the GM's Danger Point; a set 5 over is two Raises
with a Skill at 4), 10s exploding with a Skill at 5 or three Dramatic Wounds, one die rolled again with a Skill at
3, the dice left over for the GM to buy; a Villain rolls its Villainy (+2 per Danger Point). At a live table every
Trait, Skill and Villainy is a slot with `dice: "raises"`: a requested roll opens the same dialog and the log gets
the faces, the Raises as the total and outcome ("4 Raises"; Tabula's roll has no reading for them, so none is
sent) and the sets in words. **Pickers** (`s7-compendium.ts`, `s7-picker.dialog.ts`): "From the book" appears only
when gm-central's compendium of `aotm:7s2e` gives this reader readable entries (the book's owner, or a seated
player while the master shares it); it lists one dataset class (`class=Advantage`, gm-central §7.34) and writes
the name and a reference (entry, page; an Advantage's cost), never the book's text. Specs: `src/app/seventh/s7.spec.ts`.

**Test mode.** With `auth.disabled`, "Sign in" asks for a test user name and "Sign out" forgets
it, so the signed-out landing page can be seen too.

## Easy reading (reading support, "modalità dislessia")

For players who find the sheets hard to read (dyslexia, other reading difficulties). A switch in the user menu (signed
out: the language menu), a quick **Easy reading** button on every sheet's bar (on a phone its icon; the ⋮ menu has it
with its word) and on the master's page; its settings (`src/app/reading/reading-settings.dialog.ts`, a chunk of its
own) open the first time it is turned on, and from the ⚙ beside the button. Kept per device in
`localStorage['aotm:reading']` (AOTM's API keeps no user preferences, so nothing is synced between devices).
**Switch**: env.json `readingMode: "off"` (container `AOTM_READING_MODE=off`) hides it all and ignores what a device
kept; default on.

What it does, from the evidence (British Dyslexia Association style guide; WCAG 2.1 SC 1.4.12 Text Spacing; studies
find spacing and layout help, the "dyslexia font" itself little): letter, word and line spacing in three steps (the
widest meets 1.4.12), four text sizes (a zoom of the page's content: sheets are drawn in pixels), one readable font in
place of every display face (the app's own sans, the default; Atkinson Hyperlegible; Lexend; OpenDyslexic), no italics
(bold instead), no capitals or wide tracking, left-aligned long text at most ~70 characters a line, lining tabular
figures, a plain cream or soft dark page (no texture), stronger contrast, and a reading ruler (a band that follows the
pointer, finger or focused field, `reading-ruler.ts`, its own chunk).

How it covers every system without touching a template: `ReadingService` puts `html.aotm-reading`, `data-rm-*` and
`--rm-*` on `<html>`; `/assets/reading/reading.css` (loaded only when it is on, with its fonts; never in the app's
bundle) keeps every rule in the cascade layer `aotm-reading` with `!important`, and a layered important declaration
beats every unlayered one, whatever its specificity: the scoped `sheet.css` files, inline styles, the live table, the
master view, dialogs. Icon fonts (Material Icons; a sheet's `::before` icons) are left alone. The cream and dark pages
set the app's theme through `ThemeService.force` (the sheets follow as with *Same as the app*). Fonts: upstream
webfont files, unmodified, with their OFL in `src/assets/reading/fonts/*/` (`fonts/README.md`).

**State icons** (`src/app/state-icons`): one table of the states a table talks about (conditions, wounds, stress and
harm, a roll's outcome) with their English and Italian words and the words that mean them, and an icon each, always
beside its word (`<app-state-icon of="conditions.prone">`). Shown on a sheet's condition switches (any
`charsheet-toggle` on a `conditions.` field; `icon="poisoned"` names one, `icon="none"` none), the master grid's
condition chips and menu, and the live table's lines and cards (a roll's outcome, a condition put on or taken off), in
both modes. The glyphs are RPG Awesome's (from game-icons.net), out of its font into one small sprite,
`src/assets/icons/states/states.svg` (`node scripts/gen-state-icons.mjs <rpgawesome-webfont.svg>`), fetched with the
first icon shown; inline SVG in `currentColor`, never an icon font.

## Tests

`ng test` needs Chrome. Without it, the pure-logic specs run in Node:
`sh scripts/test-logic.sh` (e.g. inside `node:22` with the repo mounted): the specs of
`field-path`, `sheet-paths`, `roll-eval`, `roll-2d20`, `sheet-style`, the live table (`src/app/live/live.spec.ts`),
the i18n formatter and dictionaries, the workshop (`src/app/workshop/workshop.spec.ts`: the
gm-central client, the viewer bridge, zip, imports, strings; `passages.spec.ts`: a lookup's citation), the sheet
summaries (`src/app/sheet-summary.spec.ts`: the card, the prep sheet's data), D&D Beyond through Beyond20
(`src/app/ddb/beyond20.spec.ts`, with the fake Beyond20 payloads of `src/app/ddb/testing/fake-beyond20.ts`; `vtt.spec.ts`:
AOTM's rolls to a VTT, per roll mode), the Roll20 import (`src/app/import/roll20.spec.ts`), and the slot generator's tests
(`scripts/gen-slots.test.mjs`).

---

This project was generated with [Angular CLI](https://github.com/angular/angular-cli) version 17.3.8.

## Development server

Run `ng serve` for a dev server. Navigate to `http://localhost:4200/`. The application will automatically reload if you change any of the source files.

## Code scaffolding

Run `ng generate component component-name` to generate a new component. You can also use `ng generate directive|pipe|service|class|guard|interface|enum|module`.

## Build

Run `ng build` to build the project. The build artifacts will be stored in the `dist/` directory.

## Running unit tests

Run `ng test` to execute the unit tests via [Karma](https://karma-runner.github.io).

## Running end-to-end tests

Run `ng e2e` to execute the end-to-end tests via a platform of your choice. To use this command, you need to first add a package that implements end-to-end testing capabilities.

## Further help

To get more help on the Angular CLI use `ng help` or go check out the [Angular CLI Overview and Command Reference](https://angular.io/cli) page.
