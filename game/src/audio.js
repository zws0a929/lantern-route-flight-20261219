// Lantern Route — tiny WebAudio sound kit.
//
// Everything is synthesised with oscillators and filtered noise: a puttering
// piston engine whose pitch follows the throttle, a soft wind rush that
// grows with airspeed, a chime when a lantern ring is threaded, and short
// stingers for landing and crashing. Audio only starts after the first
// user gesture (browser policy), and M mutes it.

export class SoundKit {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.master = null;
  }

  // Must be called from a user gesture. Safe to call repeatedly.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    this.startWind();
  }

  startEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = "sawtooth";
    this.engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = "square";
    sub.frequency.value = 28;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    filter.Q.value = 2.2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.engineSub = sub;
    this.engineFilter = filter;
  }

  startWind() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // brown-ish rumble
      data[i] = last * 1.6;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 700;
    filter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    source.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.master);
    source.start();
  }

  // Called every frame while flying.
  update(throttle, speed, airborne) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 48 + throttle * 118 + (airborne ? speed * 0.08 : 0);
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineSub.frequency.setTargetAtTime(rpm * 0.5, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 720, t, 0.1);
    this.engineGain.gain.setTargetAtTime(0.015 + throttle * 0.055, t, 0.12);
    const wind = airborne ? Math.min(0.11, Math.max(0, (speed - 60) / 1600)) : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.25);
  }

  quiet() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0.008, t, 0.2);
    this.windGain.gain.setTargetAtTime(0, t, 0.2);
  }

  tone(freq, start, duration, type = "sine", volume = 0.16) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t0 = ctx.currentTime + start;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  ringChime(combo) {
    const base = 660 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0, 0.5, "sine", 0.18);
    this.tone(base * 1.5, 0.07, 0.55, "sine", 0.14);
    this.tone(base * 2, 0.14, 0.7, "triangle", 0.1);
  }

  landingFanfare() {
    [523, 659, 784, 1047].forEach((freq, i) => {
      this.tone(freq, i * 0.13, 0.65, "triangle", 0.16);
    });
  }

  crashThud() {
    this.tone(72, 0, 0.7, "sine", 0.3);
    this.tone(48, 0.05, 0.9, "triangle", 0.24);
  }

  click() {
    this.tone(880, 0, 0.09, "square", 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }
}
