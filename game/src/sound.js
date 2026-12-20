// Synthesised sound: no audio files, everything comes from WebAudio oscillators
// and filtered noise. The engine is a low sawtooth pair whose pitch follows the
// throttle, the wind is looped noise whose loudness follows airspeed, and the
// ring chime, touchdown fanfare and crash thud are short envelopes. All of it is
// guarded so a browser without audio (or a headless screenshot run) never breaks
// the game, and M mutes the master gain.
export function makeSound() {
  const s = {
    ctx: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    windGain: null,
    muted: false,
    started: false,
  };

  function ensure() {
    if (s.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      s.ctx = new AC();
      s.master = s.ctx.createGain();
      s.master.gain.value = s.muted ? 0 : 0.5;
      s.master.connect(s.ctx.destination);

      // Engine: two detuned sawtooths through a lowpass, quiet at idle.
      s.engineOsc = s.ctx.createOscillator();
      s.engineOsc.type = 'sawtooth';
      s.engineOsc.frequency.value = 52;
      s.engineOsc2 = s.ctx.createOscillator();
      s.engineOsc2.type = 'sawtooth';
      s.engineOsc2.frequency.value = 55;
      const lp = s.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      s.engineGain = s.ctx.createGain();
      s.engineGain.gain.value = 0;
      s.engineOsc.connect(lp);
      s.engineOsc2.connect(lp);
      lp.connect(s.engineGain);
      s.engineGain.connect(s.master);
      s.engineOsc.start();
      s.engineOsc2.start();

      // Wind: a loop of white noise through a bandpass, gain by airspeed.
      const len = s.ctx.sampleRate * 2;
      const buf = s.ctx.createBuffer(1, len, s.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = s.ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const bp = s.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 700;
      bp.Q.value = 0.6;
      s.windGain = s.ctx.createGain();
      s.windGain.gain.value = 0;
      noise.connect(bp);
      bp.connect(s.windGain);
      s.windGain.connect(s.master);
      noise.start();
      s.started = true;
      return true;
    } catch {
      return false;
    }
  }

  // Call on the first user gesture (Enter / click): browsers block audio before one.
  s.unlock = function unlock() {
    if (ensure() && s.ctx.state === 'suspended') s.ctx.resume().catch(() => {});
  };

  s.toggleMute = function toggleMute() {
    s.muted = !s.muted;
    if (s.master && s.ctx) s.master.gain.setTargetAtTime(s.muted ? 0 : 0.5, s.ctx.currentTime, 0.05);
    return s.muted;
  };

  // Per-frame: engine pitch follows throttle, wind follows speed.
  s.update = function update(throttle, speedKt, flying) {
    if (!s.ctx || !s.started) return;
    const t = s.ctx.currentTime;
    const f = 46 + throttle * 52;
    s.engineOsc.frequency.setTargetAtTime(f, t, 0.1);
    s.engineOsc2.frequency.setTargetAtTime(f * 1.06, t, 0.1);
    s.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0, t, 0.15);
    s.windGain.gain.setTargetAtTime(flying ? Math.min(0.14, speedKt * 0.0011) : 0, t, 0.2);
  };

  function blip(freq, at, dur, vol, type) {
    if (!s.ctx || !s.started) return;
    const o = s.ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.value = freq;
    const g = s.ctx.createGain();
    const t0 = s.ctx.currentTime + at;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(s.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  s.ring = function ring() {
    blip(880, 0, 0.5, 0.22);
    blip(1318, 0.09, 0.5, 0.18);
    blip(1760, 0.18, 0.6, 0.12);
  };

  s.fanfare = function fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => blip(f, i * 0.12, 0.55, 0.2, 'triangle'));
  };

  s.thud = function thud() {
    if (!s.ctx || !s.started) return;
    const len = Math.floor(s.ctx.sampleRate * 0.35);
    const buf = s.ctx.createBuffer(1, len, s.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = s.ctx.createBufferSource();
    src.buffer = buf;
    const lp = s.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const g = s.ctx.createGain();
    g.gain.value = 0.5;
    src.connect(lp);
    lp.connect(g);
    g.connect(s.master);
    src.start();
  };

  return s;
}
