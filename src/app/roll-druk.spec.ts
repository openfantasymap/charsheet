import { dieOf, judgeDruk, keptOf, packTarget, planDruk, stepDie } from './roll-druk';
import { DRUK_DICE, rollSlot } from './live/slots';

describe('Drukmahora dice (roll-druk.ts)', () => {
  it('reads a die size from the sheet', () => {
    expect(dieOf(8)).toBe(8);
    expect(dieOf('2d10')).toBe(10);
    expect(dieOf('d4')).toBe(4);
    expect(dieOf('7')).toBe(6);       // the nearest size (ties to the smaller)
    expect(dieOf('')).toBe(6);
    expect(dieOf(20)).toBe(12);
  });

  it('steps the die up and down within d4-d12', () => {
    expect(stepDie(6, 1)).toBe(8);
    expect(stepDie(12, 1)).toBe(12);
    expect(stepDie(4, -1)).toBe(4);
    expect(stepDie(8, -2)).toBe(4);
  });

  it('plans Vantaggio, Svantaggio and their cancelling', () => {
    expect(planDruk({ die: 6 })).toEqual({ die: 6, dice: 2, keep: null, steps: 0 });
    expect(planDruk({ die: 6, advantages: 1 })).toEqual({ die: 6, dice: 3, keep: 'high', steps: 0 });
    expect(planDruk({ die: 6, disadvantages: 1 })).toEqual({ die: 6, dice: 3, keep: 'low', steps: 0 });
    expect(planDruk({ die: 6, advantages: 1, disadvantages: 1 })).toEqual({ die: 6, dice: 2, keep: null, steps: 0 });
    // two Vantaggi are an Incremento; two Svantaggi a Decremento
    expect(planDruk({ die: 6, advantages: 2 })).toEqual({ die: 8, dice: 2, keep: null, steps: 1 });
    expect(planDruk({ die: 6, disadvantages: 2 })).toEqual({ die: 4, dice: 2, keep: null, steps: -1 });
    expect(planDruk({ die: 6, advantages: 3 })).toEqual({ die: 8, dice: 3, keep: 'high', steps: 1 });
    expect(planDruk({ die: 6, steps: 1, disadvantages: 1 })).toEqual({ die: 8, dice: 3, keep: 'low', steps: 1 });
  });

  it('keeps the best or worst two of three', () => {
    expect(keptOf([5, 6, 3], 'high')).toEqual([0, 1]);
    expect(keptOf([5, 6, 3], 'low')).toEqual([0, 2]);
    expect(keptOf([4, 2], null)).toEqual([0, 1]);
  });

  it('judges against a difficulty (the book\'s examples)', () => {
    // Svantaggio on Agilità 3d6: 5, 6, 3 keeps 5 and 3 = 8 against 8+
    const a = judgeDruk([5, 6, 3], 6, 'low', 8);
    expect(a.total).toBe(8);
    expect(a.outcome).toBe('success');
    // Vantaggio: 5, 4, 2 keeps 9 against 8+
    expect(judgeDruk([5, 4, 2], 6, 'high', 8).total).toBe(9);
    expect(judgeDruk([3, 2], 6, null, 7).outcome).toBe('failure');
  });

  it('knows the critical success and the Voce della Disfatta', () => {
    expect(judgeDruk([8, 8], 8, null, 15).outcome).toBe('critical');      // both at maximum, even under the target
    expect(judgeDruk([10, 3], 10, null, 8).outcome).toBe('critical');    // 13 against 8: beaten by 5
    expect(judgeDruk([9, 3], 10, null, 8).outcome).toBe('success');      // by 4
    expect(judgeDruk([1, 1], 10, null, 2).outcome).toBe('disaster');
    expect(judgeDruk([1, 1, 6], 6, 'high', 5).outcome).toBe('success');  // the 1s are not both kept
    expect(judgeDruk([1, 6, 1], 6, 'low', 5).disaster).toBeTrue();
    const r = judgeDruk([4, 5], 6, null);
    expect(r.outcome).toBe('rolled');
    expect(r.target).toBeUndefined();
  });

  it('lowers a pack test\'s target by the helpers, at most 4', () => {
    expect(packTarget(14, 3)).toBe(11);
    expect(packTarget(14, 9)).toBe(10);
  });

  it('rolls a slot the master asks for: two dice of the value\'s size', () => {
    const faces = [3, 8];
    let k = 0;
    const out = rollSlot(8, DRUK_DICE, 9, () => faces[k++]);
    expect(out.dice).toBe('2d8');
    expect(out.total).toBe(11);
    expect(out.outcome).toBe('success');
  });
});
