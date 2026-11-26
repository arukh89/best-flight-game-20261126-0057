// The island: a heightfield with a recognisable shape — a western coast, a river running to
// the sea, patchwork fields on the south plain, a town beside the runway, and mountains in
// the north-east. The same field drives the drawing, the collisions and the landing checks.

import { RUNWAY, TOWN, WORLD } from './config.js';
import { createFractal } from './random.js';

const CELL = WORLD.size / WORLD.grid;

/** Build the heightfield and the placed features (houses, trees, clouds) from one seed. */
export function createTerrain(random) {
  const fractal = createFractal(random);
  const heights = new Float32Array((WORLD.grid + 1) * (WORLD.grid + 1));

  for (let gz = 0; gz <= WORLD.grid; gz += 1) {
    for (let gx = 0; gx <= WORLD.grid; gx += 1) {
      const x = gx * CELL;
      const z = gz * CELL;
      const u = gx / WORLD.grid;
      const v = gz / WORLD.grid;
      // The island rises from the western sea toward the north-east mountains.
      let h = (fractal(u, v) - 0.42) * 260 + u * 60 - v * 30;
      const mountain = Math.max(0, (u - 0.55) * 1.6) * Math.max(0, (0.45 - v) * 2.2);
      h += mountain * mountain * 900;
      // The river: a carved channel wandering from the hills to the west coast.
      const riverZ = 2600 + Math.sin(u * 9.0) * 260 + u * 900;
      const riverDist = Math.abs(z - riverZ);
      if (riverDist < 130) h -= (1 - riverDist / 130) * 26;
      // The south plain stays gentle so the fields and the runway read clearly.
      if (v > 0.62) h = h * 0.35 + 14;
      heights[gz * (WORLD.grid + 1) + gx] = h;
    }
  }

  // Flatten the runway strip and its apron so a landing is a fair test, not a dice roll.
  flattenAround(heights, RUNWAY.x, RUNWAY.z, RUNWAY.length / 2 + 160, RUNWAY.width / 2 + 120, 16);
  flattenAround(heights, TOWN.x, TOWN.z, TOWN.radius, TOWN.radius, 18);

  const houses = placeHouses(random);
  const trees = placeTrees(random, heights);
  const clouds = placeClouds(random);
  return { heights, houses, trees, clouds };
}

function flattenAround(heights, cx, cz, halfX, halfZ, target) {
  const gx0 = Math.max(0, Math.floor((cx - halfX) / CELL));
  const gx1 = Math.min(WORLD.grid, Math.ceil((cx + halfX) / CELL));
  const gz0 = Math.max(0, Math.floor((cz - halfZ) / CELL));
  const gz1 = Math.min(WORLD.grid, Math.ceil((cz + halfZ) / CELL));
  for (let gz = gz0; gz <= gz1; gz += 1) {
    for (let gx = gx0; gx <= gx1; gx += 1) {
      const dx = Math.max(0, Math.abs(gx * CELL - cx) - halfX * 0.72) / (halfX * 0.28);
      const dz = Math.max(0, Math.abs(gz * CELL - cz) - halfZ * 0.72) / (halfZ * 0.28);
      const t = Math.min(1, Math.max(dx, dz));
      const i = gz * (WORLD.grid + 1) + gx;
      heights[i] = heights[i] * t + target * (1 - t);
    }
  }
}

function placeHouses(random) {
  const houses = [];
  for (let i = 0; i < 90; i += 1) {
    const angle = random() * Math.PI * 2;
    const dist = Math.sqrt(random()) * TOWN.radius * 0.85;
    houses.push({
      x: TOWN.x + Math.cos(angle) * dist,
      z: TOWN.z + Math.sin(angle) * dist,
      w: 14 + random() * 16,
      d: 12 + random() * 14,
      h: 7 + random() * 9,
      roof: random(),
    });
  }
  return houses;
}

function placeTrees(random, heights) {
  const trees = [];
  for (let i = 0; i < 420; i += 1) {
    const x = random() * WORLD.size;
    const z = random() * WORLD.size;
    const h = heightAt(heights, x, z);
    if (h < 6 || h > 150) continue;
    if (Math.abs(x - RUNWAY.x) < RUNWAY.length / 2 + 90 && Math.abs(z - RUNWAY.z) < 110) continue;
    trees.push({ x, z, h, s: 5 + random() * 6 });
  }
  return trees;
}

function placeClouds(random) {
  const clouds = [];
  for (let i = 0; i < 46; i += 1) {
    clouds.push({
      x: random() * WORLD.size,
      z: random() * WORLD.size,
      y: 420 + random() * 260,
      r: 140 + random() * 240,
    });
  }
  return clouds;
}

/** The ground height at a point, bilinearly interpolated from the heightfield. */
export function heightAt(heights, x, z) {
  const gx = Math.min(WORLD.grid - 0.001, Math.max(0, x / CELL));
  const gz = Math.min(WORLD.grid - 0.001, Math.max(0, z / CELL));
  const xi = Math.floor(gx);
  const zi = Math.floor(gz);
  const xf = gx - xi;
  const zf = gz - zi;
  const at = (cx, cz) => heights[cz * (WORLD.grid + 1) + cx];
  const top = at(xi, zi) + (at(xi + 1, zi) - at(xi, zi)) * xf;
  const bottom = at(xi, zi + 1) + (at(xi + 1, zi + 1) - at(xi, zi + 1)) * xf;
  return top + (bottom - top) * zf;
}

/** True when a point sits on the runway strip itself. */
export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.length / 2 && Math.abs(z - RUNWAY.z) <= RUNWAY.width / 2;
}

/** The colour of a patch of ground: sea, sand, fields, grass, forest, rock, snow. */
export function groundColor(h, slope, x, z) {
  if (h < WORLD.waterLevel) return '#2e6ea8';
  if (h < 5) return '#d9c48f';
  if (slope > 0.85) return h > 300 ? '#eef2f5' : '#8a7f72';
  if (h > 320) return '#eef2f5';
  if (h > 190) return '#9a8f7d';
  // Patchwork fields on the flat south plain: a checker of crops reads as farmland from above.
  if (z > 4900 && h < 60) {
    const fx = Math.floor(x / 340);
    const fz = Math.floor(z / 340);
    const pick = (fx * 7 + fz * 13) % 4;
    return ['#7fae4c', '#c9b458', '#5d9648', '#a8bf5a'][pick < 0 ? pick + 4 : pick];
  }
  if (h > 95) return '#5e8a4e';
  return '#6fae57';
}
