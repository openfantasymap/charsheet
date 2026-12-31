import { canLoad, loadMessage, presetGroups } from './shipyard-presets';
import { PLAN_EN, PLAN_IT } from './plan-strings';

// invented rows: the real ones come only from the API
const rows = {
  presets: [
    { id: 'lantern', name: 'Lantern class', franchise: 'one', franchiseName: 'First set', kind: '3D' },
    { id: 'mule', name: 'Mule', franchise: 'two', franchiseName: 'Second set', kind: '2D' },
    { id: 'kestrel', name: 'Kestrel', franchise: 'one', franchiseName: 'First set', kind: '3D' },
    { id: 'Bad Id', name: 'x', franchise: 'one' },
    { id: 'noname', name: '  ', franchise: 'one' },
    null,
  ],
  pin: 'abc',
};

describe('shipyard presets (team/shipyard-presets.ts)', () => {
  it('groups the rows by their set, in the order they come, and drops broken ones', () => {
    const g = presetGroups(rows);
    expect(g.map((x) => x.label)).toEqual(['First set', 'Second set']);
    expect(g[0].presets.map((p) => p.id)).toEqual(['lantern', 'kestrel']);
    expect(g[1].presets.map((p) => p.id)).toEqual(['mule']);
  });

  it('has nothing for an answer that is not a list (a 404 page, an error)', () => {
    expect(presetGroups(null)).toEqual([]);
    expect(presetGroups('<!doctype html>')).toEqual([]);
    expect(presetGroups({ presets: 'no' })).toEqual([]);
  });

  it('loads only into a shipyard that says it can (contract 1.2)', () => {
    expect(canLoad({ type: 'ship-drawing:ready', version: 1, minor: 2, features: ['render3d', 'load'] })).toBeTrue();
    expect(canLoad({ type: 'ship-drawing:ready', version: 1, minor: 1, features: ['render3d'] })).toBeFalse();
    expect(canLoad({ type: 'ship-drawing:ready', version: 1 })).toBeFalse();
    expect(canLoad(null)).toBeFalse();
  });

  it('makes the load message for a hull or a whole plan, nothing for anything else', () => {
    const hull = { format: 'starships-preset/1', kit: 'generic/saucer', name: 'Lantern class', params: { sLength: 20 } };
    expect(loadMessage(hull, 'Lantern class')).toEqual({ type: 'ship-drawing:load', version: 1, preset: hull, name: 'Lantern class' });
    const plan = { format: 'ship-drawing/1', name: 'Mule', decks: [{ id: 0, name: 'Main deck' }], parts: [] };
    expect(loadMessage(plan, '')).toEqual({ type: 'ship-drawing:load', version: 1, drawing: plan, name: 'Mule' });
    expect(loadMessage({ format: 'starships-preset/1', kit: 'generic/saucer' }, 'x')).toBeNull();
    expect(loadMessage({ format: 'other' }, 'x')).toBeNull();
    expect(loadMessage(null, 'x')).toBeNull();
  });

  it('has its words in both languages', () => {
    for (const k of Object.keys(PLAN_EN).filter((x) => x.startsWith('plan.presets'))) expect(PLAN_IT[k]).withContext(k).toBeTruthy();
    expect(PLAN_EN['plan.presetsLabel']).toBeTruthy();
  });
});
