// The Daggerheart sheet's domain cards from the SRD list (gm-central §7.28): what a chosen card
// writes (never its text), moving between loadout and vault, removing, and the picker's defaults.
// The cards here are invented (no SRD text in this repository).
import { bringCard, chooseCard, filterCards, groupOf, hasCard, held, isEmpty, sheetNumber, typeCard, metaLine, moveCard, moveTarget, numberIn, removeCard, runs, sheetDomains, sheetLevel, slotOf, SrdCard } from './dh-cards';
import { DHC_EN, DHC_IT } from './dh-cards-strings';
import { formatMessage } from '../i18n/format';

const card = (id: string, name: string, domain: string, level: number, text = 'Invented text.'): SrdCard => ({
  id, name, domain, level, type: 'Spell', recallCost: 1, text, paragraphs: [text], page: 20 + level, source: { title: 'Invented Rules', page: 20 + level },
});
const EMBER = card('ember-lantern', 'Ember Lantern', 'Ember', 1, 'Light a flame in your palm.');
const WARD = card('ash-ward', 'Ash Ward', 'Ember', 2, 'Raise a ring of ash.');
const TIDE = card('tidecaller', 'Tidecaller', 'Tide', 1, 'Call a gentle wave; spend a Hope.');
const DEEP = card('still-water', 'Still Water', 'Tide', 4, 'Become perfectly calm.');
const ALL = [EMBER, WARD, TIDE, DEEP];
const DOMAINS = [{ name: 'Ember', classes: ['Wickwright'] }, { name: 'Tide', classes: ['Wickwright', 'Shoreward'] }, { name: 'Thorn', classes: ['Shoreward'] }];

const sheet = (cards: any = {}, system: any = {}) => ({ name: 'Wren', game: 'daggerheart', system: { level: 2, domains: 'Ember & Tide', ...system, cards } });

describe('Daggerheart domain cards', () => {
  it('knows the slots: five in the loadout, four in the vault', () => {
    expect(groupOf('x1')).toBe('loadout');
    expect(groupOf('x5')).toBe('loadout');
    expect(groupOf('x6')).toBe('vault');
    expect(numberIn('x6')).toBe(1);
    expect(numberIn('x9')).toBe(4);
  });

  it('writes the card’s name and fields, never its text, and keeps the player’s notes', () => {
    const s0 = sheet({ x2: { name: '', text: 'my own note' } });
    const s1 = chooseCard(s0, 'x2', WARD);
    expect(s1.system.cards.x2).toEqual({ name: 'Ash Ward', text: 'my own note', card: { id: 'ash-ward', domain: 'Ember', level: 2, type: 'Spell', recallCost: 1, page: 22 } });
    expect(JSON.stringify(s1)).not.toContain('ring of ash');
    expect(s0.system.cards.x2.name).toBe('');  // the sheet given is not changed
    expect(held(s1).get('ash-ward')).toBe('x2');
  });

  it('moves a card with its notes to the other group’s first empty slot, or says it is full', () => {
    const s1 = chooseCard(sheet({ x6: { name: 'typed', text: '' } }), 'x1', EMBER);
    s1.system.cards.x1.text = 'note';
    expect(moveTarget(s1, 'x1')).toBe('x7');
    const m = moveCard(s1, 'x1')!;
    expect(m.to).toBe('x7');
    expect(m.sheet.system.cards.x7.card.id).toBe('ember-lantern');
    expect(m.sheet.system.cards.x7.text).toBe('note');
    expect(isEmpty(slotOf(m.sheet, 'x1'))).toBeTrue();
    const back = moveCard(m.sheet, 'x7')!;
    expect(back.to).toBe('x1');
    const full = sheet({ x6: { name: 'a' }, x7: { name: 'b' }, x8: { text: 'c' }, x9: { name: 'd' } });
    expect(moveCard(chooseCard(full, 'x3', TIDE), 'x3')).toBeNull();
  });

  it('takes a typed name, and brings a card from another slot (a swap)', () => {
    const s1 = typeCard(chooseCard(sheet({ x2: { text: 'n' } }), 'x2', WARD), 'x2', ' My own card ');
    expect(s1.system.cards.x2).toEqual({ name: 'My own card', text: 'n' });
    expect(hasCard(slotOf(s1, 'x2'))).toBeTrue();
    expect(hasCard({ text: 'only notes' })).toBeFalse();
    const s2 = chooseCard(chooseCard(sheet(), 'x6', DEEP), 'x1', EMBER);
    const s3 = bringCard(s2, 'x6', 'x1');
    expect(s3.system.cards.x1.card.id).toBe('still-water');
    expect(s3.system.cards.x6.card.id).toBe('ember-lantern');
    const s4 = bringCard(chooseCard(sheet(), 'x6', DEEP), 'x6', 'x2');
    expect(s4.system.cards.x2.card.id).toBe('still-water');
    expect(isEmpty(slotOf(s4, 'x6'))).toBeTrue();
    expect(sheetNumber('x6')).toBe(6);
  });

  it('removes a card, its name and notes', () => {
    const s = removeCard(chooseCard(sheet(), 'x4', DEEP), 'x4');
    expect(s.system.cards.x4).toEqual({ name: '', text: '' });
    expect(held(s).size).toBe(0);
  });

  it('starts the picker on the sheet’s domains and level', () => {
    expect(sheetDomains(sheet(), DOMAINS)).toEqual(['Ember', 'Tide']);
    expect(sheetDomains(sheet({}, { domains: 'tide, THORN' }), DOMAINS)).toEqual(['Tide', 'Thorn']);
    // no domains written: the class's
    expect(sheetDomains(sheet({}, { domains: '', class: 'Shoreward' }), DOMAINS)).toEqual(['Tide', 'Thorn']);
    expect(sheetDomains(sheet({}, { domains: '' }), DOMAINS)).toEqual([]);
    expect(sheetDomains(sheet({}, { domains: 'Embers' }), DOMAINS)).toEqual([]);  // whole words only
    expect(sheetLevel(sheet())).toBe(2);
    expect(sheetLevel(sheet({}, { level: '' }))).toBeNull();
    expect(sheetLevel(sheet({}, { level: '11' }))).toBeNull();
  });

  it('filters by domain, level and words (the name first)', () => {
    expect(filterCards(ALL, { domains: ['Ember', 'Tide'], maxLevel: 2 }).map((c) => c.id)).toEqual(['ember-lantern', 'ash-ward', 'tidecaller']);
    expect(filterCards(ALL, { domains: [], maxLevel: null }).length).toBe(4);
    expect(filterCards(ALL, { domains: ['tide'] }).map((c) => c.id)).toEqual(['tidecaller', 'still-water']);
    expect(filterCards(ALL, { q: 'ward' }).map((c) => c.id)).toEqual(['ash-ward']);
    expect(filterCards(ALL, { q: 'hope' }).map((c) => c.id)).toEqual(['tidecaller']);
    expect(filterCards(ALL, { q: 'nothing like it' })).toEqual([]);
  });

  it('renders the SRD’s bold as runs, never as HTML', () => {
    expect(runs('Make a **Spellcast Roll** now')).toEqual([{ text: 'Make a ', strong: false }, { text: 'Spellcast Roll', strong: true }, { text: ' now', strong: false }]);
    expect(runs('<b>x</b>')).toEqual([{ text: '<b>x</b>', strong: false }]);
  });

  it('says the fields in words, in both languages', () => {
    const w = (d: Record<string, string>) => (k: string, p?: any) => formatMessage(d[k] ?? '', p);
    const sp = (s: string) => s.replace(/\u00a0/g, ' ');
    expect(sp(metaLine(WARD, w(DHC_EN)))).toBe('Ember · Level 2 · Spell · Recall Cost 1');
    expect(sp(metaLine(WARD, w(DHC_IT)))).toBe('Ember · Livello 2 · Incantesimo · Costo di richiamo 1');
    expect(metaLine(WARD, w(DHC_EN))).toContain('Recall\u00a0Cost\u00a01');
    for (const k of Object.keys(DHC_EN)) expect(DHC_IT[k]).withContext(k).toBeTruthy();
    for (const k of Object.keys(DHC_IT)) expect(DHC_EN[k]).withContext(k).toBeTruthy();
  });
});
