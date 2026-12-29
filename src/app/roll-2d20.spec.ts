import {
  boxResult, clampComplication, clampDice, clampDifficulty, critThreshold, essentialPick, judgeFaces, liveOutcome, pickFor, plan2d20,
  preselect, reroll, resolveGroups, roll2d20, words,
} from './roll-2d20';
import { rollSlot } from './live/slots';

/** Dice that land as listed (then 20s). */
const seeded = (...faces: number[]) => { let i = 0; return () => (i < faces.length ? faces[i++] : 20); };

const STA = {
  groups: [
    { id: 'attribute', label: { en: 'Attribute', it: 'Attributo' }, at: 'system.attributes.{key}.value', items: [{ key: 'control', label: 'Control' }, { key: 'daring', label: 'Daring' }] },
    { id: 'discipline', label: { en: 'Discipline' }, at: 'system.disciplines.{key}.value', items: [{ key: 'command', label: 'Command' }, { key: 'conn', label: 'Conn' }] },
  ],
  critOn: 'focus-skill' as const,
};
const staSheet: Record<string, any> = {
  'system.attributes.control.value': 9, 'system.attributes.daring.value': '10',
  'system.disciplines.command.value': 3, 'system.disciplines.conn.value': 4,
};

describe('roll-2d20 (the pick roll)', () => {
  it('the target is the sum of the two ratings picked', () => {
    const groups = resolveGroups(STA, (p) => staSheet[p], 'en');
    expect(groups.map((g) => g.label)).toEqual(['Attribute', 'Discipline']);
    expect(groups[1].skill).toBe(true);
    expect(groups[0].items.map((r) => r.value)).toEqual([9, 10]);
    expect(plan2d20(groups[0].items[0].value, groups[1].items[1].value).target).toBe(13);
    expect(plan2d20(10, 3).target).toBe(13);
    // labels in Italian where the template has them, English otherwise
    expect(resolveGroups(STA, () => 0, 'it').map((g) => g.label)).toEqual(['Attributo', 'Discipline']);
    expect(words({ en: 'Threat', it: 'Minaccia' }, 'it')).toBe('Minaccia');
    expect(words('AP', 'it')).toBe('AP');
  });

  it('crits on a 1 only, without a Focus or with critOn 1', () => {
    const skill = { value: 4 };
    expect(critThreshold('1', skill, true)).toBe(1);
    expect(critThreshold('focus-skill', skill, false)).toBe(1);
    const p = plan2d20(9, 4, { critAt: critThreshold('focus-skill', skill, false) });
    const r = judgeFaces(p, [1, 3]);
    expect(r.successes).toBe(3); // 1 counts two, 3 counts one
    expect(r.criticals).toBe(1);
    expect(r.dieOutcomes.map((d) => d.read)).toEqual(['critical', 'success']);
  });

  it('crits at or under the skill when a Focus applies, or always with critOn skill', () => {
    const skill = { value: 4 };
    expect(critThreshold('focus-skill', skill, true)).toBe(4);
    expect(critThreshold('skill', skill, false)).toBe(4);
    // a separate critical rating (a Conan-style Focus) wins over the skill's
    expect(critThreshold('skill', { value: 4, crit: 2 }, false)).toBe(2);
    // a skill of 0 still crits on a 1
    expect(critThreshold('skill', { value: 0 }, true)).toBe(1);
    const p = plan2d20(9, 4, { critAt: 4 });
    const r = judgeFaces(p, [4, 5, 14]);
    expect(r.successes).toBe(3); // 4 → two, 5 → one, 14 → none
    expect(r.criticals).toBe(1);
  });

  it('complications from 20, or a wider range (19–20, 16–20)', () => {
    expect(judgeFaces(plan2d20(9, 4), [19, 20]).complications).toBe(1);
    expect(judgeFaces(plan2d20(9, 4, { complicationAt: 19 }), [19, 20]).complications).toBe(2);
    expect(judgeFaces(plan2d20(9, 4, { complicationAt: 18 }), [18, 17, 20]).complications).toBe(2);
    // the range offered stops at 16–20; nonsense means 20
    expect(clampComplication(12)).toBe(16);
    expect(clampComplication(0)).toBe(20);
    expect(clampComplication(25)).toBe(20);
    // a complication on a die that is also a success (target 20) counts both
    const r = judgeFaces(plan2d20(15, 5), [20, 2]);
    expect(r.successes).toBe(2);
    expect(r.complications).toBe(1);
    expect(r.dieOutcomes[0]).toEqual({ face: 20, read: 'success', successes: 1, complication: true });
  });

  it('2d20 by default, up to 5d20 with bought dice; never fewer than 2', () => {
    expect(plan2d20(1, 1).dice).toBe(2);
    expect(clampDice(3)).toBe(3);
    expect(clampDice(9)).toBe(5);
    expect(clampDice(1)).toBe(2);
    expect(clampDice(NaN)).toBe(2);
    expect(clampDice(5, 4)).toBe(4); // a template capping lower
    expect(clampDice(5, 12)).toBe(5); // never above 5
    expect(roll2d20(plan2d20(9, 4, { dice: 7 }), seeded(1, 2, 3, 4, 5, 6, 7)).faces).toEqual([1, 2, 3, 4, 5]);
  });

  it('difficulty 0: a success whatever the dice, every success is surplus', () => {
    const r = judgeFaces(plan2d20(9, 4, { difficulty: 0 }), [15, 18]);
    expect(r.successes).toBe(0);
    expect(r.passed).toBe(true);
    expect(r.surplus).toBe(0);
    const r2 = judgeFaces(plan2d20(9, 4, { difficulty: 0 }), [1, 8]);
    expect(r2.surplus).toBe(3);
    expect(clampDifficulty(-2)).toBe(0);
    expect(clampDifficulty(8)).toBe(5);
    expect(plan2d20(1, 1).difficulty).toBe(1);
  });

  it('surplus is the successes beyond the difficulty; short of it is a failure with none', () => {
    const p = plan2d20(9, 3, { critAt: 3, difficulty: 2, dice: 4 });
    const r = roll2d20(p, seeded(2, 11, 17, 20));
    expect(r.successes).toBe(3);
    expect(r.passed).toBe(true);
    expect(r.surplus).toBe(1);
    expect(r.complications).toBe(1);
    const f = roll2d20(plan2d20(9, 3, { difficulty: 3 }), seeded(5, 13));
    expect(f.successes).toBe(1);
    expect(f.passed).toBe(false);
    expect(f.surplus).toBe(0);
  });

  it('a reroll rolls the chosen dice again and keeps the rest', () => {
    const p = plan2d20(9, 3, { difficulty: 2 });
    const first = judgeFaces(p, [15, 4, 20]);
    expect(first.passed).toBe(false);
    const again = reroll(first, [0, 2, 2, 9], seeded(1, 6));
    expect(again.faces).toEqual([1, 4, 6]);
    expect(again.rerolled).toEqual([0, 2]);
    expect(again.successes).toBe(4);
    expect(again.complications).toBe(0);
    expect(again.passed).toBe(true);
    expect(again.surplus).toBe(2);
  });

  it('the live table reads the same numbers as its own 2d20<= roll', () => {
    const r = judgeFaces(plan2d20(9, 3, { critAt: 1, difficulty: 1 }), [1, 20]);
    const live = liveOutcome(r);
    const slot = rollSlot(12, '2d20<=', 1, seeded(1, 20));
    expect(live).toEqual(jasmine.objectContaining({ dice: slot.dice, results: slot.results, value: slot.value, total: slot.total, read: slot.read, target: slot.target, critical: slot.critical, complications: slot.complications, outcome: slot.outcome }));
    const box = boxResult(r, 'line');
    expect(box.value).toBe(2);
    expect(box.rolls.map((x: any) => x.notable)).toEqual(['critical', 'complication']);
  });

  it('preselects the clicked rating, its usual partner, else the last used', () => {
    const fallout = {
      groups: [
        { id: 'attribute', label: 'Attribute', at: 'system.attributes.{key}.value', items: [{ key: 'str' }, { key: 'agi' }] },
        { id: 'skill', label: 'Skill', at: 'system.skills.{key}.value', tag: 'system.skills.{key}.tag', pair: 'system.skills.{key}.attr', match: 'system.skills.{key}.target', items: [{ key: 'sneak' }] },
      ],
    };
    const sheet: Record<string, any> = { 'system.skills.sneak.attr': 'AGI', 'system.skills.sneak.tag': true, 'system.skills.sneak.value': 3 };
    const g = resolveGroups(fallout, (p) => sheet[p], 'en');
    expect(g[1].items[0].tag).toBe(true);
    expect(preselect(g, ['system.skills.sneak.target'])).toEqual({ skill: 'sneak', attribute: 'agi' });
    const s = resolveGroups(STA, (p) => staSheet[p], 'en');
    expect(preselect(s, ['system.disciplines.conn.value'], { attribute: 'daring' })).toEqual({ discipline: 'conn', attribute: 'daring' });
    expect(preselect(s, ['system.disciplines.conn.value'])).toEqual({ discipline: 'conn' });
  });

  it('an essential sheet rolling 2d20 picks any two of its number stats', () => {
    const sheet = { sheet: 'essential', system: { roll: '2d20<=', stats: { focus: { label: 'Focus', value: 'Medicine', n: 3 }, skill: { label: 'Skill', value: '3', n: 2 }, attribute: { label: 'Attribute', value: 9, n: 1 } } } };
    const pick = pickFor(undefined, sheet, 'First', 'Second')!;
    expect(pick.groups[0].items!.map((i) => i.key)).toEqual(['attribute', 'skill']);
    expect(pick.groups[1].skill).toBe(true);
    expect(pickFor(undefined, { ...sheet, system: { ...sheet.system, roll: '1d20+' } }, '', '')).toBeUndefined();
    expect(pickFor({ mode: '2d20', pick: STA }, {}, '', '')).toBe(STA);
    expect(pickFor({ mode: 'separate', pick: STA }, {}, '', '')).toBeUndefined();
    // no number stats yet: the groups ask for the numbers
    expect(resolveGroups(essentialPick({ system: { stats: {} } }, 'A', 'B'), () => 0).every((g) => g.manual)).toBe(true);
  });
});
