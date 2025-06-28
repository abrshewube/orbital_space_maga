import {
  factsFor,
  formatMass,
  formatDistance,
  formatPeriod,
  formatDayLength,
  formatTemp,
  formatGravity
} from '../data/facts.js';

// the panel that slides in when you click a planet.
//
// this is plain dom on top of the canvas, not drawn in three. text in
// webgl means either sprite sheets or a whole font loader and for a
// readable paragraph html wins easily. it also means i get text
// selection and ctrl+f for free.

export class InfoPanel {

  constructor(opts) {
    const o = opts || {};

    this.el = document.createElement('div');
    this.el.id = 'info-panel';
    this.el.className = 'panel hidden';

    this.onClose = null;
    this.onFocusRequest = null;

    this.current = null;

    this._build();

    const parent = o.parent || document.body;
    parent.appendChild(this.el);
  }

  _build() {
    // header: name + close button
    this.header = document.createElement('div');
    this.header.className = 'panel-header';

    this.titleEl = document.createElement('h2');
    this.titleEl.className = 'panel-title';
    this.titleEl.textContent = '';

    this.closeBtn = document.createElement('button');
    this.closeBtn.className = 'panel-close';
    this.closeBtn.textContent = 'x';
    this.closeBtn.title = 'close';

    const self = this;
    this.closeBtn.addEventListener('click', function () {
      self.hide();
      if (self.onClose) {
        self.onClose();
      }
    });

    this.header.appendChild(this.titleEl);
    this.header.appendChild(this.closeBtn);

    // colour chip, just a nice touch so the panel feels tied to the planet
    this.chip = document.createElement('div');
    this.chip.className = 'panel-chip';

    // the readable paragraph
    this.blurbEl = document.createElement('p');
    this.blurbEl.className = 'panel-blurb';

    // the stats table
    this.statsEl = document.createElement('dl');
    this.statsEl.className = 'panel-stats';

    // the little italic line at the bottom
    this.noteEl = document.createElement('p');
    this.noteEl.className = 'panel-note';

    this.el.appendChild(this.header);
    this.el.appendChild(this.chip);
    this.el.appendChild(this.blurbEl);
    this.el.appendChild(this.statsEl);
    this.el.appendChild(this.noteEl);
  }

  // key/value row
  _addStat(label, value) {
    const dt = document.createElement('dt');
    dt.textContent = label;

    const dd = document.createElement('dd');
    dd.textContent = value;

    this.statsEl.appendChild(dt);
    this.statsEl.appendChild(dd);
  }

  show(planet) {
    this.current = planet;

    const cfg = planet.config;

    this.titleEl.textContent = planet.name;
    this.chip.style.background = cfg.color;

    // wipe the old rows. innerHTML = '' is apparently bad practice but
    // this is 16 nodes, not a react app
    this.statsEl.innerHTML = '';

    const f = factsFor(planet.id);

    if (f) {
      this.blurbEl.textContent = f.blurb;
      this.noteEl.textContent = f.note || '';

      this._addStat('diameter', Math.round(f.diameter).toLocaleString() + ' km');
      this._addStat('mass', formatMass(f.mass));
      this._addStat('from sun', formatDistance(f.distanceFromSun));
      this._addStat('year', formatPeriod(f.orbitalPeriod));
      this._addStat('day', formatDayLength(f.dayLength));
      this._addStat('moons', String(f.moons));
      this._addStat('surface', formatTemp(f.surfaceTemp));
      this._addStat('gravity', formatGravity(f.gravity));

      if (f.discovered) {
        this._addStat('discovered', String(f.discovered));
      }
    } else {
      this.blurbEl.textContent = '';
      this.noteEl.textContent = '';
    }

    this._addStat('tilt', (cfg.axialTilt || 0).toFixed(1) + ' deg');
    this._addStat('eccentricity', (cfg.eccentricity || 0).toFixed(4));

    this.el.classList.remove('hidden');
  }

  hide() {
    this.el.classList.add('hidden');
    this.current = null;
  }

  isOpen() {
    return !this.el.classList.contains('hidden');
  }
}
