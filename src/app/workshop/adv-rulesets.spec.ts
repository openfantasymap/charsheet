import {
  bookMark, compatibleRulesets, createRulesets, groupPresets, hasRuleset, isNarrowed, listWords, NO_RULESET, offeredBooks,
  otherRulesetSources, ownRulesets, partyRuleset, rulesetName, rulesetsIn, searchScope, viewerBooksFor,
} from './adv-rulesets';
import { ADV_RULESETS_EN, ADV_RULESETS_IT } from './adv-rulesets-strings';
import { GmCentral } from './gm-central';

// Every book below is invented; real game systems are named only as ruleset titles.
const DND = { id: 'dnd-5.2', title: 'D&D 5e, 2024 rules (SRD 5.2)', edition: '5.2 (2024) edition', main: true, compatible: false };
const OLD = { id: 'dnd-5e-2014', title: 'D&D 5e, 2014 rules (SRD 5.1)', edition: '5e 2014 edition', main: false, compatible: true, via: 'dnd-5.2' };
const SW = { id: 'gmc:savage-worlds', title: 'Savage Worlds', edition: null, main: false, compatible: false };
const adv = (over: any = {}) => ({ rulesets: ['dnd-5.2'], multiRuleset: false, rulesetInfo: [DND, OLD], ...over });
const book = (over: any) => ({ productId: 'drivethrurpg:1', title: 'A book', platform: 'drivethrurpg', owned: true, indexed: false, ...over });

describe('adventures and rulesets', () => {
  it('names a ruleset by its title', () => {
    expect(rulesetName({ title: 'Savage Worlds', edition: null })).toBe('Savage Worlds');
    expect(rulesetName({ title: 'D&D 5e, 2014 rules (SRD 5.1)', edition: '5e 2014 edition' })).toBe('D&D 5e, 2014 rules (SRD 5.1)');
    expect(rulesetName({ id: 'blades' })).toBe('blades');
    expect(rulesetName(null)).toBe('');
  });

  it('tells the adventure’s own rulesets (the main one first) from the compatible ones', () => {
    const a = adv({ rulesets: ['dnd-5.2', 'gmc:savage-worlds'], rulesetInfo: [DND, SW, OLD] });
    expect(ownRulesets(a).map((r) => r.id)).toEqual(['dnd-5.2', 'gmc:savage-worlds']);
    expect(ownRulesets(a)[0].main).toBe(true);
    expect(compatibleRulesets(a).map((r) => r.id)).toEqual(['dnd-5e-2014']);
    // an answer without titles still shows its ids
    expect(ownRulesets({ rulesets: ['blades'] })).toEqual([{ id: 'blades', title: 'blades', main: true }]);
    expect(ownRulesets({})).toEqual([]);
    expect(ownRulesets(undefined)).toEqual([]);
  });

  it('narrows only an adventure that has a ruleset and does not mix them', () => {
    expect(isNarrowed(adv())).toBe(true);
    expect(isNarrowed(adv({ multiRuleset: true }))).toBe(false);
    expect(isNarrowed({ rulesets: [] })).toBe(false);
    expect(isNarrowed(undefined)).toBe(false);
    expect(hasRuleset({})).toBe(false);
  });

  it('says which rulesets a lookup or AI help reads', () => {
    expect(searchScope(adv(), 'and')).toEqual({ key: 'compatible', rulesets: 'D&D 5e, 2024 rules (SRD 5.2)', compatible: '5e 2014 edition' });
    expect(searchScope(adv({ rulesetInfo: [DND] }), 'and').key).toBe('own');
    expect(searchScope(adv({ multiRuleset: true }), 'and').key).toBe('all');
    expect(searchScope({ rulesets: [] }, 'and').key).toBe('any');
    expect(searchScope(adv(), 'and', true).key).toBe('every');
    expect(searchScope(adv({ rulesets: ['dnd-5.2', 'gmc:savage-worlds'], rulesetInfo: [DND, SW] }), 'e').rulesets).toBe('D&D 5e, 2024 rules (SRD 5.2) e Savage Worlds');
    expect(listWords(['a', 'b', 'c'], 'and')).toBe('a, b and c');
    // every scope key has its words, for lookups and for AI help, in both languages
    for (const d of [ADV_RULESETS_EN, ADV_RULESETS_IT]) {
      for (const k of ['any', 'all', 'own', 'compatible', 'every']) expect(d[`ar.scope.${k}`]).toBeTruthy();
      for (const k of ['any', 'all', 'own', 'compatible']) expect(d[`ar.ai.${k}`]).toBeTruthy();
    }
  });

  it('marks a book by gm-central’s answer', () => {
    expect(bookMark({ ruleset: 'dnd-5.2' })).toBe('own');
    expect(bookMark({ ruleset: 'dnd-5e-2014', compatible: true })).toBe('compatible');
    expect(bookMark({ unassigned: true })).toBe('unassigned');
    expect(bookMark({ ruleset: 'blades', otherRuleset: true })).toBe('other');
    expect(bookMark({})).toBe('unassigned');   // also when nothing is narrowed (more than one ruleset)
  });

  it('finds the sources that are books from another ruleset', () => {
    const rec = { sources: [{ id: 'a', title: 'Tome of Lost Lanterns', ruleset: 'dnd-5.2' }, { id: 'b', title: 'Gloomharbor Frontier Core Rules', ruleset: 'gmc:savage-worlds', otherRuleset: true }] };
    expect(otherRulesetSources(rec).map((s) => s.id)).toEqual(['b']);
    expect(otherRulesetSources({})).toEqual([]);
  });

  it('builds the viewer’s books message: rulesets in words, the others marked, the box only when narrowed', () => {
    const tome = book({ productId: 'drivethrurpg:100201', title: 'Tome of Lost Lanterns', ruleset: 'dnd-5.2', rulesetTitle: 'D&D 5e, 2024 rules (SRD 5.2)' });
    const old = book({ productId: 'drivethrurpg:100202', title: 'Lanterns of the Old Edition', ruleset: 'dnd-5e-2014', rulesetTitle: 'D&D 5e, 2014 rules (SRD 5.1)', compatible: true, edition: '5e 2014 edition' });
    const almanac = book({ productId: 'drivethrurpg:100404', title: 'A Harbourmaster’s Almanac', unassigned: true });
    const frontier = book({ productId: 'drivethrurpg:100401', title: 'Gloomharbor Frontier Core Rules', ruleset: 'gmc:savage-worlds', rulesetTitle: 'Savage Worlds', otherRuleset: true });
    const notMine = book({ productId: 'drivethrurpg:9', title: 'Somebody else’s', owned: false });
    const narrowed = viewerBooksFor([tome, old, almanac, notMine], { narrowed: true, allRulesets: false, hidden: 1, rulesets: [DND, OLD], multiRuleset: false }, adv());
    expect(narrowed.scope).toBe('rulesets');
    expect(narrowed.books).toEqual([
      { productId: 'drivethrurpg:100201', title: 'Tome of Lost Lanterns', ruleset: 'D&D 5e, 2024 rules (SRD 5.2)' },
      { productId: 'drivethrurpg:100202', title: 'Lanterns of the Old Edition', ruleset: '5e 2014 edition' },
      { productId: 'drivethrurpg:100404', title: 'A Harbourmaster’s Almanac' },
    ]);
    expect(narrowed.rulesetTitles['dnd-5e-2014']).toBe('D&D 5e, 2014 rules (SRD 5.1)');
    const every = viewerBooksFor([tome, old, almanac, frontier], { narrowed: false, allRulesets: true, hidden: 0, rulesets: [DND, OLD], multiRuleset: false }, adv());
    expect(every.scope).toBe('all');
    expect(every.books[3]).toEqual({ productId: 'drivethrurpg:100401', title: 'Gloomharbor Frontier Core Rules', ruleset: 'Savage Worlds', other: true });
    expect(every.rulesetTitles['gmc:savage-worlds']).toBe('Savage Worlds');
    // no ruleset, or more than one: no box (the viewer's field is as it always was)
    expect(viewerBooksFor([tome, frontier], { narrowed: false, allRulesets: true, hidden: 0, rulesets: [], multiRuleset: false }, { rulesets: [] }).scope).toBeUndefined();
    expect(viewerBooksFor([tome, frontier], null, adv({ multiRuleset: true })).scope).toBeUndefined();
    // a cited book's ruleset is named too (the viewer marks the adventure's own sources by it)
    expect(viewerBooksFor([], null, { ...adv(), sources: [{ id: 's', ruleset: 'blades', rulesetTitle: 'Blades in the Dark' }] }).rulesetTitles['blades']).toBe('Blades in the Dark');
  });

  it('offers the books to cite in gm-central’s order, without the adventure’s sources', () => {
    const mine = [
      book({ productId: 'drivethrurpg:1', workId: 'work:tome', title: 'Tome of Lost Lanterns', ruleset: 'dnd-5.2', rulesetTitle: 'D&D' }),
      book({ productId: 'drivethrurpg:2', workId: 'work:old', title: 'Lanterns of the Old Edition', ruleset: 'dnd-5e-2014', compatible: true, edition: '5e 2014 edition' }),
      book({ productId: 'drivethrurpg:3', workId: 'work:almanac', title: 'A Harbourmaster’s Almanac', unassigned: true }),
      book({ productId: 'drivethrurpg:4', workId: 'work:frontier', title: 'Gloomharbor Frontier Core Rules', ruleset: 'gmc:savage-worlds', rulesetTitle: 'Savage Worlds', otherRuleset: true }),
    ];
    const found = [book({ productId: 'itchio:7', workId: 'work:tome', title: 'Tome of Lost Lanterns' }), book({ productId: 'drivethrurpg:5', title: 'A Book of Bridges', owned: false, ruleset: 'dnd-5.2' })];
    const out = offeredBooks(mine, found, { sources: [{ id: 's', productId: 'drivethrurpg:9', workId: 'work:old' }] });
    expect(out.map((b) => [b.title, b.mark])).toEqual([
      ['Tome of Lost Lanterns', 'own'], ['A Book of Bridges', 'own'], ['A Harbourmaster’s Almanac', 'unassigned'], ['Gloomharbor Frontier Core Rules', 'other'],
    ]);
    expect(out[3].rulesetTitle).toBe('Savage Worlds');
    expect(offeredBooks(mine, [], undefined, 'gloom').map((b) => b.productId)).toEqual(['drivethrurpg:4']);
    expect(offeredBooks(mine, [], undefined, 'drivethrurpg:3').length).toBe(1);
  });

  it('groups a party’s presets: its ruleset’s, then the others', () => {
    const g = groupPresets([{ match: 'ruleset' as const, id: 1 }, { match: 'other' as const, id: 2 }, { match: 'any' as const, id: 3 }, { match: 'compatible' as const, id: 4 }, { id: 5 }]);
    expect(g.mine.map((p: any) => p.id)).toEqual([1, 3, 4, 5]);
    expect(g.others.map((p: any) => p.id)).toEqual([2]);
  });

  it('sends the ruleset the form shows for a blank page or a template, and keeps a copy’s own', () => {
    expect(createRulesets('blank', 'dnd-5.2')).toEqual(['dnd-5.2']);
    expect(createRulesets('blank', '')).toEqual([]);            // "No ruleset (system-neutral)", on purpose
    expect(createRulesets('template', NO_RULESET)).toEqual([]);
    expect(createRulesets('copy', '')).toBeUndefined();          // the original's, its book's, or the party's
    expect(createRulesets('import', '')).toBeUndefined();
    expect(createRulesets('copy', 'blades')).toEqual(['blades']);
  });

  it('lists the rulesets the adventures name, for the filter', () => {
    const list = [adv(), adv({ rulesets: ['gmc:savage-worlds', 'dnd-5.2'], rulesetInfo: [{ ...SW, main: true }, { ...DND, main: false }] }), { rulesets: [] }];
    expect(rulesetsIn(list).map((r) => r.id)).toEqual(['dnd-5.2', 'gmc:savage-worlds']);
    expect(rulesetsIn([])).toEqual([]);
  });

  it('finds the ruleset a party plays', () => {
    const rs = [{ id: 'dnd-5.2', aotm: ['dnd5e'] }, { id: 'dnd-5e-2014', aotm: [] }, { id: 'blades', aotm: ['bitd'] }, { id: 'gmc:savage-worlds', aotm: [] }];
    expect(partyRuleset(rs, 'bitd')).toBe('blades');
    expect(partyRuleset(rs, 'dnd5e')).toBe('dnd-5.2');
    expect(partyRuleset(rs, 'dnd5e', 'dnd-5e-2014')).toBe('dnd-5e-2014');   // the edition the master chose
    expect(partyRuleset(rs, 'gmc:savage-worlds')).toBe('gmc:savage-worlds');
    expect(partyRuleset(rs, 'unknown')).toBe('');
    expect(partyRuleset(rs, null)).toBe('');
  });

  it('has every word in both languages, and the switch says what the brief asks', () => {
    expect(Object.keys(ADV_RULESETS_IT).sort()).toEqual(Object.keys(ADV_RULESETS_EN).sort());
    expect(ADV_RULESETS_EN['ar.multi']).toBe('More than one ruleset');
    expect(ADV_RULESETS_IT['ar.multi']).toBe('Più regolamenti');
    expect(ADV_RULESETS_EN['ar.multiHelp']).toBe('The workshop then offers books and rules from every ruleset you own.');
    expect(ADV_RULESETS_EN['ar.none']).toBe('No ruleset (system-neutral)');
    expect(ADV_RULESETS_EN['ar.showAll']).toBe('Show books from every ruleset');
    expect(ADV_RULESETS_EN['ar.attachAnyway']).toBe('Attach anyway');
    for (const d of [ADV_RULESETS_EN, ADV_RULESETS_IT]) for (const v of Object.values(d)) expect(v).not.toMatch(/'/); // typographic apostrophes
  });
});

describe('gm-central’s ruleset calls', () => {
  const calls: { method: string; url: string; body?: any }[] = [];
  const gmc = new GmCentral(() => 'https://gmc.test', () => ({}), async (url, init) => {
    calls.push({ method: String(init?.method), url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(url.includes('/catalogue/') ? { products: [], scope: null } : []), { status: 200 });
  });
  beforeEach(() => (calls.length = 0));

  it('asks for a party’s presets, the filtered list, the narrowed and widened picker, and the fit', async () => {
    await gmc.presets();
    await gmc.presets({ ruleset: 'blades', allRulesets: true });
    await gmc.adventures('none');
    await gmc.adventures();
    await gmc.catalogue('lantern', { adventureId: 'a1' });
    await gmc.catalogue('', { adventureId: 'a1', allRulesets: true, owned: true });
    await gmc.adventureFit('p 1', 'a1');
    expect(calls.map((c) => c.url.replace('https://gmc.test', ''))).toEqual([
      '/presets/adventures', '/presets/adventures?ruleset=blades&allRulesets=true', '/adventures?ruleset=none', '/adventures',
      '/catalogue/products?q=lantern&adventureId=a1', '/catalogue/products?adventureId=a1&allRulesets=true&owned=true',
      '/parties/p%201/adventure-fit?adventureId=a1',
    ]);
  });

  it('sends the rulesets on create and patch, and the adventure with a lookup', async () => {
    await gmc.create({ from: 'blank', rulesets: [], partyId: 'p1' });
    await gmc.patch('a1', { rulesets: ['dnd-5.2'] });
    await gmc.patch('a1', { multiRuleset: true });
    await gmc.lore('wax seal', { adventureId: 'a1' });
    await gmc.lore('wax seal', { adventureId: 'a1', allRulesets: true });
    expect(calls[0].body).toEqual({ from: 'blank', rulesets: [], partyId: 'p1' });
    expect(calls[1].body).toEqual({ rulesets: ['dnd-5.2'] });
    expect(calls[2].body).toEqual({ multiRuleset: true });
    expect(calls[3].body).toEqual({ query: 'wax seal', k: 5, adventureId: 'a1' });
    expect(calls[4].body).toEqual({ query: 'wax seal', k: 5, adventureId: 'a1', allRulesets: true });
  });
});
