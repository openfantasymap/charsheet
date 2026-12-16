# Pathfinder 2e in AOTM: sources and licences

**What this folder is.** AOTM's own character sheet for Pathfinder Second Edition
(`character/sheet.html`, `sheet.css`: a layout written for AOTM), its slot table and roll rule
(`rules.json`: d20 + modifier, four degrees of success), guided creation (`character/creation.json`,
`template.json`, `data/*.json`) and `icon.png` / `tile.webp` (drawn for AOTM, no logo).

**Mechanics (ORC).** Ancestry hit points, sizes, speeds, attribute boosts and flaws; background
boosts and trained skills; class hit points, key attributes and starting proficiencies; the
proficiency bonus (2 × rank + level), the boost rule (+1, a partial boost at +4 or more), the
degrees of success (±10, natural 20 and 1) and the condition names are game mechanics from
*Pathfinder Player Core* (the remaster), Licensed Material under the ORC License. The short
descriptions in `data/*.json` and `creation.json` are AOTM's own words. No Paizo text, art,
setting names or deities are included.

ORC Notice: This product is licensed under the ORC License, located at the Library of Congress at
TX 9-307-067 and available online at various locations including https://paizo.com/orclicense,
https://downloads.paizo.com/ORC/ORC_License.pdf and others. All warranties are disclaimed as set
forth therein.

Attribution: This product is based on the following Licensed Material: *Pathfinder Player Core*
© 2023, Paizo Inc. (credit its authors as printed in the book's own ORC notice). If you use our Licensed Material in your own published works, please credit us in your
product as follows: *AOTM Pathfinder 2e character sheet* © 2026, Agents of the Multiverse.

Reserved Material: the names "AOTM" and "Agents of the Multiverse", the sheet's layout and styles,
and the icon and tile.

Expressly Designated Licensed Material: the game mechanics in `data/*.json`, `creation.json` and
the slot table of `rules.json`.

**Formats read.**
- Foundry VTT's `pf2e` system: field names of its actor data (`system.build.attributes.boosts`,
  `system.skills.acrobatics.rank`, ancestry, background and class items, coin treasure, condition
  items), checked against the system's own iconic actors (read-only); no code or text copied.
  `src/app/derive.ts` works out what Foundry computes and does not export.
- Roll20's "Pathfinder Second Edition by Roll20" sheet (MIT licence, © Roll20 and the sheet's
  authors): its attribute names (`hit_points`, `hero_points`, `saving_throws_fortitude`,
  `hit_points_dying`, `repeating_items-other`...). No code copied; the MIT notice is below.

**Trademarks.** Pathfinder is a registered trademark of Paizo Inc. AOTM is not published, endorsed
or approved by Paizo; the name is used only to identify compatibility (Paizo's Community Use
Policy).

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
