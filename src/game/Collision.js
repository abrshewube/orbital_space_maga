import * as THREE from 'three';

// sphere vs sphere, nothing fancier. everything here is round enough.

const BOUNCE = 0.45;
const DAMAGE_PER_SPEED = 2.2;
const MIN_DAMAGE_SPEED = 3.0;

export class CollisionSystem {

  constructor(ship, belt, planets, sun) {
    this.ship = ship;
    this.belt = belt;
    this.planets = planets;
    this.sun = sun;

    // damage goes through here so shields get a say
    this.applyDamage = null;
    this.enabled = true;

    this.onAsteroidHit = null;
    this.onPlanetHit = null;
    this.onSunHit = null;

    this._shipPos = new THREE.Vector3();
    this._other = new THREE.Vector3();
    this._normal = new THREE.Vector3();
    this._nearby = [];

    // dont re-hit the same rock every frame while youre scraping along it
    this._cooldown = 0;
  }

  update(dt, time) {
    if (!this.ship.alive || !this.enabled) {
      return;
    }

    if (this._cooldown > 0) {
      this._cooldown -= dt;
    }

    this.ship.getPosition(this._shipPos);

    this._checkBelt(time);
    this._checkPlanets();
    this._checkSun();
  }

  _checkBelt(time) {
    const found = this.belt.near(this._shipPos, 1.2, time, this._nearby);

    for (let i = 0; i < found.length; i++) {
      const idx = found[i];

      this.belt.worldPosition(idx, time, this._other);

      const dist = this._shipPos.distanceTo(this._other);

      // the shared geometry is a unit sphere, the real size is the
      // per instance scale. was colliding with invisible 1 unit rocks
      const limit = this.ship.radius + this.belt.getRadius(idx);

      if (dist < limit) {
        this._resolve(this._other, limit, dist);

        if (this._cooldown <= 0) {
          const dmg = this._impactDamage();
          if (dmg > 0) {
            this._hurt(dmg, 'asteroid');
            this._cooldown = 0.35;

            if (this.onAsteroidHit) {
              this.onAsteroidHit(idx, dmg);
            }
          }
        }

        return;
      }
    }
  }

  _checkPlanets() {
    for (let i = 0; i < this.planets.length; i++) {
      const p = this.planets[i];

      p.getWorldPosition(this._other);

      const dist = this._shipPos.distanceTo(this._other);
      const limit = this.ship.radius + p.radius;

      if (dist < limit) {
        this._resolve(this._other, limit, dist);

        if (this._cooldown <= 0) {
          const dmg = this._impactDamage() * 1.5;
          if (dmg > 0) {
            this._hurt(dmg, 'planet');
            this._cooldown = 0.5;
          }

          if (this.onPlanetHit) {
            this.onPlanetHit(p, dmg);
          }
        }

        return;
      }
    }
  }

  _checkSun() {
    if (!this.sun) {
      return;
    }

    const dist = this._shipPos.length();
    const limit = this.sun.geometry.parameters.radius + this.ship.radius;

    // the sun is not survivable, no bounce
    if (dist < limit) {
      this._hurt(1000, 'sun');

      if (this.onSunHit) {
        this.onSunHit();
      }
    }
  }

  // push the ship back out and reflect some velocity
  _resolve(otherPos, limit, dist) {
    this._normal.copy(this._shipPos).sub(otherPos);

    if (this._normal.lengthSq() < 1e-8) {
      // dead centre, shove it anywhere
      this._normal.set(0, 1, 0);
    }

    this._normal.normalize();

    const push = limit - dist + 0.001;

    this.ship.root.position.addScaledVector(this._normal, push);

    const into = this.ship.velocity.dot(this._normal);

    if (into < 0) {
      this.ship.velocity.addScaledVector(this._normal, -into * (1 + BOUNCE));
    }
  }

  // shields first if a handler is wired, otherwise straight to hull
  _hurt(amount, source) {
    if (this.applyDamage) {
      this.applyDamage(amount, this._normal, source);
    } else {
      this.ship.damage(amount, source);
    }
  }

  _impactDamage() {
    const speed = this.ship.speed();

    if (speed < MIN_DAMAGE_SPEED) {
      return 0;
    }

    return (speed - MIN_DAMAGE_SPEED) * DAMAGE_PER_SPEED;
  }
}
