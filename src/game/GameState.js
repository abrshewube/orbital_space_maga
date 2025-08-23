// what the game is doing right now. everything else asks this before
// updating, so pausing and dying go through one place.

export const STATE = {
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  DEAD: 'dead',
  WON: 'won'
};

export class GameState {

  constructor() {
    this.state = STATE.MENU;

    this.score = 0;
    this.wave = 0;
    this.kills = 0;
    this.rocksDestroyed = 0;
    this.deaths = 0;

    this.startedAt = 0;
    this.endedAt = 0;

    this.listeners = [];

    // between waves
    this.waveTimer = 0;
    this.waveGap = 9;
  }

  on(fn) {
    this.listeners.push(fn);
  }

  _emit(from, to) {
    for (let i = 0; i < this.listeners.length; i++) {
      this.listeners[i](to, from);
    }
  }

  set(next) {
    if (this.state === next) {
      return;
    }

    const prev = this.state;
    this.state = next;

    this._emit(prev, next);
  }

  is(s) {
    return this.state === s;
  }

  isPlaying() {
    return this.state === STATE.PLAYING;
  }

  // the sim keeps rendering in these, it just stops advancing
  isFrozen() {
    return this.state !== STATE.PLAYING;
  }

  start() {
    this.score = 0;
    this.wave = 0;
    this.kills = 0;
    this.rocksDestroyed = 0;
    this.waveTimer = 3;
    this.startedAt = performance.now();
    this.endedAt = 0;

    this.set(STATE.PLAYING);
  }

  togglePause() {
    if (this.state === STATE.PLAYING) {
      this.set(STATE.PAUSED);
    } else if (this.state === STATE.PAUSED) {
      this.set(STATE.PLAYING);
    }

    return this.state === STATE.PAUSED;
  }

  die() {
    if (this.state !== STATE.PLAYING) {
      return;
    }

    this.deaths++;
    this.endedAt = performance.now();
    this.set(STATE.DEAD);
  }

  win() {
    if (this.state !== STATE.PLAYING) {
      return;
    }

    this.endedAt = performance.now();
    this.set(STATE.WON);
  }

  addScore(n) {
    this.score += n;
    return this.score;
  }

  // returns the wave number if one is due, otherwise 0
  tickWaves(dt) {
    if (!this.isPlaying()) {
      return 0;
    }

    this.waveTimer -= dt;

    if (this.waveTimer > 0) {
      return 0;
    }

    this.wave++;
    this.waveTimer = this.waveGap;

    return this.wave;
  }

  // waves get bigger, but not forever
  droneCountForWave(n) {
    const c = 2 + Math.floor(n * 0.7);
    return Math.min(8, c);
  }

  elapsedSeconds() {
    const end = this.endedAt || performance.now();
    return (end - this.startedAt) / 1000;
  }

  formatElapsed() {
    const s = Math.floor(this.elapsedSeconds());
    const m = Math.floor(s / 60);
    const rem = s % 60;

    return m + ':' + (rem < 10 ? '0' : '') + rem;
  }
}
