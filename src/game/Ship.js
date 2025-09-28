import * as THREE from 'three';

// the player. no model file, just a few primitives welded together.

const MAX_HULL = 100;
const MAX_FUEL = 100;

export class Ship {

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'ship';

    this.velocity = new THREE.Vector3();
    this.thrust = 0;

    // hull upgrades raise the cap, so it is not a constant any more
    this.hullMax = MAX_HULL;
    this.hull = MAX_HULL;
    this.fuel = MAX_FUEL;
    this.alive = true;

    this.radius = 0.5;

    // set by whatever killed you, for the death screen
    this.lastDamageSource = '';

    this._build();
  }

  _build() {
    const body = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 1.1, 10),
      new THREE.MeshStandardMaterial({ color: 0xcfd6e0, roughness: 0.4, metalness: 0.6 })
    );
    // cone points up by default, we fly down -z
    body.rotation.x = -Math.PI / 2;
    this.root.add(body);

    const wingGeo = new THREE.BoxGeometry(1.0, 0.05, 0.3);
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x8c99aa,
      roughness: 0.5,
      metalness: 0.5
    });

    const wings = new THREE.Mesh(wingGeo, wingMat);
    wings.position.z = 0.15;
    this.root.add(wings);

    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.3, 0.25),
      wingMat
    );
    fin.position.set(0, 0.14, 0.25);
    this.root.add(fin);

    // engine glow, scaled by throttle
    this.exhaust = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.5, 8),
      new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.8 })
    );
    this.exhaust.rotation.x = Math.PI / 2;
    this.exhaust.position.z = 0.65;
    this.root.add(this.exhaust);

    this.cockpitLight = new THREE.PointLight(0x88bbff, 0.6, 6);
    this.root.add(this.cockpitLight);
  }

  getPosition(out) {
    return this.root.getWorldPosition(out || new THREE.Vector3());
  }

  // -z in ship space is forward
  getForward(out) {
    const v = out || new THREE.Vector3();
    v.set(0, 0, -1).applyQuaternion(this.root.quaternion);
    return v;
  }

  damage(amount, source) {
    if (!this.alive) {
      return;
    }

    if (source) {
      this.lastDamageSource = source;
    }

    this.hull -= amount;

    if (this.hull <= 0) {
      this.hull = 0;
      this.alive = false;
    }
  }

  repair(amount) {
    this.hull = Math.min(this.hullMax, this.hull + amount);
  }

  refuel(amount) {
    this.fuel = Math.min(MAX_FUEL, this.fuel + amount);
  }

  burnFuel(amount) {
    this.fuel = Math.max(0, this.fuel - amount);
    return this.fuel > 0;
  }

  hullPercent() {
    return this.hullMax > 0 ? this.hull / this.hullMax : 0;
  }

  fuelPercent() {
    return this.fuel / MAX_FUEL;
  }

  speed() {
    return this.velocity.length();
  }

  respawn(position) {
    this.hull = this.hullMax;
    this.fuel = MAX_FUEL;
    this.alive = true;
    this.velocity.set(0, 0, 0);
    this.thrust = 0;

    if (position) {
      this.root.position.copy(position);
    }

    this.root.quaternion.identity();
  }

  update() {
    // exhaust follows the throttle
    const t = Math.max(0, this.thrust);
    this.exhaust.scale.set(1, 0.4 + t * 1.6, 1);
    this.exhaust.material.opacity = 0.2 + t * 0.7;
    this.cockpitLight.intensity = 0.3 + t * 0.8;
  }
}
