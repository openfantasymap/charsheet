import { applySnapshot, characterOfEvent, sheetFrom, snapshotOf, withSync } from './beyond20';
import { DDB_EN, DDB_IT } from './ddb-strings';
import {
  changesOf, heardOf, isWhole, kindOfEvent, pendingOf, secondsLeft, startWait, valuesOf, WAIT_MS, waitHear, waitOther, waitTick,
} from './resync';
import { fakeCharacter, fakeConditionsDetail, fakeHpDetail, fakeStealth, FAKE_ID } from './testing/fake-beyond20';

const NOW = '2027-01-01T10:00:00.000Z';
const T = Date.parse(NOW);
const snap = (over: Record<string, any> = {}) => snapshotOf(fakeCharacter(over))!;

describe('D&D Beyond refresh: what an event told', () => {
  it('names the three events Beyond20 sends a custom domain', () => {
    expect(kindOfEvent('RenderedRoll')).toBe('roll');
    expect(kindOfEvent('UpdateHP')).toBe('hp');
    expect(kindOfEvent('UpdateConditions')).toBe('conditions');
    expect(kindOfEvent('Loaded')).toBeNull();
  });

  it('each Beyond20 event carries the whole character (getDict), a roll as an hp-update', () => {
    for (const [name, detail] of [['RenderedRoll', [fakeStealth()]], ['UpdateHP', fakeHpDetail(20)], ['UpdateConditions', fakeConditionsDetail(['Prone'])]] as [string, any[]][]) {
      expect(isWhole(characterOfEvent(name, detail)!)).withContext(name).toBeTrue();
    }
  });

  it('a character with only hit points and conditions is not the whole character', () => {
    const partial = snapshotOf({ type: 'Character', id: FAKE_ID, name: 'Isra Venn', hp: 20, 'max-hp': 33, conditions: ['Prone'] })!;
    expect(isWhole(partial)).toBeFalse();
    expect(valuesOf(partial).map((c) => c.key)).toEqual(['name', 'hp', 'conditions', 'exhaustion']);
    expect(isWhole(undefined)).toBeFalse();
  });

  it('hit points and conditions only keep what the sheet knew of the rest (level, abilities, AC)', () => {
    const sheet = sheetFrom(snap(), NOW);
    const partial = snapshotOf({ type: 'Character', id: FAKE_ID, name: 'Isra Venn', hp: 20, 'max-hp': 33, conditions: ['Prone'] })!;
    const after = applySnapshot(sheet, partial, NOW);
    expect(after.ddb.hp).toBe(20);
    expect(after.ddb.conditions).toEqual(['Prone']);
    expect(after.ddb.level).toBe(5);
    expect(after.ddb.ac).toBe(15);
    expect(after.ddb.abilities.dex.score).toBe(18);
    expect(after.ddb.classes).toEqual({ Rogue: 4, Wizard: 1 });
    expect(after.system.abilities.dex.value).toBe(18);
    // a whole character replaces the block (a class dropped on D&D Beyond is gone)
    const whole = applySnapshot(after, snap({ classes: { Rogue: '5' }, level: '5' }), NOW);
    expect(whole.ddb.classes).toEqual({ Rogue: 5 });
  });

  it('tells the numbers in order, short', () => {
    const v = Object.fromEntries(valuesOf(snap()).map((c) => [c.key, c.to]));
    expect(v).toEqual(jasmine.objectContaining({ level: '5', classes: 'Rogue 4 / Wizard 1', race: 'Half-Elf', ac: '15', hp: '27/33', speed: '30', proficiency: '+3', dex: '18', 'spellDc:Wizard': '12', conditions: '', exhaustion: '0' }));
  });

  it('what a later snapshot changes against the sheet’s ddb block: from → to, nothing else', () => {
    const sheet = sheetFrom(snap(), NOW);
    const up = snap({ level: '6', classes: { Rogue: '5', Wizard: '1' }, ac: '16', abilities: fakeCharacter().abilities.map((a: any[]) => (a[1] === 'DEX' ? ['Dexterity', 'DEX', '20', '+5'] : a)) });
    expect(changesOf(sheet.ddb, up)).toEqual([
      { key: 'level', from: '5', to: '6' },
      { key: 'classes', from: 'Rogue 4 / Wizard 1', to: 'Rogue 5 / Wizard 1' },
      { key: 'ac', from: '15', to: '16' },
      { key: 'dex', from: '18', to: '20' },
    ]);
    expect(changesOf(sheet.ddb, snap())).toEqual([]);
  });

  it('a first fill (linked by address, never synced) has every number as new', () => {
    const c = changesOf({ source: 'ddb', id: FAKE_ID, url: '', sync: true } as any, snap());
    expect(c.length).toBeGreaterThan(10);
    expect(c.every((x) => x.from === undefined)).toBeTrue();
  });

  it('the record of an event: kind, whole, changes, a short summary', () => {
    const sheet = sheetFrom(snap(), NOW);
    const h = heardOf('roll', snap({ ac: '17' }), sheet.ddb, T);
    expect(heardOf('hp', snap(), { source: 'ddb', id: FAKE_ID } as any, T).first).toBeTrue();
    expect(h).toEqual({ at: T, kind: 'roll', whole: true, changes: [{ key: 'ac', from: '15', to: '17' }], summary: [{ key: 'level', to: '5' }, { key: 'ac', to: '17' }, { key: 'hp', to: '27/33' }] });
    const cond = heardOf('conditions', snapshotOf(fakeConditionsDetail(['Poisoned'], 1)[0].character)!, sheet.ddb, T);
    expect(cond.changes).toEqual([{ key: 'conditions', from: '', to: 'Poisoned' }, { key: 'exhaustion', from: '0', to: '1' }]);
  });
});

describe('D&D Beyond refresh: the wait', () => {
  const whole = (at: number) => heardOf('roll', snap(), undefined, at);
  const partial = (at: number) => heardOf('hp', snapshotOf({ type: 'Character', id: FAKE_ID, hp: 3 })!, undefined, at);

  it('counts down and times out', () => {
    const w = startWait(T);
    expect(w.state).toBe('waiting');
    expect(secondsLeft(w, T)).toBe(WAIT_MS / 1000);
    expect(secondsLeft(w, T + 10_400)).toBe(80);
    expect(waitTick(w, T + WAIT_MS - 1)!.state).toBe('waiting');
    const out = waitTick(w, T + WAIT_MS)!;
    expect(out.state).toBe('timeout');
    expect(secondsLeft(out, T + WAIT_MS)).toBe(0);
    expect(waitTick(undefined, T)).toBeUndefined();
  });

  it('the whole character ends it; hit points alone do not', () => {
    const w = startWait(T);
    const p = waitHear(w, partial(T + 1000))!;
    expect(p.state).toBe('waiting');
    expect(p.heard!.whole).toBeFalse();
    const h = waitHear(p, whole(T + 2000))!;
    expect(h.state).toBe('heard');
    expect(h.heard!.at).toBe(T + 2000);
    // once heard (or timed out) it stays so
    expect(waitHear(h, partial(T + 3000))).toBe(h);
    expect(waitTick(h, T + WAIT_MS * 2)).toBe(h);
  });

  it('what came before the wait started does not end it; no wait, nothing to end', () => {
    const w = startWait(T);
    expect(waitHear(w, whole(T - 1))).toBe(w);
    expect(waitHear(undefined, whole(T))).toBeUndefined();
  });

  it('notes another D&D Beyond character heard meanwhile (the wrong tab)', () => {
    const w = waitOther(startWait(T), snap({ id: '987654321', name: 'Someone Else' }))!;
    expect(w.state).toBe('waiting');
    expect(w.other).toEqual({ id: '987654321', name: 'Someone Else' });
    expect(waitOther(undefined, snap())).toBeUndefined();
  });
});

describe('D&D Beyond refresh: what was heard while not listening', () => {
  it('takes the latest snapshot heard after the sheet last synced, not an older one', () => {
    const sheet = sheetFrom(snap(), NOW);
    const later = { snap: snap({ ac: '18' }), at: T + 5000, name: 'RenderedRoll' };
    expect(pendingOf(later, sheet.ddb)).toBe(later);
    expect(pendingOf({ ...later, at: T - 5000 }, sheet.ddb)).toBeUndefined();
    expect(pendingOf({ ...later, at: T }, sheet.ddb)).toBeUndefined();
  });

  it('a sheet never synced takes it; another character or nothing heard: nothing', () => {
    const seen = { snap: snap(), at: T, name: 'UpdateHP' };
    expect(pendingOf(seen, { source: 'ddb', id: FAKE_ID, url: '', sync: true } as any)).toBe(seen);
    expect(pendingOf({ ...seen, snap: snap({ id: '987654321' }) }, { id: FAKE_ID } as any)).toBeUndefined();
    expect(pendingOf(undefined, { id: FAKE_ID } as any)).toBeUndefined();
    expect(pendingOf(seen, undefined)).toBeUndefined();
  });

  it('stopping and syncing again keeps the link; the snapshot heard meanwhile then writes the sheet', () => {
    const sheet = sheetFrom(snap(), NOW);
    const off = withSync(sheet, false);
    const back = withSync(off, true);
    expect(back.ddb.sync).toBeTrue();
    const p = pendingOf({ snap: snap({ level: '6', ac: '16' }), at: T + 60_000, name: 'RenderedRoll' }, back.ddb)!;
    const after = applySnapshot(back, p.snap, new Date(p.at).toISOString());
    expect(after.system.attributes.ac.value).toBe(16);
    expect(after.ddb.level).toBe(6);
  });
});

describe('D&D Beyond refresh strings', () => {
  it('has every refresh word in English and Italian, with the same placeholders', () => {
    const keys = Object.keys(DDB_EN).filter((k) => /^ddb\.(k\.|kind\.|refresh|wait|last|listen|notListen|whole|partial|updated|now|unchanged|timeout|check|noteRefresh)/.test(k));
    expect(keys.length).toBeGreaterThan(30);
    const ph = (s: string) => (s.match(/\{\w+\}/g) || []).sort().join();
    for (const k of keys) expect(ph(DDB_IT[k] || '')).withContext(k).toBe(ph(DDB_EN[k]));
  });
});
