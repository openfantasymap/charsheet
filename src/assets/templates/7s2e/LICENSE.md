# 7th Sea (second edition) in AOTM: what this folder holds, and what it does not

**What this folder is.** AOTM's own character sheet for the 7th Sea roleplaying game, second
edition (`character/sheet.html`, `sheet.css`: a layout written for AOTM; the sheet itself is the
`<charsheet-7s2e>` element in `src/app/seventh/`), a blank Hero (`character/blank.json`), its slot
table for the live table (`rules.json`) and `icon.webp` / `tile.webp`.

**Game terms and numbers only, in our own words.** The sheet is empty for the player to fill in.
It names what a 7th Sea Hero holds: the five Traits (Brawn, Finesse, Resolve, Wits, Panache: 2 to
5), the sixteen Skills (0 to 5, with what ranks 3, 4 and 5 add to a roll), Hero Points, the Death
Spiral (Wounds and Dramatic Wounds), Corruption, Reputation, Wealth, Nation, Religion, languages,
the Arcana (a Virtue and a Hubris), two Backgrounds with their Quirks, Advantages with their cost,
Stories (ending, steps, reward), Sorcery, a Duelist Style, a Secret Society and its Favor, and an
optional ship; and, for the game master, a Villain (Strength, Influence, Villainy) and a Brute Squad
(Strength). The dice follow the game's mechanics: Trait + Skill d10s grouped into Raises
(`src/app/seventh/s7.ts`). The short explanations on the sheet are AOTM's own sentences. **No rules
text, no descriptions, and no lists of the game's options** (Advantages, Backgrounds, Arcana,
Nations, Secret Societies, Sorceries, Duelist Styles, ships) are in these files or anywhere in this
repository. The Italian words are AOTM's own translations of the game's terms, not those of an
Italian edition.

**Options from the book, for its owners.** The sheet's "From the book" buttons list those options
at run time from gm-central's compendium of the ruleset `aotm:7s2e`, only for a reader who owns the
rulebook (gm-central checks the purchase) or who sits at a table whose master owns it and shares it.
A pick writes the option's name and a reference (entry and page) on the sheet, never the book's
text.

7th Sea is a trademark of John Wick Presents (the line is now published by Chaosium Inc.). AOTM is
not affiliated with or endorsed by them.
