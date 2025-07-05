import * as THREE from 'three';

// follows the ship from behind. springs rather than sticking rigidly,
// otherwise the camera is welded on and you get no sense of speed.

const MODES = {
  CHASE: 'chase',
  COCKPIT: 'cockpit',
  ORBIT: 'orbit'
};

export class ChaseCamera {

  constructor(camera, ship) {
    this.camera = camera;
    this.ship = ship;

    this.mode = MODES.CHASE;

    this.chaseOffset = new THREE.Vector3(0, 1.1, 4.6);
    this.cockpitOffset = new THREE.Vector3(0, 0.22, -0.1);

    this.stiffness = 7.5;
    this.lookAhead = 6;

    this.shake = 0;
    this.shakeDecay = 3.2;

    this._desired = new THREE.Vector3();
    this._lookAt = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._tmp = new THREE.Vector3();

    this._orbitAngle = 0;
    this._orbitDist = 14;
  }

  cycleMode() {
    if (this.mode === MODES.CHASE) {
      this.mode = MODES.COCKPIT;
    } else if (this.mode === MODES.COCKPIT) {
      this.mode = MODES.ORBIT;
    } else {
      this.mode = MODES.CHASE;
    }
    return this.mode;
  }

  setMode(m) {
    this.mode = m;
  }

  addShake(amount) {
    this.shake = Math.min(1.5, this.shake + amount);
  }

  update(dt) {
    if (this.mode === MODES.COCKPIT) {
      this._updateCockpit();
    } else if (this.mode === MODES.ORBIT) {
      this._updateOrbit(dt);
    } else {
      this._updateChase(dt);
    }

    if (this.shake > 0) {
      this._applyShake(dt);
    }
  }

  _updateChase(dt) {
    const ship = this.ship;

    // where we would like to be, in ship space
    this._desired.copy(this.chaseOffset).applyQuaternion(ship.root.quaternion);
    this._desired.add(ship.root.position);

    // pull back further the faster you go
    const sp = ship.speed();
    this._fwd.set(0, 0, -1).applyQuaternion(ship.root.quaternion);
    this._tmp.copy(this._fwd).multiplyScalar(-sp * 0.035);
    this._desired.add(this._tmp);

    const k = 1 - Math.exp(-this.stiffness * dt);
    this.camera.position.lerp(this._desired, k);

    // look at a point out in front, not at the ship itself
    this._lookAt.copy(this._fwd).multiplyScalar(this.lookAhead);
    this._lookAt.add(ship.root.position);

    this.camera.lookAt(this._lookAt);

    // roll the camera with the ship or barrel rolls look like nothing
    this._tmp.set(0, 1, 0).applyQuaternion(ship.root.quaternion);
    this.camera.up.lerp(this._tmp, k);
  }

  _updateCockpit() {
    const ship = this.ship;

    this._desired.copy(this.cockpitOffset).applyQuaternion(ship.root.quaternion);
    this._desired.add(ship.root.position);

    this.camera.position.copy(this._desired);

    this._fwd.set(0, 0, -1).applyQuaternion(ship.root.quaternion);
    this._lookAt.copy(ship.root.position).add(this._fwd.multiplyScalar(10));

    this._tmp.set(0, 1, 0).applyQuaternion(ship.root.quaternion);
    this.camera.up.copy(this._tmp);

    this.camera.lookAt(this._lookAt);
  }

  // slow drift around the ship, for screenshots
  _updateOrbit(dt) {
    this._orbitAngle += dt * 0.25;

    const p = this.ship.root.position;

    this.camera.position.set(
      p.x + Math.cos(this._orbitAngle) * this._orbitDist,
      p.y + 4,
      p.z + Math.sin(this._orbitAngle) * this._orbitDist
    );

    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(p);
  }

  _applyShake(dt) {
    const s = this.shake * 0.12;

    this.camera.position.x += (Math.random() - 0.5) * s;
    this.camera.position.y += (Math.random() - 0.5) * s;
    this.camera.position.z += (Math.random() - 0.5) * s;

    this.shake -= this.shakeDecay * dt;
    if (this.shake < 0) {
      this.shake = 0;
    }
  }

  // drop the camera straight behind the ship with no easing
  snap() {
    this._desired.copy(this.chaseOffset).applyQuaternion(this.ship.root.quaternion);
    this._desired.add(this.ship.root.position);
    this.camera.position.copy(this._desired);
  }
}

export { MODES as CAMERA_MODES };
