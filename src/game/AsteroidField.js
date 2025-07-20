import * as THREE from 'three';
import { TWO_PI } from '../physics/orbital.js';

// the belt. one InstancedMesh for the lot, individual meshes at this
// count is not happening.

const COUNT = 2600;
const INNER = 16.5;
const OUTER = 19.8;
const THICKNESS = 1.1;

export class AsteroidField {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;
    this.count = o.count || COUNT;
    this.inner = o.inner || INNER;
    this.outer = o.outer || OUTER;

    // per asteroid state, parallel arrays. object per rock was slower
    this.angle = new Float32Array(this.count);
    this.radius = new Float32Array(this.count);
    this.height = new Float32Array(this.count);
    this.scale = new Float32Array(this.count);
    this.speed = new Float32Array(this.count);
    this.spin = new Float32Array(this.count);
    this.spinAxis = new Float32Array(this.count * 3);
    this.alive = new Uint8Array(this.count);
    this.hp = new Uint8Array(this.count);

    this._matrix = new THREE.Matrix4();
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._axis = new THREE.Vector3();
    this._scaleVec = new THREE.Vector3();

    this._build();
    this._seed();
  }

  _build() {
    // lumpy low poly rock. one geometry shared by every instance, so
    // every asteroid is the same shape, just scaled and rotated
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const n = 0.72 + Math.random() * 0.48;
      pos.setXYZ(i, pos.getX(i) * n, pos.getY(i) * n, pos.getZ(i) * n);
    }

    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0x8a7f74,
      roughness: 0.95,
      metalness: 0.05,
      flatShading: true
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, this.count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'asteroid-field';

    // frustum culling on an instanced mesh uses the geometry bounds,
    // which is a unit sphere at the origin, so it culls the whole belt
    // the moment the origin leaves the view
    this.mesh.frustumCulled = false;

    this.scene.add(this.mesh);
  }

  _seed() {
    for (let i = 0; i < this.count; i++) {
      this.angle[i] = Math.random() * TWO_PI;

      // bias towards the middle of the belt so the edges thin out
      const t = (Math.random() + Math.random()) * 0.5;
      this.radius[i] = this.inner + (this.outer - this.inner) * t;

      this.height[i] = (Math.random() - 0.5) * THICKNESS;

      const s = Math.pow(Math.random(), 2.4);
      this.scale[i] = 0.035 + s * 0.22;

      // keplerian-ish, inner rocks move faster
      this.speed[i] = 0.055 / Math.sqrt(this.radius[i]);
      this.speed[i] *= 0.9 + Math.random() * 0.2;

      this.spin[i] = (Math.random() - 0.5) * 1.6;

      const ax = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5
      ).normalize();

      this.spinAxis[i * 3] = ax.x;
      this.spinAxis[i * 3 + 1] = ax.y;
      this.spinAxis[i * 3 + 2] = ax.z;

      this.alive[i] = 1;
      this.hp[i] = this.scale[i] > 0.15 ? 3 : 1;
    }

    this.update(0);
  }

  getPosition(i, out) {
    const v = out || this._pos;
    const a = this.angle[i];
    const r = this.radius[i];

    v.set(Math.cos(a) * r, this.height[i], Math.sin(a) * r);
    return v;
  }

  getRadius(i) {
    return this.scale[i];
  }

  update(time) {
    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i]) {
        continue;
      }

      const a = this.angle[i] + this.speed[i] * time;
      const r = this.radius[i];

      this._pos.set(Math.cos(a) * r, this.height[i], Math.sin(a) * r);

      this._axis.set(
        this.spinAxis[i * 3],
        this.spinAxis[i * 3 + 1],
        this.spinAxis[i * 3 + 2]
      );

      this._quat.setFromAxisAngle(this._axis, this.spin[i] * time);

      const s = this.scale[i];
      this._scaleVec.set(s, s, s);

      this._matrix.compose(this._pos, this._quat, this._scaleVec);
      this.mesh.setMatrixAt(i, this._matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // current world position, accounting for how far time has moved it
  worldPosition(i, time, out) {
    const v = out || new THREE.Vector3();
    const a = this.angle[i] + this.speed[i] * time;
    const r = this.radius[i];

    v.set(Math.cos(a) * r, this.height[i], Math.sin(a) * r);
    return v;
  }

  hit(i, damage) {
    if (!this.alive[i]) {
      return false;
    }

    const d = damage === undefined ? 1 : damage;

    if (this.hp[i] > d) {
      this.hp[i] -= d;
      return false;
    }

    this.destroy(i);
    return true;
  }

  destroy(i) {
    this.alive[i] = 0;

    // cant remove an instance, so shrink it to nothing and park it
    this._matrix.makeScale(0.0001, 0.0001, 0.0001);
    this.mesh.setMatrixAt(i, this._matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  aliveCount() {
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      n += this.alive[i];
    }
    return n;
  }

  // indices within range of a point. brute force over 2600 every frame
  // is fine, it is one pass of cheap maths
  near(point, range, time, out) {
    const found = out || [];
    found.length = 0;

    const r2 = range * range;

    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i]) {
        continue;
      }

      const a = this.angle[i] + this.speed[i] * time;
      const rad = this.radius[i];

      const dx = Math.cos(a) * rad - point.x;
      const dy = this.height[i] - point.y;
      const dz = Math.sin(a) * rad - point.z;

      if (dx * dx + dy * dy + dz * dz < r2) {
        found.push(i);
      }
    }

    return found;
  }

  reset() {
    for (let i = 0; i < this.count; i++) {
      this.alive[i] = 1;
      this.hp[i] = this.scale[i] > 0.15 ? 3 : 1;
    }
    this.update(0);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.scene.remove(this.mesh);
  }
}
