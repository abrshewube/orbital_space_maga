// one message bus so systems stop holding references to each other.
// before this the collision system had to know about the hud, the audio
// and the camera shake, which was getting silly.

export class EventBus {

  constructor() {
    this.handlers = {};
    this.anyHandlers = [];
    this.muted = false;

    // kept for the debug console, last few events in order
    this.log = [];
    this.logSize = 40;
  }

  on(type, fn) {
    if (!this.handlers[type]) {
      this.handlers[type] = [];
    }

    this.handlers[type].push(fn);

    const self = this;

    // returns its own unsubscribe, easier than matching the function
    // again later
    return function () {
      self.off(type, fn);
    };
  }

  // fires once then removes itself
  once(type, fn) {
    const self = this;

    const wrapped = function (payload) {
      self.off(type, wrapped);
      fn(payload);
    };

    return this.on(type, wrapped);
  }

  onAny(fn) {
    this.anyHandlers.push(fn);
  }

  off(type, fn) {
    const list = this.handlers[type];

    if (!list) {
      return;
    }

    const i = list.indexOf(fn);

    if (i !== -1) {
      list.splice(i, 1);
    }
  }

  clear(type) {
    if (type) {
      delete this.handlers[type];
    } else {
      this.handlers = {};
      this.anyHandlers = [];
    }
  }

  emit(type, payload) {
    if (this.muted) {
      return;
    }

    this.log.push({ type: type, at: performance.now() });

    if (this.log.length > this.logSize) {
      this.log.shift();
    }

    const list = this.handlers[type];

    if (list) {
      // copy first, a handler is allowed to unsubscribe itself
      const snapshot = list.slice();

      for (let i = 0; i < snapshot.length; i++) {
        snapshot[i](payload);
      }
    }

    for (let i = 0; i < this.anyHandlers.length; i++) {
      this.anyHandlers[i](type, payload);
    }
  }

  countFor(type) {
    return this.handlers[type] ? this.handlers[type].length : 0;
  }

  types() {
    return Object.keys(this.handlers).sort();
  }
}

// every event name in one place. typos in string literals cost me a
// whole evening once, nothing fired and nothing errored either
export const EV = {
  RUN_START: 'run:start',
  RUN_END: 'run:end',
  PLAYER_HIT: 'player:hit',
  PLAYER_DIED: 'player:died',
  SHIELD_DOWN: 'player:shieldDown',
  SHIELD_UP: 'player:shieldUp',
  SUBSYSTEM_HIT: 'player:subsystem',
  ROCK_DESTROYED: 'rock:destroyed',
  ROCK_MINED: 'rock:mined',
  ORE_COLLECTED: 'ore:collected',
  CARGO_FULL: 'cargo:full',
  ENEMY_SPAWNED: 'enemy:spawned',
  ENEMY_KILLED: 'enemy:killed',
  BOSS_SPAWNED: 'boss:spawned',
  BOSS_PHASE: 'boss:phase',
  BOSS_KILLED: 'boss:killed',
  WAVE_START: 'wave:start',
  PLANET_SCANNED: 'planet:scanned',
  DOCKED: 'station:docked',
  UNDOCKED: 'station:undocked',
  TRADE: 'station:trade',
  UPGRADE_BOUGHT: 'upgrade:bought',
  MISSION_OFFERED: 'mission:offered',
  MISSION_ACCEPTED: 'mission:accepted',
  MISSION_PROGRESS: 'mission:progress',
  MISSION_DONE: 'mission:done',
  MISSION_FAILED: 'mission:failed',
  CREDITS_CHANGED: 'credits:changed',
  ACHIEVEMENT: 'achievement:unlocked',
  NAV_SET: 'nav:set',
  NAV_ARRIVED: 'nav:arrived',
  AUTOPILOT_ON: 'autopilot:on',
  AUTOPILOT_OFF: 'autopilot:off',
  TOAST: 'ui:toast',
  SHAKE: 'ui:shake',
  SFX: 'audio:sfx'
};

// everything shares one bus, there is no reason for a second
export const bus = new EventBus();
