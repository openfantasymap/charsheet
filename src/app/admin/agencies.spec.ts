import {
  COLOUR_FIELDS, changes, checkForm, contrastRatio, contrastWarnings, deletable, depth, emptyForm, fieldErrors, formFrom, moveRank,
  parentChoices, previewCard, slugFrom, uploadKind,
} from './agencies';
import { AGENCIES_EN, AGENCIES_IT } from './agencies-strings';
import { section } from './admin';
import { formatMessage } from '../i18n/format';
import { renderCard } from '../../agent-card/card-core';

describe('the agency editor', () => {
  it('has its own section of the panel', () => {
    expect(section('agencies')).toBe('agencies');
  });

  it('suggests an address name from the name', () => {
    expect(slugFrom('La Gilda dei Lumi')).toBe('la-gilda-dei-lumi');
    expect(slugFrom('  F.U.S.A. — Ufficio Éxtra  ')).toBe('f-u-s-a-ufficio-extra');
    expect(slugFrom('Salt & Pepper')).toBe('salt-and-pepper');
    expect(slugFrom('x'.repeat(80)).length).toBe(63);
    expect(slugFrom('!!!')).toBe('');
  });

  it('checks what the API checks', () => {
    const f = { ...emptyForm(), name: 'Guild', slug: 'guild' };
    expect(checkForm(f)).toEqual({});
    expect(checkForm({ ...f, name: ' ' })['name']).toBe('adm.ag.err.needed');
    expect(checkForm({ ...f, slug: 'Bad Slug' })['slug']).toBe('adm.ag.err.slug');
    expect(checkForm({ ...f, slug: '-x' })['slug']).toBe('adm.ag.err.slug');
    expect(checkForm({ ...f, slug: 'preview' })['slug']).toBe('adm.ag.err.reserved');
    expect(checkForm(f, { taken: ['guild'] })['slug']).toBe('adm.ag.err.taken');
    expect(checkForm({ ...f, url: 'http://x.test' })['url']).toBe('adm.ag.err.https');
    expect(checkForm({ ...f, url: 'javascript:alert(1)' })['url']).toBe('adm.ag.err.https');
    expect(checkForm({ ...f, url: 'https://guild.test' })['url']).toBeUndefined();
    expect(checkForm({ ...f, seal_url: '/assets/seal.png' })['seal_url']).toBeUndefined();
    expect(checkForm({ ...f, seal_url: '//evil.test/x.png' })['seal_url']).toBe('adm.ag.err.httpsPath');
    expect(checkForm({ ...f, band_dark: 'red' })['band_dark']).toBe('adm.ag.err.colour');
    expect(checkForm({ ...f, short_name: 'x'.repeat(41) })['short_name']).toBe('adm.ag.err.long');
    expect(COLOUR_FIELDS.length).toBe(12);
  });

  it('sends every field of a new agency, and only what changed afterwards', () => {
    const made = changes({ ...emptyForm(), name: ' Guild ', slug: 'guild' }, null);
    expect(made['name']).toBe('Guild');
    expect(made['public']).toBeFalse();
    expect(made['labels']).toEqual({});
    const d = { ...emptyForm(), name: 'Guild', slug: 'guild', band: '#1E1A15', labels: { en: { name: 'Lamplighter' } } };
    const orig = formFrom(d);
    const now = formFrom(d);
    expect(changes(now, orig)).toEqual({});
    now.band = '#1e1a15';              // the same colour in another case: nothing to send
    now.motto = 'Light the way';
    now.labels.it['name'] = 'Lampionaio';
    now.labels.en['rank'] = '   ';      // an empty label is no label
    expect(changes(now, orig)).toEqual({ motto: 'Light the way', labels: { en: { name: 'Lamplighter' }, it: { name: 'Lampionaio' } } });
  });

  it('measures contrast like WCAG, and warns per theme', () => {
    expect(Math.round(contrastRatio('#000000', '#ffffff'))).toBe(21);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
    const f = { ...emptyForm(), ink: '#eeeeee', paper: '#ffffff' };
    const w = contrastWarnings(f);
    expect(w.map((x) => `${x.theme}:${x.text}/${x.on}`)).toContain('light:ink/paper');
    expect(w.every((x) => x.ratio < x.min)).toBeTrue();
    expect(contrastWarnings(emptyForm())).toEqual([]);   // AOTM's own colours read well
    // the stamp sits on the band in the classic layout, on the paper in the profile one
    const s = { ...emptyForm(), stamp_ink: '#1e1a15' };
    const light = (ws: any[]) => ws.filter((x) => x.theme === 'light' && x.text === 'stamp_ink');
    expect(light(contrastWarnings(s)).map((x) => x.on)).toEqual(['band']);
    expect(light(contrastWarnings({ ...s, layout: 'profile' }))).toEqual([]);
  });

  it('draws the preview card from the form, with what is stored or chosen', () => {
    const f = { ...emptyForm(), name: 'Guild <b>', name_it: 'Gilda', slug: 'guild', accent: '#123456', code_font_family: 'Lamp', layout: 'profile' as const };
    const c = previewCard(f, { seal: 'data:image/png;base64,iVBO', codeFont: 'data:font/woff2;base64,d09GMg==', version: 3 }, { name: 'Wick', order: 1 },
      { en: { name: 'Agent name' }, it: {} });
    expect(c.agency.colors.light.accent).toBe('#123456');
    expect(c.agency.slug).toBe('pv3-guild');
    expect(c.agency.font?.url).toContain('data:font/woff2');
    expect(c.agency.labels?.en?.name).toBe('Agent name');
    expect(c.rank?.name).toBe('Wick');
    const html = renderCard(c, { size: 'full', side: 'front', lang: 'en', faceOnly: true, copy: false, copied: false, inlineTheme: false } as any);
    expect(html).toContain('Guild &lt;b&gt;');
    expect(html).toContain('data:image/png;base64,iVBO');
    expect(renderCard(c, { size: 'full', side: 'front', lang: 'it', faceOnly: true } as any)).toContain('Gilda');
    // a bad colour falls back to the default, a font without a family is not used
    const g = previewCard({ ...f, band: 'nope', code_font_family: '' }, { codeFont: 'data:font/woff2;base64,d09GMg==' });
    expect(g.agency.colors.light.band).toBe('#1e1a15');
    expect(g.agency.font).toBeNull();
    expect(g.agency.seal).toBe('');
  });

  it('moves and nests ranks without loops', () => {
    expect(moveRank([1, 2, 3], 3, -1)).toEqual([1, 3, 2]);
    expect(moveRank([1, 2, 3], 1, -1)).toEqual([1, 2, 3]);
    expect(moveRank([1, 2, 3], 3, 1)).toEqual([1, 2, 3]);
    const ranks = [
      { id: 1, name: 'A', order: 1, parent: null }, { id: 2, name: 'B', order: 2, parent: 1 },
      { id: 3, name: 'C', order: 3, parent: 2 }, { id: 4, name: 'D', order: 4, parent: null },
    ];
    expect(parentChoices(ranks, 1).map((r) => r.id)).toEqual([4]);
    expect(parentChoices(ranks, 3).map((r) => r.id)).toEqual([1, 2, 4]);
    expect(parentChoices(ranks, null).length).toBe(4);
    expect(depth(ranks, 3)).toBe(2);
    expect(depth([{ id: 1, name: 'x', order: 1, parent: 2 }, { id: 2, name: 'y', order: 2, parent: 1 }], 1)).toBeLessThan(10);
  });

  it('knows files, field errors and what can be deleted', () => {
    expect(uploadKind('seal.PNG', '')).toBe('seal');
    expect(uploadKind('seal.svg', 'image/svg+xml')).toBe('');
    expect(uploadKind('code.woff2', 'application/octet-stream')).toBe('font');
    expect(uploadKind('code.ttf', 'font/ttf')).toBe('');
    expect(fieldErrors({ status: 400, error: { detail: 'x', fields: { slug: 'taken' } } })).toEqual({ slug: 'taken' });
    expect(fieldErrors({ status: 500 })).toEqual({});
    expect(deletable({ awards: 0, honours: 0, tables: 0 })).toBeTrue();
    expect(deletable({ awards: 1 })).toBeFalse();
    expect(deletable({ default: true })).toBeFalse();
  });

  it('has every word in English and Italian, with the same placeholders, and they format', () => {
    expect(Object.keys(AGENCIES_IT).sort()).toEqual(Object.keys(AGENCIES_EN).sort());
    const ph = (s: string) => (s.match(/\{(\w+)(?=[,}])/g) || []).sort().join(',');
    for (const k of Object.keys(AGENCIES_EN)) expect(ph(AGENCIES_IT[k])).withContext(k).toBe(ph(AGENCIES_EN[k]));
    const p = { n: 2, name: 'N', slug: 's', size: '1 kB', theme: 'T', text: 'x', on: 'y', ratio: '2.0', min: '4.5', holders: 1, list: 'L', ranks: 3, officers: 1, awards: 2, honours: 0, tables: 1 };
    for (const [lang, dict] of Object.entries({ en: AGENCIES_EN, it: AGENCIES_IT })) {
      for (const [k, m] of Object.entries(dict)) {
        const out = formatMessage(m, p, lang);
        expect(/[{}]/.test(out) ? `${k}: ${out}` : 'ok').toBe('ok');
        expect(/\b(ad|ads|banner|sponsor)\b/i.test(k)).toBeFalse();
      }
    }
  });
});
