// Deterministic randomness: one seeded generator drives the island, the town and the clouds,
// so a seed always builds the same world and a screenshot scene always stages the same frame.

/** A mulberry32 generator: tiny, fast, and identical in every browser. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A lattice of random values for value noise, sampled with smooth interpolation. */
export function createNoise(random, cells) {
  const lattice = new Float32Array((cells + 1) * (cells + 1));
  for (let i = 0; i < lattice.length; i += 1) lattice[i] = random();
  const smooth = (t) => t * t * (3 - 2 * t);
  return function noise(u, v) {
    const x = Math.min(cells - 0.001, Math.max(0, u * cells));
    const y = Math.min(cells - 0.001, Math.max(0, v * cells));
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smooth(x - xi);
    const yf = smooth(y - yi);
    const at = (cx, cy) => lattice[cy * (cells + 1) + cx];
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * xf;
    const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * xf;
    return top + (bottom - top) * yf;
  };
}

/** Fractal noise: a few octaves of value noise summed into hills with detail at every scale. */
export function createFractal(random) {
  const octaves = [createNoise(random, 4), createNoise(random, 9), createNoise(random, 21), createNoise(random, 45)];
  const weights = [0.52, 0.27, 0.14, 0.07];
  return function fractal(u, v) {
    let sum = 0;
    for (let i = 0; i < octaves.length; i += 1) sum += octaves[i](u, v) * weights[i];
    return sum;
  };
}
