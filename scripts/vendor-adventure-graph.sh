#!/bin/sh
# Refreshes src/assets/adventure-graph/ (the adventure-graph viewer and its editing mode, unchanged)
# from a checkout of github.com/openfantasymap/adventure-graph:
#   sh scripts/vendor-adventure-graph.sh [/srv/ofm/adventure-graph]
# The viewer is Apache-2.0 (LICENSE, NOTICE go with it); Relate's WebAssembly build under
# vendor/relate-wasm/ is Apache-2.0 too. The GM's workshop (src/app/workshop/) hosts it same-origin
# in an iframe and talks to it with postMessage (its docs/EDITOR.md). The example adventure
# (data/crooked-milestone*) is not copied: the workshop always sends the document itself.
set -e
cd "$(dirname "$0")/.."
AG=${1:-/srv/ofm/adventure-graph}
rev=$(git -C "$AG" rev-parse --short HEAD 2>/dev/null || echo unknown)
dst=src/assets/adventure-graph
rm -rf "$dst"
mkdir -p "$dst/data" "$dst/vendor"
for f in "$AG"/web/*.js "$AG"/web/index.html "$AG"/web/style.css; do cp "$f" "$dst/"; done
cp -r "$AG/web/vendor/relate-wasm" "$dst/vendor/"
# The honour icons (adventure-graph 1.1, CC0), which the viewer draws for honour nodes.
if [ -d "$AG/web/icons" ]; then cp -r "$AG/web/icons" "$dst/"; fi
cp "$AG/web/data/checks.json" "$dst/data/"
# An empty start for the players' view (opened without ?edit): the workshop then sends the document.
printf '{"datasets": ["empty"]}\n' > "$dst/data/datasets.json"
printf '{"format": "ofm-adventure/1", "revision": "1.0", "adventure": {"id": "empty", "title": {"en": "…"}, "version": "1", "languages": ["en"], "tier": "private"}, "nodes": [], "edges": [], "issues": []}\n' > "$dst/data/empty.json"
cp "$AG/LICENSE" "$AG/NOTICE" "$dst/"
cp "$AG/docs/EDITOR.md" "$dst/EDITOR.md"
printf 'The adventure-graph viewer (web/), vendored from github.com/openfantasymap/adventure-graph at %s\nby scripts/vendor-adventure-graph.sh. Apache-2.0 (LICENSE, NOTICE). Do not edit: change adventure-graph\nand vendor again. EDITOR.md is the postMessage contract the workshop speaks.\n' "$rev" > "$dst/README.md"
echo "vendored adventure-graph $rev"
