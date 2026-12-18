# Fallout 2d20 in AOTM: sources and licences

**What this folder is.** AOTM's own character sheet for the Fallout 2d20 roleplaying game
(`character/sheet.html`, `sheet.css`: a layout written for AOTM, a survivor's field log on paper
and a green-phosphor terminal in the dark; it does not reproduce the official character sheet, the
game's books or any in-game interface), its slot table and roll rule (`rules.json`: 2d20 under
attribute + skill, a critical at or under a tag skill's rank, complications from 20, a difficulty
the player picks, Action Points for the extra successes), the values the game derives
(`src/app/derive.ts`, `fallout`), two invented sample characters (`samples/`) and `icon.png` /
`tile.webp` (a d20 on a terminal screen, drawn for AOTM).

**Only facts and mechanics.** The game is not open content. This folder uses only the names and
numbers needed to play: the seven S.P.E.C.I.A.L. attributes, the seventeen skills with their
attributes, ranks and tags, health, defence, initiative, melee damage bonus, carry weight, damage
resistance (physical, energy, radiation, poison), radiation damage, luck points, caps, level and
XP, perks, traits, weapons, apparel and gear, hunger, thirst, sleep, fatigue and intoxication, and
how a 2d20 test is judged. No text, art, logos, symbols or trade dress of Bethesda Softworks or
Modiphius Entertainment are included; the previous icon and tile (a franchise mascot) were removed.

This is fan material. It is not published, endorsed or approved by Bethesda Softworks, ZeniMax
Media or Modiphius Entertainment. Fallout is a trademark of Bethesda Softworks LLC, a ZeniMax Media
company; the 2d20 system is Modiphius Entertainment's. The names are used here only to say what
the sheet is for.

**Formats read.**
- Foundry VTT's `fallout` system (MIT licence, © Asacolips Projects / Foundry Mods and Paul
  Maskelyne): the field names of its character data (`system.attributes.str.value`,
  `system.health.value`, `system.luckPoints`, `system.radiation`, `system.currency.caps`, skill
  items with `system.value` and `system.tag`, perks, weapons and apparel), and the formulas it
  derives (health, defence, initiative, melee damage, carry weight, next level XP), read for
  interoperability. No code, text or images copied; its compendium content is not used.
- Roll20's "Fallout 2d20" sheet (MIT licence, © Roll20 and the sheet's author): its attribute
  names (`strength_total`, `athletics_total`, `athletics_tag`, `athletics_cs`, `hp`, `rad_damage`,
  `luck_total`, `caps`, the `perks`, `weapons`, `items` and `ammo` sections). No code copied.

**Removed.** The previous `character/sheet.html` and `sheet.css` were a copy of that Roll20 sheet
(with links to its images); they no longer ship.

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

## Foundry VTT `fallout` system (field names and formulas)

MIT License

Copyright (c) 2020 Asacolips Projects / Foundry Mods

Copyright (c) 2023 Paul Maskelyne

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
