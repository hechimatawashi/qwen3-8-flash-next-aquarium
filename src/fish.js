import * as THREE from 'three';
import { TANK, MAX_FISH, randRange, clampInterior } from './config.js';

/* =========================================================
   Species definitions
   ========================================================= */
const UP = new THREE.Vector3(0, 1, 0);
const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _m = new THREE.Matrix4();

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Fish-like body silhouette: thin caudal peduncle at t=0 (tail),
// deepest point forward of center (~t 0.6), blunt rounded snout at t=1.
function fishProfile(rearExp, frontExp, peak = 0.6) {
  const a = peak, b = 1 - peak;
  const norm = Math.pow(a, rearExp) * Math.pow(b, frontExp);
  return (t) => {
    const tc = Math.max(0, Math.min(1, t));
    const raw = Math.pow(tc, rearExp) * Math.pow(1 - tc, frontExp);
    // rounded snout: avoid needle tip
    const snout = 0.55 + 0.45 * Math.sin(Math.min(1, (1 - tc) / 0.22) * Math.PI * 0.5);
    return Math.max(0.02, (raw / norm) * snout);
  };
}

export const SPECIES = {
  neon: {
    id: 'neon', label: 'Neon Tetra', swatch: '#3fd7ff',
    bodyLen: 0.72, maxR: 0.105, squash: 0.95, dorsalH: 0.07, tailH: 0.2,
    speed: 1.15, burst: 2.3, turn: 3.4, band: [1.4, 5.6],
    school: 8, wiggle: 9.5,
    profile: fishProfile(0.42, 0.22),
    color: (t, c) => {
      if (t > 0.42 && t < 0.92) c.setRGB(0.95, 0.12, 0.18);          // red rear
      else c.setRGB(0.25, 0.45, 0.55);                                 // steel front
      if (t > 0.18 && t < 0.88) {
        c.lerp(new THREE.Color(0.15, 0.95, 1.0), 0.85);               // neon stripe (front-ish)
        if (t > 0.5) c.lerp(new THREE.Color(0.95, 0.15, 0.25), 0.55);
      }
      return c;
    },
  },
  gold: {
    id: 'gold', label: 'Golden Barb', swatch: '#ffb454',
    bodyLen: 1.4, maxR: 0.30, squash: 1.15, dorsalH: 0.26, tailH: 0.38,
    speed: 0.85, burst: 1.7, turn: 2.0, band: [1.0, 4.8],
    school: 0, wiggle: 6.0,
    profile: fishProfile(0.5, 0.35),
    color: (t, c) => {
      c.setRGB(1.0, 0.62 + 0.2 * t, 0.16 + 0.1 * (1 - t));
      const band = Math.cos(t * 26.0);
      if (band > 0.82) c.multiplyScalar(0.45);                        // dark vertical bars
      if (t < 0.2) c.lerp(new THREE.Color(1.0, 0.9, 0.6), 0.3);
      return c;
    },
  },
  angel: {
    id: 'angel', label: 'Angelfish', swatch: '#cfd8e8',
    bodyLen: 1.2, maxR: 0.22, squash: 3.0, dorsalH: 0.5, tailH: 0.4,
    speed: 0.6, burst: 1.4, turn: 1.6, band: [2.0, 6.6],
    school: 0, wiggle: 4.2,
    profile: fishProfile(0.55, 0.5),
    color: (t, c) => {
      c.setRGB(0.82, 0.86, 0.92);
      const stripe = Math.sin(t * 15.0);
      if (stripe > 0.55) c.multiplyScalar(0.18);                      // black bands
      if (t < 0.25) c.lerp(new THREE.Color(0.2, 0.2, 0.24), 0.4);
      return c;
    },
  },
  gramma: {
    id: 'gramma', label: 'Royal Gramma', swatch: '#9a5cff',
    bodyLen: 0.95, maxR: 0.17, squash: 0.9, dorsalH: 0.18, tailH: 0.28,
    speed: 0.75, burst: 1.9, turn: 2.6, band: [0.7, 3.4],
    school: 0, wiggle: 7.0,
    profile: fishProfile(0.46, 0.28),
    color: (t, c) => {
      if (t < 0.5) c.setRGB(0.42, 0.16, 0.86);                        // violet fore
      else c.setRGB(1.0, 0.85, 0.2);                                  // gold aft
      if (t > 0.44 && t < 0.56) c.lerp(new THREE.Color(0.05, 0.05, 0.1), 0.6);
      return c;
    },
  },
};

/* =========================================================
   In-place tube mesh driven by a fish spine
   ========================================================= */
const _cP = new THREE.Vector3();
const _cT = new THREE.Vector3();
const _cN = new THREE.Vector3();
const _cB = new THREE.Vector3();

function catmull(a, b, c, d, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

class BodyMesh {
  constructor(sp, tubSeg = 26, radSeg = 10) {
    this.sp = sp; this.T = tubSeg; this.R = radSeg;
    const vCount = (tubSeg + 1) * (radSeg + 1);
    this.posArr = new Float32Array(vCount * 3);
    this.nrmArr = new Float32Array(vCount * 3);
    this.geometry = new THREE.BufferGeometry();
    const uv = new Float32Array(vCount * 2);
    for (let i = 0; i <= tubSeg; i++) {
      for (let j = 0; j <= radSeg; j++) {
        uv[(i * (radSeg + 1) + j) * 2] = i / tubSeg;
        uv[(i * (radSeg + 1) + j) * 2 + 1] = j / radSeg;
      }
    }
    const idx = [];
    for (let i = 0; i < tubSeg; i++) {
      for (let j = 0; j < radSeg; j++) {
        const a = i * (radSeg + 1) + j, b = a + radSeg + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.nrmArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setIndex(idx);

    // precomputed profile + colors
    this.profile = new Float32Array(this.T + 1);
    const colArr = new Float32Array(vCount * 3);
    const col = new THREE.Color();
    for (let i = 0; i <= this.T; i++) {
      const t = i / this.T;
      this.profile[i] = Math.max(0.0015, sp.profile(t) * sp.maxR);
    }
    for (let i = 0; i <= this.T; i++) {
      sp.color(i / this.T, col);
      for (let j = 0; j <= this.R; j++) {
        const k = (i * (this.R + 1) + j) * 3;
        // subtle belly lightening
        colArr[k] = col.r; colArr[k + 1] = col.g; colArr[k + 2] = col.b;
      }
    }
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    this.frames = [];
    for (let i = 0; i <= this.T; i++) this.frames.push({ p: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() });
  }

  sampleCurve(t, out) {
    const pts = this.spine;
    const n = pts.length - 1;
    let seg = Math.min(Math.floor(t * n), n - 1);
    const lt = t * n - seg;
    const p0 = pts[Math.max(0, seg - 1)], p1 = pts[seg], p2 = pts[seg + 1], p3 = pts[Math.min(n, seg + 2)];
    out.set(
      catmull(p0.x, p1.x, p2.x, p3.x, lt),
      catmull(p0.y, p1.y, p2.y, p3.y, lt),
      catmull(p0.z, p1.z, p2.z, p3.z, lt)
    );
    return out;
  }

  update(spine) {
    this.spine = spine;
    const { T, R } = this;
    let prevN = null;
    for (let i = 0; i <= T; i++) {
      const t = i / T;
      const fr = this.frames[i];
      this.sampleCurve(t, fr.p);
      const e = 0.006;
      this.sampleCurve(Math.max(0, t - e), _cP);
      this.sampleCurve(Math.min(1, t + e), _cT);
      _cT.sub(_cP);
      if (_cT.lengthSq() < 1e-9) _cT.set(1, 0, 0);
      _cT.normalize();
      fr.t = fr.t || new THREE.Vector3();
      fr.t.copy(_cT);
      // roll-minimizing frame
      let n;
      if (!prevN) {
        n = _r.crossVectors(_cT, UP);
        if (n.lengthSq() < 1e-6) n.set(0, 0, 1);
        n.normalize();
      } else {
        _u.crossVectors(_cT, prevN).normalize();
        n = _r.crossVectors(_u, _cT).normalize();
      }
      prevN = fr.n.copy(n);
      fr.b.crossVectors(_cT, fr.n).normalize();
    }
    const pos = this.posArr, nrm = this.nrmArr;
    for (let i = 0; i <= T; i++) {
      const fr = this.frames[i];
      const w = this.profile[i];
      const h = w * this.sp.squash;
      for (let j = 0; j <= R; j++) {
        const a = (j / R) * Math.PI * 2;
        const cy = Math.cos(a), sy = Math.sin(a);
        const k = (i * (R + 1) + j) * 3;
        pos[k] = fr.p.x + fr.n.x * (cy * w) + fr.b.x * (sy * h);
        pos[k + 1] = fr.p.y + fr.n.y * (cy * w) + fr.b.y * (sy * h);
        pos[k + 2] = fr.p.z + fr.n.z * (cy * w) + fr.b.z * (sy * h);
      }
    }
    this.geometry.computeVertexNormals();
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }

  frameAt(t) {
    const i = Math.max(0, Math.min(this.T, Math.round(t * this.T)));
    return this.frames[i];
  }
}

/* =========================================================
   Single fish
   ========================================================= */
let FISH_SEQ = 0;

class Fish {
  constructor(species, x, y, z) {
    this.sp = species;
    this.id = FISH_SEQ++;
    this.seg = 8;
    this.segLen = (species.bodyLen * 0.88) / (this.seg - 1);
    this.spine = [];
    for (let i = 0; i < this.seg; i++) this.spine.push(new THREE.Vector3(x - i * this.segLen, y, z));

    this.group = new THREE.Group();

    // body
    this.body = new BodyMesh(species);
    this.bodyMat = species._mat || (species._mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.42, metalness: 0.12,
      side: THREE.DoubleSide, flatShading: false,
    }));
    this.bodyMesh = new THREE.Mesh(this.body.geometry, this.bodyMat);
    this.bodyMesh.castShadow = true;
    this.group.add(this.bodyMesh);

    // fin material (translucent, tinted)
    const finCol = new THREE.Color();
    species.color(0.95, finCol).multiplyScalar(0.9);
    const finMat = new THREE.MeshStandardMaterial({
      color: finCol, transparent: true, opacity: 0.55, roughness: 0.6,
      side: THREE.DoubleSide, depthWrite: false,
    });
    this.finMat = finMat;

    // tail: 12 tris
    this.tailGeo = new THREE.BufferGeometry();
    this.tailArr = new Float32Array(36 * 3);
    this.tailGeo.setAttribute('position', new THREE.BufferAttribute(this.tailArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.tailGeo.setIndex([...Array(36).keys()]);
    this.tail = new THREE.Mesh(this.tailGeo, finMat);
    this.tail.castShadow = true;
    this.group.add(this.tail);

    // dorsal: strip along back
    this.dorsalSegs = 6;
    this.dorsalGeo = new THREE.BufferGeometry();
    this.dorsalArr = new Float32Array(this.dorsalSegs * 6 * 3);
    this.dorsalGeo.setAttribute('position', new THREE.BufferAttribute(this.dorsalArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.dorsalGeo.setIndex([...Array(this.dorsalSegs * 6).keys()]);
    this.dorsal = new THREE.Mesh(this.dorsalGeo, finMat);
    this.group.add(this.dorsal);

    // pectorals: two small flapping fins
    this.pecGeo = new THREE.BufferGeometry();
    this.pecArr = new Float32Array(2 * 3 * 2 * 3);
    this.pecGeo.setAttribute('position', new THREE.BufferAttribute(this.pecArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.pecGeo.setIndex([...Array(2 * 3 * 2).keys()]);
    this.pecs = new THREE.Mesh(this.pecGeo, finMat);
    this.group.add(this.pecs);

    // eyes: fixed in head frame, group re-oriented per frame
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0a0a10, roughness: 0.2, metalness: 0.3 });
    this.eyeGroup = new THREE.Group();
    const eyeR = Math.max(0.018, species.maxR * 0.34);
    const eyeGeo = new THREE.SphereGeometry(eyeR, 8, 6);
    const eL = new THREE.Mesh(eyeGeo, eyeMat); const eR = new THREE.Mesh(eyeGeo, eyeMat);
    eL.position.set(species.bodyLen * 0.06, species.maxR * 0.35, species.maxR * 0.62);
    eR.position.set(species.bodyLen * 0.06, species.maxR * 0.35, -species.maxR * 0.62);
    this.eyeGroup.add(eL, eR);
    this.group.add(this.eyeGroup);

    // motion state
    this.vel = new THREE.Vector3(randRange(-0.3, 0.3), 0, randRange(-0.3, 0.3)).normalize().multiplyScalar(species.speed);
    this.target = new THREE.Vector3(x, y, z);
    this.targetTimer = 0;
    this.phase = Math.random() * Math.PI * 2;
    this.speedScale = 1;
    this.excited = 0;
    this.scalePop = 0;
    this.dead = false;
    this.removeT = -1;
    this.schoolOffset = new THREE.Vector3(randRange(-0.9, 0.9), randRange(-0.5, 0.5), randRange(-0.6, 0.6));
  }

  wanderPoint(out) {
    const sp = this.sp;
    out.set(
      randRange(-TANK.x + 1.2, TANK.x - 1.2),
      randRange(sp.band[0], sp.band[1]),
      randRange(-TANK.z + 1.0, TANK.z - 1.0)
    );
  }

  steerTo(point, speedMul, dt, ctx) {
    _f.copy(point).sub(this.spine[0]);
    const dist = _f.length();
    if (dist > 1e-5) {
      _f.normalize();
      // wall avoidance blends into steering
      const head = this.spine[0];
      const m = 1.1;
      const away = _scratch[3].set(0, 0, 0);
      if (head.x > TANK.x - m) away.x -= (head.x - (TANK.x - m));
      if (head.x < -TANK.x + m) away.x += ((-TANK.x + m) - head.x);
      if (head.z > TANK.z - m) away.z -= (head.z - (TANK.z - m));
      if (head.z < -TANK.z + m) away.z += ((-TANK.z + m) - head.z);
      if (head.y > TANK.yTop - 0.7) away.y -= (head.y - (TANK.yTop - 0.7));
      if (head.y < TANK.yFloor + 0.5) away.y += ((TANK.yFloor + 0.5) - head.y);
      if (away.lengthSq() > 1e-6) {
        away.normalize();
        _f.lerp(away, 0.75);
        _f.normalize();
      }
      const desiredSpeed = this.sp.speed * speedMul;
      const turn = this.sp.turn * (0.6 + this.excited * 0.8);
      this.vel.lerp(_f.multiplyScalar(desiredSpeed), Math.min(1, turn * dt));
    }
  }

  update(dt, time, ctx) {
    const sp = this.sp;

    // spawn pop
    if (this.scalePop < 1) this.scalePop = Math.min(1, this.scalePop + dt * 2.2);

    // removal fade
    if (this.removeT >= 0) {
      this.removeT += dt;
      const k = 1 - this.removeT / 0.5;
      this.fade = Math.max(0.001, k * k);
      this._animateBody(time, dt, 0.2);
      if (this.removeT > 0.5) this.dead = true;
      return;
    }

    // ------- decide behavior -------
    this.excited = Math.max(0, this.excited - dt * 0.6);
    let speedMul = 1;
    let foodTarget = null;
    if (ctx.food) {
      foodTarget = ctx.food.nearest(this.spine[0].x, this.spine[0].y, this.spine[0].z, 6.5);
    }

    if (foodTarget) {
      // race to food
      speedMul = sp.burst / sp.speed;
      this.steerTo(foodTarget, speedMul, dt, ctx);
      this.excited = 1;
      // eat when close
      const d = this.spine[0].distanceTo(foodTarget);
      if (d < 0.34 && foodTarget.y < TANK.yTop - 0.3) {
        ctx.food.eat(foodTarget);
        if (ctx.spark) ctx.spark.emit(foodTarget.x, foodTarget.y + 0.1, foodTarget.z);
        // lingering: after eating, keep hunting if more food exists
      }
    } else if (sp.school > 0) {
      // school: cohere + separate around school mates and wander point
      this.targetTimer -= dt;
      if (this.targetTimer <= 0) {
        this.wanderPoint(this.leaderTarget || (this.leaderTarget = new THREE.Vector3()));
        this.targetTimer = randRange(4, 8);
      }
      _u.copy(this.leaderTarget).add(this.schoolOffset);
      // separation
      const sep = _v3();
      for (const other of ctx.fish) {
        if (other === this || other.sp !== sp || other.removeT >= 0) continue;
        const d = this.spine[0].distanceTo(other.spine[0]);
        if (d < 0.55 && d > 1e-4) {
          sep.add(_v4().copy(this.spine[0]).sub(other.spine[0]).multiplyScalar((0.55 - d) / d));
        }
      }
      _u.add(sep.multiplyScalar(0.4));
      _u.x = Math.max(-TANK.x + 1, Math.min(TANK.x - 1, _u.x));
      _u.y = Math.max(sp.band[0], Math.min(sp.band[1], _u.y));
      _u.z = Math.max(-TANK.z + 0.8, Math.min(TANK.z - 0.8, _u.z));
      this.steerTo(_u, 1, dt, ctx);
    } else {
      // solitary cruise
      this.targetTimer -= dt;
      if (this.targetTimer <= 0 || this.spine[0].distanceTo(this.target) < 1.2) {
        this.wanderPoint(this.target);
        this.targetTimer = randRange(4, 9);
        this.speedScale = randRange(0.55, 1.15);
      }
      this.steerTo(this.target, this.speedScale, dt, ctx);
    }

    // ------- integrate head -------
    const head = this.spine[0];
    head.addScaledVector(this.vel, dt);
    const cl = clampInterior(head.x, head.y, head.z, 0.55);
    head.set(cl[0], cl[1], cl[2]);

    this._animateBody(time, dt, Math.max(0.25, this.vel.length() / sp.speed));
  }

  _animateBody(time, dt, energy) {
    const sp = this.sp;
    // follow-the-leader spine
    const head = this.spine[0];
    for (let i = 1; i < this.seg; i++) {
      const prev = this.spine[i - 1], cur = this.spine[i];
      _f.subVectors(prev, cur);
      const len = _f.length();
      if (len > 1e-6) cur.addScaledVector(_f, 1 - this.segLen / len);
    }
    // lateral undulation (tail sways more)
    const w = sp.wiggle * (0.55 + 0.75 * energy) * (0.5 + 0.5 * this.excited);
    // perpendicular to heading, world-up based
    _f.copy(this.vel).normalize();
    _r.crossVectors(_f, UP).normalize();
    if (!isFinite(_r.x)) _r.set(0, 0, 1);
    for (let i = 1; i < this.seg; i++) {
      const k = i / (this.seg - 1);
      this.spine[i].addScaledVector(_r, Math.sin(time * w - k * 4.2 + this.phase) * 0.028 * k * energy * sp.bodyLen);
    }

    // rebuild tube
    this.body.update(this.spine);

    // orient eyes with head frame (x=forward, y=up, z=lateral)
    const fr0 = this.body.frameAt(0.02);
    _v5().copy(fr0.b).multiplyScalar(-1);
    _m.makeBasis(fr0.t, _v5(), fr0.n);
    this.eyeGroup.quaternion.setFromRotationMatrix(_m);
    this.eyeGroup.position.copy(fr0.p);

    // ------- tail -------
    const tailFr = this.body.frameAt(0.0);
    const t0 = tailFr.p;
    const tx = tailFr.t, tn = tailFr.n, tb = tailFr.b;
    const sweep = Math.sin(time * w + 1.4 + this.phase) * 0.45 * energy * sp.bodyLen;
    const L = sp.tailH * 1.25, H = sp.tailH;
    // 12 triangles: forked caudal fin
    const ta = this.tailArr;
    let p = 0;
    function put(x, y, z) { ta[p++] = x; ta[p++] = y; ta[p++] = z; }
    function pt(u, v, swp) {
      put(
        t0.x - tx.x * u + tn.x * swp + tb.x * v,
        t0.y - tx.y * u + tn.y * swp + tb.y * v,
        t0.z - tx.z * u + tn.z * swp + tb.z * v
      );
    }
    // upper lobe
    pt(0, 0, 0); pt(L * 0.55, H * 0.95, sweep * 0.5); pt(L * 0.2, H * 0.3, sweep * 0.25);
    pt(0, 0, 0); pt(L * 0.2, H * 0.3, sweep * 0.25); pt(L * 0.1, H * 0.05, sweep * 0.1);
    pt(0, 0, 0); pt(L, H, sweep); pt(L * 0.55, H * 0.95, sweep * 0.5);
    pt(0, 0, 0); pt(L * 0.9, H * 0.55, sweep * 0.85); pt(L, H, sweep);
    // lower lobe
    pt(0, 0, 0); pt(L * 0.2, -H * 0.3, sweep * 0.25); pt(L * 0.55, -H * 0.95, sweep * 0.5);
    pt(0, 0, 0); pt(L * 0.1, -H * 0.05, sweep * 0.1); pt(L * 0.2, -H * 0.3, sweep * 0.25);
    pt(0, 0, 0); pt(L * 0.55, -H * 0.95, sweep * 0.5); pt(L, -H, sweep);
    pt(0, 0, 0); pt(L, -H, sweep); pt(L * 0.9, -H * 0.55, sweep * 0.85);
    this.tailGeo.attributes.position.needsUpdate = true;
    this.tailGeo.computeVertexNormals();
    this.tailGeo.computeBoundingSphere();

    // ------- dorsal ------- (vertical plane: tangent x world-up)
    const ds = this.dorsalSegs;
    const da = this.dorsalArr;
    let q = 0;
    const h0 = sp.dorsalH;
    for (let i = 0; i < ds; i++) {
      const tA = 0.32 + (i / ds) * 0.5;
      const tB = 0.32 + ((i + 1) / ds) * 0.5;
      const fa = this.body.frameAt(tA), fb = this.body.frameAt(tB);
      const ha = Math.sin(((i / ds) * 0.9 + 0.05) * Math.PI) * h0;
      const hb = Math.sin((((i + 1) / ds) * 0.9 + 0.05) * Math.PI) * h0;
      const wvA = 0.015 * Math.sin(time * 3 + i + this.phase);
      const wvB = 0.015 * Math.sin(time * 3 + i + 1 + this.phase);
      // baseA, tipA, tipB / baseA, tipB, baseB
      da[q++] = fa.p.x + fa.n.x * 0.015; da[q++] = fa.p.y + fa.n.y * 0.015; da[q++] = fa.p.z + fa.n.z * 0.015;
      da[q++] = fa.p.x - fa.t.x * 0.02 + wvA; da[q++] = fa.p.y + fa.n.y * 0.015 + ha; da[q++] = fa.p.z - fa.t.z * 0.02;
      da[q++] = fb.p.x - fb.t.x * 0.02 + wvB; da[q++] = fb.p.y + fb.n.y * 0.015 + hb; da[q++] = fb.p.z - fb.t.z * 0.02;
      da[q++] = fa.p.x + fa.n.x * 0.015; da[q++] = fa.p.y + fa.n.y * 0.015; da[q++] = fa.p.z + fa.n.z * 0.015;
      da[q++] = fb.p.x - fb.t.x * 0.02 + wvB; da[q++] = fb.p.y + fb.n.y * 0.015 + hb; da[q++] = fb.p.z - fb.t.z * 0.02;
      da[q++] = fb.p.x + fb.n.x * 0.015; da[q++] = fb.p.y + fb.n.y * 0.015; da[q++] = fb.p.z + fb.n.z * 0.015;
    }
    this.dorsalGeo.attributes.position.needsUpdate = true;
    this.dorsalGeo.computeVertexNormals();
    this.dorsalGeo.computeBoundingSphere();

    // ------- pectorals ------- (spread laterally along frame.n)
    const pf = this.body.frameAt(0.8);
    const flap = Math.sin(time * (5 + energy * 6) + this.phase) * 0.6;
    const pa = this.pecArr;
    let o = 0;
    for (const side of [1, -1]) {
      const base = pf.p;
      const spread = 0.16 + flap * 0.05;
      const px = base.x + pf.n.x * spread - pf.t.x * 0.06;
      const py = base.y + pf.n.y * spread - pf.t.y * 0.06 + flap * 0.04 * side;
      const pz = base.z + pf.n.z * spread - pf.t.z * 0.06;
      pa[o++] = base.x; pa[o++] = base.y; pa[o++] = base.z;
      pa[o++] = px; pa[o++] = py; pa[o++] = pz;
      pa[o++] = base.x - pf.t.x * 0.16; pa[o++] = base.y - pf.t.y * 0.16; pa[o++] = base.z - pf.t.z * 0.16;
      // second tri (sail downward)
      pa[o++] = base.x; pa[o++] = base.y; pa[o++] = base.z;
      pa[o++] = base.x - pf.t.x * 0.16; pa[o++] = base.y - pf.t.y * 0.16 - 0.06; pa[o++] = base.z - pf.t.z * 0.16;
      pa[o++] = (px + base.x) * 0.5 - pf.t.x * 0.08; pa[o++] = (py + base.y) * 0.5 - 0.05; pa[o++] = (pz + base.z) * 0.5 - pf.t.z * 0.08;
    }
    this.pecGeo.attributes.position.needsUpdate = true;
    this.pecGeo.computeVertexNormals();
    this.pecGeo.computeBoundingSphere();

    this.group.scale.setScalar(this.spawnScale() * (this.baseScale || 1) * (this.fade === undefined ? 1 : this.fade));
  }

  spawnScale() {
    const k = this.scalePop;
    return 0.4 + 0.6 * (1 - Math.pow(1 - k, 3));
  }

  dispose() {
    this.body.geometry.dispose();
    this.tailGeo.dispose();
    this.dorsalGeo.dispose();
    this.pecGeo.dispose();
    this.finMat.dispose();
  }
}

// scratch vectors (avoid per-frame allocation)
const _scratch = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
function _v3() { return _scratch[0].set(0, 0, 0); }
function _v4() { return _scratch[1].set(0, 0, 0); }
function _v5() { return _scratch[2]; }

/* =========================================================
   Fish manager
   ========================================================= */
export class FishManager {
  constructor(scene) {
    this.scene = scene;
    this.fish = [];
  }

  add(speciesId, x, y, z) {
    if (this.fish.length >= MAX_FISH) return null;
    const sp = SPECIES[speciesId];
    if (!sp) return null;
    const f = new Fish(sp, x, y, z);
    f.baseScale = randRange(0.85, 1.2);
    this.fish.push(f);
    this.scene.add(f.group);
    return f;
  }

  removeLast(speciesId) {
    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i];
      if (f.removeT < 0 && (!speciesId || f.sp.id === speciesId)) {
        f.removeT = 0;
        return true;
      }
    }
    return false;
  }

  pick(raycaster) {
    let best = null, bestD = Infinity;
    const origin = raycaster.ray.origin, dir = raycaster.ray.direction;
    for (const f of this.fish) {
      if (f.removeT >= 0) continue;
      const c = f.spine[0];
      _f.subVectors(c, origin);
      const t = _f.dot(dir);
      if (t < 0) continue;
      const distSq = _f.lengthSq() - t * t;
      const r = Math.max(0.35, f.sp.bodyLen * 0.6);
      if (distSq < r * r && t < bestD) { bestD = t; best = f; }
    }
    return best;
  }

  update(dt, time, ctx) {
    ctx.fish = this.fish;
    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i];
      f.update(dt, time, ctx);
      if (f.dead) {
        this.scene.remove(f.group);
        f.dispose();
        this.fish.splice(i, 1);
      }
    }
  }

  clear() {
    for (const f of this.fish) { this.scene.remove(f.group); f.dispose(); }
    this.fish.length = 0;
  }

  counts() {
    const c = {};
    for (const f of this.fish) { if (f.removeT < 0) c[f.sp.id] = (c[f.sp.id] || 0) + 1; }
    return c;
  }
}
