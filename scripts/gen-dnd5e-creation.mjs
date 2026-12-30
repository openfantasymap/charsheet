#!/usr/bin/env node
// Writes the 5e guided creation's data (src/assets/templates/dnd5e/character/data/*.json) from the
// SRD 5.2 open dataset (openfantasymap/srd52-ontorag, ontology/properties.jsonl: structured fields,
// CC BY 4.0) and AOTM's own short texts below (the "what it plays like" lines, one-line summaries,
// Italian). Only SRD 5.2 content: its 12 classes (subclasses by name at level 3), 4 backgrounds,
// 9 species, origin and fighting style feats, cantrips and level 1 spells, weapons, armour, gear;
// and for the level-up wizard (levels.json, spells-high.json) the class tables (content/chunks: the
// SRD's own tables), class and subclass features by name per level, the SRD's feats, invocations,
// metamagic options and the spells of levels 2–9.
//   node scripts/gen-dnd5e-creation.mjs [path/to/srd52-ontorag]   (default /srv/ofm/srd52-ontorag)
//   node scripts/gen-dnd5e-creation.mjs --check                   (the files are up to date)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const check = args.includes('--check');
const srcDir = args.find((a) => !a.startsWith('--')) || process.env.SRD52 || '/srv/ofm/srd52-ontorag';
const out = new URL('../src/assets/templates/dnd5e/character/data/', import.meta.url).pathname;

const props = readFileSync(join(srcDir, 'ontology/properties.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const byClass = (c) => props.filter((e) => e.class === c);
const find = (c, label) => {
  const e = props.find((x) => x.class === c && x.label.toLowerCase() === label.toLowerCase());
  if (!e) throw new Error(`SRD 5.2: no ${c} "${label}"`);
  return e;
};
const L = (en, it) => ({ en, it: it ?? en });

const ABIL = { str: L('Strength', 'Forza'), dex: L('Dexterity', 'Destrezza'), con: L('Constitution', 'Costituzione'), int: L('Intelligence', 'Intelligenza'), wis: L('Wisdom', 'Saggezza'), cha: L('Charisma', 'Carisma') };
const ABIL_KEY = { Strength: 'str', Dexterity: 'dex', Constitution: 'con', Intelligence: 'int', Wisdom: 'wis', Charisma: 'cha' };
const SKILL = {
  acr: ['Acrobatics', 'Acrobazia'], ani: ['Animal Handling', 'Addestrare Animali'], arc: ['Arcana', 'Arcano'], ath: ['Athletics', 'Atletica'],
  dec: ['Deception', 'Inganno'], his: ['History', 'Storia'], ins: ['Insight', 'Intuizione'], itm: ['Intimidation', 'Intimidire'],
  inv: ['Investigation', 'Indagare'], med: ['Medicine', 'Medicina'], nat: ['Nature', 'Natura'], prc: ['Perception', 'Percezione'],
  prf: ['Performance', 'Intrattenere'], per: ['Persuasion', 'Persuasione'], rel: ['Religion', 'Religione'], slt: ['Sleight of Hand', 'Rapidità di Mano'],
  ste: ['Stealth', 'Furtività'], sur: ['Survival', 'Sopravvivenza'],
};
const SKILL_KEY = Object.fromEntries(Object.entries(SKILL).map(([k, [en]]) => [en, k]));
const joinL = (keys, table, sep = { en: ', ', it: ', ' }) => L(keys.map((k) => table[k].en ?? table[k][0]).join(sep.en), keys.map((k) => table[k].it ?? table[k][1]).join(sep.it));
const skillL = Object.fromEntries(Object.entries(SKILL).map(([k, [en, it]]) => [k, L(en, it)]));

// ------------------------------------------------------------------------------- items

const SCHOOL = { Abjuration: ['abj', 'Abiurazione'], Conjuration: ['con', 'Evocazione (conj.)'], Divination: ['div', 'Divinazione'], Enchantment: ['enc', 'Ammaliamento'], Evocation: ['evo', 'Invocazione'], Illusion: ['ill', 'Illusione'], Necromancy: ['nec', 'Necromanzia'], Transmutation: ['trs', 'Trasmutazione'] };
SCHOOL.Conjuration[1] = 'Evocazione';
const TIME_IT = { Action: 'Azione', 'Bonus Action': 'Azione bonus', Reaction: 'Reazione' };

function weaponItem(name, qty = 1, extra = {}) {
  const e = find('Weapon', name);
  const p = e.properties;
  const [n, d] = String(p.damage).includes('d') ? p.damage.split('d').map(Number) : [Number(p.damage) || 1, 1];
  const ids = { Finesse: 'fin', Light: 'lgt', Thrown: 'thr', Versatile: 'ver', Heavy: 'hvy', 'Two-Handed': 'two', Ammunition: 'amm', Reach: 'rch', Loading: 'lod' };
  const props_ = (p.properties || []).map((x) => ids[x.split(/[\s(]/)[0]] || ids[x.replace(/ \(.*$/, '')]).filter(Boolean);
  const ver = (p.properties || []).find((x) => x.startsWith('Versatile'));
  const vm = ver && /(\d+)d(\d+)/.exec(ver);
  const range = /(\d+)\s*ft\./.exec(p.normal_range || '');
  const long = /(\d+)\s*ft\./.exec(p.long_range || '');
  return {
    type: 'weapon', name: extra.name || e.label,
    system: {
      type: { value: `${p.category === 'Martial' ? 'martial' : 'simple'}${p.kind === 'Ranged' ? 'R' : 'M'}`, baseItem: e.label.toLowerCase().replace(/[^a-z]+/g, '') },
      damage: { base: { number: n, denomination: d, types: [String(p.damage_type).toLowerCase()] }, ...(vm ? { versatile: { number: Number(vm[1]), denomination: Number(vm[2]) } } : {}) },
      properties: props_, mastery: p.mastery, quantity: qty, equipped: extra.equipped ?? true,
      ...(range ? { range: { value: Number(range[1]), long: long ? Number(long[1]) : null, units: 'ft' } } : {}),
      description: { value: `${p.category} ${p.kind.toLowerCase()} weapon · ${p.damage} ${String(p.damage_type).toLowerCase()}${(p.properties || []).length ? ` · ${p.properties.join(', ')}` : ''} · Mastery: ${p.mastery}` },
    },
  };
}

function armorItem(name) {
  const e = find('Armor', name);
  const p = e.properties;
  const t = p.category.startsWith('Light') ? 'light' : p.category.startsWith('Medium') ? 'medium' : p.category.startsWith('Heavy') ? 'heavy' : 'shield';
  const ac = Number(/\d+/.exec(p.armor_class)[0]);
  const dex = t === 'light' ? null : t === 'medium' ? 2 : 0;
  return {
    type: 'equipment', name: e.label,
    system: {
      type: { value: t }, armor: { value: ac, ...(t === 'shield' ? {} : { dex }) }, equipped: true, quantity: 1,
      ...(p.strength ? { strength: Number(/\d+/.exec(p.strength)[0]) } : {}), ...(p.stealth ? { properties: ['stealthDisadvantage'] } : {}),
      description: { value: `${p.category} · AC ${p.armor_class}${p.strength ? ` · needs ${p.strength}` : ''}${p.stealth ? ' · Stealth Disadvantage' : ''}` },
    },
  };
}

function gearItem(name, qty = 1, as) {
  const g = props.find((x) => (x.class === 'Gear' || x.class === 'Tool') && x.label.toLowerCase() === name.toLowerCase());
  if (!g) throw new Error(`SRD 5.2: no gear or tool "${name}"`);
  return { type: g.class === 'Tool' ? 'tool' : 'loot', name: as || g.label, system: { quantity: qty } };
}

/** A package: [kind, name, qty, display name] entries, and gold. */
function pkg(key, entries, gp, text) {
  const items = entries.map(([k, name, qty = 1, as]) => (k === 'w' ? weaponItem(name, qty, as ? { name: as } : {}) : k === 'a' ? armorItem(name) : gearItem(name, qty, as)));
  return { key, label: L(`Package ${key}`, `Pacchetto ${key}`), text, items, add: { 'system.currency.gp': gp } };
}
const gold = (key, gp) => ({ key, label: L(`${key}: gold instead`, `${key}: oro invece`), text: L(`${gp} GP to buy your own equipment (with your GM).`, `${gp} mo per comprare l’equipaggiamento (con il tuo GM).`), items: [], add: { 'system.currency.gp': gp } });

// ------------------------------------------------------------------------------- spells

/** Labels the dataset's markdown source misspells (checked against the SRD 5.2 PDF). */
const LABEL_FIX = { Thunderwavea: 'Thunderwave' };
const allSpells = byClass('Spell').map((s) => {
  const p = s.properties;
  const label = LABEL_FIX[s.label] || s.label;
  const [school, schoolIt] = SCHOOL[p.school] || [String(p.school).slice(0, 3).toLowerCase(), p.school];
  const conc = p.concentration && !/Concentration/.test(p.duration || '');
  const facts = [p.school, p.casting_time, p.range, (p.components || []).join(', '), p.duration].filter(Boolean).join(' · ') + (conc ? ' · Concentration' : '') + (p.ritual ? ' · Ritual' : '');
  const it = (x) => String(x ?? '').replace(/\bInstantaneous\b/, 'Istantanea').replace(/\bSelf\b/, 'Personale').replace(/\bTouch\b/, 'Contatto').replace(/\bfeet\b/, 'piedi')
    .replace(/\bConcentration, up to\b/, 'Concentrazione, fino a').replace(/\bUntil dispelled\b/, 'Finché non dissolto').replace(/\b(\d+) hours?\b/, (m, n) => `${n} ${n === '1' ? 'ora' : 'ore'}`)
    .replace(/\b(\d+) minutes?\b/, (m, n) => `${n} ${n === '1' ? 'minuto' : 'minuti'}`).replace(/\b(\d+) days?\b/, (m, n) => `${n} ${n === '1' ? 'giorno' : 'giorni'}`).replace(/\bRound\b/i, 'round');
  const factsIt = [schoolIt, TIME_IT[p.casting_time] || it(p.casting_time), it(p.range), (p.components || []).join(', '), it(p.duration)].filter(Boolean).join(' · ') + (conc ? ' · Concentrazione' : '') + (p.ritual ? ' · Rituale' : '');
  return {
    type: 'spell', name: label, text: L(facts, factsIt),
    system: {
      level: p.level, school, activation: { type: String(p.casting_time).toLowerCase() }, ritual: !!p.ritual, concentration: !!p.concentration,
      components: p.components || [], range: { text: p.range }, duration: { text: p.duration },
      preparation: { mode: p.level === 0 ? 'atwill' : 'prepared', prepared: true },
      description: { value: L(facts, factsIt) },
      aotm: { classes: p.classes || [] },
    },
  };
}).sort((a, b) => a.system.level - b.system.level || a.name.localeCompare(b.name));
/** Cantrips and level 1 spells (the creation wizard's), and levels 2–9 (the level-up wizard's). */
const spells = allSpells.filter((s) => s.system.level <= 1);
const spellsHigh = allSpells.filter((s) => s.system.level >= 2);
const allSpellNames = new Set(allSpells.map((s) => s.name));
const spellNames = new Set(spells.map((s) => s.name));
const spellRef = (name) => {
  if (!spellNames.has(name)) throw new Error(`SRD 5.2: no cantrip or level 1 spell "${name}"`);
  const s = structuredClone(spells.find((x) => x.name === name));
  delete s.text;
  delete s.system.aotm;
  return s;
};

// ------------------------------------------------------------------------------- feats and features

const feat = (name, kind, text, req) => ({ type: 'feat', name, system: { type: { value: kind }, ...(req ? { requirements: req } : {}), description: { value: text } } });
const FEATS = {
  Alert: L('Add your Proficiency Bonus to Initiative; after rolling Initiative you may swap it with a willing ally.', 'Aggiungi il bonus di competenza all’Iniziativa; dopo il tiro puoi scambiarla con un alleato consenziente.'),
  'Magic Initiate': L('Two cantrips and one level 1 spell from one list (Cleric, Druid or Wizard); the level 1 spell once a day without a slot.', 'Due trucchetti e un incantesimo di livello 1 da una lista (Chierico, Druido o Mago); quello di livello 1 una volta al giorno senza slot.'),
  'Savage Attacker': L('Once per turn, roll a weapon’s damage dice twice and use either roll.', 'Una volta per turno, tira due volte i dadi di danno dell’arma e usa il risultato che vuoi.'),
  Skilled: L('Proficiency in any three skills or tools.', 'Competenza in tre abilità o strumenti a scelta.'),
  Archery: L('+2 to attack rolls with ranged weapons.', '+2 ai tiri per colpire con le armi a distanza.'),
  Defense: L('+1 to Armor Class while you wear Light, Medium or Heavy armour.', '+1 alla Classe Armatura mentre indossi un’armatura leggera, media o pesante.'),
  'Great Weapon Fighting': L('With a Two-Handed or Versatile weapon held in two hands, treat a 1 or 2 on a damage die as a 3.', 'Con un’arma a due mani o versatile impugnata a due mani, un 1 o 2 su un dado di danno vale 3.'),
  'Two-Weapon Fighting': L('Add your ability modifier to the damage of the extra attack with a Light weapon.', 'Aggiungi il modificatore di caratteristica al danno dell’attacco extra con un’arma leggera.'),
};
for (const f of Object.keys(FEATS)) find('Feat', f);
const featItem = (name, kind = 'feat', as) => feat(as || name, kind, FEATS[name], kind === 'feat' ? 'Origin feat' : undefined);
const style = (name) => ({ key: name, label: name, text: FEATS[name], items: [feat(name, 'feat', FEATS[name], 'Fighting Style')] });

const F = (cls, name, en, it) => {
  const e = props.find((x) => x.class === 'ClassFeature' && x.properties.class === cls && x.label === name);
  if (!e) throw new Error(`SRD 5.2: no ${cls} feature "${name}"`);
  return feat(name, 'class', L(en, it), `${cls} 1`);
};

// ------------------------------------------------------------------------------- classes

const ALL_SKILLS = Object.keys(SKILL);
const skills = (list) => list.map((s) => { const k = SKILL_KEY[s]; if (!k) throw new Error(`skill ${s}`); return k; });
const simpleMartial = (melee) => byClass('Weapon').filter((w) => !melee || w.properties.kind === 'Melee').map((w) => w.label);
const rogueWeapons = byClass('Weapon').filter((w) => w.properties.category === 'Simple' || (w.properties.properties || []).some((p) => /^(Finesse|Light)/.test(p))).map((w) => w.label);
/** The eight mastery properties in a few words (AOTM's own). */
const MASTERY = {
  Cleave: ['a hit lets you strike a second foe next to it', 'un colpo ti fa colpire un secondo nemico accanto'],
  Graze: ['a miss still deals your ability modifier in damage', 'anche un mancato colpo infligge il modificatore di caratteristica'],
  Nick: ['the extra Light-weapon attack is part of your action', 'l’attacco extra con arma leggera fa parte della tua azione'],
  Push: ['a hit pushes a Large or smaller foe 10 ft away', 'un colpo spinge via di 3 m un nemico Grande o più piccolo'],
  Sap: ['a hit gives the foe Disadvantage on its next attack', 'un colpo dà Svantaggio al prossimo attacco del nemico'],
  Slow: ['a hit cuts the foe’s Speed by 10 ft', 'un colpo riduce di 3 m la velocità del nemico'],
  Topple: ['a hit can knock the foe Prone (a Constitution save)', 'un colpo può buttare a terra il nemico (TS su Costituzione)'],
  Vex: ['a hit gives you Advantage on your next attack at it', 'un colpo ti dà Vantaggio al prossimo attacco contro di lui'],
};
const masteryOptions = (names) => names.map((n) => {
  const w = find('Weapon', n);
  const m = w.properties.mastery;
  const [en, it] = MASTERY[m] || ['', ''];
  return { key: n, label: n, text: L(`${m}: ${en}`, `${m}: ${it}`) };
});
const INSTRUMENTS = ['Bagpipes', 'Drum', 'Dulcimer', 'Flute', 'Horn', 'Lute', 'Lyre', 'Pan Flute', 'Shawm', 'Viol'];
const GAMING = ['Dice', 'Dragonchess', 'Playing Cards', 'Three-Dragon Ante'];
const ARTISAN = byClass('Tool').filter((t) => t.properties.tool_group === "Artisan's Tools").map((t) => t.label);
const toolOpts = (list) => list.map((t) => ({ key: t, label: t }));

const SPELLCASTING = {
  Bard: ['full', 'cha', 2, 4], Cleric: ['full', 'wis', 3, 4], Druid: ['full', 'wis', 2, 4], Paladin: ['half', 'cha', 0, 2], Ranger: ['half', 'wis', 0, 2],
  Sorcerer: ['full', 'cha', 4, 2], Warlock: ['pact', 'cha', 2, 2], Wizard: ['full', 'int', 3, 6],
};

const CLASS_DATA = {
  Barbarian: {
    plays: L('A furious front-line warrior: you shrug off blows, hit hard while raging, and fight best without heavy armour.', 'Un guerriero furioso in prima linea: incassi i colpi, colpisci forte in ira e combatti meglio senza armatura pesante.'),
    gloss: 'Barbaro', ac: 'unarmoredBarb',
    features: [['Rage', 'A Bonus Action: Resistance to Bludgeoning, Piercing and Slashing damage, extra damage with Strength attacks, Advantage on Strength checks and saves. 2 uses per Long Rest.', 'Azione bonus: Resistenza ai danni contundenti, perforanti e taglienti, danni extra con gli attacchi di Forza, Vantaggio a prove e tiri salvezza di Forza. 2 usi per riposo lungo.'],
      ['Unarmored Defense', 'Without armour, your AC is 10 + Dexterity + Constitution modifiers (a Shield still adds).', 'Senza armatura la tua CA è 10 + modificatori di Destrezza e Costituzione (lo scudo si aggiunge).'],
      ['Weapon Mastery', 'Use the mastery property of two kinds of melee weapons you choose.', 'Usi la proprietà di padronanza di due tipi di armi da mischia a scelta.']],
    mastery: { count: 2, options: simpleMartial(true), help: L('Two kinds of Simple or Martial melee weapons: you use their mastery property.', 'Due tipi di armi semplici o da guerra da mischia: ne usi la proprietà di padronanza.') },
    equipment: [pkg('A', [['w', 'Greataxe'], ['w', 'Handaxe', 4], ['g', "Explorer's Pack"]], 15, L("Greataxe, 4 Handaxes, Explorer's Pack, 15 GP")), gold('B', 75)],
  },
  Bard: {
    plays: L('A performer whose music and words are magic: you inspire allies, know a bit of everything, and cast spells with Charisma.', 'Un artista la cui musica e le cui parole sono magia: ispiri gli alleati, sai un po’ di tutto e lanci incantesimi con il Carisma.'),
    gloss: 'Bardo',
    features: [['Bardic Inspiration', 'A Bonus Action: give an ally a d6 to add to a failed d20 test. Uses: your Charisma modifier per Long Rest.', 'Azione bonus: dai a un alleato un d6 da aggiungere a una prova d20 fallita. Usi: il tuo modificatore di Carisma per riposo lungo.'],
      ['Spellcasting', 'You cast Bard spells with Charisma.', 'Lanci incantesimi da bardo con il Carisma.']],
    tools: { count: 3, options: INSTRUMENTS, label: L('Three musical instruments', 'Tre strumenti musicali') },
    equipment: [pkg('A', [['a', 'Leather Armor'], ['w', 'Dagger', 2], ['g', 'Musical Instrument'], ['g', "Entertainer's Pack"]], 19, L("Leather Armor, 2 Daggers, a Musical Instrument, Entertainer's Pack, 19 GP", "Armatura di cuoio, 2 pugnali, uno strumento musicale, dotazione da intrattenitore, 19 mo")), gold('B', 90)],
  },
  Cleric: {
    plays: L('A champion of a god: you heal and protect your friends, wear armour, and cast divine spells with Wisdom.', 'Un campione di una divinità: curi e proteggi gli amici, indossi armature e lanci incantesimi divini con la Saggezza.'),
    gloss: 'Chierico',
    features: [['Spellcasting', 'You cast Cleric spells with Wisdom.', 'Lanci incantesimi da chierico con la Saggezza.'],
      ['Divine Order', 'Your sacred role: Protector (martial weapons, heavy armour) or Thaumaturge (an extra cantrip, a bonus to Arcana and Religion).', 'Il tuo ruolo sacro: Protettore (armi da guerra, armatura pesante) o Taumaturgo (un trucchetto in più, bonus ad Arcano e Religione).']],
    option: { id: 'Divine Order', label: L('Divine Order', 'Ordine Divino'), help: L('Your sacred role.', 'Il tuo ruolo sacro.'), options: [
      { key: 'Protector', label: L('Protector', 'Protettore'), text: L('Martial weapons and Heavy armour training.', 'Armi da guerra e addestramento con armature pesanti.'), items: [feat('Divine Order: Protector', 'class', L('Proficiency with Martial weapons; training with Heavy armour.', 'Competenza nelle armi da guerra; addestramento con le armature pesanti.'), 'Cleric 1')] },
      { key: 'Thaumaturge', label: L('Thaumaturge', 'Taumaturgo'), text: L('One extra Cleric cantrip; add your Wisdom modifier (at least +1) to Arcana and Religion checks.', 'Un trucchetto da chierico in più; aggiungi il modificatore di Saggezza (almeno +1) alle prove di Arcano e Religione.'), items: [feat('Divine Order: Thaumaturge', 'class', L('One extra Cleric cantrip; your Wisdom modifier (minimum +1) added to Intelligence (Arcana or Religion) checks.', 'Un trucchetto da chierico in più; il modificatore di Saggezza (minimo +1) si aggiunge alle prove di Intelligenza (Arcano o Religione).'), 'Cleric 1')] },
    ] },
    equipment: [pkg('A', [['a', 'Chain Shirt'], ['a', 'Shield'], ['w', 'Mace'], ['g', 'Holy Symbol'], ['g', "Priest's Pack"]], 7, L("Chain Shirt, Shield, Mace, Holy Symbol, Priest's Pack, 7 GP")), gold('B', 110)],
  },
  Druid: {
    plays: L('A keeper of the wild: you speak with animals, call on nature’s magic with Wisdom, and later take animal shapes.', 'Un custode della natura: parli con gli animali, usi la magia della natura con la Saggezza e poi assumi forme animali.'),
    gloss: 'Druido', languages: ['Druidic'], fixedTools: ['Herbalism Kit'], alwaysPrepared: ['Speak with Animals'],
    features: [['Spellcasting', 'You cast Druid spells with Wisdom.', 'Lanci incantesimi da druido con la Saggezza.'],
      ['Druidic', 'You know Druidic and always have Speak with Animals prepared.', 'Conosci il druidico e hai sempre preparato Parlare con gli animali.'],
      ['Primal Order', 'Your role: Magician (an extra cantrip, a bonus to Arcana and Nature) or Warden (martial weapons, medium armour).', 'Il tuo ruolo: Mago della natura (un trucchetto in più, bonus ad Arcano e Natura) o Guardiano (armi da guerra, armatura media).']],
    option: { id: 'Primal Order', label: L('Primal Order', 'Ordine Primordiale'), help: L('Your role among druids.', 'Il tuo ruolo tra i druidi.'), options: [
      { key: 'Magician', label: L('Magician', 'Mago'), text: L('One extra Druid cantrip; add your Wisdom modifier (at least +1) to Arcana and Nature checks.', 'Un trucchetto da druido in più; aggiungi il modificatore di Saggezza (almeno +1) alle prove di Arcano e Natura.'), items: [feat('Primal Order: Magician', 'class', L('One extra Druid cantrip; your Wisdom modifier (minimum +1) added to Intelligence (Arcana or Nature) checks.', 'Un trucchetto da druido in più; il modificatore di Saggezza (minimo +1) si aggiunge alle prove di Intelligenza (Arcano o Natura).'), 'Druid 1')] },
      { key: 'Warden', label: L('Warden', 'Guardiano'), text: L('Martial weapons and Medium armour training.', 'Armi da guerra e addestramento con armature medie.'), items: [feat('Primal Order: Warden', 'class', L('Proficiency with Martial weapons; training with Medium armour.', 'Competenza nelle armi da guerra; addestramento con le armature medie.'), 'Druid 1')] },
    ] },
    equipment: [pkg('A', [['a', 'Leather Armor'], ['a', 'Shield'], ['w', 'Sickle'], ['w', 'Quarterstaff', 1, 'Quarterstaff (Druidic Focus)'], ['g', "Explorer's Pack"], ['g', 'Herbalism Kit']], 9, L("Leather Armor, Shield, Sickle, Quarterstaff (Druidic Focus), Explorer's Pack, Herbalism Kit, 9 GP")), gold('B', 50)],
  },
  Fighter: {
    plays: L('A master of weapons and armour: the simplest class to start with, tough, with the most attacks and a style of your choice.', 'Un maestro di armi e armature: la classe più semplice per iniziare, resistente, con più attacchi e uno stile a scelta.'),
    gloss: 'Guerriero',
    features: [['Fighting Style', 'A Fighting Style feat of your choice (Defense is a good start).', 'Un talento di Stile di combattimento a scelta (Difesa è un buon inizio).'],
      ['Second Wind', 'A Bonus Action: regain 1d10 + your Fighter level Hit Points. 2 uses, back after a Short or Long Rest.', 'Azione bonus: recuperi 1d10 + il tuo livello da guerriero in punti ferita. 2 usi, tornano dopo un riposo breve o lungo.'],
      ['Weapon Mastery', 'Use the mastery property of three kinds of weapons you choose.', 'Usi la proprietà di padronanza di tre tipi di armi a scelta.']],
    option: { id: 'Fighting Style', label: L('Fighting Style', 'Stile di combattimento'), help: L('A feat that shapes how you fight. Defense is recommended for a first character.', 'Un talento che definisce come combatti. Difesa è consigliato per un primo personaggio.'), options: [style('Defense'), style('Archery'), style('Great Weapon Fighting'), style('Two-Weapon Fighting')] },
    mastery: { count: 3, options: simpleMartial(false), help: L('Three kinds of Simple or Martial weapons: you use their mastery property.', 'Tre tipi di armi semplici o da guerra: ne usi la proprietà di padronanza.') },
    equipment: [pkg('A', [['a', 'Chain Mail'], ['w', 'Greatsword'], ['w', 'Flail'], ['w', 'Javelin', 8], ['g', "Dungeoneer's Pack"]], 4, L("Chain Mail, Greatsword, Flail, 8 Javelins, Dungeoneer's Pack, 4 GP", "Cotta di maglia, spadone, mazzafrusto, 8 giavellotti, dotazione da avventuriero, 4 mo")),
      pkg('B', [['a', 'Studded Leather Armor'], ['w', 'Scimitar'], ['w', 'Shortsword'], ['w', 'Longbow'], ['g', 'Ammunition', 20, 'Arrows'], ['g', 'Quiver'], ['g', "Dungeoneer's Pack"]], 11, L("Studded Leather Armor, Scimitar, Shortsword, Longbow, 20 Arrows, Quiver, Dungeoneer's Pack, 11 GP", "Cuoio borchiato, scimitarra, spada corta, arco lungo, 20 frecce, faretra, dotazione da avventuriero, 11 mo")), gold('C', 155)],
  },
  Monk: {
    plays: L('A fast unarmed fighter: you strike with fists and simple weapons using Dexterity, and dodge instead of wearing armour.', 'Un combattente rapido a mani nude: colpisci con pugni e armi semplici usando la Destrezza, e schivi invece di indossare armature.'),
    gloss: 'Monaco', ac: 'unarmoredMonk',
    features: [['Martial Arts', 'Unarmed strikes and Monk weapons can use Dexterity and deal 1d6; an extra unarmed strike as a Bonus Action.', 'Colpi senz’armi e armi da monaco possono usare la Destrezza e fanno 1d6; un colpo senz’armi extra come azione bonus.'],
      ['Unarmored Defense', 'Without armour or a Shield, your AC is 10 + Dexterity + Wisdom modifiers.', 'Senza armatura né scudo la tua CA è 10 + modificatori di Destrezza e Saggezza.']],
    tools: { count: 1, options: [...ARTISAN, ...INSTRUMENTS], label: L("One artisan's tool or musical instrument", 'Uno strumento da artigiano o musicale') },
    equipment: [pkg('A', [['w', 'Spear'], ['w', 'Dagger', 5], ['g', "Explorer's Pack"]], 11, L("Spear, 5 Daggers, the tool or instrument you chose, Explorer's Pack, 11 GP", "Lancia, 5 pugnali, lo strumento scelto, dotazione da esploratore, 11 mo")), gold('B', 50)],
  },
  Paladin: {
    plays: L('A holy knight bound by an oath: heavy armour, strong weapon blows, healing by touch and a few spells with Charisma.', 'Un cavaliere sacro legato a un giuramento: armatura pesante, colpi potenti, guarigione al tocco e qualche incantesimo con il Carisma.'),
    gloss: 'Paladino',
    features: [['Lay On Hands', 'A pool of 5 × your Paladin level Hit Points to heal by touch (Bonus Action); refills on a Long Rest.', 'Una riserva di 5 × il tuo livello da paladino punti ferita da curare al tocco (azione bonus); si riempie con un riposo lungo.'],
      ['Spellcasting', 'You cast Paladin spells with Charisma.', 'Lanci incantesimi da paladino con il Carisma.'],
      ['Weapon Mastery', 'Use the mastery property of two kinds of weapons you choose.', 'Usi la proprietà di padronanza di due tipi di armi a scelta.']],
    mastery: { count: 2, options: simpleMartial(false), help: L('Two kinds of weapons you are proficient with.', 'Due tipi di armi in cui hai competenza.') },
    equipment: [pkg('A', [['a', 'Chain Mail'], ['a', 'Shield'], ['w', 'Longsword'], ['w', 'Javelin', 6], ['g', 'Holy Symbol'], ['g', "Priest's Pack"]], 9, L("Chain Mail, Shield, Longsword, 6 Javelins, Holy Symbol, Priest's Pack, 9 GP", "Cotta di maglia, scudo, spada lunga, 6 giavellotti, simbolo sacro, dotazione da sacerdote, 9 mo")), gold('B', 150)],
  },
  Ranger: {
    plays: L('A hunter and scout of the wilds: bow or blades, tracking and survival, and nature spells with Wisdom.', 'Un cacciatore ed esploratore delle terre selvagge: arco o lame, tracce e sopravvivenza, e incantesimi della natura con la Saggezza.'),
    gloss: 'Ranger', alwaysPrepared: ["Hunter's Mark"],
    features: [['Spellcasting', 'You cast Ranger spells with Wisdom.', 'Lanci incantesimi da ranger con la Saggezza.'],
      ['Favored Enemy', "You always have Hunter's Mark prepared and can cast it twice per Long Rest without a slot.", 'Hai sempre preparato Marchio del cacciatore e puoi lanciarlo due volte per riposo lungo senza slot.'],
      ['Weapon Mastery', 'Use the mastery property of two kinds of weapons you choose.', 'Usi la proprietà di padronanza di due tipi di armi a scelta.']],
    mastery: { count: 2, options: simpleMartial(false), help: L('Two kinds of weapons you are proficient with.', 'Due tipi di armi in cui hai competenza.') },
    equipment: [pkg('A', [['a', 'Studded Leather Armor'], ['w', 'Scimitar'], ['w', 'Shortsword'], ['w', 'Longbow'], ['g', 'Ammunition', 20, 'Arrows'], ['g', 'Quiver'], ['g', 'Druidic Focus'], ['g', "Explorer's Pack"]], 7, L("Studded Leather Armor, Scimitar, Shortsword, Longbow, 20 Arrows, Quiver, Druidic Focus, Explorer's Pack, 7 GP")), gold('B', 150)],
  },
  Rogue: {
    plays: L('A sneaky expert: stealth, locks and traps, many skills, and one big Sneak Attack each turn.', 'Un esperto furtivo: furtività, serrature e trappole, molte abilità e un grande Attacco furtivo a ogni turno.'),
    gloss: 'Ladro', languages: ["Thieves' Cant"], fixedTools: ["Thieves' Tools"], expertise: 2,
    features: [['Expertise', 'Double your Proficiency Bonus for two skills you are proficient in.', 'Raddoppi il bonus di competenza in due abilità in cui sei competente.'],
      ['Sneak Attack', 'Once per turn, +1d6 damage when you hit with a Finesse or ranged weapon and have Advantage (or an ally is next to the target).', 'Una volta per turno, +1d6 danni quando colpisci con un’arma accurata o a distanza e hai Vantaggio (o un alleato è vicino al bersaglio).'],
      ["Thieves' Cant", "You know Thieves' Cant and one more language of your choice.", 'Conosci il gergo dei ladri e un’altra lingua a scelta.'],
      ['Weapon Mastery', 'Use the mastery property of two kinds of weapons you choose.', 'Usi la proprietà di padronanza di due tipi di armi a scelta.']],
    extraLanguages: 1,
    mastery: { count: 2, options: rogueWeapons, help: L('Two kinds of weapons you are proficient with (Simple, or Martial with Finesse or Light).', 'Due tipi di armi in cui hai competenza (semplici, o da guerra accurate o leggere).') },
    equipment: [pkg('A', [['a', 'Leather Armor'], ['w', 'Dagger', 2], ['w', 'Shortsword'], ['w', 'Shortbow'], ['g', 'Ammunition', 20, 'Arrows'], ['g', 'Quiver'], ['g', "Thieves' Tools"], ['g', "Burglar's Pack"]], 8, L("Leather Armor, 2 Daggers, Shortsword, Shortbow, 20 Arrows, Quiver, Thieves' Tools, Burglar's Pack, 8 GP")), gold('B', 100)],
  },
  Sorcerer: {
    plays: L('Magic is in your blood: few spells but cast with power and flair, using Charisma.', 'La magia è nel tuo sangue: pochi incantesimi ma lanciati con forza e stile, usando il Carisma.'),
    gloss: 'Stregone',
    features: [['Spellcasting', 'You cast Sorcerer spells with Charisma.', 'Lanci incantesimi da stregone con il Carisma.'],
      ['Innate Sorcery', 'A Bonus Action, twice per Long Rest: for 1 minute your spell save DC is 1 higher and you have Advantage on Sorcerer spell attacks.', 'Azione bonus, due volte per riposo lungo: per 1 minuto la tua CD degli incantesimi sale di 1 e hai Vantaggio agli attacchi con incantesimi da stregone.']],
    equipment: [pkg('A', [['w', 'Spear'], ['w', 'Dagger', 2], ['g', 'Arcane Focus', 1, 'Arcane Focus (crystal)'], ['g', "Dungeoneer's Pack"]], 28, L("Spear, 2 Daggers, Arcane Focus (crystal), Dungeoneer's Pack, 28 GP")), gold('B', 50)],
  },
  Warlock: {
    plays: L('You made a pact with a powerful being: a few spell slots that come back on a short rest, and eldritch invocations, with Charisma.', 'Hai stretto un patto con un essere potente: pochi slot che tornano con un riposo breve e suppliche occulte, con il Carisma.'),
    gloss: 'Warlock',
    features: [['Eldritch Invocations', 'One invocation of your choice (more as you level).', 'Una supplica a scelta (di più salendo di livello).'],
      ['Pact Magic', 'You cast Warlock spells with Charisma; your slots come back after a Short or Long Rest.', 'Lanci incantesimi da warlock con il Carisma; gli slot tornano dopo un riposo breve o lungo.']],
    option: { id: 'Eldritch Invocation', label: L('Eldritch Invocation', 'Supplica occulta'), help: L('Your first invocation: only those without a level prerequisite.', 'La tua prima supplica: solo quelle senza requisito di livello.'), options: [
      ['Armor of Shadows', 'Cast Mage Armor on yourself without a spell slot.', 'Lanci Armatura magica su di te senza slot.'],
      ['Eldritch Mind', 'Advantage on Constitution saves to keep Concentration.', 'Vantaggio ai tiri salvezza su Costituzione per mantenere la concentrazione.'],
      ['Pact of the Blade', 'Conjure a pact weapon as a Bonus Action; you can attack with it using Charisma.', 'Evochi un’arma del patto come azione bonus; puoi attaccare con essa usando il Carisma.'],
      ['Pact of the Chain', 'Learn Find Familiar and cast it without a slot; your familiar can take special forms.', 'Impari Trova famiglio e lo lanci senza slot; il famiglio può assumere forme speciali.'],
      ['Pact of the Tome', 'A Book of Shadows with three extra cantrips and two level 1 rituals (choose them on the sheet).', 'Un Libro delle Ombre con tre trucchetti in più e due rituali di livello 1 (sceglili sulla scheda).'],
    ].map(([k, en, it]) => ({ key: k, label: k, text: L(en, it), items: [feat(k, 'class', L(en, it), 'Eldritch Invocation')] })) },
    equipment: [pkg('A', [['a', 'Leather Armor'], ['w', 'Sickle'], ['w', 'Dagger', 2], ['g', 'Arcane Focus', 1, 'Arcane Focus (orb)'], ['g', 'Book', 1, 'Book (occult lore)'], ['g', "Scholar's Pack"]], 15, L("Leather Armor, Sickle, 2 Daggers, Arcane Focus (orb), Book (occult lore), Scholar's Pack, 15 GP")), gold('B', 100)],
  },
  Wizard: {
    plays: L('A scholar of arcane magic: the widest choice of spells, kept in a spellbook and cast with Intelligence; fragile up close.', 'Uno studioso della magia arcana: la scelta di incantesimi più ampia, in un libro e lanciati con l’Intelligenza; fragile da vicino.'),
    gloss: 'Mago', spellbook: true,
    features: [['Spellcasting', 'You cast Wizard spells with Intelligence from your spellbook; prepare 4 of its level 1 spells each day.', 'Lanci incantesimi da mago con l’Intelligenza dal tuo libro; ogni giorno ne prepari 4 di livello 1.'],
      ['Ritual Adept', 'Cast any Ritual spell in your spellbook as a ritual without preparing it.', 'Lanci come rituale qualsiasi incantesimo rituale del tuo libro senza prepararlo.'],
      ['Arcane Recovery', 'Once a day after a Short Rest, regain spent spell slots (total level up to half your Wizard level, rounded up).', 'Una volta al giorno dopo un riposo breve recuperi slot spesi (livello totale fino a metà del tuo livello da mago, per eccesso).']],
    equipment: [pkg('A', [['w', 'Dagger', 2], ['w', 'Quarterstaff', 1, 'Quarterstaff (Arcane Focus)'], ['g', 'Robe'], ['g', 'Book', 1, 'Spellbook'], ['g', "Scholar's Pack"]], 5, L("2 Daggers, Quarterstaff (Arcane Focus), Robe, Spellbook, Scholar's Pack, 5 GP")), gold('B', 55)],
  },
};

const TRAINING_IT = {
  'Light and Medium armor and Shields': 'Armature leggere e medie, scudi', 'Light armor': 'Armature leggere', 'Light armor and Shields': 'Armature leggere, scudi',
  'Light, Medium, and Heavy armor and Shields': 'Armature leggere, medie e pesanti, scudi', None: 'Nessuna',
  'Simple and Martial weapons': 'Armi semplici e da guerra', 'Simple weapons': 'Armi semplici',
  'Simple weapons and Martial weapons that have the Light property': 'Armi semplici e armi da guerra leggere',
  'Simple weapons and Martial weapons that have the Finesse or Light property': 'Armi semplici e armi da guerra accurate o leggere',
};
const STANDARD_BY_CLASS = {
  Barbarian: [15, 13, 14, 10, 12, 8], Bard: [8, 14, 12, 13, 10, 15], Cleric: [14, 8, 13, 10, 15, 12], Druid: [8, 12, 14, 13, 15, 10],
  Fighter: [15, 14, 13, 8, 10, 12], Monk: [12, 15, 13, 10, 14, 8], Paladin: [15, 10, 13, 8, 12, 14], Ranger: [12, 15, 13, 8, 14, 10],
  Rogue: [12, 15, 13, 14, 10, 8], Sorcerer: [10, 13, 14, 8, 12, 15], Warlock: [8, 14, 13, 12, 10, 15], Wizard: [8, 12, 13, 15, 14, 10],
};
const ABIL_ORDER = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const classes = byClass('Class').map((c) => {
  const p = c.properties;
  const name = c.label;
  const d = CLASS_DATA[name];
  if (!d) throw new Error(`no AOTM data for class ${name}`);
  const hd = Number(/D(\d+)/i.exec(p.hit_point_die)[1]);
  const saves = p.saving_throw_proficiencies.split(' and ').map((s) => ABIL_KEY[s.trim()]);
  const primary = p.primary_ability.split(/ (?:and|or) /).map((s) => ABIL_KEY[s.trim()]);
  const primaryOr = / or /.test(p.primary_ability);
  const sk = /Choose (any )?(\d+)(?:: (.*))?/.exec(p.skill_proficiencies.replace(/\s+/g, ' ').replace(/Na ture/g, 'Nature').replace(/Ath letics/g, 'Athletics').replace(/Persua sion/g, 'Persuasion').replace(/In sight/g, 'Insight'));
  const skillCount = Number(sk[2]);
  const skillOptions = sk[1] ? ALL_SKILLS : skills(sk[3].replace(/\.$/, '').replace(/, or /, ', ').split(', ').map((s) => s.trim()));
  const sub = byClass('Subclass').find((s) => s.properties.class === name);
  const sc = SPELLCASTING[name];
  const l1 = props.filter((x) => x.class === 'ClassFeature' && x.properties.class === name && x.properties.level === 1).map((x) => x.label);
  for (const [f] of d.features) if (!l1.includes(f)) throw new Error(`${name}: ${f} is not a level 1 feature`);
  const featureItems = d.features.map(([f, en, it]) => F(name, f, en, it));
  const spellText = sc ? L(`${sc[2] ? `${sc[2]} cantrips, ` : ''}${name === 'Wizard' ? '6 level 1 spells in your spellbook (4 prepared)' : `${sc[3]} level 1 spells prepared`}; ${name === 'Warlock' ? '1 slot' : '2 slots'} · ${ABIL[sc[1]].en}`,
    `${sc[2] ? `${sc[2]} trucchetti, ` : ''}${name === 'Wizard' ? '6 incantesimi di livello 1 nel libro (4 preparati)' : `${sc[3]} incantesimi di livello 1 preparati`}; ${name === 'Warlock' ? '1 slot' : '2 slot'} · ${ABIL[sc[1]].it}`) : L('No spells', 'Nessun incantesimo');
  const standard = Object.fromEntries(ABIL_ORDER.map((k, i) => [k, STANDARD_BY_CLASS[name][i]]));
  const option = d.option ? { id: 'classOption', label: d.option.label, help: d.option.help, count: 1, options: d.option.options } : { count: 0 };
  return {
    type: 'class', name,
    system: {
      levels: 1, hd: { denomination: `d${hd}`, spent: 0 }, hitDice: `d${hd}`, saves, primaryAbility: { value: primary },
      spellcasting: sc ? { progression: sc[0], ability: sc[1] } : { progression: 'none', ability: '' },
      description: { value: d.plays },
      aotm: {
        gloss: L('', d.gloss), plays: d.plays,
        hdText: L(`d${hd} (${hd} + Constitution at level 1)`, `d${hd} (${hd} + Costituzione al 1° livello)`),
        primaryText: joinL(primary, ABIL, primaryOr ? { en: ' or ', it: ' o ' } : { en: ' and ', it: ' e ' }), savesText: joinL(saves, ABIL, { en: ' and ', it: ' e ' }),
        skills: { count: skillCount, options: skillOptions },
        skillsText: sk[1] ? L(`any ${skillCount}`, `${skillCount} a scelta`) : L(`${skillCount} of ${skillOptions.map((k) => SKILL[k][0]).join(', ')}`, `${skillCount} tra ${skillOptions.map((k) => SKILL[k][1]).join(', ')}`),
        armorText: L(p.armor_training, TRAINING_IT[p.armor_training]), weaponsText: L(p.weapon_proficiencies, TRAINING_IT[p.weapon_proficiencies]),
        featuresText: L(d.features.map(([f]) => f).join(', ')),
        subclass: { level: 3, name: sub.label },
        subclassText: L(`At level 3: a subclass (in the SRD: ${sub.label}).`, `Al 3° livello: una sottoclasse (nell’SRD: ${sub.label}).`),
        spellText, cantrips: sc ? sc[2] : 0, spellsL1: sc ? sc[3] : 0, spellbook: !!d.spellbook,
        alwaysPrepared: (d.alwaysPrepared || []).map((s) => { spellRef(s); return s; }),
        standardArray: standard, ac: d.ac || '',
        languages: d.languages || [], extraLanguages: d.extraLanguages || 0, fixedTools: d.fixedTools || [],
        tools: d.tools ? { count: d.tools.count, label: d.tools.label, options: toolOpts(d.tools.options) } : { count: 0, options: [] },
        expertise: d.expertise || 0,
        mastery: d.mastery ? { count: d.mastery.count, help: d.mastery.help, options: masteryOptions(d.mastery.options) } : { count: 0, options: [] },
        option, equipment: d.equipment, grants: featureItems,
        training: { armor: L(p.armor_training, TRAINING_IT[p.armor_training]), weapons: L(p.weapon_proficiencies, TRAINING_IT[p.weapon_proficiencies]) },
      },
    },
  };
}).sort((a, b) => a.name.localeCompare(b.name));

// ------------------------------------------------------------------------------- backgrounds

const BG = {
  Acolyte: { text: L('You served in a temple, learning rites and the words of your faith.', 'Hai servito in un tempio, imparando i riti e le parole della tua fede.'), list: 'Cleric',
    equipment: [pkg('A', [['g', "Calligrapher's Supplies"], ['g', 'Book', 1, 'Book (prayers)'], ['g', 'Holy Symbol'], ['g', 'Parchment', 10], ['g', 'Robe']], 8, L("Calligrapher's Supplies, Book (prayers), Holy Symbol, 10 sheets of Parchment, Robe, 8 GP")), gold('B', 50)] },
  Criminal: { text: L('You lived outside the law: pockets, locks and quick exits.', 'Hai vissuto fuori dalla legge: tasche, serrature e fughe rapide.'),
    equipment: [pkg('A', [['w', 'Dagger', 2], ['g', "Thieves' Tools"], ['g', 'Crowbar'], ['g', 'Pouch', 2], ['g', "Clothes, Traveler's", 1, "Traveler's Clothes"]], 16, L("2 Daggers, Thieves' Tools, Crowbar, 2 Pouches, Traveler's Clothes, 16 GP")), gold('B', 50)] },
  Sage: { text: L('You spent years among books and scholars, learning about the world.', 'Hai passato anni tra libri e studiosi, imparando a conoscere il mondo.'), list: 'Wizard',
    equipment: [pkg('A', [['w', 'Quarterstaff'], ['g', "Calligrapher's Supplies"], ['g', 'Book', 1, 'Book (history)'], ['g', 'Parchment', 8], ['g', 'Robe']], 8, L("Quarterstaff, Calligrapher's Supplies, Book (history), 8 sheets of Parchment, Robe, 8 GP")), gold('B', 50)] },
  Soldier: { text: L('You trained and served in an army: drills, marches and battle.', 'Ti sei addestrato e hai servito in un esercito: esercitazioni, marce e battaglie.'), gaming: true,
    equipment: [pkg('A', [['w', 'Spear'], ['w', 'Shortbow'], ['g', 'Ammunition', 20, 'Arrows'], ['g', 'Gaming Set'], ['g', "Healer's Kit"], ['g', 'Quiver'], ['g', "Clothes, Traveler's", 1, "Traveler's Clothes"]], 14, L("Spear, Shortbow, 20 Arrows, Gaming Set (the one you chose), Healer's Kit, Quiver, Traveler's Clothes, 14 GP")), gold('B', 50)] },
};
const backgrounds = byClass('Background').map((b) => {
  const p = b.properties;
  const d = BG[b.label];
  if (!d) throw new Error(`no AOTM data for background ${b.label}`);
  const abil = p.ability_scores.map((s) => ABIL_KEY[s.trim()]);
  const sks = p.skill_proficiencies.map((s) => SKILL_KEY[s]);
  const featName = p.feat.replace(/ \(.*$/, '');
  find('Feat', featName);
  const tool = d.gaming ? '' : p.tool_proficiency;
  return {
    type: 'background', name: b.label,
    system: {
      description: { value: d.text },
      aotm: {
        text: d.text, abilities: abil, abilitiesText: joinL(abil, ABIL, { en: ', ', it: ', ' }), feat: p.feat, featList: d.list || '', castsSpells: featName === 'Magic Initiate' ? 1 : 0,
        featText: FEATS[featName], skills: sks, skillsText: joinL(sks, skillL, { en: ' and ', it: ' e ' }),
        tool, toolText: d.gaming ? L('one Gaming Set of your choice', 'un set da gioco a scelta') : L(p.tool_proficiency), toolChoice: d.gaming ? { count: 1, options: toolOpts(GAMING.map((g) => `Gaming Set (${g})`)) } : { count: 0, options: [] },
        equipment: d.equipment,
        grants: [featItem(featName, 'feat', p.feat)],
      },
    },
  };
}).sort((a, b) => a.name.localeCompare(b.name));

// ------------------------------------------------------------------------------- species

const T = (name, en, it) => feat(name, 'race', L(en, it));
const lineage = (key, en, it, spell, extra = {}) => ({ key, label: key, text: L(en, it), items: [feat(key, 'race', L(en, it)), ...(spell ? [].concat(spell).map((s) => ({ ...spellRef(s), system: { ...spellRef(s).system, preparation: { mode: 'innate', prepared: true }, aotm: { source: key } } })) : [])], ...extra });
const SPECIES = {
  Dragonborn: { text: L('Proud folk with the blood of dragons: a breath weapon and a resistance from your draconic ancestor.', 'Gente fiera con sangue di drago: un soffio e una resistenza dal tuo antenato draconico.'), dark: 60,
    traits: [['Breath Weapon', 'Replace one attack with a 15 ft Cone or 30 ft Line: Dexterity save (DC 8 + Con + PB), 1d10 of your ancestry’s type. Uses: PB per Long Rest.', 'Sostituisci un attacco con un cono di 4,5 m o una linea di 9 m: TS Destrezza (CD 8 + Cos + BC), 1d10 del tipo del tuo antenato. Usi: BC per riposo lungo.'],
      ['Damage Resistance', 'Resistance to your ancestry’s damage type.', 'Resistenza al tipo di danno del tuo antenato.'], ['Darkvision', '60 feet.', '18 metri.'], ['Draconic Flight', 'From level 5: spectral wings for 10 minutes once per Long Rest.', 'Dal 5° livello: ali spettrali per 10 minuti una volta per riposo lungo.']],
    options: [{ id: 'ancestry', label: L('Draconic Ancestry', 'Antenato draconico'), help: L('Your dragon ancestor sets the damage type of your breath and your resistance.', 'Il tuo antenato drago stabilisce il tipo di danno del soffio e la tua resistenza.'), count: 1,
      options: [['Black', 'Acid'], ['Blue', 'Lightning'], ['Brass', 'Fire'], ['Bronze', 'Lightning'], ['Copper', 'Acid'], ['Gold', 'Fire'], ['Green', 'Poison'], ['Red', 'Fire'], ['Silver', 'Cold'], ['White', 'Cold']].map(([c, t]) => ({ key: c, label: L(`${c} dragon`), text: L(`${t} damage`), items: [feat(`Draconic Ancestry: ${c} (${t})`, 'race', L(`Your breath weapon and resistance are ${t}.`))] })) }] },
  Dwarf: { text: L('Tough, stout folk of stone and mountain: hard to poison and hard to put down.', 'Gente robusta di pietra e montagna: difficile da avvelenare e da abbattere.'), dark: 120,
    traits: [['Darkvision', '120 feet.', '36 metri.'], ['Dwarven Resilience', 'Resistance to Poison damage; Advantage on saves against being Poisoned.', 'Resistenza ai danni da veleno; Vantaggio ai TS contro l’avvelenamento.'],
      ['Dwarven Toughness', '+1 Hit Point maximum per level.', '+1 punto ferita massimo per livello.'], ['Stonecunning', 'A Bonus Action: Tremorsense 60 ft for 10 minutes on stone. Uses: PB per Long Rest.', 'Azione bonus: percezione tellurica 18 m per 10 minuti sulla pietra. Usi: BC per riposo lungo.']] },
  Elf: { text: L('Graceful, long-lived folk with keen senses and a touch of fey magic.', 'Gente aggraziata e longeva, con sensi acuti e un tocco di magia fatata.'), dark: 60, castsSpells: 1, keen: true,
    traits: [['Darkvision', '60 feet.', '18 metri.'], ['Fey Ancestry', 'Advantage on saves against being Charmed.', 'Vantaggio ai TS contro l’essere affascinato.'],
      ['Keen Senses', 'Proficiency in Insight, Perception or Survival.', 'Competenza in Intuizione, Percezione o Sopravvivenza.'], ['Trance', 'You don’t need sleep; a Long Rest takes 4 hours of trance.', 'Non hai bisogno di dormire; un riposo lungo richiede 4 ore di trance.']],
    options: [{ id: 'lineage', label: L('Elven Lineage', 'Stirpe elfica'), help: L('Your lineage gives a cantrip now and more spells at levels 3 and 5.', 'La tua stirpe dà un trucchetto ora e altri incantesimi ai livelli 3 e 5.'), count: 1, options: [
      lineage('Drow', 'Darkvision 120 ft; the Dancing Lights cantrip.', 'Scurovisione 36 m; il trucchetto Luci danzanti.', 'Dancing Lights'),
      lineage('High Elf', 'The Prestidigitation cantrip (you may swap it for another Wizard cantrip after a Long Rest).', 'Il trucchetto Prestidigitazione (puoi cambiarlo con un altro trucchetto da mago dopo un riposo lungo).', 'Prestidigitation'),
      lineage('Wood Elf', 'Speed 35 ft; the Druidcraft cantrip.', 'Velocità 10,5 m; il trucchetto Arte druidica.', 'Druidcraft', { set: { 'system.attributes.movement.walk': 35 } })] }] },
  Gnome: { text: L('Small, curious and clever folk with a knack for illusion or tinkering.', 'Gente piccola, curiosa e ingegnosa, portata per illusioni o congegni.'), dark: 60, castsSpells: 1,
    traits: [['Darkvision', '60 feet.', '18 metri.'], ['Gnomish Cunning', 'Advantage on Intelligence, Wisdom and Charisma saves.', 'Vantaggio ai TS su Intelligenza, Saggezza e Carisma.']],
    options: [{ id: 'lineage', label: L('Gnomish Lineage', 'Stirpe gnomesca'), help: L('Forest gnomes talk to animals; rock gnomes build tiny devices.', 'Gli gnomi dei boschi parlano agli animali; gli gnomi delle rocce costruiscono piccoli congegni.'), count: 1, options: [
      lineage('Forest Gnome', 'The Minor Illusion cantrip; Speak with Animals always prepared (PB times per Long Rest without a slot).', 'Il trucchetto Illusione minore; Parlare con gli animali sempre preparato (BC volte per riposo lungo senza slot).', ['Minor Illusion', 'Speak with Animals']),
      lineage('Rock Gnome', 'The Mending and Prestidigitation cantrips; you can make tiny clockwork devices.', 'I trucchetti Riparare e Prestidigitazione; puoi costruire piccoli congegni a orologeria.', ['Mending', 'Prestidigitation'])] }] },
  Goliath: { text: L('Towering folk descended from giants, with a giant’s boon.', 'Gente imponente discendente dai giganti, con un dono dei giganti.'), speed: 35,
    traits: [['Large Form', 'From level 5: become Large for 10 minutes once per Long Rest.', 'Dal 5° livello: diventi Grande per 10 minuti una volta per riposo lungo.'], ['Powerful Build', 'Advantage to end being Grappled; carry as one size larger.', 'Vantaggio per liberarti da una presa; trasporti come una taglia più grande.']],
    options: [{ id: 'giant', label: L('Giant Ancestry', 'Ascendenza gigante'), help: L('A boon from your giant ancestors; uses: your Proficiency Bonus per Long Rest.', 'Un dono dei tuoi antenati giganti; usi: il tuo bonus di competenza per riposo lungo.'), count: 1, options: [
      ["Cloud's Jaunt", 'Cloud Giant', 'Bonus Action: teleport up to 30 ft.', 'Azione bonus: ti teletrasporti fino a 9 m.'], ["Fire's Burn", 'Fire Giant', '+1d10 Fire damage when you hit.', '+1d10 danni da fuoco quando colpisci.'],
      ["Frost's Chill", 'Frost Giant', '+1d6 Cold damage and −10 ft Speed to the target when you hit.', '+1d6 danni da freddo e −3 m di velocità al bersaglio quando colpisci.'], ["Hill's Tumble", 'Hill Giant', 'Knock a Large or smaller target Prone when you hit.', 'Butti a terra un bersaglio Grande o più piccolo quando colpisci.'],
      ["Stone's Endurance", 'Stone Giant', 'Reaction: reduce damage by 1d12 + Constitution modifier.', 'Reazione: riduci il danno di 1d12 + modificatore di Costituzione.'], ["Storm's Thunder", 'Storm Giant', 'Reaction: 1d8 Thunder damage to a creature that damaged you within 60 ft.', 'Reazione: 1d8 danni da tuono a una creatura entro 18 m che ti ha ferito.'],
    ].map(([k, g, en, it]) => ({ key: k, label: L(`${k} (${g})`), text: L(en, it), items: [feat(`${k} (${g})`, 'race', L(en, it))] })) }] },
  Halfling: { text: L('Small, cheerful and lucky folk who slip past danger.', 'Gente piccola, allegra e fortunata che sguscia via dai pericoli.'), size: 'sm',
    traits: [['Brave', 'Advantage on saves against being Frightened.', 'Vantaggio ai TS contro lo spavento.'], ['Halfling Nimbleness', 'Move through the space of larger creatures.', 'Attraversi lo spazio di creature più grandi.'],
      ['Luck', 'When you roll a 1 on a d20 test, reroll it and use the new roll.', 'Quando ottieni 1 su una prova d20, ritira e usa il nuovo risultato.'], ['Naturally Stealthy', 'Hide even when only a larger creature covers you.', 'Ti nascondi anche dietro una creatura più grande.']] },
  Human: { text: L('Adaptable and ambitious: an extra skill, an extra origin feat and Heroic Inspiration every day.', 'Adattabili e ambiziosi: un’abilità in più, un talento delle origini in più e Ispirazione eroica ogni giorno.'), size: 'choose', skillful: 1,
    traits: [['Resourceful', 'You gain Heroic Inspiration whenever you finish a Long Rest.', 'Ottieni Ispirazione eroica ogni volta che termini un riposo lungo.'], ['Skillful', 'Proficiency in one skill of your choice.', 'Competenza in un’abilità a scelta.'], ['Versatile', 'An Origin feat of your choice (Skilled is recommended).', 'Un talento delle origini a scelta (Abile è consigliato).']],
    options: [{ id: 'versatile', label: L('Versatile: an Origin feat', 'Versatile: un talento delle origini'), help: L('Pick one Origin feat. Skilled (three more skills) is a good first choice.', 'Scegli un talento delle origini. Abile (tre abilità in più) è una buona prima scelta.'), count: 1,
      options: ['Skilled', 'Alert', 'Savage Attacker', 'Magic Initiate'].map((f) => ({ key: f, label: f, text: FEATS[f], items: [featItem(f, 'feat', `${f} (Versatile)`)] })) }] },
  Orc: { text: L('Strong, enduring folk who keep going when others fall.', 'Gente forte e resistente che continua quando gli altri cadono.'), dark: 120,
    traits: [['Adrenaline Rush', 'Dash as a Bonus Action and gain Temporary HP equal to your PB. Uses: PB per Short or Long Rest.', 'Scatto come azione bonus e PF temporanei pari al BC. Usi: BC per riposo breve o lungo.'], ['Darkvision', '120 feet.', '36 metri.'],
      ['Relentless Endurance', 'Once per Long Rest, drop to 1 HP instead of 0.', 'Una volta per riposo lungo, scendi a 1 PF invece che a 0.']] },
  Tiefling: { text: L('Folk touched by a fiendish legacy: resistance and a little infernal magic.', 'Gente toccata da un’eredità immonda: una resistenza e un po’ di magia infernale.'), dark: 60, size: 'choose', castsSpells: 1,
    traits: [['Darkvision', '60 feet.', '18 metri.'], ['Otherworldly Presence', 'You know the Thaumaturgy cantrip.', 'Conosci il trucchetto Taumaturgia.']],
    grantsSpells: ['Thaumaturgy'],
    options: [{ id: 'legacy', label: L('Fiendish Legacy', 'Eredità immonda'), help: L('Your legacy gives a resistance and a cantrip, and more spells at levels 3 and 5.', 'La tua eredità dà una resistenza e un trucchetto, e altri incantesimi ai livelli 3 e 5.'), count: 1, options: [
      lineage('Abyssal', 'Resistance to Poison damage; the Poison Spray cantrip.', 'Resistenza ai danni da veleno; il trucchetto Spruzzo velenoso.', 'Poison Spray'),
      lineage('Chthonic', 'Resistance to Necrotic damage; the Chill Touch cantrip.', 'Resistenza ai danni necrotici; il trucchetto Tocco gelido.', 'Chill Touch'),
      lineage('Infernal', 'Resistance to Fire damage; the Fire Bolt cantrip.', 'Resistenza ai danni da fuoco; il trucchetto Dardo di fuoco.', 'Fire Bolt')] }] },
};
const species = byClass('Species').map((s) => {
  const p = s.properties;
  const d = SPECIES[s.label];
  if (!d) throw new Error(`no AOTM data for species ${s.label}`);
  for (const [t] of d.traits) if (!p.traits.includes(t)) throw new Error(`${s.label}: ${t} is not an SRD trait`);
  const speed = d.speed || Number(/\d+/.exec(p.speed)[0]);
  const size = d.size || (/^Small/.test(p.size) ? 'sm' : 'med');
  const sizeText = size === 'choose' ? L('Medium or Small (you choose)', 'Media o Piccola (a scelta)') : size === 'sm' ? L('Small', 'Piccola') : L('Medium', 'Media');
  const opts = [...(d.options || [])];
  if (size === 'choose') opts.push({ id: 'size', label: L('Size', 'Taglia'), help: L('Humans and tieflings can be Medium or Small: it changes little in play.', 'Umani e tiefling possono essere di taglia Media o Piccola: in gioco cambia poco.'), count: 1,
    options: [{ key: 'med', label: L('Medium', 'Media'), set: { 'system.traits.size': 'med' } }, { key: 'sm', label: L('Small', 'Piccola'), set: { 'system.traits.size': 'sm' } }] });
  while (opts.length < 2) opts.push({ count: 0, options: [] });
  return {
    type: 'race', name: s.label,
    system: {
      type: { value: 'humanoid' }, movement: { walk: speed, units: 'ft' }, senses: { darkvision: d.dark || 0, units: 'ft' }, description: { value: d.text },
      aotm: {
        text: d.text, size: size === 'choose' ? 'med' : size, sizeText, speedText: L(`${speed} ft`, `${speed} ft (${Math.round(speed * 0.3 * 10) / 10} m)`),
        darkText: d.dark ? L(`Darkvision ${d.dark} ft`, `Scurovisione ${d.dark} ft`) : L('—'), traitsText: L(d.traits.map(([t]) => t).join(', ')),
        options: opts, castsSpells: d.castsSpells || 0, keenSenses: d.keen ? { count: 1, options: ['ins', 'prc', 'sur'] } : { count: 0, options: [] }, skillful: d.skillful || 0,
        grants: [...d.traits.map(([t, en, it]) => T(t, en, it)), ...(d.grantsSpells || []).map((sp) => ({ ...spellRef(sp), system: { ...spellRef(sp).system, preparation: { mode: 'innate', prepared: true }, aotm: { source: s.label } } }))],
      },
    },
  };
}).sort((a, b) => a.name.localeCompare(b.name));

// ------------------------------------------------------------------------------- levels (the level-up wizard)

// The SRD's tables, from its chunks (markdown: "Table: <title>", a header row, | rows | that go on over the next chunks).
const chunks = readFileSync(join(srcDir, 'content/chunks/srd-5.2.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).sort((a, b) => a.seq - b.seq);
const cells = (line) => line.split('|').slice(1, -1).map((c) => c.trim());
/** A table by its title (or the start of it): its header and its rows (each a list of cells), the first cell distinct. */
function srdTable(title) {
  const i = chunks.findIndex((c) => c.text.split('\n').some((l) => l === `Table: ${title}` || l.startsWith(`Table: ${title}:`)));
  if (i < 0) return null;
  const lines = chunks[i].text.split('\n');
  const at = lines.findIndex((l) => l === `Table: ${title}` || l.startsWith(`Table: ${title}:`));
  const header = cells(lines[at + 1]);
  const rows = new Map();
  const take = (ls) => { let n = 0; for (const l of ls) { if (!l.startsWith('|')) { if (n) break; continue; } const c = cells(l); if (c.length === header.length && !rows.has(c[0])) rows.set(c[0], c); n++; } return n; };
  take(lines.slice(at + 2));
  // the table goes on in the next chunks of the same section (their first lines repeat the last row)
  for (let j = i + 1; j < chunks.length; j++) {
    const ls = chunks[j].text.split('\n');
    if (ls.some((l) => l.startsWith('Table: '))) break;
    const body = ls.slice(1);
    if (!body.length || !body[0].startsWith('|')) break;
    take(body);
  }
  return { header, rows: [...rows.values()] };
}
const n0 = (c) => (c === '—' || c === '' || c === undefined ? 0 : Number(String(c).replace(/[+,]/g, '')));
const cellValue = (c) => (/^[+]?\d+$/.test(c) && !c.startsWith('+') ? Number(c) : c);

const advancement = srdTable('Character Advancement');
const xp = advancement.rows.map((r) => n0(r[1]));
const pbByLevel = advancement.rows.map((r) => n0(r[2]));
const mcTable = srdTable('Multiclass Spellcaster');
const multiclassSlots = mcTable.rows.map((r) => r.slice(1).map(n0).filter((x, k, a) => a.slice(k).some((y) => y > 0)));
if (xp.length !== 20 || multiclassSlots.length !== 20) throw new Error('SRD 5.2: the advancement or multiclass spellcaster table is not 20 rows');

/** A class's table as rows: features by name, cantrips, prepared spells, its own slots, pact slots, its other columns. */
function classRows(name) {
  const t = srdTable(`${name} Features`) || srdTable(`${name} Class Features`);
  if (!t || t.rows.length !== 20) throw new Error(`SRD 5.2: the ${name} Features table (${t?.rows.length} rows)`);
  const h = t.header;
  const slotCols = h.map((x, k) => (/^[1-9]$/.test(x) ? k : -1)).filter((k) => k >= 0);
  const known = new Set(['Level', 'Proficiency Bonus', 'Class Features', 'Cantrips', 'Prepared Spells', 'Spell Slots', 'Slot Level', ...slotCols.map((k) => h[k])]);
  const other = h.filter((x) => !known.has(x));
  const rows = t.rows.map((r, k) => {
    const get = (col) => r[h.indexOf(col)];
    const row = { level: k + 1, pb: n0(get('Proficiency Bonus')), features: get('Class Features') === '—' ? [] : get('Class Features').split(/,\s*/).map((f) => f.trim()).filter(Boolean), slots: [], cols: {} };
    if (n0(r[0]) !== k + 1) throw new Error(`${name} table: row ${k + 1} is ${r[0]}`);
    if (h.includes('Cantrips')) row.cantrips = n0(get('Cantrips'));
    if (h.includes('Prepared Spells')) row.prepared = n0(get('Prepared Spells'));
    const slots = slotCols.map((c) => n0(r[c]));
    while (slots.length && !slots[slots.length - 1]) slots.pop();
    row.slots = slots;
    if (h.includes('Spell Slots')) row.pact = [n0(get('Spell Slots')), n0(get('Slot Level'))];
    for (const c of other) row.cols[c] = cellValue(get(c));
    return row;
  });
  return { cols: other, rows };
}

/** The SRD's text of a section (its chunks joined). */
const section = (...path) => chunks.filter((c) => path.every((p, k) => c.heading_path[k] === p)).map((c) => c.text).join('\n');

/** What a first level in a class gives a multiclassed character, from its "As a Multiclass Character". */
function multiclassOf(name) {
  const t = section('Classes', name, `Becoming a ${name === 'Wizard' ? 'Wizard' : name}`, 'As a Multiclass Character').replace(/\s+/g, ' ');
  if (!t) throw new Error(`SRD 5.2: ${name} has no multiclass text`);
  const traits = (/Core \w+ Traits table: ([^.]*)\./.exec(t) || [, ''])[1];
  const armor = [];
  const tr = /training with ([^,.]*?)(?:, and|\.|$)/.exec(traits + '.');
  if (tr) { for (const [w, k] of [['Light', 'light'], ['Medium', 'medium'], ['Heavy', 'heavy'], ['Shields', 'shield']]) if (tr[1].includes(w)) armor.push(k); }
  const martial = /Martial weapons/.test(traits);
  const out = { text: L(traits ? `${traits}.` : 'Hit Point Die.', undefined), armor };
  if (martial) out.weapons = L('Martial weapons', 'Armi da guerra');
  if (/one skill of your choice from the \w+'s skill list/.test(traits)) out.skills = { count: 1, options: classes.find((c) => c.name === name).system.aotm.skills.options };
  else if (/one skill of your choice/.test(traits)) out.skills = { count: 1, options: ALL_SKILLS };
  if (/one Musical Instrument/.test(traits)) out.tools = { count: 1, options: INSTRUMENTS };
  if (/Thieves' Tools/.test(traits)) out.tools = { count: 0, options: ["Thieves' Tools"] };
  return out;
}
const MC_IT = {
  Barbarian: 'Dado vita, competenza nelle armi da guerra e addestramento con gli scudi.', Bard: 'Dado vita, competenza in un’abilità a scelta, in uno strumento musicale a scelta e addestramento con le armature leggere.',
  Cleric: 'Dado vita e addestramento con armature leggere e medie e scudi.', Druid: 'Dado vita e addestramento con armature leggere e scudi.',
  Fighter: 'Dado vita, competenza nelle armi da guerra e addestramento con armature leggere e medie e scudi.', Monk: 'Dado vita.',
  Paladin: 'Dado vita, competenza nelle armi da guerra e addestramento con armature leggere e medie e scudi.', Ranger: 'Dado vita, competenza nelle armi da guerra, in un’abilità della lista del ranger e addestramento con armature leggere e medie e scudi.',
  Rogue: 'Dado vita, competenza in un’abilità della lista del ladro, negli arnesi da scasso e addestramento con le armature leggere.', Sorcerer: 'Dado vita.', Warlock: 'Dado vita e addestramento con le armature leggere.', Wizard: 'Dado vita.',
};

/** Options in words: [key, en, it] → LevelOption (with a feat item for the feature it belongs to). */
const opts = (feature, list, kind = 'class') => list.map(([key, en, it, extra = {}]) => ({ key, label: L(key, extra.labelIt), text: L(en, it), ...extra.meta, items: [feat(feature ? `${feature}: ${key}` : key, kind, L(en, it), extra.req)] }));
const nameOnly = (x) => x.replace(/^(\w+) Subclass$/, 'subclass');

// AOTM's choices per class level (the SRD's features that ask for one), checked against the class tables below.
const SCHOLAR = ['arc', 'his', 'inv', 'med', 'nat', 'rel'];
const CHOICES = {
  Barbarian: { 3: [{ id: 'primalKnowledge', kind: 'skills', feature: 'Primal Knowledge', count: 1, label: L('Primal Knowledge: one more skill', 'Conoscenza primordiale: un’altra abilità'), help: L('From the Barbarian’s skill list.', 'Dalla lista di abilità del barbaro.'), options: 'classSkills' }] },
  Bard: {
    2: [{ id: 'expertise2', kind: 'expertise', feature: 'Expertise', count: 2, label: L('Expertise: two skills', 'Maestria: due abilità'), help: L('Two skills you are proficient in: your proficiency bonus counts double for them. Performance and Persuasion are good choices.', 'Due abilità in cui sei competente: il bonus di competenza conta doppio. Intrattenere e Persuasione sono buone scelte.') }],
    9: [{ id: 'expertise9', kind: 'expertise', feature: 'Expertise', count: 2, label: L('Expertise: two more skills', 'Maestria: altre due abilità'), help: L('Two more skills you are proficient in.', 'Altre due abilità in cui sei competente.') }],
  },
  Cleric: { 7: [{ id: 'blessedStrikes', kind: 'choose', feature: 'Blessed Strikes', count: 1, label: L('Blessed Strikes', 'Colpi benedetti'), options: opts('Blessed Strikes', [
    ['Divine Strike', 'Once on each of your turns, a weapon hit deals an extra 1d8 Necrotic or Radiant damage.', 'Una volta per turno, un colpo con un’arma infligge 1d8 danni necrotici o radiosi in più.'],
    ['Potent Spellcasting', 'Add your Wisdom modifier to the damage of your Cleric cantrips.', 'Aggiungi il modificatore di Saggezza ai danni dei tuoi trucchetti da chierico.']]) }] },
  Druid: { 7: [{ id: 'elementalFury', kind: 'choose', feature: 'Elemental Fury', count: 1, label: L('Elemental Fury', 'Furia elementale'), options: opts('Elemental Fury', [
    ['Potent Spellcasting', 'Add your Wisdom modifier to the damage of your Druid cantrips.', 'Aggiungi il modificatore di Saggezza ai danni dei tuoi trucchetti da druido.'],
    ['Primal Strike', 'Once on each of your turns, a weapon or Wild Shape hit deals an extra 1d8 Cold, Fire, Lightning or Thunder damage.', 'Una volta per turno, un colpo con un’arma o in forma selvatica infligge 1d8 danni da freddo, fuoco, fulmine o tuono in più.']]) }] },
  Fighter: { 7: [{ id: 'additionalStyle', kind: 'fightingStyle', subclass: 'Champion', feature: 'Additional Fighting Style', count: 1, label: L('Additional Fighting Style', 'Stile di combattimento aggiuntivo'), help: L('Another Fighting Style feat, one you don’t have.', 'Un altro talento di stile di combattimento, che non hai già.') }] },
  Paladin: { 2: [{ id: 'fightingStyle', kind: 'fightingStyle', feature: 'Fighting Style', count: 1, label: L('Fighting Style', 'Stile di combattimento'), help: L('A Fighting Style feat, or Blessed Warrior (two Cleric cantrips).', 'Un talento di stile di combattimento, oppure Guerriero benedetto (due trucchetti da chierico).'),
    options: [{ key: 'Blessed Warrior', label: L('Blessed Warrior', 'Guerriero benedetto'), text: L('Two Cleric cantrips of your choice; Charisma is their spellcasting ability.', 'Due trucchetti da chierico a scelta; il Carisma è la loro caratteristica da incantatore.'), spells: { count: 2, level: 0, list: 'Cleric' },
      items: [feat('Blessed Warrior', 'class', L('Two Cleric cantrips that count as Paladin spells (Charisma).', 'Due trucchetti da chierico che contano come incantesimi da paladino (Carisma).'), 'Fighting Style')] }] }] },
  Ranger: {
    2: [{ id: 'deftExpertise', kind: 'expertise', feature: 'Deft Explorer', count: 1, label: L('Deft Explorer: Expertise in one skill', 'Esploratore abile: Maestria in un’abilità'), help: L('One skill you are proficient in.', 'Un’abilità in cui sei competente.') },
      { id: 'deftLanguages', kind: 'languages', feature: 'Deft Explorer', count: 2, label: L('Deft Explorer: two languages', 'Esploratore abile: due lingue') },
      { id: 'fightingStyle', kind: 'fightingStyle', feature: 'Fighting Style', count: 1, label: L('Fighting Style', 'Stile di combattimento'), help: L('A Fighting Style feat, or Druidic Warrior (two Druid cantrips).', 'Un talento di stile di combattimento, oppure Guerriero druidico (due trucchetti da druido).'),
        options: [{ key: 'Druidic Warrior', label: L('Druidic Warrior', 'Guerriero druidico'), text: L('Two Druid cantrips of your choice; Wisdom is their spellcasting ability.', 'Due trucchetti da druido a scelta; la Saggezza è la loro caratteristica da incantatore.'), spells: { count: 2, level: 0, list: 'Druid' },
          items: [feat('Druidic Warrior', 'class', L('Two Druid cantrips that count as Ranger spells (Wisdom).', 'Due trucchetti da druido che contano come incantesimi da ranger (Saggezza).'), 'Fighting Style')] }] }],
    3: [{ id: 'huntersPrey', kind: 'choose', subclass: 'Hunter', feature: "Hunter's Prey", count: 1, label: L("Hunter's Prey", 'Preda del cacciatore'), help: L('You can swap it for the other after a Short or Long Rest.', 'Puoi scambiarla con l’altra dopo un riposo breve o lungo.'), options: opts("Hunter's Prey", [
      ['Colossus Slayer', 'Once per turn, a weapon hit deals an extra 1d8 to a foe that is missing Hit Points.', 'Una volta per turno, un colpo con un’arma infligge 1d8 in più a un nemico già ferito.'],
      ['Horde Breaker', 'Once per turn, attack a second foe within 5 ft of your first target.', 'Una volta per turno, attacchi un secondo nemico entro 1,5 m dal primo bersaglio.']]) }],
    7: [{ id: 'defensiveTactics', kind: 'choose', subclass: 'Hunter', feature: 'Defensive Tactics', count: 1, label: L('Defensive Tactics', 'Tattiche difensive'), help: L('You can swap it for the other after a Short or Long Rest.', 'Puoi scambiarla con l’altra dopo un riposo breve o lungo.'), options: opts('Defensive Tactics', [
      ['Escape the Horde', 'Opportunity Attacks against you have Disadvantage.', 'Gli attacchi di opportunità contro di te hanno Svantaggio.'],
      ['Multiattack Defense', 'A creature that hits you has Disadvantage on its other attacks against you this turn.', 'Una creatura che ti colpisce ha Svantaggio agli altri attacchi contro di te in quel turno.']]) }],
    9: [{ id: 'expertise9', kind: 'expertise', feature: 'Expertise', count: 2, label: L('Expertise: two skills', 'Maestria: due abilità'), help: L('Two skills you are proficient in, without Expertise yet.', 'Due abilità in cui sei competente e senza Maestria.') }],
  },
  Rogue: { 6: [{ id: 'expertise6', kind: 'expertise', feature: 'Expertise', count: 2, label: L('Expertise: two more skills', 'Maestria: altre due abilità'), help: L('Two more skills you are proficient in.', 'Altre due abilità in cui sei competente.') }] },
  Sorcerer: {
    2: [{ id: 'metamagic2', kind: 'metamagic', feature: 'Metamagic', count: 2, label: L('Metamagic: two options', 'Metamagia: due opzioni'), help: L('Ways to bend your spells, paid with Sorcery Points.', 'Modi di piegare i tuoi incantesimi, pagati con i punti stregoneria.') }],
    6: [{ id: 'affinity', kind: 'choose', subclass: 'Draconic Sorcery', feature: 'Elemental Affinity', count: 1, label: L('Elemental Affinity: a damage type', 'Affinità elementale: un tipo di danno'), help: L('Resistance to it, and your Charisma modifier added to one damage roll of a spell of that type.', 'Resistenza a quel tipo, e il modificatore di Carisma aggiunto a un tiro di danno di un incantesimo di quel tipo.'),
      options: opts('Elemental Affinity', [['Acid', 'Resistance to Acid damage.', 'Resistenza ai danni da acido.', { labelIt: 'Acido' }], ['Cold', 'Resistance to Cold damage.', 'Resistenza ai danni da freddo.', { labelIt: 'Freddo' }], ['Fire', 'Resistance to Fire damage.', 'Resistenza ai danni da fuoco.', { labelIt: 'Fuoco' }],
        ['Lightning', 'Resistance to Lightning damage.', 'Resistenza ai danni da fulmine.', { labelIt: 'Fulmine' }], ['Poison', 'Resistance to Poison damage.', 'Resistenza ai danni da veleno.', { labelIt: 'Veleno' }]]) }],
    10: [{ id: 'metamagic10', kind: 'metamagic', feature: 'Metamagic', count: 2, label: L('Metamagic: two more options', 'Metamagia: altre due opzioni') }],
    17: [{ id: 'metamagic17', kind: 'metamagic', feature: 'Metamagic', count: 2, label: L('Metamagic: two more options', 'Metamagia: altre due opzioni') }],
  },
  Warlock: Object.fromEntries([[11, 6], [13, 7], [15, 8], [17, 9]].map(([lv, sl]) => [lv, [{ id: `arcanum${sl}`, kind: 'spells', feature: 'Mystic Arcanum', count: 1, spellLevel: sl, list: 'Warlock', label: L(`Mystic Arcanum: one level ${sl} spell`, `Arcanum mistico: un incantesimo di livello ${sl}`), help: L('Cast once per Long Rest without a spell slot.', 'Lo lanci una volta per riposo lungo senza slot.') }]])),
  Wizard: { 2: [{ id: 'scholar', kind: 'expertise', feature: 'Scholar', count: 1, options: SCHOLAR, label: L('Scholar: Expertise in one skill', 'Studioso: Maestria in un’abilità'), help: L('One of Arcana, History, Investigation, Medicine, Nature or Religion that you are proficient in.', 'Una tra Arcano, Storia, Indagare, Medicina, Natura o Religione in cui sei competente.') }] },
};
CHOICES.Bard[3] = [{ id: 'loreSkills', kind: 'skills', subclass: 'College of Lore', feature: 'Bonus Proficiencies', count: 3, label: L('Bonus Proficiencies: three skills', 'Competenze bonus: tre abilità') }];
CHOICES.Bard[6] = [{ id: 'discoveries', kind: 'spells', subclass: 'College of Lore', feature: 'Magical Discoveries', count: 2, list: 'Cleric,Druid,Wizard', label: L('Magical Discoveries: two spells', 'Scoperte magiche: due incantesimi'), help: L('From the Cleric, Druid or Wizard lists: cantrips or spells of a level you have slots for; always prepared.', 'Dalle liste di chierico, druido o mago: trucchetti o incantesimi di un livello per cui hai slot; sempre preparati.') }];

// Feats a level offers (SRD 5.2 only): the ASI, Grappler, the origin feats, the fighting styles and the Epic Boons.
const GENERAL = {
  'Ability Score Improvement': L('+2 to one ability score, or +1 to two (none above 20).', '+2 a un punteggio di caratteristica, o +1 a due (nessuno sopra 20).'),
  Grappler: L('+1 Strength or Dexterity; hit and grapple with one Unarmed Strike, Advantage against creatures you grapple.', '+1 a Forza o Destrezza; colpisci e afferri con un solo colpo senz’armi, Vantaggio contro chi tieni afferrato.'),
};
const BOONS = {
  'Boon of Combat Prowess': L('+1 to one ability (max 30); once per turn, turn a missed attack into a hit.', '+1 a una caratteristica (max 30); una volta per turno, un attacco mancato diventa un colpo.'),
  'Boon of Dimensional Travel': L('+1 to one ability (max 30); teleport 30 ft after the Attack or Magic action.', '+1 a una caratteristica (max 30); ti teletrasporti di 9 m dopo l’azione di Attacco o di Magia.'),
  'Boon of Fate': L('+1 to one ability (max 30); add or subtract 2d4 from a D20 Test near you, once per rest.', '+1 a una caratteristica (max 30); aggiungi o togli 2d4 a una prova d20 vicina, una volta per riposo.'),
  'Boon of Irresistible Offense': L('+1 Strength or Dexterity (max 30); your weapon damage ignores Resistance.', '+1 a Forza o Destrezza (max 30); i danni delle tue armi ignorano la Resistenza.'),
  'Boon of Spell Recall': L('+1 Intelligence, Wisdom or Charisma (max 30); a level 1–4 slot may not be spent (1d4).', '+1 a Intelligenza, Saggezza o Carisma (max 30); uno slot di livello 1–4 può non consumarsi (1d4).'),
  'Boon of the Night Spirit': L('+1 to one ability (max 30); turn Invisible in dim light or darkness, resist most damage there.', '+1 a una caratteristica (max 30); diventi invisibile nella penombra o al buio, e lì resisti a quasi tutti i danni.'),
  'Boon of Truesight': L('+1 to one ability (max 30); Truesight 60 ft.', '+1 a una caratteristica (max 30); vista pura 18 m.'),
};
const BOON_ABIL = { 'Boon of Irresistible Offense': ['str', 'dex'], 'Boon of Spell Recall': ['int', 'wis', 'cha'] };
const levelFeats = byClass('Feat').map((f) => {
  const p = f.properties;
  const name = f.label;
  const out = { name, category: p.category, text: FEATS[name] || GENERAL[name] || BOONS[name] };
  if (!out.text) throw new Error(`no AOTM text for feat ${name}`);
  const lv = /Level (\d+)\+/.exec(p.prerequisite || '');
  if (lv) out.minLevel = Number(lv[1]);
  if (/Strength or Dexterity 13\+/.test(p.prerequisite || '')) out.abilities13 = ['str', 'dex'];
  if (/Spellcasting Feature/.test(p.prerequisite || '')) out.spellcasting = true;
  if (p.repeatable) out.repeatable = true;
  if (name === 'Grappler') out.increase = { options: ['str', 'dex'], amount: 1, cap: 20 };
  if (p.category === 'Epic Boon') out.increase = { options: BOON_ABIL[name] || ABIL_ORDER, amount: 1, cap: 30 };
  if (name === 'Skilled') out.skills = 3;
  if (name === 'Magic Initiate') out.spells = { lists: ['Cleric', 'Druid', 'Wizard'], picks: [{ count: 2, level: 0 }, { count: 1, level: 1 }] };
  return out;
}).filter((f) => f.category !== 'Fighting Style').sort((a, b) => a.name.localeCompare(b.name));
const fightingStyles = ['Archery', 'Defense', 'Great Weapon Fighting', 'Two-Weapon Fighting'].map((n) => ({ key: n, label: L(n), text: FEATS[n], items: [feat(n, 'feat', FEATS[n], 'Fighting Style')] }));

// Metamagic and invocations (SRD 5.2): their names and prerequisites from the SRD, AOTM's one-liners.
const META = {
  'Careful Spell': ['1 SP: chosen creatures automatically succeed on your spell’s save (and take no damage on a half).', '1 PS: le creature scelte superano da sole il tiro salvezza (e non subiscono danni a metà).'],
  'Distant Spell': ['1 SP: double a spell’s range, or make Touch 30 ft.', '1 PS: raddoppi la gittata, o il Contatto diventa 9 m.'],
  'Empowered Spell': ['1 SP: reroll up to your Charisma modifier in damage dice.', '1 PS: ritiri fino al modificatore di Carisma dadi di danno.'],
  'Extended Spell': ['1 SP: double a duration of 1 minute or more; Advantage to keep Concentration.', '1 PS: raddoppi una durata di almeno 1 minuto; Vantaggio a mantenere la concentrazione.'],
  'Heightened Spell': ['2 SP: one target has Disadvantage on saves against the spell.', '2 PS: un bersaglio ha Svantaggio ai tiri salvezza contro l’incantesimo.'],
  'Quickened Spell': ['2 SP: an Action spell becomes a Bonus Action.', '2 PS: un incantesimo da azione diventa un’azione bonus.'],
  'Seeking Spell': ['1 SP: reroll a missed spell attack.', '1 PS: ritiri un attacco con incantesimo mancato.'],
  'Subtle Spell': ['1 SP: cast without Verbal, Somatic or (most) Material components.', '1 PS: lanci senza componenti verbali, somatiche o (quasi tutte) materiali.'],
  'Transmuted Spell': ['1 SP: change Acid, Cold, Fire, Lightning, Poison or Thunder damage to another of them.', '1 PS: cambi un danno da acido, freddo, fuoco, fulmine, veleno o tuono in un altro di questi.'],
  'Twinned Spell': ['1 SP: a spell that can target one more creature at a higher level does so.', '1 PS: un incantesimo che a livello più alto colpisce una creatura in più lo fa.'],
};
const metaHeads = [...new Set(chunks.filter((c) => c.heading_path[1] === 'Sorcerer' && c.heading_path[2] === 'Metamagic Options' && c.heading_path[3]).map((c) => c.heading_path[3]))];
for (const m of metaHeads) if (!META[m]) throw new Error(`no AOTM text for metamagic ${m}`);
const metamagic = metaHeads.map((m) => ({ key: m, label: L(m), text: L(...META[m]), items: [feat(m, 'class', L(...META[m]), 'Metamagic')] }));
const INV = {
  'Agonizing Blast': ['Add your Charisma modifier to the damage of one damaging Warlock cantrip.', 'Aggiungi il modificatore di Carisma ai danni di un trucchetto da warlock che infligge danni.'],
  'Armor of Shadows': ['Cast Mage Armor on yourself without a slot.', 'Lanci Armatura magica su di te senza slot.'],
  'Ascendant Step': ['Cast Levitate on yourself without a slot.', 'Lanci Levitazione su di te senza slot.'],
  "Devil's Sight": ['See normally in dim light and darkness, even magical, within 120 ft.', 'Vedi normalmente nella penombra e nell’oscurità, anche magica, entro 36 m.'],
  'Devouring Blade': ['Thirsting Blade gives two extra attacks instead of one.', 'Lama assetata dà due attacchi extra invece di uno.'],
  'Eldritch Mind': ['Advantage on Constitution saves to keep Concentration.', 'Vantaggio ai TS su Costituzione per mantenere la concentrazione.'],
  'Eldritch Smite': ['Spend a pact slot on a pact-weapon hit: +1d8 Force per slot level (and more), maybe Prone.', 'Spendi uno slot del patto colpendo con l’arma del patto: +1d8 forza per livello dello slot (e altro), forse prono.'],
  'Eldritch Spear': ['One damaging Warlock cantrip reaches much farther (30 ft × your Warlock level).', 'Un trucchetto da warlock che infligge danni arriva molto più lontano (9 m × il livello da warlock).'],
  'Fiendish Vigor': ['Cast False Life on yourself without a slot, at its highest.', 'Lanci Vita falsata su di te senza slot, al massimo.'],
  'Gaze of Two Minds': ['Perceive through a willing creature’s senses, and cast spells from its space.', 'Percepisci attraverso i sensi di una creatura consenziente e lanci incantesimi dal suo spazio.'],
  'Gift of the Depths': ['Breathe underwater, a Swim Speed, Water Breathing once without a slot.', 'Respiri sott’acqua, velocità di nuoto, Respirare sott’acqua una volta senza slot.'],
  'Gift of the Protectors': ['A page in your Book of Shadows saves those named on it from dropping to 0 HP.', 'Una pagina del Libro delle Ombre salva chi vi è scritto dal cadere a 0 PF.'],
  'Investment of the Chain Master': ['Your familiar flies or swims, attacks as a Bonus Action, and resists when you do.', 'Il tuo famiglio vola o nuota, attacca come azione bonus e resiste quando lo fai tu.'],
  'Lessons of the First Ones': ['An Origin feat of your choice.', 'Un talento delle origini a scelta.'],
  Lifedrinker: ['Pact-weapon hits deal an extra 1d6 Necrotic, Psychic or Radiant; spend a Hit Die to heal.', 'I colpi con l’arma del patto infliggono 1d6 necrotici, psichici o radiosi in più; spendi un dado vita per curarti.'],
  'Mask of Many Faces': ['Cast Disguise Self without a slot.', 'Lanci Camuffarsi senza slot.'],
  'Master of Myriad Forms': ['Cast Alter Self without a slot.', 'Lanci Alterare se stesso senza slot.'],
  'Misty Visions': ['Cast Silent Image without a slot.', 'Lanci Immagine silenziosa senza slot.'],
  'One with Shadows': ['In dim light or darkness, cast Invisibility on yourself without a slot.', 'Nella penombra o al buio, lanci Invisibilità su di te senza slot.'],
  'Otherworldly Leap': ['Cast Jump on yourself without a slot.', 'Lanci Saltare su di te senza slot.'],
  'Pact of the Blade': ['Conjure a pact weapon (or bond a magic one) and attack with Charisma.', 'Evochi un’arma del patto (o ti leghi a una magica) e attacchi con il Carisma.'],
  'Pact of the Chain': ['Find Familiar without a slot, with special forms (imp, pseudodragon…).', 'Trova famiglio senza slot, con forme speciali (imp, pseudodrago…).'],
  'Pact of the Tome': ['A Book of Shadows: three cantrips and two level 1 rituals of your choice.', 'Un Libro delle Ombre: tre trucchetti e due rituali di livello 1 a scelta.'],
  'Repelling Blast': ['A Warlock cantrip that hits with an attack roll pushes the target 10 ft.', 'Un trucchetto da warlock che colpisce con un tiro per colpire spinge il bersaglio di 3 m.'],
  'Thirsting Blade': ['Extra Attack with your pact weapon.', 'Attacco extra con l’arma del patto.'],
  'Visions of Distant Realms': ['Cast Arcane Eye without a slot.', 'Lanci Occhio arcano senza slot.'],
  'Whispers of the Grave': ['Cast Speak with Dead without a slot.', 'Lanci Parlare con i morti senza slot.'],
  'Witch Sight': ['Truesight 30 ft.', 'Vista pura 9 m.'],
};
const invocations = [...new Set(chunks.filter((c) => c.heading_path[1] === 'Warlock' && c.heading_path[2] === 'Eldritch Invocation Options' && c.heading_path[3]).map((c) => c.heading_path[3]))].map((name) => {
  if (!INV[name]) throw new Error(`no AOTM text for invocation ${name}`);
  const t = section('Classes', 'Warlock', 'Eldritch Invocation Options', name).replace(/\s+/g, ' ');
  const o = { key: name, label: L(name), text: L(...INV[name]), items: [feat(name, 'class', L(...INV[name]), 'Eldritch Invocation')] };
  const lv = /Prerequisite: Level (\d+)\+ Warlock/.exec(t);
  if (lv) o.minLevel = Number(lv[1]);
  const pact = /(Pact of the \w+|Thirsting Blade) Invocation/.exec(t);
  if (pact) o.requires = { option: pact[1] };
  else if (/Warlock Cantrip That Deals Damage/.test(t)) o.requires = { text: L('a Warlock cantrip that deals damage (Eldritch Blast)', 'un trucchetto da warlock che infligge danni (Deflagrazione occulta)') };
  if (/Repeatable\./.test(t)) o.repeatable = true;
  return o;
});

const weaponsForMastery = byClass('Weapon').map((w) => w.label).sort();
const levelClasses = classes.map((c) => {
  const name = c.name;
  const { cols, rows } = classRows(name);
  const sc = SPELLCASTING[name];
  const sub = byClass('Subclass').find((s) => s.properties.class === name);
  const subFeatures = {};
  for (const f of props.filter((x) => x.class === 'ClassFeature' && x.properties.class === name && x.properties.subclass === sub.label)) (subFeatures[f.properties.level] ??= []).push(f.label);
  for (const lv of Object.keys(subFeatures)) subFeatures[lv].sort((a, b) => sub.properties.features.indexOf(a) - sub.properties.features.indexOf(b));
  // a domain's (oath's, patron's) spells, always prepared from a class level on
  const subSpells = {};
  for (const f of Object.values(subFeatures).flat().filter((x) => / Spells$/.test(x))) {
    const t = srdTable(f);
    if (!t) continue;
    for (const r of t.rows) {
      const list = r[1].split(/,\s*/).map((x) => LABEL_FIX[x] || x);
      for (const sp of list) if (!allSpellNames.has(sp)) throw new Error(`${f}: no SRD 5.2 spell "${sp}"`);
      subSpells[n0(r[0])] = list;
    }
  }
  const subLevel = rows.find((r) => r.features.some((f) => f === `${name} Subclass`))?.level;
  if (!subLevel) throw new Error(`${name}: no subclass level in the table`);
  const choices = {};
  for (const [lv, list] of Object.entries(CHOICES[name] || {})) {
    choices[lv] = list.map((ch) => {
      const atLevel = [...rows[lv - 1].features, ...(subFeatures[lv] || [])].map((f) => f.replace(/ \(.*\)$/, ""));
      if (ch.feature && !atLevel.includes(ch.feature)) throw new Error(`${name} ${lv}: no feature "${ch.feature}" (${atLevel.join(', ')})`);
      return { ...ch, ...(ch.options === 'classSkills' ? { options: c.system.aotm.skills.options } : {}) };
    });
  }
  const primary = c.system.primaryAbility.value;
  return {
    name, hd: Number(c.system.hd.denomination.slice(1)), progression: c.system.spellcasting.progression, ability: c.system.spellcasting.ability,
    primary, primaryAny: c.system.aotm.primaryText.en.includes(' or '),
    multiclass: { ...multiclassOf(name), text: L(multiclassOf(name).text.en, MC_IT[name]) },
    subclassLevel: subLevel, subclass: { name: sub.label, features: subFeatures, ...(Object.keys(subSpells).length ? { spells: subSpells } : {}) },
    spells: sc ? 'prepared' : 'none', spellbook: name === 'Wizard', cols, rows, choices,
  };
});
const levelsData = {
  edition: '2024', source: 'SRD 5.2', xp, pb: pbByLevel, multiclassSlots, classes: levelClasses, feats: levelFeats, fightingStyles, metamagic, invocations,
  weapons: masteryOptions(weaponsForMastery), languages: byClass('Language').filter((l) => l.properties.rarity === 'Standard' && l.label !== 'Common').map((l) => l.label).sort(),
};

// ------------------------------------------------------------------------------- write

const langs = byClass('Language').filter((l) => l.properties.rarity === 'Standard' && l.label !== 'Common').map((l) => l.label).sort();
const files = {
  'classes.json': classes, 'backgrounds.json': backgrounds, 'species.json': species, 'spells.json': spells,
  'lists.json': { standardLanguages: langs, magicInitiateLists: ['Cleric', 'Druid', 'Wizard'] },
  'levels.json': levelsData, 'spells-high.json': spellsHigh,
};
let stale = 0;
if (!existsSync(out)) mkdirSync(out, { recursive: true });
for (const [f, data] of Object.entries(files)) {
  const text = JSON.stringify(data) + '\n';
  const path = join(out, f);
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== text) { console.error(`${f} is out of date: run node scripts/gen-dnd5e-creation.mjs`); stale++; }
  } else writeFileSync(path, text);
}
if (stale) process.exit(1);
console.log(`${check ? 'checked' : 'wrote'} ${classes.length} classes, ${backgrounds.length} backgrounds, ${species.length} species, ${spells.length} spells (cantrips and level 1), ${langs.length} languages; `
  + `levels: ${levelClasses.length} class tables, ${levelFeats.length} feats, ${invocations.length} invocations, ${metamagic.length} metamagic options, ${spellsHigh.length} spells of levels 2–9`);
