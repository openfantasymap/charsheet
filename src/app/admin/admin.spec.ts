import { aotmState, attention, bytes, codeGroups, codeOf, detailOf, dtrpgState, filterWorks, gmcState, maskLogin, reasonOk, roleUsers, rolesByUser, section, stale, within, worst, WorkRow } from './admin';
import { ADMIN_EN, ADMIN_IT } from './admin-strings';
import { formatMessage } from '../i18n/format';

const W = (o: Partial<WorkRow>): WorkRow => ({
  workId: 'work:x', title: 'X', kind: 'core', ruleset: null, listings: 1, stores: ['drivethrurpg'], index: null,
  paper: { declared: 0, verified: 0, total: 0 }, adventures: 0, ...o,
});

describe('the administration panel', () => {
  it('opens the section the address names, the status otherwise', () => {
    expect(section('people')).toBe('people');
    expect(section('catalogue')).toBe('catalogue');
    expect(section('')).toBe('status');
    expect(section('anything')).toBe('status');
  });

  it('sums the cards: the worst state, and how many need someone', () => {
    expect(worst(['ok', 'ok'])).toBe('ok');
    expect(worst(['ok', 'loading', 'warn'])).toBe('warn');
    expect(worst(['warn', 'down', 'ok'])).toBe('down');
    expect(worst(['off', 'ok'])).toBe('ok');
    expect(worst(['off', 'off'])).toBe('off');
    expect(attention(['ok', 'warn', 'down', 'off', 'loading'])).toBe(2);
  });

  it('reads AOTM’s and gm-central’s own state', () => {
    expect(aotmState(null).state).toBe('loading');
    expect(aotmState({ db: { ok: true }, migrations: { pending: [] } })).toEqual({ state: 'ok', why: 'adm.aotm.ok' });
    expect(aotmState({ db: { ok: true }, migrations: { pending: ['core.0054'] } }).state).toBe('warn');
    expect(aotmState({ db: { ok: false } }).why).toBe('adm.aotm.noDb');
    expect(aotmState({ db: { ok: true }, migrations: { pending: [] }, authDisabled: true }).why).toBe('adm.aotm.authOff');
    expect(aotmState(null, { status: 503 }).why).toBe('adm.aotm.unconfirmed');  // gm-central can't confirm the admin
    expect(aotmState(null, { status: 0 }).state).toBe('down');
    expect(gmcState({ store: { version: 9 } }).state).toBe('ok');
    expect(gmcState({ store: { error: 'NoKey' } }).state).toBe('down');
    expect(gmcState(null, { status: 403 }).state).toBe('warn');
    expect(dtrpgState({ enabled: false })).toBe('off');
    expect(dtrpgState({ enabled: true, coolingUntil: '2026-12-29T10:00:00Z' })).toBe('warn');
    expect(dtrpgState({ enabled: true })).toBe('ok');
  });

  it('keeps sign-in names short on screen', () => {
    expect(maskLogin('someone.long@example.org')).toBe('so•••@example.org');
    expect(maskLogin('a@example.org')).toBe('a•••@example.org');
    expect(maskLogin('tester')).toBe('te•••');
    expect(maskLogin('bo')).toBe('bo');
    expect(maskLogin(null)).toBe('');
  });

  it('prints agent codes in groups and sizes for people', () => {
    expect(codeGroups('0123abcd-0123-4567-89ab-0123456789ab')).toBe('0123 abcd 0123 4567 89ab 0123 4567 89ab');
    expect(codeGroups('legacy-id')).toBe('legacy-id');
    expect(bytes(512)).toBe('512 B');
    expect(bytes(4200)).toBe('4.2 kB');
    expect(bytes(3_100_000, 'it-IT')).toBe('3,1 MB');
    expect(bytes(null)).toBe('');
  });

  it('lists each user’s roles from the roles view', () => {
    const view = { roles: {
      admin: { bootstrap: [{ user: 'a@x' }], granted: [{ user: 'b@x' }] },
      editor: { bootstrap: [{ user: 'a@x' }], granted: [] },
      curator: { bootstrap: [{ user: 'a@x', implied: true }], granted: [{ user: 'c@x' }] },
    } };
    expect(rolesByUser(view)).toEqual({ 'a@x': ['admin', 'editor', 'curator'], 'b@x': ['admin'], 'c@x': ['curator'] });
    expect(roleUsers(view)).toEqual(['a@x', 'b@x', 'c@x']);
    expect(rolesByUser(null)).toEqual({});
  });

  it('filters the books by words, kind, ruleset and index', () => {
    const works = [
      W({ workId: 'work:sta', title: 'Star Trek Adventures', publisher: 'Modiphius', ruleset: { id: 'sta', role: 'core' }, index: { state: 'active' } }),
      W({ workId: 'work:ars', title: 'Ars Magica Fifth Édition', kind: 'core', ruleset: { id: 'ars-magica-5', role: 'core' } }),
      W({ workId: 'work:lone', title: 'A lone adventure', kind: 'adventure' }),
    ];
    const ids = (f: any) => filterWorks(works, f).map((w) => w.workId);
    expect(ids({ q: 'modiphius' })).toEqual(['work:sta']);
    expect(ids({ q: 'edition ars' })).toEqual(['work:ars']);  // accents and order don't matter
    expect(ids({ kind: 'adventure' })).toEqual(['work:lone']);
    expect(ids({ ruleset: 'none' })).toEqual(['work:lone']);
    expect(ids({ ruleset: 'sta' })).toEqual(['work:sta']);
    expect(ids({ indexed: 'yes' })).toEqual(['work:sta']);
    expect(ids({ indexed: 'no' })).toEqual(['work:ars', 'work:lone']);
    expect(ids({})).toEqual(['work:sta', 'work:ars', 'work:lone']);
  });

  it('flags a check older than a week, and wants a reason for every change', () => {
    const now = Date.parse('2026-12-29T12:00:00Z');
    expect(stale('2026-12-28T12:00:00Z', 7, now)).toBeFalse();
    expect(stale('2026-12-01T12:00:00Z', 7, now)).toBeTrue();
    expect(stale(null, 7, now)).toBeTrue();
    expect(reasonOk('  ')).toBeFalse();
    expect(reasonOk('left the team')).toBeTrue();
    expect(reasonOk('x'.repeat(501))).toBeFalse();
  });

  it('reads both APIs’ errors', () => {
    const gmc = { status: 409, body: { detail: { error: 'locked', detail: 'GMC_ADMINS grants this role' } } };
    expect(codeOf(gmc)).toBe('locked');
    expect(detailOf(gmc)).toBe('GMC_ADMINS grants this role');
    expect(detailOf({ status: 403, error: { detail: 'Admins only' } })).toBe('Admins only');
    expect(codeOf({ status: 0 })).toBe('');
  });

  it('gives up on a card that waits too long', async () => {
    const slow = new Promise((r) => setTimeout(() => r('late'), 200));
    await expectAsync(within(slow, 10)).toBeRejectedWith({ status: 0, timeout: true });
    await expectAsync(within(Promise.resolve('ok'), 50)).toBeResolvedTo('ok');
  });

  it('has every word in English and Italian, with the same placeholders, and they format', () => {
    expect(Object.keys(ADMIN_IT).sort()).toEqual(Object.keys(ADMIN_EN).sort());
    const ph = (s: string) => (s.match(/\{(\w+)(?=[,}])/g) || []).sort().join(',');  // the arguments, not a plural's words
    for (const k of Object.keys(ADMIN_EN)) expect(ph(ADMIN_IT[k])).withContext(k).toBe(ph(ADMIN_EN[k]));
    const p = { n: 2, ms: 3, latest: 'x', agents: 1, characters: 2, parties: 3, v: 9, size: '1 kB', account: 'a', scopes: 'repo', ok: 1,
      detail: 'd', max: 600, when: 'today', env: 'GMC_ADMINS', by: 'A', role: 'R', name: 'N', who: 'W', shown: 1, list: 'l', agency: 'G',
      split: 1, join: 2, total: 3, title: 'T', stores: 's', verified: 1, e: '2e' };
    for (const [lang, dict] of Object.entries({ en: ADMIN_EN, it: ADMIN_IT })) {
      for (const [k, m] of Object.entries(dict)) {
        const out = formatMessage(m, p, lang);
        expect(/[{}]/.test(out) ? `${k}: ${out}` : 'ok').toBe('ok');
        expect(/\b(ad|ads|banner|sponsor)\b/i.test(k)).toBeFalse();
      }
    }
  });
});
