// keyboard handling. started as one keydown listener in main.js with a
// switch statement and it got out of hand within about a day, so now
// bindings get registered by name and this thing owns the listener.

export class InputMap {

  constructor(target) {
    this.target = target || window;

    // key -> { action, description }
    this.bindings = {};

    // things like ctrl/shift held down
    this.mods = {
      shift: false,
      ctrl: false,
      alt: false
    };

    this.enabled = true;

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);

    this.target.addEventListener('keydown', this._onKeyDown);
    this.target.addEventListener('keyup', this._onKeyUp);
  }

  // key is matched case insensitively, so 'r' catches R as well
  bind(key, description, action) {
    this.bindings[key.toLowerCase()] = {
      action: action,
      description: description,
      key: key
    };
  }

  unbind(key) {
    delete this.bindings[key.toLowerCase()];
  }

  _handleKeyDown(ev) {
    if (!this.enabled) {
      return;
    }

    this.mods.shift = ev.shiftKey;
    this.mods.ctrl = ev.ctrlKey;
    this.mods.alt = ev.altKey;

    // dont steal keys while someone is typing in an input. there arent
    // any yet but there will be when i add the search box
    const tag = ev.target && ev.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return;
    }

    // browser shortcuts should still work
    if (ev.ctrlKey || ev.metaKey) {
      return;
    }

    const key = this._normalise(ev);
    const binding = this.bindings[key];

    if (!binding) {
      return;
    }

    // space scrolls the page by default which was making the whole
    // canvas jump down 40px every time i tried to pause
    ev.preventDefault();

    binding.action(ev);
  }

  _handleKeyUp(ev) {
    this.mods.shift = ev.shiftKey;
    this.mods.ctrl = ev.ctrlKey;
    this.mods.alt = ev.altKey;
  }

  // ev.key is ' ' for space and 'Escape' for esc, normalise them into
  // something i can type in a bind() call without squinting
  _normalise(ev) {
    const k = ev.key;

    if (k === ' ') return 'space';
    if (k === 'Escape') return 'esc';
    if (k === 'ArrowLeft') return 'left';
    if (k === 'ArrowRight') return 'right';
    if (k === 'ArrowUp') return 'up';
    if (k === 'ArrowDown') return 'down';

    return k.toLowerCase();
  }

  // for the help overlay. sorted so the list doesnt jump around
  list() {
    const keys = Object.keys(this.bindings);
    keys.sort();

    const out = [];
    for (let i = 0; i < keys.length; i++) {
      const b = this.bindings[keys[i]];
      out.push({
        key: b.key,
        description: b.description
      });
    }

    return out;
  }

  setEnabled(on) {
    this.enabled = on;
  }

  dispose() {
    this.target.removeEventListener('keydown', this._onKeyDown);
    this.target.removeEventListener('keyup', this._onKeyUp);
    this.bindings = {};
  }
}
