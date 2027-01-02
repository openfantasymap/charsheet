// The essential sheet (essential.ts): which characters use it, its free entries, and the live
// table's generic slots, lowered on a sheet as the master's changes are (Tabula's slot model).
import { readFileSync } from 'node:fs';
import { addEntry, addItem, blankEssential, blankFrom, diceFor, entries, essentialRules, freeSignature, freeSlots, keyFor, normalValue, removeEntry, removeItem, templateOf, usesEssential } from './essential';
import { SlotBook, rollSlot, tabulaRuleset } from './live/slots';
import { addReference, compendiumLists, referenceItem } from './compendium/compendium';

const systems = [{ id: 'dnd5e', sheets: ['character'] }, { id: '13th', sheets: [] }];
const ess = JSON.parse(readFileSync('src/assets/templates/essential/rules.json', 'utf8'));
const GAME = 'gmc:savage-worlds';

function sheetWith(): any {
  let s = blankEssential('Rook', GAME);
  s = addEntry(s, 'tracks', 'HP', { max: 10, value: 7 }).sheet;
  s = addEntry(s, 'tracks', 'Bennies', { max: null, value: 3, control: 'master' }).sheet;
  s = addEntry(s, 'stats', 'Agility', { value: 'd8' }).sheet;
  s = addEntry(s, 'stats', 'Parry', { value: '6' }).sheet;
  s = addEntry(s, 'stats', 'Origin', { value: 'Gloomharbor' }).sheet;
  s = addEntry(s, 'conditions', 'Shaken').sheet;
  return { ...s, aotm: 'c-rook' };
}

describe('the essential sheet', () => {
  it('is the sheet of a ruleset with no sheet of its own, for AOTM’s own characters', () => {
    expect(templateOf('dnd5e', systems)).toBe('dnd5e');
    expect(templateOf('13th', systems)).toBe('essential');
    expect(templateOf(GAME, systems)).toBe('essential');
    expect(usesEssential(GAME, systems, { game: GAME, system: {} })).toBeTrue();
    expect(usesEssential('dnd5e', systems, { game: 'dnd5e' })).toBeFalse();
    // a Foundry or Roll20 import of a sheetless system keeps its readable list
    expect(usesEssential('13th', systems, { _stats: { systemId: 'archmage' } })).toBeFalse();
    expect(usesEssential('13th', systems, { attribs: [] })).toBeFalse();
    expect(usesEssential('13th', systems, { sheet: 'essential', attribs: [] })).toBeTrue();
  });

  it('stays the sheet of the characters made on it when their game gets a sheet of its own (keepEssential)', () => {
    const own = [...systems, { id: 'granmeccanismo', sheets: ['character'], keepEssential: true }, { id: 'drukmahora', sheets: ['character'] }];
    expect(templateOf('granmeccanismo', own)).toBe('granmeccanismo');
    expect(usesEssential('granmeccanismo', own, { game: 'granmeccanismo', sheet: 'essential', system: {} })).toBeTrue();
    expect(usesEssential('granmeccanismo', own, { game: 'granmeccanismo', system: {} })).toBeFalse();
    expect(usesEssential('granmeccanismo', own)).toBeFalse();
    expect(usesEssential('drukmahora', own, { game: 'drukmahora', sheet: 'essential', system: {} })).toBeFalse();
    const list = JSON.parse(readFileSync('src/assets/templates/systems.json', 'utf8'));
    expect(list.find((s: any) => s.id === 'granmeccanismo')).toEqual(jasmine.objectContaining({ sheets: ['character'], keepEssential: true }));
  });

  it('is not a system of its own and has the lists the compendium fills', () => {
    expect(ess.generic).toBeTrue();
    const list = JSON.parse(readFileSync('src/assets/templates/systems.json', 'utf8'));
    expect(list.some((s: any) => s.id === 'essential')).toBeFalse();
    expect(compendiumLists(ess).map((l) => [l.id, l.kinds[0], l.type])).toEqual([['spells', 'spell', 'spell'], ['inventory', 'item', 'loot'], ['features', 'feat', 'feat']]);
    expect(compendiumLists(ess).find((l) => l.id === 'inventory')!.slot).toBe('inventory');
  });

  it('keys free entries by their label, once, and keeps their order', () => {
    const s = sheetWith();
    expect(entries(s, 'tracks').map(([k, e]) => [k, e.label, e.value, e.max])).toEqual([['hp', 'HP', 7, 10], ['bennies', 'Bennies', 3, null]]);
    expect(entries(s, 'stats').map(([k, e]) => [k, e.value])).toEqual([['agility', 'd8'], ['parry', 6], ['origin', 'Gloomharbor']]);
    expect(keyFor('HP', ['hp'])).toBe('hp-2');
    expect(keyFor('Ünïcode Wíll', [])).toBe('unicode-will');
    expect(keyFor('3 Fates', [])).toBe('x-3-fates');
    expect(normalValue(' 12 ')).toBe(12);
    expect(normalValue('d8')).toBe('d8');
    const r = removeEntry(s, 'tracks', 'hp');
    expect(entries(r, 'tracks').map(([k]) => k)).toEqual(['bennies']);
    expect(entries(s, 'tracks').length).toBe(2); // the input is not changed
    let t = addItem(s, 'loot', 'Lantern', 'brass');
    expect(t.items[0]).toEqual(jasmine.objectContaining({ type: 'loot', name: 'Lantern', system: { description: 'brass' } }));
    t = removeItem(t, 0);
    expect(t.items.length).toBe(0);
  });

  it('gives the live table one generic slot per track, stat and condition, and rolls', () => {
    const slots = freeSlots([sheetWith()]);
    const by = Object.fromEntries(slots.map((s) => [s.id, s]));
    expect(by['tracks.hp']).toEqual(jasmine.objectContaining({ kind: 'track', control: 'player', at: { aotm: 'system.tracks.hp.value' }, maxAt: { aotm: 'system.tracks.hp.max' } }));
    expect(by['tracks.bennies']).toEqual(jasmine.objectContaining({ kind: 'counter', control: 'master' }));
    expect(by['values.parry'].type).toBe('number');
    expect(by['values.origin'].type).toBe('text');
    expect(by['roll.agility'].dice).toBe('1d8');   // a die stat rolls its die
    expect(by['roll.parry'].dice).toBe('1d20+');   // a number rolls the sheet's mode
    expect(by['roll.origin']).toBeUndefined();     // a word does not roll
    expect(by['conditions.shaken'].at).toEqual({ aotm: 'system.conditions.shaken.on' });
    expect(diceFor('4', 'pool:d6')).toBe('pool:d6');
    // the same label on two sheets is one slot (one column of the master's grid)
    const other = addEntry(blankEssential('Wren', GAME), 'tracks', 'HP', { max: 8 }).sheet;
    expect(freeSlots([sheetWith(), other]).filter((s) => s.id === 'tracks.hp').length).toBe(1);
    expect(freeSignature([sheetWith()])).toBe(freeSignature([sheetWith()]));
    expect(freeSignature([other])).not.toBe(freeSignature([sheetWith()]));
  });

  it('lowers the master’s changes on the generic slots (character.patch), and the items list (item.add)', () => {
    const sheet = sheetWith();
    const book = SlotBook.fromRules(GAME, essentialRules(ess, {}, [sheet]));
    expect(book.model.id).toBe('slots.gmc-savage-worlds');
    // Tabula's party ruleset is a slug: AOTM's where it is one, else made one
    expect([tabulaRuleset(GAME), tabulaRuleset('dnd5e'), tabulaRuleset('cyberpunk_red')]).toEqual(['gmc-savage-worlds', 'dnd5e', 'cyberpunk-red']);
    expect(book.formatIdOf(sheet)).toBe(`aotm:${GAME}`);
    const hp = book.slot('tracks.hp')!;
    expect(book.display(sheet, hp)).toBe('7/10');
    expect(book.canWrite(sheet, hp)).toBeTrue();
    const down = book.apply(sheet, [book.effect(hp, { op: 'adjust', delta: -3 }, 'c-rook')]);
    expect(down.sheet.system.tracks.hp.value).toBe(4);
    expect(down.ops[0].path).toBe('/system/tracks/hp/value');
    // kept within 0..max, as Tabula's lowering clamps a track
    expect(book.apply(sheet, [book.effect(hp, { op: 'adjust', delta: -9 }, 'c-rook')]).sheet.system.tracks.hp.value).toBe(0);
    expect(book.apply(sheet, [book.effect(hp, { op: 'adjust', delta: 9 }, 'c-rook')]).sheet.system.tracks.hp.value).toBe(10);
    const shaken = book.slot('conditions.shaken')!;
    expect(book.apply(sheet, [book.effect(shaken, { op: 'on' }, 'c-rook')]).sheet.system.conditions.shaken.on).toBeTrue();
    const inv = book.inventory!;
    expect(inv.control).toBe('master');
    const given = book.apply(sheet, [book.effect(inv, { op: 'give', item: { name: 'Lantern', qty: 1 } }, 'c-rook')]).sheet;
    expect(given.items.map((i: any) => [i.type, i.name])).toEqual([['loot', 'Lantern']]);
    expect(book.apply(sheet, [book.effect(book.slot('experience')!, { op: 'adjust', delta: 2 }, 'c-rook')]).sheet.system.xp).toBe(2);
    // a roll request on a stat: its number, the sheet's dice
    const parry = book.slot('roll.parry')!;
    expect(book.rollNumber(sheet, parry)).toBe(6);
    const r = rollSlot(book.rollNumber(sheet, parry), parry.dice, 15, () => 10);
    expect([r.total, r.outcome]).toEqual([16, 'success']);
    const ag = rollSlot(book.rollNumber(sheet, book.slot('roll.agility')!), book.slot('roll.agility')!.dice, undefined, () => 5);
    expect(ag.dice).toBe('1d8');
  });

  it('keeps a sheetless system’s Foundry and Roll20 slots for imports, not its AOTM paths', () => {
    const own = { name: '13th Age', tabula: { foundry: 'archmage' }, slots: [
      { id: 'tracks.hp', label: 'HP', kind: 'counter', at: { foundry: 'system.attributes.hp.value', aotm: 'hp' } },
      { id: 'tracks.recoveries', label: 'Recoveries', kind: 'counter', at: { aotm: 'recoveries' } }] };
    const r = essentialRules(ess, own, [sheetWith()]);
    const hp = r.slots.find((s: any) => s.id === 'tracks.hp');
    expect(hp.at).toEqual({ foundry: 'system.attributes.hp.value', aotm: 'system.tracks.hp.value' });
    expect(r.slots.some((s: any) => s.id === 'tracks.recoveries')).toBeFalse();
    expect(r.tabula).toEqual({ foundry: 'archmage' });
    expect(r.name).toBe('13th Age');
  });

  it('adds compendium entries to its lists as the D&D 5e sheet does', () => {
    const [spells] = compendiumLists(ess);
    const entry: any = { id: 'w-x.LanternWard', name: 'Lantern Ward', kind: 'spell', source: { title: 'Tome', workId: 'work:t' }, access: 'full', summary: 'Invented' };
    const { sheet, added } = addReference(sheetWith(), spells, referenceItem(entry, spells, GAME));
    expect(added).toBeTrue();
    expect(sheet.items[0]).toEqual(jasmine.objectContaining({ type: 'spell', name: 'Lantern Ward' }));
    expect(sheet.items[0].compendium.entryId).toBe('w-x.LanternWard');
  });

  it('a blank sheet starts from the template\'s blank.json, under the name given', () => {
    const base = { aotm: 'x', id: 'p1', _about: 'note', attributes: { strength: 1 }, ephemeral: { hunger: 1 } };
    const c = blankFrom(base, 'New', 'vtm5', 'character');
    expect(c).toEqual(jasmine.objectContaining({ name: 'New', game: 'vtm5', type: 'character', attributes: { strength: 1 }, ephemeral: { hunger: 1 } }));
    expect(c.aotm).toBeUndefined();
    expect(c.id).toBeUndefined();
    expect(c._about).toBeUndefined();
    expect(blankFrom(undefined, 'N', 'bitd', 'character')).toEqual({ system: {}, name: 'N', game: 'bitd', type: 'character' });
    base.attributes.strength = 3;
    expect(c.attributes.strength).toBe(1);
  });
});
