// The three sorties and their scoring. Ring Run rewards a clean line flown at speed, Cargo
// Drop rewards judging a falling crate's lead, and Final Approach rewards a gentle arrival.
// Each mission reads the aircraft and the terrain; none of them touches the drawing.

import { MISSIONS, RUNWAY } from './config.js';
import { heightAt } from './terrain.js';

export const MISSION_RUNNING = 0;
export const MISSION_DONE = 1;

const RING_RADIUS = 34;
const RING_COUNT = 8;
const ZONE_RADIUS = 90;

/** Build the targets for a mission: rings on a route, drop zones, or the runway itself. */
export function createMission(index, heights) {
  const def = MISSIONS[index];
  const mission = {
    def,
    index,
    time: 0,
    score: 0,
    state: MISSION_RUNNING,
    message: def.brief,
    rings: [],
    zones: [],
    crates: [],
    cratesLeft: 0,
    nextRing: 0,
    result: '',
  };
  if (def.id === 'rings') {
    // A route that shows the island off: east over the fields, north to the hills, home west.
    const route = [
      [4400, 6300, 240], [5400, 5600, 300], [6200, 4700, 380], [6600, 3600, 460],
      [5900, 2600, 520], [4700, 2200, 430], [3600, 3000, 330], [3200, 4300, 280],
    ];
    mission.rings = route.map(([x, z, alt]) => ({ x, z, y: Math.max(alt, heightAt(heights, x, z) + 90), r: RING_RADIUS, done: false }));
  } else if (def.id === 'cargo') {
    const spots = [[4300, 4700], [5800, 3900], [5000, 2900]];
    mission.zones = spots.map(([x, z]) => ({ x, z, y: heightAt(heights, x, z), r: ZONE_RADIUS, hit: -1 }));
    mission.cratesLeft = 6;
  }
  return mission;
}

/** The point the HUD arrow should point at, or null when the sortie has no next target. */
export function missionTarget(mission) {
  if (mission.def.id === 'rings') {
    const ring = mission.rings[mission.nextRing];
    return ring ? { x: ring.x, z: ring.z, y: ring.y } : null;
  }
  if (mission.def.id === 'cargo') {
    const zone = mission.zones.find((z) => z.hit < 0);
    return zone ? { x: zone.x, z: zone.z, y: zone.y } : null;
  }
  return { x: RUNWAY.x, z: RUNWAY.z, y: 16 };
}

/**
 * Advance the mission one step. `drop` is true on the step the pilot releases a crate.
 * Returns a short event word ('ring', 'crate', 'zone', 'done', '') for sound and messages.
 */
export function stepMission(mission, plane, drop, dt, heights) {
  if (mission.state === MISSION_DONE) return '';
  mission.time += dt;
  let event = '';

  if (mission.def.id === 'rings') {
    const ring = mission.rings[mission.nextRing];
    if (ring) {
      const dx = plane.x - ring.x;
      const dy = plane.y - ring.y;
      const dz = plane.z - ring.z;
      if (dx * dx + dy * dy + dz * dz < ring.r * ring.r) {
        ring.done = true;
        mission.nextRing += 1;
        mission.score += 100;
        event = 'ring';
        mission.message = mission.nextRing >= RING_COUNT ? 'All rings flown!' : `Ring ${mission.nextRing} of ${RING_COUNT} — next one lit`;
        if (mission.nextRing >= RING_COUNT) finish(mission, plane);
      }
    }
  } else if (mission.def.id === 'cargo') {
    if (drop && mission.cratesLeft > 0 && !plane.onGround) {
      mission.cratesLeft -= 1;
      mission.crates.push({
        x: plane.x, z: plane.z, y: plane.y - 2,
        vx: Math.sin(plane.heading) * plane.speed,
        vz: Math.cos(plane.heading) * plane.speed,
        vy: plane.vy, landed: false, scored: false,
      });
      event = 'crate';
      mission.message = `Crate away — ${mission.cratesLeft} left`;
    }
    for (const crate of mission.crates) {
      if (crate.landed) continue;
      crate.vy -= 9.8 * dt;
      crate.x += crate.vx * dt;
      crate.z += crate.vz * dt;
      crate.y += crate.vy * dt;
      const ground = heightAt(heights, crate.x, crate.z);
      if (crate.y <= ground + 1) {
        crate.y = ground + 1;
        crate.landed = true;
        event = scoreCrate(mission, crate) || event;
      }
    }
    if (mission.zones.every((z) => z.hit >= 0)) finish(mission, plane);
    else if (mission.cratesLeft === 0 && mission.crates.every((c) => c.landed)) finish(mission, plane);
  } else if (mission.def.id === 'landing') {
    if (plane.onGround && plane.groundSpeed < 0.5) finish(mission, plane);
  }
  return event;
}

function scoreCrate(mission, crate) {
  let best = null;
  let bestDist = Infinity;
  for (const zone of mission.zones) {
    const d = Math.hypot(crate.x - zone.x, crate.z - zone.z);
    if (d < bestDist) { bestDist = d; best = zone; }
  }
  if (best && bestDist <= best.r && best.hit < 0) {
    best.hit = bestDist;
    const points = Math.round(100 - (bestDist / best.r) * 60);
    mission.score += points;
    mission.message = `On target — ${Math.round(bestDist)} m from the centre (+${points})`;
    return 'zone';
  }
  mission.message = `Crate down ${Math.round(bestDist)} m from the nearest zone`;
  return '';
}

function finish(mission, plane) {
  mission.state = MISSION_DONE;
  const timeBonus = Math.max(0, Math.round(240 - mission.time));
  if (mission.def.id === 'rings') {
    mission.score += timeBonus;
    mission.result = `Ring Run complete in ${mission.time.toFixed(0)} s`;
  } else if (mission.def.id === 'cargo') {
    const hits = mission.zones.filter((z) => z.hit >= 0).length;
    mission.result = hits === mission.zones.length ? 'Every zone supplied' : `${hits} of ${mission.zones.length} zones supplied`;
  } else {
    const onStrip = Math.abs(plane.x - RUNWAY.x) <= RUNWAY.length / 2 && Math.abs(plane.z - RUNWAY.z) <= RUNWAY.width / 2;
    const fromThreshold = Math.round(plane.x - (RUNWAY.x - RUNWAY.length / 2));
    mission.score = onStrip ? Math.max(40, 160 - plane.damage) : 25;
    mission.result = onStrip ? `Stopped ${fromThreshold} m past the threshold` : 'Stopped off the runway';
  }
  mission.score = Math.max(0, Math.round(mission.score - plane.damage));
}
