import { fromProgeny, isProgeny, isProgenyFoundry, toProgeny } from './progeny';

// An invented character in Progeny's save shape (fields only).
const save = () => ({
  id: 'abc', name: 'Test Lick', description: 'night courier', sire: 'Someone', player: '', chronicle: '', sect: '',
  clan: 'Banu Haqim', predatorType: { name: 'Alleycat', pickedDiscipline: 'celerity', pickedSpecialties: [{ skill: 'brawl', name: 'Grappling' }], pickedMeritsAndFlaws: [] },
  touchstones: [{ name: 'Ada', description: 'a neighbour', conviction: 'Never harm a child' }], ambition: 'a', desire: 'b',
  attributes: { strength: 2, dexterity: 3, stamina: 2, charisma: 1, manipulation: 2, composure: 3, intelligence: 2, wits: 3, resolve: 2 },
  skills: { athletics: 2, brawl: 1, 'animal ken': 0, stealth: 3 },
  skillSpecialties: [], disciplines: [{ name: 'Power A', summary: 's', dicePool: '', level: 1, discipline: 'celerity', rouseChecks: 0, amalgamPrerequisites: [], description: '' }],
  rituals: [], bloodPotency: 1, generation: 12, maxHealth: 5, willpower: 5, experience: 0, humanity: 7, merits: [], flaws: [],
  ephemeral: { hunger: 2, superficialDamage: 1, aggravatedDamage: 0, superficialWillpowerDamage: 0, aggravatedWillpowerDamage: 0, humanityStains: 1, experienceSpent: 0 },
  version: 14,
});

describe('Progeny import', () => {
  it('recognises a Progeny save and nothing else', () => {
    expect(isProgeny(save())).toBeTrue();
    expect(isProgeny({ ...save(), game: 'vtm5' })).toBeFalse();
    expect(isProgeny({ name: 'x', attribs: [] })).toBeFalse();
    expect(isProgeny({ name: 'x', _stats: { systemId: 'pf2e' } })).toBeFalse();
    const { predatorType, ...noPredator } = save();
    expect(isProgeny(noPredator)).toBeFalse();
    expect(isProgenyFoundry({ name: 'x', type: 'vampire', system: { headers: {} } })).toBeTrue();
  });

  it('keeps the fields, names the game, keeps the play state and the source', () => {
    const c = fromProgeny(save());
    expect(c.game).toBe('vtm5');
    expect(c.type).toBe('character');
    expect(c.skills['animal ken']).toBe(0);
    expect(c.ephemeral.hunger).toBe(2);
    expect(c.ephemeral.humanityStains).toBe(1);
    expect(c.id).toBeUndefined();
    expect(c._source).toEqual({ app: 'progeny', version: 14, id: 'abc' });
    expect(c.disciplineLevels).toEqual({ celerity: 1 });
  });

  it('Discipline dots: Progeny\'s own when it has them, else the highest power', () => {
    const d = { ...save(), disciplines: [{ discipline: 'celerity', level: 1 }, { discipline: 'celerity', level: 3 }, { discipline: 'potence', level: 1 }], disciplineLevels: { potence: 2 } };
    expect(fromProgeny(d).disciplineLevels).toEqual({ celerity: 3, potence: 2 });
  });

  it('an old save without play state starts at Hunger 1', () => {
    const { ephemeral, ...old } = save();
    expect(fromProgeny(old).ephemeral).toEqual(jasmine.objectContaining({ hunger: 1, aggravatedDamage: 0 }));
  });

  it('goes back to a Progeny file', () => {
    const back = toProgeny({ ...fromProgeny(save()), aotm: 'x-1', img: 'p.png' });
    expect(back.game).toBeUndefined();
    expect(back.aotm).toBeUndefined();
    expect(back.id).toBe('abc');
    expect(back.attributes.wits).toBe(3);
  });
});
