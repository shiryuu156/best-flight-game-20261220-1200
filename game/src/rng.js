// Seeded randomness for Dawn Patrol: one small deterministic generator so the same
// ?seed= builds the same islands, rings and clouds on every machine. mulberry32
// is tiny, fast and good enough for placement; nothing here needs crypto randomness.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A value in [min, max) from a rng.
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

// A deterministic 2D value-noise field in [0, 1): hashes integer lattice points and
// smooth-interpolates, so terrain ripples are stable and cheap. The hash mixes the
// coordinates with large primes; fract() keeps it in range.
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

export function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  const u = smooth(fx);
  const v = smooth(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Clamp helper used across the game.
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Linear interpolation.
export function lerp(a, b, t) {
  return a + (b - a) * t;
}
