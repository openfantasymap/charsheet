import { Book, GmCentral, GmcError } from './gm-central';
import { addableBooks, bookSources, bookState, buyLinks, filterProducts, isNotEditor, noLiveTable, joinWords, libraryTree, listedBooks, lookupQuery, ownedOn, parseProductId, parseRepo, refusalOf, storeName, storeUrl, tierBadge, viewerBooks } from './books';
import { ViewerBridge } from './bridge';
import { BOOKS_EN, BOOKS_IT } from './books-strings';
import { formatMessage } from '../i18n/format';

const json = (status: number, body: any) => new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const book = (productId: string, title: string, extra: Partial<Book> = {}): Book =>
  ({ productId, title, platform: 'drivethrurpg', owned: true, index: { state: 'not_indexed' }, adventures: [], accounts: [], ...extra } as Book);

describe('books: states, refusals, ids, badges', () => {
  it('reads a book’s index as a GM sees it', () => {
    expect(bookState({ index: { state: 'indexed' } })).toBe('indexed');
    expect(bookState({ index: { state: 'unavailable' } })).toBe('unavailable');
    expect(bookState({ index: { state: 'not_indexed' } })).toBe('not_indexed');
    expect(bookState({ index: null })).toBe('not_indexed');
    expect(bookState({})).toBe('not_indexed');
  });

  it('knows gm-central’s refusal codes, a book not owned and a caller who is no editor', () => {
    expect(refusalOf(new GmcError(409, { detail: { error: 'not_private', detail: 'x is public' } }, 'x is public'))).toBe('not_private');
    expect(refusalOf(new GmcError(422, { detail: { error: 'bad_product' } }, ''))).toBe('bad_product');
    expect(refusalOf(new GmcError(403, { detail: { error: 'not_owned', missing: ['drivethrurpg:1'], storeUrl: 'https://x' } }, ''))).toBe('not_owned');
    expect(refusalOf(new GmcError(403, { detail: { error: 'access_denied', missing: ['drivethrurpg:1'] } }, ''))).toBe('not_owned');
    const ed = new GmcError(403, { detail: { error: 'forbidden', detail: "Only the platform's editors index books" } }, '');
    expect(refusalOf(ed)).toBe('not_editor');
    expect(isNotEditor(ed)).toBeTrue();
    expect(isNotEditor(new GmcError(403, { detail: { error: 'forbidden', detail: 'only the owner' } }, ''))).toBeFalse();
    expect(refusalOf(new GmcError(503, { detail: { error: 'no_github_app' } }, ''))).toBe('no_github_app');
    expect(refusalOf(new GmcError(500, { detail: { error: 'boom' } }, ''))).toBe('');
    expect(refusalOf('whatever')).toBe('');
  });

  it('reads a repository however it is pasted', () => {
    expect(parseRepo('ofm-books/lantern-index')).toBe('ofm-books/lantern-index');
    expect(parseRepo(' https://github.com/ofm-books/lantern-index.git ')).toBe('ofm-books/lantern-index');
    expect(parseRepo('https://github.com/ofm-books/lantern-index/tree/main')).toBe('ofm-books/lantern-index');
    expect(parseRepo('github:ofm-books/lantern-index')).toBe('ofm-books/lantern-index');
    for (const bad of ['', 'lantern-index', 'mira/../x', 'a b/c']) expect(parseRepo(bad)).toBe('');
  });

  it('reads a product id however it is pasted', () => {
    expect(parseProductId('drivethrurpg:100201')).toBe('drivethrurpg:100201');
    expect(parseProductId(' DriveThruRPG:100201 ')).toBe('drivethrurpg:100201');
    expect(parseProductId('itchio:5')).toBe('itchio:5');
    expect(parseProductId('https://www.drivethrurpg.com/product/100201/Tome-of-Lost-Lanterns')).toBe('drivethrurpg:100201');
    expect(parseProductId('https://www.drivethrurpg.com/en/product/100201-tome-of-lost-lanterns')).toBe('drivethrurpg:100201');
    for (const bad of ['', '100201', 'amazon:1', 'https://example.com/product/1']) expect(parseProductId(bad)).toBe('');
    expect(storeUrl('drivethrurpg:100201')).toBe('https://www.drivethrurpg.com/product/100201');
    expect(storeUrl('itchio:5')).toBe('');
    expect(storeUrl('itchio:5', 'https://maker.itch.io/zine')).toBe('https://maker.itch.io/zine');
    expect(storeName('dmsguild')).toBe('DMs Guild');
    expect(storeName(null, 'https://www.drivethrurpg.com/product/1')).toBe('DriveThruRPG');
    expect(storeName(null, 'https://maker.itch.io/zine')).toBe('itch.io');
    expect(storeName(null, 'https://example.com/x')).toBe('');
    expect(storeName(null, 'not a url')).toBe('');
    expect(formatMessage(BOOKS_EN['bk.on'], { store: 'DriveThruRPG' }, 'en')).toBe('On DriveThruRPG');
    expect(formatMessage(BOOKS_IT['bk.on'], { store: 'itch.io' }, 'it')).toBe('Su itch.io');
  });

  it('names the adventure as the badge does', () => {
    expect(tierBadge({ rights: 'platform', tier: 'entitled' })).toBe('platform');
    expect(tierBadge({ rights: 'copy', tier: 'entitled' })).toBe('copy');
    expect(tierBadge({ rights: 'entitled', tier: 'entitled' })).toBe('onPurchase');
    expect(tierBadge({ rights: 'own', tier: 'private' })).toBe('private');
    expect(tierBadge({ rights: 'public', tier: 'public' })).toBe('public');
    expect(tierBadge('entitled')).toBe('onPurchase');
    expect(tierBadge(undefined)).toBe('private');
  });

  it('offers owned books and the catalogue to cite, owned first; the viewer gets the owned ones', () => {
    const books = [book('drivethrurpg:2', 'Tome of Lost Lanterns'), book('drivethrurpg:1', 'Fen Deeps'), book('drivethrurpg:3', 'Gone', { owned: false })];
    const rec = { sources: [{ id: 'book-fen', productId: 'drivethrurpg:1', licence: 'commercial', title: 'Fen Deeps', use: 'reference' }, { id: 'own', platform: 'own', licence: 'open' }] };
    expect(bookSources(rec as any)).toEqual([{ id: 'book-fen', productId: 'drivethrurpg:1', title: 'Fen Deeps', url: undefined, use: 'reference' }]);
    expect(bookSources({ sources: [{ id: 'x', productId: 'p', licence: 'commercial' }] } as any)[0].use).toBe('derived');
    const cat = [{ productId: 'drivethrurpg:9', title: 'An Almanac', platform: 'drivethrurpg', owned: false, indexed: true }, { productId: 'drivethrurpg:2', title: 'Tome of Lost Lanterns', platform: 'drivethrurpg', owned: true, indexed: true }];
    expect(addableBooks(books, rec as any, '', cat).map((b) => [b.productId, b.owned])).toEqual([['drivethrurpg:2', true], ['drivethrurpg:9', false]]);
    expect(addableBooks(books, rec as any, 'fen', cat)).toEqual([]);
    expect(addableBooks(books, undefined, 'almanac', cat).map((b) => b.title)).toEqual(['An Almanac']);
    expect(viewerBooks(books)).toEqual([{ productId: 'drivethrurpg:2', title: 'Tome of Lost Lanterns' }, { productId: 'drivethrurpg:1', title: 'Fen Deeps' }]);
    expect(lookupQuery({ section: 'The Vault', name: 'Wax drips' })).toBe('The Vault');
    expect(lookupQuery({ name: 'Wax drips' })).toBe('Wax drips');
  });

  it('lists hidden products only on demand, never to cite; filters the editors’ catalogue', () => {
    const books = [book('drivethrurpg:1', 'Tome'), book('drivethrurpg:2', 'Tower STL', { active: false, hiddenReason: '3D model' })];
    expect(listedBooks(books, false).map((b) => b.productId)).toEqual(['drivethrurpg:1']);
    expect(listedBooks(books, true).length).toBe(2);
    expect(addableBooks(books, undefined).map((b) => b.productId)).toEqual(['drivethrurpg:1']);
    expect(viewerBooks(books).map((b) => b.productId)).toEqual(['drivethrurpg:1']);
    const rows = [
      { productId: 'drivethrurpg:1', platform: 'drivethrurpg', active: true },
      { productId: 'drivethrurpg:2', platform: 'drivethrurpg', active: false },
      { productId: 'itchio:5', platform: 'itchio', active: true, classification: 'assets' },
    ];
    expect(filterProducts(rows, { state: 'inactive' }).map((r) => r.productId)).toEqual(['drivethrurpg:2']);
    expect(filterProducts(rows, { state: 'active', store: 'itchio' }).map((r) => r.productId)).toEqual(['itchio:5']);
    expect(filterProducts(rows, { classification: 'assets' }).map((r) => r.productId)).toEqual(['itchio:5']);
    expect(filterProducts(rows, {}).length).toBe(3);
    expect(refusalOf(new GmcError(422, { detail: { error: 'inactive' } }, ''))).toBe('inactive');
  });

  it('groups the library by work: expansions under an owned core, alone when the core is missing', () => {
    const core = book('drivethrurpg:10', 'Codex', { workId: 'work:codex', listings: [{ productId: 'drivethrurpg:10', store: 'drivethrurpg', owned: true }] } as any);
    const exp = book('itchio:502', 'Deep Vaults', { workId: 'work:deep', requires: [{ workId: 'work:codex', owned: true, ownedOn: ['drivethrurpg'], listings: [] }] } as any);
    const lone = book('itchio:600', 'Sky Ruins', { workId: 'work:sky', requires: [{ workId: 'work:other', owned: false, ownedOn: [], listings: [] }] } as any);
    const loose = book('drivethrurpg:7', 'Ungrouped');
    const t = libraryTree([core, exp, lone, loose]);
    expect(t.map((n) => [n.book.productId, n.children.map((c) => c.productId)])).toEqual([['drivethrurpg:10', ['itchio:502']], ['itchio:600', []], ['drivethrurpg:7', []]]);
    expect(joinWords(['DriveThruRPG', 'itch.io'], 'and')).toBe('DriveThruRPG and itch.io');
    expect(joinWords(['DriveThruRPG', 'DriveThruRPG'], 'and')).toBe('DriveThruRPG');
    expect(ownedOn([{ productId: 'a', store: 'drivethrurpg', owned: true }, { productId: 'b', store: 'itchio', owned: true }, { productId: 'c', store: 'dmsguild', owned: true, active: false }])).toEqual(['DriveThruRPG', 'itch.io']);
    expect(buyLinks([{ workId: 'work:codex', title: 'Codex', listings: [{ productId: 'drivethrurpg:10', store: 'drivethrurpg', url: 'https://www.drivethrurpg.com/product/10' }, { productId: 'itchio:9', store: 'itchio', url: 'https://maker.itch.io/codex' }] }]))
      .toEqual([{ store: 'DriveThruRPG', url: 'https://www.drivethrurpg.com/product/10' }, { store: 'itch.io', url: 'https://maker.itch.io/codex' }]);
    // a work already cited is not offered again, by any of its listings
    const cat = [{ productId: 'itchio:501', workId: 'work:heist', title: 'Heist', platform: 'itchio', owned: false, indexed: false }];
    expect(addableBooks([], { sources: [{ id: 's', productId: 'drivethrurpg:1', workId: 'work:heist', licence: 'commercial' }] } as any, '', cat)).toEqual([]);
    expect(addableBooks([], undefined, '', cat)[0].workId).toBe('work:heist');
  });

  it('has every word in English and Italian, with the same placeholders', () => {
    expect(Object.keys(BOOKS_IT).sort()).toEqual(Object.keys(BOOKS_EN).sort());
    const ph = (s: string) => (s.match(/\{(\w+)/g) || []).sort().join();
    for (const k of Object.keys(BOOKS_EN)) {
      expect(ph(BOOKS_IT[k])).withContext(k).toBe(ph(BOOKS_EN[k]));
      expect(() => formatMessage(BOOKS_EN[k], { repo: 'r', packs: 'p', title: 't', when: 'w', query: 'q', book: 'b', page: '1', by: 'e', n: 2, what: 'x', store: 's', reason: 'r', stores: 's' }, 'en')).not.toThrow();
    }
    expect(BOOKS_EN['ed.rule']).toContain('private repository');
    expect(BOOKS_IT['ed.rule']).toContain('repository privato');
    expect(BOOKS_EN['src.tierHelp.copy']).toBe('Your version of a platform adventure: for your tables only. You can change it as you like; you can’t sell or publish it.');
    expect(BOOKS_EN['lk.notOwned']).toBe('You don’t own this book: its passages aren’t shown.');
  });
});

describe('gm-central client: books and the editors', () => {
  it('reads books, the catalogue, cites, clones, and calls the editorial API', async () => {
    const seen: { url: string; method: string; body: any }[] = [];
    const g = new GmCentral(() => 'x', () => ({}), async (url, init) => {
      seen.push({ url, method: String(init?.method), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return json(200, {});
    });
    await g.books();
    await g.catalogue('lantern');
    await g.putSource('adv 1', 'drivethrurpg:1');
    await g.putSource('adv 1', 'drivethrurpg:77', 'A zine');
    await g.removeSource('adv 1', 'drivethrurpg:1');
    await g.clone('the-lamp-room', 'Our lamp room', 'it');
    await g.patch('adv 1', { sharing: 'verified-owners' });
    await g.lore('the vault', { productId: 'drivethrurpg:1' });
    await g.edProducts('tome');
    await g.edProduct('drivethrurpg:1', true);
    await g.edRegister('drivethrurpg:1', { title: 'Tome' });
    await g.edPacks('drivethrurpg:1', 'ofm-books/idx', 'main');
    await g.edLink('drivethrurpg:1', { repo: 'ofm-books/idx', ref: '', packIds: ['p1'] });
    await g.edUnlink('drivethrurpg:1');
    await g.edAdventures('drivethrurpg:1');
    await g.edCreate('drivethrurpg:1', 'The lamp room', 'en');
    await g.edSetActive('drivethrurpg:2', false, '3D model');
    await g.edRules();
    await g.edPutRule({ platform: 'itchio', classification: 'assets', reason: 'asset pack' });
    await g.edPutRule({ platform: 'itchio', classification: 'assets', enabled: false }, 'itchio-assets');
    await g.edDeleteRule('itchio-assets');
    await g.edWorks('codex');
    await g.edCreateWork({ title: { en: 'Codex' }, listings: ['drivethrurpg:10', 'itchio:9'] });
    await g.edAttach('work:codex', 'itchio:9');
    await g.edDetach('work:codex', 'itchio:9');
    await g.edWorkLink('work:codex', { repo: 'ofm-books/idx', packIds: ['p'] });
    await g.edSuggestions();
    await g.edCreate('work:codex', 'T', 'en');
    expect(seen.map((s) => `${s.method} ${s.url}`)).toEqual([
      'GET x/me/books',
      'GET x/catalogue/products?q=lantern',
      'PUT x/adventures/adv%201/sources/drivethrurpg%3A1',
      'PUT x/adventures/adv%201/sources/drivethrurpg%3A77',
      'DELETE x/adventures/adv%201/sources/drivethrurpg%3A1',
      'POST x/adventures',
      'PATCH x/adventures/adv%201',
      'POST x/lore/search',
      'GET x/editorial/products?q=tome',
      'GET x/editorial/products/drivethrurpg%3A1?recheck=true',
      'PUT x/editorial/products/drivethrurpg%3A1',
      'GET x/editorial/products/drivethrurpg%3A1/dataset/packs?repo=ofm-books%2Fidx&ref=main',
      'PUT x/editorial/products/drivethrurpg%3A1/dataset',
      'DELETE x/editorial/products/drivethrurpg%3A1/dataset',
      'GET x/editorial/adventures?productId=drivethrurpg%3A1',
      'POST x/editorial/adventures',
      'PATCH x/editorial/products/drivethrurpg%3A2',
      'GET x/editorial/rules',
      'POST x/editorial/rules',
      'PUT x/editorial/rules/itchio-assets',
      'DELETE x/editorial/rules/itchio-assets',
      'GET x/editorial/works?q=codex',
      'POST x/editorial/works',
      'PUT x/editorial/works/work%3Acodex/listings/itchio%3A9',
      'DELETE x/editorial/works/work%3Acodex/listings/itchio%3A9',
      'PUT x/editorial/works/work%3Acodex/dataset',
      'GET x/editorial/suggestions',
      'POST x/editorial/adventures',
    ]);
    expect(seen[seen.length - 1].body).toEqual({ workId: 'work:codex', title: 'T', lang: 'en' });
    expect(seen[16].body).toEqual({ active: false, reason: '3D model' });
    expect(seen[2].body).toBeUndefined();
    expect(seen[3].body).toEqual({ title: 'A zine' });
    expect(seen[5].body).toEqual({ from: 'preset', presetId: 'the-lamp-room', title: 'Our lamp room', lang: 'it' });
    expect(seen[6].body).toEqual({ sharing: 'verified-owners' });
    expect(seen[7].body).toEqual({ query: 'the vault', k: 5, productId: 'drivethrurpg:1' });
    expect(seen[12].body).toEqual({ repo: 'ofm-books/idx', packIds: ['p1'] });
    expect(seen[15].body).toEqual({ productId: 'drivethrurpg:1', title: 'The lamp room', lang: 'en' });
  });
});

describe('the viewer bridge: sources and lookups', () => {
  function rig(over: any = {}) {
    const posted: any[] = [];
    const calls: string[] = [];
    let lookup: any = null;
    let record: any = null;
    const doc = { format: 'ofm-adventure/1', adventure: { id: 'a1', sources: [] as any[] }, nodes: [{ id: 'n1', name: { en: 'Wax drips' } }], edges: [] };
    const gmc: any = {
      render: async () => JSON.parse(JSON.stringify(doc)),
      edit: async (_id: string, body: any) => { calls.push('edit ' + JSON.stringify(body.ops)); return { accepted: true }; },
      putSource: async (_id: string, pid: string) => {
        calls.push('put ' + pid);
        doc.adventure.sources = [{ id: 'book-tome', productId: pid, title: 'Tome', licence: 'commercial' }];
        return { id: 'a1', tier: 'entitled', sources: doc.adventure.sources };
      },
      lore: async (q: string, o: any) => { calls.push(`lore ${q} ${o.productId}`); return [{ id: 'c1', text: 'Invented passage', pack: 'tome' }]; },
      propose: async () => [], accept: async () => ({}), dismiss: async () => undefined,
      ...over,
    };
    const b = new ViewerBridge(gmc, 'a1', {
      post: (m) => posted.push(m), party: () => '', model: () => undefined, onSave: () => undefined, onDoc: () => undefined,
      onProposal: () => undefined, onAsking: () => undefined, onNeedParty: () => undefined,
      onRecord: (r) => (record = r), onLookup: (l) => (lookup = l), t: (k) => k,
    });
    return { b, posted, calls, get lookup() { return lookup; }, get record() { return record; } };
  }

  it('adds a book the viewer picked, cites it on the node, and says so', async () => {
    const r = rig();
    await r.b.handle({ advgraph: 'source-add', requestId: 'q1', productId: 'drivethrurpg:2', nodeId: 'n1', pageLabel: '13', section: ' The Vault ' });
    expect(r.calls).toEqual(['put drivethrurpg:2', 'edit [{"op":"update_node","id":"n1","set":{"provenance":{"source":"book-tome","pageLabel":"13","section":"The Vault"}}}]']);
    // nothing typed: only the source, no nulls for keys the node does not have
    const r2 = rig();
    await r2.b.fetchDoc();
    await r2.b.handle({ advgraph: 'source-add', requestId: 'q3', productId: 'drivethrurpg:2', nodeId: 'n1' });
    expect(r2.calls[1]).toBe('edit [{"op":"update_node","id":"n1","set":{"provenance":{"source":"book-tome"}}}]');
    expect(r.record.sources[0].productId).toBe('drivethrurpg:2');
    expect(r.posted.map((m) => m.advgraph)).toEqual(['applied', 'source-added']);
    expect(r.posted[0].clientId).toBeNull();
    expect(r.posted[1]).toEqual({ advgraph: 'source-added', requestId: 'q1', sourceId: 'book-tome', productId: 'drivethrurpg:2' });
  });

  it('answers source-refused when gm-central refuses the book', async () => {
    const r = rig({ putSource: async () => { throw new GmcError(403, { detail: { error: 'access_denied', reason: 'not in your library', missing: ['x'] } }, 'not in your library'); } });
    await r.b.handle({ advgraph: 'source-add', requestId: 'q2', productId: 'x', nodeId: 'n1' });
    expect(r.posted).toEqual([{ advgraph: 'source-refused', requestId: 'q2', reason: 'ws.refusedForbidden' }]);
  });

  it('looks a node’s source up in that book only, and hands the passages to the host', async () => {
    const r = rig();
    await r.b.fetchDoc();
    r.b.doc.adventure.sources = [{ id: 'book-tome', productId: 'drivethrurpg:2', title: 'Tome', licence: 'commercial' }];
    await r.b.handle({ advgraph: 'source-lookup', nodeId: 'n1', sourceId: 'book-tome', section: 'The Vault' });
    expect(r.calls).toEqual(['lore The Vault drivethrurpg:2']);
    expect(r.lookup.state).toBe('done');
    expect(r.lookup.book).toBe('Tome');
    expect(r.lookup.passages[0].text).toBe('Invented passage');
    // a book without an active index: said in words, not an empty list
    const none = rig({ lore: async () => { throw new GmcError(403, { detail: { error: 'forbidden' } }, 'no active dataset'); } });
    await none.b.fetchDoc();
    none.b.doc.adventure.sources = [{ id: 's', productId: 'p', title: 'T' }];
    await none.b.handle({ advgraph: 'source-lookup', nodeId: 'n1', sourceId: 's' });
    expect(none.lookup.state).toBe('error');
    expect(none.lookup.error).toBe('lk.noIndex');
  });

  it('shows the reference and the store page, not the passages, to a GM who does not own the book', async () => {
    const r = rig({ lore: async () => { throw new GmcError(403, { detail: { error: 'not_owned', reason: 'You don’t own this book', missing: ['drivethrurpg:2'], storeUrl: 'https://www.drivethrurpg.com/product/2' } }, ''); } });
    await r.b.fetchDoc();
    r.b.doc.adventure.sources = [{ id: 'book-tome', productId: 'drivethrurpg:2', title: 'Tome', licence: 'commercial', use: 'reference' }];
    r.b.doc.nodes[0].provenance = { source: 'book-tome', pageLabel: '42', section: 'The Vault' };
    await r.b.handle({ advgraph: 'source-lookup', nodeId: 'n1', sourceId: 'book-tome' });
    expect(r.lookup).toEqual(jasmine.objectContaining({ state: 'error', notOwned: true, error: 'lk.notOwned', book: 'Tome', pageLabel: '42', section: 'The Vault', storeUrl: 'https://www.drivethrurpg.com/product/2' }));
    expect(r.lookup.passages).toBeUndefined();
    // the work sold on two stores: "Own it on DriveThruRPG or itch.io"
    const two = rig({ lore: async () => { throw new GmcError(403, { detail: { error: 'not_owned', missing: ['work:tome'], missingWorks: [{ workId: 'work:tome', listings: [{ productId: 'drivethrurpg:2', store: 'drivethrurpg', url: 'https://www.drivethrurpg.com/product/2' }, { productId: 'itchio:5', store: 'itchio', url: 'https://maker.itch.io/tome' }] }] } }, ''); } });
    await two.b.fetchDoc();
    two.b.doc.adventure.sources = [{ id: 'book-tome', productId: 'drivethrurpg:2', workId: 'work:tome', title: 'Tome', licence: 'commercial', use: 'reference' }];
    await two.b.handle({ advgraph: 'source-lookup', nodeId: 'n1', sourceId: 'book-tome' });
    expect(two.lookup.buy.map((b: any) => b.store)).toEqual(['DriveThruRPG', 'itch.io']);
  });

  it('nests a quickstart under the core book that includes it', () => {
    const core: any = { workId: 'work:core', productId: 'p1', requires: [], includes: [{ workId: 'work:quick', owned: true }] };
    const quick: any = { workId: 'work:quick', productId: 'p2', requires: [], includedIn: [{ workId: 'work:core', owned: true }] };
    const alone: any = { workId: 'work:q2', productId: 'p3', includedIn: [{ workId: 'work:other', owned: false }] };
    const t = libraryTree([core, quick, alone]);
    expect(t.map((n) => [n.book.productId, n.children.map((c) => c.productId)])).toEqual([['p1', ['p2']], ['p3', []]]);
  });

  it('says a party has no live table from gm-central\'s code (or its older words), nothing else', () => {
    expect(noLiveTable(new GmcError(409, { detail: { error: 'conflict', code: 'no_live_table', detail: 'x' } }, 'x'))).toBeTrue();
    expect(noLiveTable(new GmcError(409, { detail: { error: 'conflict', detail: "this party's table is not on Tabula (AOTM's PUT …)" } }, 'x'))).toBeTrue();
    expect(noLiveTable(new GmcError(409, { detail: { error: 'conflict', detail: 'no adventure is attached to this party' } }, 'x'))).toBeFalse();
    expect(noLiveTable(new GmcError(403, { detail: { code: 'no_live_table' } }, 'x'))).toBeFalse();
  });

  it('has words for every action a work\'s audit trail records, and a fallback', () => {
    for (const k of ['collection', 'audience', 'other', 'work', 'attached', 'detached', 'indexed', 'adventure']) {
      expect(BOOKS_EN[`ed.action.${k}`]).withContext(k).toBeTruthy();
      expect(BOOKS_IT[`ed.action.${k}`]).withContext(k).toBeTruthy();
    }
  });

  it('names every kind of work an editor can pick, the quickstart among them', () => {
    for (const k of ['core', 'quickstart', 'expansion', 'adventure', 'setting', 'supplement', 'other']) {
      expect(BOOKS_EN[`bk.kind.${k}`]).withContext(k).toBeTruthy();
      expect(BOOKS_IT[`bk.kind.${k}`]).withContext(k).toBeTruthy();
    }
  });
});
