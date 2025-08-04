// weapon definitions. the gun used to be four constants at the top of
// Weapons.js, now there are several and you switch between them, so
// they live here as data.

export const WEAPONS = [
  {
    id: 'pulse',
    name: 'pulse laser',
    kind: 'projectile',
    damage: 1,
    droneDamage: 8,
    speed: 60,
    cooldown: 0.14,
    life: 2.2,
    heatPerShot: 0.055,
    energyPerShot: 0,
    spread: 0,
    shotsPerFire: 1,
    color: 0x8ef0ff,
    size: 0.035,
    description: 'standard. fast, cheap, not very hard hitting.'
  },
  {
    id: 'cannon',
    name: 'mass cannon',
    kind: 'projectile',
    damage: 3,
    droneDamage: 22,
    speed: 44,
    cooldown: 0.52,
    life: 2.6,
    heatPerShot: 0.17,
    energyPerShot: 0,
    spread: 0.004,
    shotsPerFire: 1,
    color: 0xffd27a,
    size: 0.07,
    knockback: 2.4,
    description: 'slow and heavy. breaks big rocks in one hit.'
  },
  {
    id: 'scatter',
    name: 'scattergun',
    kind: 'projectile',
    damage: 1,
    droneDamage: 5,
    speed: 48,
    cooldown: 0.62,
    life: 0.9,
    heatPerShot: 0.2,
    energyPerShot: 0,
    spread: 0.075,
    shotsPerFire: 6,
    color: 0xffa65e,
    size: 0.03,
    description: 'six pellets, short range. brutal up close.'
  },
  {
    id: 'beam',
    name: 'mining beam',
    kind: 'beam',
    damage: 0,
    droneDamage: 11,
    dps: 14,
    range: 13,
    cooldown: 0,
    heatPerSecond: 0.42,
    energyPerSecond: 7,
    color: 0x9dff8e,
    miningMultiplier: 1,
    description: 'continuous. the only thing that extracts ore.'
  },
  {
    id: 'missile',
    name: 'seeker missile',
    kind: 'missile',
    damage: 6,
    droneDamage: 48,
    speed: 26,
    turnRate: 2.1,
    cooldown: 1.35,
    life: 7.0,
    heatPerShot: 0.1,
    ammoPerShot: 1,
    blastRadius: 3.2,
    color: 0xff8f6b,
    description: 'locks the nearest target. limited ammo.'
  }
];

const BY_ID = {};

for (let i = 0; i < WEAPONS.length; i++) {
  BY_ID[WEAPONS[i].id] = WEAPONS[i];
}

export function weaponById(id) {
  return BY_ID[id] || WEAPONS[0];
}

// heat. firing builds it, it bleeds off, and at 1.0 the gun locks out
// until it has cooled a fair way back down. stops you holding the
// trigger forever without an ammo count on everything.
export class HeatSink {

  constructor(opts) {
    const o = opts || {};

    this.value = 0;
    this.coolRate = o.coolRate || 0.34;
    this.lockThreshold = o.lockThreshold || 1.0;
    this.releaseAt = o.releaseAt || 0.55;
    this.locked = false;

    // no cooling at all for a moment after firing
    this.coolDelay = o.coolDelay || 0.35;
    this._sinceShot = this.coolDelay;
  }

  add(n) {
    this.value += n;
    this._sinceShot = 0;

    if (this.value >= this.lockThreshold) {
      this.value = this.lockThreshold;
      this.locked = true;
      return true;
    }

    return false;
  }

  update(dt) {
    this._sinceShot += dt;

    if (this._sinceShot < this.coolDelay) {
      return;
    }

    if (this.value > 0) {
      // vents faster when it is really hot
      const rate = this.coolRate * (1 + this.value * 0.8);
      this.value = Math.max(0, this.value - rate * dt);
    }

    if (this.locked && this.value <= this.releaseAt) {
      this.locked = false;
    }
  }

  ready() {
    return !this.locked;
  }

  percent() {
    return Math.min(1, this.value / this.lockThreshold);
  }

  reset() {
    this.value = 0;
    this.locked = false;
    this._sinceShot = this.coolDelay;
  }
}

// energy pool for the beam. recharges unless youre draining it.
export class EnergyCell {

  constructor(opts) {
    const o = opts || {};

    this.max = o.max || 100;
    this.value = this.max;
    this.rechargeRate = o.rechargeRate || 16;
    this.rechargeDelay = o.rechargeDelay || 0.6;

    this._sinceUse = this.rechargeDelay;
  }

  setMax(n) {
    const full = this.value >= this.max - 0.01;
    this.max = n;
    this.value = full ? n : Math.min(this.value, n);
  }

  has(n) {
    return this.value >= n;
  }

  drain(n) {
    if (this.value < n) {
      return false;
    }

    this.value -= n;
    this._sinceUse = 0;

    return true;
  }

  update(dt) {
    this._sinceUse += dt;

    if (this._sinceUse < this.rechargeDelay) {
      return;
    }

    if (this.value < this.max) {
      this.value = Math.min(this.max, this.value + this.rechargeRate * dt);
    }
  }

  percent() {
    return this.max > 0 ? this.value / this.max : 0;
  }

  refill() {
    this.value = this.max;
  }
}

// which weapons you own and which is selected
export class Loadout {

  constructor() {
    // the beam comes as standard, otherwise you cannot mine and so you
    // cannot earn credits to buy anything
    this.owned = ['pulse', 'beam'];
    this.index = 0;

    this.ammo = { missile: 0 };
    this.maxAmmo = { missile: 12 };
  }

  current() {
    return weaponById(this.owned[this.index]);
  }

  currentId() {
    return this.owned[this.index];
  }

  own(id) {
    if (this.owned.indexOf(id) === -1) {
      this.owned.push(id);
      return true;
    }
    return false;
  }

  has(id) {
    return this.owned.indexOf(id) !== -1;
  }

  next() {
    this.index = (this.index + 1) % this.owned.length;
    return this.current();
  }

  prev() {
    this.index = (this.index - 1 + this.owned.length) % this.owned.length;
    return this.current();
  }

  selectIndex(i) {
    if (i >= 0 && i < this.owned.length) {
      this.index = i;
      return true;
    }
    return false;
  }

  selectById(id) {
    const i = this.owned.indexOf(id);

    if (i === -1) {
      return false;
    }

    this.index = i;
    return true;
  }

  ammoFor(id) {
    if (this.ammo[id] === undefined) {
      return Infinity;
    }
    return this.ammo[id];
  }

  addAmmo(id, n) {
    if (this.ammo[id] === undefined) {
      return false;
    }

    const cap = this.maxAmmo[id] || 0;
    this.ammo[id] = Math.min(cap, this.ammo[id] + n);

    return true;
  }

  useAmmo(id, n) {
    if (this.ammo[id] === undefined) {
      return true;
    }

    const need = n || 1;

    if (this.ammo[id] < need) {
      return false;
    }

    this.ammo[id] -= need;
    return true;
  }

  refillAmmo() {
    const keys = Object.keys(this.ammo);

    for (let i = 0; i < keys.length; i++) {
      this.ammo[keys[i]] = this.maxAmmo[keys[i]] || 0;
    }
  }

  reset() {
    this.index = 0;
  }
}
