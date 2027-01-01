import { compendiumItems, isCompendiumRef, loadCompendiumRef, parseCompendiumRef, pickValue } from './compendium-ref';

describe('compendium: refs (compendium-ref.ts)', () => {
  it('reads a ref', () => {
    expect(isCompendiumRef('compendium:aotm:drukmahora?class=Indomito')).toBeTrue();
    expect(isCompendiumRef('archives:bitd/classes')).toBeFalse();
    expect(parseCompendiumRef('compendium:aotm:drukmahora?class=Indomito')).toEqual({ ruleset: 'aotm:drukmahora', query: { class: 'Indomito' } });
    expect(parseCompendiumRef('compendium:gmc:vaesen?class=Archetype&q=doc&evil=1')).toEqual({ ruleset: 'gmc:vaesen', query: { class: 'Archetype', q: 'doc' } });
    expect(parseCompendiumRef('compendium:')).toBeNull();
  });

  it('keeps only the entries the reader may read, as items with a reference', () => {
    const items = compendiumItems({ entries: [
      { id: 'w.a', name: 'A', summary: 'Progenie: X.', class: 'Indomito', access: 'full', tags: ['t'], source: { workId: 'work:w' } },
      { id: 'w.b', name: 'B', class: 'Indomito', access: 'stub', missingWorks: ['work:w'] },
    ] }, 'aotm:drukmahora');
    expect(items.length).toBe(1);
    expect(items[0]).toEqual({ _id: 'w.a', name: 'A', summary: 'Progenie: X.', class: 'Indomito', tags: ['t'],
      ref: { ruleset: 'aotm:drukmahora', entryId: 'w.a', workId: 'work:w' } });
    expect(compendiumItems(undefined, 'x')).toEqual([]);
  });

  it('asks gm-central for one class, at most 100, in the page language', async () => {
    const calls: any[] = [];
    const items = await loadCompendiumRef('compendium:aotm:drukmahora?class=Indomito', async (m, p, b, q) => {
      calls.push([m, p, q]);
      return { entries: [{ id: 'e1', name: 'N', access: 'full' }] };
    }, 'it');
    expect(calls).toEqual([['GET', '/compendium/aotm%3Adrukmahora', { class: 'Indomito', limit: '100', lang: 'it' }]]);
    expect(items.map((i) => i.name)).toEqual(['N']);
  });

  it('takes a value from a pick: a path, or a match in a text', () => {
    const p = { name: 'Rasko', summary: 'Soprannome: Il Rugginoso; Progenie: Ferrovecchi (Tratti: A · B, C); Competenze: X · Y; Caratteristiche: Agilità 2d10, Possanza 2d6.' };   // invented
    expect(pickValue(p, 'name')).toBe('Rasko');
    expect(pickValue(p, { match: 'Possanza 2d(\\d+)', as: 'number' })).toBe(6);
    expect(pickValue(p, { match: 'Progenie: ([^;(]+)' })).toBe('Ferrovecchi');
    expect(pickValue(p, { match: 'Tratti: ([^)]+)\\)', as: 'list', split: ' · ' })).toEqual(['A', 'B, C']);
    expect(pickValue(p, { match: 'Dono: ([^;(]+)' })).toBeUndefined();
    expect(pickValue(p, { path: 'nope', match: '.' })).toBeUndefined();
  });
});
