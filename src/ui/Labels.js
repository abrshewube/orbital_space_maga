import * as THREE from 'three';

// names floating over the planets. html divs positioned by projecting
// the world position to screen space each frame.

const HIDE_BEHIND_SUN = true;

export class Labels {

  constructor(camera, opts) {
    const o = opts || {};

    this.camera = camera;
    this.maxDistance = o.maxDistance || 140;

    this.root = document.createElement('div');
    this.root.id = 'labels';
    (o.parent || document.body).appendChild(this.root);

    this.entries = [];
    this.visible = true;

    this._v = new THREE.Vector3();
    this._camDir = new THREE.Vector3();
    this._toBody = new THREE.Vector3();
    this._sunPos = new THREE.Vector3(0, 0, 0);
  }

  add(body, text, kind) {
    const el = document.createElement('div');
    el.className = 'label' + (kind ? ' label-' + kind : '');
    el.textContent = text || body.name;

    this.root.appendChild(el);

    this.entries.push({
      body: body,
      el: el,
      kind: kind || 'planet',
      shown: true
    });
  }

  addAll(planets) {
    for (let i = 0; i < planets.length; i++) {
      this.add(planets[i], planets[i].name, 'planet');

      for (let m = 0; m < planets[i].moons.length; m++) {
        const moon = planets[i].moons[m];
        this.add(moon, moon.name, 'moon');
      }
    }
  }

  setVisible(on) {
    this.visible = on;
    this.root.style.display = on ? 'block' : 'none';
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }

  // mark one label as the current scan target
  setActive(body) {
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];

      if (e.body === body) {
        e.el.classList.add('label-active');
      } else {
        e.el.classList.remove('label-active');
      }
    }
  }

  markScanned(body) {
    for (let i = 0; i < this.entries.length; i++) {
      if (this.entries[i].body === body) {
        this.entries[i].el.classList.add('label-done');
      }
    }
  }

  clearScanned() {
    for (let i = 0; i < this.entries.length; i++) {
      this.entries[i].el.classList.remove('label-done');
      this.entries[i].el.classList.remove('label-active');
    }
  }

  update() {
    if (!this.visible) {
      return;
    }

    this.camera.getWorldDirection(this._camDir);

    const halfW = window.innerWidth / 2;
    const halfH = window.innerHeight / 2;

    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];

      e.body.getWorldPosition(this._v);

      const dist = this._v.distanceTo(this.camera.position);

      // behind the camera, or too far to care about
      this._toBody.copy(this._v).sub(this.camera.position);

      if (this._toBody.dot(this._camDir) <= 0 || dist > this.maxDistance) {
        this._hide(e);
        continue;
      }

      // moons only get a label when youre reasonably close, otherwise
      // jupiter is a pile of overlapping text
      if (e.kind === 'moon' && dist > 22) {
        this._hide(e);
        continue;
      }

      if (HIDE_BEHIND_SUN && this._occludedBySun(dist)) {
        this._hide(e);
        continue;
      }

      this._v.project(this.camera);

      const x = this._v.x * halfW + halfW;
      const y = -this._v.y * halfH + halfH;

      // offscreen horizontally
      if (x < -60 || x > window.innerWidth + 60) {
        this._hide(e);
        continue;
      }

      e.el.style.transform = 'translate(-50%, -50%) translate(' +
        x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';

      // fade out with distance so far away labels dont shout
      const fade = 1 - Math.min(1, dist / this.maxDistance);
      e.el.style.opacity = (0.25 + fade * 0.75).toFixed(2);

      this._show(e);
    }
  }

  // crude check: is the sun between us and the body, roughly on the
  // same line. good enough to stop names showing through it
  _occludedBySun(bodyDist) {
    const sunDist = this.camera.position.distanceTo(this._sunPos);

    if (sunDist > bodyDist) {
      return false;
    }

    this._toBody.copy(this._v).sub(this.camera.position).normalize();

    const toSun = this._sunPos.clone().sub(this.camera.position);
    const along = toSun.dot(this._toBody);

    if (along <= 0) {
      return false;
    }

    // perpendicular distance from the sun centre to the view ray
    const perp = Math.sqrt(Math.max(0, toSun.lengthSq() - along * along));

    return perp < 2.6;
  }

  _hide(e) {
    if (e.shown) {
      e.el.style.display = 'none';
      e.shown = false;
    }
  }

  _show(e) {
    if (!e.shown) {
      e.el.style.display = 'block';
      e.shown = true;
    }
  }
}
