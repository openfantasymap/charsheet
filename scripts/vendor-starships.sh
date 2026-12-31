#!/bin/sh
# Refreshes src/shipyard/ (the deck-plan editor, served at /shipyard/) from the Starships project
# (github.com/agents-of-the-multiverse/starships, https://starships.ofthemultiverse.org/) at a
# commit, unchanged but for AOTM's own hosts.json:
#   sh scripts/vendor-starships.sh [<commit>] [<repo>]
# <commit> defaults to the pin below; <repo> to $STARSHIPS_REPO, else the local checkout (a URL is
# cloned to a temporary folder). The editor is MIT (LICENSE); its hull kits, the ship-drawing/1
# schema and format are CC0 (KITS-LICENSE): both go with it. The sheet page hosts it same-origin in
# an iframe (src/app/team/shipyard.dialog.ts) and draws stored plans with its plan.js
# (ship-plan.component.ts); the postMessage contract (v1) is the README's of Starships.
set -e
cd "$(dirname "$0")/.."
PIN=df8be1bc660b989c14eb806eb4d2143e548feaf5
REV=${1:-$PIN}
# The local checkout for now; it becomes https://github.com/agents-of-the-multiverse/starships.git
REPO=${2:-${STARSHIPS_REPO:-https://github.com/agents-of-the-multiverse/starships.git}}
dst=src/shipyard
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if [ -d "$REPO/.git" ] || [ -f "$REPO/HEAD" ]; then src=$REPO; else git clone --quiet --no-checkout "$REPO" "$tmp/repo"; src=$tmp/repo; fi
rev=$(git -C "$src" rev-parse --verify "$REV^{commit}")
git -C "$src" archive "$rev" web schema/ship-drawing-1.schema.json LICENSE KITS-LICENSE | tar -x -C "$tmp"
rm -rf "$dst"
mkdir -p "$dst"
cp "$tmp"/web/* "$dst/"
# the standalone site's not-found page is not AOTM's (the app has its own fallback)
rm -f "$dst/404.html"
cp "$tmp/schema/ship-drawing-1.schema.json" "$tmp/LICENSE" "$tmp/KITS-LICENSE" "$dst/"
# AOTM's hosts: the page's own origin (the sheet page, same origin) is always allowed; these are
# AOTM's other front ends, should one of them embed /shipyard/ from another origin.
cat > "$dst/hosts.json" <<'JSON'
{
  "$comment": "AOTM's vendored copy of Starships (scripts/vendor-starships.sh). The page's own origin always may embed it; these origins may too.",
  "hosts": [
    "https://agents.ofthemultiverse.org",
    "https://charsheet-demo.netlify.app",
    "https://*--charsheet-demo.netlify.app",
    "https://aotm.justplaybo.it",
    "http://localhost:4200",
    "http://127.0.0.1:4200"
  ]
}
JSON
# Lets Node load the modules as ES modules in scripts/shipyard.test.mjs (angular.json leaves it out).
printf '{ "type": "module", "private": true, "description": "Lets Node load the shipyard modules as ES modules in tests; not published (angular.json ignores it)." }\n' > "$dst/package.json"
short=$(git -C "$src" rev-parse --short "$rev")
printf 'The deck-plan editor (Starships, web/), vendored from github.com/agents-of-the-multiverse/starships\nat %s by scripts/vendor-starships.sh, with AOTM'"'"'s own hosts.json.\n(%s)\nCode MIT (LICENSE); hull kits, the ship-drawing/1 schema and format CC0 (KITS-LICENSE). Do not\nedit: change Starships and vendor again. The postMessage contract (v1) is in Starships'"'"' README,\nthe format in its docs/FORMAT.md.\n' "$short" "$rev" > "$dst/README.md"
echo "vendored starships $short"
