// The 3D view: a small software renderer on Canvas 2D. The camera rides behind and above
// the aircraft, smoothed so it never fights the pilot; the island, the runway, the rings
// and the aircraft itself are projected polygons painted far to near.

import { RUNWAY, WORLD } from './config.js';
import { groundColor, heightAt } from './terrain.js';

const CELL = WORLD.size / WORLD.grid;
const VIEW_RADIUS = 3000;
const FOV = 1.15;

/** A camera that follows the aircraft with lag: heading and pitch ease toward the plane's. */
export function createCamera() {
  return { yaw: 0, pitch: 0, x: 0, z: 0, y: 0, dist: 17, height: 4.5 };
}

export function updateCamera(camera, plane, dt) {
  const ease = 1 - Math.exp(-dt * 3.2);
  let dyaw = plane.heading - camera.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  camera.yaw += dyaw * ease;
  camera.pitch += (plane.pitch * 0.55 - 0.05 - camera.pitch) * ease;
  camera.x = plane.x - Math.sin(camera.yaw) * camera.dist;
  camera.z = plane.z - Math.cos(camera.yaw) * camera.dist;
  camera.y = plane.y + camera.height;
}

/** Project a world point to screen space; returns null when behind the camera. */
function project(camera, view, x, y, z) {
  const dx = x - camera.x;
  const dz = z - camera.z;
  const dy = y - camera.y;
  const sinYaw = Math.sin(camera.yaw);
  const cosYaw = Math.cos(camera.yaw);
  const forward = dx * sinYaw + dz * cosYaw;
  const right = dx * cosYaw - dz * sinYaw;
  const sinPitch = Math.sin(camera.pitch);
  const cosPitch = Math.cos(camera.pitch);
  const depth = forward * cosPitch - dy * sinPitch;
  if (depth < 2) return null;
  const up = forward * sinPitch + dy * cosPitch;
  return {
    x: view.cx + (right / depth) * view.focal,
    y: view.cy - (up / depth) * view.focal,
    depth,
    scale: view.focal / depth,
  };
}

function polygon(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Draw the whole scene: sky, island, features, targets and the aircraft. */
export function drawScene(ctx, width, height, camera, plane, terrain, mission, time) {
  const view = { cx: width / 2, cy: height * 0.42, focal: (height / 2) / Math.tan(FOV / 2) };
  drawSky(ctx, width, height, camera);
  drawTerrain(ctx, view, camera, terrain);
  drawRunway(ctx, view, camera, terrain);
  drawHouses(ctx, view, camera, terrain);
  drawTrees(ctx, view, camera, terrain);
  drawTargets(ctx, view, camera, mission, time);
  drawCrates(ctx, view, camera, mission);
  drawClouds(ctx, view, camera, terrain);
  drawAircraft(ctx, view, camera, plane, time);
}

function drawSky(ctx, width, height, camera) {
  const horizon = height * 0.42 + Math.tan(camera.pitch) * height * 0.4;
  const sky = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
  sky.addColorStop(0, '#2b4a7f');
  sky.addColorStop(0.55, '#7fa8cf');
  sky.addColorStop(1, '#f2c98a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, Math.max(0, horizon));
  // The low sun, fixed in the west, so the light always agrees with the shading.
  const sunYaw = -Math.PI / 2;
  let rel = sunYaw - camera.yaw;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.2) {
    const sx = width / 2 + Math.tan(rel) * width * 0.5;
    const sy = horizon - height * 0.16;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, height * 0.3);
    glow.addColorStop(0, 'rgba(255,236,180,0.95)');
    glow.addColorStop(0.25, 'rgba(255,205,120,0.45)');
    glow.addColorStop(1, 'rgba(255,205,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, Math.max(0, horizon));
  }
  // Below the horizon, distant ground haze: the terrain mesh ends a few kilometres out,
  // and this gradient carries the eye from the sky's warmth into the island's green.
  const haze = ctx.createLinearGradient(0, Math.max(0, horizon), 0, height);
  haze.addColorStop(0, '#c8b489');
  haze.addColorStop(0.25, '#7d9a72');
  haze.addColorStop(1, '#4e7355');
  ctx.fillStyle = haze;
  ctx.fillRect(0, Math.max(0, horizon), width, height);
}

function drawTerrain(ctx, view, camera, terrain) {
  const heights = terrain.heights;
  const gx0 = Math.max(0, Math.floor((camera.x - VIEW_RADIUS) / CELL));
  const gx1 = Math.min(WORLD.grid - 1, Math.ceil((camera.x + VIEW_RADIUS) / CELL));
  const gz0 = Math.max(0, Math.floor((camera.z - VIEW_RADIUS) / CELL));
  const gz1 = Math.min(WORLD.grid - 1, Math.ceil((camera.z + VIEW_RADIUS) / CELL));
  const tris = [];
  for (let gz = gz0; gz <= gz1; gz += 1) {
    for (let gx = gx0; gx <= gx1; gx += 1) {
      const x = gx * CELL;
      const z = gz * CELL;
      const h00 = heights[gz * (WORLD.grid + 1) + gx];
      const h10 = heights[gz * (WORLD.grid + 1) + gx + 1];
      const h01 = heights[(gz + 1) * (WORLD.grid + 1) + gx];
      const h11 = heights[(gz + 1) * (WORLD.grid + 1) + gx + 1];
      const avg = (h00 + h10 + h01 + h11) / 4;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00), Math.abs(h11 - h10)) / CELL;
      const color = shade(groundColor(avg, slope, x, z), slope, avg);
      tris.push({ pts: [[x, h00, z], [x + CELL, h10, z], [x, h01, z + CELL]], color, d: dist2(camera, x, z) });
      tris.push({ pts: [[x + CELL, h10, z], [x + CELL, h11, z + CELL], [x, h01, z + CELL]], color, d: dist2(camera, x, z) });
    }
  }
  tris.sort((a, b) => b.d - a.d);
  for (const tri of tris) {
    const projected = [];
    let ok = true;
    for (const [x, y, z] of tri.pts) {
      const p = project(camera, view, x, Math.max(y, WORLD.waterLevel - 0.4), z);
      if (!p) { ok = false; break; }
      projected.push(p);
    }
    if (ok) polygon(ctx, projected, tri.color);
  }
}

function dist2(camera, x, z) {
  const dx = x - camera.x;
  const dz = z - camera.z;
  return dx * dx + dz * dz;
}

/** Flat shading: steeper ground catches less of the low western sun. */
function shade(hex, slope, h) {
  const n = parseInt(hex.slice(1), 16);
  const f = Math.max(0.62, 1 - slope * 0.35) * (h < WORLD.waterLevel ? 1 : 0.96);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

function drawRunway(ctx, view, camera, terrain) {
  const y = heightAt(terrain.heights, RUNWAY.x, RUNWAY.z) + 0.6;
  const x0 = RUNWAY.x - RUNWAY.length / 2;
  const x1 = RUNWAY.x + RUNWAY.length / 2;
  const z0 = RUNWAY.z - RUNWAY.width / 2;
  const z1 = RUNWAY.z + RUNWAY.width / 2;
  const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => project(camera, view, x, y, z));
  if (corners.some((p) => !p)) return;
  polygon(ctx, corners, '#3a3f47');
  ctx.strokeStyle = '#e8e4d8';
  ctx.lineWidth = Math.max(1, corners[0].scale * 1.4);
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  ctx.lineTo(corners[1].x, corners[1].y);
  ctx.moveTo(corners[3].x, corners[3].y);
  ctx.lineTo(corners[2].x, corners[2].y);
  ctx.stroke();
  // Centreline dashes and threshold bars, the marks a pilot lines up on.
  ctx.fillStyle = '#f4f1e6';
  for (let i = 0; i < 12; i += 1) {
    const xa = x0 + 40 + i * 72;
    const dash = [[xa, RUNWAY.z - 1.2], [xa + 34, RUNWAY.z - 1.2], [xa + 34, RUNWAY.z + 1.2], [xa, RUNWAY.z + 1.2]]
      .map(([x, z]) => project(camera, view, x, y + 0.1, z));
    if (dash.every(Boolean)) polygon(ctx, dash, '#f4f1e6');
  }
  for (let i = 0; i < 6; i += 1) {
    const z = z0 + 5 + i * 7.4;
    const bar = [[x0 + 8, z], [x0 + 34, z], [x0 + 34, z + 3.4], [x0 + 8, z + 3.4]]
      .map(([x, zz]) => project(camera, view, x, y + 0.1, zz));
    if (bar.every(Boolean)) polygon(ctx, bar, '#f4f1e6');
  }
}

function drawHouses(ctx, view, camera, terrain) {
  const sorted = terrain.houses
    .map((h) => ({ h, d: dist2(camera, h.x, h.z) }))
    .filter((e) => e.d < VIEW_RADIUS * VIEW_RADIUS)
    .sort((a, b) => b.d - a.d);
  for (const { h } of sorted) {
    const base = heightAt(terrain.heights, h.x, h.z);
    const top = base + h.h;
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => [h.x + (sx * h.w) / 2, h.z + (sz * h.d) / 2]);
    const roofPts = c.map(([x, z]) => project(camera, view, x, top, z));
    if (roofPts.some((p) => !p)) continue;
    polygon(ctx, roofPts, h.roof > 0.5 ? '#a34d3a' : '#7a5a44');
    const basePts = c.map(([x, z]) => project(camera, view, x, base, z));
    if (basePts.every(Boolean)) {
      polygon(ctx, [roofPts[1], roofPts[2], basePts[2], basePts[1]], '#e6dcc4');
      polygon(ctx, [roofPts[2], roofPts[3], basePts[3], basePts[2]], '#d8cbb0');
      polygon(ctx, [roofPts[3], roofPts[0], basePts[0], basePts[3]], '#cbbd9e');
    }
  }
}

function drawTrees(ctx, view, camera, terrain) {
  ctx.fillStyle = '#2f5d33';
  for (const tree of terrain.trees) {
    if (dist2(camera, tree.x, tree.z) > VIEW_RADIUS * VIEW_RADIUS) continue;
    const p = project(camera, view, tree.x, tree.h + tree.s, tree.z);
    if (!p) continue;
    const r = Math.max(1.2, tree.s * p.scale * 0.55);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x - r * 0.7, p.y + r);
    ctx.lineTo(p.x + r * 0.7, p.y + r);
    ctx.closePath();
    ctx.fill();
  }
}

function drawTargets(ctx, view, camera, mission, time) {
  if (mission.def.id === 'rings') {
    mission.rings.forEach((ring, i) => {
      if (ring.done) return;
      const next = i === mission.nextRing;
      const pulse = next ? 1 + Math.sin(time * 5) * 0.05 : 1;
      // The ring stands across the route: its circle faces the pilot flying the leg into it.
      const prev = i === 0 ? mission.def.start : mission.rings[i - 1];
      const dirX = ring.x - prev.x;
      const dirZ = ring.z - prev.z;
      const dirLen = Math.hypot(dirX, dirZ) || 1;
      const rightX = dirZ / dirLen;
      const rightZ = -dirX / dirLen;
      const pts = [];
      for (let s = 0; s <= 24; s += 1) {
        const a = (s / 24) * Math.PI * 2;
        const p = project(
          camera, view,
          ring.x + rightX * Math.cos(a) * ring.r * pulse,
          ring.y + Math.sin(a) * ring.r * pulse,
          ring.z + rightZ * Math.cos(a) * ring.r * pulse,
        );
        if (!p) return;
        pts.push(p);
      }
      ctx.beginPath();
      pts.forEach((p, j) => (j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = next ? '#ffb340' : 'rgba(180,220,255,0.55)';
      ctx.lineWidth = Math.max(2, pts[0].scale * (next ? 2.6 : 1.4));
      ctx.stroke();
      if (next) {
        ctx.strokeStyle = 'rgba(255,180,64,0.35)';
        ctx.lineWidth = Math.max(5, pts[0].scale * 6);
        ctx.stroke();
      }
    });
  } else if (mission.def.id === 'cargo') {
    for (const zone of mission.zones) {
      const pts = [];
      for (let s = 0; s <= 28; s += 1) {
        const a = (s / 28) * Math.PI * 2;
        const x = zone.x + Math.cos(a) * zone.r;
        const z = zone.z + Math.sin(a) * zone.r;
        const p = project(camera, view, x, zone.y + 1.5, z);
        if (!p) return;
        pts.push(p);
      }
      ctx.beginPath();
      pts.forEach((p, j) => (j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = zone.hit >= 0 ? '#7dd87d' : '#ffd34d';
      ctx.lineWidth = Math.max(2, pts[0].scale * 2.2);
      ctx.stroke();
    }
  }
}

function drawCrates(ctx, view, camera, mission) {
  for (const crate of mission.crates) {
    const p = project(camera, view, crate.x, crate.y, crate.z);
    if (!p) continue;
    const s = Math.max(2, p.scale * 2.4);
    ctx.fillStyle = '#c98f4e';
    ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    if (!crate.landed) {
      ctx.fillStyle = '#e8e4d8';
      ctx.beginPath();
      ctx.moveTo(p.x - s * 1.4, p.y - s * 1.6);
      ctx.lineTo(p.x + s * 1.4, p.y - s * 1.6);
      ctx.lineTo(p.x, p.y - s * 0.4);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawClouds(ctx, view, camera, terrain) {
  ctx.fillStyle = 'rgba(255,250,240,0.6)';
  for (const cloud of terrain.clouds) {
    const p = project(camera, view, cloud.x, cloud.y, cloud.z);
    if (!p) continue;
    const r = cloud.r * p.scale * 0.5;
    if (r < 2) continue;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.32, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x - r * 0.5, p.y + r * 0.08, r * 0.6, r * 0.24, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x + r * 0.5, p.y + r * 0.08, r * 0.62, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * The aircraft, built from polygons in its own frame — fuselage, wing, tail, canopy and a
 * spinning propeller disc — then banked and pitched with the plane so it sits in frame the
 * way a chase camera sees a real aeroplane.
 */
function drawAircraft(ctx, view, camera, plane, time) {
  const parts = [
    // [right, up, forward] vertices, painted back to front by the list order. The wing
    // tips rise with dihedral and the fuselage has shaded sides, so the aeroplane reads
    // as a built machine from the chase view, not a flat cut-out.
    { pts: [[-5.6, 0.45, -0.7], [5.6, 0.45, -0.7], [5.2, 0.4, 1.2], [-5.2, 0.4, 1.2]], fill: '#d8543e' },
    { pts: [[-0.55, -0.35, -3.4], [0.55, -0.35, -3.4], [0.62, 0.3, 2.6], [-0.62, 0.3, 2.6]], fill: '#f2e7cf' },
    { pts: [[-0.62, 0.3, 2.6], [0.62, 0.3, 2.6], [0.4, 0.15, 3.6], [-0.4, 0.15, 3.6]], fill: '#e8d9b8' },
    { pts: [[-1.9, 0.3, -3.2], [1.9, 0.3, -3.2], [1.7, 0.3, -2.4], [-1.7, 0.3, -2.4]], fill: '#d8543e' },
    { pts: [[0, 0.2, -3.4], [0.1, 1.6, -3.3], [0.1, 0.35, -2.2]], fill: '#c94a36' },
    { pts: [[-0.42, 0.5, 0.7], [0.42, 0.5, 0.7], [0.36, 0.95, -0.6], [-0.36, 0.95, -0.6]], fill: '#3d6e9e' },
  ];
  const sinR = Math.sin(plane.roll);
  const cosR = Math.cos(plane.roll);
  // The camera looks down at the aircraft, so the model's pitch includes that elevation:
  // without it the wing and fuselage tops would collapse to a sliver.
  const elevation = Math.atan2(camera.height, camera.dist);
  const sinP = Math.sin(plane.pitch - camera.pitch + elevation);
  const cosP = Math.cos(plane.pitch - camera.pitch + elevation);
  const centre = project(camera, view, plane.x, plane.y, plane.z);
  if (!centre) return;
  const s = centre.scale;
  const place = ([r, u, f]) => {
    const rr = r * cosR - u * sinR;
    const uu = r * sinR + u * cosR;
    const up = uu * cosP - f * sinP;
    return { x: centre.x + rr * s, y: centre.y - up * s };
  };
  for (const part of parts) polygon(ctx, part.pts.map(place), part.fill);
  // The propeller: a translucent disc with two blades, blurred by speed.
  const nose = place([0, 0.1, 3.7]);
  const propR = 1.5 * s;
  ctx.fillStyle = 'rgba(40,40,46,0.28)';
  ctx.beginPath();
  ctx.ellipse(nose.x, nose.y, propR * 0.32, propR, plane.roll, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,30,36,0.8)';
  ctx.lineWidth = Math.max(1, s * 0.16);
  const a = plane.propAngle + time * 0;
  ctx.beginPath();
  ctx.moveTo(nose.x - Math.sin(a + plane.roll) * propR * 0.3, nose.y - Math.cos(a + plane.roll) * propR);
  ctx.lineTo(nose.x + Math.sin(a + plane.roll) * propR * 0.3, nose.y + Math.cos(a + plane.roll) * propR);
  ctx.stroke();
  // Wingtip lights: red left, green right, lit like a real aeroplane at dusk.
  const left = place([-5.6, 0.1, -0.4]);
  const right = place([5.6, 0.1, -0.4]);
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath(); ctx.arc(left.x, left.y, Math.max(1.4, s * 0.14), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4dff7d';
  ctx.beginPath(); ctx.arc(right.x, right.y, Math.max(1.4, s * 0.14), 0, Math.PI * 2); ctx.fill();
}
