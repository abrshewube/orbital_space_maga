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

    // the stats table
    this.statsEl = document.createElement('dl');
    this.statsEl.className = 'panel-stats';

    this.el.appendChild(this.header);
    this.el.appendChild(this.chip);
    this.el.appendChild(this.statsEl);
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

    this._addStat('radius', cfg.radius.toFixed(2) + ' units');
    this._addStat('orbit', cfg.orbitRadius.toFixed(1) + ' units');
    this._addStat('eccentricity', (cfg.eccentricity || 0).toFixed(4));
    this._addStat('inclination', (cfg.inclination || 0).toFixed(2) + ' deg');
    this._addStat('axial tilt', (cfg.axialTilt || 0).toFixed(2) + ' deg');

    const rp = cfg.rotationPeriod;
    if (rp) {
      const retro = rp < 0 ? ' (backwards)' : '';
      this._addStat('day length', Math.abs(rp).toFixed(2) + ' earth days' + retro);
    }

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
