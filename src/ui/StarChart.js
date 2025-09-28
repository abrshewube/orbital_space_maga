import * as THREE from 'three';
import { formatDistance, clamp } from '../util/mathx.js';

// full screen top down map. canvas 2d again, because it is a diagram.
// click a body to set it as the nav target, scroll to zoom, drag to pan.

export class StarChart {

  constructor(opts) {
    const o = opts || {};

    this.open = false;

    // scene units per pixel at zoom 1
    this.zoom = 7.5;
    this.minZoom = 1.4;
    this.maxZoom = 26;

    this.panX = 0;
    this.panZ = 0;

    this.onSelect = null;
    this.onClose = null;

    this.planets = [];
    this.station = null;
    this.ship = null;
    this.drones = null;
    this.belt = null;
    this.objectives = null;
    this.navTarget = null;

    this.root = document.createElement('div');
    this.root.id = 'star-chart';
    this.root.className = 'hidden';

    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.root.appendChild(this.canvas);

    this.legend = document.createElement('div');
    this.legend.className = 'chart-legend';
    this.legend.innerHTML =
      '<div><b>click</b> set nav target</div>' +
      '<div><b>scroll</b> zoom</div>' +
      '<div><b>drag</b> pan</div>' +
      '<div><b>M</b> close</div>';
    this.root.appendChild(this.legend);

    this.readout = document.createElement('div');
    this.readout.className = 'chart-readout';
    this.root.appendChild(this.readout);

    (o.parent || document.body).appendChild(this.root);

    // hit boxes rebuilt every draw, so clicking uses whatever is on
    // screen right now
    this._hits = [];

    this._dragging = false;
    this._dragX = 0;
    this._dragZ = 0;
    this._moved = false;

    this._tmp = new THREE.Vector3();

    this._bindInput();
    this.resize();
  }

  setSources(ship, planets, station, drones, objectives) {
    this.ship = ship;
    this.planets = planets || [];
    this.station = station;
    this.drones = drones;
    this.objectives = objectives;
  }

  _bindInput() {
    const self = this;

    this._onResize = function () {
      self.resize();
    };

    window.addEventListener('resize', this._onResize);

    this.canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault();

      const factor = ev.deltaY > 0 ? 1.15 : 0.87;
      self.zoom = clamp(self.zoom * factor, self.minZoom, self.maxZoom);

      self.draw();
    });

    this.canvas.addEventListener('pointerdown', function (ev) {
      self._dragging = true;
      self._moved = false;
      self._dragX = ev.clientX;
      self._dragZ = ev.clientY;
    });

    this.canvas.addEventListener('pointermove', function (ev) {
      if (!self._dragging) {
        self._hover(ev);
        return;
      }

      const dx = ev.clientX - self._dragX;
      const dy = ev.clientY - self._dragZ;

      if (Math.abs(dx) + Math.abs(dy) > 4) {
        self._moved = true;
      }

      self.panX -= dx * self.zoom / 40;
      self.panZ -= dy * self.zoom / 40;

      self._dragX = ev.clientX;
      self._dragZ = ev.clientY;

      self.draw();
    });

    this.canvas.addEventListener('pointerup', function (ev) {
      self._dragging = false;

      // a drag is not a click
      if (!self._moved) {
        self._click(ev);
      }
    });

    this.canvas.addEventListener('pointerleave', function () {
      self._dragging = false;
    });
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;

    this.width = window.innerWidth;
    this.height = window.innerHeight;

    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (this.open) {
      this.draw();
    }
  }

  show() {
    this.open = true;
    this.root.classList.remove('hidden');

    // centre on the ship each time it opens
    if (this.ship) {
      this.panX = 0;
      this.panZ = 0;
    }

    this.draw();
  }

  hide() {
    this.open = false;
    this.root.classList.add('hidden');

    if (this.onClose) {
      this.onClose();
    }
  }

  toggle() {
    if (this.open) {
      this.hide();
      return false;
    }

    this.show();
    return true;
  }

  // world xz -> screen px
  _project(x, z) {
    return {
      x: this.width / 2 + (x - this.panX) / this.zoom * 10,
      y: this.height / 2 + (z - this.panZ) / this.zoom * 10
    };
  }

  _unproject(px, py) {
    return {
      x: (px - this.width / 2) * this.zoom / 10 + this.panX,
      z: (py - this.height / 2) * this.zoom / 10 + this.panZ
    };
  }

  _hover(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;

    const hit = this._hitTest(mx, my);

    if (hit) {
      this.canvas.style.cursor = 'pointer';
      this.readout.textContent = hit.label;
    } else {
      this.canvas.style.cursor = 'crosshair';

      const w = this._unproject(mx, my);
      this.readout.textContent = w.x.toFixed(1) + ', ' + w.z.toFixed(1);
    }
  }

  _hitTest(mx, my) {
    for (let i = 0; i < this._hits.length; i++) {
      const h = this._hits[i];

      const dx = mx - h.x;
      const dy = my - h.y;

      if (dx * dx + dy * dy < h.r * h.r) {
        return h;
      }
    }

    return null;
  }

  _click(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const hit = this._hitTest(ev.clientX - rect.left, ev.clientY - rect.top);

    if (!hit) {
      return;
    }

    this.navTarget = hit.body;

    if (this.onSelect) {
      this.onSelect(hit.body, hit.label);
    }

    this.draw();
  }

  draw() {
    if (!this.open) {
      return;
    }

    const ctx = this.ctx;

    ctx.clearRect(0, 0, this.width, this.height);

    ctx.fillStyle = 'rgba(4, 7, 12, 0.94)';
    ctx.fillRect(0, 0, this.width, this.height);

    this._hits.length = 0;

    this._drawGrid();
    this._drawOrbits();
    this._drawBelt();
    this._drawSun();
    this._drawPlanets();
    this._drawStation();
    this._drawEnemies();
    this._drawShip();
    this._drawScale();
  }

  _drawGrid() {
    const ctx = this.ctx;

    ctx.strokeStyle = 'rgba(159, 230, 255, 0.05)';
    ctx.lineWidth = 1;

    const step = 10 / this.zoom * 10;

    if (step < 8) {
      return;
    }

    const originX = this._project(0, 0).x;
    const originY = this._project(0, 0).y;

    for (let x = originX % step; x < this.width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }

    for (let y = originY % step; y < this.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
  }

  _drawOrbits() {
    const ctx = this.ctx;
    const centre = this._project(0, 0);

    ctx.strokeStyle = 'rgba(159, 230, 255, 0.16)';
    ctx.lineWidth = 1;

    for (let i = 0; i < this.planets.length; i++) {
      const r = this.planets[i].config.orbitRadius / this.zoom * 10;

      ctx.beginPath();
      ctx.arc(centre.x, centre.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  _drawBelt() {
    if (!this.belt) {
      return;
    }

    const ctx = this.ctx;
    const centre = this._project(0, 0);

    const inner = this.belt.inner / this.zoom * 10;
    const outer = this.belt.outer / this.zoom * 10;

    ctx.strokeStyle = 'rgba(180, 160, 140, 0.18)';
    ctx.lineWidth = Math.max(1, outer - inner);

    ctx.beginPath();
    ctx.arc(centre.x, centre.y, (inner + outer) / 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  _drawSun() {
    const ctx = this.ctx;
    const p = this._project(0, 0);

    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 26);
    grad.addColorStop(0, 'rgba(255, 210, 122, 0.9)');
    grad.addColorStop(1, 'rgba(255, 210, 122, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffd27a';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
    ctx.fill();

    this._hits.push({ x: p.x, y: p.y, r: 12, body: null, label: 'the sun. dont.' });
  }

  _drawPlanets() {
    const ctx = this.ctx;

    for (let i = 0; i < this.planets.length; i++) {
      const planet = this.planets[i];

      planet.getWorldPosition(this._tmp);

      const p = this._project(this._tmp.x, this._tmp.z);

      const r = Math.max(4, planet.radius * 5);

      ctx.fillStyle = planet.config.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();

      // ring if it is the current nav target
      if (this.navTarget === planet) {
        ctx.strokeStyle = '#9fe6ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      const scanned = this.objectives && this.objectives.isScanned(planet.id);

      ctx.fillStyle = scanned ? '#5ee0a0' : '#cfe9f5';
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        planet.name.toUpperCase() + (scanned ? ' *' : ''),
        p.x,
        p.y - r - 7);

      let label = planet.name;

      if (this.ship) {
        const d = this._tmp.distanceTo(this.ship.root.position);
        label += '  ' + formatDistance(d);
      }

      if (scanned) {
        label += '  (scanned)';
      }

      this._hits.push({ x: p.x, y: p.y, r: r + 10, body: planet, label: label });
    }
  }

  _drawStation() {
    if (!this.station) {
      return;
    }

    const ctx = this.ctx;
    const sp = this.station.root.position;
    const p = this._project(sp.x, sp.z);

    ctx.strokeStyle = '#5ee0a0';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.rect(p.x - 5, p.y - 5, 10, 10);
    ctx.stroke();

    if (this.navTarget === this.station) {
      ctx.strokeStyle = '#9fe6ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#5ee0a0';
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(this.station.name.toUpperCase(), p.x, p.y - 12);

    let label = this.station.name;

    if (this.ship) {
      label += '  ' + formatDistance(
        sp.distanceTo(this.ship.root.position));
    }

    this._hits.push({
      x: p.x,
      y: p.y,
      r: 14,
      body: this.station,
      label: label
    });
  }

  _drawEnemies() {
    if (!this.drones) {
      return;
    }

    const ctx = this.ctx;

    ctx.fillStyle = '#ff5544';

    for (let i = 0; i < this.drones.drones.length; i++) {
      const d = this.drones.drones[i];

      if (!d.alive) {
        continue;
      }

      const p = this._project(d.root.position.x, d.root.position.z);

      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
  }

  _drawShip() {
    if (!this.ship) {
      return;
    }

    const ctx = this.ctx;
    const sp = this.ship.root.position;
    const p = this._project(sp.x, sp.z);

    const fwd = this.ship.getForward(this._tmp);
    const heading = Math.atan2(fwd.x, fwd.z);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-heading);

    ctx.fillStyle = '#9fe6ff';
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(-6, 7);
    ctx.lineTo(6, 7);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // line to the nav target so the heading is obvious
    if (this.navTarget) {
      const t = this.navTarget.getWorldPosition
        ? this.navTarget.getWorldPosition(this._tmp)
        : this.navTarget.root.position;

      const tp = this._project(t.x, t.z);

      ctx.strokeStyle = 'rgba(159, 230, 255, 0.4)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(tp.x, tp.y);
      ctx.stroke();

      ctx.setLineDash([]);
    }
  }

  _drawScale() {
    const ctx = this.ctx;

    const px = 100;
    const units = px * this.zoom / 10;

    ctx.strokeStyle = '#6f8fa0';
    ctx.lineWidth = 1;

    const y = this.height - 40;
    const x = 30;

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + px, y);
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x, y + 4);
    ctx.moveTo(x + px, y - 4);
    ctx.lineTo(x + px, y + 4);
    ctx.stroke();

    ctx.fillStyle = '#6f8fa0';
    ctx.font = '11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(formatDistance(units), x, y - 9);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
  }
}
