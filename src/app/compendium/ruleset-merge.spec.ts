// Merging duplicate rulesets and the family suggestions (gm-central §7.29): the words for reasons,
// moves, undo states, the merge body, and both dictionaries.
import { aliasLines, canMerge, conflictValue, familyReasonWords, keepWords, mergeBody, moveLines, pairReasonWords, Preview, splitWeak, survivorFirst, titled, undoWords, Pair } from './ruleset-merge';
import { MERGE_EN, MERGE_IT } from './ruleset-merge-strings';
import { formatMessage } from '../i18n/format';

const preview = (over: Partial<Preview> = {}): Preview => ({
  survivor: { id: 'gmc:gloom', title: 'Gloomharbor Tales' }, duplicates: [{ id: 'gmc:gloom-2', title: 'Gloomharbor Tales' }],
  after: { title: 'Gloomharbor Tales', fields: [] },
  moves: { works: [], titles: [], lists: {}, taken: [], compatible: [], dropped: [], family: [], compatibleWith: [], rulesets: {}, follow: [],
           suggestionsDismissed: 0, proposals: 0, compendiumCorrections: 0, sharing: 0 },
  files: { adventures: { count: 0, platform: [], others: 0 }, collections: { count: 0, platform: [], others: 0 } },
  packs: { datasets: [], seeds: [] }, aotm: { slugs: [] }, conflicts: [], warnings: [], errors: [], advice: null, undoDays: 30, fingerprint: 'f',
  ...over,
});

describe('ruleset merge words', () => {
  it('says why two rulesets look the same', () => {
    expect(pairReasonWords({ rule: 'same-title', weight: 0.9, title: 'brancalonia' })).toEqual({ key: 'rsmg.why.sameTitle', v: { title: 'brancalonia' } });
    expect(pairReasonWords({ rule: 'abbreviation', weight: 0.6, text: 'b68' })).toEqual({ key: 'rsmg.why.abbreviation', v: { text: 'B68' } });
    expect(pairReasonWords({ rule: 'similar-title', weight: 0.5, ratio: 0.912 }).v).toEqual({ pct: 91 });
    expect(pairReasonWords({ rule: 'publishers', weight: 0.15, publishers: ['acheron games'] }).key).toBe('rsmg.why.publishers');
  });

  it('lists what moves, naming rulesets and fields, and nothing for an empty duplicate', () => {
    expect(moveLines(preview())).toEqual([]);
    const p = preview({ moves: { ...preview().moves,
      works: [{ workId: 'work:a', title: 'Core Rules', from: 'gmc:gloom-2', role: 'core' }, { workId: 'work:b', title: 'Maps', from: 'gmc:gloom-2', role: 'supplement' }],
      titles: [{ lang: 'it', title: 'Racconti', from: 'gmc:gloom-2' }], lists: { keywords: [{ text: 'GHT', weight: 0.6 }], wikidata: [{ qid: 'Q9900101' }] },
      taken: [{ field: 'extends', from: 'gmc:gloom-2', value: 'blades' }, { field: 'edition', from: 'gmc:gloom-2' }], dropped: [{ field: 'compatible', rulesetId: 'blades', id: 'gmc:gloom-2', why: 'already_extends' }],
      sharing: 2 } });
    const lines = moveLines(p, (id) => ({ 'gmc:gloom-2': 'Gloom 2', blades: 'Blades in the Dark' } as any)[id] || id, (f) => `<${f}>`);
    expect(lines.map((l) => l.key)).toEqual(['rsmg.mv.works', 'rsmg.mv.title', 'rsmg.mv.list.keywords', 'rsmg.mv.list.wikidata', 'rsmg.mv.takenExtends', 'rsmg.mv.taken', 'rsmg.mv.dropped', 'rsmg.mv.sharing']);
    expect(lines[0].v).toEqual({ n: 2, list: 'Core Rules, Maps' });
    expect(lines[1].v).toEqual({ lang: 'IT', title: 'Racconti' });
    expect(lines[3].v['list']).toBe('Q9900101');
    expect(lines[4].v).toEqual({ value: 'Blades in the Dark', from: 'Gloom 2' });
    expect(lines[5].v).toEqual({ field: '<edition>', from: 'Gloom 2' });
    expect(lines[6].v).toEqual({ ruleset: 'Blades in the Dark', id: 'Gloom 2', base: 'gmc:gloom' });
  });

  it('says what keeps reading through the alias', () => {
    const p = preview({ files: { adventures: { count: 2, platform: [], others: 2 }, collections: { count: 0, platform: [], others: 0 } },
                        packs: { datasets: [{ id: 'gloom-srd', title: 'Gloom SRD' }], seeds: [] }, aotm: { slugs: ['b68'] } });
    expect(aliasLines(p).map((l) => l.key)).toEqual(['rsmg.alias.adventures', 'rsmg.alias.datasets', 'rsmg.alias.aotm']);
  });

  it('merges only without errors, and a built-in duplicate only once confirmed', () => {
    expect(canMerge(preview(), false)).toBeTrue();
    expect(canMerge(preview({ errors: [{ code: 'merge_loop', detail: 'x' }] }), true)).toBeFalse();
    const seeded = preview({ warnings: [{ code: 'seeded', rulesetId: 'aotm:x' }] });
    expect(canMerge(seeded, false)).toBeFalse();
    expect(canMerge(seeded, true)).toBeTrue();
    expect(canMerge(null, true)).toBeFalse();
  });

  it('sends only the choices made', () => {
    expect(mergeBody('a', ['b'])).toEqual({ survivor: 'a', duplicates: ['b'] });
    expect(mergeBody('a', ['b'], { prefer: { title: 'b', edition: 'survivor' }, roles: { 'work:x': 'core' }, confirmSeeded: true, expect: 'f', note: '  typo  ' }))
      .toEqual({ survivor: 'a', duplicates: ['b'], prefer: { title: 'b' }, roles: { 'work:x': 'core' }, confirmSeeded: true, expect: 'f', note: 'typo' });
  });

  it('shows a conflict’s values for people', () => {
    expect(conflictValue('title', { en: 'B68', it: 'B68 it' }, 'it')).toBe('B68 it');
    expect(conflictValue('extends', 'blades')).toBe('blades');
    expect(conflictValue('own', true)).toBe('✓');
    expect(conflictValue('period', { from: '2014-09', to: '2024-08' })).toBe('2014-09–2024-08');
    expect(conflictValue('edition', null)).toBe('—');
  });

  it('says whether a merge can be undone and what it keeps', () => {
    expect(undoWords({ possible: true, reason: null, until: '2027-01-29T10:00:00+00:00', keeps: [] }).key).toBe('rsmg.undo.until');
    expect(undoWords({ possible: true, reason: null, until: '2027-01-29T10:00:00+00:00', keeps: [{ rulesetId: 'a', field: 'edition', why: 'changed_since' }] }))
      .toEqual({ key: 'rsmg.undo.untilKeeps', v: { date: '2027-01-29', n: 1 } });
    expect(undoWords({ possible: false, reason: 'later_merge', until: null, keeps: [] }).key).toBe('rsmg.undo.no.later_merge');
    expect(keepWords({ rulesetId: 'gmc:gloom-2', field: 'works', why: 'placed_elsewhere', works: [{ workId: 'w', rulesetId: 'blades' }] }, (id) => id.toUpperCase()))
      .toEqual({ key: 'rsmg.keep.elsewhere', v: { n: 1, ruleset: 'BLADES' } });
    expect(keepWords({ rulesetId: 'a', field: 'core', why: 'changed_since', partial: true }).key).toBe('rsmg.keep.partial');
  });

  it('names a ruleset with its id (two often share a name)', () => {
    expect(titled({ id: 'gmc:brancalonia-2', title: 'Brancalonia' })).toBe('Brancalonia (gmc:brancalonia-2)');
    expect(titled({ id: 'gmc:x', title: null })).toBe('gmc:x');
  });

  it('puts the suggested survivor first', () => {
    const p = { a: { id: 'gmc:b', title: 'B' }, b: { id: 'gmc:a', title: 'A' }, suggested: { survivor: 'gmc:a', duplicate: 'gmc:b' } } as Pair;
    expect(survivorFirst(p).map((x) => x.id)).toEqual(['gmc:a', 'gmc:b']);
  });

  it('family reasons in words, the publisher-only ones apart', () => {
    expect(familyReasonWords({ source: 'wikidata', weight: 0.75, qid: 'Q1', label: 'Lantern Engine', found: 'title', item: 'Q2' }))
      .toEqual({ key: 'rsf.why.wikidataTitle', v: { what: 'Lantern Engine (Q1)', item: 'Q2' } });
    expect(familyReasonWords({ source: 'keyword', weight: 0.6, text: 'Lantern Engine', in: 'Copper Bells: a Lantern Engine game' }).key).toBe('rsf.why.keywordIn');
    expect(familyReasonWords({ source: 'publisher', weight: 0.3, publisher: 'Fictive Press', count: 2, of: 3 }).v).toEqual({ publisher: 'Fictive Press', n: 2, of: 3 });
    const mk = (id: string, weakOnly: boolean) => ({ rulesetId: id, title: id, works: 0, candidates: [], best: { base: 'b', title: 'B', confidence: 0.3, level: 'low' as const, reasons: [], weakOnly } });
    const s = splitWeak([mk('x', false), mk('y', true)]);
    expect(s.strong.map((x) => x.rulesetId)).toEqual(['x']);
    expect(s.weak.map((x) => x.rulesetId)).toEqual(['y']);
  });

  it('has every key in both languages, formatting cleanly', () => {
    expect(Object.keys(MERGE_EN).filter((k) => !(k in MERGE_IT))).toEqual([]);
    expect(Object.keys(MERGE_IT).filter((k) => !(k in MERGE_EN))).toEqual([]);
    for (const [lang, dict] of Object.entries({ en: MERGE_EN, it: MERGE_IT })) {
      for (const [k, m] of Object.entries(dict)) {
        const out = formatMessage(m, { n: 2, days: 30, title: 'T', keep: 'K', dup: 'D', ids: 'i', list: 'L', base: 'B', game: 'G', id: 'I', date: 'd', by: 'b', field: 'f', ruleset: 'R', from: 'F', value: 'V', text: 'x', pct: 9, qid: 'Q', publishers: 'P', publisher: 'P', of: 3, what: 'W', item: 'Q', in: 'X', with: 'Y', lang: 'IT', aotm: 'a', slugs: 's', detail: 'd', dups: 'D' }, lang);
        expect(`${k}: ${/[{}]/.test(out) ? out : 'ok'}`).toBe(`${k}: ok`);
      }
    }
  });
});
