import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { getPath } from '../field-path';
import { loadLang, setLang } from '../i18n/i18n';
import '../team/team-strings';
import { conditionPenalty, nextCondition, poolPaths, pushCost, pushCostBefore, pushedLine, pushOf, trackOf } from '../team/team-pool';
import { hasPrivate, hiddenPaths, isHidden, partState, privateFields, privateSlots, redact, withoutView } from '../visibility';
import {
  archetypesFrom, attributePoints, buildCharacter, clampToLimits, freshChoices, keyOf, missing, rangeOf, skillPoints, stepAttribute, stepSkill,
  summaryRows, talentsFor, talentsFrom, VsCreation,
} from './vaesen-rules';

/** Vaesen: the sheets, the Condition push, the private parts, the guided creation. Names and numbers only, never the book's text. */
const T = 'src/assets/templates/vaesen/';
const read = (p: string) => readFileSync(T + p, 'utf8');
const json = (p: string) => JSON.parse(read(p));
const leaves = (o: any, prefix: string): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? leaves(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
// A few words of the book (an archetype's quote, a talent's text, the Fear rules' wording): none may be in a file of the template.
const BOOK_TEXT = /theoretically possible|verum videntes|Thursday’s Children, the ability|it takes effort not to lose control|Gain \+2 to Fear tests|Castle Gyllencreutz|Dance of Dreams/i;

// the Italian words load on demand (i18n.ts loadLang): the specs that read them load them first
beforeAll(() => loadLang('it'));

const rules = json('rules.json');
const creation: VsCreation = json('character/creation.json');
const roll = rules.rules.roll.default;

describe('Vaesen: the character sheet', () => {
  const page = read('character/sheet.html');
  const blank = json('character/blank.json');

  it('has every field of a blank character, and every field of the sheet is in the blank one', () => {
    for (const f of leaves(blank.system, 'system.')) expect(page.includes(` field="${f}"`)).withContext(f).toBeTrue();
    const fields = [...page.matchAll(/ field="(system\.[^"]+)"/g)].map((m) => m[1]);
    for (const f of fields) expect(getPath(blank, f)).withContext(f).not.toBeUndefined();
  });

  it('rolls each of the twelve skills as attribute + skill, on its attribute’s Condition track', () => {
    for (const a of creation.attributes) {
      for (const s of creation.skills.filter((x) => x.attribute === a.key)) {
        const pool = `system.attributes.${a.key}.value + system.skills.${s.key}.value`;
        expect(page).withContext(s.key).toContain(`<charsheet-rollable pool="${pool}" dice="d6" label="true" condition="${a.track}">`);
      }
    }
    expect(creation.skills.length).toBe(12);
    expect(creation.attributes.map((a) => a.key)).toEqual(['physique', 'precision', 'logic', 'empathy']);
  });

  it('has the Fear test (Logic or Empathy, + the characters present) and the Resources test', () => {
    expect(page).toContain('pool="system.attributes.logic.value + system.fear.company" dice="d6" label="true" condition="mental"');
    expect(page).toContain('pool="system.attributes.empathy.value + system.fear.company" dice="d6" label="true" condition="mental"');
    expect(page).toContain('pool="system.resources.value" dice="d6" label="true"');
  });

  it('marks the trauma, the dark secret and the relationships owner-only on the sheet, as rules.json says', () => {
    // a private part: a <div visibility="owner"> holding one field, or the relationships' whole <section>
    const owner = [...page.matchAll(/<div class="vs-private" visibility="owner">[\s\S]*?<\/dd><\/div>|<section [^>]*visibility="owner"[\s\S]*?<\/section>/g)].map((m) => m[0]);
    const inOwner = (f: string) => owner.some((chunk) => chunk.includes(`field="${f}`));
    for (const f of ['system.trauma', 'system.dark_secret', 'system.relationships.0.who']) expect(inOwner(f)).withContext(f).toBeTrue();
    expect(inOwner('system.motivation')).toBeFalse();
    expect(privateFields(rules).owner).toEqual(['system.trauma', 'system.dark_secret', 'system.relationships']);
  });

  it('keeps every English label with an Italian one, and no ad-like class names', () => {
    expect((page.match(/class="l-en"/g) || []).length).toBe((page.match(/class="l-it"/g) || []).length);
    expect(page).not.toMatch(/class="[^"]*\b(ad-|banner|sponsor)/);
  });

  it('carries no text of the book', () => {
    for (const f of ['character/sheet.html', 'character/creation.json', 'character/blank.json', 'character/template.json', 'society/sheet.html', 'rules.json']) {
      expect(read(f)).withContext(f).not.toMatch(BOOK_TEXT);
    }
  });
});

describe('Vaesen: the Society', () => {
  const page = read('society/sheet.html');
  const blank = json('society/blank.json');

  it('is a team kind with its template, its blank sheet and a track at the table', () => {
    expect(Object.keys(rules.teams)).toEqual(['society']);
    expect(blank.type).toBe('society');
    for (const f of leaves(blank.system, 'system.')) expect(page.includes(` field="${f}"`)).withContext(f).toBeTrue();
    expect(rules.teams.society.slots[0].at.aotm).toBe('system.development.value');
  });

  it('keeps the threats for the game master', () => {
    expect(page).toMatch(/<section class="vs-sec vs-private" visibility="gm"[^>]*>[\s\S]*field="system\.threats\.0\.name"/);
    expect(privateFields(rules, 'society')).toEqual({ owner: [], gm: ['system.threats'] });
    expect(privateFields(rules).gm).toEqual([]);
  });
});

describe('Vaesen: the Condition push', () => {
  const p = pushOf(roll)!;
  const sheet: any = { system: { conditions: { exhausted: true, battered: false, wounded: false, angry: true, frightened: true, hopeless: true } } };
  const get = (path: string) => getPath(sheet, path);
  beforeEach(() => setLang('en'));

  it('is a pool roll opened in the dialog first, pushed at the cost of a Condition', () => {
    expect(roll.mode).toBe('pool');
    expect(roll.dialog).toBe('before');
    expect(p.onPush).toBe('condition');
    expect(Object.keys(p.tracks!)).toEqual(['physical', 'mental']);
  });

  it('finds the track from the attribute the pool reads', () => {
    expect(trackOf(p, poolPaths('system.attributes.precision.value + system.skills.stealth.value'))).toBe('physical');
    expect(trackOf(p, poolPaths('system.attributes.empathy.value + system.fear.company'))).toBe('mental');
    expect(trackOf(p, poolPaths('system.resources.value'))).toBe('');
    expect(poolPaths('a.b + c.d - 2')).toEqual(['a.b', 'c.d']);
  });

  it('takes a die off for each marked Condition of the track', () => {
    expect(conditionPenalty(p, 'physical', get)).toBe(1);
    expect(conditionPenalty(p, 'mental', get)).toBe(3);
    expect(conditionPenalty(p, '', get)).toBe(0);
    expect(conditionPenalty({ ...p, penalty: false }, 'physical', get)).toBe(0);
  });

  it('marks the next free Condition, then Broken, then nothing', () => {
    expect(nextCondition(p, 'physical', get)?.at).toBe('system.conditions.battered');
    const m = nextCondition(p, 'mental', get)!;
    expect(m.at).toBe('system.conditions.broken_mental');
    expect(m.broken).toBeTrue();
    sheet.system.conditions.broken_mental = true;
    expect(nextCondition(p, 'mental', get)).toBeNull();
  });

  it('says the cost before and after, without counting the 1s', () => {
    expect(pushCostBefore(p, 'physical')).toBe('Pushing costs you one physical Condition: the next free one is marked on your sheet (change it there if you like).');
    expect(pushCost(p, 3, false, { track: 'physical', marked: 'Battered' })).toBe('+1 physical Condition: Battered (marked on the sheet)');
    expect(pushCost(p, 0, false, { track: 'mental', marked: 'Broken (mental)', broken: true })).toContain('now Broken');
    expect(pushCost(p, 0, false, { track: 'physical' })).toBe('Mark one physical Condition');
    const line = pushedLine(p, [1, 3, 6], [1, 2, 6], 'en', false, { track: 'physical', marked: 'Battered' });
    expect(line).toBe('Pushed (Push the roll), replacing the roll before: 1, 3, 6 → 1, 2, 6 · +1 physical Condition: Battered (marked on the sheet)');
    expect(line).not.toContain('shows 1');
    setLang('it');
    expect(pushCost(p, 0, false, { track: 'physical', marked: 'Malconcio' })).toBe('+1 Condizione fisica: Malconcio (segnata sulla scheda)');
  });

  it('keeps the other pushes as they were (Coriolis: Darkness; generic: stress)', () => {
    expect(pushOf({ mode: 'pool', threshold: 6, push: { onPush: 'darkness' } })).toEqual({ onPush: 'darkness' });
    expect(pushOf({ mode: 'pool', threshold: 6, push: true })).toEqual({ onPush: 'stress' });
    expect(pushOf({ mode: 'pool', threshold: 6, push: { onPush: 'condition', tracks: { 'bad key!': {} } } })).toEqual({ onPush: 'condition' });
  });
});

describe('Vaesen: the slots at the live table', () => {
  it('rolls the skills with Year Zero dice, attribute + skill', () => {
    const agility = rules.slots.find((s: any) => s.id === 'roll.agility');
    expect(agility).toEqual(jasmine.objectContaining({ dice: 'pool:d6>=6', at: { aotm: 'system.attributes.physique.value' }, plus: { aotm: 'system.skills.agility.value' } }));
    expect(rules.slots.filter((s: any) => s.kind === 'rollable').length).toBe(15);
  });
  it('lets the player mark Conditions (a push marks one)', () => {
    for (const s of rules.slots.filter((x: any) => x.kind === 'flag')) expect(s.control).withContext(s.id).toBe('player');
  });
});

describe('Private parts of a sheet (visibility.ts)', () => {
  const sheet = { name: 'Agnes', system: { motivation: 'Her brother', trauma: 'The mill', dark_secret: 'Theft', relationships: { 0: { who: 'Karl', what: 'rival' } } } };

  it('knows which parts the API left out', () => {
    const cut = redact(sheet, ['system.trauma', 'system.dark_secret', 'system.relationships']);
    expect(cut.system.trauma).toBeUndefined();
    expect(cut.system.relationships).toBeUndefined();
    expect(cut.system.motivation).toBe('Her brother');
    expect(hiddenPaths(cut)).toEqual(['system.trauma', 'system.dark_secret', 'system.relationships']);
    expect(isHidden(cut, 'system.relationships.0.who')).toBeTrue();
    expect(isHidden(cut, 'system.motivation')).toBeFalse();
    expect(isHidden(sheet, 'system.trauma')).toBeFalse();
    expect(sheet.system.trauma).toBe('The mill');   // the original is untouched
  });

  it('says hidden, open or shared for a part of the page', () => {
    const cut = redact(sheet, ['system.trauma']);
    expect(partState(cut, ['system.trauma'])).toBe('hidden');
    expect(partState(sheet, ['system.trauma'])).toBe('open');
    expect(partState({ ...sheet, _shared: true }, ['system.trauma'])).toBe('shared');
    expect(partState({ ...sheet, _shared: true }, ['system.threats'], 'gm')).toBe('open');
  });

  it('never saves back what the API said it left out', () => {
    const cut = redact(sheet, ['system.trauma']);
    const out: any = withoutView({ ...cut, _shared: true });
    expect(out._hidden).toBeUndefined();
    expect(out._shared).toBeUndefined();
    expect(withoutView(sheet)).toBe(sheet);
  });

  it('refuses odd paths', () => {
    expect(privateFields({ private: { owner: ['system.ok', '../x', 7, 'a b'], gm: 'system.no' } })).toEqual({ owner: ['system.ok'], gm: [] });
    expect(hasPrivate({})).toBeFalse();
    expect(hasPrivate(rules)).toBeTrue();
  });

  it('no system’s live-table slot points into a private part (the log is the whole table’s)', () => {
    const root = 'src/assets/templates/';
    for (const g of readdirSync(root)) {
      const f = `${root}${g}/rules.json`;
      if (!existsSync(f)) continue;
      expect(privateSlots(JSON.parse(readFileSync(f, 'utf8')))).withContext(g).toEqual([]);
    }
    expect(privateSlots({ private: { owner: ['system.secret'] }, slots: [{ id: 'x', at: { aotm: 'system.secret.value' } }] })).toEqual(['x']);
    expect(privateSlots({ private: { ship: { gm: ['system.plot'] } }, teams: { ship: { slots: [{ id: 'y', at: { aotm: 'system.plot' } }] } } })).toEqual(['y']);
  });
});

describe('Vaesen: the guided creation', () => {
  const template = json('character/template.json');
  // a compendium answer as gm-central gives it (gm-central's `fields` on readable entries); invented names, not the book's
  const archEntries = [
    { id: 'w-v.scholar', name: 'Scholar', access: 'full', summary: 'A reader of old books.', fields: { key_attribute: 'Logic', key_skill: 'LEARNING', resources: '3–5' } },
    { id: 'w-v.tracker', name: 'Tracker', access: 'full', fields: { key_attribute: 'Precision', key_skill: 'RANGED COMBAT' } },
    { id: 'w-v.locked', name: 'Locked One', access: 'stub', summary: 'never shown', fields: { key_attribute: 'Logic' } },
  ];
  const talentEntries = [
    { id: 'w-v.t1', name: 'Bookworm', access: 'full', group: 'Scholar' },
    { id: 'w-v.t2', name: 'Keen Eye', access: 'full', group: 'Tracker' },
    { id: 'w-v.t3', name: 'Stubborn', access: 'full', group: 'General talents' },
  ];

  it('has the book’s twelve steps and the game’s numbers', () => {
    expect(creation.wizard).toBe('vaesen');
    expect(creation.sequence.length).toBe(12);
    expect(creation.ageGroups.map((g) => [g.key, g.attributePoints, g.skillPoints])).toEqual([['young', 15, 10], ['middle', 14, 12], ['old', 13, 14]]);
    expect(creation.limits).toEqual({ attribute: { min: 2, max: 4, keyMax: 5 }, skill: { min: 0, max: 2, keyMax: 3 } });
    for (const s of creation.sequence) expect(creation.steps[s].title).withContext(s).toEqual(jasmine.objectContaining({ en: jasmine.any(String), it: jasmine.any(String) }));
  });

  it('reads the archetypes from the compendium: key attribute and skill where the book is readable, the name only otherwise', () => {
    const a = archetypesFrom(archEntries, creation);
    expect(a.map((x) => x.name)).toEqual(['Locked One', 'Scholar', 'Tracker']);
    expect(a[1]).toEqual(jasmine.objectContaining({ keyAttribute: 'logic', keySkill: 'learning', resources: { min: 3, max: 5 }, readable: true }));
    expect(a[2].keySkill).toBe('ranged_combat');
    expect(a[0].keyAttribute).toBeUndefined();
    expect(a[0].summary).toBeUndefined();
    expect(keyOf('Close Combat')).toBe('close_combat');
    expect(rangeOf('2-4', { min: 1, max: 8 })).toEqual({ min: 2, max: 4 });
    expect(rangeOf('9', { min: 1, max: 8 })).toEqual({ min: 8, max: 8 });
  });

  it('offers the archetype’s own talents', () => {
    const t = talentsFrom(talentEntries);
    expect(talentsFor(t, 'Scholar').map((x) => x.name)).toEqual(['Bookworm']);
    expect(talentsFor(t, 'Nobody')).toEqual([]);
    expect(talentsFor(talentsFrom([{ id: 'w.x', name: 'X', access: 'full' }]), 'Scholar').map((x) => x.name)).toEqual(['X']);
  });

  it('spends the age group’s points inside the limits', () => {
    let ch = { ...freshChoices(creation), age: 'young', keyAttribute: 'logic', keySkill: 'learning' };
    expect(attributePoints(creation, ch)).toEqual({ total: 15, spent: 8, left: 7 });
    for (let i = 0; i < 5; i++) ch = stepAttribute(creation, ch, 'logic', 1);
    expect(ch.attributes['logic']).toBe(5);                        // the key attribute stops at 5
    for (let i = 0; i < 5; i++) ch = stepAttribute(creation, ch, 'physique', 1);
    expect(ch.attributes['physique']).toBe(4);                     // the others at 4
    ch = stepAttribute(creation, stepAttribute(creation, ch, 'precision', 1), 'precision', 1);
    expect(attributePoints(creation, ch).left).toBe(0);
    ch = stepAttribute(creation, ch, 'empathy', 1);
    expect(ch.attributes['empathy']).toBe(2);                      // no points left
    ch = stepAttribute(creation, ch, 'empathy', -1);
    expect(ch.attributes['empathy']).toBe(2);                      // never under 2
    for (let i = 0; i < 4; i++) ch = stepSkill(creation, ch, 'learning', 1);
    expect(ch.skills['learning']).toBe(3);
    for (let i = 0; i < 4; i++) ch = stepSkill(creation, ch, 'force', 1);
    expect(ch.skills['force']).toBe(2);
    expect(skillPoints(creation, ch)).toEqual({ total: 10, spent: 5, left: 5 });
    expect(missing(creation, ch, 'skills')).toEqual(['skillsLeft']);
    expect(missing(creation, ch, 'attributes')).toEqual([]);
    // another archetype: the old key attribute comes down to its new limit
    const other = clampToLimits(creation, { ...ch, keyAttribute: 'physique' });
    expect(other.attributes['logic']).toBe(4);
  });

  it('says what each step still needs', () => {
    const ch = freshChoices(creation);
    expect(missing(creation, ch, 'archetype')).toEqual(['archetype', 'keyAttribute', 'keySkill']);
    expect(missing(creation, ch, 'attributes')).toEqual(['age']);
    expect(missing(creation, ch, 'resources')).toEqual(['resources']);
    expect(missing(creation, { ...ch, resources: 6 }, 'resources', { resources: { min: 3, max: 5 } })).toEqual(['resources']);
    expect(missing(creation, ch, 'hooks')).toEqual(['motivation']);
    expect(missing(creation, ch, 'relationships')).toEqual([]);
  });

  it('makes the character with names and numbers only, the private parts in their fields', () => {
    const arch = archetypesFrom(archEntries, creation)[1];
    const talent = talentsFrom(talentEntries)[0];
    const ch = {
      ...freshChoices(creation), archetype: arch.id, keyAttribute: 'logic', keySkill: 'learning', age: 'middle', years: '34', name: 'Agnes Lind',
      attributes: { physique: 3, precision: 3, logic: 5, empathy: 3 }, skills: { ...freshChoices(creation).skills, learning: 3, investigation: 2 },
      resources: 4, motivation: 'Her brother', trauma: 'The mill fire', darkSecret: 'She stole', memento: 'A silver key',
      relationships: [{ who: 'Karl', what: 'owes me' }, { who: '', what: '' }], gear: [{ name: 'Lantern', bonus: '+1' }],
    };
    const s = buildCharacter(template, creation, ch, arch, talent, 'en');
    expect(s.game).toBe('vaesen');
    expect(s.name).toBe('Agnes Lind');
    expect(s.system.archetype).toBe('Scholar');
    expect(s.system.key_attribute).toBe('Logic');
    expect(s.system.attributes.logic.value).toBe(5);
    expect(s.system.skills.learning.value).toBe(3);
    expect(s.system.talents['0']).toEqual({ name: 'Bookworm', notes: '' });
    expect(s.system.trauma).toBe('The mill fire');
    expect(s.system.dark_secret).toBe('She stole');
    expect(s.system.relationships['0']).toEqual({ who: 'Karl', what: 'owes me' });
    expect(s.system.relationships['1']).toEqual({ who: '', what: '' });   // the blank rows stay for the sheet
    expect(s.system.equipment['0']).toEqual({ name: 'Lantern', bonus: '+1' });
    expect(s.system.creation).toEqual({ ruleset: 'vaesen', refs: [{ what: 'archetype', entryId: 'w-v.scholar' }, { what: 'talent', entryId: 'w-v.t1' }] });
    expect(JSON.stringify(s)).not.toContain('A reader of old books');     // the summary is shown, never kept
    const rows = summaryRows(creation, ch, arch, talent, 'it');
    expect(rows.find((r) => r.key === 'attributes')?.value).toBe('Fisico 3, Precisione 3, Logica 5, Empatia 3');
    expect(rows.some((r) => r.value.includes('She stole'))).toBeFalse();   // the secret isn't on the summary
  });
});
