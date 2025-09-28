import * as THREE from 'three';
import { DEG2RAD, wrapAngle, TWO_PI } from '../physics/orbital.js';
import { moonTexture } from '../util/textures.js';

// moons orbit their planet, so they hang off the planets root group and
// their positions are local. the planet moving drags them along for free.

export class Moon {

  constructor(cfg, parent) {
    this.config = cfg;
    this.id = cfg.id;
    this.name = cfg.name;
    this.parent = parent;

    this.radius = cfg.radius;
    this.orbitRadius = cfg.orbitRadius;

    const segs = cfg.radius > 0.12 ? 20 : 14;

    const geo = new THREE.SphereGeometry(cfg.radius, segs, segs);

    const mat = new THREE.MeshStandardMaterial({
      color: cfg.color ? new THREE.Color(cfg.color) : 0xffffff,
      map: cfg.color ? null : moonTexture(cfg.id),
      roughness: 0.92,
      metalness: 0.0
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = cfg.id;

    this.mesh.userData.kind = 'moon';
    this.mesh.userData.config = cfg;
    this.mesh.userData.pickable = true;

    // clicking a moon selects the planet, close enough
    this.mesh.userData.planet = parent;
    this.mesh.userData.moon = this;

    this.inclination = (cfg.inclination || 0) * DEG2RAD;
    this.phase = cfg.phase === undefined ? Math.random() * TWO_PI : cfg.phase;

    // tidally locked unless the config says otherwise, which is what
    // most real moons do
    this.locked = cfg.locked === undefined ? true : cfg.locked;

    this._worldPos = new THREE.Vector3();
  }

  update(time) {
    const a = wrapAngle(this.config.orbitSpeed * time + this.phase);
    const r = this.orbitRadius;

    const x = Math.cos(a) * r;
    const zFlat = Math.sin(a) * r;

    this.mesh.position.set(
      x,
      zFlat * Math.sin(this.inclination),
      zFlat * Math.cos(this.inclination)
    );

    if (this.locked) {
      // same face towards the planet the whole way round
      this.mesh.rotation.y = -a;
    } else {
      this.mesh.rotation.y = wrapAngle(time / (this.config.rotationPeriod || 1));
    }
  }

  getWorldPosition(out) {
    const t = out || this._worldPos;
    this.mesh.getWorldPosition(t);
    return t;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// faint line showing a moons path, otherwise the small ones are hard to
// follow when the planet is moving
function moonOrbitLine(cfg) {
  const steps = 48;
  const inc = (cfg.inclination || 0) * DEG2RAD;

  const pts = [];

  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TWO_PI;
    const x = Math.cos(a) * cfg.orbitRadius;
    const zFlat = Math.sin(a) * cfg.orbitRadius;

    pts.push(new THREE.Vector3(
      x,
      zFlat * Math.sin(inc),
      zFlat * Math.cos(inc)
    ));
  }

  const geo = new THREE.BufferGeometry().setFromPoints(pts);

  const mat = new THREE.LineBasicMaterial({
    color: 0x6688aa,
    transparent: true,
    opacity: 0.22
  });

  const line = new THREE.Line(geo, mat);
  line.userData.pickable = false;

  return line;
}

export function attachMoons(planet) {
  const list = planet.config.moons;

  if (!list || list.length === 0) {
    return;
  }

  for (let i = 0; i < list.length; i++) {
    const cfg = list[i];
    const moon = new Moon(cfg, planet);

    // on the root, not the tilt group. a moons orbit is not tied to the
    // planets axial tilt
    planet.root.add(moon.mesh);
    planet.root.add(moonOrbitLine(cfg));

    planet.moons.push(moon);
  }
}
