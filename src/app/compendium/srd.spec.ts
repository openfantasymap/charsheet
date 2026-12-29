// Official SRD references (gm-central §7.19): the line the compendium page shows, the editors'
// form, and the words for both.
import { formToSrd, safeUrl, srdLine, srdProblem, srdToForm, SrdView } from './srd';
import { SRD_EN, SRD_IT } from './srd-strings';

const srd52: SrdView = {
  type: 'srd', title: 'System Reference Document 5.2', url: 'https://www.dndbeyond.com/srd', licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', note: 'n', dataset: { id: 'srd52', title: 'SRD 5.2' }, inCompendium: true, from: null,
};

describe('SRD references', () => {
  it('says whether the graph built from it is already in the compendium', () => {
    const l = srdLine(srd52)!;
    expect(l.label).toBe('srd.label.srd');
    expect(l.inCompendium).toBeTrue();
    expect(l.licenceUrl).toBe('https://creativecommons.org/licenses/by/4.0/');
    const only = srdLine({ ...srd52, dataset: null, inCompendium: false })!;
    expect(only.inCompendium).toBeFalse();
    // inCompendium without a dataset is not believed
    expect(srdLine({ ...srd52, dataset: null, inCompendium: true })!.inCompendium).toBeFalse();
  });

  it('names an open licence with no SRD and a base it comes from', () => {
    const l = srdLine({ type: 'licence', title: 'Ars Magica Open License', url: 'https://atlas-games.com/openars', licence: 'CC BY-SA 4.0' })!;
    expect(l.label).toBe('srd.label.licence');
    expect(srdLine({ ...srd52, from: { id: 'gmc:fitd', title: 'Forged in the Dark' } })!.from).toBe('Forged in the Dark');
  });

  it('shows nothing without a link, and links only http(s)', () => {
    expect(srdLine(null)).toBeNull();
    expect(srdLine({ title: 'x', url: 'javascript:alert(1)' })).toBeNull();
    expect(safeUrl('https://example.org/a b')).toBeNull();
    expect(srdLine({ ...srd52, licenceUrl: 'data:text/html,x' })!.licenceUrl).toBeNull();
  });

  it('round-trips the editors\' form and sends only what is given', () => {
    const stored = { type: 'licence' as const, title: { en: 'Open Licence', it: 'Licenza aperta' }, url: 'https://example.org/l', licence: 'CC BY-SA 4.0', dataset: 'amol' };
    expect(formToSrd(srdToForm(stored))).toEqual(stored);
    expect(formToSrd(srdToForm(null))).toBeNull();
    const f = srdToForm(null);
    f.titleEn = ' A title '; f.url = 'https://example.org/srd ';
    expect(formToSrd(f)).toEqual({ title: { en: 'A title' }, url: 'https://example.org/srd' });
    expect(srdToForm({ title: 'Plain', url: 'https://x.org', note: 'n' }).titleEn).toBe('Plain');
  });

  it('says what to fix', () => {
    const f = srdToForm(null);
    expect(srdProblem(f)).toBeNull();          // empty: no reference
    f.url = 'https://example.org';
    expect(srdProblem(f)).toBe('srd.needTitle');
    f.titleEn = 'T'; f.url = 'example.org';
    expect(srdProblem(f)).toBe('srd.needUrl');
    f.url = 'https://example.org'; f.licenceUrl = 'cc';
    expect(srdProblem(f)).toBe('srd.badLicenceUrl');
  });

  it('has every word in English and Italian', () => {
    expect(Object.keys(SRD_IT).sort()).toEqual(Object.keys(SRD_EN).sort());
    for (const v of [...Object.values(SRD_EN), ...Object.values(SRD_IT)]) expect(v.trim()).not.toBe('');
  });
});
