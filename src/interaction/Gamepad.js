// gamepad support. the api has no events for sticks, you just poll it
// every frame and read whatever is there.

const DEAD_ZONE = 0.12;

// xbox layout. ps controllers report the same indices in chrome
const BTN = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  BACK: 8,
  START: 9
};

function curve(v) {
  const a = Math.abs(v);

  if (a < DEAD_ZONE) {
    return 0;
  }

  // rescale so the stick still reaches 1 after the dead zone is cut
  const scaled = (a - DEAD_ZONE) / (1 - DEAD_ZONE);

  // squared for finer control near the centre
  return Math.sign(v) * scaled * scaled;
}

export class GamepadInput {

  constructor() {
    this.index = null;
    this.connected = false;

    this.axes = {
      pitch: 0,
      yaw: 0,
      roll: 0
    };

    this.thrust = 0;
    this.reverse = 0;
    this.firing = false;

    this.onConnect = null;
    this.onButton = null;

    this._prevButtons = [];

    const self = this;

    window.addEventListener('gamepadconnected', function (ev) {
      self.index = ev.gamepad.index;
      self.connected = true;

      if (self.onConnect) {
        self.onConnect(ev.gamepad);
      }
    });

    window.addEventListener('gamepaddisconnected', function (ev) {
      if (self.index === ev.gamepad.index) {
        self.index = null;
        self.connected = false;
        self._reset();
      }
    });
  }

  _reset() {
    this.axes.pitch = 0;
    this.axes.yaw = 0;
    this.axes.roll = 0;
    this.thrust = 0;
    this.reverse = 0;
    this.firing = false;
  }

  _pad() {
    if (!navigator.getGamepads) {
      return null;
    }

    const pads = navigator.getGamepads();

    if (this.index !== null && pads[this.index]) {
      return pads[this.index];
    }

    // the connect event does not always fire, so look for one anyway
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) {
        this.index = i;
        this.connected = true;
        return pads[i];
      }
    }

    return null;
  }

  poll() {
    const pad = this._pad();

    if (!pad) {
      if (this.connected) {
        this.connected = false;
        this._reset();
      }
      return false;
    }

    const ax = pad.axes;

    // left stick turns, right stick rolls
    this.axes.yaw = -curve(ax[0] || 0);
    this.axes.pitch = -curve(ax[1] || 0);
    this.axes.roll = -curve(ax[2] || 0);

    // triggers. on some pads they are buttons with a value, on others
    // they come through as axes 4 and 5
    this.thrust = this._trigger(pad, BTN.RT, 5);
    this.reverse = this._trigger(pad, BTN.LT, 4);

    this.firing = this._pressed(pad, BTN.A) || this.thrust > 0.9;

    this._fireButtonEvents(pad);

    return true;
  }

  _trigger(pad, buttonIndex, axisIndex) {
    const b = pad.buttons[buttonIndex];

    if (b && typeof b.value === 'number' && b.value > 0) {
      return b.value;
    }

    const a = pad.axes[axisIndex];

    if (typeof a === 'number') {
      // these sit at -1 when released on some pads
      return Math.max(0, (a + 1) / 2);
    }

    return 0;
  }

  _pressed(pad, i) {
    const b = pad.buttons[i];
    return b ? b.pressed === true : false;
  }

  // only report the frame a button goes down, not every frame its held
  _fireButtonEvents(pad) {
    if (!this.onButton) {
      return;
    }

    for (let i = 0; i < pad.buttons.length; i++) {
      const down = pad.buttons[i].pressed;

      if (down && !this._prevButtons[i]) {
        this.onButton(i);
      }

      this._prevButtons[i] = down;
    }
  }
}

export { BTN as GAMEPAD_BUTTONS };
