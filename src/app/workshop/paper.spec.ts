import { GmCentral, GmcError } from './gm-central';
import { addable, answersOf, minutesUntil, panelOf, paperBadge, paperRefusal, PaperQuestion, refusalDetail, whereOf } from './paper';
import { PAPER_EN, PAPER_IT } from './paper-strings';
import { formatMessage } from '../i18n/format';

const json = (status: number, body: any) => new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const q = (n: number, extra: Partial<PaperQuestion> = {}): PaperQuestion =>
  ({ n, section: ['Chapter 3: Spells of Soot', 'The Ember of Dunsy'], page: { label: '47', approx: false }, unit: 'paragraph', ordinal: 2, position: 'last', text: 'x', ...extra });

describe('paper books: logic', () => {
  it('names each verification state’s panel', () => {
    expect(panelOf('ready')).toBe('intro');
    expect(panelOf('pending')).toBe('questions');
    expect(panelOf('verified')).toBe('verified');
    expect(panelOf('cooldown')).toBe('cooldown');
    expect(panelOf('not_indexed')).toBe('waiting');
    expect(panelOf('revoked')).toBe('revoked');
    for (const s of ['unavailable', 'not_verifiable', 'verification_off', 'off'] as const) expect(panelOf(s)).toBe('blocked');
  });

  it('reads gm-central’s refusals and their details', () => {
    const e = new GmcError(429, { detail: { error: 'cooldown', retryAt: '2027-01-01T10:00:00Z', attemptsLeft: 0 } }, 'x');
    expect(paperRefusal(e)).toBe('cooldown');
    expect(refusalDetail(e).retryAt).toBe('2027-01-01T10:00:00Z');
    expect(paperRefusal(new GmcError(409, { detail: { error: 'something_else' } }, 'x'))).toBe('');
    expect(paperRefusal(new Error('offline'))).toBe('');
  });

  it('sends one trimmed answer per question, and says when one is missing', () => {
    const qs = [q(1), q(2), q(3)];
    expect(answersOf(qs, { 1: '  Lantern ', 2: 'wick', 3: 'ember' })).toEqual({
      answers: [{ n: 1, answer: 'Lantern' }, { n: 2, answer: 'wick' }, { n: 3, answer: 'ember' }], complete: true });
    expect(answersOf(qs, { 1: 'a', 3: ' ' }).complete).toBeFalse();
    expect(answersOf([q(1)], { 1: 'x'.repeat(200) }).answers[0].answer.length).toBe(80);
  });

  it('says where to look, and how long is left', () => {
    expect(whereOf(q(1))).toEqual({ page: '47', approx: false, section: 'Chapter 3: Spells of Soot › The Ember of Dunsy' });
    expect(whereOf(q(1, { page: null })).page).toBeNull();
    const now = Date.parse('2026-12-29T10:00:00Z');
    expect(minutesUntil('2026-12-29T10:19:01Z', now)).toBe(20);
    expect(minutesUntil('2026-12-29T09:00:00Z', now)).toBe(0);
    expect(minutesUntil(null, now)).toBeNull();
  });

  it('badges and the books that may be added', () => {
    expect(paperBadge('verified')).toEqual({ key: 'pp.badge.verified', icon: 'verified', tone: 'ok' });
    expect(paperBadge('declared')?.key).toBe('pp.badge.declared');
    expect(paperBadge(null)).toBeNull();
    expect(addable([{ workId: 'work:a' }, { workId: null }, { workId: 'work:b', paper: 'declared' as const }]).map((r) => r.workId)).toEqual(['work:a']);
  });

  it('calls gm-central’s paper routes', async () => {
    const seen: { method: string; url: string; body?: any }[] = [];
    const api = new GmCentral(() => 'https://gmc.test', () => ({}), async (url, init) => {
      seen.push({ method: init?.method || 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return json(200, {});
    });
    await api.declarePaper('work:the-ledger', true, 'it');
    await api.paperChallenge('work:the-ledger', 'en');
    await api.paperAnswer('work:the-ledger', 'c1', [{ n: 1, answer: 'wick' }]);
    await api.edPaperRevoke('work:the-ledger', 'abc123', 'shared answers');
    expect(seen.map((s) => `${s.method} ${s.url}`)).toEqual([
      'PUT https://gmc.test/me/paper/work%3Athe-ledger?lang=it',
      'POST https://gmc.test/me/paper/work%3Athe-ledger/challenge?lang=en',
      'POST https://gmc.test/me/paper/work%3Athe-ledger/challenge/c1',
      'POST https://gmc.test/editorial/works/work%3Athe-ledger/paper/revoke',
    ]);
    expect(seen[0].body).toEqual({ notify: true });
    expect(seen[2].body).toEqual({ answers: [{ n: 1, answer: 'wick' }] });
    expect(seen[3].body).toEqual({ holder: 'abc123', reason: 'shared answers' });
  });

  it('has every string in English and Italian, with the same placeholders', () => {
    expect(Object.keys(PAPER_EN).filter((k) => !(k in PAPER_IT))).toEqual([]);
    expect(Object.keys(PAPER_IT).filter((k) => !(k in PAPER_EN))).toEqual([]);
    const holes = (s: string) => (s.match(/\{[a-z]+\}/gi) || []).sort().join(',');
    for (const k of Object.keys(PAPER_EN)) expect(holes(PAPER_IT[k])).withContext(k).toBe(holes(PAPER_EN[k]));
    expect(formatMessage(PAPER_EN['pp.ed.counts'], { declared: 2, verified: 1, revoked: 0 })).toBe('2 declared · 1 verified · 0 withdrawn');
    // no word that would read like an advert class or a banner
    expect(Object.keys(PAPER_EN).some((k) => /(^|[.-])ad([.-]|$)|banner|sponsor/.test(k))).toBeFalse();
  });
});
