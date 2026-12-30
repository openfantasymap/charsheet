/**
 * The numbers of a 5e character (the 2024 rules, SRD 5.2; the 2014 rules, SRD 5.1, where they differ:
 * the character's edition field `system.aotm.edition` says which — exhaustion, half casters' slots,
 * Draconic Resilience),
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

/** The edition a character plays: `system.aotm.edition` "dnd-5e-2014" (or Foundry's `source.rules` "2014" on all its classes) is the 2014 rules. */
export function dnd5eEdition(sheet: any): '2014' | '2024' {
  const e = String(sheet?.system?.aotm?.edition ?? '');
  if (e === 'dnd-5e-2014' || e === '2014') return '2014';
  if (e) return '2024';
  const classes = itemsOf(sheet, 'class');
  return classes.length && classes.every((c) => String(c.system?.source?.rules ?? '') === '2014') ? '2014' : '2024';
}

/**
 * The caster level for slots: full casters' levels, plus half casters' levels halved — rounded up
 * in the 2024 rules; in 2014 rounded down, and a lone half caster follows its own table (no slots
 * at level 1, then half its level rounded up).
 */
export function casterLevel(classes: { progression?: string; levels: number }[], edition: '2014' | '2024' = '2024'): number {
  let full = 0;
  let half = 0;
  let casters = 0;
  for (const c of classes) {
    if (c.progression === 'full') { full += c.levels; casters++; }
    else if (c.progression === 'half') { half += c.levels; casters++; }
  }
  if (edition === '2014') {
    if (casters === 1 && half) return half >= 2 ? Math.ceil(half / 2) : 0;
    return full + Math.floor(half / 2);
  }
  return full + Math.ceil(half / 2);
}

/** The 2014 rules' exhaustion (SRD 5.1): each level's effect, the ones below it included. */
export const EXHAUSTION_2014: [string, string][] = [
  ['Disadvantage on ability checks', 'Svantaggio alle prove di caratteristica'],
  ['Speed halved', 'Velocità dimezzata'],
  ['Disadvantage on attack rolls and saving throws', 'Svantaggio ai tiri per colpire e ai tiri salvezza'],
  ['Hit point maximum halved', 'Punti ferita massimi dimezzati'],
  ['Speed reduced to 0', 'Velocità ridotta a 0'],
  ['Death', 'Morte'],
];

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
      // heavy armour ignores Dexterity, a negative modifier too
      const dx = t === 'heavy' ? 0 : Math.min(mod('dex'), cap);
      ac = base + dx;
      why.push([`${armor.name} ${base}`, `${armor.name} ${base}`]);
      if (t !== 'heavy') why.push([`Dexterity ${signed(dx)}`, `Destrezza ${signed(dx)}`]);
      if (featNames.has('defense')) { ac += 1; why.push(['Defense +1', 'Difesa +1']); }
    } else if (calc === 'draconic' || (!calc || calc === 'default') && featNames.has('draconic-resilience') && !classes.some((c) => ['barbarian', 'monk'].includes(slug(c.name)))) {
      // Draconic Resilience without armour: 2024 10 + Dexterity + Charisma, 2014 13 + Dexterity
      if (dnd5eEdition(sheet) === '2014') { ac = 13 + mod('dex'); why.push(['Draconic Resilience 13', 'Resilienza draconica 13'], [`Dexterity ${signed(mod('dex'))}`, `Destrezza ${signed(mod('dex'))}`]); }
      else { ac = 10 + mod('dex') + mod('cha'); why.push(['Draconic Resilience 10', 'Resilienza draconica 10'], [`Dexterity ${signed(mod('dex'))}`, `Destrezza ${signed(mod('dex'))}`], [`Charisma ${signed(mod('cha'))}`, `Carisma ${signed(mod('cha'))}`]); }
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
  // ---- hit points and hit dice: the die's maximum at level 1, its average (rounded up) after — or
  // what a level-up recorded (Foundry's HitPoints advancement on the class: "max", "avg" or the face rolled)
  const species = itemsOf(sheet, 'race')[0];
  // the species' name: its item, or the words a synced sheet keeps (D&D Beyond's `details.race`)
  if (species?.name || has(sys.details?.race)) out['system.aotm.speciesName'] = species?.name || String(sys.details.race);
  const edition = dnd5eEdition(sheet);
  // Dwarven Toughness: the trait (2024 dwarves, 2014 hill dwarves), or a 2024 dwarf made before the trait was an item
  const tough = featNames.has('dwarven-toughness') || slug(species?.name) === 'dwarf' ? 1 : 0;
  // Draconic Resilience (a draconic sorcerer): +1 hit point per sorcerer level (2024: 3 at level 3, then 1 a level)
  const sorcerer = classes.filter((c) => slug(c.name) === 'sorcerer').reduce((a, c) => a + Math.max(0, num(c.system?.levels, 1)), 0);
  const draconic = featNames.has('draconic-resilience') ? sorcerer : 0;
  if (classes.length && known) {
    let hp = 0;
    let first = true;
    for (const c of classes) {
      const d = dieSides(c.system?.hd?.denomination ?? c.system?.hitDice);
      if (!d) continue;
      const lv = Math.max(0, num(c.system?.levels, 1));
      const adv = (Array.isArray(c.system?.advancement) ? c.system.advancement : []).find((a: any) => a?.type === 'HitPoints')?.value || {};
      for (let i = 0; i < lv; i++) {
        const v = adv[String(i + 1)];
        const face = v === 'max' ? d : v === 'avg' ? d / 2 + 1 : Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : first ? d : d / 2 + 1;
        hp += Math.max(1, face + mod('con') + tough);
        first = false;
      }
    }
    hp += draconic;
    // 2014 exhaustion 4+: the hit point maximum is halved
    if (edition === '2014' && num(sys.attributes?.exhaustion) >= 4) hp = Math.floor(hp / 2);
    if (hp > 0) out['system.attributes.hp.max'] = hp + num(sys.attributes?.hp?.bonuses?.overall);
    const c0 = classes[0];
    const d0 = dieSides(c0?.system?.hd?.denomination ?? c0?.system?.hitDice);
    if (level <= 1) {
      out['system.aotm.why.hp'] = `d${d0} at its highest ${d0}, Constitution ${signed(mod('con'))}${tough ? ', Dwarven Toughness +1' : ''}${draconic ? `, Draconic Resilience +${draconic}` : ''}`;
      out['system.aotm.why.hpIt'] = `d${d0} al massimo ${d0}, Costituzione ${signed(mod('con'))}${tough ? ', Robustezza nanica +1' : ''}${draconic ? `, Resilienza draconica +${draconic}` : ''}`;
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
  const cl = casterLevel(classes.map((c) => ({ progression: progression(c), levels: Math.max(0, num(c.system?.levels, 1)) })), dnd5eEdition(sheet));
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
  // ---- Exhaustion: 2024, every D20 Test is reduced by 2 per level and Speed by 5 feet per level;
  // 2014 (SRD 5.1), six steps of effects (disadvantage on checks, speed halved …), no flat penalty
  const exh = Math.max(0, Math.min(6, num(sys.attributes?.exhaustion)));
  const walk = has(sys.attributes?.movement?.walk) ? num(sys.attributes.movement.walk) : undefined;
  if (dnd5eEdition(sheet) === '2014') {
    out['system.aotm.roll.d20'] = 0;
    if (walk !== undefined) out['system.aotm.speedNow'] = exh >= 5 ? 0 : exh >= 2 ? Math.floor(walk / 2) : walk;
    out['system.aotm.exhaustionNote'] = exh ? EXHAUSTION_2014.slice(0, exh).map((x) => x[0]).join('; ') : 'Level 1: Disadvantage on ability checks; 2: Speed halved; 3: Disadvantage on attacks and saves; 4: HP maximum halved; 5: Speed 0; 6: death (2014 rules)';
    out['system.aotm.exhaustionNoteIt'] = exh ? EXHAUSTION_2014.slice(0, exh).map((x) => x[1]).join('; ') : 'Livello 1: Svantaggio alle prove; 2: velocità dimezzata; 3: Svantaggio ad attacchi e tiri salvezza; 4: PF massimi dimezzati; 5: velocità 0; 6: morte (regole 2014)';
  } else {
    out['system.aotm.roll.d20'] = -2 * exh;
    if (walk !== undefined) out['system.aotm.speedNow'] = Math.max(0, walk - 5 * exh);
    out['system.aotm.exhaustionNote'] = exh ? `−${2 * exh} to every d20 roll (the dice on this sheet take it off by themselves), Speed −${5 * exh} ft${exh >= 6 ? '; level 6 is death' : ''}` : 'each level: −2 to every d20 roll and −5 ft Speed (the dice on this sheet take the −2 off by themselves); level 6 is death';
    out['system.aotm.exhaustionNoteIt'] = exh ? `−${2 * exh} a ogni tiro del d20 (i dadi di questa scheda lo tolgono da soli), velocità −${1.5 * exh} m${exh >= 6 ? '; il livello 6 è la morte' : ''}` : 'ogni livello: −2 a ogni tiro del d20 e −1,5 m di velocità (i dadi di questa scheda tolgono il −2 da soli); il livello 6 è la morte';
  }
  // ---- the rules and the classes in words (the sheet's head): "Fighter 5 (Champion) / Wizard 1"
  out['system.aotm.editionText'] = edition === '2014' ? '2014 rules (SRD 5.1)' : '2024 rules (SRD 5.2)';
  out['system.aotm.editionTextIt'] = edition === '2014' ? 'regole 2014 (SRD 5.1)' : 'regole 2024 (SRD 5.2)';
  if (classes.length) {
    const subs = itemsOf(sheet, 'subclass');
    out['system.aotm.classText'] = classes.map((c) => {
      const sub = subs.find((x) => slug(x.system?.classIdentifier) === slug(c.name));
      return `${c.name} ${Math.max(0, num(c.system?.levels, 1))}${sub ? ` (${sub.name})` : ''}`;
    }).join(' / ');
  }
  return out;
};
