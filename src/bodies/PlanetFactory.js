import * as THREE from 'three';
import { Planet } from './Planet.js';
import { makeAtmosphere } from '../shaders/atmosphere.js';
import { makeSunMaterial } from '../shaders/sunSurface.js';
import { planetTexture } from '../util/textures.js';
import { makeRings } from './RingSystem.js';
import { attachMoons } from './MoonSystem.js';

// config object in, mesh out. main.js knows nothing about geometry.

const DEG = Math.PI / 180;

// how many segments to use. big planets get more because you can see
// the faceting on them when you fly close
function segmentsFor(radius) {
  if (radius > 1.0) return 48;
  if (radius > 0.5) return 36;
  return 28;
}

export function makePlanet(cfg) {
  const segs = segmentsFor(cfg.radius);

  const geo = new THREE.SphereGeometry(cfg.radius, segs, segs);

  const tex = planetTexture(cfg);

  const mat = new THREE.MeshStandardMaterial({
    // white when theres a map or the colour tints it twice
    color: tex ? 0xffffff : new THREE.Color(cfg.color),
    map: tex,
    roughness: 0.85,
    metalness: 0.0
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = cfg.id;

  // the tilt goes on the mesh itself, not on the orbit pivot, otherwise
  // the whole orbit gets tilted which is not what i want
  mesh.rotation.z = (cfg.axialTilt || 0) * DEG;

  mesh.userData.config = cfg;
  mesh.userData.kind = 'planet';
  mesh.userData.pickable = true;

  return mesh;
}

// what main.js actually asks for now. wraps the mesh in a Planet so the
// tilt and the spin stop fighting each other
export function makePlanetBody(cfg) {
  const mesh = makePlanet(cfg);
  const planet = new Planet(cfg, mesh);

  const atmo = makeAtmosphere(cfg);

  if (atmo) {
    // on the tilt group, not the mesh, so it doesnt spin with the surface
    planet.tilt.add(atmo);
    planet.atmosphere = atmo;
  }

  const rings = makeRings(cfg);

  if (rings) {
    // rings follow the tilt, thats the whole reason saturn looks the way
    // it does from here
    planet.tilt.add(rings);
    planet.rings = rings;
  }

  attachMoons(planet);

  return planet;
}

export function makeSun(cfg) {
  const geo = new THREE.SphereGeometry(cfg.radius, 64, 64);

  const mesh = new THREE.Mesh(geo, makeSunMaterial(cfg));
  mesh.name = 'sun';
  mesh.userData.kind = 'star';
  mesh.userData.pickable = true;
  mesh.userData.config = cfg;

  return mesh;
}
