// simTime was literally "+= 1 every frame" which means the whole system
// runs faster on a 144hz monitor than on a 60hz one. embarrassing.
// this tracks real elapsed time and converts it into sim days.

export class Timekeeper {

  constructor(opts) {
    const o = opts || {};

    // how many sim days pass per real second at scale 1
    this.daysPerSecond = o.daysPerSecond || 6;

    // multiplier the slider drives
    this.scale = o.scale === undefined ? 1 : o.scale;

    this.paused = false;

    // total sim days since start
    this.time = o.startTime || 0;

    // real clock, used to work out dt
    this._last = performance.now();

    // dt of the last frame in sim days, handy for the fps readout
    this.lastDelta = 0;

    // real seconds last frame. the ship runs off this, not sim days
    this.realDelta = 0;

    // if the tab goes into the background requestAnimationFrame stops
    // firing, then you come back and get a dt of 40 seconds and every
    // planet teleports. clamp it.
    this.maxFrameSeconds = o.maxFrameSeconds || 0.1;

    this._accumRealSeconds = 0;
  }

  // call once per frame, before anything reads .time
  tick() {
    const now = performance.now();
    let elapsed = (now - this._last) / 1000;
    this._last = now;

    if (elapsed < 0) {
      // clock went backwards somehow, just skip the frame
      elapsed = 0;
    }

    if (elapsed > this.maxFrameSeconds) {
      elapsed = this.maxFrameSeconds;
    }

    this._accumRealSeconds += elapsed;
    this.realDelta = elapsed;

    if (this.paused) {
      this.lastDelta = 0;
      return 0;
    }

    const delta = elapsed * this.daysPerSecond * this.scale;
    this.time += delta;
    this.lastDelta = delta;

    return delta;
  }

  setScale(s) {
    this.scale = s;
  }

  getScale() {
    return this.scale;
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
    // reset the clock reference otherwise the time spent paused counts
    // as one enormous frame the moment you unpause
    this._last = performance.now();
  }

  toggle() {
    if (this.paused) {
      this.resume();
    } else {
      this.pause();
    }
    return this.paused;
  }

  // jump the sim without animating through it
  skipDays(d) {
    this.time += d;
  }

  reset() {
    this.time = 0;
    this._last = performance.now();
    this._accumRealSeconds = 0;
  }

  // sim days as a rough calendar string for the hud. earth years,
  // nothing clever, no leap years, no actual dates
  formatElapsed() {
    const days = this.time;

    if (days < 1) {
      const hours = days * 24;
      return hours.toFixed(1) + ' hours';
    }

    if (days < 365) {
      return days.toFixed(1) + ' days';
    }

    const years = days / 365.25;
    if (years < 100) {
      return years.toFixed(2) + ' years';
    }

    return Math.round(years).toLocaleString() + ' years';
  }

  realSecondsElapsed() {
    return this._accumRealSeconds;
  }
}
