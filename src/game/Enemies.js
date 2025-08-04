import * as THREE from 'three';
import { bus, EV } from '../util/events.js';
import { pickWeighted, randRange } from '../util/mathx.js';
import {
  pursue,
  flee,
  orbitAround,
  separate,
  blend,
  applySteering,
  faceDirection
} from './steering.js';

// enemy archetypes. the original drone was one set of constants; these
// are the same idea with different numbers and, more importantly,
// different behaviour in the attack state.

export const ENEMY_TYPES = [
  {
    id: 'drone',
    name: 'drone',
    hull: 24,
    speed: 17,
    accel: 9,
    turnRate: 1.1,
    radius: 0.42,
    scale: 1,
    color: 0x5a4a55,
    emissive: 0x220a0a,
    shotDamage: 7,
    fireCooldown: 1.15,
    shotSpeed: 34,
    detectRange: 34,
    attackRange: 16,
    preferredRange: 7,
    behaviour: 'circle',
    score: 150,
    credits: 18,
    threat: 1,
    weight: 44
  },
  {
    id: 'interceptor',
    name: 'interceptor',
    hull: 16,
    speed: 29,
    accel: 17,
    turnRate: 2.0,
    radius: 0.34,
    scale: 0.82,
    color: 0x6a3b4a,
    emissive: 0x3a0808,
    shotDamage: 5,
    fireCooldown: 0.65,
    shotSpeed: 42,
    detectRange: 48,
    attackRange: 20,
    preferredRange: 4,
    behaviour: 'strafe',
    score: 220,
    credits: 26,
    threat: 1.4,
    weight: 24
  },
  {
    id: 'bomber',
    name: 'bomber',
    hull: 64,
    speed: 11,
    accel: 5,
    turnRate: 0.6,
    radius: 0.62,
    scale: 1.5,
    color: 0x4a4440,
    emissive: 0x2a1400,
    shotDamage: 19,
    fireCooldown: 2.4,
    shotSpeed: 22,
    detectRange: 40,
    attackRange: 13,
    preferredRange: 10,
    behaviour: 'charge',
    score: 400,
    credits: 48,
    threat: 2.2,
    weight: 16
  },
  {
    id: 'sentry',
    name: 'sentry',
    hull: 40,
    speed: 3,
    accel: 2,
    turnRate: 1.4,
    radius: 0.5,
    scale: 1.1,
    color: 0x3f4a52,
    emissive: 0x002a2a,
    shotDamage: 11,
    fireCooldown: 1.0,
    shotSpeed: 50,
    detectRange: 44,
    attackRange: 30,
    preferredRange: 24,
    behaviour: 'hold',
    score: 260,
    credits: 30,
    threat: 1.6,
    weight: 12
  },
  {
    id: 'harrier',
    name: 'harrier',
    hull: 30,
    speed: 22,
    accel: 12,
    turnRate: 1.5,
    radius: 0.44,
    scale: 0.95,
    color: 0x5f4a2f,
    emissive: 0x3a2200,
    shotDamage: 8,
    fireCooldown: 0.9,
    shotSpeed: 38,
    detectRange: 52,
    attackRange: 22,
    preferredRange: 14,
    behaviour: 'harass',
    score: 300,
    credits: 34,
    threat: 1.8,
    weight: 10
  }
];

const BY_ID = {};

for (let i = 0; i < ENEMY_TYPES.length; i++) {
  BY_ID[ENEMY_TYPES[i].id] = ENEMY_TYPES[i];
}

export function enemyType(id) {
  return BY_ID[id] || ENEMY_TYPES[0];
}

// which types can show up at a given wave, so wave 1 is not a bomber
export function typesForWave(wave) {
  const out = [];

  for (let i = 0; i < ENEMY_TYPES.length; i++) {
    const t = ENEMY_TYPES[i];

    let unlockWave = 1;

    if (t.id === 'interceptor') unlockWave = 2;
    if (t.id === 'sentry') unlockWave = 3;
    if (t.id === 'bomber') unlockWave = 4;
    if (t.id === 'harrier') unlockWave = 6;

    if (wave >= unlockWave) {
      out.push({ value: t, weight: t.weight });
    }
  }

  return out;
}

export function rollType(wave) {
  return pickWeighted(typesForWave(wave));
}

// drives the per-type movement. the drone itself keeps the hp and the
// firing cooldown; this decides where it wants to be.
export class EnemyBehaviour {

  constructor() {
    this._desired = new THREE.Vector3();
    this._part = new THREE.Vector3();
    this._sep = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._neighbours = [];
  }

  // returns true if the enemy should be allowed to shoot this frame
  steer(enemy, ship, neighbours, dt) {
    const def = enemy.type || enemyType('drone');

    const toShip = this._part.copy(ship.root.position).sub(enemy.root.position);
    const dist = toShip.length();

    let canShoot = false;

    if (dist > def.detectRange) {
      // nothing in range, idle drift and bleed off speed
      enemy.velocity.multiplyScalar(1 - 0.5 * dt);
      this._faceVelocity(enemy, dt);
      return false;
    }

    // badly hurt, get out
    if (enemy.hullPercent() < 0.22) {
      flee(enemy.root.position, ship.root.position, def.speed, this._desired);
      this._apply(enemy, def, neighbours, dt);
      this._faceVelocity(enemy, dt);
      return false;
    }

    canShoot = dist < def.attackRange;

    if (def.behaviour === 'hold') {
      this._hold(enemy, def, dist);
    } else if (def.behaviour === 'charge') {
      this._charge(enemy, ship, def, dist);
    } else if (def.behaviour === 'strafe') {
      this._strafe(enemy, ship, def, dist);
    } else if (def.behaviour === 'harass') {
      canShoot = this._harass(enemy, ship, def, dist) && canShoot;
    } else {
      this._circle(enemy, ship, def, dist);
    }

    this._apply(enemy, def, neighbours, dt);

    // most of them point at you while shooting, bombers point where
    // they are going because they ram
    if (def.behaviour === 'charge') {
      this._faceVelocity(enemy, dt);
    } else {
      faceDirection(
        enemy.root.quaternion,
        toShip.normalize(),
        this._up,
        def.turnRate * 1.6,
        dt);
    }

    return canShoot;
  }

  // sits still and shoots from range. _part still holds the vector to
  // the ship from steer(), reuse it rather than rebuilding a bad one
  _hold(enemy, def, dist) {
    if (dist < def.preferredRange * 0.6 && dist > 0.001) {
      // too close for comfort, back off slowly
      this._desired.copy(this._part).normalize().multiplyScalar(-def.speed);
    } else {
      this._desired.set(0, 0, 0);
      enemy.velocity.multiplyScalar(0.92);
    }
  }

  // straight in, fast, no attempt to avoid anything
  _charge(enemy, ship, def, dist) {
    pursue(
      enemy.root.position,
      ship.root.position,
      ship.velocity,
      def.speed,
      this._desired);
  }

  // dives past you then loops back round
  _strafe(enemy, ship, def, dist) {
    if (dist < def.preferredRange) {
      // overshoot, keep the speed up through the pass
      this._desired
        .copy(enemy.velocity)
        .normalize()
        .multiplyScalar(def.speed);

      if (this._desired.lengthSq() < 1e-6) {
        pursue(
          enemy.root.position,
          ship.root.position,
          ship.velocity,
          def.speed,
          this._desired);
      }
    } else {
      pursue(
        enemy.root.position,
        ship.root.position,
        ship.velocity,
        def.speed,
        this._desired);
    }
  }

  // circles at the preferred range
  _circle(enemy, ship, def, dist) {
    orbitAround(
      enemy.root.position,
      ship.root.position,
      def.preferredRange,
      enemy.orbitDir,
      def.speed,
      this._up,
      this._desired);
  }

  // keeps its distance, only closes to shoot, runs when you turn on it.
  // returns false while it is repositioning so it doesnt fire mid turn
  _harass(enemy, ship, def, dist) {
    const tooClose = dist < def.preferredRange * 0.7;

    if (tooClose) {
      flee(enemy.root.position, ship.root.position, def.speed, this._desired);
      return false;
    }

    if (dist > def.preferredRange * 1.4) {
      pursue(
        enemy.root.position,
        ship.root.position,
        ship.velocity,
        def.speed,
        this._desired);
      return false;
    }

    orbitAround(
      enemy.root.position,
      ship.root.position,
      def.preferredRange,
      enemy.orbitDir,
      def.speed * 0.8,
      this._up,
      this._desired);

    return true;
  }

  _apply(enemy, def, neighbours, dt) {
    if (neighbours && neighbours.length > 0) {
      separate(enemy.root.position, neighbours, 4.5, this._sep);
      this._sep.multiplyScalar(def.speed);
    } else {
      this._sep.set(0, 0, 0);
    }

    const want = blend([
      { vector: this._desired, weight: 1 },
      { vector: this._sep, weight: 0.85 }
    ], def.speed);

    applySteering(enemy.velocity, want, def.accel * 3.5, dt);

    enemy.root.position.addScaledVector(enemy.velocity, dt);
  }

  _faceVelocity(enemy, dt) {
    if (enemy.velocity.lengthSq() < 1e-6) {
      return;
    }

    const def = enemy.type || enemyType('drone');

    faceDirection(
      enemy.root.quaternion,
      enemy.velocity,
      this._up,
      def.turnRate * 1.4,
      dt);
  }
}

// decides what to throw at the player and when. the old version just
// spawned N drones every 9 seconds forever.
export class EnemyDirector {

  constructor(drones, opts) {
    const o = opts || {};

    this.drones = drones;
    this.behaviour = new EnemyBehaviour();

    this.wave = 0;
    this.betweenWaves = o.betweenWaves || 11;
    this.timer = o.firstWaveDelay || 6;

    // budget rises per wave, and each type costs its threat value, so a
    // wave of bombers is fewer ships than a wave of drones
    this.baseBudget = o.baseBudget || 2.2;
    this.budgetGrowth = o.budgetGrowth || 0.85;
    this.maxBudget = o.maxBudget || 15;

    this.spawnDistance = o.spawnDistance || 44;

    this.bossEveryWaves = o.bossEveryWaves || 5;
    this.onBossWave = null;

    this.active = true;

    this._spawnPos = new THREE.Vector3();
    this._neighbours = [];
  }

  budgetForWave(n) {
    return Math.min(this.maxBudget, this.baseBudget + (n - 1) * this.budgetGrowth);
  }

  reset() {
    this.wave = 0;
    this.timer = 6;
  }

  update(dt, ship) {
    if (!this.active) {
      return 0;
    }

    this.timer -= dt;

    if (this.timer > 0) {
      return 0;
    }

    this.wave++;
    this.timer = this.betweenWaves;

    if (this.bossEveryWaves > 0 && this.wave % this.bossEveryWaves === 0) {
      if (this.onBossWave) {
        this.onBossWave(this.wave);
      }

      // a boss wave gets a smaller escort
      this._spend(this.budgetForWave(this.wave) * 0.4, ship);
      bus.emit(EV.WAVE_START, { wave: this.wave, boss: true });

      return this.wave;
    }

    this._spend(this.budgetForWave(this.wave), ship);

    bus.emit(EV.WAVE_START, { wave: this.wave, boss: false });

    return this.wave;
  }

  _spend(budget, ship) {
    let left = budget;
    let guard = 0;

    while (left > 0.5 && guard < 20) {
      guard++;

      const def = rollType(this.wave);

      if (def.threat > left + 0.4) {
        continue;
      }

      if (this.spawn(def, ship)) {
        left -= def.threat;
      } else {
        // pool is full, stop trying
        break;
      }
    }
  }

  spawn(def, ship) {
    const enemy = this.drones.findFree();

    if (!enemy) {
      return false;
    }

    const a = Math.random() * Math.PI * 2;
    const h = randRange(-9, 9);
    const dist = this.spawnDistance * randRange(0.8, 1.25);

    this._spawnPos.set(
      ship.root.position.x + Math.cos(a) * dist,
      ship.root.position.y + h,
      ship.root.position.z + Math.sin(a) * dist
    );

    enemy.spawn(this._spawnPos);
    enemy.applyType(def);

    bus.emit(EV.ENEMY_SPAWNED, { type: def.id, wave: this.wave });

    return true;
  }

  // called from the main loop in place of DroneManager.update so the
  // typed behaviour runs
  drive(dt, ship) {
    const shots = [];
    const list = this.drones.drones;

    for (let i = 0; i < list.length; i++) {
      const enemy = list[i];

      if (!enemy.alive) {
        continue;
      }

      this._neighbours.length = 0;

      for (let j = 0; j < list.length; j++) {
        if (j !== i && list[j].alive) {
          this._neighbours.push({ position: list[j].root.position });
        }
      }

      const canShoot = this.behaviour.steer(enemy, ship, this._neighbours, dt);

      const shot = enemy.tickWeapon(dt, ship, canShoot);

      if (shot) {
        shots.push(shot);
      }
    }

    return shots;
  }

  waveLabel() {
    if (this.bossEveryWaves > 0 && (this.wave + 1) % this.bossEveryWaves === 0) {
      return 'wave ' + (this.wave + 1) + ' - something big';
    }
    return 'wave ' + (this.wave + 1);
  }

  nextWaveIn() {
    return Math.max(0, this.timer);
  }
}
