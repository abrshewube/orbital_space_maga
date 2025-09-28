import { STATE } from '../game/GameState.js';

// full screen overlays for menu / paused / dead / won.

export class Screens {

  constructor(game, opts) {
    const o = opts || {};

    this.game = game;

    this.onStart = null;
    this.onRestart = null;
    this.onResume = null;

    this.root = document.createElement('div');
    this.root.id = 'screens';

    this._build();

    (o.parent || document.body).appendChild(this.root);

    const self = this;
    game.on(function (to) {
      self.show(to);
    });

    this.show(game.state);
  }

  _build() {
    this.menu = this._screen('menu-screen');
    this.menu.innerHTML =
      '<h1>ORBITAL</h1>' +
      '<p class="sub">scan all 8 planets. dont get shot.</p>' +
      '<div class="keys">' +
      '<div><b>W A S D</b> steer</div>' +
      '<div><b>Q E</b> roll</div>' +
      '<div><b>shift</b> burn</div>' +
      '<div><b>Z</b> reverse</div>' +
      '<div><b>R F</b> up / down</div>' +
      '<div><b>click</b> shoot</div>' +
      '<div><b>C</b> camera</div>' +
      '<div><b>X</b> dampeners</div>' +
      '<div><b>O</b> orbit rings</div>' +
      '<div><b>T Y</b> labels / radar</div>' +
      '<div><b>M</b> mute</div>' +
      '<div><b>esc</b> pause</div>' +
      '</div>' +
      '<button class="big-btn" id="btn-start">start</button>';

    this.paused = this._screen('paused-screen');
    this.paused.innerHTML =
      '<h2>paused</h2>' +
      '<button class="big-btn" id="btn-resume">resume</button>';

    this.dead = this._screen('dead-screen');
    this.dead.innerHTML =
      '<h2>you died</h2>' +
      '<div class="result"></div>' +
      '<button class="big-btn" id="btn-retry">try again</button>';

    this.won = this._screen('won-screen');
    this.won.innerHTML =
      '<h2>you made it</h2>' +
      '<div class="result"></div>' +
      '<button class="big-btn" id="btn-again">again</button>';

    const self = this;

    this.menu.querySelector('#btn-start').addEventListener('click', function () {
      if (self.onStart) {
        self.onStart();
      }
    });

    this.paused.querySelector('#btn-resume').addEventListener('click', function () {
      if (self.onResume) {
        self.onResume();
      }
    });

    this.dead.querySelector('#btn-retry').addEventListener('click', function () {
      if (self.onRestart) {
        self.onRestart();
      }
    });

    this.won.querySelector('#btn-again').addEventListener('click', function () {
      if (self.onRestart) {
        self.onRestart();
      }
    });
  }

  _screen(id) {
    const el = document.createElement('div');
    el.className = 'screen hidden';
    el.id = id;
    this.root.appendChild(el);
    return el;
  }

  show(state) {
    this.menu.classList.add('hidden');
    this.paused.classList.add('hidden');
    this.dead.classList.add('hidden');
    this.won.classList.add('hidden');

    if (state === STATE.MENU) {
      this.menu.classList.remove('hidden');
    } else if (state === STATE.PAUSED) {
      this.paused.classList.remove('hidden');
    } else if (state === STATE.DEAD) {
      this._fillResult(this.dead);
      this.dead.classList.remove('hidden');
    } else if (state === STATE.WON) {
      this._fillResult(this.won);
      this.won.classList.remove('hidden');
    }

    // let clicks through while playing
    this.root.style.pointerEvents = state === STATE.PLAYING ? 'none' : 'auto';
  }

  _fillResult(screen) {
    const g = this.game;
    const el = screen.querySelector('.result');

    el.innerHTML =
      '<div><span>score</span><b>' + g.score.toLocaleString() + '</b></div>' +
      '<div><span>drones</span><b>' + g.kills + '</b></div>' +
      '<div><span>rocks</span><b>' + g.rocksDestroyed + '</b></div>' +
      '<div><span>wave</span><b>' + g.wave + '</b></div>' +
      '<div><span>time</span><b>' + g.formatElapsed() + '</b></div>';
  }
}
