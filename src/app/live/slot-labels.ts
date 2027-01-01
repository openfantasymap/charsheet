/**
 * The Italian names of the slot tables' labels (rules.json `slots`, written in English or in the
 * book's language): tracks, money, conditions, abilities, saves and skills of the systems AOTM
 * ships. The terms of the Italian editions where there is one (D&D 5e, Pathfinder 1e and 2e, Call of
 * Cthulhu 7e); plain Italian for the others' main tracks; a label with no Italian name here stays as
 * the rules write it (skills of the smaller systems, Vampire's attributes). Per system where the same English word has two Italian ones (Sickened: PF1e
 * "Infermo", PF2e "Nauseato"). Pure data: no Angular here.
 */

const IT: Record<string, string> = {
  // ---- groups (the Roll menu's headers, the action bar's selects)
  'Combat': 'Combattimento', 'Abilities': 'Caratteristiche', 'Saves': 'Tiri salvezza', 'Skills': 'Abilità', 'Tracks': 'Tracciati', 'Conditions': 'Condizioni',
  'Currencies': 'Monete', 'Attributes': 'Attributi', 'Characteristics': 'Caratteristiche', 'Actions': 'Azioni', 'Traits': 'Tratti', 'Values': 'Valori',
  // ---- tracks, money, experience (shared)
  'Hit Points': 'Punti ferita', 'Temporary Hit Points': 'Punti ferita temporanei', 'Experience Points': 'Punti esperienza', 'Experience': 'Esperienza',
  'XP': 'PE', 'Level': 'Livello', 'Armor Class': 'Classe armatura', 'Initiative': 'Iniziativa', 'Initiative (Perception)': 'Iniziativa (Percezione)',
  'Platinum Pieces': 'Monete di platino', 'Gold Pieces': 'Monete d’oro', 'Electrum Pieces': 'Monete di electrum', 'Silver Pieces': 'Monete d’argento', 'Copper Pieces': 'Monete di rame',
  'Stress': 'Stress', 'Trauma': 'Trauma', 'Coin': 'Monete', 'Stash': 'Riserva', 'Health': 'Salute', 'Hunger': 'Fame', 'Credits': 'Crediti', 'Wounds': 'Ferite',
  'Hero Points': 'Punti eroe', 'Focus Points': 'Punti focalizzazione', 'Nonlethal Damage': 'Danni non letali',
  // ---- D&D 5e: abilities, saves, skills, the 15 conditions
  'Strength': 'Forza', 'Dexterity': 'Destrezza', 'Constitution': 'Costituzione', 'Intelligence': 'Intelligenza', 'Wisdom': 'Saggezza', 'Charisma': 'Carisma',
  'Strength save': 'Tiro salvezza su Forza', 'Dexterity save': 'Tiro salvezza su Destrezza', 'Constitution save': 'Tiro salvezza su Costituzione',
  'Intelligence save': 'Tiro salvezza su Intelligenza', 'Wisdom save': 'Tiro salvezza su Saggezza', 'Charisma save': 'Tiro salvezza su Carisma',
  'Acrobatics': 'Acrobazia', 'Animal Handling': 'Addestrare animali', 'Arcana': 'Arcano', 'Athletics': 'Atletica', 'Deception': 'Inganno', 'History': 'Storia',
  'Insight': 'Intuizione', 'Intimidation': 'Intimidire', 'Investigation': 'Indagare', 'Medicine': 'Medicina', 'Nature': 'Natura', 'Perception': 'Percezione',
  'Performance': 'Intrattenere', 'Persuasion': 'Persuasione', 'Religion': 'Religione', 'Sleight of Hand': 'Rapidità di mano', 'Stealth': 'Furtività', 'Survival': 'Sopravvivenza',
  'Blinded': 'Accecato', 'Charmed': 'Affascinato', 'Deafened': 'Assordato', 'Exhaustion': 'Indebolimento', 'Frightened': 'Spaventato', 'Grappled': 'Afferrato',
  'Incapacitated': 'Incapacitato', 'Invisible': 'Invisibile', 'Paralyzed': 'Paralizzato', 'Petrified': 'Pietrificato', 'Poisoned': 'Avvelenato', 'Prone': 'Prono',
  'Restrained': 'Trattenuto', 'Stunned': 'Stordito', 'Unconscious': 'Privo di sensi',
  // ---- Pathfinder (both editions)
  'Dying': 'Morente', 'Confused': 'Confuso', 'Dazzled': 'Abbagliato', 'Fascinated': 'Affascinato', 'Fatigued': 'Affaticato', 'Fortitude': 'Tempra', 'Reflex': 'Riflessi', 'Will': 'Volontà',
  'Diplomacy': 'Diplomazia',
  // ---- Pathfinder 1e
  'Bleed': 'Sanguinamento', 'Cowering': 'Rannicchiato', 'Dazed': 'Frastornato', 'Entangled': 'Intralciato', 'Exhausted': 'Esausto', 'Helpless': 'Indifeso',
  'Nauseated': 'Nauseato', 'Panicked': 'In preda al panico', 'Pinned': 'Immobilizzato', 'Shaken': 'Scosso', 'Staggered': 'Barcollante', 'Stable': 'Stabile',
  'Combat Maneuver Bonus': 'Bonus di manovra in combattimento', 'Appraise': 'Valutare', 'Bluff': 'Raggirare', 'Climb': 'Scalare', 'Craft': 'Artigianato',
  'Disable Device': 'Disattivare congegni', 'Disguise': 'Camuffare', 'Escape Artist': 'Artista della fuga', 'Fly': 'Volare', 'Handle Animal': 'Addestrare animali',
  'Heal': 'Guarire', 'Intimidate': 'Intimidire', 'Linguistics': 'Linguistica', 'Perform': 'Intrattenere', 'Profession': 'Professione', 'Ride': 'Cavalcare',
  'Sense Motive': 'Intuizione', 'Spellcraft': 'Sapienza magica', 'Swim': 'Nuotare', 'Use Magic Device': 'Utilizzare congegni magici',
  'Knowledge (arcana)': 'Conoscenze (arcane)', 'Knowledge (dungeoneering)': 'Conoscenze (dungeon)', 'Knowledge (engineering)': 'Conoscenze (ingegneria)',
  'Knowledge (geography)': 'Conoscenze (geografia)', 'Knowledge (history)': 'Conoscenze (storia)', 'Knowledge (local)': 'Conoscenze (locali)',
  'Knowledge (nature)': 'Conoscenze (natura)', 'Knowledge (nobility)': 'Conoscenze (nobiltà)', 'Knowledge (planes)': 'Conoscenze (piani)', 'Knowledge (religion)': 'Conoscenze (religioni)',
  // ---- Pathfinder 2e
  'Wounded': 'Ferito', 'Doomed': 'Condannato', 'Clumsy': 'Goffo', 'Drained': 'Prosciugato', 'Enfeebled': 'Indebolito', 'Stupefied': 'Instupidito', 'Slowed': 'Rallentato',
  'Grabbed': 'Afferrato', 'Immobilized': 'Immobilizzato', 'Off-Guard': 'Impreparato', 'Crafting': 'Artigianato', 'Occultism': 'Occultismo', 'Society': 'Società', 'Thievery': 'Furto',
  // ---- Call of Cthulhu 7e
  'Sanity': 'Sanità mentale', 'Luck': 'Fortuna', 'Magic Points': 'Punti magia', 'Cash': 'Contanti', 'Move': 'Movimento', 'Build': 'Corporatura', 'Damage Bonus': 'Bonus al danno',
  'Temporary Insanity': 'Follia temporanea', 'Indefinite Insanity': 'Follia indefinita', 'Major Wound': 'Ferita grave',
  'STR': 'FOR', 'CON': 'COS', 'SIZ': 'TAG', 'DEX': 'DES', 'APP': 'FAS', 'INT': 'INT', 'POW': 'POT', 'EDU': 'IST',
  'Accounting': 'Contabilità', 'Anthropology': 'Antropologia', 'Archaeology': 'Archeologia', 'Charm': 'Fascino', 'Credit Rating': 'Valore di credito',
  'Cthulhu Mythos': 'Miti di Cthulhu', 'Dodge': 'Schivare', 'Drive Auto': 'Guidare auto', 'Electrical Repair': 'Riparazioni elettriche', 'Fast Talk': 'Raggirare',
  'Fighting (Brawl)': 'Combattere (rissa)', 'Firearms (Handgun)': 'Armi da fuoco (pistola)', 'Firearms (Rifle/Shotgun)': 'Armi da fuoco (fucile)', 'First Aid': 'Pronto soccorso',
  'Jump': 'Saltare', 'Language (Own)': 'Lingua (madre)', 'Law': 'Legge', 'Library Use': 'Biblioteconomia', 'Listen': 'Ascoltare', 'Locksmith': 'Scassinare',
  'Mechanical Repair': 'Riparazioni meccaniche', 'Natural World': 'Mondo naturale', 'Navigate': 'Orientamento', 'Occult': 'Occultismo', 'Operate Heavy Machinery': 'Manovrare macchinari pesanti',
  'Persuade': 'Persuasione', 'Psychoanalysis': 'Psicanalisi', 'Psychology': 'Psicologia', 'Spot Hidden': 'Individuare', 'Throw': 'Lanciare', 'Track': 'Seguire tracce',
  // ---- Daggerheart
  'Hit Points marked': 'Punti ferita segnati', 'Stress marked': 'Stress segnato', 'Hope': 'Speranza', 'Armor Slots marked': 'Slot armatura segnati', 'Evasion': 'Evasione',
  'Armor Score': 'Punteggio armatura', 'Major threshold': 'Soglia maggiore', 'Severe threshold': 'Soglia grave', 'Proficiency': 'Competenza', 'Agility': 'Agilità',
  'Finesse': 'Finezza', 'Instinct': 'Istinto', 'Presence': 'Presenza', 'Knowledge': 'Conoscenza', 'Gold: handfuls': 'Oro: manciate', 'Gold: bags': 'Oro: borse', 'Gold: chest': 'Oro: forziere',
  // ---- Fallout
  'Luck points': 'Punti fortuna', 'Radiation damage': 'Danni da radiazioni', 'Thirst': 'Sete', 'Sleep': 'Sonno', 'Fatigue': 'Fatica', 'Intoxication': 'Intossicazione',
  'Caps': 'Tappi', 'Well rested': 'Ben riposato',
  // ---- Vampire 5e
  'Health: superficial damage': 'Salute: danni superficiali', 'Health: aggravated damage': 'Salute: danni aggravati', 'Willpower: superficial damage': 'Forza di volontà: danni superficiali',
  'Willpower: aggravated damage': 'Forza di volontà: danni aggravati', 'Humanity': 'Umanità', 'Stains': 'Macchie', 'Blood Potency': 'Potenza del sangue', 'Health (max)': 'Salute (massimo)',
  'Willpower (max)': 'Forza di volontà (massimo)', 'Experience (total)': 'Esperienza (totale)', 'Experience spent': 'Esperienza spesa',
  // ---- Blades in the Dark and its family (the main tracks and the traumas)
  'Healing Clock': 'Orologio della guarigione', 'Playbook Xp': 'PE del libretto', 'Insight Xp': 'PE di Intuito', 'Prowess Xp': 'PE di Prodezza', 'Resolve Xp': 'PE di Determinazione',
  'Cold': 'Freddo', 'Haunted': 'Tormentato', 'Obsessed': 'Ossessionato', 'Paranoid': 'Paranoico', 'Reckless': 'Avventato', 'Soft': 'Rammollito', 'Unstable': 'Instabile', 'Vicious': 'Crudele',
  'Armor': 'Armatura', 'Heavy': 'Pesante', 'Special': 'Speciale',
  // ---- Star Trek Adventures
  'Determination': 'Determinazione', 'Reputation': 'Reputazione',
};

/** The same English word, another Italian one in this system. */
const IT_BY: Record<string, Record<string, string>> = {
  pf1e: {
    Sickened: 'Infermo', Frightened: 'Spaventato', Insight: 'Intuizione', Perception: 'Percezione', Grappled: 'In lotta', Broken: 'Rotto', Dead: 'Morto', Disabled: 'Inabile',
    'Energy Drained': 'Risucchio di energia', 'Flat-Footed': 'Colto alla sprovvista', Incorporeal: 'Incorporeo', Invisible: 'Invisibile', Petrified: 'Pietrificato',
    'Combat Maneuver Defense': 'Difesa da manovra in combattimento', 'Base Attack Bonus': 'Bonus di attacco base', Speed: 'Velocità', 'Skill ranks': 'Gradi di abilità',
    Classes: 'Classi', 'Favored Class': 'Classe preferita', 'Spells per Day': 'Incantesimi al giorno', Spells: 'Incantesimi', Details: 'Dettagli',
  },
  pf2e: { Sickened: 'Nauseato', Medicine: 'Medicina', Athletics: 'Atletica' },
  // A Nocturne: its actions and attributes stay the game's words; AOTM's Italian for the rest
  nocturne: {
    'Auto-doc Time': 'Tempo di auto-doc', Ruthless: 'Spietato', Secretive: 'Riservato', 'Guts Xp': 'PE di Guts', 'Savvy Xp': 'PE di Savvy', 'Systems Xp': 'PE di Systems',
    Armour: 'Corazza', 'Special Armour': 'Corazza speciale', Items: 'Oggetti',
  },
  vtm5: { Strength: 'Forza', Dexterity: 'Destrezza', Intelligence: 'Intelligenza', Charisma: 'Carisma' },
  // 7th Sea 2e: AOTM's own Italian for the game's terms (not an Italian edition's)
  '7s2e': {
    Traits: 'Tratti', Skills: 'Abilità', 'Hero Points': 'Punti Eroe', Wounds: 'Ferite', 'Dramatic Wounds': 'Ferite Drammatiche', Corruption: 'Corruzione',
    Wealth: 'Ricchezza', Favor: 'Favore', Brawn: 'Vigore', Finesse: 'Finezza', Resolve: 'Risolutezza', Wits: 'Acume', Panache: 'Panache',
    Aim: 'Mira', Athletics: 'Atletica', Brawl: 'Rissa', Convince: 'Convincere', Empathy: 'Empatia', Hide: 'Nascondersi', Intimidate: 'Intimidire',
    Notice: 'Notare', Perform: 'Esibirsi', Ride: 'Cavalcare', Sailing: 'Navigare', Scholarship: 'Erudizione', Tempt: 'Tentare', Theft: 'Furto',
    Warfare: 'Arte della guerra', Weaponry: 'Armi', Villain: 'Malvagio', 'Villain Strength': 'Forza del Malvagio', 'Villain Influence': 'Influenza del Malvagio',
    Villainy: 'Malvagità', 'Brute Squad': 'Squadra di sgherri', 'Brute Squad Strength': 'Forza della squadra',
  },
};

/** A slot's label in the app's language (`lang`), the rules' own when there is none. */
export function slotLabel(ruleset: string, label: string, lang: string): string {
  if (lang !== 'it' || !label) return label;
  const own = IT_BY[ruleset]?.[label] ?? IT[label];
  if (own) return own;
  // PF1e's made ones: "Climb ranks", "Spells left, level 3"
  if (ruleset === 'pf1e') {
    const r = /^(.+) ranks$/.exec(label);
    if (r) return `Gradi: ${slotLabel(ruleset, r[1], lang)}`;
    const sp = /^Spells left, level (\d)$/.exec(label);
    if (sp) return `Incantesimi rimasti, livello ${sp[1]}`;
  }
  return label;
}
