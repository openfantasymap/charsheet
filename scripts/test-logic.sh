#!/bin/sh
# Runs the specs for pure logic (no DOM/Angular TestBed) in Node with Jasmine,
# for environments without Chrome for Karma. Usage: sh scripts/test-logic.sh
set -e
OUT=$(mktemp -d)
cat > "$OUT/setup.js" <<'JS'
// Minimal browser globals: claim @scope support so the scoping path is exercised.
globalThis.window = { CSSScopeRule: function () {}, location: { origin: 'http://localhost', protocol: 'http:' } };
JS
for spec in src/app/field-path.spec.ts src/app/sheet-paths.spec.ts src/app/roll-eval.spec.ts src/app/roll-2d20.spec.ts src/app/roll-druk.spec.ts src/app/roll-tripod.spec.ts src/app/compendium-ref.spec.ts src/app/import/progeny.spec.ts src/app/import/sta-generator.spec.ts src/app/roll-v5.spec.ts src/app/sheet-style.spec.ts src/app/sheet-theme.spec.ts src/app/live/live.spec.ts src/app/live/action-bar.spec.ts src/app/live/initiative.spec.ts src/app/live/attacks.spec.ts src/app/live/slot-labels.spec.ts src/app/live/scribe.spec.ts src/app/live/scribe-names.spec.ts src/app/i18n/format.spec.ts src/app/i18n/i18n.spec.ts src/app/systems.spec.ts src/app/workshop/workshop.spec.ts src/app/workshop/books.spec.ts src/app/workshop/paper.spec.ts src/app/workshop/passages.spec.ts src/app/workshop/adv-rulesets.spec.ts src/app/workshop/dtrpg.spec.ts src/app/workshop/collections.spec.ts src/app/compendium/compendium.spec.ts src/app/compendium/rulesets.spec.ts src/app/compendium/bases.spec.ts src/app/compendium/srd.spec.ts src/app/compendium/audience.spec.ts src/app/compendium/ruleset-merge.spec.ts src/app/essential.spec.ts src/app/nocturne.spec.ts src/app/sheet-summary.spec.ts src/agent-card/card-core.spec.ts src/app/honours/honours.spec.ts src/app/safety/safety.spec.ts src/app/admin/admin.spec.ts src/app/admin/agencies.spec.ts src/app/team/team.spec.ts src/app/team/ship-plan.spec.ts src/app/team/shipyard-presets.spec.ts src/app/ddb/beyond20.spec.ts src/app/ddb/resync.spec.ts src/app/ddb/detect.spec.ts src/app/ddb/vtt.spec.ts src/app/import/roll20.spec.ts src/app/import/mothership.spec.ts src/app/dnd5e.spec.ts src/app/dnd5e-levelup.spec.ts src/app/dnd5e-2014.spec.ts src/app/dh-cards/dh-cards.spec.ts src/app/seventh/s7.spec.ts src/app/create-party/within-ms.spec.ts src/app/pf1e/pf1e.spec.ts src/app/workshop/work-lang.spec.ts src/app/workshop/repo-adventures.spec.ts src/app/reading/reading.spec.ts src/app/state-icons/state-icons.spec.ts src/app/handouts/handouts.spec.ts src/app/vaesen/vaesen.spec.ts; do
  npx esbuild "$spec" --bundle --platform=node --format=cjs --log-level=warning --outfile="$OUT/$(basename "$spec" .ts).js"
done
npx -y jasmine@5.1.0 --helper="$OUT/setup.js" "$OUT"/*.spec.js
# The <agent-card> bundle (src/agent-card.js) matches its source.
node scripts/build-agent-card.mjs --check
# The slot generator and every system's slot table.
node --test scripts/gen-slots.test.mjs
# The shipyard (src/shipyard): hull geometry, adapters, ship-drawing/1 against its schema.
node --test scripts/shipyard.test.mjs
# The PF1e creation data (src/assets/templates/pf1e/character/data) matches its generator, when the dataset is here.
if [ -d "${PF1PRD:-/srv/ofm/pf1e-prd-ontorag}" ]; then node scripts/gen-pf1e-creation.mjs --check; fi
# Vaesen's templates match their generator (scripts/vaesen/gen_vaesen.py).
if command -v python3 >/dev/null 2>&1; then python3 scripts/vaesen/gen_vaesen.py --check; fi
