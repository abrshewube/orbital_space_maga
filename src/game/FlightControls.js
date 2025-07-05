import * as THREE from 'three';

// newtonian-ish flight. you accelerate, you do not stop when you let go.
// there is a dampener you can switch off with X if you want to drift.

const THRUST_ACCEL = 14;
const REVERSE_ACCEL = 7;
const STRAFE_ACCEL = 8;
const MAX_SPEED = 42;
const DAMPEN_RATE = 0.9;

const PITCH_RATE = 1.5;
const YAW_RATE = 1.3;
const ROLL_RATE = 2.2;

const FUEL_PER_SECOND = 1.6;

export class FlightControls {

  constructor(ship, dom) {
    this.ship = ship;
    this.dom = dom;

    this.keys = {};
    this.enabled = true;
    this.dampeners = true;

    this.mouseSteer = false;
    this.mouse = new THREE.Vector2();

    this._tmp = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._q = new THREE.Quaternion();

    this._bind();
  }

  _bind() {
    const self = this;

    this._onKeyDown = function (ev) {
      self.keys[ev.code] = true;
    };

    this._onKeyUp = function (ev) {
      self.keys[ev.code] = false;
    };

    this._onMouseMove = function (ev) {
      const rect = self.dom.getBoundingClientRect();
      self.mouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      self.mouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    this.dom.addEventListener('mousemove', this._onMouseMove);
  }

  down(code) {
    return this.keys[code] === true;
  }

  toggleDampeners() {
    this.dampeners = !this.dampeners;
    return this.dampeners;
  }

  toggleMouseSteer() {
    this.mouseSteer = !this.mouseSteer;
    return this.mouseSteer;
  }

  update(dt) {
    if (!this.enabled || !this.ship.alive) {
      this.ship.thrust = 0;
      return;
    }

    const ship = this.ship;

    this._rotate(dt);
    this._translate(dt);

    // integrate
    this._tmp.copy(ship.velocity).multiplyScalar(dt);
    ship.root.position.add(this._tmp);
  }

  _rotate(dt) {
    const ship = this.ship;

    let pitch = 0;
    let yaw = 0;
    let roll = 0;

    if (this.down('KeyW')) pitch -= 1;
    if (this.down('KeyS')) pitch += 1;
    if (this.down('KeyA')) yaw += 1;
    if (this.down('KeyD')) yaw -= 1;
    if (this.down('KeyQ')) roll += 1;
    if (this.down('KeyE')) roll -= 1;

    // mouse adds on top, with a dead zone in the middle
    if (this.mouseSteer) {
      const mx = Math.abs(this.mouse.x) > 0.08 ? this.mouse.x : 0;
      const my = Math.abs(this.mouse.y) > 0.08 ? this.mouse.y : 0;
      yaw -= mx * 1.2;
      pitch -= my * 1.2;
    }

    if (pitch !== 0) {
      this._q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch * PITCH_RATE * dt);
      ship.root.quaternion.multiply(this._q);
    }

    if (yaw !== 0) {
      this._q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw * YAW_RATE * dt);
      ship.root.quaternion.multiply(this._q);
    }

    if (roll !== 0) {
      this._q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll * ROLL_RATE * dt);
      ship.root.quaternion.multiply(this._q);
    }

    ship.root.quaternion.normalize();
  }

  _translate(dt) {
    const ship = this.ship;

    this._fwd.set(0, 0, -1).applyQuaternion(ship.root.quaternion);
    this._right.set(1, 0, 0).applyQuaternion(ship.root.quaternion);
    this._up.set(0, 1, 0).applyQuaternion(ship.root.quaternion);

    let burning = false;
    let throttle = 0;

    if (this.down('ShiftLeft') || this.down('Space')) {
      throttle = 1;
      this._tmp.copy(this._fwd).multiplyScalar(THRUST_ACCEL * dt);
      ship.velocity.add(this._tmp);
      burning = true;
    }

    if (this.down('ControlLeft') || this.down('KeyZ')) {
      throttle = -0.5;
      this._tmp.copy(this._fwd).multiplyScalar(-REVERSE_ACCEL * dt);
      ship.velocity.add(this._tmp);
      burning = true;
    }

    if (this.down('KeyR')) {
      this._tmp.copy(this._up).multiplyScalar(STRAFE_ACCEL * dt);
      ship.velocity.add(this._tmp);
      burning = true;
    }

    if (this.down('KeyF')) {
      this._tmp.copy(this._up).multiplyScalar(-STRAFE_ACCEL * dt);
      ship.velocity.add(this._tmp);
      burning = true;
    }

    if (burning) {
      if (!ship.burnFuel(FUEL_PER_SECOND * dt)) {
        // out of fuel, no more pushing
        ship.velocity.multiplyScalar(1 - 0.2 * dt);
        throttle = 0;
      }
    }

    ship.thrust = throttle;

    if (this.dampeners && !burning) {
      const k = Math.pow(DAMPEN_RATE, dt * 60);
      ship.velocity.multiplyScalar(k);
    }

    if (ship.velocity.length() > MAX_SPEED) {
      ship.velocity.setLength(MAX_SPEED);
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.dom.removeEventListener('mousemove', this._onMouseMove);
  }
}
