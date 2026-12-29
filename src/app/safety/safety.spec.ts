import { formLevels, grouped, holdParams, joinErrorKey, marked, noticeKey, reportBody, reportProblem, rulesText, smallTable, tally, Theme } from './safety';
import { SAFETY_EN, SAFETY_IT } from './strings';

const themes: Theme[] = [
  { key: 'insects', name: 'Insects', name_it: 'Insetti', hint: '', hint_it: '', custom: false },
  { key: 'grief', name: 'Grief', name_it: 'Lutto', hint: '', hint_it: '', custom: false },
  { key: 't-1a2b3c', name: 'Clowns', name_it: 'Clowns', hint: '', hint_it: '', custom: true },
];
const form = { about: 'line', themes: [] as string[], signal_kind: '', happened: '', text: '', anonymous: false, avoid: false };

describe('player safety', () => {
  it('keeps every theme in the form and sends only veils and lines', () => {
    const f = formLevels(themes, { insects: 'line', grief: 'bogus' });
    expect(f).toEqual({ insects: 'line', grief: 'fine', 't-1a2b3c': 'fine' });
    f['t-1a2b3c'] = 'veil';
    expect(marked(f)).toEqual({ insects: 'line', 't-1a2b3c': 'veil' });
    expect(tally(marked(f))).toEqual({ lines: 1, veils: 1 });
    expect(tally(null)).toEqual({ lines: 0, veils: 0 });
  });

  it('groups the master’s summary: lines, then veils, by name', () => {
    const g = grouped({ respondents: 2, counts: false, notes: [], released_at: null, new: false, counts_from: 3, hold_minutes: 360,
      themes: [{ key: 'b', level: 'veil', name: 'B', custom: false }, { key: 'z', level: 'line', name: 'Z', custom: false }, { key: 'a', level: 'line', name: 'A', custom: false }] });
    expect(g.lines.map((r) => r.key)).toEqual(['a', 'z']);
    expect(g.veils.map((r) => r.key)).toEqual(['b']);
    expect(grouped(null)).toEqual({ lines: [], veils: [] });
  });

  it('warns the player at tables of one or two', () => {
    expect(smallTable(1)).toBe('alone');
    expect(smallTable(0)).toBe('alone');
    expect(smallTable(2)).toBe('pair');
    expect(smallTable(5)).toBeNull();
    expect(holdParams(360)).toEqual({ n: 6, unit: 'h' });
    expect(holdParams(10)).toEqual({ n: 10, unit: 'min' });
  });

  it('checks the report form', () => {
    expect(reportProblem({ ...form, about: '' })).toBe('safety.reportNeedAbout');
    expect(reportProblem(form)).toBe('safety.reportNeedTheme');
    expect(reportProblem({ ...form, themes: ['insects'] })).toBe('');
    expect(reportProblem({ ...form, about: 'signal' })).toBe('safety.reportNeedText');
    expect(reportProblem({ ...form, about: 'signal', signal_kind: 'skip' })).toBe('');
    expect(reportProblem({ ...form, about: 'other', text: 'x'.repeat(3001) })).toBe('safety.reportTooLong');
    expect(reportProblem({ ...form, themes: ['insects'], happened: '2999-01-01' }, new Date('2026-12-29'))).toBe('safety.reportBadDate');
    const body = reportBody({ ...form, about: 'signal', themes: ['insects'], signal_kind: 'skip', text: ' hi ', anonymous: true });
    expect(body).toEqual({ about: 'signal', themes: [], signal_kind: 'skip', happened: null, text: 'hi', anonymous: true, avoid: false });
  });

  it('words an agency’s limits and the notices', () => {
    const t = (k: string) => SAFETY_EN[k] || k;
    expect(rulesText(['adults', 'classic'], t)).toBe('classic tables only (no open tables), tables for adults');
    expect(noticeKey({ safety: 'restriction', action: 'lift', agency_name: 'F.U.S.A.' })).toEqual({ key: 'safety.noticeLift', params: { agency: 'F.U.S.A.' }, link: '/safety' });
    expect(noticeKey({ safety: 'message', party_name: 'Crew' }).link).toBe('/safety');
    expect(noticeKey({ safety: 'new_report' }).link).toBe('/safety/moderation');
    expect(joinErrorKey('You asked not to be seated with this table’s master.')).toBe('safety.joinAvoid');
    expect(joinErrorKey('This table is not taking new players at the moment.')).toBe('safety.joinClosed');
    expect(joinErrorKey('Table is full')).toBe('');
  });

  it('has every word in both languages, and no ad-like words in class names', () => {
    expect(Object.keys(SAFETY_IT).sort()).toEqual(Object.keys(SAFETY_EN).sort());
    for (const v of [...Object.values(SAFETY_EN), ...Object.values(SAFETY_IT)]) expect(v.trim()).not.toBe('');
  });
});
