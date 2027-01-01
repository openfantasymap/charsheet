#!/usr/bin/env python3
"""Vaesen (Free League), AOTM's sheets: writes src/assets/templates/vaesen/.

    python3 scripts/vaesen/gen_vaesen.py          # writes the files
    python3 scripts/vaesen/gen_vaesen.py --check  # exits 1 when a file differs from what it would write

AOTM's own layout: the game's field names, its numbers and its terms only (attributes, skills,
conditions, the Society's parts), no text of the book, no art, no logo, no fonts of the book. What an
archetype or a talent is comes from the compendium (gm-central, for readers who own the book), never
from here: this repository is public.

Writes: rules.json (roll rule, the Condition push, private fields, the Society team kind, the slot
table), character/sheet.html, character/blank.json, character/template.json, society/sheet.html,
character/creation.json, society/blank.json, society/sheet.css (a copy of character/sheet.css). character/sheet.css,
the icon and the tile (from emblem.svg) are kept by hand.
"""
from __future__ import annotations

import json
import sys
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "src" / "assets" / "templates" / "vaesen"

ATTRS = [
    ("physique", "Physique", "Fisico", "physical"),
    ("precision", "Precision", "Precisione", "physical"),
    ("logic", "Logic", "Logica", "mental"),
    ("empathy", "Empathy", "Empatia", "mental"),
]
SKILLS = {
    "physique": [("agility", "Agility", "Agilità"), ("close_combat", "Close Combat", "Combattimento ravvicinato"), ("force", "Force", "Forza")],
    "precision": [("medicine", "Medicine", "Medicina"), ("ranged_combat", "Ranged Combat", "Combattimento a distanza"), ("stealth", "Stealth", "Furtività")],
    "logic": [("investigation", "Investigation", "Investigazione"), ("learning", "Learning", "Erudizione"), ("vigilance", "Vigilance", "Vigilanza")],
    "empathy": [("inspiration", "Inspiration", "Ispirazione"), ("manipulation", "Manipulation", "Manipolazione"), ("observation", "Observation", "Osservazione")],
}
CONDITIONS = {
    "physical": [("exhausted", "Exhausted", "Esausto"), ("battered", "Battered", "Malconcio"), ("wounded", "Wounded", "Ferito")],
    "mental": [("angry", "Angry", "Arrabbiato"), ("frightened", "Frightened", "Spaventato"), ("hopeless", "Hopeless", "Disperato")],
}
TRACK = {"physical": ("physical", "fisica", "Physical", "Fisiche"), "mental": ("mental", "mentale", "Mental", "Mentali")}
BROKEN = {"physical": ("Broken (physical)", "A pezzi (fisico)"), "mental": ("Broken (mental)", "A pezzi (mentale)")}

TALENTS, RELATIONS, EQUIPMENT, WEAPONS, INJURIES = 6, 5, 10, 4, 4
UPGRADES = {"facilities": 8, "contacts": 6, "personnel": 6}
THREATS = 4

# what only the character's player and the game master see (visibility.ts), and the game master alone
PRIVATE = {
    # per kind of sheet: the character's are its player's and the game master's, the Society's threats the master's
    "character": {"owner": ["system.trauma", "system.dark_secret", "system.relationships"]},
    "society": {"gm": ["system.threats"]},
    # their names, for the party page's house rule ("trauma, dark secret, relationships")
    "labels": {"system.trauma": {"en": "trauma", "it": "trauma"}, "system.dark_secret": {"en": "dark secret", "it": "segreto oscuro"},
               "system.relationships": {"en": "relationships", "it": "legami"}, "system.threats": {"en": "the Society's threats", "it": "le minacce della Società"}},
}


def w(en: str, it: str) -> dict:
    return {"en": en, "it": it}


def lang(en: str, it: str) -> str:
    return f'<span class="l-en">{escape(en)}</span><span class="l-it">{escape(it)}</span>'


def toggle(path: str, en: str, it: str, cls: str = "vs-tog") -> str:
    """One toggle per language (the page's shows), as the 5e sheet does: both write the same field. No state icon
    (only some of the game's Condition names have one: all or none)."""
    return (f'<charsheet-toggle class="{cls} l-en" field="{path}" label="{escape(en)}" icon="none"></charsheet-toggle>'
            f'<charsheet-toggle class="{cls} l-it" field="{path}" label="{escape(it)}" icon="none"></charsheet-toggle>')


def field(path: str, cls: str = "") -> str:
    c = f' class="{cls}"' if cls else ""
    return f'<charsheet-field{c} field="{path}"></charsheet-field>'


def attr_path(a: str) -> str:
    return f"system.attributes.{a}.value"


def skill_path(s: str) -> str:
    return f"system.skills.{s}.value"


def roll_button(pool: str, en: str, it: str, track: str = "", cls: str = "vs-roll") -> str:
    cond = f' condition="{track}"' if track else ""
    return (f'<charsheet-rollable pool="{pool}" dice="d6" label="true"{cond}>'
            f'<button type="button" class="{cls}"><span class="material-icons" aria-hidden="true">casino</span>{lang(en, it)}</button></charsheet-rollable>')


# ---------------------------------------------------------------------------------------------- rules.json

def rules() -> dict:
    tracks = {}
    for t, conds in CONDITIONS.items():
        tracks[t] = {
            "label": w(TRACK[t][0], TRACK[t][1]),
            "attributes": [attr_path(a) for a, _, _, tr in ATTRS if tr == t],
            "conditions": [{"at": f"system.conditions.{k}", "label": w(en, it)} for k, en, it in conds],
            "broken": {"at": f"system.conditions.broken_{t}", "label": w(*BROKEN[t])},
        }
    slots = []
    for t, conds in CONDITIONS.items():
        for k, en, _ in conds:
            slots.append({"id": f"conditions.{k}", "label": en, "kind": "flag", "group": f"{TRACK[t][2]} conditions",
                          "control": "player", "at": {"aotm": f"system.conditions.{k}"}})
        slots.append({"id": f"conditions.broken-{t}", "label": BROKEN[t][0], "kind": "flag", "group": f"{TRACK[t][2]} conditions",
                      "control": "player", "at": {"aotm": f"system.conditions.broken_{t}"}})
    slots.append({"id": "values.resources", "label": "Resources", "kind": "counter", "group": "Resources", "min": 0, "max": 8,
                  "control": "master", "at": {"aotm": "system.resources.value"}})
    slots.append({"id": "experience", "label": "Experience", "kind": "counter", "group": "Experience", "min": 0,
                  "control": "master", "at": {"aotm": "system.xp.value"}})
    for a, aen, _, _ in ATTRS:
        for s, sen, _ in SKILLS[a]:
            slots.append({"id": f"roll.{s.replace('_', '-')}", "label": sen, "kind": "rollable", "group": aen, "dice": "pool:d6>=6",
                          "at": {"aotm": attr_path(a)}, "plus": {"aotm": skill_path(s)}})
    for a, aen in (("logic", "Logic"), ("empathy", "Empathy")):
        slots.append({"id": f"roll.fear-{a}", "label": f"Fear test ({aen})", "kind": "rollable", "group": "Fear", "dice": "pool:d6>=6",
                      "at": {"aotm": attr_path(a)}, "plus": {"aotm": "system.fear.company"}})
    slots.append({"id": "roll.resources", "label": "Resources test", "kind": "rollable", "group": "Resources", "dice": "pool:d6>=6",
                  "at": {"aotm": "system.resources.value"}})
    society = {
        "label": w("Society", "Società"),
        "create": w("New Society", "Nuova Società"),
        "add": w("Add the party’s Society", "Aggiungi la Società del gruppo"),
        "another": w("Add another Society", "Aggiungi un’altra Società"),
        "about": w("The Society: the secret society the characters belong to and its headquarters, one sheet the whole party shares. "
                   "Everyone seated sees it; the master edits it, and the players too if the master allows. The threats are the master’s alone.",
                   "La Società: la società segreta a cui appartengono i personaggi e il suo quartier generale, una scheda che tutto il gruppo condivide. "
                   "La vede chi è seduto al tavolo; la modifica il master, e anche i giocatori se il master lo consente. Le minacce sono solo del master."),
        "newName": w("The Society", "La Società"),
        "icon": "castle",
        "roster": {
            "title": w("Members", "Membri"),
            "lede": w("The party’s characters in the Society, each with a role (or none).", "I personaggi del gruppo nella Società, ognuno con un ruolo (o nessuno)."),
            "station": w("Role", "Ruolo"),
            "none": w("no role yet", "ancora nessun ruolo"),
        },
        "labels": {
            "system.hq.name": w("Headquarters", "Quartier generale"),
            "system.hq.location": w("Where", "Dove"),
            "system.development": w("Development points", "Punti sviluppo"),
            "system.creed": w("Creed", "Credo"),
            "system.upgrades.facilities": w("Facilities", "Strutture"),
            "system.upgrades.contacts": w("Contacts", "Contatti"),
            "system.upgrades.personnel": w("Personnel", "Personale"),
            "system.threats": w("Threats (the master’s)", "Minacce (del master)"),
            "system.notes": w("Notes", "Note"),
        },
        "slots": [
            {"id": "tracks.development", "label": w("Development points", "Punti sviluppo"), "kind": "counter", "min": 0,
             "at": {"aotm": "system.development.value"}},
        ],
    }
    return {
        "_about": "Written by scripts/vaesen/gen_vaesen.py: edit that, not this file. Vaesen (Free League): the game's field names, "
                  "numbers and terms only; what archetypes and talents are comes from the compendium (gm-central) at run time.",
        "version": "1.0",
        "name": "Vaesen",
        "base": "Year Zero d6 pool",
        # gm-central's ruleset for this sheet (scripts/aotm_systems.py there): the editors' gmc:vaesen, not aotm:vaesen
        "ruleset": "gmc:vaesen",
        "sheetDark": "tuned",
        "rules": {"roll": {"default": {
            "mode": "pool", "threshold": 6, "dialog": "before",
            "push": {"label": w("Push the roll", "Forza il tiro"), "onPush": "condition", "penalty": True, "tracks": tracks},
        }}},
        "private": PRIVATE,
        "tabula": {},
        "teams": {"society": society},
        "characterCreation": {"mode": "internal", "types": ["character"]},
        "slots": slots,
        "slotsChecked": "scripts/vaesen/gen_vaesen.py",
    }


# ---------------------------------------------------------------------------------------------- character sheet

def character_sheet() -> str:
    o = []
    add = o.append
    add("<!-- Vaesen (Free League), character sheet: AOTM's own layout, the game's field names, numbers and terms only (no text of\n"
        "     the book). Written by scripts/vaesen/gen_vaesen.py: edit that, not this file. What an archetype or a talent does is in\n"
        "     the book (the compendium, for who owns it). Parts marked visibility=\"owner\" are the player's and the game master's only. -->")
    add('<div class="vs" data-vs-sheet="character">')
    add('  <header class="vs-head">')
    add('    <figure class="vs-portrait"><charsheet-image field="img"></charsheet-image></figure>')
    add('    <div class="vs-id">')
    add(f'      <p class="vs-kicker">{lang("Vaesen · a member of the Society", "Vaesen · membro della Società")}</p>')
    add(f'      <p class="vs-name">{field("name")}</p>')
    add('      <dl class="vs-who">')
    for path, en, it, cls in (("system.archetype", "Archetype", "Archetipo", "vs-wide"), ("system.age_group", "Age group", "Fascia d’età", ""),
                              ("system.age", "Age", "Età", "vs-num"), ("system.key_attribute", "Key attribute", "Caratteristica chiave", ""),
                              ("system.key_skill", "Key skill", "Abilità chiave", "")):
        add(f'        <div class="vs-who-item {cls}"><dt>{lang(en, it)}</dt><dd>{field(path)}</dd></div>')
    add('      </dl>')
    add('    </div>')
    add('  </header>')
    how_en = ("Tap a value to type it (attributes 2–5, skills 0–5). To roll, tap a skill's name (the button with the die): "
              "you roll its attribute + skill in six-sided dice, a die less for each Condition of that kind; every 6 is a success. "
              "In the dialog use + and − to add dice (your Advantage: +2, a helpful item's bonus) or take them away, then roll; after the roll you may push it once, "
              "at the cost of a Condition (it is marked here for you).")
    how_it = ("Tocca un valore per scriverlo (caratteristiche 2–5, abilità 0–5). Per tirare, tocca il nome di un’abilità (il pulsante con il dado): "
              "tiri caratteristica + abilità in dadi a sei facce, un dado in meno per ogni Condizione di quel tipo; ogni 6 è un successo. "
              "Nella finestra usa + e − per aggiungere dadi (il tuo Vantaggio: +2, il bonus di un oggetto utile) o toglierli, poi tira; dopo il tiro puoi forzarlo una volta, "
              "al costo di una Condizione (te la segniamo qui).")
    read_en = ("To roll, tap a skill's name (the button with the die): attribute + skill in six-sided dice, a die less for each "
               "Condition of that kind; every 6 is a success.")
    read_it = ("Per tirare, tocca il nome di un’abilità (il pulsante con il dado): caratteristica + abilità in dadi a sei facce, un dado in meno "
               "per ogni Condizione di quel tipo; ogni 6 è un successo.")
    add(f'  <p class="vs-how vs-how-edit">{lang(how_en, how_it)}</p>')
    add(f'  <p class="vs-how vs-how-read">{lang(read_en, read_it)}</p>')

    # attributes and skills
    add('  <section class="vs-sec" aria-labelledby="vs-attrs-h">')
    add(f'    <h3 id="vs-attrs-h">{lang("Attributes and skills", "Caratteristiche e abilità")}<span class="vs-hint">{lang("attribute 2–5 · skill 0–5 · tap a skill to roll", "caratteristica 2–5 · abilità 0–5 · tocca un’abilità per tirare")}</span></h3>')
    add('    <div class="vs-attrs">')
    for a, aen, ait, tr in ATTRS:
        add(f'      <div class="vs-attr vs-attr-{a}" data-track="{tr}">')
        add(f'        <div class="vs-attr-head"><span class="vs-attr-name">{lang(aen, ait)}</span><span class="vs-attr-val">{field(attr_path(a))}</span></div>')
        add(f'        <p class="vs-attr-track">{lang(f"{TRACK[tr][2]} Conditions count here", f"Qui contano le Condizioni {TRACK[tr][3].lower()}")}</p>')
        add('        <ul class="vs-skills">')
        for s, sen, sit in SKILLS[a]:
            add(f'          <li class="vs-skill" data-skill="{s}">{roll_button(attr_path(a) + " + " + skill_path(s), sen, sit, tr)}<span class="vs-skill-val">{field(skill_path(s))}</span></li>')
        add('        </ul>')
        add('      </div>')
    add('    </div>')
    add('  </section>')

    # conditions
    add('  <section class="vs-sec" aria-labelledby="vs-cond-h">')
    add(f'    <h3 id="vs-cond-h">{lang("Conditions", "Condizioni")}<span class="vs-hint">{lang("each marked Condition: −1 die on rolls of its kind", "ogni Condizione segnata: −1 dado ai tiri del suo tipo")}</span></h3>')
    add('    <div class="vs-conds">')
    for t, conds in CONDITIONS.items():
        te, ti = TRACK[t][2], TRACK[t][3]
        which = ("Physique and Precision" if t == "physical" else "Logic and Empathy", "Fisico e Precisione" if t == "physical" else "Logica ed Empatia")
        add(f'      <div class="vs-cond vs-cond-{t}">')
        add(f'        <p class="vs-label">{lang(te, ti)} <span class="vs-small">{lang("· " + which[0], "· " + which[1])}</span></p>')
        add('        <div class="vs-toggles">')
        for k, en, it in conds:
            add(f'          {toggle(f"system.conditions.{k}", en, it)}')
        add(f'          {toggle(f"system.conditions.broken_{t}", "Broken", "A pezzi", "vs-tog vs-broken")}')
        add('        </div>')
        add('      </div>')
    add('    </div>')
    add(f'    <p class="vs-legend">{lang("All three marked and another one comes: Broken. A push costs a Condition of the roll’s kind.", "Tutte e tre segnate e ne arriva un’altra: A pezzi. Forzare costa una Condizione del tipo del tiro.")}</p>')
    add('  </section>')

    # resources, xp, fear, advantage
    add('  <section class="vs-sec" aria-labelledby="vs-res-h">')
    add(f'    <h3 id="vs-res-h">{lang("Resources, Fear, Advantage", "Risorse, Paura, Vantaggio")}</h3>')
    add('    <div class="vs-boxes">')
    add(f'      <div class="vs-box"><p class="vs-label">{lang("Resources", "Risorse")} <span class="vs-small">1–8</span></p><span class="vs-big">{field("system.resources.value")}</span>'
        f'{roll_button("system.resources.value", "Resources test", "Prova di Risorse", "", "vs-roll vs-roll-wide")}</div>')
    add(f'      <div class="vs-box"><p class="vs-label">{lang("Experience", "Esperienza")}</p><span class="vs-big">{field("system.xp.value")}</span>'
        f'<p class="vs-small">{lang("spent on skills and talents", "si spende in abilità e talenti")}</p></div>')
    add('      <div class="vs-box vs-fear">')
    add(f'        <p class="vs-label">{lang("Fear test", "Prova di Paura")}</p>')
    add(f'        <p class="vs-small">{lang("Logic or Empathy, +1 die for each player character with you (up to +3).", "Logica o Empatia, +1 dado per ogni personaggio giocante con te (fino a +3).")}</p>')
    add(f'        <p class="vs-inline"><span class="vs-label">{lang("Characters with you", "Personaggi con te")}</span> {field("system.fear.company", "vs-small-num")}</p>')
    add(f'        <div class="vs-pair">{roll_button(attr_path("logic") + " + system.fear.company", "With Logic", "Con Logica", "mental")}'
        f'{roll_button(attr_path("empathy") + " + system.fear.company", "With Empathy", "Con Empatia", "mental")}</div>')
    add('      </div>')
    add('      <div class="vs-box vs-adv">')
    add(f'        <p class="vs-label">{lang("Advantage", "Vantaggio")} <span class="vs-small">{lang("+2 dice, once per session", "+2 dadi, una volta a sessione")}</span></p>')
    add(f'        <p class="vs-text">{field("system.advantage.what")}</p>')
    add(f'        {toggle("system.advantage.used", "Used this session", "Usato in questa sessione")}')
    add('      </div>')
    add('    </div>')
    add('  </section>')

    # who they are
    add('  <section class="vs-sec" aria-labelledby="vs-story-h">')
    add(f'    <h3 id="vs-story-h">{lang("Who they are", "Chi è")}</h3>')
    add('    <dl class="vs-story">')
    add(f'      <div><dt>{lang("Motivation", "Motivazione")}</dt><dd>{field("system.motivation")}</dd></div>')
    add(f'      <div><dt>{lang("Memento", "Cimelio")}</dt><dd>{field("system.memento")}</dd></div>')
    add(f'      <div class="vs-private" visibility="owner"><dt>{lang("Trauma", "Trauma")} <span class="vs-small">{lang("how you gained the Sight", "come hai ottenuto la Vista")}</span></dt><dd>{field("system.trauma")}</dd></div>')
    add(f'      <div class="vs-private" visibility="owner"><dt>{lang("Dark secret", "Segreto oscuro")}</dt><dd>{field("system.dark_secret")}</dd></div>')
    add('    </dl>')
    add('  </section>')

    # relationships
    add('  <section class="vs-sec vs-private" visibility="owner" aria-labelledby="vs-rel-h">')
    add(f'    <h3 id="vs-rel-h">{lang("Relationships", "Legami")}<span class="vs-hint">{lang("one line for each other player character", "una riga per ogni altro personaggio giocante")}</span></h3>')
    add('    <div class="vs-table vs-rel">')
    add(f'      <div class="vs-tr vs-th"><span>{lang("Player character", "Personaggio")}</span><span>{lang("What they are to you", "Cosa è per te")}</span></div>')
    for i in range(RELATIONS):
        add(f'      <div class="vs-tr"><span data-l="Character">{field(f"system.relationships.{i}.who")}</span><span data-l="Relationship">{field(f"system.relationships.{i}.what")}</span></div>')
    add('    </div>')
    add('  </section>')

    # talents
    add('  <section class="vs-sec" aria-labelledby="vs-tal-h">')
    add(f'    <h3 id="vs-tal-h">{lang("Talents", "Talenti")}<span class="vs-hint">{lang("in your own words: what each does is in the book", "con parole tue: cosa fa ognuno è nel manuale")}</span></h3>')
    add('    <div class="vs-table vs-tal">')
    add(f'      <div class="vs-tr vs-th"><span>{lang("Talent", "Talento")}</span><span>{lang("Notes", "Note")}</span></div>')
    for i in range(TALENTS):
        add(f'      <div class="vs-tr"><span data-l="Talent">{field(f"system.talents.{i}.name")}</span><span data-l="Notes">{field(f"system.talents.{i}.notes")}</span></div>')
    add('    </div>')
    add('  </section>')

    # weapons
    add('  <section class="vs-sec" aria-labelledby="vs-wpn-h">')
    add(f'    <h3 id="vs-wpn-h">{lang("Weapons", "Armi")}</h3>')
    add('    <div class="vs-table vs-wpn">')
    add(f'      <div class="vs-tr vs-th"><span>{lang("Weapon", "Arma")}</span><span>{lang("Damage", "Danno")}</span><span>{lang("Range", "Gittata")}</span><span>{lang("Bonus", "Bonus")}</span><span>{lang("Notes", "Note")}</span></div>')
    for i in range(WEAPONS):
        add(f'      <div class="vs-tr"><span data-l="Weapon">{field(f"system.weapons.{i}.name")}</span><span data-l="Damage">{field(f"system.weapons.{i}.damage")}</span>'
            f'<span data-l="Range">{field(f"system.weapons.{i}.range")}</span><span data-l="Bonus">{field(f"system.weapons.{i}.bonus")}</span><span data-l="Notes">{field(f"system.weapons.{i}.notes")}</span></div>')
    add('    </div>')
    add('  </section>')

    # equipment
    add('  <section class="vs-sec" aria-labelledby="vs-eq-h">')
    add(f'    <h3 id="vs-eq-h">{lang("Equipment", "Equipaggiamento")}<span class="vs-hint">{lang("a bonus is extra dice when the item helps", "un bonus sono dadi in più quando l’oggetto aiuta")}</span></h3>')
    add('    <div class="vs-table vs-eq">')
    add(f'      <div class="vs-tr vs-th"><span>{lang("Item", "Oggetto")}</span><span>{lang("Bonus", "Bonus")}</span></div>')
    for i in range(EQUIPMENT):
        add(f'      <div class="vs-tr"><span data-l="Item">{field(f"system.equipment.{i}.name")}</span><span data-l="Bonus">{field(f"system.equipment.{i}.bonus")}</span></div>')
    add('    </div>')
    add('  </section>')

    # critical injuries
    add('  <section class="vs-sec" aria-labelledby="vs-inj-h">')
    add(f'    <h3 id="vs-inj-h">{lang("Critical injuries", "Ferite critiche")}<span class="vs-hint">{lang("physical or mental, rolled on the D66 table", "fisiche o mentali, tirate sulla tabella D66")}</span></h3>')
    add('    <div class="vs-table vs-inj">')
    add(f'      <div class="vs-tr vs-th"><span>D66</span><span>{lang("Injury", "Ferita")}</span><span>{lang("Lethal", "Letale")}</span><span>{lang("Time limit", "Tempo limite")}</span><span>{lang("Effect", "Effetto")}</span></div>')
    for i in range(INJURIES):
        add(f'      <div class="vs-tr"><span data-l="D66">{field(f"system.injuries.{i}.d66")}</span><span data-l="Injury">{field(f"system.injuries.{i}.name")}</span>'
            f'<span data-l="Lethal">{field(f"system.injuries.{i}.lethal")}</span><span data-l="Time limit">{field(f"system.injuries.{i}.time")}</span><span data-l="Effect">{field(f"system.injuries.{i}.effect")}</span></div>')
    add('    </div>')
    add('  </section>')

    # insight, affliction, notes
    add('  <section class="vs-sec" aria-labelledby="vs-ins-h">')
    add(f'    <h3 id="vs-ins-h">{lang("Insights, Afflictions, notes", "Intuizioni, Afflizioni, note")}</h3>')
    add('    <dl class="vs-story">')
    add(f'      <div><dt>{lang("Insights", "Intuizioni")}</dt><dd>{field("system.insights")}</dd></div>')
    add(f'      <div><dt>{lang("Afflictions", "Afflizioni")}</dt><dd>{field("system.afflictions")}</dd></div>')
    add(f'      <div class="vs-wide"><dt>{lang("Notes", "Note")}</dt><dd>{field("system.notes")}</dd></div>')
    add('    </dl>')
    add('  </section>')
    add(f'  <p class="vs-credit">{lang("Vaesen is a game by Free League Publishing. This sheet is AOTM’s own layout; the game’s rules are in its book.", "Vaesen è un gioco di Free League Publishing. Questa scheda è un’impaginazione di AOTM; le regole del gioco sono nel suo manuale.")}</p>')
    add('</div>')
    return "\n".join(o) + "\n"


# ---------------------------------------------------------------------------------------------- the Society

def society_sheet() -> str:
    o = []
    add = o.append
    add("<!-- Vaesen (Free League), the Society: one sheet for the whole party (a team sheet, core/team_views.py). AOTM's own\n"
        "     layout, field names and numbers only. The upgrades are the party's own words (their costs and prerequisites are\n"
        "     in the book). The threats are the game master's alone (visibility=\"gm\"). Written by scripts/vaesen/gen_vaesen.py. -->")
    add('<div class="vs vs-society" data-team-kind="society">')
    add('  <header class="vs-head vs-head-soc">')
    add('    <div class="vs-id">')
    add(f'      <p class="vs-kicker">{lang("The Society · a sheet for the whole party", "La Società · una scheda per tutto il gruppo")}</p>')
    add(f'      <p class="vs-name">{field("name")}</p>')
    add('      <dl class="vs-who">')
    add(f'        <div class="vs-who-item vs-wide"><dt>{lang("Headquarters", "Quartier generale")}</dt><dd>{field("system.hq.name")}</dd></div>')
    add(f'        <div class="vs-who-item vs-wide"><dt>{lang("Where", "Dove")}</dt><dd>{field("system.hq.location")}</dd></div>')
    add('      </dl>')
    add('    </div>')
    add('    <div class="vs-dev">')
    add(f'      <p class="vs-label">{lang("Development points", "Punti sviluppo")}</p>')
    add(f'      <span class="vs-big">{field("system.development.value")}</span>')
    add(f'      <p class="vs-small">{lang("earned after each mystery, spent on upgrades", "si guadagnano dopo ogni mistero, si spendono in migliorie")}</p>')
    add('    </div>')
    add('  </header>')
    add(f'  <p class="vs-how vs-how-edit">{lang("Tap a value to type it. Write each upgrade the party buys under its kind, with what it cost and what it needed first.", "Tocca un valore per scriverlo. Scrivi ogni miglioria che il gruppo compra sotto il suo tipo, con quanto è costata e cosa richiedeva prima.")}</p>')
    add(f'  <p class="vs-how vs-how-read">{lang("The party’s Society: its headquarters, its upgrades and its creed.", "La Società del gruppo: il suo quartier generale, le sue migliorie e il suo credo.")}</p>')
    add('  <section class="vs-sec" aria-labelledby="vs-creed-h">')
    add(f'    <h3 id="vs-creed-h">{lang("Creed", "Credo")}</h3>')
    add(f'    <p class="vs-text vs-creed">{field("system.creed")}</p>')
    add('  </section>')
    kinds = {"facilities": ("Facilities", "Strutture", "rooms and buildings of the headquarters", "stanze ed edifici del quartier generale"),
             "contacts": ("Contacts", "Contatti", "people outside who help", "persone fuori che aiutano"),
             "personnel": ("Personnel", "Personale", "people who work at the headquarters", "persone che lavorano al quartier generale")}
    for k, n in UPGRADES.items():
        en, it, hen, hit = kinds[k]
        add(f'  <section class="vs-sec" aria-labelledby="vs-up-{k}-h">')
        add(f'    <h3 id="vs-up-{k}-h">{lang(en, it)}<span class="vs-hint">{lang(hen, hit)}</span></h3>')
        add(f'    <div class="vs-table vs-up">')
        add(f'      <div class="vs-tr vs-th"><span>{lang("Upgrade", "Miglioria")}</span><span>{lang("Cost", "Costo")}</span><span>{lang("Needs first", "Richiede prima")}</span><span>{lang("Notes", "Note")}</span></div>')
        for i in range(n):
            base = f"system.upgrades.{k}.{i}"
            add(f'      <div class="vs-tr"><span data-l="Upgrade">{field(base + ".name")}</span><span data-l="Cost">{field(base + ".cost")}</span>'
                f'<span data-l="Needs first">{field(base + ".prerequisite")}</span><span data-l="Notes">{field(base + ".notes")}</span></div>')
        add('    </div>')
        add('  </section>')
    add('  <section class="vs-sec vs-private" visibility="gm" aria-labelledby="vs-thr-h">')
    add(f'    <h3 id="vs-thr-h">{lang("Threats", "Minacce")}<span class="vs-hint">{lang("the master’s notes: the players never see them", "gli appunti del master: i giocatori non li vedono mai")}</span></h3>')
    add('    <div class="vs-table vs-thr">')
    add(f'      <div class="vs-tr vs-th"><span>{lang("Threat", "Minaccia")}</span><span>{lang("Notes", "Note")}</span></div>')
    for i in range(THREATS):
        add(f'      <div class="vs-tr"><span data-l="Threat">{field(f"system.threats.{i}.name")}</span><span data-l="Notes">{field(f"system.threats.{i}.notes")}</span></div>')
    add('    </div>')
    add('  </section>')
    add('  <section class="vs-sec" aria-labelledby="vs-snotes-h">')
    add(f'    <h3 id="vs-snotes-h">{lang("Notes", "Note")}</h3>')
    add(f'    <p class="vs-text">{field("system.notes")}</p>')
    add('  </section>')
    add(f'  <p class="vs-credit">{lang("Vaesen is a game by Free League Publishing. This sheet is AOTM’s own layout; the game’s rules are in its book.", "Vaesen è un gioco di Free League Publishing. Questa scheda è un’impaginazione di AOTM; le regole del gioco sono nel suo manuale.")}</p>')
    add('</div>')
    return "\n".join(o) + "\n"


# ---------------------------------------------------------------------------------------------- blank sheets

def rows(n: int, keys: list[str]) -> dict:
    return {str(i): {k: "" for k in keys} for i in range(n)}


def blank_character() -> dict:
    return {
        "_about": "A new Vaesen character (\"New character → Blank sheet\"): field names only, empty; attributes at 2, skills at 0, no Condition. "
                  "Written by scripts/vaesen/gen_vaesen.py.",
        "type": "character",
        "system": {
            "archetype": "", "age_group": "", "age": "", "key_attribute": "", "key_skill": "",
            "attributes": {a: {"value": 2} for a, *_ in ATTRS},
            "skills": {s: {"value": 0} for a, *_ in ATTRS for s, *_ in SKILLS[a]},
            "conditions": {**{k: False for t in CONDITIONS.values() for k, *_ in t}, "broken_physical": False, "broken_mental": False},
            "resources": {"value": ""}, "xp": {"value": 0},
            "fear": {"company": 0},
            "advantage": {"what": "", "used": False},
            "motivation": "", "memento": "", "trauma": "", "dark_secret": "",
            "relationships": rows(RELATIONS, ["who", "what"]),
            "talents": rows(TALENTS, ["name", "notes"]),
            "weapons": rows(WEAPONS, ["name", "damage", "range", "bonus", "notes"]),
            "equipment": rows(EQUIPMENT, ["name", "bonus"]),
            "injuries": rows(INJURIES, ["d66", "name", "lethal", "time", "effect"]),
            "insights": "", "afflictions": "", "notes": "",
        },
    }


def blank_society() -> dict:
    return {
        "_about": "The party's Society as it starts (core/team_views.py makes it from the party page): field names only, empty for the party to fill in. "
                  "Written by scripts/vaesen/gen_vaesen.py.",
        "type": "society",
        "system": {
            "hq": {"name": "", "location": ""},
            "development": {"value": 0},
            "creed": "",
            "upgrades": {k: rows(n, ["name", "cost", "prerequisite", "notes"]) for k, n in UPGRADES.items()},
            "threats": rows(THREATS, ["name", "notes"]),
            "notes": "",
        },
    }


def template_character() -> dict:
    """The guided creation's sample actor (systems.json lists a guided sheet when it has one): the blank sheet."""
    b = blank_character()
    b["_about"] = "The guided creation's starting actor (src/app/vaesen): the blank sheet. Written by scripts/vaesen/gen_vaesen.py."
    b["name"] = ""
    b["game"] = "vaesen"
    return b


AGE_GROUPS = [("young", "Young", "Giovane", "17–25", 15, 10), ("middle", "Middle-aged", "Di mezza età", "26–50", 14, 12), ("old", "Old", "Anziano", "51+", 13, 14)]

STEPS = {
    "archetype": (("Archetype", "Archetipo"),
                  ("Who your character was before the Sight found them. Each archetype names a key attribute and a key skill: those two may go one "
                   "higher than the others. The archetypes come from the Vaesen book in your library.",
                   "Chi era il tuo personaggio prima che la Vista lo trovasse. Ogni archetipo indica una caratteristica chiave e un’abilità chiave: quelle "
                   "due possono salire di uno più delle altre. Gli archetipi vengono dal manuale di Vaesen nella tua libreria.")),
    "age": (("Age group", "Fascia d’età"),
            ("Your age group sets your points: the young have more for attributes, the old more for skills.",
             "La fascia d’età fissa i tuoi punti: i giovani ne hanno di più per le caratteristiche, gli anziani per le abilità.")),
    "attributes": (("Attributes", "Caratteristiche"),
                   ("Share your attribute points among the four attributes. Each starts at 2 and goes up to 4; your key attribute up to 5. "
                    "An attribute is the number of dice you start every roll with.",
                    "Distribuisci i punti caratteristica tra le quattro caratteristiche. Ognuna parte da 2 e arriva a 4; la caratteristica chiave fino a 5. "
                    "Una caratteristica è il numero di dadi con cui parte ogni tiro.")),
    "skills": (("Skills", "Abilità"),
               ("Share your skill points among the twelve skills: up to 2 each, your key skill up to 3. A roll is attribute + skill in six-sided dice; "
                "every 6 is a success.",
                "Distribuisci i punti abilità tra le dodici abilità: fino a 2 ciascuna, l’abilità chiave fino a 3. Un tiro è caratteristica + abilità "
                "in dadi a sei facce; ogni 6 è un successo.")),
    "talent": (("Talent", "Talento"),
               ("Pick one talent of your archetype. What it does is in the book: the sheet keeps its name, and a line for your own notes.",
                "Scegli un talento del tuo archetipo. Cosa fa è nel manuale: la scheda ne tiene il nome, e una riga per i tuoi appunti.")),
    "resources": (("Resources", "Risorse"),
                  ("How much money and standing you have, from 1 to 8. Your archetype gives the range to choose in.",
                   "Quanto denaro e prestigio hai, da 1 a 8. Il tuo archetipo indica l’intervallo in cui scegliere.")),
    "hooks": (("Motivation, trauma, secret", "Motivazione, trauma, segreto"),
              ("Why your character hunts vaesen, how they gained the Sight (their trauma) and what they hide (their dark secret). "
               "The trauma and the dark secret are private: only you and the game master see them.",
               "Perché il tuo personaggio dà la caccia ai vaesen, come ha ottenuto la Vista (il suo trauma) e cosa nasconde (il suo segreto oscuro). "
               "Il trauma e il segreto oscuro sono privati: li vedete solo tu e il master.")),
    "relationships": (("Relationships", "Legami"),
                      ("One line for each other player character: who they are to you. Private: only you and the game master see them.",
                       "Una riga per ogni altro personaggio giocante: cosa è per te. Privati: li vedete solo tu e il master.")),
    "memento": (("Memento", "Cimelio"),
                ("A small object your character carries and would never give away.",
                 "Un piccolo oggetto che il tuo personaggio porta con sé e non cederebbe mai.")),
    "gear": (("Equipment", "Equipaggiamento"),
             ("What your character carries. Your archetype's list in the book says what you may choose; a bonus is extra dice when the item helps.",
              "Cosa porta con sé il tuo personaggio. L’elenco del tuo archetipo nel manuale dice cosa puoi scegliere; un bonus sono dadi in più quando l’oggetto aiuta.")),
    "name": (("Name", "Nome"),
             ("Your character's name and age in years.", "Il nome del tuo personaggio e la sua età in anni.")),
    "summary": (("Summary", "Riepilogo"),
                ("Check your character, then create it. Everything can still be changed on the sheet.",
                 "Controlla il tuo personaggio, poi crealo. Sulla scheda potrai ancora cambiare tutto.")),
}


def creation() -> dict:
    return {
        "_about": "Vaesen's guided creation (src/app/vaesen, the route create/vaesen/character): the book's steps, the game's numbers and its terms; "
                  "the archetypes and talents come from the compendium (gm-central) at run time. Written by scripts/vaesen/gen_vaesen.py.",
        "wizard": "vaesen",
        # compendium-ref.ts refs (gm-central's compendium; the wizard adds fields=true: key attribute and skill, a talent's archetype)
        "compendium": {"ruleset": "vaesen", "archetypes": "compendium:vaesen?class=Archetype", "talents": "compendium:vaesen?class=Talent"},
        "attributes": [{"key": a, "label": w(en, it), "track": tr} for a, en, it, tr in ATTRS],
        "skills": [{"key": s, "attribute": a, "label": w(en, it)} for a, *_ in ATTRS for s, en, it in SKILLS[a]],
        "ageGroups": [{"key": k, "label": w(en, it), "years": w(y + " years", y + " anni"), "attributePoints": ap, "skillPoints": sp}
                      for k, en, it, y, ap, sp in AGE_GROUPS],
        "limits": {"attribute": {"min": 2, "max": 4, "keyMax": 5}, "skill": {"min": 0, "max": 2, "keyMax": 3}},
        "resources": {"min": 1, "max": 8},
        "relationships": {"rows": 3, "max": RELATIONS},
        "gear": {"rows": 3, "max": EQUIPMENT},
        "sequence": list(STEPS),
        "steps": {k: {"title": w(*t), "intro": w(*i)} for k, (t, i) in STEPS.items()},
    }


def dump(o) -> str:
    return json.dumps(o, ensure_ascii=False, indent=1) + "\n"


def files() -> dict[Path, str]:
    return {
        ROOT / "rules.json": dump(rules()),
        ROOT / "character" / "sheet.html": character_sheet(),
        ROOT / "character" / "blank.json": dump(blank_character()),
        ROOT / "character" / "template.json": dump(template_character()),
        ROOT / "character" / "creation.json": dump(creation()),
        ROOT / "society" / "sheet.html": society_sheet(),
        ROOT / "society" / "blank.json": dump(blank_society()),
        # the Society shares the character's stylesheet (kept by hand in character/sheet.css)
        ROOT / "society" / "sheet.css": (ROOT / "character" / "sheet.css").read_text(encoding="utf-8"),
    }


def main(argv: list[str]) -> int:
    check = "--check" in argv
    bad = []
    for p, text in files().items():
        if check:
            if not p.exists() or p.read_text(encoding="utf-8") != text:
                bad.append(str(p.relative_to(ROOT)))
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    if check:
        print("vaesen templates are up to date" if not bad else "vaesen templates differ from scripts/vaesen/gen_vaesen.py: " + ", ".join(bad))
        return 1 if bad else 0
    print(f"wrote {len(files())} files under {ROOT}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
