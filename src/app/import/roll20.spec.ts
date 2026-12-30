import { readRoll20 } from './roll20';

// Invented Roll20 characters, in the shapes the VTT Enhancement Suite exports (fields only).
const attribs = () => [
  { name: 'strength', current: '14', max: '', id: '-Mabc1' },
  { name: 'hp', current: '9', max: '12', id: '-Mabc2' },
];
const abilities = () => [{ name: 'Swing', description: '', istokenaction: true, action: '/roll 1d20', order: -1 }];

const v1 = () => ({ schema_version: 1, name: 'Wren Atlow', avatar: '', bio: 'a made-up tinker', attribs: attribs() });
const v2 = () => ({ schema_version: 2, oldId: '-Mold', name: 'Wren Atlow', avatar: '', bio: '', gmnotes: '', defaulttoken: '', tags: '', controlledby: '', inplayerjournals: '', attribs: attribs(), abilities: abilities() });
const v3 = () => ({
  schema_version: 3,
  type: 'character',
  character: { oldId: '-Mold', name: 'Wren Atlow', avatar: 'https://example.test/a.png', bio: 'a made-up tinker', gmnotes: '', defaulttoken: '', tags: '[]', controlledby: '', inplayerjournals: '', attribs: attribs(), abilities: abilities() },
});

describe('Roll20 import (VTT Enhancement Suite)', () => {
  it('reads schema versions 1 and 2: the character at the top, kept as it is', () => {
    const a = readRoll20(v1());
    expect(a).toEqual({ ok: true, version: 1, character: v1() });
    const b = readRoll20(v2());
    expect(b?.ok).toBeTrue();
    expect((b as any).version).toBe(2);
    expect((b as any).character).toEqual(v2());
  });

  it('reads the oldest files, without a version', () => {
    const { schema_version, ...old } = v1();
    expect(readRoll20(old)).toEqual({ ok: true, version: null, character: old });
  });

  it('reads schema version 3: the character inside its wrapper, mapped like the older files', () => {
    const r = readRoll20(v3());
    expect(r?.ok).toBeTrue();
    expect((r as any).version).toBe(3);
    const c = (r as any).character;
    expect(c).toEqual(v3().character);
    // the wrapper's fields do not leak into the character (AOTM's own `type` stays unset, as with v1/v2)
    expect(c.type).toBeUndefined();
    expect(c.schema_version).toBeUndefined();
    expect(c.attribs.map((x: any) => x.name)).toEqual(['strength', 'hp']);
  });

  it('accepts the version as a text', () => {
    expect(readRoll20({ ...v3(), schema_version: '3' })?.ok).toBeTrue();
  });

  it('says why a Roll20 file is not a character', () => {
    expect(readRoll20({ schema_version: 3, type: 'handout', handout: { name: 'Map notes', notes: '' } })).toEqual({ ok: false, why: 'handout' });
    expect(readRoll20({ schema_version: 1, type: 'vttes_character_ability_bundle', abilities: abilities() })).toEqual({ ok: false, why: 'bundle', type: 'vttes_character_ability_bundle' });
    expect(readRoll20({ schema_version: 1, type: 'vttes_component_bundle', components: [] })).toEqual({ ok: false, why: 'bundle', type: 'vttes_component_bundle' });
    expect(readRoll20({ schema_version: 3, type: 'jukebox', character: {} })).toEqual({ ok: false, why: 'type', type: 'jukebox' });
    expect(readRoll20({ schema_version: 3, type: 'character', character: { name: 'Cut short' } })).toEqual({ ok: false, why: 'shape', version: '3' });
    expect(readRoll20({ schema_version: 2, name: 'No attributes' })).toEqual({ ok: false, why: 'shape', version: '2' });
  });

  it('names a version it does not know (a newer extension)', () => {
    expect(readRoll20({ ...v3(), schema_version: 4 })).toEqual({ ok: false, why: 'version', version: '4' });
    expect(readRoll20({ ...v1(), schema_version: 0 })).toEqual({ ok: false, why: 'version', version: '0' });
    // the version is shown in a message: never markup, never long
    const r = readRoll20({ ...v3(), schema_version: '<b>99</b>' + 'x'.repeat(80) }) as any;
    expect(r.why).toBe('version');
    expect(r.version).not.toContain('<');
    expect(r.version.length).toBeLessThanOrEqual(40);
  });

  it('leaves alone what is not a Roll20 file', () => {
    expect(readRoll20(null)).toBeNull();
    expect(readRoll20([v1()])).toBeNull();
    expect(readRoll20({ name: 'Foundry actor', type: 'character', system: {}, _stats: { systemId: 'dnd5e' } })).toBeNull();
    expect(readRoll20({ ...v1(), game: 'dnd5e' })).toBeNull();
    expect(readRoll20({ name: 'An AOTM sheet', game: 'bitd', system: {} })).toBeNull();
    expect(readRoll20({ name: 'Something else', schema_version: 7 })).toBeNull();
    // another tool's file with a version and a type of its own; a wrapped character under an old version
    expect(readRoll20({ schema_version: 2, type: 'deck', cards: [] })).toBeNull();
    expect(readRoll20({ schema_version: 1, character: { name: 'Wrapped', attribs: [] } })).toBeNull();
  });
});
