/**
 * Derived values: the numbers a system computes from what a character stores. A sheet binds the
 * "prepared" paths (`system.skills.acrobatics.value`, `system.attributes.ac.value`); a Roll20
 * sheet stores them (its sheet workers compute them), an AOTM blank sheet has them typed in, but a
 * Foundry export keeps only its source data (ranks, boosts, class items) and Foundry computes the
 * rest when it loads the actor. This module computes them the same way, for the paths a sheet
 * reads and finds empty. A stored value always wins over a derived one.
 *
 * rules.json names its deriver: `"derive": "pf2e"`. Pure logic: no Angular.
 *
 * Mechanics only: Pathfinder 1e (OGL 1.0a, the PRD), Pathfinder 2e (ORC: the remaster's
 * attribute boosts and proficiency), facts of Call of Cthulhu 7e (half and fifth values,
 * hit points, magic points, damage bonus and build, movement) and of the Fallout 2d20 game
 * (health, defence, initiative, melee bonus, carry weight, the next level's XP, skills with their
 * attribute, the critical range of tag skills), ArmaKitten's 2d20 pick (attribute + discipline), and
 * 5e's (SRD 5.2, CC BY 4.0) modifiers, saves, skills, AC, hit points, spell DC and slots, attacks (derive-dnd5e.ts).
 */
import { getPath, setPath } from './field-path';
import { dnd5e } from './derive-dnd5e';

/** Reads a template path on the sheet in hand (through the slot table for a Roll20 sheet). */
export type Get = (path: string) => any;
export type Deriver = (sheet: any, get: Get) => Record<string, any>;

const num = (v: any, d = 0): number => {
  const n = typeof v === 'string' ? parseFloat(v) : Number(v);
  return Number.isFinite(n) ? n : d;
};
const has = (v: any) => v !== undefined && v !== null && v !== '';
const itemsOf = (sheet: any, type: string): any[] => (Array.isArray(sheet?.items) ? sheet.items.filter((i: any) => i?.type === type) : []);
const slug = (s: any) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

// ------------------------------------------------------------------------------- Pathfinder 1e

/** PF1 skills: Foundry id → [key ability, Roll20 attribute, label]. */
export const PF1_SKILLS: [string, string, string, string][] = [
  ['acr', 'dex', 'acrobatics', 'Acrobatics'], ['apr', 'int', 'appraise', 'Appraise'], ['blf', 'cha', 'bluff', 'Bluff'],
  ['clm', 'str', 'climb', 'Climb'], ['crf', 'int', 'craft', 'Craft'], ['dip', 'cha', 'diplomacy', 'Diplomacy'],
  ['dev', 'dex', 'disable_device', 'Disable Device'], ['dis', 'cha', 'disguise', 'Disguise'], ['esc', 'dex', 'escape_artist', 'Escape Artist'],
  ['fly', 'dex', 'fly', 'Fly'], ['han', 'cha', 'handle_animal', 'Handle Animal'], ['hea', 'wis', 'heal', 'Heal'],
  ['int', 'cha', 'intimidate', 'Intimidate'], ['kar', 'int', 'knowledge_arcana', 'Knowledge (arcana)'],
  ['kdu', 'int', 'knowledge_dungeoneering', 'Knowledge (dungeoneering)'], ['ken', 'int', 'knowledge_engineering', 'Knowledge (engineering)'],
  ['kge', 'int', 'knowledge_geography', 'Knowledge (geography)'], ['khi', 'int', 'knowledge_history', 'Knowledge (history)'],
  ['klo', 'int', 'knowledge_local', 'Knowledge (local)'], ['kna', 'int', 'knowledge_nature', 'Knowledge (nature)'],
  ['kno', 'int', 'knowledge_nobility', 'Knowledge (nobility)'], ['kpl', 'int', 'knowledge_planes', 'Knowledge (planes)'],
  ['kre', 'int', 'knowledge_religion', 'Knowledge (religion)'], ['lin', 'int', 'linguistics', 'Linguistics'],
  ['per', 'wis', 'perception', 'Perception'], ['prf', 'cha', 'perform', 'Perform'], ['pro', 'wis', 'profession', 'Profession'],
  ['rid', 'dex', 'ride', 'Ride'], ['sen', 'wis', 'sense_motive', 'Sense Motive'], ['slt', 'dex', 'sleight_of_hand', 'Sleight of Hand'],
  ['spl', 'int', 'spellcraft', 'Spellcraft'], ['ste', 'dex', 'stealth', 'Stealth'], ['sur', 'wis', 'survival', 'Survival'],
  ['swm', 'str', 'swim', 'Swim'], ['umd', 'cha', 'use_magic_device', 'Use Magic Device'],
];

const PF1_SIZE: Record<string, number> = { fine: 8, dim: 4, tiny: 2, sm: 1, med: 0, lg: -1, huge: -2, grg: -4, col: -8 };
const PF1_SAVES: [string, string][] = [['fort', 'con'], ['ref', 'dex'], ['will', 'wis']];
/** Skills usable only with ranks (the PRD's Table: Skill Summary), and those the armour check penalty applies to. */
export const PF1_TRAINED_ONLY = new Set(['dev', 'han', 'kar', 'kdu', 'ken', 'kge', 'khi', 'klo', 'kna', 'kno', 'kpl', 'kre', 'lin', 'pro', 'slt', 'spl', 'umd']);
export const PF1_ACP = new Set(['acr', 'clm', 'dev', 'esc', 'fly', 'rid', 'slt', 'ste', 'swm']);
/** The PRD's Table: Carrying Capacity (Strength 1–29: light, medium, heavy load in lb.); ×4 for every 10 points above. */
const PF1_CARRY = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 115, 130, 150, 175, 200, 230, 260, 300, 350, 400, 460, 520, 600, 700, 800, 920, 1040, 1200, 1400];

/** A PF1 change (Foundry's `system.changes` of race items and feats): a number added to a target. */
const changeSum = (items: any[], target: (t: string) => boolean): number => items.reduce((a, i) => a + (Array.isArray(i?.system?.changes) ? i.system.changes : []).reduce((b: number, c: any) => b + (target(String(c?.subTarget || c?.target || '')) ? num(c?.formula) : 0), 0), 0);

/**
 * Foundry PF1 (and AOTM's guided sheets): ability modifiers, level and the classes in words, BAB, saves (base
 * classes: good 2 + level/2, poor level/3; prestige classes: (level + 1)/2 and (level + 1)/3), hit points (the
 * classes' rolled ones, the favoured class's, Constitution, Toughness), skills (ranks, the key ability, +3 for a
 * trained class skill, the armour check penalty, size, racial bonuses, Skill Focus; trained-only skills without
 * ranks said so), AC, CMB/CMD, speed (armour, load, fast movement), carrying capacity, spells per day and their
 * DC for each spellcasting class (its table and the prestige levels that advance it, bonus spells), conditions.
 */
export const pf1e: Deriver = (sheet) => {
  const out: Record<string, any> = {};
  const sys = sheet?.system || {};
  const mod: Record<string, number> = {};
  const score: Record<string, number> = {};
  for (const k of ABILITIES) {
    const a = sys.abilities?.[k];
    if (!a || !has(a.value)) continue;
    const total = num(a.value, 10) - num(a.drain);
    score[k] = total;
    mod[k] = Math.floor((total - 10) / 2) - Math.floor(num(a.damage) / 2) - Math.floor(num(a.userPenalty) / 2);
    out[`system.abilities.${k}.total`] = total;
    out[`system.abilities.${k}.mod`] = mod[k];
  }
  const all = Array.isArray(sheet?.items) ? sheet.items : [];
  const feats = all.filter((i: any) => i?.type === 'feat');
  const hasFeat = (n: string) => feats.some((f: any) => String(f.name).replace(/ \(.*\)$/, '') === n);
  const classes = itemsOf(sheet, 'class').filter((c) => c.system?.subType !== 'mythic');
  const level = classes.reduce((a, c) => a + num(c.system?.level), 0);
  if (classes.length) {
    out['system.details.level.value'] = level;
    out['system.aotm.classText'] = classes.map((c) => `${c.name} ${num(c.system?.level)}`).join(' / ');
  }
  // alignment and size in words (Foundry keeps keys: "ln", "med")
  const AL: Record<string, [string, string]> = { lg: ['Lawful Good', 'Legale Buono'], ng: ['Neutral Good', 'Neutrale Buono'], cg: ['Chaotic Good', 'Caotico Buono'], ln: ['Lawful Neutral', 'Legale Neutrale'], tn: ['Neutral', 'Neutrale'], cn: ['Chaotic Neutral', 'Caotico Neutrale'], le: ['Lawful Evil', 'Legale Malvagio'], ne: ['Neutral Evil', 'Neutrale Malvagio'], ce: ['Chaotic Evil', 'Caotico Malvagio'] };
  const al = String(sys.details?.alignment ?? '');
  if (al) { out['system.aotm.alignmentEn'] = AL[al]?.[0] ?? al; out['system.aotm.alignmentIt'] = AL[al]?.[1] ?? al; }
  const SZ: Record<string, [string, string]> = { fine: ['Fine', 'Piccolissima'], dim: ['Diminutive', 'Minuta'], tiny: ['Tiny', 'Minuscola'], sm: ['Small', 'Piccola'], med: ['Medium', 'Media'], lg: ['Large', 'Grande'], huge: ['Huge', 'Enorme'], grg: ['Gargantuan', 'Mastodontica'], col: ['Colossal', 'Colossale'] };
  const sz = String(sys.traits?.size ?? '');
  if (sz) { out['system.aotm.sizeEn'] = SZ[sz]?.[0] ?? sz; out['system.aotm.sizeIt'] = SZ[sz]?.[1] ?? sz; }
  const fav = Array.isArray(sys.aotm?.favored) ? sys.aotm.favored : [];
  if (fav.length) out['system.aotm.favoredText'] = fav.map((k: string) => classes.find((c) => (c.system?.tag || slug(c.name)) === k)?.name || k.charAt(0).toUpperCase() + k.slice(1).replace(/-/g, ' ')).join(', ');
  const bab = classes.reduce((a, c) => {
    const l = num(c.system?.level);
    const prog = c.system?.bab;
    return a + (prog === 'high' ? l : prog === 'med' ? Math.floor((l * 3) / 4) : prog === 'low' ? Math.floor(l / 2) : 0);
  }, 0);
  if (classes.length) out['system.attributes.bab.total'] = bab;
  const race = itemsOf(sheet, 'race');
  const changeItems = [...race, ...feats];
  for (const [save, ab] of PF1_SAVES) {
    const base = has(sys.attributes?.savingThrows?.[save]?.base)
      ? num(sys.attributes.savingThrows[save].base)
      : classes.reduce((a, c) => {
        const l = num(c.system?.level);
        const prog = c.system?.savingThrows?.[save]?.value;
        const prestige = c.system?.subType === 'prestige';
        if (prog === 'high') return a + (prestige ? Math.floor((l + 1) / 2) : 2 + Math.floor(l / 2));
        if (prog === 'low') return a + (prestige ? Math.floor((l + 1) / 3) : Math.floor(l / 3));
        return a;
      }, 0);
    const feat = hasFeat(({ fort: 'Great Fortitude', ref: 'Lightning Reflexes', will: 'Iron Will' } as Record<string, string>)[save]) ? 2 : 0;
    const racial = changeSum(changeItems, (t) => t === 'allSavingThrows' || t === save);
    if (classes.length || has(sys.attributes?.savingThrows?.[save]?.base)) out[`system.attributes.savingThrows.${save}.total`] = base + (mod[ab] ?? 0) + feat + racial;
  }
  // Hit points: the classes' rolled hit points, the favoured class's, Constitution per hit die, Toughness; the current
  // value is stored (older exports) or the maximum plus a stored offset (newer ones).
  const hp = sys.attributes?.hp || {};
  let max: number | undefined = has(hp.max) ? num(hp.max) : undefined;
  if (max === undefined && classes.length) {
    const toughness = hasFeat('Toughness') ? Math.max(3, level) : 0;
    max = classes.reduce((a, c) => a + num(c.system?.hp) + num(c.system?.fc?.hp?.value), 0) + (mod['con'] ?? 0) * level + toughness;
  }
  if (max !== undefined) out['system.attributes.hp.max'] = max;
  if (!has(hp.value) && max !== undefined) out['system.attributes.hp.value'] = max + num(hp.offset);
  // Armour and shields worn, and the load carried.
  const equipped = all.filter((i: any) => i?.type === 'equipment' && i.system?.equipped);
  const kind = (i: any) => i.system?.subType || i.system?.equipmentType;
  const bonus = (list: any[]) => list.reduce((a, i) => a + num(i.system?.armor?.value) + num(i.system?.armor?.enh), 0);
  const armor = equipped.filter((i: any) => kind(i) === 'armor');
  const shields = equipped.filter((i: any) => kind(i) === 'shield');
  const armorCat = (i: any) => String(i.system?.aotm?.category || i.system?.equipmentSubtype || '').replace(/Armor$/, '').toLowerCase();
  const heavyArmor = armor.some((i: any) => /heavy/.test(armorCat(i)));
  const mediumArmor = armor.some((i: any) => /medium/.test(armorCat(i)));
  const weight = all.reduce((a: number, i: any) => a + num(i?.system?.weight?.value ?? i?.system?.weight) * (i?.type === 'weapon' || i?.type === 'equipment' || i?.type === 'loot' || i?.type === 'consumable' || i?.type === 'container' ? Math.max(1, num(i?.system?.quantity, 1)) : 0), 0);
  let load = 0;
  if (score['str'] !== undefined) {
    const s = Math.max(0, Math.floor(score['str']));
    const heavy = s <= 29 ? PF1_CARRY[s] : PF1_CARRY[20 + ((s - 20) % 10)] * 4 ** Math.floor((s - 20) / 10);
    const light = Math.floor(heavy / 3);
    const medium = Math.floor((heavy * 2) / 3);
    load = weight > medium ? 2 : weight > light ? 1 : 0;
    out['system.attributes.encumbrance.carried'] = Math.round(weight * 10) / 10;
    out['system.attributes.encumbrance.light'] = light;
    out['system.attributes.encumbrance.medium'] = medium;
    out['system.attributes.encumbrance.heavy'] = heavy;
    out['system.attributes.encumbrance.level'] = load;
    out['system.aotm.loadText'] = `${Math.round(weight * 10) / 10} / ${light} / ${medium} / ${heavy} lb.`;
  }
  const acp = equipped.reduce((a: number, i: any) => a + Math.abs(num(i.system?.armor?.acp)), 0);
  const loadAcp = load === 2 ? 6 : load === 1 ? 3 : 0;
  const checkPenalty = Math.max(acp, loadAcp);
  if (equipped.length || load) out['system.attributes.acp.total'] = checkPenalty;
  // Skills: ranks, the key ability, +3 for a trained class skill, the armour check penalty, size, racial bonuses, Skill Focus.
  const classSkill = (id: string) => classes.some((c) => c.system?.classSkills?.[id] === true);
  const skillItems = itemsOf(sheet, 'skill');
  const size = PF1_SIZE[sys.traits?.size || 'med'] ?? 0;
  const focus = (label: string) => feats.some((f: any) => String(f.name).toLowerCase() === `skill focus (${label.toLowerCase()})`);
  for (const [id, ab, , label] of PF1_SKILLS) {
    const s = sys.skills?.[id];
    const it = skillItems.find((x) => x.system?.identifier === id || x.system?.tag === id);
    // A skill without ranks rolls its ability modifier alone.
    const rank = s ? num(s.rank) : it ? num(it.system?.rank) : 0;
    if (mod[ab] === undefined && !s && !it) continue;
    const cs = s?.cs === true || it?.system?.classSkill === true || classSkill(id);
    const sizeBonus = id === 'ste' ? size * 4 : id === 'fly' ? size * 2 : 0;
    const skillFocus = focus(label) ? (rank >= 10 ? 6 : 3) : 0;
    out[`system.skills.${id}.mod`] = rank + (mod[ab] ?? 0) + (cs && rank > 0 ? 3 : 0) - (PF1_ACP.has(id) ? checkPenalty : 0) + sizeBonus + changeSum(changeItems, (t) => t === `skill.${id}`) + skillFocus;
    // what the sheet says beside the number: a class skill, trained only (no ranks: it can't be rolled), the penalty
    const notes = [cs ? 'CS' : '', PF1_TRAINED_ONLY.has(id) && rank <= 0 ? 'trained only' : '', PF1_ACP.has(id) && checkPenalty ? `ACP −${checkPenalty}` : ''].filter(Boolean);
    out[`system.aotm.skills.${id}`] = notes.join(' · ');
    if (PF1_TRAINED_ONLY.has(id) && rank <= 0) out[`system.aotm.untrained.${id}`] = true;
  }
  // Armour class: armour and shields worn, Dexterity (capped by the armour and the load), size, natural armour, Dodge, a monk's Wisdom.
  const caps = [...armor, ...shields].map((i: any) => i.system?.armor?.dex).filter((d: any) => has(d)).map(Number);
  if (load) caps.push(load === 2 ? 1 : 3);
  const dex = mod['dex'] ?? 0;
  const capped = caps.length ? Math.min(dex, ...caps) : dex;
  const natural = num(sys.attributes?.naturalAC);
  const dodge = hasFeat('Dodge') ? 1 : 0;
  const monk = classes.find((c) => (c.system?.tag || slug(c.name)) === 'monk');
  const monkAc = monk && !armor.length && !shields.length && load === 0 ? Math.max(0, mod['wis'] ?? 0) + Math.floor(num(monk.system?.level) / 4) : 0;
  if (mod['dex'] !== undefined) {
    out['system.attributes.ac.normal.total'] = 10 + bonus(armor) + bonus(shields) + capped + size + natural + dodge + monkAc;
    out['system.attributes.ac.touch.total'] = 10 + capped + size + dodge + monkAc;
    out['system.attributes.ac.flatFooted.total'] = 10 + bonus(armor) + bonus(shields) + Math.min(capped, 0) + size + natural + monkAc;
    out['system.attributes.init.total'] = dex + num(sys.attributes?.init?.value) + (hasFeat('Improved Initiative') ? 4 : 0);
  }
  if (mod['str'] !== undefined && classes.length) {
    out['system.attributes.cmb.total'] = bab + mod['str'] - size;
    out['system.attributes.cmd.total'] = 10 + bab + mod['str'] + dex - size + dodge + monkAc;
  }
  // Speed: the race's (or the stored base), slowed by medium or heavy armour or load (not a dwarf's), fast movement.
  const baseSpeed = has(sys.attributes?.speed?.land?.base) ? num(sys.attributes.speed.land.base) : race.length && has(race[0].system?.speeds?.land) ? num(race[0].system.speeds.land) : undefined;
  if (baseSpeed !== undefined) {
    const steady = race.some((r: any) => r.system?.aotm?.steady === true);
    const slowed = !steady && (heavyArmor || mediumArmor || load > 0);
    // the PRD's armour table: 30 ft. → 20, 20 → 15 (and 40 → 30, 60 → 40)
    let speed = slowed ? Math.max(5, baseSpeed - Math.floor(baseSpeed / 15) * 5) : baseSpeed;
    const barb = classes.find((c) => (c.system?.tag || slug(c.name)) === 'barbarian');
    if (barb && !heavyArmor && load < 2) speed += 10;
    if (monk && !armor.length && !shields.length && load === 0) speed += 10 * Math.floor(num(monk.system?.level) / 3);
    out['system.attributes.speed.land.total'] = speed;
  }
  // Spells per day of each spellcasting class (its table at its level plus the prestige levels that advance it), bonus spells, the DC.
  const spellTexts: string[] = [];
  const casting: { cls: string; cl: number; perDay: string; dc: string }[] = [];
  const books = ['primary', 'secondary', 'tertiary', 'spelllike'];
  let bi = 0;
  for (const c of classes) {
    const cast = c.system?.aotm?.casting;
    if (!cast || !Array.isArray(cast.perDay)) continue;
    const key = String(c.system?.tag || slug(c.name));
    let lv = num(c.system?.level);
    for (const p of classes) if (p.system?.subType === 'prestige' && (p.system?.aotm?.advances || []).includes(key) && Array.isArray(p.system?.aotm?.advance?.levels)) lv += p.system.aotm.advance.levels.filter((x: number) => x <= num(p.system?.level)).length;
    const book = String(c.system?.aotm?.book || books[bi]);
    bi++;
    const row: number[] = cast.perDay[Math.min(cast.perDay.length, Math.max(1, lv)) - 1] || [];
    const sc = score[cast.ability] ?? 10;
    const m = mod[cast.ability] ?? 0;
    const specialist = cast.schoolSlot && sys.aotm?.school && sys.aotm.school !== 'universalist';
    const known: number[] = Array.isArray(cast.known) ? cast.known[Math.min(cast.known.length, Math.max(1, lv)) - 1] || [] : [];
    const cl = Math.max(0, lv - num(cast.clOffset));
    const P = `system.attributes.spells.spellbooks.${book}`;
    out[`${P}.cl.total`] = cl;
    out[`${P}.class`] = key;
    const parts: string[] = [];
    for (let l = 0; l <= 9; l++) {
      const n = row[l];
      let perDay: number | undefined;
      if (l === 0 && cast.atWill0) perDay = undefined;
      else if (n === undefined || n < 0) perDay = undefined;
      else perDay = sc < 10 + l ? 0 : n + (l >= 1 && m >= l ? Math.floor((m - l) / 4) + 1 : 0);
      const extra = l >= 1 && perDay !== undefined && sc >= 10 + l && (cast.domainSlot || specialist) ? 1 : 0;
      if (perDay !== undefined) out[`${P}.spells.spell${l}.max`] = perDay + extra;
      if (known[l] !== undefined && known[l] >= 0) out[`${P}.spells.spell${l}.known`] = known[l];
      // words of no language: "0: ∞ · 1: 3+1" (∞ at will; +1 the domain or school slot), spells known after a slash
      const shown = l === 0 && cast.atWill0 && known[0] > 0 ? '∞' : perDay !== undefined ? `${perDay}${extra ? '+1' : ''}` : '';
      if (shown) parts.push(`${l}: ${shown}${known[l] > 0 ? `/${known[l]}` : ''}`);
      if (perDay !== undefined || (l === 0 && cast.atWill0)) out[`${P}.spells.spell${l}.dc`] = 10 + l + m;
    }
    out[`${P}.dc`] = `10 + spell level + ${m}`;
    spellTexts.push(`${c.name} (CL ${cl}): ${parts.join(' · ') || '—'}`);
    casting.push({ cls: c.name, cl, perDay: parts.join(' · ') || '—', dc: `10 + ${m >= 0 ? '' : '−'}${Math.abs(m)}` });
  }
  if (spellTexts.length) { out['system.aotm.spellText'] = spellTexts.join('\n'); out['system.aotm.casting'] = casting; }
  // The lists the sheet shows: feats, class features and racial traits with a line each; spells by level; languages.
  const plain = (v: any) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 280);
  const KIND: Record<string, [string, string]> = { feat: ['feat', 'talento'], classFeat: ['class feature', 'privilegio di classe'], racial: ['racial trait', 'tratto razziale'], trait: ['trait', 'tratto'] };
  if (feats.length) out['system.aotm.featList'] = feats.map((f: any) => { const k = KIND[f.system?.subType || 'feat'] || KIND['feat']; return { name: String(f.name ?? ''), kindEn: k[0], kindIt: k[1], source: String(f.system?.aotm?.source || ''), text: plain(f.system?.description?.value), notes: String(f.system?.aotm?.notes || '') }; });
  const spells = all.filter((i: any) => i?.type === 'spell');
  if (spells.length) out['system.aotm.spellList'] = spells.map((x: any) => ({ name: String(x.name ?? ''), level: num(x.system?.level), school: String(x.system?.school || ''), cls: String(x.system?.aotm?.class || ''), text: plain(x.system?.description?.value) }))
    .sort((a: any, b: any) => a.level - b.level || a.name.localeCompare(b.name));
  const langs = sys.traits?.languages?.value;
  if (Array.isArray(langs) && langs.length) out['system.aotm.languagesText'] = langs.join(', ');
  // Conditions: Active Effects with statuses (newer), or the old flags.
  for (const e of Array.isArray(sheet?.effects) ? sheet.effects : []) {
    if (e?.disabled) continue;
    for (const st of e?.statuses || []) out[`system.conditions.${st}`] = true;
  }
  for (const [k, v] of Object.entries(sys.attributes?.conditions || {})) if (v === true) out[`system.conditions.${k}`] = true;
  return out;
};

// ------------------------------------------------------------------------------- Pathfinder 2e

/** PF2e skills (the remaster's names) and their attribute. */
export const PF2E_SKILLS: [string, string, string][] = [
  ['acrobatics', 'dex', 'Acrobatics'], ['arcana', 'int', 'Arcana'], ['athletics', 'str', 'Athletics'], ['crafting', 'int', 'Crafting'],
  ['deception', 'cha', 'Deception'], ['diplomacy', 'cha', 'Diplomacy'], ['intimidation', 'cha', 'Intimidation'], ['medicine', 'wis', 'Medicine'],
  ['nature', 'wis', 'Nature'], ['occultism', 'int', 'Occultism'], ['performance', 'cha', 'Performance'], ['religion', 'wis', 'Religion'],
  ['society', 'int', 'Society'], ['stealth', 'dex', 'Stealth'], ['survival', 'wis', 'Survival'], ['thievery', 'dex', 'Thievery'],
];
/** The short ids older pf2e exports used for the same skills. */
const PF2E_SHORT: Record<string, string> = {
  acr: 'acrobatics', arc: 'arcana', ath: 'athletics', cra: 'crafting', dec: 'deception', dip: 'diplomacy', itm: 'intimidation', med: 'medicine',
  nat: 'nature', occ: 'occultism', prf: 'performance', rel: 'religion', soc: 'society', ste: 'stealth', sur: 'survival', thi: 'thievery',
};
export const PF2E_SAVES: [string, string][] = [['fortitude', 'con'], ['reflex', 'dex'], ['will', 'wis']];
/** Conditions with a value (frightened 2) and the plain ones a sheet shows. */
export const PF2E_VALUED = ['clumsy', 'doomed', 'drained', 'dying', 'enfeebled', 'frightened', 'sickened', 'slowed', 'stunned', 'stupefied', 'wounded'];
export const PF2E_FLAGS = ['blinded', 'confused', 'dazzled', 'deafened', 'fascinated', 'fatigued', 'grabbed', 'immobilized', 'off-guard', 'paralyzed', 'prone', 'restrained', 'unconscious'];

/** A pick among options as pf2e keeps it: `{ value: [...], selected }`; one option is the pick. */
function picked(b: any): string | undefined {
  if (!b) return undefined;
  if (typeof b === 'string') return b;
  if (b.selected) return b.selected;
  const v = Array.isArray(b.value) ? b.value : [];
  return v.length === 1 ? v[0] : undefined;
}

/**
 * Attribute modifiers from boosts (remaster): each boost +1, or a partial boost at +4 or more
 * (two partials make +1); flaws −1. Sources in order: ancestry (or its two free boosts),
 * background, class key attribute, the level boosts (1, 5, 10, 15, 20) up to the level.
 */
export function pf2eAttributes(sheet: any): Record<string, number> | null {
  const sys = sheet?.system || {};
  const manual = ABILITIES.every((k) => has(sys.abilities?.[k]?.mod));
  if (manual) return Object.fromEntries(ABILITIES.map((k) => [k, num(sys.abilities[k].mod)]));
  const level = num(sys.details?.level?.value, 1);
  const anc = itemsOf(sheet, 'ancestry')[0];
  const bg = itemsOf(sheet, 'background')[0];
  const cls = itemsOf(sheet, 'class')[0];
  const lvlBoosts = sys.build?.attributes?.boosts || {};
  if (!anc && !bg && !cls && !Object.keys(lvlBoosts).length) return null;
  const score: Record<string, number> = Object.fromEntries(ABILITIES.map((k) => [k, 0]));
  const boost = (k: string | undefined) => { if (k && k in score) score[k] += score[k] >= 4 ? 0.5 : 1; };
  const alt = anc?.system?.alternateAncestryBoosts;
  if (Array.isArray(alt) && alt.length) alt.forEach(boost);
  else if (anc) {
    for (const b of Object.values(anc.system?.boosts || {})) boost(picked(b));
    for (const f of Object.values(anc.system?.flaws || {})) { const k = picked(f); if (k && k in score) score[k] -= 1; }
  }
  for (const b of Object.values(bg?.system?.boosts || {})) boost(picked(b));
  boost(picked(cls?.system?.keyAbility));
  for (const [lv, list] of Object.entries(lvlBoosts)) if (num(lv) <= level && Array.isArray(list)) list.forEach(boost);
  return Object.fromEntries(ABILITIES.map((k) => [k, Math.floor(score[k])]));
}

const pf2eProf = (rank: number, level: number) => (rank > 0 ? 2 * rank + level : 0);

/** Foundry pf2e: attributes, hit points, perception, saves, skills, AC, coins, conditions. */
export const pf2e: Deriver = (sheet) => {
  const out: Record<string, any> = {};
  const sys = sheet?.system || {};
  const level = num(sys.details?.level?.value, 1);
  const attrs = pf2eAttributes(sheet);
  const anc = itemsOf(sheet, 'ancestry')[0];
  const bg = itemsOf(sheet, 'background')[0];
  const cls = itemsOf(sheet, 'class')[0];
  if (attrs) for (const k of ABILITIES) out[`system.abilities.${k}.mod`] = attrs[k];
  const m = (k: string) => attrs?.[k] ?? 0;
  if (anc || cls) {
    out['system.attributes.hp.max'] = num(anc?.system?.hp) + (num(cls?.system?.hp) + m('con')) * level + num(sys.attributes?.hp?.bonus);
  }
  if (anc && has(anc.system?.speed)) out['system.attributes.speed.value'] = num(anc.system.speed);
  if (cls) {
    const perception = Math.max(num(cls.system?.perception), num(sys.perception?.rank));
    out['system.perception.rank'] = perception;
    out['system.perception.value'] = pf2eProf(perception, level) + m('wis');
    for (const [save, ab] of PF2E_SAVES) {
      const rank = Math.max(num(cls.system?.savingThrows?.[save]), num(sys.saves?.[save]?.rank));
      out[`system.saves.${save}.rank`] = rank;
      out[`system.saves.${save}.value`] = pf2eProf(rank, level) + m(ab);
    }
    const key = picked(cls.system?.keyAbility) || sys.details?.keyability?.value;
    if (key) out['system.attributes.classDC.value'] = 10 + pf2eProf(Math.max(1, num(sys.proficiencies?.classDCs?.[cls.system?.slug]?.rank, 1)), level) + m(key);
  }
  const trained = new Set<string>([...(cls?.system?.trainedSkills?.value || []), ...(bg?.system?.trainedSkills?.value || [])].map((s: string) => PF2E_SHORT[s] || s));
  if (attrs || Object.keys(sys.skills || {}).length) {
    for (const [sk, ab] of PF2E_SKILLS) {
      const stored = sys.skills?.[sk] ?? sys.skills?.[Object.keys(PF2E_SHORT).find((s) => PF2E_SHORT[s] === sk) || ''];
      const rank = Math.max(num(stored?.rank), trained.has(sk) ? 1 : 0);
      out[`system.skills.${sk}.rank`] = rank;
      out[`system.skills.${sk}.value`] = pf2eProf(rank, level) + m(ab);
    }
  }
  // Armour class: 10 + Dexterity (up to the armour's cap) + proficiency in its category + its bonus.
  const armor = itemsOf(sheet, 'armor').find((a) => a.system?.equipped?.inSlot || (a.system?.equipped?.carryType === 'worn' && a.system?.equipped?.inSlot !== false && a.system?.category !== 'shield'));
  if (attrs || cls) {
    const cat = armor?.system?.category || 'unarmored';
    const rank = num(cls?.system?.defenses?.[cat]);
    const cap = armor && has(armor.system?.dexCap) ? num(armor.system.dexCap) : Infinity;
    out['system.attributes.ac.value'] = 10 + Math.min(m('dex'), cap) + pf2eProf(rank, level) + num(armor?.system?.acBonus) + num(armor?.system?.runes?.potency);
  }
  // Coins: treasure items of the coin category, by denomination.
  const coins: Record<string, number> = {};
  for (const t of itemsOf(sheet, 'treasure')) {
    if (t.system?.category !== 'coin' && t.system?.stackGroup !== 'coins') continue;
    for (const [den, v] of Object.entries(t.system?.price?.value || {})) coins[den] = (coins[den] || 0) + num(v) * num(t.system?.quantity, 1);
  }
  for (const [den, v] of Object.entries(coins)) out[`system.currency.${den}`] = v;
  // Conditions: condition items, valued ones with their value.
  for (const c of itemsOf(sheet, 'condition')) {
    const s = c.system?.slug || slug(c.name);
    const v = c.system?.value?.isValued || has(c.system?.value?.value) ? num(c.system?.value?.value, 1) : 1;
    out[`system.conditions.${s}.value`] = Math.max(v, out[`system.conditions.${s}.value`] ?? 0);
  }
  for (const k of ['dying', 'wounded', 'doomed']) if (has(sys.attributes?.[k]?.value)) out[`system.conditions.${k}.value`] = num(sys.attributes[k].value);
  return out;
};

// ------------------------------------------------------------------------------- Call of Cthulhu 7e

export const COC_CHARACTERISTICS = ['str', 'con', 'siz', 'dex', 'app', 'int', 'pow', 'edu'];

/**
 * CoC 7e skills: AOTM key, label, base (a number or a characteristic's half/whole), the Roll20
 * attribute, and the Foundry item names it matches (skillName or name). Facts of the game; the
 * list of the common 1920s skills, as every sheet for it has.
 */
export const COC_SKILLS: { key: string; label: string; base: number | string; r20: string; names?: string[] }[] = [
  { key: 'accounting', label: 'Accounting', base: 5, r20: 'accounting' },
  { key: 'anthropology', label: 'Anthropology', base: 1, r20: 'anthropology' },
  { key: 'appraise', label: 'Appraise', base: 5, r20: 'appraise' },
  { key: 'archaeology', label: 'Archaeology', base: 1, r20: 'archaeology' },
  { key: 'charm', label: 'Charm', base: 15, r20: 'charm' },
  { key: 'climb', label: 'Climb', base: 20, r20: 'climb' },
  { key: 'credit-rating', label: 'Credit Rating', base: 0, r20: 'credit_rating' },
  { key: 'cthulhu-mythos', label: 'Cthulhu Mythos', base: 0, r20: 'cthulhu_mythos' },
  { key: 'disguise', label: 'Disguise', base: 5, r20: 'disguise' },
  { key: 'dodge', label: 'Dodge', base: 'dex/2', r20: 'dodge' },
  { key: 'drive-auto', label: 'Drive Auto', base: 20, r20: 'drive_auto', names: ['Drive Automobile', 'Drive Auto'] },
  { key: 'elec-repair', label: 'Electrical Repair', base: 10, r20: 'elec_repair', names: ['Electrical Repair', 'Elec. Repair'] },
  { key: 'fast-talk', label: 'Fast Talk', base: 5, r20: 'fast_talk' },
  { key: 'fighting-brawl', label: 'Fighting (Brawl)', base: 25, r20: 'fighting_brawl', names: ['Fighting (Brawl)', 'Brawl'] },
  { key: 'firearms-handgun', label: 'Firearms (Handgun)', base: 20, r20: 'firearms_handgun', names: ['Firearms (Handgun)', 'Handgun'] },
  { key: 'firearms-rifle', label: 'Firearms (Rifle/Shotgun)', base: 25, r20: 'firearms_rifle', names: ['Firearms (Rifle/Shotgun)', 'Rifle/Shotgun'] },
  { key: 'first-aid', label: 'First Aid', base: 30, r20: 'first_aid' },
  { key: 'history', label: 'History', base: 5, r20: 'history' },
  { key: 'intimidate', label: 'Intimidate', base: 15, r20: 'intimidate' },
  { key: 'jump', label: 'Jump', base: 20, r20: 'jump' },
  { key: 'language-own', label: 'Language (Own)', base: 'edu', r20: 'language_own', names: ['Language (Own)', 'Own'] },
  { key: 'law', label: 'Law', base: 5, r20: 'law' },
  { key: 'library-use', label: 'Library Use', base: 20, r20: 'library_use' },
  { key: 'listen', label: 'Listen', base: 20, r20: 'listen' },
  { key: 'locksmith', label: 'Locksmith', base: 1, r20: 'locksmith' },
  { key: 'mech-repair', label: 'Mechanical Repair', base: 10, r20: 'mech_repair', names: ['Mechanical Repair', 'Mech. Repair'] },
  { key: 'medicine', label: 'Medicine', base: 1, r20: 'medicine' },
  { key: 'natural-world', label: 'Natural World', base: 10, r20: 'natural_world' },
  { key: 'navigate', label: 'Navigate', base: 10, r20: 'navigate' },
  { key: 'occult', label: 'Occult', base: 5, r20: 'occult' },
  { key: 'op-hv-machine', label: 'Operate Heavy Machinery', base: 1, r20: 'op_hv_machine', names: ['Operate Heavy Machinery', 'Op. Hv. Machine'] },
  { key: 'persuade', label: 'Persuade', base: 10, r20: 'persuade' },
  { key: 'psychoanalysis', label: 'Psychoanalysis', base: 1, r20: 'psychoanalysis' },
  { key: 'psychology', label: 'Psychology', base: 10, r20: 'psychology' },
  { key: 'ride', label: 'Ride', base: 5, r20: 'ride' },
  { key: 'sleight-of-hand', label: 'Sleight of Hand', base: 10, r20: 'sleight_of_hand' },
  { key: 'spot-hidden', label: 'Spot Hidden', base: 25, r20: 'spot_hidden' },
  { key: 'stealth', label: 'Stealth', base: 20, r20: 'stealth' },
  { key: 'swim', label: 'Swim', base: 20, r20: 'swim' },
  { key: 'throw', label: 'Throw', base: 20, r20: 'throw' },
  { key: 'track', label: 'Track', base: 10, r20: 'track' },
];

/** A skill's base: a number, or a characteristic (`edu`) or half of one (`dex/2`). */
export function cocBase(base: number | string, ch: Record<string, number>): number {
  if (typeof base === 'number') return base;
  const m = /^([a-z]{3})(?:\/(\d))?$/.exec(base);
  if (!m) return num(base);
  return Math.floor(num(ch[m[1]]) / Number(m[2] || 1));
}

/** Damage bonus and build from STR + SIZ (the game's table, extended by 80 per step). */
export function cocDamageBuild(strSiz: number): { db: string; build: number } {
  if (strSiz <= 64) return { db: '-2', build: -2 };
  if (strSiz <= 84) return { db: '-1', build: -1 };
  if (strSiz <= 124) return { db: '0', build: 0 };
  if (strSiz <= 164) return { db: '+1D4', build: 1 };
  if (strSiz <= 204) return { db: '+1D6', build: 2 };
  const steps = Math.floor((strSiz - 205) / 80) + 1;
  return { db: `+${1 + steps}D6`, build: 2 + steps };
}

/** Movement rate: 7, 8 or 9 from STR, DEX and SIZ; less with age (40s −1 … 80s −5). */
export function cocMove(str: number, dex: number, siz: number, age?: number): number {
  let mov = dex < siz && str < siz ? 7 : dex > siz && str > siz ? 9 : 8;
  if (age && age >= 40) mov -= Math.min(5, Math.floor((age - 30) / 10));
  return mov;
}

/** A Foundry CoC7 skill item's value: its adjustments (base included), or its base. */
function cocItemValue(it: any, ch: Record<string, number>): number | undefined {
  const s = it?.system || {};
  if (has(s.value) && num(s.value) >= 0) return num(s.value);
  const adj = s.adjustments || {};
  const base = has(adj.base) && num(adj.base) ? num(adj.base) : has(s.base) ? cocFormula(s.base, ch) : 0;
  return base + ['personal', 'occupation', 'archetype', 'experiencePackage', 'experience'].reduce((a, k) => a + num(adj[k]), 0);
}

/** Foundry's skill base formulas: a number, or `@DEX/2`, `@EDU`, `floor(@DEX/2)`. */
function cocFormula(f: any, ch: Record<string, number>): number {
  const s = String(f).trim();
  if (/^-?\d+(\.\d+)?$/.test(s)) return num(s);
  const m = /@([A-Za-z]{3})\s*(?:\/\s*(\d+))?/.exec(s);
  return m ? Math.floor(num(ch[m[1].toLowerCase()]) / Number(m[2] || 1)) : 0;
}

/** CoC 7e: half and fifth values, hit points, magic points, sanity, damage bonus, build, move, skills. */
export const coc7: Deriver = (sheet, get) => {
  const out: Record<string, any> = {};
  const ch: Record<string, number> = {};
  for (const k of COC_CHARACTERISTICS) {
    const v = get(`system.characteristics.${k}.value`);
    if (!has(v)) continue;
    ch[k] = num(v);
    out[`system.characteristics.${k}.half`] = Math.floor(ch[k] / 2);
    out[`system.characteristics.${k}.fifth`] = Math.floor(ch[k] / 5);
  }
  if (has(ch['con']) && has(ch['siz'])) out['system.attribs.hp.max'] = Math.floor((ch['con'] + ch['siz']) / 10);
  if (has(ch['pow'])) out['system.attribs.mp.max'] = Math.floor(ch['pow'] / 5);
  if (has(ch['str']) && has(ch['siz'])) {
    const { db, build } = cocDamageBuild(ch['str'] + ch['siz']);
    out['system.attribs.db.value'] = db;
    out['system.attribs.build.value'] = build;
  }
  if (has(ch['str']) && has(ch['dex']) && has(ch['siz'])) out['system.attribs.mov.value'] = cocMove(ch['str'], ch['dex'], ch['siz'], num(get('system.infos.age')) || undefined);
  // Skills: Foundry keeps them as items; AOTM sheets and Roll20 by key.
  const items = itemsOf(sheet, 'skill');
  for (const s of COC_SKILLS) {
    const names = (s.names || [s.label]).map((n) => n.toLowerCase());
    const it = items.find((i) => names.includes(String(i.name).toLowerCase()) || names.includes(String(i.system?.skillName).toLowerCase()));
    let v: number | undefined = it ? cocItemValue(it, ch) : undefined;
    const stored = get(`system.skills.${s.key}.value`);
    if (has(stored)) v = num(stored);
    // A skill the sheet doesn't list has its base value (what any investigator rolls).
    if (v === undefined && Object.keys(ch).length) v = cocBase(s.base, ch);
    if (v === undefined) continue;
    out[`system.skills.${s.key}.value`] = v;
    out[`system.skills.${s.key}.half`] = Math.floor(v / 2);
    out[`system.skills.${s.key}.fifth`] = Math.floor(v / 5);
  }
  const mythos = out['system.skills.cthulhu-mythos.value'];
  if (has(mythos)) out['system.attribs.san.max'] = 99 - num(mythos);
  for (const k of ['san', 'lck', 'hp', 'mp']) {
    const v = get(`system.attribs.${k}.value`);
    if (has(v)) {
      out[`system.attribs.${k}.half`] = Math.floor(num(v) / 2);
      out[`system.attribs.${k}.fifth`] = Math.floor(num(v) / 5);
    }
  }
  // The backstory as one list of {title, text}: Foundry's biography sections (HTML), its
  // backstory, or Roll20's fields.
  const story: { title: string; text: string }[] = [];
  const plain = (h: any) => String(h ?? '').replace(/<\/(p|div|li)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\n{3,}/g, '\n\n').trim();
  for (const b of Array.isArray(sheet?.system?.biography) ? sheet.system.biography : []) if (plain(b?.value)) story.push({ title: plain(b?.title) || 'Notes', text: plain(b.value) });
  if (plain(sheet?.system?.backstory)) story.push({ title: 'Backstory', text: plain(sheet.system.backstory) });
  if (Array.isArray(sheet?.attribs)) {
    for (const [a, title] of COC_ROLL20_STORY) {
      const v = sheet.attribs.find((x: any) => x?.name === a)?.current;
      if (plain(v)) story.push({ title, text: plain(v) });
    }
  }
  if (story.length) out['system.story'] = story;
  return out;
};

/** Roll20's CoC 7e backstory fields (attribute, title). */
export const COC_ROLL20_STORY: [string, string][] = [
  ['personal_description', 'Personal description'], ['ideaology_beliefs', 'Ideology and beliefs'], ['significant_people', 'Significant people'],
  ['meaningful_locations', 'Meaningful locations'], ['treasured_posessions', 'Treasured possessions'], ['traits', 'Traits'],
  ['injuries_scars', 'Injuries and scars'], ['phobias_manias', 'Phobias and manias'], ['tomes_spells_artifacts', 'Arcane tomes, spells and artifacts'],
  ['encounters_with_strange_entities', 'Encounters with strange entities'],
];


// ------------------------------------------------------------------------------- Fallout 2d20

/** The S.P.E.C.I.A.L. attributes: Foundry key, Roll20 attribute (its total), label. */
export const FALLOUT_ATTRIBUTES: [string, string, string][] = [
  ['str', 'strength', 'Strength'], ['per', 'perception', 'Perception'], ['end', 'endurance', 'Endurance'],
  ['cha', 'charisma', 'Charisma'], ['int', 'intelligence', 'Intelligence'], ['agi', 'agility', 'Agility'], ['luc', 'luck', 'Luck'],
];

/** The 17 skills: AOTM key, label, the attribute they roll with by default, the Roll20 name. Facts of the game. */
export const FALLOUT_SKILLS: { key: string; label: string; attr: string; r20: string }[] = [
  { key: 'athletics', label: 'Athletics', attr: 'str', r20: 'athletics' },
  { key: 'barter', label: 'Barter', attr: 'cha', r20: 'barter' },
  { key: 'big-guns', label: 'Big Guns', attr: 'end', r20: 'big_guns' },
  { key: 'energy-weapons', label: 'Energy Weapons', attr: 'per', r20: 'energy_weapons' },
  { key: 'explosives', label: 'Explosives', attr: 'per', r20: 'explosives' },
  { key: 'lockpick', label: 'Lockpick', attr: 'per', r20: 'lockpick' },
  { key: 'medicine', label: 'Medicine', attr: 'int', r20: 'medicine' },
  { key: 'melee-weapons', label: 'Melee Weapons', attr: 'str', r20: 'melee_weapons' },
  { key: 'pilot', label: 'Pilot', attr: 'per', r20: 'pilot' },
  { key: 'repair', label: 'Repair', attr: 'int', r20: 'repair' },
  { key: 'science', label: 'Science', attr: 'int', r20: 'science' },
  { key: 'small-guns', label: 'Small Guns', attr: 'agi', r20: 'small_guns' },
  { key: 'sneak', label: 'Sneak', attr: 'agi', r20: 'sneak' },
  { key: 'speech', label: 'Speech', attr: 'cha', r20: 'speech' },
  { key: 'survival', label: 'Survival', attr: 'end', r20: 'survival' },
  { key: 'throwing', label: 'Throwing', attr: 'agi', r20: 'throwing' },
  { key: 'unarmed', label: 'Unarmed', attr: 'str', r20: 'unarmed' },
];

/** Body locations of a humanoid: Foundry key, label. */
export const FALLOUT_LOCATIONS: [string, string][] = [['head', 'Head'], ['torso', 'Torso'], ['armL', 'Left arm'], ['armR', 'Right arm'], ['legL', 'Left leg'], ['legR', 'Right leg']];

const truthy = (v: any) => (typeof v === 'string' ? !['', '0', 'off', 'false', 'no'].includes(v.trim().toLowerCase()) : !!v);

/** Melee damage bonus (extra CD) from Strength: 7–8 +1, 9–10 +2, 11+ +3. */
export function falloutMelee(str: number): number {
  return str >= 11 ? 3 : str >= 9 ? 2 : str >= 7 ? 1 : 0;
}

/** XP to reach the level after `level`: (level + 1) × level / 2 × 100. */
export function falloutNextXp(level: number): number {
  return level > 0 ? ((level + 1) * level / 2) * 100 : 0;
}

/** Fallout 2d20: what Foundry computes when it loads a character, and the sheet's lists. */
export const fallout: Deriver = (sheet, get) => {
  const out: Record<string, any> = {};
  const at: Record<string, number> = {};
  for (const [k] of FALLOUT_ATTRIBUTES) {
    const v = get(`system.attributes.${k}.value`);
    if (has(v)) at[k] = num(v);
  }
  const level = has(get('system.level.value')) ? num(get('system.level.value'), 1) : 1;
  const rads = num(get('system.radiation'));
  if (has(at['end']) && has(at['luc'])) {
    out['system.health.max'] = Math.max(0, at['end'] + at['luc'] + level - 1 - rads + num(get('system.health.bonus')) + (truthy(get('system.conditions.wellRested')) ? 2 : 0));
  }
  if (has(at['agi'])) out['system.defense.value'] = (at['agi'] <= 8 ? 1 : 2) + num(get('system.defense.bonus'));
  if (has(at['per']) && has(at['agi'])) out['system.initiative.value'] = at['per'] + at['agi'] + num(get('system.initiative.bonus'));
  if (has(at['str'])) {
    out['system.meleeDamage.value'] = falloutMelee(at['str']) + num(get('system.meleeDamage.bonus'));
    out['system.carryWeight.value'] = 150 + at['str'] * 10 + num(get('system.carryWeight.mod'));
  }
  out['system.level.nextLevelXP'] = falloutNextXp(level);
  if (!has(get('system.complication'))) out['system.complication'] = 20;

  // Skills: Foundry keeps them as items (rank in system.value, system.tag); AOTM and Roll20 by key.
  const items = itemsOf(sheet, 'skill');
  for (const s of FALLOUT_SKILLS) {
    const it = items.find((i) => slug(i?.name) === s.key);
    const stored = get(`system.skills.${s.key}.value`);
    const rank = has(stored) ? num(stored) : it ? num(it.system?.value) : 0;
    const storedTag = get(`system.skills.${s.key}.tag`);
    const tag = has(storedTag) ? truthy(storedTag) : !!it?.system?.tag;
    const attr = (it?.system?.defaultAttribute && FALLOUT_ATTRIBUTES.some(([k]) => k === it.system.defaultAttribute)) ? it.system.defaultAttribute : s.attr;
    out[`system.skills.${s.key}.value`] = rank;
    out[`system.skills.${s.key}.tag`] = tag;
    out[`system.skills.${s.key}.attr`] = attr.toUpperCase();
    out[`system.skills.${s.key}.crit`] = tag ? Math.max(1, rank) : 1;
    if (has(at[attr])) out[`system.skills.${s.key}.target`] = at[attr] + rank;
  }

  // Weapons, as one list for the sheet: Foundry items or Roll20 rows (through the aliases).
  const skillOf = (name: any) => {
    const k = slug(String(name ?? '').replace(/([a-z])([A-Z])/g, '$1-$2'));
    return k ? FALLOUT_SKILLS.find((s) => s.key === k || s.r20 === k.replace(/-/g, '_')) : undefined;
  };
  const weapons: any[] = [];
  const wlist = Array.isArray(get('items.weapon')) ? get('items.weapon') : [];
  for (const w of wlist) {
    if (!w || !has(w.name)) continue;
    const sys = w.system || {};
    const sk = skillOf(sys.skill) || skillOf(sys.weaponType) || skillOf(w.weaponskill) || (sys.melee ? FALLOUT_SKILLS[7] : undefined);
    const skillTarget = sk ? out[`system.skills.${sk.key}.target`] : undefined;
    const types = sys.damage?.damageType && typeof sys.damage.damageType === 'object'
      ? Object.entries(sys.damage.damageType).filter(([, v]) => v).map(([k]) => k).join(', ')
      : String(w.weapontype ?? sys.damageType ?? '');
    const flags = (o: any) => (o && typeof o === 'object' ? Object.entries(o).filter(([, v]: any) => v?.value).map(([k, v]: any) => `${k.replace(/_x$/, '').replace(/_/g, ' ')}${v.rank > 1 || /_x$/.test(k) ? ' ' + v.rank : ''}`).join(', ') : '');
    weapons.push({
      name: String(w.name),
      skill: sk ? sk.label : String(sys.skill || w.weaponskill || ''),
      tn: has(skillTarget) ? skillTarget : '',
      crit: sk ? out[`system.skills.${sk.key}.crit`] : 1,
      damage: has(sys.damage?.rating) ? `${sys.damage.rating} CD` : String(w.weapondamage ?? ''),
      type: types,
      effects: flags(sys.damage?.damageEffect) || String(w.weaponeffects ?? ''),
      qualities: flags(sys.damage?.weaponQuality) || String(w.weaponqualities ?? ''),
      rate: has(sys.fireRate) ? String(sys.fireRate) : String(w.weaponrate ?? ''),
      range: String(sys.range ?? w.weaponrange ?? ''),
    });
    const last = weapons[weapons.length - 1];
    last.notes = [last.effects, last.qualities, last.rate !== '' ? `rate ${last.rate}` : '', last.range].filter((x) => x && String(x).trim()).join(' · ');
  }
  if (weapons.length) out['system.arsenal'] = weapons;

  // Apparel, perks, gear and what weighs.
  const all: any[] = Array.isArray(sheet?.items) ? sheet.items : [];
  const kept = (i: any) => !['skill', 'perk', 'trait', 'special_ability', 'addiction', 'disease', 'weapon_mod', 'apparel_mod', 'robot_mod'].includes(i?.type);
  let weight = 0;
  for (const i of all) if (kept(i) && !i.system?.stashed) weight += num(i.system?.weight) * (has(i.system?.quantity) ? num(i.system.quantity) : 1);
  if (all.length) out['system.carryWeight.total'] = Math.round(weight * 10) / 10;
  // Gear: what isn't a weapon, apparel, skill or perk (Foundry items, Roll20's gear and ammo rows).
  const gear: any[] = [];
  const row = (i: any) => ({ name: String(i.name), qty: has(i.system?.quantity) ? num(i.system.quantity) : 1, weight: has(i.system?.weight) ? num(i.system.weight) : '' });
  if (all.length) {
    for (const i of all) if (kept(i) && i.type !== 'weapon' && i.type !== 'apparel' && has(i?.name)) gear.push(row(i));
  } else {
    for (const p of ['items.miscellany', 'items.ammo']) {
      const v = get(p);
      if (Array.isArray(v)) for (const i of v) if (has(i?.name)) gear.push(row(i));
    }
  }
  if (gear.length) out['system.gear'] = gear;
  // Damage resistance per location: the best equipped apparel covering it, plus the base.
  const worn = itemsOf(sheet, 'apparel').filter((a) => a.system?.equipped && !a.system?.stashed);
  for (const [loc] of FALLOUT_LOCATIONS) {
    for (const t of ['physical', 'energy', 'radiation']) {
      let best = 0;
      for (const a of worn) if (a.system?.location?.[loc]) best = Math.max(best, num(a.system?.resistance?.[t]));
      out[`system.body_parts.${loc}.resistance.${t}`] = best + num(get(`system.resistance.${t}`));
    }
  }
  return out;
};

// ------------------------------------------------------------------------------- ArmaKitten

/** ArmaKitten's attributes and disciplines (the 2d20 shape its characters have: key, label). */
export const ARMAKITTEN_ATTRIBUTES: [string, string][] = [['control', 'Controllo'], ['daring', 'Audacia'], ['fitness', 'Forma fisica'], ['insight', 'Intuito'], ['presence', 'Presenza'], ['reason', 'Ragione']];
export const ARMAKITTEN_DISCIPLINES: [string, string][] = [['command', 'Comando'], ['conn', 'Guida'], ['security', 'Sicurezza'], ['engineering', 'Ingegneria'], ['science', 'Scienza'], ['medicine', 'Medicina']];

/** ArmaKitten: the roll the sheet has picked (one attribute + one discipline: the target number). */
export const armakitten: Deriver = (_sheet, get) => {
  const pick = (group: string, list: [string, string][]) => list.find(([k]) => truthy(get(`system.${group}.${k}.selected`)));
  const a = pick('attributes', ARMAKITTEN_ATTRIBUTES);
  const d = pick('disciplines', ARMAKITTEN_DISCIPLINES);
  const av = a ? num(get(`system.attributes.${a[0]}.value`)) : 0;
  const dv = d ? num(get(`system.disciplines.${d[0]}.value`)) : 0;
  return {
    'system.roll.target': av + dv,
    'system.roll.label': `${a ? `${a[1]} ${av}` : '—'} + ${d ? `${d[1]} ${dv}` : '—'} = ${av + dv}`,
  };
};

export const DERIVERS: Record<string, Deriver> = { pf1e, pf2e, coc7, fallout, armakitten, dnd5e };

/**
 * Values a system's Foundry data model computes each time it loads an actor and never stores: its
 * exports keep the template's placeholder (a 0), so on a Foundry sheet the derived value wins.
 */
const RECOMPUTED: Record<string, RegExp> = {
  fallout: /^system\.(health\.max|defense\.value|initiative\.value|meleeDamage\.value|carryWeight\.(value|total)|level\.nextLevelXP|body_parts\.\w+\.resistance\.(physical|energy|radiation))$/,
};

/** Whether the derived value of `path` wins over the stored one on this sheet (see RECOMPUTED). */
export function derivedWins(name: string | undefined, sheet: any, path: string): boolean {
  const re = name ? RECOMPUTED[name] : undefined;
  return !!re && typeof sheet?._stats?.systemId === 'string' && re.test(path);
}

/** The derived values of a sheet: template path → value (empty for an unknown deriver). */
export function derivedValues(name: string | undefined, sheet: any, get?: Get): Record<string, any> {
  const d = name ? DERIVERS[name] : undefined;
  if (!d || !sheet || typeof sheet !== 'object') return {};
  try {
    return d(sheet, get || ((p) => getPath(sheet, p)));
  } catch {
    return {};
  }
}

/**
 * A copy of `sheet` with derived values written where it has none (or where the system always
 * recomputes them, see RECOMPUTED), for `paths` (all when absent), and the parents of `ensure` created: what the live table writes needs a place.
 * Never for a Roll20 sheet (attributes, not paths).
 */
export function materialize(name: string | undefined, sheet: any, paths?: string[], ensure: string[] = []): any {
  if (!sheet || Array.isArray(sheet.attribs)) return sheet;
  const values = derivedValues(name, sheet);
  const want = (paths || Object.keys(values)).filter((p) => has(values[p]) && (!has(getPath(sheet, p)) || derivedWins(name, sheet, p)));
  const parents = ensure.filter((p) => typeof p === 'string' && !p.startsWith('@') && p.includes('.') && getPath(sheet, p.split('.').slice(0, -1).join('.')) === undefined);
  if (!want.length && !parents.length) return sheet;
  const out = structuredClone(sheet);
  for (const p of want) setPath(out, p, values[p]);
  for (const p of parents) {
    const parent = p.split('.').slice(0, -1).join('.');
    if (getPath(out, parent) === undefined) setPath(out, parent, {});
  }
  return out;
}
