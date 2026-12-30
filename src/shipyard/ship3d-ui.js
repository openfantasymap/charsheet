// The editor's 3D tab: the model of the drawing in an orbit view, its colours and details, and its
// exports (GLB, a picture, a top view for maps). Loaded the first time the tab is opened, so the
// deck-plan editor never downloads three.js unless someone looks at the model.

import { buildShip, exportGLB } from './ship3d.js';
import { viewer, renderPNG, renderSprite } from './ship3d-view.js';
import { modelParams, procParams, RANGES, DETAILS, ENGINES, DEFAULTS } from './model3d.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const PHONE = () => typeof matchMedia !== 'undefined' && (matchMedia('(max-width: 760px)').matches || matchMedia('(pointer: coarse)').matches);

/**
 * Mounts the 3D tab in `el`. api: {drawing() → the drawing, setModel(params, commit), t(key, p),
 * status(msg, opts), download(name, data, type), fileName(), readOnly()}.
 */
export function mount3d(el, api) {
  const t = api.t;
  el.innerHTML = `
    <div class="v3d-canvas" id="v3d-canvas"><button type="button" class="btn small v3d-reset" id="v3d-reset">${esc(t('v3dResetView'))}</button></div>
    <p class="hint v3d-hint">${esc(t('v3dHow'))}</p>
    <p class="v3d-size" id="v3d-size" aria-live="polite"></p>
    <div class="v3d-controls">
      <fieldset class="v3d-group"><legend>${esc(t('v3dColours'))}</legend>
        ${['hull', 'accent', 'glow', 'window'].map((k) => `<label class="v3d-colour"><input type="color" data-colour="${k}"><span>${esc(t('v3dColour_' + k))}</span></label>`).join('')}
      </fieldset>
      <fieldset class="v3d-group"><legend>${esc(t('v3dLook'))}</legend>
        <label class="field">${esc(t('v3dDetail'))}<select id="v3d-detail">${DETAILS.map((k) => `<option value="${k}">${esc(t('v3dDetail_' + k))}</option>`).join('')}</select></label>
        <label class="field">${esc(t('v3dEngine'))}<select id="v3d-engine">${ENGINES.map((k) => `<option value="${k}">${esc(t('v3dEngine_' + k))}</option>`).join('')}</select></label>
        ${['greebles', 'weathering', 'windows'].map((k) => `<label class="slider" data-row="${k}"><span>${esc(t('v3d_' + k))}</span><output id="v3d-o-${k}"></output><input type="range" data-num="${k}" min="${RANGES[k][0]}" max="${RANGES[k][1]}" step="${RANGES[k][2]}"></label>`).join('')}
        <p class="hint" id="v3d-deck-note">${esc(t('v3dDeckNote'))}</p>
        <label class="check"><input type="checkbox" id="v3d-xray"> <span>${esc(t('v3dXray'))}</span></label>
        <div class="v3d-actions">
          <button type="button" class="btn small" id="v3d-random">${esc(t('v3dRandom'))}</button>
        </div>
      </fieldset>
      <fieldset class="v3d-group"><legend>${esc(t('v3dExport'))}</legend>
        <p class="hint">${esc(t('v3dExportLede'))}</p>
        <div class="row">
          <button type="button" class="btn small" id="v3d-glb">${esc(t('v3dGlb'))}</button>
          <button type="button" class="btn small" id="v3d-png">${esc(t('v3dPng'))}</button>
          <button type="button" class="btn small" id="v3d-sprite">${esc(t('v3dSprite'))}</button>
        </div>
      </fieldset>
    </div>`;
  const $ = (id) => el.querySelector('#' + id);
  let view = null;
  try {
    view = viewer($('v3d-canvas'));
    view.renderer.domElement.setAttribute('role', 'img');
  } catch (e) {
    $('v3d-canvas').innerHTML = `<p class="warn">${esc(t('v3dNoWebgl'))}</p>`;
    api.status(t('v3dNoWebgl'), { bad: true });
  }
  let xray = false, timer = 0, lastKey = '';
  const phone = PHONE();
  const local = { detail: null };   // the view's detail on a phone when the drawing names none

  const params = () => modelParams(api.drawing());
  const detailFor = (p) => (api.drawing().model3d?.params?.detail ? p.detail : local.detail || (phone ? 'low' : p.detail));

  function rebuild(force = false) {
    if (!view) return;
    const d = api.drawing(), p = params();
    const key = JSON.stringify([d.kit, d.params, d.decks, d.parts, d.openings, d.grid, d.model3d, d.id, xray, detailFor(p)]);
    if (!force && key === lastKey) return;
    lastKey = key;
    const t0 = performance.now();
    const root = buildShip(d, { detail: detailFor(p), xray });
    view.setShip(root);
    const u = root.userData;
    $('v3d-size').textContent = t('v3dSize', { l: fmt(u.metres.length), b: fmt(u.metres.beam), h: fmt(u.metres.height), n: u.triangles.toLocaleString(), ms: Math.round(performance.now() - t0) });
    view.renderer.domElement.setAttribute('aria-label', t('v3dAlt', { name: d.name, l: fmt(u.metres.length) }));
  }
  const fmt = (v) => (v >= 100 ? Math.round(v) : +v.toFixed(1)).toLocaleString();

  function fill() {
    const p = params(), d = api.drawing(), ro = api.readOnly();
    for (const inp of el.querySelectorAll('[data-colour]')) { inp.value = p.palette[inp.dataset.colour]; inp.disabled = ro; }
    $('v3d-detail').value = detailFor(p);
    $('v3d-engine').value = p.engine;
    $('v3d-engine').disabled = ro;
    for (const inp of el.querySelectorAll('[data-num]')) {
      const k = inp.dataset.num;
      if (document.activeElement !== inp) inp.value = p[k];
      inp.disabled = ro;
      $('v3d-o-' + k).textContent = Math.round(p[k] * 100) + '%';
    }
    $('v3d-random').disabled = ro;
  }

  /** Changes model3d's parameters: live while a slider moves, kept (undo) when it is let go. */
  function change(patch, commit) {
    const p = params();
    const next = procParams({ ...p, ...patch, palette: { ...p.palette, ...(patch.palette || {}) } });
    api.setModel(next, commit);
    fill();
    schedule();
  }
  for (const inp of el.querySelectorAll('[data-colour]')) {
    inp.oninput = () => change({ palette: { [inp.dataset.colour]: inp.value } }, false);
    inp.onchange = () => change({ palette: { [inp.dataset.colour]: inp.value } }, true);
  }
  for (const inp of el.querySelectorAll('[data-num]')) {
    inp.oninput = () => change({ [inp.dataset.num]: Number(inp.value) }, false);
    inp.onchange = () => change({ [inp.dataset.num]: Number(inp.value) }, true);
  }
  $('v3d-engine').onchange = (e) => change({ engine: e.target.value }, true);
  $('v3d-detail').onchange = (e) => {
    if (api.readOnly()) { local.detail = e.target.value; rebuild(); return; }
    change({ detail: e.target.value }, true);
  };
  $('v3d-xray').onchange = (e) => { xray = e.target.checked; rebuild(); };
  $('v3d-random').onclick = () => { change({ seed: Math.floor(Math.random() * 0xffffffff) }, true); api.status(t('v3dRandomDone')); };
  if ($('v3d-reset')) $('v3d-reset').onclick = () => view?.resetView();

  const busy = async (btn, fn) => {
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = t('v3dWorking');
    try { await fn(); } catch (e) { api.status(t('v3dFailed', { why: String(e?.message || e) }), { bad: true }); }
    btn.textContent = label;
    btn.disabled = false;
  };
  $('v3d-glb').onclick = () => busy($('v3d-glb'), async () => {
    const d = api.drawing();
    const glb = await exportGLB(buildShip(d, { detail: params().detail, plumes: false }));
    api.download(`${api.fileName()}.glb`, glb, 'model/gltf-binary');
    api.status(t('v3dGlbDone', { kb: Math.round(glb.byteLength / 1024) }));
  });
  $('v3d-png').onclick = () => busy($('v3d-png'), async () => {
    const png = renderPNG(buildShip(api.drawing(), { detail: params().detail }), { width: 1600, height: 1200 });
    api.download(`${api.fileName()}-3d.png`, png, 'image/png');
  });
  $('v3d-sprite').onclick = () => busy($('v3d-sprite'), async () => {
    const s = renderSprite(buildShip(api.drawing(), { detail: params().detail }), { size: 1024 });
    api.download(`${api.fileName()}-top.png`, s.png, 'image/png');
    api.status(t('v3dSpriteDone', { w: s.width, h: s.height, m: +(s.metresPerPixel * 100).toFixed(1) }));
  });

  function schedule() { clearTimeout(timer); timer = setTimeout(() => rebuild(), 120); }

  fill();
  rebuild(true);
  return {
    update() { fill(); schedule(); },
    show() { view?.resize(); fill(); rebuild(); },
    snapshot: () => view?.snapshot(),
    dispose() { clearTimeout(timer); view?.dispose(); el.innerHTML = ''; },
    get view() { return view; },
  };
}

export { DEFAULTS };
