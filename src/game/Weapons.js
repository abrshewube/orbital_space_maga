import * as THREE from 'three';

// front cannon. projectiles are little glowing capsules that travel in a
// straight line and expire.

const SPEED = 60;
const LIFE = 2.2;
const COOLDOWN = 0.14;
const DAMAGE = 1;

export class Weapons {

  constructor(scene, ship) {
    this.scene = scene;
    this.ship = ship;

    this.shots = [];
    this.cooldown = 0;
    this.enabled = true;

    this.onHit = null;

    this._fwd = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();
    this._step = new THREE.Vector3();
    this._target = new THREE.Vector3();

    this.geometry = new THREE.CapsuleGeometry(0.035, 0.42, 4, 6);
  }

  update(dt, belt, time) {
    if (this.cooldown > 0) {
      this.cooldown -= dt;
    }

    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];

      s.life -= dt;

      if (s.life <= 0) {
        this._kill(i);
        continue;
      }

      this._step.copy(s.velocity).multiplyScalar(dt);
      s.mesh.position.add(this._step);

      // fade out near the end so they dont just blink off
      if (s.life < 0.4) {
        s.mesh.material.opacity = s.life / 0.4;
      }

      if (belt && this._checkBelt(s, belt, time)) {
        this._kill(i);
      }
    }
  }

  _checkBelt(shot, belt, time) {
    const found = belt.near(shot.mesh.position, 0.6, time);

    for (let i = 0; i < found.length; i++) {
      const idx = found[i];

      belt.worldPosition(idx, time, this._target);

      const r = belt.getRadius(idx) + 0.06;

      if (shot.mesh.position.distanceToSquared(this._target) < r * r) {
        const killed = belt.hit(idx, DAMAGE);

        if (this.onHit) {
          this.onHit(idx, killed, this._target);
        }

        return true;
      }
    }

    return false;
  }

  fire() {
    if (!this.enabled || this.cooldown > 0 || !this.ship.alive) {
      return false;
    }

    this.cooldown = COOLDOWN;

    this.ship.getForward(this._fwd);

    this._muzzle.copy(this.ship.root.position).addScaledVector(this._fwd, 0.7);

    const mat = new THREE.MeshBasicMaterial({
      color: 0x8ef0ff,
      transparent: true,
      opacity: 1
    });

    const mesh = new THREE.Mesh(this.geometry, mat);
    mesh.position.copy(this._muzzle);
    mesh.quaternion.copy(this.ship.root.quaternion);
    mesh.rotateX(Math.PI / 2);

    this.scene.add(mesh);

    // inherit the ship velocity, otherwise flying fast means you
    // overtake your own shots
    const vel = this._fwd.clone().multiplyScalar(SPEED).add(this.ship.velocity);

    this.shots.push({
      mesh: mesh,
      velocity: vel,
      life: LIFE
    });

    return true;
  }

  _kill(i) {
    const s = this.shots[i];

    this.scene.remove(s.mesh);
    s.mesh.material.dispose();

    this.shots.splice(i, 1);
  }

  clear() {
    while (this.shots.length > 0) {
      this._kill(this.shots.length - 1);
    }
  }

  count() {
    return this.shots.length;
  }
}
