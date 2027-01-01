# Pathfinder 1e in AOTM: sources and licences

**What this folder is.** AOTM's own character sheet for the Pathfinder Roleplaying Game (first
edition): `character/sheet.html` and `sheet.css` (a layout written for AOTM, not a copy of any
other sheet), the slot table and roll rule in `rules.json`, and `icon.png` / `tile.webp` (drawn
for AOTM: a die and the edition, no logo). The name "Pathfinder" says only what the sheet is
compatible with.

**Mechanics.** Ability scores and modifiers, saving throws, the skill list, armour class, combat
maneuvers and the condition names are game mechanics from the *Pathfinder Roleplaying Game
Reference Document*, Open Game Content under the Open Game License 1.0a (below). The AOTM text,
layout and images are not Open Game Content.

**Guided creation and level-up.** `character/data/*.json` (races, classes with their tables, features
and choices, feats with their prerequisites, skills, spells, weapons, armour and gear) is Open Game
Content of the *Pathfinder Roleplaying Game Core Rulebook* as the *Pathfinder Roleplaying Game Reference
Document* publishes it, taken from the open dataset **pf1e-prd-ontorag** (openfantasymap/pf1e-prd-ontorag,
OGL 1.0a, Product Identity removed: no deity, no setting, the prestige class kept as the "Chronicler") by
`scripts/gen-pf1e-creation.mjs`. AOTM's own words in those files (the one-line descriptions of races and
classes, the Italian names, the starting kits, the reading of the prestige classes' requirements as
checks) and the wizard's pages (`src/app/pf1e`) are not Open Game Content. The pages show the notice of
Section 15 below wherever they show that data.

**Formats read.**
- Foundry VTT's `pf1` system: field names of its actor data (`system.abilities.str.value`,
  `system.skills.acr.rank`, class items...), read for interoperability; no code or text copied.
  `src/app/derive.ts` works out what Foundry computes and does not export (modifiers, saves, AC).
- Roll20's "Pathfinder by Roll20" sheet (MIT licence, © Roll20 and the sheet's authors, in
  `roll20-character-sheets`): its attribute names (`hp`, `fortitude`, `acrobatics`,
  `condition_shaken`, `repeating_gear`...) in the slot table and `aliases`. No code copied; the
  MIT notice is below.

**Removed.** The previous `sheet.html` was a saved page of Foundry's pf1 actor sheet (that system's
GPL-3.0 markup, with sample values); it no longer ships. The previous icon was the Pathfinder "P"
logo, a Paizo trademark; it was replaced.

**Trademarks.** Pathfinder is a registered trademark of Paizo Inc. AOTM is not published, endorsed
or approved by Paizo; the name is used only to identify compatibility (Paizo's Community Use
Policy).

---

## Open Game License Version 1.0a

OPEN GAME LICENSE Version 1.0a
The following text is the property of Wizards of the Coast, Inc. and is Copyright 2000 Wizards of the Coast, Inc ("Wizards"). All Rights Reserved.

1. Definitions:
(a)"Contributors" means the copyright and/or trademark owners who have contributed Open Game Content;
(b)"Derivative Material" means copyrighted material including derivative works and translations (including into other computer languages), potation, modification, correction, addition, extension, upgrade, improvement, compilation, abridgment or other form in which an existing work may be recast, transformed or adapted;
(c) "Distribute" means to reproduce, license, rent, lease, sell, broadcast, publicly display, transmit or otherwise distribute;
(d) "Open Game Content" means the game mechanic and includes the methods, procedures, processes and routines to the extent such content does not embody the Product Identity and is an enhancement over the prior art and any additional content clearly identified as Open Game Content by the Contributor, and means any work covered by this License, including translations and derivative works under copyright law, but specifically excludes Product Identity.
(e) "Product Identity" means product and product line names, logos and identifying marks including trade dress; artifacts; creatures characters; stories, storylines, plots, thematic elements, dialogue, incidents, language, artwork, symbols, designs, depictions, likenesses, formats, poses, concepts, themes and graphic, photographic and other visual or audio representations; names and descriptions of characters, spells, enchantments, personalities, teams, personas, likenesses and special abilities; places, locations, environments, creatures, equipment, magical or supernatural abilities or effects, logos, symbols, or graphic designs; and any other trademark or registered trademark clearly identified as Product identity by the owner of the Product Identity, and which specifically excludes the Open Game Content;
(f) "Trademark" means the logos, names, mark, sign, motto, designs that are used by a Contributor to identify itself or its products or the associated products contributed to the Open Game License by the Contributor
(g) "Use", "Used" or "Using" means to use, Distribute, copy, edit, format, modify, translate and otherwise create Derivative Material of Open Game Content.
(h) "You" or "Your" means the licensee in terms of this agreement.

2. The License: This License applies to any Open Game Content that contains a notice indicating that the Open Game Content may only be Used under and in terms of this License. You must affix such a notice to any Open Game Content that you Use. No terms may be added to or subtracted from this License except as described by the License itself. No other terms or conditions may be applied to any Open Game Content distributed using this License.

3. Offer and Acceptance: By Using the Open Game Content You indicate Your acceptance of the terms of this License.

4. Grant and Consideration: In consideration for agreeing to use this License, the Contributors grant You a perpetual, worldwide, royalty-free, non-exclusive license with the exact terms of this License to Use, the Open Game Content.

5. Representation of Authority to Contribute: If You are contributing original material as Open Game Content, You represent that Your Contributions are Your original creation and/or You have sufficient rights to grant the rights conveyed by this License.

6. Notice of License Copyright: You must update the COPYRIGHT NOTICE portion of this License to include the exact text of the COPYRIGHT NOTICE of any Open Game Content You are copying, modifying or distributing, and You must add the title, the copyright date, and the copyright holder's name to the COPYRIGHT NOTICE of any original Open Game Content you Distribute.

7. Use of Product Identity: You agree not to Use any Product Identity, including as an indication as to compatibility, except as expressly licensed in another, independent Agreement with the owner of each element of that Product Identity. You agree not to indicate compatibility or co-adaptability with any Trademark or Registered Trademark in conjunction with a work containing Open Game Content except as expressly licensed in another, independent Agreement with the owner of such Trademark or Registered Trademark. The use of any Product Identity in Open Game Content does not constitute a challenge to the ownership of that Product Identity. The owner of any Product Identity used in Open Game Content shall retain all rights, title and interest in and to that Product Identity.

8. Identification: If you distribute Open Game Content You must clearly indicate which portions of the work that you are distributing are Open Game Content.

9. Updating the License: Wizards or its designated Agents may publish updated versions of this License. You may use any authorized version of this License to copy, modify and distribute any Open Game Content originally distributed under any version of this License.

10. Copy of this License: You MUST include a copy of this License with every copy of the Open Game Content You Distribute.

11. Use of Contributor Credits: You may not market or advertise the Open Game Content using the name of any Contributor unless You have written permission from the Contributor to do so.

12. Inability to Comply: If it is impossible for You to comply with any of the terms of this License with respect to some or all of the Open Game Content due to statute, judicial order, or governmental regulation then You may not Use any Open Game Material so affected.

13. Termination: This License will terminate automatically if You fail to comply with all terms herein and fail to cure such breach within 30 days of becoming aware of the breach. All sublicenses shall survive the termination of this License.

14. Reformation: If any provision of this License is held to be unenforceable, such provision shall be reformed only to the extent necessary to make it enforceable.
15. COPYRIGHT NOTICE

Open Game License v 1.0a Copyright 2000, Wizards of the Coast, Inc.

System Reference Document. Copyright 2000, Wizards of the Coast, Inc.; Authors Jonathan Tweet,
Monte Cook, Skip Williams, based on material by E. Gary Gygax and Dave Arneson.

Pathfinder Roleplaying Game Reference Document. © 2011, Paizo Publishing, LLC; Author: Paizo
Publishing, LLC.

Pathfinder Roleplaying Game Core Rulebook. © 2009, Paizo Publishing, LLC; Author: Jason Bulmahn,
based on material by Jonathan Tweet, Monte Cook, and Skip Williams.

pf1e-prd-ontorag. © 2027, Open Fantasy Maps; a structured rendering of the Open Game Content above.

AOTM Pathfinder 1e character sheet. © 2026, Agents of the Multiverse.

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
