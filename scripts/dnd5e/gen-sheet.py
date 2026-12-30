#!/usr/bin/env python3
"""Writes the 5e character sheet (sheet.html): every label in English and Italian, the rolls, the row templates.

    python3 scripts/dnd5e/gen-sheet.py            # writes src/assets/templates/dnd5e/character/sheet.html
    python3 scripts/dnd5e/gen-sheet.py OUT        # writes OUT instead

Edit this script, not the file it writes. See scripts/dnd5e/README.md.
"""
import os
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'templates', 'dnd5e', 'character', 'sheet.html')
def b(en, it): return f'<span class="l-en">{en}</span><span class="l-it">{it}</span>'
AB = [("str","Strength","Forza","STR","FOR"),("dex","Dexterity","Destrezza","DEX","DES"),("con","Constitution","Costituzione","CON","COS"),
      ("int","Intelligence","Intelligenza","INT","INT"),("wis","Wisdom","Saggezza","WIS","SAG"),("cha","Charisma","Carisma","CHA","CAR")]
AB_AB = {k:(e,i) for k,_,_,e,i in AB}
SK = [('acr','dex','Acrobatics','Acrobazia'),('ani','wis','Animal Handling','Addestrare Animali'),('arc','int','Arcana','Arcano'),('ath','str','Athletics','Atletica'),
 ('dec','cha','Deception','Inganno'),('his','int','History','Storia'),('ins','wis','Insight','Intuizione'),('itm','cha','Intimidation','Intimidire'),
 ('inv','int','Investigation','Indagare'),('med','wis','Medicine','Medicina'),('nat','int','Nature','Natura'),('prc','wis','Perception','Percezione'),
 ('prf','cha','Performance','Intrattenere'),('per','cha','Persuasion','Persuasione'),('rel','int','Religion','Religione'),('slt','dex','Sleight of Hand','Rapidità di Mano'),
 ('ste','dex','Stealth','Furtività'),('sur','wis','Survival','Sopravvivenza')]
COND = [('blinded','Blinded','Accecato'),('charmed','Charmed','Affascinato'),('deafened','Deafened','Assordato'),('frightened','Frightened','Spaventato'),
 ('grappled','Grappled','Afferrato'),('incapacitated','Incapacitated','Incapacitato'),('invisible','Invisible','Invisibile'),('paralyzed','Paralyzed','Paralizzato'),
 ('petrified','Petrified','Pietrificato'),('poisoned','Poisoned','Avvelenato'),('prone','Prone','Prono'),('restrained','Restrained','Trattenuto'),
 ('stunned','Stunned','Stordito'),('unconscious','Unconscious','Privo di sensi')]
def tog(field, en, it, cls='', group=''):
    g = lambda l: f' group="{group}-{l}"' if group else ''
    return (f'<charsheet-toggle class="l-en{cls}" field="{field}" label="{en}"{g("en")}></charsheet-toggle>'
            f'<charsheet-toggle class="l-it{cls}" field="{field}" label="{it}"{g("it")}></charsheet-toggle>')
DIE = '<span class="d5-die" aria-hidden="true"></span>'
o = []
w = o.append
w('<div class="d5-sheet">')
w('  <header class="d5-top">')
w('    <figure class="d5-portrait"><charsheet-image field="img"></charsheet-image></figure>')
w('    <div class="d5-id">')
KICK = b('Character sheet · 5e · <charsheet-field field="system.aotm.editionText" readonly="true" live="true"></charsheet-field>', 'Scheda del personaggio · 5e · <charsheet-field field="system.aotm.editionTextIt" readonly="true" live="true"></charsheet-field>')
EXH = b('<charsheet-field field="system.aotm.exhaustionNote" readonly="true" live="true"></charsheet-field>', '<charsheet-field field="system.aotm.exhaustionNoteIt" readonly="true" live="true"></charsheet-field>')
w(f'      <p class="d5-kicker">{KICK}</p>')
w('      <p class="d5-name"><charsheet-field field="name"></charsheet-field></p>')
w('      <dl class="d5-who">')
for f, en, it in [("items.class.name","Class","Classe"),("items.class.system.levels","Level","Livello"),("system.aotm.classText","All classes and levels","Tutte le classi e i livelli"),("system.details.subclass","Subclass (level 3)","Sottoclasse (3° livello)"),
                  ("system.aotm.speciesName","Species","Specie"),("items.background.name","Background","Background"),("system.details.alignment","Alignment (optional)","Allineamento (facolt.)"),
                  ("system.details.xp.value","Experience points","Punti esperienza")]:
    ro = ' readonly="true" live="true"' if f.startswith('system.aotm.') else ''
    w(f'        <div class="d5-who-item"><dt>{b(en,it)}</dt><dd><charsheet-field field="{f}"{ro}></charsheet-field></dd></div>')
w('      </dl>')
w('    </div>')
w('  </header>')
w(f'  <p class="d5-how">{b("<b>Tap a name with a die</b> to roll it: the d20 and the number beside it. Tap any other value to type it. The numbers in grey boxes are worked out from your scores and update by themselves.", "<b>Tocca un nome con il dado</b> per tirarlo: il d20 più il numero accanto. Tocca un altro valore per scriverlo. I numeri nei riquadri grigi si calcolano dai punteggi e si aggiornano da soli.")}</p>')
# roll mode
w('  <section class="d5-mode" aria-labelledby="d5-mode-h">')
w(f'    <h3 id="d5-mode-h">{b("Next d20 roll", "Prossimo tiro del d20")} <small class="d5-hint">{b("roll two d20 and keep the higher (advantage) or the lower (disadvantage); it switches off after the roll", "tira due d20 e tieni il più alto (vantaggio) o il più basso (svantaggio); si spegne dopo il tiro")}</small></h3>')
w('    <div class="d5-chips">' + tog("system.aotm.roll.adv","Advantage","Vantaggio",group="d5-edge") + tog("system.aotm.roll.dis","Disadvantage","Svantaggio",group="d5-edge") + '</div>')
w('  </section>')
# vitals
w('  <section class="d5-vitals" aria-labelledby="d5-vit-h">')
w(f'    <h3 id="d5-vit-h" class="d5-sr">{b("Vitals","Parametri vitali")}</h3>')
w(f'    <div class="d5-box d5-hp"><span class="d5-label">{b("Hit points","Punti ferita")}</span><div class="d5-big"><charsheet-field field="system.attributes.hp.value"></charsheet-field><span class="d5-of">/</span><charsheet-field field="system.attributes.hp.max" live="true"></charsheet-field></div><small>{b("temporary","temporanei")} <charsheet-field field="system.attributes.hp.temp"></charsheet-field></small></div>')
w(f'    <div class="d5-box"><span class="d5-label">{b("Armor Class","Classe Armatura")}</span><div class="d5-big"><charsheet-field field="system.attributes.ac.value" live="true"></charsheet-field></div></div>')
w(f'    <div class="d5-box d5-calc"><charsheet-rollable label="true" field="system.attributes.init.total" roll="1d20"><span class="d5-label d5-roll">{DIE}{b("Initiative","Iniziativa")}</span></charsheet-rollable><div class="d5-big"><charsheet-field field="system.attributes.init.total" format="signed" readonly="true" live="true"></charsheet-field></div></div>')
w(f'    <div class="d5-box"><span class="d5-label">{b("Speed (ft)","Velocità (ft)")}</span><div class="d5-big"><charsheet-field field="system.attributes.movement.walk"></charsheet-field></div></div>')
w(f'    <div class="d5-box d5-calc"><span class="d5-label">{b("Proficiency bonus","Bonus di competenza")}</span><div class="d5-big"><charsheet-field field="system.attributes.prof" format="signed" readonly="true" live="true"></charsheet-field></div></div>')
w(f'    <div class="d5-box d5-calc"><span class="d5-label">{b("Passive Perception","Percezione passiva")}</span><div class="d5-big"><charsheet-field field="system.skills.prc.passive" readonly="true" live="true"></charsheet-field></div></div>')
w(f'    <div class="d5-box"><span class="d5-label">{b("Hit dice","Dadi vita")}</span><div class="d5-mid"><charsheet-field field="system.attributes.hd.text" readonly="true" live="true"></charsheet-field></div><small>{b("spent","spesi")} <charsheet-field field="items.class.system.hd.spent"></charsheet-field></small></div>')
w(f'    <div class="d5-box d5-wide"><span class="d5-label">{b("Heroic Inspiration","Ispirazione eroica")}</span><div class="d5-chips">' + tog("system.attributes.inspiration","I have it","Ce l’ho") + '</div></div>')
w(f'    <div class="d5-box d5-wide"><span class="d5-label">{b("Death saves","Tiri salvezza contro la morte")}</span><div class="d5-death"><span>{b("successes","successi")}</span><charsheet-boxed field="system.attributes.death.success" maxvalue="3" showtitle="false" title="Death save successes"></charsheet-boxed><span>{b("failures","fallimenti")}</span><charsheet-boxed field="system.attributes.death.failure" maxvalue="3" showtitle="false" title="Death save failures"></charsheet-boxed></div></div>')
w(f'    <div class="d5-box d5-wide"><span class="d5-label">{b("Exhaustion","Indebolimento")}</span><charsheet-boxed field="system.attributes.exhaustion" maxvalue="6" showtitle="false" title="Exhaustion"></charsheet-boxed><small>{EXH}</small></div>')
w('  </section>')
# abilities
w('  <section aria-labelledby="d5-ab-h">')
w(f'    <h3 id="d5-ab-h">{b("Abilities and saving throws","Caratteristiche e tiri salvezza")} <small class="d5-hint">{b("the big number is the modifier you add to the d20; “prof.” marks the saving throws your class is good at (they add your proficiency bonus)", "il numero grande è il modificatore da aggiungere al d20; “comp.” segna i tiri salvezza in cui la classe è brava (aggiungono il bonus di competenza)")}</small></h3>')
w('    <div class="d5-abilities">')
for k, en, it, ae, ai in AB:
    w(f'      <div class="d5-ability">')
    w(f'        <charsheet-rollable label="true" field="system.abilities.{k}.mod" roll="1d20"><span class="d5-ab-name d5-roll">{DIE}{b(en,it)}</span></charsheet-rollable>')
    w(f'        <div class="d5-mod d5-calc"><charsheet-field field="system.abilities.{k}.mod" format="signed" readonly="true" live="true"></charsheet-field></div>')
    w(f'        <div class="d5-score"><span class="d5-label">{b("score","punteggio")}</span> <charsheet-field field="system.abilities.{k}.value"></charsheet-field></div>')
    w(f'        <div class="d5-save">' + tog(f"system.abilities.{k}.proficient","prof.","comp.",cls=" d5-prof") + f'<charsheet-rollable label="true" field="system.abilities.{k}.save" roll="1d20"><span class="d5-roll">{DIE}<span class="d5-sr">{b(en,it)}: </span>{b("Save","Tiro salvezza")}</span></charsheet-rollable><span class="d5-calc d5-num"><charsheet-field field="system.abilities.{k}.save" format="signed" readonly="true" live="true"></charsheet-field></span></div>')
    w('      </div>')
w('    </div>')
w('  </section>')
# skills
w('  <section aria-labelledby="d5-sk-h">')
w(f'    <h3 id="d5-sk-h">{b("Skills","Abilità")} <small class="d5-hint">{b("“prof.”: you add your proficiency bonus; “expert”: you add it twice", "“comp.”: aggiungi il bonus di competenza; “maestria”: lo aggiungi due volte")}</small></h3>')
w('    <div class="d5-skills">')
for k, ab, en, it in SK:
    e, i = AB_AB[ab]
    w(f'      <div class="d5-skill">' + tog(f"system.skills.{k}.value","prof.","comp.",cls=" d5-prof") + tog(f"system.skills.{k}.expertise","expert","maestria",cls=" d5-prof d5-exp")
      + f'<charsheet-rollable label="true" field="system.skills.{k}.total" roll="1d20"><span class="d5-roll">{DIE}{b(en,it)}</span></charsheet-rollable><span class="d5-abbr">{b(e,i)}</span><span class="d5-calc d5-num"><charsheet-field field="system.skills.{k}.total" format="signed" readonly="true" live="true"></charsheet-field></span></div>')
w('    </div>')
w('  </section>')
# attacks
w('  <section aria-labelledby="d5-atk-h">')
w(f'    <h3 id="d5-atk-h">{b("Attacks","Attacchi")} <small class="d5-hint">{b("from the weapons you carry: tap “to hit”, and if it hits tap “damage”", "dalle armi che porti: tocca “per colpire” e, se colpisci, “danni”")}</small></h3>')
w('    <charsheet-table class="d5-list d5-attacks" field="system.aotm.attacks" template="#d5-attack-row" templatefields="name|nameIt|hit|hitText|damage|damageText|damageTextIt|notes|notesIt" live="true"></charsheet-table>')
w('  </section>')
w(f'  <template id="d5-attack-row"><div class="d5-atk"><span class="d5-atk-name">{b("{{name}}","{{nameIt}}")}</span><charsheet-rollable label="true" roll="1d20" target="{{{{hit}}}}"><span class="d5-roll">{DIE}<span class="d5-sr">{b("{{name}},","{{nameIt}},")} </span>{b("To hit","Per colpire")} {{{{hitText}}}}</span></charsheet-rollable><span class="d5-dmg" data-dmg="{{{{damage}}}}"><charsheet-rollable label="true" sum="true" roll="{{{{damage}}}}"><span class="d5-roll">{DIE}<span class="d5-sr">{b("{{name}},","{{nameIt}},")} </span>{b("Damage","Danni")}</span></charsheet-rollable></span><span class="d5-dmg-text">{b("{{damageText}}","{{damageTextIt}}")}</span><small class="d5-atk-notes">{b("{{notes}}","{{notesIt}}")}</small></div></template>')
# spellcasting
w('  <section class="d5-spellsec" aria-labelledby="d5-sp-h">')
w(f'    <h3 id="d5-sp-h">{b("Spellcasting","Incantesimi")}</h3>')
w('    <div class="d5-spellstats">')
w(f'      <div class="d5-box d5-calc"><span class="d5-label">{b("Spell ability","Caratteristica")}</span><div class="d5-mid d5-upper"><charsheet-field field="system.attributes.spell.ability" readonly="true" live="true"></charsheet-field></div></div>')
w(f'      <div class="d5-box d5-calc"><span class="d5-label">{b("Spell save DC","CD dei tiri salvezza")}</span><div class="d5-big"><charsheet-field field="system.attributes.spell.dc" readonly="true" live="true"></charsheet-field></div></div>')
w(f'      <div class="d5-box d5-calc"><charsheet-rollable label="true" field="system.attributes.spell.attack" roll="1d20"><span class="d5-label d5-roll">{DIE}{b("Spell attack","Attacco con incantesimo")}</span></charsheet-rollable><div class="d5-big"><charsheet-field field="system.attributes.spell.attack" format="signed" readonly="true" live="true"></charsheet-field></div></div>')
w('    </div>')
w(f'    <h4>{b("Spell slots","Slot incantesimo")} <small class="d5-hint">{b("tap a box to mark a slot you have; a Long Rest gives them back", "tocca una casella per segnare gli slot che hai; un riposo lungo li restituisce")}</small></h4>')
w('    <charsheet-table class="d5-list d5-slots" field="system.aotm.slots" template="#d5-slot-row" templatefields="level|key|max" live="true"></charsheet-table>')
w(f'    <h4>{b("Spells","Incantesimi")} <small class="d5-hint">{b("cantrips at will; level 1 spells use a slot — tick the ones you have prepared today", "trucchetti a volontà; quelli di livello 1 usano uno slot — spunta quelli preparati oggi")}</small></h4>')
w('    <charsheet-table class="d5-list d5-spells" field="system.aotm.spellList" template="#d5-spell-row" templatefields="name|levelEn|levelIt|facts|source|path|always" live="true"></charsheet-table>')
w('  </section>')
w(f'  <template id="d5-slot-row"><div class="d5-slot"><span class="d5-slot-l">{b("Level","Livello")} {{{{level}}}}</span><charsheet-boxed field="system.spells.{{{{key}}}}.value" max="system.spells.{{{{key}}}}.max" maxvalue="{{{{max}}}}" showtitle="false" title="Spell slots, level {{{{level}}}}"></charsheet-boxed></div></template>')
w(f'  <template id="d5-spell-row"><div class="d5-spell" data-always="{{{{always}}}}"><span class="d5-spell-l">{b("{{levelEn}}","{{levelIt}}")}</span><span class="d5-spell-n">{{{{name}}}}</span><span class="d5-prep">' + tog("{{path}}.system.preparation.prepared","prepared","preparato") + '</span><small class="d5-spell-f">{{facts}}</small></div></template>')
# features
w('  <section aria-labelledby="d5-ft-h">')
w(f'    <h3 id="d5-ft-h">{b("Features and traits","Privilegi e tratti")} <small class="d5-hint">{b("from your class, species, background and feats; tap “notes” to write your own", "da classe, specie, background e talenti; tocca “note” per scrivere le tue")}</small></h3>')
w('    <charsheet-table class="d5-list d5-features" field="system.aotm.featureList" template="#d5-feature-row" templatefields="name|kindEn|kindIt|text|path" live="true"></charsheet-table>')
w(f'    <div class="d5-box d5-wide d5-profs"><span class="d5-label">{b("Training and languages","Addestramento e lingue")}</span><dl>'
  f'<div><dt>{b("Armour","Armature")}</dt><dd><charsheet-field field="system.aotm.training.armor"></charsheet-field></dd></div>'
  f'<div><dt>{b("Weapons","Armi")}</dt><dd><charsheet-field field="system.aotm.training.weapons"></charsheet-field></dd></div>'
  f'<div><dt>{b("Weapon Mastery","Padronanza")}</dt><dd><charsheet-field field="system.aotm.masteryText" readonly="true" live="true"></charsheet-field></dd></div>'
  f'<div><dt>{b("Tools","Strumenti")}</dt><dd><charsheet-field field="system.aotm.toolsText" readonly="true" live="true"></charsheet-field></dd></div>'
  f'<div><dt>{b("Languages","Lingue")}</dt><dd><charsheet-field field="system.aotm.languagesText" readonly="true" live="true"></charsheet-field></dd></div></dl></div>')
w('  </section>')
w(f'  <template id="d5-feature-row"><div class="d5-feat"><span class="d5-feat-n">{{{{name}}}}</span><small class="d5-feat-k">{b("{{kindEn}}","{{kindIt}}")}</small><p class="d5-feat-t">{{{{text}}}}</p><p class="d5-notes"><span class="d5-label">{b("notes","note")}</span> <charsheet-field field="{{{{path}}}}.system.aotm.notes"></charsheet-field></p></div></template>')
# equipment
w('  <section aria-labelledby="d5-eq-h">')
w(f'    <h3 id="d5-eq-h">{b("Equipment","Equipaggiamento")} <small class="d5-hint">{b("armour counts for your Armor Class while “worn” is ticked", "l’armatura conta per la Classe Armatura finché “indossata” è spuntato")}</small></h3>')
w('    <charsheet-table class="d5-list d5-inventory" field="system.aotm.inventory" template="#d5-item-row" templatefields="name|qty|path|wearable" live="true"></charsheet-table>')
w('    <div class="d5-coins">')
for c, en, it in [("pp","Platinum (pp)","Platino (mp)"),("gp","Gold (gp)","Oro (mo)"),("ep","Electrum (ep)","Electrum (me)"),("sp","Silver (sp)","Argento (ma)"),("cp","Copper (cp)","Rame (mr)")]:
    w(f'      <div><span class="d5-label">{b(en,it)}</span><charsheet-field field="system.currency.{c}"></charsheet-field></div>')
w('    </div>')
w('  </section>')
w(f'  <template id="d5-item-row"><div class="d5-item" data-wear="{{{{wearable}}}}"><span class="d5-item-n">{{{{name}}}}</span><span class="d5-item-q">× <charsheet-field field="{{{{path}}}}.system.quantity"></charsheet-field></span><span class="d5-worn">' + tog("{{path}}.system.equipped","worn","indossata") + '</span></div></template>')
# conditions
w('  <section aria-labelledby="d5-co-h">')
w(f'    <h3 id="d5-co-h">{b("Conditions","Condizioni")}</h3>')
w('    <div class="d5-chips">' + "".join(tog(f"system.conditions.{k}", en, it) for k, en, it in COND) + '</div>')
w('  </section>')
# notes
w('  <section aria-labelledby="d5-no-h">')
w(f'    <h3 id="d5-no-h">{b("Story and notes","Storia e note")}</h3>')
w(f'    <div class="d5-box d5-wide d5-text"><span class="d5-label">{b("Concept and backstory","Idea e passato")}</span><charsheet-field field="system.details.biography.value"></charsheet-field></div>')
w(f'    <div class="d5-box d5-wide d5-text"><span class="d5-label">{b("Notes","Note")}</span><charsheet-field field="system.details.notes"></charsheet-field></div>')
w('  </section>')
w('  <p class="d5-credit" lang="en">This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at <a href="https://www.dndbeyond.com/srd" target="_blank" rel="noopener">https://www.dndbeyond.com/srd</a>. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at <a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noopener">https://creativecommons.org/licenses/by/4.0/legalcode</a>.</p>')
w('  <p class="d5-credit" lang="en">This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at <a href="https://dnd.wizards.com/resources/systems-reference-document" target="_blank" rel="noopener">https://dnd.wizards.com/resources/systems-reference-document</a>. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at <a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noopener">https://creativecommons.org/licenses/by/4.0/legalcode</a>.</p>')
w('</div>')
open(OUT, 'w').write("\n".join(o) + "\n")
