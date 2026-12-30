// Ships on a MapLibre GL map (v4 or v5): a custom layer that draws 3D ships made from ship-drawing/1
// documents (or loaded from GLB files) at a longitude and latitude, with a heading, an altitude and
// their real size (the drawing's grid: metres or feet per square), and a top-view picture for flat
// 2D markers (an image source at true scale). No API key, no dependency on maplibre-gl itself:
// pass the layer to map.addLayer().
//
//   import { shipLayer, shipSprite, spriteCorners } from 'https://starships.ofthemultiverse.org/ship3d-maplibre.js';
//   const ships = shipLayer({ id: 'ships' });
//   map.addLayer(ships);
//   ships.addShip({ id: 'kite', drawing, lngLat: [8.93, 44.41], heading: 45, altitude: 120 });
//   ships.addShip({ id: 'tug', glb: 'https://example.org/tug.glb', lngLat: [8.92, 44.40], heading: 200 });
//
// heading: degrees clockwise from north (where the bow points); altitude: metres above the ground
// of the ship's keel, its lowest point (default 0: it rests on the ground or the sea); scale: a
// factor on the true size (1 = real size). A model sits on its keel, centred in plan, whether made
// from a drawing or loaded from a GLB. Loaded on demand: none of three.js is fetched before.

import { Camera, Scene, Matrix4, Vector3, Box3, AmbientLight, HemisphereLight } from './three.bundle.js';
import { buildShip, loadGLB } from './ship3d.js';
import { makeRenderer, addLights, renderSprite } from './ship3d-view.js';

const EARTH = 40075016.686;   // the equator's length in metres (MapLibre's)

/** A longitude, latitude (and metres up) in MapLibre's mercator units (0..1), and a metre in them there. */
export function mercator([lng, lat], altitude = 0) {
  const x = (180 + lng) / 360;
  const y = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;
  const metre = 1 / (EARTH * Math.cos((lat * Math.PI) / 180));
  return { x, y, z: altitude * metre, metre };
}

/**
 * The custom layer. ships: [{id, drawing | glb, lngLat, heading, altitude, scale, detail}].
 * Returns the layer with addShip, updateShip, removeShip, setExaggeration, ships().
 */
export function shipLayer({ id = 'starships-ships', ships = [], exaggeration = 1, detail = 'low' } = {}) {
  const list = new Map();
  let map = null, renderer = null, scene = null, camera = null, k = exaggeration;
  const repaint = () => map?.triggerRepaint();

  async function place(s) {
    let obj;
    if (s.glb) obj = await loadGLB(s.glb);
    else obj = buildShip(s.drawing, { detail: s.detail || detail, plumes: false, origin: 'keel' });
    const box = new Box3().setFromObject(obj), size = box.getSize(new Vector3());
    const entry = { ...s, obj, height: size.y, metres: { length: size.x, beam: size.z, height: size.y } };
    obj.visible = false;
    if (scene) scene.add(obj);
    list.set(s.id, entry);
    repaint();
    return entry;
  }

  const layer = {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m;
      camera = new Camera();
      scene = new Scene();
      addLights(scene);
      // no studio reflection on a shared context: more plain light instead, so the metal is not dark
      scene.add(new AmbientLight(0xffffff, 0.9));
      scene.add(new HemisphereLight(0xeaf2ff, 0x8a8070, 0.8));
      // drawn into MapLibre's own canvas and context, so the ships share the map's depth
      renderer = makeRenderer({ canvas: m.getCanvas(), context: gl });
      renderer.autoClear = false;
      for (const e of list.values()) scene.add(e.obj);
    },
    render(gl, args) {
      if (!renderer) return;
      const raw = args?.defaultProjectionData?.mainMatrix || args?.modelViewProjectionMatrix || args;
      const m = new Matrix4().fromArray(Array.from(raw));
      renderer.resetState();
      for (const e of list.values()) {
        const c = mercator(e.lngLat, e.altitude ?? 0);
        const s = c.metre * k * (e.scale || 1);
        const l = new Matrix4().makeTranslation(c.x, c.y, c.z).scale(new Vector3(s, -s, s)).multiply(new Matrix4().makeRotationX(Math.PI / 2));
        e.obj.rotation.set(0, Math.PI / 2 - ((e.heading || 0) * Math.PI) / 180, 0);
        for (const o of list.values()) o.obj.visible = o === e;
        camera.projectionMatrix = m.clone().multiply(l);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        renderer.render(scene, camera);
      }
      for (const o of list.values()) o.obj.visible = false;
    },
    onRemove() {
      for (const e of list.values()) e.obj.traverse((o) => { o.geometry?.dispose?.(); });
      renderer?.dispose();
      renderer = null;
      map = null;
    },
    addShip: (s) => place(s),
    updateShip(sid, patch) {
      const e = list.get(sid);
      if (!e) return;
      Object.assign(e, patch);
      repaint();
    },
    removeShip(sid) {
      const e = list.get(sid);
      if (!e) return;
      scene?.remove(e.obj);
      list.delete(sid);
      repaint();
    },
    setExaggeration(v) { k = Math.max(0.01, Number(v) || 1); repaint(); },
    ships: () => [...list.values()].map(({ obj, ...rest }) => rest),
  };
  for (const s of ships) place(s);
  return layer;
}

/**
 * A ship seen from above for a flat marker: {png, width, height, metresPerPixel, lengthM, beamM}.
 * The bow is up in the picture; turn the marker by the heading.
 */
export function shipSprite(drawing, { size = 512, detail = 'medium' } = {}) {
  const s = renderSprite(buildShip(drawing, { detail, plumes: false }), { size });
  return { ...s, lengthM: s.height * s.metresPerPixel, beamM: s.width * s.metresPerPixel };
}

/**
 * The four corners (top left, top right, bottom right, bottom left, as an image source wants them)
 * of a picture of a ship lengthM long and beamM wide, its centre at lngLat, its bow towards heading.
 */
export function spriteCorners([lng, lat], heading, lengthM, beamM) {
  const h = (heading * Math.PI) / 180;
  const north = [Math.sin(h), Math.cos(h)], east = [Math.cos(h), -Math.sin(h)];
  const mLat = 1 / 111320, mLng = 1 / (111320 * Math.cos((lat * Math.PI) / 180));
  const at = (f, r) => {
    const e = north[0] * f + east[0] * r, n = north[1] * f + east[1] * r;
    return [lng + e * mLng, lat + n * mLat];
  };
  const L = lengthM / 2, B = beamM / 2;
  return [at(L, -B), at(L, B), at(-L, B), at(-L, -B)];
}
