import * as THREE from 'three';

// enemies. simple state machine each: idle -> chase -> attack -> flee.
// they steer towards you with a turn rate so they can be outflown.

const STATES = {
  IDLE: 'idle',
  CHASE: 'chase',
  ATTACK: 'attack',
  FLEE: 'flee',
  DEAD: 'dead'
};

const DETECT_RANGE = 34;
const ATTACK_RANGE = 16;
const FLEE_HULL = 0.25;
const TURN_RATE = 1.1;
const MAX_SPEED = 17;
const ACCEL = 9;
const FIRE_COOLDOWN = 1.15;
const SHOT_SPEED = 34;
const SHOT_DAMAGE = 7;

export class Drone {

  constructor(geo, mat) {
    this.root = new THREE.Group();

    this.mesh = new THREE.Mesh(geo, mat);
    this.root.add(this.mesh);

    this.eye = new THREE.PointLight(0xff5544, 0.8, 5);
    this.root.add(this.eye);

    this.velocity = new THREE.Vector3();
    this.state = STATES.IDLE;
    this.hull = 24;
    this.maxHull = 24;
    this.radius = 0.42;
    this.cooldown = Math.random() * FIRE_COOLDOWN;
    this.alive = false;

    this._desired = new THREE.Vector3();
    this._toTarget = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._m = new THREE.Matrix4();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  spawn(position) {
    this.root.position.copy(position);
    this.root.visible = true;
    this.velocity.set(0, 0, 0);
    this.hull = this.maxHull;
    this.state = STATES.IDLE;
    this.alive = true;
    this.cooldown = Math.random() * FIRE_COOLDOWN;
  }

  kill() {
    this.alive = false;
    this.state = STATES.DEAD;
    this.root.visible = false;
  }

  damage(n) {
    this.hull -= n;

    if (this.hull <= 0) {
      this.hull = 0;
      return true;
    }

    // getting shot makes them turn and fight
    if (this.state === STATES.IDLE) {
      this.state = STATES.CHASE;
    }

    return false;
  }

  hullPercent() {
    return this.hull / this.maxHull;
  }

  update(dt, target) {
    if (!this.alive) {
      return null;
    }

    this._toTarget.copy(target.root.position).sub(this.root.position);
    const dist = this._toTarget.length();

    this._think(dist);

    let shot = null;

    if (this.state === STATES.FLEE) {
      this._desired.copy(this._toTarget).negate().normalize();
    } else if (this.state === STATES.IDLE) {
      // drift, slowly bleed speed off
      this._desired.set(0, 0, 0);
      this.velocity.multiplyScalar(1 - 0.6 * dt);
    } else {
      this._desired.copy(this._toTarget).normalize();

      // dont fly straight into the player, hold at attack range
      if (dist < ATTACK_RANGE * 0.55) {
        this._desired.negate();
      }
    }

    if (this._desired.lengthSq() > 0) {
      this.velocity.addScaledVector(this._desired, ACCEL * dt);

      if (this.velocity.length() > MAX_SPEED) {
        this.velocity.setLength(MAX_SPEED);
      }
    }

    this.root.position.addScaledVector(this.velocity, dt);

    this._face(dt, target);

    if (this.state === STATES.ATTACK) {
      this.cooldown -= dt;

      if (this.cooldown <= 0 && dist < ATTACK_RANGE) {
        this.cooldown = FIRE_COOLDOWN;
        shot = this._makeShot(target);
      }
    }

    this.eye.intensity = this.state === STATES.ATTACK ? 1.4 : 0.6;

    return shot;
  }

  _think(dist) {
    if (this.hullPercent() < FLEE_HULL) {
      this.state = STATES.FLEE;
      return;
    }

    if (dist < ATTACK_RANGE) {
      this.state = STATES.ATTACK;
    } else if (dist < DETECT_RANGE) {
      this.state = STATES.CHASE;
    } else if (this.state !== STATES.IDLE) {
      // lost you
      this.state = STATES.IDLE;
    }
  }

  // turn towards where were heading, limited by turn rate
  _face(dt, target) {
    if (this.state === STATES.IDLE) {
      return;
    }

    this._fwd.copy(target.root.position).sub(this.root.position).normalize();

    if (this.state === STATES.FLEE) {
      this._fwd.negate();
    }

    this._m.lookAt(
      new THREE.Vector3(0, 0, 0),
      this._fwd,
      this._up
    );

    this._q.setFromRotationMatrix(this._m);

    this.root.quaternion.slerp(this._q, Math.min(1, TURN_RATE * dt));
  }

  _makeShot(target) {
    const dir = new THREE.Vector3()
      .copy(target.root.position)
      .sub(this.root.position)
      .normalize();

    // lead the shot a bit, otherwise they never hit a moving player
    dir.addScaledVector(target.velocity, 0.018).normalize();

    return {
      position: this.root.position.clone(),
      velocity: dir.multiplyScalar(SHOT_SPEED),
      damage: SHOT_DAMAGE,
      life: 2.5
    };
  }
}

export class DroneManager {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;
    this.max = o.max || 12;

    this.drones = [];
    this.onDroneKilled = null;

    this.geometry = new THREE.OctahedronGeometry(0.4, 0);
    this.material = new THREE.MeshStandardMaterial({
      color: 0x5a4a55,
      roughness: 0.5,
      metalness: 0.7,
      emissive: 0x220a0a
    });

    for (let i = 0; i < this.max; i++) {
      const d = new Drone(this.geometry, this.material);
      d.root.visible = false;
      this.scene.add(d.root);
      this.drones.push(d);
    }

    this._spawnPos = new THREE.Vector3();
  }

  // ring of drones somewhere near the player but not on top of them
  spawnWave(count, aroundPosition, distance) {
    let spawned = 0;
    const dist = distance || 40;

    for (let i = 0; i < this.drones.length && spawned < count; i++) {
      const d = this.drones[i];

      if (d.alive) {
        continue;
      }

      const a = Math.random() * Math.PI * 2;
      const h = (Math.random() - 0.5) * 8;

      this._spawnPos.set(
        aroundPosition.x + Math.cos(a) * dist,
        aroundPosition.y + h,
        aroundPosition.z + Math.sin(a) * dist
      );

      d.spawn(this._spawnPos);
      spawned++;
    }

    return spawned;
  }

  update(dt, ship) {
    const shots = [];

    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];

      if (!d.alive) {
        continue;
      }

      const shot = d.update(dt, ship);

      if (shot) {
        shots.push(shot);
      }
    }

    return shots;
  }

  // closest live drone within range, for the lock on marker
  nearest(point, range) {
    let best = null;
    let bestDist = range === undefined ? Infinity : range;

    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];

      if (!d.alive) {
        continue;
      }

      const dist = d.root.position.distanceTo(point);

      if (dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }

    return best;
  }

  aliveCount() {
    let n = 0;
    for (let i = 0; i < this.drones.length; i++) {
      if (this.drones[i].alive) {
        n++;
      }
    }
    return n;
  }

  killAll() {
    for (let i = 0; i < this.drones.length; i++) {
      this.drones[i].kill();
    }
  }

  dispose() {
    this.killAll();
    this.geometry.dispose();
    this.material.dispose();

    for (let i = 0; i < this.drones.length; i++) {
      this.scene.remove(this.drones[i].root);
    }
  }
}

export { STATES as DRONE_STATES };
