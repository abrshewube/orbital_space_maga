import * as THREE from 'three';
import { Planet } from './Planet.js';

// takes a config object out of planets.json and gives back a mesh.
// the point of this is so main.js doesnt have to know anything about
// geometry or materials, it just asks for a planet.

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
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cfg.color),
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
  return new Planet(cfg, mesh);
}

export function makeSun(cfg) {
  const geo = new THREE.SphereGeometry(cfg.radius, 64, 64);

  // basic material on purpose. the sun is the light source so it should
  // not be shaded by anything
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.color)
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sun';
  mesh.userData.kind = 'star';
  mesh.userData.pickable = true;
  mesh.userData.config = cfg;

  return mesh;
}
