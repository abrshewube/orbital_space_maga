import { bus, EV } from '../util/events.js';
import { ORE_TYPES, oreById } from './Mining.js';
import { seededRandom, clamp } from '../util/mathx.js';

// the ore market. prices drift from a base and shift when you sell a
// lot of one thing, so dumping forty iron tanks the iron price and you
// learn to spread it out.

export class Market {

  constructor(opts) {
    const o = opts || {};

    this.seed = o.seed || 1337;

    // multiplier per ore, 1 is the base price
    this.modifiers = {};

    // how much one sale moves the price
    this.impact = o.impact || 0.012;

    // how fast it drifts back to normal, per sim day
    this.recovery = o.recovery || 0.04;

    this.demandSpikes = {};

    this._rand = seededRandom(this.seed);

    this.reset();
  }

  reset() {
    this.modifiers = {};
    this.demandSpikes = {};

    for (let i = 0; i < ORE_TYPES.length; i++) {
      const ore = ORE_TYPES[i];

      // start slightly off base so no two runs look the same
      this.modifiers[ore.id] = 0.85 + this._rand() * 0.3;
    }
  }

  priceOf(oreId) {
    const ore = oreById(oreId);
    const mod = this.modifiers[oreId] === undefined ? 1 : this.modifiers[oreId];
    const spike = this.demandSpikes[oreId] ? this.demandSpikes[oreId].bonus : 0;

    return Math.max(1, Math.round(ore.basePrice * (mod + spike)));
  }

  // what the whole hold is worth right now
  valueOf(cargo) {
    const list = cargo.list();
    let total = 0;

    for (let i = 0; i < list.length; i++) {
      total += this.priceOf(list[i].ore.id) * list[i].qty;
    }

    return total;
  }

  // 1 means base price, above means a good time to sell
  trendOf(oreId) {
    const mod = this.modifiers[oreId] === undefined ? 1 : this.modifiers[oreId];
    const spike = this.demandSpikes[oreId] ? this.demandSpikes[oreId].bonus : 0;

    return mod + spike;
  }

  trendLabel(oreId) {
    const t = this.trendOf(oreId);

    if (t > 1.25) return 'high demand';
    if (t > 1.05) return 'good';
    if (t > 0.9) return 'normal';
    if (t > 0.75) return 'low';
    return 'glut';
  }

  sell(cargo, oreId, qty) {
    const have = cargo.count(oreId);
    const n = Math.min(have, qty === undefined ? have : qty);

    if (n <= 0) {
      return { qty: 0, credits: 0 };
    }

    const unit = this.priceOf(oreId);
    const credits = unit * n;

    cargo.remove(oreId, n);

    // selling pushes the price down
    this.modifiers[oreId] = Math.max(
      0.35,
      this.modifiers[oreId] - this.impact * n);

    bus.emit(EV.TRADE, { ore: oreId, qty: n, credits: credits, unit: unit });

    return { qty: n, credits: credits, unit: unit };
  }

  sellAll(cargo) {
    const list = cargo.list();

    let credits = 0;
    let qty = 0;
    const lines = [];

    for (let i = 0; i < list.length; i++) {
      const result = this.sell(cargo, list[i].ore.id, list[i].qty);

      if (result.qty > 0) {
        credits += result.credits;
        qty += result.qty;

        lines.push({
          ore: list[i].ore,
          qty: result.qty,
          credits: result.credits
        });
      }
    }

    return { credits: credits, qty: qty, lines: lines };
  }

  // prices creep back towards base over time, and spikes expire
  update(simDays) {
    const keys = Object.keys(this.modifiers);

    for (let i = 0; i < keys.length; i++) {
      const id = keys[i];
      const m = this.modifiers[id];

      if (m < 1) {
        this.modifiers[id] = Math.min(1, m + this.recovery * simDays);
      } else if (m > 1) {
        this.modifiers[id] = Math.max(1, m - this.recovery * simDays * 0.5);
      }
    }

    const spikeKeys = Object.keys(this.demandSpikes);

    for (let i = 0; i < spikeKeys.length; i++) {
      const s = this.demandSpikes[spikeKeys[i]];

      s.remaining -= simDays;

      if (s.remaining <= 0) {
        delete this.demandSpikes[spikeKeys[i]];
      }
    }
  }

  // station occasionally wants something badly, pays over the odds
  rollDemandSpike() {
    const ore = ORE_TYPES[Math.floor(this._rand() * ORE_TYPES.length)];

    const bonus = 0.4 + this._rand() * 0.9;
    const days = 40 + this._rand() * 80;

    this.demandSpikes[ore.id] = {
      bonus: bonus,
      remaining: days
    };

    return { ore: ore, bonus: bonus, days: days };
  }

  activeSpikes() {
    const keys = Object.keys(this.demandSpikes);
    const out = [];

    for (let i = 0; i < keys.length; i++) {
      out.push({
        ore: oreById(keys[i]),
        bonus: this.demandSpikes[keys[i]].bonus,
        remaining: this.demandSpikes[keys[i]].remaining
      });
    }

    return out;
  }

  // for the station screen: every ore with its current price
  priceList() {
    const out = [];

    for (let i = 0; i < ORE_TYPES.length; i++) {
      const ore = ORE_TYPES[i];

      out.push({
        ore: ore,
        price: this.priceOf(ore.id),
        trend: this.trendOf(ore.id),
        label: this.trendLabel(ore.id),
        spiked: this.demandSpikes[ore.id] !== undefined
      });
    }

    return out;
  }
}

// consumables sold at the station, separate from permanent upgrades
export const SUPPLIES = [
  {
    id: 'missiles',
    name: 'missile rack',
    price: 140,
    description: 'refills seeker missiles to full.'
  },
  {
    id: 'fuel',
    name: 'fuel cell',
    price: 90,
    description: 'tops the tank up.'
  },
  {
    id: 'repair',
    name: 'hull patch',
    price: 110,
    description: 'repairs the hull and any broken subsystem.'
  },
  {
    id: 'shieldboost',
    name: 'shield cell',
    price: 160,
    description: 'recharges shields instantly and raises the cap for this run.'
  }
];

// one off weapon unlocks. they stay bought because the loadout is
// rebuilt from the save each run
export const WEAPON_SHOP = [
  { id: 'cannon', price: 900, description: 'slow, heavy, one shots big rocks.' },
  { id: 'scatter', price: 750, description: 'six pellets. close range only.' },
  { id: 'missile', price: 1400, description: 'homing. limited ammo.' }
];

export function supplyById(id) {
  for (let i = 0; i < SUPPLIES.length; i++) {
    if (SUPPLIES[i].id === id) {
      return SUPPLIES[i];
    }
  }
  return null;
}

export function applySupply(id, ctx) {
  if (id === 'missiles') {
    ctx.loadout.refillAmmo();
    return 'missiles reloaded';
  }

  if (id === 'fuel') {
    ctx.ship.fuel = 100;
    return 'tank full';
  }

  if (id === 'repair') {
    ctx.ship.hull = 100;

    if (ctx.shields) {
      ctx.shields.repairAll();
    }

    return 'hull repaired';
  }

  if (id === 'shieldboost') {
    if (ctx.shields) {
      ctx.shields.setMax(ctx.shields.max + 15);
      ctx.shields.value = ctx.shields.max;
    }

    return 'shields boosted';
  }

  return 'nothing happened';
}
