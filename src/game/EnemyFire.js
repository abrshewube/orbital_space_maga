import * as THREE from 'three';

// drone bullets. pooled, same idea as the player gun but red and they
// check against one target instead of a whole belt.

const POOL_SIZE = 80;

export class EnemyFire {

  constructor(scene) {
    this.scene = scene;

    this.onPlayerHit = null;
    this.applyDamage = null;

    this.geometry = new THREE.SphereGeometry(0.075, 6, 6);
    this.material = new THREE.MeshBasicMaterial({ color: 0xff5544 });

    this.pool = [];
    this.active = [];

    this._step = new THREE.Vector3();
    this._dir = new THREE.Vector3();

    for (let i = 0; i < POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);

      this.pool.push({
        mesh: mesh,
        velocity: new THREE.Vector3(),
        damage: 0,
        life: 0
      });
    }
  }

  add(shot) {
    const s = this.pool.pop();

    if (!s) {
      return false;
    }

    s.mesh.position.copy(shot.position);
    s.mesh.visible = true;
    s.velocity.copy(shot.velocity);
    s.damage = shot.damage;
    s.life = shot.life;

    this.active.push(s);

    return true;
  }

  addAll(shots) {
    for (let i = 0; i < shots.length; i++) {
      this.add(shots[i]);
    }
  }

  update(dt, ship) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const s = this.active[i];

      s.life -= dt;

      if (s.life <= 0) {
        this._release(i);
        continue;
      }

      this._step.copy(s.velocity).multiplyScalar(dt);
      s.mesh.position.add(this._step);

      if (!ship.alive) {
        continue;
      }

      const r = ship.radius + 0.1;

      if (s.mesh.position.distanceToSquared(ship.root.position) < r * r) {
        if (this.applyDamage) {
          this._dir.copy(s.mesh.position).sub(ship.root.position).normalize();
          this.applyDamage(s.damage, this._dir, 'enemy fire');
        } else {
          ship.damage(s.damage, 'enemy fire');
        }

        if (this.onPlayerHit) {
          this.onPlayerHit(s.damage, s.mesh.position);
        }

        this._release(i);
      }
    }
  }

  _release(i) {
    const s = this.active[i];

    s.mesh.visible = false;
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
