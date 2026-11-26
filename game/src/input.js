// Controls: arrow keys or WASD fly the stick, Shift and Control work the throttle, and the
// mouse steers like a stick held where the pointer sits. Space drops cargo and confirms,
// P pauses, C moves the camera closer, M mutes, R restarts the sortie.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_DROP = 4;
export const ACTION_CAMERA = 8;
export const ACTION_MUTE = 16;
export const ACTION_RESTART = 32;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let mouseX = 0;
  let mouseY = 0;
  let mouseActive = false;
  let wheelThrottle = 0;

  const onKeyDown = (event) => {
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'Enter') actions |= ACTION_CONFIRM | ACTION_DROP;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyC') actions |= ACTION_CAMERA;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
    if (event.code === 'KeyR') actions |= ACTION_RESTART;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  };
  const onKeyUp = (event) => keys.delete(event.code);
  const onMouseMove = (event) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouseY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    mouseActive = true;
  };
  const onMouseDown = () => { actions |= ACTION_CONFIRM; };
  const onWheel = (event) => { wheelThrottle += event.deltaY < 0 ? 0.12 : -0.12; };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('wheel', onWheel, { passive: true });

  return {
    /** The stick for this step: pitch and roll in -1..1, throttle as a nudge. */
    stick() {
      let pitch = 0;
      let roll = 0;
      if (keys.has('ArrowUp') || keys.has('KeyW')) pitch -= 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) pitch += 1;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
      if (pitch === 0 && roll === 0 && mouseActive) {
        // The pointer is the stick: centre is neutral, edges are full deflection.
        roll = clampDead(mouseX);
        pitch = -clampDead(mouseY);
      }
      let throttle = 0;
      if (keys.has('ShiftLeft') || keys.has('ShiftRight')) throttle += 1;
      if (keys.has('ControlLeft') || keys.has('ControlRight')) throttle -= 1;
      throttle += wheelThrottle;
      wheelThrottle = 0;
      return { pitch, roll, throttle };
    },
    /** Digit keys pick a mission on the title screen; returns -1 when none is pressed. */
    missionPick() {
      if (keys.has('Digit1')) return 0;
      if (keys.has('Digit2')) return 1;
      if (keys.has('Digit3')) return 2;
      return -1;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}

function clampDead(value) {
  if (Math.abs(value) < 0.08) return 0;
  return Math.max(-1, Math.min(1, value * 1.4));
}
