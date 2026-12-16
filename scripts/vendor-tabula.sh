#!/bin/sh
# Refreshes src/app/live/tabula/ (Tabula's reference library, unchanged) and
# src/assets/tabula/models/ (the system models) from a checkout of openfantasymap/table-protocol:
#   sh scripts/vendor-tabula.sh [/srv/ofm/table-protocol]
# index.d.ts (the types this app uses) is ours and kept.
set -e
cd "$(dirname "$0")/.."
TP=${1:-/srv/ofm/table-protocol}
rev=$(git -C "$TP" rev-parse --short HEAD 2>/dev/null || echo unknown)
dst=src/app/live/tabula
mkdir -p "$dst" src/assets/tabula/models
find "$dst" -name '*.js' -delete
rm -rf "$dst/vendor"
cp "$TP"/reference/*.js "$dst/"
rm -f "$dst/node.js"
mkdir -p "$dst/vendor/glassbox"
cp "$TP"/reference/vendor/glassbox/*.js "$dst/vendor/glassbox/"
for m in "$TP"/models/*/model.json; do
  id=$(basename "$(dirname "$m")")
  cp "$m" "src/assets/tabula/models/$id.json"
done
printf 'Tabula reference library, vendored from openfantasymap/table-protocol at %s by scripts/vendor-tabula.sh.\nGPL-3.0-or-later. Do not edit: change table-protocol and vendor again.\n' "$rev" > "$dst/README.md"
echo "vendored table-protocol $rev"
