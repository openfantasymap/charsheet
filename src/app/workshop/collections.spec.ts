import { bareTitle, blankRow, collectionsOfBook as collectionsOf, collectionsOff, counts, draftRows, EditRow, groupBody, missionActions, move, pageOf, placeOf, progressOf, rowControlName, rowProblems, sectionOf, splitByCollection, trackRow } from './collections';
import { COLLECTIONS_EN, COLLECTIONS_IT } from './collections-strings';
import { GmCentral, GmcError } from './gm-central';
import { formatMessage } from '../i18n/format';

// Every book and mission below is invented.
const member = (id: string, over: any = {}) => ({ id, position: 1, title: id, access: 'open', ...over });
const coll = (id: string, members: string[], over: any = {}) => ({
  id, title: id, kind: 'anthology', tier: 'entitled', platform: true, mine: false, rights: 'platform', writable: false,
  works: [{ workId: 'work:ember-briefings', productId: 'drivethrurpg:5001', title: 'Ember Briefings', use: 'derived' }],
  adventures: members.map((m, i) => member(m, { position: i + 1 })), counts: { adventures: members.length, open: members.length, locked: 0, missing: 0 }, ...over,
});

describe('collections of adventures', () => {
  it('shows each collection as one card: its adventures are not listed again on their own', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const { loose, inside } = splitByCollection(list, [coll('k', ['a', 'b']) as any]);
    expect(loose.map((x) => x.id)).toEqual(['c']);
    expect([...inside].sort()).toEqual(['a', 'b']);
    expect(splitByCollection(list, []).loose.length).toBe(3);
  });

  it('finds a book’s collections by its work or any of its listings', () => {
    const cs = [coll('k', ['a']) as any, coll('other', ['b'], { works: [{ workId: 'work:fen', use: 'derived' }] }) as any];
    expect(collectionsOf(cs, { workId: 'work:ember-briefings' }).map((c) => c.id)).toEqual(['k']);
    expect(collectionsOf(cs, { productId: 'itchio:9', listings: [{ productId: 'drivethrurpg:5001' }] }).map((c) => c.id)).toEqual(['k']);
    expect(collectionsOf(cs, { workId: 'work:nothing' })).toEqual([]);
  });

  it('turns the index’s proposal into rows: proposals ticked, platform adventures not in a collection offered unticked', () => {
    const rows = draftRows({
      title: 'Ember Briefings', index: { state: 'active' }, kinds: ['anthology', 'campaign', 'series'], collections: [],
      proposals: [
        { title: 'Signal at Kestrel Deep', section: 'Missions > Mission 1: Signal at Kestrel Deep', page: 12, pageLabel: '12', from: 'heading' },
        { title: 'The Glass Harbour', page: 30, from: 'heading', existing: 'glass-1' },
      ],
      existing: [{ id: 'glass-1', title: 'The Glass Harbour' }, { id: 'lone-2', title: 'A lone job', page: 44 }, { id: 'held-3', title: 'Held', collections: ['k'] }],
    });
    expect(rows.map((r) => [r.title, r.include, r.existing || null, r.page, r.from])).toEqual([
      ['Signal at Kestrel Deep', true, null, '12', 'heading'],
      ['The Glass Harbour', true, 'glass-1', '30', 'heading'],
      ['A lone job', false, 'lone-2', '44', 'existing'],
    ]);
    expect(rows[1].existingTitle).toBe('The Glass Harbour');
  });

  it('says what keeps the rows from being made', () => {
    expect(rowProblems([]).map((p) => p.key)).toEqual(['col.err.noRows']);
    const r = [{ ...blankRow(), title: '' }, { ...blankRow(), title: 'Ok', page: 'twelve' }, { ...blankRow(), include: false, title: '' }];
    expect(rowProblems(r)).toEqual([{ key: 'col.err.noTitle', row: 1 }, { key: 'col.err.page', row: 2 }]);
    expect(rowProblems([{ ...blankRow(), existing: 'x', title: '' }])).toEqual([]);
  });

  it('makes gm-central’s body: existing adventures by id, new ones with their place in the book', () => {
    const rows = [
      { ...blankRow(), title: ' Signal at Kestrel Deep ', titleIt: 'Segnale a Kestrel Deep', page: '12', section: 'Missions > Signal' },
      { ...blankRow(), existing: 'glass-1', title: 'The Glass Harbour', page: '30' },
      { ...blankRow(), include: false, title: 'Credits' },
    ];
    expect(groupBody(rows, { key: 'work:ember-briefings', title: 'Ember Briefings', titleIt: 'Rapporti di Ember', kind: 'campaign', lang: 'en', dryRun: true })).toEqual({
      workId: 'work:ember-briefings', title: 'Ember Briefings', titles: { it: 'Rapporti di Ember' }, kind: 'campaign', lang: 'en', dryRun: true,
      adventures: [
        { title: 'Signal at Kestrel Deep', titles: { it: 'Segnale a Kestrel Deep' }, page: 12, section: 'Missions > Signal' },
        { adventureId: 'glass-1', page: 30 },
      ],
    } as any);
    expect((groupBody(rows, { key: 'drivethrurpg:5001', title: '', kind: 'anthology', lang: 'it' }) as any).productId).toBe('drivethrurpg:5001');
    expect(counts(rows)).toEqual({ made: 1, joined: 1 });
  });

  // Angular's template-driven form keeps one control per input name: an input whose name it
  // already knows shows that control's value. This is that registry, for the rows' title inputs.
  function shownAfterMove(rows: EditRow[], nameOf: (r: EditRow, i: number) => string, from: number, by: -1 | 1): string[] {
    const controls = new Map<string, string>();
    rows.forEach((r, i) => controls.set(nameOf(r, i), r.title));        // first render
    const moved = move(rows, from, by);
    return moved.map((r, i) => controls.get(nameOf(r, i)) ?? r.title); // the inputs after the move
  }
  const briefRows = () => ['The Wax Seal', 'Lamps Over the Canal', 'The Quiet Vault'].map((t) => ({ ...blankRow(), title: t }));

  it('reproduces the reorder bug: inputs named by position show another row’s title after a move', () => {
    const shown = shownAfterMove(briefRows(), (_r, i) => 't' + i, 2, -1);
    expect(shown).toEqual(['The Wax Seal', 'Lamps Over the Canal', 'The Quiet Vault']);  // what the old form showed
    expect(move(briefRows().map((r) => r.title), 2, -1)).toEqual(['The Wax Seal', 'The Quiet Vault', 'Lamps Over the Canal']);  // what it held
  });

  it('names and tracks each row by its own key, so a moved row keeps its own values', () => {
    const rows = briefRows();
    expect(new Set(rows.map((r) => r.key)).size).toBe(3);
    expect(shownAfterMove(rows, (r) => rowControlName(r, 't'), 2, -1)).toEqual(['The Wax Seal', 'The Quiet Vault', 'Lamps Over the Canal']);
    const moved = move(rows, 2, -1);
    expect(moved.map((r, i) => trackRow(i, r))).toEqual([rows[0].key, rows[2].key, rows[1].key]);
    expect(rowControlName(rows[1], 'p')).toBe('p-' + rows[1].key);
    // rows from the index get keys too, never the same twice
    const d = draftRows({ title: 'x', index: { state: 'active' }, kinds: [], collections: [], existing: [],
      proposals: [{ title: 'A', from: 'heading' }, { title: 'B', from: 'entity' }] });
    expect(d[0].key).not.toBe(d[1].key);
    expect(d.map((r) => r.from)).toEqual(['heading', 'entity']);
  });

  it('keeps the printed page next to the PDF page, and says where each row comes from', () => {
    const rows = draftRows({ title: 'x', index: { state: 'active' }, kinds: [], collections: [], existing: [],
      proposals: [{ title: 'The Wax Seal', page: 5, pageLabel: '3', section: 'Briefs > 01.10 The Wax Seal', from: 'heading' }] });
    expect([rows[0].page, rows[0].pageLabel]).toEqual(['5', '3']);
    expect(groupBody(rows, { key: 'work:ember-briefings', title: 'E', kind: 'anthology', lang: 'en' }).adventures)
      .toEqual([{ title: 'The Wax Seal', page: 5, pageLabel: '3', section: 'Briefs > 01.10 The Wax Seal' }] as any);
    expect(rowProblems([{ ...blankRow(), title: 'Ok', pageLabel: 'thirteen-and-more' }])).toEqual([{ key: 'col.err.pageLabel', row: 1 }]);
    for (const S of [COLLECTIONS_EN, COLLECTIONS_IT]) {
      expect(S['col.ed.from.heading']).not.toBe(S['col.ed.from.entity']);
      expect(S['col.ed.rowPageLabel']).toBeTruthy();
      expect(S['col.ed.err.pageLabel']).toBeTruthy();
    }
    expect(COLLECTIONS_EN['col.ed.from.heading']).toBe('from a heading');
    expect(COLLECTIONS_EN['col.ed.from.entity']).toBe('from an entity');
  });

  it('shows GMs the printed page, and the section only when it adds something', () => {
    expect(pageOf({ page: 5, pageLabel: '3' }, 'p.')).toBe('p. 3');
    expect(pageOf({ page: 5 }, 'p.')).toBe('p. 5');
    expect(bareTitle('01.10 The Wax Seal')).toBe('The Wax Seal');
    expect(bareTitle('01.100 Jaded Lamps')).toBe('Jaded Lamps');
    expect(bareTitle('Mission 3: The Wax Seal')).toBe('The Wax Seal');
    expect(bareTitle('7 Samurai of the Canal')).toBe('7 Samurai of the Canal');
    expect(sectionOf({ title: 'The Wax Seal', section: 'Mission Briefs: Lanterns > 01.10 The Wax Seal' })).toBe('');
    expect(sectionOf({ title: 'The Wax Seal', section: 'Missions > Mission 1: The Wax Seal' })).toBe('');
    expect(sectionOf({ title: 'The Wax Seal', section: 'Part Two > The Harbour' })).toBe('Part Two > The Harbour');
    expect(placeOf({ title: 'The Wax Seal', page: 5, pageLabel: '3', section: 'Briefs > 01.10 The Wax Seal' }, 'p.')).toBe('p. 3');
  });

  it('moves rows within bounds', () => {
    expect(move([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(move([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });

  it('says where an adventure is in the book', () => {
    expect(placeOf({ page: 12, section: 'Missions > Signal' }, 'p.')).toBe('p. 12 · Missions > Signal');
    expect(placeOf({ page: 12, pageLabel: 'xii' }, 'p.')).toBe('p. xii');
    expect(placeOf({}, 'p.')).toBe('');
    expect(placeOf({ page: 3, section: 'Missions > Signal', title: 'Signal' }, 'p.')).toBe('p. 3');
  });

  it('counts a party’s progress and offers the right actions', () => {
    const pc: any = {
      partyId: 'p1', collection: coll('k', []), progress: { current: 'b', played: ['a'] }, next: { id: 'c', position: 3 },
      missions: [member('a', { status: 'played' }), member('b', { status: 'current' }), member('c', { status: 'upcoming' }), member('d', { status: 'upcoming', access: 'locked' })],
    };
    const p = progressOf(pc);
    expect([p.played, p.total, p.current?.id, p.next?.id]).toEqual([1, 4, 'b', 'c']);
    expect(missionActions(pc.missions[0])).toEqual({ play: true, markPlayed: false, unmark: true });
    expect(missionActions(pc.missions[1])).toEqual({ play: false, markPlayed: true, unmark: false });
    expect(missionActions(pc.missions[3]).play).toBe(false);
    expect(progressOf({ ...pc, next: null }).next).toBeNull();
  });

  it('knows when gm-central has collections off (or predates them)', () => {
    expect(collectionsOff(new GmcError(404, { detail: { error: 'feature_off', detail: 'off' } }, 'off'))).toBe(true);
    expect(collectionsOff(new GmcError(404, { detail: 'Not Found' }, 'Not Found'))).toBe(true);
    expect(collectionsOff(new GmcError(404, { detail: { error: 'not_found', detail: "no collection 'x'" } }, 'x'))).toBe(false);
    expect(collectionsOff(new Error('x'))).toBe(false);
  });

  it('calls gm-central’s routes', async () => {
    const seen: string[] = [];
    const g = new GmCentral(() => 'https://gmc.test', () => ({}), async (url: string, init?: RequestInit) => {
      seen.push(`${init?.method} ${url}${init?.body ? ' ' + init.body : ''}`);
      return new Response('{}', { status: 200 });
    });
    await g.collections({ workId: 'work:ember-briefings' });
    await g.cloneCollection('k');
    await g.setPartyCollection('p1', 'k', 'a');
    await g.updatePartyCollection('p1', { mark: { adventureId: 'a', played: true } });
    await g.edCollectionDraft('work:ember-briefings');
    await g.edCollectionDraft('drivethrurpg:5001');
    expect(seen).toEqual([
      'GET https://gmc.test/collections?workId=work%3Aember-briefings',
      'POST https://gmc.test/collections {"from":"clone","collectionId":"k"}',
      'PUT https://gmc.test/parties/p1/collection {"collectionId":"k","start":"a"}',
      'PATCH https://gmc.test/parties/p1/collection {"mark":{"adventureId":"a","played":true}}',
      'GET https://gmc.test/editorial/works/work%3Aember-briefings/collection-draft',
      'GET https://gmc.test/editorial/products/drivethrurpg%3A5001/collection-draft',
    ]);
  });

  it('has every word in both languages, and they format', () => {
    expect(Object.keys(COLLECTIONS_IT).sort()).toEqual(Object.keys(COLLECTIONS_EN).sort());
    for (const [k, v] of Object.entries({ ...COLLECTIONS_EN, ...COLLECTIONS_IT })) {
      expect(() => formatMessage(v, { n: 2, made: 2, joined: 1, played: 1, total: 3, name: 'X', title: 'Y', row: 1 })).withContext(k).not.toThrow();
    }
    expect(formatMessage(COLLECTIONS_EN['col.ed.summary'], { made: 3, joined: 0 })).toBe('This makes 3 new adventures, in one collection, in this order.');
    expect(formatMessage(COLLECTIONS_IT['col.ed.summary'], { made: 1, joined: 2 }, 'it')).toBe('Questo crea 1 nuova avventura e aggiunge 2 già fatte, in una raccolta, in quest’ordine.');
    // no apostrophe that ICU would read as a quote
    for (const v of [...Object.values(COLLECTIONS_EN), ...Object.values(COLLECTIONS_IT)]) expect(v.includes("'")).toBe(false);
  });
});
