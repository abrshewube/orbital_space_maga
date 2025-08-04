import * as THREE from 'three';
import { randRange } from '../util/mathx.js';

// when a big rock breaks it should leave pieces, not just vanish. these
// are short lived instanced chunks that drift and fade.

const MAX_CHUNKS = 420;
const LIFE = 7.5;

export class DebrisField {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;
    this.max = o.max || MAX_CHUNKS;

    this.position = [];
    this.velocity = [];
    this.spin = [];
    this.spinAxis = [];
    this.scale = new Float32Array(this.max);
    this.life = new Float32Array(this.max);
    this.rotation = new Float32Array(this.max);
    this.alive = new Uint8Array(this.max);

    for (let i = 0; i < this.max; i++) {
      this.position.push(new THREE.Vector3());
      this.velocity.push(new THREE.Vector3());
      this.spinAxis.push(new THREE.Vector3(0, 1, 0));
    }

    this.cursor = 0;

    this._matrix = new THREE.Matrix4();
    this._quat = new THREE.Quaternion();
    this._scaleVec = new THREE.Vector3();
    this._hidden = new THREE.Vector3(0, -9999, 0);

    this._build();
  }

  _build() {
    const geo = new THREE.TetrahedronGeometry(1, 0);

    // rough up the vertices so the chunks are not all identical
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const n = 0.7 + Math.random() * 0.6;
      pos.setXYZ(i, pos.getX(i) * n, pos.getY(i) * n, pos.getZ(i) * n);
    }

    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0x7d736a,
      roughness: 0.95,
      metalness: 0.05,
      flatShading: true
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, this.max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'debris';

    // park everything out of sight to start
    for (let i = 0; i < this.max; i++) {
      this._matrix.makeTranslation(0, -9999, 0);
      this.mesh.setMatrixAt(i, this._matrix);
    }

    this.scene.add(this.mesh);
  }

  // scatter n chunks from a point. inherit some of the rocks motion so
  // the pieces carry on roughly the way it was going
  spawn(at, count, size, inheritVelocity) {
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;

      this.position[idx].copy(at);

      this.velocity[idx].set(
        randRange(-1, 1),
        randRange(-1, 1),
        randRange(-1, 1)
      ).normalize().multiplyScalar(randRange(0.8, 3.4) * size);

      if (inheritVelocity) {
        this.velocity[idx].addScaledVector(inheritVelocity, 0.6);
      }

      this.spinAxis[idx].set(
        randRange(-1, 1),
        randRange(-1, 1),
        randRange(-1, 1)
      ).normalize();

      this.scale[idx] = size * randRange(0.12, 0.38);
      this.rotation[idx] = Math.random() * Math.PI * 2;
      this.life[idx] = LIFE * randRange(0.6, 1.1);
      this.alive[idx] = 1;
    }
  }

  update(dt) {
    let any = false;

    for (let i = 0; i < this.max; i++) {
      if (!this.alive[i]) {
        continue;
      }

      any = true;

      this.life[i] -= dt;

      if (this.life[i] <= 0) {
        this.alive[i] = 0;

        this._matrix.makeTranslation(0, -9999, 0);
        this.mesh.setMatrixAt(i, this._matrix);

        continue;
      }

      this.position[i].addScaledVector(this.velocity[i], dt);

      // slight drag so they settle instead of flying off forever
      this.velocity[i].multiplyScalar(1 - 0.25 * dt);

      this.rotation[i] += dt * 1.4;

      this._quat.setFromAxisAngle(this.spinAxis[i], this.rotation[i]);

      // shrink as they expire, cheaper than fading a shared material
      const t = Math.min(1, this.life[i] / 1.4);
      const s = this.scale[i] * t;

      this._scaleVec.set(s, s, s);

      this._matrix.compose(this.position[i], this._quat, this._scaleVec);
      this.mesh.setMatrixAt(i, this._matrix);
    }

    if (any) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  activeCount() {
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      n += this.alive[i];
    }
    return n;
  }

  clear() {
    for (let i = 0; i < this.max; i++) {
      this.alive[i] = 0;
      this._matrix.makeTranslation(0, -9999, 0);
      this.mesh.setMatrixAt(i, this._matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.scene.remove(this.mesh);
  }
}

// big rocks split into smaller live rocks rather than disappearing. the
// belt has no free slots so this recycles dead indices.
export class RockSplitter {

  constructor(belt, debris) {
    this.belt = belt;
    this.debris = debris;

    this.minSplitSize = 0.1;
    this.splitCount = 3;

    this._tmp = new THREE.Vector3();
  }

  // returns how many children it made
  split(index, time, impactDir) {
    const belt = this.belt;
    const size = belt.getRadius(index);

    belt.worldPosition(index, time, this._tmp);

    // always leave visual debris
    this.debris.spawn(this._tmp, size > 0.15 ? 7 : 4, Math.max(0.4, size * 7));

    if (size < this.minSplitSize) {
      return 0;
    }

    let made = 0;

    for (let i = 0; i < this.splitCount; i++) {
      const slot = this._findDeadSlot();

      if (slot === -1) {
        break;
      }

      // children sit near the parent on the same ring, slightly offset
      // in angle and height so they drift apart naturally
      belt.angle[slot] = belt.angle[index] + randRange(-0.012, 0.012);
      belt.radius[slot] = belt.radius[index] + randRange(-0.22, 0.22);
      belt.height[slot] = belt.height[index] + randRange(-0.16, 0.16);

      belt.scale[slot] = size * randRange(0.38, 0.55);
      belt.speed[slot] = belt.speed[index] * randRange(0.96, 1.05);
      belt.spin[slot] = randRange(-1.4, 1.4);

      belt.spinAxis[slot * 3] = Math.random() - 0.5;
      belt.spinAxis[slot * 3 + 1] = Math.random() - 0.5;
      belt.spinAxis[slot * 3 + 2] = Math.random() - 0.5;

      belt.alive[slot] = 1;
      belt.hp[slot] = 1;

      made++;
    }

    return made;
  }

  // walk from a random start so splits dont always reuse the same low
  // indices
  _findDeadSlot() {
    const belt = this.belt;
    const start = Math.floor(Math.random() * belt.count);

    for (let i = 0; i < belt.count; i++) {
      const idx = (start + i) % belt.count;

      if (!belt.alive[idx]) {
        return idx;
      }
    }

    return -1;
  }
}
