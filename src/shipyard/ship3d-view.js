// Looking at a ship's 3D model (ship3d.js): a stage (lights, a soft studio reflection), an orbit
// view in an element, a picture of the model (PNG) and a top view for 2D maps (north up, a
// transparent background, its metres per pixel). Loaded only by the 3D tab and the map demo.

import {
  WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, HemisphereLight, DirectionalLight, AmbientLight,
  PMREMGenerator, ACESFilmicToneMapping, SRGBColorSpace, Color, Vector3, Box3, Mesh, BoxGeometry, MeshBasicMaterial,
  BackSide, OrbitControls,
} from './three.bundle.js';

/** A renderer: sRGB output, filmic tone, a transparent clear when asked. */
export function makeRenderer({ canvas = null, context = null, alpha = false, preserve = false, antialias = true } = {}) {
  const r = new WebGLRenderer({ canvas: canvas || undefined, context: context || undefined, alpha, antialias, preserveDrawingBuffer: preserve });
  r.outputColorSpace = SRGBColorSpace;
  r.toneMapping = ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  if (alpha) r.setClearColor(0x000000, 0);
  return r;
}

/** Lights for a ship: a sky and a ground, a key light from the front above, a cool rim from behind. */
export function addLights(scene) {
  scene.add(new HemisphereLight(0xdfe8ff, 0x2a2420, 0.9));
  const key = new DirectionalLight(0xfff4e6, 2.4);
  key.position.set(0.6, 1, 0.45);
  scene.add(key);
  const rim = new DirectionalLight(0x9fc4ff, 1.1);
  rim.position.set(-0.8, 0.35, -0.6);
  scene.add(rim);
  scene.add(new AmbientLight(0xffffff, 0.15));
}

/** A soft studio reflection for the metal, made from a box with light panels (no picture files). */
export function studio(renderer) {
  const env = new Scene();
  const room = new Mesh(new BoxGeometry(10, 10, 10), new MeshBasicMaterial({ color: 0x3a4250, side: BackSide }));
  env.add(room);
  const panel = (x, y, z, sx, sy, sz, c) => { const m = new Mesh(new BoxGeometry(sx, sy, sz), new MeshBasicMaterial({ color: c })); m.position.set(x, y, z); env.add(m); };
  panel(0, 4.9, 0, 6, 0.1, 6, 0xffffff);
  panel(4.9, 1.5, 0, 0.1, 3, 6, 0xc8d8ff);
  panel(-4.9, 0.5, 2, 0.1, 2, 3, 0xffe0c0);
  panel(0, -4.9, 0, 10, 0.1, 10, 0x1c1a18);
  const pm = new PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.04).texture;
  pm.dispose();
  return tex;
}

/** The camera's distance that shows a box whole at a field of view. */
function fitDistance(size, fov, aspect) {
  const r = size.length() / 2;
  const v = (fov * Math.PI) / 360, h = Math.atan(Math.tan(v) * aspect);
  return (r / Math.sin(Math.min(v, h))) * 0.78;
}

/**
 * An orbit view in an element: `setShip(root)` shows a model (the previous one is disposed),
 * `snapshot()` a PNG of the view, `dispose()` frees it all. Low pixel ratio on small screens.
 */
export function viewer(el, { background = '#1a1d24', onFrame = null } = {}) {
  const renderer = makeRenderer({ preserve: true });
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
  el.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  const scene = new Scene();
  scene.background = new Color(background);
  scene.environment = studio(renderer);
  addLights(scene);
  const camera = new PerspectiveCamera(38, 1, 0.1, 5000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  let ship = null, frame = 0, alive = true, first = true, lastSize = 0;
  const resize = () => {
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(el);
  resize();
  const loop = () => {
    if (!alive) return;
    controls.update();
    renderer.render(scene, camera);
    onFrame?.();
    frame = requestAnimationFrame(loop);
  };
  loop();
  const free = (o) => o.traverse((c) => { c.geometry?.dispose?.(); if (c.material) for (const m of [].concat(c.material)) m.dispose(); });
  return {
    renderer, scene, camera, controls,
    setShip(root, { keepView = true } = {}) {
      if (ship) { scene.remove(ship); free(ship); }
      ship = root;
      scene.add(root);
      const box = new Box3().setFromObject(root), size = box.getSize(new Vector3()), centre = box.getCenter(new Vector3());
      const dist = fitDistance(size, camera.fov, camera.aspect);
      camera.near = Math.max(0.05, dist / 200);
      camera.far = dist * 20;
      camera.updateProjectionMatrix();
      controls.maxDistance = dist * 4;
      controls.minDistance = Math.max(0.5, size.length() * 0.08);
      // a much bigger or smaller ship: frame it again
      const grew = lastSize && (size.length() / lastSize > 1.25 || size.length() / lastSize < 0.8);
      lastSize = size.length();
      if (first || !keepView || grew) {
        // three quarters from the front, starboard side, a little above
        camera.position.set(centre.x + dist * 0.62, centre.y + dist * 0.38, centre.z + dist * 0.68);
        controls.target.copy(centre);
        first = false;
      }
    },
    resetView() { first = true; if (ship) this.setShip(ship, { keepView: false }); },
    snapshot() { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/png'); },
    resize,
    dispose() { alive = false; cancelAnimationFrame(frame); ro?.disconnect(); controls.dispose(); if (ship) free(ship); renderer.dispose(); renderer.domElement.remove(); },
  };
}

/** A picture of a model, three quarters from the front (or straight from above): a PNG data URL. */
export function renderPNG(root, { width = 1200, height = 900, transparent = false, background = '#1a1d24', view = 'three-quarter' } = {}) {
  const renderer = makeRenderer({ alpha: transparent, preserve: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const scene = new Scene();
  if (!transparent) scene.background = new Color(background);
  scene.environment = studio(renderer);
  addLights(scene);
  const parent = root.parent;
  scene.add(root);
  const box = new Box3().setFromObject(root), size = box.getSize(new Vector3()), centre = box.getCenter(new Vector3());
  const camera = new PerspectiveCamera(32, width / height, 0.1, 10000);
  const dist = fitDistance(size, camera.fov, camera.aspect);
  camera.near = dist / 200; camera.far = dist * 10; camera.updateProjectionMatrix();
  if (view === 'top') { camera.up.set(1, 0, 0); camera.position.set(centre.x, centre.y + dist, centre.z); }
  else camera.position.set(centre.x + dist * 0.62, centre.y + dist * 0.38, centre.z + dist * 0.68);
  camera.lookAt(centre);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(root);
  if (parent) parent.add(root);
  scene.environment?.dispose?.();
  renderer.dispose();
  return url;
}

/**
 * A top view for a 2D map: bow up (north when the marker is not turned), starboard right, a
 * transparent background, `size` pixels along the ship's length. Returns {png, width, height,
 * metresPerPixel}: the marker is width × metresPerPixel metres wide on the ground.
 */
export function renderSprite(root, { size = 512 } = {}) {
  const parent = root.parent;
  const scene = new Scene();
  scene.add(root);
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root, true), sz = box.getSize(new Vector3()), centre = box.getCenter(new Vector3());
  const lengthM = Math.max(sz.x, 0.01), beamM = Math.max(sz.z, 0.01);
  const height = size, width = Math.max(8, Math.round(size * beamM / lengthM));
  const renderer = makeRenderer({ alpha: true, preserve: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  scene.environment = studio(renderer);
  addLights(scene);
  const cam = new OrthographicCamera(-beamM / 2, beamM / 2, lengthM / 2, -lengthM / 2, 0.01, sz.y * 4 + 10);
  cam.up.set(1, 0, 0);
  cam.position.set(centre.x, box.max.y + sz.y + 1, centre.z);
  cam.lookAt(centre);
  renderer.render(scene, cam);
  const png = renderer.domElement.toDataURL('image/png');
  scene.remove(root);
  if (parent) parent.add(root);
  scene.environment?.dispose?.();
  renderer.dispose();
  return { png, width, height, metresPerPixel: lengthM / height };
}
