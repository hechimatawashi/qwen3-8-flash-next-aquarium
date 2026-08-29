// Shared configuration for the LUMEN aquarium.

export const TANK = {
  // interior bounds (world units)
  x: 8.0,        // half-width
  yFloor: 0.0,   // sand surface
  yTop: 8.4,     // water surface
  z: 4.0,        // half-depth
  wall: 0.16,    // glass thickness
};

export const PALETTE = {
  fog: 0x07394f,
  bgTop: 0x0a4a68,
  bgBottom: 0x01101c,
  sand: 0xc9b28a,
  glow: 0x57e6ff,
};

export const CAMERA_DEFAULT = {
  position: { x: 4.6, y: 6.4, z: 18.2 },
  target: { x: 0.0, y: 4.1, z: 0.0 },
};

export const MAX_FISH = 56;

export function rand(seedObj = {}) {
  // simple mulberry32-free randomness helper (non-seeded is fine here)
  return Math.random();
}

export function randRange(a, b) {
  return a + Math.random() * (b - a);
}

export function clampInterior(x, y, z, margin = 0.7) {
  return [
    Math.max(-TANK.x + margin, Math.min(TANK.x - margin, x)),
    Math.max(TANK.yFloor + 0.45, Math.min(TANK.yTop - 0.5, y)),
    Math.max(-TANK.z + margin, Math.min(TANK.z - margin, z)),
  ];
}
