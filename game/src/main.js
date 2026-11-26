// Skyline Courier: boot and the one loop. The world advances in fixed 1/60 s steps, the
// renderer paints the chase view and the cockpit over it, and the screens move between
// title, briefing, flight, pause and the sortie report.
//
// ?seed=N fixes the island. ?shot=cover|approach|cargo|dusk (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.

import { BEST_KEY, MISSIONS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createTerrain } from './terrain.js';
import { EVENT_CRASH, EVENT_LANDED, EVENT_STALL, createAircraft, stepAircraft } from './aircraft.js';
import { MISSION_DONE, createMission, stepMission } from './missions.js';
import { ACTION_CAMERA, ACTION_CONFIRM, ACTION_DROP, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createCamera, drawScene, updateCamera } from './render3d.js';
import { drawHud } from './hud.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const SCREEN_TITLE = 0;
const SCREEN_PLAY = 1;
const SCREEN_PAUSED = 2;
const SCREEN_REPORT = 3;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261126;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const terrain = createTerrain(createRandom(seed));

function fitCanvas() {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * ratio);
  canvas.height = Math.round(window.innerHeight * ratio);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function readBest() {
  try {
    return JSON.parse(window.localStorage.getItem(BEST_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function saveBest(best) {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    // Storage can be off (private windows): the best scores then last this visit only.
  }
}

function announce(message) {
  status.textContent = message;
}

function drawTitle(width, height, best) {
  ctx.fillStyle = 'rgba(10,16,28,0.72)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = `800 ${Math.round(height * 0.075)}px system-ui, sans-serif`;
  ctx.fillText('SKYLINE COURIER', width / 2, height * 0.24);
  ctx.fillStyle = '#f4ecd8';
  ctx.font = `600 ${Math.round(height * 0.028)}px system-ui, sans-serif`;
  ctx.fillText('One island, one aeroplane, three sorties before the light goes.', width / 2, height * 0.31);
  MISSIONS.forEach((mission, i) => {
    const y = height * (0.44 + i * 0.13);
    ctx.fillStyle = 'rgba(244,236,216,0.1)';
    ctx.fillRect(width / 2 - 330, y - 34, 660, 74);
    ctx.fillStyle = '#ffd98a';
    ctx.font = `700 ${Math.round(height * 0.03)}px system-ui, sans-serif`;
    ctx.fillText(`${i + 1} · ${mission.name}${best[mission.id] ? ` · best ${best[mission.id]}` : ''}`, width / 2, y);
    ctx.fillStyle = '#f4ecd8';
    ctx.font = `500 ${Math.round(height * 0.021)}px system-ui, sans-serif`;
    ctx.fillText(mission.brief, width / 2, y + 26);
  });
  ctx.fillStyle = 'rgba(244,236,216,0.75)';
  ctx.font = `500 ${Math.round(height * 0.022)}px system-ui, sans-serif`;
  ctx.fillText('Arrows or mouse steer · Shift/Ctrl throttle · Space drops cargo · P pause · C camera · M mute', width / 2, height * 0.9);
}

function drawReport(width, height, mission, plane) {
  ctx.fillStyle = 'rgba(10,16,28,0.78)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = `800 ${Math.round(height * 0.06)}px system-ui, sans-serif`;
  ctx.fillText(plane.damage >= 100 ? 'SORTIE LOST' : 'SORTIE COMPLETE', width / 2, height * 0.32);
  ctx.fillStyle = '#f4ecd8';
  ctx.font = `600 ${Math.round(height * 0.03)}px system-ui, sans-serif`;
  ctx.fillText(plane.damage >= 100 ? plane.verdict : mission.result, width / 2, height * 0.42);
  ctx.fillText(`Score ${mission.score} · time ${mission.time.toFixed(0)} s · hull ${Math.max(0, 100 - plane.damage)}%`, width / 2, height * 0.5);
  ctx.font = `500 ${Math.round(height * 0.024)}px system-ui, sans-serif`;
  ctx.fillText('Press R to fly it again, or Esc for the title screen', width / 2, height * 0.62);
}

function runShot(name) {
  const { plane, mission } = stageShot(name, terrain);
  const camera = createCamera();
  camera.yaw = plane.heading;
  camera.pitch = plane.pitch * 0.55 - 0.05;
  updateCamera(camera, plane, 1);
  let painted = 0;
  function paint() {
    drawScene(ctx, canvas.width, canvas.height, camera, plane, terrain, mission, 4);
    drawHud(ctx, canvas.width, canvas.height, plane, mission, terrain);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const audio = createAudio();
  const camera = createCamera();
  let screen = SCREEN_TITLE;
  let best = readBest();
  let mission = createMission(0, terrain.heights);
  let plane = createAircraft(mission.def.start);
  let accumulator = 0;
  let last = performance.now();
  let time = 0;
  let stallBeepAt = 0;

  function startMission(index) {
    mission = createMission(index, terrain.heights);
    plane = createAircraft(mission.def.start);
    camera.yaw = plane.heading;
    camera.pitch = -0.05;
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.start();
    announce(`${mission.def.name}. ${mission.def.brief}`);
  }

  function endSortie() {
    screen = SCREEN_REPORT;
    const id = mission.def.id;
    if (!best[id] || mission.score > best[id]) {
      best[id] = mission.score;
      saveBest(best);
    }
    announce(plane.damage >= 100 ? `Sortie lost. ${plane.verdict}` : `Sortie complete. ${mission.result}. Score ${mission.score}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (screen === SCREEN_TITLE) {
      const pick = input.missionPick();
      if (pick >= 0) startMission(pick);
      else if (actions & ACTION_CONFIRM) startMission(0);
      return;
    }
    if (actions & ACTION_MUTE) audio.toggleMute();
    if (actions & ACTION_CAMERA) camera.dist = camera.dist > 20 ? 15 : 26;
    if (screen === SCREEN_PLAY && actions & ACTION_PAUSE) screen = SCREEN_PAUSED;
    else if (screen === SCREEN_PAUSED && actions & (ACTION_PAUSE | ACTION_CONFIRM)) screen = SCREEN_PLAY;
    else if (screen === SCREEN_REPORT && actions & ACTION_PAUSE) screen = SCREEN_TITLE;
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) startMission(mission.index);
    if (screen === SCREEN_PLAY && actions & ACTION_DROP) {
      const event = stepMission(mission, plane, true, 0, terrain.heights);
      if (event === 'crate') audio.crate();
    }
  }

  function step() {
    const events = stepAircraft(plane, input.stick(), STEP, terrain.heights);
    const event = stepMission(mission, plane, false, STEP, terrain.heights);
    if (event === 'ring') audio.ring();
    if (event === 'zone') audio.zone();
    if (events & EVENT_LANDED) audio.touchdown();
    if (events & EVENT_STALL && time - stallBeepAt > 0.5) {
      audio.stall();
      stallBeepAt = time;
    }
    if (events & EVENT_CRASH) {
      audio.crash();
      endSortie();
    } else if (mission.state === MISSION_DONE) {
      endSortie();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        time += STEP;
        accumulator -= STEP;
      }
      updateCamera(camera, plane, dt);
      audio.update(plane);
    } else {
      accumulator = 0;
    }
    drawScene(ctx, canvas.width, canvas.height, camera, plane, terrain, mission, time);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(ctx, canvas.width, canvas.height, plane, mission, terrain);
    if (screen === SCREEN_TITLE) drawTitle(canvas.width, canvas.height, best);
    if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(10,16,28,0.55)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#f4ecd8';
      ctx.textAlign = 'center';
      ctx.font = `700 ${Math.round(canvas.height * 0.05)}px system-ui, sans-serif`;
      ctx.fillText('PAUSED', canvas.width / 2, canvas.height / 2);
    }
    if (screen === SCREEN_REPORT) drawReport(canvas.width, canvas.height, mission, plane);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) screen = SCREEN_PAUSED;
  });

  announce('Skyline Courier. Press 1, 2 or 3 to pick a sortie.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
