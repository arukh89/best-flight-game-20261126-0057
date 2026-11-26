// Sound, all synthesised: an engine note that follows the throttle, wind that rises with
// speed, a chime for a ring, a clunk for a crate and a thud for a touchdown. Nothing is
// loaded, so the game stays silent until the pilot's first keypress or click.

export function createAudio() {
  let ctx = null;
  let engine = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engine.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engine.start();
    engine.gainNode = engineGain;

    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(ctx.destination);
    noise.start();
  }

  function blip(freq, seconds, gain, type = 'sine') {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    osc.connect(g).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  }

  return {
    start() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      if (ctx && engine) engine.gainNode.gain.value = 0;
      if (windGain) windGain.gain.value = 0;
      return muted;
    },
    /** Follow the flight: engine pitch with throttle, wind with speed. */
    update(plane) {
      if (!ctx || muted) return;
      engine.frequency.value = 55 + plane.throttle * 95 + plane.speed * 0.25;
      engine.gainNode.gain.value = plane.onGround && plane.groundSpeed < 0.5 ? 0.012 : 0.03 + plane.throttle * 0.035;
      windGain.gain.value = Math.min(0.06, Math.max(0, (plane.speed - 20) * 0.0012));
    },
    ring() { blip(880, 0.22, 0.12); blip(1320, 0.3, 0.08); },
    crate() { blip(220, 0.15, 0.1, 'triangle'); },
    zone() { blip(660, 0.2, 0.12); blip(990, 0.32, 0.1); },
    touchdown() { blip(90, 0.3, 0.22, 'triangle'); },
    crash() { blip(60, 0.7, 0.3, 'sawtooth'); },
    stall() { blip(1180, 0.12, 0.05, 'square'); },
  };
}
