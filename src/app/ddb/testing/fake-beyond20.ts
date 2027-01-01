/**
 * A fake Beyond20, for tests only (never in the app): payloads in the shapes Beyond20 sends to a
 * custom domain (kakaroto/Beyond20 src/dndbeyond/base/character.js getDict, src/common/roll_renderer.js
 * postHTML with the toJSON of src/common/dice.js, src/common/utils.js forwardMessageToDOM), with
 * invented characters and values (no D&D Beyond content), and a dispatcher of the DOM events.
 * The spec uses the builders; the browser rig bundles this file and calls `fakeBeyond20.*`.
 */

export const FAKE_ID = '123456789';

/** A Beyond20Character of type "Character", as getDict makes it (invented values). */
export function fakeCharacter(over: Record<string, any> = {}): any {
  return {
    name: 'Isra Venn',
    source: 'D&D Beyond',
    avatar: 'https://www.dndbeyond.com/avatars/00/00/000/fake-portrait.png',
    id: FAKE_ID,
    type: 'Character',
    abilities: [
      ['Strength', 'STR', '10', '+0'], ['Dexterity', 'DEX', '18', '+4'], ['Constitution', 'CON', '14', '+2'],
      ['Intelligence', 'INT', '13', '+1'], ['Wisdom', 'WIS', '12', '+1'], ['Charisma', 'CHA', '8', '-1'],
    ],
    classes: { Rogue: '4', Wizard: '1' },
    level: '5',
    race: 'Half-Elf',
    ac: '15',
    proficiency: '+3',
    speed: 30,
    hp: 27,
    'max-hp': 33,
    'temp-hp': 0,
    exhaustion: 0,
    conditions: [],
    // Beyond20 sends these too: settings (with a Discord target), feature and action names. AOTM keeps none of them.
    settings: { 'discord-target': 'SECRETSECRET', 'custom-roll-dice': '' },
    'discord-target': 'SECRETSECRET',
    'class-features': ['Quiet Feet: a made-up feature', 'Lucky Knot'],
    'racial-traits': ['Twilight Eyes'],
    feats: ['Invented Feat'],
    actions: ['Pocket Sand'],
    spell_modifiers: { Wizard: '+1' },
    spell_saves: { Wizard: '12' },
    spell_attacks: { Wizard: '+4' },
    url: `https://www.dndbeyond.com/characters/${FAKE_ID}`,
    version: 2024,
    ...over,
  };
}

/** A Roll's toJSON (dice.js Beyond20BaseRoll.toJSON): d20 faces given, a flat modifier. */
export function fakeRoll(faces: number, results: number[], mod: number, o: { type?: string; crit?: boolean; fail?: boolean; discarded?: boolean; drop?: number[] } = {}): any {
  const sum = results.filter((_, i) => !(o.drop || []).includes(i)).reduce((a, b) => a + b, 0);
  const formula = `${results.length}d${faces}${mod ? ` ${mod > 0 ? '+' : '-'} ${Math.abs(mod)}` : ''}`;
  return {
    formula,
    parts: [
      { formula: `${results.length}d${faces}`, amount: results.length, faces, total: sum, modifiers: '', rolls: results.map((roll, i) => ((o.drop || []).includes(i) ? { roll, discarded: true } : { roll })) },
      ...(mod ? [mod > 0 ? '+' : '-', Math.abs(mod)] : []),
    ],
    'fail-limit': null,
    'critical-limit': null,
    'critical-failure': !!o.fail,
    'critical-success': !!o.crit,
    discarded: !!o.discarded,
    type: o.type || 'to-hit',
    total: sum + mod,
  };
}

/** The `rendered-roll` request a custom domain gets in Beyond20_RenderedRoll (GenericDisplayer.postHTML). */
export function fakeRendered(request: any, rest: Record<string, any>): any {
  return {
    action: 'rendered-roll',
    request,
    title: rest['title'] ?? request.name ?? request.skill ?? '',
    // Beyond20's own rendering, and a description: AOTM must take neither.
    html: '<div class="beyond20-message"><p>RENDERED HTML WITH A FEATURE TEXT</p></div>',
    character: request.character?.name,
    whisper: request.whisper ?? 0,
    play_sound: true,
    source: '',
    attributes: {},
    description: 'A LONG DESCRIPTION TEXT THAT MUST NOT BE COPIED',
    attack_rolls: [],
    roll_info: [],
    damage_rolls: [],
    total_damages: {},
    open: false,
    ...rest,
  };
}

/** A Stealth check (skill), rolled 14 + 7 = 21. */
export function fakeStealth(face = 14, whisper = 0): any {
  const character = fakeCharacter();
  const request = { action: 'roll', type: 'skill', skill: 'Stealth', ability: 'DEX', modifier: '+7', proficiency: 'Expert', character, roll: '1d20+7', advantage: 0, whisper, sendMessage: true };
  return fakeRendered(request, { title: 'Stealth', attack_rolls: [fakeRoll(20, [face], 7, { type: 'skill', crit: face === 20, fail: face === 1 })] });
}

/** A Dexterity saving throw. */
export function fakeSave(face = 11): any {
  const character = fakeCharacter();
  const request = { action: 'roll', type: 'saving-throw', name: 'Dexterity Save', ability: 'DEX', modifier: '+7', proficiency: 'Proficient', character, roll: '1d20+7', advantage: 0, whisper: 0 };
  return fakeRendered(request, { title: 'Dexterity Save', attack_rolls: [fakeRoll(20, [face], 7, { type: 'saving-throw' })] });
}

/**
 * An attack with advantage that crits (20 and 8, the 8 dropped), whispered: regular and critical
 * damage, a damage message (flags 0, its words must not go to the table), totals and a save.
 */
export function fakeAttack(whisper = 1): any {
  const character = fakeCharacter();
  const request = {
    action: 'roll', type: 'attack', name: 'Moonlit Rapier', description: 'AN ITEM DESCRIPTION TEXT', 'to-hit': '+7', damages: ['1d8 + 4'], 'damage-types': ['Piercing'],
    'attack-source': 'item', 'attack-type': 'Melee', character, roll: '1d20+7', advantage: 3, whisper, rollAttack: true, rollDamage: true,
  };
  const regular = fakeRoll(8, [6], 4, { type: 'damage' });
  const extra = fakeRoll(6, [2, 5], 0, { type: 'damage' });
  const critical = fakeRoll(8, [3], 0, { type: 'damage' });
  return fakeRendered(request, {
    title: 'Moonlit Rapier',
    attack_rolls: [fakeRoll(20, [20], 7, { crit: true }), fakeRoll(20, [8], 7, { discarded: true })],
    damage_rolls: [['Piercing', regular, 1], ['Poison', extra, 4], ['Critical Piercing', critical, 17], ['The blade hums a secret tune (a message)', fakeRoll(1, [1], 0), 0]],
    total_damages: { Damage: { ...fakeRoll(1, [17], 0), total: 17 }, 'Critical Damage': { ...fakeRoll(1, [20], 0), total: 20 } },
    roll_info: [['Save', 'CON DC 13'], ['Effects', 'AN EFFECT TEXT']],
  });
}

/** A roll without a d20: hit dice, 1d8 + 2. */
export function fakeHitDice(face = 5): any {
  const character = fakeCharacter();
  const request = { action: 'roll', type: 'hit-dice', name: 'Hit Dice', character, roll: '1d8+2', advantage: 0, whisper: 0 };
  return fakeRendered(request, { title: 'Hit Dice', attack_rolls: [], damage_rolls: [['Healing', fakeRoll(8, [face], 2, { type: 'damage' }), 8]], total_damages: { Healing: { ...fakeRoll(1, [face + 2], 0), total: face + 2 } } });
}

/** A spell card (no dice): never a roll. */
export function fakeSpellCard(): any {
  const character = fakeCharacter();
  return fakeRendered({ action: 'roll', type: 'spell-card', name: 'Glimmer', description: 'A SPELL TEXT', character, roll: '0', whisper: 0 }, { title: 'Glimmer' });
}

/** `hp-update` as utils.js forwardMessageToDOM spreads it: [request, name, hp, max, temp]. */
export function fakeHpDetail(hp: number, max = 33, temp = 0): any[] {
  const character = fakeCharacter({ hp, 'max-hp': max, 'temp-hp': temp });
  return [{ action: 'hp-update', character }, character.name, hp, max, temp];
}

/** `conditions-update`: [request, name, conditions, exhaustion]. */
export function fakeConditionsDetail(conditions: string[], exhaustion = 0): any[] {
  const character = fakeCharacter({ conditions, exhaustion });
  return [{ action: 'conditions-update', character }, character.name, conditions, exhaustion];
}

/** Dispatches a Beyond20 DOM event in this document, as the extension's content script does. */
export function dispatch(name: string, detail: any[]) {
  document.dispatchEvent(new CustomEvent('Beyond20_' + name, { detail }));
}

/** The actions a custom domain may send (Beyond20's generic-site content script passes these on, no other). */
export const SENDABLE = ['roll', 'rendered-roll', 'hp-update', 'conditions-update', 'update-combat'];

/**
 * A fake Beyond20 relay, for a page acting as a character sheet: it takes every `Beyond20_SendMessage`
 * the page dispatches (the request in `detail[0]`, as the generic-site content script reads it), keeps a
 * copy of each, and, as Beyond20's background does for every custom-domain tab, hands a `rendered-roll`
 * back to the page as `Beyond20_RenderedRoll` (a `roll` comes back rendered, `rendered: "fallback"`).
 * `echo: false` plays a Beyond20 whose VTT choice is "D&D Beyond Dice Roller & Discord" (nothing passed on).
 */
export function relay(o: { echo?: boolean; delay?: number } = {}): { sent: any[]; refused: any[]; stop: () => void } {
  const sent: any[] = []; const refused: any[] = [];
  const on = (e: Event) => {
    const req = (e as CustomEvent).detail?.[0];
    if (!req || !SENDABLE.includes(req.action)) { refused.push(req); return; }
    const copy = JSON.parse(JSON.stringify(req));
    sent.push(copy);
    if (o.echo === false) return;
    const back = copy.action === 'rendered-roll' ? copy : fakeRendered(copy, { rendered: 'fallback', title: copy.name || '' });
    if (copy.action === 'rendered-roll' || copy.action === 'roll') setTimeout(() => dispatch('RenderedRoll', [back]), o.delay ?? 30);
  };
  document.addEventListener('Beyond20_SendMessage', on);
  return { sent, refused, stop: () => document.removeEventListener('Beyond20_SendMessage', on) };
}

/**
 * The styles Beyond20 injects in a custom domain's page with its script (alertify's, among them
 * `.alertify .ajs-dimmer { position: fixed }`): one invented rule of that shape, nothing of theirs.
 */
export function injectStyles() {
  const s = document.createElement('style');
  s.setAttribute('data-fake-beyond20', '');
  s.textContent = '.alertify .ajs-dimmer { position: fixed; }';
  (document.head || document.documentElement).appendChild(s);
}
