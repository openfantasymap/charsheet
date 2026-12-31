import { attackRule, attacksOf, damageDice, damageTerms, defenceOf, rollAttack, rollDamage } from './attacks';

const fakeBook = (ruleset: string, at: Record<string, any> = {}, slots: Record<string, number> = {}) => ({
  table: { ruleset },
  at: (_: any, p: string) => at[p],
  slot: (id: string) => (id in slots ? { id } : undefined),
  number: (_: any, s: any) => slots[s.id],
}) as any;

describe('NPC attacks', () => {
  it('reads a 5e sheet’s derived attacks (the unarmed strike only when there is nothing else) and its AC', () => {
    const book = fakeBook('dnd5e', {
      'system.aotm.attacks': [
        { name: 'Scimitar', hit: 4, damage: '1d6+2', damageText: '1d6 + 2 slashing' },
        { name: 'Unarmed Strike', unarmed: true, hit: 2, damage: '', damageText: '1 bludgeoning' },
      ],
      'system.attributes.ac.value': 15,
    });
    expect(attacksOf(book, {})).toEqual([{ id: 'atk:0', name: 'Scimitar', hit: 4, damage: '1d6+2', type: 'slashing' }]);
    expect(defenceOf(book, {})).toBe(15);
    expect(attacksOf(fakeBook('bitd'), {})).toEqual([]);
    expect(attackRule('pf2e')).toBe('pf2e');
  });

  it('reads PF2e strikes and an AC slot', () => {
    const sheet = { items: [{ type: 'melee', name: 'Jaws', system: { bonus: { value: 9 }, damageRolls: { a: { damage: '1d8+4', damageType: 'piercing' } } } }, { type: 'spell', name: 'x' }] };
    expect(attacksOf(fakeBook('pf2e'), sheet)).toEqual([{ id: 'atk:0', name: 'Jaws', hit: 9, damage: '1d8+4', type: 'piercing' }]);
    expect(defenceOf(fakeBook('pf2e', {}, { 'values.ac': 18 }), {})).toBe(18);
  });

  it('5e: advantage keeps the higher die; a natural 20 hits and doubles the dice; a natural 1 misses', () => {
    const a = { id: 'atk:0', name: 'Scimitar', hit: 4, damage: '1d6+2', type: 'slashing' };
    expect(rollAttack(a, 'dnd5e', 'adv', 15, [8, 13])).toEqual({ faces: [8, 13], kept: 13, total: 17, crit: false, fumble: false, hit: true, vs: 15 });
    expect(rollAttack(a, 'dnd5e', 'dis', 15, [8, 13]).hit).toBeFalse();
    expect(rollAttack(a, 'dnd5e', 'normal', 30, [20]).hit).toBeTrue();
    expect(rollAttack(a, 'dnd5e', 'normal', 2, [1]).hit).toBeFalse();
    expect(rollAttack(a, 'dnd5e', 'normal', undefined, [20]).hit).toBeUndefined();
    expect(rollDamage('1d6+2', 'dnd5e', true, [3, 5])).toEqual({ dice: '2d6+2', results: [3, 5], total: 10 });
    expect(damageDice('1d6+2', 'dnd5e', true)).toEqual([{ qty: 2, sides: 6 }]);
  });

  it('PF2e: 10 over is a critical, a natural 20 one step up, a natural 1 one step down; a critical doubles the total', () => {
    const a = { id: 'atk:0', name: 'Jaws', hit: 9, damage: '1d8+4', type: 'piercing' };
    expect(rollAttack(a, 'pf2e', 'normal', 15, [16]).crit).toBeTrue();
    expect(rollAttack(a, 'pf2e', 'normal', 25, [20]).hit).toBeTrue();
    expect(rollAttack(a, 'pf2e', 'normal', 10, [1]).hit).toBeFalse();
    expect(rollDamage('1d8+4', 'pf2e', true, [6])).toEqual({ dice: '1d8+4 ×2', results: [6], total: 20 });
  });

  it('reads damage formulas with several terms', () => {
    expect(damageTerms('2d8 + 1d6 − 1')).toEqual([{ n: 2, sides: 8, sign: 1 }, { n: 1, sides: 6, sign: 1 }, { n: 1, sides: 0, sign: -1 }]);
    expect(rollDamage('2d4-1', 'dnd5e', false, [1, 1]).total).toBe(1);
  });
});
