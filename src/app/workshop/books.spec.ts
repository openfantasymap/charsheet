import { Book, GmCentral, GmcError } from './gm-central';
import { addableBooks, bookSources, bookState, lookupQuery, parseRepo, refusalOf, tierBadge, viewerBooks } from './books';
import { ViewerBridge } from './bridge';
import { BOOKS_EN, BOOKS_IT } from './books-strings';
import { formatMessage } from '../i18n/format';

const json = (status: number, body: any) => new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const book = (productId: string, title: string, extra: Partial<Book> = {}): Book =>
  ({ productId, title, platform: 'drivethrurpg', owned: true, dataset: null, adventures: [], accounts: [], ...extra } as Book);

describe('books: states, refusals, repositories', () => {
  it('reads a book’s index state', () => {
    expect(bookState({ dataset: null })).toBe('none');
    expect(bookState({ dataset: { state: 'active' } as any })).toBe('active');
    expect(bookState({ dataset: { state: 'inactive' } as any })).toBe('inactive');
    expect(bookState({ dataset: { state: 'refused' } as any })).toBe('refused');
  });

  it('knows gm-central’s refusal codes, and a missing product', () => {
    expect(refusalOf(new GmcError(409, { detail: { error: 'not_private', detail: 'x is public' } }, 'x is public'))).toBe('not_private');
    expect(refusalOf(new GmcError(422, { detail: { error: 'not_installed' } }, ''))).toBe('not_installed');
    expect(refusalOf(new GmcError(403, { detail: { error: 'access_denied', missing: ['drivethrurpg:1'] } }, ''))).toBe('not_owned');
    expect(refusalOf(new GmcError(503, { detail: { error: 'no_github_app' } }, ''))).toBe('no_github_app');
    expect(refusalOf(new GmcError(500, { detail: { error: 'boom' } }, ''))).toBe('');
    expect(refusalOf('not_private')).toBe('not_private');
    expect(refusalOf('whatever')).toBe('');
  });

  it('reads a repository however it is pasted', () => {
    expect(parseRepo('mira/lantern-index')).toBe('mira/lantern-index');
    expect(parseRepo(' https://github.com/mira/lantern-index.git ')).toBe('mira/lantern-index');
    expect(parseRepo('https://github.com/mira/lantern-index/tree/main')).toBe('mira/lantern-index');
    expect(parseRepo('github:mira/lantern-index')).toBe('mira/lantern-index');
    expect(parseRepo('git@github.com:mira/lantern-index.git')).toBe('mira/lantern-index');
    for (const bad of ['', 'lantern-index', 'mira/../x', 'a b/c', 'https://gitlab.com/x/y/z/w']) expect(parseRepo(bad)).toBe('');
  });

  it('names the tier as the badge does', () => {
    expect(tierBadge('entitled')).toBe('onPurchase');
    expect(tierBadge('private')).toBe('private');
    expect(tierBadge('public')).toBe('public');
    expect(tierBadge(undefined)).toBe('private');
  });

  it('offers the owned books that are not sources yet, and only those to the viewer', () => {
    const books = [book('drivethrurpg:2', 'Tome of Lost Lanterns'), book('drivethrurpg:1', 'Fen Deeps'), book('drivethrurpg:3', 'Gone', { owned: false })];
    const rec = { sources: [{ id: 'book-fen', productId: 'drivethrurpg:1', licence: 'commercial', title: 'Fen Deeps' }, { id: 'own', platform: 'own', licence: 'open' }] };
    expect(bookSources(rec as any).map((s) => s.productId)).toEqual(['drivethrurpg:1']);
    expect(addableBooks(books, rec as any).map((b) => b.productId)).toEqual(['drivethrurpg:2']);
    expect(addableBooks(books, rec as any, 'fen')).toEqual([]);
    expect(addableBooks(books, undefined, 'lantern').map((b) => b.title)).toEqual(['Tome of Lost Lanterns']);
    expect(viewerBooks(books)).toEqual([{ productId: 'drivethrurpg:2', title: 'Tome of Lost Lanterns' }, { productId: 'drivethrurpg:1', title: 'Fen Deeps' }]);
    expect(lookupQuery({ section: 'The Vault', name: 'Wax drips' })).toBe('The Vault');
    expect(lookupQuery({ name: 'Wax drips' })).toBe('Wax drips');
  });

  it('has every word in English and Italian, with the same placeholders', () => {
    expect(Object.keys(BOOKS_IT).sort()).toEqual(Object.keys(BOOKS_EN).sort());
    const ph = (s: string) => (s.match(/\{(\w+)/g) || []).sort().join();
    for (const k of Object.keys(BOOKS_EN)) {
      expect(ph(BOOKS_IT[k])).withContext(k).toBe(ph(BOOKS_EN[k]));
      expect(() => formatMessage(BOOKS_EN[k], { repo: 'r', packs: 'p', title: 't', when: 'w', query: 'q', book: 'b', page: '1' }, 'en')).not.toThrow();
    }
    expect(BOOKS_EN['bk.rule']).toContain('private repository');
    expect(BOOKS_IT['bk.rule']).toContain('repository privato');
  });
});

describe('gm-central client: books', () => {
  it('links, unlinks, lists packs, makes an adventure from a book and changes sources', async () => {
    const seen: { url: string; method: string; body: any }[] = [];
    const g = new GmCentral(() => 'x', () => ({}), async (url, init) => {
      seen.push({ url, method: String(init?.method), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return json(200, {});
    });
    await g.books(true);
    await g.datasetPacks('drivethrurpg:1', 'mira/idx', 'main');
    await g.linkBook('drivethrurpg:1', { repo: 'mira/idx', ref: '', packIds: ['p1'] });
    await g.unlinkBook('drivethrurpg:1');
    await g.createFromBook('drivethrurpg:1', 'A night', 'it');
    await g.putSource('adv 1', 'drivethrurpg:1');
    await g.removeSource('adv 1', 'drivethrurpg:1');
    await g.lore('the vault', { productId: 'drivethrurpg:1' });
    expect(seen.map((s) => `${s.method} ${s.url}`)).toEqual([
      'GET x/me/books?recheck=true',
      'GET x/me/books/drivethrurpg%3A1/dataset/packs?repo=mira%2Fidx&ref=main',
      'PUT x/me/books/drivethrurpg%3A1/dataset',
      'DELETE x/me/books/drivethrurpg%3A1/dataset',
      'POST x/adventures',
      'PUT x/adventures/adv%201/sources/drivethrurpg%3A1',
      'DELETE x/adventures/adv%201/sources/drivethrurpg%3A1',
      'POST x/lore/search',
    ]);
    expect(seen[2].body).toEqual({ repo: 'mira/idx', packIds: ['p1'] });
    expect(seen[4].body).toEqual({ from: 'book', productId: 'drivethrurpg:1', title: 'A night', lang: 'it' });
    expect(seen[7].body).toEqual({ query: 'the vault', k: 5, productId: 'drivethrurpg:1' });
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
    expect(r.record.tier).toBe('entitled');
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
});
