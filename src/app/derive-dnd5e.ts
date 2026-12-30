/**
 * The numbers of a 5e character (the 2024 rules, SRD 5.2; the 2014 edition's sheet shares them),
 * worked out from what a Foundry-shaped dnd5e actor stores: ability scores, proficiencies, class
 * levels, equipped armour, weapons and spells. See derive.ts: a stored value always wins.
 *
 * Mechanics only, from the System Reference Document 5.2 (CC BY 4.0): ability modifiers, the
 * proficiency bonus by level, saving throws, the 18 skills and passive Perception, initiative,
 * Armor Class (armour, shields, Unarmored Defense, the Defense fighting style), hit points, spell
 * save DC and attack, spell slots by level (full, half and pact casters), weapon attacks.
 * Pure logic: no Angular.
 */
import type { Deriver } from './derive';

const num = (v: any, d = 0): number => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'boolean' ? Number(v) : Number(v);
  return Number.isFinite(n) ? n : d;
};
const has = (v: any) => v !== undefined && v !== null && v !== '';
const itemsOf = (sheet: any, type: string): any[] => (Array.isArray(sheet?.items) ? sheet.items.filter((i: any) => i?.type === type) : []);
const slug = (s: any) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const signed = (n: number) => `${n >= 0 ? '+' : '-'}${Math.abs(n)}`;

export const DND5E_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** The 18 skills: Foundry's id, its ability, the name (English, Italian). */
export const DND5E_SKILLS: [string, string, string, string][] = [
  ['acr', 'dex', 'Acrobatics', 'Acrobazia'], ['ani', 'wis', 'Animal Handling', 'Addestrare Animali'], ['arc', 'int', 'Arcana', 'Arcano'],
  ['ath', 'str', 'Athletics', 'Atletica'], ['dec', 'cha', 'Deception', 'Inganno'], ['his', 'int', 'History', 'Storia'],
  ['ins', 'wis', 'Insight', 'Intuizione'], ['itm', 'cha', 'Intimidation', 'Intimidire'], ['inv', 'int', 'Investigation', 'Indagare'],
  ['med', 'wis', 'Medicine', 'Medicina'], ['nat', 'int', 'Nature', 'Natura'], ['prc', 'wis', 'Perception', 'Percezione'],
  ['prf', 'cha', 'Performance', 'Intrattenere'], ['per', 'cha', 'Persuasion', 'Persuasione'], ['rel', 'int', 'Religion', 'Religione'],
  ['slt', 'dex', 'Sleight of Hand', 'Rapidità di Mano'], ['ste', 'dex', 'Stealth', 'Furtività'], ['sur', 'wis', 'Survival', 'Sopravvivenza'],
];

/** Spell slots per spell level of a full caster, by caster level (1–20): SRD 5.2's class tables. */
export const FULL_CASTER_SLOTS: number[][] = [
  [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
/** Pact Magic (the Warlock): [slots, slot level] by Warlock level. */
export const PACT_SLOTS: [number, number][] = [
  [1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5],
  [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5],
];

/** The proficiency bonus at a character level: +2 at 1–4, +3 at 5–8 … +6 at 17–20. */
export const proficiencyBonus = (level: number) => Math.ceil(Math.max(1, Math.min(20, level)) / 4) + 1;

/** The 2024 caster level for slots: full casters' levels, plus half casters' levels halved (rounded up). */
export function casterLevel(classes: { progression?: string; levels: number }[]): number {
  let full = 0;
  let half = 0;
  for (const c of classes) {
    if (c.progression === 'full') full += c.levels;
    else if (c.progression === 'half') half += c.levels;
  }
  return full + Math.ceil(half / 2);
}

/** Spell slots by spell level ({1: 2, 2: 0 …}) for a caster level. */
export function slotsAt(level: number): number[] {
  return level >= 1 ? FULL_CASTER_SLOTS[Math.min(20, level) - 1] : [];
}

const dieSides = (d: any): number => {
  const m = /d\s*(\d+)/i.exec(String(d ?? ''));
  return m ? Number(m[1]) : num(d);
};

/** A weapon's properties as Foundry keeps them (`fin`, `lgt`…), from its ids or SRD names. */
function weaponProps(w: any): Set<string> {
  const p = w?.system?.properties;
  const list: string[] = Array.isArray(p) ? p : p && typeof p === 'object' ? Object.keys(p).filter((k) => p[k]) : [];
  const out = new Set<string>();
  const names: Record<string, string> = { finesse: 'fin', light: 'lgt', thrown: 'thr', versatile: 'ver', heavy: 'hvy', 'two-handed': 'two', ammunition: 'amm', reach: 'rch', loading: 'lod' };
  for (const x of list) {
    const k = String(x).toLowerCase().split(/[\s(]/)[0];
    out.add(names[k] || k);
  }
  return out;
}

/** Damage types in Italian (the sheet's words; the item keeps Foundry's English id). */
const DAMAGE_IT: Record<string, string> = {
  acid: 'acido', bludgeoning: 'contundente', cold: 'freddo', fire: 'fuoco', force: 'forza', lightning: 'fulmine', necrotic: 'necrotico',
  piercing: 'perforante', poison: 'veleno', psychic: 'psichico', radiant: 'radioso', slashing: 'tagliente', thunder: 'tuono',
};

const KIND_EN: Record<string, [string, string]> = {
  class: ['Class feature', 'Privilegio di classe'], race: ['Species trait', 'Tratto della specie'], species: ['Species trait', 'Tratto della specie'],
  background: ['Background', 'Background'], feat: ['Feat', 'Talento'], monster: ['Feature', 'Capacità'],
};

/** Plain words of an item's description (Foundry keeps HTML at `description.value`; a compendium row a string). */
function plainText(d: any): string {
  const s = typeof d === 'string' ? d : typeof d?.value === 'string' ? d.value : '';
  return s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
}

/** Foundry dnd5e (and the AOTM sheet): see the module's comment. */
export const dnd5e: Deriver = (sheet, get) => {
  const out: Record<string, any> = {};
  const sys = sheet?.system || {};
  const read = (p: string, fallback: any) => { const v = get(p); return has(v) ? v : fallback; };
  // ---- level and proficiency
  const classes = itemsOf(sheet, 'class');
  const level = classes.length ? classes.reduce((a, c) => a + Math.max(0, num(c.system?.levels, 1)), 0) : num(read('system.details.level', 0));
  const prof = proficiencyBonus(level || 1);
  if (classes.length || has(sys.details?.level)) {
    out['system.details.level'] = level || 1;
    out['system.attributes.prof'] = prof;
  }
  // ---- abilities, saves
  const mods: Record<string, number> = {};
  for (const k of DND5E_ABILITIES) {
    const v = read(`system.abilities.${k}.value`, undefined);
    if (!has(v)) continue;
    const m = Math.floor((num(v, 10) - 10) / 2);
    mods[k] = m;
    out[`system.abilities.${k}.mod`] = m;
    const p = num(read(`system.abilities.${k}.proficient`, 0)) > 0;
    out[`system.abilities.${k}.save`] = m + (p ? prof : 0) + num(sys.abilities?.[k]?.bonuses?.save);
  }
  const known = Object.keys(mods).length > 0;
  const mod = (k: string) => mods[k] ?? 0;
  const featNames = new Set(itemsOf(sheet, 'feat').map((f) => slug(f.name)));
  // ---- skills and passive Perception
  if (known) {
    for (const [sk, ab] of DND5E_SKILLS) {
      const s = sys.skills?.[sk] || {};
      const ability = s.ability && DND5E_ABILITIES.includes(s.ability) ? s.ability : ab;
      // Foundry keeps 0, 0.5, 1 or 2; the AOTM sheet a "proficient" switch (value) and an "expertise" one
      let mult = num(read(`system.skills.${sk}.value`, 0));
      if (s.expertise === true || s.expertise === 1) mult = Math.max(1, mult) * 2;
      else if ((s.expertise === false || s.expertise === 0) && mult > 1) mult = 1;
      mult = Math.max(0, Math.min(2, mult));
      const total = mod(ability) + Math.floor(mult * prof) + num(s.bonuses?.check);
      out[`system.skills.${sk}.total`] = total;
      out[`system.skills.${sk}.mod`] = mod(ability);
      out[`system.skills.${sk}.proficient`] = mult;
      out[`system.skills.${sk}.expertise`] = mult >= 2;
      out[`system.skills.${sk}.passive`] = 10 + total + num(s.bonuses?.passive);
    }
    // ---- initiative (Alert adds the proficiency bonus)
    out['system.attributes.init.total'] = mod('dex') + num(sys.attributes?.init?.bonus) + (featNames.has('alert') ? prof : 0);
    out['system.aotm.why.init'] = `Dexterity ${signed(mod('dex'))}${featNames.has('alert') ? `, Alert ${signed(prof)}` : ''}`;
    out['system.aotm.why.initIt'] = `Destrezza ${signed(mod('dex'))}${featNames.has('alert') ? `, Allerta ${signed(prof)}` : ''}`;
  }
  // ---- Armor Class
  const equipment = itemsOf(sheet, 'equipment');
  const worn = (i: any) => i?.system?.equipped === true || i?.system?.equipped === 1 || i?.system?.equipped === 'true';
  const armorType = (i: any) => String(i?.system?.type?.value ?? i?.system?.armor?.type ?? '').toLowerCase();
  const armor = equipment.find((i) => worn(i) && ['light', 'medium', 'heavy'].includes(armorType(i)));
  const shield = equipment.find((i) => worn(i) && armorType(i) === 'shield');
  const calc = sys.attributes?.ac?.calc;
  if (known || armor) {
    let ac: number;
    // the words of the sum, English and Italian ("Chain Mail 16, Defense +1")
    const why: [string, string][] = [];
    if (calc === 'flat' && has(sys.attributes?.ac?.flat)) { ac = num(sys.attributes.ac.flat); why.push([`${ac}`, `${ac}`]); }
    else if (armor) {
      const t = armorType(armor);
      const cap = t === 'heavy' ? 0 : t === 'medium' ? (has(armor.system?.armor?.dex) ? num(armor.system.armor.dex) : 2) : has(armor.system?.armor?.dex) ? num(armor.system.armor.dex) : Infinity;
      const base = num(armor.system?.armor?.value, 10) + num(armor.system?.armor?.magicalBonus);
      const dx = Math.min(mod('dex'), cap);
      ac = base + dx;
      why.push([`${armor.name} ${base}`, `${armor.name} ${base}`]);
      if (t !== 'heavy') why.push([`Dexterity ${signed(dx)}`, `Destrezza ${signed(dx)}`]);
      if (featNames.has('defense')) { ac += 1; why.push(['Defense +1', 'Difesa +1']); }
    } else if (calc === 'unarmoredBarb' || (calc !== 'unarmoredMonk' && classes.some((c) => slug(c.name) === 'barbarian'))) {
      ac = 10 + mod('dex') + mod('con');
      why.push(['Unarmored Defense 10', 'Difesa senza armatura 10'], [`Dexterity ${signed(mod('dex'))}`, `Destrezza ${signed(mod('dex'))}`], [`Constitution ${signed(mod('con'))}`, `Costituzione ${signed(mod('con'))}`]);
    } else if (calc === 'unarmoredMonk' || (classes.some((c) => slug(c.name) === 'monk') && !shield)) {
      ac = 10 + mod('dex') + mod('wis');
      why.push(['Unarmored Defense 10', 'Difesa senza armatura 10'], [`Dexterity ${signed(mod('dex'))}`, `Destrezza ${signed(mod('dex'))}`], [`Wisdom ${signed(mod('wis'))}`, `Saggezza ${signed(mod('wis'))}`]);
    } else { ac = 10 + mod('dex'); why.push(['base 10', 'base 10'], [`Dexterity ${signed(mod('dex'))}`, `Destrezza ${signed(mod('dex'))}`]); }
    if (shield) { const sb = num(shield.system?.armor?.value, 2) + num(shield.system?.armor?.magicalBonus); ac += sb; why.push([`${shield.name} ${signed(sb)}`, `${shield.name} ${signed(sb)}`]); }
    out['system.aotm.why.ac'] = why.map((w) => w[0]).join(', ');
    out['system.aotm.why.acIt'] = why.map((w) => w[1]).join(', ');
    out['system.attributes.ac.value'] = ac + num(sys.attributes?.ac?.bonus);
  }
  // ---- hit points and hit dice: the die's maximum at level 1, its average (rounded up) after
  const species = itemsOf(sheet, 'race')[0];
  // the species' name: its item, or the words a synced sheet keeps (D&D Beyond's `details.race`)
  if (species?.name || has(sys.details?.race)) out['system.aotm.speciesName'] = species?.name || String(sys.details.race);
  const tough = slug(species?.name) === 'dwarf' ? 1 : 0;
  if (classes.length && known) {
    let hp = 0;
    let first = true;
    for (const c of classes) {
      const d = dieSides(c.system?.hd?.denomination ?? c.system?.hitDice);
      if (!d) continue;
      const lv = Math.max(0, num(c.system?.levels, 1));
      for (let i = 0; i < lv; i++) {
        hp += Math.max(1, (first ? d : d / 2 + 1) + mod('con') + tough);
        first = false;
      }
    }
    if (hp > 0) out['system.attributes.hp.max'] = hp + num(sys.attributes?.hp?.bonuses?.overall);
    const c0 = classes[0];
    const d0 = dieSides(c0?.system?.hd?.denomination ?? c0?.system?.hitDice);
    if (level <= 1) {
      out['system.aotm.why.hp'] = `d${d0} at its highest ${d0}, Constitution ${signed(mod('con'))}${tough ? ', Dwarven Toughness +1' : ''}`;
      out['system.aotm.why.hpIt'] = `d${d0} al massimo ${d0}, Costituzione ${signed(mod('con'))}${tough ? ', Robustezza nanica +1' : ''}`;
    }
  }
  if (classes.length) {
    const c = classes[0];
    const d = c.system?.hd?.denomination ?? c.system?.hitDice;
    out['system.attributes.hd.max'] = level;
    out['system.attributes.hd.denomination'] = d ? `d${dieSides(d)}` : '';
    // a class without its die (one synced from D&D Beyond carries only its levels): no text rather than "1d0"
    const known = classes.filter((x) => dieSides(x.system?.hd?.denomination ?? x.system?.hitDice) > 0);
    out['system.attributes.hd.text'] = known.map((x) => `${Math.max(0, num(x.system?.levels, 1))}d${dieSides(x.system?.hd?.denomination ?? x.system?.hitDice)}`).join(' + ');
  }
  // ---- spellcasting: the class's ability (else the one picked for an origin feat or species' spells)
  const progression = (c: any) => String(c?.system?.spellcasting?.progression ?? 'none');
  const caster = classes.find((c) => ['full', 'half', 'pact', 'third', 'artificer'].includes(progression(c)));
  const spellAbility = [sys.attributes?.spellcasting, caster?.system?.spellcasting?.ability, sys.aotm?.originSpellAbility].find((a) => DND5E_ABILITIES.includes(a));
  if (spellAbility && known) {
    const m = mod(spellAbility);
    out['system.attributes.spell.ability'] = spellAbility;
    out['system.attributes.spell.mod'] = m;
    out['system.attributes.spell.attack'] = prof + m;
    out['system.attributes.spell.dc'] = 8 + prof + m;
    out['system.attributes.spelldc'] = 8 + prof + m;
  }
  // ---- spell slots
  const cl = casterLevel(classes.map((c) => ({ progression: progression(c), levels: Math.max(0, num(c.system?.levels, 1)) })));
  const slots = slotsAt(cl);
  const slotRows: any[] = [];
  for (let i = 1; i <= 9; i++) {
    const max = slots[i - 1] ?? 0;
    if (!slots.length && !has(sys.spells?.[`spell${i}`]?.max)) continue;
    out[`system.spells.spell${i}.max`] = max;
    const stored = sys.spells?.[`spell${i}`];
    if (max > 0 || num(stored?.override) > 0) slotRows.push({ level: i, key: `spell${i}`, max: num(stored?.override, max) });
  }
  const warlock = classes.filter((c) => progression(c) === 'pact').reduce((a, c) => a + Math.max(0, num(c.system?.levels, 1)), 0);
  if (warlock > 0) {
    const [n, lv] = PACT_SLOTS[Math.min(20, warlock) - 1];
    out['system.spells.pact.max'] = n;
    out['system.spells.pact.level'] = lv;
    slotRows.push({ level: lv, key: 'pact', max: n, pact: true });
  }
  out['system.aotm.slots'] = slotRows;
  // ---- attacks: each weapon, and an Unarmed Strike
  if (known) {
    const monk = classes.some((c) => slug(c.name) === 'monk');
    const archery = featNames.has('archery');
    const attacks: any[] = [];
    itemsOf(sheet, 'weapon').forEach((w, n) => {
      const p = weaponProps(w);
      const t = String(w.system?.type?.value ?? '');
      const ranged = /R$/.test(t) || p.has('amm') || w.system?.actionType === 'rwak';
      const simpleMelee = t === 'simpleM' || (!t && !ranged);
      const monkWeapon = monk && (simpleMelee || (t === 'martialM' && p.has('lgt')));
      const ability = has(w.system?.ability) && DND5E_ABILITIES.includes(w.system.ability) ? w.system.ability
        : ranged ? 'dex' : p.has('fin') || monkWeapon ? (mod('dex') > mod('str') ? 'dex' : 'str') : 'str';
      const proficient = w.system?.proficient === undefined || w.system?.proficient === null ? true : num(w.system.proficient) > 0;
      const bonus = num(w.system?.magicalBonus) + num(w.system?.attack?.bonus);
      const hit = mod(ability) + (proficient ? prof : 0) + bonus + (archery && ranged ? 2 : 0);
      const base = w.system?.damage?.base || {};
      const parts = Array.isArray(w.system?.damage?.parts) ? w.system.damage.parts : [];
      let dice = has(base.number) && has(base.denomination) ? `${num(base.number)}d${num(base.denomination)}` : String(parts[0]?.[0] ?? '').replace(/\s*\+\s*@mod/, '');
      const type = (Array.isArray(base.types) ? base.types[0] : base.types) ?? parts[0]?.[1] ?? '';
      if (!/^\d+d\d+$/.test(dice)) dice = '';
      const dm = mod(ability) + num(w.system?.magicalBonus);
      const ver = w.system?.damage?.versatile;
      const range = has(w.system?.range?.value) ? `${w.system.range.value}${has(w.system.range.long) ? `/${w.system.range.long}` : ''} ft` : '';
      const verText = p.has('ver') && ver?.denomination ? `${num(ver.number, 1)}d${num(ver.denomination)}` : '';
      const notes = [verText ? `Versatile ${verText}` : '', w.system?.mastery ? `Mastery: ${w.system.mastery}` : '', range].filter(Boolean).join(' · ');
      const notesIt = [verText ? `Versatile ${verText}` : '', w.system?.mastery ? `Padronanza: ${w.system.mastery}` : '', range].filter(Boolean).join(' · ');
      const dmgSum = dice ? `${dice}${dm ? ` ${dm > 0 ? '+' : '−'} ${Math.abs(dm)}` : ''}` : '';
      attacks.push({ name: w.name, nameIt: w.name, hit, hitText: signed(hit), damage: dice ? `${dice}${dm ? signed(dm) : ''}` : '', damageText: dice ? `${dmgSum} ${type}`.trim() : '',
        damageTextIt: dice ? `${dmgSum} ${DAMAGE_IT[String(type).toLowerCase()] ?? type}`.trim() : '', notes, notesIt, path: `items.weapon.${n}`, ability });
    });
    const unarmedAb = monk && mod('dex') > mod('str') ? 'dex' : 'str';
    const uHit = mod(unarmedAb) + prof;
    const uDmg = monk ? `1d6${mod(unarmedAb) ? signed(mod(unarmedAb)) : ''}` : '';
    const flat = Math.max(1, 1 + mod('str'));
    const uSum = monk ? `1d6 ${mod(unarmedAb) ? `${mod(unarmedAb) > 0 ? '+' : '−'} ${Math.abs(mod(unarmedAb))} ` : ''}` : `${flat} `;
    attacks.push({ name: 'Unarmed Strike', nameIt: 'Colpo senz’armi', unarmed: true, hit: uHit, hitText: signed(uHit), damage: uDmg, damageText: `${uSum}bludgeoning`, damageTextIt: `${uSum}contundente`, notes: '', notesIt: '', path: '', ability: unarmedAb });
    out['system.aotm.attacks'] = attacks;
  }
  // ---- lists the sheet shows: spells by level, features, inventory, proficient saves and skills
  const spells = itemsOf(sheet, 'spell').map((s, n) => ({ s, n })).sort((a, b) => num(a.s.system?.level) - num(b.s.system?.level) || String(a.s.name).localeCompare(String(b.s.name)));
  out['system.aotm.spellList'] = spells.map(({ s, n }) => {
    const lv = num(s.system?.level);
    const mode = s.system?.preparation?.mode ?? s.system?.method;
    return {
      name: s.name, level: lv, levelEn: lv === 0 ? 'Cantrip' : `Level ${lv}`, levelIt: lv === 0 ? 'Trucchetto' : `Livello ${lv}`,
      always: lv === 0 || mode === 'always' || mode === 'innate' || mode === 'atwill', facts: plainText(s.system?.description), source: s.system?.aotm?.source || s.system?.sourceClass || '', path: `items.spell.${n}`,
    };
  });
  out['system.aotm.featureList'] = itemsOf(sheet, 'feat').map((f, n) => {
    const kind = String(f.system?.type?.value ?? '');
    const [en, it] = KIND_EN[kind] || ['Feature', 'Capacità'];
    const req = f.system?.requirements ? ` · ${f.system.requirements}` : '';
    return { name: f.name, kindEn: en + req, kindIt: it + req, text: plainText(f.system?.description), path: `items.feat.${n}` };
  });
  const invTypes = ['weapon', 'equipment', 'consumable', 'tool', 'loot', 'container', 'backpack'];
  const counts: Record<string, number> = {};
  const inventory: any[] = [];
  for (const i of Array.isArray(sheet?.items) ? sheet.items : []) {
    if (!invTypes.includes(i?.type)) continue;
    const n = counts[i.type] ?? 0;
    counts[i.type] = n + 1;
    const wearable = i.type === 'equipment' && ['light', 'medium', 'heavy', 'shield'].includes(armorType(i));
    inventory.push({ name: i.name, qty: num(i.system?.quantity, 1), path: `items.${i.type}.${n}`, wearable, kind: i.type });
  }
  out['system.aotm.inventory'] = inventory;
  if (known) {
    out['system.aotm.saveList'] = DND5E_ABILITIES.filter((k) => num(read(`system.abilities.${k}.proficient`, 0)) > 0).map((k) => ({ key: k, total: out[`system.abilities.${k}.save`] }));
    out['system.aotm.skillList'] = DND5E_SKILLS.filter(([k]) => out[`system.skills.${k}.proficient`] > 0).map(([k]) => ({ key: k, total: out[`system.skills.${k}.total`], expert: out[`system.skills.${k}.proficient`] >= 2 }));
  }
  const words = (v: any) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x).join(', ') : typeof v === 'string' ? v : '');
  if (sys.aotm?.tools !== undefined) out['system.aotm.toolsText'] = words(sys.aotm.tools);
  if (sys.aotm?.weaponMastery !== undefined) out['system.aotm.masteryText'] = words(sys.aotm.weaponMastery);
  const langs = sys.traits?.languages?.value;
  if (Array.isArray(langs) || has(sys.traits?.languages?.custom)) {
    out['system.aotm.languagesText'] = [...(Array.isArray(langs) ? langs : []), ...(has(sys.traits?.languages?.custom) ? [sys.traits.languages.custom] : [])].join(', ');
  }
  // ---- Exhaustion (2024): every D20 Test is reduced by 2 per level; Speed by 5 feet per level
  const exh = Math.max(0, Math.min(6, num(sys.attributes?.exhaustion)));
  out['system.aotm.roll.d20'] = -2 * exh;
  if (has(sys.attributes?.movement?.walk)) out['system.aotm.speedNow'] = Math.max(0, num(sys.attributes.movement.walk) - 5 * exh);
  return out;
};
