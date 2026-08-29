import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { TANK, CAMERA_DEFAULT } from './config.js';
import { causticsUniforms } from './shaders.js';
import { buildEnvironment } from './environment.js';
import { FishManager, SPECIES } from './fish.js';
import { FoodSystem, Reticle, HaloRing, SparkPool } from './effects.js';
import { DECOR_CATALOG, createDecor, defaultLayout } from './decor.js';
import { HUD } from './ui.js';

/* =========================================================
   Renderer / scene / camera
   ========================================================= */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a4258, 0.016);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(CAMERA_DEFAULT.position.x, CAMERA_DEFAULT.position.y, CAMERA_DEFAULT.position.z);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(CAMERA_DEFAULT.target.x, CAMERA_DEFAULT.target.y, CAMERA_DEFAULT.target.z);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 7;
controls.maxDistance = 34;
controls.minPolarAngle = 0.25;
controls.maxPolarAngle = Math.PI / 2 + 0.12;
controls.update();

/* ---------- post ---------- */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.85, 0.82);
composer.addPass(bloom);

const gradePass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      c.x *= uRes.x / uRes.y;
      float ca = 0.0026 + length(c) * 0.004;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + c * ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - c * ca).b;
      // subtle teal grade lift in shadows
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, col * vec3(0.86, 0.97, 1.06), (1.0 - smoothstep(0.0, 0.55, lum)) * 0.5);
      // subtle grain (intentional, kept low)
      float g = (hash(vUv * uRes + fract(uRes.x) * 91.0) - 0.5) * 0.010;
      col += g;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
composer.addPass(gradePass);
composer.addPass(new OutputPass());

/* =========================================================
   World systems
   ========================================================= */
const env = buildEnvironment(scene, renderer);
const fishMgr = new FishManager(scene);
const food = new FoodSystem(scene);
const reticle = new Reticle(scene);
const halo = new HaloRing(scene);
const sparks = new SparkPool(scene);

const decorGroup = new THREE.Group();
scene.add(decorGroup);

/* interaction planes */
const feedPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TANK.yTop - 0.55));
const placePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TANK.yFloor);

/* =========================================================
   State machine: observe | feed | placeArmed | place | remove
   ========================================================= */
const state = {
  mode: 'observe',
  selectedDecor: 'rock',
  selectedObject: null,
  ghost: null,
};

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerInside = false;

function setMode(mode) {
  // finish any pending placement
  if (state.mode === 'place' && mode !== 'place') cancelGhost();
  state.mode = mode;
  hud.setMode(mode);
  if (mode === 'placeArmed') {
    hud.setDecorPalette(true, state.selectedDecor);
    hud.setHint('choose an element — click the sand to place, R rotates, Esc cancels');
    hud.chips.place.chip.textContent = '✦ Placing…';
  } else {
    hud.setDecorPalette(false, null);
    hud.chips.place.chip.textContent = '✦ Place';
    reticle.hide();
  }
  if (mode === 'feed') hud.setHint('click anywhere in the water to scatter food');
  if (mode === 'remove') hud.setHint('click a fish or ornament to remove it');
  if (mode === 'observe') hud.setHint(null);
  if (mode !== 'observe') deselect();
}

/* ---------- decor placement ---------- */
function beginGhost() {
  cancelGhost();
  const g = createDecor(state.selectedDecor);
  if (!g) return;
  state.ghost = g;
  g.traverse((o) => {
    if (!o.material) return;
    o.material = o.material.clone();
    o.material.transparent = true;
    o.material.opacity = 0.55;
    o.castShadow = false;
  });
  scene.add(g);
}
function cancelGhost() {
  if (state.ghost) { scene.remove(state.ghost); disposeTree(state.ghost); state.ghost = null; }
}
function commitGhost(x, z) {
  const g = state.ghost;
  if (!g) return;
  g.position.set(x, TANK.yFloor, z);
  g.userData.selected = false;
  scene.remove(g); disposeTree(g);
  const obj = createDecor(state.selectedDecor);
  obj.position.set(x, TANK.yFloor, z);
  obj.userData.ry = lastGhostRotY;
  obj.rotation.y = lastGhostRotY;
  decorGroup.add(obj);
  beginGhost();
  hud.setHint(`${obj.userData.label} placed — R rotates, click again for another`);
}
let lastGhostRotY = 0;

/* ---------- selection ---------- */
function select(obj) {
  deselect();
  state.selectedObject = obj;
  obj.userData.selected = true;
  halo.attach(obj, obj.userData.radius * 1.25);
  hud.setHint(`${obj.userData.label}: drag to move · R rotate · Del remove · Esc deselect`);
}
function deselect() {
  if (state.selectedObject) state.selectedObject.userData.selected = false;
  state.selectedObject = null;
  halo.detach();
}
function deleteObject(obj) {
  decorGroup.remove(obj);
  disposeTree(obj);
  if (state.selectedObject === obj) deselect();
  hud.setHint(`${obj.userData.label} removed`);
}

function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material.dispose();
    }
  });
}

/* =========================================================
   Input
   ========================================================= */
let dragging = null; // {obj, lastRayT}
let downPos = null;
let downTime = 0;

function updatePointer(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
  pointer.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
}

function raycastDecor() {
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(decorGroup.children, true);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.decor) o = o.parent;
    if (o) return { obj: o, point: h.point };
  }
  return null;
}

function intersectFeed() {
  raycaster.setFromCamera(pointer, camera);
  const p = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(feedPlane, p)) return null;
  if (Math.abs(p.x) > TANK.x - 0.3 || Math.abs(p.z) > TANK.z - 0.3) return null;
  return p;
}
function intersectSand() {
  raycaster.setFromCamera(pointer, camera);
  const p = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(placePlane, p)) return null;
  if (Math.abs(p.x) > TANK.x - 0.5 || Math.abs(p.z) > TANK.z - 0.5) return null;
  return p;
}

canvas.addEventListener('pointermove', (ev) => {
  updatePointer(ev);
  pointerInside = true;

  if (dragging) {
    raycaster.setFromCamera(pointer, camera);
    const p = new THREE.Vector3();
    raycaster.ray.intersectPlane(placePlane, p);
    if (p) {
      dragging.obj.position.x = Math.max(-TANK.x + 0.5, Math.min(TANK.x - 0.5, p.x));
      dragging.obj.position.z = Math.max(-TANK.z + 0.5, Math.min(TANK.z - 0.5, p.z));
    }
    return;
  }

  // hover feedback
  if (state.mode === 'feed') {
    const p = intersectFeed();
    if (p) { reticle.show(p.x, p.y, p.z, 0xffb454); canvas.style.cursor = 'crosshair'; }
    else { reticle.hide(); canvas.style.cursor = 'grab'; }
    return;
  }
  if (state.mode === 'placeArmed' || state.mode === 'place') {
    const p = intersectSand();
    if (p) {
      if (state.ghost) { state.ghost.position.set(p.x, TANK.yFloor, p.z); state.ghost.rotation.y = lastGhostRotY; }
      reticle.show(p.x, p.y, p.z, 0x57e6ff);
      canvas.style.cursor = 'copy';
    } else {
      reticle.hide();
      canvas.style.cursor = 'grab';
    }
    return;
  }
  if (state.mode === 'remove') {
    const hit = raycastDecor();
    const f = hit ? null : fishMgr.pick(raycaster);
    canvas.style.cursor = (hit || f) ? 'pointer' : 'grab';
    return;
  }
  // observe: hover on decor shows pointer
  const hit = raycastDecor();
  canvas.style.cursor = hit ? 'pointer' : 'grab';
});

canvas.addEventListener('pointerleave', () => { pointerInside = false; reticle.hide(); });

canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  updatePointer(ev);
  downPos = { x: ev.clientX, y: ev.clientY };
  downTime = performance.now();

  if (state.mode === 'observe') {
    const hit = raycastDecor();
    if (hit) {
      dragging = { obj: hit.obj, moved: false, startX: ev.clientX, startY: ev.clientY };
      controls.enabled = false;
      select(hit.obj);
    }
  } else if (state.mode === 'remove') {
    const hit = raycastDecor();
    if (hit) { deleteObject(hit.obj); return; }
    raycaster.setFromCamera(pointer, camera);
    const f = fishMgr.pick(raycaster);
    if (f) {
      f.removeT = 0;
      sparks.emit(f.spine[0].x, f.spine[0].y + 0.2, f.spine[0].z);
      hud.setHint(`${f.sp.label} released`);
    }
  }
});

window.addEventListener('pointerup', (ev) => {
  if (dragging) {
    controls.enabled = true;
    const moved = downPos && (Math.abs(ev.clientX - downPos.x) + Math.abs(ev.clientY - downPos.y)) > 6;
    if (!moved) {
      // simple click on selected object while already selected → deselect
      // (keep selection; second click on empty deselects)
    }
    dragging = null;
    return;
  }
  if (ev.button !== 0 || !downPos) return;
  const moved = Math.abs(ev.clientX - downPos.x) + Math.abs(ev.clientY - downPos.y) > 6;
  downPos = null;
  if (moved) return;
  updatePointer(ev);

  if (state.mode === 'feed') {
    const p = intersectFeed();
    if (p) {
      food.drop(p.x, p.y, p.z, 6 + Math.floor(Math.random() * 4));
      sparks.emit(p.x, p.y + 0.3, p.z);
      hud.setHint('food scattered — the fish noticed');
    }
  } else if (state.mode === 'place') {
    const p = intersectSand();
    if (p) commitGhost(p.x, p.z);
  } else if (state.mode === 'observe') {
    const hit = raycastDecor();
    if (!hit) deselect();
  }
});

window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (state.mode === 'placeArmed' || state.mode === 'place') setMode('observe');
    else if (state.selectedObject) deselect();
    else setMode('observe');
    return;
  }
  if ((ev.key === 'r' || ev.key === 'R') && (state.mode === 'place' || state.selectedObject)) {
    lastGhostRotY += Math.PI / 8;
    if (state.ghost) state.ghost.rotation.y = lastGhostRotY;
    if (state.selectedObject) {
      state.selectedObject.rotation.y = (state.selectedObject.rotation.y || 0) + Math.PI / 8;
      hud.setHint('rotated');
    }
    return;
  }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && state.selectedObject) {
    deleteObject(state.selectedObject);
    return;
  }
  if (ev.key === 'f' || ev.key === 'F') setMode(state.mode === 'feed' ? 'observe' : 'feed');
  if (ev.key === 'p' || ev.key === 'P') setMode(state.mode.startsWith('place') ? 'observe' : 'placeArmed');
});

/* =========================================================
   HUD wiring
   ========================================================= */
function stockFish() {
  fishMgr.clear();
  fishMgr.add('gold', -2, 3.2, 1);
  fishMgr.add('gold', 2.4, 4.0, -1.5);
  fishMgr.add('angel', 3.4, 5.2, 0.6);
  fishMgr.add('angel', -4.0, 4.6, -1.2);
  fishMgr.add('gramma', -1.2, 1.8, 2.0);
  fishMgr.add('gramma', 2.0, 1.5, -2.2);
  for (let i = 0; i < 8; i++) {
    fishMgr.add('neon', (Math.random() * 2 - 1) * 5, 2.2 + Math.random() * 1.4, (Math.random() * 2 - 1) * 2.4);
  }
  refreshFishCounts();
}
function refreshFishCounts() {
  const c = fishMgr.counts();
  for (const id of Object.keys(SPECIES)) hud.setFishCount(id, c[id] || 0);
  hud.setStats(fishMgr.fish.filter((f) => f.removeT < 0).length, food.fedCount);
}

const hud = new HUD({
  species: SPECIES,
  decor: DECOR_CATALOG,
  onMode: (m) => setMode(state.mode === m ? 'observe' : m),
  onAddFish: (id) => {
    const f = fishMgr.add(id,
      (Math.random() * 2 - 1) * (TANK.x - 2),
      SPECIES[id].band[0] + Math.random() * (SPECIES[id].band[1] - SPECIES[id].band[0]),
      (Math.random() * 2 - 1) * (TANK.z - 1.5));
    if (f) {
      sparks.emit(f.spine[0].x, f.spine[0].y + 0.2, f.spine[0].z);
      hud.setHint(`${SPECIES[id].label} added`);
      refreshFishCounts();
    } else hud.setHint('tank is full');
  },
  onRemoveFish: (id) => {
    if (fishMgr.removeLast(id)) { hud.setHint(`${SPECIES[id].label} released`); refreshFishCounts(); }
  },
  onSelectDecor: (id) => {
    state.selectedDecor = id;
    hud.setDecorPalette(true, id);
    setMode('place');
    beginGhost();
    hud.setHint(`placing ${DECOR_CATALOG.find((d) => d.id === id).label} — R rotates, Esc done`);
  },
  onPlaceArm: () => {
    if (state.mode.startsWith('place')) { setMode('observe'); }
    else { setMode('placeArmed'); }
  },
  onNewTank: () => {
    newTank();
    hud.setHint('a new tank, freshly scaped');
  },
  onViewReset: () => resetView(true),
});

stockFish();

function newTank() {
  fishMgr.clear();
  food.clear();
  for (const c of [...decorGroup.children]) deleteObject(c);
  applyLayout(defaultLayout());
  stockFish();
  resetView(false);
  setMode('observe');
}

function applyLayout(items) {
  for (const it of items) {
    const obj = createDecor(it.id, it.variant);
    if (!obj) continue;
    obj.position.set(it.x, TANK.yFloor, it.z);
    obj.rotation.y = it.ry || 0;
    obj.scale.setScalar(it.s || 1);
    decorGroup.add(obj);
  }
}

/* ---------- default composition ---------- */
let viewTween = null;
function resetView(animate) {
  const from = { px: camera.position.x, py: camera.position.y, pz: camera.position.z, tx: controls.target.x, ty: controls.target.y, tz: controls.target.z };
  const to = { px: CAMERA_DEFAULT.position.x, py: CAMERA_DEFAULT.position.y, pz: CAMERA_DEFAULT.position.z, tx: CAMERA_DEFAULT.target.x, ty: CAMERA_DEFAULT.target.y, tz: CAMERA_DEFAULT.target.z };
  if (!animate) {
    camera.position.set(to.px, to.py, to.pz);
    controls.target.set(to.tx, to.ty, to.tz);
    controls.update();
    return;
  }
  viewTween = { from, to, t: 0, dur: 1.4 };
}

/* seed default layout with slight variation */
applyLayout(defaultLayout());

/* =========================================================
   Resize + loop
   ========================================================= */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  // keep the tank framed on shorter viewports
  camera.fov = h / w < 0.58 ? 46 : 42;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  gradePass.uniforms.uRes.value.set(w, h);
}
window.addEventListener('resize', onResize);
onResize();

const clock = new THREE.Clock();
let statsTimer = 0;
let ready = false;

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  causticsUniforms.uTime.value = time;

  if (viewTween) {
    viewTween.t += dt / viewTween.dur;
    const k = viewTween.t >= 1 ? 1 : 1 - Math.pow(1 - viewTween.t, 3);
    const f = viewTween.from, o = viewTween.to;
    camera.position.set(f.px + (o.px - f.px) * k, f.py + (o.py - f.py) * k, f.pz + (o.pz - f.pz) * k);
    controls.target.set(f.tx + (o.tx - f.tx) * k, f.ty + (o.ty - f.ty) * k, f.tz + (o.tz - f.tz) * k);
    if (viewTween.t >= 1) viewTween = null;
  }

  controls.update();
  env.update(time);

  const ctx = { food, fish: fishMgr.fish, spark: sparks };
  fishMgr.update(dt, time, ctx);
  food.update(dt, time);
  sparks.update(dt);
  halo.update(time);
  if (state.mode.startsWith('place') && state.ghost && pointerInside) reticle.pulse(time);
  if (state.mode === 'feed' && pointerInside) reticle.pulse(time, 0.9);

  statsTimer += dt;
  if (statsTimer > 0.5) { statsTimer = 0; refreshFishCounts(); }

  composer.render();

  if (!ready && time > 0.8) {
    ready = true;
    document.getElementById('loading').classList.add('done');
    document.body.classList.add('ready');
  }
}
renderer.setAnimationLoop(tick);

// expose for debugging in console
window.__aquarium = { scene, camera, fishMgr, food, state };
