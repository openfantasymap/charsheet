import { actionFor, DtrpgProduct, flags, formatChips, hasPrint, money, offerParts, offerText, searchInput, startKind, StoreOffer } from './dtrpg';
import { storeLinks } from '../compendium/compendium';
import { reasonWords } from '../compendium/rulesets';
import { DTRPG_EN, DTRPG_IT } from './dtrpg-strings';
import { formatMessage } from '../i18n/format';

const P = (o: Partial<DtrpgProduct> = {}): DtrpgProduct => ({
  id: 214552, productId: 'drivethrurpg:214552', title: 'Star Trek Adventures: Core Rulebook', url: 'https://www.drivethrurpg.com/en/product/214552/star-trek-adventures-core-rulebook',
  formats: ['pdf'], options: [{ name: 'PDF', kind: 'pdf', print: false, price: 10 }], ...o,
});
const OFFER: StoreOffer = { store: 'drivethrurpg', currency: 'USD', digital: { price: 20, formats: ['PDF'] }, print: { price: 30, formats: ['Softcover, B&W Book'] }, formats: ['pdf', 'print'], fetchedAt: '2026-12-29T10:00:00+00:00', stale: false };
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

  it('says formats, flags and prices for people', () => {
    expect(formatChips({ formats: ['print', 'pdf'] })).toEqual(['PDF', 'Print']);
    expect(formatChips({ options: [{ name: 'ZIP File', kind: 'zip', print: false, price: 0 }] })).toEqual(['ZIP']);
    expect(formatChips({ formats: ['pdf', 'print'] }, (k) => formatMessage(DTRPG_IT[k] ?? k))).toEqual(['PDF', 'Cartaceo']);
    expect(hasPrint({ options: [{ name: 'Softcover', kind: 'print', print: true, price: 30 }] })).toBeTrue();
    expect(flags(P({ isBundle: true, isCommunityContent: true, isAi: true, price: 0 }))).toEqual(['bundle', 'community', 'ai', 'free']);
    expect(flags(P({ isPwyw: true, price: 0 }))).toEqual(['pwyw']);
    expect(money(10, 'USD', 'en-US')).toBe('USD 10');
    expect(money(4.99, 'USD', 'en-US')).toBe('USD 4.99');
    expect(money(4.99, 'USD', 'it-IT')).toBe('4,99 USD');
    expect(money(null)).toBe('');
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

  it('writes the "own it on" price line with the date it was read', () => {
    expect(offerParts(OFFER, 'en-US')).toEqual({ digital: 'USD 20', print: 'USD 30', free: false, pwyw: false, date: '2026-12-29', stale: false });
    expect(offerText(OFFER, tr, (d) => `D(${d})`, 'en-US')).toBe('Digital USD 20 · Print USD 30 · DriveThruRPG price checked D(2026-12-29), may have changed');
    const free: StoreOffer = { ...OFFER, digital: { price: 0, formats: ['ZIP File'] }, print: null, free: true };
    expect(offerText(free, tr, (d) => d, 'en-US')).toBe('free · DriveThruRPG price checked 2026-12-29, may have changed');
    expect(offerText(null, tr, (d) => d)).toBe('');
    expect(offerText({ ...OFFER, digital: null, print: null, free: false }, tr, (d) => d)).toBe('');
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
