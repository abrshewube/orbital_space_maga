// save data in localStorage. credits, upgrades, high scores, settings,
// achievements. one key, one json blob, versioned so an old save from
// an earlier build doesnt crash the new one.

const KEY = 'orbital.save.v2';
const LEGACY_KEYS = ['orbital.save', 'orbital.save.v1'];
const VERSION = 2;

function blankSave() {
  return {
    version: VERSION,
    credits: 0,
    upgrades: {},
    achievements: {},
    settings: {},
    keybinds: {},
    stats: {
      runs: 0,
      deaths: 0,
      wins: 0,
      kills: 0,
      bossKills: 0,
      rocksDestroyed: 0,
      oreMined: 0,
      planetsScanned: 0,
      missionsDone: 0,
      creditsEarned: 0,
      playSeconds: 0,
      bestScore: 0,
      bestWave: 0
    },
    scores: [],
    tutorialDone: false
  };
}

export class SaveStore {

  constructor() {
    this.data = blankSave();
    this.available = this._check();
    this.dirty = false;

    // dont hit localStorage on every single credit change
    this._flushTimer = null;
    this.flushDelay = 900;

    this.load();
  }

  _check() {
    try {
      const probe = '__orbital_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return true;
    } catch (err) {
      // private browsing, or storage blocked. the game still runs, it
      // just forgets everything
      console.warn('no localStorage, progress will not be saved');
      return false;
    }
  }

  load() {
    if (!this.available) {
      return this.data;
    }

    let raw = null;

    try {
      raw = window.localStorage.getItem(KEY);
    } catch (err) {
      return this.data;
    }

    if (!raw) {
      this._migrateLegacy();
      return this.data;
    }

    try {
      const parsed = JSON.parse(raw);
      this.data = this._merge(blankSave(), parsed);
    } catch (err) {
      console.warn('save was corrupt, starting fresh');
      this.data = blankSave();
    }

    return this.data;
  }

  // pull anything useful out of a pre v2 save instead of binning it
  _migrateLegacy() {
    for (let i = 0; i < LEGACY_KEYS.length; i++) {
      let raw = null;

      try {
        raw = window.localStorage.getItem(LEGACY_KEYS[i]);
      } catch (err) {
        continue;
      }

      if (!raw) {
        continue;
      }

      try {
        const old = JSON.parse(raw);

        if (typeof old.credits === 'number') {
          this.data.credits = old.credits;
        }

        if (old.stats && typeof old.stats.bestScore === 'number') {
          this.data.stats.bestScore = old.stats.bestScore;
        }

        this.save();
        return;
      } catch (err) {
        // nothing worth keeping
      }
    }
  }

  // shallow per section merge so new fields in blankSave appear for
  // people with an old save
  _merge(base, incoming) {
    const out = base;

    if (!incoming || typeof incoming !== 'object') {
      return out;
    }

    const keys = Object.keys(base);

    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = incoming[k];

      if (v === undefined || v === null) {
        continue;
      }

      if (k === 'version') {
        continue;
      }

      if (Array.isArray(base[k])) {
        out[k] = Array.isArray(v) ? v : base[k];
      } else if (typeof base[k] === 'object') {
        const sub = Object.assign({}, base[k]);
        const subKeys = Object.keys(v);

        for (let s = 0; s < subKeys.length; s++) {
          sub[subKeys[s]] = v[subKeys[s]];
        }

        out[k] = sub;
      } else {
        out[k] = v;
      }
    }

    return out;
  }

  save() {
    if (!this.available) {
      return false;
    }

    try {
      window.localStorage.setItem(KEY, JSON.stringify(this.data));
      this.dirty = false;
      return true;
    } catch (err) {
      // quota, probably. nothing useful to do about it
      console.warn('could not write save', err);
      return false;
    }
  }

  // call this freely, it batches
  touch() {
    this.dirty = true;

    if (this._flushTimer) {
      return;
    }

    const self = this;

    this._flushTimer = window.setTimeout(function () {
      self._flushTimer = null;
      if (self.dirty) {
        self.save();
      }
    }, this.flushDelay);
  }

  // ---- credits ----

  getCredits() {
    return this.data.credits;
  }

  addCredits(n) {
    this.data.credits += n;

    if (n > 0) {
      this.data.stats.creditsEarned += n;
    }

    this.touch();
    return this.data.credits;
  }

  spendCredits(n) {
    if (this.data.credits < n) {
      return false;
    }

    this.data.credits -= n;
    this.touch();
    return true;
  }

  canAfford(n) {
    return this.data.credits >= n;
  }

  // ---- upgrades ----

  upgradeLevel(id) {
    return this.data.upgrades[id] || 0;
  }

  setUpgradeLevel(id, level) {
    this.data.upgrades[id] = level;
    this.touch();
  }

  resetUpgrades() {
    this.data.upgrades = {};
    this.touch();
  }

  // ---- stats ----

  bump(stat, by) {
    if (this.data.stats[stat] === undefined) {
      this.data.stats[stat] = 0;
    }

    this.data.stats[stat] += by === undefined ? 1 : by;
    this.touch();

    return this.data.stats[stat];
  }

  stat(name) {
    return this.data.stats[name] || 0;
  }

  allStats() {
    return this.data.stats;
  }

  // ---- scores ----

  recordScore(entry) {
    this.data.scores.push({
      score: entry.score || 0,
      wave: entry.wave || 0,
      kills: entry.kills || 0,
      scanned: entry.scanned || 0,
      seconds: Math.round(entry.seconds || 0),
      won: entry.won === true,
      at: Date.now()
    });

    this.data.scores.sort(function (a, b) {
      return b.score - a.score;
    });

    // only keep the top ten, nobody scrolls past that
    if (this.data.scores.length > 10) {
      this.data.scores.length = 10;
    }

    if ((entry.score || 0) > this.data.stats.bestScore) {
      this.data.stats.bestScore = entry.score;
    }

    if ((entry.wave || 0) > this.data.stats.bestWave) {
      this.data.stats.bestWave = entry.wave;
    }

    this.save();

    return this.isHighScore(entry.score || 0);
  }

  isHighScore(score) {
    if (this.data.scores.length === 0) {
      return true;
    }
    return score >= this.data.scores[0].score;
  }

  topScores(n) {
    return this.data.scores.slice(0, n || 10);
  }

  // ---- settings and keybinds ----

  getSetting(key, fallback) {
    const v = this.data.settings[key];
    return v === undefined ? fallback : v;
  }

  setSetting(key, value) {
    this.data.settings[key] = value;
    this.touch();
  }

  getKeybind(action) {
    return this.data.keybinds[action] || null;
  }

  setKeybind(action, code) {
    this.data.keybinds[action] = code;
    this.touch();
  }

  clearKeybinds() {
    this.data.keybinds = {};
    this.touch();
  }

  // ---- achievements ----

  hasAchievement(id) {
    return this.data.achievements[id] === true;
  }

  unlockAchievement(id) {
    if (this.data.achievements[id]) {
      return false;
    }

    this.data.achievements[id] = true;
    this.save();
    return true;
  }

  achievementCount() {
    return Object.keys(this.data.achievements).length;
  }

  // ---- whole save ----

  markTutorialDone() {
    this.data.tutorialDone = true;
    this.touch();
  }

  wipe() {
    this.data = blankSave();

    if (this.available) {
      try {
        window.localStorage.removeItem(KEY);
      } catch (err) {
        // nothing to do
      }
    }

    return this.data;
  }

  exportString() {
    return JSON.stringify(this.data);
  }

  importString(text) {
    try {
      const parsed = JSON.parse(text);
      this.data = this._merge(blankSave(), parsed);
      this.save();
      return true;
    } catch (err) {
      return false;
    }
  }
}

export const store = new SaveStore();
