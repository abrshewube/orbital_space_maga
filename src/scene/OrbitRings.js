import * as THREE from 'three';
import { orbitPathPoints } from '../physics/orbital.js';

// draws the path each planet follows so you can see the shape of the
// orbits even when the planet is on the far side of the sun.
//
// second attempt at this. THREE.Line gives you a 1 pixel line that
// aliases horribly and flickers when you move the camera, and linewidth
// does nothing on windows because of how ANGLE handles it. so now the
// rings are actual geometry - a very thin tube swept along the orbit
// path. costs more but it looks like a solid ring instead of a dotted
// mess.
//
// kept the old line version in here behind a flag because the tubes are
// heavy if i ever want loads of bodies.

// was 256 + 3 radial. that is ~12k triangles just for the rings and it
// cost me a solid 15fps on the laptop. 128 looks identical unless you
// put your nose on an orbit
const SEGMENTS = 128;
const TUBE_RADIAL_SEGMENTS = 3;

// how thick the ring is in scene units. scaled by orbit size so the
// outer rings dont look like thread next to the inner ones
function tubeThickness(orbitRadius) {
  const t = orbitRadius * 0.0022;
  if (t < 0.008) return 0.008;
  if (t > 0.05) return 0.05;
  return t;
}

// fewer samples for the small inner orbits, they dont need 256 points
function segmentsFor(cfg) {
  const e = cfg.eccentricity || 0;

  let s = SEGMENTS;

  if (cfg.orbitRadius < 10) {
    s = 96;
  }

  // eccentric orbits need more samples or the pointy end goes faceted
  if (e > 0.08) {
    s = Math.round(s * 1.4);
  }

  return s;
}

export class OrbitRings {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'orbit-rings';
    this.scene.add(this.group);

    this.rings = {};
    this.visible = true;

    // 'tube' or 'line'
    this.mode = o.mode || 'tube';

    this.baseOpacity = o.baseOpacity === undefined ? 0.28 : o.baseOpacity;
    this.highlightOpacity = o.highlightOpacity === undefined ? 0.85 : o.highlightOpacity;
  }

  addFor(cfg) {
    const obj = this.mode === 'line' ? this._buildLine(cfg) : this._buildTube(cfg);

    obj.name = cfg.id + '-orbit';

    // the raycaster should never hit these. clicking an orbit ring and
    // getting nothing selected was confusing, and selecting the planet
    // from its ring felt wrong too
    obj.userData.pickable = false;
    obj.userData.isOrbitRing = true;
    obj.userData.planetId = cfg.id;

    // rings dont need to occlude anything
    obj.renderOrder = -1;

    this.group.add(obj);
    this.rings[cfg.id] = obj;

    return obj;
  }

  _pathCurve(cfg) {
    const pts = orbitPathPoints(cfg, segmentsFor(cfg));

    const vecs = [];
    for (let i = 0; i < pts.length; i++) {
      vecs.push(new THREE.Vector3(pts[i].x, pts[i].y, pts[i].z));
    }

    // CatmullRom with closed=true so the join at the start isnt visible.
    // tried closed=false first and there was a tiny gap you could see
    // if you looked for it
    return new THREE.CatmullRomCurve3(vecs, true, 'catmullrom', 0.0);
  }

  _buildTube(cfg) {
    const curve = this._pathCurve(cfg);

    const geo = new THREE.TubeGeometry(
      curve,
      segmentsFor(cfg),
      tubeThickness(cfg.orbitRadius),
      TUBE_RADIAL_SEGMENTS,
      true
    );

    // basic material, these should not be lit. a ring that goes dark on
    // the far side of the sun looks broken
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(cfg.color),
      transparent: true,
      opacity: this.baseOpacity,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    return new THREE.Mesh(geo, mat);
  }

  _buildLine(cfg) {
    const pts = orbitPathPoints(cfg, segmentsFor(cfg));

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
      opacity: this.baseOpacity + 0.1
    });

    return new THREE.Line(geo, mat);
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
      const obj = this.rings[keys[i]];
      const on = keys[i] === id;

      obj.material.opacity = on ? this.highlightOpacity : this.baseOpacity * 0.6;
    }
  }

  clearHighlight() {
    const keys = Object.keys(this.rings);
    for (let i = 0; i < keys.length; i++) {
      this.rings[keys[i]].material.opacity = this.baseOpacity;
    }
  }

  // fade the rings out as you get close to a planet, having a huge
  // bright ring cutting across the screen while youre looking at earth
  // is distracting
  fadeByDistance(cameraDistance) {
    if (!this.visible) {
      return;
    }

    let f = 1.0;

    if (cameraDistance < 8) {
      f = cameraDistance / 8;
    }

    if (f < 0.05) {
      f = 0.05;
    }

    const keys = Object.keys(this.rings);
    for (let i = 0; i < keys.length; i++) {
      this.rings[keys[i]].material.opacity = this.baseOpacity * f;
    }
  }

  dispose() {
    const keys = Object.keys(this.rings);

    for (let i = 0; i < keys.length; i++) {
      const obj = this.rings[keys[i]];
      obj.geometry.dispose();
      obj.material.dispose();
      this.group.remove(obj);
    }

    this.rings = {};
    this.scene.remove(this.group);
  }
}
