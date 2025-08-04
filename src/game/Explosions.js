import * as THREE from 'three';

// particle bursts. one Points object per burst, taken from a pool.

const PER_BURST = 34;
const POOL_SIZE = 14;
const LIFE = 0.85;

export class Explosions {

  constructor(scene) {
    this.scene = scene;

    this.pool = [];
    this.active = [];

    this._tmp = new THREE.Vector3();

    for (let i = 0; i < POOL_SIZE; i++) {
      this.pool.push(this._makeBurst());
    }
  }

  _makeBurst() {
    const positions = new Float32Array(PER_BURST * 3);
    const velocities = new Float32Array(PER_BURST * 3);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xffb066,
      size: 0.09,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const points = new THREE.Points(geo, mat);
    points.visible = false;
    points.frustumCulled = false;

    this.scene.add(points);

    return {
      points: points,
      positions: positions,
      velocities: velocities,
      life: 0,
      spread: 1
    };
  }

  burst(position, scale, color) {
    let b = this.pool.pop();

    // nothing free, steal the oldest one
    if (!b) {
      b = this.active.shift();
      if (!b) {
        return;
      }
    }

    const s = scale || 1;

    for (let i = 0; i < PER_BURST; i++) {
      b.positions[i * 3] = position.x;
      b.positions[i * 3 + 1] = position.y;
      b.positions[i * 3 + 2] = position.z;

      // random direction, random speed
      this._tmp.set(
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5
      ).normalize().multiplyScalar((0.6 + Math.random() * 2.4) * s);

      b.velocities[i * 3] = this._tmp.x;
      b.velocities[i * 3 + 1] = this._tmp.y;
      b.velocities[i * 3 + 2] = this._tmp.z;
    }

    b.points.material.color.set(color || 0xffb066);
    b.points.material.size = 0.06 + s * 0.05;
    b.points.material.opacity = 1;
    b.points.visible = true;
    b.life = LIFE;

    b.points.geometry.attributes.position.needsUpdate = true;

    this.active.push(b);
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const b = this.active[i];

      b.life -= dt;

      if (b.life <= 0) {
        b.points.visible = false;
        this.active.splice(i, 1);
        this.pool.push(b);
        continue;
      }

      const drag = 1 - 1.8 * dt;

      for (let p = 0; p < PER_BURST; p++) {
        const o = p * 3;

        b.positions[o] += b.velocities[o] * dt;
        b.positions[o + 1] += b.velocities[o + 1] * dt;
        b.positions[o + 2] += b.velocities[o + 2] * dt;

        b.velocities[o] *= drag;
        b.velocities[o + 1] *= drag;
        b.velocities[o + 2] *= drag;
      }

      b.points.geometry.attributes.position.needsUpdate = true;
      b.points.material.opacity = b.life / LIFE;
    }
  }

  clear() {
    while (this.active.length > 0) {
      const b = this.active.pop();
      b.points.visible = false;
      this.pool.push(b);
    }
  }

  dispose() {
    this.clear();

    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      b.points.geometry.dispose();
      b.points.material.dispose();
      this.scene.remove(b.points);
    }
  }
}
