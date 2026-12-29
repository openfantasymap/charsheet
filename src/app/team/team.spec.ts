import { readFileSync } from 'node:fs';
import { setLang } from '../i18n/i18n';
import { formatMessage } from '../i18n/format';
import { clampDice, minDiceOf, plan2d20, preselect, resolveGroups, words } from '../roll-2d20';
import { getPath } from '../field-path';
import { blankFrom } from '../essential';
import {
  clampTrack, kindLabel, kindOf, patchPath, PatchQueue, pathLabel, pathsText, rosterOf, sendable, stationPath, teamCheck,
  teamKinds, teamOf, tracksOf,
} from './team';
import { TEAM_EN, TEAM_IT } from './team-strings';
import { clampPool, diceThrown, isPoolRoll, judgePool, poolOptions, stationKey } from './team-pool';
import { evaluate } from '../roll-eval';
import { usesEssential } from '../essential';

const T = 'src/assets/templates/';
const rulesOf = (s: string) => JSON.parse(readFileSync(`${T}${s}/rules.json`, 'utf8'));
const html = (s: string) => readFileSync(`${T}${s}/starship/sheet.html`, 'utf8');
const css = (s: string) => readFileSync(`${T}${s}/starship/sheet.css`, 'utf8');
const systems = JSON.parse(readFileSync(`${T}systems.json`, 'utf8'));

describe('team sheets: the STA starship', () => {
  for (const ed of ['sta1e', 'sta2e']) {
    const rules = rulesOf(ed);
    const kind = kindOf(rules, 'starship')!;
    const page = html(ed);

    it(`${ed}: names its starship kind, with a sheet, and keeps it out of "New character"`, () => {
      expect(teamKinds(rules).map((k) => k.id)).toEqual(['starship']);
      const sys = systems.find((s: any) => s.id === ed);
      expect(sys.teams).toEqual(['starship']);
      expect(sys.sheets).toEqual(['character']);
      setLang('it', false);
      expect(kindLabel(kind, 'starship')).toBe('Astronave');
      setLang('en', false);
      expect(kindLabel(kind, 'starship')).toBe('Starship');
      expect(kind.icon).toBe('rocket_launch');
    });

    it(`${ed}: rolls System + Department, one die by default`, () => {
      const pick = kind.roll!.pick!;
      expect(kind.roll!.mode).toBe('2d20');
      expect(minDiceOf(pick)).toBe(1);
      expect(pick.dice).toBe(1);
      const sheet = { system: { systems: { sensors: { value: '9' } }, departments: { science: { value: 3 } } } };
      const groups = resolveGroups(pick, (p) => getPath(sheet, p), 'en');
      expect(groups.map((g) => g.id)).toEqual(['system', 'department']);
      expect(groups.map((g) => g.items.length)).toEqual([6, 6]);
      expect(groups[1].skill).toBeTrue();
      expect(groups[0].items.find((r) => r.key === 'sensors')!.value).toBe(9);
      // the rollable clicked (a System) is picked; the Department is the player's
      expect(preselect(groups, ['system.systems.sensors.value'])).toEqual({ system: 'sensors' });
      const plan = plan2d20(9, 3, { dice: pick.dice, minDice: pick.minDice, maxDice: pick.maxDice });
      expect(plan.dice).toBe(1);
      expect(plan.target).toBe(12);
      // every rollable on the sheet is one of the pick's ratings
      const fields = [...page.matchAll(/<charsheet-rollable[^>]*field="([^"]+)"/g)].map((m) => m[1]);
      expect(fields.length).toBe(12);
      const ats = groups.flatMap((g) => g.items.map((r) => r.at));
      for (const f of fields) expect(ats).withContext(f).toContain(f);
    });

    it(`${ed}: a new ship starts from its blank.json (the sheet's fields, five breach boxes)`, () => {
      const blank = JSON.parse(readFileSync(`${T}${ed}/starship/blank.json`, 'utf8'));
      const s = blankFrom(blank, 'Lantern', ed, 'starship');
      expect([s.name, s.game, s.type, '_about' in s]).toEqual(['Lantern', ed, 'starship', false]);
      expect(s.system.breachboxes).toBe(5);
      const leaves: string[] = [];
      const walk = (o: any, pre: string) => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') walk(v, `${pre}${k}.`); else leaves.push(`${pre}${k}`); } };
      walk(s.system, 'system.');
      for (const f of leaves) expect(page).withContext(f).toContain(`field="${f}"`);
      expect(tracksOf(kind, s, 'en').find((x) => x.id === 'tracks.breaches.sensors')!.max).toBe(5);
    });

    it(`${ed}: its tracks are on its sheet`, () => {
      for (const s of kind.slots) {
        expect(page).withContext(s.id).toContain(`field="${s.at['aotm']}"`);
      }
      expect(kind.slots.some((s) => s.id === 'tracks.power')).toBe(ed === 'sta1e');
      expect(page.includes('system.power.')).toBe(ed === 'sta1e');
    });

    it(`${ed}: field names and numbers only, in both languages, with no trade dress`, () => {
      // every visible label comes as an English/Italian pair
      expect((page.match(/class="l-en"/g) || []).length).toBe((page.match(/class="l-it"/g) || []).length);
      // no rulebook words, logos, art or ad-like class names
      expect(page).not.toMatch(/<img|<svg|url\(|Starfleet|Federation|LCARS|Modiphius|Paramount|\bdelta\b/i);
      expect(page + css(ed)).not.toMatch(/class="[^"]*\b(ad|ads|banner|sponsor)\b|[.-]ad[-\s{.]|\bads?-|banner|sponsor/);
      expect(css(ed)).not.toMatch(/url\(/);
      expect(css(ed)).toMatch(/@media screen \{\s*\n\s*:scope\.sheet-dark/);
    });
  }
});

describe('team sheets: tracks', () => {
  const kind = kindOf(rulesOf('sta1e'), 'starship')!;
  it('reads values and maxima, and keeps a change within them', () => {
    const sheet = { system: { shields: { value: 9, max: '14' }, systems: { sensors: { breaches: 2 } }, breachboxes: 4, reservepower: true } };
    const tr = tracksOf(kind, sheet, 'en');
    const shields = tr.find((x) => x.id === 'tracks.shields')!;
    expect([shields.value, shields.max, shields.label]).toEqual([9, 14, 'Shields']);
    expect(clampTrack(shields, 20)).toBe(14);
    expect(clampTrack(shields, -3)).toBe(0);
    const breach = tr.find((x) => x.id === 'tracks.breaches.sensors')!;
    expect([breach.value, breach.max]).toEqual([2, 4]);
    const comms = tr.find((x) => x.id === 'tracks.breaches.communications')!;
    expect([comms.value, comms.max]).toEqual([0, 4]);
    expect(tr.find((x) => x.id === 'flags.reservepower')!.on).toBeTrue();
    // no maximum typed: the slot's own (5 breaches), or none
    const bare = tracksOf(kind, { system: {} }, 'it');
    expect(bare.find((x) => x.id === 'tracks.breaches.engines')!.max).toBe(5);
    expect(bare.find((x) => x.id === 'tracks.shields')!.max).toBeNull();
    expect(bare.find((x) => x.id === 'tracks.shields')!.label).toBe('Scudi');
  });
});

describe('team sheets: saving path by path', () => {
  it('sends plain paths, the list for a typed item path, never the locked ones', () => {
    const sheet = { system: { a: 1 }, items: [{ type: 'talent', name: 'x' }], attribs: [] };
    expect(patchPath(sheet, 'system.shields.value')).toBe('system.shields.value');
    expect(patchPath(sheet, 'items.talent.name')).toBe('items');
    expect(patchPath(sheet, 'items.0.name')).toBe('items.0.name');
    expect(patchPath(sheet, '@stress')).toBe('attribs');
    for (const p of ['type', 'game', 'aotm', 'sheet', '_stats.systemId', 'a..b', 'a b', 'x'.repeat(201)]) expect(sendable(p)).withContext(p).toBeFalse();
    expect(sendable('system.roster.0b3c-uuid.station')).toBeTrue();
  });

  it('collects changes, takes them as a PATCH body, gives them back after a failure', () => {
    const q = new PatchQueue();
    const sheet: any = { system: { shields: { value: 3 }, notes: 'hi' }, items: [{ type: 'talent', name: 'x' }] };
    q.add(sheet, 'system.shields.value');
    q.add(sheet, 'system.notes');
    q.add(sheet, 'type');                 // locked: dropped
    q.add(sheet, 'items.talent.name');    // the whole list
    expect(q.size).toBe(3);
    sheet.system.shields.value = 4;       // the value sent is the sheet's at save time
    const body = q.take(sheet)!;
    expect(body.set).toEqual({ items: [{ type: 'talent', name: 'x' }], 'system.notes': 'hi', 'system.shields.value': 4 });
    expect(q.size).toBe(0);
    expect(q.take(sheet)).toBeNull();
    q.giveBack(body);
    expect(q.size).toBe(3);
    // a path inside another one goes with it
    const q2 = new PatchQueue();
    q2.add(sheet, 'system.shields.value');
    q2.add(sheet, 'system.shields');
    expect(Object.keys(q2.take(sheet)!.set)).toEqual(['system.shields']);
    // at most 64 at a time
    const q3 = new PatchQueue();
    for (let i = 0; i < 70; i++) q3.add({}, `system.k${i}`);
    expect(Object.keys(q3.take({})!.set).length).toBe(64);
    expect(q3.size).toBe(6);
  });
});

describe('team sheets: words', () => {
  const kind = kindOf(rulesOf('sta2e'), 'starship')!;
  it('names a changed path by its track or rating, else its last steps', () => {
    expect(pathLabel('system.shields.value', kind, 'en')).toBe('Shields');
    expect(pathLabel('system.systems.sensors.value', kind, 'en')).toBe('System: Sensors');
    expect(pathLabel('system.departments.conn.value', kind, 'it')).toBe('Reparto: Timone');
    expect(pathLabel('system.shipweapons.w1.damage', kind, 'en')).toBe('Weapons');
    expect(pathLabel('system.designation', kind, 'it')).toBe('Registro');
    expect(pathLabel('system.unknown_thing.x', kind, 'en')).toBe('unknown thing › x');
    setLang('en', false);
    expect(pathLabel('system.roster.c1.station', kind, 'en', { c1: 'Lt. Vale' })).toBe('the station of Lt. Vale');
    setLang('en', false);
    expect(pathsText(['system.shields.value', 'system.shields.max', 'system.notes', 'system.cargo', 'system.refit'], kind, 'en'))
      .toBe('Shields, Notes, Cargo and 1 more');
  });

  it('has every key in both languages, each formatting', () => {
    expect(Object.keys(TEAM_EN).filter((k) => !(k in TEAM_IT))).toEqual([]);
    expect(Object.keys(TEAM_IT).filter((k) => !(k in TEAM_EN))).toEqual([]);
    for (const [l, d] of Object.entries({ en: TEAM_EN, it: TEAM_IT })) {
      for (const [k, m] of Object.entries(d)) {
        const out = formatMessage(m, { n: 2, name: 'X', kind: 'K', party: 'P', all: 'yes', who: 'W', when: 'now', what: 'w', whom: 'Y', list: 'L', a: 'A', b: 'B', why: 'Z', roll: 'R' }, l);
        expect(`${k}: ${/[{}]/.test(out) ? out : 'ok'}`).toBe(`${k}: ok`);
        if (l === 'it') expect(m).withContext(k).not.toMatch(/'/);
      }
    }
  });
});

describe('team sheets: the crew and the table', () => {
  it('lists the seats with their stations', () => {
    const seats = [{ character: 'c1', name: 'Vale', player_name: 'Ana', mine: true }, { character: 'bad id!', name: 'x' }, { character: 'c2', name: 'Roe', player_name: 'Bo' }];
    const sheet = { system: { roster: { c1: { station: 'Helm' } } } };
    expect(rosterOf(seats, sheet)).toEqual([
      { cid: 'c1', name: 'Vale', player: 'Ana', mine: true, station: 'Helm', path: stationPath('c1') },
      { cid: 'c2', name: 'Roe', player: 'Bo', mine: false, station: '', path: 'system.roster.c2.station' },
    ]);
  });

  it('asks the table with a check Tabula takes (a slot and a label), and finds the sheet in it', () => {
    const id = '7f1c2d3e-aaaa-4bbb-8ccc-0123456789ab';
    const check = teamCheck({ id }, 'USS Lantern: System + Department');
    expect(Object.keys(check).sort()).toEqual(['label', 'slot']);
    // Tabula's slotId (common.schema.json)
    expect(check.slot).toMatch(/^[a-z][a-z0-9_-]{0,63}(\.[a-z0-9][a-z0-9_-]{0,63})?$/);
    expect(teamOf(check)).toBe(id);
    expect(teamOf({ slot: 'roll.science' })).toBe('');
    expect(teamOf({ slot: 'team.' })).toBe('');
  });

  it('lets a ship roll one die, and everything else still two', () => {
    expect(clampDice(1)).toBe(2);
    expect(clampDice(1, 5, 1)).toBe(1);
    expect(clampDice(0, 5, 1)).toBe(1);
    expect(clampDice(9, 5, 1)).toBe(5);
    expect(plan2d20(1, 1, {}).dice).toBe(2);
    expect(plan2d20(1, 1, { minDice: 1 }).dice).toBe(1);
    expect(minDiceOf({})).toBe(2);
  });
});

// ------------------------------------------------------------------ the Coriolis ship and the FitD crew

const kindHtml = (s: string, k: string) => readFileSync(`${T}${s}/${k}/sheet.html`, 'utf8');
const kindCss = (s: string, k: string) => readFileSync(`${T}${s}/${k}/sheet.css`, 'utf8');
const blankOf = (s: string, k: string) => JSON.parse(readFileSync(`${T}${s}/${k}/blank.json`, 'utf8'));
const leavesOf = (o: any, pre = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? leavesOf(v, `${pre}${k}.`) : [`${pre}${k}`]));
const rollablesOf = (page: string) => [...page.matchAll(/<charsheet-rollable[^>]*pool="([^"]+)"[^>]*>/g)].map((m) => m[1]);

/** What every team sheet promises: its blank's fields on the page, its tracks too, EN/IT pairs, no trade dress. */
function sheetPromises(sys: string, k: string, banned: RegExp) {
  const kind = kindOf(rulesOf(sys), k)!;
  const page = kindHtml(sys, k);
  const css = kindCss(sys, k);
  const s = blankFrom(blankOf(sys, k), 'Test', sys, k);
  expect([s.name, s.game, s.type, '_about' in s]).toEqual(['Test', sys, k, false]);
  for (const f of leavesOf(s.system, 'system.')) expect(page).withContext(`${sys}/${k} ${f}`).toContain(`field="${f}"`);
  for (const sl of kind.slots) expect(page).withContext(`${sys}/${k} ${sl.id}`).toContain(`field="${sl.at['aotm']}"`);
  expect((page.match(/class="l-en"/g) || []).length).toBe((page.match(/class="l-it"/g) || []).length);
  expect(page).not.toMatch(/<img|<svg|url\(/i);
  expect(page).not.toMatch(banned);
  expect(page + css).not.toMatch(/class="[^"]*\b(ad|ads|banner|sponsor)\b|[.-]ad[-\s{.]|\bads?-|banner|sponsor/);
  expect(css).not.toMatch(/url\(/);
  expect(css).toMatch(/@media screen \{\s*\n\s*:scope\.sheet-dark/);
  expect(rulesOf(sys).sheetDark).toBe('tuned');
  // every pool the sheet rolls is a sum of the blank's own fields
  for (const pool of rollablesOf(page)) for (const term of pool.split(/\s+[+-]\s+/)) expect(leavesOf(s.system, 'system.')).withContext(pool).toContain(term);
  return { kind, page, sheet: s };
}

describe('team sheets: the Coriolis ship', () => {
  const rules = rulesOf('coriolis2e');
  const kind = kindOf(rules, 'ship')!;

  it('is the only Coriolis, names its ship kind, and its characters keep the essential sheet', () => {
    expect(systems.filter((s: any) => /coriolis/i.test(s.id + s.name)).map((s: any) => s.id)).toEqual(['coriolis2e']);
    const sys = systems.find((s: any) => s.id === 'coriolis2e');
    expect(sys.sheets).toEqual([]);
    expect(sys.teams).toEqual(['ship']);
    expect(kindLabel(kind, 'ship', 'it')).toBe('Nave');
    // the ship has its own template; a character of the same game the essential sheet
    expect(usesEssential('coriolis2e', systems, { type: 'ship', system: {} })).toBeFalse();
    expect(usesEssential('coriolis2e', systems, { type: 'character', system: {} })).toBeTrue();
    expect(usesEssential('sta2e', systems, { type: 'starship' })).toBeFalse();
  });

  it('keeps its promises: fields, tracks, both languages, no rulebook text or trade dress', () => {
    const { page } = sheetPromises('coriolis2e', 'ship', /Free League|Fria Ligan|Third Horizon|\bIcons\b|Kuan|Zenith|Firstcome|Coriolis/);
    expect(rollablesOf(page).length).toBe(5);
  });

  it('rolls a post’s dice plus the ship’s bonus, counting sixes', () => {
    const r = kind.roll!;
    expect(r.mode).toBe('pool');
    expect(r['threshold']).toBe(6);
    expect(isPoolRoll(r)).toBeTrue();
    expect(r.choose!.map((c) => c.key)).toEqual(kind.stations!.map((s) => s.key));
    const sheet = { system: { positions: { pilot: { dice: '4', mod: '+2' }, gunner: { dice: '3', mod: '-1' }, captain: { dice: '', mod: '' } } } };
    const opts = poolOptions(r, sheet, 'it');
    expect(opts.find((o) => o.key === 'pilot')).toEqual({ key: 'pilot', label: 'Pilota', dice: 6, parts: '4 + 2' });
    expect(opts.find((o) => o.key === 'gunner')!.parts).toBe('3 − 1');
    expect(opts.find((o) => o.key === 'gunner')!.dice).toBe(2);
    expect(opts.find((o) => o.key === 'captain')!.dice).toBe(0);
    const j = judgePool(r as any, [6, 2, 6, 5], 4);
    expect([j.value, j.read, j.outcome, j.dice]).toEqual([2, 'successes', 'success', '4d6']);
    expect(judgePool(r as any, [1, 2], 2).outcome).toBe('failure');
    // the sheet's own roll buttons judge the same way
    expect(evaluate(r as any, { rolls: [{ value: 6 }, { value: 6 }, { value: 3 }] }, 3).successes).toBe(2);
    expect(diceThrown(r as any, 0)).toBe(1);
    expect(clampPool(40)).toBe(12);
  });

  it('finds a crew member’s post in either language, keeps other words as they are', () => {
    expect(stationKey(kind, 'Pilot')).toBe('pilot');
    expect(stationKey(kind, ' operatore ai sensori ')).toBe('sensors');
    expect(stationKey(kind, 'Cook')).toBe('');
    expect(stationKey(kind, '')).toBe('');
    expect(stationKey(undefined, 'Pilot')).toBe('');
  });

  it('names its changes and tracks', () => {
    expect(pathLabel('system.modules.m3.energy', kind, 'en')).toBe('Modules');
    expect(pathLabel('system.positions.pilot.dice', kind, 'it')).toBe('Postazione: Pilota');
    expect(pathLabel('system.hull.value', kind, 'en')).toBe('Hull');
    const s = blankFrom(blankOf('coriolis2e', 'ship'), 'Kite', 'coriolis2e', 'ship');
    s.system.hull.max = '6';
    s.system.hull.value = 4;
    const hull = tracksOf(kind, s, 'en').find((x) => x.id === 'tracks.hull')!;
    expect([hull.value, hull.max]).toEqual([4, 6]);
    expect(clampTrack(hull, 9)).toBe(6);
  });
});

describe('team sheets: the Forged in the Dark crew', () => {
  for (const sys of ['bitd', 'nocturne']) {
    const rules = rulesOf(sys);
    const kind = kindOf(rules, 'crew')!;

    it(`${sys}: names its crew kind, beside its character sheet`, () => {
      const s = systems.find((x: any) => x.id === sys);
      expect(s.teams).toEqual(['crew']);
      expect(s.sheets).toEqual(['character']);
      expect(kindLabel(kind, 'crew', 'it')).toBe('Banda');
      expect(words(kind.roster!.station, 'en')).toBe('Role');
    });

    it(`${sys}: keeps its promises: fields, tracks, both languages, no rulebook text or trade dress`, () => {
      const { page } = sheetPromises(sys, 'crew', /Duskwall|Doskvol|Evil Hat|<img/i);
      // tier, wanted and the four cohorts roll
      expect(rollablesOf(page)).toEqual(['system.tier', 'system.wanted', 'system.cohorts.h1.quality', 'system.cohorts.h2.quality', 'system.cohorts.h3.quality', 'system.cohorts.h4.quality']);
      // Blades' upgrade names on its own sheet (from its SRD, with the credit), the party's own on Nocturne's
      expect(page.includes('system.upgrades.carriage')).toBe(sys === 'bitd');
      expect(page.includes('One Seven Design')).toBe(sys === 'bitd');
      expect((page.match(/system\.claims\.c\d+\.taken/g) || []).length).toBe(15);
    });

    it(`${sys}: rolls the highest die, two dice keeping the lowest at 0`, () => {
      const r = kind.roll! as any;
      expect(r.mode).toBe('highest');
      expect(isPoolRoll(r)).toBeTrue();
      expect(judgePool(r, [2, 6, 4], 3)).toEqual({ dice: '3d6', results: [2, 6, 4], value: 6, total: 6, read: 'fitd', critical: false, outcome: 'success' });
      expect(judgePool(r, [5, 6, 6], 3).outcome).toBe('critical');
      expect(judgePool(r, [5, 1], 0)).toEqual(jasmine.objectContaining({ value: 1, outcome: 'failure' }));
      expect(judgePool(r, [4], 1).outcome).toBe('partial');
      expect(diceThrown(r, 0)).toBe(2);
      expect(diceThrown(r, 3)).toBe(3);
      const opts = poolOptions(r, { system: { tier: 2, wanted: 0, cohorts: { h1: { name: 'The Wharf Rats', quality: '3' } } } }, 'en');
      // a cohort with no name yet is left out
      expect(opts).toEqual([
        { key: 'tier', label: 'Tier (fortune roll)', dice: 2 },
        { key: 'wanted', label: 'Wanted level (entanglements)', dice: 0 },
        { key: 'h1', label: 'The Wharf Rats · Cohort 1: quality', dice: 3 },
      ]);
      // the same rule as the system's characters
      expect({ ...r, name: undefined, intro: undefined, choose: undefined }).toEqual({ ...rules.rules.roll.default, name: undefined, intro: undefined, choose: undefined });
    });
  }

  it('bitd: credits the SRD as its licence asks, on the sheets and in the wizard', () => {
    const credit = 'This work is based on Blades in the Dark (found at http://www.bladesinthedark.com/), product of One Seven Design, developed and authored by John Harper, and licensed for our use under the Creative Commons Attribution 3.0 Unported license (http://creativecommons.org/licenses/by/3.0/).';
    const plain = (h: string) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    for (const k of ['character', 'crew']) expect(plain(kindHtml('bitd', k))).withContext(k).toContain(credit);
    const cc = JSON.parse(readFileSync(`${T}bitd/character/creation.json`, 'utf8'));
    expect(cc.credit.map((c: any) => c.text).join('')).toContain(credit);
    expect(cc.credit.filter((c: any) => c.href).map((c: any) => c.href)).toEqual(['http://www.bladesinthedark.com/', 'http://creativecommons.org/licenses/by/3.0/']);
    expect(readFileSync(`${T}bitd/LICENSE.md`, 'utf8').replace(/\s*\n>?\s*/g, ' ')).toContain(credit);
  });

  it('snv has no crew sheet (its crew is a ship)', () => {
    expect(systems.find((x: any) => x.id === 'snv').teams).toBeUndefined();
  });
});
