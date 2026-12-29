# Daggerheart in AOTM: what this folder holds, and what it does not

**What this folder is.** AOTM's own character sheet for the Daggerheart roleplaying game
(`character/sheet.html`, `sheet.css`: a layout written for AOTM; it does not reproduce the official
character sheet, the game's books, its cards or their look), its slot table for the live table
(`rules.json`, from `scripts/slots-curated/daggerheart.json`), one invented sample character
(`samples/aotm.json`) and `icon.webp` / `tile.webp` (two twelve-sided dice and "2d12", drawn for AOTM: not
the game's logo or art).

**Field names and numbers only.** The sheet is empty for the player to fill in with a character
they already have. It names what a Daggerheart character sheet holds: the six traits (Agility,
Strength, Finesse, Instinct, Presence, Knowledge), level, class, subclass, domains, spellcast trait,
ancestry, community, Evasion, Armor Score and Armor Slots, Hit Points, the Major and Severe damage
thresholds, Stress, Hope, Proficiency, Experiences, features (free text, in the player's own words),
domain cards in the loadout and the vault (a name and the player's own notes), weapons (trait, range,
damage, burden, feature), armor, inventory, gold (handfuls, bags, chest), background and connections. Nothing else: **no rules
text, no card text, no class, ancestry, community or domain descriptions, no lists of the game's
content (classes, domains, cards, weapons, armor, conditions) as data, no logos, no art, no trade
dress.** The Italian labels are AOTM's own translations of those names.

**No dice roller.** AOTM's sheet engine judges rolls by fixed modes (`src/app/roll-eval.ts`); none
fits this game's two-die roll, so the sheet has plain fields and players roll at the table.

**The licence.** Daggerheart's System Reference Document is published under the Darrington Press
Community Gaming License (DPCGL 2.0, https://darringtonpress.com/license/), which is not an open
licence: a digital tool such as AOTM is not one of its permitted formats without the publisher's
written permission. Until that permission exists, nothing from the SRD is used here or served by
AOTM or gm-central.

This is fan material, not published, endorsed or approved by the game's publisher. Daggerheart is
a trademark of its owner; the name is used here only to say what the sheet is for.
