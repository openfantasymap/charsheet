#!/usr/bin/env python3
"""Writes the 5e guided creation (creation.json): its steps, their words in English and Italian, the attribution.

    python3 scripts/dnd5e/gen-creation.py            # writes src/assets/templates/dnd5e/character/creation.json
    python3 scripts/dnd5e/gen-creation.py OUT        # writes OUT instead

Edit this script, not the file it writes. See scripts/dnd5e/README.md.
"""
import os
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'templates', 'dnd5e', 'character', 'creation.json')
import json
def L(en, it): return {"en": en, "it": it}
D = "/assets/templates/dnd5e/character/data/"
C = lambda path: {"from": "class", "path": path}
B = lambda path: {"from": "background", "path": path}
S = lambda path: {"from": "species", "path": path}
abil = [("str", "Strength", "Forza", "Might, lifting, hitting with heavy weapons", "Potenza, sollevare, colpire con armi pesanti"),
        ("dex", "Dexterity", "Destrezza", "Agility, aim, reflexes, light armour", "Agilità, mira, riflessi, armature leggere"),
        ("con", "Constitution", "Costituzione", "Health and stamina: more hit points", "Salute e resistenza: più punti ferita"),
        ("int", "Intelligence", "Intelligenza", "Memory and reasoning; a wizard's magic", "Memoria e ragionamento; la magia del mago"),
        ("wis", "Wisdom", "Saggezza", "Perception and insight; clerics', druids' and rangers' magic", "Percezione e intuito; la magia di chierici, druidi e ranger"),
        ("cha", "Charisma", "Carisma", "Presence and persuasion; bards', paladins', sorcerers' and warlocks' magic", "Presenza e persuasione; la magia di bardi, paladini, stregoni e warlock")]
skills = {"acr": ("Acrobatics", "Acrobazia"), "ani": ("Animal Handling", "Addestrare Animali"), "arc": ("Arcana", "Arcano"), "ath": ("Athletics", "Atletica"),
  "dec": ("Deception", "Inganno"), "his": ("History", "Storia"), "ins": ("Insight", "Intuizione"), "itm": ("Intimidation", "Intimidire"),
  "inv": ("Investigation", "Indagare"), "med": ("Medicine", "Medicina"), "nat": ("Nature", "Natura"), "prc": ("Perception", "Percezione"),
  "prf": ("Performance", "Intrattenere"), "per": ("Persuasion", "Persuasione"), "rel": ("Religion", "Religione"), "slt": ("Sleight of Hand", "Rapidità di Mano"),
  "ste": ("Stealth", "Furtività"), "sur": ("Survival", "Sopravvivenza")}
langs = {"Common Sign Language": "Lingua dei segni comune", "Draconic": "Draconico", "Dwarvish": "Nanico", "Elvish": "Elfico", "Giant": "Gigante",
  "Gnomish": "Gnomesco", "Goblin": "Goblin", "Halfling": "Halfling", "Orc": "Orchesco", "Common": "Comune", "Druidic": "Druidico", "Thieves' Cant": "Gergo dei ladri"}

def card(rows, title="{{name}}", sub=None, lead=None):
    """A card: the name, an optional gloss, a lead line and rows of [label en, label it, value]."""
    en = f"<div class='d5c'><b class='choice-title'>{title}" + (f"<small>{sub}</small>" if sub else "") + "</b>"
    it = en
    if lead: en += f"<p class='d5c-lead'>{lead}</p>"; it += f"<p class='d5c-lead'>{lead}</p>"
    en += "<dl>" + "".join(f"<div><dt>{a}</dt><dd>{v}</dd></div>" for a, b, v in rows) + "</dl></div>"
    it += "<dl>" + "".join(f"<div><dt>{b}</dt><dd>{v}</dd></div>" for a, b, v in rows) + "</dl></div>"
    return L(en, it)

ccdata = {
 "reference": "5e character creation (2024 rules) from the System Reference Document 5.2 (CC BY 4.0): SRD 5.2 content only; AOTM's own short texts and Italian. Data: scripts/gen-dnd5e-creation.mjs.",
 "derive": "dnd5e",
 "credit": [
  {"text": "This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at "},
  {"text": "https://www.dndbeyond.com/srd", "href": "https://www.dndbeyond.com/srd"},
  {"text": ". The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at "},
  {"text": "https://creativecommons.org/licenses/by/4.0/legalcode", "href": "https://creativecommons.org/licenses/by/4.0/legalcode"},
  {"text": ". The short descriptions and the Italian are AOTM’s own; an unofficial tool, compatible with fifth edition."}
 ],
 "strip": ["system.aotm"],
 "labels": {
  "skills": {k: L(a, b) for k, (a, b) in skills.items()},
  "abilities": {k: L(a, b) for k, a, b, _, _ in abil},
  "languages": {k: L(k, v) for k, v in langs.items()},
  "spellAbilities": {"int": L("Intelligence", "Intelligenza"), "wis": L("Wisdom", "Saggezza"), "cha": L("Charisma", "Carisma")}
 },
 "derivedSet": {
  "system.attributes.hp.value": "system.attributes.hp.max",
  "system.spells.spell1.value": "system.spells.spell1.max",
  "system.spells.pact.value": "system.spells.pact.max"
 },
 "sequence": ["concept", "class", "background", "species", "abilities", "options", "skills", "equipment", "spells", "review"],
 "steps": {}
}
st = ccdata["steps"]
st["concept"] = {
 "title": L("Concept", "Idea"), "name": L("Who is your character?", "Chi è il tuo personaggio?"),
 "description": L(
  "<p>Start with an idea in a few words — <i>a retired soldier looking for her brother</i>, <i>a curious gnome who collects spells</i> — and a name. Every step that follows explains what it means; you can come back and change anything before you create the sheet.</p>"
  "<p>These steps follow the <b>2024 rules of the fifth edition</b> (the System Reference Document 5.2). A table that plays the <b>2014 edition</b> uses the same sheet and compatible rules: species and backgrounds work a little differently there, so ask your GM.</p>"
  "<p>You make a level 1 character. Only what the free SRD 5.2 contains is offered; your GM (the game master, who runs the story) may allow more from their books, which you can add on the sheet.</p>"
  "<p><b>How play works, in one line:</b> to try something you roll a twenty-sided die (a <b>d20</b>) and add a number from your sheet; the higher, the better. These steps decide those numbers.</p>",
  "<p>Parti da un’idea in poche parole — <i>una soldatessa in congedo che cerca il fratello</i>, <i>uno gnomo curioso che colleziona incantesimi</i> — e da un nome. Ogni passo spiega che cosa significa; puoi tornare indietro e cambiare tutto prima di creare la scheda.</p>"
  "<p>Questi passi seguono le <b>regole 2024 della quinta edizione</b> (il System Reference Document 5.2). Un tavolo che gioca l’<b>edizione 2014</b> usa la stessa scheda e regole compatibili: lì specie e background funzionano un po’ diversamente, chiedi al tuo GM.</p>"
  "<p>Crei un personaggio di 1° livello. Ci sono solo i contenuti del SRD 5.2 gratuito; il tuo GM (il master, che conduce la storia) può permetterne altri dai suoi manuali, che potrai aggiungere sulla scheda.</p>"
  "<p><b>Come si gioca, in una riga:</b> per tentare qualcosa tiri un dado a venti facce (un <b>d20</b>) e aggiungi un numero della scheda; più alto è, meglio è. Questi passi decidono quei numeri.</p>"),
 "mode": "form",
 "fields": [
  {"label": L("Name", "Nome"), "name": "name", "field": "text"},
  {"label": L("Concept in a few words", "L’idea in poche parole"), "name": "concept", "field": "text", "path": "system.details.biography.value", "hint": L("Optional: you can write it later on the sheet.", "Facoltativo: puoi scriverla dopo sulla scheda.")},
  {"label": L("Alignment (optional)", "Allineamento (facoltativo)"), "name": "alignment", "field": "text", "path": "system.details.alignment", "hint": L("For example Neutral Good; many tables skip it.", "Per esempio Neutrale Buono; molti tavoli lo saltano.")}
 ]
}
st["class"] = {
 "title": L("Class", "Classe"), "name": L("Choose a class", "Scegli una classe"),
 "description": L("<p>Your class is what you do in an adventure: how you fight, whether you cast spells, how tough you are. It sets your <b>hit die</b> (bigger is tougher), the <b>saving throws</b> you are good at, the skills you can learn, your armour and weapons. Not sure? <b>Fighter</b> is the simplest to play; <b>Wizard</b> or <b>Cleric</b> if you want spells.</p>",
                  "<p>La classe è ciò che fai in un’avventura: come combatti, se lanci incantesimi, quanto sei resistente. Stabilisce il <b>dado vita</b> (più grande, più resistente), i <b>tiri salvezza</b> in cui sei bravo, le abilità che puoi imparare, armature e armi. Indeciso? Il <b>Guerriero</b> è il più semplice da giocare; <b>Mago</b> o <b>Chierico</b> se vuoi gli incantesimi.</p>"),
 "mode": "choice", "choice": 1, "ref": D + "classes.json",
 "template": card([("Hit die", "Dado vita", "{{system.aotm.hdText}}"), ("Main ability", "Caratteristica principale", "{{system.aotm.primaryText}}"),
                   ("Good saves", "Tiri salvezza", "{{system.aotm.savesText}}"), ("Skills", "Abilità", "{{system.aotm.skillsText}}"),
                   ("Armour", "Armature", "{{system.aotm.armorText}}"), ("Weapons", "Armi", "{{system.aotm.weaponsText}}"),
                   ("Spells", "Incantesimi", "{{system.aotm.spellText}}"), ("At level 1", "Al 1° livello", "{{system.aotm.featuresText}}"),
                   ("Later", "Più avanti", "{{system.aotm.subclassText}}")], sub="{{system.aotm.gloss}}", lead="{{system.aotm.plays}}"),
 "set": {"system.attributes.spellcasting": "system.spellcasting.ability", "system.aotm.training": "system.aotm.training"},
 "setEach": {"system.abilities.{key}.proficient": {"from": "system.saves", "value": 1}},
 "items": "system.aotm.grants"
}
st["background"] = {
 "title": L("Background", "Background"), "name": L("Choose a background", "Scegli un background"),
 "description": L("<p>What you did before adventuring. In the 2024 rules your background gives: <b>increases to three abilities</b> (you place them two steps from now), an <b>origin feat</b>, <b>two skills</b>, a <b>tool</b> and a choice of starting <b>equipment</b>.</p>",
                  "<p>Che cosa facevi prima di avventurarti. Nelle regole 2024 il background dà: <b>aumenti a tre caratteristiche</b> (li assegni fra due passi), un <b>talento delle origini</b>, <b>due abilità</b>, uno <b>strumento</b> e una scelta di <b>equipaggiamento</b> iniziale.</p>"),
 "mode": "choice", "choice": 1, "ref": D + "backgrounds.json",
 "template": card([("Raises (+2/+1 or +1 each)", "Aumenta (+2/+1 o +1 ciascuna)", "{{system.aotm.abilitiesText}}"), ("Origin feat", "Talento delle origini", "{{system.aotm.feat}}"), ("", "", "{{system.aotm.featText}}"),
                   ("Skills", "Abilità", "{{system.aotm.skillsText}}"), ("Tool", "Strumento", "{{system.aotm.toolText}}")], lead="{{system.aotm.text}}"),
 "items": "system.aotm.grants"
}
st["species"] = {
 "title": L("Species", "Specie"), "name": L("Choose a species", "Scegli una specie"),
 "description": L("<p>Your people: it sets your <b>size</b> and <b>speed</b> (how far you move in a turn) and gives special <b>traits</b>, such as seeing in the dark. Some species ask for one more choice (an ancestry, a lineage): you make it in the step after the ability scores. Every character speaks Common and two more languages, chosen later.</p>",
                  "<p>Il tuo popolo: stabilisce <b>taglia</b> e <b>velocità</b> (quanto ti muovi in un turno) e dà <b>tratti</b> speciali, come vedere al buio. Alcune specie chiedono un’altra scelta (un antenato, una stirpe): la fai nel passo dopo i punteggi. Ogni personaggio parla il Comune e altre due lingue, scelte più avanti.</p>"),
 "mode": "choice", "choice": 1, "ref": D + "species.json",
 "template": card([("Size", "Taglia", "{{system.aotm.sizeText}}"), ("Speed", "Velocità", "{{system.aotm.speedText}}"), ("Senses", "Sensi", "{{system.aotm.darkText}}"),
                   ("Traits", "Tratti", "{{system.aotm.traitsText}}")], lead="{{system.aotm.text}}"),
 "set": {"system.attributes.movement.walk": "system.movement.walk", "system.attributes.senses.darkvision": "system.senses.darkvision", "system.traits.size": "system.aotm.size"},
 "items": "system.aotm.grants"
}
st["abilities"] = {
 "title": L("Ability scores", "Caratteristiche"), "name": L("Make your six ability scores", "Crea i tuoi sei punteggi di caratteristica"),
 "description": L("<p>Six abilities describe your body and mind. Each has a <b>score</b> (usually 8 to 17 at level 1) and a <b>modifier</b> that you add to your dice. Put your best numbers on your class’s main ability. Three ways to get the numbers: the <b>standard array</b> (quick), <b>point buy</b> (choose exactly), or <b>rolling dice</b> (ask your GM first). Then your background raises some of them.</p>",
                  "<p>Sei caratteristiche descrivono corpo e mente. Ognuna ha un <b>punteggio</b> (di solito tra 8 e 17 al 1° livello) e un <b>modificatore</b> che aggiungi ai dadi. Metti i numeri migliori sulla caratteristica principale della tua classe. Tre modi per avere i numeri: la <b>serie standard</b> (veloce), l’<b>acquisto a punti</b> (scegli con precisione) o <b>tirare i dadi</b> (chiedi prima al GM). Poi il background ne alza alcune.</p>"),
 "mode": "abilities", "target": "system.abilities.{key}.value",
 "keys": [{"key": k, "label": L(a, b), "hint": L(he, hi)} for k, a, b, he, hi in abil],
 "methods": {"array": [15, 14, 13, 12, 10, 8], "pointBuy": {"total": 27, "min": 8, "costs": {"8": 0, "9": 1, "10": 2, "11": 3, "12": 4, "13": 5, "14": 7, "15": 9}}, "roll": {"formula": "4d6kh3", "times": 6}},
 "suggest": C("system.aotm.standardArray"),
 "increases": {"allowed": B("system.aotm.abilities"), "patterns": [[2, 1], [1, 1, 1]], "cap": 20}
}
st["options"] = {
 "title": L("Choices", "Scelte"), "name": L("Your class’s and species’ choices", "Le scelte della classe e della specie"),
 "description": L("<p>Some classes and species come with a choice to make at level 1: a fighting style, a sacred order, a dragon ancestor, an elven lineage. Only the ones your character has appear here. Each option says in one line what it gives.</p>",
                  "<p>Alcune classi e specie hanno una scelta da fare al 1° livello: uno stile di combattimento, un ordine sacro, un antenato drago, una stirpe elfica. Qui compaiono solo quelle del tuo personaggio. Ogni opzione dice in una riga che cosa dà.</p>"),
 "mode": "pick", "empty": L("Your class and species have no choices to make at level 1: go on to the next step.", "La tua classe e la tua specie non hanno scelte al 1° livello: vai al passo successivo."),
 "sections": [
  {"id": "classOption", "source": C("system.aotm.option"), "wide": True},
  {"id": "mastery", "label": L("Weapon Mastery", "Padronanza delle armi"), "help": C("system.aotm.mastery.help"), "count": C("system.aotm.mastery.count"), "options": C("system.aotm.mastery.options"), "append": "system.aotm.weaponMastery", "appendKey": True},
  {"id": "species1", "source": S("system.aotm.options.0"), "wide": True},
  {"id": "species2", "source": S("system.aotm.options.1")},
  {"id": "miList", "label": L("Magic Initiate: which spell list?", "Iniziato alla magia: quale lista di incantesimi?"), "help": L("The list your Versatile feat’s two cantrips and level 1 spell come from (a different one from your background’s).", "La lista da cui vengono i due trucchetti e l’incantesimo di livello 1 del talento Versatile (diversa da quella del background)."),
   "count": {"if": {"pick": "options.species1"}, "eq": "Magic Initiate", "then": 1, "else": 0},
   "options": [{"key": "Cleric", "label": L("Cleric", "Chierico")}, {"key": "Druid", "label": L("Druid", "Druido")}, {"key": "Wizard", "label": L("Wizard", "Mago")}]},
  {"id": "originAbility", "label": L("Spellcasting ability for your species’ or feat’s spells", "Caratteristica da incantatore per gli incantesimi di specie o talento"),
   "help": L("Spells from your species or an origin feat use Intelligence, Wisdom or Charisma: choose one (usually your highest).", "Gli incantesimi della specie o di un talento delle origini usano Intelligenza, Saggezza o Carisma: scegline una (di solito la più alta)."),
   "count": {"if": {"add": [S("system.aotm.castsSpells"), B("system.aotm.castsSpells"), {"if": {"pick": "options.species1"}, "eq": "Magic Initiate", "then": 1, "else": 0}]}, "then": 1, "else": 0},
   "labels": "spellAbilities", "options": [{"key": "int", "set": {"system.aotm.originSpellAbility": "int"}}, {"key": "wis", "set": {"system.aotm.originSpellAbility": "wis"}}, {"key": "cha", "set": {"system.aotm.originSpellAbility": "cha"}}]}
 ]
}
sk = {"group": "skill", "labels": "skills", "target": "system.skills.{key}.value", "value": 1}
st["skills"] = {
 "title": L("Skills & languages", "Abilità e lingue"), "name": L("Skills, languages and tools", "Abilità, lingue e strumenti"),
 "description": L("<p>A <b>skill</b> you are proficient in adds your proficiency bonus (+2 at level 1) to the d20 when you use it. Your background’s skills are already ticked; choose the rest from your class’s list. A skill can’t be taken twice: one already yours shows as taken. Then choose your languages and tools.</p>",
                  "<p>Un’<b>abilità</b> in cui sei competente aggiunge il bonus di competenza (+2 al 1° livello) al d20 quando la usi. Le abilità del background sono già spuntate; scegli le altre dalla lista della classe. Un’abilità non si prende due volte: quelle già tue risultano prese. Poi scegli lingue e strumenti.</p>"),
 "mode": "pick",
 "sections": [
  {"id": "background", **sk, "label": L("From your background", "Dal background"), "count": 0, "granted": B("system.aotm.skills"), "grantedNote": L("from your background", "dal background")},
  {"id": "class", **sk, "label": L("From your class", "Dalla classe"), "help": L("Choose from your class’s list.", "Scegli dalla lista della classe."), "count": C("system.aotm.skills.count"), "options": C("system.aotm.skills.options")},
  {"id": "keen", **sk, "label": L("Keen Senses (Elf)", "Sensi acuti (Elfo)"), "count": S("system.aotm.keenSenses.count"), "options": S("system.aotm.keenSenses.options")},
  {"id": "skillful", **sk, "label": L("Skillful (Human): any one skill", "Abile per natura (Umano): un’abilità a scelta"), "count": S("system.aotm.skillful"), "options": {"labels": "skills"}},
  {"id": "skilled", **sk, "label": L("Skilled feat: any three skills", "Talento Abile: tre abilità a scelta"), "help": L("The feat also allows tools instead of skills: write them on the sheet if you prefer.", "Il talento permette anche strumenti al posto delle abilità: scrivili sulla scheda se preferisci."),
   "count": {"if": {"pick": "options.species1"}, "eq": "Skilled", "then": 3, "else": 0}, "options": {"labels": "skills"}},
  {"id": "expertise", "group": "expertise", "labels": "skills", "target": "system.skills.{key}.expertise", "value": True, "label": L("Expertise (Rogue)", "Maestria (Ladro)"),
   "help": L("Two of the skills above: your proficiency bonus counts double for them. Stealth and Sleight of Hand are good choices.", "Due delle abilità qui sopra: per loro il bonus di competenza conta doppio. Furtività e Rapidità di Mano sono buone scelte."),
   "count": C("system.aotm.expertise"), "options": {"group": "skill"}},
  {"id": "languages", "group": "language", "labels": "languages", "label": L("Languages", "Lingue"), "help": L("You know Common and two more languages.", "Conosci il Comune e altre due lingue."),
   "granted": {"concat": [["Common"], C("system.aotm.languages")]}, "count": {"add": [2, C("system.aotm.extraLanguages")]},
   "options": ["Common Sign Language", "Draconic", "Dwarvish", "Elvish", "Giant", "Gnomish", "Goblin", "Halfling", "Orc"], "append": "system.traits.languages.value", "appendKey": True},
  {"id": "tools", "group": "tool", "label": C("system.aotm.tools.label"), "count": C("system.aotm.tools.count"), "options": C("system.aotm.tools.options"),
   "granted": {"concat": [C("system.aotm.fixedTools"), B("system.aotm.tool")]}, "append": "system.aotm.tools", "appendKey": True},
  {"id": "gaming", "group": "tool", "label": L("A gaming set (your background)", "Un set da gioco (dal background)"), "count": B("system.aotm.toolChoice.count"), "options": B("system.aotm.toolChoice.options"), "append": "system.aotm.tools", "appendKey": True}
 ]
}
# the tools section with no count still shows its granted tools: give it a label when the class picks none
st["skills"]["sections"][7]["label"] = {"if": C("system.aotm.tools.count"), "then": C("system.aotm.tools.label"), "else": L("Tools", "Strumenti")}
st["equipment"] = {
 "title": L("Equipment", "Equipaggiamento"), "name": L("Choose your starting equipment", "Scegli l’equipaggiamento iniziale"),
 "description": L("<p>Your class and your background each offer a ready-made <b>package</b> of gear, or gold pieces (GP) to buy your own. If this is your first character, take the packages: armour is worn and weapons are ready, so the sheet works out your Armor Class and attacks.</p>",
                  "<p>La classe e il background offrono ciascuno un <b>pacchetto</b> di equipaggiamento pronto, oppure monete d’oro (mo) per comprare da te. Se è il tuo primo personaggio prendi i pacchetti: l’armatura è indossata e le armi sono pronte, così la scheda calcola Classe Armatura e attacchi.</p>"),
 "mode": "pick",
 "sections": [
  {"id": "class", "label": L("From your class", "Dalla classe"), "count": 1, "options": C("system.aotm.equipment"), "wide": True},
  {"id": "background", "label": L("From your background", "Dal background"), "count": 1, "options": B("system.aotm.equipment"), "wide": True}
 ]
}
spell = lambda level, has: {"ref": D + "spells.json", "filter": [{"field": "system.level", "eq": level}, {"field": "system.aotm.classes", "has": has}]}
mi_bg = {"if": B("system.aotm.featList")}
mi_h = {"if": {"pick": "options.species1"}, "eq": "Magic Initiate"}
src = lambda v: {"system.aotm.source": v}
st["spells"] = {
 "title": L("Spells", "Incantesimi"), "name": L("Choose your spells", "Scegli i tuoi incantesimi"),
 "description": L("<p><b>Cantrips</b> are small spells you can cast as often as you like. <b>Level 1 spells</b> use a <b>spell slot</b> each time (your slots come back after a Long Rest). Choose by name: each line says the school of magic, how long it takes to cast (an Action is your main thing in a turn), its range, what it needs (V: words, S: gestures, M: a material) and how long it lasts; the full text is in the compendium. Not sure? Pick one spell that hurts foes and one that helps friends.</p>",
                  "<p>I <b>trucchetti</b> sono piccoli incantesimi che lanci quando vuoi. Gli <b>incantesimi di livello 1</b> usano uno <b>slot</b> ogni volta (gli slot tornano dopo un riposo lungo). Scegli per nome: ogni riga dice la scuola di magia, il tempo di lancio (un’Azione è la cosa principale del tuo turno), la gittata, che cosa serve (V: parole, S: gesti, M: un materiale) e quanto dura; il testo completo è nel compendio. Indeciso? Prendi un incantesimo che ferisce i nemici e uno che aiuta gli amici.</p>"),
 "mode": "pick", "empty": L("Your character casts no spells at level 1: nothing to choose here. Go on to the review.", "Il tuo personaggio non lancia incantesimi al 1° livello: qui non c’è niente da scegliere. Vai al riepilogo."),
 "sections": [
  {"id": "cantrips", "group": "spell", "asItem": True, "label": L("Cantrips", "Trucchetti"),
   "count": {"add": [C("system.aotm.cantrips"), {"if": {"pick": "options.classOption"}, "in": ["Thaumaturge", "Magician"], "then": 1, "else": 0}]},
   "options": spell(0, C("name")), "itemSet": src(C("name"))},
  {"id": "level1", "group": "spell", "asItem": True,
   "label": {"if": C("system.aotm.spellbook"), "then": L("Level 1 spells for your spellbook", "Incantesimi di livello 1 per il tuo libro"), "else": L("Level 1 spells (prepared)", "Incantesimi di livello 1 (preparati)")},
   "help": {"if": C("system.aotm.spellbook"), "then": L("Your spellbook holds six; each day you prepare four of them (mark them on the sheet).", "Il tuo libro ne contiene sei; ogni giorno ne prepari quattro (segnali sulla scheda)."), "else": L("The spells you have ready; you can change them after a Long Rest.", "Gli incantesimi che hai pronti; puoi cambiarli dopo un riposo lungo.")},
   "count": C("system.aotm.spellsL1"), "granted": C("system.aotm.alwaysPrepared"), "grantedNote": L("always prepared (a class feature)", "sempre preparato (privilegio di classe)"),
   "options": spell(1, C("name")), "itemSet": {**src(C("name")), "system.preparation.prepared": {"if": C("system.aotm.spellbook"), "then": False, "else": True}}, "grantedSet": {"system.preparation.mode": "always", "system.preparation.prepared": True}},
  {"id": "miCantrips", "group": "spell", "asItem": True, "label": L("Magic Initiate (your background): two cantrips", "Iniziato alla magia (background): due trucchetti"),
   "help": L("From the spell list your background’s feat names.", "Dalla lista che indica il talento del background."), "count": {**mi_bg, "then": 2, "else": 0}, "options": spell(0, B("system.aotm.featList")), "itemSet": src("Magic Initiate")},
  {"id": "miLevel1", "group": "spell", "asItem": True, "label": L("Magic Initiate (your background): one level 1 spell", "Iniziato alla magia (background): un incantesimo di livello 1"),
   "help": L("Always prepared; you can cast it once a day without a slot.", "Sempre preparato; puoi lanciarlo una volta al giorno senza slot."), "count": {**mi_bg, "then": 1, "else": 0}, "options": spell(1, B("system.aotm.featList")),
   "itemSet": {**src("Magic Initiate"), "system.preparation.mode": "always"}},
  {"id": "mi2Cantrips", "group": "spell", "asItem": True, "label": L("Magic Initiate (Versatile): two cantrips", "Iniziato alla magia (Versatile): due trucchetti"), "count": {**mi_h, "then": 2, "else": 0},
   "options": spell(0, {"pick": "options.miList", "first": True}), "itemSet": src("Magic Initiate")},
  {"id": "mi2Level1", "group": "spell", "asItem": True, "label": L("Magic Initiate (Versatile): one level 1 spell", "Iniziato alla magia (Versatile): un incantesimo di livello 1"), "count": {**mi_h, "then": 1, "else": 0},
   "options": spell(1, {"pick": "options.miList", "first": True}), "itemSet": {**src("Magic Initiate"), "system.preparation.mode": "always"}}
 ]
}
sg = lambda k: f"{{system.abilities.{k}.value}} ({{system.abilities.{k}.mod|signed}})"
st["review"] = {
 "title": L("Review", "Riepilogo"), "name": L("Your character’s numbers", "I numeri del tuo personaggio"),
 "description": L("<p>What your choices work out to. The sheet keeps these numbers up to date as you play: change a score or put on armour and they follow. If something is missing, the step bar shows which step still needs you. Then press <b>Done</b> to create the sheet.</p>",
                  "<p>Ciò che risulta dalle tue scelte. La scheda tiene aggiornati questi numeri mentre giochi: cambia un punteggio o indossa un’armatura e si adeguano. Se manca qualcosa, la barra dei passi mostra quale passo ti aspetta. Poi premi <b>Fatto</b> per creare la scheda.</p>"),
 "mode": "summary",
 "show": [
  {"heading": L("Who", "Chi")},
  {"label": L("Name", "Nome"), "path": "name"},
  {"label": L("Class", "Classe"), "value": "{items.class.name}, level {system.details.level}" , "hint": L("Subclass at level 3.", "Sottoclasse al 3° livello.")},
  {"label": L("Background", "Background"), "path": "items.background.name"},
  {"label": L("Species", "Specie"), "path": "items.race.name"},
  {"heading": L("Abilities", "Caratteristiche")},
 ] + [{"label": L(a, b), "value": sg(k)} for k, a, b, _, _ in abil] + [
  {"heading": L("In play", "In gioco")},
  {"label": L("Proficiency bonus", "Bonus di competenza"), "value": "{system.attributes.prof|signed}", "hint": L("Added to everything you are proficient in.", "Si aggiunge a tutto ciò in cui sei competente.")},
  {"label": L("Hit points", "Punti ferita"), "value": L("{system.attributes.hp.max} ({system.aotm.why.hp})", "{system.attributes.hp.max} ({system.aotm.why.hpIt})"), "hint": L("How much harm you can take before you fall.", "Quanti danni puoi subire prima di cadere.")},
  {"label": L("Armor Class", "Classe Armatura"), "value": L("{system.attributes.ac.value} ({system.aotm.why.ac})", "{system.attributes.ac.value} ({system.aotm.why.acIt})"), "hint": L("How hard you are to hit: an attack must reach this number.", "Quanto sei difficile da colpire: un attacco deve raggiungere questo numero.")},
  {"label": L("Initiative", "Iniziativa"), "value": L("{system.attributes.init.total|signed} ({system.aotm.why.init})", "{system.attributes.init.total|signed} ({system.aotm.why.initIt})"), "hint": L("Added to a d20 to see who acts first in a fight.", "Si aggiunge a un d20 per vedere chi agisce per primo in combattimento.")},
  {"label": L("Speed", "Velocità"), "value": "{system.attributes.movement.walk} ft"},
  {"label": L("Passive Perception", "Percezione passiva"), "value": "{system.skills.prc.passive}", "hint": L("10 + your Perception: what you notice without trying.", "10 + Percezione: ciò che noti senza cercare.")},
  {"label": L("Saving throws", "Tiri salvezza"), "list": "system.aotm.saveList", "names": "abilities", "format": "signed"},
  {"label": L("Skills", "Abilità"), "list": "system.aotm.skillList", "names": "skills", "format": "signed", "expert": L("(expertise)", "(maestria)")},
  {"label": L("Languages", "Lingue"), "path": "system.traits.languages.value"},
  {"label": L("Tools", "Strumenti"), "path": "system.aotm.tools"},
  {"heading": L("Spells and gear", "Incantesimi ed equipaggiamento")},
  {"label": L("Spellcasting", "Incantesimi"), "value": "{system.attributes.spell.ability|ability}: save DC {system.attributes.spell.dc}, attack {system.attributes.spell.attack|signed}", "optional": True, "hint": L("Save DC = 8 + proficiency bonus + modifier; attack = proficiency bonus + modifier.", "CD = 8 + bonus di competenza + modificatore; attacco = bonus di competenza + modificatore.")},
  {"label": L("Spell slots (level 1)", "Slot (livello 1)"), "value": "{system.spells.spell1.max}", "optional": True},
  {"label": L("Pact slots", "Slot del patto"), "value": "{system.spells.pact.max}", "optional": True},
  {"label": L("Spells", "Incantesimi"), "items": "spell"},
  {"label": L("Equipment", "Equipaggiamento"), "items": "weapon,equipment,loot,tool,consumable"},
  {"label": L("Gold", "Oro"), "value": "{system.currency.gp} GP"},
  {"label": L("Features and traits", "Privilegi e tratti"), "items": "feat"}
 ]
}
# Italian review words inside value templates
st["review"]["show"][2]["value"] = L("{items.class.name}, level {system.details.level}", "{items.class.name}, livello {system.details.level}")
for r in st["review"]["show"]:
    if r.get("label") == L("Spellcasting", "Incantesimi"):
        r["value"] = L("{system.attributes.spell.ability|ability}: save DC {system.attributes.spell.dc}, attack {system.attributes.spell.attack|signed}", "{system.attributes.spell.ability|ability}: CD {system.attributes.spell.dc}, attacco {system.attributes.spell.attack|signed}")
    if r.get("label") == L("Gold", "Oro"):
        r["value"] = L("{system.currency.gp} GP", "{system.currency.gp} mo")
for k, after in {"options": ["class", "species"], "skills": ["class", "background", "species", "options"], "equipment": ["class", "background"],
                 "spells": ["class", "background", "options"], "review": [x for x in ccdata["sequence"] if x != "review"]}.items():
    st[k]["after"] = after
json.dump(ccdata, open(OUT, "w"), ensure_ascii=False, indent=1)
open(OUT, "a").write("\n")
