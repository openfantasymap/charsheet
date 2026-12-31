import { canLoad, loadMessage, presetGroups, presetSources } from './shipyard-presets';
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

  it('asks the presets service first (with the token), then the API', () => {
    const api = (p: string) => '/api/' + p;
    const [svc, aotm, ...rest] = presetSources('https://presets.test/', api);
    expect(rest).toEqual([]);
    expect(svc.list).toBe('https://presets.test/presets');
    expect(svc.one('lantern')).toBe('https://presets.test/presets/lantern');
    expect(svc.one('a/../b')).toBe('https://presets.test/presets/a%2F..%2Fb');
    expect(svc.bearer).toBeTrue();
    expect(aotm.list).toBe('/api/shipyard/presets');
    expect(aotm.one('mule')).toBe('/api/shipyard/presets/mule');
    expect(aotm.bearer).toBeFalse();
  });

  it('asks only the API when the service is off or not an address', () => {
    const api = (p: string) => '/api/' + p;
    for (const v of [undefined, '', 'off', ' ', 'javascript:alert(1)', '//presets.test', 'https://'])
      expect(presetSources(v, api).map((s) => s.list)).withContext(String(v)).toEqual(['/api/shipyard/presets']);
  });

  it('has its words in both languages', () => {
    for (const k of Object.keys(PLAN_EN).filter((x) => x.startsWith('plan.presets'))) expect(PLAN_IT[k]).withContext(k).toBeTruthy();
    expect(PLAN_EN['plan.presetsLabel']).toBeTruthy();
  });
});
