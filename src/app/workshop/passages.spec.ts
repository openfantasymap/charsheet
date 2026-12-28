// Lookup results name the book, never the pack.
import { GmCentral } from './gm-central';
import { passageSource } from './passages';
import { BOOKS_EN, BOOKS_IT } from './books-strings';
import { ADV_RULESETS_EN } from './adv-rulesets-strings';
import { formatMessage } from '../i18n/format';

const t = (k: string, p?: any) => formatMessage(({ ...BOOKS_EN, ...ADV_RULESETS_EN } as Record<string, string>)[k] ?? k, p, 'en');
const ti = (k: string, p?: any) => formatMessage((BOOKS_IT as Record<string, string>)[k] ?? k, p, 'it');

describe('a looked-up passage’s source', () => {
  const tome = {
    id: 'c1', pack: 'fictive-lost-lanterns', text: 'The ward holds while the lantern burns.', heading: ['Chapter 3', 'Lantern Ward'],
    title: 'Tome of Lost Lanterns', work: { workId: 'work:tome', title: 'Tome of Lost Lanterns', ruleset: 'dnd-5.2', rulesetTitle: 'D&D 5.2' },
    page: { label: '42', index: 41 }, section: ['Chapter 3', 'Lantern Ward'],
  };

  it('is the book’s title, the page and the section', () => {
    const s = passageSource(tome, t);
    expect(s.line).toBe('Tome of Lost Lanterns · p. 42 · Chapter 3 › Lantern Ward');
    expect(s.open).toBeFalse();
    expect(s.edition).toBe('');
    expect(passageSource(tome, ti).line).toBe('Tome of Lost Lanterns · p. 42 · Chapter 3 › Lantern Ward');
  });

  it('never says the pack id, whatever gm-central leaves out', () => {
    for (const p of [tome, { ...tome, title: null, work: null, page: null, section: [] }, { id: 'x', pack: 'fictive-lost-lanterns', text: 'x' }, { id: 'y', pack: 'fictive-lost-lanterns', text: 'y', title: null, dataset: null }]) {
      for (const book of ['', 'Tome of Lost Lanterns']) expect(JSON.stringify(passageSource(p as any, t, book))).not.toContain('fictive-lost-lanterns');
    }
    expect(passageSource({ id: 'x', pack: 'fictive-lost-lanterns', text: 'x', heading: ['Wards'] }, t).line).toBe('Open content · Wards');
    expect(passageSource({ id: 'x', pack: 'fictive-lost-lanterns', text: 'x', title: null }, ti).title).toBe('Contenuto aperto');
    // the page knows the book the lookup was made in (a node's source): better than nothing
    expect(passageSource({ id: 'x', pack: 'p', text: 'x' }, t, 'Tome of Lost Lanterns').title).toBe('Tome of Lost Lanterns');
    expect(passageSource(null, t).line).toBe('Open content');
  });

  it('marks a compatible ruleset’s book with its edition', () => {
    const old = { ...tome, title: 'Lanterns of the Old Edition', work: { workId: 'work:old', title: 'Lanterns of the Old Edition', ruleset: 'dnd-5e-2014', rulesetTitle: 'D&D 5e (2014)', edition: '5e 2014 edition', compatible: true } };
    const s = passageSource(old, t);
    expect(s.title).toBe('Lanterns of the Old Edition');
    expect(s.edition).toBe('compatible: 5e 2014 edition');
    // an edition without the mark is not one
    expect(passageSource({ ...old, work: { ...old.work, compatible: false } }, t).edition).toBe('');
  });

  it('gives an open dataset its licence and attribution, and its book in a dataset of many', () => {
    const srd = {
      id: 'c2', pack: 'srd-5-2', text: 'A riding horse…', heading: ['Monsters', 'Riding Horse'], title: 'System Reference Document 5.2', section: ['Monsters', 'Riding Horse'], page: null,
      dataset: { id: 'srd-5.2', title: 'System Reference Document 5.2', book: null, licence: 'CC-BY-4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', attribution: 'This work includes material from the SRD 5.2.', ruleset: 'dnd-5.2', rulesetTitle: 'D&D 5.2' },
    };
    const s = passageSource(srd, t);
    expect(s.line).toBe('System Reference Document 5.2 · Monsters › Riding Horse');
    expect([s.open, s.licence, s.licenceUrl, s.attribution]).toEqual([true, 'CC-BY-4.0', 'https://creativecommons.org/licenses/by/4.0/', 'This work includes material from the SRD 5.2.']);
    const many = { ...srd, title: 'Covenants', dataset: { ...srd.dataset, title: 'An open library', book: 'Covenants', licenceUrl: 'javascript:alert(1)' }, section: ['Covenants', 'Seasons'] };
    expect(passageSource(many, t).line).toBe('Covenants · Seasons');
    expect(passageSource(many, t).licenceUrl).toBe('');
  });

  it('asks gm-central in the app’s language', async () => {
    const seen: any[] = [];
    const g = new GmCentral(() => 'x', () => ({}), async (url, init) => { seen.push({ url, body: JSON.parse(String(init?.body)) }); return new Response('[]', { status: 200 }); });
    await g.lore('lantern ward', { adventureId: 'bell', lang: 'it' });
    expect(seen[0].url).toBe('x/lore/search?lang=it');
    expect(seen[0].body).toEqual({ query: 'lantern ward', k: 5, adventureId: 'bell' });
  });
});
