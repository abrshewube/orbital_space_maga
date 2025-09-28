import * as THREE from 'three';

// what you are actually meant to do: get close to every planet and hold
// position while it scans. drones turn up while you are sitting still,
// which is the point.

const SCAN_RANGE = 4.0;
const SCAN_SECONDS = 2.6;
const SCAN_MAX_SPEED = 7.0;
const SCORE_PER_SCAN = 400;
const CREDITS_PER_SCAN = 120;

export class Objectives {

  constructor(planets) {
    this.planets = planets;

    this.scanned = {};
    this.progress = 0;
    this.target = null;

    // the survey scanner upgrade moves these
    this.scanSeconds = SCAN_SECONDS;
    this.scanRange = SCAN_RANGE;
    this.creditsPerScan = CREDITS_PER_SCAN;

    this.onScanned = null;
    this.onProgress = null;
    this.onAllDone = null;

    this._shipPos = new THREE.Vector3();
    this._planetPos = new THREE.Vector3();
  }

  reset() {
    this.scanned = {};
    this.progress = 0;
    this.target = null;
  }

  setTuning(seconds, range) {
    if (seconds) {
      this.scanSeconds = seconds;
    }

    if (range) {
      this.scanRange = range;
    }
  }

  isScanned(id) {
    return this.scanned[id] === true;
  }

  doneCount() {
    let n = 0;
    for (let i = 0; i < this.planets.length; i++) {
      if (this.isScanned(this.planets[i].id)) {
        n++;
      }
    }
    return n;
  }

  total() {
    return this.planets.length;
  }

  allDone() {
    return this.doneCount() >= this.total();
  }

  // nearest unscanned planet, so the hud can point you at something
  nextTarget(shipPosition) {
    let best = null;
    let bestDist = Infinity;

    for (let i = 0; i < this.planets.length; i++) {
      const p = this.planets[i];

      if (this.isScanned(p.id)) {
        continue;
      }

      p.getWorldPosition(this._planetPos);
      const d = this._planetPos.distanceTo(shipPosition);

      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }

    return best;
  }

  distanceTo(planet, shipPosition) {
    planet.getWorldPosition(this._planetPos);
    return this._planetPos.distanceTo(shipPosition) - planet.radius;
  }

  update(dt, ship) {
    if (!ship.alive) {
      this.progress = 0;
      return null;
    }

    ship.getPosition(this._shipPos);

    const near = this._findScannable(ship);

    if (!near) {
      // drifted away, lose the progress
      if (this.progress > 0) {
        this.progress = 0;
        if (this.onProgress) {
          this.onProgress(0, null);
        }
      }
      this.target = null;
      return null;
    }

    // moving too fast to scan
    if (ship.speed() > SCAN_MAX_SPEED) {
      this.progress = 0;
      this.target = near;
      if (this.onProgress) {
        this.onProgress(0, near);
      }
      return null;
    }

    this.target = near;
    this.progress += dt / this.scanSeconds;

    if (this.onProgress) {
      this.onProgress(Math.min(1, this.progress), near);
    }

    if (this.progress >= 1) {
      this.progress = 0;
      this.scanned[near.id] = true;

      if (this.onScanned) {
        this.onScanned(near, SCORE_PER_SCAN, this.creditsPerScan);
      }

      if (this.allDone() && this.onAllDone) {
        this.onAllDone();
      }

      return near;
    }

    return null;
  }

  _findScannable(ship) {
    for (let i = 0; i < this.planets.length; i++) {
      const p = this.planets[i];

      if (this.isScanned(p.id)) {
        continue;
      }

      p.getWorldPosition(this._planetPos);

      const d = this._planetPos.distanceTo(this._shipPos) - p.radius;

      if (d < this.scanRange) {
        return p;
      }
    }

    return null;
  }

  // one line for the hud
  statusText(shipPosition) {
    const done = this.doneCount();
    const total = this.total();

    if (done >= total) {
      return 'all planets scanned';
    }

    const next = this.nextTarget(shipPosition);

    let s = 'scanned ' + done + '/' + total;

    if (next) {
      const d = this.distanceTo(next, shipPosition);
      s += '   nearest: ' + next.name + ' ' + d.toFixed(0) + 'u';
    }

    return s;
  }
}
