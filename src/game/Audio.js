// all sound is generated with web audio. no mp3s, same reason as the
// textures - i dont want binary assets in here.

export class SoundBoard {

  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.volume = 0.35;

    // engine hum is one long running oscillator, not a per frame sound
    this.engine = null;
    this.engineGain = null;
  }

  // browsers block audio until the user does something, so this gets
  // called from the start button
  unlock() {
    if (this.ctx) {
      return;
    }

    const Ctor = window.AudioContext || window.webkitAudioContext;

    if (!Ctor) {
      return;
    }

    this.ctx = new Ctor();

    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);

    this._startEngine();
  }

  setMuted(on) {
    this.muted = on;

    if (this.master) {
      this.master.gain.value = on ? 0 : this.volume;
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _startEngine() {
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 42;

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 21;

    // low pass so it is a rumble rather than a buzz
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    filter.Q.value = 0.8;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    osc.start();
    sub.start();

    this.engine = { osc: osc, sub: sub, filter: filter };
    this.engineGain = gain;
  }

  // throttle 0..1, speed for the pitch
  updateEngine(throttle, speed) {
    if (!this.ctx || !this.engineGain) {
      return;
    }

    const t = Math.max(0, Math.min(1, throttle));
    const now = this.ctx.currentTime;

    this.engineGain.gain.setTargetAtTime(0.02 + t * 0.14, now, 0.08);

    const f = 38 + t * 26 + Math.min(40, speed) * 0.5;
    this.engine.osc.frequency.setTargetAtTime(f, now, 0.1);
    this.engine.sub.frequency.setTargetAtTime(f * 0.5, now, 0.1);
    this.engine.filter.frequency.setTargetAtTime(180 + t * 500, now, 0.1);
  }

  // short descending blip
  laser() {
    if (!this.ctx) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(900, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.11);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.10, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    osc.stop(now + 0.14);
  }

  // filtered noise burst
  explosion(size) {
    if (!this.ctx) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const s = size || 1;

    const dur = 0.35 + s * 0.3;
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, Math.floor(rate * dur), rate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < data.length; i++) {
      // noise that decays
      const t = i / data.length;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.2);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400 / s, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + dur);

    const gain = ctx.createGain();
    gain.gain.value = Math.min(0.5, 0.12 * s);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    src.start(now);
  }

  // metallic clang when you hit something
  impact() {
    if (!this.ctx) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.25);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    osc.stop(now + 0.31);
  }

  // rising two tone for a completed scan
  scanDone() {
    if (!this.ctx) {
      return;
    }

    this._blip(620, 0.0, 0.12);
    this._blip(930, 0.11, 0.18);
  }

  alarm() {
    if (!this.ctx) {
      return;
    }

    this._blip(380, 0.0, 0.1, 'square');
    this._blip(300, 0.14, 0.14, 'square');
  }

  _blip(freq, delay, dur, type) {
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
}
