import { actionFor, DtrpgProduct, flags, formatChips, hasPrint, offerText, searchInput, startKind, StoreOffer } from './dtrpg';
import * as D from './dtrpg';
import { storeLinks } from '../compendium/compendium';
import { reasonWords } from '../compendium/rulesets';
import { DTRPG_EN, DTRPG_IT } from './dtrpg-strings';
import { formatMessage } from '../i18n/format';

const P = (o: Partial<DtrpgProduct> = {}): DtrpgProduct => ({
  id: 214552, productId: 'drivethrurpg:214552', title: 'Star Trek Adventures: Core Rulebook', url: 'https://www.drivethrurpg.com/en/product/214552/star-trek-adventures-core-rulebook',
  formats: ['pdf'], options: [{ name: 'PDF', kind: 'pdf', print: false }], ...o,
});
const OFFER: StoreOffer = { store: 'drivethrurpg', digital: { formats: ['PDF'] }, print: { formats: ['Softcover, B&W Book'] }, formats: ['pdf', 'print'], fetchedAt: '2026-12-29T10:00:00+00:00', stale: false };
const tr = (k: string, p?: Record<string, unknown>) => formatMessage(DTRPG_EN[k] ?? k, p);

describe('the DriveThruRPG catalogue (gm-central §7.22)', () => {
  it('reads a search box: a page or an id opens that product, else title words', () => {
    expect(searchInput('https://www.drivethrurpg.com/en/product/214552/star-trek')).toEqual({ productId: 'drivethrurpg:214552' });
    expect(searchInput('drivethrurpg:403658')).toEqual({ productId: 'drivethrurpg:403658' });
    expect(searchInput('403658')).toEqual({ productId: 'drivethrurpg:403658' });
    expect(searchInput('  star trek ')).toEqual({ q: 'star trek' });
    expect(searchInput('x')).toBeNull();
    expect(searchInput('http://www.drivethrurpg.com/product/1')).toEqual({ q: 'http://www.drivethrurpg.com/product/1' });
  });

  it('says formats and flags for people, never a price (gm-central §7.23)', () => {
    expect(formatChips({ formats: ['print', 'pdf'] })).toEqual(['PDF', 'Print']);
    expect(formatChips({ options: [{ name: 'ZIP File', kind: 'zip', print: false }] })).toEqual(['ZIP']);
    expect(formatChips({ formats: ['pdf', 'print'] }, (k) => formatMessage(DTRPG_IT[k] ?? k))).toEqual(['PDF', 'Cartaceo']);
    expect(hasPrint({ options: [{ name: 'Softcover', kind: 'print', print: true }] })).toBeTrue();
    expect(flags(P({ isBundle: true, isCommunityContent: true, isAi: true }))).toEqual(['bundle', 'community', 'ai']);
    expect(flags(P({ isPwyw: true }))).toEqual([]);  // a pricing flag: not said
    expect(Object.keys(D)).not.toContain('money');
    expect(Object.keys(D)).not.toContain('offerParts');
    for (const k of [...Object.keys(DTRPG_EN), ...Object.keys(DTRPG_IT)]) expect(k).not.toMatch(/price|free|sale|pwyw/i);
    for (const v of [...Object.values(DTRPG_EN), ...Object.values(DTRPG_IT)]) expect(v).not.toMatch(/\{price\}|USD/);
  });

  it('chooses what an editor may do with a result', () => {
    expect(actionFor(P())).toBe('choose');
    expect(actionFor(P(), 'work:x')).toBe('attach');
    const listed = P({ listedIn: { productId: 'drivethrurpg:214552', workId: 'work:sta', title: 'STA' } });
    expect(actionFor(listed)).toBe('listedElsewhere');
    expect(actionFor(listed, 'work:sta')).toBe('listedHere');
    expect(actionFor(listed, 'work:other')).toBe('listedElsewhere');
    expect(startKind(P({ kindHint: 'adventure' }), ['core', 'adventure'])).toBe('adventure');
    expect(startKind(P({ kindHint: null }), ['core', 'adventure'])).toBe('core');
  });

  it('writes the "own it on" line with the formats, never a price', () => {
    expect(offerText(OFFER, tr)).toBe('Formats: PDF · Softcover, B&W Book');
    expect(offerText({ ...OFFER, digital: { formats: ['ZIP File'] }, print: null }, tr)).toBe('Formats: ZIP File');
    expect(offerText(null, tr)).toBe('');
    expect(offerText({ ...OFFER, digital: null, print: null }, tr)).toBe('');
    // an older gm-central's offer with prices: the prices are never written
    expect(offerText({ ...OFFER, digital: { price: 20, formats: ['PDF'] } } as any, tr)).not.toContain('20');
  });

  it('keeps the offer on the compendium\'s store links', () => {
    const links = storeLinks([{ workId: 'work:sta', title: 'STA', listings: [
      { productId: 'drivethrurpg:214552', store: 'drivethrurpg', url: 'https://www.drivethrurpg.com/en/product/214552/x', offer: OFFER },
      { productId: 'itchio:9', store: 'itchio', url: 'https://maker.itch.io/sta' }] }]);
    expect(links[0].offer).toBe(OFFER);
    expect('offer' in links[1]).toBeFalse();
    expect(links.every((l) => !/[?&](affiliate|utm_|ref=)/.test(l.url))).toBeTrue();
  });

  it('names the catalogue\'s reasons in "this book is for…"', () => {
    const a = reasonWords({ source: 'dtrpg-publisher', weight: 0.45, publisher: 'Modiphius', publisherId: 4329, count: 1, of: 1 } as any);
    expect(a.key).toBe('rsb.why.dtrpgPublisher');
    expect(formatMessage(DTRPG_EN[a.key], a.v)).toBe('Its DriveThruRPG publisher, Modiphius, has 1 of its 1 placed books in this ruleset');
    const b = reasonWords({ source: 'dtrpg-authors', weight: 0.08, authors: ['Nathan Dowdell'], count: 1 } as any);
    expect(formatMessage(DTRPG_IT[b.key], b.v)).toBe('Ha autori DriveThruRPG in comune con libri di questo regolamento: Nathan Dowdell');
  });

  it('has every word in English and Italian, with the same placeholders', () => {
    expect(Object.keys(DTRPG_IT).sort()).toEqual(Object.keys(DTRPG_EN).sort());
    const ph = (s: string) => (s.match(/\{(\w+)/g) || []).sort().join(',');
    for (const k of Object.keys(DTRPG_EN)) expect(ph(DTRPG_IT[k])).withContext(k).toBe(ph(DTRPG_EN[k]));
  });
});
