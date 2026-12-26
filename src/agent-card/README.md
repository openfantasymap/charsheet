# `<agent-card>`: the AOTM agent ID card, anywhere

A framework-free web component (about 20 KB, no dependencies) that shows an agent's ID card,
themed by its agency (AOTM, F.U.S.A., …). AOTM's own pages (`/agent`, `/agent/{code}`,
`/agent/print`) use the same component, so every tool shows the same card.

- Source: `card-core.ts` (pure rendering: card JSON in, HTML and CSS out), `agent-card.ts`
  (the element), `embed.ts` (the snippet the `/agent` page offers).
- Bundle: `src/agent-card.js`, served at `https://agents.ofthemultiverse.org/agent-card.js`.
  It is committed: after changing these files run `node scripts/build-agent-card.mjs`
  (`scripts/test-logic.sh` fails while it is stale).
- Data: the API's public card, `GET /api/agents/{code}/card?agency=<slug>` (CORS `*`, GET only,
  no credentials). It carries the agent's name and rank in that agency, and their nicknames,
  honours and known agents only if they chose to share them. Never their account or email.

## Embed

```html
<script src="https://agents.ofthemultiverse.org/agent-card.js" defer></script>
<agent-card agent="1f2e9a7c-…" agency="fusa" size="full" lang="it"></agent-card>
```

| Attribute | Values | Default |
|---|---|---|
| `agent` | the agent code, in any grouping (`1F2E 9A7C …`, the id) | required unless `data` is set |
| `agency` | an agency slug (`aotm`, `fusa`) | the agent's first card (AOTM) |
| `size` | `full` (the card, CR80 proportions, honours and known agents under it) · `compact` (one row) · `chip` (inline) | `full` |
| `side` | `front` · `back` (code, motto; put a QR code in a child with `slot="qr"`) | `front` |
| `lang` | `en` · `it` | the page's `<html lang>`, then the browser's |
| `theme` | `light` · `dark` · `auto` | `auto` (the system's) |
| `api` | the AOTM API base | `/api/` beside the script, e.g. `https://agents.ofthemultiverse.org/api/` |
| `face-only` | (flag) no honours or known agents under the card | off |
| `copy` | (flag) a "Copy the agent code" button under the card | off |
| `print` | (flag) flat, no shadow: for print sheets at `width: 85.6mm` | off |

Inline data instead of a fetch: set the `data` property to the card JSON, or put it in a child
`<script type="application/json">`. Events: `agent-card-load` (detail: the card JSON) and
`agent-card-error` (detail: `{status}`). Style from outside: `agent-card { max-width: 360px }`,
`::part(face)`, `::part(annex)`, `::part(copy)`.

Codes and fonts: an agency's code font may be **decorative** (AOTM's is The Orb Report, alien
glyphs; licence unclear, used provisionally, see the API's `core/agency_assets/NOTICE.md`). The
card then shows the code readable in the agency's readable font (VT323) and, along the bottom, as
a cipher line in glyphs. A card from `GET /api/parties/{pid}/cards` for another member carries no
code at all (`code: ""`, `code_hidden: true`): only `code_glyphs` and `qr`, SVG path data the
component draws (validated: numbers and path commands only), labelled "Agent code hidden" for
screen readers, with no copy button. The glyph font is a simple substitution, so this keeps the
code out of the page's text and stops copy-paste; it is not secrecy.

It works under a strict Content-Security-Policy: no inline scripts, no `<style>` elements or
style attributes (constructed stylesheets), the code font through the FontFace API. The page
needs `connect-src`, `img-src` and `font-src` for the API (`https://aotm-api.fantasymaps.org`,
or the AOTM site when the API base is `https://agents.ofthemultiverse.org/api/`), and
`script-src` for wherever the script comes from (vendor it to keep `script-src 'self'`).

Where scripts can't run (chat, a Foundry journal): the same card as an image,
`GET https://aotm-api.fantasymaps.org/api/agents/{code}/card.svg?agency=&lang=&theme=`
(self-contained SVG, 85.6 × 54 proportions), or as a PNG, `…/card.png?agency=&lang=&theme=`
(`&size=og` for 1200 × 630, the link-preview size).

Link previews of `/agent/{code}`: the page is client-rendered, so the Netlify edge function
`netlify/edge-functions/agent-og.ts` answers link-preview crawlers (by User-Agent: Netlify's
`_redirects` can't match one) with the API's `/api/agents/{code}/page`, which carries the Open
Graph and Twitter tags (title "Name, rank, agency", the PNG as image). People get the SPA.

## Worked example: a party roster on another site

Tested in the local rig (another origin, and a page with a strict CSP). An OpenBastion-style
roster that knows its players' agent codes:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <script src="https://agents.ofthemultiverse.org/agent-card.js" defer></script>
  <style>agent-card { max-width: 420px; margin-bottom: 12px }</style>
</head>
<body>
  <h1>Tonight's table</h1>
  <!-- One card per player, in the agency of the game being played. -->
  <agent-card agent="PLAYER-1-AGENT-CODE" agency="fusa" size="compact"></agent-card>
  <agent-card agent="PLAYER-2-AGENT-CODE" agency="fusa" size="compact"></agent-card>
  <p>Game master: <agent-card agent="GM-AGENT-CODE" size="chip"></agent-card></p>
  <script type="module">
    // Optional: react when a card is missing (a wrong code, or not in that agency).
    document.addEventListener('agent-card-error', (e) => e.target.replaceWith('(no card)'));
  </script>
</body>
</html>
```

## How each tool would show it (not changed in this branch)

- **Foundry VTT, via tabula-foundry (Character Vault).** The module knows each seat's AOTM
  agent (it already talks to `/api/me` and `/api/parties…` with the player's token). Load the
  bundle once in the module (`await loadScript('https://agents.ofthemultiverse.org/agent-card.js')`,
  or vendor it under `vendor/aotm/` like the other AOTM files) and render
  `<agent-card agent="…" agency="…" size="compact">` in the seat list and the actor sheet's header.
  Journals and chat strip scripts and unknown tags: post the SVG there instead,
  `<img src="https://aotm-api.fantasymaps.org/api/agents/{code}/card.svg?agency=…">`.
- **OpenBastion.** A static PWA with its own tabula vendor directory: vendor `agent-card.js`
  (keeps it offline-capable) and show a `compact` card per seat in the table view, a `chip`
  in the log; the agent code comes from the AOTM party (`GET /api/parties/{id}` seats now carry
  `agent`). Add the API to its CSP's `connect-src`/`img-src`/`font-src` if it sets one.
- **Lilienstern's log viewer (`/tabula/log/`).** Its CSP is `script-src 'self'; style-src 'self';
  img-src 'self' data:; connect-src 'self' <issuer>`: serve a vendored copy of `agent-card.js`
  from the viewer's own files and add `https://aotm-api.fantasymaps.org` to `connect-src`,
  `img-src` and `font-src` (the component needs no inline styles). Show a `chip` beside each
  seat's entries when the seat is linked to an AOTM agent.
- **gm-central.** Its web UI (the GM's workshop and library) can embed the script as is and show
  the GM's own card (`size="chip"`) in the header and the players' `compact` cards in a
  campaign's roster; server side, it can link the SVG in exported handouts.
- **The games** (Le Mude, Spezieria, Wunderkammer, …). An optional "AOTM agent" field in the
  profile: the player pastes their agent code (or their public card link), the game shows a
  `chip` on its title or credits screen and a `full` card in the profile. Games that award
  achievements could later ask an agency admin to award an AOTM honour, which becomes an
  Open Badge.
- **Chat and previews.** The public card link `/agent/{code}` now unfurls with the card (the edge
  function above); the SVG or PNG link where an image is wanted.

## Printing

`/agent/print`: a front and a back at exactly CR80 (85.6 × 54 mm) per page for card printers,
or A4 sheets of eight with crop marks, fronts then backs mirrored for long-edge duplex; with
`?party=<id>` a sheet of every player at the table (their public cards). The back carries the
agent code, a QR code to `/agent/{code}` and the agency's motto. Print at 100%, no margins.
