import * as THREE from 'three';
import { bus, EV } from '../util/events.js';
import { clamp01 } from '../util/mathx.js';

// a station in orbit you dock with to repair, refuel and sell ore.
// docking needs you to be close, slow and roughly lined up, which gives
// the flight model something to do besides combat.

const DOCK_RANGE = 5.5;
const DOCK_SPEED = 5.0;
const DOCK_HOLD = 1.2;

export class Station {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;
    this.name = o.name || 'Ceres Depot';

    // it orbits too, otherwise it ends up inside a planet
    this.orbitRadius = o.orbitRadius || 12.6;
    this.orbitSpeed = o.orbitSpeed || 0.011;
    this.phase = o.phase || 2.2;
    this.height = o.height || 1.4;

    this.radius = 2.2;
    this.dockRange = o.dockRange || DOCK_RANGE;

    this.docked = false;
    this.dockHold = 0;
    this.inRange = false;

    // services
    this.repairPerCredit = 1.4;
    this.fuelPerCredit = 2.2;

    this._tmp = new THREE.Vector3();
    this._toShip = new THREE.Vector3();

    this._build();
  }

  _build() {
    this.root = new THREE.Group();
    this.root.name = 'station';

    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x9aa4ae,
      roughness: 0.55,
      metalness: 0.7
    });

    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x4e565e,
      roughness: 0.6,
      metalness: 0.5
    });

    // central spindle
    const spine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 3.0, 12),
      hullMat
    );
    this.root.add(spine);

    // habitation ring, the recognisable bit
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.7, 0.33, 12, 36),
      hullMat
    );
    ring.rotation.x = Math.PI / 2;
    this.root.add(ring);
    this.ring = ring;

    // spokes joining ring to spindle
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;

      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 0.14, 0.14),
        darkMat
      );

      spoke.position.set(Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85);
      spoke.rotation.y = -a;

      this.root.add(spoke);
    }

    // solar panels
    const panelMat = new THREE.MeshStandardMaterial({
      color: 0x24364f,
      roughness: 0.3,
      metalness: 0.4,
      emissive: 0x060d18
    });

    for (let i = 0; i < 2; i++) {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 1.1, 2.6),
        panelMat
      );

      panel.position.y = i === 0 ? 1.8 : -1.8;
      this.root.add(panel);
    }

    // the docking collar you have to approach, marked so it is obvious
    this.pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.9, 0.3, 14),
      darkMat
    );
    this.pad.position.y = 1.65;
    this.root.add(this.pad);

    this.padRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.07, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x5ee0a0 })
    );
    this.padRing.rotation.x = Math.PI / 2;
    this.padRing.position.y = 1.82;
    this.root.add(this.padRing);

    // beacons
    this.beacons = [];

    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff5544 })
      );

      const a = (i / 3) * Math.PI * 2;
      b.position.set(Math.cos(a) * 1.7, 0.42, Math.sin(a) * 1.7);

      this.root.add(b);
      this.beacons.push(b);
    }

    this.light = new THREE.PointLight(0x9fe6ff, 0.8, 12);
    this.root.add(this.light);

    // whole station is clickable so you can target it from the chart
    this.pad.userData.pickable = false;
    spine.userData.pickable = false;

    this.scene.add(this.root);
  }

  getWorldPosition(out) {
    const v = out || this._tmp;
    return v.copy(this.root.position);
  }

  // same parametric orbit idea as the planets
  update(dt, time, ship) {
    const a = this.phase + this.orbitSpeed * time;

    this.root.position.set(
      Math.cos(a) * this.orbitRadius,
      this.height,
      Math.sin(a) * this.orbitRadius
    );

    this.ring.rotation.z += 0.22 * dt;
    this.root.rotation.y = a * 0.4;

    // beacons blink out of phase
    const t = performance.now() * 0.002;

    for (let i = 0; i < this.beacons.length; i++) {
      const on = Math.sin(t + i * 2.1) > 0.3;
      this.beacons[i].visible = on;
    }

    if (ship) {
      this._checkDocking(dt, ship);
    }
  }

  distanceTo(point) {
    return this.root.position.distanceTo(point) - this.radius;
  }

  // you have to be close and slow, and stay that way for a moment
  canDock(ship) {
    const dist = this.distanceTo(ship.root.position);

    if (dist > this.dockRange) {
      return { ok: false, reason: 'too far', distance: dist };
    }

    if (ship.speed() > DOCK_SPEED) {
      return { ok: false, reason: 'too fast', distance: dist };
    }

    return { ok: true, reason: 'clear', distance: dist };
  }

  _checkDocking(dt, ship) {
    const check = this.canDock(ship);

    this.inRange = check.distance <= this.dockRange;

    // pad turns green when youre cleared to dock
    this.padRing.material.color.setHex(check.ok ? 0x5ee0a0 : 0xffaa55);

    if (this.docked) {
      return;
    }

    if (check.ok) {
      this.dockHold += dt;

      if (this.dockHold >= DOCK_HOLD) {
        this.dock(ship);
      }
    } else {
      this.dockHold = 0;
    }
  }

  dockProgress() {
    return clamp01(this.dockHold / DOCK_HOLD);
  }

  dock(ship) {
    if (this.docked) {
      return false;
    }

    this.docked = true;
    this.dockHold = 0;

    // stop dead, otherwise you drift out of the station menu
    ship.velocity.set(0, 0, 0);

    bus.emit(EV.DOCKED, { station: this });

    return true;
  }

  undock(ship) {
    if (!this.docked) {
      return false;
    }

    this.docked = false;
    this.dockHold = 0;

    // shove the ship clear so it does not instantly re-dock
    if (ship) {
      const away = new THREE.Vector3()
        .copy(ship.root.position)
        .sub(this.root.position);

      if (away.lengthSq() < 1e-6) {
        away.set(0, 1, 0);
      }

      away.normalize();

      ship.root.position.copy(this.root.position)
        .addScaledVector(away, this.dockRange + 2.5);

      ship.velocity.copy(away).multiplyScalar(4);
    }

    bus.emit(EV.UNDOCKED, { station: this });

    return true;
  }

  // ---- services ----

  repairCost(ship, shields) {
    const hullMissing = 100 - ship.hull;

    let cost = Math.ceil(hullMissing * this.repairPerCredit);

    if (shields) {
      const broken = shields.brokenList();
      cost += broken.length * 85;
    }

    return Math.max(0, cost);
  }

  refuelCost(ship) {
    return Math.max(0, Math.ceil((100 - ship.fuel) * this.fuelPerCredit));
  }

  performRepair(ship, shields) {
    ship.hull = 100;

    if (shields) {
      shields.repairAll();
    }
  }

  performRefuel(ship) {
    ship.fuel = 100;
  }
}
