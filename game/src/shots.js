// The screenshot scenes behind ?shot=cover|approach|cargo|dusk. Each one flies the real
// flight model with a simple autopilot — steer for the target, hold its altitude, keep
// cruise speed — so every frame is a moment a pilot could really reach, and the same seed
// always stages the same frame.

import { RUNWAY, STEP } from './config.js';
import { angleDelta, createAircraft, stepAircraft } from './aircraft.js';
import { createMission, missionTarget, stepMission } from './missions.js';

const SCENES = {
  cover: { mission: 0, seconds: 40 },
  approach: { mission: 2, seconds: 70 },
  cargo: { mission: 1, seconds: 120 },
  dusk: { mission: 0, seconds: 240 },
};

/** How far the aircraft is from the mission's current target, for framing a scene. */
function targetDistance(plane, mission) {
  const target = missionTarget(mission);
  if (!target) return Infinity;
  return Math.hypot(target.x - plane.x, target.z - plane.z);
}

/**
 * Whether the staged flight has reached the moment the scene wants: the cover frames the
 * first ring a few hundred metres ahead, the approach sits low on final, the cargo frame
 * catches the crate falling, and dusk frames a later ring over the hills.
 */
function sceneReady(name, plane, mission, crateDroppedAt, t) {
  if (name === 'cover') return t > 5 && targetDistance(plane, mission) < 260;
  if (name === 'approach') return plane.x > RUNWAY.x - RUNWAY.length / 2 - 330;
  if (name === 'cargo') return crateDroppedAt !== null && t - crateDroppedAt > 1.1;
  if (name === 'dusk') return mission.nextRing >= 3 && targetDistance(plane, mission) < 280;
  return false;
}

/** The autopilot's stick: bank toward the target, pitch for its altitude, throttle for speed. */
export function autopilot(plane, target, cruiseSpeed) {
  if (!target) return { pitch: 0, roll: 0, throttle: 0 };
  const bearing = Math.atan2(target.x - plane.x, target.z - plane.z);
  const headingError = angleDelta(bearing, plane.heading);
  const roll = Math.max(-1, Math.min(1, headingError * 1.6));
  const altError = target.y - plane.y;
  const pitch = Math.max(-0.7, Math.min(0.7, altError * 0.012 - plane.vy * 0.02));
  const throttle = Math.max(-1, Math.min(1, (cruiseSpeed - plane.speed) * 0.08));
  return { pitch, roll, throttle };
}

/**
 * The landing autopilot: fly a 3-degree glide to a touchdown point past the threshold,
 * idle the throttle in the flare, then roll out and stop. On the ground it just brakes.
 */
export function landingAutopilot(plane) {
  if (plane.onGround) return { pitch: 0, roll: 0, throttle: -1 };
  const touchdownX = RUNWAY.x - RUNWAY.length / 2 + 220;
  // Hold the centreline: a touch of heading toward the strip, never a turn toward a point.
  const desiredHeading = Math.PI / 2 + Math.max(-0.25, Math.min(0.25, (plane.z - RUNWAY.z) * 0.003));
  const roll = Math.max(-1, Math.min(1, angleDelta(desiredHeading, plane.heading) * 2.2));
  if (plane.y < 21 && plane.x > touchdownX - 600) {
    // The flare: speed held with a whisper of throttle, sink eased to a gentle arrival.
    const throttle = Math.max(-1, Math.min(1, (24 - plane.speed) * 0.1));
    return { pitch: -0.02, roll, throttle };
  }
  const glideAlt = 17.2 + Math.max(0, touchdownX - plane.x) * 0.05;
  const pitch = Math.max(-0.5, Math.min(0.5, (glideAlt - plane.y) * 0.02 - plane.vy * 0.06));
  const throttle = Math.max(-1, Math.min(1, (30 - plane.speed) * 0.08));
  return { pitch, roll, throttle };
}

/**
 * Stage a named scene on a fresh aircraft and mission, flown forward at the fixed step.
 * Returns {plane, mission} ready to draw; an unknown name stages the cover.
 */
export function stageShot(name, terrain) {
  const scene = SCENES[name] || SCENES.cover;
  const mission = createMission(scene.mission, terrain.heights);
  const plane = createAircraft(mission.def.start);
  const steps = Math.round(scene.seconds / STEP);
  let crateDroppedAt = null;
  for (let i = 0; i < steps; i += 1) {
    const t = i * STEP;
    let stick;
    let drop = false;
    if (scene.mission === 2) {
      stick = landingAutopilot(plane);
    } else if (scene.mission === 1) {
      // Hold drop altitude over the zone and release when the fall leads onto it.
      const zone = mission.zones.find((z) => z.hit < 0);
      const target = zone ? { x: zone.x, z: zone.z, y: zone.y + 230 } : null;
      stick = autopilot(plane, target, 44);
      if (zone && crateDroppedAt === null) {
        const fallTime = Math.sqrt((2 * Math.max(1, plane.y - zone.y)) / 9.8);
        const leadX = plane.x + Math.sin(plane.heading) * plane.speed * fallTime;
        const leadZ = plane.z + Math.cos(plane.heading) * plane.speed * fallTime;
        if (Math.hypot(leadX - zone.x, leadZ - zone.z) < 40) {
          drop = true;
          crateDroppedAt = t;
        }
      }
    } else {
      stick = autopilot(plane, missionTarget(mission), 46);
    }
    stepAircraft(plane, stick, STEP, terrain.heights);
    stepMission(mission, plane, drop, STEP, terrain.heights);
    if (plane.damage >= 100) break;
    if (sceneReady(name, plane, mission, crateDroppedAt, t)) break;
  }
  return { plane, mission };
}
