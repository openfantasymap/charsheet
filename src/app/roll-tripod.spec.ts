import { applyNudges, averageSuccesses, condense, countSuccesses, damageDice, diceOf, judgeTripod, marginLevel, nudgeDie, nudgeRoom, poolSize, successesOf } from './roll-tripod';
import { TRIPOD_DICE, rollSlot } from './live/slots';
import { ROLL_MODES, diceFor, nudgesPathOf } from './essential';

describe('TRIPOD dice (roll-tripod.ts, Gran Meccanismo)', () => {
  it('reads dice counts from the sheet', () => {
    expect(diceOf(3)).toBe(3);
    expect(diceOf('4d')).toBe(4);
    expect(diceOf('5')).toBe(5);
    expect(diceOf('')).toBe(0);
    expect(diceOf('lots')).toBe(0);
    expect(diceOf(-2)).toBe(0);
    expect(diceOf('3d6')).toBe(0);    // not a TRIPOD rating
    expect(diceOf('2.5')).toBe(0);
  });

  it('counts 4-5 as one success and 6 as two', () => {
    expect([1, 2, 3, 4, 5, 6].map(successesOf)).toEqual([0, 0, 0, 1, 1, 2]);
    expect(countSuccesses([6, 4, 3, 3, 2, 1, 1])).toBe(3);
    expect(countSuccesses([5, 4, 4, 1])).toBe(3);
    expect(countSuccesses([])).toBe(0);
  });

  it('builds the pool from its parts', () => {
    expect(poolSize({ attribute: 3, trait: 3, scene: 1 })).toBe(7);
    expect(poolSize({ attribute: 2, trait: '4d' as any, equipment: 2, goal: 1, helper: 2, exploit: 1, bonus: 1 })).toBe(13);
    expect(poolSize({})).toBe(0);
  });

  it('keeps a big pool small: three dice set aside are two successes', () => {
    expect(condense(13, 7)).toEqual({ rolled: 7, auto: 4 });
    expect(condense(6, 10)).toEqual({ rolled: 6, auto: 0 });
    expect(condense(12, 10)).toEqual({ rolled: 9, auto: 2 });
  });

  it('nudges a die one step: a failure to a success, a success to a double', () => {
    expect(nudgeDie([2, 5, 6], 0)).toEqual([4, 5, 6]);
    expect(nudgeDie([2, 5, 6], 1)).toEqual([2, 6, 6]);
    expect(nudgeDie([2, 5, 6], 2)).toEqual([2, 5, 6]);
    expect(nudgeRoom([1, 4, 6])).toBe(3);
    // every Nudge spent is one success more, until no die can move
    const r = applyNudges([1, 4, 6], 5);
    expect(r.used).toBe(3);
    expect(r.faces).toEqual([6, 6, 6]);
    expect(countSuccesses(applyNudges([1, 2, 3], 2).faces) - countSuccesses([1, 2, 3])).toBe(2);
  });

  it('judges a Challenge and its Margin of Victory', () => {
    // the book's shape: seven dice with a 6 and a 4 (three successes) against four dice with three
    expect(judgeTripod({ faces: [6, 4, 3, 3, 2, 1, 1] }, { faces: [5, 4, 4, 1] })).toEqual(
      { successes: 3, opposition: 3, margin: 0, winner: 'tie', level: 'knifeEdge', damage: 0 });
    const w = judgeTripod({ faces: [6, 6, 5, 4, 3, 3, 1] }, { faces: [1], auto: 4 });
    expect(w.winner).toBe('player');
    expect(w.margin).toBe(2);
    expect(w.level).toBe('solid');
    expect(w.damage).toBe(2);
    expect(judgeTripod({ faces: [1, 2] }, 5)).toEqual({ successes: 0, opposition: 5, margin: 5, winner: 'opposition', level: 'complete', damage: 4 });
    expect(judgeTripod({ faces: [6] })).toEqual({ successes: 2 });
    expect(judgeTripod({ faces: [4], auto: 2 }, 0).successes).toBe(3);   // Scale
    expect(['knifeEdge', 'slight', 'solid', 'major', 'emphatic', 'complete'].map((_, i) => marginLevel(i)))
      .toEqual(['knifeEdge', 'slight', 'solid', 'major', 'emphatic', 'complete']);
    expect(damageDice(7)).toBe(4);
  });

  it('knows a No-roll Challenge\'s average', () => {
    expect(averageSuccesses(3)).toBe(2);
    expect(averageSuccesses(6)).toBe(4);
    expect(averageSuccesses(7)).toBe(4.7);
  });

  it('rolls on a live-table slot: the number is the pool, a DC the Difficulty\'s dice', () => {
    let k = 0;
    const faces = [6, 4, 1, 2, 5, 3];
    const die = () => faces[k++ % faces.length];
    const r = rollSlot(3, TRIPOD_DICE, null, die);
    expect(r.dice).toBe('3d6');
    expect(r.results).toEqual([6, 4, 1]);
    expect(r.value).toBe(3);
    expect(r.read).toBe('successes');
    k = 0;
    const v = rollSlot(3, TRIPOD_DICE, 3, die);   // the pool 6 4 1 (3) against a Difficulty of 3 dice 2 5 3 (1)
    expect(v.value).toBe(3);
    expect(v.outcome).toBe('success');
    expect(v.total).toBe(3);
  });

  it('is one of the essential sheet\'s roll modes', () => {
    expect(ROLL_MODES.some((m) => m.id === 'tripod')).toBeTrue();
    expect(diceFor(4, 'tripod')).toBe('tripod');
    expect(nudgesPathOf({ system: { tracks: { n1: { label: 'Spinta', value: 2 } } } })).toBe('system.tracks.n1.value');
    expect(nudgesPathOf({ system: { tracks: { nudges: { label: 'Nudges', value: 3 } } } })).toBe('system.tracks.nudges.value');
    expect(nudgesPathOf({ system: { tracks: { hp: { label: 'HP', value: 3 } } } })).toBeUndefined();
  });
});
