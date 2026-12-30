import { absoluteApi, checkSave, drawingOf, isRenderUrl, openMessage, planKind, portraitMove, withRenders } from './ship-plan';
import { PLAN_EN, PLAN_IT } from './plan-strings';

const KEY = 'AbCdEfGhIjKlMnOpQrStUvWx12';
const drawing = (extra: any = {}) => ({ format: 'ship-drawing/1', id: 'sd-1', name: 'Kite', kit: { id: 'generic/wedge', version: 1, licence: 'CC0-1.0' }, params: {}, grid: { cell: 2, unit: 'm' }, decks: [{ id: 0, name: 'Main deck' }], parts: [], licence: { drawing: 'CC-BY-4.0', kit: 'CC0-1.0' }, ...extra });

describe('ship plan (team/ship-plan.ts)', () => {
  it('draws the four ship sheets only', () => {
    expect(planKind('coriolis2e', 'ship')).toBe('coriolis2e/ship');
    expect(planKind('snv', 'ship')).toBe('snv/ship');
    expect(planKind('sta1e', 'starship')).toBe('sta1e/starship');
    expect(planKind('sta2e', 'starship')).toBe('sta2e/starship');
    expect(planKind('bitd', 'crew')).toBeNull();
    expect(planKind('sta2e', 'character')).toBeNull();
    expect(planKind(undefined, undefined)).toBeNull();
  });

  it('finds the drawing on the sheet, and only a ship-drawing/1 one', () => {
    expect(drawingOf({ system: { drawing: drawing() } })?.id).toBe('sd-1');
    expect(drawingOf({ system: { drawing: { format: 'other' } } })).toBeNull();
    expect(drawingOf({})).toBeNull();
  });

  it('the portrait: the plan replaces nothing of the player’s own without asking', () => {
    const ours = `https://agents.example/api/renders/${KEY}.png`;
    expect(isRenderUrl(ours)).toBeTrue();
    expect(isRenderUrl('https://example.org/me.png')).toBeFalse();
    expect(portraitMove('', null)).toBe('set');
    expect(portraitMove(undefined, null)).toBe('set');
    expect(portraitMove('icons/svg/mystery-man.svg', null)).toBe('set');
    expect(portraitMove('systems/sta/assets/icons/default.png', null)).toBe('set');
    expect(portraitMove(ours, null)).toBe('set');
    expect(portraitMove('https://example.org/my-ship.jpg', null)).toBe('ask');
    expect(portraitMove('data:image/png;base64,AAAA', null)).toBe('ask');
    expect(portraitMove('https://example.org/my-ship.jpg', drawing({ sheet: { portrait: 'keep' } }))).toBe('keep');
    expect(portraitMove('https://example.org/my-ship.jpg', drawing({ sheet: { portrait: 'plan' } }))).toBe('set');
  });

  it('opens the shipyard with the fields snapshot, not the drawing twice nor the whole sheet', () => {
    const sheet = { name: 'Kite', img: 'x', aotm: 'c1', system: { modules: { m1: { name: 'Cargo hold' } }, drawing: drawing() }, items: [{ type: 'starshipweapon', name: 'Cannon', system: { secret: 1 } }, { type: 'talent', name: 'T' }] };
    const m = openMessage(sheet, 'coriolis2e/ship', 'it', 'dark', false);
    expect(m.type).toBe('ship-drawing:open');
    expect(m.drawing.id).toBe('sd-1');
    expect(m.sheet.kind).toBe('coriolis2e/ship');
    expect(m.sheet.data.system.drawing).toBeUndefined();
    expect(m.sheet.data.system.modules.m1.name).toBe('Cargo hold');
    expect(m.sheet.data.items).toEqual([{ type: 'starshipweapon', name: 'Cannon' }]);
    expect((m.sheet.data as any).aotm).toBeUndefined();
    expect(m.lang).toBe('it');
    expect(m.theme).toBe('dark');
    expect(sheet.system.drawing).toBeDefined();
    expect(openMessage({ name: 'New' }, 'snv/ship', 'de', 'light', true).lang).toBe('en');
    expect('drawing' in openMessage({ name: 'New' }, 'snv/ship', 'en', 'light', true)).toBeFalse();
  });

  it('checks a save before uploading anything', () => {
    const ok = { type: 'ship-drawing:save', drawing: drawing(), svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', png: 'data:image/png;base64,iVBORw0KGgo=' };
    expect(typeof checkSave(ok)).toBe('object');
    expect(typeof checkSave({ ...ok, type: 'other' })).toBe('string');
    expect(typeof checkSave({ ...ok, drawing: { format: 'x' } })).toBe('string');
    expect(typeof checkSave({ ...ok, svg: '<html>' })).toBe('string');
    expect(typeof checkSave({ ...ok, png: 'data:image/jpeg;base64,AA' })).toBe('string');
    expect(typeof checkSave({ ...ok, png: 'data:image/png;base64,' + 'A'.repeat(1500000) })).toBe('string');
    expect(typeof checkSave({ ...ok, drawing: drawing({ name: 'x'.repeat(140000) }) })).toBe('string');
  });

  it('keeps the pictures by URL on the drawing, and the portrait answer', () => {
    const d = withRenders(drawing({ renders: [{ view: 'top', type: 'image/png', url: 'old' }] }), { png: 'https://a/api/renders/k.png', svg: 'https://a/api/renders/k.svg' }, '2026-12-30T10:00:00Z', 'keep');
    expect(d.renders.length).toBe(2);
    expect(d.renders[0]).toEqual({ view: 'top', deck: 0, type: 'image/png', url: 'https://a/api/renders/k.png', made: '2026-12-30T10:00:00Z' });
    expect(d.renders[1].type).toBe('image/svg+xml');
    expect(d.sheet.portrait).toBe('keep');
    expect(withRenders(drawing({ sheet: { kind: 'snv/ship' } }), { png: null, svg: 'u' }, 't', null).sheet).toEqual({ kind: 'snv/ship' });
  });

  it('makes the API’s relative addresses absolute on this origin', () => {
    expect(absoluteApi('/api/', 'renders/k.png', 'https://agents.example')).toBe('https://agents.example/api/renders/k.png');
    expect(absoluteApi('/api', 'renders/k.png', 'https://agents.example')).toBe('https://agents.example/api/renders/k.png');
    expect(absoluteApi('http://127.0.0.1:59571/api/', 'renders/k.svg', 'http://127.0.0.1:59771')).toBe('http://127.0.0.1:59571/api/renders/k.svg');
  });

  it('words: English and Italian have the same keys, typographic apostrophes', () => {
    expect(Object.keys(PLAN_IT).sort()).toEqual(Object.keys(PLAN_EN).sort());
    for (const v of [...Object.values(PLAN_EN), ...Object.values(PLAN_IT)]) expect(v.includes("'")).withContext(v).toBeFalse();
  });
});
