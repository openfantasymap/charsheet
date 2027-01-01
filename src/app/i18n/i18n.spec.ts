import { dictionaries, loadLang, setLang, t } from './i18n';
import { formatMessage } from './format';

// Italian loads on demand (i18n.ts loadLang); these specs read it.
beforeAll(() => loadLang('it'));

describe('dictionaries', () => {
  const { en, it: itDict } = dictionaries();

  it('has every English key in Italian and nothing extra', () => {
    expect(Object.keys(en).filter((k) => !(k in itDict))).toEqual([]);
    expect(Object.keys(itDict).filter((k) => !(k in en))).toEqual([]);
  });

  it('has messages that format without leftover braces', () => {
    for (const [lang, dict] of Object.entries({ en, it: itDict })) {
      for (const [k, m] of Object.entries(dict)) {
        const out = formatMessage(m, { n: 2, name: 'X', count: 2, role: 'master', game: 'G', what: 'W', who: 'Y', label: 'L', value: 1 }, lang);
        expect(`${k}: ${/[{}]/.test(out.replace(/'[{}]'/g, '')) ? out : 'ok'}`).toBe(`${k}: ok`);
      }
    }
  });

  it('switches at run time', () => {
    setLang('it', false);
    expect(t('nav.archive')).toBe(itDict['nav.archive']);
    setLang('en', false);
    expect(t('nav.archive')).toBe(en['nav.archive']);
  });
});
