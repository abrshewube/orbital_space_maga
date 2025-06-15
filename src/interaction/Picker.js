import * as THREE from 'three';

// clicking on planets.
//
// the fiddly part isnt the raycast, its that orbitcontrols also wants
// the mouse. if you drag to rotate the camera and happen to let go over
// a planet, thats a click as far as the dom is concerned and the camera
// flies off to mars. so i track where the pointer went down and only
// count it as a click if it hasnt moved much.

const DRAG_SLOP = 6;      // pixels of movement still counts as a click
const CLICK_TIME = 400;   // ms, holding longer than this isnt a click either

export class Picker {

  constructor(camera, domElement) {
    this.camera = camera;
    this.dom = domElement;

    this.raycaster = new THREE.Raycaster();

    // normalised device coords, -1..1 both axes
    this.pointer = new THREE.Vector2();

    // meshes we care about. keeping our own list instead of raycasting
    // the whole scene, because the orbit ring tubes are big fat targets
    // that sit right where you want to click
    this.targets = [];

    this.onSelect = null;
    this.onMissed = null;

    this._downX = 0;
    this._downY = 0;
    this._downAt = 0;
    this._dragging = false;

    this._onDown = this._handleDown.bind(this);
    this._onUp = this._handleUp.bind(this);
    this._onMove = this._handleMove.bind(this);

    this.dom.addEventListener('pointerdown', this._onDown);
    this.dom.addEventListener('pointerup', this._onUp);
    this.dom.addEventListener('pointermove', this._onMove);
  }

  add(mesh) {
    if (this.targets.indexOf(mesh) === -1) {
      this.targets.push(mesh);
    }
  }

  addAll(meshes) {
    for (let i = 0; i < meshes.length; i++) {
      this.add(meshes[i]);
    }
  }

  remove(mesh) {
    const i = this.targets.indexOf(mesh);
    if (i !== -1) {
      this.targets.splice(i, 1);
    }
  }

  clear() {
    this.targets = [];
  }

  _handleDown(ev) {
    this._downX = ev.clientX;
    this._downY = ev.clientY;
    this._downAt = performance.now();
    this._dragging = false;
  }

  _handleMove(ev) {
    if (this._downAt === 0) {
      return;
    }

    const dx = ev.clientX - this._downX;
    const dy = ev.clientY - this._downY;

    if (Math.sqrt(dx * dx + dy * dy) > DRAG_SLOP) {
      this._dragging = true;
    }
  }

  _handleUp(ev) {
    const held = performance.now() - this._downAt;

    this._downAt = 0;

    if (this._dragging) {
      return;
    }

    if (held > CLICK_TIME) {
      return;
    }

    // middle / right click shouldnt select
    if (ev.button !== 0) {
      return;
    }

    this._updatePointer(ev);

    const hit = this.pick();

    if (hit) {
      if (this.onSelect) {
        this.onSelect(hit.object, hit);
      }
    } else {
      if (this.onMissed) {
        this.onMissed();
      }
    }
  }

  _updatePointer(ev) {
    const rect = this.dom.getBoundingClientRect();

    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  // closest hit, or null
  pick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(this.targets, false);

    if (hits.length === 0) {
      return null;
    }

    // intersectObjects sorts by distance already, but skip anything
    // that has opted out
    for (let i = 0; i < hits.length; i++) {
      const obj = hits[i].object;
      if (obj.userData.pickable === false) {
        continue;
      }
      return hits[i];
    }

    return null;
  }

  dispose() {
    this.dom.removeEventListener('pointerdown', this._onDown);
    this.dom.removeEventListener('pointerup', this._onUp);
    this.dom.removeEventListener('pointermove', this._onMove);
    this.targets = [];
  }
}
