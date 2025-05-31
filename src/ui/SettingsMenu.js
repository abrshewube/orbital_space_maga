import { store } from '../util/storage.js';

// settings panel. sliders, toggles and a keybind remapper that listens
// for the next key you press.

export const ACTIONS = [
  { id: 'pitchUp', label: 'pitch up', fallback: 'KeyW' },
  { id: 'pitchDown', label: 'pitch down', fallback: 'KeyS' },
  { id: 'yawLeft', label: 'yaw left', fallback: 'KeyA' },
  { id: 'yawRight', label: 'yaw right', fallback: 'KeyD' },
  { id: 'rollLeft', label: 'roll left', fallback: 'KeyQ' },
  { id: 'rollRight', label: 'roll right', fallback: 'KeyE' },
  { id: 'thrust', label: 'main engine', fallback: 'ShiftLeft' },
  { id: 'reverse', label: 'reverse', fallback: 'KeyZ' },
  { id: 'strafeUp', label: 'strafe up', fallback: 'KeyR' },
  { id: 'strafeDown', label: 'strafe down', fallback: 'KeyF' }
];

export const TOGGLES = [
  { id: 'invertPitch', label: 'invert pitch', fallback: false },
  { id: 'mouseSteer', label: 'steer with mouse', fallback: false },
  { id: 'dampeners', label: 'dampeners on by default', fallback: true },
  { id: 'showLabels', label: 'planet labels', fallback: true },
  { id: 'showRadar', label: 'radar', fallback: true },
  { id: 'showOrbits', label: 'orbit rings', fallback: true },
  { id: 'bloom', label: 'bloom', fallback: true },
  { id: 'music', label: 'music', fallback: true }
];

export const SLIDERS = [
  { id: 'masterVolume', label: 'volume', min: 0, max: 1, step: 0.05, fallback: 0.35 },
  { id: 'musicVolume', label: 'music volume', min: 0, max: 1, step: 0.05, fallback: 0.5 },
  { id: 'sensitivity', label: 'mouse sensitivity', min: 0.2, max: 2.5, step: 0.1, fallback: 1 },
  { id: 'fov', label: 'field of view', min: 50, max: 100, step: 1, fallback: 60 }
];

// nicer than showing raw KeyboardEvent.code strings
export function keyLabel(code) {
  if (!code) {
    return '--';
  }

  if (code.indexOf('Key') === 0) {
    return code.substring(3);
  }

  if (code.indexOf('Digit') === 0) {
    return code.substring(5);
  }

  if (code === 'ShiftLeft') return 'L SHIFT';
  if (code === 'ShiftRight') return 'R SHIFT';
  if (code === 'ControlLeft') return 'L CTRL';
  if (code === 'ControlRight') return 'R CTRL';
  if (code === 'Space') return 'SPACE';
  if (code === 'Escape') return 'ESC';
  if (code === 'ArrowUp') return 'UP';
  if (code === 'ArrowDown') return 'DOWN';
  if (code === 'ArrowLeft') return 'LEFT';
  if (code === 'ArrowRight') return 'RIGHT';

  return code.toUpperCase();
}

export class SettingsMenu {

  constructor(opts) {
    const o = opts || {};

    this.open = false;
    this.listeningFor = null;

    this.onChange = o.onChange || null;
    this.onClose = o.onClose || null;

    this.root = document.createElement('div');
    this.root.id = 'settings-screen';
    this.root.className = 'hidden';

    this._build();

    (o.parent || document.body).appendChild(this.root);

    this._bindKeyCapture();
  }

  // ---- values ----

  get(id, fallback) {
    return store.getSetting(id, fallback);
  }

  toggleValue(id) {
    for (let i = 0; i < TOGGLES.length; i++) {
      if (TOGGLES[i].id === id) {
        return store.getSetting(id, TOGGLES[i].fallback);
      }
    }
    return false;
  }

  sliderValue(id) {
    for (let i = 0; i < SLIDERS.length; i++) {
      if (SLIDERS[i].id === id) {
        return store.getSetting(id, SLIDERS[i].fallback);
      }
    }
    return 0;
  }

  bindingFor(actionId) {
    for (let i = 0; i < ACTIONS.length; i++) {
      if (ACTIONS[i].id === actionId) {
        return store.getKeybind(actionId) || ACTIONS[i].fallback;
      }
    }
    return null;
  }

  // the whole binding map, for FlightControls
  bindings() {
    const out = {};

    for (let i = 0; i < ACTIONS.length; i++) {
      out[ACTIONS[i].id] = this.bindingFor(ACTIONS[i].id);
    }

    return out;
  }

  _emit() {
    if (this.onChange) {
      this.onChange(this);
    }
  }

  // ---- dom ----

  _build() {
    const panel = document.createElement('div');
    panel.className = 'set-panel';

    const title = document.createElement('h2');
    title.textContent = 'settings';
    panel.appendChild(title);

    this.columns = document.createElement('div');
    this.columns.className = 'set-columns';
    panel.appendChild(this.columns);

    const footer = document.createElement('div');
    footer.className = 'set-footer';

    const self = this;

    const reset = document.createElement('button');
    reset.className = 'st-btn';
    reset.textContent = 'reset keys';
    reset.addEventListener('click', function () {
      store.clearKeybinds();
      self.render();
      self._emit();
    });

    const close = document.createElement('button');
    close.className = 'big-btn';
    close.textContent = 'done';
    close.addEventListener('click', function () {
      self.hide();
    });

    footer.appendChild(reset);
    footer.appendChild(close);
    panel.appendChild(footer);

    this.root.appendChild(panel);
  }

  render() {
    this.columns.innerHTML = '';

    const left = document.createElement('div');
    left.className = 'set-col';

    const right = document.createElement('div');
    right.className = 'set-col';

    this.columns.appendChild(left);
    this.columns.appendChild(right);

    this._renderSliders(left);
    this._renderToggles(left);
    this._renderKeys(right);
  }

  _heading(parent, text) {
    const h = document.createElement('div');
    h.className = 'set-heading';
    h.textContent = text;
    parent.appendChild(h);
  }

  _renderSliders(parent) {
    this._heading(parent, 'audio and view');

    const self = this;

    for (let i = 0; i < SLIDERS.length; i++) {
      const def = SLIDERS[i];
      const value = this.sliderValue(def.id);

      const row = document.createElement('div');
      row.className = 'set-row';

      const label = document.createElement('label');
      label.textContent = def.label;
      row.appendChild(label);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.value = String(value);

      const readout = document.createElement('span');
      readout.className = 'set-value';
      readout.textContent = def.step < 1 ? Number(value).toFixed(2) : String(value);

      input.addEventListener('input', function () {
        const v = parseFloat(input.value);

        store.setSetting(def.id, v);
        readout.textContent = def.step < 1 ? v.toFixed(2) : String(v);

        self._emit();
      });

      row.appendChild(input);
      row.appendChild(readout);

      parent.appendChild(row);
    }
  }

  _renderToggles(parent) {
    this._heading(parent, 'options');

    const self = this;

    for (let i = 0; i < TOGGLES.length; i++) {
      const def = TOGGLES[i];
      const value = this.toggleValue(def.id);

      const row = document.createElement('div');
      row.className = 'set-row';

      const label = document.createElement('label');
      label.textContent = def.label;
      row.appendChild(label);

      const btn = document.createElement('button');
      btn.className = 'set-toggle' + (value ? ' set-toggle-on' : '');
      btn.textContent = value ? 'on' : 'off';

      btn.addEventListener('click', function () {
        const next = !self.toggleValue(def.id);

        store.setSetting(def.id, next);

        btn.textContent = next ? 'on' : 'off';

        if (next) {
          btn.classList.add('set-toggle-on');
        } else {
          btn.classList.remove('set-toggle-on');
        }

        self._emit();
      });

      row.appendChild(btn);
      parent.appendChild(row);
    }
  }

  _renderKeys(parent) {
    this._heading(parent, 'controls');

    const self = this;

    for (let i = 0; i < ACTIONS.length; i++) {
      const def = ACTIONS[i];

      const row = document.createElement('div');
      row.className = 'set-row';

      const label = document.createElement('label');
      label.textContent = def.label;
      row.appendChild(label);

      const btn = document.createElement('button');
      btn.className = 'set-key';

      const listening = this.listeningFor === def.id;

      btn.textContent = listening ? 'press a key' : keyLabel(this.bindingFor(def.id));

      if (listening) {
        btn.classList.add('set-key-listening');
      }

      btn.addEventListener('click', function () {
        self.listeningFor = self.listeningFor === def.id ? null : def.id;
        self.render();
      });

      row.appendChild(btn);
      parent.appendChild(row);
    }

    const note = document.createElement('div');
    note.className = 'set-note';
    note.textContent = 'click a key then press the one you want. esc cancels.';
    parent.appendChild(note);
  }

  _bindKeyCapture() {
    const self = this;

    this._onKey = function (ev) {
      if (!self.open || !self.listeningFor) {
        return;
      }

      ev.preventDefault();
      ev.stopPropagation();

      if (ev.code === 'Escape') {
        self.listeningFor = null;
        self.render();
        return;
      }

      // dont let two actions share a key, clear the other one
      const action = self.listeningFor;

      for (let i = 0; i < ACTIONS.length; i++) {
        const other = ACTIONS[i];

        if (other.id !== action && self.bindingFor(other.id) === ev.code) {
          store.setKeybind(other.id, '');
        }
      }

      store.setKeybind(action, ev.code);

      self.listeningFor = null;
      self.render();
      self._emit();
    };

    // capture phase, so the game does not also act on the key
    window.addEventListener('keydown', this._onKey, true);
  }

  show() {
    this.open = true;
    this.listeningFor = null;
    this.root.classList.remove('hidden');
    this.render();
  }

  hide() {
    this.open = false;
    this.listeningFor = null;
    this.root.classList.add('hidden');

    if (this.onClose) {
      this.onClose();
    }
  }

  toggle() {
    if (this.open) {
      this.hide();
      return false;
    }

    this.show();
    return true;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey, true);
  }
}
