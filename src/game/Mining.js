import * as THREE from 'three';
import { bus, EV } from '../util/events.js';
import { clamp01, pickWeighted, randRange } from '../util/mathx.js';

// the mining beam and the cargo hold. shooting rocks gives you score,
// mining them gives you ore you can sell at the station, which is the
// only way to earn credits reliably.

export const ORE_TYPES = [
  {
    id: 'iron',
    name: 'iron',
    color: 0x9a8f86,
    basePrice: 14,
    volume: 1,
    weight: 46,
    description: 'common. barely worth the fuel.'
  },
  {
    id: 'silica',
    name: 'silica',
    color: 0xd6d2c4,
    basePrice: 22,
    volume: 1,
    weight: 24,
    description: 'glassy. the stations always want it.'
  },
  {
    id: 'ice',
    name: 'water ice',
    color: 0xaad8ff,
    basePrice: 30,
    volume: 1,
    weight: 16,
    description: 'refines into fuel, so it sells well.'
  },
  {
    id: 'platinum',
    name: 'platinum',
    color: 0xe8e4d8,
    basePrice: 95,
    volume: 2,
    weight: 9,
    description: 'heavy and valuable. takes two cargo slots.'
  },
  {
    id: 'iridium',
    name: 'iridium',
    color: 0xffd98a,
    basePrice: 210,
    volume: 2,
    weight: 4,
    description: 'rare. one load pays for an upgrade.'
  },
  {
    id: 'void',
    name: 'void crystal',
    color: 0xc39bff,
    basePrice: 600,
    volume: 3,
    weight: 1,
    description: 'nobody can tell me what it is. pays like it matters.'
  }
];

const ORE_BY_ID = {};

for (let i = 0; i < ORE_TYPES.length; i++) {
  ORE_BY_ID[ORE_TYPES[i].id] = ORE_TYPES[i];
}

export function oreById(id) {
  return ORE_BY_ID[id] || ORE_TYPES[0];
}

// bigger rocks are likelier to hold the good stuff
export function rollOre(rockSize) {
  const entries = [];

  for (let i = 0; i < ORE_TYPES.length; i++) {
    const t = ORE_TYPES[i];

    let w = t.weight;

    if (t.basePrice > 80) {
      // rare ores only really appear in the large rocks
      w *= clamp01((rockSize - 0.09) / 0.16);
    }

    if (w > 0.001) {
      entries.push({ value: t, weight: w });
    }
  }

  if (entries.length === 0) {
    return ORE_TYPES[0];
  }

  return pickWeighted(entries);
}

export class CargoHold {

  constructor(capacity) {
    this.capacity = capacity || 20;
    this.items = {};
  }

  setCapacity(n) {
    this.capacity = n;
  }

  used() {
    let total = 0;
    const keys = Object.keys(this.items);

    for (let i = 0; i < keys.length; i++) {
      total += this.items[keys[i]] * oreById(keys[i]).volume;
    }

    return total;
  }

  spare() {
    return Math.max(0, this.capacity - this.used());
  }

  isFull() {
    return this.spare() <= 0;
  }

  canFit(oreId, qty) {
    return oreById(oreId).volume * (qty || 1) <= this.spare();
  }

  add(oreId, qty) {
    const n = qty || 1;
    const ore = oreById(oreId);

    // only take what actually fits
    const fits = Math.floor(this.spare() / ore.volume);
    const taken = Math.min(n, fits);

    if (taken <= 0) {
      bus.emit(EV.CARGO_FULL, {});
      return 0;
    }

    this.items[oreId] = (this.items[oreId] || 0) + taken;

    return taken;
  }

  remove(oreId, qty) {
    const have = this.items[oreId] || 0;
    const n = Math.min(have, qty || 1);

    if (n <= 0) {
      return 0;
    }

    this.items[oreId] = have - n;

    if (this.items[oreId] <= 0) {
      delete this.items[oreId];
    }

    return n;
  }

  count(oreId) {
    return this.items[oreId] || 0;
  }

  // sorted so the ui list doesnt reshuffle itself
  list() {
    const keys = Object.keys(this.items);
    const out = [];

    for (let i = 0; i < keys.length; i++) {
      out.push({
        ore: oreById(keys[i]),
        qty: this.items[keys[i]]
      });
    }

    out.sort(function (a, b) {
      return b.ore.basePrice - a.ore.basePrice;
    });

    return out;
  }

  totalItems() {
    let n = 0;
    const keys = Object.keys(this.items);

    for (let i = 0; i < keys.length; i++) {
      n += this.items[keys[i]];
    }

    return n;
  }

  estimateValue() {
    let total = 0;
    const keys = Object.keys(this.items);

    for (let i = 0; i < keys.length; i++) {
      total += oreById(keys[i]).basePrice * this.items[keys[i]];
    }

    return total;
  }

  clear() {
    this.items = {};
  }
}

// the beam itself. a stretched cylinder from the nose to whatever it is
// pointed at, plus the extraction logic.
export class MiningBeam {

  constructor(scene, ship, cargo) {
    this.scene = scene;
    this.ship = ship;
    this.cargo = cargo;

    this.active = false;
    this.targetIndex = -1;
    this.progress = 0;

    // seconds of continuous beam to pull one unit out
    this.extractTime = 1.1;
    this.range = 13;
    this.yieldMultiplier = 1;

    this.onExtract = null;

    this._build();

    this._origin = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._mid = new THREE.Vector3();
  }

  _build() {
    const geo = new THREE.CylinderGeometry(0.035, 0.09, 1, 7, 1, true);

    // the cylinder is built along y, point it down -z to match the ship
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, -0.5);

    const mat = new THREE.MeshBasicMaterial({
      color: 0x9dff8e,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.beam = new THREE.Mesh(geo, mat);
    this.beam.visible = false;
    this.beam.userData.pickable = false;
    this.beam.frustumCulled = false;

    this.scene.add(this.beam);

    this.glow = new THREE.PointLight(0x9dff8e, 0, 4);
    this.scene.add(this.glow);
  }

  setRange(r) {
    this.range = r;
  }

  // called every frame with whether the trigger is held
  update(dt, firing, belt, time) {
    if (!firing || !this.ship.alive) {
      this._stop();
      return null;
    }

    this.ship.getPosition(this._origin);
    this.ship.getForward(this._dir);

    // nose offset so the beam does not start inside the ship
    this._origin.addScaledVector(this._dir, 0.7);

    const idx = this._pick(belt, time);

    if (idx === -1) {
      // beam on but hitting nothing, draw it at full length
      this._showBeam(this._origin, this.range);
      this.targetIndex = -1;
      this.progress = 0;
      return null;
    }

    if (idx !== this.targetIndex) {
      // switched rocks, start again
      this.targetIndex = idx;
      this.progress = 0;
    }

    belt.worldPosition(idx, time, this._target);

    this._showBeam(this._origin, this._origin.distanceTo(this._target));

    this.progress += dt / this.extractTime;

    if (this.progress < 1) {
      return null;
    }

    this.progress = 0;

    return this._extract(idx, belt, time);
  }

  _extract(idx, belt, time) {
    const size = belt.getRadius(idx);
    const ore = rollOre(size);

    // bigger rocks give more per pull
    let qty = 1;

    if (size > 0.17) {
      qty = 2;
    }

    qty = Math.max(1, Math.round(qty * this.yieldMultiplier));

    const taken = this.cargo.add(ore.id, qty);

    if (taken <= 0) {
      return null;
    }

    bus.emit(EV.ORE_COLLECTED, { ore: ore, qty: taken });
    bus.emit(EV.ROCK_MINED, { index: idx, ore: ore.id });

    // mining wears the rock down, it breaks eventually
    const gone = belt.hit(idx, 1);

    if (gone) {
      this.targetIndex = -1;
    }

    if (this.onExtract) {
      this.onExtract(ore, taken, this._target, gone, idx);
    }

    return { ore: ore, qty: taken, destroyed: gone, index: idx };
  }

  // nearest rock roughly along the beam
  _pick(belt, time) {
    const near = belt.near(this._origin, this.range, time);

    let best = -1;
    let bestScore = -1;

    const tmp = new THREE.Vector3();

    for (let i = 0; i < near.length; i++) {
      const idx = near[i];

      belt.worldPosition(idx, time, tmp);
      tmp.sub(this._origin);

      const dist = tmp.length();

      if (dist > this.range || dist < 0.001) {
        continue;
      }

      tmp.divideScalar(dist);

      const dot = tmp.dot(this._dir);

      // within about 20 degrees of where the nose points
      if (dot < 0.94) {
        continue;
      }

      const score = dot - (dist / this.range) * 0.25;

      if (score > bestScore) {
        bestScore = score;
        best = idx;
      }
    }

    return best;
  }

  _showBeam(origin, length) {
    this.active = true;

    this.beam.visible = true;
    this.beam.position.copy(origin);
    this.beam.quaternion.copy(this.ship.root.quaternion);
    this.beam.scale.set(1, 1, Math.max(0.2, length));

    // flicker so it looks like it is working
    this.beam.material.opacity = 0.32 + Math.random() * 0.2;

    this.glow.position.copy(origin).addScaledVector(this._dir, length);
    this.glow.intensity = 0.8 + Math.random() * 0.5;
  }

  _stop() {
    if (!this.active) {
      return;
    }

    this.active = false;
    this.beam.visible = false;
    this.glow.intensity = 0;
    this.targetIndex = -1;
    this.progress = 0;
  }

  progressPercent() {
    return clamp01(this.progress);
  }

  dispose() {
    this._stop();
    this.beam.geometry.dispose();
    this.beam.material.dispose();
    this.scene.remove(this.beam);
    this.scene.remove(this.glow);
  }
}

// floating ore you fly through to pick up, dropped by destroyed rocks
export class OrePickups {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;
    this.max = o.max || 60;
    this.items = [];

    this.magnetRange = o.magnetRange || 3.2;
    this.collectRange = o.collectRange || 1.1;

    const geo = new THREE.OctahedronGeometry(0.17, 0);

    for (let i = 0; i < this.max; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x222222,
        roughness: 0.4,
        metalness: 0.5
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.userData.pickable = false;

      this.scene.add(mesh);

      this.items.push({
        mesh: mesh,
        ore: null,
        qty: 0,
        life: 0,
        spin: 0,
        velocity: new THREE.Vector3(),
        alive: false
      });
    }

    this._tmp = new THREE.Vector3();
  }

  drop(at, ore, qty) {
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];

      if (it.alive) {
        continue;
      }

      it.ore = ore;
      it.qty = qty || 1;
      it.life = 26;
      it.alive = true;
      it.spin = randRange(1, 3);

      it.mesh.position.copy(at);
      it.mesh.visible = true;
      it.mesh.material.color.setHex(ore.color);
      it.mesh.material.emissive.setHex(ore.color);
      it.mesh.material.emissiveIntensity = 0.35;

      it.velocity.set(
        randRange(-1, 1),
        randRange(-1, 1),
        randRange(-1, 1)
      ).normalize().multiplyScalar(randRange(0.3, 1.1));

      return it;
    }

    return null;
  }

  update(dt, ship, cargo) {
    const shipPos = ship.root.position;

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];

      if (!it.alive) {
        continue;
      }

      it.life -= dt;

      if (it.life <= 0) {
        it.alive = false;
        it.mesh.visible = false;
        continue;
      }

      it.mesh.rotation.y += it.spin * dt;
      it.mesh.rotation.x += it.spin * 0.6 * dt;

      this._tmp.copy(shipPos).sub(it.mesh.position);

      const dist = this._tmp.length();

      // drift towards the ship once youre close, feels much better than
      // having to hit them exactly
      if (dist < this.magnetRange) {
        this._tmp.divideScalar(dist);
        it.velocity.addScaledVector(this._tmp, 14 * dt);
      }

      it.velocity.multiplyScalar(1 - 0.6 * dt);
      it.mesh.position.addScaledVector(it.velocity, dt);

      if (dist < this.collectRange) {
        const taken = cargo.add(it.ore.id, it.qty);

        if (taken > 0) {
          bus.emit(EV.ORE_COLLECTED, { ore: it.ore, qty: taken });

          it.alive = false;
          it.mesh.visible = false;
        }
      }

      // blink when it is about to expire
      if (it.life < 4) {
        it.mesh.visible = Math.floor(it.life * 6) % 2 === 0;
      }
    }
  }

  activeCount() {
    let n = 0;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].alive) {
        n++;
      }
    }
    return n;
  }

  clear() {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].alive = false;
      this.items[i].mesh.visible = false;
    }
  }
}
