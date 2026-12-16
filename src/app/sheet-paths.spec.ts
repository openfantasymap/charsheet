import { originOf, pathTable, readField, repeatingRows, writeTarget } from './sheet-paths';
import { setPath } from './field-path';
// @ts-ignore: JSON imports are bundled by esbuild (scripts/test-logic.sh)
import blades from '../assets/templates/bitd/rules.json';
// @ts-ignore
import dnd from '../assets/templates/dnd5e/rules.json';

const roll20Blades = () => ({
  name: 'Pell Orrin',
  game: 'bitd',
  attribs: [
    { name: 'playbook', current: 'Cutter', max: '' },
    { name: 'stress', current: '2', max: '9' },
    { name: 'trauma', current: '0', max: '4' },
    { name: 'trauma_reckless', current: '0', max: '' },
    { name: 'trauma_cold', current: 'on', max: '' },
    { name: 'coin', current: '3', max: '' },
    { name: 'playbook_xp', current: '5', max: '' },
    { name: 'repeating_item_-Nq1aB2cD3eF4gH5iJ6_name', current: 'Heavy weapon', max: '' },
    { name: 'repeating_item_-Nq7kL8mN9oP0qR1sT2_name', current: 'Burglary gear', max: '' },
    { name: 'repeating_item_-Nq7kL8mN9oP0qR1sT2_description', current: 'tools', max: '' },
    { name: 'repeating_friend_-Nf2bbbbbbbbbbbbbbb_name', current: 'Quill the Blade', max: '' },
    { name: 'repeating_friend_-Nf2bbbbbbbbbbbbbbb_status', current: 'down', max: '' },
    { name: 'repeating_friend_-Nf2bbbbbbbbbbbbbbb_description', current: 'a duelist', max: '' },
  ],
});

const foundryBlades = () => ({
  name: 'Isra Kell',
  game: 'bitd',
  _stats: { systemId: 'blades-in-the-dark' },
  system: { stress: { value: '5', max: 9 }, coins: '2', trauma: { list: { cold: false } } },
  items: [{ name: 'Lurk', type: 'class', system: {} }],
});

describe('sheet paths (one template, Foundry and Roll20 sheets)', () => {
  const t = pathTable(blades);

  it('knows the origin of a sheet', () => {
    expect(originOf(roll20Blades())).toBe('roll20');
    expect(originOf(foundryBlades())).toBe('foundry');
    expect(originOf({ name: 'x', system: {} })).toBe('aotm');
  });

  it('maps template paths to Roll20 attributes from the slot table and the aliases', () => {
    expect(t.roll20!['system.stress.value'].to).toBe('@stress');
    expect(t.roll20!['system.trauma.list.cold'].kind).toBe('flag');
    expect(t.roll20!['items.class.name'].to).toBe('@playbook');
  });

  it('reads a Roll20 sheet through a Foundry template', () => {
    const s = roll20Blades();
    expect(readField(t, s, 'name')).toBe('Pell Orrin');
    expect(readField(t, s, 'items.class.name')).toBe('Cutter');
    expect(readField(t, s, 'system.stress.value')).toBe('2');
    expect(readField(t, s, 'system.stress.max')).toBe('9');
    expect(readField(t, s, 'system.coins')).toBe('3');
    expect(readField(t, s, 'system.experience')).toBe('5');
    expect(readField(t, s, 'system.experience_max')).toBe(8);
    expect(readField(t, s, 'system.trauma.list.reckless')).toBe(false);
    expect(readField(t, s, 'system.trauma.list.cold')).toBe(true);
    expect(readField(t, s, 'system.trauma.list.soft')).toBeUndefined();
    const items = readField(t, s, 'items.item');
    expect(items.map((i: any) => i.name)).toEqual(['Heavy weapon', 'Burglary gear']);
    expect(items[1].system.description).toBe('tools');
    const friends = readField(t, s, 'system.acquaintances');
    expect(friends).toEqual([jasmine.objectContaining({ name: 'Quill the Blade', description_short: 'a duelist', standing: 'down' })]);
  });

  it('leaves Foundry sheets alone', () => {
    const s = foundryBlades();
    expect(readField(t, s, 'system.stress.value')).toBe('5');
    expect(readField(t, s, 'items.class.name')).toBe('Lurk');
    expect(writeTarget(t, s, 'system.coins', 3)).toEqual({ path: 'system.coins', value: 3 });
  });

  it('writes where the live table writes: Roll20 attributes, flags as on / 0', () => {
    const s = roll20Blades();
    expect(writeTarget(t, s, 'system.stress.value', 4)).toEqual({ path: '@stress', value: 4 });
    expect(writeTarget(t, s, 'system.trauma.list.soft', true)).toEqual({ path: '@trauma_soft', value: 'on' });
    expect(writeTarget(t, s, 'system.trauma.list.cold', false)).toEqual({ path: '@trauma_cold', value: '0' });
    expect(writeTarget(t, s, 'system.experience_max', 9)).toBeNull();
    expect(writeTarget(t, s, 'items.item', [])).toBeNull();
    const w = writeTarget(t, s, 'system.stress.value', 4)!;
    expect(setPath(s, w.path, w.value)).toBeTrue();
    expect(readField(t, s, 'system.stress.value')).toBe('4');
    const f = writeTarget(t, s, 'system.trauma.list.soft', true)!;
    setPath(s, f.path, f.value);
    expect(readField(t, s, 'system.trauma.list.soft')).toBe(true);
  });

  it('reads a Roll20 D&D 5e sheet: hit points with their maximum, money, the inventory', () => {
    const d = pathTable(dnd);
    const s = {
      name: 'Wenna Thistlecombe',
      attribs: [
        { name: 'class', current: 'Wizard', max: '' },
        { name: 'level', current: '4', max: '' },
        { name: 'hp', current: '19', max: '26' },
        { name: 'gp', current: '95', max: '' },
        { name: 'wisdom', current: '13', max: '' },
        { name: 'repeating_inventory_-OabcDEF123_ghi45_itemname', current: 'Spellbook', max: '' },
        { name: 'repeating_inventory_-OabcDEF123_ghi45_itemcount', current: '1', max: '' },
      ],
    };
    expect(readField(d, s, 'items.class.name')).toBe('Wizard');
    expect(readField(d, s, 'items.class.system.levels')).toBe('4');
    expect(readField(d, s, 'system.attributes.hp.value')).toBe('19');
    expect(readField(d, s, 'system.attributes.hp.max')).toBe('26');
    expect(readField(d, s, 'system.currency.gp')).toBe('95');
    expect(readField(d, s, 'system.abilities.wis.value')).toBe('13');
    const loot = readField(d, s, 'items.loot');
    expect(loot.length).toBe(1);
    expect(loot[0].name).toBe('Spellbook');
    expect(loot[0].system.quantity).toBe('1');
  });

  it('keeps row ids with underscores together', () => {
    const rows = repeatingRows({ attribs: [
      { name: 'repeating_inventory_-Oa_b_itemname', current: 'Rope' },
      { name: 'repeating_inventory_-Oa_b_itemcount', current: '2' },
    ] }, { repeating: 'inventory', fields: { name: 'itemname' } });
    expect(rows.length).toBe(1);
    expect(rows[0].name).toBe('Rope');
    expect(rows[0].itemcount).toBe('2');
  });
});
