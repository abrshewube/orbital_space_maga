// background music, generated. no mp3s, same rule as everything else.
//
// it is a chord progression with a bass line and a sparse arpeggio, and
// it changes which scale and tempo it uses depending on whether you are
// being shot at. not exactly Holst but it fills the silence.

const SCALES = {
  calm: [0, 2, 3, 7, 9],        // minor pentatonic-ish, wandering
  tense: [0, 1, 3, 6, 8],       // nastier intervals for combat
  triumph: [0, 2, 4, 7, 9]      // major pentatonic for the win screen
};

const PROGRESSIONS = {
  calm: [0, -5, -3, -7],
  tense: [0, 1, -2, -4],
  triumph: [0, 4, 5, 7]
};

// midi note -> hz
function noteToHz(n) {
  return 440 * Math.pow(2, (n - 69) / 12);
}

export class MusicDirector {

  constructor(soundboard) {
    this.sfx = soundboard;

    this.playing = false;
    this.mood = 'calm';

    this.rootNote = 45;
    this.tempo = 82;
    this.bar = 0;
    this.step = 0;

    this.gain = null;
    this.bus = null;
    this._timer = null;

    this.volume = 0.5;
  }

  _ctx() {
    return this.sfx ? this.sfx.ctx : null;
  }

  start() {
    const ctx = this._ctx();

    if (!ctx || this.playing) {
      return false;
    }

    this.bus = ctx.createGain();
    this.bus.gain.value = this.volume * 0.4;

    // a touch of filtering so it sits behind the sound effects
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 2600;

    this.bus.connect(this.filter);
    this.filter.connect(this.sfx.master);

    this.playing = true;
    this.step = 0;
    this.bar = 0;

    this._schedule();

    return true;
  }

  stop() {
    this.playing = false;

    if (this._timer) {
      window.clearTimeout(this._timer);
      this._timer = null;
    }

    if (this.bus) {
      try {
        this.bus.disconnect();
      } catch (err) {
        // already gone
      }
      this.bus = null;
    }
  }

  setMood(mood) {
    if (!SCALES[mood] || this.mood === mood) {
      return;
    }

    this.mood = mood;

    if (mood === 'tense') {
      this.tempo = 124;
    } else if (mood === 'triumph') {
      this.tempo = 96;
    } else {
      this.tempo = 82;
    }

    if (this.filter) {
      // open the filter up when things get busy
      this.filter.frequency.value = mood === 'tense' ? 4200 : 2600;
    }
  }

  setVolume(v) {
    this.volume = v;

    if (this.bus) {
      this.bus.gain.value = v * 0.4;
    }
  }

  // one step every eighth note, scheduled with setTimeout. a proper
  // sequencer would look ahead with ctx.currentTime, this is close
  // enough for background pads
  _schedule() {
    if (!this.playing) {
      return;
    }

    const stepMs = (60 / this.tempo) * 1000 / 2;

    this._playStep();

    const self = this;

    this._timer = window.setTimeout(function () {
      self._schedule();
    }, stepMs);
  }

  _playStep() {
    const ctx = this._ctx();

    if (!ctx || !this.bus) {
      return;
    }

    const scale = SCALES[this.mood] || SCALES.calm;
    const prog = PROGRESSIONS[this.mood] || PROGRESSIONS.calm;

    const chordRoot = this.rootNote + prog[this.bar % prog.length];

    // bass on the downbeat of every bar
    if (this.step === 0) {
      this._bass(chordRoot - 12);
      this._pad(chordRoot, scale);
    }

    // sparse arpeggio, not every step, so it breathes
    const density = this.mood === 'tense' ? 0.55 : 0.3;

    if (Math.random() < density) {
      const degree = scale[Math.floor(Math.random() * scale.length)];
      const octave = Math.random() < 0.3 ? 12 : 0;

      this._pluck(chordRoot + degree + 12 + octave);
    }

    // hats only while things are tense
    if (this.mood === 'tense' && this.step % 2 === 1) {
      this._tick();
    }

    this.step++;

    if (this.step >= 8) {
      this.step = 0;
      this.bar++;
    }
  }

  _bass(note) {
    const ctx = this._ctx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = noteToHz(note);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.3, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);

    osc.connect(g);
    g.connect(this.bus);

    osc.start(now);
    osc.stop(now + 1.0);
  }

  // two detuned saws held under the bar, the "space" sound
  _pad(root, scale) {
    const ctx = this._ctx();
    const now = ctx.currentTime;

    const dur = (60 / this.tempo) * 4;

    for (let i = 0; i < 2; i++) {
      const degree = scale[(i * 2) % scale.length];

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = noteToHz(root + degree) * (i === 0 ? 1 : 1.004);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.055, now + 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.bus);

      osc.start(now);
      osc.stop(now + dur + 0.1);
    }
  }

  _pluck(note) {
    const ctx = this._ctx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = noteToHz(note);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.09, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

    osc.connect(g);
    g.connect(this.bus);

    osc.start(now);
    osc.stop(now + 0.5);
  }

  _tick() {
    const ctx = this._ctx();
    const now = ctx.currentTime;

    const dur = 0.05;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 4);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6000;

    const g = ctx.createGain();
    g.gain.value = 0.05;

    src.connect(hp);
    hp.connect(g);
    g.connect(this.bus);

    src.start(now);
  }

  // called each frame with the current threat so the music reacts
  updateMood(enemyCount, bossAlive, playerAlive) {
    if (!playerAlive) {
      this.setMood('calm');
      return;
    }

    if (bossAlive || enemyCount >= 3) {
      this.setMood('tense');
    } else {
      this.setMood('calm');
    }
  }
}
