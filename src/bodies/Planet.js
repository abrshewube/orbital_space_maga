import * as THREE from 'three';
import { ellipticalPosition, spinAngle, DEG2RAD } from '../physics/orbital.js';

// this exists because of a bug that took me ages to work out.
//
// i had the axial tilt as mesh.rotation.z and the daily spin as
// mesh.rotation.y, on the same object. three applies euler angles in
// XYZ order so the y spin happens BEFORE the z tilt gets applied, which
// means the planet spins around the straight up axis and the tilt just
// rotates the result. earth was wobbling like a dropped coin instead of
// spinning on a tilted axis.
//
// the fix is a group per transform:
//
//   root      -> moves along the orbit, never rotates
//     tilt    -> rotated once at setup, never touched again
//       mesh  -> spins on its own y, which is now the tilted y
//
// obvious in hindsight.

export class Planet {

  constructor(cfg, mesh) {
    this.config = cfg;
    this.id = cfg.id;
    this.name = cfg.name;

    this.root = new THREE.Group();
    this.root.name = cfg.id + '-root';

    this.tilt = new THREE.Group();
    this.tilt.name = cfg.id + '-tilt';

    this.mesh = mesh;

    this.tilt.add(this.mesh);
    this.root.add(this.tilt);

    // tilt is set once here and then left alone
    this.tilt.rotation.z = (cfg.axialTilt || 0) * DEG2RAD;

    // the mesh had the tilt baked in from the factory, undo that or it
    // gets applied twice
    this.mesh.rotation.set(0, 0, 0);

    this.radius = cfg.radius;
    this.orbitRadius = cfg.orbitRadius;

    // set by the moon system later if this planet has any
    this.moons = [];

    // the atmosphere shell, if it gets one
    this.atmosphere = null;

    // for the info panel / labels
    this.selected = false;
    this.hovered = false;

    this._worldPos = new THREE.Vector3();

    // back reference so the raycaster can get from a hit mesh to here
    this.mesh.userData.planet = this;
  }

  update(time) {
    ellipticalPosition(this.config, time, this.root.position);
    this.mesh.rotation.y = spinAngle(this.config.rotationPeriod, time);

    for (let i = 0; i < this.moons.length; i++) {
      this.moons[i].update(time);
    }
  }

  // world space position. the root is a direct child of the scene so
  // its local position IS world, but going through the matrix means this
  // still works if i ever nest things differently
  getWorldPosition(out) {
    const target = out || this._worldPos;
    this.root.getWorldPosition(target);
    return target;
  }

  // how far back the camera needs to sit to frame this planet nicely.
  // bigger planets need more room, and i want a bit of padding so the
  // thing isnt touching the edges of the screen
  framingDistance() {
    const r = this.radius;
    let d = r * 6.5;

    // moons push the useful framing distance out
    if (this.moons.length > 0) {
      let far = 0;
      for (let i = 0; i < this.moons.length; i++) {
        const mo = this.moons[i].config.orbitRadius || 0;
        if (mo > far) {
          far = mo;
        }
      }
      const moonFrame = far * 2.6;
      if (moonFrame > d) {
        d = moonFrame;
      }
    }

    // dont let it get so close you clip through the surface
    if (d < r * 2.2) {
      d = r * 2.2;
    }

    return d;
  }

  setHovered(on) {
    if (this.hovered === on) {
      return;
    }
    this.hovered = on;
    this._refreshMaterial();
  }

  setSelected(on) {
    if (this.selected === on) {
      return;
    }
    this.selected = on;
    this._refreshMaterial();
  }

  // hover and select both brighten the planet a bit. select wins.
  _refreshMaterial() {
    const mat = this.mesh.material;
    if (!mat) {
      return;
    }

    if (!this._baseEmissive) {
      this._baseEmissive = mat.emissive ? mat.emissive.clone() : new THREE.Color(0, 0, 0);
    }

    if (this.selected) {
      mat.emissive = new THREE.Color(this.config.color).multiplyScalar(0.35);
    } else if (this.hovered) {
      mat.emissive = new THREE.Color(this.config.color).multiplyScalar(0.18);
    } else {
      mat.emissive = this._baseEmissive.clone();
    }

    mat.needsUpdate = true;
  }

  setVisible(on) {
    this.root.visible = on;
  }

  // used by the picker. returns every mesh belonging to this planet
  // including moons, because clicking a moon should select something
  pickTargets() {
    const out = [this.mesh];
    for (let i = 0; i < this.moons.length; i++) {
      out.push(this.moons[i].mesh);
    }
    return out;
  }

  dispose() {
    if (this.mesh.geometry) {
      this.mesh.geometry.dispose();
    }
    if (this.mesh.material) {
      this.mesh.material.dispose();
    }
    for (let i = 0; i < this.moons.length; i++) {
      this.moons[i].dispose();
    }
  }
}
