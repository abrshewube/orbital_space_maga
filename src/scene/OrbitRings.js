import * as THREE from 'three';
import { orbitPathPoints } from '../physics/orbital.js';

// draws the path each planet follows so you can see the shape of the
// orbits even when the planet is on the far side of the sun.

const SEGMENTS = 256;

export class OrbitRings {

  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'orbit-rings';
    this.scene.add(this.group);

    this.rings = {};
    this.visible = true;
  }

  addFor(cfg) {
    const pts = orbitPathPoints(cfg, SEGMENTS);

    const positions = new Float32Array(pts.length * 3);
    for (let i = 0; i < pts.length; i++) {
      positions[i * 3] = pts[i].x;
      positions[i * 3 + 1] = pts[i].y;
      positions[i * 3 + 2] = pts[i].z;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(cfg.color),
      transparent: true,
      opacity: 0.35
    });

    const line = new THREE.Line(geo, mat);
    line.name = cfg.id + '-orbit';

    // dont want the raycaster picking these up when i click near one
    line.userData.pickable = false;

    this.group.add(line);
    this.rings[cfg.id] = line;

    return line;
  }

  setVisible(on) {
    this.visible = on;
    this.group.visible = on;
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }

  // brighten one ring, used when a planet is selected
  highlight(id) {
    const keys = Object.keys(this.rings);
    for (let i = 0; i < keys.length; i++) {
      const line = this.rings[keys[i]];
      line.material.opacity = keys[i] === id ? 0.9 : 0.35;
    }
  }

  clearHighlight() {
    const keys = Object.keys(this.rings);
    for (let i = 0; i < keys.length; i++) {
      this.rings[keys[i]].material.opacity = 0.35;
    }
  }

  dispose() {
    const keys = Object.keys(this.rings);
    for (let i = 0; i < keys.length; i++) {
      const line = this.rings[keys[i]];
      line.geometry.dispose();
      line.material.dispose();
    }
    this.rings = {};
    this.scene.remove(this.group);
  }
}
