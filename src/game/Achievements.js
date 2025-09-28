import { bus, EV } from '../util/events.js';
import { store } from '../util/storage.js';

// achievements. they hook the event bus and the save stats, so adding
// one does not mean touching any game code.

export const ACHIEVEMENTS = [
  {
    id: 'first_blood',
    name: 'first blood',
    description: 'destroy a hostile ship',
    check: function (s) {
      return s.kills >= 1;
    }
  },
  {
    id: 'ace',
    name: 'ace',
    description: 'destroy 100 hostiles',
    check: function (s) {
      return s.kills >= 100;
    }
  },
  {
    id: 'rock_hound',
    name: 'rock hound',
    description: 'break 250 asteroids',
    check: function (s) {
      return s.rocksDestroyed >= 250;
    }
  },
  {
    id: 'prospector',
    name: 'prospector',
    description: 'mine 200 units of ore',
    check: function (s) {
      return s.oreMined >= 200;
    }
  },
  {
    id: 'cartographer',
    name: 'cartographer',
    description: 'scan every planet in one run',
    check: function (s, run) {
      return run && run.scanned >= 8;
    }
  },
  {
    id: 'dreadnought',
    name: 'giant killer',
    description: 'destroy a dreadnought',
    check: function (s) {
      return s.bossKills >= 1;
    }
  },
  {
    id: 'rich',
    name: 'well off',
    description: 'earn 10,000 credits in total',
    check: function (s) {
      return s.creditsEarned >= 10000;
    }
  },
  {
    id: 'contractor',
    name: 'contractor',
    description: 'complete 15 contracts',
    check: function (s) {
      return s.missionsDone >= 15;
    }
  },
  {
    id: 'survivor',
    name: 'survivor',
    description: 'reach wave 10',
    check: function (s) {
      return s.bestWave >= 10;
    }
  },
  {
    id: 'untouched',
    name: 'not a scratch',
    description: 'finish a run without losing hull',
    check: function (s, run) {
      return run && run.won && run.hullLost <= 0;
    }
  },
  {
    id: 'pacifist',
    name: 'conscientious objector',
    description: 'win a run without killing anything',
    check: function (s, run) {
      return run && run.won && run.kills === 0;
    }
  },
  {
    id: 'sunbather',
    name: 'too close',
    description: 'fly into the sun',
    check: function (s) {
      return s.sunDeaths >= 1;
    }
  }
];

export class AchievementTracker {

  constructor(opts) {
    const o = opts || {};

    this.onUnlock = o.onUnlock || null;

    // per run counters, reset each time you start
    this.run = {
      kills: 0,
      scanned: 0,
      hullLost: 0,
      won: false
    };

    this._wire();
  }

  _wire() {
    const self = this;

    bus.on(EV.ENEMY_KILLED, function () {
      self.run.kills++;
      store.bump('kills');
      self.check();
    });

    bus.on(EV.BOSS_KILLED, function () {
      store.bump('bossKills');
      self.check();
    });

    bus.on(EV.ROCK_DESTROYED, function () {
      store.bump('rocksDestroyed');
      self.check();
    });

    bus.on(EV.ORE_COLLECTED, function (payload) {
      store.bump('oreMined', payload && payload.qty ? payload.qty : 1);
      self.check();
    });

    bus.on(EV.PLANET_SCANNED, function () {
      self.run.scanned++;
      store.bump('planetsScanned');
      self.check();
    });

    bus.on(EV.PLAYER_HIT, function (payload) {
      if (payload && payload.hullDamage) {
        self.run.hullLost += payload.hullDamage;
      }
    });

    bus.on(EV.MISSION_DONE, function () {
      self.check();
    });
  }

  startRun() {
    this.run.kills = 0;
    this.run.scanned = 0;
    this.run.hullLost = 0;
    this.run.won = false;
  }

  endRun(won) {
    this.run.won = won === true;
    this.check();
  }

  // runs every definition against the stats, cheap enough to do on any
  // event rather than tracking which achievement cares about what
  check() {
    const stats = store.allStats();
    const unlocked = [];

    for (let i = 0; i < ACHIEVEMENTS.length; i++) {
      const def = ACHIEVEMENTS[i];

      if (store.hasAchievement(def.id)) {
        continue;
      }

      let passed = false;

      try {
        passed = def.check(stats, this.run) === true;
      } catch (err) {
        passed = false;
      }

      if (passed && store.unlockAchievement(def.id)) {
        unlocked.push(def);

        bus.emit(EV.ACHIEVEMENT, { achievement: def });

        if (this.onUnlock) {
          this.onUnlock(def);
        }
      }
    }

    return unlocked;
  }

  // for the menu
  list() {
    const out = [];

    for (let i = 0; i < ACHIEVEMENTS.length; i++) {
      const def = ACHIEVEMENTS[i];

      out.push({
        def: def,
        unlocked: store.hasAchievement(def.id)
      });
    }

    return out;
  }

  unlockedCount() {
    let n = 0;

    for (let i = 0; i < ACHIEVEMENTS.length; i++) {
      if (store.hasAchievement(ACHIEVEMENTS[i].id)) {
        n++;
      }
    }

    return n;
  }

  total() {
    return ACHIEVEMENTS.length;
  }
}
