// The slot generator (scripts/gen-slots.mjs) and every system's slot table.
//   node --test scripts/gen-slots.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, pathOfWrite, canonicalGuess, slotsFromModel, modelIndex } from './gen-slots.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const T = join(ROOT, 'src/assets/templates');
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const systems = readdirSync(T, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const ID = /^[a-z][a-z0-9_-]{0,63}(\.[a-z0-9][a-z0-9_-]{0,63})?$/;

test('paths from a model\'s write maps', () => {
  assert.equal(pathOfWrite({ pointer: '/system/stress/value' }), 'system.stress.value');
  assert.equal(pathOfWrite({ r20: 'stress' }), '@stress');
  assert.equal(pathOfWrite({ r20: 'hp', field: 'max' }), '@hp.max');
  assert.equal(pathOfWrite({ pointer: '/system/currency/${key}' }, 'gp'), 'system.currency.gp');
  assert.equal(pathOfWrite({ pointer: '/system/currency/${key}' }), undefined);
  assert.equal(canonicalGuess('system.coins_stashed', 'Stash'), 'stash.coin');
  assert.equal(canonicalGuess('system.coins', 'Coin'), 'currencies.coin');
  assert.equal(canonicalGuess('system.stress.value', 'Stress'), 'tracks.stress');
  assert.equal(canonicalGuess('willpower', 'Willpower'), 'tracks.willpower');
});

test('a system with a model gets the model\'s canonical slots with Foundry and Roll20 paths', () => {
  const models = modelIndex();
  const { slots } = slotsFromModel(models.bitd);
  const stress = slots.find((s) => s.id === 'tracks.stress');
  assert.deepEqual(stress.at, { foundry: 'system.stress.value', roll20: '@stress' });
  assert.equal(stress.max, 9);
  assert.equal(stress.control, 'player');
  assert.equal(slots.find((s) => s.id === 'currencies.coin').control, 'master');
  const r = generate('bitd', json(join(T, 'bitd/rules.json')), { models });
  assert.ok(r.slots.find((s) => s.id === 'roll.skirmish').at.roll20 === '@skirmish');
  assert.equal(r.tabula.model, 'blades');
});

test('a system without one gets slots from its old master columns and its sheet', () => {
  // (Vampire 5e has a curated table since its sheet keeps Progeny's field names: the test below)
  const n = generate('nocturne', json(join(T, 'nocturne/rules.json')));
  // Its actions from the old master columns roll pools of d6; its sheet adds the tracks and flags.
  const rolls = n.slots.filter((s) => s.kind === 'rollable');
  assert.ok(rolls.length >= 12 && rolls.every((s) => s.dice === 'pool:d6'));
  assert.ok(n.slots.some((s) => s.kind === 'track' || s.kind === 'counter'));
});

test('every system has a well-formed slot table; the generated ones are what the generator makes', () => {
  const models = modelIndex();
  let generated = 0; let checked = 0;
  for (const d of systems) {
    const f = join(T, d, 'rules.json');
    assert.ok(existsSync(f), `${d} has no rules.json`);
    const rules = json(f);
    assert.ok(Array.isArray(rules.slots), d);
    const ids = new Set();
    for (const s of rules.slots) {
      assert.match(s.id, ID, `${d}: ${s.id}`);
      assert.ok(!ids.has(s.id), `${d}: ${s.id} twice`);
      ids.add(s.id);
      assert.ok(['counter', 'track', 'value', 'flag', 'list', 'rollable'].includes(s.kind), `${d}: ${s.id}`);
      assert.ok(s.label, `${d}: ${s.id}`);
      for (const [o, p] of Object.entries(s.at)) {
        assert.ok(['foundry', 'roll20', 'aotm'].includes(o), `${d}: ${s.id} ${o}`);
        if (typeof p === 'string') assert.ok(!/[{}$ ]/.test(p) && (o !== 'roll20' || p.startsWith('@')), `${d}: ${s.id} ${p}`);
      }
    }
    if (rules.slotsChecked) { checked++; continue; }
    generated++;
    const again = generate(d, rules, { models });
    assert.deepEqual(rules.slots, again.slots, `${d}: run node scripts/gen-slots.mjs`);
  }
  assert.ok(checked >= 4 && generated >= 20, `${checked} checked, ${generated} generated`);
});

test('Vampire 5e: Hunger and damage where Progeny keeps them', () => {
  const r = generate('vtm5', json(join(T, 'vtm5/rules.json')));
  assert.equal(r.tabula.model, undefined);
  assert.ok(r.slots.some((s) => s.id === 'tracks.hunger' && s.at.aotm === 'ephemeral.hunger'));
  assert.ok(r.slots.some((s) => s.id === 'tracks.health-superficial' && s.kind === 'counter' && s.maxAt.aotm === 'maxHealth'));
});

test('a system with a curated table (scripts/slots-curated) gets exactly that table', async () => {
  const { curatedTable } = await import('./gen-slots.mjs');
  for (const d of ['pf1e', 'pf2e', 'coc7', 'fallout', 'armakitten']) {
    const c = curatedTable(d);
    const r = generate(d, json(join(T, d, 'rules.json')));
    assert.deepEqual(r.slots, c.slots, d);
    assert.equal(r.tabula.foundry, c.tabula.foundry, d);
  }
});
