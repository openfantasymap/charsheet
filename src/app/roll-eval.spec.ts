import { describe as describeRoll, diceNotation, evaluate } from './roll-eval';

const roll = (...faces: number[]) => ({ value: faces.reduce((a, b) => a + b, 0), rolls: faces.map((value) => ({ value })) });

describe('roll-eval', () => {
  it('2d20 roll-under counts successes and notable faces', () => {
    const rule = { mode: 'separate' as const, criteria: 'lower' as const, notable: ['critical', 'failure'], critical: { value: 1 }, failure: { value: 20 } };
    const r = roll(1, 15);
    const res = evaluate(rule, r, 12);
    expect(res.success).toBe(1);
    expect(res.insuccess).toBe(1);
    expect(res.critical).toBe(1);
    expect(res.failure).toBe(0);
    expect(describeRoll(rule, { ...r, results: res })).toContain('1 success');
  });

  it('Forged in the Dark: highest die, partials, crits, zero dice', () => {
    const rule = { mode: 'highest' as const };
    expect(evaluate(rule, roll(2, 5), 2).outcome).toBe('partial');
    expect(evaluate(rule, roll(6, 3), 2).outcome).toBe('success');
    expect(evaluate(rule, roll(6, 6), 2).outcome).toBe('critical');
    expect(evaluate(rule, roll(3), 1).outcome).toBe('failure');
    // zero dice: roll two, keep the lowest, no crits
    expect(evaluate(rule, roll(6, 6), 0).outcome).toBe('success');
    expect(evaluate(rule, roll(6, 2), 0).outcome).toBe('failure');
    expect(diceNotation(rule, 0, 'd6')).toBe('2d6');
    expect(diceNotation(rule, 3, 'd6')).toBe('3d6');
  });

  it('dice pools count successes and Vampire critical pairs', () => {
    const vtm = { mode: 'pool' as const, threshold: 6, criticalFace: 10 };
    const res = evaluate(vtm, roll(10, 10, 7, 2), 4);
    expect(res.successes).toBe(5); // 3 dice >= 6, plus 2 for the pair of 10s
    expect(res.critical).toBeTrue();
    expect(evaluate({ mode: 'pool' as const }, roll(1, 2, 5), 3).outcome).toBe('failure');
  });

  it('Vampire 5e: Hunger dice, messy criticals, bestial failures', () => {
    const v5 = { mode: 'v5' as const };
    const withHunger = (h: number, ...f: number[]) => ({ ...roll(...f), hunger: h });
    expect(evaluate(v5, withHunger(0, 10, 10, 7, 2), 4)).toEqual(jasmine.objectContaining({ successes: 5, outcome: 'critical' }));
    expect(evaluate(v5, withHunger(1, 10, 10, 7, 2), 4).outcome).toBe('messy-critical');
    expect(evaluate(v5, withHunger(2, 3, 1, 10, 10), 4).outcome).toBe('critical'); // the 10s are not Hunger dice
    expect(evaluate(v5, withHunger(2, 1, 4, 3), 3).outcome).toBe('bestial-failure');
    expect(evaluate(v5, withHunger(0, 1, 4, 3), 3).outcome).toBe('failure');
    expect(evaluate(v5, { ...withHunger(1, 1, 7, 3), difficulty: 2 }, 3)).toEqual(jasmine.objectContaining({ outcome: 'bestial-failure', margin: -1 }));
    expect(evaluate(v5, withHunger(9, 6), 1).hunger).toBe(1); // never more Hunger dice than dice
  });

  it('d100 roll-under with success levels', () => {
    const coc = { mode: 'percentile' as const };
    expect(evaluate(coc, roll(1), 50).outcome).toBe('critical');
    expect(evaluate(coc, roll(9), 50).outcome).toBe('extreme');
    expect(evaluate(coc, roll(24), 50).outcome).toBe('hard');
    expect(evaluate(coc, roll(50), 50).outcome).toBe('success');
    expect(evaluate(coc, roll(51), 50).outcome).toBe('failure');
    expect(evaluate(coc, roll(97), 40).outcome).toBe('fumble');
    expect(evaluate(coc, roll(97), 60).outcome).toBe('failure');
    expect(evaluate({ mode: 'percentile' as const, levels: false }, roll(5), 50).outcome).toBe('success');
  });

  it('defaults to a plain total', () => {
    expect(evaluate({}, roll(3, 4), 0).total).toBe(7);
  });
});
