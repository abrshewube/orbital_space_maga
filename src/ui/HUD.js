// speed, hull, fuel, score, crosshair, toast messages.

export class HUD {

  constructor(opts) {
    const o = opts || {};

    this.root = document.createElement('div');
    this.root.id = 'hud';

    this.score = 0;
    this.toasts = [];
    this.maxToasts = o.maxToasts || 4;

    this._build();

    (o.parent || document.body).appendChild(this.root);
  }

  _build() {
    this.reticle = document.createElement('div');
    this.reticle.id = 'reticle';
    this.reticle.innerHTML =
      '<div class="ret-dot"></div>' +
      '<div class="ret-ring"></div>';
    this.root.appendChild(this.reticle);

    // bottom left block
    this.left = document.createElement('div');
    this.left.className = 'hud-block hud-left';

    this.hullBar = this._bar('HULL', 'hull');
    this.fuelBar = this._bar('FUEL', 'fuel');

    this.left.appendChild(this.hullBar.wrap);
    this.left.appendChild(this.fuelBar.wrap);
    this.root.appendChild(this.left);

    // bottom right block
    this.right = document.createElement('div');
    this.right.className = 'hud-block hud-right';

    this.speedEl = document.createElement('div');
    this.speedEl.className = 'hud-readout';

    this.scoreEl = document.createElement('div');
    this.scoreEl.className = 'hud-readout hud-score';

    this.modeEl = document.createElement('div');
    this.modeEl.className = 'hud-small';

    this.right.appendChild(this.speedEl);
    this.right.appendChild(this.scoreEl);
    this.right.appendChild(this.modeEl);
    this.root.appendChild(this.right);

    // objective line, top middle
    this.objectiveEl = document.createElement('div');
    this.objectiveEl.id = 'objective';
    this.root.appendChild(this.objectiveEl);

    // toast stack
    this.toastEl = document.createElement('div');
    this.toastEl.id = 'toasts';
    this.root.appendChild(this.toastEl);

    // scan progress, only visible while scanning
    this.scanEl = document.createElement('div');
    this.scanEl.id = 'scan';
    this.scanEl.innerHTML =
      '<div class="scan-label"></div>' +
      '<div class="scan-track"><div class="scan-fill"></div></div>';
    this.scanEl.style.display = 'none';
    this.root.appendChild(this.scanEl);

    this.scanLabel = this.scanEl.querySelector('.scan-label');
    this.scanFill = this.scanEl.querySelector('.scan-fill');

    // damage flash
    this.flashEl = document.createElement('div');
    this.flashEl.id = 'damage-flash';
    this.root.appendChild(this.flashEl);
  }

  _bar(label, cls) {
    const wrap = document.createElement('div');
    wrap.className = 'bar-wrap';

    const lab = document.createElement('span');
    lab.className = 'bar-label';
    lab.textContent = label;

    const track = document.createElement('div');
    track.className = 'bar-track';

    const fill = document.createElement('div');
    fill.className = 'bar-fill bar-' + cls;

    const num = document.createElement('span');
    num.className = 'bar-num';

    track.appendChild(fill);
    wrap.appendChild(lab);
    wrap.appendChild(track);
    wrap.appendChild(num);

    return { wrap: wrap, fill: fill, num: num };
  }

  update(ship, chaseMode) {
    const hp = ship.hullPercent();
    const fp = ship.fuelPercent();

    this.hullBar.fill.style.width = (hp * 100).toFixed(0) + '%';
    this.hullBar.num.textContent = Math.round(ship.hull);

    this.fuelBar.fill.style.width = (fp * 100).toFixed(0) + '%';
    this.fuelBar.num.textContent = Math.round(ship.fuel);

    // red when hull is low
    if (hp < 0.3) {
      this.hullBar.fill.classList.add('bar-critical');
    } else {
      this.hullBar.fill.classList.remove('bar-critical');
    }

    if (fp < 0.15) {
      this.fuelBar.fill.classList.add('bar-critical');
    } else {
      this.fuelBar.fill.classList.remove('bar-critical');
    }

    this.speedEl.textContent = ship.speed().toFixed(1) + ' u/s';
    this.scoreEl.textContent = this.score.toLocaleString();
    this.modeEl.textContent = chaseMode || '';

    this._tickToasts();
  }

  addScore(n) {
    this.score += n;
    return this.score;
  }

  setObjective(text) {
    this.objectiveEl.textContent = text || '';
  }

  // short lived message near the middle
  toast(text, kind) {
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' toast-' + kind : '');
    el.textContent = text;

    this.toastEl.appendChild(el);

    this.toasts.push({ el: el, born: performance.now(), life: 2600 });

    while (this.toasts.length > this.maxToasts) {
      const old = this.toasts.shift();
      if (old.el.parentNode) {
        old.el.parentNode.removeChild(old.el);
      }
    }
  }

  _tickToasts() {
    const now = performance.now();

    for (let i = this.toasts.length - 1; i >= 0; i--) {
      const t = this.toasts[i];
      const age = now - t.born;

      if (age > t.life) {
        if (t.el.parentNode) {
          t.el.parentNode.removeChild(t.el);
        }
        this.toasts.splice(i, 1);
      } else if (age > t.life - 600) {
        t.el.style.opacity = String((t.life - age) / 600);
      }
    }
  }

  setScan(progress, planet, tooFast) {
    if (!planet) {
      this.scanEl.style.display = 'none';
      return;
    }

    this.scanEl.style.display = 'block';

    this.scanLabel.textContent = tooFast
      ? 'slow down to scan ' + planet.name
      : 'scanning ' + planet.name;

    this.scanFill.style.width = (progress * 100).toFixed(0) + '%';
  }

  flashDamage() {
    this.flashEl.classList.remove('flash-on');
    // force a reflow or the class re-add does nothing
    void this.flashEl.offsetWidth;
    this.flashEl.classList.add('flash-on');
  }

  setReticleHot(on) {
    if (on) {
      this.reticle.classList.add('ret-hot');
    } else {
      this.reticle.classList.remove('ret-hot');
    }
  }

  setVisible(on) {
    this.root.style.display = on ? 'block' : 'none';
  }
}
