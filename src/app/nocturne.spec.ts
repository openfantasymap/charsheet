import { readFileSync } from 'node:fs';
import { firstValueFrom, of } from 'rxjs';
import { CharacterCreationService } from './character-creation.service';
import { getPath } from './field-path';
import { setLang } from './i18n/i18n';
import { slotLabel } from './live/slot-labels';

/** A Nocturne: the character sheet, its playbooks and guided creation, the craft; names only, never the book's text. */
const T = 'src/assets/templates/nocturne/';
const read = (p: string) => readFileSync(T + p, 'utf8');
const json = (p: string) => JSON.parse(read(p));
const leaves = (o: any, prefix: string): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? leaves(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
const ACTIONS: Record<string, string[]> = {
  guts: ['fight', 'hunt', 'pilot', 'scramble'], savvy: ['command', 'consort', 'sneak', 'sway'], systems: ['analyse', 'operate', 'scan', 'hack'],
};
// A few words of the book's ability texts: none may be in a file of the template (they are not open content).
const BOOK_TEXT = /light-fab|re-shell into|Panhuman neural|networked consciousness|devil’s bargain|Each PC may add|Second Law of Thermodynamics|city-sized planet-splitter/i;

describe('A Nocturne: the character sheet', () => {
  const page = read('character/sheet.html');
  const blank = json('character/blank.json');
  const playbooks = json('character/playbooks.json');

  it('has every field of a blank character, and every blank field is on the sheet', () => {
    // a track's size is its `max`
    for (const f of leaves(blank.system, 'system.')) expect(page.includes(` field="${f}"`) || page.includes(` max="${f}"`)).withContext(f).toBeTrue();
    const fields = [...page.matchAll(/ (?:field|max)="(system\.[^"]+)"/g)].map((m) => m[1]);
    for (const f of fields) expect(getPath(blank, f)).withContext(f).not.toBeUndefined();
    expect([blank.system.stress.max, blank.system.trauma.max, blank.system.experience_max, blank.system.attributes.guts.exp_max, blank.system.healing_clock.max]).toEqual([9, 4, 8, 6, 4]);
  });

  it('rolls its twelve actions, three attributes of four, as Forged in the Dark pools', () => {
    for (const [a, acts] of Object.entries(ACTIONS)) for (const x of acts) {
      expect(page).withContext(x).toContain(`dice="d6" title="${x[0].toUpperCase() + x.slice(1)}" field="system.attributes.${a}.skills.${x}.value" maxvalue="4"`);
    }
    const rules = JSON.parse(readFileSync(T + 'rules.json', 'utf8'));
    const rolls = rules.slots.filter((s: any) => s.kind === 'rollable');
    expect(rolls.map((s: any) => s.id.slice(5))).toEqual(Object.values(ACTIONS).flat());
    expect(rolls.every((s: any) => s.dice === 'pool:d6')).toBeTrue();
    expect(rules.master.slice(1).map((c: any) => c.field)).toEqual(rolls.map((s: any) => s.at.aotm));
    expect(rules.rules.roll.default.mode).toBe('highest');
  });

  it('shows what its playbook brings, for each of the six, with starting dots that add to three', () => {
    expect(playbooks.map((p: any) => p.name)).toEqual(['The Broken', 'The Forgotten', 'The Killer', 'The Outlaw', 'The Pilot', 'The Witch']);
    for (const p of playbooks) {
      const k = p._id;
      expect(page).withContext(k).toContain(`field="system.playbooks.${k}" label="${p.name}" group="nx-playbook"`);
      expect(Object.values(p.system.base_skills).reduce((a: number, b: any) => a + b, 0)).withContext(k).toBe(3);
      for (const a of Object.keys(p.system.base_skills)) expect(Object.values(ACTIONS).flat()).toContain(a);
      expect(p.system.abilities.length).withContext(k).toBeGreaterThanOrEqual(7);
      for (const ab of p.system.abilities) {
        expect(page).withContext(ab.key).toContain(`field="system.abilities.${ab.key}" label="${ab.label.replace(/&/g, '&amp;')}"`);
        expect(page).withContext(ab.key).toContain(`field="system.ability_notes.${ab.key}"`);
      }
      // its items, xp trigger and name bar show only for it (sheet.css: .nx:has(.nx-pb-<k> .checked) .nx-for-<k>)
      expect((page.match(new RegExp(`nx-for nx-for-${k}\\b`, 'g')) || []).length).withContext(k).toBe(4);
      expect(read('character/sheet.css')).toContain(`.nx:has(.nx-pb-${k} .checked) .nx-for-${k}`);
    }
  });

  it('both languages, no book text, no trade dress, no ad-like names', () => {
    for (const f of ['character/sheet.html', 'character/playbooks.json', 'character/creation.json', 'crew/sheet.html', 'character/sheet.css', 'crew/sheet.css']) {
      expect(read(f)).withContext(f).not.toMatch(BOOK_TEXT);
      expect(read(f)).withContext(f).not.toMatch(/<img|<svg|url\(/i);
    }
    expect((page.match(/class="l-en"/g) || []).length).toBe((page.match(/class="l-it"/g) || []).length);
    expect(page).toContain('One Seven Design');
    expect(page).toContain('Calum Grace');
  });

  it('names its slots in Italian where the word is AOTM’s', () => {
    expect(slotLabel('nocturne', 'Auto-doc Time', 'it')).toBe('Tempo di auto-doc');
    expect(slotLabel('nocturne', 'Secretive', 'it')).toBe('Riservato');
    expect(slotLabel('nocturne', 'Playbook Xp', 'it')).toBe('PE del libretto');
    expect(slotLabel('nocturne', 'Scramble', 'it')).toBe('Scramble');
  });
});

describe('A Nocturne: the guided creation', () => {
  beforeEach(() => setLang('en', false));

  function wizard() {
    const http: any = { get: (url: string) => of(JSON.parse(readFileSync('src' + url, 'utf8'))) };
    const saved: any[] = [];
    const aotm: any = { createCharacter: (a: any) => { saved.push(a); return of({ ...a, aotm: 'x1' }); } };
    return { cc: new CharacterCreationService(http, { resolveRef: (r: string) => r } as any, aotm), saved };
  }

  it('a Pilot: the playbook\'s dots plus four, one of its abilities, clade, background, outlet, name', async () => {
    const { cc, saved } = wizard();
    await firstValueFrom(cc.getFor('nocturne', 'character'));
    expect(cc.ccdata.sequence).toEqual(['class', 'action', 'ability', 'origins', 'identification']);
    const list = await firstValueFrom(cc.getRef(cc.ccdata.steps.class.ref));
    cc.setStepChoices('class', [structuredClone(list.find((p: any) => p.name === 'The Pilot'))]);
    expect(cc.baseDots('action')).toEqual({ pilot: 2, analyse: 1 });
    cc.setStepForm('action', { pilot: 0, scan: 2, hack: 1, sway: 1 });
    expect(cc.isComplete('action')).toBeTrue();
    const ab = cc.pickSections('ability')[0];
    expect(ab.options!.map((o) => o.label)).toContain('One With the Void');
    cc.setPicks('ability', 'ability', [ab.options!.find((o) => o.key === 'pilot.odin')!]);
    for (const [sec, key] of [['clade', 'uplifted'], ['background', 'craft_born'], ['outlet', 'torpor']]) {
      const s = cc.pickSections('origins').find((x) => x.id === sec)!;
      cc.setPicks('origins', sec, [s.options!.find((o) => o.key === key)!]);
    }
    cc.setStepForm('identification', { name: 'Vesna Kell', craft: 'The Long Quiet', look: 'a grey armature' });
    expect(cc.missingSteps()).toEqual([]);
    const made = await cc.build();
    const a = saved[0];
    expect(made.aotm).toBe('x1');
    expect([a.name, a.game, a.type]).toEqual(['Vesna Kell', 'nocturne', 'character']);
    expect(a.system.playbooks.pilot).toBeTrue();
    expect(a.system.playbooks.witch).toBeFalse();
    expect(a.system.attributes.guts.skills.pilot.value).toBe(2);
    expect(a.system.attributes.systems.skills.analyse.value).toBe(1);
    expect(a.system.attributes.systems.skills.scan.value).toBe(2);
    expect(a.system.attributes.savvy.skills.sway.value).toBe(1);
    expect(a.system.abilities.pilot.odin).toBeTrue();
    expect([a.system.clade.uplifted, a.system.background.craft_born, a.system.outlet.torpor]).toEqual([true, true, true]);
    expect([a.system.craft, a.system.look]).toEqual(['The Long Quiet', 'a grey armature']);
    // the playbook as an item (its name for the summary), without what only the wizard reads
    const pb = a.items.find((i: any) => i.type === 'class');
    expect(pb.name).toBe('The Pilot');
    expect(pb.system.abilities).toBeUndefined();
    expect(pb.system.base_skills).toBeUndefined();
    expect([a.system.stress.max, a.system.trauma.max, a.system.stress.value]).toEqual([9, 4, 0]);
  });

  it('a Killer\'s abilities are the Killer\'s', async () => {
    const { cc } = wizard();
    await firstValueFrom(cc.getFor('nocturne', 'character'));
    const list = await firstValueFrom(cc.getRef(cc.ccdata.steps.class.ref));
    expect(cc.isComplete('ability')).toBeFalse();
    cc.setStepChoices('class', [structuredClone(list.find((p: any) => p.name === 'The Killer'))]);
    const opts = cc.pickSections('ability')[0].options!;
    expect(opts.map((o) => o.key)).toEqual(['killer.master_tactician', 'killer.hardened_killer', 'killer.scary', 'killer.goliath', 'killer.serial', 'killer.smell_of_napalm', 'killer.laser_focus', 'killer.possessor']);
    expect(cc.baseDots('action')).toEqual({ fight: 2, command: 1 });
  });
});
