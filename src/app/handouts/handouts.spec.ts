import {
  deliveries, documentsFor, fileRef, titleOfFile, makerAnswer, makerOpen, makerUrl, mediaOf, parseFileRef, publicHandout, readMakerMessage, sealedContent, textToSend, viewOf,
} from './handouts';
import { filesApiFor } from '../config.service';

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

describe('the handout maker’s contract (v1, handout-maker docs/CONTRACT.md)', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  it('reads ready and cancel', () => {
    expect(readMakerMessage({ type: 'handout-maker:ready', v: 1, features: ['open', 'image', 'audio', 3] })).toEqual({ type: 'ready', features: ['open', 'image', 'audio'] });
    expect(readMakerMessage({ type: 'handout-maker:cancel', v: 1 })).toEqual({ type: 'cancel' });
  });

  it('takes a finished picture (a missing kind is a picture) or recording, with its settings', () => {
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, png, title: ' Wanted ', text: 'Dead or alive', width: 1000, height: 1400, template: 'wanted', config: '1z.eJyrVg' }))
      .toEqual({ type: 'result', ok: true, result: { kind: 'image', dataUrl: png, mime: 'image/png', title: 'Wanted', text: 'Dead or alive', config: '1z.eJyrVg' } });
    const opus = 'data:audio/ogg;codecs=opus;base64,T2dnUw==';
    expect(readMakerMessage({ type: 'handout-maker:result', v: 1, kind: 'audio', audio: opus, mime: 'audio/ogg;codecs=opus', title: 'Radio', text: 'Radio\nMayday', duration: 4.2, effect: 'radio', config: '1j.x' }))
      .toEqual({ type: 'result', ok: true, result: { kind: 'audio', dataUrl: opus, mime: 'audio/ogg', title: 'Radio', text: 'Radio\nMayday', config: '1j.x' } });
    const wav = 'data:audio/wav;base64,UklGRg==';
    expect((readMakerMessage({ type: 'handout-maker:result', v: 1, kind: 'audio', audio: wav, mime: 'audio/wav', title: 'R', config: 'bad config <' }) as any).result.config).toBe('');
  });

  it('refuses anything else, and ignores what is not for it', () => {
    const res = (x: any) => readMakerMessage({ type: 'handout-maker:result', v: 1, title: 'x', ...x });
    expect(readMakerMessage({ type: 'other', v: 1 })).toBeNull();
    expect(readMakerMessage('x')).toBeNull();
    expect(readMakerMessage({ type: 'handout-maker:result', v: 2, png, title: 'x' })).toBeNull();
    expect(readMakerMessage({ type: 'handout-maker:open', v: 1 })).toBeNull();
    expect(res({ png: 'data:image/svg+xml;base64,PHN2Zz4=' })).toEqual({ type: 'result', ok: false, why: 'file' });
    expect(res({ png: 'https://evil.test/a.png' })).toEqual({ type: 'result', ok: false, why: 'file' });
    expect(res({ png: 'data:image/png;base64,<script>' })).toEqual({ type: 'result', ok: false, why: 'file' });
    expect(res({ kind: 'audio', audio: 'data:text/html;base64,AAAA' })).toEqual({ type: 'result', ok: false, why: 'file' });
    expect(res({ png, title: '' })).toEqual({ type: 'result', ok: false, why: 'title' });
    expect(res({ kind: 'video', png })).toEqual({ type: 'result', ok: false, why: 'kind' });
  });

  it('answers a result, and opens with the language and a handout to edit', () => {
    expect(makerAnswer()).toEqual({ type: 'handout-maker:received', v: 1 });
    expect(makerAnswer('Too many pictures uploaded')).toEqual({ type: 'handout-maker:error', v: 1, message: 'Too many pictures uploaded' });
    expect(makerOpen('it')).toEqual({ type: 'handout-maker:open', v: 1, lang: 'it' });
    expect(makerOpen('en', '1z.abc')).toEqual({ type: 'handout-maker:open', v: 1, lang: 'en', config: '1z.abc' });
  });

  it('opens the maker’s page for a table: embed, AOTM’s origin, the language', () => {
    expect(makerUrl('https://handouts.ofthemultiverse.org/', 'https://agents.ofthemultiverse.org', 'it')).toBe('https://handouts.ofthemultiverse.org/index.html?embed=1&origin=https%3A%2F%2Fagents.ofthemultiverse.org&lang=it');
    expect(makerUrl('https://handouts.ofthemultiverse.org', 'https://a.test', 'en')).toBe('https://handouts.ofthemultiverse.org/index.html?embed=1&origin=https%3A%2F%2Fa.test&lang=en');
    expect(makerUrl('http://127.0.0.1:58945/embed.html', 'http://127.0.0.1:58940', 'en')).toBe('http://127.0.0.1:58945/embed.html?embed=1&origin=http%3A%2F%2F127.0.0.1%3A58940&lang=en');
    expect(makerUrl('', 'https://a.test', 'en')).toBe('');
    expect(makerUrl('javascript:alert(1)', 'https://a.test', 'en')).toBe('');
  });
});

describe('where handout files are uploaded', () => {
  const PROD = 'https://aotm-api.fantasymaps.org/api/';
  it('goes straight to the API (Netlify cuts bodies at ~10 MB), or through the proxy when asked', () => {
    expect(filesApiFor(undefined, undefined, PROD)).toBe(PROD);
    expect(filesApiFor(undefined, '/api/', PROD)).toBe(PROD);
    expect(filesApiFor(undefined, 'http://127.0.0.1:58741/api/', PROD)).toBe('http://127.0.0.1:58741/api/');
    expect(filesApiFor('https://api.test/api', '/api/', PROD)).toBe('https://api.test/api/');
    expect(filesApiFor('proxy', undefined, PROD)).toBe('');
    expect(filesApiFor('', undefined, PROD)).toBe('');
    expect(filesApiFor('javascript:x', undefined, PROD)).toBe('');
  });
});

