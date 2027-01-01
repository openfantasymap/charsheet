import {
  deliveries, documentsFor, fileRef, titleOfFile, makerUrl, mediaOf, parseFileRef, publicHandout, readMakerMessage, sealedContent, textToSend, viewOf,
} from './handouts';

const REF = fileRef('party-1', 'abcdefghijklmnopqrstuvwx');
const pub = (id: string, media: any, refs: string[] = [], to = ['table']) => ({ id, type: 'handout.send', to, refs, at: { real: `2027-01-01T20:0${id.length}:00Z` }, body: { title: `T ${id}`, public: { text: 'words', media } } });
const sealed = (id: string, seats: string[]) => ({ id, type: 'handout.send', to: ['master', ...seats.map((s) => `seat:${s}`)], at: { real: '2027-01-01T21:00:00Z' }, body: { title: `S ${id}`, sealed: { ct: 'x' } } });

describe('handout references', () => {
  it('names a table file, never an address', () => {
    expect(REF).toBe('aotm-file:party-1/abcdefghijklmnopqrstuvwx');
    expect(parseFileRef(REF)).toEqual({ party: 'party-1', file: 'abcdefghijklmnopqrstuvwx' });
    expect(parseFileRef('aotm-file:p/short')).toBeNull();
    expect(parseFileRef('https://x.test/a.png')).toBeNull();
  });

  it('reads media as a list (and the single string of older bodies), keeping only what a reader may show', () => {
    expect(mediaOf({ media: [REF, 'https://img.test/a.webp', 'javascript:alert(1)', 'data:image/png;base64,AAAA'] })).toEqual([REF, 'https://img.test/a.webp']);
    expect(mediaOf({ media: 'https://img.test/a.webp' })).toEqual(['https://img.test/a.webp']);
    expect(mediaOf({})).toEqual([]);
  });

  it('builds a public handout with its node ref on the envelope, a sealed one with the ref inside', () => {
    const h = publicHandout(' The letter ', 'Meet me', [REF, 'ftp://no'], 'adv:heist/handout-letter');
    expect(h).toEqual({ body: { title: 'The letter', public: { text: 'Meet me', media: [REF] } }, refs: ['adv:heist/handout-letter'] });
    expect(publicHandout('A', 'b', []).body.public.media).toBeUndefined();
    expect(sealedContent('Meet me', [REF], 'adv:heist/handout-letter')).toEqual({ text: 'Meet me', media: [REF], refs: ['adv:heist/handout-letter'] });
  });

  it('sends a recording’s transcript only when the master shows it', () => {
    expect(textToSend('audio', 'Mayday, mayday', false)).toBe('');
    expect(textToSend('audio', 'Mayday, mayday', true)).toBe('Mayday, mayday');
    expect(textToSend('image', 'A letter', false)).toBe('A letter');
  });

  it('opens what a reader sees: public from the body, sealed only once opened', () => {
    expect(viewOf(pub('a', [REF], ['adv:x/y']))).toEqual({ title: 'T a', text: 'words', media: [REF], refs: ['adv:x/y'] });
    expect(viewOf(sealed('s', ['s1']))).toBeNull();
    expect(viewOf(sealed('s', ['s1']), { text: 'secret', media: [REF], refs: ['adv:x/z'] })).toEqual({ title: 'S s', text: 'secret', media: [REF], refs: ['adv:x/z'] });
    expect(viewOf({ type: 'chat.message' })).toBeNull();
  });
});

describe('a title from a file name', () => {
  it('reads like a title', () => {
    expect(titleOfFile('sleeper-car-map.png')).toBe('Sleeper car map');
    expect(titleOfFile('radio_msg__2.wav')).toBe('Radio msg 2');
    expect(titleOfFile('.png')).toBe('');
  });
});

describe('who has what', () => {
  it('finds each delivery by node ref and by file, sealed ones by their opened content', () => {
    const log = [pub('a', [REF], ['adv:x/y']), sealed('bb', ['s1', 's2']), { id: 'c', type: 'chat.message', body: {} }];
    const d = deliveries(log, new Map([['bb', { text: '', media: [REF], refs: ['adv:x/z'] }]]));
    expect(d.get('adv:x/y')!.map((x) => [x.entry, x.all])).toEqual([['a', true]]);
    expect(d.get(REF)!.map((x) => [x.entry, x.all, x.sealed, x.seats])).toEqual([['a', true, false, []], ['bb', false, true, ['s1', 's2']]]);
    expect(d.get('adv:x/z')!.length).toBe(1);
    // sealed on another device of the master's: known by its title
    expect(deliveries(log, new Map()).get('unopened:S bb')!.map((x) => x.seats)).toEqual([['s1', 's2']]);
  });

  it('gives a player’s Documents: the public ones and their own sealed ones, newest first, new ones marked', () => {
    const log = [pub('a', [REF]), sealed('bb', ['s1']), sealed('ccc', ['s2']), pub('dddd', [], [], ['master', 'seat:s1'])];
    const docs = documentsFor(log, 's1', new Map([['bb', { text: 'for you' }]]), new Set(['a']));
    expect(docs.map((d) => [d.id, d.sealed, d.fresh])).toEqual([['dddd', false, true], ['bb', true, true], ['a', false, false]]);
    expect(docs[1].view!.text).toBe('for you');
    expect(documentsFor(log, 's2', new Map(), new Set()).map((d) => [d.id, d.view])).toEqual([['ccc', null], ['a', jasmine.anything()]]);
    expect(documentsFor(log, 's1', new Map(), new Set(), (e) => e.id === 'a').map((d) => d.id)).toEqual(['dddd', 'bb']);
  });
});

describe('the handout maker’s contract (v1)', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  it('takes a finished picture or recording', () => {
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, png, title: ' Wanted ', text: 'Dead or alive' })).toEqual({ ok: true, result: { kind: 'image', dataUrl: png, mime: 'image/png', title: 'Wanted', text: 'Dead or alive' } });
    const audio = 'data:audio/wav;base64,UklGRg==';
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, kind: 'audio', audio, mime: 'audio/wav', title: 'Radio' })).toEqual({ ok: true, result: { kind: 'audio', dataUrl: audio, mime: 'audio/wav', title: 'Radio', text: '' } });
  });

  it('refuses anything else, and ignores what is not for it', () => {
    expect(readMakerMessage({ type: 'other' })).toBeNull();
    expect(readMakerMessage('x')).toBeNull();
    expect(readMakerMessage({ type: 'handout-maker:result', v: 2, png, title: 'x' })).toEqual({ ok: false, why: 'version' });
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, png: 'data:image/svg+xml;base64,PHN2Zz4=', title: 'x' })).toEqual({ ok: false, why: 'file' });
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, png: 'https://evil.test/a.png', title: 'x' })).toEqual({ ok: false, why: 'file' });
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, png: 'data:image/png;base64,<script>', title: 'x' })).toEqual({ ok: false, why: 'file' });
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, kind: 'audio', audio: 'data:text/html;base64,AAAA', title: 'x' })).toEqual({ ok: false, why: 'file' });
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, png, title: '' })).toEqual({ ok: false, why: 'title' });
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, kind: 'video', png, title: 'x' })).toEqual({ ok: false, why: 'kind' });
  });

  it('opens the maker with the version, AOTM’s origin and the language', () => {
    expect(makerUrl('https://maker.test/app/', 'https://agents.test', 'it')).toBe('https://maker.test/app/?v=1&origin=https%3A%2F%2Fagents.test&lang=it');
    expect(makerUrl('', 'https://agents.test', 'en')).toBe('');
    expect(makerUrl('javascript:alert(1)', 'https://agents.test', 'en')).toBe('');
  });
});
