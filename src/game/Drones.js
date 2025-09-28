import * as THREE from 'three';
import { enemyType } from './Enemies.js';

// the enemy ship itself. it holds hp, its weapon cooldown and its mesh.
// where it wants to fly is decided by EnemyBehaviour, because that
// differs per type and this class should not care.

export const STATES = {
  IDLE: 'idle',
  CHASE: 'chase',
  ATTACK: 'attack',
  STRAFE: 'strafe',
  FLEE: 'flee',
  DEAD: 'dead'
};

export class Drone {

  constructor(geo, mat) {
    this.root = new THREE.Group();

    this.mesh = new THREE.Mesh(geo, mat);
    this.root.add(this.mesh);

    this.eye = new THREE.PointLight(0xff5544, 0.8, 5);
    this.root.add(this.eye);

    this.velocity = new THREE.Vector3();
    this.state = STATES.IDLE;

    this.type = enemyType('drone');

    this.hull = this.type.hull;
    this.maxHull = this.type.hull;
    this.radius = this.type.radius;

    this.cooldown = 0;
    this.alive = false;

    // some are noticeably worse shots, so a wave is not one enemy
    // copied six times
    this.skill = 0.55 + Math.random() * 0.45;

    // which way it circles, picked once so it doesnt dither
    this.orbitDir = Math.random() < 0.5 ? -1 : 1;

    this.separation = new THREE.Vector3();

    this._toTarget = new THREE.Vector3();
  }

  applyType(def) {
    this.type = def;

    this.hull = def.hull;
    this.maxHull = def.hull;
    this.radius = def.radius;

    this.mesh.scale.setScalar(def.scale || 1);

    this.cooldown = Math.random() * def.fireCooldown;

    this.eye.color.setHex(def.emissive ? 0xff6655 : 0xff5544);

    return this;
  }

  setMaterial(mat) {
    this.mesh.material = mat;
  }

  spawn(position) {
    this.root.position.copy(position);
    this.root.visible = true;
    this.velocity.set(0, 0, 0);
    this.hull = this.maxHull;
    this.state = STATES.IDLE;
    this.alive = true;
    this.separation.set(0, 0, 0);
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

    return false;
  }

  hullPercent() {
    return this.maxHull > 0 ? this.hull / this.maxHull : 0;
  }

  scoreValue() {
    return this.type.score || 150;
  }

  creditValue() {
    return this.type.credits || 15;
  }

  // counts down the gun and returns a shot if it fires this frame
  tickWeapon(dt, target, allowed) {
    if (!this.alive) {
      return null;
    }

    this.cooldown -= dt;

    this.state = allowed ? STATES.ATTACK : STATES.CHASE;
    this.eye.intensity = allowed ? 1.4 : 0.6;

    if (!allowed || this.cooldown > 0) {
      return null;
    }

    // worse pilots also fire slower
    this.cooldown = this.type.fireCooldown * (2 - this.skill);

    return this._makeShot(target);
  }

  _makeShot(target) {
    const dir = new THREE.Vector3()
      .copy(target.root.position)
      .sub(this.root.position)
      .normalize();

    // lead the shot, better pilots lead more accurately
    dir.addScaledVector(target.velocity, 0.018 * this.skill).normalize();

    // and spray a bit, a dead accurate enemy is miserable to fly against
    const spread = (1 - this.skill) * 0.09;

    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    return {
      position: this.root.position.clone(),
      velocity: dir.multiplyScalar(this.type.shotSpeed),
      damage: this.type.shotDamage,
      life: 2.5
    };
  }
}

export class DroneManager {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;
    this.max = o.max || 18;

    this.drones = [];

    this.geometry = new THREE.OctahedronGeometry(0.4, 0);

    // one material per type so they are visually distinct. sharing a
    // single material meant every enemy looked identical
    this.materials = {};

    for (let i = 0; i < this.max; i++) {
      const d = new Drone(this.geometry, this._materialFor('drone'));
      d.root.visible = false;
      this.scene.add(d.root);
      this.drones.push(d);
    }

    this._spawnPos = new THREE.Vector3();
  }

  _materialFor(typeId) {
    if (this.materials[typeId]) {
      return this.materials[typeId];
    }

    const def = enemyType(typeId);

    const mat = new THREE.MeshStandardMaterial({
      color: def.color,
      roughness: 0.5,
      metalness: 0.7,
      emissive: def.emissive
    });

    this.materials[typeId] = mat;

    return mat;
  }

  findFree() {
    for (let i = 0; i < this.drones.length; i++) {
      if (!this.drones[i].alive) {
        return this.drones[i];
      }
    }
    return null;
  }

  // used by the director and the debug console
  spawnTyped(def, position) {
    const d = this.findFree();

    if (!d) {
      return null;
    }

    d.spawn(position);
    d.applyType(def);
    d.setMaterial(this._materialFor(def.id));

    return d;
  }

  // ring of plain drones around a point, kept for the debug console
  spawnWave(count, aroundPosition, distance) {
    let spawned = 0;
    const dist = distance || 40;
    const def = enemyType('drone');

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const h = (Math.random() - 0.5) * 8;

      this._spawnPos.set(
        aroundPosition.x + Math.cos(a) * dist,
        aroundPosition.y + h,
        aroundPosition.z + Math.sin(a) * dist
      );

      if (this.spawnTyped(def, this._spawnPos)) {
        spawned++;
      }
    }

    return spawned;
  }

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

  // the one closest to where youre pointing, for the missile lock
  nearestInCone(origin, direction, maxAngle, range) {
    let best = null;
    let bestScore = -1;

    const tmp = new THREE.Vector3();

    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];

      if (!d.alive) {
        continue;
      }

      tmp.copy(d.root.position).sub(origin);

      const dist = tmp.length();

      if (dist > range) {
        continue;
      }

      tmp.divideScalar(dist);

      const dot = tmp.dot(direction);

      if (dot < Math.cos(maxAngle)) {
        continue;
      }

      // prefer things both near the crosshair and close
      const score = dot - dist / range * 0.3;

      if (score > bestScore) {
        bestScore = score;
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

  countOfType(typeId) {
    let n = 0;
    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      if (d.alive && d.type.id === typeId) {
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

    const keys = Object.keys(this.materials);

    for (let i = 0; i < keys.length; i++) {
      this.materials[keys[i]].dispose();
    }

    for (let i = 0; i < this.drones.length; i++) {
      this.scene.remove(this.drones[i].root);
    }
  }
}

export { STATES as DRONE_STATES };
