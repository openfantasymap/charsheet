// State icons: the one table of states and their glyphs, its lookups, and the sprite that holds them.
import { existsSync, readFileSync } from 'node:fs';
import { outcomeKey, STATE_ICONS, stateGlyph, stateGlyphs, stateKey, stateWord } from './state-icons';
import { describe as describeEntry } from '../live/messages';

describe('state icons', () => {
  it('finds a state by id, path, English or Italian word, accents and numbers aside', () => {
    expect(stateKey('poisoned')).toBe('poisoned');
    expect(stateKey('conditions.prone')).toBe('prone');
    expect(stateKey('system.conditions.unconscious')).toBe('unconscious');
    expect(stateKey('Avvelenato')).toBe('poisoned');
    expect(stateKey('Privo di sensi')).toBe('unconscious');
    expect(stateKey('knocked_out')).toBe('unconscious');
    expect(stateKey('Frightened 2')).toBe('frightened');
    expect(stateKey('Exhaustion (3)')).toBe('exhausted');
    expect(stateKey('Critical success')).toBe('critical-success');
    expect(stateKey('')).toBeNull();
    expect(stateKey(undefined)).toBeNull();
    expect(stateKey('Cold')).toBeNull(); // a Blades trauma, not "frozen"
    expect(stateKey('Strength')).toBeNull();
  });

  it('knows the outcomes apart from the conditions', () => {
    expect(outcomeKey('critical')).toBe('critical-success');
    expect(outcomeKey('fumble')).toBe('critical-failure');
    expect(outcomeKey('success')).toBe('success');
    expect(outcomeKey('failure')).toBe('failure');
    expect(outcomeKey('critical-failure')).toBe('critical-failure');
    expect(outcomeKey('prone')).toBeNull();
    expect(outcomeKey('rolled')).toBeNull();
  });

  it('has both words of every state, and no word means two states', () => {
    const seen = new Map<string, string>();
    const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[_\-.]+/g, ' ').trim();
    for (const [k, v] of Object.entries(STATE_ICONS)) {
      expect(v.en).withContext(k).toBeTruthy();
      expect(v.it).withContext(k).toBeTruthy();
      expect(stateWord(k, 'it')).toBe(v.it);
      for (const w of [k, v.en, v.it, ...(v.also || [])]) {
        const n = norm(w);
        if (seen.has(n) && seen.get(n) !== k) fail(`"${w}" means both ${seen.get(n)} and ${k}`);
        seen.set(n, k);
      }
    }
  });

  it('covers the common states the brief named', () => {
    for (const w of ['poisoned', 'stunned', 'frightened', 'prone', 'blinded', 'unconscious', 'bleeding', 'exhausted', 'stress', 'harm', 'shaken', 'critical success', 'critical failure', 'advantage', 'disadvantage']) {
      expect(stateGlyph(w)).withContext(w).toBeTruthy();
    }
  });

  it('has every glyph in the sprite, and the sprite its credits', () => {
    const f = 'src/assets/icons/states/states.svg';
    expect(existsSync(f)).toBeTrue();
    const svg = readFileSync(f, 'utf8');
    for (const g of stateGlyphs()) expect(svg).withContext(g).toContain(`<symbol id="${g}"`);
    expect(svg).toContain('fill="currentColor"');
    const lic = readFileSync('src/assets/icons/states/LICENSE.md', 'utf8');
    expect(lic).toContain('SIL Open Font License 1.1');
    expect(lic).toContain('game-icons.net');
    expect(lic).toContain('CC BY 3.0'.replace('CC BY 3.0', 'Creative Commons Attribution 3.0'));
  });

  it('marks the live table\'s lines: a roll\'s outcome, the one condition changed', () => {
    const names = { seat: () => 'Pia', character: () => 'Vale', slot: (id: string) => (id === 'conditions.frightened' ? 'Frightened' : id), master: 'The master' };
    const roll = describeEntry({ id: 'e1', seq: 1, type: 'roll.result', from: { seat: 's1' }, body: { check: { slot: 'skills.stealth' }, roll: { dice: '1d20', results: [20], value: 20, read: 'sum' }, total: 25, dc: 10, outcome: 'critical' } }, names)!;
    expect(roll.mark).toBe('critical-success');
    const cond = describeEntry({ id: 'e2', seq: 2, type: 'event.raise', from: { role: 'master' }, body: { effects: [{ op: 'condition.add', condition: 'frightened' }] } }, names)!;
    expect(cond.mark).toBe('frightened');
    const two = describeEntry({ id: 'e3', seq: 3, type: 'event.raise', from: { role: 'master' }, body: { effects: [{ op: 'condition.add', condition: 'frightened' }, { op: 'adjust', field: 'tracks.hp', delta: -2 }] } }, names)!;
    expect(two.mark).toBeUndefined();
  });
});
