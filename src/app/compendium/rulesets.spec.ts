import { draftToForm, emptyForm, formProblem, missingBody, previewId, proposalOutcome, rulesetBody, slugOf, MissingSystem } from './rulesets';
import { ALL, UNASSIGNED, acceptBody, changedFields, countsLine, editionMark, filterByRuleset, formatWeighted, groupByRuleset, keysAtLeast, parseWeighted, percent, reasonWords, rulesetChoices, MyRulesets, Suggestion } from './rulesets';

const my: MyRulesets = {
  rulesets: [
    { id: 'dnd-5.2', title: 'D&D 5e, 2024 rules', edition: '5.2 (2024) edition', compatible: ['dnd-5e-2014'] },
    { id: 'dnd-5e-2014', title: 'D&D 5e, 2014 rules', edition: '5e 2014 edition', compatible: ['dnd-5.2'] },
    { id: 'aotm:armakitten', title: 'ArmaKitten (F.U.S.A.)', own: true },
    { id: 'blades', title: 'Blades in the Dark' },
  ],
  works: { 'work:a': { rulesetId: 'dnd-5.2', role: 'core' }, 'work:b': { rulesetId: 'blades', role: 'supplement' }, 'work:c': { rulesetId: 'aotm:armakitten', role: 'core' } },
};
const books = [{ workId: 'work:a', productId: 'p1' }, { workId: 'work:b', productId: 'p2' }, { workId: null, productId: 'p3' }, { workId: 'work:z', productId: 'p4' }, { workId: 'work:c', productId: 'p5' }];

describe('books and rulesets', () => {
  it('filters the library by ruleset and finds the unassigned', () => {
    expect(filterByRuleset(books, my, ALL).length).toBe(5);
    expect(filterByRuleset(books, my, 'blades').map((b) => b.productId)).toEqual(['p2']);
    expect(filterByRuleset(books, my, UNASSIGNED).map((b) => b.productId)).toEqual(['p3', 'p4']);
    expect(filterByRuleset(books, null, UNASSIGNED).length).toBe(5);
  });

  it('groups by ruleset, the unassigned last', () => {
    const g = groupByRuleset(books, my);
    expect(g.map((x) => x.id)).toEqual(['aotm:armakitten', 'blades', 'dnd-5.2', UNASSIGNED]);
    expect(g[0].own).toBeTrue();
    expect(g[2].edition).toBe('5.2 (2024) edition');
    expect(g[3].books.length).toBe(2);
    expect(rulesetChoices(books, my).map((r) => r.id)).toEqual(['aotm:armakitten', 'blades', 'dnd-5.2']);
  });

  it('words the counts', () => {
    expect(countsLine({ own: 0, compatible: 0 }).key).toBe('rsb.countsNone');
    expect(countsLine({ own: 1, compatible: 0 }).key).toBe('rsb.countsOne');
    expect(countsLine({ own: 3, compatible: 0 })).toEqual({ key: 'rsb.counts', n: 3, m: 0 });
    expect(countsLine({ own: 2, compatible: 1 })).toEqual({ key: 'rsb.countsCompat', n: 2, m: 1 });
    expect(countsLine({ own: 0, compatible: 2 }).key).toBe('rsb.countsCompat');
    expect(countsLine(undefined).key).toBe('rsb.countsNone');
  });

  it('marks compatible content with its edition only', () => {
    expect(editionMark({ compatible: true, edition: '5e 2014 edition' })).toBe('5e 2014 edition');
    expect(editionMark({ compatible: false, edition: 'x' })).toBe('');
    expect(editionMark(null)).toBe('');
  });
});

const sug: Suggestion[] = [
  { key: 'work:a', type: 'work', workId: 'work:a', title: 'The Sunken Crypt (5E)', candidates: [
    { rulesetId: 'dnd-5e-2014', title: '2014', confidence: 0.55, level: 'medium', role: 'supplement', reasons: [{ source: 'keyword', weight: 0.55, text: '5e' }] },
    { rulesetId: 'dnd-5.2', title: '5.2', confidence: 0.45, level: 'low', reasons: [{ source: 'keyword', weight: 0.45, text: '5e' }] }],
    best: null as any },
  { key: 'itchio:9', type: 'listing', productId: 'itchio:9', title: 'Ashen Ledger', candidates: [
    { rulesetId: 'blades', title: 'Blades', confidence: 0.9, level: 'high', reasons: [{ source: 'keyword', weight: 0.9, text: 'Blades in the Dark' }] }], best: null as any },
];
for (const s of sug) s.best = s.candidates[0];

describe('ruleset suggestions', () => {
  it('selects by level and builds the accept body with the picked candidate', () => {
    expect(keysAtLeast(sug, 'high')).toEqual(['itchio:9']);
    expect(keysAtLeast(sug, 'medium')).toEqual(['work:a', 'itchio:9']);
    const b = acceptBody(sug, new Set(['work:a', 'itchio:9']), { 'work:a': 'dnd-5.2' });
    expect(b.via).toBe('suggestion');
    expect(b.items[0]).toEqual(jasmine.objectContaining({ workId: 'work:a', rulesetId: 'dnd-5.2', confidence: 0.45 }));
    expect(b.items[1]).toEqual(jasmine.objectContaining({ productId: 'itchio:9', rulesetId: 'blades' }));
    expect((b.items[1] as any).workId).toBeUndefined();
    expect(acceptBody(sug, ['work:a']).items[0]).toEqual(jasmine.objectContaining({ rulesetId: 'dnd-5e-2014', role: 'supplement' }));
  });

  it('words every reason', () => {
    expect(reasonWords({ source: 'keyword', weight: 0.5, text: '5E' })).toEqual({ key: 'rsb.why.keyword', v: { text: '5E' } });
    expect(reasonWords({ source: 'catalogue', weight: 0.4, publisher: 'Fictive', count: 2, of: 3 }).v).toEqual({ publisher: 'Fictive', n: 2, of: 3 });
    const w = reasonWords({ source: 'wikidata', weight: 0.9, property: 'P8646', propertyLabel: 'expansion of', qid: 'Q64706124', label: 'D&D 5e' });
    expect(w.key).toBe('rsb.why.wikidata');
    expect(w.v['property']).toBe('expansion of (P8646)');
    expect(w.v['what']).toBe('D&D 5e (Q64706124)');
    expect(reasonWords({ source: 'wikidata', weight: 0.5, property: 'P8646', qid: 'Q1', via: 'Q2', viaLabel: 'Core' }).v['via']).toBe('Core (Q2)');
    expect(reasonWords({ source: 'wikidata', weight: 0.3, property: 'P8646', qid: 'Q1', note: 'out_of_period', date: '2025-03-01' }).key).toBe('rsb.why.wikidataOutOfPeriod');
    expect(percent(0.874)).toBe('87%');
  });
});

describe('the editors’ ruleset form', () => {
  it('parses and formats weighted lists', () => {
    expect(parseWeighted('5e: 0.5, D&D 5e\nSRD 5.2=0.85', 'text', 0.6)).toEqual([
      { text: '5e', weight: 0.5 }, { text: 'D&D 5e', weight: 0.6 }, { text: 'SRD 5.2', weight: 0.85 }] as any);
    expect(parseWeighted('q64706124', 'qid', 0.9)).toEqual([{ qid: 'Q64706124', weight: 0.9 }] as any);
    expect(formatWeighted([{ text: '5e', weight: 0.5 }], 'text')).toBe('5e: 0.5');
    expect(parseWeighted(formatWeighted([{ name: 'Chaosium', weight: 0.4 }], 'name'), 'name', 0.35)).toEqual([{ name: 'Chaosium', weight: 0.4 }] as any);
  });

  it('sends only what changed', () => {
    expect(changedFields({ title: { en: 'A' }, own: false }, { title: { en: 'A' }, own: true })).toEqual({ own: true });
    expect(changedFields({ keywords: [] }, { keywords: [] })).toEqual({});
    expect(changedFields({}, { edition: null })).toEqual({});
  });

  it('the new ruleset form: the id gm-central will mint, the body, what is wrong', () => {
    const f = emptyForm();
    expect(formProblem(f)).toBe('nrs.needTitle');
    f.en = 'Savage Worlds: Adventure Édition';
    expect(slugOf(f.en)).toBe('savage-worlds-adventure-edition');
    expect(previewId(f)).toBe('gmc:savage-worlds-adventure-edition');
    f.wikidata = 'Q916623\nnope';
    expect(formProblem(f)).toBe('nrs.badQid');
    f.wikidata = 'q916623';
    f.id = 'Savage';
    expect(formProblem(f)).toBe('nrs.badId');
    f.id = '';
    f.keywords = 'Savage Worlds\nSWADE: 0.85';
    f.publishers = 'Fictive Press';
    f.edEn = 'Adventure Edition';
    f.compatible = [{ id: 'blades', both: true }];
    expect(rulesetBody(f)).toEqual({
      title: { en: 'Savage Worlds: Adventure Édition' }, edition: { en: 'Adventure Edition' },
      publishers: [{ name: 'Fictive Press', weight: 0.35 }], wikidata: [{ qid: 'Q916623', weight: 0.9 }],
      keywords: [{ text: 'Savage Worlds', weight: 0.8 }, { text: 'SWADE', weight: 0.85 }], compatible: [{ id: 'blades', both: true }],
    });
    const d = draftToForm({ title: { en: 'Savage Worlds', it: 'Savage Worlds' }, keywords: [{ text: 'SWADE', weight: 0.85 }], wikidata: [{ qid: 'Q916623', weight: 0.9 }], publishers: [] });
    expect([d.en, d.it, d.keywords, d.wikidata]).toEqual(['Savage Worlds', '', 'SWADE: 0.85', 'Q916623']);
  });

  it('a missing ruleset accepted: the ruleset and the chosen books', () => {
    const g: MissingSystem = { key: 'known:savage-worlds', title: 'Savage Worlds', qid: 'Q916623', known: true, count: 2, confidence: 0.9, level: 'high', draft: {},
      books: [{ key: 'work:a', type: 'work', workId: 'work:a', title: 'A', confidence: 0.9, level: 'high', reasons: [{ source: 'keyword', weight: 0.9, text: 'Savage Worlds' }], role: 'core' },
              { key: 'itchio:1', type: 'listing', productId: 'itchio:1', title: 'B', confidence: 0.6, level: 'medium', reasons: [] }] };
    const f = draftToForm({ title: { en: 'Savage Worlds' } });
    const b = missingBody(g, ['work:a', 'itchio:1'], f);
    expect(b.system).toBe('known:savage-worlds');
    expect(b.ruleset['title']).toEqual({ en: 'Savage Worlds' });
    expect(b.items).toEqual([{ workId: 'work:a', title: 'A', role: 'core', confidence: 0.9, reasons: [{ source: 'keyword', weight: 0.9, text: 'Savage Worlds' }] },
                             { productId: 'itchio:1', title: 'B', confidence: 0.6, reasons: [] }]);
    expect(missingBody(g, ['itchio:1'], f).items.length).toBe(1);
  });

  it('a GM’s proposal, as its outcome reads', () => {
    expect(proposalOutcome({ state: 'accepted', placedInTitle: 'Savage Worlds' })).toEqual({ key: 'rsp.outAccepted', v: { ruleset: 'Savage Worlds', note: '' } });
    expect(proposalOutcome({ state: 'accepted', placedIn: 'gmc:x', decisionNote: 'Thanks' }).key).toBe('rsp.outAcceptedNote');
    expect(proposalOutcome({ state: 'declined', decisionNote: 'It is Blades' })).toEqual({ key: 'rsp.outDeclined', v: { note: 'It is Blades' } });
    expect(proposalOutcome({ state: 'open' }).key).toBe('rsp.outOpen');
  });
});
