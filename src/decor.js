import * as THREE from 'three';
import { TANK, randRange } from './config.js';
import { applyCaustics, applySway } from './shaders.js';

/* =========================================================
   Procedural decor factories. Each returns a THREE.Group
   with userData: { kind, label, radius, rotatable, removable }
   ========================================================= */

const rockMat = () => {
  const m = new THREE.MeshStandardMaterial({ color: 0x6b6f72, roughness: 0.92, metalness: 0.04, flatShading: true });
  applyCaustics(m, { strength: 0.85 });
  return m;
};

function displacedRock(seedScale, detail = 2, squash = 0.8) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const col = new THREE.Color();
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n =
      Math.sin(x * 3.1 + y * 1.7) * 0.16 +
      Math.sin(y * 4.3 + z * 2.9) * 0.11 +
      Math.sin(z * 5.7 + x * 4.1) * 0.07;
    const s = 1 + n * seedScale;
    pos.setXYZ(i, x * s, y * s * squash, z * s);
    const tone = 0.42 + 0.18 * Math.sin(x * 6 + y * 4 + 2) + 0.08 * Math.sin(z * 9);
    col.setRGB(tone * 1.02, tone * 0.98, tone * 0.94);
    cols.set([col.r, col.g, col.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

export function makeRock(variant = 0) {
  const g = new THREE.Group();
  const mat = rockMat();
  mat.vertexColors = true;
  const mainGeo = displacedRock(0.5 + variant * 0.15, 2, 0.78);
  const main = new THREE.Mesh(mainGeo, mat);
  main.scale.set(randRange(0.7, 1.0), randRange(0.6, 0.9), randRange(0.6, 0.95));
  main.rotation.y = randRange(0, Math.PI * 2);
  main.castShadow = true; main.receiveShadow = true;
  g.add(main);
  // attached small rocks
  const n = 1 + ((variant + 1) % 3);
  for (let i = 0; i < n; i++) {
    const sm = new THREE.Mesh(displacedRock(0.7, 1, 0.8), mat);
    const s = randRange(0.14, 0.3);
    sm.scale.setScalar(s);
    const a = randRange(0, Math.PI * 2);
    sm.position.set(Math.cos(a) * (main.scale.x * 0.9 + s * 0.5), s * 0.4 - 0.05, Math.sin(a) * (main.scale.z * 0.9 + s * 0.5));
    sm.castShadow = true; sm.receiveShadow = true;
    g.add(sm);
  }
  finish(g, 'rock', 'Stone', 1.15);
  return g;
}

/* ---------- driftwood: branchy twisted log ---------- */
function branch(start, dir, len, rad, depth, pts, mat, out) {
  const segs = 6;
  const curvePts = [start.clone()];
  const cur = start.clone();
  const d = dir.clone().normalize();
  for (let i = 0; i < segs; i++) {
    d.x += randRange(-0.35, 0.35);
    d.y = Math.max(-0.15, d.y + randRange(-0.22, 0.22));
    d.z += randRange(-0.35, 0.35);
    d.normalize();
    cur.addScaledVector(d, len / segs);
    curvePts.push(cur.clone());
  }
  const curve = new THREE.CatmullRomCurve3(curvePts);
  const geo = new THREE.TubeGeometry(curve, 14, rad, 7, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  out.add(mesh);
  pts.push(curvePts[curvePts.length - 1]);
  if (depth > 0) {
    for (let i = 0; i < 2; i++) {
      const bd = new THREE.Vector3(randRange(-1, 1), randRange(0.15, 0.8), randRange(-1, 1)).normalize();
      branch(curvePts[3 + i * 2].clone(), bd, len * 0.55, rad * 0.55, depth - 1, pts, mat, out);
    }
  }
}

export function makeDriftwood(variant = 0) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95, metalness: 0 });
  applyCaustics(mat, { strength: 0.5 });
  const tipPts = [];
  branch(
    new THREE.Vector3(-0.9, 0.12, 0),
    new THREE.Vector3(1, 0.12, 0.15),
    1.7, 0.13, variant % 2 === 0 ? 1 : 2, tipPts, mat, g
  );
  finish(g, 'wood', 'Driftwood', 1.3);
  return g;
}

/* ---------- plant: fan of swaying blades ---------- */
export function makePlant(variant = 0) {
  const g = new THREE.Group();
  const hue = variant % 3;
  const baseCol = [0x2f8f56, 0x1f6f4a, 0x4f9f3a][hue];
  const mat = new THREE.MeshStandardMaterial({
    color: baseCol, roughness: 0.7, metalness: 0,
    side: THREE.DoubleSide, transparent: true, opacity: 0.95,
  });
  applySway(mat, { amp: 0.16, speed: 1.1 + hue * 0.2, phase: Math.random() * 6 });
  applyCaustics(mat, { strength: 0.4 });

  const blades = 9 + hue * 4;
  const height = 1.3 + hue * 0.6;
  for (let i = 0; i < blades; i++) {
    const h = height * randRange(0.55, 1.1);
    const w = randRange(0.06, 0.13);
    const geo = new THREE.PlaneGeometry(w, h, 1, 5);
    // taper the blade
    const pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      const k = (y / h) + 0.5;
      pos.setX(v, pos.getX(v) * (1 - k * 0.85));
      pos.setZ(v, Math.sin(k * 2.2) * 0.08 * k);
    }
    geo.translate(0, h / 2, 0);
    geo.computeVertexNormals();
    const blade = new THREE.Mesh(geo, mat);
    const a = (i / blades) * Math.PI * 2 + randRange(-0.3, 0.3);
    blade.position.set(Math.cos(a) * randRange(0.02, 0.18), 0, Math.sin(a) * randRange(0.02, 0.18));
    blade.rotation.y = -a + Math.PI / 2;
    blade.rotation.z = randRange(-0.28, 0.28);
    blade.castShadow = true;
    g.add(blade);
  }
  finish(g, 'plant', 'Plant', 0.55);
  return g;
}

/* ---------- bushy stem plant (riccia-ish cluster) ---------- */
export function makeBush(variant = 0) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2c7d4f, roughness: 0.8, metalness: 0, flatShading: true });
  applySway(mat, { amp: 0.07, speed: 1.4, phase: Math.random() * 6 });
  applyCaustics(mat, { strength: 0.5 });
  const lumps = 7 + variant * 2;
  for (let i = 0; i < lumps; i++) {
    const geo = new THREE.IcosahedronGeometry(randRange(0.12, 0.26), 1);
    const p = geo.attributes.position;
    for (let v = 0; v < p.count; v++) {
      p.setXYZ(v, p.getX(v) * (1 + Math.sin(p.getY(v) * 9) * 0.25), p.getY(v) * 0.8, p.getZ(v) * (1 + Math.cos(p.getX(v) * 8) * 0.25));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    const a = randRange(0, Math.PI * 2), r = randRange(0, 0.3);
    m.position.set(Math.cos(a) * r, randRange(0.06, 0.34), Math.sin(a) * r);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  finish(g, 'bush', 'Bush', 0.5);
  return g;
}

/* ---------- coral: branching tube colony ---------- */
export function makeCoral(variant = 0) {
  const g = new THREE.Group();
  const col = [0xff6f91, 0xffa26b, 0xc77dff][variant % 3];
  const mat = new THREE.MeshStandardMaterial({
    color: col, roughness: 0.55, metalness: 0.05,
    emissive: new THREE.Color(col).multiplyScalar(0.12),
  });
  applySway(mat, { amp: 0.05, speed: 0.8, phase: Math.random() * 6 });
  function limb(start, dir, len, rad, depth) {
    const pts = [start.clone()];
    const cur = start.clone();
    const d = dir.clone().normalize();
    for (let i = 0; i < 4; i++) {
      d.x += randRange(-0.4, 0.4); d.z += randRange(-0.4, 0.4); d.y = Math.abs(d.y) + 0.35;
      d.normalize();
      cur.addScaledVector(d, len / 4);
      pts.push(cur.clone());
    }
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, rad, 6, false), mat);
    mesh.castShadow = true;
    g.add(mesh);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(rad * 1.5, 6, 5), mat);
    cap.position.copy(cur);
    g.add(cap);
    if (depth > 0) {
      for (let i = 0; i < 2; i++) {
        limb(pts[1 + i], new THREE.Vector3(randRange(-1, 1), 1.2, randRange(-1, 1)), len * 0.62, rad * 0.6, depth - 1);
      }
    }
  }
  limb(new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0.1, 1, 0), 0.85, 0.09, 2);
  finish(g, 'coral', 'Coral', 0.55);
  return g;
}

/* ---------- ceramic amphora ornament ---------- */
export function makeAmphora() {
  const g = new THREE.Group();
  const profile = [
    [0.0, 0.0], [0.34, 0.02], [0.46, 0.18], [0.5, 0.45], [0.42, 0.8],
    [0.26, 1.05], [0.2, 1.2], [0.26, 1.32], [0.24, 1.38],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(profile, 24);
  const mat = new THREE.MeshStandardMaterial({ color: 0xb0703c, roughness: 0.5, metalness: 0.08 });
  applyCaustics(mat, { strength: 0.7 });
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);
  // handle
  const hcurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.42, 0.95, 0), new THREE.Vector3(0.68, 1.05, 0),
    new THREE.Vector3(0.62, 0.55, 0), new THREE.Vector3(0.4, 0.5, 0),
  ]);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(hcurve, 12, 0.05, 6, false), mat);
  handle.castShadow = true;
  g.add(handle);
  // dark opening
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(0.2, 16),
    new THREE.MeshStandardMaterial({ color: 0x1a0d06, roughness: 1 })
  );
  hole.rotation.x = -Math.PI / 2;
  hole.position.y = 1.385;
  g.add(hole);
  finish(g, 'ornament', 'Amphora', 0.7);
  return g;
}

/* ---------- treasure chest ---------- */
export function makeChest() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.85 });
  applyCaustics(wood, { strength: 0.6 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9a44c, roughness: 0.3, metalness: 0.9 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 0.56), wood);
  base.position.y = 0.21; base.castShadow = true; base.receiveShadow = true;
  g.add(base);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.9, 12, 1, false, 0, Math.PI), wood);
  lid.rotation.z = Math.PI / 2;
  lid.position.set(0, 0.42, 0);
  lid.castShadow = true;
  g.add(lid);
  for (const x of [-0.32, 0.32]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.6), metal);
    band.position.set(x, 0.21, 0);
    g.add(band);
  }
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.06), metal);
  lock.position.set(0, 0.36, 0.29);
  g.add(lock);
  // inner glow (slightly open feel via emissive slit)
  const glow = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.02, 0.4),
    new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  glow.position.y = 0.44;
  g.add(glow);
  finish(g, 'ornament2', 'Chest', 0.65);
  return g;
}

function finish(g, kind, label, radius) {
  g.userData = { kind, label, radius, decor: true, rotatable: true };
  return g;
}

export const DECOR_CATALOG = [
  { id: 'rock', label: 'Stone', color: '#8d8f92', make: makeRock },
  { id: 'wood', label: 'Driftwood', color: '#7a5d40', make: makeDriftwood },
  { id: 'plant', label: 'Plant', color: '#3f9f63', make: makePlant },
  { id: 'bush', label: 'Bush', color: '#2c7d4f', make: makeBush },
  { id: 'coral', label: 'Coral', color: '#ff6f91', make: makeCoral },
  { id: 'ornament', label: 'Amphora', color: '#b0703c', make: () => makeAmphora() },
  { id: 'ornament2', label: 'Chest', color: '#c9a44c', make: () => makeChest() },
];

const BY_ID = Object.fromEntries(DECOR_CATALOG.map((d) => [d.id, d]));

export function createDecor(id, variant) {
  const def = BY_ID[id];
  if (!def) return null;
  const g = def.make(variant ?? Math.floor(Math.random() * 3));
  return g;
}

/* default curated aquascape layout */
export function defaultLayout() {
  const items = [];
  const push = (id, x, z, ry = 0, s = 1) => items.push({ id, x, z, ry, s, variant: undefined });
  // back-left rock formation (Iwagumi-ish)
  push('rock', -5.2, -2.3, 0.4, 1.5);
  push('rock', -3.4, -2.9, 2.1, 1.0);
  push('rock', -6.4, -0.6, 1.2, 0.85);
  // driftwood reaching across mid-left
  push('wood', -2.2, -0.6, -0.5, 1.25);
  push('wood', 3.4, -2.6, 2.6, 0.9);
  // plants tucked around rocks
  push('plant', -6.6, -2.9, 0, 1.1);
  push('plant', -4.5, -1.2, 0, 0.9);
  push('bush', -2.9, -2.6, 0, 1.0);
  push('bush', 5.6, -2.6, 0, 1.2);
  push('plant', 6.6, -1.4, 0, 1.0);
  // coral accents right
  push('coral', 5.9, 1.8, 0, 1.0);
  push('coral', 4.6, 2.6, 0, 0.75);
  // ornament right-front
  push('ornament', 2.4, 1.9, 2.4, 1.0);
  return items;
}
