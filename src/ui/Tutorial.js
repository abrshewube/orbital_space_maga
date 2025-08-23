import { bus, EV } from '../util/events.js';
import { store } from '../util/storage.js';

// first run walkthrough. each step shows a line and waits for a
// condition, so it follows what the player actually does rather than
// making them click next.

const STEPS = [
  {
    id: 'thrust',
    text: 'hold SHIFT to burn. you keep drifting when you let go, thats normal.',
    done: function (ctx) {
      return ctx.ship.speed() > 6;
    }
  },
  {
    id: 'turn',
    text: 'W A S D to turn, Q and E to roll.',
    done: function (ctx, state) {
      return state.turned;
    }
  },
  {
    id: 'brake',
    text: 'X toggles the dampeners. with them on you slow down on your own.',
    hold: 3,
    done: function (ctx) {
      return ctx.ship.speed() < 3;
    }
  },
  {
    id: 'shoot',
    text: 'click to shoot. try an asteroid.',
    done: function (ctx, state) {
      return state.rocks > 0;
    }
  },
  {
    id: 'mine',
    text: 'press 4 for the mining beam, then hold it on a rock to pull ore out.',
    done: function (ctx, state) {
      return state.ore > 0;
    }
  },
  {
    id: 'chart',
    text: 'press M for the star chart. click a planet to set a nav target.',
    done: function (ctx, state) {
      return state.navSet;
    }
  },
  {
    id: 'autopilot',
    text: 'press J to let the autopilot fly you there.',
    done: function (ctx, state) {
      return state.autopilot;
    }
  },
  {
    id: 'scan',
    text: 'get close to a planet and hold still to scan it. all 8 wins the run.',
    done: function (ctx, state) {
      return state.scanned > 0;
    }
  },
  {
    id: 'dock',
    text: 'the green box on the radar is the station. dock slowly to sell ore.',
    done: function (ctx, state) {
      return state.docked;
    }
  }
];

export class Tutorial {

  constructor(ctx, opts) {
    const o = opts || {};

    this.ctx = ctx;
    this.index = 0;
    this.active = false;
    this.holdTimer = 0;

    this.state = {
      turned: false,
      rocks: 0,
      ore: 0,
      scanned: 0,
      navSet: false,
      autopilot: false,
      docked: false
    };

    this.root = document.createElement('div');
    this.root.id = 'tutorial';
    this.root.className = 'hidden';

    this.textEl = document.createElement('div');
    this.textEl.className = 'tut-text';

    this.skipEl = document.createElement('button');
    this.skipEl.className = 'tut-skip';
    this.skipEl.textContent = 'skip tutorial';

    const self = this;

    this.skipEl.addEventListener('click', function () {
      self.finish();
    });

    this.root.appendChild(this.textEl);
    this.root.appendChild(this.skipEl);

    (o.parent || document.body).appendChild(this.root);

    this._wire();
  }

  _wire() {
    const self = this;

    bus.on(EV.ROCK_DESTROYED, function () {
      self.state.rocks++;
    });

    bus.on(EV.ORE_COLLECTED, function (p) {
      self.state.ore += p && p.qty ? p.qty : 1;
    });

    bus.on(EV.PLANET_SCANNED, function () {
      self.state.scanned++;
    });

    bus.on(EV.NAV_SET, function () {
      self.state.navSet = true;
    });

    bus.on(EV.AUTOPILOT_ON, function () {
      self.state.autopilot = true;
    });

    bus.on(EV.DOCKED, function () {
      self.state.docked = true;
    });
  }

  shouldRun() {
    return !store.data.tutorialDone;
  }

  start() {
    this.active = true;
    this.index = 0;
    this.holdTimer = 0;
    this.root.classList.remove('hidden');
    this._show();
  }

  _show() {
    const step = STEPS[this.index];

    if (!step) {
      this.finish();
      return;
    }

    this.textEl.textContent = step.text;
  }

  // the turn check needs to watch the controls, which no event covers
  noteTurning(flight) {
    if (this.state.turned) {
      return;
    }

    if (flight.down('KeyA') || flight.down('KeyD') ||
        flight.down('KeyW') || flight.down('KeyS')) {
      this.state.turned = true;
    }
  }

  update(dt) {
    if (!this.active) {
      return;
    }

    const step = STEPS[this.index];

    if (!step) {
      this.finish();
      return;
    }

    let done = false;

    try {
      done = step.done(this.ctx, this.state) === true;
    } catch (err) {
      done = false;
    }

    // some steps want the condition held for a moment, so you dont
    // skip past them by accident
    if (done && step.hold) {
      this.holdTimer += dt;

      if (this.holdTimer < step.hold) {
        return;
      }
    }

    if (!done) {
      this.holdTimer = 0;
      return;
    }

    this.advance();
  }

  advance() {
    this.index++;
    this.holdTimer = 0;

    if (this.index >= STEPS.length) {
      this.finish();
      return;
    }

    // small pause so the next line does not appear the same instant
    const self = this;

    this.textEl.classList.add('tut-flash');

    window.setTimeout(function () {
      self.textEl.classList.remove('tut-flash');
      self._show();
    }, 220);
  }

  finish() {
    this.active = false;
    this.root.classList.add('hidden');
    store.markTutorialDone();
  }

  progress() {
    return this.index + '/' + STEPS.length;
  }
}
