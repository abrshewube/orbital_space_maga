import * as THREE from 'three';
import { GamepadInput } from '../interaction/Gamepad.js';
import { clamp } from '../util/mathx.js';

// newtonian-ish flight. you accelerate, you do not stop when you let go.
// there is a dampener you can switch off with X if you want to drift.
//
// the numbers are not constants any more because upgrades change them,
// and the autopilot needs to be able to drive the engine itself.

const DEFAULT_TUNING = {
  thrust: 14,
  reverse: 7,
  strafe: 8,
  maxSpeed: 42,
  pitchRate: 1.5,
  yawRate: 1.3,
  rollRate: 2.2,
  fuelBurn: 1.6,
  dampenRate: 0.9
};

const DEFAULT_BINDINGS = {
  pitchUp: 'KeyW',
  pitchDown: 'KeyS',
  yawLeft: 'KeyA',
  yawRight: 'KeyD',
  rollLeft: 'KeyQ',
  rollRight: 'KeyE',
  thrust: 'ShiftLeft',
  reverse: 'KeyZ',
  strafeUp: 'KeyR',
  strafeDown: 'KeyF'
};

export class FlightControls {

  constructor(ship, dom, opts) {
    const o = opts || {};

    this.ship = ship;
    this.dom = dom;

    this.keys = {};
    this.enabled = true;
    this.dampeners = true;

    this.mouseSteer = false;
    this.sensitivity = 1;
    this.invertPitch = false;

    this.mouse = new THREE.Vector2();

    this.tuning = Object.assign({}, DEFAULT_TUNING, o.tuning || {});
    this.bindings = Object.assign({}, DEFAULT_BINDINGS, o.bindings || {});

    // scaled down when the engine subsystem is damaged
    this.efficiency = 1;

    this.pad = new GamepadInput();

    this._tmp = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._q = new THREE.Quaternion();

    this._axisX = new THREE.Vector3(1, 0, 0);
    this._axisY = new THREE.Vector3(0, 1, 0);
    this._axisZ = new THREE.Vector3(0, 0, 1);

    // set each frame so the hud and the audio know the throttle
    this.throttle = 0;
    this.burning = false;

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

    this._onBlur = function () {
      // losing focus mid burn used to leave the key stuck down
      self.keys = {};
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    this.dom.addEventListener('mousemove', this._onMouseMove);
  }

  setTuning(values) {
    const keys = Object.keys(values);

    for (let i = 0; i < keys.length; i++) {
      this.tuning[keys[i]] = values[keys[i]];
    }

    return this.tuning;
  }

  setBindings(map) {
    const keys = Object.keys(map);

    for (let i = 0; i < keys.length; i++) {
      if (map[keys[i]]) {
        this.bindings[keys[i]] = map[keys[i]];
      }
    }
  }

  setInvertPitch(on) {
    this.invertPitch = on === true;
  }

  setSensitivity(n) {
    this.sensitivity = n;
  }

  setMouseSteer(on) {
    this.mouseSteer = on === true;
  }

  setEfficiency(n) {
    this.efficiency = clamp(n, 0, 1);
  }

  getThrust() {
    return this.tuning.thrust * Math.max(0.15, this.efficiency);
  }

  getMaxSpeed() {
    return this.tuning.maxSpeed;
  }

  down(code) {
    return this.keys[code] === true;
  }

  // by action name, so remapped keys work everywhere
  held(action) {
    const code = this.bindings[action];
    return code ? this.keys[code] === true : false;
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
      this.throttle = 0;
      this.burning = false;
      return;
    }

    this.pad.poll();

    this._rotate(dt);
    this._translate(dt);

    this._tmp.copy(this.ship.velocity).multiplyScalar(dt);
    this.ship.root.position.add(this._tmp);
  }

  // the autopilot calls this instead of reading the keyboard
  applyThrust(dt, amount) {
    const ship = this.ship;
    const a = clamp(amount === undefined ? 1 : amount, 0, 1);

    this._fwd.set(0, 0, -1).applyQuaternion(ship.root.quaternion);

    this._tmp.copy(this._fwd).multiplyScalar(this.getThrust() * a * dt);
    ship.velocity.add(this._tmp);

    if (!ship.burnFuel(this.tuning.fuelBurn * a * dt)) {
      ship.velocity.multiplyScalar(1 - 0.2 * dt);
    }

    if (ship.velocity.length() > this.tuning.maxSpeed) {
      ship.velocity.setLength(this.tuning.maxSpeed);
    }

    ship.thrust = a;
    this.throttle = a;
    this.burning = true;
  }

  _rotate(dt) {
    const ship = this.ship;
    const t = this.tuning;

    let pitch = 0;
    let yaw = 0;
    let roll = 0;

    if (this.held('pitchUp')) pitch -= 1;
    if (this.held('pitchDown')) pitch += 1;
    if (this.held('yawLeft')) yaw += 1;
    if (this.held('yawRight')) yaw -= 1;
    if (this.held('rollLeft')) roll += 1;
    if (this.held('rollRight')) roll -= 1;

    if (this.pad.connected) {
      pitch += this.pad.axes.pitch;
      yaw += this.pad.axes.yaw;
      roll += this.pad.axes.roll;
    }

    // mouse adds on top, with a dead zone in the middle
    if (this.mouseSteer) {
      const mx = Math.abs(this.mouse.x) > 0.08 ? this.mouse.x : 0;
      const my = Math.abs(this.mouse.y) > 0.08 ? this.mouse.y : 0;

      yaw -= mx * 1.2 * this.sensitivity;
      pitch -= my * 1.2 * this.sensitivity;
    }

    if (this.invertPitch) {
      pitch = -pitch;
    }

    // a damaged engine also makes it sluggish to turn
    const eff = Math.max(0.3, this.efficiency);

    if (pitch !== 0) {
      this._q.setFromAxisAngle(this._axisX, pitch * t.pitchRate * eff * dt);
      ship.root.quaternion.multiply(this._q);
    }

    if (yaw !== 0) {
      this._q.setFromAxisAngle(this._axisY, yaw * t.yawRate * eff * dt);
      ship.root.quaternion.multiply(this._q);
    }

    if (roll !== 0) {
      this._q.setFromAxisAngle(this._axisZ, roll * t.rollRate * eff * dt);
      ship.root.quaternion.multiply(this._q);
    }

    ship.root.quaternion.normalize();
  }

  _translate(dt) {
    const ship = this.ship;
    const t = this.tuning;

    this._fwd.set(0, 0, -1).applyQuaternion(ship.root.quaternion);
    this._right.set(1, 0, 0).applyQuaternion(ship.root.quaternion);
    this._up.set(0, 1, 0).applyQuaternion(ship.root.quaternion);

    let burning = false;
    let throttle = 0;

    // keyboard is on/off, the trigger is analogue
    const padThrust = this.pad.connected ? this.pad.thrust : 0;
    const fwdInput = this.held('thrust') || this.down('Space') ? 1 : padThrust;

    const padReverse = this.pad.connected ? this.pad.reverse : 0;
    const revInput = this.held('reverse') || this.down('ControlLeft') ? 1 : padReverse;

    const power = this.getThrust();

    if (fwdInput > 0.02) {
      throttle = fwdInput;
      this._tmp.copy(this._fwd).multiplyScalar(power * fwdInput * dt);
      ship.velocity.add(this._tmp);
      burning = true;
    }

    if (revInput > 0.02) {
      throttle = -0.5 * revInput;
      this._tmp.copy(this._fwd).multiplyScalar(-t.reverse * revInput * dt);
      ship.velocity.add(this._tmp);
      burning = true;
    }

    if (this.held('strafeUp')) {
      this._tmp.copy(this._up).multiplyScalar(t.strafe * dt);
      ship.velocity.add(this._tmp);
      burning = true;
    }

    if (this.held('strafeDown')) {
      this._tmp.copy(this._up).multiplyScalar(-t.strafe * dt);
      ship.velocity.add(this._tmp);
      burning = true;
    }

    if (burning) {
      if (!ship.burnFuel(t.fuelBurn * dt)) {
        // out of fuel, no more pushing
        ship.velocity.multiplyScalar(1 - 0.2 * dt);
        throttle = 0;
      }
    }

    ship.thrust = throttle;
    this.throttle = throttle;
    this.burning = burning;

    if (this.dampeners && !burning) {
      const k = Math.pow(t.dampenRate, dt * 60);
      ship.velocity.multiplyScalar(k);
    }

    if (ship.velocity.length() > t.maxSpeed) {
      ship.velocity.setLength(t.maxSpeed);
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.dom.removeEventListener('mousemove', this._onMouseMove);
  }
}
