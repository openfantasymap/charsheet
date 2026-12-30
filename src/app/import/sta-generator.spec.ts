import { decodeLink, fromStaGenerator, isStaGeneratorFoundry, isStaGeneratorRoll20, linkCode, linkInNotes, qualitiesText, staEdition } from './sta-generator';

// Invented sheets in the shapes the STA generator (sta.bcholmes.org) writes: its "Export for VTT ›
// Foundry VTT" file (vtt/foundryVttExporter.ts) and its share link (helpers/marshaller.ts). The
// names and numbers are made up; the descriptions stand in for its rulebook text.

const RULEBOOK = '<p>Rulebook words the generator fills in from its tables.</p>';
const stats = { systemId: 'sta', systemVersion: '2.4.2', coreVersion: '10.291', createdTime: 1, modifiedTime: 1, lastModifiedBy: 'x' };
const flags = { exportSource: { world: 'sta-bcholmes-org', system: 'sta', coreVersion: '10.291', systemVersion: '2.4.2' } };
const own = { default: 0, xuN9JpdcyRd60ZEJ: 3 };
const fItem = (name: string, type: string, system: any) => ({ name, type, img: 'systems/sta/assets/icons/x.svg', system, effects: [], folder: null, sort: 0, ownership: own, flags: {}, _stats: stats });
const talent = (name: string, typeenum = 'general') => fItem(name, 'talent', { description: RULEBOOK, talenttype: { typeenum, description: 'Requirement words', minimum: 0 } });

/** A share link's code: JSON, zlib-deflated, base64url without padding (as js-base64's fromUint8Array(…, true)). */
async function encode(json: any): Promise<string> {
  const stream = new Blob([JSON.stringify(json)]).stream().pipeThrough(new CompressionStream('deflate'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const linkJson = (version: number) => ({
  stereotype: 'mainCharacter', type: 'Starfleet', era: 'NextGeneration', name: 'Tavi Orrin', version,
  species: { primary: 'Bajoran', stats: ['Control', 'Insight', 'Presence'] },
  finish: { attributes: [], disciplines: [], talent: { name: 'Custom', customTalentName: 'Steady Hands', customTalentDescription: 'Tavi never drops a spanner.' } },
  improvements: [], image: null,
});

async function character(version: 1 | 2, { link = true, weapons2e = version === 2 } = {}) {
  const code = await encode(linkJson(version));
  return {
    name: 'Tavi Orrin', type: 'character', img: 'icons/svg/mystery-man.svg',
    system: {
      notes: '<p>Grew up on a <strong>freighter</strong> &amp; never sits still.</p>' + (link ? `<p><a href="https://sta.bcholmes.org/view?s=${code}">Original sheet.</a></p>` : ''),
      assignment: 'U.S.S. Calloway', characterrole: 'Chief Engineer',
      attributes: { control: { label: 'l', value: '10', selected: false }, daring: { value: '9' }, fitness: { value: '8' }, insight: { value: '11' }, presence: { value: '7' }, reason: { value: '10' } },
      disciplines: { command: { value: '2' }, conn: { value: '3' }, security: { value: '1' }, engineering: { value: '5' }, science: { value: '4' }, medicine: { value: '2' } },
      careerevents: 'An event, Another event', careerpath: 'Starfleet / Operations', determination: { value: 1, max: 3 },
      experience: 'Experienced', milestones: '', pastimes: 'Kites', pronouns: 'she/her', rank: 'Lieutenant', reputation: 10,
      stress: { value: 8, max: 8 }, traits: '', environment: 'Homeworld', species: 'Bajoran', upbringing: 'Something (Accepted)',
    },
    items: [
      fItem('Fix it first, ask later', 'value', { description: '', used: false }),
      fItem('Warp Field Mechanics', 'focus', { description: '' }),
      fItem('Improvisation', 'focus', { description: '' }),
      fItem('Bajoran', 'trait', { description: '', quantity: 1 }),
      fItem('Tricorder', 'item', { description: '', quantity: 1, opportunity: 0, escalation: 0 }),
      fItem('Padded Jacket', 'armor', { description: '', quantity: 1, protection: 1 }),
      talent('Chief Engineer'),
      talent('A Department Talent', 'Engineering'),
      talent('Bold (Engineering) [x2]'),
      fItem('Steady Hands', 'talent', { description: '<p>Tavi never drops a spanner.</p>', talenttype: { typeenum: 'general', description: '', minimum: 0 } }),
      ...(version === 2 ? [talent('Something (Species Ability)', 'Species')] : []),
      fItem('Phaser Type-2', weapons2e ? 'characterweapon2e' : 'characterweapon', { description: '', damage: 3, severity: 3, range: 'Ranged', hands: 1, qualities: { charge: true, deadly: false, stun: true, piercingx: 0, viciousx: 1, opportunity: 0 }, opportunity: null, escalation: null }),
    ],
    effects: [], flags, _stats: stats,
  };
}

const sysBlock = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { label: 'sta.actor.starship.x.' + k, value: '' + v, selected: false }]));
const swpn = (name: string, damage: number, range: string, q: any = {}) => fItem(name, 'starshipweapon', { description: '', damage, range, qualities: { area: false, spread: false, piercingx: 0, viciousx: 0, hiddenx: 0, versatilex: 0, ...q }, opportunity: null, escalation: null });
const swpn2 = (name: string, damage: number, range: string, kind: 'energy' | 'torpedo', q: any = {}) => fItem(name, 'starshipweapon2e', { damage, range, includescale: kind, description: '', opportunity: 0, escalation: 0, qualities: { energy: kind === 'energy', torpedo: kind === 'torpedo', area: false, versatilex: 0, ...q } });

/** A starship: Structure 9, Security 3, Scale 4. 1e Shields 12, Resistance 4; 2e Shields 16, Resistance 2 + 2 = 4. */
function ship(version: 1 | 2, { twins = true, extraTalents = 0 } = {}) {
  const v2 = version === 2;
  return {
    name: 'U.S.S. Calloway', type: 'starship', img: 'systems/sta/assets/icons/ship_icon.png',
    system: {
      notes: '', crew: { value: 4, max: 4 },
      departments: sysBlock({ command: 2, conn: 2, security: 3, engineering: 3, science: 2, medicine: 1 }),
      designation: 'NCC-71999', missionprofile: 'Pathfinder and Reconnaissance Operations', power: { value: 10, max: 10 }, refit: 'Sensors, Engines',
      resistance: 4, scale: 4, shields: { value: v2 ? 16 : 12, max: v2 ? 16 : 12 }, servicedate: 2369, spaceframe: 'Invented-class',
      systems: sysBlock({ communications: 8, computers: 9, engines: 10, sensors: 10, structure: 9, weapons: 8 }),
      traits: ['Federation Starship', 'Fast'],
    },
    items: [
      talent('Improved Warp Drive'), talent('Advanced Sensor Suites'),
      ...Array.from({ length: extraTalents }, (_, i) => talent('Extra Talent ' + (i + 1))),
      swpn('Phaser Arrays', v2 ? 6 : 9, 'medium', { area: false, versatilex: 2 }),
      ...(v2 && twins ? [swpn2('Phaser Arrays', 6, 'medium', 'energy', { versatilex: 2 })] : []),
      swpn('Photon Torpedoes', v2 ? 4 : 6, 'long', { highyield: true }),
      ...(v2 && twins ? [swpn2('Photon Torpedoes', 4, 'long', 'torpedo', { highyield: true })] : []),
      swpn('Tractor Beam', 3, 'close'),
    ],
    effects: [], flags, _stats: stats,
  };
}

describe('STA generator import', () => {
  it('recognises the generator’s Foundry and Roll20 files, and nothing else', async () => {
    expect(isStaGeneratorFoundry(await character(2))).toBeTrue();
    expect(isStaGeneratorFoundry(ship(1))).toBeTrue();
    expect(isStaGeneratorFoundry({ name: 'x', type: 'character', system: {}, _stats: stats })).toBeFalse(); // another Foundry STA actor
    expect(isStaGeneratorFoundry({ ...ship(1), game: 'sta1e' })).toBeFalse();
    const r20 = { schema_version: 3, type: 'character', character: { name: 'x', attribs: ['control', 'daring', 'fitness', 'insight', 'presence', 'reason', 'command'].map((name) => ({ name, current: 9, max: '' })) } };
    expect(isStaGeneratorRoll20(r20)).toBeTrue();
    expect(isStaGeneratorRoll20({ schema_version: 3, character: { attribs: [{ name: 'sheet_type', current: 'starship' }] } })).toBeTrue();
    expect(isStaGeneratorRoll20({ schema_version: 3, character: { attribs: [{ name: 'hp', current: 3 }] } })).toBeFalse();
    expect(isStaGeneratorRoll20({ name: 'x', attribs: [] })).toBeFalse();
  });

  it('reads the generator’s link (the URL or its code alone)', async () => {
    const code = await encode(linkJson(2));
    expect(linkCode(`https://sta.bcholmes.org/view?s=${code}`)).toBe(code);
    expect(linkCode(code)).toBe(code);
    expect(linkCode('hello')).toBe('');
    expect((await decodeLink(code))?.version).toBe(2);
    expect(await decodeLink('not-a-link-at-all-really')).toBeUndefined();
    expect(linkInNotes(await character(1))).not.toBe('');
    expect(linkInNotes(await character(1, { link: false }))).toBe('');
  });

  it('tells the edition: the link, the 2e item types, the ship’s Shields and Resistance', async () => {
    const c1 = await character(1), c2 = await character(2);
    expect(staEdition(c1, await decodeLink(linkInNotes(c1)))).toBe(1);
    expect(staEdition(c2, await decodeLink(linkInNotes(c2)))).toBe(2);
    expect(staEdition(await character(2, { link: false }))).toBe(2); // characterweapon2e, species ability
    expect(staEdition(await character(1, { link: false }))).toBeUndefined();
    expect(staEdition(ship(2))).toBe(2); // starshipweapon2e
    expect(staEdition(ship(2, { twins: false }))).toBe(2); // Shields = Structure + Security + Scale
    expect(staEdition(ship(1))).toBe(1); // Shields = Structure + Security, Resistance = Scale
    const odd = ship(1); odd.system.shields = { value: 3, max: 3 }; odd.system.resistance = 1;
    expect(staEdition(odd)).toBeUndefined();
  });

  it('a 2e character: numbers and names, no rulebook text, the custom talent’s own words', async () => {
    const r = (await fromStaGenerator(await character(2)))!;
    expect(r.edition).toBe(2);
    expect(r.detected).toBeTrue();
    expect(r.kind).toBe('character');
    const c = r.sheet;
    expect(c.game).toBe('sta2e');
    expect(c.type).toBe('character');
    expect(c.name).toBe('Tavi Orrin');
    expect(c.system.attributes.insight.value).toBe(11);
    expect(c.system.disciplines.engineering.value).toBe(5);
    expect(c.system.stress).toEqual({ value: 8, max: 8 });
    expect(c.system.determination).toEqual({ value: 1, max: 3 });
    expect(c.system.assignment).toBe('Chief Engineer, U.S.S. Calloway');
    expect(c.system.traits).toBe('Bajoran');
    expect(c.system.notes).toBe('Grew up on a freighter & never sits still.');
    expect(c._source.link).toMatch(/^https:\/\/sta\.bcholmes\.org\/view\?s=/);
    const of = (t: string) => c.items.filter((i: any) => i.type === t).map((i: any) => i.name);
    expect(of('value')).toEqual(['Fix it first, ask later']);
    expect(of('focus')).toEqual(['Warp Field Mechanics', 'Improvisation']);
    expect(of('talent')).toEqual(['Chief Engineer', 'A Department Talent', 'Bold (Engineering) [x2]', 'Steady Hands', 'Something (Species Ability)']);
    expect(of('item')).toEqual(['Tricorder', 'Padded Jacket']);
    expect(of('characterweapon')).toEqual(['Phaser Type-2']);
    const text = JSON.stringify(c);
    expect(text).not.toContain('Rulebook words');
    expect(text).not.toContain('Requirement words');
    expect(text).not.toContain('systems/sta/');
    expect(text).not.toContain('mystery-man');
    expect(c.items.find((i: any) => i.name === 'Steady Hands').system.description).toBe('Tavi never drops a spanner.');
    const w = c.items.find((i: any) => i.type === 'characterweapon');
    expect(w.system.damage).toBe(3);
    expect(w.system.description).toBe('Damage 3 · Ranged · Charge, Stun, Vicious 1');
    expect(c.items.every((i: any) => Object.keys(i).sort().join() === 'name,system,type')).toBeTrue();
  });

  it('a 1e character lands on the 1e sheet; without a link the page’s game decides', async () => {
    expect((await fromStaGenerator(await character(1)))!.sheet.game).toBe('sta1e');
    expect(await fromStaGenerator(await character(1, { link: false }))).toBeUndefined();
    const picked = (await fromStaGenerator(await character(1, { link: false }), 'sta1e'))!;
    expect(picked.sheet.game).toBe('sta1e');
    expect(picked.detected).toBeFalse();
    // the file's own edition wins over the page's
    expect((await fromStaGenerator(await character(1), 'sta2e'))!.sheet.game).toBe('sta1e');
  });

  it('a 2e starship: systems, departments, tracks, weapons in the sheet’s rows, talents by name', async () => {
    const r = (await fromStaGenerator(ship(2)))!;
    expect(r.kind).toBe('starship');
    const s = r.sheet;
    expect(s.game).toBe('sta2e');
    expect(s.type).toBe('starship');
    expect(s.system.systems.sensors).toEqual({ value: 10, breaches: 0 });
    expect(s.system.departments.security.value).toBe(3);
    expect(s.system.scale).toBe(4);
    expect(s.system.shields).toEqual({ value: 16, max: 16 });
    expect(s.system.crew).toEqual({ value: 4, max: 4 });
    expect(s.system.resistance).toBe(4);
    expect(s.system.servicedate).toBe('2369');
    expect(s.system.spaceframe).toBe('Invented-class');
    expect(s.system.refit).toBe('Sensors, Engines');
    expect(s.system.missionprofile).toBe('Pathfinder and Reconnaissance Operations');
    expect(s.system.traits).toBe('Federation Starship, Fast');
    expect(s.system.shipweapons.w1).toEqual({ name: 'Phaser Arrays', type: 'Energy · Medium', damage: 6, qualities: 'Versatile 2' });
    expect(s.system.shipweapons.w2).toEqual({ name: 'Photon Torpedoes', type: 'Torpedo · Long', damage: 4, qualities: 'High Yield' });
    expect(s.system.shipweapons.w3.type).toBe('Tractor · Close');
    expect(s.system.shipweapons.w4).toBeUndefined(); // one row per weapon: the 2e twins don't double them
    expect(s.system.shiptalents.t1).toEqual({ name: 'Improved Warp Drive', notes: '' });
    expect(s.system.shiptalents.t2.name).toBe('Advanced Sensor Suites');
    expect(s.items).toEqual([]);
    expect(JSON.stringify(s)).not.toContain('Rulebook words');
  });

  it('a 1e starship keeps Power; more talents than the sheet’s rows go to its list', async () => {
    const s = (await fromStaGenerator(ship(1, { extraTalents: 8 })))!.sheet;
    expect(s.game).toBe('sta1e');
    expect(s.system.power).toEqual({ value: 10, max: 10 });
    expect(s.system.shields.max).toBe(12);
    expect(s.system.shipweapons.w1.damage).toBe(9);
    expect(s.system.shipweapons.w1.type).toBe('Energy · Medium');
    expect(s.system.shipweapons.w2.type).toBe('Torpedo · Long');
    expect(Object.keys(s.system.shiptalents).length).toBe(8);
    expect(s.items.map((i: any) => i.name)).toEqual(['Extra Talent 7', 'Extra Talent 8']);
    expect(s.items.every((i: any) => i.system.description === '')).toBeTrue();
  });

  it('small craft and stations are starships too', async () => {
    const small = { ...ship(2), type: 'smallcraft' };
    const s = (await fromStaGenerator(small))!.sheet;
    expect(s.type).toBe('starship');
    expect(s.system.notes).toBe('Small craft.');
    const station = { ...ship(1), name: 'Invented Station', system: { ...ship(1).system, traits: 'Starbase, Busy' } };
    expect((await fromStaGenerator(station))!.sheet.system.traits).toBe('Starbase, Busy');
  });

  it('weapon qualities in words', () => {
    expect(qualitiesText({ area: true, highyield: true, piercingx: 2, persistentx: 4, viciousx: 0, energy: true }, ['energy'])).toBe('Area, High Yield, Piercing 2, Persistent 4');
    expect(qualitiesText(null)).toBe('');
  });
});
