import { readFileSync } from 'node:fs';
import { setLang } from '../i18n/i18n';
import { formatMessage } from '../i18n/format';
import { clampDice, minDiceOf, plan2d20, preselect, resolveGroups } from '../roll-2d20';
import { getPath } from '../field-path';
import { blankFrom } from '../essential';
import {
  clampTrack, kindLabel, kindOf, patchPath, PatchQueue, pathLabel, pathsText, rosterOf, sendable, stationPath, teamCheck,
  teamKinds, teamOf, tracksOf,
} from './team';
import { TEAM_EN, TEAM_IT } from './team-strings';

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
        const out = formatMessage(m, { n: 2, name: 'X', kind: 'K', party: 'P', all: 'yes', who: 'W', when: 'now', what: 'w', whom: 'Y', list: 'L', a: 'A', b: 'B', why: 'Z' }, l);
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
