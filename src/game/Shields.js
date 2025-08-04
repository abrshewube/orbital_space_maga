import * as THREE from 'three';
import { clamp01, damp } from '../util/mathx.js';
import { bus, EV } from '../util/events.js';

// shields soak damage before the hull and recharge after a delay. once
// they are down, hits start breaking individual subsystems, which is
// more interesting than a single hull number going down.

const SUBSYSTEMS = [
  { id: 'engine', name: 'engine', hp: 40 },
  { id: 'weapons', name: 'weapons', hp: 35 },
  { id: 'scanner', name: 'scanner', hp: 25 },
  { id: 'cargo', name: 'cargo bay', hp: 30 }
];

export class ShieldSystem {

  constructor(ship, opts) {
    const o = opts || {};

    this.ship = ship;

    this.max = o.max === undefined ? 60 : o.max;
    this.value = this.max;

    // nothing recharges until this long after the last hit
    this.rechargeDelay = o.rechargeDelay || 4.0;
    this.rechargeRate = o.rechargeRate || 9.0;

    this.sinceHit = this.rechargeDelay;
    this.down = false;

    // how much of a hit gets through even at full shields
    this.bleedThrough = o.bleedThrough || 0.12;

    this.subsystems = {};
    this._resetSubsystems();

    this._makeBubble();
  }

  _resetSubsystems() {
    for (let i = 0; i < SUBSYSTEMS.length; i++) {
      const def = SUBSYSTEMS[i];

      this.subsystems[def.id] = {
        id: def.id,
        name: def.name,
        max: def.hp,
        hp: def.hp,
        broken: false
      };
    }
  }

  // a faint sphere that flashes where it gets hit
  _makeBubble() {
    const geo = new THREE.SphereGeometry(1.25, 20, 16);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x6fc9ff) },
        uHit: { value: 0 },
        uHitDir: { value: new THREE.Vector3(0, 0, 1) },
        uLevel: { value: 1 }
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uHit;
        uniform float uLevel;
        uniform vec3 uHitDir;

        varying vec3 vNormal;
        varying vec3 vViewDir;

        void main() {
          float rim = 1.0 - abs(dot(vNormal, vViewDir));
          rim = pow(rim, 2.6);

          // brighten the patch facing the direction the hit came from
          float patch = max(0.0, dot(normalize(vNormal), normalize(uHitDir)));
          patch = pow(patch, 6.0) * uHit;

          float a = rim * 0.35 * uLevel + patch * 0.8;

          gl_FragColor = vec4(uColor, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide
    });

    this.bubble = new THREE.Mesh(geo, mat);
    this.bubble.userData.pickable = false;
    this.bubble.visible = false;

    this.ship.root.add(this.bubble);

    this._hitFlash = 0;
  }

  percent() {
    if (this.max <= 0) {
      return 0;
    }
    return clamp01(this.value / this.max);
  }

  isUp() {
    return this.value > 0.5;
  }

  setMax(n) {
    const wasFull = this.value >= this.max - 0.01;

    this.max = n;

    if (wasFull) {
      this.value = n;
    } else {
      this.value = Math.min(this.value, n);
    }
  }

  // returns how much damage should reach the hull
  absorb(amount, fromDirection) {
    this.sinceHit = 0;

    this._hitFlash = 1;

    if (fromDirection) {
      this.bubble.material.uniforms.uHitDir.value
        .copy(fromDirection)
        .normalize();
    }

    if (!this.isUp()) {
      // shields already gone, the hull and a subsystem take it
      this._damageRandomSubsystem(amount);
      return amount;
    }

    const through = amount * this.bleedThrough;
    const soaked = amount - through;

    this.value -= soaked;

    if (this.value <= 0) {
      const overflow = -this.value;
      this.value = 0;
      this.down = true;

      bus.emit(EV.SHIELD_DOWN, {});

      return through + overflow;
    }

    return through;
  }

  // picks a working subsystem, weighted so the big ones get hit more
  _damageRandomSubsystem(amount) {
    const live = [];

    const keys = Object.keys(this.subsystems);

    for (let i = 0; i < keys.length; i++) {
      const s = this.subsystems[keys[i]];

      if (!s.broken) {
        live.push(s);
      }
    }

    if (live.length === 0) {
      return;
    }

    const target = live[Math.floor(Math.random() * live.length)];

    target.hp -= amount;

    if (target.hp <= 0) {
      target.hp = 0;
      target.broken = true;

      bus.emit(EV.SUBSYSTEM_HIT, { id: target.id, name: target.name, broken: true });
    }
  }

  isBroken(id) {
    const s = this.subsystems[id];
    return s ? s.broken : false;
  }

  // 1 when fine, 0 when broken, used to scale engine power and so on
  efficiency(id) {
    const s = this.subsystems[id];

    if (!s) {
      return 1;
    }

    if (s.broken) {
      return 0;
    }

    // degrades as it takes damage, not just at zero
    return 0.45 + 0.55 * (s.hp / s.max);
  }

  repairSubsystem(id, amount) {
    const s = this.subsystems[id];

    if (!s) {
      return false;
    }

    s.hp = Math.min(s.max, s.hp + amount);

    if (s.hp > 0) {
      s.broken = false;
    }

    return true;
  }

  repairAll() {
    this._resetSubsystems();
    this.value = this.max;
    this.down = false;
  }

  brokenList() {
    const out = [];
    const keys = Object.keys(this.subsystems);

    for (let i = 0; i < keys.length; i++) {
      const s = this.subsystems[keys[i]];

      if (s.broken) {
        out.push(s);
      }
    }

    return out;
  }

  update(dt) {
    this.sinceHit += dt;

    if (this.sinceHit > this.rechargeDelay && this.value < this.max) {
      this.value = Math.min(this.max, this.value + this.rechargeRate * dt);

      if (this.down && this.value > this.max * 0.25) {
        this.down = false;
        bus.emit(EV.SHIELD_UP, {});
      }
    }

    this._hitFlash = damp(this._hitFlash, 0, 5.5, dt);

    const level = this.percent();

    this.bubble.visible = level > 0.02 || this._hitFlash > 0.02;

    if (this.bubble.visible) {
      const u = this.bubble.material.uniforms;
      u.uHit.value = this._hitFlash;
      u.uLevel.value = level;

      // scale with the ship so it still wraps it after upgrades
      const r = this.ship.radius * 2.4;
      this.bubble.scale.setScalar(r);
    }
  }

  reset() {
    this.value = this.max;
    this.sinceHit = this.rechargeDelay;
    this.down = false;
    this._hitFlash = 0;
    this._resetSubsystems();
  }
}

export { SUBSYSTEMS };
