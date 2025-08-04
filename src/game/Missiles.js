import * as THREE from 'three';
import { Pool } from '../util/pool.js';
import { bus, EV } from '../util/events.js';
import { faceDirection } from './steering.js';

// homing missiles. they turn at a fixed rate towards a target, so you
// can out-turn them, and they explode on proximity rather than needing
// a direct hit.

const POOL_SIZE = 24;
const TRAIL_POINTS = 14;
const PROXIMITY = 0.9;

export class MissileSystem {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;

    this.bodyGeo = new THREE.ConeGeometry(0.07, 0.34, 7);
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0xd8d8d8,
      roughness: 0.5,
      metalness: 0.6,
      emissive: 0x331100
    });

    this.flameMat = new THREE.MeshBasicMaterial({
      color: 0xff9a5e,
      transparent: true,
      opacity: 0.9
    });

    this.trailMat = new THREE.LineBasicMaterial({
      color: 0xffb08a,
      transparent: true,
      opacity: 0.45
    });

    const self = this;

    this.pool = new Pool(function () {
      return self._build();
    }, {
      prefill: o.size || POOL_SIZE,
      max: o.size || POOL_SIZE,
      whenEmpty: 'skip',
      reset: function (m) {
        m.group.visible = false;
        m.target = null;
        m.life = 0;
        m.armed = false;
      }
    });

    this.onDetonate = null;

    this._tmp = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  _build() {
    const group = new THREE.Group();
    group.visible = false;

    const body = new THREE.Mesh(this.bodyGeo, this.bodyMat);
    body.rotation.x = -Math.PI / 2;
    group.add(body);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.22, 6),
      this.flameMat
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.z = 0.24;
    group.add(flame);

    const light = new THREE.PointLight(0xff8a4a, 0.5, 3.5);
    group.add(light);

    // a short ribbon behind it. positions get rewritten each frame
    const trailGeo = new THREE.BufferGeometry();
    const trailPos = new Float32Array(TRAIL_POINTS * 3);
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));

    const trail = new THREE.Line(trailGeo, this.trailMat);
    trail.frustumCulled = false;

    this.scene.add(group);
    this.scene.add(trail);

    return {
      group: group,
      flame: flame,
      light: light,
      trail: trail,
      trailPos: trailPos,
      velocity: new THREE.Vector3(),
      target: null,
      damage: 0,
      droneDamage: 0,
      blastRadius: 0,
      turnRate: 2,
      speed: 20,
      life: 0,
      armed: false,
      history: []
    };
  }

  // target can be a drone, a boss, anything with .root or .position
  fire(origin, direction, shipVelocity, def, target) {
    const m = this.pool.borrow();

    if (!m) {
      return false;
    }

    m.group.position.copy(origin);
    m.group.visible = true;

    m.velocity.copy(direction).normalize().multiplyScalar(def.speed * 0.45);
    m.velocity.add(shipVelocity);

    m.speed = def.speed;
    m.turnRate = def.turnRate || 2;
    m.damage = def.damage;
    m.droneDamage = def.droneDamage;
    m.blastRadius = def.blastRadius || 2.5;
    m.life = def.life || 6;
    m.target = target || null;

    // does not blow up on the ship that fired it
    m.armed = false;

    m.history.length = 0;

    for (let i = 0; i < TRAIL_POINTS; i++) {
      m.history.push(origin.clone());
    }

    return true;
  }

  _targetPosition(target, out) {
    if (!target) {
      return null;
    }

    if (target.root) {
      out.copy(target.root.position);
      return out;
    }

    if (target.position) {
      out.copy(target.position);
      return out;
    }

    return null;
  }

  _stillValid(target) {
    if (!target) {
      return false;
    }

    if (target.alive === false) {
      return false;
    }

    return true;
  }

  update(dt, belt, time, drones, boss) {
    const self = this;

    this.pool.sweep(function (m) {
      m.life -= dt;

      if (m.life <= 0) {
        self._detonate(m, false, drones, boss);
        return true;
      }

      // arms shortly after launch
      if (!m.armed && m.life > 0) {
        m.armed = true;
      }

      // re-acquire if the target died mid flight
      if (!self._stillValid(m.target)) {
        m.target = self._findTarget(m.group.position, drones, boss);
      }

      const tp = self._targetPosition(m.target, self._tmp);

      if (tp) {
        self._dir.copy(tp).sub(m.group.position);

        const dist = self._dir.length();

        if (dist < PROXIMITY + (m.target.radius || 0.4)) {
          self._detonate(m, true, drones, boss);
          return true;
        }

        self._dir.normalize();

        // steer the velocity towards the target at the turn rate
        const want = self._dir.multiplyScalar(m.speed);
        const steer = want.sub(m.velocity);

        const maxTurn = m.speed * m.turnRate * dt;

        if (steer.length() > maxTurn) {
          steer.setLength(maxTurn);
        }

        m.velocity.add(steer);
      }

      if (m.velocity.length() > m.speed) {
        m.velocity.setLength(m.speed);
      }

      m.group.position.addScaledVector(m.velocity, dt);

      faceDirection(m.group.quaternion, m.velocity, self._up, 9, dt);

      // flicker the exhaust so it doesnt look static
      const f = 0.75 + Math.random() * 0.4;
      m.flame.scale.set(1, f, 1);
      m.light.intensity = 0.35 + Math.random() * 0.3;

      self._updateTrail(m);

      // rocks also stop a missile
      if (belt && self._hitBelt(m, belt, time, drones, boss)) {
        return true;
      }

      return false;
    });
  }

  _findTarget(from, drones, boss) {
    if (boss && boss.alive) {
      return boss;
    }

    if (!drones) {
      return null;
    }

    return drones.nearest(from, 70);
  }

  _hitBelt(m, belt, time, drones, boss) {
    const near = belt.near(m.group.position, 0.8, time);

    for (let i = 0; i < near.length; i++) {
      const idx = near[i];

      belt.worldPosition(idx, time, this._tmp);

      const r = belt.getRadius(idx) + 0.12;

      if (m.group.position.distanceToSquared(this._tmp) < r * r) {
        this._detonate(m, true, drones, boss, belt, time);
        return true;
      }
    }

    return false;
  }

  _detonate(m, hit, drones, boss, belt, time) {
    const at = m.group.position.clone();

    m.group.visible = false;

    // splash damage to everything in the blast
    if (drones) {
      for (let i = 0; i < drones.drones.length; i++) {
        const d = drones.drones[i];

        if (!d.alive) {
          continue;
        }

        const dist = d.root.position.distanceTo(at);

        if (dist < m.blastRadius) {
          // full damage at the centre, tapering out
          const falloff = 1 - dist / m.blastRadius;
          const killed = d.damage(m.droneDamage * falloff);

          if (killed) {
            d.kill();
            bus.emit(EV.ENEMY_KILLED, { drone: d, by: 'missile' });
          }
        }
      }
    }

    if (boss && boss.alive) {
      const dist = boss.position().distanceTo(at);

      if (dist < m.blastRadius + boss.radius) {
        boss.damage(m.droneDamage);
      }
    }

    if (belt && time !== undefined) {
      const near = belt.near(at, m.blastRadius, time);

      for (let i = 0; i < near.length; i++) {
        belt.hit(near[i], m.damage);
      }
    }

    if (this.onDetonate) {
      this.onDetonate(at, m.blastRadius, hit);
    }
  }

  _updateTrail(m) {
    m.history.pop();
    m.history.unshift(m.group.position.clone());

    for (let i = 0; i < m.history.length && i < TRAIL_POINTS; i++) {
      const p = m.history[i];

      m.trailPos[i * 3] = p.x;
      m.trailPos[i * 3 + 1] = p.y;
      m.trailPos[i * 3 + 2] = p.z;
    }

    m.trail.geometry.attributes.position.needsUpdate = true;
    m.trail.visible = true;
  }

  activeCount() {
    return this.pool.activeCount();
  }

  clear() {
    this.pool.each(function (m) {
      m.group.visible = false;
      m.trail.visible = false;
    });

    this.pool.releaseAll();
  }

  dispose() {
    this.clear();

    this.bodyGeo.dispose();
    this.bodyMat.dispose();
    this.flameMat.dispose();
    this.trailMat.dispose();
  }
}
