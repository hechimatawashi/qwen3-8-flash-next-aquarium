import * as THREE from 'three';

// Shared caustics uniforms — main loop advances `time`.
export const causticsUniforms = {
  uTime: { value: 0 },
  uCausticStrength: { value: 1.0 },
};

const CAUSTIC_FN = /* glsl */ `
  float _h21(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
  float _vorEdge(vec2 p){
    vec2 ip = floor(p); vec2 fp = fract(p);
    float d = 1e6; float d2 = 1e6;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j));
        vec2 h = vec2(_h21(ip + o), _h21(ip + o + 17.7));
        h = 0.5 + 0.5 * sin(uTime * 0.45 + 6.2831 * h);
        float dd = length(o + h - fp);
        if (dd < d) { d2 = d; d = dd; }
        else if (dd < d2) { d2 = dd; }
      }
    }
    float e = d2 - d;
    return pow(clamp(1.0 - e * 3.0, 0.0, 1.0), 2.6);
  }
  float causticPattern(vec2 p){
    float v = _vorEdge(p * 0.55) * 0.75 + _vorEdge(p * 1.13 + 7.31) * 0.45;
    return v;
  }
`;

/** Chain a shader patch onto a material without clobbering prior patches. */
function addPatch(material, key, patchFn) {
  const prev = material.onBeforeCompile;
  const prevKey = material.__lumenKey || '';
  material.onBeforeCompile = (shader, renderer2) => {
    if (prev) prev(shader, renderer2);
    patchFn(shader);
  };
  material.__lumenKey = prevKey + '|' + key;
  material.customProgramCacheKey = () => material.__lumenKey;
}

/**
 * Patch a MeshStandardMaterial so it receives animated underwater caustics,
 * projected by world position, attenuated by height and surface normal.
 */
export function applyCaustics(material, { strength = 1.0 } = {}) {
  addPatch(material, 'lumen-caustics', (shader) => {
    shader.uniforms.uTime = causticsUniforms.uTime;
    shader.uniforms.uCausticStrength = { value: strength };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWPos;
         uniform float uTime;
         uniform float uCausticStrength;
         ${CAUSTIC_FN}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         {
           float heightFade = clamp((vWPos.y - 0.0) / 8.6, 0.0, 1.0);
           heightFade = pow(1.0 - heightFade, 1.5) * 0.88 + 0.12;
           float upFace = clamp(normal.y, 0.0, 1.0) * 0.75 + 0.25;
           float c = causticPattern(vWPos.xz + vWPos.y * 0.28);
           totalEmissiveRadiance += vec3(0.34, 0.88, 1.0) * c * heightFade * upFace * uCausticStrength * 0.6;
         }`
      );
  });
  return material;
}

/**
 * Patch a material (standard or phong) with vertex sway for plants/wood weeds.
 * Sway scales with local height via `vSwayH` convention: uses position.y.
 */
export function applySway(material, { amp = 0.14, speed = 1.0, phase = 0 } = {}) {
  addPatch(material, `lumen-sway-${amp}-${speed}`, (shader) => {
    shader.uniforms.uTime = causticsUniforms.uTime;
    shader.uniforms.uSwayAmp = { value: amp };
    shader.uniforms.uSwaySpeed = { value: speed };
    shader.uniforms.uSwayPhase = { value: phase };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime; uniform float uSwayAmp; uniform float uSwaySpeed; uniform float uSwayPhase;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float vSh_ = clamp(position.y / 2.2, 0.0, 1.0);
         float sw_ = sin(uTime * uSwaySpeed + uSwayPhase + position.y * 1.6);
         float sw2_ = cos(uTime * uSwaySpeed * 0.63 + uSwayPhase * 1.7 + position.x * 2.0);
         transformed.x += sw_ * vSh_ * uSwayAmp;
         transformed.z += sw2_ * vSh_ * uSwayAmp * 0.55;`
      );
  });
  return material;
}

/* ---------------- canvas texture generators ---------------- */

function canvas2d(size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  return [c, c.getContext('2d')];
}

/** Soft round dot sprite (motes, flashes). */
export function makeDotTexture(size = 64) {
  const [c, ctx] = canvas2d(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Bubble sprite: bright ring with soft highlight. */
export function makeBubbleTexture(size = 64) {
  const [c, ctx] = canvas2d(size);
  const cx = size / 2;
  ctx.clearRect(0, 0, size, size);
  const ring = ctx.createRadialGradient(cx, cx, size * 0.28, cx, cx, size * 0.5);
  ring.addColorStop(0, 'rgba(180,240,255,0)');
  ring.addColorStop(0.72, 'rgba(190,245,255,0.85)');
  ring.addColorStop(0.92, 'rgba(255,255,255,0.95)');
  ring.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = ring;
  ctx.fillRect(0, 0, size, size);
  const hl = ctx.createRadialGradient(cx * 0.75, cx * 0.7, 0, cx * 0.75, cx * 0.7, size * 0.14);
  hl.addColorStop(0, 'rgba(255,255,255,0.95)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Vertical soft beam gradient for god-ray planes. */
export function makeBeamTexture(w = 64, h = 256) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const horiz = ctx.createLinearGradient(0, 0, w, 0);
  horiz.addColorStop(0, 'rgba(255,255,255,0)');
  horiz.addColorStop(0.5, 'rgba(255,255,255,0.9)');
  horiz.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = horiz;
  ctx.fillRect(0, 0, w, h);
  // vertical fade (top bright, bottom transparent)
  const vert = ctx.createLinearGradient(0, 0, 0, h);
  vert.addColorStop(0, 'rgba(0,0,0,1)');
  vert.addColorStop(0.75, 'rgba(0,0,0,0.25)');
  vert.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

/** Mottled sand color texture + bump-ish roughness. */
export function makeSandTexture(size = 512) {
  const [c, ctx] = canvas2d(size);
  ctx.fillStyle = '#c9b28a';
  ctx.fillRect(0, 0, size, size);
  // broad tonal patches
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 4 + Math.random() * 26;
    const tone = Math.random();
    const col = tone < 0.5
      ? `rgba(${150 + Math.random() * 40 | 0},${125 + Math.random() * 30 | 0},${88 + Math.random() * 26 | 0},${0.05 + Math.random() * 0.09})`
      : `rgba(${220 + Math.random() * 30 | 0},${200 + Math.random() * 30 | 0},${160 + Math.random() * 30 | 0},${0.04 + Math.random() * 0.08})`;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // fine speckle
  for (let i = 0; i < 9000; i++) {
    const v = Math.random();
    ctx.fillStyle = v < 0.5
      ? `rgba(90,72,48,${0.06 + Math.random() * 0.12})`
      : `rgba(255,240,215,${0.05 + Math.random() * 0.1})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.4, 1.4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Tiling noise used for water surface normals. */
export function makeWaveNoise(size = 256) {
  const [c, ctx] = canvas2d(size);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = (Math.random() * 255) | 0;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // blur it slightly by drawing scaled
  const [c2, ctx2] = canvas2d(size);
  ctx2.drawImage(c, -4, -4, size + 8, size + 8);
  ctx2.globalAlpha = 0.6;
  ctx2.drawImage(c, 4, 4, size - 8, size - 8);
  const tex = new THREE.CanvasTexture(c2);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
