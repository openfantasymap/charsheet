import {
  applySnapshot, characterOfEvent, ddbIdOf, ddbOn, int, isLinked, isSyncedField, isSyncing, outcomeOf, pendingSheet, requestAnswered,
  rollEntryId, rollOf, rollWords, sheetFrom, slotForRequest, snapshotChanges, snapshotOf, withSync,
} from './beyond20';
import { DDB_EN, DDB_IT } from './ddb-strings';
import { cleanDdbBlock, withCleanDdb } from './link-shape';
import {
  FAKE_ID, fakeAttack, fakeCharacter, fakeConditionsDetail, fakeHitDice, fakeHpDetail, fakeSave, fakeSpellCard, fakeStealth,
} from './testing/fake-beyond20';

const NOW = '2026-12-30T10:00:00.000Z';
/** Tabula's common.schema.json $defs/roll: the keys and the dice it takes. */
const ROLL_KEYS = ['mode', 'dice', 'results', 'seed', 'read', 'target', 'value', 'critical'];
const DICE = /^[0-9]{1,2}d[0-9]{1,3}([+-][0-9]{1,3})?$/;
const words = { damage: (t: string, n: number, c: boolean, h: boolean) => (h ? `Healing ${n}` : `${t} ${n}${c ? ' (crit)' : ''}`), total: (l: string, n: number) => `${l}: ${n}`, save: (s: string) => `Save ${s}`, from: 'from D&D Beyond' };

describe('D&D Beyond through Beyond20: the character', () => {
  it('reads D&D Beyond character ids from addresses and bare numbers', () => {
    expect(ddbIdOf('https://www.dndbeyond.com/characters/123456789')).toBe('123456789');
    expect(ddbIdOf('www.dndbeyond.com/characters/123456789/builder')).toBe('123456789');
    expect(ddbIdOf('https://dndbeyond.com/profile/somebody/characters/98765?x=1')).toBe('98765');
    expect(ddbIdOf(' 4242424 ')).toBe('4242424');
    expect(ddbIdOf('https://www.dndbeyond.com/monsters/123456')).toBeNull();
    expect(ddbIdOf('https://evil.example/characters/123456')).toBeNull();
    expect(ddbIdOf('')).toBeNull();
    expect(int('+5', -9, 9)).toBe(5);
    expect(int('−1', -9, 9)).toBe(-1);
    expect(int('99', 0, 30)).toBeUndefined();
  });

  it('keeps numbers and names only: no features, actions, settings or Discord target', () => {
    const s = snapshotOf(fakeCharacter())!;
    expect(s.id).toBe(FAKE_ID);
    expect(s.url).toBe(`https://www.dndbeyond.com/characters/${FAKE_ID}`);
    expect(s.name).toBe('Isra Venn');
    expect(s.level).toBe(5);
    expect(s.classes).toEqual({ Rogue: 4, Wizard: 1 });
    expect([s.ac, s.proficiency, s.speed, s.hp, s.maxHp, s.tempHp, s.exhaustion]).toEqual([15, 3, 30, 27, 33, 0, 0]);
    expect(s.abilities.dex).toEqual({ score: 18, mod: 4 });
    expect(s.abilities.cha).toEqual({ score: 8, mod: -1 });
    expect(s.spells).toEqual({ Wizard: { dc: 12, attack: 4, mod: 1 } });
    expect(s.avatar).toContain('https://www.dndbeyond.com/avatars/');
    expect(s.edition).toBe(2024);
    const text = JSON.stringify(s);
    for (const bad of ['SECRETSECRET', 'Quiet Feet', 'Twilight Eyes', 'Invented Feat', 'Pocket Sand']) expect(text).not.toContain(bad);
  });

  it('is a character only for a PC sheet (not a monster or a spell page), with an id', () => {
    expect(snapshotOf(fakeCharacter({ type: 'Monster' }))).toBeNull();
    expect(snapshotOf(fakeCharacter({ type: 'spell' }))).toBeNull();
    expect(snapshotOf(fakeCharacter({ id: undefined, url: 'https://www.dndbeyond.com/characters/555555' }))!.id).toBe('555555');
    expect(snapshotOf(fakeCharacter({ id: 'x', url: 'nope' }))).toBeNull();
    expect(snapshotOf({ ...fakeCharacter(), avatar: 'javascript:alert(1)' })!.avatar).toBeUndefined();
    expect(snapshotOf({ ...fakeCharacter(), name: '<b>Isra</b>\u0007 Venn' })!.name).toBe('Isra Venn');
  });

  it('finds the character in each event Beyond20 sends a custom domain', () => {
    expect(characterOfEvent('UpdateHP', fakeHpDetail(12))!.hp).toBe(12);
    expect(characterOfEvent('UpdateConditions', fakeConditionsDetail(['Poisoned'], 2))!.conditions).toEqual(['Poisoned']);
    expect(characterOfEvent('RenderedRoll', [fakeStealth()])!.id).toBe(FAKE_ID);
    expect(characterOfEvent('Loaded', [{ some: 'settings' }])).toBeNull();
    expect(characterOfEvent('UpdateHP', [])).toBeNull();
  });
});

describe('D&D Beyond through Beyond20: the AOTM sheet', () => {
  const snap = snapshotOf(fakeCharacter({ conditions: ['Poisoned', 'Prone', 'Hexed by a pixie'], exhaustion: 1, 'temp-hp': 4 }))!;

  it('makes a dnd5e character the dnd5e sheet and the live table read', () => {
    const s = sheetFrom(snap, NOW);
    expect(s.game).toBe('dnd5e');
    expect(s.name).toBe('Isra Venn');
    expect(s.system.attributes.hp).toEqual({ value: 27, max: 33, temp: 4 });
    expect(s.system.attributes.ac.value).toBe(15);
    expect(s.system.attributes.movement.walk).toBe(30);
    expect(s.system.attributes.prof).toBe(3);
    expect(s.system.attributes.exhaustion).toBe(1);
    expect(s.system.abilities.dex.value).toBe(18);
    expect(s.system.currency).toEqual({ pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 });
    expect(s.system.conditions.poisoned).toBeTrue();
    expect(s.system.conditions.prone).toBeTrue();
    expect(s.system.conditions.blinded).toBeFalse();
    expect(s.items.filter((i: any) => i.type === 'class').map((i: any) => [i.name, i.system.levels])).toEqual([['Rogue', 4], ['Wizard', 1]]);
    expect(s.ddb).toEqual(jasmine.objectContaining({ source: 'ddb', id: FAKE_ID, sync: true, syncedAt: NOW, level: 5, conditions: ['Poisoned', 'Prone', 'Hexed by a pixie'] }));
    expect(isLinked(s)).toBeTrue();
    expect(isSyncing(s)).toBeTrue();
  });

  it('writes a later change and keeps what is AOTM’s own (coins, items, notes)', () => {
    const mine = { ...sheetFrom(snap, NOW), notes: 'our own' };
    mine.system.currency.gp = 40;
    mine.items.push({ _id: 'x1', type: 'loot', name: 'Rope', system: { quantity: 1 } });
    const later = snapshotOf(fakeCharacter({ hp: 9, classes: { Rogue: '5', Wizard: '1' }, level: '6' }))!;
    expect(snapshotChanges(mine, later)).toBeTrue();
    const s = applySnapshot(mine, later, '2026-12-30T11:00:00.000Z');
    expect(s.system.attributes.hp.value).toBe(9);
    expect(s.system.currency.gp).toBe(40);
    expect(s.notes).toBe('our own');
    expect(s.items.find((i: any) => i.name === 'Rope')).toBeTruthy();
    expect(s.items.filter((i: any) => i.type === 'class').length).toBe(2);
    expect(s.system.conditions.poisoned).toBeFalse();
    expect(snapshotChanges(s, later)).toBeFalse();
    // back from the API (Postgres JSONB orders the keys its own way): still no change
    const shuffle = (x: any): any => (Array.isArray(x) ? x.map(shuffle) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).reverse().map((k) => [k, shuffle(x[k])])) : x);
    expect(snapshotChanges(shuffle(s), later)).toBeFalse();
    expect(mine.system.attributes.hp.value).toBe(27);
  });

  it('owns its fields while syncing; stopping gives them back and keeps the numbers', () => {
    const s = sheetFrom(snap, NOW);
    for (const p of ['system.attributes.hp.value', 'system.attributes.hp.max', 'system.attributes.ac.value', 'system.abilities.str.value', 'system.conditions.prone', 'items.class.name', 'items.class.system.levels', 'name']) expect(isSyncedField(s, p)).withContext(p).toBeTrue();
    for (const p of ['system.currency.gp', 'system.details.xp.value', 'items.loot']) expect(isSyncedField(s, p)).withContext(p).toBeFalse();
    const off = withSync(s, false);
    expect(off.ddb.sync).toBeFalse();
    expect(isSyncing(off)).toBeFalse();
    expect(isSyncedField(off, 'system.attributes.hp.value')).toBeFalse();
    expect(off.system.attributes.hp.value).toBe(27);
    expect(applySnapshot(off, snap, NOW).ddb.sync).toBeFalse();
    expect(isSyncedField({ game: 'dnd5e', name: 'x' }, 'name')).toBeFalse();
  });

  it('links by address first, filled in when Beyond20 speaks', () => {
    const p = pendingSheet('987654', 'D&D Beyond character 987654');
    expect(isLinked(p)).toBeTrue();
    expect(p.ddb.syncedAt).toBeUndefined();
    const filled = applySnapshot(p, snapshotOf(fakeCharacter({ id: '987654', url: 'https://www.dndbeyond.com/characters/987654' }))!, NOW);
    expect(filled.name).toBe('Isra Venn');
    expect(filled.ddb.syncedAt).toBe(NOW);
  });

  it('is switched by the platform flag', () => {
    expect(ddbOn({})).toBeTrue();
    expect(ddbOn({ beyond20: 'on' })).toBeTrue();
    expect(ddbOn({ beyond20: 'OFF' })).toBeFalse();
  });
});

describe('D&D Beyond through Beyond20: rolls to the live table', () => {
  const tabulaRoll = (r: any) => {
    for (const k of Object.keys(r)) expect(ROLL_KEYS).withContext(k).toContain(k);
    expect(r.mode).toBe('declared');
    expect(DICE.test(r.dice)).withContext(r.dice).toBeTrue();
    for (const x of r.results) expect(Number.isInteger(x) && x >= 0).toBeTrue();
    expect(Number.isInteger(r.value)).toBeTrue();
  };

  it('a skill check: its d20 and modifier, the dnd5e slot', () => {
    const r = rollOf(fakeStealth(14))!;
    expect(r.slot).toBe('roll.stealth');
    expect(r.label).toBe('Stealth');
    expect(r.roll).toEqual({ mode: 'declared', dice: '1d20+7', results: [14], value: 21, read: 'sum' });
    expect(r.total).toBe(21);
    expect(r.whisper).toBeFalse();
    expect(outcomeOf(r)).toBe('rolled');
    expect(outcomeOf(r, 15)).toBe('success');
    expect(outcomeOf(r, 22)).toBe('failure');
    tabulaRoll(r.roll);
    expect(outcomeOf(rollOf(fakeStealth(20))!)).toBe('critical');
    expect(outcomeOf(rollOf(fakeStealth(1))!)).toBe('fumble');
  });

  it('an attack with advantage, a critical, whispered: both d20s, highest, damage by type', () => {
    const r = rollOf(fakeAttack(1))!;
    expect(r.slot).toBe('roll.attack');
    expect(r.label).toBe('Moonlit Rapier');
    expect(r.roll).toEqual({ mode: 'declared', dice: '2d20+7', results: [20, 8], value: 27, read: 'highest', critical: true });
    expect(r.critical).toBeTrue();
    expect(r.whisper).toBeTrue();
    expect(r.damages).toEqual([
      { type: 'Piercing', total: 10, critical: false, healing: false },
      { type: 'Poison', total: 7, critical: false, healing: false },
      { type: 'Critical Piercing', total: 3, critical: true, healing: false },
    ]);
    expect(r.totals).toEqual([{ label: 'Damage', total: 17 }, { label: 'Critical Damage', total: 20 }]);
    expect(r.save).toBe('CON DC 13');
    tabulaRoll(r.roll);
    const all = JSON.stringify(r) + rollWords(r, words);
    for (const bad of ['DESCRIPTION', 'RENDERED HTML', 'secret tune', 'EFFECT TEXT', 'SECRETSECRET']) expect(all).not.toContain(bad);
    expect(rollWords(r, words)).toBe('Piercing 10 · Poison 7 · Critical Piercing 3 (crit) · Damage: 17 · Critical Damage: 20 · Save CON DC 13 · from D&D Beyond');
    expect(rollWords({ ...r, formula: '1d20 + 7 + 1d4' }, words)).toContain('1d20 + 7 + 1d4');
    expect(rollWords(r, { ...words, whisper: 'whispered' })).toContain('Save CON DC 13 · whispered · from D&D Beyond');
    expect(rollWords(r, { ...words, adv: 'with advantage' }).startsWith('with advantage · Piercing 10')).toBeTrue();
  });

  it('a roll without a d20 (hit dice), a saving throw, a card without dice', () => {
    const h = rollOf(fakeHitDice(5))!;
    expect(h.slot).toBe('roll.hit-dice');
    expect(h.roll).toEqual({ mode: 'declared', dice: '1d8+2', results: [5], value: 7, read: 'sum' });
    expect(h.damages).toEqual([{ type: 'Healing', total: 7, critical: false, healing: true }]);
    tabulaRoll(h.roll);
    expect(rollOf(fakeSave(11))!.slot).toBe('roll.save-dex');
    expect(rollOf(fakeSpellCard())).toBeNull();
    expect(rollOf({ ...fakeStealth(), request: { ...fakeStealth().request, character: fakeCharacter({ type: 'Monster' }) } })).toBeNull();
    expect(rollOf({ action: 'roll' })).toBeNull();
  });

  it('names the dnd5e slots of checks and saves', () => {
    expect(slotForRequest({ type: 'skill', skill: 'Sleight of Hand' })).toBe('roll.sleight-of-hand');
    expect(slotForRequest({ type: 'skill', skill: 'Animal Handling' })).toBe('roll.animal-handling');
    expect(slotForRequest({ type: 'ability', ability: 'STR' })).toBe('roll.str');
    expect(slotForRequest({ type: 'saving-throw', ability: 'WIS' })).toBe('roll.save-wis');
    expect(slotForRequest({ type: 'initiative' })).toBe('roll.initiative');
    expect(slotForRequest({ type: 'digital-dice' })).toBe('roll.custom');
  });

  it('hides the names when Beyond20 says so', () => {
    const r = rollOf(fakeStealth(14, 3))!;
    expect(r.hidden).toBeTrue();
    expect(r.whisper).toBeFalse();
    expect(rollWords(r, words)).not.toContain('1d20');
  });

  it('answers the master’s open request for the same roll, once', () => {
    const rq = (id: string, slot: string, seats?: string[]) => ({ id, type: 'roll.request', from: { role: 'master' }, body: { check: { slot }, ...(seats ? { seats } : {}) } });
    const log: any[] = [rq('a', 'roll.stealth'), rq('b', 'roll.perception'), rq('c', 'roll.stealth', ['s2'])];
    expect(requestAnswered(log, 's1', 'roll.stealth')!.id).toBe('a');
    expect(requestAnswered(log, 's2', 'roll.stealth')!.id).toBe('c');
    expect(requestAnswered(log, 's1', 'roll.attack')).toBeUndefined();
    log.push({ id: 'r1', type: 'roll.result', from: { role: 'player', seat: 's1' }, body: { request: 'a', seat: 's1' } });
    expect(requestAnswered(log, 's1', 'roll.stealth')).toBeUndefined();
    expect(requestAnswered([{ ...rq('p', 'roll.stealth'), from: { role: 'player', seat: 's1' } }], 's1', 'roll.stealth')).toBeUndefined();
  });

  it('the same roll heard twice is one log entry (two tabs), a new roll another', () => {
    const r = rollOf(fakeStealth(14))!;
    const t = Date.parse(NOW);
    const id = rollEntryId(r, 'c1', t);
    expect(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id)).toBeTrue();
    expect(rollEntryId(rollOf(fakeStealth(14))!, 'c1', t + 1000)).toBe(id);
    expect(rollEntryId(rollOf(fakeStealth(15))!, 'c1', t)).not.toBe(id);
    expect(rollEntryId(r, 'c2', t)).not.toBe(id);
    // Beyond20 rolled it in each tab (a roll request, no digital dice): other dice, the same request
    const fb = (face: number) => rollOf({ ...fakeStealth(face), rendered: 'fallback' })!;
    expect(fb(3).fallback).toBeTrue();
    expect(rollEntryId(fb(3), 'c1', t)).toBe(rollEntryId(fb(17), 'c1', t + 500));
    expect(rollEntryId(fb(3), 'c1', t)).not.toBe(rollEntryId(rollOf({ ...fakeSave(3), rendered: 'fallback' })!, 'c1', t));
  });
});

describe('D&D Beyond: the ddb block, checked before a save', () => {
  it('keeps a linked character’s block as it is', () => {
    const s = sheetFrom(snapshotOf(fakeCharacter({ conditions: ['Prone'], 'temp-hp': 2 }))!, NOW);
    expect(cleanDdbBlock(s.ddb)).toEqual(s.ddb);
    expect(withCleanDdb(s)).toEqual(s);
    expect(withCleanDdb(pendingSheet('987654', 'x')).ddb).toEqual({ source: 'ddb', id: '987654', url: 'https://www.dndbeyond.com/characters/987654', sync: true });
  });
  it('drops texts, unknown keys and wrong kinds; removes a block that is no D&D Beyond link', () => {
    const s = sheetFrom(snapshotOf(fakeCharacter())!, NOW);
    const bad = { ...s.ddb, features: ['A LONG TEXT'], description: 'TEXT', name: '<b>x</b>', hp: '27', url: 'https://evil.example', avatar: 'javascript:alert(1)', conditions: ['Prone', 5, 'x'.repeat(300)], abilities: { str: { score: 10, mod: 0 }, dex: { score: 'x', mod: 1 } } };
    const c = cleanDdbBlock(bad);
    expect(c.features).toBeUndefined();
    expect(c.description).toBeUndefined();
    expect(c.name).toBeUndefined();
    expect(c.hp).toBeUndefined();
    expect(c.url).toBe(`https://www.dndbeyond.com/characters/${FAKE_ID}`);
    expect(c.avatar).toBeUndefined();
    expect(c.conditions).toEqual(['Prone']);
    expect(c.abilities).toEqual({ str: { score: 10, mod: 0 } });
    expect(withCleanDdb({ name: 'a', ddb: { source: 'other', id: '1' } })).toEqual({ name: 'a' });
    expect(withCleanDdb({ name: 'a' })).toEqual({ name: 'a' });
  });
});

describe('D&D Beyond strings', () => {
  it('has every word in English and Italian', () => {
    expect(Object.keys(DDB_IT).sort()).toEqual(Object.keys(DDB_EN).sort());
    for (const [k, v] of Object.entries(DDB_IT)) expect(v.trim().length).withContext(k).toBeGreaterThan(0);
  });
});
