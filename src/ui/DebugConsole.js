import { bus } from '../util/events.js';
import { store } from '../util/storage.js';

// a little command line. opens on backtick. i got tired of reloading
// and grinding credits every time i wanted to test the upgrade screen.

export class DebugConsole {

  constructor(ctx, opts) {
    const o = opts || {};

    this.ctx = ctx;
    this.open = false;

    this.history = [];
    this.historyIndex = -1;

    this.commands = {};

    this.root = document.createElement('div');
    this.root.id = 'console';
    this.root.className = 'hidden';

    this.output = document.createElement('div');
    this.output.className = 'con-output';

    this.inputRow = document.createElement('div');
    this.inputRow.className = 'con-input-row';

    const prompt = document.createElement('span');
    prompt.className = 'con-prompt';
    prompt.textContent = '>';

    this.input = document.createElement('input');
    this.input.className = 'con-input';
    this.input.type = 'text';
    this.input.spellcheck = false;
    this.input.autocomplete = 'off';

    this.inputRow.appendChild(prompt);
    this.inputRow.appendChild(this.input);

    this.root.appendChild(this.output);
    this.root.appendChild(this.inputRow);

    (o.parent || document.body).appendChild(this.root);

    this._bind();
    this._register();

    this.print('console ready. type help.');
  }

  _bind() {
    const self = this;

    this.input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        const text = self.input.value.trim();
        self.input.value = '';

        if (text) {
          self.history.push(text);
          self.historyIndex = self.history.length;
          self.run(text);
        }

        ev.stopPropagation();
        return;
      }

      if (ev.key === 'ArrowUp') {
        ev.preventDefault();

        if (self.historyIndex > 0) {
          self.historyIndex--;
          self.input.value = self.history[self.historyIndex];
        }

        return;
      }

      if (ev.key === 'ArrowDown') {
        ev.preventDefault();

        if (self.historyIndex < self.history.length - 1) {
          self.historyIndex++;
          self.input.value = self.history[self.historyIndex];
        } else {
          self.historyIndex = self.history.length;
          self.input.value = '';
        }

        return;
      }

      if (ev.key === 'Tab') {
        ev.preventDefault();
        self._complete();
        return;
      }

      // dont let the game see keys typed in here
      ev.stopPropagation();
    });
  }

  _complete() {
    const typed = this.input.value.trim();

    if (!typed) {
      return;
    }

    const names = Object.keys(this.commands);
    const matches = [];

    for (let i = 0; i < names.length; i++) {
      if (names[i].indexOf(typed) === 0) {
        matches.push(names[i]);
      }
    }

    if (matches.length === 1) {
      this.input.value = matches[0] + ' ';
    } else if (matches.length > 1) {
      this.print(matches.join('  '));
    }
  }

  register(name, help, fn) {
    this.commands[name] = { help: help, fn: fn };
  }

  print(text, cls) {
    const line = document.createElement('div');
    line.className = 'con-line' + (cls ? ' ' + cls : '');
    line.textContent = text;

    this.output.appendChild(line);

    // keep the log from growing without limit
    while (this.output.childNodes.length > 120) {
      this.output.removeChild(this.output.firstChild);
    }

    this.output.scrollTop = this.output.scrollHeight;
  }

  run(text) {
    this.print('> ' + text, 'con-echo');

    const parts = text.split(/\s+/);
    const name = parts.shift();

    const cmd = this.commands[name];

    if (!cmd) {
      this.print('no such command: ' + name, 'con-err');
      return;
    }

    try {
      const result = cmd.fn(parts);

      if (result !== undefined && result !== null) {
        this.print(String(result));
      }
    } catch (err) {
      this.print('error: ' + err.message, 'con-err');
    }
  }

  _register() {
    const self = this;
    const ctx = this.ctx;

    this.register('help', 'list commands', function () {
      const names = Object.keys(self.commands).sort();

      for (let i = 0; i < names.length; i++) {
        self.print('  ' + names[i] + ' - ' + self.commands[names[i]].help);
      }

      return null;
    });

    this.register('credits', 'credits <n> - add credits', function (args) {
      const n = parseInt(args[0], 10) || 1000;
      store.addCredits(n);
      return 'credits now ' + store.getCredits();
    });

    this.register('god', 'toggle invulnerability', function () {
      ctx.cheats.god = !ctx.cheats.god;
      return 'god mode ' + (ctx.cheats.god ? 'on' : 'off');
    });

    this.register('noclip', 'toggle collisions', function () {
      ctx.cheats.noclip = !ctx.cheats.noclip;
      return 'collisions ' + (ctx.cheats.noclip ? 'off' : 'on');
    });

    this.register('spawn', 'spawn <type> <n> - spawn enemies', function (args) {
      const type = args[0] || 'drone';
      const n = parseInt(args[1], 10) || 1;

      let made = 0;

      for (let i = 0; i < n; i++) {
        if (ctx.director.spawn(ctx.enemyType(type), ctx.ship)) {
          made++;
        }
      }

      return 'spawned ' + made + ' ' + type;
    });

    this.register('boss', 'spawn the boss', function () {
      ctx.spawnBoss();
      return 'boss inbound';
    });

    this.register('wave', 'wave <n> - jump to a wave', function (args) {
      const n = parseInt(args[0], 10);

      if (isNaN(n)) {
        return 'current wave ' + ctx.director.wave;
      }

      ctx.director.wave = n;
      return 'wave set to ' + n;
    });

    this.register('ore', 'ore <id> <n> - add ore to the hold', function (args) {
      const id = args[0] || 'iron';
      const n = parseInt(args[1], 10) || 5;

      const taken = ctx.cargo.add(id, n);

      return 'added ' + taken + ' ' + id;
    });

    this.register('tp', 'tp <planet> - teleport to a body', function (args) {
      const name = (args[0] || '').toLowerCase();

      for (let i = 0; i < ctx.planets.length; i++) {
        const p = ctx.planets[i];

        if (p.id === name) {
          const pos = p.getWorldPosition();

          ctx.ship.root.position.set(
            pos.x,
            pos.y + 3,
            pos.z + p.radius * 5);

          ctx.ship.velocity.set(0, 0, 0);

          return 'moved to ' + p.name;
        }
      }

      if (name === 'station' && ctx.station) {
        const sp = ctx.station.root.position;
        ctx.ship.root.position.set(sp.x, sp.y + 4, sp.z + 7);
        ctx.ship.velocity.set(0, 0, 0);
        return 'moved to the station';
      }

      return 'no body called ' + name;
    });

    this.register('heal', 'full hull, shields and fuel', function () {
      ctx.ship.hull = ctx.ship.hullMax || 100;
      ctx.ship.fuel = 100;

      if (ctx.shields) {
        ctx.shields.repairAll();
      }

      return 'patched up';
    });

    this.register('scan', 'scan every planet', function () {
      for (let i = 0; i < ctx.planets.length; i++) {
        ctx.objectives.scanned[ctx.planets[i].id] = true;
      }

      return 'all scanned';
    });

    this.register('upgrade', 'upgrade <id> - buy one level', function (args) {
      const id = args[0];

      if (!id) {
        return 'which one?';
      }

      const result = ctx.upgrades.buy(id);

      if (!result.ok) {
        return result.reason;
      }

      ctx.upgrades.applyTo(ctx);

      return id + ' now level ' + result.level;
    });

    this.register('maxed', 'buy every upgrade (free)', function () {
      const list = ctx.upgradeList();

      for (let i = 0; i < list.length; i++) {
        store.setUpgradeLevel(list[i].id, list[i].levels);
      }

      ctx.upgrades.recompute();
      ctx.upgrades.applyTo(ctx);

      return 'everything maxed';
    });

    this.register('stats', 'show save stats', function () {
      const s = store.allStats();
      const keys = Object.keys(s).sort();

      for (let i = 0; i < keys.length; i++) {
        self.print('  ' + keys[i] + ': ' + s[keys[i]]);
      }

      return null;
    });

    this.register('events', 'recent events on the bus', function () {
      for (let i = 0; i < bus.log.length; i++) {
        self.print('  ' + bus.log[i].type);
      }

      return bus.log.length + ' events';
    });

    this.register('grid', 'spatial grid stats', function () {
      if (!ctx.beltIndex) {
        return 'no index';
      }

      const s = ctx.beltIndex.stats();

      return 'cells ' + s.used + '  items ' + s.items +
        '  biggest ' + s.biggest + '  avg ' + s.average.toFixed(1);
    });

    this.register('wipe', 'delete the save', function () {
      store.wipe();
      return 'save wiped. reload to start clean.';
    });

    this.register('clear', 'clear the console', function () {
      self.output.innerHTML = '';
      return null;
    });
  }

  show() {
    this.open = true;
    this.root.classList.remove('hidden');
    this.input.focus();
  }

  hide() {
    this.open = false;
    this.root.classList.add('hidden');
    this.input.blur();
  }

  toggle() {
    if (this.open) {
      this.hide();
      return false;
    }

    this.show();
    return true;
  }
}
