import * as THREE from 'three';
import { TANK, PALETTE } from './config.js';
import {
  applyCaustics, makeSandTexture, makeDotTexture, makeBubbleTexture,
  makeBeamTexture, makeWaveNoise, causticsUniforms,
} from './shaders.js';

/** Builds the static world: backdrop, glass tank, sand, water surface, light rig, ambience. */
export function buildEnvironment(scene, renderer) {
  const root = new THREE.Group();
  scene.add(root);

  /* ---------- deep backdrop behind and around the tank ---------- */
  const bgGeo = new THREE.SphereGeometry(70, 32, 20);
  const bgMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x0b4f70) },
      uMid: { value: new THREE.Color(0x04273c) },
      uBottom: { value: new THREE.Color(0x010a12) },
    },
    vertexShader: /* glsl */`
      varying vec3 vPos;
      void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec3 vPos;
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom;
      void main(){
        float h = clamp(vPos.y / 70.0 * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uBottom, uMid, smoothstep(0.18, 0.5, h));
        col = mix(col, uTop, smoothstep(0.52, 0.9, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const bg = new THREE.Mesh(bgGeo, bgMat);
  bg.renderOrder = -10;
  root.add(bg);

  /* ---------- dark room floor beyond the tank (grounds the scene) ---------- */
  const roomFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.MeshStandardMaterial({ color: 0x03141f, roughness: 0.95, metalness: 0 })
  );
  roomFloor.rotation.x = -Math.PI / 2;
  roomFloor.position.y = -0.42;
  roomFloor.receiveShadow = true;
  root.add(roomFloor);

  /* ---------- tank glass shell ---------- */
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbfeef8,
    transparent: true,
    opacity: 0.10,
    roughness: 0.06,
    metalness: 0,
    transmission: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const t = TANK.wall;
  const w = TANK.x * 2, d = TANK.z * 2, h = TANK.yTop + 0.55;

  function pane(geoW, geoH) {
    return new THREE.Mesh(new THREE.PlaneGeometry(geoW, geoH), glassMat);
  }
  const panes = new THREE.Group();
  const back = pane(w + t * 2, h); back.position.set(0, h / 2 - 0.42, -TANK.z - t);
  const front = pane(w + t * 2, h); front.position.set(0, h / 2 - 0.42, TANK.z + t);
  const left = pane(d + t * 2, h); left.rotation.y = Math.PI / 2; left.position.set(-TANK.x - t, h / 2 - 0.42, 0);
  const right = pane(d + t * 2, h); right.rotation.y = -Math.PI / 2; right.position.set(TANK.x + t, h / 2 - 0.42, 0);
  panes.add(back, front, left, right);
  panes.renderOrder = 60;
  root.add(panes);

  /* ---------- metal trim edges on the glass frame ---------- */
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1c2b33, roughness: 0.35, metalness: 0.85 });
  const trim = new THREE.Group();
  function bar(sx, sy, sz, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), trimMat);
    m.position.set(x, y, z); m.castShadow = false; trim.add(m);
  }
  const ex = TANK.x + t + 0.02, ez = TANK.z + t + 0.02;
  const yb = -0.30, yt = TANK.yTop + 0.10;
  for (const y of [yb, yt]) {
    bar(w + 0.3, 0.22, 0.24, 0, y, ez);
    bar(w + 0.3, 0.22, 0.24, 0, y, -ez);
    bar(0.24, 0.22, d + 0.3, ex, y, 0);
    bar(0.24, 0.22, d + 0.3, -ex, y, 0);
  }
  for (const sx of [ex, -ex]) for (const sz of [ez, -ez]) bar(0.22, h + 0.1, 0.22, sx, (yb + yt) / 2, sz);
  root.add(trim);

  /* ---------- substrate: displaced sand bed with pebble mix ---------- */
  const sandGeo = new THREE.PlaneGeometry(w, d, 96, 56);
  const pos = sandGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i); // plane local: x, y(depth)
    const u = x / w + 0.5, v = y / d + 0.5;
    let z = 0;
    z += Math.sin(x * 0.55 + 1.3) * Math.cos(y * 0.7) * 0.20;
    z += Math.sin(x * 1.9 + y * 1.3 + 4.0) * 0.075;
    z += Math.sin(x * 4.1 - y * 3.3) * 0.03;
    // raise a slope toward the back-left, carve a shallow basin front-right
    z += smoothstep01(0.45, 0.98, 1 - v) * 0.75 + smoothstep01(0.55, 0.05, u) * 0.35;
    z -= smoothstep01(0.55, 0.85, u) * smoothstep01(0.25, 0.45, v) * 0.30;
    pos.setZ(i, z);
  }
  sandGeo.computeVertexNormals();

  const sandMat = new THREE.MeshStandardMaterial({
    map: makeSandTexture(512),
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0,
  });
  applyCaustics(sandMat, { strength: 1.0 });
  const sand = new THREE.Mesh(sandGeo, sandMat);
  sand.rotation.x = -Math.PI / 2;
  sand.position.y = TANK.yFloor;
  sand.receiveShadow = true;
  root.add(sand);

  /* scattered pebbles on the sand */
  const pebbleGeo = new THREE.IcosahedronGeometry(1, 1);
  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0x8f8577, roughness: 0.9, metalness: 0.05 });
  applyCaustics(pebbleMat, { strength: 0.8 });
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, 150);
  pebbles.receiveShadow = true; pebbles.castShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 150; i++) {
    const x = (Math.random() * 2 - 1) * (TANK.x - 0.4);
    const zc = (Math.random() * 2 - 1) * (TANK.z - 0.4);
    const s = 0.05 + Math.random() * 0.13;
    dummy.position.set(x, TANK.yFloor + s * 0.35, zc);
    dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    dummy.scale.set(s * (0.8 + Math.random() * 0.6), s * (0.5 + Math.random() * 0.4), s * (0.8 + Math.random() * 0.6));
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
    pebbles.setColorAt(i, new THREE.Color().setHSL(0.08 + Math.random() * 0.06, 0.12 + Math.random() * 0.12, 0.35 + Math.random() * 0.3));
  }
  root.add(pebbles);

  /* ---------- water surface viewed from below (animated) ---------- */
  const surfGeo = new THREE.PlaneGeometry(w, d, 60, 34);
  const surfMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: causticsUniforms.uTime,
      uSky: { value: new THREE.Color(0x8fe8ff) },
      uDeep: { value: new THREE.Color(0x0a4e74) },
      uNoise: { value: makeWaveNoise(256) },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying float vWave; varying vec3 vWPos;
      uniform float uTime;
      void main(){
        vUv = uv;
        vec3 p = position;
        float w1 = sin(p.x * 0.9 + uTime * 1.1) * cos(p.y * 0.7 - uTime * 0.8) * 0.10;
        float w2 = sin(p.x * 2.3 - uTime * 1.7 + p.y * 1.9) * 0.045;
        p.z += w1 + w2;
        vWave = w1 + w2;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; varying float vWave; varying vec3 vWPos;
      uniform float uTime; uniform vec3 uSky; uniform vec3 uDeep; uniform sampler2D uNoise;
      void main(){
        vec2 uv1 = vUv * 3.0 + vec2(uTime * 0.021, uTime * 0.013);
        vec2 uv2 = vUv * 5.0 - vec2(uTime * 0.017, uTime * -0.023);
        float n = texture2D(uNoise, uv1).r * 0.6 + texture2D(uNoise, uv2).r * 0.4;
        float rip = pow(n, 1.6) * 0.9 + vWave * 2.2;
        rip = clamp(rip + 0.28, 0.0, 1.4);
        vec3 col = mix(uDeep, uSky, rip);
        // glitter along wave crests
        float glit = smoothstep(0.82, 1.15, rip + sin(vWPos.x * 9.0 + uTime * 2.2) * 0.05);
        col += vec3(1.0, 0.98, 0.85) * glit * 0.85;
        gl_FragColor = vec4(col, 0.9);
      }`,
  });
  const surface = new THREE.Mesh(surfGeo, surfMat);
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = TANK.yTop;
  root.add(surface);

  /* ---------- lighting rig ---------- */
  const hemi = new THREE.HemisphereLight(0x9deaff, 0x0a2c3c, 0.85);
  root.add(hemi);

  const sun = new THREE.DirectionalLight(0xbdf3ff, 2.6);
  sun.position.set(3.2, 16, 4.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -10; sun.shadow.camera.right = 10;
  sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -6;
  sun.shadow.camera.near = 4; sun.shadow.camera.far = 30;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  root.add(sun);
  root.add(sun.target);
  sun.target.position.set(0, 1, 0);

  // cool accent from front-left, warm rim from back-right
  const fill = new THREE.DirectionalLight(0x4fc3f7, 0.55);
  fill.position.set(-8, 6, 10);
  root.add(fill);
  const rim = new THREE.PointLight(0x2ee6c8, 12, 22, 1.8);
  rim.position.set(6.5, 7.4, -3.2);
  root.add(rim);
  const warm = new THREE.PointLight(0xffb454, 6, 16, 2);
  warm.position.set(-6.0, 1.6, 2.6);
  root.add(warm);

  /* ---------- god-ray beams ---------- */
  const beamTex = makeBeamTexture(64, 256);
  const beams = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const bw = 1.1 + Math.random() * 1.6;
    const bh = TANK.yTop + 1.2;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(bw, bh),
      new THREE.MeshBasicMaterial({
        map: beamTex,
        transparent: true,
        opacity: 0.10 + Math.random() * 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        color: new THREE.Color(0x9fe8ff),
      })
    );
    m.position.set(-5.5 + i * 2.8 + Math.random(), bh / 2 - 0.3, -2.5 + Math.random() * 4.2);
    m.rotation.z = -0.16 + Math.random() * 0.3;
    m.rotation.y = Math.PI / 2 + (Math.random() - 0.5) * 1.1;
    m.userData.drift = Math.random() * Math.PI * 2;
    m.userData.baseOpacity = m.material.opacity;
    beams.add(m);
  }
  beams.renderOrder = 40;
  root.add(beams);

  /* ---------- marine snow / motes (Points, drifting) ---------- */
  const moteCount = 420;
  const moteGeo = new THREE.BufferGeometry();
  const mpos = new Float32Array(moteCount * 3);
  const mseed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    mpos[i * 3] = (Math.random() * 2 - 1) * TANK.x;
    mpos[i * 3 + 1] = Math.random() * TANK.yTop;
    mpos[i * 3 + 2] = (Math.random() * 2 - 1) * TANK.z;
    mseed[i] = Math.random() * Math.PI * 2;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(mpos, 3));
  moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(mseed, 1));
  const moteMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: causticsUniforms.uTime,
      uTex: { value: makeDotTexture(48) },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */`
      attribute float aSeed; uniform float uTime; uniform float uPixelRatio;
      varying float vA;
      void main(){
        vec3 p = position;
        p.y += sin(uTime * 0.25 + aSeed) * 0.25 - mod(uTime * 0.06 + aSeed, 1.0) * 0.3;
        p.x += sin(uTime * 0.3 + aSeed * 3.0) * 0.18;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (2.2 + mod(aSeed * 7.0, 2.5)) * uPixelRatio * (14.0 / -mv.z);
        vA = 0.22 + 0.5 * abs(sin(uTime * 0.5 + aSeed * 5.0));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; varying float vA;
      void main(){
        vec4 t = texture2D(uTex, gl_PointCoord);
        gl_FragColor = vec4(vec3(0.65, 0.9, 1.0), t.a * vA);
      }`,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.renderOrder = 45;
  root.add(motes);

  /* ---------- bubble streams ---------- */
  const bubbleTex = makeBubbleTexture(64);
  const streams = [];
  const streamDefs = [
    { x: -6.4, z: -2.2, count: 26, rate: 1.1 },
    { x: 6.6, z: 1.6, count: 20, rate: 0.75 },
    { x: -2.2, z: 2.6, count: 14, rate: 0.5 },
  ];
  for (const sd of streamDefs) {
    const geo = new THREE.BufferGeometry();
    const bp = new Float32Array(sd.count * 3);
    const bs = new Float32Array(sd.count); // phase seed
    for (let i = 0; i < sd.count; i++) {
      bs[i] = Math.random();
      bp[i * 3] = sd.x; bp[i * 3 + 1] = 0; bp[i * 3 + 2] = sd.z;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(bp, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(bs, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uTime: causticsUniforms.uTime,
        uTex: { value: bubbleTex },
        uRate: { value: sd.rate },
        uX: { value: sd.x },
        uZ: { value: sd.z },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      vertexShader: /* glsl */`
        attribute float aSeed;
        uniform float uTime; uniform float uRate; uniform float uX; uniform float uZ; uniform float uPixelRatio;
        varying float vAlpha;
        void main(){
          float life = fract(aSeed + uTime * uRate * 0.14);
          float y = life * ${TANK.yTop.toFixed(2)};
          float wob = sin(life * 18.0 + aSeed * 40.0) * 0.10 * life;
          vec3 p = vec3(uX + wob, y, uZ + cos(life * 14.0 + aSeed * 30.0) * 0.09 * life);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float sz = mix(0.09, 0.22, aSeed);
          gl_PointSize = sz * uPixelRatio * (60.0 / -mv.z);
          vAlpha = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.82, 1.0, life));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uTex; varying float vAlpha;
        void main(){
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(vec3(0.85, 0.97, 1.0), t.a * vAlpha * 0.8);
        }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = 46;
    root.add(pts);
    streams.push(pts);
  }

  /** per-frame updates */
  function update(time) {
    for (const b of beams.children) {
      b.material.opacity = b.userData.baseOpacity * (0.7 + 0.3 * Math.sin(time * 0.4 + b.userData.drift));
    }
  }

  return { root, update };
}

function smoothstep01(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
