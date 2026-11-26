// Skyline Courier: every number the game flies by, in one place. Distances are metres,
// speeds metres per second, angles radians unless a name says otherwise.

export const STEP = 1 / 60;
export const BEST_KEY = 'skyline-courier-best-v1';

// The world is a square island; the aircraft is kept inside it by a gentle turn-back warning.
export const WORLD = { size: 8000, grid: 128, waterLevel: 2 };

// The runway: a flat strip on the south plain, heading east (090). The town sits beside it.
export const RUNWAY = { x: 5200, z: 6100, length: 900, width: 46, heading: Math.PI / 2 };
export const TOWN = { x: 4700, z: 5620, radius: 380 };

// Flight model: a light courier plane. It stalls below STALL_SPEED, cruises near CRUISE_SPEED,
// and burns fuel in proportion to throttle, so a sortie is always a small budget decision.
export const PLANE = {
  stallSpeed: 17,
  cruiseSpeed: 46,
  maxSpeed: 78,
  minSpeed: 9,
  maxPitch: 0.62,
  maxRoll: 1.15,
  pitchRate: 1.5,
  rollRate: 2.4,
  turnPerRoll: 0.55,
  throttleRate: 0.55,
  fuelCapacity: 100,
  fuelBurnPerSecond: 0.55,
  gearDrag: 0.06,
};

// A touchdown is judged on sink rate, pitch and alignment with the runway.
export const LANDING = {
  smoothSink: 1.6,
  firmSink: 3.2,
  hardSink: 5.2,
  maxTouchPitch: 0.24,
  maxTouchRoll: 0.22,
  maxTouchSpeed: 34,
};

// The three sorties. Each names its goal the way the briefing screen shows it.
export const MISSIONS = [
  {
    id: 'rings',
    name: 'Ring Run',
    brief: 'Fly through all 8 rings in order. The lit ring is next; the arrow points to it.',
    start: { x: 3600, z: 6400, alt: 260, heading: Math.PI / 2, speed: 44 },
  },
  {
    id: 'cargo',
    name: 'Cargo Drop',
    brief: 'Drop one crate on each of the 3 marked zones. Space releases; lead the target.',
    start: { x: 3000, z: 5200, alt: 320, heading: Math.PI / 2, speed: 42 },
  },
  {
    id: 'landing',
    name: 'Final Approach',
    brief: 'You are on final for runway 09. Touch down gently, stay on the strip, and stop.',
    start: { x: RUNWAY.x - RUNWAY.length / 2 - 1500, z: RUNWAY.z, alt: 190, heading: Math.PI / 2, speed: 36 },
  },
];
