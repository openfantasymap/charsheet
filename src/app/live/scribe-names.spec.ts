import {
  addMine, adventureNames, cleanName, gatherNames, liveFixes, localName, NAMES_MAX, nameKey, namesMessage, readPrefs, removeMine,
  rosterName, sameNames, sendNames, skipName, textParts, unfixHttp, unfixMessage,
} from './scribe-names';
import { ScribeError, ScribeSession, startScribe, TranscriptState } from './scribe';

function fakeFetch(routes: [string, RegExp, number, any][]) {
  const calls: { method: string; url: string; headers: any; body: any }[] = [];
  const f = async (url: string, init: any = {}) => {
    const method = init.method || 'GET';
    calls.push({ method, url, headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null });
    const r = routes.find(([m, re]) => m === method && re.test(url));
    if (!r) throw new TypeError('Failed to fetch');
    const [, , status, body] = r;
    return { status, text: async () => (body === undefined ? '' : JSON.stringify(body)) } as any;
  };
  return { f: f as any, calls };
}

const SESSION: ScribeSession = {
  session: 'sn-abc', expires: '', lang: ['it'], log: true, number: 2, whip: '', control: 'ctl-token', listen: '', events: '',
  qrText: '', deepLink: '', links: [], appId: 'app1', scribe: 'https://scribe.example/', pid: 'p1',
};

describe('names for the scribe: where they come from', () => {
  it('cleans names as the scribe does and drops the numbers of NPC copies', () => {
    expect(cleanName('  Lady   Scurlock ')).toBe('Lady Scurlock');
    expect(cleanName('x'.repeat(100)).length).toBe(80);
    expect(rosterName('Goblin 2')).toBe('Goblin');
    expect(rosterName('Bazso Baz')).toBe('Bazso Baz');
    expect(rosterName('Guard #12')).toBe('Guard');
    expect(nameKey('Città  Bianca ')).toBe(nameKey('citta bianca'));
  });

  it('reads localised names for the table’s languages, else the first one', () => {
    expect(localName('Doskvol')).toEqual(['Doskvol']);
    expect(localName({ en: 'The Crows', it: 'I Corvi' }, ['it'])).toEqual(['I Corvi']);
    expect(localName({ en: 'The Crows', it: 'I Corvi' }, ['it', 'en'])).toEqual(['I Corvi', 'The Crows']);
    expect(localName({ en: 'The Crows', it: 'I Corvi' }, ['de'])).toEqual(['The Crows']);
    expect(localName({ en: 'Mill', it: 'Mill' }, ['it', 'en'])).toEqual(['Mill']);
    expect(localName(null)).toEqual([]);
  });

  it('takes the adventure’s NPCs, places and factions, not its scenes, clues or ready-made characters', () => {
    const doc = {
      format: 'ofm-adventure/1',
      nodes: [
        { id: 'n1', kind: 'npc', name: 'Lyssa Kell' },
        { id: 'n2', kind: 'location', name: { en: 'The Leaky Bucket', it: 'Il Secchio Bucato' } },
        { id: 'n3', kind: 'faction', name: 'The Red Sashes' },
        { id: 'n4', kind: 'scene', name: 'The heist' },
        { id: 'n5', kind: 'clue', name: 'A bloody knife' },
        { id: 'n6', kind: 'pregen', name: 'Isra Kell' },
        { id: 'n7', kind: 'npc' },
      ],
    };
    expect(adventureNames(doc, ['en'])).toEqual([
      { name: 'Lyssa Kell', from: 'npc' }, { name: 'The Leaky Bucket', from: 'place' }, { name: 'The Red Sashes', from: 'faction' },
    ]);
    expect(adventureNames(null)).toEqual([]);
  });

  it('puts the master’s first, then the table’s NPCs, then the adventure’s; once each; without the characters or what was left out', () => {
    const g = gatherNames({
      mine: ['Doskvol', 'lyssa kell'],
      roster: ['Goblin 1', 'Goblin 2', 'Bazso Baz'],
      adventure: [{ name: 'Lyssa Kell', from: 'npc' }, { name: 'Bazso Baz', from: 'npc' }, { name: 'Isra Kell', from: 'npc' }, { name: 'Six Towers', from: 'place' }, { name: 'Crow’s Foot', from: 'place' }],
      characters: ['Isra Kell'],
      skip: ['Six Towers', 'Doskvol'],
    });
    expect(g.names).toEqual(['Doskvol', 'lyssa kell', 'Goblin', 'Bazso Baz', 'Crow’s Foot']);
    expect(g.items.map((x) => x.from)).toEqual(['mine', 'mine', 'roster', 'roster', 'place']);
    // the master's own are never skipped (removing them is how they go); a skipped offer stays offered
    expect(g.skipped).toEqual([{ name: 'Six Towers', from: 'place' }]);
    expect(g.over).toBe(0);
  });

  it('caps the list, and says how many did not fit', () => {
    const many = Array.from({ length: 170 }, (_, i) => ({ name: `Npc ${String.fromCharCode(65 + (i % 26))}${i}x`, from: 'npc' as const }));
    const g = gatherNames({ mine: ['Mine One'], adventure: many });
    expect(g.names.length).toBe(NAMES_MAX);
    expect(g.names[0]).toBe('Mine One');
    expect(g.over).toBe(171 - NAMES_MAX);
    expect(gatherNames({ adventure: many, max: 3 }).names.length).toBe(3);
  });

  it('keeps the master’s choices: add (several at once), remove, leave out and put back', () => {
    let p = readPrefs(null);
    expect(p).toEqual({ add: [], skip: [], fix: true });
    p = skipName(p, 'Grimbald');
    p = addMine(p, 'Doskvol, Lady Scurlock;  , 12, grimbald');
    expect(p.add).toEqual(['Doskvol', 'Lady Scurlock', 'grimbald']);
    expect(p.skip).toEqual([]); // adding a name puts it back
    p = addMine(p, 'DOSKVOL');
    expect(p.add.length).toBe(3);
    p = removeMine(p, 'doskvol');
    expect(p.add).toEqual(['Lady Scurlock', 'grimbald']);
    p = skipName(p, 'Six Towers');
    p = skipName(p, 'six towers');
    expect(p.skip).toEqual(['six towers']);
    p = skipName(p, 'Six Towers', false);
    expect(p.skip).toEqual([]);
    const back = readPrefs(JSON.stringify({ ...p, fix: false }));
    expect(back).toEqual({ add: ['Lady Scurlock', 'grimbald'], skip: [], fix: false });
    expect(readPrefs('{broken')).toEqual({ add: [], skip: [], fix: true });
    expect(readPrefs('{"add": "nope", "skip": [1, " a "]}')).toEqual({ add: [], skip: ['1', 'a'], fix: true });
    expect(sameNames(['a', 'b'], ['a', 'b'])).toBeTrue();
    expect(sameNames(['a'], ['a', 'b'])).toBeFalse();
    expect(sameNames(undefined, [])).toBeFalse();
  });
});

describe('names for the scribe: the session', () => {
  it('sends the names and the switch when the session starts', async () => {
    const { f, calls } = fakeFetch([
      ['POST', /\/tabula\/parties\/p1\/apps$/, 201, { id: 'app1', token: 'tbl_app.secret' }],
      ['POST', /\/sessions$/, 201, { session: 'sn-1', control: 'c', events: 'wss://s/e', lang: ['it'], nameFix: false }],
    ]);
    const s = await startScribe({ scribe: 'https://scribe.example', sequencer: 'https://lil.example', pid: 'p1', token: () => 'tok', lang: ['it'], log: true, number: 1, names: ['Doskvol', 'Lyssa'], nameFix: false, fetch: f });
    expect(calls[1].body.names).toEqual(['Doskvol', 'Lyssa']);
    expect(calls[1].body.nameFix).toBeFalse();
    expect(s.names).toEqual(['Doskvol', 'Lyssa']);
    expect(s.nameFix).toBeFalse();
  });

  it('leaves both out when there is nothing to say (an older scribe: names put right)', async () => {
    const { f, calls } = fakeFetch([
      ['POST', /\/apps$/, 201, { id: 'app1', token: 't' }],
      ['POST', /\/sessions$/, 201, { session: 'sn-2', control: 'c' }],
    ]);
    const s = await startScribe({ scribe: 'https://scribe.example', sequencer: 'https://lil.example', pid: 'p1', token: () => 'tok', lang: 'auto', log: false, number: 1, fetch: f });
    expect('names' in calls[1].body).toBeFalse();
    expect('nameFix' in calls[1].body).toBeFalse();
    expect(s.nameFix).toBeTrue();
  });

  it('replaces the list during play, with the control token', async () => {
    const { f, calls } = fakeFetch([['POST', /\/s\/sn-abc\/names$/, 200, { names: ['Isra Kell', 'Doskvol'], nameFix: true }]]);
    const r = await sendNames(SESSION, ['Doskvol'], f);
    expect(calls[0].url).toBe('https://scribe.example/s/sn-abc/names');
    expect(calls[0].headers.authorization).toBe('Bearer ctl-token');
    expect(calls[0].body).toEqual({ names: ['Doskvol'], replace: true });
    expect(r).toEqual({ names: ['Isra Kell', 'Doskvol'], nameFix: true });
    expect(namesMessage(['A'])).toEqual({ t: 'names', names: ['A'], replace: true });
  });

  it('says why sending failed', async () => {
    await expectAsync(sendNames(SESSION, ['x'], fakeFetch([]).f)).toBeRejectedWith(jasmine.objectContaining({ code: 'down' }));
    const gone = fakeFetch([['POST', /names$/, 404, { detail: 'no such session' }]]);
    await expectAsync(sendNames(SESSION, ['x'], gone.f)).toBeRejectedWith(jasmine.any(ScribeError));
    const auth = fakeFetch([['POST', /names$/, 401, { detail: 'bad token' }]]);
    await expectAsync(sendNames(SESSION, ['x'], auth.f)).toBeRejectedWith(jasmine.objectContaining({ code: 'ended' }));
  });

  it('undoes one correction or all of a line, on the socket or over HTTP', async () => {
    expect(unfixMessage('seg-1', 0)).toEqual({ t: 'unfix', segment: 'seg-1', fix: 0 });
    expect(unfixMessage('seg-1')).toEqual({ t: 'unfix', segment: 'seg-1' });
    const { f, calls } = fakeFetch([['POST', /\/unfix$/, 200, { id: 'seg-1', text: 'Isa', rev: 2 }]]);
    expect((await unfixHttp(SESSION, 'seg-1', 1, f)).rev).toBe(2);
    await unfixHttp(SESSION, 'seg-1', undefined, f);
    expect(calls.map((c) => c.body)).toEqual([{ segment: 'seg-1', fix: 1 }, { segment: 'seg-1' }]);
  });
});

describe('names for the scribe: corrections in the transcript', () => {
  const heard = 'Isa apre la finestra a Doscul, e Grimbald guarda.';
  const fixes = [{ at: 0, was: 'Isa', now: 'Isra', name: 'Isra Kell' }, { at: 23, was: 'Doscul', now: 'Doskvol', name: 'Doskvol' }];
  const seg = (o: any = {}) => ({
    id: 'seg-sn-1', text: 'Isra apre la finestra a Doskvol, e Grimbald guarda.', original: heard, fixes,
    speaker: 'Isra Kell', speakerIndex: 1, seat: 's1', role: 'player', speakerConfidence: 0.9, attribution: 'device', rev: 0, t0: '2026-12-30T10:00:00.000Z', ...o,
  });

  it('keeps what was heard and each fix on the line', () => {
    const s = new TranscriptState();
    s.apply({ t: 'welcome', speakers: [], segments: [seg()] });
    const l = s.lines[0];
    expect(l.original).toBe(heard);
    expect(l.fixes.length).toBe(2);
    expect(liveFixes(l)).toBe(2);
    // a line with no fixes
    s.apply(seg({ id: 'seg-sn-2', text: 'Ok.', original: undefined, fixes: undefined, t0: '2026-12-30T10:00:05.000Z' }));
    expect(s.lines[1].fixes).toEqual([]);
    expect(textParts(s.lines[1])).toEqual([{ text: 'Ok.' }]);
  });

  it('marks the corrected names in the line', () => {
    const s = new TranscriptState();
    s.apply(seg());
    expect(textParts(s.lines[0])).toEqual([
      { text: 'Isra', fix: 0, was: 'Isa', name: 'Isra Kell' },
      { text: ' apre la finestra a ' },
      { text: 'Doskvol', fix: 1, was: 'Doscul', name: 'Doskvol' },
      { text: ', e Grimbald guarda.' },
    ]);
  });

  it('shows an undone correction as heard, and the update replaces the line (the pending undo too)', () => {
    const s = new TranscriptState();
    s.apply(seg());
    s.undoing('seg-sn-1', 0);
    expect(s.lines[0].undoing).toBe(0);
    s.apply(seg({ text: 'Isa apre la finestra a Doskvol, e Grimbald guarda.', rev: 1, type: 'segment.update', fixes: [{ ...fixes[0], undone: true }, fixes[1]] }));
    const l = s.lines[0];
    expect(l.undoing).toBeUndefined();
    expect(liveFixes(l)).toBe(1);
    expect(textParts(l)).toEqual([
      { text: 'Isa apre la finestra a ' },
      { text: 'Doskvol', fix: 1, was: 'Doscul', name: 'Doskvol' },
      { text: ', e Grimbald guarda.' },
    ]);
    s.undoing('seg-sn-1');
    expect(s.lines[0].undoing).toBe('all');
    s.apply(seg({ text: heard, rev: 2, fixes: fixes.map((f) => ({ ...f, undone: true })) }));
    expect(textParts(s.lines[0])).toEqual([{ text: heard }]);
    expect(liveFixes(s.lines[0])).toBe(0);
  });

  it('falls back to the text when the fixes do not add up', () => {
    expect(textParts({ text: 'Something else', original: heard, fixes })).toEqual([{ text: 'Something else' }]);
    expect(textParts({ text: 'Isra x', original: 'Isa x', fixes: [{ at: 3, was: 'Isa', now: 'Isra', name: 'Isra' }] })).toEqual([{ text: 'Isra x' }]);
    // malformed fixes are dropped when read
    const s = new TranscriptState();
    s.apply(seg({ id: 'seg-sn-9', fixes: [{ at: -1, was: 'a', now: 'b' }, { at: 'x' }, null] }));
    expect(s.lines[0].fixes).toEqual([]);
  });
});
