// Base rulesets and the merged compendium (gm-central §7.18): families in the pickers, the
// essential sheet a family starts from, merged entries' sources, and the words for both.
import { basesOf, draftToForm, emptyForm, essentialLine, essentialToForm, FAMILY, familyGroups, familyMembers, familyOf, filterByRuleset, formToEssential, rulesetBody, MyRulesets } from './rulesets';
import { otherSources, provenanceKey, provenanceVals, readableCount, splitPairs, Entry } from './compendium';
import { COMPENDIUM_EN, COMPENDIUM_IT } from './compendium-strings';
import { RULESETS_EN, RULESETS_IT } from './rulesets-strings';
import { blankEssential } from '../essential';
import { bookMark, familyRulesets, ownRulesets, searchScope } from '../workshop/adv-rulesets';

const rs = [
  { id: 'gmc:2d20', title: '2d20 System', kind: 'base' as const, chain: [], family: 'gmc:2d20', familyTitle: '2d20 System' },
  { id: 'sta', title: 'Star Trek Adventures', kind: 'game' as const, extends: 'gmc:2d20', chain: ['gmc:2d20'], family: 'gmc:2d20', familyTitle: '2d20 System' },
  { id: 'aotm:fallout', title: 'Fallout', kind: 'game' as const, extends: 'gmc:2d20', chain: ['gmc:2d20'], family: 'gmc:2d20', familyTitle: '2d20 System' },
  { id: 'gmc:hack', title: 'A Starship Hack', kind: 'game' as const, extends: 'sta', chain: ['sta', 'gmc:2d20'], family: 'gmc:2d20', familyTitle: '2d20 System' },
  { id: 'dnd-5.2', title: 'D&D 5e', kind: 'game' as const, chain: [], family: null },
];

describe('families in the pickers', () => {
  it('groups each base with the games extending it, the rulesets of no family last', () => {
    const g = familyGroups(rs);
    expect(g.map((x) => x.base)).toEqual(['gmc:2d20', null]);
    expect(g[0].items.map((r) => r.id)).toEqual(['gmc:2d20', 'gmc:hack', 'aotm:fallout', 'sta']);
    expect(g[0].title).toBe('2d20 System');
    expect(g[1].items.map((r) => r.id)).toEqual(['dnd-5.2']);
    // a family whose base is not in the list still gets its title
    expect(familyGroups(rs.filter((r) => r.id === 'sta'))[0].title).toBe('2d20 System');
    expect(familyGroups([{ id: 'x', title: 'X' }])).toEqual([{ base: null, title: '', items: [{ id: 'x', title: 'X' }] }]);
  });
  it('a family filter takes the base and every game extending it, transitively', () => {
    expect([...familyMembers('gmc:2d20', rs)].sort()).toEqual(['aotm:fallout', 'gmc:2d20', 'gmc:hack', 'sta']);
    expect([...familyMembers('sta', rs)].sort()).toEqual(['gmc:hack', 'sta']);  // a sibling is not family
    const my: MyRulesets = { rulesets: rs, works: { 'work:a': { rulesetId: 'sta', role: 'core' }, 'work:b': { rulesetId: 'dnd-5.2', role: 'core' }, 'work:c': { rulesetId: 'aotm:fallout', role: 'core' } } };
    const books = [{ workId: 'work:a' }, { workId: 'work:b' }, { workId: 'work:c' }, { workId: null }];
    expect(filterByRuleset(books, my, FAMILY + 'gmc:2d20').map((b) => b.workId)).toEqual(['work:a', 'work:c']);
    expect(basesOf(rs).map((r) => r.id)).toEqual(['gmc:2d20']);
    expect(familyOf(rs[1])).toBe('2d20 System');
    expect(familyOf(rs[4])).toBe('');
  });
});

describe('the starting sheet', () => {
  it('reads and writes the editors’ lines', () => {
    const f = { roll: 'pool:d6', tracks: 'Stress: 9\nMomentum: 6 (gm)\nHarm', stats: 'Insight\nAgility: d8', conditions: 'Lesser harm\n\n' };
    const e = formToEssential(f)!;
    expect(e).toEqual({ roll: 'pool:d6', tracks: [{ label: 'Stress', max: 9 }, { label: 'Momentum', max: 6, control: 'master' }, { label: 'Harm' }],
      stats: [{ label: 'Insight' }, { label: 'Agility', value: 'd8' }], conditions: ['Lesser harm'] });
    expect(formToEssential(essentialToForm(e))).toEqual(e);
    expect(formToEssential({ roll: '', tracks: '', stats: '', conditions: '' })).toBeNull();
    expect(essentialLine(e)).toBe('tracks: Stress, Momentum, Harm; stats: Insight, Agility; conditions: Lesser harm');
  });
  it('a new character starts from it', () => {
    const c = blankEssential('Bo', 'sta', { roll: 'pool:d6', tracks: [{ label: 'Stress' }, { label: 'Momentum', max: 6, control: 'master' }], stats: [{ label: 'Agility', value: 'd8' }], conditions: ['Shaken'] });
    expect(c.system.roll).toBe('pool:d6');
    expect(c.system.tracks).toEqual({ stress: { label: 'Stress', value: 0, max: null, n: 0 }, momentum: { label: 'Momentum', value: 6, max: 6, n: 1, control: 'master' } });
    expect(c.system.stats.agility).toEqual({ label: 'Agility', value: 'd8', n: 0 });
    expect(c.system.conditions.shaken).toEqual({ label: 'Shaken', on: false, n: 0 });
    expect(blankEssential('Bo', 'x').system.tracks).toEqual({});  // no preset: blank as before
  });
  it('a new ruleset from a family names the base it extends', () => {
    const f = { ...emptyForm(), en: 'Dune Stand-in', extends: 'gmc:2d20' };
    expect(rulesetBody(f)).toEqual({ title: { en: 'Dune Stand-in' }, extends: 'gmc:2d20' });
    expect(rulesetBody({ ...emptyForm(), en: 'Cypher', kind: 'base' })).toEqual({ title: { en: 'Cypher' }, kind: 'base' });
    expect(draftToForm({ title: { en: 'X' }, extends: 'gmc:fitd' }).extends).toBe('gmc:fitd');
    expect(draftToForm({ title: { en: 'X' }, base: true }).kind).toBe('base');
  });
});

describe('merged entries', () => {
  const e: Entry = {
    id: 'w-sta.Momentum', name: 'Momentum', kind: 'rule', access: 'full', via: 'yours',
    source: { key: 'w-sta', type: 'work', title: 'Starship Core', provenance: 'core' },
    merged: true,
    sources: [
      { entryId: 'w-sta.Momentum', name: 'Momentum', kind: 'rule', access: 'full', source: { key: 'w-sta', type: 'work', title: 'Starship Core', provenance: 'core' } },
      { entryId: 'o-twod20.Momentum', name: 'Momentum', kind: 'rule', access: 'full', source: { key: 'o-twod20', type: 'open', title: 'Engine SRD', provenance: 'base', baseTitle: '2d20 System', base: 'gmc:2d20' } },
      { entryId: 'w-old.Momentum', name: 'Momentum', kind: 'rule', access: 'stub', source: { key: 'w-old', type: 'work', title: 'Old Core', provenance: 'compatible', edition: '1st edition' } },
    ],
  };
  it('names each source’s provenance in both languages', () => {
    expect(provenanceKey(e.sources![1].source)).toBe('cmp.prov.base');
    expect(provenanceVals(e.sources![1].source)).toEqual({ base: '2d20 System', edition: '' });
    expect(provenanceVals(e.sources![2].source).edition).toBe('1st edition');
    expect(provenanceKey({ key: 'o-x', type: 'open', title: 'X' })).toBe('cmp.prov.open');  // an older gm-central
    for (const k of ['core', 'quickstart', 'expansion', 'supplement', 'open', 'base', 'compatible']) {
      expect(COMPENDIUM_EN[`cmp.prov.${k}`]).toBeTruthy();
      expect(COMPENDIUM_IT[`cmp.prov.${k}`]).toBeTruthy();
    }
    expect(COMPENDIUM_IT['cmp.prov.base'].replace('{base}', '2d20')).toBe('Regola base 2d20');
    expect(COMPENDIUM_EN['cmp.prov.base'].replace('{base}', '2d20 System')).toBe('2d20 System base rules');
  });
  it('the others, what can be read, and the pairs an editor splits', () => {
    expect(otherSources(e).map((m) => m.entryId)).toEqual(['o-twod20.Momentum', 'w-old.Momentum']);
    expect(readableCount(e)).toEqual({ n: 2, of: 3 });
    expect(splitPairs(e, 'w-old.Momentum')).toEqual([['w-old.Momentum', 'w-sta.Momentum'], ['w-old.Momentum', 'o-twod20.Momentum']]);
    expect(otherSources({ ...e, sources: undefined })).toEqual([]);
  });
  it('every bases string is in both languages', () => {
    const en = Object.keys(RULESETS_EN).filter((k) => k.startsWith('bas.'));
    expect(en.length).toBeGreaterThan(20);
    expect(en.filter((k) => !RULESETS_IT[k])).toEqual([]);
    const cen = Object.keys(COMPENDIUM_EN).filter((k) => k.startsWith('cmp.') && !COMPENDIUM_IT[k]);
    expect(cen).toEqual([]);
  });
});

describe('adventures of a family', () => {
  const rec = { rulesets: ['gmc:2d20'], rulesetInfo: [
    { id: 'gmc:2d20', title: '2d20 System', main: true, compatible: false },
    { id: 'sta', title: 'Star Trek Adventures', main: false, compatible: false, family: true, relation: 'extends' as const },
  ] };
  it('its own rulesets leave the family out; lookups say they read it too', () => {
    expect(ownRulesets(rec).map((r) => r.id)).toEqual(['gmc:2d20']);
    expect(familyRulesets(rec).map((r) => r.id)).toEqual(['sta']);
    expect(searchScope(rec, 'and')).toEqual({ key: 'compatible', rulesets: '2d20 System', compatible: 'Star Trek Adventures' });
    expect(bookMark({ ruleset: 'sta', family: 'extends' })).toBe('compatible');
  });
});
