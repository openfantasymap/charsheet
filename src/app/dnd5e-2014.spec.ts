// 5e, the 2014 rules (SRD 5.1): the data files of data-2014/ (written by scripts/gen-dnd5e-srd51.mjs from the SRD 5.1
// PDF), their level tables, the races' ability bonuses, the 2014 wizard (creation-2014.json) and a Hill Dwarf Cleric
// made end to end through the creation service.
import { readFileSync } from 'node:fs';
import { of } from 'rxjs';
import { derivedValues } from './derive';
import { getPath } from './field-path';
import { localize } from './char-creation/creation-rules';
import { CharacterCreationService } from './character-creation.service';
import { setLang } from './i18n/i18n';
import type { LevelsData } from './dnd5e-levels';
import creation14 from '../assets/templates/dnd5e/character/creation-2014.json';
import creation from '../assets/templates/dnd5e/character/creation.json';
import classes from '../assets/templates/dnd5e/character/data-2014/classes.json';
import backgrounds from '../assets/templates/dnd5e/character/data-2014/backgrounds.json';
import species from '../assets/templates/dnd5e/character/data-2014/species.json';
import spells from '../assets/templates/dnd5e/character/data-2014/spells.json';
import spellsHigh from '../assets/templates/dnd5e/character/data-2014/spells-high.json';
import levelsJson from '../assets/templates/dnd5e/character/data-2014/levels.json';

const levels = levelsJson as unknown as LevelsData;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const cls = (n: string) => levels.classes.find((c) => c.name === n)!;
const row = (n: string, lv: number) => cls(n).rows[lv - 1];
const race = (n: string) => (species as any[]).find((s) => s.name === n);

describe('5e 2014 data (SRD 5.1 only)', () => {
  it('12 classes, 9 races with their one subrace, the Acolyte and a custom background, every level of spells', () => {
    expect((classes as any[]).map((c) => c.name)).toEqual(['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard']);
    expect((species as any[]).map((s) => s.name)).toEqual(['Hill Dwarf', 'High Elf', 'Lightfoot Halfling', 'Human', 'Dragonborn', 'Rock Gnome', 'Half-Elf', 'Half-Orc', 'Tiefling']);
    expect((backgrounds as any[]).map((b) => b.name)).toEqual(['Acolyte', 'Custom background']);
    expect((spells as any[]).every((s) => s.system.level <= 1)).toBeTrue();
    expect((spellsHigh as any[]).every((s) => s.system.level >= 2 && s.system.level <= 9)).toBeTrue();
    expect(spells.length + spellsHigh.length).toBe(319);
    // every spell is on a class's list; Fireball is a sorcerer's and a wizard's (and the Fiend's), Cure Wounds a bard's
    const fire = (spellsHigh as any[]).find((s) => s.name === 'Fireball');
    expect(fire.system.aotm.classes).toEqual(['Sorcerer', 'Wizard', 'The Fiend']);
    expect((spells as any[]).find((s) => s.name === 'Cure Wounds').system.aotm.classes).toContain('Bard');
    expect([...spells, ...spellsHigh].every((s: any) => s.system.aotm.classes.length > 0)).toBeTrue();
  });

  it('no 2024 content: no weapon mastery, origin feats, species of the 2024 rules, 2024 spells', () => {
    const all = JSON.stringify([classes, backgrounds, species, spells, spellsHigh, levels]);
    for (const n of ['Weapon Mastery', 'Magic Initiate', 'Savage Attacker', 'Goliath', 'Elementalism', 'Starry Wisp', 'Sorcerous Burst', 'Divine Order', 'Primal Order', 'Epic Boon']) expect(all).not.toContain(n);
    expect(levels.weapons).toEqual([]);
    expect(levels.feats.map((f) => f.name)).toEqual(['Grappler']);
    expect(levels.fightingStyles.map((f) => f.key)).toEqual(['Archery', 'Defense', 'Dueling', 'Great Weapon Fighting', 'Protection', 'Two-Weapon Fighting']);
    expect(levels.metamagic.length).toBe(8);
    expect(levels.invocations.length).toBe(32);
    expect(levels.invocations.find((i) => i.key === 'Thirsting Blade')).toEqual(jasmine.objectContaining({ minLevel: 5, requires: jasmine.objectContaining({ option: 'Pact of the Blade' }) }));
    expect(levels.invocations.find((i) => i.key === 'Agonizing Blast')!.requires!.cantrip).toBe('Eldritch Blast');
    // the background gives no ability increases and no feat
    expect((backgrounds as any[])[0].system.aotm.abilities).toBeUndefined();
    expect((backgrounds as any[])[0].system.aotm.feat).toBeUndefined();
  });

  it('race bonuses: Hill Dwarf Con +2 Wis +1, Human +1 to all, Half-Elf Cha +2 and two more of your choice', () => {
    expect(race('Hill Dwarf').system.aotm.abilityBonus).toEqual({ con: 2, wis: 1 });
    expect(race('Human').system.aotm.abilityBonus).toEqual({ str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 });
    expect(race('Half-Elf').system.aotm.abilityBonus).toEqual({ cha: 2 });
    expect(race('Half-Elf').system.aotm.abilityChoice).toEqual({ count: 2, options: ['str', 'dex', 'con', 'int', 'wis'] });
    expect(race('High Elf').system.aotm.abilityBonus).toEqual({ dex: 2, int: 1 });
    expect(race('Dragonborn').system.aotm.abilityBonus).toEqual({ str: 2, cha: 1 });
    expect(race('Tiefling').system.aotm.abilityBonus).toEqual({ int: 1, cha: 2 });
    expect(race('Hill Dwarf').system.movement.walk).toBe(25);
    expect(race('Lightfoot Halfling').system.aotm.size).toBe('sm');
    expect(race('Hill Dwarf').system.aotm.grants.map((g: any) => g.name)).toContain('Dwarven Toughness');
  });
});

describe('5e 2014 level tables (SRD 5.1)', () => {
  it('proficiency bonus, experience, multiclass slots', () => {
    expect(levels.edition).toBe('2014');
    expect(levels.pb).toEqual([2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6]);
    expect(levels.xp[1]).toBe(300);
    expect(levels.xp[19]).toBe(355000);
    expect(levels.multiclassSlots[0]).toEqual([2]);
    expect(levels.multiclassSlots[4]).toEqual([4, 3, 2]);
    expect(levels.multiclassSlots[19]).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
  });

  it('full, half and pact casters: slots by class level; paladins and rangers have none at level 1', () => {
    expect(row('Wizard', 1).slots).toEqual([2]);
    expect(row('Wizard', 3).slots).toEqual([4, 2]);
    expect(row('Cleric', 5).slots).toEqual([4, 3, 2]);
    expect(row('Paladin', 1).slots).toEqual([]);
    expect(row('Paladin', 2).slots).toEqual([2]);
    expect(row('Paladin', 5).slots).toEqual([4, 2]);
    expect(row('Ranger', 1).slots).toEqual([]);
    expect(row('Ranger', 20).slots).toEqual([4, 3, 3, 3, 2]);
    expect(row('Warlock', 1).pact).toEqual([1, 1]);
    expect(row('Warlock', 5).pact).toEqual([2, 3]);
    expect(row('Warlock', 11).pact).toEqual([3, 5]);
    expect(row('Warlock', 17).pact).toEqual([4, 5]);
    expect(row('Fighter', 5).slots).toEqual([]);
    expect(cls('Paladin').progression).toBe('half');
    expect(cls('Warlock').progression).toBe('pact');
  });

  it('spells known (bard, sorcerer, warlock, ranger) and prepared by formula (cleric, druid, paladin, wizard)', () => {
    expect([1, 2, 10, 18].map((l) => row('Bard', l).known)).toEqual([4, 5, 14, 22]);
    expect([1, 3, 11, 20].map((l) => row('Sorcerer', l).known)).toEqual([2, 4, 12, 15]);
    expect([1, 2, 9, 20].map((l) => row('Warlock', l).known)).toEqual([2, 3, 10, 15]);
    expect([1, 2, 3, 19].map((l) => row('Ranger', l).known)).toEqual([0, 2, 3, 11]);
    expect([1, 4, 10].map((l) => row('Wizard', l).cantrips)).toEqual([3, 4, 5]);
    expect(row('Sorcerer', 1).cantrips).toBe(4);
    expect(['Bard', 'Sorcerer', 'Warlock', 'Ranger'].map((c) => cls(c).spells)).toEqual(['known', 'known', 'known', 'known']);
    expect(['Cleric', 'Druid', 'Wizard'].map((c) => cls(c).formula)).toEqual([{ half: false, min: 1 }, { half: false, min: 1 }, { half: false, min: 1 }]);
    expect(cls('Paladin').formula).toEqual({ half: true, min: 1 });
    expect(cls('Wizard').spellbook).toBeTrue();
    expect(row('Warlock', 2).cols['Invocations Known']).toBe(2);
    expect(row('Warlock', 18).cols['Invocations Known']).toBe(8);
    expect(row('Rogue', 11).cols['Sneak Attack']).toBe('6d6');
    expect(row('Barbarian', 20).cols['Rages']).toBe('Unlimited');
    expect(row('Barbarian', 20).features).toEqual(['Primal Champion']);
  });

  it('ASI levels per class (Fighter 6 and 14, Rogue 10), subclass levels, features by name', () => {
    const asi = (n: string) => cls(n).rows.filter((r) => r.features.includes('Ability Score Improvement')).map((r) => r.level);
    expect(asi('Fighter')).toEqual([4, 6, 8, 12, 14, 16, 19]);
    expect(asi('Rogue')).toEqual([4, 8, 10, 12, 16, 19]);
    for (const c of ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Monk', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock', 'Wizard']) expect(asi(c)).toEqual([4, 8, 12, 16, 19]);
    expect(Object.fromEntries(levels.classes.map((c) => [c.name, c.subclassLevel]))).toEqual({
      Barbarian: 3, Bard: 3, Cleric: 1, Druid: 2, Fighter: 3, Monk: 3, Paladin: 3, Ranger: 3, Rogue: 3, Sorcerer: 1, Warlock: 1, Wizard: 2,
    });
    expect(row('Fighter', 5).features).toEqual(['Extra Attack']);
    expect(row('Fighter', 3).features).toEqual(['Fighter Subclass']);
    expect(row('Fighter', 7).features).toEqual(['Subclass feature']);
    expect(cls('Fighter').subclass).toEqual(jasmine.objectContaining({ name: 'Champion', features: { 3: ['Improved Critical'], 7: ['Remarkable Athlete'], 10: ['Additional Fighting Style'], 15: ['Superior Critical'], 18: ['Survivor'] } }));
    expect(cls('Cleric').subclass.spells!['3']).toEqual(['Lesser Restoration', 'Spiritual Weapon']);
    expect(cls('Fighter').primaryAny).toBeTrue();
    expect(cls('Monk').primary).toEqual(['dex', 'wis']);
    expect(cls('Monk').primaryAny).toBeFalse();
    expect(cls('Rogue').multiclass.skills!.count).toBe(1);
    expect(cls('Fighter').multiclass.armor).toEqual(['light', 'medium', 'shield']);
  });

  it('choices: fighting styles, expertise, metamagic, pact boon, mystic arcanum, magical secrets, the Hunter’s', () => {
    expect(cls('Paladin').choices['2'][0]).toEqual(jasmine.objectContaining({ kind: 'fightingStyle', options: ['Defense', 'Dueling', 'Great Weapon Fighting', 'Protection'] }));
    expect(cls('Fighter').choices['10'][0]).toEqual(jasmine.objectContaining({ kind: 'fightingStyle', subclass: 'Champion' }));
    expect(cls('Bard').choices['3'][0]).toEqual(jasmine.objectContaining({ kind: 'expertise', count: 2 }));
    expect(cls('Rogue').choices['6'][0]).toEqual(jasmine.objectContaining({ kind: 'expertise', count: 2 }));
    expect([3, 10, 17].map((l) => cls('Sorcerer').choices[String(l)][0].count)).toEqual([2, 1, 1]);
    expect((cls('Warlock').choices['3'][0].options as any[]).map((o) => o.key)).toEqual(['Pact of the Chain', 'Pact of the Blade', 'Pact of the Tome']);
    expect(cls('Warlock').choices['11'][0]).toEqual(jasmine.objectContaining({ kind: 'spells', spellLevel: 6, list: 'Warlock' }));
    expect(cls('Bard').choices['10'][1]).toEqual(jasmine.objectContaining({ kind: 'spells', count: 2, list: 'any', maxSpellLevel: 5 }));
    expect((cls('Ranger').choices['3'].find((c) => c.id === 'huntersPrey')!.options as any[]).map((o) => o.key)).toEqual(['Colossus Slayer', 'Giant Killer', 'Horde Breaker']);
  });
});

function wizard() {
  const http: any = { get: (url: string) => of(JSON.parse(readFileSync('src' + url, 'utf8'))) };
  const saved: any[] = [];
  const aotm: any = { createCharacter: (a: any) => { saved.push(a); return of({ ...a, aotm: 'x14' }); } };
  const cc = new CharacterCreationService(http, { resolveRef: (r: string) => r } as any, aotm);
  return { cc, saved };
}
const pickFrom = (cc: CharacterCreationService, step: string, section: string, keys: string[]) => {
  const sec = cc.pickSections(step).find((s) => s.id === section)!;
  cc.setPicks(step, section, keys.map((k) => { const o = sec.options!.find((x) => x.key === k); if (!o) throw new Error(`${section}: no ${k}`); return o; }));
};

describe('5e 2014 wizard (creation-2014.json)', () => {
  beforeEach(() => setLang('en', false));

  it('both files offer the two rules; the 2014 one credits the SRD 5.1 as Wizards asks, words in English and Italian', () => {
    expect((creation as any).variants.map((v: any) => v.file)).toEqual(['creation.json', 'creation-2014.json']);
    expect((creation14 as any).variants).toEqual((creation as any).variants);
    expect((creation as any).reset).toEqual({ 'system.aotm.edition': 'dnd-5.2' });
    expect((creation14 as any).reset).toEqual({ 'system.aotm.edition': 'dnd-5e-2014' });
    const credit = (creation14 as any).credit.map((c: any) => c.text).join('');
    expect(credit).toContain('This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.');
    for (const id of (creation14 as any).sequence) {
      const st = (creation14 as any).steps[id];
      expect(st.title.en && st.title.it).toBeTruthy();
      expect(st.description.en && st.description.it).toBeTruthy();
    }
    expect(JSON.stringify(creation14)).toContain('data-2014/');
    expect(JSON.stringify(creation14)).not.toContain('/data/');
  });

  it('a Hill Dwarf Cleric (Acolyte, Life Domain): race bonuses, Dwarven Toughness, domain spells, prepared = Wisdom + 1', async () => {
    const { cc, saved } = wizard();
    await cc.getFor('dnd5e', 'character', 'creation-2014.json').toPromise();
    const loc = (x: any) => localize(clone(x), 'en');
    cc.setStepForm('concept', { name: 'Dagna', concept: 'A temple healer from the hills' });
    cc.setStepChoices('class', [loc((classes as any[]).find((c) => c.name === 'Cleric'))]);
    cc.setStepChoices('background', [loc((backgrounds as any[]).find((c) => c.name === 'Acolyte'))]);
    cc.setStepChoices('species', [loc(race('Hill Dwarf'))]);
    // standard array, the class's layout: Str 14, Dex 8, Con 13, Int 10, Wis 15, Cha 12; the race adds Con +2, Wis +1 by itself
    cc.setStepForm('abilities', { method: 'array', assign: { str: 1, dex: 5, con: 2, int: 4, wis: 0, cha: 3 } });
    expect(cc.increaseChoice('abilities')).toBeFalse();
    expect(cc.isComplete('abilities')).toBeTrue();
    expect(cc.finalAbilities('abilities')).toEqual({ str: 14, dex: 8, con: 15, int: 10, wis: 16, cha: 12 });
    // Choices: the domain (one option in the SRD), nothing from the race
    const opt = cc.pickSections('options').filter((s) => s.visible).map((s) => [s.id, s.count]);
    expect(opt).toEqual([['classOption', 1]]);
    pickFrom(cc, 'options', 'classOption', ['Life Domain']);
    expect(cc.isComplete('options')).toBeTrue();
    await cc.loadRefs('skills');
    const sk = cc.pickSections('skills').filter((s) => s.visible);
    expect(sk.map((s) => [s.id, s.count, s.granted.map((g) => g.key)])).toEqual([
      ['background', 0, ['ins', 'rel']], ['class', 2, []], ['languages', 2, ['Common', 'Dwarvish']], ['raceTool', 1, []],
    ]);
    pickFrom(cc, 'skills', 'class', ['ins', 'med']);
    expect(cc.isComplete('skills')).toBeFalse(); // Insight twice
    pickFrom(cc, 'skills', 'class', ['his', 'med']);
    pickFrom(cc, 'skills', 'languages', ['Elvish', 'Celestial']);
    pickFrom(cc, 'skills', 'raceTool', ["Mason's Tools"]);
    expect(cc.isComplete('skills')).toBeTrue();
    pickFrom(cc, 'equipment', 'class', ['B']);
    pickFrom(cc, 'equipment', 'background', ['A']);
    await cc.loadRefs('spells');
    const sp = cc.pickSections('spells').filter((s) => s.visible);
    // Wisdom 16: +3, so 4 prepared; Bless and Cure Wounds given by the domain (not counted)
    expect(sp.map((s) => [s.id, s.count, s.granted.map((g) => g.key)])).toEqual([['cantrips', 3, []], ['level1', 4, ['Bless', 'Cure Wounds']]]);
    pickFrom(cc, 'spells', 'cantrips', ['Sacred Flame', 'Guidance', 'Spare the Dying']);
    pickFrom(cc, 'spells', 'level1', ['Healing Word', 'Shield of Faith', 'Sanctuary', 'Bless']);
    expect(cc.isComplete('spells')).toBeFalse(); // Bless is already the domain's
    pickFrom(cc, 'spells', 'level1', ['Healing Word', 'Shield of Faith', 'Sanctuary', 'Command']);
    expect(cc.isComplete('spells')).toBeTrue();
    expect(cc.missingSteps()).toEqual([]);

    const p = cc.preview();
    const v = (k: string) => getPath(p.actor, k) ?? p.derived[k];
    expect(v('system.aotm.edition')).toBe('dnd-5e-2014');
    expect(v('system.attributes.hp.max')).toBe(8 + 2 + 1); // d8, Constitution +2, Dwarven Toughness +1
    expect(v('system.attributes.spell.dc')).toBe(8 + 2 + 3);
    expect(v('system.attributes.movement.walk')).toBe(25);
    expect(v('system.attributes.senses.darkvision')).toBe(60);
    expect(v('system.details.subclass')).toBe('Life Domain');
    expect(v('system.traits.languages.value')).toEqual(['Common', 'Dwarvish', 'Elvish', 'Celestial']);
    expect(v('system.aotm.tools')).toEqual(["Mason's Tools"]);
    expect(v('system.currency.gp')).toBe(15);

    await cc.build();
    const a = saved[0];
    expect(a.name).toBe('Dagna');
    expect(a.system.aotm.edition).toBe('dnd-5e-2014');
    expect(a.system.abilities.wis).toEqual({ value: 16, proficient: 1 });
    expect(a.system.abilities.cha.proficient).toBe(1);
    expect(a.system.attributes.hp.value).toBe(11);
    const names = a.items.map((i: any) => i.name);
    for (const n of ['Cleric', 'Acolyte', 'Hill Dwarf', 'Life Domain', 'Bonus Proficiency', 'Disciple of Life', 'Dwarven Toughness', 'Shelter of the Faithful', 'Chain Mail', 'Shield']) expect(names).toContain(n);
    const spellItems = a.items.filter((i: any) => i.type === 'spell');
    expect(spellItems.filter((s: any) => s.system.preparation.mode === 'always').map((s: any) => s.name).sort()).toEqual(['Bless', 'Cure Wounds']);
    expect(spellItems.filter((s: any) => s.system.level === 1).length).toBe(6);
    expect(a.items.find((i: any) => i.type === 'class').system.aotm).toBeUndefined();
    const d = derivedValues('dnd5e', a);
    expect(d['system.attributes.ac.value']).toBe(16 + 2); // chain mail (heavy: Dexterity −1 doesn't count) and shield
  });

  it('a Half-Elf picks two +1s; a custom background picks skills and a language-and-tool mix', async () => {
    const { cc } = wizard();
    await cc.getFor('dnd5e', 'character', 'creation-2014.json').toPromise();
    const loc = (x: any) => localize(clone(x), 'en');
    cc.setStepForm('concept', { name: 'Ilse' });
    cc.setStepChoices('class', [loc((classes as any[]).find((c) => c.name === 'Bard'))]);
    cc.setStepChoices('background', [loc((backgrounds as any[]).find((c) => c.name === 'Custom background'))]);
    cc.setStepChoices('species', [loc(race('Half-Elf'))]);
    cc.setStepForm('abilities', { method: 'array', assign: { str: 5, dex: 1, con: 2, int: 3, wis: 4, cha: 0 } });
    expect(cc.increaseChoice('abilities')).toBeTrue();
    expect(cc.isComplete('abilities')).toBeFalse();
    cc.setStepForm('abilities', { ...cc.forms['abilities'], inc: { dex: 1, con: 1 } });
    expect(cc.isComplete('abilities')).toBeTrue();
    expect(cc.finalAbilities('abilities')).toEqual({ str: 8, dex: 15, con: 14, int: 12, wis: 10, cha: 17 });
    cc.setStepForm('abilities', { ...cc.forms['abilities'], inc: { cha: 1, con: 1 } });
    expect(cc.isComplete('abilities')).toBeFalse(); // Charisma is the race's own
    cc.setStepForm('abilities', { ...cc.forms['abilities'], inc: { dex: 1, con: 1 } });
    await cc.loadRefs('skills');
    pickFrom(cc, 'skills', 'mix', ['1L1T']);
    const sk = cc.pickSections('skills').filter((s) => s.visible);
    expect(sk.map((s) => [s.id, s.count])).toEqual([['custom', 2], ['class', 3], ['versatility', 2], ['mix', 1], ['languages', 2], ['tools', 3], ['customTools', 1]]);
    await cc.loadRefs('spells');
    const sp = cc.pickSections('spells').filter((s) => s.visible);
    expect(sp.map((s) => [s.id, s.count])).toEqual([['cantrips', 2], ['level1', 4]]);
  });
});
