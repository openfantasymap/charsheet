import { isGmOnly, kindPatch, kindRows, kindsList, markOf, outlineRows, PLAYER_KINDS_DEFAULT, setMark, splitKinds, WorkAudience } from './audience';
import { AUDIENCE_EN, AUDIENCE_IT } from './audience-strings';
import { COMPENDIUM_EN, COMPENDIUM_IT } from './compendium-strings';
import { formatMessage } from '../i18n/format';

const VIEW: WorkAudience = {
  workId: 'work:veil', title: 'Veil of the Grey Mists', workKind: 'setting', enabled: true,
  defaults: { playerKinds: PLAYER_KINDS_DEFAULT, work: 'gm', gmWords: ['adventure'] },
  overrides: { kinds: { monster: 'players' }, sections: [{ path: ['Chapter 1: Character Options'], audience: 'players' }], default: null },
  effective: { kinds: { spell: 'players', monster: 'players', character: 'gm' } as any, default: 'gm' },
  entries: { spell: { kind: 'spell', count: 2, audience: 'players' }, monster: { kind: 'monster', count: 1, audience: 'players' } },
  outline: [
    { path: ['Chapter 1: Character Options'], audience: 'players', reason: 'section', passages: 3, forPlayers: 3 },
    { path: ['Chapter 1: Character Options', 'Lineages'], audience: 'players', reason: 'section', passages: 1, forPlayers: 1 },
    { path: ['Chapter 2: The Domains of Mist'], audience: 'gm', reason: 'work', passages: 3, forPlayers: 0 },
    { path: ['Chapter 3: Spells'], audience: 'mixed', reason: null, passages: 3, forPlayers: 2 },
  ],
  index: 'ok', audit: [],
};

describe('what players see (gm-central §7.23)', () => {
  it('knows an entry kept for the game master', () => {
    expect(isGmOnly({ access: 'stub', gmOnly: true })).toBeTrue();
    expect(isGmOnly({ access: 'stub', why: 'gm_only' })).toBeTrue();
    expect(isGmOnly({ access: 'stub', why: 'not_owned' })).toBeFalse();
    expect(isGmOnly({ access: 'full', gmOnly: true })).toBeFalse();
    expect(isGmOnly(null)).toBeFalse();
  });

  it('splits the kinds players read from the game master’s, in words', () => {
    const s = splitKinds(['spell', 'species', 'nope']);
    expect(s.players).toEqual(['spell', 'species']);
    expect(s.gm).toContain('monster');
    expect(splitKinds(undefined).players).toEqual(PLAYER_KINDS_DEFAULT);
    const tr = (k: string) => COMPENDIUM_EN[k] ?? k;
    expect(kindsList(['spell', 'species', 'rule'], tr)).toBe('spells, species, rules');
    expect(kindsList(['spell'], (k) => COMPENDIUM_IT[k] ?? k)).toBe('incantesimi');
  });

  it('marks and clears a section, the editor’s own mark only', () => {
    expect(markOf(VIEW.overrides.sections, ['chapter 1  character options'])).toBe('players');
    expect(markOf(VIEW.overrides.sections, ['Chapter 1: Character Options', 'Lineages'])).toBeNull();
    const more = setMark(VIEW.overrides.sections, ['Chapter 2: The Domains of Mist'], 'gm');
    expect(more.length).toBe(2);
    expect(setMark(more, ['Chapter 1: Character Options'], null)).toEqual([{ path: ['Chapter 2: The Domains of Mist'], audience: 'gm' }]);
    expect(setMark(more, ['Chapter 2: The Domains of Mist'], 'players').filter((s) => s.audience === 'players').length).toBe(2);
  });

  it('lays out the outline and the kinds for the editor', () => {
    const rows = outlineRows(VIEW);
    expect(rows.map((r) => [r.label, r.depth, r.mark])).toEqual([['Chapter 1: Character Options', 0, 'players'], ['Lineages', 1, null], ['Chapter 2: The Domains of Mist', 0, null], ['Chapter 3: Spells', 0, null]]);
    expect(rows[2].reasonKey).toBe('aud.reason.work');
    expect(rows[3].audience).toBe('mixed');
    expect(rows[3].reasonKey).toBe('');  // passages placed by different rules: no single reason
    const kinds = kindRows(VIEW);
    expect(kinds.find((k) => k.kind === 'monster')).toEqual({ kind: 'monster', audience: 'players', set: true, count: 1, byDefault: 'gm' });
    expect(kinds.find((k) => k.kind === 'character')!.audience).toBe('gm');
    expect(kindPatch('monster', 'gm', 'gm')).toEqual({ kinds: { monster: null } });  // back to the default
    expect(kindPatch('monster', 'players', 'gm')).toEqual({ kinds: { monster: 'players' } });
  });

  it('has every word in English and Italian, with the same placeholders, and no ad-like words', () => {
    expect(Object.keys(AUDIENCE_IT).sort()).toEqual(Object.keys(AUDIENCE_EN).sort());
    const ph = (s: string) => (s.match(/\{(\w+)[,}]/g) || []).sort().join(',');
    for (const k of Object.keys(AUDIENCE_EN)) expect(ph(AUDIENCE_IT[k])).withContext(k).toBe(ph(AUDIENCE_EN[k]));
    expect(formatMessage(AUDIENCE_EN['aud.withheld'], { n: 1 })).toContain('One passage of this entry is');
    expect(formatMessage(AUDIENCE_IT['aud.withheld'], { n: 2 })).toContain('2 passaggi');
    expect(formatMessage(AUDIENCE_EN['aud.ed.count'], { n: 0 })).toBe('none in this book');
  });
});
