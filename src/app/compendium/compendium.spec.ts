import { addReference, citation, compendiumLists, liveItemId, referenceItem, referencesOn, removeReference, storeLinks } from './compendium';
import { COMPENDIUM_EN, COMPENDIUM_IT } from './compendium-strings';
import { GmCentral } from '../workshop/gm-central';

const DND = {
  slots: [{ id: 'inventory', label: 'Items', kind: 'list', group: 'Items', control: 'master', at: {} }],
  compendium: { lists: [
    { id: 'spells', label: 'Spells', kinds: ['spell'], at: { array: 'items', type: 'spell' } },
    { id: 'features', label: 'Feats and features', kinds: ['feat', 'class', 'species', 'background'], at: { array: 'items', type: 'feat' } },
    { id: 'inventory', slot: 'inventory', kinds: ['item'], at: { array: 'items', type: 'loot' } },
  ] },
};
const COC = { slots: [{ id: 'inventory', label: 'Items', kind: 'list', control: 'master', at: { aotm: { array: 'items', type: 'item', name: 'name' } } }] };

const ENTRY: any = {
  id: 'w-tome.LanternWard', name: 'Lantern Ward', kind: 'spell', access: 'full', summary: 'Invented: a ring of light.',
  source: { key: 'w-tome', type: 'work', title: 'Tome of Lost Lanterns', workId: 'work:tome' },
  page: { label: '42' }, section: ['Chapter 3', 'Lantern Ward'],
  reference: { entryId: 'w-tome.LanternWard', ruleset: 'dnd-5.2', workId: 'work:tome', source: 'Tome of Lost Lanterns', page: { label: '42' }, section: ['Chapter 3', 'Lantern Ward'], name: 'Lantern Ward', kind: 'spell' },
  text: [{ heading: ['Chapter 3'], text: 'the full text of the book' }],
};

describe('compendium lists', () => {
  it('reads rules.json compendium lists, the slot giving its control', () => {
    const ls = compendiumLists(DND);
    expect(ls.map((l) => l.id)).toEqual(['spells', 'features', 'inventory']);
    expect(ls[2]).toEqual(jasmine.objectContaining({ slot: 'inventory', control: 'master', type: 'loot', label: 'Items', kinds: ['item'] }));
  });
  it('falls back to list slots for other systems', () => {
    const [inv] = compendiumLists(COC);
    expect(inv).toEqual(jasmine.objectContaining({ id: 'inventory', kinds: ['item'], array: 'items', type: 'item', control: 'master' }));
    expect(compendiumLists({})).toEqual([]);
  });
});

describe('references on sheets', () => {
  const [spells, , inv] = compendiumLists(DND);
  it('adds a reference and the summary, never the text', () => {
    const item = referenceItem(ENTRY, spells, 'dnd-5.2');
    expect(item.compendium.entryId).toBe('w-tome.LanternWard');
    expect(item.system.description).toBe('Invented: a ring of light.');
    expect(JSON.stringify(item)).not.toContain('full text');
    const { sheet, added } = addReference({ name: 'Brin', items: [{ type: 'weapon', name: 'Club' }] }, spells, item);
    expect(added).toBeTrue();
    expect(sheet.items.length).toBe(2);
    expect(addReference(sheet, spells, item).added).toBeFalse();
    expect(referencesOn(sheet, [spells, inv]).map((r) => r.ref.name)).toEqual(['Lantern Ward']);
    expect(removeReference(sheet, spells, 'w-tome.LanternWard').items.length).toBe(1);
  });
  it('a stub adds the reference without a summary', () => {
    const item = referenceItem({ ...ENTRY, access: 'stub', summary: undefined }, spells, 'dnd-5.2');
    expect(item.system).toBeUndefined();
    expect(item.compendium.page).toEqual({ label: '42' });
  });
  it('starts a list on a blank sheet; items get a quantity', () => {
    const item = referenceItem({ ...ENTRY, kind: 'item', name: 'Rope' }, inv, 'dnd-5.2');
    expect(item.system.quantity).toBe(1);
    expect(addReference({}, inv, item).sheet.items[0].type).toBe('loot');
  });
  it('finds references a live table added by id', () => {
    const sheet = { items: [{ type: 'loot', name: 'Rope', id: liveItemId('dnd-5.2', 'o-srd52.Rope') }] };
    const [r] = referencesOn(sheet, [inv]);
    expect(r.ref).toEqual(jasmine.objectContaining({ entryId: 'o-srd52.Rope', ruleset: 'dnd-5.2' }));
  });
});

describe('words', () => {
  it('cites work, page and section', () => {
    expect(citation(ENTRY)).toBe('Tome of Lost Lanterns, p. 42, Chapter 3 › Lantern Ward');
    expect(citation({ source: { title: 'SRD' }, section: ['Spells'] })).toBe('SRD, Spells');
  });
  it('lists each store once', () => {
    const l = storeLinks([{ title: 'Tome', listings: [{ productId: 'a', store: 'drivethrurpg', url: 'https://x/1' }, { productId: 'b', store: 'itchio', url: 'https://x/2' }, { productId: 'c', store: 'itchio', url: 'https://x/2' }] }]);
    expect(l.map((x) => x.store)).toEqual(['drivethrurpg', 'itchio']);
  });
  it('has every string in English and Italian', () => {
    expect(Object.keys(COMPENDIUM_IT).sort()).toEqual(Object.keys(COMPENDIUM_EN).sort());
    for (const v of Object.values(COMPENDIUM_IT)) expect(v).not.toMatch(/'/);
  });
  it('says the licence line plainly', () => {
    expect(COMPENDIUM_EN['cmp.sharedLine']).toBe('Books shared by your game master, for this table only');
  });
});

describe('the gm-central calls', () => {
  it('asks for a ruleset with the party, and an entry', async () => {
    const urls: string[] = [];
    const g = new GmCentral(() => 'https://gmc.test', () => ({ Authorization: 'Bearer t' }), async (u) => { urls.push(u); return new Response('{}', { status: 200 }); });
    await g.compendium('dnd5e', { q: 'lan', kind: 'spell', party: 'p1' });
    await g.compendiumEntry('dnd5e', 'w-tome.LanternWard', { party: 'p1' });
    await g.compendiumSharing('p1');
    expect(urls[0]).toBe('https://gmc.test/compendium/dnd5e?q=lan&kind=spell&party=p1');
    expect(urls[1]).toBe('https://gmc.test/compendium/dnd5e/entries/w-tome.LanternWard?party=p1');
    expect(urls[2]).toBe('https://gmc.test/parties/p1/compendium-sharing');
  });
});
