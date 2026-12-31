import {
  colourOf, correctMessage, deviceStates, langChoice, listenOffer, meterLevel, ScribeError, scribeBaseOf, scribeError,
  sessionNumber, sessionOfListen, startScribe, stopScribe, TranscriptState, unsure, lilError, ScribeSession, discordSetupToken,
} from './scribe';

/** A fetch that answers from a list of [method path-regex, status, body] and records the calls. */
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

const LISTEN = 'wss://scribe.example/s/Xq3abc/listen';

describe('the scribe: listen gating', () => {
  it('offers "Listen for my voice" only on a live session.start with transcript.listen', () => {
    expect(listenOffer(null)).toBeNull();
    expect(listenOffer({ session: null })).toBeNull();
    expect(listenOffer({ session: { live: true, number: 3 } })).toBeNull();
    expect(listenOffer({ session: { live: true, number: 3, transcript: { whip: 'https://x/s/a/whip' } } })).toBeNull();
    expect(listenOffer({ session: { live: false, number: 3, transcript: { whip: 'w', listen: LISTEN } } })).toBeNull();
    expect(listenOffer({ session: { live: true, number: 3, transcript: { listen: 'javascript:alert(1)' } } })).toBeNull();
    expect(listenOffer({ session: { live: true, number: 3, transcript: { whip: 'w', listen: LISTEN } } })).toEqual({ listen: LISTEN, session: 'Xq3abc', number: 3 });
  });

  it('reads the session and the scribe from the listening socket', () => {
    expect(sessionOfListen(LISTEN)).toBe('Xq3abc');
    expect(sessionOfListen('wss://scribe.example/s/a%20b/listen')).toBe('a b');
    expect(sessionOfListen('wss://scribe.example/listen')).toBeNull();
    expect(scribeBaseOf(LISTEN)).toBe('https://scribe.example');
    expect(scribeBaseOf('ws://127.0.0.1:18800/s/abc/listen')).toBe('http://127.0.0.1:18800');
  });

  it('numbers the session: the live one, else the next', () => {
    expect(sessionNumber({})).toBe(1);
    expect(sessionNumber({ session: { live: true, number: 4 } })).toBe(4);
    expect(sessionNumber({ session: { live: false, number: 4 } })).toBe(5);
  });
});

describe('the scribe: the live transcript', () => {
  const speakers = [
    { index: 0, label: 'GM', role: 'master' },
    { index: 1, label: 'Isra Kell', role: 'player', seat: 's1', character: 'c1' },
    { index: 2, label: 'Pell Orrin', role: 'player', seat: 's2', character: 'c2' },
  ];
  const seg = (id: string, o: any = {}) => ({
    id, text: `line ${id}`, speaker: 'Isra Kell', speakerIndex: 1, seat: 's1', role: 'player', speakerConfidence: 0.86,
    attribution: 'device', rev: 0, t0: `2026-12-19T10:00:0${id.slice(-1)}.000Z`, overlap: false, ...o,
  });

  it('starts from the welcome and keeps lines in time order', () => {
    const s = new TranscriptState();
    expect(s.apply({ t: 'welcome', speakers, segments: [seg('a2'), seg('a1')] })).toBeTrue();
    expect(s.lines.map((l) => l.id)).toEqual(['a1', 'a2']);
    expect(s.seats).toEqual([{ key: 'master', label: 'GM', index: 0 }, { key: 's1', label: 'Isra Kell', index: 1 }, { key: 's2', label: 'Pell Orrin', index: 2 }]);
    s.apply(seg('a3'));
    expect(s.lines.length).toBe(3);
  });

  it('replaces a line on segment.update, and ignores an older version arriving late', () => {
    const s = new TranscriptState();
    s.apply({ t: 'welcome', speakers, segments: [] });
    s.apply(seg('a1', { speaker: 'Voice 1', speakerIndex: 3, seat: null, role: 'other', attribution: 'diarization', speakerConfidence: 0.3 }));
    expect(s.lines[0].unsure).toBeTrue();
    expect(s.lines[0].key).toBe('');
    s.pending('a1', 's2');
    expect(s.lines[0].pending).toBe('s2');
    s.apply({ ...seg('a1', { speaker: 'Pell Orrin', speakerIndex: 2, seat: 's2', attribution: 'manual', speakerConfidence: 1, rev: 1 }), type: 'segment.update' });
    expect(s.lines.length).toBe(1);
    expect(s.lines[0]).toEqual(jasmine.objectContaining({ label: 'Pell Orrin', key: 's2', attribution: 'manual', rev: 1, unsure: false }));
    expect(s.lines[0].pending).toBeUndefined();
    s.apply(seg('a1', { rev: 0 }));
    expect(s.lines[0].label).toBe('Pell Orrin');
  });

  it('knows the master\'s lines and when the session ends', () => {
    const s = new TranscriptState();
    s.apply({ t: 'welcome', speakers, segments: [seg('a1', { speaker: 'GM', speakerIndex: 0, seat: null, role: 'master', attribution: 'diarization', speakerConfidence: 0.4 })] });
    expect(s.lines[0].key).toBe('master');
    expect(s.lines[0].unsure).toBeTrue();
    expect(s.apply({ type: 'session.end', session: 'x' })).toBeTrue();
    expect(s.ended).toBeTrue();
    expect(s.apply({ t: 'pong' })).toBeFalse();
  });

  it('keeps at most so many lines', () => {
    const s = new TranscriptState(3);
    s.apply({ t: 'welcome', speakers, segments: [] });
    for (const id of ['b1', 'b2', 'b3', 'b4', 'b5']) s.apply(seg(id));
    expect(s.lines.map((l) => l.id)).toEqual(['b3', 'b4', 'b5']);
  });

  it('says when a speaker is uncertain', () => {
    expect(unsure({ attribution: 'device', speakerConfidence: 0.86, role: 'player' })).toBeFalse();
    expect(unsure({ attribution: 'device', speakerConfidence: 0.3, role: 'player' })).toBeTrue();
    expect(unsure({ attribution: 'none', speakerConfidence: 0, role: 'other' })).toBeTrue();
    expect(unsure({ attribution: 'diarization', speakerConfidence: 0.9, role: 'other' })).toBeTrue();
    expect(unsure({ attribution: 'manual', speakerConfidence: 1, role: 'player' })).toBeFalse();
    expect(unsure({ attribution: 'discord', speakerConfidence: 1, role: 'player' })).toBeFalse();
  });

  it('sends corrections as the events socket wants them', () => {
    expect(correctMessage('seg-Xq3-12', 's2')).toEqual({ t: 'correct', segment: 'seg-Xq3-12', seat: 's2' });
    expect(correctMessage('seg-Xq3-12', 'master')).toEqual({ t: 'correct', segment: 'seg-Xq3-12', seat: 'master' });
  });

  it('gives each speaker a stable colour, and the meter a level', () => {
    expect(colourOf(0)).toBe(0);
    expect(colourOf(9)).toBe(1);
    expect(colourOf(-1)).toBe(7);
    expect(meterLevel(-100)).toBe(0);
    expect(meterLevel(-10)).toBe(1);
    expect(meterLevel(-40)).toBeCloseTo(0.5, 5);
    expect(meterLevel(NaN)).toBe(0);
  });

  it('reads the devices of the status', () => {
    expect(deviceStates({ devices: [{ seat: 's1', live: true }, { seat: 's2', live: false }, { seat: 's1', live: false }] })).toEqual({ s1: 'listening', s2: 'connected' });
    expect(deviceStates({})).toEqual({});
  });

  it('turns the picked languages into the scribe\'s', () => {
    expect(langChoice(['it', 'en'])).toEqual(['it', 'en']);
    expect(langChoice([])).toBe('auto');
    expect(langChoice(['xx'])).toBe('auto');
  });
});

describe('the scribe: starting and stopping a session', () => {
  const base = { scribe: 'https://scribe.example/', sequencer: 'https://lil.example', pid: 'p-crows', token: () => 'MASTER', lang: ['it', 'en'] as string[], log: true, number: 2 };
  const created = {
    session: 'Xq3', expires: 'E', stt: 'local', lang: ['it', 'en'], log: true, number: 2, whip: 'https://scribe.example/s/Xq3/whip', token: 'c.x',
    control: 'm.x', listen: LISTEN, events: 'wss://scribe.example/s/Xq3/events', qr: {}, qrText: '{}', deepLink: 'ttt://join?c=e30',
    links: [{ seat: 'master', label: 'GM', index: 0, ticket: 't0', url: 'https://scribe.example/l/Xq3#t=t0' }], sessionStart: { transcript: { whip: 'w', listen: LISTEN } },
  };

  it('makes an app token, then the session, and never gives the scribe the master\'s token', async () => {
    const { f, calls } = fakeFetch([
      ['POST', /\/tabula\/parties\/p-crows\/apps$/, 201, { id: 'a7', token: 'lilapp.p-crows.a7.secret', app: 'scribe' }],
      ['POST', /scribe\.example\/sessions$/, 201, created],
    ]);
    const s = await startScribe({ ...base, fetch: f });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(['POST https://lil.example/tabula/parties/p-crows/apps', 'POST https://scribe.example/sessions']);
    expect(calls[0].headers.authorization).toBe('Bearer MASTER');
    expect(calls[0].body.scope).toEqual(['transcript:write', 'context:read']);
    expect(calls[1].headers.authorization).toBeUndefined();
    expect(calls[1].body.party).toEqual({ sequencer: 'https://lil.example', id: 'p-crows', token: 'lilapp.p-crows.a7.secret' });
    expect(calls[1].body).toEqual(jasmine.objectContaining({ lang: ['it', 'en'], log: true, number: 2 }));
    expect(JSON.stringify(s)).not.toContain('lilapp.');
    expect(s).toEqual(jasmine.objectContaining({ session: 'Xq3', control: 'm.x', appId: 'a7', listen: LISTEN, scribe: 'https://scribe.example', pid: 'p-crows' }));
  });

  it('says the scribe is busy (503), and revokes the app token it made', async () => {
    const { f, calls } = fakeFetch([
      ['POST', /\/apps$/, 201, { id: 'a7', token: 'lilapp.p.a7.s' }],
      ['POST', /\/sessions$/, 503, { detail: 'the scribe is busy with other tables' }],
      ['DELETE', /\/apps\/a7$/, 200, { revoked: 'a7' }],
    ]);
    await expectAsync(startScribe({ ...base, fetch: f })).toBeRejectedWith(jasmine.objectContaining({ code: 'busy' }));
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST', 'DELETE']);
  });

  it('says the scribe is down when it cannot be reached', async () => {
    const { f, calls } = fakeFetch([['POST', /\/apps$/, 201, { id: 'a7', token: 'lilapp.p.a7.s' }], ['DELETE', /\/apps\/a7$/, 200, {}]]);
    await expectAsync(startScribe({ ...base, fetch: f })).toBeRejectedWith(jasmine.objectContaining({ code: 'down' }));
    expect(calls[2].method).toBe('DELETE');
  });

  it('says the sign-in expired, or there is no party, before the scribe is asked', async () => {
    let r = fakeFetch([['POST', /\/apps$/, 401, { code: 'auth', why: 'token expired' }]]);
    await expectAsync(startScribe({ ...base, fetch: r.f })).toBeRejectedWith(jasmine.objectContaining({ code: 'expired' }));
    expect(r.calls.length).toBe(1);
    r = fakeFetch([['POST', /\/apps$/, 404, { code: 'party', why: 'no such party' }]]);
    await expectAsync(startScribe({ ...base, fetch: r.f })).toBeRejectedWith(jasmine.objectContaining({ code: 'noParty' }));
    await expectAsync(startScribe({ ...base, pid: '', fetch: r.f })).toBeRejectedWith(jasmine.objectContaining({ code: 'noParty' }));
    r = fakeFetch([]);
    await expectAsync(startScribe({ ...base, fetch: r.f })).toBeRejectedWith(jasmine.objectContaining({ code: 'lilDown' }));
  });

  it('maps the servers\' answers to words', () => {
    expect(scribeError(undefined).code).toBe('down');
    expect(scribeError(502, { detail: "the party's server says: x" }).code).toBe('lilDown');
    expect(scribeError(403, { detail: "the party's server says: token expired" }).code).toBe('expired');
    expect(scribeError(404).code).toBe('ended');
    expect(scribeError(400, { detail: 'bad' })).toEqual(jasmine.objectContaining({ code: 'refused', detail: 'bad' }));
    expect(lilError(403).code).toBe('notMaster');
    expect(lilError(500).code).toBe('lilDown');
    expect(new ScribeError('busy') instanceof Error).toBeTrue();
  });

  it('stops: ends the session with the control token, then revokes the app token', async () => {
    const s: ScribeSession = { ...created, appId: 'a7', scribe: 'https://scribe.example', pid: 'p-crows' } as any;
    const { f, calls } = fakeFetch([
      ['DELETE', /\/sessions\/Xq3$/, 200, { ended: 'Xq3', segments: 12, logged: 11 }],
      ['DELETE', /\/apps\/a7$/, 200, { revoked: 'a7' }],
    ]);
    expect(await stopScribe(s, 'https://lil.example', () => 'MASTER', f)).toEqual(jasmine.objectContaining({ logged: 11 }));
    expect(calls[0].headers.authorization).toBe('Bearer m.x');
    expect(calls[1]).toEqual(jasmine.objectContaining({ method: 'DELETE', url: 'https://lil.example/tabula/parties/p-crows/apps/a7' }));
    expect(calls[1].headers.authorization).toBe('Bearer MASTER');
    // Already over (404): still fine, still revoked.
    const r = fakeFetch([['DELETE', /\/sessions\//, 404, { detail: 'no such session' }], ['DELETE', /\/apps\//, 200, {}]]);
    expect(await stopScribe(s, 'https://lil.example', () => 'MASTER', r.f)).toEqual({});
    expect(r.calls.length).toBe(2);
  });
});

describe('the scribe: the Discord bot\'s table token', () => {
  it('asks Tabula for a 30-day app token for the Tabula party and gives the token back', async () => {
    const { f, calls } = fakeFetch([['POST', /\/tabula\/parties\/p-5dst\/apps$/, 201, { id: 'd1', token: 'lilapp.p-5dst.d1.s', expires: '2027-01-30T10:00:00Z' }]]);
    const t = await discordSetupToken({ sequencer: 'https://lil.example/', pid: 'p-5dst', token: async () => 'oidc', fetch: f });
    expect(t).toEqual({ id: 'd1', token: 'lilapp.p-5dst.d1.s', expires: '2027-01-30T10:00:00Z' });
    expect(calls[0].url).toBe('https://lil.example/tabula/parties/p-5dst/apps');
    expect(calls[0].headers.authorization).toBe('Bearer oidc');
    expect(calls[0].body).toEqual({ app: 'discord', scope: ['transcript:write', 'context:read'], ttl: 30 * 86400, label: 'Discord bot' });
  });

  it('caps the length at Tabula\'s 30 days and says why Tabula refused', async () => {
    let r = fakeFetch([['POST', /\/apps$/, 201, { id: 'd2', token: 'x', expires: 'y' }]]);
    await discordSetupToken({ sequencer: 'https://lil.example', pid: 'p', token: async () => 't', days: 90, fetch: r.f });
    expect(r.calls[0].body.ttl).toBe(30 * 86400);
    r = fakeFetch([['POST', /\/apps$/, 403, { code: 'role', why: 'only the master' }]]);
    await expectAsync(discordSetupToken({ sequencer: 'https://lil.example', pid: 'p', token: async () => 't', fetch: r.f })).toBeRejectedWith(jasmine.any(ScribeError));
    await expectAsync(discordSetupToken({ sequencer: 'https://lil.example', pid: '', token: async () => 't', fetch: r.f })).toBeRejectedWith(jasmine.objectContaining({ code: 'noParty' }));
  });
});
