// The same book in another language (gm-central §7.39): language names, the indication's words,
// what "link as translations" sends, the editor-error case, rulesets, and both dictionaries.
import { conflictWords, editionLang, editionWord, indication, langName, linkBody, otherLanguages, rulesetIndication, sourceWords, stillDiffer, TranslationSuggestion } from './work-lang';
import { WORK_LANG_EN, WORK_LANG_IT } from './work-lang-strings';
import { formatMessage } from '../i18n/format';

const sug = (over: Partial<TranslationSuggestion> = {}): TranslationSuggestion => ({
  key: 'work:vesper-en|work:vesper-it', title: 'Lanterns of Vesper', publisher: 'Fictive Press', items: ['work:vesper-en', 'work:vesper-it'],
  editions: [
    { edition: 0, lang: 'en', source: 'title', evidence: [{ source: 'title', lang: 'en', text: '[ENG]' }], workId: 'work:vesper-en', productId: null, title: 'Lanterns of Vesper [ENG]', listings: [] },
    { edition: 1, lang: 'it', source: 'title', evidence: [{ source: 'title', lang: 'it', text: '[ITA]' }], workId: 'work:vesper-it', productId: null, title: 'Lanterns of Vesper [ITA]', listings: [] },
  ],
  ...over,
});
const en = (k: string, v?: any) => formatMessage(WORK_LANG_EN[k], v);
const inIt = (k: string, v?: any) => formatMessage(WORK_LANG_IT[k], v);

describe('same book, another language', () => {
  it('names languages in both interface languages', () => {
    expect(langName('it', 'en')).toBe('Italian');
    expect(langName('it', 'it')).toBe('italiano');
    expect(langName('mul', 'it')).toBe('più lingue');
    expect(langName(null, 'en')).toBe('');
    expect(editionWord('it', 'en')).toBe('Italian edition');
    expect(editionWord('de', 'it')).toBe('edizione tedesca');
    expect(editionWord('en', 'it')).toBe('edizione inglese');
  });

  it('says which edition is which: the non-English one of the other', () => {
    const w = indication(sug(), 'en');
    expect(w).toEqual({ key: 'wl.editionOf', v: { edition: 'Italian edition', title: 'Lanterns of Vesper [ENG]' } });
    expect(en(w.key, w.v)).toBe('Italian edition of “Lanterns of Vesper [ENG]”');
    const wi = indication(sug(), 'it');
    expect(inIt(wi.key, wi.v)).toBe('Edizione italiana di “Lanterns of Vesper [ENG]”');
    // an unmarked edition beside a marked one (usually the store's English)
    const s = sug();
    s.editions[0] = { ...s.editions[0], lang: null, source: null, evidence: [], title: 'Lanterns of Vesper' };
    expect(en(indication(s, 'en').key, indication(s, 'en').v)).toBe('Italian edition of “Lanterns of Vesper”');
    expect(editionLang(s.editions[0], 'en', en)).toBe('Language not marked');
    expect(editionLang(s.editions[1], 'en', en)).toBe('Italian · from the title “[ITA]”');
    expect(editionLang(s.editions[1], 'it', inIt)).toBe('Italiano · dal titolo “[ITA]”');
  });

  it('tells where a language comes from and when the store disagrees', () => {
    expect(sourceWords({ lang: 'en', source: 'store' })).toEqual({ key: 'wl.src.store' });
    expect(sourceWords({ lang: 'en', source: 'editor' })).toEqual({ key: 'wl.src.editor' });
    expect(sourceWords({ lang: null, source: null })).toBeNull();
    const c = conflictWords({ conflict: true, evidence: [{ source: 'title', lang: 'it', text: '[ITA]' }, { source: 'store', lang: 'en', text: 'DriveThruRPG' }] }, 'en');
    expect(en(c!.key, c!.v)).toBe('DriveThruRPG says English: check which is right.');
    expect(conflictWords({ conflict: false }, 'en')).toBeNull();
  });

  it('links every edition, with only the languages the editor changed', () => {
    expect(linkBody(sug())).toEqual({ items: ['work:vesper-en', 'work:vesper-it'] });
    const s = sug();
    s.editions[0] = { ...s.editions[0], workId: null, productId: 'drivethrurpg:810002', lang: null };
    expect(linkBody(s, { 'drivethrurpg:810002': 'en', 'work:vesper-it': 'it' })).toEqual({ items: ['drivethrurpg:810002', 'work:vesper-it'], langs: { 'drivethrurpg:810002': 'en' } });
  });

  it('knows when a fixed language makes them one book (the editor-error case)', () => {
    expect(stillDiffer(sug(), {})).toBeTrue();
    expect(stillDiffer(sug(), { 'work:vesper-it': 'en' })).toBeFalse();
    expect(stillDiffer(sug(), { 'work:vesper-it': '' })).toBeTrue(); // marked beside unmarked: still two editions
  });

  it('marks a ruleset pair in two languages, the merge keeping each language apart', () => {
    const p = { a: { id: 'gmc:vesper', title: 'Lanterns of Vesper' }, b: { id: 'gmc:vesper-2', title: 'Lanterns of Vesper (Italiano)' }, otherLanguage: { a: null, b: 'it' } };
    const w = rulesetIndication(p, 'en')!;
    expect(en(w.key, w.v)).toBe('Italian edition of “Lanterns of Vesper”: a ruleset is the game in every language. Merging keeps each language’s books apart, under one ruleset.');
    expect(inIt(rulesetIndication(p, 'it')!.key, rulesetIndication(p, 'it')!.v)).toContain('Edizione italiana di “Lanterns of Vesper”');
    expect(rulesetIndication({ ...p, otherLanguage: { a: 'en', b: 'it' } }, 'en')!.v).toEqual(jasmine.objectContaining({ title: 'Lanterns of Vesper', subject: 'Lanterns of Vesper (Italiano)' }));
    expect(rulesetIndication({ ...p, otherLanguage: null }, 'en')).toBeNull();
    expect(rulesetIndication({ ...p, otherLanguage: { a: null, b: null } }, 'en')!.key).toBe('wl.rsOther');
  });

  it('says a locked entry also exists in another language, owned or not', () => {
    const ws = otherLanguages([{ otherLanguages: [{ workId: 'work:vesper-it', title: 'Lanterns of Vesper [ITA]', lang: 'it', owned: true }] }], 'en');
    expect(ws.map((w) => en(w.key, w.v))).toEqual(['Also in Italian: you own “Lanterns of Vesper [ITA]”, which does not open this edition.']);
    expect(otherLanguages([{ otherLanguages: [{ workId: 'w', title: 'T', lang: 'it' }] }], 'it').map((w) => inIt(w.key, w.v))).toEqual(['Anche in italiano: “T”.']);
    expect(otherLanguages(undefined, 'en')).toEqual([]);
  });

  it('has every word in both dictionaries', () => {
    expect(Object.keys(WORK_LANG_IT).sort()).toEqual(Object.keys(WORK_LANG_EN).sort());
  });
});
