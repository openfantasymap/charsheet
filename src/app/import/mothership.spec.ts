import { fromCompanion, humanise, isCompanionCharacter, isMoshFoundry, readMothership } from './mothership';
import { maybeMothership } from './mothership-sniff';
import companion from './testing/mothership-companion.sample.json';
import wrapped from './testing/mothership-companion-wrapped.sample.json';
import moshActor from './testing/mosh-actor.sample.json';

// The samples in ./testing are INVENTED (no real Mothership Companion export was at hand): the
// flat shape import/mothership.ts documents, a guessed variant, and a Foundry MoSh actor in the
// shape of the system's template.json. Fresh copies for each test.
const copy = (x: any) => JSON.parse(JSON.stringify(x));
const byType = (sheet: any, type: string) => sheet.items.filter((i: any) => i.type === type);

describe('Mothership import: Mothership Companion JSON', () => {
  it('lands on the paths the mothership1e slots read (Foundry MoSh)', () => {
    const r = readMothership(copy(companion));
    expect(r?.ok).toBeTrue();
    const [i] = (r as any).imports;
    expect(i.from).toBe('companion');
    const s = i.sheet;
    expect(s.game).toBe('mothership1e');
    expect(s.type).toBe('character');
    expect(s._stats).toEqual({ systemId: 'mosh' });
    expect(s.name).toBe('Dara Quell');
    expect(s.system.class.value).toBe('Scientist');
    expect(s.system.pronouns.value).toBe('she/her');
    expect(s.system.other.stress).toEqual({ value: 5, min: 2, max: 20 });
    expect(s.system.health).toEqual({ value: 9, min: 0, max: 14 });
    expect(s.system.hits).toEqual({ value: 1, min: 0, max: 2 });
    expect(s.system.credits.value).toBe('410');
    expect(s.system.stats.intellect.value).toBe(47);
    expect(s.system.stats.body.value).toBe(29);
    expect(s.system.stats.armor.value).toBe(3);
    expect(s.system.biography).toContain('Trinket: A keyring');
    expect(s.system.notes).toContain('Owes the quartermaster');
    expect(s.system.notes).toContain('Contractors: Okafor');
  });

  it('turns skills, gear, weapons, armour and conditions into MoSh items', () => {
    const { sheet, noRanks } = fromCompanion(copy(companion));
    expect(byType(sheet, 'skill').map((x: any) => x.name)).toEqual(['Chemistry', 'Zero G', 'Computers']);
    expect(noRanks).toBeTrue();
    const gear = byType(sheet, 'item');
    expect(gear.map((x: any) => [x.name, x.system.quantity])).toEqual([['Handheld Scanner', 1], ['Lucky Dice', 2]]);
    const [w] = byType(sheet, 'weapon');
    expect(w.name).toBe('Nail Driver');
    expect(w.system.damage).toBe('2d10');
    expect(w.system.wound).toBe('Gunshot');
    expect(w.system.ranges.value).toBe('Close');
    const [a] = byType(sheet, 'armor');
    expect(a.name).toBe('Vaccsuit');
    expect(a.system.armorPoints).toBe(3);
    expect(a.system.oxygenMax).toBe(12);
    expect(byType(sheet, 'condition').map((x: any) => [x.name, x.system.severity])).toEqual([['Jittery', 1], ['Sprained wrist', 2]]);
  });

  it('leaves out the rulebook words the app fills in, keeps the player’s own', () => {
    const { sheet, dropped } = fromCompanion(copy(companion));
    const gear = byType(sheet, 'item');
    expect(gear[0].system.description).toBe('');
    expect(gear[1].system.description).toBe("Dara's own, she never rolls them.");
    expect(byType(sheet, 'weapon')[0].system.description).toBe('');
    expect(JSON.stringify(sheet)).not.toContain('Catalogue words');
    expect(JSON.stringify(sheet)).not.toContain('Words a class gives');
    expect(dropped).toEqual(['bonusStat', 'creationComplete', 'description', 'highScore', 'skillTrainingMonthsRemaining',
      'skillTrainingYearsRemaining', 'thumbnailPath', 'traumaResponse']);
  });

  it('never keeps an owner, an app id as AOTM’s, or an app-internal picture path', () => {
    const { sheet } = fromCompanion(copy(companion));
    const text = JSON.stringify(sheet);
    expect(text).not.toContain('example.test');
    expect(text).not.toContain('images/characters');
    expect(sheet.owner).toBeUndefined();
    expect(sheet.aotm).toBeUndefined();
    expect(sheet.img).toBe('');
    expect(sheet._source).toEqual({ app: 'mothershipcompanion.com', file: 'json', id: '00000000-0000-4000-8000-000000000001' });
  });

  it('reports the fields it doesn’t know, and imports none of them', () => {
    const { sheet, unknown } = fromCompanion(copy(companion));
    expect(unknown).toEqual(['_about', 'favouriteSnack']);
    expect(JSON.stringify(sheet)).not.toContain('noodles');
  });

  it('reads the wrapped variant: several characters, nested stats and saves, ranked skills', () => {
    const r = readMothership(copy(wrapped)) as any;
    expect(r.ok).toBeTrue();
    expect(r.imports.length).toBe(1); // the entry without stats is not a character
    const { sheet, noRanks, unknown } = r.imports[0];
    expect(sheet.name).toBe('Teo Lind');
    expect(sheet.system.class.value).toBe('Marine');
    expect(sheet.system.stats.strength.value).toBe(40);
    expect(sheet.system.stats.speed.value).toBe(33);
    expect(sheet.system.stats.fear.value).toBe(28);
    expect(sheet.system.health).toEqual({ value: 18, min: 0, max: 20 });
    expect(sheet.system.credits.value).toBe('150');
    expect(sheet.system.xp.value).toBe(2);
    expect(sheet.system.attributes.level.value).toBe(1);
    expect(sheet.img).toBe('https://example.test/teo.png');
    expect(byType(sheet, 'skill').map((x: any) => [x.name, x.system.rank, x.system.bonus])).toEqual([['Military Training', 'Trained', 10], ['Athletics', 'Expert', 15]]);
    expect(noRanks).toBeFalse();
    expect(byType(sheet, 'weapon')[0].system.damage).toBe('1d5');
    expect(unknown).toEqual([]);
  });

  it('is tolerant: missing numbers get defaults, odd values are clamped, a bare array works', () => {
    const r = readMothership([{ name: '', strength: 'x', speed: 200, intellect: -4, combat: 30, sanity: 30, fear: 30, body: 30 }]) as any;
    const s = r.imports[0].sheet;
    expect(s.name).toBe('Unnamed');
    expect(s.system.stats.strength.value).toBe(0);
    expect(s.system.stats.speed.value).toBe(99);
    expect(s.system.stats.intellect.value).toBe(0);
    expect(s.system.other.stress.value).toBe(2);
    expect(s.items).toEqual([]);
  });

  it('says so when a file of characters holds none it can read', () => {
    expect(readMothership({ characters: [{ name: 'x' }] })).toEqual({ ok: false, why: 'empty' });
  });
});

describe('Mothership import: Foundry MoSh actor', () => {
  it('keeps the actor as it is, named as a mothership1e character', () => {
    const d = copy(moshActor);
    expect(isMoshFoundry(d)).toBeTrue();
    const r = readMothership(d) as any;
    const i = r.imports[0];
    expect(i.from).toBe('foundry');
    expect(i.sheet.game).toBe('mothership1e');
    expect(i.sheet.system.other.stress.value).toBe(6);
    expect(i.sheet.system.hits.value).toBe(1);
    expect(i.sheet.items.length).toBe(4);
    const { game, ...rest } = i.sheet;
    expect(rest).toEqual(copy(moshActor));
  });

  it('lists what the MoSh template doesn’t have (kept, not shown)', () => {
    const i = (readMothership(copy(moshActor)) as any).imports[0];
    expect(i.unknown).toEqual(['_about', 'items (gizmo)', 'system.homebrewMorale']);
  });

  it('leaves creatures and ships to the generic import', () => {
    expect(readMothership({ ...copy(moshActor), type: 'creature' })).toBeNull();
    expect(readMothership({ ...copy(moshActor), type: 'ship' })).toBeNull();
  });
});

describe('Mothership import: what it doesn’t read', () => {
  it('leaves other games’ files alone', () => {
    expect(readMothership({ name: 'A', game: 'coc7', strength: 50, speed: 1, intellect: 1, combat: 1, sanity: 1, fear: 1, body: 1 })).toBeNull();
    expect(readMothership({ name: 'A', attribs: [] })).toBeNull();
    expect(readMothership({ name: 'A', type: 'character', system: {}, _stats: { systemId: 'sta' } })).toBeNull();
    expect(readMothership({ name: 'A', game: 'mothership1e', sheet: 'essential', system: { tracks: {} } })).toBeNull();
    expect(isCompanionCharacter({ name: 'Brute', strength: 60, speed: 40, combat: 50 })).toBeFalse();
    expect(readMothership('text')).toBeNull();
  });

  it('the page’s cheap look matches what the reader reads', () => {
    expect(maybeMothership(copy(companion))).toBeTrue();
    expect(maybeMothership(copy(wrapped))).toBeTrue();
    expect(maybeMothership(copy(moshActor))).toBeTrue();
    expect(maybeMothership({ name: 'A', game: 'vtm5', attributes: {} })).toBeFalse();
    expect(maybeMothership({ schema_version: 3, type: 'character', character: { name: 'A', attribs: [] } })).toBeFalse();
    expect(maybeMothership(null)).toBeFalse();
  });

  it('humanises the app’s slugs, keeps words the player typed', () => {
    expect(humanise('heavy_machinery')).toBe('Heavy Machinery');
    expect(humanise('zeroG')).toBe('Zero G');
    expect(humanise('Zero-G Ops')).toBe('Zero-G Ops');
    expect(humanise('my own skill')).toBe('my own skill');
  });
});
