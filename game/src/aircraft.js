// The flight model: a light courier plane flown on energy. Throttle adds speed, climbing
// spends it, banking turns the nose, and below the stall speed the wing lets go and the nose
// drops until speed returns. Fuel and damage turn every sortie into decisions.

import { LANDING, PLANE, WORLD } from './config.js';
import { heightAt, onRunway } from './terrain.js';

export const EVENT_NONE = 0;
export const EVENT_CRASH = 1;
export const EVENT_LANDED = 2;
export const EVENT_STALL = 4;
export const EVENT_FUEL_EMPTY = 8;

/** A fresh aircraft at a mission start: airborne, trimmed, tanks full, undamaged. */
export function createAircraft(start) {
  return {
    x: start.x,
    z: start.z,
    y: start.alt,
    heading: start.heading,
    pitch: 0,
    roll: 0,
    speed: start.speed,
    throttle: 0.62,
    vy: 0,
    fuel: PLANE.fuelCapacity,
    damage: 0,
    stalled: false,
    onGround: false,
    groundSpeed: 0,
    propAngle: 0,
    verdict: '',
  };
}

/**
 * Advance the aircraft one fixed step. `stick` is {pitch, roll, throttle} in -1..1 (throttle
 * is a nudge, not a setting). Returns event bits for the screens and the sound to react to.
 */
export function stepAircraft(plane, stick, dt, heights) {
  let events = EVENT_NONE;
  plane.propAngle += dt * (6 + plane.throttle * 46);

  if (plane.onGround) return stepOnGround(plane, stick, dt, heights);

  // Throttle is a lever the pilot moves; the engine answers smoothly, never instantly.
  plane.throttle = clamp(plane.throttle + stick.throttle * PLANE.throttleRate * dt, 0, 1);
  const authority = clamp(plane.speed / PLANE.cruiseSpeed, 0.35, 1.25);
  plane.roll = approach(plane.roll, stick.roll * PLANE.maxRoll, PLANE.rollRate * authority * dt);
  plane.pitch = approach(plane.pitch, stick.pitch * PLANE.maxPitch, PLANE.pitchRate * authority * dt);
  plane.heading += Math.sin(plane.roll) * PLANE.turnPerRoll * authority * dt;

  // Energy: the engine pushes toward its speed, gravity trades height for speed and back.
  const engineSpeed = PLANE.minSpeed + plane.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
  plane.speed += (engineSpeed - plane.speed) * 0.22 * dt;
  plane.speed -= Math.sin(plane.pitch) * 9.8 * dt * 0.55;
  plane.speed = clamp(plane.speed, 4, PLANE.maxSpeed + 12);

  // The stall: too slow and the wing drops the nose and the plane sinks until speed returns.
  plane.stalled = plane.speed < PLANE.stallSpeed;
  if (plane.stalled) {
    events |= EVENT_STALL;
    plane.pitch = approach(plane.pitch, -0.3, 1.6 * dt);
  }

  const climb = Math.sin(plane.pitch) * plane.speed * (plane.stalled ? 0.25 : 1);
  plane.vy = climb - (plane.stalled ? 7 : 0);
  plane.x += Math.sin(plane.heading) * Math.cos(plane.pitch) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * Math.cos(plane.pitch) * plane.speed * dt;
  plane.y += plane.vy * dt;
  plane.x = clamp(plane.x, 60, WORLD.size - 60);
  plane.z = clamp(plane.z, 60, WORLD.size - 60);

  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - plane.throttle * PLANE.fuelBurnPerSecond * dt);
    if (plane.fuel === 0) events |= EVENT_FUEL_EMPTY;
  } else {
    plane.throttle = 0;
  }

  // Meeting the ground: a landing on the strip, a rough arrival elsewhere, or a crash.
  const ground = heightAt(heights, plane.x, plane.z);
  if (plane.y <= ground + 1.2) {
    plane.y = ground + 1.2;
    return events | touchDown(plane, ground);
  }
  return events;
}

function touchDown(plane, ground) {
  const sink = -plane.vy;
  const aligned = Math.abs(angleDelta(plane.heading, Math.PI / 2)) < 0.3;
  if (onRunway(plane.x, plane.z) && aligned && Math.abs(plane.roll) < LANDING.maxTouchRoll) {
    if (sink <= LANDING.smoothSink && plane.pitch <= LANDING.maxTouchPitch) {
      plane.verdict = 'Smooth touchdown';
    } else if (sink <= LANDING.firmSink) {
      plane.verdict = 'Firm touchdown';
      plane.damage += 8;
    } else if (sink <= LANDING.hardSink) {
      plane.verdict = 'Hard landing — gear bent';
      plane.damage += 30;
    } else {
      return crash(plane, 'Slammed into the runway');
    }
    plane.onGround = true;
    plane.groundSpeed = plane.speed;
    plane.pitch = 0;
    plane.roll = 0;
    plane.vy = 0;
    return EVENT_LANDED;
  }
  if (sink <= LANDING.firmSink && plane.speed <= LANDING.maxTouchSpeed && ground > 4) {
    plane.verdict = 'Rough field landing';
    plane.damage += 22;
    plane.onGround = true;
    plane.groundSpeed = plane.speed;
    plane.pitch = 0;
    plane.roll = 0;
    plane.vy = 0;
    return EVENT_LANDED;
  }
  return crash(plane, ground <= 4 ? 'Ditched in the sea' : 'Flew into the terrain');
}

function stepOnGround(plane, stick, dt, heights) {
  plane.throttle = clamp(plane.throttle + stick.throttle * PLANE.throttleRate * dt, 0, 1);
  const drag = onRunway(plane.x, plane.z) ? 2.2 : 5.5;
  plane.groundSpeed = Math.max(0, plane.groundSpeed + plane.throttle * 14 * dt - drag * dt);
  plane.speed = plane.groundSpeed;
  plane.heading += stick.roll * 0.5 * clamp(plane.groundSpeed / 20, 0, 1) * dt;
  plane.x += Math.sin(plane.heading) * plane.groundSpeed * dt;
  plane.z += Math.cos(plane.heading) * plane.groundSpeed * dt;
  plane.y = heightAt(heights, plane.x, plane.z) + 1.2;
  plane.vy = 0;
  // Pull back with flying speed and she lifts off again.
  if (stick.pitch > 0.4 && plane.groundSpeed > PLANE.stallSpeed + 6) {
    plane.onGround = false;
    plane.pitch = 0.18;
    plane.speed = plane.groundSpeed;
  }
  if (plane.damage >= 100) return crash(plane, 'The airframe gave up');
  return EVENT_NONE;
}

function crash(plane, why) {
  plane.damage = 100;
  plane.verdict = why;
  plane.speed = 0;
  plane.vy = 0;
  return EVENT_CRASH;
}

export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

export function approach(value, target, maxStep) {
  if (value < target) return Math.min(target, value + maxStep);
  return Math.max(target, value - maxStep);
}

/** The signed smallest difference between two headings, in -PI..PI. */
export function angleDelta(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Heading in degrees, 0 = north, the way the HUD tape reads it. */
export function headingDegrees(heading) {
  const deg = Math.round(((heading * 180) / Math.PI) % 360);
  return deg < 0 ? deg + 360 : deg;
}
