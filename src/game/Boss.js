import * as THREE from 'three';
import { bus, EV } from '../util/events.js';
import { clamp01, randRange } from '../util/mathx.js';
import { orbitAround, pursue, faceDirection, applySteering } from './steering.js';

// the thing that turns up every fifth wave. it has turrets you can shoot
// off individually, and it changes behaviour as its hull drops.

const PHASES = [
  {
    id: 1,
    from: 1.0,
    speed: 7,
    fireCooldown: 1.4,
    burst: 2,
    spin: 0.25,
    behaviour: 'approach'
  },
  {
    id: 2,
    from: 0.66,
    speed: 11,
    fireCooldown: 0.95,
    burst: 3,
    spin: 0.5,
    behaviour: 'circle'
  },
  {
    id: 3,
    from: 0.33,
    speed: 15,
    fireCooldown: 0.6,
    burst: 5,
    spin: 1.1,
    behaviour: 'rush'
  }
];

const TURRET_COUNT = 6;
const TURRET_HP = 30;

export class Boss {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;

    this.maxHull = o.hull || 900;
    this.hull = this.maxHull;
    this.radius = 2.6;
    this.alive = false;

    this.phase = PHASES[0];
    this.phaseIndex = 0;

    this.velocity = new THREE.Vector3();
    this.cooldown = 0;
    this.orbitDir = 1;

    this.shotDamage = o.shotDamage || 14;
    this.shotSpeed = o.shotSpeed || 40;

    // reward scales with how big it is
    this.score = o.score || 4000;
    this.credits = o.credits || 450;

    this.turrets = [];

    this._up = new THREE.Vector3(0, 1, 0);
    this._desired = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();

    this._build();
  }

  _build() {
    this.root = new THREE.Group();
    this.root.visible = false;

    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x3a3340,
      roughness: 0.45,
      metalness: 0.8,
      emissive: 0x1a0410
    });

    // a squat body made of two stacked shapes, reads as deliberate
    // rather than just a big sphere
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.9, 1),
      hullMat
    );
    this.root.add(core);
    this.core = core;

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(2.3, 0.26, 10, 28),
      new THREE.MeshStandardMaterial({
        color: 0x55414d,
        roughness: 0.4,
        metalness: 0.85
      })
    );
    collar.rotation.x = Math.PI / 2;
    this.root.add(collar);
    this.collar = collar;

    // glowing weak point in the middle, pulses faster as it gets hurt
    this.heart = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xff4d4d })
    );
    this.root.add(this.heart);

    this.light = new THREE.PointLight(0xff3344, 1.6, 16);
    this.root.add(this.light);

    this._buildTurrets();

    this.scene.add(this.root);
  }

  _buildTurrets() {
    const geo = new THREE.CylinderGeometry(0.17, 0.22, 0.6, 8);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x6a5560,
      roughness: 0.5,
      metalness: 0.7,
      emissive: 0x220000
    });

    for (let i = 0; i < TURRET_COUNT; i++) {
      const a = (i / TURRET_COUNT) * Math.PI * 2;

      const mesh = new THREE.Mesh(geo, mat.clone());

      mesh.position.set(Math.cos(a) * 2.3, 0, Math.sin(a) * 2.3);
      mesh.rotation.z = Math.PI / 2;
      mesh.rotation.y = -a;

      mesh.userData.pickable = false;

      this.root.add(mesh);

      this.turrets.push({
        mesh: mesh,
        hp: TURRET_HP,
        maxHp: TURRET_HP,
        alive: true,
        angle: a,
        radius: 0.4,
        cooldown: Math.random()
      });
    }
  }

  spawn(position) {
    this.root.position.copy(position);
    this.root.visible = true;

    this.hull = this.maxHull;
    this.alive = true;
    this.velocity.set(0, 0, 0);

    this.phaseIndex = 0;
    this.phase = PHASES[0];
    this.orbitDir = Math.random() < 0.5 ? -1 : 1;

    for (let i = 0; i < this.turrets.length; i++) {
      const t = this.turrets[i];
      t.hp = t.maxHp;
      t.alive = true;
      t.mesh.visible = true;
      t.mesh.material.emissive.setHex(0x220000);
    }

    bus.emit(EV.BOSS_SPAWNED, { hull: this.maxHull });
  }

  position() {
    return this.root.position;
  }

  hullPercent() {
    return this.maxHull > 0 ? clamp01(this.hull / this.maxHull) : 0;
  }

  turretsAlive() {
    let n = 0;
    for (let i = 0; i < this.turrets.length; i++) {
      if (this.turrets[i].alive) {
        n++;
      }
    }
    return n;
  }

  // a hit near a live turret takes the turret instead of the hull, so
  // there is a reason to aim
  damageAt(point, amount) {
    if (!this.alive) {
      return false;
    }

    for (let i = 0; i < this.turrets.length; i++) {
      const t = this.turrets[i];

      if (!t.alive) {
        continue;
      }

      t.mesh.getWorldPosition(this._tmp);

      if (this._tmp.distanceTo(point) < 0.85) {
        t.hp -= amount;

        if (t.hp <= 0) {
          t.alive = false;
          t.mesh.visible = false;
        } else {
          t.mesh.material.emissive.setHex(0x661111);
        }

        return false;
      }
    }

    return this.damage(amount);
  }

  // straight hull damage. while turrets are up the hull is armoured, so
  // stripping them first is much faster
  damage(amount) {
    if (!this.alive) {
      return false;
    }

    const armour = 1 - this.turretsAlive() / this.turrets.length * 0.6;

    this.hull -= amount * armour;

    if (this.hull <= 0) {
      this.hull = 0;
      this.alive = false;
      this.root.visible = false;

      bus.emit(EV.BOSS_KILLED, { score: this.score, credits: this.credits });

      return true;
    }

    this._checkPhase();

    return false;
  }

  _checkPhase() {
    const pct = this.hullPercent();

    for (let i = PHASES.length - 1; i >= 0; i--) {
      if (pct <= PHASES[i].from && i > this.phaseIndex) {
        this.phaseIndex = i;
        this.phase = PHASES[i];

        bus.emit(EV.BOSS_PHASE, { phase: this.phase.id });

        return;
      }
    }
  }

  update(dt, ship) {
    if (!this.alive) {
      return null;
    }

    const phase = this.phase;

    if (phase.behaviour === 'rush') {
      pursue(
        this.root.position,
        ship.root.position,
        ship.velocity,
        phase.speed,
        this._desired);
    } else if (phase.behaviour === 'circle') {
      orbitAround(
        this.root.position,
        ship.root.position,
        16,
        this.orbitDir,
        phase.speed,
        this._up,
        this._desired);
    } else {
      // approach and hold at a distance
      this._desired.copy(ship.root.position).sub(this.root.position);

      const dist = this._desired.length();

      if (dist > 22) {
        this._desired.setLength(phase.speed);
      } else {
        this._desired.setLength(phase.speed * 0.2);
      }
    }

    applySteering(this.velocity, this._desired, phase.speed * 2.2, dt);
    this.root.position.addScaledVector(this.velocity, dt);

    // it spins, faster in later phases
    this.collar.rotation.z += phase.spin * dt;
    this.core.rotation.y += phase.spin * 0.4 * dt;

    faceDirection(
      this.root.quaternion,
      this._tmp.copy(ship.root.position).sub(this.root.position),
      this._up,
      0.8,
      dt);

    // the heart pulses, quicker when it is nearly dead
    const hurt = 1 - this.hullPercent();
    const pulseRate = 2 + hurt * 7;
    const s = 1 + Math.sin(performance.now() * 0.001 * pulseRate) * 0.12;

    this.heart.scale.setScalar(s);
    this.light.intensity = 1.2 + hurt * 1.6 + s * 0.3;

    return this._fire(dt, ship);
  }

  _fire(dt, ship) {
    this.cooldown -= dt;

    if (this.cooldown > 0) {
      return null;
    }

    const live = [];

    for (let i = 0; i < this.turrets.length; i++) {
      if (this.turrets[i].alive) {
        live.push(this.turrets[i]);
      }
    }

    // with every turret gone it can only fire from the core, slowly
    if (live.length === 0) {
      this.cooldown = this.phase.fireCooldown * 2.2;
      return [this._shotFrom(this.root.position, ship, 0.05)];
    }

    this.cooldown = this.phase.fireCooldown;

    const shots = [];
    const count = Math.min(this.phase.burst, live.length);

    for (let i = 0; i < count; i++) {
      const t = live[Math.floor(Math.random() * live.length)];

      t.mesh.getWorldPosition(this._muzzle);

      shots.push(this._shotFrom(this._muzzle, ship, 0.045));
    }

    return shots;
  }

  _shotFrom(origin, ship, spread) {
    const dir = new THREE.Vector3()
      .copy(ship.root.position)
      .sub(origin)
      .normalize();

    dir.addScaledVector(ship.velocity, 0.016).normalize();

    dir.x += randRange(-spread, spread);
    dir.y += randRange(-spread, spread);
    dir.z += randRange(-spread, spread);
    dir.normalize();

    return {
      position: origin.clone(),
      velocity: dir.multiplyScalar(this.shotSpeed),
      damage: this.shotDamage,
      life: 3.2
    };
  }

  kill() {
    this.alive = false;
    this.root.visible = false;
  }

  dispose() {
    this.kill();
    this.scene.remove(this.root);
  }
}

export { PHASES as BOSS_PHASES };
