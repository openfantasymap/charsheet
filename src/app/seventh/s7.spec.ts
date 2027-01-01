// 7th Sea 2e: Raises, Wounds, Villains, Brute Squads, Corruption, making a Hero (src/app/seventh/s7.ts).
// Pure logic (scripts/test-logic.sh). Examples are our own dice, not the book's.
import {
  bestRaises, blankHero, canReroll, corruptionAfter, creationChecks, falls, hitBrutes, judgeRisk, kindDefaults, nextCorruption, perks,
  poolOf, quickRaises, rerollRisk, rollRisk, RiskSetup, setsLine, skillPointsSpent, spiralBoxes, spiralEffects, suggestReroll, takeWounds,
  villainRank, villainy, withExplosions, woundCap,
} from './s7';
import rules from '../../assets/templates/7s2e/rules.json';
import blank from '../../assets/templates/7s2e/character/blank.json';
import { S7_EN, S7_IT } from './s7-strings';
import { formatMessage } from '../i18n/format';
import { costOf, ofClass, partyOf, pickable, refOf, S7Entry } from './s7-compendium';
import { rollSlot } from '../live/slots';

const dice = (...faces: number[]) => () => { if (!faces.length) throw new Error('out of dice'); return faces.shift()!; };
const setup = (o: Partial<RiskSetup> = {}): RiskSetup => ({ base: 0, heroPoints: 0, helped: false, other: 0, dramaticDie: false, explode: false, reroll: false, fifteens: false, danger: false, ...o });
const sums = (faces: number[], g: { sets: { idx: number[] }[] }) => g.sets.map((s) => s.idx.map((i) => faces[i]).reduce((a, b) => a + b, 0));

describe('7th Sea 2e: Raises', () => {
  it('groups dice into sets of 10 or more, as many as it can', () => {
    const faces = [9, 8, 6, 4, 2, 1];
    const g = bestRaises(faces);
    expect(g.raises).toBe(3); // 9+1, 8+2, 6+4
    expect(sums(faces, g).every((s) => s >= 10)).toBeTrue();
    expect(g.unused.length).toBe(0);
  });

  it('finds the grouping a greedy pass misses', () => {
    // 30 pips make at most three sets: 9+1, 7+3, 4+3+3
    const faces = [9, 7, 3, 3, 4, 1, 3];
    const g = bestRaises(faces);
    expect(g.raises).toBe(3); // 9+1, 7+3, 4+3+3
  });

  it('a lone 10 is a Raise; leftover dice are counted (the GM may buy them)', () => {
    const faces = [10, 6, 3, 1];
    const g = bestRaises(faces);
    expect(g.raises).toBe(2); // 10, 6+3+1
    const g2 = bestRaises([10, 4, 2]);
    expect(g2.raises).toBe(1);
    expect(g2.unused.length).toBe(2);
  });

  it('keeps as many dice unused as it can when the Raises are the same', () => {
    const g = bestRaises([10, 9, 1, 1]);
    expect(g.raises).toBe(2); // 10, 9+1
    expect(g.unused.length).toBe(1);
  });

  it('a Danger Point makes the sets 15', () => {
    const faces = [9, 8, 6, 4, 2, 1];
    expect(bestRaises(faces, 15).raises).toBe(2); // 9+6, 8+4+2+1
    expect(sums(faces, bestRaises(faces, 15)).every((s) => s >= 15)).toBeTrue();
  });

  it('a Skill at 4: a set of 15 is worth two Raises', () => {
    const faces = [9, 6, 8, 7];
    expect(bestRaises(faces, 10, false).raises).toBe(2);
    expect(bestRaises(faces, 10, true).raises).toBe(4); // 9+6 ×2, 8+7 ×2
    const mixed = [10, 5, 9, 1];
    expect(bestRaises(mixed, 10, true).raises).toBe(3); // 10+5 ×2, 9+1
    // after a Danger Point the two-Raise sets are 20
    expect(bestRaises([10, 10, 9, 6], 15, true).raises).toBe(3); // 10+10 ×2, 9+6
  });

  it('no dice, or not enough, is no Raise', () => {
    expect(bestRaises([]).raises).toBe(0);
    expect(bestRaises([3, 2, 1]).raises).toBe(0);
    expect(bestRaises([3, 2, 1]).unused.length).toBe(3);
  });

  it('large pools stay quick and fair', () => {
    const faces = Array.from({ length: 24 }, (_, i) => (i * 7) % 10 + 1);
    const t0 = Date.now();
    const g = bestRaises(faces, 10, true);
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(g.raises).toBeGreaterThan(10);
    const big = bestRaises(Array.from({ length: 35 }, () => 5));
    expect(big.raises).toBe(17);
  });

  it('skill ranks: 3 rolls one die again, 4 makes sets of 15, 5 explodes 10s', () => {
    expect(perks(2)).toEqual({ reroll: false, fifteens: false, explode: false });
    expect(perks(3)).toEqual({ reroll: true, fifteens: false, explode: false });
    expect(perks(4)).toEqual({ reroll: true, fifteens: true, explode: false });
    expect(perks(5)).toEqual({ reroll: true, fifteens: true, explode: true });
  });

  it('the pool: Trait + Skill, a die per Hero Point, three from a helper, one from a Dramatic Wound', () => {
    expect(poolOf(setup({ base: 5 }))).toBe(5);
    expect(poolOf(setup({ base: 5, heroPoints: 2 }))).toBe(7);
    expect(poolOf(setup({ base: 5, helped: true }))).toBe(8);
    expect(poolOf(setup({ base: 5, dramaticDie: true, other: -1 }))).toBe(5);
    expect(poolOf(setup({ base: 2, other: -9 }))).toBe(0);
  });

  it('exploding 10s add a die each, and the new 10s explode too', () => {
    const d = withExplosions([10, 4, 10], true, dice(10, 3, 2));
    expect(d.map((x) => x.face)).toEqual([10, 4, 10, 10, 3, 2]);
    expect(d.filter((x) => x.exploded).length).toBe(3);
    expect(withExplosions([10], false, dice()).length).toBe(1);
  });

  it('rolls a Risk and rolls one die again once', () => {
    const r = rollRisk(setup({ base: 4, reroll: true }), dice(9, 2, 2, 3));
    expect(r.grouping.raises).toBe(1); // 9+2 (2+3 left)
    const i = suggestReroll(r)!;
    expect(r.dice[i].face).toBe(2);
    expect(canReroll(r, i)).toBeTrue();
    const again = rerollRisk(r, i, dice(8));
    expect(again.grouping.raises).toBe(2); // 9 with a 2 or a 3, 8 with the other
    expect(again.dice[i].rerolled).toBeTrue();
    expect(canReroll(again, 0)).toBeFalse();
    expect(rerollRisk(again, 0, dice(10))).toBe(again);
  });

  it('suggests no die to roll again when every die is in a set', () => {
    const r = judgeRisk([{ face: 10 }, { face: 6 }, { face: 4 }], { danger: false, fifteens: false, explode: false, reroll: true });
    expect(suggestReroll(r)).toBeNull();
    expect(canReroll(r, 1)).toBeTrue();
  });

  it('a die rolled again on a 10 explodes when the roll does', () => {
    const r = judgeRisk([{ face: 1 }, { face: 9 }], { danger: false, fifteens: false, explode: true, reroll: true });
    const again = rerollRisk(r, 0, dice(10, 4));
    expect(again.dice.map((d) => d.face)).toEqual([10, 9, 4]);
  });

  it('says the sets in a line', () => {
    const r = judgeRisk([{ face: 10 }, { face: 5 }, { face: 5 }], { danger: false, fifteens: false, explode: false, reroll: false });
    expect(setsLine(r)).toMatch(/10/);
    expect(setsLine(r).split(' · ').length).toBe(2);
  });

  it('a quick roll for the live table and the master: as many d10 as the number', () => {
    const q = quickRaises(3, dice(10, 7, 3));
    expect(q).toEqual({ dice: '3d10', results: [10, 7, 3], raises: 2, unused: 0 });
    expect(quickRaises(0, dice()).raises).toBe(0);
  });
});

describe('7th Sea 2e: Wounds', () => {
  const hero = (w = 0, dw = 0, extra: any = {}) => ({ system: { kind: 'hero', wounds: w, dramaticWounds: dw, ...extra } });

  it('a Hero\'s Death Spiral: 20 boxes, a star every fifth', () => {
    const b = spiralBoxes(hero());
    expect(b.length).toBe(20);
    expect(b.filter((x) => x.star).map((x) => x.n)).toEqual([5, 10, 15, 20]);
    expect(woundCap(hero())).toBe(20);
  });

  it('reaching a star is a Dramatic Wound; a star already filled is not filled twice', () => {
    expect(takeWounds(hero(3), 3)).toEqual({ wounds: 6, dramatic: 1, newDramatic: 1 });
    expect(takeWounds(hero(0), 12)).toEqual({ wounds: 12, dramatic: 2, newDramatic: 2 });
    // kept from an earlier Scene: the Wounds start again, the stars stay filled
    expect(takeWounds(hero(0, 2), 6)).toEqual({ wounds: 6, dramatic: 2, newDramatic: 0 });
    expect(takeWounds(hero(0, 2), 15).dramatic).toBe(3);
    expect(takeWounds(hero(18, 3), 9)).toEqual({ wounds: 20, dramatic: 4, newDramatic: 1 });
  });

  it('healing takes Wounds off and keeps the Dramatic Wounds', () => {
    expect(takeWounds(hero(7, 1), -7)).toEqual({ wounds: 0, dramatic: 1, newDramatic: 0 });
  });

  it('what Dramatic Wounds do', () => {
    expect(spiralEffects(0)).toEqual({ bonusDie: false, villainDice: 0, explode: false, helpless: false });
    expect(spiralEffects(1).bonusDie).toBeTrue();
    expect(spiralEffects(2).villainDice).toBe(2);
    expect(spiralEffects(3).explode).toBeTrue();
    expect(spiralEffects(4).helpless).toBeTrue();
  });

  it('a Villain: Wounds up to its Strength, the next is a Dramatic Wound', () => {
    const v = { system: { kind: 'villain', villain: { strength: 6, influence: 3 }, wounds: 0, dramaticWounds: 0 } };
    expect(woundCap(v)).toBe(28);
    expect(takeWounds(v, 6).dramatic).toBe(0);
    expect(takeWounds(v, 7).dramatic).toBe(1);
    expect(spiralBoxes(v).filter((x) => x.star).map((x) => x.n)).toEqual([7, 14, 21, 28]);
    expect(villainy(v)).toBe(9);
  });
});

describe('7th Sea 2e: Villains, Brute Squads, Corruption', () => {
  it('Villainy rank words', () => {
    expect(villainRank(4)).toBe('weak');
    expect(villainRank(10)).toBe('strong');
    expect(villainRank(15)).toBe('epic');
    expect(villainRank(22)).toBe('mythic');
  });

  it('each Raise takes one off a Brute Squad', () => {
    expect(hitBrutes(6, 2)).toBe(4);
    expect(hitBrutes(3, 5)).toBe(0);
  });

  it('Evil Acts add 1, 2, 3... Corruption; the fall is a d10 at or under it', () => {
    expect([0, 1, 2, 3].map(nextCorruption)).toEqual([1, 2, 3, 4]);
    expect([1, 2, 3, 4].map(corruptionAfter)).toEqual([1, 3, 6, 10]);
    expect(falls(3, 3)).toBeTrue();
    expect(falls(4, 3)).toBeFalse();
  });

  it('new sheets of each kind', () => {
    expect(kindDefaults('villain').villainy).toBe(10);
    expect(kindDefaults('brutes').brutes.strength).toBe(5);
    expect(kindDefaults('hero').heroPoints).toBe(1);
  });
});

describe('7th Sea 2e: making a Hero', () => {
  it('a blank Hero: Traits at 2, Skills at 0, a Hero Point; nothing of the checklist done but the start', () => {
    const h = blankHero('Ada');
    expect(Object.values(h.system.traits)).toEqual([2, 2, 2, 2, 2]);
    expect(Object.values(h.system.skills).every((x) => x === 0)).toBeTrue();
    const c = creationChecks(h);
    expect(c.find((x) => x.id === 'traits')!.done).toBeFalse();
    expect(c.find((x) => x.id === 'skills')!.n).toBe(0);
  });

  it('blank.json is the same blank Hero', () => {
    expect((blank as any).system).toEqual(blankHero().system);
  });

  it('counts Trait dots, Skill points over the Backgrounds\' ranks, Advantage points', () => {
    const h = blankHero('Ada');
    h.system.concept = 'A cartographer with a grudge';
    Object.assign(h.system.traits, { finesse: 4, wits: 3 });
    h.system.nation = 'Somewhere';
    h.system.backgrounds = [{ name: 'One' }, { name: 'Two' }];
    Object.assign(h.system.skills, { aim: 3, notice: 3, sailing: 2, scholarship: 3, theft: 1 });
    h.system.creation.skillsFromBackgrounds = { aim: 1, sailing: 1 };
    expect(skillPointsSpent(h)).toBe(10);
    h.system.advantages = [{ name: 'A', cost: 2 }, { name: 'B', cost: 3 }, { name: 'C', cost: 4, fromBackground: true }];
    h.system.arcana = { virtue: { name: 'V' }, hubris: { name: 'H' } };
    h.system.stories = [{ name: 'S', ending: 'E', reward: 'R', steps: [] }];
    h.system.languages = 'Two';
    const c = creationChecks(h);
    expect(c.filter((x) => !x.done).map((x) => x.id)).toEqual([]);
    h.system.skills.aim = 4;
    const s = creationChecks(h).find((x) => x.id === 'skills')!;
    expect(s.done).toBeFalse();
    expect(s.over).toBeTrue();
    expect(s.extra!['cap']).toEqual(['aim']);
  });
});

describe('7th Sea 2e: the template', () => {
  it('its slots: Traits and Skills roll Raises, the tracks a master needs', () => {
    const slots: any[] = (rules as any).slots;
    const rolls = slots.filter((s) => s.kind === 'rollable');
    expect(rolls.length).toBe(5 + 16 + 1);
    expect(rolls.every((s) => s.dice === 'raises')).toBeTrue();
    for (const id of ['tracks.hero-points', 'tracks.wounds', 'tracks.dramatic-wounds', 'tracks.corruption', 'values.villainy', 'tracks.brute-strength']) {
      expect(slots.some((s) => s.id === id)).withContext(id).toBeTrue();
    }
    expect((rules as any).slotsChecked).toBeTrue();
  });

  it('no list of the book\'s options in the template', () => {
    const text = JSON.stringify(rules) + JSON.stringify(blank);
    // a sample of option names that must never be hard-coded here (they come from the compendium)
    for (const w of ['Able Drinker', 'Duelist Academy', 'Brotherhood of the Coast', 'Aldana', 'Glamour', 'Sorte', 'Porté', 'The Fool', 'Castille', 'Eisen']) {
      expect(text.includes(w)).withContext(w).toBeFalse();
    }
  });

  it('strings: the same keys in English and Italian, and they format', () => {
    expect(Object.keys(S7_IT).sort()).toEqual(Object.keys(S7_EN).sort());
    for (const [k, v] of [...Object.entries(S7_EN), ...Object.entries(S7_IT)]) {
      expect(() => formatMessage(v, { n: 2, name: 'x', what: 'y', of: 3, raises: 2, sets: '10', left: 1, cap: 'Aim', face: 4, c: 3, v: 9, w: 5, m: 4, who: 'z', max: 4, s: 5, i: 3, list: 'a', total: 2 }, 'en')).withContext(k).not.toThrow();
    }
  });
});

describe('7th Sea 2e: the pickers and the live table', () => {
  it('offers only readable entries of the list\'s class, each name once', () => {
    const entries: S7Entry[] = [
      { id: 'w.a', name: 'Lantern Oath', access: 'full', class: 'Advantage' },
      { id: 'w.b', name: 'Lantern Oath', access: 'full', class: 'Advantage' },
      { id: 'w.c', name: 'Gull Speech', access: 'stub', class: 'Advantage' },
      { id: 'w.d', name: 'Tide Reader', access: 'full', types: ['https://example.org/vocab#Background'] },
    ];
    expect(pickable(entries, 'advantage').map((e) => e.id)).toEqual(['w.a']);
    expect(pickable(entries, 'background').map((e) => e.id)).toEqual(['w.d']);
    expect(ofClass({ id: 'x', name: 'x', access: 'full', class: 'Virtue' }, 'Hubris')).toBeFalse();
  });

  it('an Advantage\'s cost: gm-central\'s field, else the section it sits in, else none', () => {
    expect(costOf({ fields: { pointCost: 3 } })).toBe(3);
    expect(costOf({ section: ['Some Chapter', '2 Point Things', 'Lantern Oath'] })).toBe(2);
    expect(costOf({ section: ['Nothing'] })).toBeNull();
    expect(costOf(null)).toBeNull();
  });

  it('a pick keeps a reference only', () => {
    const r = refOf({ id: 'w.a', name: 'Lantern Oath', access: 'full', summary: 'text that is never kept' }, { page: { label: '12' }, reference: { workId: 'work:x' } });
    expect(r).toEqual({ entryId: 'w.a', ruleset: 'aotm:7s2e', workId: 'work:x', page: '12', name: 'Lantern Oath' });
    expect(JSON.stringify(r)).not.toContain('never kept');
  });

  it('finds the party in the page\'s address', () => {
    expect(partyOf({ pathname: '/parties/p1/c9', search: '' })).toBe('p1');
    expect(partyOf({ pathname: '/sheets/c9', search: '?party=p2' })).toBe('p2');
    expect(partyOf({ pathname: '/sheets/c9', search: '' })).toBeUndefined();
  });

  it('a slot roll of `raises` dice: the best grouping, read in words at the table', () => {
    const faces = [10, 7, 3, 2];
    const r = rollSlot(4, 'raises', undefined, () => faces.shift()!);
    expect(r).toEqual(jasmine.objectContaining({ dice: '4d10', results: [10, 7, 3, 2], value: 2, total: 2, read: 'raises' }));
  });
});
