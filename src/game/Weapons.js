import * as THREE from 'three';
import { bus, EV } from '../util/events.js';
import { Pool } from '../util/pool.js';

// the guns. projectiles come out of a pool - making a new mesh and
// material per shot was dropping a frame every second or so once i held
// the button down.
//
// the weapon stats come from the loadout now rather than being
// constants, so the same code fires the pulse laser and the cannon.

const POOL_SIZE = 96;

export class Weapons {

  constructor(scene, ship, opts) {
    const o = opts || {};

    this.scene = scene;
    this.ship = ship;

    this.loadout = o.loadout || null;
    this.heat = o.heat || null;
    this.energy = o.energy || null;
    this.missiles = o.missiles || null;

    this.cooldown = 0;
    this.enabled = true;

    // the weapon capacitor upgrade
    this.damageMultiplier = 1;

    this.onHit = null;
    this.onDroneHit = null;
    this.onBossHit = null;
    this.onFire = null;
    this.onOverheat = null;

    this._fwd = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();
    this._step = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._spread = new THREE.Vector3();

    this.geometry = new THREE.CapsuleGeometry(0.035, 0.42, 4, 6);

    // one material per weapon colour, shared across its shots
    this.materials = {};

    const self = this;

    this.pool = new Pool(function () {
      const mesh = new THREE.Mesh(self.geometry, self._materialFor(0x8ef0ff));
      mesh.visible = false;
      mesh.frustumCulled = false;
      self.scene.add(mesh);

      return {
        mesh: mesh,
        velocity: new THREE.Vector3(),
        life: 0,
        damage: 1,
        droneDamage: 8,
        knockback: 0
      };
    }, {
      prefill: 24,
      max: o.poolSize || POOL_SIZE,
      whenEmpty: 'steal',
      reset: function (s) {
        s.mesh.visible = false;
      }
    });
  }

  _materialFor(color) {
    if (!this.materials[color]) {
      this.materials[color] = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.95
      });
    }

    return this.materials[color];
  }

  currentWeapon() {
    return this.loadout ? this.loadout.current() : null;
  }

  // true if the trigger would do anything right now
  canFire() {
    if (!this.enabled || !this.ship.alive) {
      return false;
    }

    if (this.heat && !this.heat.ready()) {
      return false;
    }

    return this.cooldown <= 0;
  }

  update(dt, belt, time, drones, boss) {
    if (this.cooldown > 0) {
      this.cooldown -= dt;
    }

    const self = this;

    this.pool.sweep(function (s) {
      s.life -= dt;

      if (s.life <= 0) {
        return true;
      }

      self._step.copy(s.velocity).multiplyScalar(dt);
      s.mesh.position.add(self._step);

      // the boss first, it is the biggest thing on screen
      if (boss && boss.alive && self._checkBoss(s, boss)) {
        return true;
      }

      // then enemies, theyre what youre actually aiming at
      if (drones && self._checkDrones(s, drones)) {
        return true;
      }

      if (belt && self._checkBelt(s, belt, time)) {
        return true;
      }

      return false;
    });
  }

  _checkBoss(shot, boss) {
    const r = boss.radius + 0.1;

    if (shot.mesh.position.distanceToSquared(boss.position()) < r * r) {
      const killed = boss.damageAt(shot.mesh.position, shot.droneDamage);

      if (this.onBossHit) {
        this.onBossHit(boss, killed, shot.mesh.position.clone());
      }

      return true;
    }

    return false;
  }

  _checkDrones(shot, drones) {
    for (let i = 0; i < drones.drones.length; i++) {
      const d = drones.drones[i];

      if (!d.alive) {
        continue;
      }

      const r = d.radius + 0.08;

      if (shot.mesh.position.distanceToSquared(d.root.position) < r * r) {
        const killed = d.damage(shot.droneDamage);

        // heavy rounds shove them about
        if (shot.knockback > 0) {
          d.velocity.addScaledVector(shot.velocity, shot.knockback * 0.004);
        }

        if (this.onDroneHit) {
          this.onDroneHit(d, killed, shot.mesh.position.clone());
        }

        if (killed) {
          d.kill();
          bus.emit(EV.ENEMY_KILLED, { drone: d, by: 'gun' });
        }

        return true;
      }
    }

    return false;
  }

  _checkBelt(shot, belt, time) {
    const found = belt.near(shot.mesh.position, 0.6, time);

    for (let i = 0; i < found.length; i++) {
      const idx = found[i];

      belt.worldPosition(idx, time, this._target);

      const r = belt.getRadius(idx) + 0.06;

      if (shot.mesh.position.distanceToSquared(this._target) < r * r) {
        const killed = belt.hit(idx, shot.damage);

        if (this.onHit) {
          this.onHit(idx, killed, this._target.clone());
        }

        if (killed) {
          bus.emit(EV.ROCK_DESTROYED, { index: idx });
        }

        return true;
      }
    }

    return false;
  }

  // held is whether the trigger is down, used by the beam weapon which
  // is handled elsewhere. returns true if something actually fired.
  fire(drones, boss) {
    if (!this.canFire()) {
      return false;
    }

    const def = this.currentWeapon();

    if (!def) {
      return false;
    }

    // the beam is not fired from here, Mining.js owns it
    if (def.kind === 'beam') {
      return false;
    }

    if (def.kind === 'missile') {
      return this._fireMissile(def, drones, boss);
    }

    if (this.loadout && !this.loadout.useAmmo(def.id, def.ammoPerShot || 0)) {
      return false;
    }

    this.cooldown = def.cooldown;

    this.ship.getForward(this._fwd);
    this._muzzle.copy(this.ship.root.position).addScaledVector(this._fwd, 0.7);

    const shots = def.shotsPerFire || 1;

    for (let i = 0; i < shots; i++) {
      this._spawnShot(def);
    }

    if (this.heat && def.heatPerShot) {
      if (this.heat.add(def.heatPerShot) && this.onOverheat) {
        this.onOverheat();
      }
    }

    if (this.onFire) {
      this.onFire(def);
    }

    return true;
  }

  _spawnShot(def) {
    const shot = this.pool.borrow();

    if (!shot) {
      return false;
    }

    shot.mesh.material = this._materialFor(def.color);
    shot.mesh.position.copy(this._muzzle);
    shot.mesh.quaternion.copy(this.ship.root.quaternion);
    shot.mesh.rotateX(Math.PI / 2);
    shot.mesh.scale.setScalar(def.size ? def.size / 0.035 : 1);
    shot.mesh.visible = true;

    this._spread.copy(this._fwd);

    if (def.spread) {
      this._spread.x += (Math.random() - 0.5) * def.spread * 2;
      this._spread.y += (Math.random() - 0.5) * def.spread * 2;
      this._spread.z += (Math.random() - 0.5) * def.spread * 2;
      this._spread.normalize();
    }

    // inherit ship velocity or you overtake your own shots
    shot.velocity
      .copy(this._spread)
      .multiplyScalar(def.speed)
      .add(this.ship.velocity);

    shot.life = def.life;
    shot.damage = def.damage * this.damageMultiplier;
    shot.droneDamage = def.droneDamage * this.damageMultiplier;
    shot.knockback = def.knockback || 0;

    return true;
  }

  _fireMissile(def, drones, boss) {
    if (!this.missiles) {
      return false;
    }

    if (this.loadout && !this.loadout.useAmmo('missile', def.ammoPerShot || 1)) {
      return false;
    }

    this.ship.getForward(this._fwd);
    this._muzzle.copy(this.ship.root.position).addScaledVector(this._fwd, 0.6);

    // lock whatever is nearest the crosshair
    let target = null;

    if (boss && boss.alive) {
      target = boss;
    } else if (drones) {
      target = drones.nearestInCone(this._muzzle, this._fwd, 0.6, 70);

      if (!target) {
        target = drones.nearest(this._muzzle, 60);
      }
    }

    const scaled = Object.assign({}, def);
    scaled.damage = def.damage * this.damageMultiplier;
    scaled.droneDamage = def.droneDamage * this.damageMultiplier;

    const ok = this.missiles.fire(
      this._muzzle,
      this._fwd,
      this.ship.velocity,
      scaled,
      target);

    if (!ok) {
      return false;
    }

    this.cooldown = def.cooldown;

    if (this.heat && def.heatPerShot) {
      this.heat.add(def.heatPerShot);
    }

    if (this.onFire) {
      this.onFire(def);
    }

    return true;
  }

  count() {
    return this.pool.activeCount();
  }

  clear() {
    this.pool.each(function (s) {
      s.mesh.visible = false;
    });

    this.pool.releaseAll();
  }

  dispose() {
    this.clear();
    this.geometry.dispose();

    const keys = Object.keys(this.materials);

    for (let i = 0; i < keys.length; i++) {
      this.materials[keys[i]].dispose();
    }
  }
}
