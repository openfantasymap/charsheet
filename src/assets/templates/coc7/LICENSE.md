# Call of Cthulhu 7e in AOTM: sources and licences

**What this folder is.** AOTM's own investigator sheet (`character/sheet.html`, `sheet.css`: a
layout written for AOTM; it does not reproduce the official character sheet's design), its slot
table and roll rule (`rules.json`: d100 roll-under with regular, hard and extreme successes,
criticals, fumbles, bonus and penalty dice), guided creation (`character/creation.json`,
`template.json`, `occupations.json`) and `icon.png` / `tile.webp` (a magnifying glass over a
case file, drawn for AOTM).

**Only facts and mechanics.** Call of Cthulhu is Chaosium Inc.'s game and is not open content.
This folder uses only names and numbers needed to play: the characteristic and skill names and
base values, percentile rolls, half and fifth values, hit points, magic points, Sanity, Luck, move,
build and damage bonus, the conditions, and the creation formulas (3d6 × 5, (2d6 + 6) × 5,
occupation and interest points, the age adjustments). The occupations in `occupations.json` are
AOTM's own examples in its own words; groups should use their own book. No Chaosium text, art,
logos or trade dress are included.

This is fan material. It is not published, endorsed or approved by Chaosium Inc. Call of Cthulhu is
a registered trademark of Chaosium Inc., used here only to say what the sheet is for (Chaosium's
fan material policy).

**Formats read.**
- Foundry VTT's `CoC7` system: field names of its actor data (`system.characteristics.str.value`,
  `system.attribs.san.value`, `system.conditions.tempoInsane.value`, skill items with
  `system.adjustments`), read for interoperability; no code, text or images copied.
- Roll20's "Call of Cthulhu 7th Ed" sheet (MIT licence, © Roll20 and the sheet's authors): its
  attribute names (`san`, `luck`, `spot_hidden`, `temp_insane`, `major-wound-toggle`...). No
  code copied; the MIT notice is below.

**Removed.** The previous sheet came from the Foundry CoC7 system's actor sheet (GPL-3.0 markup and
styles) with that system's images (`assets/header.webp`, `tentacles.webp`,
`san-background.svg`); they no longer ship. The previous icon was a video game's cover art; it was
replaced.

---

## Roll20 character sheets (attribute names)

The MIT License (MIT)

Copyright (c) 2014-2018 Roll20

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
