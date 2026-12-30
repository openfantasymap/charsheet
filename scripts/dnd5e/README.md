# 5e (SRD 5.2): the generators

These files of `src/assets/templates/dnd5e/character/` are written by scripts; edit the scripts, then run them
and commit both.

| File | Script | Needs |
|---|---|---|
| `data/*.json` (classes, backgrounds, species, spells, lists; the level-up's `levels.json` and `spells-high.json`) | `node scripts/gen-dnd5e-creation.mjs [path/to/srd52-ontorag]` | a checkout of openfantasymap/srd52-ontorag (default `/srv/ofm/srd52-ontorag`), Node 18+ |
| `data-2014/*.json` (the 2014 rules, SRD 5.1: classes and their level tables, the Acolyte, races, spells, lists) | `node scripts/gen-dnd5e-srd51.mjs [path/to/SRD_CC_v5.1.pdf]` | Wizards of the Coast's SRD 5.1 PDF (CC BY 4.0), https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf, sha256 `2504d2a0abb0a4d491a939be4f17910a2dde0312570ab8d208080225ccf0a1f0` (or `$SRD51_PDF`); poppler's `pdftotext`; Node 16+ |
| `creation.json` and `creation-2014.json` (the wizards' steps and words, 2024 and 2014 rules) | `python3 scripts/dnd5e/gen-creation.py` | Python 3 (reads `data-2014/lists.json`) |
| `sheet.html` (the character sheet) | `python3 scripts/dnd5e/gen-sheet.py` | Python 3 |

`node scripts/gen-dnd5e-creation.mjs --check` and `node scripts/gen-dnd5e-srd51.mjs --check` say whether the data files are up to date. The words are in English
and Italian (`{"en", "it"}` objects in the JSON, `l-en`/`l-it` span pairs in the sheet). Only SRD 5.2 content (and, for the 2014 rules, SRD 5.1 content)
(CC BY 4.0): see `src/assets/templates/dnd5e/LICENSE.md`. After running them: `sh scripts/test-logic.sh`
(`src/app/dnd5e.spec.ts`, `src/app/dnd5e-2014.spec.ts` and `src/app/dnd5e-levelup.spec.ts` check the files).
