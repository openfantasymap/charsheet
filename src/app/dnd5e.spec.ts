// 5e (SRD 5.2): the numbers the sheet works out (derive-dnd5e.ts), the wizard's rules (ability
// scores, increases, picks), its data files, and two characters made end to end (a Fighter and a
// Wizard) through the creation service, as the wizard makes them.
import { readFileSync } from 'node:fs';
import { of } from 'rxjs';
import { derivedValues } from './derive';
import { casterLevel, DND5E_SKILLS, proficiencyBonus, slotsAt } from './derive-dnd5e';
import { abilityMod, assignOk, assignedScores, describeRoll, finalScores, increasesOk, localize, parseDice, pickOk, pointCost, rollFormula } from './char-creation/creation-rules';
import { evaluate } from './roll-eval';
import { rollLine } from './rollable/roll-line';
import { getPath, setPath } from './field-path';
import { CharacterCreationService } from './character-creation.service';
import { loadLang, setLang } from './i18n/i18n';
import creation from '../assets/templates/dnd5e/character/creation.json';
import template from '../assets/templates/dnd5e/character/template.json';
import classes from '../assets/templates/dnd5e/character/data/classes.json';
import backgrounds from '../assets/templates/dnd5e/character/data/backgrounds.json';
import species from '../assets/templates/dnd5e/character/data/species.json';
import spells from '../assets/templates/dnd5e/character/data/spells.json';
import rules from '../assets/templates/dnd5e/rules.json';

// Italian loads on demand (i18n.ts loadLang); these specs read it.
beforeAll(() => loadLang('it'));

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const ABIL = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const SKILLS = DND5E_SKILLS.map((s) => s[0]);
const d = (sheet: any) => derivedValues('dnd5e', sheet);
const scores = (v: number[]) => Object.fromEntries(ABIL.map((k, i) => [k, { value: v[i], proficient: 0 }]));
const dice = (...faces: number[]) => () => faces.shift()!;

describe('5e derived numbers (SRD 5.2)', () => {
  it('proficiency bonus by level, caster levels and spell slots', () => {
    expect([1, 4, 5, 8, 9, 12, 13, 16, 17, 20].map(proficiencyBonus)).toEqual([2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
    expect(slotsAt(1)).toEqual([2]);
    expect(slotsAt(3)).toEqual([4, 2]);
    expect(slotsAt(20)).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
    // 2024 half casters: half their level, rounded up (a level 1 paladin has 2 slots)
    expect(casterLevel([{ progression: 'half', levels: 1 }])).toBe(1);
    expect(casterLevel([{ progression: 'half', levels: 5 }])).toBe(3);
    expect(casterLevel([{ progression: 'full', levels: 3 }, { progression: 'half', levels: 3 }])).toBe(5);
    expect(casterLevel([{ progression: 'pact', levels: 5 }, { progression: 'none', levels: 2 }])).toBe(0);
  });

  it('a level 1 Fighter: modifiers, saves, skills, passive Perception, AC with armour and Defense, HP, initiative, attacks', () => {
    const sheet: any = {
      system: { abilities: scores([17, 14, 15, 8, 10, 12]), skills: { ath: { value: 1 }, prc: { value: 1 } }, attributes: { movement: { walk: 30 } } },
      items: [
        { type: 'class', name: 'Fighter', system: { levels: 1, hd: { denomination: 'd10' }, spellcasting: { progression: 'none' } } },
        { type: 'equipment', name: 'Chain Mail', system: { type: { value: 'heavy' }, armor: { value: 16, dex: 0 }, equipped: true } },
        { type: 'feat', name: 'Defense', system: {} },
        { type: 'weapon', name: 'Greatsword', system: { type: { value: 'martialM' }, damage: { base: { number: 2, denomination: 6, types: ['slashing'] } }, properties: ['hvy', 'two'], mastery: 'Graze' } },
        { type: 'weapon', name: 'Javelin', system: { type: { value: 'simpleM' }, damage: { base: { number: 1, denomination: 6, types: ['piercing'] } }, properties: ['thr'], quantity: 8, range: { value: 30, long: 120 } } },
      ],
    };
    sheet.system.abilities.str.proficient = 1;
    sheet.system.abilities.con.proficient = 1;
    const v = d(sheet);
    expect(v['system.attributes.prof']).toBe(2);
    expect(ABIL.map((k) => v[`system.abilities.${k}.mod`])).toEqual([3, 2, 2, -1, 0, 1]);
    expect(v['system.abilities.str.save']).toBe(5);
    expect(v['system.abilities.dex.save']).toBe(2);
    expect(v['system.abilities.con.save']).toBe(4);
    expect(v['system.skills.ath.total']).toBe(5);
    expect(v['system.skills.acr.total']).toBe(2);
    expect(v['system.skills.prc.passive']).toBe(12);
    expect(v['system.attributes.ac.value']).toBe(17); // chain mail 16 (no Dex), Defense +1
    expect(v['system.attributes.hp.max']).toBe(12); // d10 max + Con +2
    expect(v['system.attributes.init.total']).toBe(2);
    expect(v['system.attributes.hd.text']).toBe('1d10');
    const [gs, jav, fist] = v['system.aotm.attacks'];
    expect([gs.name, gs.hit, gs.damage]).toEqual(['Greatsword', 5, '2d6+3']);
    expect(jav.notes).toContain('30/120 ft');
    expect([fist.name, fist.hit, fist.damage, fist.damageText]).toEqual(['Unarmed Strike', 5, '', '4 bludgeoning']);
    expect(v['system.spells.spell1.max']).toBeUndefined();
    expect(v['system.aotm.slots']).toEqual([]);
    // a stored value always wins: the sheet works these out only where nothing is stored
    expect(SKILLS.length).toBe(18);
  });

  it('a level 1 Wizard: spell save DC, spell attack, slots; AC without armour; Alert adds to initiative', () => {
    const sheet: any = {
      system: { abilities: scores([8, 14, 14, 17, 12, 10]), attributes: { spellcasting: 'int' } },
      items: [{ type: 'class', name: 'Wizard', system: { levels: 1, hd: { denomination: 'd6' }, spellcasting: { progression: 'full', ability: 'int' } } },
        { type: 'feat', name: 'Alert', system: {} }, { type: 'spell', name: 'Fire Bolt', system: { level: 0 } }, { type: 'spell', name: 'Magic Missile', system: { level: 1, preparation: { mode: 'prepared', prepared: true } } }],
    };
    const v = d(sheet);
    expect(v['system.attributes.ac.value']).toBe(12);
    expect(v['system.attributes.hp.max']).toBe(8);
    expect(v['system.attributes.spell.dc']).toBe(13);
    expect(v['system.attributes.spell.attack']).toBe(5);
    expect(v['system.spells.spell1.max']).toBe(2);
    expect(v['system.spells.spell2.max']).toBe(0);
    expect(v['system.attributes.init.total']).toBe(4);
    expect(v['system.aotm.spellList'].map((s: any) => [s.name, s.levelEn, s.always])).toEqual([['Fire Bolt', 'Cantrip', true], ['Magic Missile', 'Level 1', false]]);
    expect(v['system.aotm.slots']).toEqual([{ level: 1, key: 'spell1', max: 2 }]);
  });

  it('Unarmored Defense, shields, Dwarven Toughness, a Warlock\'s pact slots, expertise, Exhaustion', () => {
    const barb: any = { system: { abilities: scores([16, 14, 16, 8, 10, 8]) }, items: [{ type: 'class', name: 'Barbarian', system: { levels: 1, hd: { denomination: 'd12' } } }, { type: 'race', name: 'Dwarf', system: {} }] };
    expect(d(barb)['system.attributes.ac.value']).toBe(15);
    expect(d(barb)['system.attributes.hp.max']).toBe(16); // 12 + 3 + 1 (Dwarven Toughness)
    barb.items.push({ type: 'equipment', name: 'Shield', system: { type: { value: 'shield' }, armor: { value: 2 }, equipped: true } });
    expect(d(barb)['system.attributes.ac.value']).toBe(17);
    const monk: any = { system: { abilities: scores([10, 16, 12, 10, 14, 8]) }, items: [{ type: 'class', name: 'Monk', system: { levels: 1, hd: { denomination: 'd8' } } }] };
    expect(d(monk)['system.attributes.ac.value']).toBe(15);
    const unarmed = d(monk)['system.aotm.attacks'].find((a: any) => a.unarmed);
    expect([unarmed.hit, unarmed.damage]).toEqual([5, '1d6+3']);
    const lock: any = { system: { abilities: scores([8, 14, 14, 10, 12, 16]) }, items: [{ type: 'class', name: 'Warlock', system: { levels: 3, hd: { denomination: 'd8' }, spellcasting: { progression: 'pact', ability: 'cha' } } }] };
    const lv = d(lock);
    expect([lv['system.spells.pact.max'], lv['system.spells.pact.level'], lv['system.spells.spell1.max']]).toEqual([2, 2, undefined]);
    expect(lv['system.attributes.hp.max']).toBe(8 + 2 + 2 * (5 + 2));
    const rogue: any = { system: { abilities: scores([10, 16, 12, 10, 10, 10]), skills: { ste: { value: 1, expertise: true }, slt: { value: 2, expertise: false }, acr: { value: 2 } }, attributes: { exhaustion: 2, movement: { walk: 30 } } }, items: [] };
    const rv = d(rogue);
    expect(rv['system.skills.ste.total']).toBe(3 + 4);
    expect(rv['system.skills.ste.expertise']).toBeTrue();
    expect(rv['system.skills.slt.total']).toBe(3 + 2); // the switch turned expertise off
    expect(rv['system.skills.acr.total']).toBe(3 + 4); // Foundry's 2
    expect(rv['system.aotm.roll.d20']).toBe(-4);
    expect(rv['system.aotm.speedNow']).toBe(20);
  });

  it('a character synced from D&D Beyond: its stored numbers stand; classes without a die, the species as words', () => {
    const sheet: any = {
      system: { abilities: scores([16, 12, 14, 10, 13, 8]), attributes: { hp: { value: 20, max: 28 }, ac: { value: 18 }, prof: 2 }, details: { race: 'Hill Dwarf' } },
      items: [{ _id: 'ddbclass0', name: 'Fighter', type: 'class', system: { levels: 3 } }], ddb: { source: 'ddb', id: '12345678', sync: true },
    };
    const v = d(sheet);
    expect(v['system.attributes.hd.text']).toBe('');
    expect(v['system.attributes.hp.max']).toBeUndefined();
    expect(v['system.aotm.speciesName']).toBe('Hill Dwarf');
    expect(v['system.abilities.str.mod']).toBe(3);
    expect(v['system.attributes.prof']).toBe(2);
  });

  it('nothing is made up for a sheet with no scores (a Roll20 import reads its own)', () => {
    const v = d({ attribs: [{ name: 'strength', current: '15' }] });
    expect(v['system.abilities.str.mod']).toBeUndefined();
    expect(v['system.attributes.ac.value']).toBeUndefined();
    expect(v['system.aotm.attacks']).toBeUndefined();
  });

  it('d20 rolls: advantage keeps the first die (the higher), the line says so; a damage roll adds its modifier', () => {
    const r: any = { value: 21, rolls: [{ value: 17 }, { value: 4 }], keep: 'advantage: 4, 17' };
    r.results = evaluate(rules.rules.roll.default as any, r, 5);
    expect(r.results.total).toBe(22);
    expect(rollLine(rules.rules.roll.default as any, r, 'Athletics')).toBe('Athletics: Rolled 17 + 5 = 22 (advantage: 4, 17)');
    const dmg: any = { value: 8, modifier: 3, rolls: [{ value: 5 }] };
    dmg.results = evaluate({ mode: 'sum' }, dmg, 0);
    expect(dmg.results.total).toBe(8);
    expect(rollLine({ mode: 'sum' }, dmg)).toBe('Rolled 8 (5 + 3)');
  });
});

describe('5e wizard rules', () => {
  it('ability scores: 4d6 keep the highest three, point cost 27, the standard array, background increases and the cap', () => {
    expect(parseDice('4d6kh3')).toEqual({ n: 4, sides: 6, plus: 0, times: 1, keep: 3 });
    expect(rollFormula('4d6kh3', dice(1, 5, 6, 3))!.value).toBe(14);
    expect(describeRoll('4d6kh3', [1, 5, 6, 3], 14)).toBe('4d6: 6 + 5 + 3 (1 ✕) → 14');
    const costs = (creation as any).steps.abilities.methods.pointBuy.costs;
    expect(pointCost({ str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 }, ABIL, costs, 27)).toEqual({ spent: 27, left: 0, ok: true });
    expect(pointCost({ str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }, ABIL, costs, 27)).toEqual({ spent: 27, left: 0, ok: true });
    expect(pointCost({ str: 15, dex: 15, con: 15, int: 9, wis: 8, cha: 8 }, ABIL, costs, 27).ok).toBeFalse();
    expect(pointCost({ str: 16, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }, ABIL, costs, 27).ok).toBeFalse(); // 16 is not in the table
    const pool = [15, 14, 13, 12, 10, 8];
    const assign = { str: 0, dex: 1, con: 2, int: 5, wis: 4, cha: 3 };
    expect(assignOk(assign, pool, ABIL)).toBeTrue();
    expect(assignOk({ ...assign, cha: 0 }, pool, ABIL)).toBeFalse();
    expect(assignOk({ str: 0 }, pool, ABIL)).toBeFalse();
    const base = assignedScores(assign, pool, ABIL);
    expect(base).toEqual({ str: 15, dex: 14, con: 13, int: 8, wis: 10, cha: 12 });
    const pats = [[2, 1], [1, 1, 1]];
    expect(increasesOk({ str: 2, con: 1 }, ['str', 'dex', 'con'], pats, base, 20)).toBeTrue();
    expect(increasesOk({ str: 1, dex: 1, con: 1 }, ['str', 'dex', 'con'], pats, base, 20)).toBeTrue();
    expect(increasesOk({ str: 2, int: 1 }, ['str', 'dex', 'con'], pats, base, 20)).toBeFalse(); // not the background's
    expect(increasesOk({ str: 2, con: 2 }, ['str', 'dex', 'con'], pats, base, 20)).toBeFalse();
    expect(increasesOk({ str: 2 }, ['str', 'dex', 'con'], pats, base, 20)).toBeFalse();
    expect(increasesOk({ str: 2, con: 1 }, ['str', 'dex', 'con'], pats, { ...base, str: 19 }, 20)).toBeFalse(); // above 20
    expect(finalScores(base, { str: 2, con: 1 }, ABIL, 20)).toEqual({ str: 17, dex: 14, con: 14, int: 8, wis: 10, cha: 12 });
    expect([3, 8, 9, 10, 11, 15, 20].map(abilityMod)).toEqual([-4, -1, -1, 0, 0, 2, 5]);
  });

  it('picks: exactly N, distinct, from the list, none taken elsewhere; words in the page\'s language', () => {
    expect(pickOk(['ath', 'prc'], 2, ['ath', 'prc', 'sur'], new Set(['ins']))).toBeTrue();
    expect(pickOk(['ath'], 2, ['ath', 'prc'], new Set())).toBeFalse();
    expect(pickOk(['ath', 'ath'], 2, ['ath', 'prc'], new Set())).toBeFalse();
    expect(pickOk(['ath', 'ins'], 2, ['ath', 'prc'], new Set())).toBeFalse();
    expect(pickOk(['ath', 'ins'], 2, null, new Set(['ins']))).toBeFalse();
    expect(localize({ a: { en: 'Fighter', it: 'Guerriero' }, b: [{ en: 'x' }], c: { gp: 1, sp: 2 } }, 'it')).toEqual({ a: 'Guerriero', b: ['x'], c: { gp: 1, sp: 2 } });
  });
});

describe('5e creation data (SRD 5.2 only)', () => {
  const modes = ['choice', 'form', 'abilities', 'pick', 'summary'];
  it('every step, its words in English and Italian, the attribution', () => {
    const cc: any = creation;
    expect(Object.keys(cc.steps).sort()).toEqual([...cc.sequence].sort());
    for (const id of cc.sequence) {
      const st = cc.steps[id];
      expect(modes).withContext(id).toContain(st.mode);
      expect(st.title.en && st.title.it).withContext(id).toBeTruthy();
      expect(st.description.en && st.description.it).withContext(id).toBeTruthy();
    }
    const credit = cc.credit.map((c: any) => c.text).join('');
    expect(credit).toContain('This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.');
    const lic = readFileSync('src/assets/templates/dnd5e/LICENSE.md', 'utf8').replace(/\n>\s*/g, ' ').replace(/\s+/g, ' ');
    expect(lic).toContain('This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC');
    const sheet = readFileSync('src/assets/templates/dnd5e/character/sheet.html', 'utf8');
    expect(sheet).toContain('This work includes material from the System Reference Document 5.2');
    // no ad-like class names (the user's ad blocker hides them)
    const cls = [...sheet.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/));
    expect(cls.filter((c) => /(^ad-|-ad|ads|banner|sponsor)/.test(c))).toEqual([]);
    // the template stores no number the sheet works out (a stored value would win over it)
    expect(getPath(template, 'system.abilities.str.mod')).toBeUndefined();
    expect(getPath(template, 'system.skills.ath.total')).toBeUndefined();
    expect(getPath(template, 'system.attributes.hp.max')).toBeUndefined();
    expect(getPath(template, 'system.attributes.ac.value')).toBeUndefined();
  });

  it('the SRD 5.2\'s 12 classes, 4 backgrounds, 9 species; enough spells for every caster', () => {
    expect((classes as any[]).map((c) => c.name)).toEqual(['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard']);
    expect((backgrounds as any[]).map((b) => b.name)).toEqual(['Acolyte', 'Criminal', 'Sage', 'Soldier']);
    expect((species as any[]).map((s) => s.name)).toEqual(['Dragonborn', 'Dwarf', 'Elf', 'Gnome', 'Goliath', 'Halfling', 'Human', 'Orc', 'Tiefling']);
    for (const c of classes as any[]) {
      const a = c.system.aotm;
      expect(a.skills.options.every((k: string) => SKILLS.includes(k))).withContext(c.name).toBeTrue();
      expect(a.skills.options.length).withContext(c.name).toBeGreaterThan(a.skills.count);
      expect(c.system.saves.length).toBe(2);
      expect(a.equipment.length).toBeGreaterThanOrEqual(2);
      for (const p of a.equipment) for (const i of p.items) expect(['weapon', 'equipment', 'loot', 'tool', 'consumable']).withContext(`${c.name} ${i.name}`).toContain(i.type);
      expect(Object.values(a.standardArray).sort()).toEqual([10, 12, 13, 14, 15, 8].sort());
      expect(a.subclass.level).toBe(3);
      const list = (lv: number) => (spells as any[]).filter((s) => s.system.level === lv && s.system.aotm.classes.includes(c.name)).length;
      if (a.cantrips) expect(list(0)).withContext(`${c.name} cantrips`).toBeGreaterThanOrEqual(a.cantrips + 2);
      if (a.spellsL1) expect(list(1)).withContext(`${c.name} level 1`).toBeGreaterThanOrEqual(a.spellsL1 + 2);
      for (const s of a.alwaysPrepared) expect((spells as any[]).some((x) => x.name === s && x.system.aotm.classes.includes(c.name))).withContext(s).toBeTrue();
    }
    expect((classes as any[]).find((c) => c.name === 'Fighter').system.aotm.mastery.count).toBe(3);
    for (const b of backgrounds as any[]) {
      expect(b.system.aotm.abilities.length).toBe(3);
      expect(b.system.aotm.skills.every((k: string) => SKILLS.includes(k))).toBeTrue();
      expect(b.system.aotm.grants[0].type).toBe('feat');
    }
    for (const s of species as any[]) expect(s.system.movement.walk).toBeGreaterThanOrEqual(30);
    expect((spells as any[]).every((s) => [0, 1].includes(s.system.level))).toBeTrue();
  });
});

/** The wizard's service with the files of the template (no network). */
function wizard() {
  const http: any = { get: (url: string) => of(JSON.parse(readFileSync('src' + url, 'utf8'))) };
  const saved: any[] = [];
  const aotm: any = { createCharacter: (a: any) => { saved.push(a); return of({ ...a, aotm: 'x1' }); } };
  const cc = new CharacterCreationService(http, { resolveRef: (r: string) => r } as any, aotm);
  return { cc, saved };
}
const pickFrom = (cc: CharacterCreationService, step: string, section: string, keys: string[]) => {
  const sec = cc.pickSections(step).find((s) => s.id === section)!;
  cc.setPicks(step, section, keys.map((k) => sec.options!.find((o) => o.key === k)!));
};
const choose = (cc: CharacterCreationService, step: string, list: any[], name: string) => {
  const item = clone(list.find((x) => x.name === name));
  cc.setStepChoices(step, [cc.ccdata ? JSON.parse(JSON.stringify(item)) : item]);
};

describe('5e characters made with the wizard', () => {
  beforeEach(() => setLang('en', false));

  it('a Fighter (Soldier, Human): scores, increases, Defense, skills, languages, packages, no spells', async () => {
    const { cc, saved } = wizard();
    await cc.getFor('dnd5e', 'character').toPromise();
    const loc = (x: any) => localize(clone(x), 'en');
    cc.setStepForm('concept', { name: 'Brena', concept: 'A retired soldier' });
    cc.setStepChoices('class', [loc((classes as any[]).find((c) => c.name === 'Fighter'))]);
    cc.setStepChoices('background', [loc((backgrounds as any[]).find((c) => c.name === 'Soldier'))]);
    cc.setStepChoices('species', [loc((species as any[]).find((c) => c.name === 'Human'))]);
    expect(cc.isComplete('abilities')).toBeFalse();
    cc.setStepForm('abilities', { method: 'array', assign: { str: 0, dex: 2, con: 1, int: 5, wis: 4, cha: 3 }, inc: { str: 2, con: 1 }, incPattern: '2-1' });
    expect(cc.isComplete('abilities')).toBeTrue();
    expect(cc.finalAbilities('abilities')).toEqual({ str: 17, dex: 13, con: 15, int: 8, wis: 10, cha: 12 });
    cc.setStepForm('abilities', { ...cc.forms['abilities'], inc: { int: 2, con: 1 } });
    expect(cc.isComplete('abilities')).toBeFalse(); // Intelligence is not a Soldier's
    cc.setStepForm('abilities', { ...cc.forms['abilities'], inc: { str: 2, con: 1 } });
    // Choices: a fighting style, three masteries, the Human's Versatile feat (Skilled) and size
    const opt = cc.pickSections('options').filter((s) => s.visible).map((s) => [s.id, s.count]);
    expect(opt).toEqual([['classOption', 1], ['mastery', 3], ['species1', 1], ['species2', 1]]);
    pickFrom(cc, 'options', 'classOption', ['Defense']);
    pickFrom(cc, 'options', 'mastery', ['Greatsword', 'Javelin', 'Flail']);
    pickFrom(cc, 'options', 'species1', ['Skilled']);
    pickFrom(cc, 'options', 'species2', ['med']);
    expect(cc.isComplete('options')).toBeTrue();
    // Skills: the Soldier's two ticked; two from the class; Human Skillful 1; Skilled 3; no duplicates
    await cc.loadRefs('skills');
    const sk = cc.pickSections('skills').filter((s) => s.visible);
    expect(sk.map((s) => [s.id, s.count, s.granted.map((g) => g.key)])).toEqual([
      ['background', 0, ['ath', 'itm']], ['class', 2, []], ['skillful', 1, []], ['skilled', 3, []], ['languages', 2, ['Common']], ['gaming', 1, []],
    ]);
    const cls = sk.find((s) => s.id === 'class')!;
    expect(cc.blockedFor('skills', cls).has('ath')).toBeTrue();
    pickFrom(cc, 'skills', 'class', ['prc', 'sur']);
    pickFrom(cc, 'skills', 'skillful', ['ins']);
    pickFrom(cc, 'skills', 'skilled', ['acr', 'his', 'prc']);
    expect(cc.isComplete('skills')).toBeFalse(); // Perception twice
    pickFrom(cc, 'skills', 'skilled', ['acr', 'his', 'med']);
    pickFrom(cc, 'skills', 'languages', ['Dwarvish', 'Giant']);
    pickFrom(cc, 'skills', 'gaming', ['Gaming Set (Dice)']);
    expect(cc.isComplete('skills')).toBeTrue();
    pickFrom(cc, 'equipment', 'class', ['A']);
    pickFrom(cc, 'equipment', 'background', ['A']);
    expect(cc.isComplete('equipment')).toBeTrue();
    await cc.loadRefs('spells');
    expect(cc.pickSections('spells').filter((s) => s.visible)).toEqual([]);
    expect(cc.isComplete('spells')).toBeTrue();
    expect(cc.missingSteps()).toEqual([]);

    const p = cc.preview();
    const v = (k: string) => getPath(p.actor, k) ?? p.derived[k];
    expect(v('system.attributes.ac.value')).toBe(17); // chain mail + Defense
    expect(v('system.attributes.hp.max')).toBe(12);
    expect(v('system.abilities.str.save')).toBe(5);
    expect(v('system.skills.ath.total')).toBe(5);
    expect(v('system.skills.prc.passive')).toBe(12);
    expect(v('system.traits.languages.value')).toEqual(['Common', 'Dwarvish', 'Giant']);
    expect(v('system.aotm.tools')).toEqual(['Gaming Set (Dice)']);
    expect(v('system.currency.gp')).toBe(4 + 14);
    expect(v('system.aotm.weaponMastery')).toEqual(['Greatsword', 'Javelin', 'Flail']);

    const made = await cc.build();
    expect(made.aotm).toBe('x1');
    const a = saved[0];
    expect(a.name).toBe('Brena');
    expect(a.system.details.biography.value).toBe('A retired soldier');
    expect(a.system.attributes.hp.value).toBe(12);
    expect(a.system.attributes.hp.max).toBeUndefined(); // worked out, so it follows a new level
    expect(a.system.abilities.str).toEqual({ value: 17, proficient: 1 });
    expect(a.system.skills.ath.value).toBe(1);
    expect(a.items.filter((i: any) => i.type === 'class')[0].system.aotm).toBeUndefined(); // the wizard's data is left out
    expect(a.items.map((i: any) => i.name)).toContain('Defense');
    expect(a.items.map((i: any) => i.name)).toContain('Skilled (Versatile)');
    expect(a.items.map((i: any) => i.name)).toContain('Savage Attacker');
    expect(a.items.filter((i: any) => i.type === 'weapon').map((i: any) => i.name)).toEqual(['Greatsword', 'Flail', 'Javelin', 'Spear', 'Shortbow']);
    const atk = derivedValues('dnd5e', a)['system.aotm.attacks'];
    expect(atk[0]).toEqual(jasmine.objectContaining({ name: 'Greatsword', hit: 5, damage: '2d6+3' }));
    expect(atk.find((x: any) => x.name === 'Shortbow')).toEqual(jasmine.objectContaining({ hit: 3, damage: '1d6+1' }));
  });

  it('a Wizard (Sage, Elf): High Elf\'s cantrip, Magic Initiate (Wizard), the spellbook, spell DC and slots', async () => {
    const { cc, saved } = wizard();
    await cc.getFor('dnd5e', 'character').toPromise();
    const loc = (x: any) => localize(clone(x), 'en');
    cc.setStepForm('concept', { name: 'Ilvara' });
    cc.setStepChoices('class', [loc((classes as any[]).find((c) => c.name === 'Wizard'))]);
    cc.setStepChoices('background', [loc((backgrounds as any[]).find((c) => c.name === 'Sage'))]);
    cc.setStepChoices('species', [loc((species as any[]).find((c) => c.name === 'Elf'))]);
    // point buy: 15 15 15 8 8 8 → Int, Con, Dex; the Sage raises Int +2, Con +1
    cc.setStepForm('abilities', { method: 'points', points: { str: 8, dex: 15, con: 15, int: 15, wis: 8, cha: 8 }, inc: { int: 2, con: 1 }, incPattern: '2-1' });
    expect(cc.isComplete('abilities')).toBeTrue();
    expect(cc.pickSections('options').filter((s) => s.visible).map((s) => s.id)).toEqual(['species1', 'originAbility']);
    pickFrom(cc, 'options', 'species1', ['High Elf']);
    pickFrom(cc, 'options', 'originAbility', ['int']);
    expect(cc.isComplete('options')).toBeTrue();
    expect(cc.pickSections('skills').filter((s) => s.visible).map((s) => [s.id, s.count])).toEqual([['background', 0], ['class', 2], ['keen', 1], ['languages', 2], ['tools', 0]]);
    pickFrom(cc, 'skills', 'background', []);
    pickFrom(cc, 'skills', 'class', ['inv', 'med']);
    pickFrom(cc, 'skills', 'keen', ['prc']);
    pickFrom(cc, 'skills', 'languages', ['Elvish', 'Draconic']);
    expect(cc.isComplete('skills')).toBeTrue();
    pickFrom(cc, 'equipment', 'class', ['A']);
    pickFrom(cc, 'equipment', 'background', ['B']);
    await cc.loadRefs('spells');
    const sp = cc.pickSections('spells').filter((s) => s.visible);
    expect(sp.map((s) => [s.id, s.count])).toEqual([['cantrips', 3], ['level1', 6], ['miCantrips', 2], ['miLevel1', 1]]);
    expect(sp[1].label).toBe('Level 1 spells for your spellbook');
    expect(sp[0].options!.every((o) => (o as any).system.level === 0 && (o as any).system.aotm.classes.includes('Wizard'))).toBeTrue();
    pickFrom(cc, 'spells', 'cantrips', ['Fire Bolt', 'Mage Hand', 'Light']);
    pickFrom(cc, 'spells', 'level1', ['Magic Missile', 'Shield', 'Sleep', 'Detect Magic', 'Mage Armor', 'Thunderwave']);
    pickFrom(cc, 'spells', 'miCantrips', ['Ray of Frost', 'Minor Illusion']);
    pickFrom(cc, 'spells', 'miLevel1', ['Feather Fall']);
    expect(cc.isComplete('spells')).toBeTrue();
    // a cantrip taken twice (as the class's and the feat's) is not allowed
    pickFrom(cc, 'spells', 'miCantrips', ['Fire Bolt', 'Minor Illusion']);
    expect(cc.isComplete('spells')).toBeFalse();
    pickFrom(cc, 'spells', 'miCantrips', ['Ray of Frost', 'Minor Illusion']);
    expect(cc.missingSteps()).toEqual([]);
    const p = cc.preview();
    const v = (k: string) => getPath(p.actor, k) ?? p.derived[k];
    expect(v('system.abilities.int.value')).toBe(17);
    expect(v('system.attributes.spell.dc')).toBe(13);
    expect(v('system.attributes.spell.attack')).toBe(5);
    expect(v('system.spells.spell1.max')).toBe(2);
    expect(v('system.attributes.hp.max')).toBe(6 + 3);
    expect(v('system.attributes.ac.value')).toBe(12);
    expect(v('system.skills.prc.passive')).toBe(10 - 1 + 2);
    await cc.build();
    const a = saved[0];
    const names = a.items.filter((i: any) => i.type === 'spell').map((i: any) => i.name);
    expect(names).toEqual(jasmine.arrayContaining(['Prestidigitation', 'Fire Bolt', 'Magic Missile', 'Ray of Frost', 'Feather Fall']));
    expect(names.length).toBe(1 + 3 + 6 + 2 + 1);
    expect(a.items.find((i: any) => i.name === 'Feather Fall').system).toEqual(jasmine.objectContaining({ aotm: { source: 'Magic Initiate' } }));
    expect(a.items.find((i: any) => i.name === 'Feather Fall').system.preparation.mode).toBe('always');
    expect(a.items.find((i: any) => i.name === 'Magic Missile').system.aotm).toEqual({ source: 'Wizard' });
    expect(a.system.spells.spell1.value).toBe(2);
    expect(a.system.attributes.spellcasting).toBe('int');
    expect(a.system.currency.gp).toBe(5 + 50);
  });

  it('a Rogue\'s expertise comes from the skills it has; the Italian words come with the page', async () => {
    setLang('it', false);
    const { cc } = wizard();
    await cc.getFor('dnd5e', 'character').toPromise();
    expect(cc.ccdata.steps.class.title).toBe('Classe');
    const rogue = localize(clone((classes as any[]).find((c) => c.name === 'Rogue')), 'it');
    expect(rogue.system.aotm.plays).toContain('furtivo');
    cc.setStepChoices('class', [rogue]);
    cc.setStepChoices('background', [localize(clone((backgrounds as any[]).find((c) => c.name === 'Criminal')), 'it')]);
    pickFrom(cc, 'skills', 'class', ['acr', 'dec', 'inv', 'prc']);
    const exp = cc.pickSections('skills').find((s) => s.id === 'expertise')!;
    expect(exp.options!.map((o) => o.key).sort()).toEqual(['acr', 'dec', 'inv', 'prc', 'slt', 'ste'].sort());
    expect(exp.options!.find((o) => o.key === 'ste')!.label).toBe('Furtività');
    pickFrom(cc, 'skills', 'expertise', ['ste', 'slt']);
    const p = cc.preview();
    expect(getPath(p.actor, 'system.skills.ste.expertise')).toBeTrue();
    const langs = cc.pickSections('skills').find((s) => s.id === 'languages')!;
    expect(langs.count).toBe(3);
    expect(langs.granted.map((g) => g.key)).toEqual(['Common', "Thieves' Cant"]);
    setLang('en', false);
  });
});

describe('paths into a list of one item', () => {
  it('items.weapon.0 is the first weapon also when there is only one', () => {
    const s: any = { items: [{ type: 'weapon', name: 'Club', system: {} }, { type: 'feat', name: 'Alert' }] };
    expect(getPath(s, 'items.weapon.0.name')).toBe('Club');
    expect(setPath(s, 'items.weapon.0.system.equipped', true)).toBeTrue();
    expect(s.items[0].system.equipped).toBeTrue();
    expect(getPath(s, 'items.weapon.name')).toBe('Club');
    expect(setPath(s, 'items.feat.0.system.aotm.notes', 'once a day')).toBeTrue();
    expect(s.items[1].system.aotm.notes).toBe('once a day');
    expect(setPath(s, 'items.spell.0.name', 'x')).toBeFalse();
  });
});
