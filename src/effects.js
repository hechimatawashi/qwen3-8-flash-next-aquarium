import * as THREE from 'three';
import { TANK } from './config.js';
import { makeDotTexture, causticsUniforms } from './shaders.js';

const _v = new THREE.Vector3();

/* =========================================================
   Food pellets — instanced, sinking, wobble
   ========================================================= */
export class FoodSystem {
  constructor(scene) {
    this.MAX = 96;
    this.pellets = []; // {x,y,z,vy,phase,life,alive}
    const geo = new THREE.SphereGeometry(0.055, 6, 5);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xd8923e, roughness: 0.8, metalness: 0,
      emissive: 0xff7a2a,
      emissiveIntensity: 0.35,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.dummy = new THREE.Object3D();
    this.rings = [];
    this.ringGeo = new THREE.RingGeometry(0.25, 0.32, 48);
    this.dotTex = makeDotTexture(48);
    this.scene = scene;
    this.fedCount = 0;
  }

  drop(x, y, z, n = 7) {
    for (let i = 0; i < n; i++) {
      if (this.pellets.length >= this.MAX) break;
      this.pellets.push({
        x: x + (Math.random() - 0.5) * 0.5,
        y: y + Math.random() * 0.5,
        z: z + (Math.random() - 0.5) * 0.5,
        vy: -0.25 - Math.random() * 0.2,
        phase: Math.random() * Math.PI * 2,
        life: 26,
        alive: true,
      });
    }
    this.spawnRing(x, y, z);
  }

  spawnRing(x, y, z) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffc46b, transparent: true, opacity: 0.9,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(this.ringGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, Math.min(y, TANK.yTop - 0.06), z);
    ring.renderOrder = 50;
    this.scene.add(ring);
    this.rings.push({ mesh: ring, t: 0 });
  }

  nearest(x, y, z, maxDist) {
    let best = null, bestD = maxDist * maxDist;
    for (const p of this.pellets) {
      if (!p.alive) continue;
      const dx = p.x - x, dy = p.y - y, dz = p.z - z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  eat(p) {
    p.alive = false;
    this.fedCount++;
  }

  update(dt, time) {
    let idx = 0;
    for (const p of this.pellets) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      const resting = p.y <= TANK.yFloor + 0.08;
      if (!resting) {
        p.y += p.vy * dt;
        p.x += Math.sin(time * 2.2 + p.phase) * 0.0035;
        p.z += Math.cos(time * 1.8 + p.phase * 1.4) * 0.0035;
        if (p.y < TANK.yFloor + 0.06) p.y = TANK.yFloor + 0.06;
      } else {
        p.life -= dt * 2.0; // dissolve faster on the sand
      }
      this.dummy.position.set(p.x, p.y, p.z);
      const s = Math.min(1, p.life / 3);
      this.dummy.scale.setScalar(0.7 + 0.5 * Math.min(1, s + 0.3));
      this.dummy.rotation.set(p.phase, time * 0.5 + p.phase, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(idx++, this.dummy.matrix);
    }
    // compact dead pellets occasionally
    if (this.pellets.length > 32 && Math.random() < 0.01) {
      this.pellets = this.pellets.filter((pp) => pp.alive);
    }
    this.mesh.count = idx;
    this.mesh.instanceMatrix.needsUpdate = true;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / 1.4;
      r.mesh.scale.setScalar(0.4 + k * 4.2);
      r.mesh.material.opacity = 0.85 * (1 - k) * (1 - k);
      if (k >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
      }
    }
  }

  clear() {
    this.pellets.length = 0;
    this.mesh.count = 0;
    for (const r of this.rings) { this.scene.remove(r.mesh); r.mesh.material.dispose(); }
    this.rings.length = 0;
    this.fedCount = 0;
  }
}

/* =========================================================
   Placement / removal reticle ring
   ========================================================= */
export class Reticle {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x57e6ff, transparent: true, opacity: 0.85,
      side: THREE.DoubleSide, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 48), ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ticks = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const tick = new THREE.Mesh(
        new THREE.PlaneGeometry(0.045, 0.26),
        ringMat.clone()
      );
      tick.rotation.x = -Math.PI / 2;
      const a = (i / 4) * Math.PI * 2;
      tick.position.set(Math.cos(a) * 0.72, 0.002, Math.sin(a) * 0.72);
      tick.rotation.z = -a;
      this.ticks.add(tick);
    }
    this.group.add(this.ring, this.ticks);
    this.group.renderOrder = 80;
    scene.add(this.group);
  }
  show(x, y, z, color) {
    this.group.visible = true;
    this.group.position.set(x, y + 0.02, z);
    if (color) {
      this.ring.material.color.set(color);
      this.ticks.children.forEach((t) => t.material.color.set(color));
    }
  }
  hide() { this.group.visible = false; }
  pulse(time, scale = 1) {
    const s = scale * (1 + 0.05 * Math.sin(time * 6));
    this.ring.scale.setScalar(s);
    this.ticks.rotation.y = time * 0.6;
  }
}

/* =========================================================
   Selection halo ring (for selected placed objects)
   ========================================================= */
export class HaloRing {
  constructor(scene) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x57e6ff, transparent: true, opacity: 0,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 40), mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.renderOrder = 79;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  attach(obj, radius) {
    this.mesh.visible = true;
    this.obj = obj;
    this.radius = radius;
  }
  detach() { this.obj = null; this.mesh.visible = false; }
  update(time) {
    if (!this.obj) return;
    this.mesh.position.set(this.obj.position.x, TANK.yFloor + 0.03, this.obj.position.z);
    const s = this.radius * (1 + 0.045 * Math.sin(time * 3.4));
    this.mesh.scale.setScalar(s);
    this.mesh.material.opacity = 0.5 + 0.25 * Math.sin(time * 3.4);
  }
}

/* =========================================================
   Interest sparkle over fish that spotted food
   ========================================================= */
export class SparkPool {
  constructor(scene, count = 60) {
    this.MAX = count;
    this.items = [];
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    const a = new Float32Array(count);
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(a, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTex: { value: makeDotTexture(48) }, uPR: { value: Math.min(devicePixelRatio, 2) } },
      vertexShader: /* glsl */`
        attribute float aAlpha; varying float vA; uniform float uPR;
        void main(){
          vA = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (3.5 + aAlpha * 6.0) * uPR * (16.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uTex; varying float vA;
        void main(){
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(vec3(1.0, 0.85, 0.55), t.a * vA);
        }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 78;
    scene.add(this.points);
    this.pos = geo.attributes.position;
    this.alpha = geo.attributes.aAlpha;
  }
  emit(x, y, z, colorWarm = true) {
    this.items.push({ x, y, z, vy: 0.5, t: 0, dur: 0.5 + Math.random() * 0.3 });
    if (this.items.length > this.MAX) this.items.shift();
  }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      it.y += it.vy * dt;
      if (it.t >= it.dur) this.items.splice(i, 1);
    }
    for (let i = 0; i < this.MAX; i++) {
      if (i < this.items.length) {
        const it = this.items[i];
        const k = 1 - it.t / it.dur;
        this.pos.setXYZ(i, it.x, it.y, it.z);
        this.alpha.setX(i, k * 0.9);
      } else {
        this.alpha.setX(i, 0);
      }
    }
    this.pos.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }
}
