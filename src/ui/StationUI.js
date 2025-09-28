import { store } from '../util/storage.js';
import { formatCredits } from '../util/mathx.js';
import { SUPPLIES, WEAPON_SHOP, applySupply } from '../game/Trade.js';
import { weaponById } from '../game/WeaponTypes.js';
import { CATEGORIES, UPGRADES } from '../game/Upgrades.js';

// the screen you get while docked. four tabs: sell ore, buy supplies,
// buy upgrades, take contracts.

const TABS = [
  { id: 'market', label: 'market' },
  { id: 'supplies', label: 'supplies' },
  { id: 'upgrades', label: 'upgrades' },
  { id: 'missions', label: 'contracts' }
];

export class StationUI {

  constructor(ctx, opts) {
    const o = opts || {};

    // ctx holds the live systems: ship, shields, cargo, market, upgrades,
    // missions, loadout, station, clock
    this.ctx = ctx;

    this.tab = 'market';
    this.open = false;

    this.onUndock = null;
    this.onMessage = null;

    this.root = document.createElement('div');
    this.root.id = 'station-screen';
    this.root.className = 'hidden';

    this._build();

    (o.parent || document.body).appendChild(this.root);
  }

  _build() {
    this.header = document.createElement('div');
    this.header.className = 'st-header';

    this.title = document.createElement('h2');
    this.title.textContent = 'docked';

    this.credits = document.createElement('div');
    this.credits.className = 'st-credits';

    this.header.appendChild(this.title);
    this.header.appendChild(this.credits);

    // tab strip
    this.tabStrip = document.createElement('div');
    this.tabStrip.className = 'st-tabs';

    this.tabButtons = {};

    const self = this;

    for (let i = 0; i < TABS.length; i++) {
      const def = TABS[i];

      const btn = document.createElement('button');
      btn.className = 'st-tab';
      btn.textContent = def.label;

      btn.addEventListener('click', function () {
        self.setTab(def.id);
      });

      this.tabStrip.appendChild(btn);
      this.tabButtons[def.id] = btn;
    }

    this.body = document.createElement('div');
    this.body.className = 'st-body';

    this.footer = document.createElement('div');
    this.footer.className = 'st-footer';

    this.status = document.createElement('div');
    this.status.className = 'st-status';

    this.undockBtn = document.createElement('button');
    this.undockBtn.className = 'big-btn';
    this.undockBtn.textContent = 'undock';

    this.undockBtn.addEventListener('click', function () {
      if (self.onUndock) {
        self.onUndock();
      }
    });

    this.footer.appendChild(this.status);
    this.footer.appendChild(this.undockBtn);

    this.root.appendChild(this.header);
    this.root.appendChild(this.tabStrip);
    this.root.appendChild(this.body);
    this.root.appendChild(this.footer);
  }

  show() {
    this.open = true;
    this.root.classList.remove('hidden');

    // regenerate the board each time you dock
    this.ctx.missions.refreshOffers(this.ctx.director ? this.ctx.director.wave : 1);

    // hand over any delivery cargo automatically
    const done = this.ctx.missions.turnIn(this.ctx.cargo);

    for (let i = 0; i < done.length; i++) {
      store.addCredits(done[i].reward);
      store.bump('missionsDone');
      this._say('contract paid: ' + done[i].rewardText());
    }

    this.setTab(this.tab);
  }

  hide() {
    this.open = false;
    this.root.classList.add('hidden');
  }

  setTab(id) {
    this.tab = id;

    const keys = Object.keys(this.tabButtons);

    for (let i = 0; i < keys.length; i++) {
      const btn = this.tabButtons[keys[i]];

      if (keys[i] === id) {
        btn.classList.add('st-tab-on');
      } else {
        btn.classList.remove('st-tab-on');
      }
    }

    this.render();
  }

  _say(text) {
    this.status.textContent = text;

    if (this.onMessage) {
      this.onMessage(text);
    }
  }

  render() {
    this.title.textContent = this.ctx.station ? this.ctx.station.name : 'docked';
    this.credits.textContent = formatCredits(store.getCredits()) + ' cr';

    this.body.innerHTML = '';

    if (this.tab === 'market') {
      this._renderMarket();
    } else if (this.tab === 'supplies') {
      this._renderSupplies();
    } else if (this.tab === 'upgrades') {
      this._renderUpgrades();
    } else {
      this._renderMissions();
    }
  }

  _row(cls) {
    const row = document.createElement('div');
    row.className = 'st-row' + (cls ? ' ' + cls : '');
    this.body.appendChild(row);
    return row;
  }

  _label(parent, text, cls) {
    const el = document.createElement('div');
    el.className = cls || 'st-name';
    el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  _button(parent, text, enabled, fn) {
    const btn = document.createElement('button');
    btn.className = 'st-btn';
    btn.textContent = text;
    btn.disabled = !enabled;

    if (enabled) {
      btn.addEventListener('click', fn);
    }

    parent.appendChild(btn);

    return btn;
  }

  // ---- market ----

  _renderMarket() {
    const cargo = this.ctx.cargo;
    const market = this.ctx.market;

    const head = this._row('st-head');
    this._label(head, 'hold ' + cargo.used() + '/' + cargo.capacity);
    this._label(head, 'worth ' + formatCredits(market.valueOf(cargo)) + ' cr', 'st-right');

    const held = cargo.list();

    if (held.length === 0) {
      const empty = this._row();
      this._label(empty, 'hold is empty. go and mine something.', 'st-dim');
    }

    const self = this;

    for (let i = 0; i < held.length; i++) {
      const entry = held[i];
      const price = market.priceOf(entry.ore.id);

      const row = this._row();

      const swatch = document.createElement('span');
      swatch.className = 'st-swatch';
      swatch.style.background = '#' + entry.ore.color.toString(16).padStart(6, '0');
      row.appendChild(swatch);

      this._label(row, entry.ore.name + ' x' + entry.qty);
      this._label(row, price + ' cr ea', 'st-dim');
      this._label(row, market.trendLabel(entry.ore.id), 'st-trend');

      this._button(row, 'sell', true, function () {
        const result = market.sell(cargo, entry.ore.id, entry.qty);
        store.addCredits(result.credits);
        self._say('sold ' + result.qty + ' for ' + formatCredits(result.credits) + ' cr');
        self.render();
      });
    }

    if (held.length > 1) {
      const all = this._row();

      this._button(all, 'sell everything', true, function () {
        const result = market.sellAll(cargo);
        store.addCredits(result.credits);
        self._say('sold ' + result.qty + ' units for ' + formatCredits(result.credits) + ' cr');
        self.render();
      });
    }

    // current prices, whether you hold any or not
    const pricesHead = this._row('st-head');
    this._label(pricesHead, 'prices today');

    const prices = market.priceList();

    for (let i = 0; i < prices.length; i++) {
      const p = prices[i];

      const row = this._row('st-thin');

      this._label(row, p.ore.name, 'st-dim');
      this._label(row, p.price + ' cr');
      this._label(row, p.spiked ? 'WANTED' : p.label, p.spiked ? 'st-good' : 'st-trend');
    }
  }

  // ---- supplies ----

  _renderSupplies() {
    const self = this;
    const ship = this.ctx.ship;

    const head = this._row('st-head');
    this._label(head, 'hull ' + Math.round(ship.hull) + '/100   fuel ' + Math.round(ship.fuel) + '/100');

    const station = this.ctx.station;

    // repair and refuel are priced on how much you actually need
    const repair = station.repairCost(ship, this.ctx.shields);

    const repairRow = this._row();
    this._label(repairRow, 'full repair');
    this._label(repairRow, repair > 0 ? repair + ' cr' : 'not needed', 'st-dim');

    this._button(repairRow, 'buy', repair > 0 && store.canAfford(repair), function () {
      if (store.spendCredits(repair)) {
        station.performRepair(ship, self.ctx.shields);
        self._say('hull and subsystems repaired');
        self.render();
      }
    });

    const fuel = station.refuelCost(ship);

    const fuelRow = this._row();
    this._label(fuelRow, 'refuel');
    this._label(fuelRow, fuel > 0 ? fuel + ' cr' : 'tank is full', 'st-dim');

    this._button(fuelRow, 'buy', fuel > 0 && store.canAfford(fuel), function () {
      if (store.spendCredits(fuel)) {
        station.performRefuel(ship);
        self._say('tank full');
        self.render();
      }
    });

    for (let i = 0; i < SUPPLIES.length; i++) {
      const def = SUPPLIES[i];

      // repair and fuel are handled above with dynamic pricing
      if (def.id === 'repair' || def.id === 'fuel') {
        continue;
      }

      const row = this._row();

      this._label(row, def.name);
      this._label(row, def.description, 'st-dim');
      this._label(row, def.price + ' cr');

      this._button(row, 'buy', store.canAfford(def.price), function () {
        if (store.spendCredits(def.price)) {
          const msg = applySupply(def.id, self.ctx);
          self._say(msg);
          self.render();
        }
      });
    }

    const catRow = this._row('st-cat');
    this._label(catRow, 'weapons');

    for (let i = 0; i < WEAPON_SHOP.length; i++) {
      const entry = WEAPON_SHOP[i];
      const def = weaponById(entry.id);
      const owned = this.ctx.loadout.has(entry.id);

      const row = this._row();

      this._label(row, def.name);
      this._label(row, entry.description, 'st-dim');

      if (owned) {
        this._label(row, 'owned', 'st-good');
      } else {
        this._label(row, entry.price + ' cr');

        this._button(row, 'buy', store.canAfford(entry.price), function () {
          if (store.spendCredits(entry.price)) {
            self.ctx.loadout.own(entry.id);

            // remember it, weapons are permanent
            const owned = store.getSetting('ownedWeapons', []);
            owned.push(entry.id);
            store.setSetting('ownedWeapons', owned);

            self._say(def.name + ' installed');
            self.render();
          }
        });
      }
    }
  }

  // ---- upgrades ----

  _renderUpgrades() {
    const self = this;
    const mgr = this.ctx.upgrades;

    const head = this._row('st-head');
    this._label(head, 'installed ' + mgr.totalLevels() + '/' + mgr.maxLevels());

    for (let c = 0; c < CATEGORIES.length; c++) {
      const cat = CATEGORIES[c];

      const catRow = this._row('st-cat');
      this._label(catRow, cat);

      const list = mgr.byCategory(cat);

      for (let i = 0; i < list.length; i++) {
        const def = list[i];
        const level = mgr.levelOf(def.id);
        const maxed = mgr.isMaxed(def.id);
        const cost = mgr.costOf(def.id);

        const row = this._row();

        this._label(row, def.name);

        // pips showing how far along this upgrade is
        const pips = document.createElement('div');
        pips.className = 'st-pips';

        for (let p = 0; p < def.levels; p++) {
          const pip = document.createElement('span');
          pip.className = 'st-pip' + (p < level ? ' st-pip-on' : '');
          pips.appendChild(pip);
        }

        row.appendChild(pips);

        this._label(row, def.label(level), 'st-dim');

        if (maxed) {
          this._label(row, 'maxed', 'st-good');
        } else {
          this._label(row, cost + ' cr');

          this._button(row, 'buy', mgr.canBuy(def.id), function () {
            const result = mgr.buy(def.id);

            if (result.ok) {
              mgr.applyTo(self.ctx);
              self._say(def.name + ' now level ' + result.level);
              self.render();
            } else {
              self._say(result.reason);
            }
          });
        }
      }
    }
  }

  // ---- contracts ----

  _renderMissions() {
    const self = this;
    const board = this.ctx.missions;
    const day = this.ctx.clock ? this.ctx.clock.time : 0;

    const head = this._row('st-head');
    this._label(head, 'active ' + board.activeCount() + '/' + board.maxActive);
    this._label(head, 'completed ' + board.completedCount(), 'st-dim');

    if (board.active.length > 0) {
      const activeHead = this._row('st-cat');
      this._label(activeHead, 'in progress');

      for (let i = 0; i < board.active.length; i++) {
        const m = board.active[i];

        const row = this._row();

        this._label(row, m.title());
        this._label(row, m.progressText(), 'st-dim');
        this._label(row, m.rewardText());

        if (m.complete) {
          this._label(row, 'ready to claim', 'st-good');
        } else {
          this._label(row, Math.round(m.daysLeft(day)) + 'd left', 'st-trend');

          this._button(row, 'drop', true, function () {
            board.abandon(m);
            self._say('contract abandoned');
            self.render();
          });
        }
      }
    }

    const offerHead = this._row('st-cat');
    this._label(offerHead, 'available');

    if (board.offered.length === 0) {
      const none = this._row();
      this._label(none, 'nothing on the board right now.', 'st-dim');
    }

    for (let i = 0; i < board.offered.length; i++) {
      const m = board.offered[i];

      const row = this._row('st-mission');

      const text = document.createElement('div');
      text.className = 'st-mission-text';

      const t = document.createElement('div');
      t.className = 'st-name';
      t.textContent = m.title();

      const b = document.createElement('div');
      b.className = 'st-dim';
      b.textContent = m.brief();

      text.appendChild(t);
      text.appendChild(b);
      row.appendChild(text);

      this._label(row, m.rewardText());

      this._button(row, 'accept', board.canAccept(), function () {
        const result = board.accept(m, day);

        if (result.ok) {
          self._say('contract accepted');
        } else {
          self._say(result.reason);
        }

        self.render();
      });
    }
  }
}
