import { boxResultV5, canReroll, hungerDice, judgeV5, poolParts, rerollV5, rouse, suggestedReroll } from './roll-v5';
import { ROLLV5_EN, ROLLV5_IT } from './rollable/roll-v5-strings';

describe('Vampire 5e dice', () => {
  it('counts successes and pairs of 10s', () => {
    const r = judgeV5([10, 10, 7, 2], 0);
    expect(r.successes).toBe(5);
    expect(r.criticalPairs).toBe(1);
    expect(r.outcome).toBe('critical');
    expect(judgeV5([10, 10, 10, 10], 0).successes).toBe(8);
    expect(judgeV5([10, 10, 10], 0).successes).toBe(5);
  });

  it('a critical with a Hunger 10 is messy; a failure with a Hunger 1 is bestial', () => {
    expect(judgeV5([10, 4, 10, 3], 1).outcome).toBe('messy-critical');
    expect(judgeV5([3, 1, 10, 10], 2).outcome).toBe('critical');
    expect(judgeV5([1, 4, 3], 2).outcome).toBe('bestial-failure');
    expect(judgeV5([4, 1, 3], 1).outcome).toBe('failure');
    expect(judgeV5([1, 7], 1).outcome).toBe('success');
  });

  it('judges against a difficulty, with the margin', () => {
    const r = judgeV5([1, 7, 3], 1, 2);
    expect(r).toEqual(jasmine.objectContaining({ passed: false, margin: -1, outcome: 'bestial-failure', difficulty: 2 }));
    expect(judgeV5([7, 8, 9], 0, 2).margin).toBe(1);
    expect(judgeV5([10, 10, 1], 1, 5).outcome).toBe('failure');
    expect(judgeV5([7], 0, 0).difficulty).toBeUndefined();
  });

  it('never more Hunger dice than dice', () => {
    expect(hungerDice(3, 5)).toBe(3);
    expect(hungerDice(6, 2)).toBe(2);
    expect(judgeV5([6], 9).dice[0].hunger).toBeTrue();
  });

  it('Willpower re-rolls up to three regular dice, once', () => {
    const r = judgeV5([2, 3, 4, 5, 1], 2);
    expect(suggestedReroll(r)).toEqual([2, 3, 4]);
    expect(canReroll(r, [0])).toBeFalse(); // a Hunger die
    expect(canReroll(r, [2, 3, 4, 4])).toBeFalse();
    let k = 0; const fresh = [10, 10, 6];
    const again = rerollV5(r, [2, 3, 4], () => fresh[k++]);
    expect(again.dice.map((d) => d.face)).toEqual([2, 3, 10, 10, 6]);
    expect(again.successes).toBe(5);
    expect(again.rerolled).toEqual([2, 3, 4]);
    expect(canReroll(again, [2])).toBeFalse();
  });

  it('a Rouse check raises Hunger under 6', () => {
    expect(rouse(6, 2)).toEqual(jasmine.objectContaining({ ok: true, hunger: 2 }));
    expect(rouse(5, 2)).toEqual(jasmine.objectContaining({ ok: false, hunger: 3 }));
    expect(rouse(1, 5)).toEqual(jasmine.objectContaining({ hunger: 5, atMax: true }));
  });

  it('reads the attribute and skill of a pool', () => {
    expect(poolParts('attributes.charisma + skills.animal ken')).toEqual({ attribute: 'charisma', skill: 'animal ken' });
    expect(poolParts('attributes.wits')).toEqual({ attribute: 'wits' });
  });

  it('a result the table log reads', () => {
    const b = boxResultV5(judgeV5([10, 10, 3], 1, 3), 'line');
    expect(b.results).toEqual(jasmine.objectContaining({ outcome: 'messy-critical', successes: 4, margin: 1, hunger: 1 }));
    expect(b.rolls[0]).toEqual(jasmine.objectContaining({ value: 10, hunger: true }));
  });

  it('the dialog speaks English and Italian, key for key', () => {
    expect(Object.keys(ROLLV5_IT).sort()).toEqual(Object.keys(ROLLV5_EN).sort());
  });
});
