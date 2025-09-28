import { bus, EV } from '../util/events.js';
import { seededRandom, pick, formatCredits } from '../util/mathx.js';
import { ORE_TYPES, oreById } from './Mining.js';

// contracts you pick up at the station. each one is a counter with a
// reward, and they give a reason to go somewhere specific instead of
// grinding the same rocks.

const TEMPLATES = [
  {
    kind: 'deliver',
    title: function (m) {
      return 'deliver ' + m.target + ' ' + oreById(m.oreId).name;
    },
    brief: function (m) {
      return 'the depot is short on ' + oreById(m.oreId).name +
        '. bring ' + m.target + ' units back here.';
    },
    make: function (rand, wave) {
      const ore = ORE_TYPES[Math.floor(rand() * 4)];
      const qty = 4 + Math.floor(rand() * 10);

      return {
        oreId: ore.id,
        target: qty,
        reward: Math.round(ore.basePrice * qty * 1.6) + 120,
        expiresInDays: 220 + rand() * 260
      };
    }
  },
  {
    kind: 'bounty',
    title: function (m) {
      return 'destroy ' + m.target + ' hostiles';
    },
    brief: function (m) {
      return 'patrol reports raiders in the belt. thin them out.';
    },
    make: function (rand, wave) {
      const qty = 3 + Math.floor(rand() * 6) + Math.floor(wave * 0.4);

      return {
        target: qty,
        reward: 90 * qty + 160,
        expiresInDays: 200 + rand() * 200
      };
    }
  },
  {
    kind: 'survey',
    title: function (m) {
      return 'survey ' + m.target + ' ' + (m.target === 1 ? 'planet' : 'planets');
    },
    brief: function (m) {
      return 'science division wants fresh scan data. any planets will do.';
    },
    make: function (rand, wave) {
      const qty = 1 + Math.floor(rand() * 3);

      return {
        target: qty,
        reward: 380 * qty,
        expiresInDays: 300 + rand() * 300
      };
    }
  },
  {
    kind: 'mine',
    title: function (m) {
      return 'extract ' + m.target + ' units of ore';
    },
    brief: function (m) {
      return 'raw tonnage, they do not care what kind. get mining.';
    },
    make: function (rand, wave) {
      const qty = 10 + Math.floor(rand() * 20);

      return {
        target: qty,
        reward: 22 * qty + 140,
        expiresInDays: 250 + rand() * 250
      };
    }
  },
  {
    kind: 'boss',
    title: function (m) {
      return 'kill a dreadnought';
    },
    brief: function (m) {
      return 'something big keeps jumping in. it has a price on it.';
    },
    make: function (rand, wave) {
      return {
        target: 1,
        reward: 2200,
        expiresInDays: 400 + rand() * 300
      };
    }
  }
];

function templateFor(kind) {
  for (let i = 0; i < TEMPLATES.length; i++) {
    if (TEMPLATES[i].kind === kind) {
      return TEMPLATES[i];
    }
  }
  return TEMPLATES[0];
}

let nextId = 1;

export class Mission {

  constructor(kind, data) {
    this.id = nextId++;
    this.kind = kind;

    this.oreId = data.oreId || null;
    this.target = data.target || 1;
    this.progress = 0;
    this.reward = data.reward || 100;

    this.expiresInDays = data.expiresInDays || 250;
    this.acceptedAtDay = 0;

    this.accepted = false;
    this.complete = false;
    this.failed = false;
    this.turnedIn = false;
  }

  template() {
    return templateFor(this.kind);
  }

  title() {
    return this.template().title(this);
  }

  brief() {
    return this.template().brief(this);
  }

  percent() {
    return Math.min(1, this.progress / this.target);
  }

  progressText() {
    return this.progress + ' / ' + this.target;
  }

  rewardText() {
    return formatCredits(this.reward) + ' cr';
  }

  // deliver missions only count once youre docked, so they complete on
  // turn in rather than out in the belt
  needsDocking() {
    return this.kind === 'deliver';
  }

  add(n) {
    if (this.complete || this.failed) {
      return false;
    }

    this.progress += n === undefined ? 1 : n;

    if (this.progress >= this.target) {
      this.progress = this.target;
      this.complete = true;

      bus.emit(EV.MISSION_DONE, { mission: this });

      return true;
    }

    bus.emit(EV.MISSION_PROGRESS, { mission: this });

    return false;
  }

  daysLeft(currentDay) {
    return this.expiresInDays - (currentDay - this.acceptedAtDay);
  }
}

export class MissionBoard {

  constructor(opts) {
    const o = opts || {};

    this.rand = seededRandom(o.seed || 991);

    this.offered = [];
    this.active = [];
    this.completed = [];

    this.maxActive = o.maxActive || 3;
    this.offerCount = o.offerCount || 4;
  }

  // the station regenerates its board between visits
  refreshOffers(wave) {
    this.offered = [];

    const kinds = ['deliver', 'bounty', 'survey', 'mine'];

    // the boss contract only shows up later on
    if (wave >= 4) {
      kinds.push('boss');
    }

    for (let i = 0; i < this.offerCount; i++) {
      const kind = pick(kinds);
      const tpl = templateFor(kind);
      const data = tpl.make(this.rand, wave || 1);

      const mission = new Mission(kind, data);

      // dont offer two of the same kind at once, it looks lazy
      let duplicate = false;

      for (let j = 0; j < this.offered.length; j++) {
        if (this.offered[j].kind === kind) {
          duplicate = true;
          break;
        }
      }

      if (!duplicate) {
        this.offered.push(mission);
        bus.emit(EV.MISSION_OFFERED, { mission: mission });
      }
    }

    return this.offered;
  }

  canAccept() {
    return this.active.length < this.maxActive;
  }

  accept(mission, currentDay) {
    if (!this.canAccept()) {
      return { ok: false, reason: 'too many active contracts' };
    }

    const i = this.offered.indexOf(mission);

    if (i !== -1) {
      this.offered.splice(i, 1);
    }

    mission.accepted = true;
    mission.acceptedAtDay = currentDay || 0;

    this.active.push(mission);

    bus.emit(EV.MISSION_ACCEPTED, { mission: mission });

    return { ok: true };
  }

  abandon(mission) {
    const i = this.active.indexOf(mission);

    if (i === -1) {
      return false;
    }

    this.active.splice(i, 1);
    mission.failed = true;

    bus.emit(EV.MISSION_FAILED, { mission: mission, reason: 'abandoned' });

    return true;
  }

  // events from the rest of the game get funnelled in here
  report(kind, amount, extra) {
    let changed = false;

    for (let i = 0; i < this.active.length; i++) {
      const m = this.active[i];

      if (m.complete || m.kind !== kind) {
        continue;
      }

      if (kind === 'deliver') {
        // handled at turn in, not here
        continue;
      }

      m.add(amount === undefined ? 1 : amount);
      changed = true;
    }

    return changed;
  }

  // ore mined counts for 'mine' missions, and separately tracks
  // delivery progress against what is in the hold
  reportMining(qty) {
    return this.report('mine', qty);
  }

  reportKill() {
    return this.report('bounty', 1);
  }

  reportScan() {
    return this.report('survey', 1);
  }

  reportBossKill() {
    return this.report('boss', 1);
  }

  // called while docked: hand over cargo for delivery contracts
  turnIn(cargo) {
    const results = [];

    for (let i = this.active.length - 1; i >= 0; i--) {
      const m = this.active[i];

      if (m.kind === 'deliver' && !m.complete) {
        const have = cargo.count(m.oreId);
        const need = m.target - m.progress;
        const give = Math.min(have, need);

        if (give > 0) {
          cargo.remove(m.oreId, give);
          m.add(give);
        }
      }

      if (m.complete && !m.turnedIn) {
        m.turnedIn = true;

        this.active.splice(i, 1);
        this.completed.push(m);

        results.push(m);
      }
    }

    return results;
  }

  // anything accepted long ago and not finished expires
  expire(currentDay) {
    const lost = [];

    for (let i = this.active.length - 1; i >= 0; i--) {
      const m = this.active[i];

      if (m.complete) {
        continue;
      }

      if (m.daysLeft(currentDay) <= 0) {
        m.failed = true;

        this.active.splice(i, 1);
        lost.push(m);

        bus.emit(EV.MISSION_FAILED, { mission: m, reason: 'expired' });
      }
    }

    return lost;
  }

  activeCount() {
    return this.active.length;
  }

  completedCount() {
    return this.completed.length;
  }

  totalEarned() {
    let n = 0;

    for (let i = 0; i < this.completed.length; i++) {
      n += this.completed[i].reward;
    }

    return n;
  }

  // one line for the hud
  summary() {
    if (this.active.length === 0) {
      return '';
    }

    const m = this.active[0];

    return m.title() + '  ' + m.progressText();
  }

  reset() {
    this.offered = [];
    this.active = [];
    this.completed = [];
  }
}
