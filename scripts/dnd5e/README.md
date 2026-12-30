# 5e (SRD 5.2): the generators

Three files of `src/assets/templates/dnd5e/character/` are written by scripts; edit the scripts, then run them
and commit both.

| File | Script | Needs |
|---|---|---|
| `data/*.json` (classes, backgrounds, species, spells, lists) | `node scripts/gen-dnd5e-creation.mjs [path/to/srd52-ontorag]` | a checkout of openfantasymap/srd52-ontorag (default `/srv/ofm/srd52-ontorag`), Node 18+ |
| `creation.json` (the wizard's steps and words) | `python3 scripts/dnd5e/gen-creation.py` | Python 3 |
| `sheet.html` (the character sheet) | `python3 scripts/dnd5e/gen-sheet.py` | Python 3 |

`node scripts/gen-dnd5e-creation.mjs --check` says whether the data files are up to date. The words are in English
and Italian (`{"en", "it"}` objects in the JSON, `l-en`/`l-it` span pairs in the sheet). Only SRD 5.2 content
(CC BY 4.0): see `src/assets/templates/dnd5e/LICENSE.md`. After running them: `sh scripts/test-logic.sh`
(`src/app/dnd5e.spec.ts` checks the files).
