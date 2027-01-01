// PF1e (the PRD's Core Rulebook, OGL 1.0a): the data the generator bakes, point buy, racial modifiers, a Human
// Fighter 1 made with a point buy of 20 and taken to 5 (feats, the ability increase at 4), an Elf Wizard 1 (school,
// opposition schools, the spellbook) taken to Wizard 3 / Rogue 3 and into the Arcane Trickster (requirements,
// prestige saves, spells advanced), a Fighter 1 / Wizard 5 into the Eldritch Knight, the undo, the derived numbers.
import { derivedValues } from '../derive';
import {
  CreationChoices, LevelChoices, Pf1Data, abilitiesOk, applyLevel, bonusFeatOptions, buildCharacter, castersOf, checkReq, classLevelsOf, featState, freshChoices, freshCreation,
  kitItems, levelUpPlan, missing, pointBuy, racialScores, ranksBudget, reqContext, reviewNumbers, spellsPerDay, undoLabel, undoLevelUp,
} from './pf1e-rules';
import core from '../../assets/templates/pf1e/character/data/core.json';
import classes from '../../assets/templates/pf1e/character/data/classes.json';
import feats from '../../assets/templates/pf1e/character/data/feats.json';
import spells from '../../assets/templates/pf1e/character/data/spells.json';
import equipment from '../../assets/templates/pf1e/character/data/equipment.json';
import template from '../../assets/templates/pf1e/character/template.json';

const data = { core, classes, feats, spells, equipment } as unknown as Pf1Data;
const d = (s: any) => derivedValues('pf1e', s);
const saves = (s: any) => ['fort', 'ref', 'will'].map((k) => d(s)[`system.attributes.savingThrows.${k}.total`]);

/** One level in `key`: the average, and the choices `f` makes on the plan; nothing may be missing. */
function up(sheet: any, key: string, f: (p: any, ch: LevelChoices) => void = () => {}) {
  const plan = levelUpPlan(sheet, data, key)!;
  expect(plan).withContext(key).toBeTruthy();
  const ch = freshChoices();
  if (plan.favored) ch.fcb = 'hp';
  f(plan, ch);
  // ranks: whatever is left goes to the class's first skills
  let left = ranksBudget(plan, ch).left;
  for (const k of plan.classSkills) { if (left <= 0) break; if (Number(sheet.system?.skills?.[k]?.rank || 0) + (ch.ranks[k] || 0) < plan.maxRanks) { ch.ranks[k] = (ch.ranks[k] || 0) + 1; left--; } }
  const todo = missing(plan, ch, sheet, data);
  expect(todo).withContext(`${key} ${plan.classLevel}: ${JSON.stringify(todo)}`).toEqual({});
  return { plan, sheet: applyLevel(sheet, plan, ch, data, { lang: 'en' }) };
}

function humanFighter(): any {
  const cr: CreationChoices = { ...freshCreation(), name: 'Brannoc', race: 'human', flex: 'str', cls: 'fighter', favored: ['fighter'], alignment: 'ln', method: 'points', pool: 20, equipment: 'kit' };
  cr.points = { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 };
  const base = buildCharacter(template, { ...cr, level: freshChoices() }, data);
  const plan = levelUpPlan({ ...base, items: base.items.filter((i: any) => i.type !== 'class') }, data, 'fighter', { race: data.core.races.find((r) => r.key === 'human'), favored: ['fighter'] });
  void plan;
  cr.level = { ...freshChoices(), fcb: 'skill', feats: ['Power Attack', 'Weapon Focus'], bonus: ['Cleave'], details: { 'Weapon Focus': 'longsword' }, ranks: { clm: 1, int: 1, rid: 1, swm: 1 } };
  return { cr, sheet: buildCharacter(template, cr, data) };
}

describe('PF1e data (pf1e-prd-ontorag)', () => {
  it('has the 7 races, 11 core and 10 prestige classes, the skills, feats and spells', () => {
    expect(data.core.races.map((r) => r.key).sort()).toEqual(['dwarf', 'elf', 'gnome', 'half-elf', 'half-orc', 'halfling', 'human']);
    expect(data.classes.filter((c) => c.cat === 'core').length).toBe(11);
    expect(data.classes.filter((c) => c.cat === 'prestige').map((c) => c.key)).toContain('chronicler');
    expect(data.core.skills.length).toBe(35);
    expect(data.feats.length).toBe(175);
    expect(data.spells.filter((s) => s.levels['wizard'] === 0).length).toBe(20);
    expect(JSON.stringify(data)).not.toMatch(/Golarion|Pathfinder|Paizo|Iomedae|Desna|Valeros|Ezren/);
  });
  it('point buy: the PRD table and pools; racial modifiers and the flexible +2', () => {
    expect(data.core.pointBuy.pools.map((p) => p.n)).toEqual([10, 15, 20, 25]);
    expect(pointBuy({ str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, data.core.pointBuy.costs, 20)).toEqual({ spent: 20, left: 0, ok: true });
    expect(pointBuy({ str: 18, dex: 18, con: 10, int: 10, wis: 10, cha: 10 }, data.core.pointBuy.costs, 20).ok).toBeFalse();
    const elf = data.core.races.find((r) => r.key === 'elf')!;
    expect(racialScores({ str: 10, dex: 14, con: 12, int: 16, wis: 10, cha: 10 }, elf)).toEqual({ str: 10, dex: 16, con: 10, int: 18, wis: 10, cha: 10 });
    const human = data.core.races.find((r) => r.key === 'human')!;
    expect(racialScores({ str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, human, 'str')['str']).toBe(18);
    expect(data.core.races.find((r) => r.key === 'dwarf')!.steady).toBeTrue();
  });
  it('the class tables: prestige saves (level + 1)/2 and (level + 1)/3, spells per day, advancing casting', () => {
    const ek = data.classes.find((c) => c.key === 'eldritch-knight')!;
    expect([ek.saves['fort'], ek.saves['ref'], ek.advance!.levels]).toEqual(['high', 'low', [2, 3, 4, 5, 6, 7, 8, 9, 10]]);
    const wiz = data.classes.find((c) => c.key === 'wizard')!;
    expect(spellsPerDay(wiz.casting!, 1, 18)).toEqual([3, 2, -1, -1, -1, -1, -1, -1, -1, -1]);
    expect(spellsPerDay(wiz.casting!, 1, 18, { school: true }).slice(0, 2)).toEqual([3, 3]);
    const sor = data.classes.find((c) => c.key === 'sorcerer')!;
    expect([sor.casting!.kind, sor.casting!.atWill0, sor.casting!.known![0].slice(0, 2)]).toEqual(['spontaneous', true, [4, 2]]);
    expect(data.classes.find((c) => c.key === 'paladin')!.align.ok).toEqual(['lg']);
    expect(data.classes.find((c) => c.key === 'barbarian')!.align.ok).not.toContain('ln');
  });
});

describe('PF1e creation', () => {
  it('a Human Fighter 1 from a point buy of 20: HP at the maximum, BAB, saves, three feats, the kit', () => {
    const { cr, sheet } = humanFighter();
    expect(abilitiesOk(cr, data)).toBeTrue();
    expect(sheet.system.abilities.str.value).toBe(18);
    const v = d(sheet);
    // 10 (the d10 at its highest) + 2 (Con 14)
    expect(v['system.attributes.hp.max']).toBe(12);
    expect(sheet.system.attributes.hp.value).toBe(12);
    expect(v['system.attributes.bab.total']).toBe(1);
    expect(saves(sheet)).toEqual([4, 2, 1]);
    expect(sheet.items.filter((i: any) => i.type === 'feat' && i.system.subType === 'feat').map((i: any) => i.name)).toEqual(['Power Attack', 'Weapon Focus (longsword)', 'Cleave']);
    // scale mail (+5, max Dex 3, ACP 4) and a heavy wooden shield (+2, ACP 2); medium armour: 20 ft.
    expect(v['system.attributes.ac.normal.total']).toBe(19);
    expect(v['system.attributes.speed.land.total']).toBe(20);
    expect(v['system.attributes.cmb.total']).toBe(5);
    expect(v['system.attributes.cmd.total']).toBe(17);
    // Climb: 1 rank + 3 (class skill) + 4 (Str) − 6 (armour check penalty)
    expect(v['system.skills.clm.mod']).toBe(2);
    expect(v['system.aotm.skills.dev']).toContain('trained only');
    const kit = kitItems(data.classes.find((c) => c.key === 'fighter')!, data);
    expect(kit.cost).toBeLessThanOrEqual(175);
    expect(sheet.system.currency.gp).toBe(Math.floor(kit.left));
    expect(v['system.aotm.classText']).toBe('Fighter 1');
    expect(v['system.aotm.favoredText']).toBe('Fighter');
  });
  it('an Elf Wizard 1: school and opposition schools, the spellbook (every cantrip but the opposition\'s, 3 + Int)', () => {
    const cr: CreationChoices = { ...freshCreation(), name: 'Ilyrien', race: 'elf', cls: 'wizard', favored: ['wizard'], alignment: 'cn', method: 'points', pool: 20, equipment: 'gold', gold: 70 };
    cr.points = { str: 8, dex: 14, con: 14, int: 17, wis: 10, cha: 10 };
    const base = buildCharacter(template, { ...cr, level: freshChoices() }, data);
    const plan = levelUpPlan({ ...base, items: base.items.filter((i: any) => i.type !== 'class') }, data, 'wizard', { favored: ['wizard'] })!;
    expect(plan.spellbook).toBe(7); // Int 19: +4
    expect(plan.choices.map((c) => c.id)).toEqual(['school', 'opposition', 'bond']);
    const book = data.spells.filter((s) => s.levels['wizard'] === 1).slice(0, 7).map((s) => s.name);
    cr.level = { ...freshChoices(), fcb: 'hp', feats: ['Toughness'], picks: { school: ['evocation'], opposition: ['enchantment', 'necromancy'], bond: ['Familiar'] }, spells: { book }, ranks: { kar: 1, spl: 1, lin: 1, kpl: 1, khi: 1, kre: 1 } };
    const ch = cr.level;
    expect(missing(plan, ch, base, data)).toEqual({});
    const sheet = buildCharacter(template, cr, data);
    const spellsIn = sheet.items.filter((i: any) => i.type === 'spell');
    expect(spellsIn.filter((s: any) => s.system.level === 0).length).toBe(data.spells.filter((s) => s.levels['wizard'] === 0 && !['enchantment', 'necromancy'].includes(s.school)).length);
    expect(spellsIn.filter((s: any) => s.system.level === 1).length).toBe(7);
    const v = d(sheet);
    // 6 + 1 (Con 12 after the elf's −2) + 1 (favoured class) + 3 (Toughness)
    expect(v['system.attributes.hp.max']).toBe(11);
    // 3 cantrips, 1 + 1 (Int 19) + 1 (the evocation school slot)
    expect([v['system.attributes.spells.spellbooks.primary.spells.spell0.max'], v['system.attributes.spells.spellbooks.primary.spells.spell1.max']]).toEqual([3, 3]);
    expect(v['system.aotm.spellText']).toBe('Wizard (CL 1): 0: 3 · 1: 2+1');
    expect(v['system.skills.per.mod']).toBe(2); // Keen Senses +2, Wis 10
  });
});

describe('PF1e level-up', () => {
  it('a Fighter from 1 to 5: bonus feats, the general feat at 3 and 5, +1 Strength at 4, BAB and saves', () => {
    let { sheet } = humanFighter();
    const pick = (names: string[]) => (p: any, ch: LevelChoices) => { if (p.feats) ch.feats = [names[0]]; if (p.bonusFeat) ch.bonus = [names[names.length - 1]]; if (p.abilityIncrease) ch.ability = 'str'; };
    ({ sheet } = up(sheet, 'fighter', pick(['Dodge'])));
    expect(d(sheet)['system.attributes.bab.total']).toBe(2);
    ({ sheet } = up(sheet, 'fighter', pick(['Iron Will'])));
    let r = up(sheet, 'fighter', pick(['Great Fortitude']));
    expect([r.plan.abilityIncrease, r.plan.feats, r.plan.bonusFeat]).toEqual([true, 0, true]);
    sheet = r.sheet;
    expect(sheet.system.abilities.str.value).toBe(19);
    r = up(sheet, 'fighter', pick(['Improved Initiative', 'Lightning Reflexes']));
    sheet = r.sheet;
    const v = d(sheet);
    expect([v['system.details.level.value'], v['system.attributes.bab.total']]).toEqual([5, 5]);
    // Fort 2 + 5/2 + Con 2 + Great Fortitude 2; Ref 1 + Dex 2; Will 1 + Wis 1 + Iron Will 2
    expect(saves(sheet)).toEqual([8, 3, 4]);
    // 12 + 4 levels × (6 + 2) + 4 favoured-class... (the first level went to a skill): hit points
    expect(v['system.attributes.hp.max']).toBe(12 + 4 * 8 + 4);
    expect(undoLabel(sheet)).toBe('Fighter 5');
    expect(classLevelsOf(undoLevelUp(sheet)!)[0].level).toBe(4);
    expect(reviewNumbers(undoLevelUp(sheet), sheet).find((x) => x.key === 'bab')).toEqual({ key: 'bab', before: 4, after: 5 });
  });

  it('feat prerequisites: Cleave needs Power Attack and Str 13; a weapon feat its weapon', () => {
    const { sheet } = humanFighter();
    const x = reqContext(sheet, data);
    const f = (n: string) => data.feats.find((y) => y.name === n)!;
    expect(featState(f('Cleave'), x, []).ok).toBeTrue();
    expect(featState(f('Great Cleave'), x, []).unmet.map((c) => c.k)).toEqual(['bab']);
    expect(featState(f('Spring Attack'), x, []).unmet.map((c) => c.k)).toEqual(['feat', 'feat', 'bab']);
    expect(featState(f('Power Attack'), x, ['Power Attack']).taken).toBeTrue();
    expect(featState(f('Weapon Focus'), x, ['Weapon Focus (longsword)']).taken).toBeFalse();
    const plan = levelUpPlan(sheet, data, 'fighter')!;
    expect(bonusFeatOptions(plan, data, sheet, freshChoices()).names).toContain('Dodge');
    expect(bonusFeatOptions(plan, data, sheet, freshChoices()).names).not.toContain('Toughness');
  });

  it('an Elf Wizard 3 / Rogue 3 enters the Arcane Trickster: its requirements, (L + 1)/2 saves, its spells advance the wizard', () => {
    const cr: CreationChoices = { ...freshCreation(), name: 'Ilyrien', race: 'elf', cls: 'wizard', favored: ['wizard'], alignment: 'cn', method: 'points', pool: 20, equipment: 'gold', gold: 70 };
    cr.points = { str: 8, dex: 14, con: 14, int: 17, wis: 10, cha: 10 };
    cr.level = { ...freshChoices(), fcb: 'skill', feats: ['Combat Casting'], picks: { school: ['universalist'], opposition: [], bond: ['Bonded object'] }, spells: { book: ['Mage Armor', 'Magic Missile', 'Shield', 'Sleep', 'Grease', 'Color Spray', 'Silent Image'] } };
    cr.level.ranks = { dev: 1, esc: 1, kar: 1, spl: 1, lin: 1, kpl: 1, khi: 1, kre: 1 };
    let sheet = buildCharacter(template, cr, data);
    const trickster = (p: any, ch: LevelChoices) => {
      for (const k of ['dev', 'esc', 'kar']) if (Number(sheet.system.skills?.[k]?.rank || 0) < p.maxRanks) ch.ranks[k] = 1;
      if (p.feats) ch.feats = [p.charLevel === 3 ? 'Dodge' : 'Iron Will'];
      if (p.abilityIncrease) ch.ability = 'int';
      if (p.spellbook) ch.spells['book'] = data.spells.filter((s) => s.levels['wizard'] === (p.spellbookMax >= 2 ? 2 : 1) && s.name !== 'Magic Missile').slice(0, 2).map((s) => s.name);
      for (const c of p.choices) ch.picks[c.id] = [c.options[0].key];
    };
    ({ sheet } = up(sheet, 'wizard', trickster));
    ({ sheet } = up(sheet, 'wizard', trickster));
    expect(castersOf(sheet, data)[0].maxLevel).toBe(2);
    let r = up(sheet, 'rogue', trickster);
    expect([r.plan.newClass, r.plan.favored]).toEqual([true, false]);
    sheet = r.sheet;
    ({ sheet } = up(sheet, 'rogue', trickster));
    // not yet: sneak attack +1d6 only
    let at = levelUpPlan(sheet, data, 'arcane-trickster')!;
    expect(at.req!.ok).toBeFalse();
    ({ sheet } = up(sheet, 'rogue', trickster));
    // Mage Hand: a cantrip of the spellbook
    expect(sheet.items.some((i: any) => i.type === 'spell' && i.name === 'Mage Hand')).toBeTrue();
    at = levelUpPlan(sheet, data, 'arcane-trickster')!;
    expect(at.req).withContext(JSON.stringify(at.req)).toEqual({ ok: true, unmet: [], ask: [] });
    const before = saves(sheet);
    r = up(sheet, 'arcane-trickster', (p, ch) => { ch.advances = 'wizard'; trickster(p, ch); });
    sheet = r.sheet;
    // Arcane Trickster 1: Fort (1+1)/3 = 0, Ref and Will (1+1)/2 = 1
    expect(saves(sheet).map((n, i) => n - before[i])).toEqual([0, 1, 1]);
    // its level adds a wizard caster level: Wizard 3 casts as a 4th-level wizard
    const w = castersOf(sheet, data).find((c) => c.key === 'wizard')!;
    expect([w.level, w.cl]).toEqual([4, 4]);
    expect(d(sheet)['system.aotm.classText']).toBe('Wizard 3 / Rogue 3 / Arcane Trickster 1');
  });

  it('a Fighter 1 / Wizard 5 may enter the Eldritch Knight (martial weapons, 3rd-level arcane spells); a Wizard 6 may not', () => {
    let { sheet } = humanFighter();
    const wiz = (p: any, ch: LevelChoices) => {
      if (p.feats) ch.feats = ['Iron Will', 'Combat Casting', 'Toughness'].filter((f) => !sheet.items.some((i: any) => i.name === f)).slice(0, 1);
      if (p.bonusFeat) ch.bonus = [bonusFeatOptions(p, data, sheet, ch).names[0]];
      if (p.abilityIncrease) ch.ability = 'int';
      for (const c of p.choices) ch.picks[c.id] = c.kind === 'opposition' ? [] : [c.options[c.options.length - 1].key];
      if (p.spellbook) ch.spells['book'] = data.spells.filter((s) => s.levels['wizard'] !== undefined && s.levels['wizard'] >= 1 && s.levels['wizard'] <= p.spellbookMax && !sheet.items.some((i: any) => i.name === s.name)).slice(0, p.spellbook).map((s) => s.name);
    };
    for (let i = 0; i < 5; i++) { const r = up(sheet, 'wizard', wiz); sheet = r.sheet; if (i === 0) { const ch = r.plan.choices.find((c: any) => c.kind === 'school'); expect(ch).toBeTruthy(); } }
    const ek = levelUpPlan(sheet, data, 'eldritch-knight')!;
    expect(ek.req!.ok).withContext(JSON.stringify(ek.req)).toBeTrue();
    const before = saves(sheet);
    const r = up(sheet, 'eldritch-knight', (p, ch) => { ch.bonus = ['Dodge']; if (p.feats) ch.feats = ['Lightning Reflexes']; });
    // EK 1: Fort (1+1)/2 = 1, Ref (1+1)/3 = 0 (+2 Lightning Reflexes), Will 0
    expect(saves(r.sheet).map((n, i) => n - before[i])).toEqual([1, 2, 0]);
    const pureWizard = { ...sheet, items: sheet.items.filter((i: any) => !(i.type === 'class' && i.name === 'Fighter')) };
    expect(checkReq(data.classes.find((c) => c.key === 'eldritch-knight')!.req, reqContext(pureWizard, data)).unmet.map((c) => c.k)).toEqual(['martial']);
  });
});

describe('PF1e words', () => {
  it('every string in English and Italian; no Product Identity in the words', async () => {
    const { PF1_EN, PF1_IT } = await import('./pf1e-strings');
    expect(Object.keys(PF1_IT).sort()).toEqual(Object.keys(PF1_EN).sort());
    for (const [k, v] of Object.entries({ ...PF1_EN, ...PF1_IT })) expect(v).withContext(k).not.toMatch(/Pathfinder|Golarion|Paizo (?!Inc\.)/);
  });
});

describe('PF1e sheet', () => {
  it('labels in English and Italian; the 34 conditions; every rank slot is a field of the page', async () => {
    const { readFileSync } = await import('node:fs');
    const html = readFileSync('src/assets/templates/pf1e/character/sheet.html', 'utf8');
    const rules = JSON.parse(readFileSync('src/assets/templates/pf1e/rules.json', 'utf8'));
    expect(html.match(/class="l-it"/g)!.length).toBe(html.match(/class="l-en"/g)!.length);
    expect(html.match(/<charsheet-toggle class="l-en"/g)!.length).toBe(34);
    const fields = new Set([...html.matchAll(/field="([^"]+)"/g)].map((m) => m[1]));
    for (const s of rules.slots.filter((x: any) => x.id.startsWith('ranks.') || x.id.startsWith('conditions.'))) expect(fields.has(s.at.aotm)).withContext(s.id).toBeTrue();
    expect(rules.slots.filter((x: any) => x.id.startsWith('ranks.')).length).toBe(35);
    for (const id of ['values.cmd', 'values.speed', 'values.bab', 'values.classes', 'values.favored-class', 'values.spells-per-day', 'tracks.spells-1', 'conditions.flat-footed', 'conditions.energy-drained']) expect(rules.slots.some((x: any) => x.id === id)).withContext(id).toBeTrue();
  });
});
