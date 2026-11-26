// The cockpit: a heading tape across the top, altitude and speed readouts that never leave
// the screen, and a lit instrument panel along the bottom — airspeed, artificial horizon,
// altimeter and compass — drawn like flown instruments, needles and glass and all.

import { WORLD } from './config.js';
import { angleDelta, headingDegrees } from './aircraft.js';
import { missionTarget } from './missions.js';

const INK = '#f4ecd8';
const DIM = 'rgba(244,236,216,0.62)';
const PANEL = 'rgba(16,22,34,0.88)';
const LIT = '#ffd98a';

/** Draw every cockpit element over the 3D view. */
export function drawHud(ctx, width, height, plane, mission, terrain) {
  drawHeadingTape(ctx, width, plane);
  drawReadouts(ctx, width, plane);
  drawTargetArrow(ctx, width, height, plane, mission);
  drawPanel(ctx, width, height, plane);
  drawMinimap(ctx, width, height, plane, mission, terrain);
  drawMessage(ctx, width, height, plane, mission);
}

function drawHeadingTape(ctx, width, plane) {
  const cx = width / 2;
  const w = Math.min(460, width * 0.5);
  ctx.fillStyle = PANEL;
  ctx.fillRect(cx - w / 2, 10, w, 34);
  ctx.strokeStyle = 'rgba(244,236,216,0.35)';
  ctx.strokeRect(cx - w / 2, 10, w, 34);
  const deg = headingDegrees(plane.heading);
  const base = Math.round(deg / 10) * 10;
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -40; d <= 40; d += 10) {
    const value = ((base + d) % 360 + 360) % 360;
    const x = cx + ((base + d - deg) / 40) * (w / 2);
    const label = value === 0 ? 'N' : value === 90 ? 'E' : value === 180 ? 'S' : value === 270 ? 'W' : String(value / 10);
    ctx.fillStyle = value % 90 === 0 ? LIT : DIM;
    ctx.fillText(label, x, 32);
    ctx.fillRect(x - 0.5, 36, 1, 5);
  }
  ctx.fillStyle = LIT;
  ctx.beginPath();
  ctx.moveTo(cx - 6, 8);
  ctx.lineTo(cx + 6, 8);
  ctx.lineTo(cx, 16);
  ctx.closePath();
  ctx.fill();
}

function drawReadouts(ctx, width, plane) {
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const alt = Math.max(0, Math.round(plane.y));
  const spd = Math.round(plane.speed * 3.6);
  const hdg = String(headingDegrees(plane.heading)).padStart(3, '0');
  const rows = [
    ['ALT', `${alt} m`],
    ['SPD', `${spd} km/h`],
    ['HDG', `${hdg}°`],
    ['V/S', `${plane.vy >= 0 ? '+' : ''}${plane.vy.toFixed(1)} m/s`],
  ];
  ctx.fillStyle = PANEL;
  ctx.fillRect(12, 10, 196, 116);
  ctx.strokeStyle = 'rgba(244,236,216,0.35)';
  ctx.strokeRect(12, 10, 196, 116);
  rows.forEach(([label, value], i) => {
    const y = 38 + i * 27;
    ctx.fillStyle = DIM;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(label, 22, y);
    ctx.fillStyle = INK;
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText(value, 76, y);
  });
  // Fuel and damage: the two budgets that end a sortie.
  bar(ctx, 22, 142, 176, 10, plane.fuel / 100, plane.fuel < 20 ? '#ff6b5e' : '#ffd34d', 'FUEL');
  bar(ctx, 22, 168, 176, 10, 1 - plane.damage / 100, plane.damage > 60 ? '#ff6b5e' : '#7dd87d', 'HULL');
  if (plane.stalled && !plane.onGround) {
    ctx.fillStyle = '#ff6b5e';
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STALL', width / 2, 92);
  }
  if (plane.fuel <= 0 && !plane.onGround) {
    ctx.fillStyle = '#ff6b5e';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FUEL EMPTY — GLIDE HOME', width / 2, 120);
  }
}

function bar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(244,236,216,0.18)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
  ctx.fillStyle = DIM;
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 3);
}

function drawTargetArrow(ctx, width, height, plane, mission) {
  const target = missionTarget(mission);
  if (!target) return;
  const dx = target.x - plane.x;
  const dz = target.z - plane.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, dz);
  const rel = angleDelta(bearing, plane.heading);
  const cx = width / 2;
  const cy = height * 0.3;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rel);
  ctx.fillStyle = '#ffb340';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(9, 8);
  ctx.lineTo(0, 2);
  ctx.lineTo(-9, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(dist)} m`, cx, cy + 30);
}

function drawPanel(ctx, width, height, plane) {
  const panelH = Math.min(150, height * 0.22);
  const y0 = height - panelH;
  ctx.fillStyle = PANEL;
  ctx.fillRect(0, y0, width, panelH);
  ctx.strokeStyle = 'rgba(255,217,138,0.4)';
  ctx.beginPath();
  ctx.moveTo(0, y0);
  ctx.lineTo(width, y0);
  ctx.stroke();
  const r = panelH * 0.36;
  const cy = y0 + panelH * 0.52;
  const cx = width / 2;
  gaugeAirspeed(ctx, cx - r * 3.4, cy, r, plane);
  gaugeHorizon(ctx, cx - r * 1.15, cy, r, plane);
  gaugeAltimeter(ctx, cx + r * 1.15, cy, r, plane);
  gaugeCompass(ctx, cx + r * 3.4, cy, r, plane);
  ctx.fillStyle = DIM;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AIRSPEED', cx - r * 3.4, cy + r + 16);
  ctx.fillText('HORIZON', cx - r * 1.15, cy + r + 16);
  ctx.fillText('ALTIMETER', cx + r * 1.15, cy + r + 16);
  ctx.fillText('COMPASS', cx + r * 3.4, cy + r + 16);
  // Throttle quadrant on the right of the panel.
  const tx = width - 64;
  ctx.fillStyle = 'rgba(244,236,216,0.15)';
  ctx.fillRect(tx, cy - r, 14, r * 2);
  ctx.fillStyle = LIT;
  ctx.fillRect(tx - 4, cy + r - plane.throttle * r * 2 - 4, 22, 8);
  ctx.fillStyle = DIM;
  ctx.fillText('THR', tx + 7, cy + r + 16);
}

function gaugeShell(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#10151f';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.92, Math.PI * 1.15, Math.PI * 1.55);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = r * 0.12;
  ctx.stroke();
}

function needle(ctx, x, y, r, angle, color = LIT) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.05);
  ctx.beginPath();
  ctx.moveTo(x - Math.sin(angle) * r * 0.18, y + Math.cos(angle) * r * 0.18);
  ctx.lineTo(x + Math.sin(angle) * r * 0.78, y - Math.cos(angle) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.09, 0, Math.PI * 2);
  ctx.fill();
}

function ticks(ctx, x, y, r, count, sweep, start) {
  ctx.fillStyle = DIM;
  ctx.font = `600 ${Math.max(9, r * 0.2)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= count; i += 1) {
    const a = start + (i / count) * sweep;
    const tx = x + Math.sin(a) * r * 0.68;
    const ty = y - Math.cos(a) * r * 0.68;
    ctx.fillText(String(i), tx, ty);
  }
  ctx.textBaseline = 'alphabetic';
}

function gaugeAirspeed(ctx, x, y, r, plane) {
  gaugeShell(ctx, x, y, r);
  ticks(ctx, x, y, r, 8, Math.PI * 1.5, -Math.PI * 0.75);
  const frac = Math.min(1, (plane.speed * 3.6) / 280);
  needle(ctx, x, y, r, -Math.PI * 0.75 + frac * Math.PI * 1.5);
}

function gaugeAltimeter(ctx, x, y, r, plane) {
  gaugeShell(ctx, x, y, r);
  ticks(ctx, x, y, r, 9, Math.PI * 2, 0);
  needle(ctx, x, y, r, ((plane.y % 1000) / 1000) * Math.PI * 2);
  needle(ctx, x, y, r * 0.62, ((plane.y % 10000) / 10000) * Math.PI * 2, INK);
}

function gaugeHorizon(ctx, x, y, r, plane) {
  gaugeShell(ctx, x, y, r);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.92, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * r * 1.4;
  ctx.fillStyle = '#4a7fb5';
  ctx.fillRect(-r, -r + pitchPx, r * 2, r - pitchPx);
  ctx.fillStyle = '#8a6b46';
  ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.strokeStyle = INK;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = LIT;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.5, y);
  ctx.lineTo(x - r * 0.14, y);
  ctx.lineTo(x, y + r * 0.1);
  ctx.lineTo(x + r * 0.14, y);
  ctx.lineTo(x + r * 0.5, y);
  ctx.stroke();
}

function gaugeCompass(ctx, x, y, r, plane) {
  gaugeShell(ctx, x, y, r);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-plane.heading);
  ctx.fillStyle = INK;
  ctx.font = `700 ${Math.max(10, r * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const points = [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]];
  for (const [label, a] of points) {
    ctx.fillText(label, Math.sin(a) * r * 0.62, -Math.cos(a) * r * 0.62);
  }
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = LIT;
  ctx.beginPath();
  ctx.moveTo(x - 5, y - r * 0.98);
  ctx.lineTo(x + 5, y - r * 0.98);
  ctx.lineTo(x, y - r * 0.78);
  ctx.closePath();
  ctx.fill();
}

function drawMinimap(ctx, width, height, plane, mission, terrain) {
  const size = Math.min(150, width * 0.16);
  const x0 = width - size - 14;
  const y0 = 54;
  ctx.fillStyle = PANEL;
  ctx.fillRect(x0 - 4, y0 - 4, size + 8, size + 8);
  ctx.strokeStyle = 'rgba(244,236,216,0.35)';
  ctx.strokeRect(x0 - 4, y0 - 4, size + 8, size + 8);
  const step = 4;
  const cell = size / (WORLD.grid / step);
  for (let gz = 0; gz < WORLD.grid; gz += step) {
    for (let gx = 0; gx < WORLD.grid; gx += step) {
      const h = terrain.heights[gz * (WORLD.grid + 1) + gx];
      ctx.fillStyle = h < 2 ? '#2e6ea8' : h > 190 ? '#9a8f7d' : h > 60 ? '#5e8a4e' : '#6fae57';
      ctx.fillRect(x0 + (gx / step) * cell, y0 + (gz / step) * cell, cell + 0.5, cell + 0.5);
    }
  }
  const target = missionTarget(mission);
  if (target) {
    ctx.fillStyle = '#ffb340';
    ctx.beginPath();
    ctx.arc(x0 + (target.x / WORLD.size) * size, y0 + (target.z / WORLD.size) * size, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(x0 + (plane.x / WORLD.size) * size, y0 + (plane.z / WORLD.size) * size);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(4, 5);
  ctx.lineTo(-4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  void height;
}

function drawMessage(ctx, width, height, plane, mission) {
  const panelTop = height - Math.min(150, height * 0.22);
  ctx.fillStyle = 'rgba(16,22,34,0.55)';
  ctx.fillRect(width / 2 - 360, panelTop - 58, 720, 52);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText(mission.message, width / 2, height - Math.min(150, height * 0.22) - 14);
  ctx.fillStyle = DIM;
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`${mission.def.name} · score ${mission.score} · ${mission.time.toFixed(0)} s`, width / 2, height - Math.min(150, height * 0.22) - 36);
  if (plane.verdict && plane.onGround) {
    ctx.fillStyle = LIT;
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText(plane.verdict, width / 2, 150);
  }
}
