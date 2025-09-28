import * as THREE from 'three';

// top down radar in the corner. drawn with canvas 2d, not three - it is
// a flat diagram, putting it in the 3d scene would be more work for a
// worse result.

const SIZE = 150;
const RANGE = 60;

export class Radar {

  constructor(opts) {
    const o = opts || {};

    this.range = o.range || RANGE;

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'radar';
    this.canvas.width = SIZE;
    this.canvas.height = SIZE;

    this.ctx = this.canvas.getContext('2d');

    (o.parent || document.body).appendChild(this.canvas);

    this.planets = [];
    this.drones = null;
    this.ship = null;

    this.visible = true;

    this._v = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._shipPos = new THREE.Vector3();
  }

  setSources(ship, planets, drones) {
    this.ship = ship;
    this.planets = planets;
    this.drones = drones;
  }

  setVisible(on) {
    this.visible = on;
    this.canvas.style.display = on ? 'block' : 'none';
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }

  // world position -> radar pixel, rotated so the ships nose is up
  _project(worldPos, heading) {
    const half = SIZE / 2;

    const dx = worldPos.x - this._shipPos.x;
    const dz = worldPos.z - this._shipPos.z;

    // rotate into ship space
    const cos = Math.cos(-heading);
    const sin = Math.sin(-heading);

    const rx = dx * cos - dz * sin;
    const rz = dx * sin + dz * cos;

    const scale = half / this.range;

    return {
      x: half + rx * scale,
      // forward is -z in world, and up is -y on a canvas, so no flip
      y: half + rz * scale,
      dist: Math.sqrt(dx * dx + dz * dz)
    };
  }

  update() {
    if (!this.visible || !this.ship) {
      return;
    }

    const ctx = this.ctx;
    const half = SIZE / 2;

    this.ship.getPosition(this._shipPos);
    this.ship.getForward(this._fwd);

    // which way the nose points, flattened to the xz plane
    const heading = Math.atan2(this._fwd.x, -this._fwd.z);

    ctx.clearRect(0, 0, SIZE, SIZE);

    // backdrop
    ctx.fillStyle = 'rgba(6, 12, 18, 0.55)';
    ctx.beginPath();
    ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.fill();

    // rings
    ctx.strokeStyle = 'rgba(159, 230, 255, 0.18)';
    ctx.lineWidth = 1;

    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(half, half, (half - 1) * (i / 3), 0, Math.PI * 2);
      ctx.stroke();
    }

    // crosshairs
    ctx.beginPath();
    ctx.moveTo(half, 2);
    ctx.lineTo(half, SIZE - 2);
    ctx.moveTo(2, half);
    ctx.lineTo(SIZE - 2, half);
    ctx.stroke();

    this._drawSun(heading);
    this._drawPlanets(heading);
    this._drawDrones(heading);

    // the ship itself, a triangle pointing up
    ctx.fillStyle = '#9fe6ff';
    ctx.beginPath();
    ctx.moveTo(half, half - 5);
    ctx.lineTo(half - 3.5, half + 4);
    ctx.lineTo(half + 3.5, half + 4);
    ctx.closePath();
    ctx.fill();
  }

  _drawSun(heading) {
    this._v.set(0, 0, 0);

    const p = this._project(this._v, heading);

    if (p.dist > this.range) {
      this._drawEdgeMarker(p, '#ffd27a', heading);
      return;
    }

    this.ctx.fillStyle = '#ffd27a';
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    this.ctx.fill();
  }

  _drawPlanets(heading) {
    const ctx = this.ctx;

    for (let i = 0; i < this.planets.length; i++) {
      const planet = this.planets[i];

      planet.getWorldPosition(this._v);

      const p = this._project(this._v, heading);

      if (p.dist > this.range) {
        continue;
      }

      ctx.fillStyle = planet.config.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2, planet.radius * 2.2), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawDrones(heading) {
    if (!this.drones) {
      return;
    }

    const ctx = this.ctx;

    for (let i = 0; i < this.drones.drones.length; i++) {
      const d = this.drones.drones[i];

      if (!d.alive) {
        continue;
      }

      const p = this._project(d.root.position, heading);

      if (p.dist > this.range) {
        this._drawEdgeMarker(p, '#ff5544', heading);
        continue;
      }

      ctx.fillStyle = '#ff5544';
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
  }

  // anything out of range gets pinned to the rim so you still know
  // which way to look
  _drawEdgeMarker(p, color) {
    const half = SIZE / 2;

    const dx = p.x - half;
    const dy = p.y - half;
    const len = Math.sqrt(dx * dx + dy * dy);

    if (len < 0.001) {
      return;
    }

    const r = half - 4;
    const ex = half + (dx / len) * r;
    const ey = half + (dy / len) * r;

    this.ctx.fillStyle = color;
    this.ctx.globalAlpha = 0.55;
    this.ctx.beginPath();
    this.ctx.arc(ex, ey, 2, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.globalAlpha = 1;
  }
}
