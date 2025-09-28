import * as THREE from 'three';
import { bus, EV } from '../util/events.js';
import { clamp01, formatDistance } from '../util/mathx.js';

// nav computer. you set a destination from the star chart and it flies
// there, because crossing from mercury to neptune by hand is four
// minutes of holding one key.
//
// it turns itself off the moment anything shoots at you.

const ARRIVE_DISTANCE = 6.0;
const ALIGN_THRESHOLD = 0.985;

export class Autopilot {

  constructor(ship, flight, opts) {
    const o = opts || {};

    this.ship = ship;
    this.flight = flight;

    this.target = null;
    this.targetName = '';
    this.engaged = false;

    // 'align' turns to face, 'cruise' burns, 'brake' slows down
    this.phase = 'align';

    this.turnRate = o.turnRate || 1.4;
    this.cruiseSpeed = o.cruiseSpeed || 36;
    this.arriveDistance = o.arriveDistance || ARRIVE_DISTANCE;

    // how hard it brakes relative to how fast it can accelerate
    this.brakeFactor = o.brakeFactor || 1.0;

    this.onArrive = null;
    this.onDisengage = null;

    this._targetPos = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._desiredQ = new THREE.Quaternion();
    this._m = new THREE.Matrix4();
    this._up = new THREE.Vector3(0, 1, 0);
    this._zero = new THREE.Vector3();
  }

  // target can be a planet, the station, or a plain vector
  setTarget(target, name) {
    this.target = target;
    this.targetName = name || (target && target.name) || 'waypoint';

    bus.emit(EV.NAV_SET, { name: this.targetName });

    return this;
  }

  clearTarget() {
    this.target = null;
    this.targetName = '';
    this.disengage('target cleared');
  }

  hasTarget() {
    return this.target !== null;
  }

  engage() {
    if (!this.target) {
      return false;
    }

    this.engaged = true;
    this.phase = 'align';

    bus.emit(EV.AUTOPILOT_ON, { name: this.targetName });

    return true;
  }

  disengage(reason) {
    if (!this.engaged) {
      return false;
    }

    this.engaged = false;

    bus.emit(EV.AUTOPILOT_OFF, { reason: reason || 'off' });

    if (this.onDisengage) {
      this.onDisengage(reason);
    }

    return true;
  }

  toggle() {
    if (this.engaged) {
      this.disengage('toggled off');
      return false;
    }

    return this.engage();
  }

  _resolveTarget(out) {
    const t = this.target;

    if (!t) {
      return null;
    }

    if (t.getWorldPosition) {
      t.getWorldPosition(out);
      return out;
    }

    if (t.root) {
      out.copy(t.root.position);
      return out;
    }

    if (t.isVector3) {
      out.copy(t);
      return out;
    }

    if (t.position) {
      out.copy(t.position);
      return out;
    }

    return null;
  }

  distanceToTarget() {
    const p = this._resolveTarget(this._targetPos);

    if (!p) {
      return Infinity;
    }

    return this.ship.root.position.distanceTo(p);
  }

  // rough eta assuming it gets up to cruise speed and brakes again
  etaSeconds() {
    const dist = this.distanceToTarget();

    if (!isFinite(dist)) {
      return 0;
    }

    const speed = Math.max(4, Math.min(this.cruiseSpeed, this.ship.speed() + 8));

    return dist / speed;
  }

  statusLine() {
    if (!this.target) {
      return '';
    }

    const dist = this.distanceToTarget();

    let s = 'nav: ' + this.targetName + '  ' + formatDistance(dist);

    if (this.engaged) {
      s += '  [' + this.phase + ']';
    }

    return s;
  }

  update(dt) {
    if (!this.engaged || !this.ship.alive) {
      return false;
    }

    const p = this._resolveTarget(this._targetPos);

    if (!p) {
      this.disengage('lost target');
      return false;
    }

    this._dir.copy(p).sub(this.ship.root.position);

    const dist = this._dir.length();

    if (dist <= this.arriveDistance) {
      this._arrive();
      return false;
    }

    this._dir.divideScalar(dist);

    // work out whether we need to be slowing down already
    const speed = this.ship.speed();
    const accel = this.flight.getThrust ? this.flight.getThrust() : 14;
    const stopDist = (speed * speed) / (2 * Math.max(1, accel * this.brakeFactor));

    if (dist < stopDist + this.arriveDistance) {
      this.phase = 'brake';
    } else {
      // align first, then cruise
      const forward = this.ship.getForward(new THREE.Vector3());
      this.phase = forward.dot(this._dir) > ALIGN_THRESHOLD ? 'cruise' : 'align';
    }

    this._steer(dt);
    this._throttle(dt, dist);

    return true;
  }

  _steer(dt) {
    // in brake phase, point the nose away from where were going so the
    // engine slows us down instead of speeding us up
    const aim = this.phase === 'brake'
      ? this._dir.clone().negate()
      : this._dir;

    this._m.lookAt(this._zero, aim, this._up);
    this._desiredQ.setFromRotationMatrix(this._m);

    this.ship.root.quaternion.slerp(
      this._desiredQ,
      Math.min(1, this.turnRate * dt));
  }

  _throttle(dt, dist) {
    const forward = this.ship.getForward(new THREE.Vector3());
    const speed = this.ship.speed();

    if (this.phase === 'brake') {
      // only burn while were actually pointing backwards enough
      const aligned = forward.dot(this._dir) < -0.8;

      if (aligned && speed > 2) {
        this.flight.applyThrust(dt, 1);
      }

      return;
    }

    if (this.phase === 'cruise') {
      if (speed < this.cruiseSpeed) {
        this.flight.applyThrust(dt, 1);
      }

      return;
    }

    // aligning. a gentle burn keeps things moving without flying off
    // in the wrong direction
    if (speed < this.cruiseSpeed * 0.25) {
      this.flight.applyThrust(dt, 0.35);
    }
  }

  _arrive() {
    this.phase = 'arrived';
    this.engaged = false;

    // kill most of the velocity so you dont sail straight past
    this.ship.velocity.multiplyScalar(0.25);

    bus.emit(EV.NAV_ARRIVED, { name: this.targetName });

    if (this.onArrive) {
      this.onArrive(this.target, this.targetName);
    }
  }

  // called when the player takes a hit, autopilot should not fly you
  // calmly into a firefight
  interrupt(reason) {
    if (this.engaged) {
      this.disengage(reason || 'under attack');
      return true;
    }

    return false;
  }

  progressTo(startDistance) {
    if (!startDistance || startDistance <= 0) {
      return 0;
    }

    return clamp01(1 - this.distanceToTarget() / startDistance);
  }
}
