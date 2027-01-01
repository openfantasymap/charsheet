#!/usr/bin/env node
// Writes the data of the PF1e guided creation and level-up (src/assets/templates/pf1e/character/data/*.json)
// from the open dataset openfantasymap/pf1e-prd-ontorag (ontology/properties.jsonl, entities.jsonl and the
// PRD's own tables in content/chunks: Open Game Content of the PRD's Core Rulebook, OGL 1.0a; no Product
// Identity: no deity, no setting, the prestige class kept as the "Chronicler").
//   core.json       ability point costs and pools, skills, races (modifiers, traits, languages), alignments,
//                   languages, the carrying capacity table, character advancement (feats, ability increases, XP)
//   classes.json    the 11 core and 10 prestige classes: hit die, BAB and save progressions, skill ranks, class
//                   skills, alignment, proficiencies, starting wealth, the table (features per level, spells per day
//                   and known), class choices (domains, bloodlines, schools, combat styles, rage powers, talents),
//                   bonus feats, prestige requirements and spellcasting advancement
//   feats.json      the 175 feats: types, one line, typed prerequisites
//   spells.json     the 623 spells: school, level per class, one line, casting facts
//   equipment.json  weapons, armour and shields, gear (price, weight); AOTM's starting kits per class
// AOTM's own words (the one-line "what it plays like" of classes and races, the Italian names of classes, races,
// skills, abilities and alignments; the kits; the prestige requirements as checks) are below. Feats, spells,
// features and equipment keep the PRD's English names.
//   node scripts/gen-pf1e-creation.mjs [path/to/pf1e-prd-ontorag]   (default /srv/ofm/pf1e-prd-ontorag)
//   node scripts/gen-pf1e-creation.mjs --check                      (the files are up to date)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const check = args.includes('--check');
const srcDir = args.find((a) => !a.startsWith('--')) || process.env.PF1PRD || '/srv/ofm/pf1e-prd-ontorag';
const out = new URL('../src/assets/templates/pf1e/character/data/', import.meta.url).pathname;

const jsonl = (p) => readFileSync(join(srcDir, p), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const props = jsonl('ontology/properties.jsonl');
const summary = Object.fromEntries(jsonl('ontology/entities.jsonl').map((e) => [e.iri, e.summary || '']));
const chunks = jsonl('content/chunks/pf1e-prd-core.jsonl');
const byClass = (c) => props.filter((e) => e.class === c);
const find = (c, label) => {
  const e = props.find((x) => x.class === c && x.label.toLowerCase() === label.toLowerCase());
  if (!e) throw new Error(`PRD: no ${c} "${label}"`);
  return e;
};
const L = (en, it) => ({ en, it: it ?? en });
const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const oneLine = (s, max = 240) => { const t = clean(s); return t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : t; };
/** The rows of one of the PRD's tables (a chunk whose heading ends with `title`), as arrays of cells. */
function table(title, { under } = {}) {
  const cs = chunks.filter((c) => c.heading_path[c.heading_path.length - 1] === title && (!under || c.heading_path.includes(under)));
  if (!cs.length) throw new Error(`PRD: no table "${title}"`);
  const rows = [];
  for (const c of cs) for (const line of c.text.split('\n').slice(1)) if (line.includes('|')) rows.push(line.split('|').map((x) => x.trim()));
  return rows;
}

// ------------------------------------------------------------------------------- words (AOTM's)

const ABIL = { Str: 'str', Dex: 'dex', Con: 'con', Int: 'int', Wis: 'wis', Cha: 'cha' };
const ABIL_WORDS = {
  str: [L('Strength', 'Forza'), L('Str', 'For')], dex: [L('Dexterity', 'Destrezza'), L('Dex', 'Des')], con: [L('Constitution', 'Costituzione'), L('Con', 'Cos')],
  int: [L('Intelligence', 'Intelligenza'), L('Int', 'Int')], wis: [L('Wisdom', 'Saggezza'), L('Wis', 'Sag')], cha: [L('Charisma', 'Carisma'), L('Cha', 'Car')],
};
// The sheet's skill keys (Foundry PF1's) and the Italian edition's names (as src/app/live/slot-labels.ts has them).
const SKILLS = [
  ['acr', 'Acrobatics', 'Acrobazia'], ['apr', 'Appraise', 'Valutare'], ['blf', 'Bluff', 'Raggirare'], ['clm', 'Climb', 'Scalare'], ['crf', 'Craft', 'Artigianato'],
  ['dip', 'Diplomacy', 'Diplomazia'], ['dev', 'Disable Device', 'Disattivare congegni'], ['dis', 'Disguise', 'Camuffare'], ['esc', 'Escape Artist', 'Artista della fuga'],
  ['fly', 'Fly', 'Volare'], ['han', 'Handle Animal', 'Addestrare animali'], ['hea', 'Heal', 'Guarire'], ['int', 'Intimidate', 'Intimidire'],
  ['kar', 'Knowledge (arcana)', 'Conoscenze (arcane)'], ['kdu', 'Knowledge (dungeoneering)', 'Conoscenze (dungeon)'], ['ken', 'Knowledge (engineering)', 'Conoscenze (ingegneria)'],
  ['kge', 'Knowledge (geography)', 'Conoscenze (geografia)'], ['khi', 'Knowledge (history)', 'Conoscenze (storia)'], ['klo', 'Knowledge (local)', 'Conoscenze (locali)'],
  ['kna', 'Knowledge (nature)', 'Conoscenze (natura)'], ['kno', 'Knowledge (nobility)', 'Conoscenze (nobiltà)'], ['kpl', 'Knowledge (planes)', 'Conoscenze (piani)'],
  ['kre', 'Knowledge (religion)', 'Conoscenze (religioni)'], ['lin', 'Linguistics', 'Linguistica'], ['per', 'Perception', 'Percezione'], ['prf', 'Perform', 'Intrattenere'],
  ['pro', 'Profession', 'Professione'], ['rid', 'Ride', 'Cavalcare'], ['sen', 'Sense Motive', 'Intuizione'], ['slt', 'Sleight of Hand', 'Rapidità di mano'],
  ['spl', 'Spellcraft', 'Sapienza magica'], ['ste', 'Stealth', 'Furtività'], ['sur', 'Survival', 'Sopravvivenza'], ['swm', 'Swim', 'Nuotare'], ['umd', 'Use Magic Device', 'Utilizzare congegni magici'],
];
const SKILL_KEY = Object.fromEntries(SKILLS.map(([k, en]) => [en, k]));
const ALIGN = [
  ['lg', 'Lawful Good', 'Legale Buono', 'LG', 'LB'], ['ng', 'Neutral Good', 'Neutrale Buono', 'NG', 'NB'], ['cg', 'Chaotic Good', 'Caotico Buono', 'CG', 'CB'],
  ['ln', 'Lawful Neutral', 'Legale Neutrale', 'LN', 'LN'], ['tn', 'Neutral', 'Neutrale', 'N', 'N'], ['cn', 'Chaotic Neutral', 'Caotico Neutrale', 'CN', 'CN'],
  ['le', 'Lawful Evil', 'Legale Malvagio', 'LE', 'LM'], ['ne', 'Neutral Evil', 'Neutrale Malvagio', 'NE', 'NM'], ['ce', 'Chaotic Evil', 'Caotico Malvagio', 'CE', 'CM'],
];
const ALL_ALIGN = ALIGN.map((a) => a[0]);
const RACE_WORDS = {
  Dwarf: ['Nano', 'Tough and steady: slow (20 ft.) but never slowed by armour, good at spotting traps in stone.', 'Tenace e stabile: lento (6 m) ma mai rallentato dall’armatura, bravo a notare le trappole nella pietra.'],
  Elf: ['Elfo', 'Graceful and clever, frail: sharp senses, resistant to sleep and charms; good wizards.', 'Aggraziato e intelligente, fragile: sensi acuti, resiste al sonno e agli ammaliamenti; buoni maghi.'],
  Gnome: ['Gnomo', 'Small, tough and charming, with a touch of innate magic; good sorcerers and bards.', 'Piccolo, resistente e affascinante, con un po’ di magia innata; buoni stregoni e bardi.'],
  'Half-Elf': ['Mezzelfo', 'Adaptable: +2 to the ability you choose, a free Skill Focus, two favoured classes.', 'Adattabile: +2 alla caratteristica che scegli, Abilità Focalizzata gratis, due classi preferite.'],
  'Half-Orc': ['Mezzorco', 'Strong and hard to put down: +2 to the ability you choose, darkvision, fights on at 0 hit points once a day.', 'Forte e duro a morire: +2 alla caratteristica che scegli, scurovisione, combatte a 0 punti ferita una volta al giorno.'],
  Halfling: ['Halfling', 'Small, nimble and lucky: +1 on every saving throw, good at sneaking and climbing.', 'Piccolo, agile e fortunato: +1 a ogni tiro salvezza, bravo a muoversi furtivo e ad arrampicarsi.'],
  Human: ['Umano', 'Versatile: +2 to the ability you choose, a bonus feat and a skill rank more each level.', 'Versatile: +2 alla caratteristica che scegli, un talento in più e un grado di abilità in più ogni livello.'],
};
const CLASS_WORDS = {
  Barbarian: ['Barbaro', 'A furious warrior: rage makes you stronger and tougher; big hit die, fast on foot.', 'Un guerriero furioso: l’ira ti rende più forte e resistente; dado vita grande, veloce.'],
  Bard: ['Bardo', 'A performer with magic: songs that help the party, many skills, spells known.', 'Un artista con la magia: esibizioni che aiutano il gruppo, molte abilità, incantesimi conosciuti.'],
  Cleric: ['Chierico', 'A divine caster: heals and channels energy, two domains, wears armour.', 'Un incantatore divino: cura e incanala energia, due domini, indossa armature.'],
  Druid: ['Druido', 'A caster of nature: an animal companion or a domain, changes shape from level 4.', 'Un incantatore della natura: un compagno animale o un dominio, cambia forma dal 4° livello.'],
  Fighter: ['Guerriero', 'The simplest to play: every armour and weapon, a bonus combat feat almost every level.', 'Il più semplice da giocare: tutte le armature e le armi, un talento di combattimento bonus quasi a ogni livello.'],
  Monk: ['Monaco', 'An unarmed martial artist: fast, hard to hit without armour, flurry of blows.', 'Un artista marziale senz’armi: veloce, difficile da colpire senza armatura, raffica di colpi.'],
  Paladin: ['Paladino', 'A holy warrior (lawful good only): smites evil, heals with a touch, spells from level 4.', 'Un guerriero sacro (solo legale buono): punisce il male, guarisce col tocco, incantesimi dal 4° livello.'],
  Ranger: ['Ranger', 'A hunter and tracker: a favoured enemy, a combat style (bow or two weapons) from level 2.', 'Un cacciatore e inseguitore: un nemico prescelto, uno stile di combattimento (arco o due armi) dal 2° livello.'],
  Rogue: ['Ladro', 'A skilled sneak: the most skills, sneak attack, finds and disables traps.', 'Un esperto furtivo: il maggior numero di abilità, attacco furtivo, trova e disattiva trappole.'],
  Sorcerer: ['Stregone', 'Born with magic: casts the spells you know without preparing them; a bloodline.', 'Nato con la magia: lancia gli incantesimi che conosce senza prepararli; una stirpe.'],
  Wizard: ['Mago', 'A scholar of magic: prepares spells from a spellbook, an arcane school, a familiar or a bonded object.', 'Uno studioso della magia: prepara incantesimi da un libro, una scuola arcana, un famiglio o un oggetto legato.'],
  'Arcane Archer': ['Arciere arcano', 'A bow fighter who puts magic in the arrows.', 'Un combattente con l’arco che infonde magia nelle frecce.'],
  'Arcane Trickster': ['Mistificatore arcano', 'A rogue and arcane caster at once: sneak attack and spells.', 'Ladro e incantatore arcano insieme: attacco furtivo e incantesimi.'],
  Assassin: ['Assassino', 'A killer for hire (evil only): death attack and poisons.', 'Un sicario (solo malvagio): attacco mortale e veleni.'],
  Chronicler: ['Cronista', 'A travelling scholar and storyteller: lore, inspiring tales.', 'Uno studioso e narratore itinerante: conoscenze, racconti che ispirano.'],
  'Dragon Disciple': ['Discepolo dei draghi', 'A caster who grows into a dragon: claws, breath, wings.', 'Un incantatore che diventa drago: artigli, soffio, ali.'],
  Duelist: ['Duellante', 'A nimble swordfighter in light armour: precise strikes and parries.', 'Uno spadaccino agile in armatura leggera: colpi precisi e parate.'],
  'Eldritch Knight': ['Cavaliere mistico', 'Fighter and arcane caster at once: full base attack and spells that keep growing.', 'Guerriero e incantatore arcano insieme: bonus di attacco pieno e incantesimi che continuano a crescere.'],
  Loremaster: ['Maestro del sapere', 'A caster devoted to knowledge: secrets and lore.', 'Un incantatore votato al sapere: segreti e conoscenze.'],
  'Mystic Theurge': ['Teurgo mistico', 'Arcane and divine caster at once: both kinds of spells grow.', 'Incantatore arcano e divino insieme: crescono entrambi gli incantesimi.'],
  Shadowdancer: ['Danzatore delle ombre', 'Steps through shadows and hides in plain sight.', 'Attraversa le ombre e si nasconde in piena vista.'],
};
const SCHOOL_IT = { abjuration: 'abiurazione', conjuration: 'evocazione', divination: 'divinazione', enchantment: 'ammaliamento', evocation: 'invocazione', illusion: 'illusione', necromancy: 'necromanzia', transmutation: 'trasmutazione', universal: 'universale' };

// ------------------------------------------------------------------------------- core

const costs = Object.fromEntries(table('Table: Ability Score Costs').filter((r) => /^\d+$/.test(r[0])).map((r) => [r[0], Number(r[1].replace('–', '-'))]));
const pools = table('Table: Ability Score Points').filter((r) => /^\d+$/.test(r[1])).map((r) => ({ n: Number(r[1]), label: r[0] }));
const POOL_IT = { 'Low Fantasy': 'Fantasy bassa', 'Standard Fantasy': 'Fantasy standard', 'High Fantasy': 'Fantasy alta', 'Epic Fantasy': 'Fantasy epica' };
const lbs = (s) => Number(String(s).replace(/,/g, '').match(/(\d+)\s*lbs/)?.[1] ?? NaN);
const carrying = table('Table: Carrying Capacity').filter((r) => /^\d+$/.test(r[0])).map((r) => [Number(r[0]), lbs(r[1]), lbs(r[2].split('–').pop()), lbs(r[3].split('–').pop())]);
if (carrying.length < 20) throw new Error('carrying capacity: too few rows');
const adv = table('Table: Character Advancement and Level-Dependent Bonuses').filter((r) => /^\d+(st|nd|rd|th)$/.test(r[0]));
const advancement = {
  xp: { slow: adv.map((r) => Number(r[1].replace(/\D/g, '') || 0)), medium: adv.map((r) => Number(r[2].replace(/\D/g, '') || 0)), fast: adv.map((r) => Number(r[3].replace(/\D/g, '') || 0)) },
  feats: adv.map((r, i) => (r[4] !== '—' ? i + 1 : 0)).filter(Boolean),
  ability: adv.map((r, i) => (r[5] !== '—' ? i + 1 : 0)).filter(Boolean),
};
if (advancement.feats.join() !== '1,3,5,7,9,11,13,15,17,19' || advancement.ability.join() !== '4,8,12,16,20') throw new Error('advancement table: unexpected feats/ability levels');

const skillRows = byClass('Skill');
const skills = SKILLS.map(([key, en, it]) => {
  const s = find('Skill', en).properties;
  return { key, name: L(en, it), ability: ABIL[s.key_ability], untrained: !!s.untrained, acp: !!s.armor_check_penalty };
});
void skillRows;

const langChunk = chunks.find((c) => c.heading_path.join('/') === 'Skill Descriptions/Linguistics/Check/Learn a Language');
const languages = [...langChunk.text.matchAll(/•\s*([A-Z][a-z]+)\s*\(/g)].map((m) => m[1]).filter((l) => l !== 'Druidic');
if (languages.length < 18) throw new Error('languages: too few');

// racial bonuses on skills and saves the traits give always (not the conditional ones)
function traitChanges(text) {
  const out = [];
  const t = clean(text);
  const m = /receive an? \+(\d) racial bonus on (.+?) (?:skill )?checks(?: due to [^.]*)?\./.exec(t);
  if (m && !/ made | to | against | when | involving /.test(m[2])) {
    for (const name of m[2].split(/, | and /)) { const k = SKILL_KEY[name.trim()]; if (k) out.push({ formula: m[1], subTarget: `skill.${k}`, modifier: 'racial' }); }
  }
  if (/\+1 racial bonus on all saving throws/.test(t)) out.push({ formula: '1', subTarget: 'allSavingThrows', modifier: 'racial' });
  return out;
}
const SIZE = { Medium: 'med', Small: 'sm' };
const races = byClass('Race').map((r) => {
  const p = r.properties;
  const w = RACE_WORDS[r.label];
  if (!w) throw new Error(`race words: ${r.label}`);
  const traits = (r.relations.hasRacialTrait || []).map((iri) => props.find((x) => x.iri === iri)).filter(Boolean)
    .filter((t) => !['Attributes', 'Medium', 'Small', 'Normal Speed', 'Slow Speed', 'Slow and Steady', 'Languages'].includes(t.label))
    .map((t) => ({ name: t.label, text: oneLine(t.properties.text, 320), changes: traitChanges(t.properties.text) }));
  const bonus = Array.isArray(p.bonus_languages) ? p.bonus_languages : 'any';
  return {
    key: slug(r.label), name: L(r.label, w[0]), text: L(w[1], w[2]), size: SIZE[p.size], speed: p.base_speed, steady: !!p.speed_never_reduced,
    mods: Object.fromEntries((p.ability_modifiers || []).map((m) => [ABIL[m.ability], m.modifier])), flexible: p.flexible_ability_bonus || 0,
    languages: p.languages, bonusLanguages: bonus, traits,
    bonusFeat: traits.some((t) => t.name === 'Bonus Feat'), skilled: traits.some((t) => t.name === 'Skilled'),
    // the half-elf's Adaptability (Skill Focus) and Multitalented (two favoured classes)
    ...(traits.some((t) => t.name === 'Adaptability') ? { skillFocus: true } : {}),
    ...(traits.some((t) => t.name === 'Multitalented') ? { favored: 2 } : {}),
  };
});
const core = {
  source: 'PRD Core Rulebook (pf1e-prd-ontorag, OGL 1.0a)',
  abilities: Object.entries(ABIL_WORDS).map(([key, [name, abbr]]) => ({ key, name, abbr })),
  pointBuy: { costs, pools: pools.map((p) => ({ n: p.n, label: L(p.label, POOL_IT[p.label]) })) },
  skills, races, languages,
  alignments: ALIGN.map(([key, en, it, a, ai]) => ({ key, name: L(en, it), abbr: L(a, ai) })),
  carrying, advancement,
  favoredEnemies: ['Aberration', 'Animal', 'Construct', 'Dragon', 'Fey', 'Humanoid (aquatic)', 'Humanoid (dwarf)', 'Humanoid (elf)', 'Humanoid (giant)', 'Humanoid (gnoll)', 'Humanoid (gnome)', 'Humanoid (goblinoid)', 'Humanoid (halfling)', 'Humanoid (human)', 'Humanoid (orc)', 'Humanoid (reptilian)', 'Humanoid (other subtype)', 'Magical beast', 'Monstrous humanoid', 'Ooze', 'Outsider (air)', 'Outsider (chaotic)', 'Outsider (earth)', 'Outsider (evil)', 'Outsider (fire)', 'Outsider (good)', 'Outsider (lawful)', 'Outsider (native)', 'Outsider (water)', 'Plant', 'Undead', 'Vermin'],
};

// ------------------------------------------------------------------------------- feats

const FEAT_KIND = { ability: 1, bab: 1, feat: 1, skill_ranks: 1, caster_level: 1, character_level: 1, class_level: 1, class_feature: 1, spellcasting: 1, weapon_proficiency: 1 };
function clause(c) {
  if (c.kind === 'ability') return { k: 'ability', ability: ABIL[c.ability], min: c.minimum };
  if (c.kind === 'bab') return { k: 'bab', min: c.minimum };
  if (c.kind === 'feat') return { k: 'feat', feat: c.feat, ...(c.same_weapon ? { same: true } : {}) };
  if (c.kind === 'skill_ranks') return SKILL_KEY[c.skill] || /^(Craft|Perform|Profession)$/.test(c.skill) ? { k: 'ranks', skill: SKILL_KEY[c.skill] || SKILL_KEY[c.skill.split(' (')[0]], min: c.ranks } : { k: 'other', text: c.text };
  if (c.kind === 'caster_level') return { k: 'caster', min: c.minimum };
  if (c.kind === 'character_level') return { k: 'level', min: c.minimum };
  if (c.kind === 'class_level') return { k: 'classLevel', cls: slug(c.class), min: c.minimum };
  if (c.kind === 'class_feature') return { k: 'feature', feature: c.feature };
  if (c.kind === 'spellcasting') return { k: 'casts', tradition: c.tradition };
  if (c.kind === 'weapon_proficiency') return { k: 'weaponProf' };
  if (c.kind === 'mixed') return { k: 'any', any: c.any_of.map((x) => (x.kind === 'other' && /Profession/.test(x.text) ? { k: 'ranks', skill: 'pro', min: 5 } : clause(x))) };
  return { k: 'other', text: c.text };
}
void FEAT_KIND;
const feats = byClass('Feat').map((f) => {
  const p = f.properties;
  const pre = p.prerequisites;
  return {
    name: f.label, types: p.feat_types || ['General'], text: oneLine(p.short_description || p.benefit, 260),
    ...(pre ? { pre: pre.text.replace(/\.$/, ''), req: (pre.clauses || []).map(clause) } : {}),
    ...(/multiple times/.test(p.special || '') ? { multiple: true } : {}),
    ...(/selected weapon|Choose one type of weapon|choose one type of weapon/.test(`${p.benefit || ''} ${p.short_description || ''} ${p.prerequisites?.text || ''}`) ? { pick: 'weapon' } : {}),
    ...(/^(Skill Focus)$/.test(f.label) ? { pick: 'skill' } : {}),
    ...(/^(Spell Focus|Greater Spell Focus)$/.test(f.label) ? { pick: 'school' } : {}),
  };
}).sort((a, b) => a.name.localeCompare(b.name));
const featNames = new Set(feats.map((f) => f.name));
const needFeat = (n) => { if (!featNames.has(n)) throw new Error(`no feat "${n}"`); return n; };

// ------------------------------------------------------------------------------- spells

const CASTERS = ['Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Sorcerer', 'Wizard'];
const spells = byClass('Spell').map((s) => {
  const p = s.properties;
  const levels = {};
  for (const [c, l] of Object.entries(p.levels || {})) if (CASTERS.includes(c)) levels[slug(c)] = l;
  return {
    name: s.label, school: p.school || '', ...(p.subschool ? { sub: p.subschool } : {}), levels,
    text: oneLine(p.short_description || '', 200), time: p.casting_time || '', comp: p.components_text || (p.components || []).join(', '),
    range: p.range || '', dur: p.duration || '', save: p.saving_throw || '', sr: p.spell_resistance || '',
  };
}).filter((s) => Object.keys(s.levels).length).sort((a, b) => a.name.localeCompare(b.name));

// ------------------------------------------------------------------------------- equipment

const num0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const WCAT = { 'Light Melee Weapons': 'light', 'One-Handed Melee Weapons': 'one-handed', 'Two-Handed Melee Weapons': 'two-handed', 'Ranged Weapons': 'ranged', 'Unarmed Attacks': 'unarmed' };
const weapons = byClass('Weapon').map((w) => {
  const p = w.properties;
  return { name: w.label, cost: num0(p.cost_gp), weight: num0(p.weight_lb), prof: String(p.proficiency || '').split(' ')[0].toLowerCase(), cat: WCAT[p.category] || 'other', dmgS: p.damage_small, dmgM: p.damage_medium, crit: p.critical, range: p.range, type: p.damage_type, special: p.special };
});
const ACAT = { 'Light armor': 'light', 'Medium armor': 'medium', 'Heavy armor': 'heavy', Shields: 'shield', Extras: 'extra' };
const armor = byClass('Armor').map((a) => {
  const p = a.properties;
  const cat = ACAT[p.category] || (/shield|buckler/i.test(a.label) ? 'shield' : 'extra');
  const maxDex = Number.isFinite(Number(p.max_dex)) ? Number(p.max_dex) : null;
  return { name: a.label, cat, cost: num0(p.cost_gp), weight: num0(p.weight_lb), bonus: num0(p.bonus), maxDex, acp: Math.abs(num0(p.armor_check_penalty)), asf: num0(String(p.arcane_spell_failure || '0').replace('%', '')), speed30: Number(String(p.speed_30 || '').match(/\d+/)?.[0] || 30), speed20: Number(String(p.speed_20 || '').match(/\d+/)?.[0] || 20) };
}).filter((a) => a.cat !== 'extra' && a.bonus > 0);
const gear = byClass('Gear').filter((g) => g.properties.cost_gp !== undefined && g.properties.cost_gp !== null && g.properties.cost_gp <= 500 && !/per person|toll|passage|Hireling|Messenger|Coach|Spellcasting|Inn stay|Meals|Stabling|Feed|Firewood/.test(g.label))
  .map((g) => ({ name: g.label, cost: num0(g.properties.cost_gp), weight: num0(g.properties.weight_lb), group: g.properties.group || '' }));
const itemByName = (n) => weapons.find((x) => x.name === n) || armor.find((x) => x.name === n) || gear.find((x) => x.name === n);
// AOTM's starting kits: a first character's gear from the PRD's price lists, within the class's average wealth.
const BASIC = [['Backpack (empty)'], ['Bedroll'], ['Flint and steel'], ['Rations, trail (per day)', 4], ['Rope, hemp (50 ft.)'], ['Torch', 3], ['Waterskin']];
const KITS = {
  barbarian: [['Greataxe'], ['Hide'], ['Javelin', 4], ...BASIC],
  bard: [['Rapier'], ['Studded leather'], ['Crossbow, light'], ['Bolts, crossbow (10)'], ['Musical instrument, common'], ...BASIC],
  cleric: [['Mace, heavy'], ['Scale mail'], ['Shield, heavy wooden'], ['Crossbow, light'], ['Bolts, crossbow (10)'], ['Holy symbol, wooden'], ...BASIC],
  druid: [['Scimitar'], ['Leather'], ['Shield, light wooden'], ['Sling'], ['Bullets, sling (10)'], ['Spell component pouch'], ...BASIC],
  fighter: [['Longsword'], ['Scale mail'], ['Shield, heavy wooden'], ['Longbow'], ['Arrows (20)'], ...BASIC],
  monk: [['Quarterstaff'], ['Shuriken (5)'], ['Sling'], ['Bullets, sling (10)'], ...BASIC],
  paladin: [['Longsword'], ['Scale mail'], ['Shield, heavy steel'], ['Lance'], ['Holy symbol, wooden'], ...BASIC],
  ranger: [['Longbow'], ['Arrows (20)', 2], ['Longsword'], ['Studded leather'], ...BASIC],
  rogue: [['Sword, short'], ['Shortbow'], ['Arrows (20)'], ['Studded leather'], ["Thieves' tools"], ...BASIC],
  sorcerer: [['Quarterstaff'], ['Crossbow, light'], ['Bolts, crossbow (10)'], ['Spell component pouch'], ...BASIC],
  wizard: [['Quarterstaff'], ['Crossbow, light'], ['Bolts, crossbow (10)'], ["Spellbook, wizard's (blank)"], ['Spell component pouch'], ...BASIC],
};

// ------------------------------------------------------------------------------- classes

const BAB = { full: 'high', 'three-quarters': 'med', half: 'low' };
const SAVE = { good: 'high', poor: 'low' };
const CASTING = { Paladin: { tradition: 'divine', ability: 'Cha' }, Ranger: { tradition: 'divine', ability: 'Wis' } };
const SPONTANEOUS = new Set(['Bard', 'Sorcerer']);
/** The alignments a class allows, from its alignment line (prestige classes: their requirement). */
function alignmentOf(name, text, req) {
  const t = `${text || ''} ${req || ''}`.toLowerCase();
  if (/^lawful good\.?$/.test(String(text).toLowerCase().trim())) return ['lg'];
  if (/any nonlawful/.test(t)) return ALL_ALIGN.filter((a) => a[0] !== 'l');
  if (/any lawful/.test(t)) return ALL_ALIGN.filter((a) => a[0] === 'l');
  if (/any neutral/.test(t)) return ALL_ALIGN.filter((a) => a.includes('n') || a === 'tn');
  if (/any evil/.test(t)) return ALL_ALIGN.filter((a) => a[1] === 'e');
  return ALL_ALIGN;
}
/** The weapon and armour training of each class (AOTM's reading of its Weapon and Armor Proficiency line): what prerequisites and the sheet check. */
const PROF = {
  Barbarian: 'sm/lm/s', Bard: 's/l/s', Cleric: 's/lm/s', Druid: '/lm/s', Fighter: 'sm/lmh/st', Monk: '//', Paladin: 'sm/lmh/s', Ranger: 'sm/lm/s', Rogue: 's/l/',
  Sorcerer: 's//', Wizard: '//', 'Arcane Archer': 'sm/lm/s', Duelist: 'sm/l/', Assassin: '/l/', Shadowdancer: '/l/',
};
function profOf(name) {
  const [w, a, sh] = String(PROF[name] ?? '//').split('/');
  return { simple: w.includes('s'), martial: w.includes('m'), armor: [...a].map((k) => ({ l: 'light', m: 'medium', h: 'heavy' })[k]), shield: sh.includes('s'), tower: sh.includes('t') };
}
const featuresOf = (cls) => byClass('ClassFeature').filter((f) => (f.relations.featureOf || []).includes(cls.iri));
const optionsOf = (cls, kind) => byClass('ClassOption').filter((o) => (o.relations.optionOf || []).includes(cls.iri) && o.properties.option_kind === kind);
const groupOf = (clsKey, group) => byClass('ClassFeature').filter((f) => f.properties.feature_group === group && (f.relations.featureOf || []).some((i) => i.endsWith(`/class/${clsKey}`)))
  .map((f) => ({ key: f.label, name: f.label, text: oneLine(summary[f.iri], 220) }));
const splitList = (s) => clean(s).replace(/\.$/, '').split(/,\s*(?![^(\[]*[)\]])/).map((x) => x.trim()).filter(Boolean);
function domainOf(o) {
  const spells = {};
  for (const m of String(o.properties.domain_spells || '').matchAll(/(\d)(?:st|nd|rd|th)\W+([^,]+?)(?=,\s*\d(?:st|nd|rd|th)|\.?$)/g)) spells[m[1]] = clean(m[2]).replace(/\.$/, '');
  const powers = byClass('ClassFeature').filter((f) => f.properties.feature_group === `${o.label} (cleric domain)`).map((f) => ({ name: f.label, text: oneLine(summary[f.iri], 220) }));
  return { key: o.label.replace(/ Domain$/, ''), name: o.label, text: oneLine(summary[o.iri], 200), spells, powers, ...(/^(Chaos|Evil|Good|Law)$/.test(o.label.replace(/ Domain$/, '')) ? { alignment: o.label.replace(/ Domain$/, '').toLowerCase() } : {}) };
}
const COMBAT_STYLES = {
  Archery: { 2: ['Far Shot', 'Point-Blank Shot', 'Precise Shot', 'Rapid Shot'], 6: ['Improved Precise Shot', 'Manyshot'], 10: ['Pinpoint Targeting', 'Shot on the Run'] },
  'Two-Weapon': { 2: ['Double Slice', 'Improved Shield Bash', 'Quick Draw', 'Two-Weapon Fighting'], 6: ['Improved Two-Weapon Fighting', 'Two-Weapon Defense'], 10: ['Greater Two-Weapon Fighting', 'Two-Weapon Rend'] },
};
for (const s of Object.values(COMBAT_STYLES)) for (const l of Object.values(s)) l.forEach(needFeat);
const MONK_FEATS = { 1: ['Catch Off-Guard', 'Combat Reflexes', 'Deflect Arrows', 'Dodge', 'Improved Grapple', 'Scorpion Style', 'Throw Anything'], 6: ["Gorgon's Fist", 'Improved Bull Rush', 'Improved Disarm', 'Improved Feint', 'Improved Trip', 'Mobility'], 10: ['Improved Critical', "Medusa's Wrath", 'Snatch Arrows', 'Spring Attack'] };
for (const l of Object.values(MONK_FEATS)) l.forEach(needFeat);
/** The prestige classes' requirements as checks (AOTM's reading of the PRD's lines; what can't be checked is asked). */
const PRESTIGE = {
  'Arcane Archer': [{ k: 'bab', min: 6 }, { k: 'feat', feat: 'Point-Blank Shot' }, { k: 'feat', feat: 'Precise Shot' }, { k: 'feat', feat: 'Weapon Focus', detail: 'longbow or shortbow' }, { k: 'spellLevel', tradition: 'arcane', min: 1 }],
  'Arcane Trickster': [{ k: 'alignment', not: 'l' }, { k: 'ranks', skill: 'dev', min: 4 }, { k: 'ranks', skill: 'esc', min: 4 }, { k: 'ranks', skill: 'kar', min: 4 }, { k: 'spell', spell: 'Mage Hand' }, { k: 'spellLevel', tradition: 'arcane', min: 2 }, { k: 'sneak', dice: 2 }],
  Assassin: [{ k: 'alignment', has: 'e' }, { k: 'ranks', skill: 'dis', min: 2 }, { k: 'ranks', skill: 'ste', min: 5 }, { k: 'other', text: 'The character must kill someone for no other reason than to become an assassin' }],
  Chronicler: [{ k: 'ranks', skill: 'lin', min: 3 }, { k: 'ranks', skill: 'prf', min: 5, detail: 'oratory' }, { k: 'ranks', skill: 'pro', min: 5, detail: 'scribe' }, { k: 'other', text: 'Must have authored or scribed something (other than a magical scroll or other device) for which another person (not a PC) paid at least 50 gp' }],
  'Dragon Disciple': [{ k: 'ranks', skill: 'kar', min: 5 }, { k: 'language', language: 'Draconic' }, { k: 'spontaneous', tradition: 'arcane', min: 1 }, { k: 'other', text: 'Any nondragon; if the character has sorcerer levels, the draconic bloodline' }],
  Duelist: [{ k: 'bab', min: 6 }, { k: 'ranks', skill: 'acr', min: 2 }, { k: 'ranks', skill: 'prf', min: 2 }, { k: 'feat', feat: 'Dodge' }, { k: 'feat', feat: 'Mobility' }, { k: 'feat', feat: 'Weapon Finesse' }],
  'Eldritch Knight': [{ k: 'martial' }, { k: 'spellLevel', tradition: 'arcane', min: 3 }],
  Loremaster: [{ k: 'ranksAny', skills: ['kar', 'kdu', 'ken', 'kge', 'khi', 'klo', 'kna', 'kno', 'kpl', 'kre'], n: 2, min: 7, text: 'Knowledge (any two) 7 ranks in each' }, { k: 'other', text: 'Any three metamagic or item creation feats, plus Skill Focus (Knowledge [any individual Knowledge skill])' }, { k: 'other', text: 'Able to cast seven different divination spells, one of which must be 3rd level or higher' }],
  'Mystic Theurge': [{ k: 'ranks', skill: 'kar', min: 3 }, { k: 'ranks', skill: 'kre', min: 3 }, { k: 'spellLevel', tradition: 'arcane', min: 2 }, { k: 'spellLevel', tradition: 'divine', min: 2 }],
  Shadowdancer: [{ k: 'ranks', skill: 'ste', min: 5 }, { k: 'ranks', skill: 'prf', min: 2, detail: 'dance' }, { k: 'feat', feat: 'Combat Reflexes' }, { k: 'feat', feat: 'Dodge' }, { k: 'feat', feat: 'Mobility' }],
};
for (const r of Object.values(PRESTIGE)) for (const c of r) if (c.k === 'feat') needFeat(c.feat);
/** Which casting a prestige class's "+1 level of existing class" advances. */
const ADVANCE_KIND = { 'Arcane Archer': 'arcane', 'Arcane Trickster': 'any', 'Dragon Disciple': 'arcane', 'Eldritch Knight': 'arcane', Loremaster: 'any', 'Mystic Theurge': 'both' };

const spellCell = (v) => (v === null || v === undefined || v === '—' ? -1 : typeof v === 'string' ? Number(v.split('+')[0]) : Number(v));
const classes = byClass('Class').filter((c) => c.properties.category !== 'npc').map((c) => {
  const p = c.properties;
  const w = CLASS_WORDS[c.label];
  if (!w) throw new Error(`class words: ${c.label}`);
  const key = slug(c.label);
  const feats = featuresOf(c);
  const features = {};
  const rows = p.levels.map((l) => ({
    l: l.level,
    f: (l.features || []).map((f) => {
      const k = f.iri.split('/feature/')[1];
      if (!features[k]) features[k] = { name: feats.find((x) => x.iri === f.iri)?.label || f.name, text: oneLine(summary[f.iri], 260) };
      return [k, f.name];
    }),
  }));
  // check the table against the progressions (prestige classes: (L+1)/2 and (L+1)/3)
  const pres = p.category === 'prestige';
  const saveAt = (prog, lv) => (prog === 'good' ? (pres ? Math.floor((lv + 1) / 2) : 2 + Math.floor(lv / 2)) : (pres ? Math.floor((lv + 1) / 3) : Math.floor(lv / 3)));
  const babAt = (prog, lv) => (prog === 'full' ? lv : prog === 'three-quarters' ? Math.floor((lv * 3) / 4) : Math.floor(lv / 2));
  for (const l of p.levels) {
    for (const s of ['fort', 'ref', 'will']) if (Number(l[s]) !== saveAt(p[`${s}_progression`], l.level)) throw new Error(`${c.label} ${l.level}: ${s} ${l[s]} is not the ${p[`${s}_progression`]} progression`);
    if (Number(l.bab?.[0]) !== babAt(p.bab_progression, l.level)) throw new Error(`${c.label} ${l.level}: BAB ${l.bab} is not the ${p.bab_progression} progression`);
  }
  const sc = p.spellcasting || CASTING[c.label];
  let casting;
  if (sc && p.levels.some((l) => l.spells_per_day)) {
    const maxLv = Math.max(...p.levels.map((l) => Object.keys(l.spells_per_day || {}).map(Number).reduce((a, b) => Math.max(a, b), 0)));
    const perDay = p.levels.map((l) => Array.from({ length: maxLv + 1 }, (_, i) => spellCell(l.spells_per_day?.[String(i)])));
    const known = p.spells_known ? p.spells_known.map((k) => Array.from({ length: maxLv + 1 }, (_, i) => spellCell(k.known?.[String(i)]))) : undefined;
    casting = {
      tradition: sc.tradition, ability: ABIL[sc.ability], kind: SPONTANEOUS.has(c.label) ? 'spontaneous' : 'prepared', list: key, perDay, ...(known ? { known } : {}),
      // bards and sorcerers cast their cantrips at will; paladins and rangers cast from 4th level (caster level = class level − 3)
      ...(known && perDay.every((r) => r[0] === -1) ? { atWill0: true } : {}), ...(/^(Paladin|Ranger)$/.test(c.label) ? { clOffset: 3 } : {}),
      ...(c.label === 'Cleric' ? { domainSlot: true } : {}), ...(c.label === 'Wizard' ? { spellbook: true, schoolSlot: true } : {}),
    };
  }
  // class choices and bonus feats by level
  const choices = {};
  const groups = {};
  // a choice's options: its own list, or a group of the class (rage powers, talents) listed once
  const add = (lv, ch) => {
    if (ch.group && ch.options) { groups[ch.group] ??= ch.options; delete ch.options; }
    (choices[lv] ??= []).push(ch);
  };
  const levelsWith = (re) => rows.filter((r) => r.f.some(([, n]) => re.test(n))).map((r) => r.l);
  if (c.label === 'Cleric') add(1, { id: 'domains', kind: 'domain', count: 2, options: optionsOf(c, 'cleric domain').map(domainOf) });
  if (c.label === 'Druid') {
    const doms = byClass('ClassOption').filter((o) => /^(Air|Animal|Earth|Fire|Plant|Water|Weather) Domain$/.test(o.label)).map(domainOf);
    add(1, { id: 'natureBond', kind: 'natureBond', count: 1, options: [{ key: 'Animal companion', name: 'Animal companion', text: oneLine(summary[featuresOf(c).find((f) => /nature-bond/.test(f.iri))?.iri] || 'A loyal animal companion that advances with you.', 200) }, ...doms] });
  }
  if (c.label === 'Sorcerer') {
    add(1, {
      id: 'bloodline', kind: 'bloodline', count: 1, options: optionsOf(c, 'sorcerer bloodline').map((o) => ({
        key: o.label, name: o.label, text: oneLine(summary[o.iri], 200), skill: SKILL_KEY[clean(o.properties.class_skill).replace(/\.$/, '')] || '',
        feats: splitList(o.properties.bonus_feats), spells: splitList(o.properties.bonus_spells), arcana: oneLine(o.properties.bloodline_arcana, 240),
        powers: byClass('ClassFeature').filter((f) => f.properties.feature_group === `${o.label} (sorcerer bloodline)`).map((f) => ({ name: f.label, text: oneLine(summary[f.iri], 200), levels: f.properties.gained_at_levels || [] })),
      })),
    });
  }
  if (c.label === 'Wizard') {
    const schools = optionsOf(c, 'arcane school').map((o) => ({ key: o.label.replace(/ School$/, '').toLowerCase(), name: o.label, text: oneLine(summary[o.iri], 200),
      powers: byClass('ClassFeature').filter((f) => f.properties.feature_group === `${o.label} (arcane school)`).map((f) => ({ name: f.label, text: oneLine(summary[f.iri], 200) })) }));
    add(1, { id: 'school', kind: 'school', count: 1, options: schools });
    add(1, { id: 'opposition', kind: 'opposition', count: 2, options: schools.filter((s) => s.key !== 'universalist').map((s) => ({ key: s.key, name: s.name })) });
    add(1, { id: 'bond', kind: 'bond', count: 1, options: [{ key: 'Familiar', name: 'Familiar', text: 'A magical pet that grants you a bonus and can deliver touch spells.' }, { key: 'Bonded object', name: 'Bonded object', text: 'An amulet, ring, staff, wand or weapon: once a day, cast any spell of your spellbook with it.' }] });
  }
  if (c.label === 'Ranger') {
    for (const lv of levelsWith(/favored enemy/i)) add(lv, { id: `favoredEnemy${lv}`, kind: 'favoredEnemy', count: 1 });
    add(2, { id: 'style', kind: 'style', count: 1, options: Object.keys(COMBAT_STYLES).map((s) => ({ key: s, name: s, text: oneLine(summary[optionsOf(c, 'ranger combat style').find((o) => o.label === s)?.iri], 220) })) });
  }
  if (c.label === 'Barbarian') for (const lv of levelsWith(/^rage power/i)) add(lv, { id: `ragePower${lv}`, kind: 'talent', count: 1, group: 'ragePowers', options: groupOf('barbarian', 'Rage Powers') });
  if (c.label === 'Rogue') for (const lv of levelsWith(/^rogue talent/i)) add(lv, { id: `talent${lv}`, kind: 'talent', count: 1, group: lv >= 10 ? 'talentsAdvanced' : 'talents', options: [...groupOf('rogue', 'Rogue Talents'), ...(lv >= 10 ? groupOf('rogue', 'Advanced Talents') : [])] });
  if (c.label === 'Shadowdancer') for (const lv of levelsWith(/^rogue talent/i)) add(lv, { id: `talent${lv}`, kind: 'talent', count: 1, group: 'talents', options: groupOf('rogue', 'Rogue Talents') });
  // bonus feats: which feats the class's own ones may be
  let bonusFeats;
  if (c.label === 'Fighter') bonusFeats = { levels: levelsWith(/^bonus feat/i), types: ['Combat'] };
  if (c.label === 'Eldritch Knight') bonusFeats = { levels: levelsWith(/^bonus combat feat/i), types: ['Combat'] };
  if (c.label === 'Wizard') bonusFeats = { levels: levelsWith(/^bonus feat/i), types: ['Metamagic', 'Item Creation'], also: ['Spell Mastery'].map(needFeat) };
  if (c.label === 'Monk') bonusFeats = { levels: levelsWith(/^bonus feat/i), lists: MONK_FEATS, free: true };
  if (c.label === 'Ranger') bonusFeats = { levels: levelsWith(/^combat style feat/i), styles: COMBAT_STYLES, free: true };
  if (c.label === 'Sorcerer') bonusFeats = { levels: levelsWith(/^bloodline feat/i), bloodline: true };
  const wealth = p.starting_wealth_dice ? { dice: p.starting_wealth_dice.dice, times: p.starting_wealth_dice.multiplier, avg: p.average_starting_wealth_gp } : p.starting_wealth ? { dice: p.starting_wealth.split(' ')[0], times: 10, avg: p.average_starting_wealth_gp } : undefined;
  let advance;
  if (pres && ADVANCE_KIND[c.label]) {
    const t = table(`Table: ${c.label}`);
    const head = t.find((r) => r[0] === 'Level');
    const col = head ? head.indexOf('Spells per Day') : -1;
    if (col > 0) {
      const lv = [...new Set(t.filter((r) => /^\d+(st|nd|rd|th)$/.test(r[0]) && /^\+1 level/.test(r[col] || '')).map((r) => parseInt(r[0], 10)))];
      if (lv.length) advance = { levels: lv, kind: ADVANCE_KIND[c.label] };
    }
    if (!advance) throw new Error(`${c.label}: no "+1 level of existing class" in its table`);
  }
  const kit = KITS[key] ? KITS[key].map(([n, q]) => { const it = itemByName(n); if (!it) throw new Error(`kit ${key}: no item "${n}"`); return [n, q || 1]; }) : undefined;
  return {
    key, name: L(c.label, w[0]), text: L(w[1], w[2]), cat: p.category, hd: Number(String(p.hit_die).slice(1)), bab: BAB[p.bab_progression],
    saves: { fort: SAVE[p.fort_progression], ref: SAVE[p.ref_progression], will: SAVE[p.will_progression] }, ranks: p.skill_ranks_per_level,
    skills: (p.class_skills || []).map((s) => SKILL_KEY[s]).filter(Boolean),
    align: { text: oneLine(p.alignment || p.requirements?.Alignment || 'Any.', 200), ok: alignmentOf(c.label, p.alignment, p.requirements?.Alignment) },
    prof: { text: oneLine(p.proficiencies, 320), ...profOf(c.label) }, max: p.max_level || rows.length,
    ...(wealth ? { wealth } : {}), rows, features, ...(casting ? { casting } : {}), ...(Object.keys(choices).length ? { choices } : {}), ...(Object.keys(groups).length ? { groups } : {}), ...(bonusFeats ? { bonusFeats } : {}),
    ...(pres ? { req: PRESTIGE[c.label] || [], reqText: Object.entries(p.requirements || {}).map(([k, v]) => `${k}: ${clean(v)}`) } : {}), ...(advance ? { advance } : {}), ...(kit ? { kit } : {}),
  };
}).sort((a, b) => (a.cat === b.cat ? a.name.en.localeCompare(b.name.en) : a.cat === 'core' ? -1 : 1));
// the kits must fit the class's average wealth
for (const c of classes) if (c.kit) {
  const cost = c.kit.reduce((a, [n, q]) => a + itemByName(n).cost * q, 0);
  if (cost > c.wealth.avg) throw new Error(`kit ${c.key}: ${cost} gp is more than the average ${c.wealth.avg} gp`);
}

// ------------------------------------------------------------------------------- write

const files = { 'core.json': core, 'classes.json': classes, 'feats.json': feats, 'spells.json': spells, 'equipment.json': { weapons, armor, gear } };
let stale = 0;
if (!existsSync(out)) mkdirSync(out, { recursive: true });
for (const [f, data] of Object.entries(files)) {
  const text = JSON.stringify(data) + '\n';
  const path = join(out, f);
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== text) { console.error(`${f} is out of date: run node scripts/gen-pf1e-creation.mjs`); stale++; }
  } else writeFileSync(path, text);
}
if (stale) process.exit(1);
console.log(`${check ? 'checked' : 'wrote'} ${races.length} races, ${skills.length} skills, ${classes.length} classes (${classes.filter((c) => c.cat === 'prestige').length} prestige), `
  + `${feats.length} feats, ${spells.length} spells, ${weapons.length} weapons, ${armor.length} armour and shields, ${gear.length} gear, ${languages.length} languages`);
