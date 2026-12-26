import { adventureHonours, awardBody, canAdd, citable, countFor, HonourDef, ICON_KEYS, Limits, logEntry, noticeText, Pick, problems } from './honours';
import { HONOURS_EN, HONOURS_IT } from './strings';

const LIMITS: Limits = { per_player: 3, per_day: 30, left_today: 30, days: 7, name: 80, note: 280, title: 200 };
const doc = {
  format: 'ofm-adventure/1', adventure: { id: 'crooked-milestone' },
  nodes: [
    { id: 'honour-low-road', kind: 'honour', visibility: 'players', name: { en: 'Walked the Low Road', it: 'Ha percorso la Strada Bassa' },
      text: { en: 'Went down the Low Road.' }, data: { criteria: { en: 'Travelled it.', it: 'L’ha percorsa.' }, icon: 'boot' } },
    { id: 'honour-secret', kind: 'honour', visibility: 'gm', name: { en: 'Knew all along' }, data: { icon: 'dragon' } },
    { id: 'oduya', kind: 'npc', name: { en: 'Oduya' } },
  ],
};
const t = (k: string, p: any = {}) => (HONOURS_EN[k] || k).replace(/\{(\w+)\}/g, (_, x) => String(p[x] ?? ''));

describe('table honours', () => {
  it('reads the honours an adventure suggests, in the master’s language', () => {
    const hs = adventureHonours(doc, 'it');
    expect(hs.map((h) => h.node)).toEqual(['honour-low-road', 'honour-secret']);
    const low = hs.find((h) => h.node === 'honour-low-road')!;
    expect(low.name).toBe('Ha percorso la Strada Bassa');
    expect(low.criteria).toBe('L’ha percorsa.');
    expect(low.icon).toBe('boot');
    expect(hs.find((h) => h.node === 'honour-secret')!.icon).toBe('laurel');   // an icon outside the set
    expect(adventureHonours(null)).toEqual([]);
  });

  it('counts what was given and what is picked, up to the limit, and never the same twice', () => {
    const h: HonourDef = { source: 'free', name: 'Brave', icon: 'star' };
    const picks: Pick[] = [{ character: 'c1', honour: h, note: '' }];
    const given = [{ character: 'c1', revoked: false }, { character: 'c1', revoked: true }, { character: 'c2', revoked: false }];
    expect(countFor('c1', picks, given)).toBe(2);
    expect(canAdd('c1', { ...h, name: ' brave ' }, picks, given, LIMITS)).toBeFalse();
    expect(canAdd('c1', { source: 'free', name: 'Kind', icon: 'heart' }, picks, given, LIMITS)).toBeTrue();
    picks.push({ character: 'c1', honour: { source: 'free', name: 'Kind', icon: 'heart' }, note: '' });
    expect(canAdd('c1', { source: 'free', name: 'Wise', icon: 'eye' }, picks, given, LIMITS)).toBeFalse();
  });

  it('flags the master’s own seat, an unseated character and the day’s limit', () => {
    const seats = [{ character: 'c1', name: 'Ana', player_name: 'A', eligible: true }, { character: 'me', name: 'NPC', player_name: 'M', eligible: false }];
    const h: HonourDef = { source: 'free', name: 'x', icon: 'star' };
    const keys = problems([{ character: 'me', honour: h, note: '' }, { character: 'zz', honour: h, note: '' }], seats, [], { ...LIMITS, left_today: 1 }).map((p) => p.key);
    expect(keys).toContain('honours.notYou');
    expect(keys).toContain('honours.noSeats');
    expect(keys).toContain('honours.limits');
    expect(problems([{ character: 'c1', honour: h, note: '' }], seats, [], LIMITS)).toEqual([]);
  });

  it('sends the API trimmed text and a known icon', () => {
    const b = awardBody({ character: 'c1', honour: { source: 'free', name: '  Brave   heart ' + 'x'.repeat(100), icon: 'dragon' }, note: ' for\nthe night ' }, LIMITS);
    expect(b.honour.name.length).toBe(80);
    expect(b.honour.name.startsWith('Brave heart')).toBeTrue();
    expect(b.honour.icon).toBe('laurel');
    expect(b.honour.node).toBeUndefined();
    expect(b.note).toBe('for the night');
    const a = awardBody({ character: 'c1', honour: adventureHonours(doc).find((h) => h.node === 'honour-low-road')!, note: '' }, LIMITS);
    expect(a.honour.node).toBe('honour-low-road');
  });

  it('logs a public handout per honour, citing only what the players may see', () => {
    const hs = adventureHonours(doc);
    const low = hs.find((h) => h.node === 'honour-low-road')!, secret = hs.find((h) => h.node === 'honour-secret')!;
    const ctx = { gm: 'Marta', character: 'Ana Cutter', adventure: 'The Crooked Milestone', adventureId: 'crooked-milestone', iconUrl: 'https://api.test/api/honour-icons/boot.svg', t };
    const [type, body, opts] = logEntry(low, 'for keeping Oduya alive', ctx);
    expect(type).toBe('handout.send');
    expect(opts).toEqual({ to: ['table'], refs: ['adv:crooked-milestone/honour-low-road'] });
    expect(body.title).toBe('Table honour: Walked the Low Road');
    expect(body.public.text).toBe('Marta gave Ana Cutter “Walked the Low Road” at the end of The Crooked Milestone: for keeping Oduya alive');
    expect(body.public.media).toEqual(['https://api.test/api/honour-icons/boot.svg']);
    expect(logEntry(secret, '', ctx)[2].refs).toBeUndefined();            // GM-only: never cited
    expect(citable(low, null)).toBeFalse();
    const free = logEntry({ source: 'free', name: 'Kind', icon: 'heart' }, '', { ...ctx, iconUrl: 'javascript:x' });
    expect(free[2].refs).toBeUndefined();
    expect(free[1].public.media).toBeUndefined();
    expect(free[1].public.text).toBe('Marta gave Ana Cutter “Kind” at the end of The Crooked Milestone.');
  });

  it('words the notices', () => {
    expect(noticeText({ kind: 'award', name: 'X', gm: 'Marta', table: 'The Thursday crew' }, 'en', t)).toBe('Marta gave you “X” at The Thursday crew.');
    expect(noticeText({ kind: 'revoke', revoked_by: 'agency', agency_short: 'AOTM', name: 'X' }, 'en', t)).toBe('AOTM revoked your table honour “X”.');
    expect(noticeText({ kind: 'revoke', revoked_by: 'gm', gm: 'Marta', name: 'X' }, 'en', t)).toBe('Marta revoked your table honour “X”.');
  });

  it('has every word in English and Italian, and twelve icons', () => {
    expect(Object.keys(HONOURS_IT).sort()).toEqual(Object.keys(HONOURS_EN).sort());
    for (const [k, v] of Object.entries(HONOURS_IT)) expect(v.length).withContext(k).toBeGreaterThan(0);
    expect(ICON_KEYS.length).toBe(12);
  });
});
