// Sheet summaries: what an NPC's or a ready-made character's sheet shows beside its node, in the
// master's roster and on the card the players get; and the small rules around a prep sheet's data.
import dndRules from '../assets/templates/dnd5e/rules.json';
import bitdRules from '../assets/templates/bitd/rules.json';
import dnd from '../assets/tabula/models/dnd-5.2.json';
import blades from '../assets/tabula/models/blades.json';
import { SlotBook } from './live/slots';
import { addEntry, blankEssential, essentialRules, ESSENTIAL } from './essential';
import {
  blankSheet, cardFor, cleanPublic, dataFor, gameFor, handoutOf, isHttpUrl, MAX_PUBLIC, MAX_STATS, MAX_TRACKS, nodeName, notesField,
  parseRef, prefill, publicFields, refOf, summariesOf, summarize, takenBy, templatesIn, viewerSummary, visibilityOf, withParents,
} from './sheet-summary';
import { NPC_EN, NPC_IT } from './npcs/npc-strings';
import { formatMessage } from './i18n/format';

/** Captain Ilse Varn on the essential sheet: two tracks, three stats, two conditions (one on). */
function ilse(): any {
  let s = blankEssential('Captain Ilse Varn', 'gmc:tidewater');
  s.img = 'https://img.example/ilse.webp';
  s.system.concept = 'Harbour captain, owes the guild';
  s.system.notes = 'Sells the party out in act two.';
  s = addEntry(s, 'tracks', 'HP', { max: 12, value: 7 }).sheet;
  s = addEntry(s, 'tracks', 'Luck', { value: 2 }).sheet;
  s = addEntry(s, 'stats', 'Armour', { value: '15' }).sheet;
  s = addEntry(s, 'stats', 'Fighting', { value: 'd8' }).sheet;
  s = addEntry(s, 'stats', 'Secret', { value: '' }).sheet;
  s = addEntry(s, 'conditions', 'Shaken', { on: true }).sheet;
  s = addEntry(s, 'conditions', 'Prone', { on: false }).sheet;
  return s;
}

/** A Quay Goblin on the D&D sheet (AOTM's own JSON). */
const goblin = () => ({
  name: 'Quay Goblin', game: 'dnd5e', type: 'character', img: '/assets/general/goblin.webp',
  system: { attributes: { hp: { value: 7, max: 7 } }, abilities: { str: { value: 8 }, dex: { value: 14 }, con: { value: 10 }, int: { value: 10 }, wis: { value: 8 }, cha: { value: 8 } }, conditions: { prone: true }, details: { biography: 'Bites.' } },
  items: [{ type: 'loot', name: 'Rusty hook' }],
});

describe('a sheet’s summary', () => {
  const dndBook = SlotBook.fromRules('dnd5e', dndRules, dnd);

  it('reads the essential sheet directly: name, portrait, tracks, stats, conditions, under the live table’s ids', () => {
    const s = summarize(ilse(), ESSENTIAL);
    expect(s.name).toBe('Captain Ilse Varn');
    expect(s.template).toBe('essential');
    expect(s.portrait).toBe('https://img.example/ilse.webp');
    expect(s.note).toBe('Harbour captain, owes the guild');
    expect(s.tracks).toEqual([{ id: 'tracks.hp', label: 'HP', value: 7, max: 12 }, { id: 'tracks.luck', label: 'Luck', value: 2, max: null }]);
    expect(s.stats).toEqual([{ id: 'values.armour', label: 'Armour', value: 15 }, { id: 'values.fighting', label: 'Fighting', value: 'd8' }]);
    expect(s.conditions).toEqual([{ id: 'conditions.shaken', label: 'Shaken', on: true }, { id: 'conditions.prone', label: 'Prone', on: false }]);
  });

  it('gives the same ids as the generic slots of a table that plays on the essential sheet', () => {
    const book = SlotBook.fromRules('gmc:tidewater', essentialRules({ slots: [] }, {}, [ilse()]), null);
    const s = summarize(ilse(), ESSENTIAL);
    for (const t of s.tracks) expect(book.slot(t.id)?.kind).toMatch(/track|counter/);
    for (const x of s.stats) expect(book.slot(x.id)?.kind).toBe('value');
    for (const c of s.conditions) expect(book.slot(c.id)?.kind).toBe('flag');
  });

  it('reads a dedicated sheet through its slot table, and only a few stats', () => {
    const s = summarize(goblin(), 'dnd5e', dndBook);
    expect(s.name).toBe('Quay Goblin');
    expect(s.tracks.map((t) => [t.id, t.value])).toEqual([['tracks.hp', 7]]);
    expect(s.stats.length).toBe(MAX_STATS);
    expect(s.stats[0]).toEqual({ id: 'roll.str', label: jasmine.any(String) as any, value: 8 });
    expect(s.conditions.find((c) => c.id === 'conditions.prone')?.on).toBeTrue();
    expect(s.conditions.find((c) => c.id === 'conditions.stunned')?.on).toBeFalse();
    // nothing of the raw sheet: no money, no items, no biography
    expect(JSON.stringify(s)).not.toContain('Bites');
    expect(JSON.stringify(s)).not.toContain('Rusty hook');
  });

  it('caps the tracks and the stats, and survives a sheet with nothing', () => {
    let s = blankEssential('Many', 'essential');
    for (let i = 0; i < 12; i++) { s = addEntry(s, 'tracks', `T${i}`, { max: 3 }).sheet; s = addEntry(s, 'stats', `S${i}`, { value: i + 1 }).sheet; }
    const sum = summarize(s, ESSENTIAL);
    expect(sum.tracks.length).toBe(MAX_TRACKS);
    expect(sum.stats.length).toBe(MAX_STATS);
    expect(summarize(null, 'dnd5e', dndBook)).toEqual({ name: '', template: 'dnd5e', portrait: '', note: '', tracks: [], stats: [], conditions: [] });
    expect(summarize({ name: 'Blank', game: 'dnd5e', system: {} }, 'dnd5e').tracks).toEqual([]);
    const blank = summarize(blankSheet({ template: 'bitd', name: 'A Bluecoat' }), 'bitd', SlotBook.fromRules('bitd', bitdRules, blades));
    expect(blank.name).toBe('A Bluecoat');
    expect(blank.stats).toEqual([]);
  });

  it('is what the viewer shows beside a node: labels and values as text, the sheet named in words', () => {
    expect(viewerSummary(summarize(ilse(), ESSENTIAL), 'Essential sheet')).toEqual({
      name: 'Captain Ilse Varn', template: 'Essential sheet',
      tracks: [{ label: 'HP', value: 7, max: 12 }, { label: 'Luck', value: 2 }],
      stats: [{ label: 'Armour', value: 15 }, { label: 'Fighting', value: 'd8' }],
      note: 'Harbour captain, owes the guild',
    });
    expect(viewerSummary(summarize(goblin(), 'dnd5e', dndBook)).template).toBe('dnd5e');
    expect('portrait' in viewerSummary(summarize(ilse(), ESSENTIAL))).toBeFalse();
  });

  it('makes the viewer’s summaries from the document’s nodes that carry a sheet', () => {
    const doc = { nodes: [
      { id: 'ilse', kind: 'npc', name: { en: 'Ilse' }, sheet: { template: 'essential', visibility: 'gm', data: ilse() } },
      { id: 'goblin', kind: 'npc', sheet: { template: 'dnd5e', ruleset: 'dnd-5.2', data: goblin() } },
      { id: 'quay', kind: 'place' },
      { id: 'broken', kind: 'npc', sheet: { template: 'dnd5e' } },
    ] };
    expect(templatesIn(doc)).toEqual(['dnd5e']);
    const asked: string[] = [];
    const out = summariesOf(doc, (tpl) => { asked.push(tpl); return dndBook; });
    expect(Object.keys(out)).toEqual(['ilse', 'goblin']);
    expect(asked).toEqual(['dnd5e']);
    expect(out['goblin'].tracks).toEqual([{ label: jasmine.any(String), value: 7 }]);
    // a template whose slot table is not here yet: the name alone
    expect(summariesOf(doc)['goblin']).toEqual({ name: 'Quay Goblin', template: 'dnd5e' });
    expect(summariesOf(doc, () => null, (tpl) => (tpl === 'dnd5e' ? 'D&D 5e' : 'Essential sheet'))['goblin'].template).toBe('D&D 5e');
  });
});

describe('the card the players are shown', () => {
  const sum = () => summarize(ilse(), ESSENTIAL);

  it('is the name alone when the sheet is the GM’s and nothing is marked', () => {
    expect(cardFor(sum(), [], 'gm')).toEqual({ title: 'Captain Ilse Varn', text: '' });
    expect(cardFor(sum(), undefined, 'gm')).toEqual({ title: 'Captain Ilse Varn', text: '' });
    expect(handoutOf(cardFor(sum(), [], 'gm'))).toEqual({ title: 'Captain Ilse Varn', public: { text: 'Captain Ilse Varn' } });
  });

  it('holds only the public fields of a GM-only sheet, never another one', () => {
    const card = cardFor(sum(), ['tracks.hp', 'values.fighting'], 'gm');
    expect(card).toEqual({ title: 'Captain Ilse Varn', text: 'HP: 7/12\nFighting: d8' });
    expect(card.text).not.toContain('Luck');
    expect(card.text).not.toContain('Armour');
    expect(card.text).not.toContain('Shaken');
    expect(card.media).toBeUndefined();
    // every subset of the fields: the card never says a field that is not in it
    const fields = publicFields(sum());
    for (let mask = 0; mask < 1 << fields.length; mask++) {
      const keys = fields.filter((_, i) => mask & (1 << i)).map((f) => f.key);
      const c = cardFor(sum(), keys, 'gm');
      for (const f of fields) {
        if (f.kind === 'portrait') expect(!!c.media).toBe(keys.includes(f.key));
        else expect(c.text.split('\n').some((l) => l.startsWith(`${f.label}: `))).toBe(keys.includes(f.key));
      }
      expect(JSON.stringify(c)).not.toContain('Sells the party out');
      expect(JSON.stringify(c)).not.toContain('owes the guild');
    }
  });

  it('holds the whole summary of a sheet the players may see', () => {
    const card = cardFor(sum(), [], 'players', { conditions: 'Condizioni' });
    expect(card.title).toBe('Captain Ilse Varn');
    expect(card.text).toBe('HP: 7/12\nLuck: 2\nArmour: 15\nFighting: d8\nCondizioni: Shaken');
    expect(card.media).toBe('https://img.example/ilse.webp');
    // Tabula's media is a list of addresses (its schema refused a single string)
    expect(handoutOf(card).public.media).toEqual(['https://img.example/ilse.webp']);
    // still a summary: the notes and the concept line stay on the sheet
    expect(JSON.stringify(card)).not.toContain('Sells the party out');
    expect(JSON.stringify(card)).not.toContain('owes the guild');
  });

  it('sends the portrait only as an http(s) address, and only when it is public', () => {
    const s = sum();
    expect(cardFor(s, ['portrait'], 'gm').media).toBe('https://img.example/ilse.webp');
    expect(cardFor(s, ['tracks.hp'], 'gm').media).toBeUndefined();
    for (const img of ['data:image/png;base64,AAAA', '/assets/general/goblin.webp', 'blob:https://x/y', 'javascript:alert(1)', 'https://', 'ilse.webp', '']) {
      expect(cardFor({ ...s, portrait: img }, ['portrait'], 'gm').media).toBeUndefined();
      expect(cardFor({ ...s, portrait: img }, [], 'players').media).toBeUndefined();
    }
    expect(isHttpUrl('http://img.example/a.png')).toBeTrue();
    expect(isHttpUrl(' https://img.example/a.png ')).toBeTrue();
    expect(isHttpUrl('ftp://img.example/a.png')).toBeFalse();
  });

  it('offers the portrait, each track and each stat to be marked, and keeps a public list short and clean', () => {
    expect(publicFields(sum()).map((f) => f.key)).toEqual(['portrait', 'tracks.hp', 'tracks.luck', 'values.armour', 'values.fighting']);
    expect(publicFields({ ...sum(), portrait: '' })[0].key).toBe('tracks.hp');
    expect(cleanPublic(['tracks.hp', 'tracks.hp', 3, '', null, 'portrait'])).toEqual(['tracks.hp', 'portrait']);
    expect(cleanPublic(Array.from({ length: 50 }, (_, i) => `values.s${i}`)).length).toBe(MAX_PUBLIC);
    expect(cleanPublic(undefined)).toEqual([]);
  });

  it('defaults an NPC’s sheet to the GM and a ready-made character’s to the players', () => {
    expect(visibilityOf(undefined, 'npc')).toBe('gm');
    expect(visibilityOf(undefined, 'pregen')).toBe('players');
    expect(visibilityOf('players', 'npc')).toBe('players');
    expect(visibilityOf('gm', 'pregen')).toBe('gm');
    expect(visibilityOf('everyone', 'npc')).toBe('gm');
  });
});

describe('a prep sheet’s data', () => {
  it('says its game: the template of a dedicated sheet; an essential sheet’s ruleset, else the party’s game, else essential', () => {
    expect(gameFor({ template: 'dnd5e', ruleset: 'dnd-5.2' })).toBe('dnd5e');
    expect(gameFor({ template: 'essential', ruleset: 'gmc:tidewater' })).toBe('gmc:tidewater');
    expect(gameFor({ template: 'essential', ruleset: 'gmc:tidewater', partyGame: 'gmc:other', partyEssential: true })).toBe('gmc:tidewater');
    expect(gameFor({ template: 'essential', partyGame: 'gmc:other', partyEssential: true })).toBe('gmc:other');
    expect(gameFor({ template: 'essential', partyGame: 'dnd5e', partyEssential: false })).toBe('essential');
    expect(gameFor({ template: 'essential' })).toBe('essential');
  });

  it('starts blank in the template’s shape, named after the node', () => {
    const e = blankSheet({ template: 'essential', ruleset: 'gmc:tidewater', name: '  Captain Ilse Varn ' });
    expect(e).toEqual(blankEssential('Captain Ilse Varn', 'gmc:tidewater'));
    expect(e.sheet).toBe('essential');
    expect(blankSheet({ template: 'essential', name: 'X' }).game).toBe('essential');
    expect(blankSheet({ template: 'dnd5e', ruleset: 'dnd-5.2', name: 'Quay Goblin' })).toEqual({ name: 'Quay Goblin', game: 'dnd5e', type: 'character', img: '', system: {}, items: [] });
    expect(blankSheet({ template: 'dnd5e', name: '' }).name).toBe('Unnamed');
    expect('aotm' in e).toBeFalse();
  });

  it('goes to a table as a copy, with the game the table’s API expects and no id of its own', () => {
    const prep = { ...blankSheet({ template: 'essential', name: 'Ilse' }), aotm: 'old-id' };
    const sent = dataFor(prep, { template: 'essential', partyGame: 'gmc:tidewater', partyEssential: true });
    expect(sent.game).toBe('gmc:tidewater');
    expect(sent.sheet).toBe('essential');
    expect('aotm' in sent).toBeFalse();
    expect(prep.game).toBe('essential');   // the prep sheet is not touched
    expect(dataFor(prep, { template: 'essential', partyGame: 'dnd5e', partyEssential: false }).game).toBe('essential');
    expect(dataFor(ilse(), { template: 'essential', partyGame: 'gmc:other', partyEssential: true }).game).toBe('gmc:tidewater');
    const g = dataFor({ ...goblin(), game: 'something', sheet: 'essential' }, { template: 'dnd5e', ruleset: 'dnd-5.2' });
    expect(g.game).toBe('dnd5e');
    expect('sheet' in g).toBeFalse();
  });

  it('takes from a compendium entry its name, its kind and its summary; the reference, never the text', () => {
    const entry = { id: 'e-goblin', name: 'Quay Goblin', kind: 'monster', access: 'full' as const, summary: 'A small raider of the docks.',
      source: { title: 'Tidewater Bestiary', workId: 'w1' }, page: { label: '42' }, section: ['Goblins'], text: [{ heading: [], text: 'THE WHOLE STAT BLOCK' }] };
    const e = prefill(blankSheet({ template: 'essential', ruleset: 'gmc:tidewater', name: 'npc-7' }), 'essential', entry, { ruleset: 'gmc:tidewater', kindLabel: 'Monster' });
    expect(e.name).toBe('Quay Goblin');
    expect(e.system.concept).toBe('Monster · Tidewater Bestiary');
    expect(e.system.notes).toBe('A small raider of the docks.');
    expect(e.compendium).toEqual({ entryId: 'e-goblin', ruleset: 'gmc:tidewater', workId: 'w1', datasetId: null, source: 'Tidewater Bestiary', page: { label: '42' }, section: ['Goblins'], name: 'Quay Goblin', kind: 'monster' });
    expect(JSON.stringify(e)).not.toContain('STAT BLOCK');
    // an entry the caller may not read: the name and the reference only
    const stub = prefill(blankSheet({ template: 'essential', name: 'x' }), 'essential', { ...entry, access: 'stub' }, { ruleset: 'gmc:tidewater', kindLabel: 'Monster' });
    expect(stub.system.notes).toBe('');
    expect(stub.compendium.entryId).toBe('e-goblin');
    // a dedicated sheet: the name; the summary only where its page has a free-text field, and only if empty
    const d = prefill(blankSheet({ template: 'dnd5e', name: 'x' }), 'dnd5e', entry, { ruleset: 'dnd-5.2', notesAt: 'system.description' });
    expect(d.name).toBe('Quay Goblin');
    expect(d.system).toEqual({ description: 'A small raider of the docks.' });
    expect(prefill(blankSheet({ template: 'dnd5e', name: 'x' }), 'dnd5e', entry, { ruleset: 'dnd-5.2' }).system).toEqual({});
    expect(prefill({ name: 'x', system: { description: 'Mine.' } }, 'dnd5e', entry, { ruleset: 'dnd-5.2', notesAt: 'system.description' }).system.description).toBe('Mine.');
    // gm-central's own reference, when the entry carries one
    expect(prefill({}, 'dnd5e', { ...entry, reference: { entryId: 'e-goblin', ruleset: '', name: 'Quay Goblin', kind: 'monster' } }, { ruleset: 'dnd-5.2' }).compendium.ruleset).toBe('dnd-5.2');
  });

  it('finds a sheet page’s free-text field, and no list or item field', () => {
    expect(notesField('<charsheet-field field="system.hp.value"></charsheet-field><charsheet-field field="system.description" type="area">')).toBe('system.description');
    expect(notesField('<x field="items.background.name"><x field="description_short"><x field="system.details.biography.value">')).toBe('system.details.biography.value');
    expect(notesField('<x field="system.notes"><x field="description">')).toBe('system.notes');
    expect(notesField('<x field="items.feat.description">')).toBeNull();
    expect(notesField('')).toBeNull();
  });
});

describe('copies at a table', () => {
  it('name the node they come from', () => {
    expect(refOf('the-drowned-bell', 'npc-ilse')).toBe('adv:the-drowned-bell/npc-ilse');
    expect(parseRef('adv:the-drowned-bell/npc-ilse')).toEqual({ adventure: 'the-drowned-bell', node: 'npc-ilse' });
    expect(parseRef('adv:the-drowned-bell@1.4.0/npc-ilse')).toEqual({ adventure: 'the-drowned-bell', node: 'npc-ilse' });
    expect(parseRef('')).toBeNull();
    expect(parseRef(undefined)).toBeNull();
    expect(parseRef('npc-ilse')).toBeNull();
  });

  it('take a first condition or value where the sheet never had one', () => {
    const book = SlotBook.fromRules('dnd5e', dndRules, dnd);
    const blinded = book.slot('conditions.blinded')!;
    const bare = { name: 'Quay Goblin', game: 'dnd5e', type: 'character', system: {}, items: [] };
    // 5e derives its numbers now (rules.json `derive`): the book makes the objects the path needs itself
    expect(book.read(book.apply(bare, [book.effect(blinded, { op: 'on' }, 'c1')]).sheet, blinded)).toBeTrue();
    const plain = SlotBook.fromRules('dnd5e', { ...dndRules, derive: undefined }, dnd);
    expect(() => plain.apply(bare, [plain.effect(blinded, { op: 'on' }, 'c1')])).toThrow();
    const ready = withParents(bare, blinded.at['aotm']);
    expect(ready).not.toBe(bare);
    expect(bare.system).toEqual({});   // a copy: the sheet on the page is not touched
    const on = book.apply(ready, [book.effect(blinded, { op: 'on' }, 'c1')]).sheet;
    expect(book.read(on, blinded)).toBeTrue();
    // nothing to make: the same sheet; lists, Roll20 attributes and values on the way are left alone
    expect(withParents(on, blinded.at['aotm'])).toBe(on);
    expect(withParents(bare, '@hp')).toBe(bare);
    expect(withParents(bare, 'name')).toBe(bare);
    expect(withParents(bare, 'items.loot.name')).toBe(bare);
    expect(withParents({ system: 'x' }, 'system.hp.value')).toEqual({ system: 'x' });
    expect(withParents(bare, undefined)).toBe(bare);
    expect(withParents({ system: { attributes: null } }, 'system.attributes.hp.value')).toEqual({ system: { attributes: { hp: {} } } });
  });

  it('read a node’s name in the app’s language, else the first there is', () => {
    expect(nodeName({ en: 'Quay Goblin', it: 'Goblin del molo' }, 'it')).toBe('Goblin del molo');
    expect(nodeName({ en: 'Quay Goblin' }, 'it')).toBe('Quay Goblin');
    expect(nodeName('Quay Goblin')).toBe('Quay Goblin');
    expect(nodeName(null)).toBe('');
  });

  it('say who took an offered character only when the party says', () => {
    const party = { seats: [{ character: 'c9', player_name: 'Orsolya', ref: 'adv:bell/pre-1' }], requests: [{ character: 'c8', player_name: 'Teodor', adventure_ref: 'adv:bell/pre-2' }] };
    expect(takenBy({ ref: 'adv:bell/pre-1', taken: true }, party)).toBe('Orsolya');
    expect(takenBy({ ref: 'adv:bell/pre-2', taken: true }, party)).toBe('Teodor');
    expect(takenBy({ ref: 'adv:bell/pre-3', taken: true }, party)).toBe('');
    expect(takenBy({ ref: 'adv:bell/pre-1', taken: false }, party)).toBe('');
    expect(takenBy({ ref: 'adv:bell/pre-3', taken: true, taken_by: 'Mirela' }, party)).toBe('Mirela');
  });
});

describe('the words for NPC and ready-made sheets', () => {
  it('are in English and Italian, key for key, with typographic apostrophes and no leftover braces', () => {
    expect(Object.keys(NPC_IT).sort()).toEqual(Object.keys(NPC_EN).sort());
    for (const [lang, dict] of Object.entries({ en: NPC_EN, it: NPC_IT })) {
      for (const [k, m] of Object.entries(dict)) {
        expect(`${k}: ${/'/.test(m) ? 'straight apostrophe' : 'ok'}`).toBe(`${k}: ok`);
        const out = formatMessage(m, { n: 2, name: 'X', title: 'T', template: 'S', kind: 'npc', reason: 'R', list: 'L', scene: 'Q', player: 'P', ruleset: 'RS', entry: 'E', from: 'F' }, lang);
        expect(`${k}: ${/[{}]/.test(out) ? out : 'ok'}`).toBe(`${k}: ok`);
      }
    }
  });
});
