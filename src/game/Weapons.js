import * as THREE from 'three';

// front cannon. projectiles come out of a fixed pool - making a new mesh
// and material per shot was dropping a frame every second or so once i
// held the button down.

const SPEED = 60;
const LIFE = 2.2;
const COOLDOWN = 0.14;
const DAMAGE = 1;
const DRONE_DAMAGE = 8;
const POOL_SIZE = 64;

export class Weapons {

  constructor(scene, ship) {
    this.scene = scene;
    this.ship = ship;

    this.cooldown = 0;
    this.enabled = true;

    this.onHit = null;
    this.onDroneHit = null;

    this._fwd = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();
    this._step = new THREE.Vector3();
    this._target = new THREE.Vector3();

    this.geometry = new THREE.CapsuleGeometry(0.035, 0.42, 4, 6);

    // one material for every shot. they all look the same so the only
    // thing i lose is per shot opacity fade
    this.material = new THREE.MeshBasicMaterial({
      color: 0x8ef0ff,
      transparent: true,
      opacity: 0.95
    });

    this.pool = [];
    this.active = [];

    for (let i = 0; i < POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);

      this.pool.push({
        mesh: mesh,
        velocity: new THREE.Vector3(),
        life: 0,
        live: false
      });
    }
  }

  update(dt, belt, time, drones) {
    if (this.cooldown > 0) {
      this.cooldown -= dt;
    }

    for (let i = this.active.length - 1; i >= 0; i--) {
      const s = this.active[i];

      s.life -= dt;

      if (s.life <= 0) {
        this._release(i);
        continue;
      }

      this._step.copy(s.velocity).multiplyScalar(dt);
      s.mesh.position.add(this._step);

      // drones first, theyre the thing youre actually aiming at
      if (drones && this._checkDrones(s, drones)) {
        this._release(i);
        continue;
      }

      if (belt && this._checkBelt(s, belt, time)) {
        this._release(i);
      }
    }
  }

  _checkDrones(shot, drones) {
    for (let i = 0; i < drones.drones.length; i++) {
      const d = drones.drones[i];

      if (!d.alive) {
        continue;
      }

      const r = d.radius + 0.08;

      if (shot.mesh.position.distanceToSquared(d.root.position) < r * r) {
        const killed = d.damage(DRONE_DAMAGE);

        if (this.onDroneHit) {
          this.onDroneHit(d, killed);
        }

        if (killed) {
          d.kill();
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

    const shot = this.pool.pop();

    // pool dry, youre firing faster than things expire. just skip
    if (!shot) {
      return false;
    }

    this.cooldown = COOLDOWN;

    this.ship.getForward(this._fwd);
    this._muzzle.copy(this.ship.root.position).addScaledVector(this._fwd, 0.7);

    shot.mesh.position.copy(this._muzzle);
    shot.mesh.quaternion.copy(this.ship.root.quaternion);
    shot.mesh.rotateX(Math.PI / 2);
    shot.mesh.visible = true;

    // inherit ship velocity or you overtake your own shots
    shot.velocity.copy(this._fwd).multiplyScalar(SPEED).add(this.ship.velocity);
    shot.life = LIFE;
    shot.live = true;

    this.active.push(shot);

    return true;
  }

  _release(i) {
    const s = this.active[i];

    s.mesh.visible = false;
    s.live = false;

    this.active.splice(i, 1);
    this.pool.push(s);
  }

  clear() {
    while (this.active.length > 0) {
      this._release(this.active.length - 1);
    }
  }

  count() {
    return this.active.length;
  }

  dispose() {
    this.clear();
    this.geometry.dispose();
    this.material.dispose();

    for (let i = 0; i < this.pool.length; i++) {
      this.scene.remove(this.pool[i].mesh);
    }
  }
}
