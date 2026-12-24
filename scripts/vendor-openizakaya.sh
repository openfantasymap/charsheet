#!/bin/sh
# Refreshes src/app/live/izakaya/ (OpenIzakaya's GM runner and the engine files it needs, unchanged)
# and src/assets/openizakaya/<module>/ (the tavern modules the master's panel offers) from a
# checkout of github.com/sirmmo/openizakaya:
#   sh scripts/vendor-openizakaya.sh [/srv/games/openizakaya]
# The runner and engine are GPL-3.0-or-later; The Crooked Milestone is CC BY 4.0 (its CREDITS.md
# and LICENSE go with it). Only the master's Tavern panel loads them (a lazy import, and fetches
# of the module files): a player's sheet never does, so the GM layer (data/gm.json) never reaches
# a player's browser.
set -e
cd "$(dirname "$0")/.."
OI=${1:-/srv/games/openizakaya}
rev=$(git -C "$OI" rev-parse --short HEAD 2>/dev/null || echo unknown)
dst=src/app/live/izakaya
# index.js and index.d.ts (what the panel imports, and its types) are ours and kept.
rm -rf "$dst/engine" "$dst/hosts"
mkdir -p "$dst/engine" "$dst/hosts/gm"
for f in content i18n rules season story; do cp "$OI/engine/$f.js" "$dst/engine/"; done
cp "$OI/hosts/layer.js" "$dst/hosts/"
cp "$OI/hosts/gm/runner.js" "$dst/hosts/gm/"
cp "$OI/LICENSE" "$dst/LICENSE"
for m in milestone; do
  out=src/assets/openizakaya/$m
  rm -rf "$out"
  mkdir -p "$out"
  cp "$OI/modules/$m/module.json" "$OI/modules/$m/CREDITS.md" "$OI/modules/$m/LICENSE" "$out/"
  cp -r "$OI/modules/$m/data" "$out/data"
done
printf 'OpenIzakaya GM runner and engine, vendored from github.com/sirmmo/openizakaya at %s by scripts/vendor-openizakaya.sh.\nGPL-3.0-or-later (LICENSE). Do not edit: change OpenIzakaya and vendor again.\nThe tavern modules are in src/assets/openizakaya/ (The Crooked Milestone: CC BY 4.0, see its CREDITS.md).\n' "$rev" > "$dst/README.md"
echo "vendored openizakaya $rev"
