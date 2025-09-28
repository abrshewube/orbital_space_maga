import { bus, EV } from '../util/events.js';
import { store } from '../util/storage.js';

// permanent upgrades bought with credits. they persist between runs,
// which is the only thing stopping a death from being a total loss.

export const UPGRADES = [
  {
    id: 'hull',
    name: 'hull plating',
    category: 'defence',
    levels: 5,
    baseCost: 220,
    costGrowth: 1.6,
    description: 'more hull before you pop.',
    effect: function (level) {
      return { hullMax: 100 + level * 25 };
    },
    label: function (level) {
      return (100 + level * 25) + ' hull';
    }
  },
  {
    id: 'shield',
    name: 'shield emitter',
    category: 'defence',
    levels: 5,
    baseCost: 260,
    costGrowth: 1.65,
    description: 'a bigger shield pool.',
    effect: function (level) {
      return { shieldMax: 60 + level * 22 };
    },
    label: function (level) {
      return (60 + level * 22) + ' shield';
    }
  },
  {
    id: 'recharge',
    name: 'shield regulator',
    category: 'defence',
    levels: 4,
    baseCost: 300,
    costGrowth: 1.7,
    description: 'shields come back sooner and faster.',
    effect: function (level) {
      return {
        shieldDelay: 4.0 - level * 0.55,
        shieldRate: 9 + level * 3.2
      };
    },
    label: function (level) {
      return (4.0 - level * 0.55).toFixed(2) + 's delay';
    }
  },
  {
    id: 'engine',
    name: 'engine tuning',
    category: 'flight',
    levels: 5,
    baseCost: 200,
    costGrowth: 1.55,
    description: 'more thrust and a higher top speed.',
    effect: function (level) {
      return {
        thrust: 14 + level * 3.4,
        maxSpeed: 42 + level * 7
      };
    },
    label: function (level) {
      return (42 + level * 7) + ' u/s top speed';
    }
  },
  {
    id: 'thrusters',
    name: 'attitude thrusters',
    category: 'flight',
    levels: 4,
    baseCost: 180,
    costGrowth: 1.5,
    description: 'turns faster. matters more than it sounds.',
    effect: function (level) {
      return {
        pitchRate: 1.5 + level * 0.26,
        yawRate: 1.3 + level * 0.24,
        rollRate: 2.2 + level * 0.3
      };
    },
    label: function (level) {
      return '+' + Math.round(level * 17) + '% turn rate';
    }
  },
  {
    id: 'tank',
    name: 'fuel tank',
    category: 'flight',
    levels: 4,
    baseCost: 150,
    costGrowth: 1.45,
    description: 'burns fuel more slowly.',
    effect: function (level) {
      return { fuelBurn: 1.6 - level * 0.22 };
    },
    label: function (level) {
      return '-' + Math.round(level * 14) + '% burn';
    }
  },
  {
    id: 'cooling',
    name: 'heat sink',
    category: 'weapons',
    levels: 4,
    baseCost: 230,
    costGrowth: 1.6,
    description: 'guns vent heat quicker before locking out.',
    effect: function (level) {
      return { coolRate: 0.34 + level * 0.11 };
    },
    label: function (level) {
      return '+' + Math.round(level * 32) + '% cooling';
    }
  },
  {
    id: 'damage',
    name: 'weapon capacitor',
    category: 'weapons',
    levels: 5,
    baseCost: 280,
    costGrowth: 1.7,
    description: 'everything hits harder.',
    effect: function (level) {
      return { damageMultiplier: 1 + level * 0.18 };
    },
    label: function (level) {
      return 'x' + (1 + level * 0.18).toFixed(2) + ' damage';
    }
  },
  {
    id: 'ammo',
    name: 'missile bay',
    category: 'weapons',
    levels: 3,
    baseCost: 320,
    costGrowth: 1.8,
    description: 'carry more seekers.',
    effect: function (level) {
      return { missileMax: 12 + level * 6 };
    },
    label: function (level) {
      return (12 + level * 6) + ' missiles';
    }
  },
  {
    id: 'cargo',
    name: 'cargo expansion',
    category: 'utility',
    levels: 5,
    baseCost: 190,
    costGrowth: 1.5,
    description: 'haul more ore per trip.',
    effect: function (level) {
      return { cargoCapacity: 20 + level * 12 };
    },
    label: function (level) {
      return (20 + level * 12) + ' capacity';
    }
  },
  {
    id: 'mining',
    name: 'beam focus',
    category: 'utility',
    levels: 4,
    baseCost: 240,
    costGrowth: 1.6,
    description: 'extracts ore faster and reaches further.',
    effect: function (level) {
      return {
        extractTime: 1.1 - level * 0.16,
        miningRange: 13 + level * 2.5
      };
    },
    label: function (level) {
      return (1.1 - level * 0.16).toFixed(2) + 's per unit';
    }
  },
  {
    id: 'scanner',
    name: 'survey scanner',
    category: 'utility',
    levels: 3,
    baseCost: 270,
    costGrowth: 1.7,
    description: 'planet scans finish quicker and from further out.',
    effect: function (level) {
      return {
        scanTime: 2.6 - level * 0.5,
        scanRange: 4.0 + level * 1.4
      };
    },
    label: function (level) {
      return (2.6 - level * 0.5).toFixed(1) + 's scan';
    }
  }
];

const BY_ID = {};

for (let i = 0; i < UPGRADES.length; i++) {
  BY_ID[UPGRADES[i].id] = UPGRADES[i];
}

export function upgradeById(id) {
  return BY_ID[id] || null;
}

export const CATEGORIES = ['defence', 'flight', 'weapons', 'utility'];

export class UpgradeManager {

  constructor(opts) {
    const o = opts || {};

    // what every upgrade adds up to. systems read from here rather
    // than asking about levels
    this.stats = {};

    this.onApply = o.onApply || null;

    this.recompute();
  }

  levelOf(id) {
    return store.upgradeLevel(id);
  }

  isMaxed(id) {
    const def = upgradeById(id);

    if (!def) {
      return true;
    }

    return this.levelOf(id) >= def.levels;
  }

  costOf(id) {
    const def = upgradeById(id);

    if (!def) {
      return 0;
    }

    const level = this.levelOf(id);

    if (level >= def.levels) {
      return 0;
    }

    return Math.round(def.baseCost * Math.pow(def.costGrowth, level));
  }

  canBuy(id) {
    if (this.isMaxed(id)) {
      return false;
    }

    return store.canAfford(this.costOf(id));
  }

  buy(id) {
    if (this.isMaxed(id)) {
      return { ok: false, reason: 'already maxed' };
    }

    const cost = this.costOf(id);

    if (!store.spendCredits(cost)) {
      return { ok: false, reason: 'not enough credits', cost: cost };
    }

    const next = this.levelOf(id) + 1;

    store.setUpgradeLevel(id, next);

    this.recompute();

    bus.emit(EV.UPGRADE_BOUGHT, { id: id, level: next, cost: cost });
    bus.emit(EV.CREDITS_CHANGED, { credits: store.getCredits() });

    return { ok: true, level: next, cost: cost };
  }

  // flatten every owned upgrade into one stats object
  recompute() {
    const stats = {
      hullMax: 100,
      shieldMax: 60,
      shieldDelay: 4.0,
      shieldRate: 9,
      thrust: 14,
      maxSpeed: 42,
      pitchRate: 1.5,
      yawRate: 1.3,
      rollRate: 2.2,
      fuelBurn: 1.6,
      coolRate: 0.34,
      damageMultiplier: 1,
      missileMax: 12,
      cargoCapacity: 20,
      extractTime: 1.1,
      miningRange: 13,
      scanTime: 2.6,
      scanRange: 4.0
    };

    for (let i = 0; i < UPGRADES.length; i++) {
      const def = UPGRADES[i];
      const level = this.levelOf(def.id);

      if (level <= 0) {
        continue;
      }

      const out = def.effect(level);
      const keys = Object.keys(out);

      for (let k = 0; k < keys.length; k++) {
        stats[keys[k]] = out[keys[k]];
      }
    }

    this.stats = stats;

    if (this.onApply) {
      this.onApply(stats);
    }

    return stats;
  }

  // push the numbers into the live systems. called at the start of a
  // run and after every purchase
  applyTo(ctx) {
    const s = this.stats;

    if (ctx.ship) {
      ctx.ship.hullMax = s.hullMax;
      ctx.ship.hull = Math.min(ctx.ship.hull, s.hullMax);
    }

    if (ctx.shields) {
      ctx.shields.setMax(s.shieldMax);
      ctx.shields.rechargeDelay = s.shieldDelay;
      ctx.shields.rechargeRate = s.shieldRate;
    }

    if (ctx.flight) {
      ctx.flight.setTuning({
        thrust: s.thrust,
        maxSpeed: s.maxSpeed,
        pitchRate: s.pitchRate,
        yawRate: s.yawRate,
        rollRate: s.rollRate,
        fuelBurn: s.fuelBurn
      });
    }

    if (ctx.heat) {
      ctx.heat.coolRate = s.coolRate;
    }

    if (ctx.guns) {
      ctx.guns.damageMultiplier = s.damageMultiplier;
    }

    if (ctx.loadout) {
      ctx.loadout.maxAmmo.missile = s.missileMax;
    }

    if (ctx.cargo) {
      ctx.cargo.setCapacity(s.cargoCapacity);
    }

    if (ctx.mining) {
      ctx.mining.extractTime = s.extractTime;
      ctx.mining.setRange(s.miningRange);
    }

    if (ctx.objectives) {
      ctx.objectives.setTuning(s.scanTime, s.scanRange);
    }

    return s;
  }

  byCategory(category) {
    const out = [];

    for (let i = 0; i < UPGRADES.length; i++) {
      if (UPGRADES[i].category === category) {
        out.push(UPGRADES[i]);
      }
    }

    return out;
  }

  totalLevels() {
    let n = 0;

    for (let i = 0; i < UPGRADES.length; i++) {
      n += this.levelOf(UPGRADES[i].id);
    }

    return n;
  }

  maxLevels() {
    let n = 0;

    for (let i = 0; i < UPGRADES.length; i++) {
      n += UPGRADES[i].levels;
    }

    return n;
  }

  resetAll() {
    store.resetUpgrades();
    this.recompute();
  }
}
