// no test framework, just node. these are the modules that do not touch
// three.js or the dom, which is most of the actual logic.
//
//   node tests/smoke.mjs
//
// it stubs localStorage and performance, imports the real modules and
// checks them. it has caught two real bugs so far: the pool recycling
// live bullets, and a NaN in the orbit code for circular orbits.

const store = new Map();

globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  },
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  addEventListener: () => {},
  removeEventListener: () => {}
};

globalThis.performance = globalThis.performance || { now: () => Date.now() };

let pass = 0;
let fail = 0;

function ok(name, cond, detail) {
  if (cond) {
    pass++;
  } else {
    fail++;
    console.log('  FAIL: ' + name + (detail ? '  -> ' + detail : ''));
  }
}

function near(a, b, tol) {
  return Math.abs(a - b) <= (tol === undefined ? 1e-6 : tol);
}

// ---- orbital math ----

const orb = await import('../src/physics/orbital.js');

ok('wrapAngle keeps range', orb.wrapAngle(-1) > 0 && orb.wrapAngle(-1) < orb.TWO_PI);
ok('wrapAngle of 0', near(orb.wrapAngle(0), 0));

// kepler: E - e sin E should equal M for the solved E
for (const e of [0, 0.0167, 0.2056, 0.6, 0.9]) {
  for (let i = 0; i < 12; i++) {
    const M = (i / 12) * orb.TWO_PI;
    const E = orb.solveKepler(M, e);
    const back = E - e * Math.sin(E);
    ok('kepler e=' + e + ' M=' + M.toFixed(2), near(back, M, 1e-6),
      'got ' + back.toFixed(9) + ' want ' + M.toFixed(9));
  }
}

ok('circular orbit E==M', near(orb.solveKepler(1.234, 0), 1.234));

// an ellipse: perihelion closer than aphelion
const rPeri = orb.radiusAt(10, 0.3, 0);
const rAph = orb.radiusAt(10, 0.3, Math.PI);
ok('perihelion < aphelion', rPeri < rAph, rPeri.toFixed(3) + ' vs ' + rAph.toFixed(3));
ok('semi major axis holds', near((rPeri + rAph) / 2, 10, 1e-9));

// position should stay on the ellipse
const cfg = { orbitRadius: 10, eccentricity: 0.25, inclination: 7, orbitSpeed: 0.01, phase: 0.4 };
const out = { x: 0, y: 0, z: 0 };

let minR = Infinity;
let maxR = -Infinity;

for (let t = 0; t < 2000; t += 7) {
  orb.ellipticalPosition(cfg, t, out);
  const r = Math.sqrt(out.x * out.x + out.y * out.y + out.z * out.z);

  ok('position finite', isFinite(r));
  minR = Math.min(minR, r);
  maxR = Math.max(maxR, r);
}

ok('orbit respects perihelion', minR > 7.4 && minR < 7.6, 'min ' + minR.toFixed(3));
ok('orbit respects aphelion', maxR > 12.4 && maxR < 12.6, 'max ' + maxR.toFixed(3));

const path = orb.orbitPathPoints(cfg, 64);
ok('orbit path closes', path.length === 65 && near(path[0].x, path[64].x, 1e-9));

// ---- mathx ----

const mx = await import('../src/util/mathx.js');

ok('clamp low', mx.clamp(-5, 0, 1) === 0);
ok('clamp high', mx.clamp(5, 0, 1) === 1);
ok('lerp mid', near(mx.lerp(0, 10, 0.5), 5));
ok('inverseLerp', near(mx.inverseLerp(0, 10, 2.5), 0.25));
ok('remap', near(mx.remap(5, 0, 10, 100, 200), 150));
ok('smoothstep ends', near(mx.smoothstep(0), 0) && near(mx.smoothstep(1), 1));
ok('angleDelta wraps', near(mx.angleDelta(0.1, 6.2), -0.183185, 1e-4));
ok('seeded rng repeats', (() => {
  const a = mx.seededRandom(42);
  const b = mx.seededRandom(42);
  for (let i = 0; i < 20; i++) {
    if (a() !== b()) return false;
  }
  return true;
})());
ok('damp approaches', (() => {
  let v = 0;
  for (let i = 0; i < 200; i++) v = mx.damp(v, 10, 5, 0.016);
  return v > 9.9 && v <= 10;
})());
ok('formatCredits k', mx.formatCredits(12500) === '12.5k', mx.formatCredits(12500));
ok('formatCredits M', mx.formatCredits(2500000) === '2.50M', mx.formatCredits(2500000));
ok('pickWeighted respects zero', (() => {
  for (let i = 0; i < 50; i++) {
    const v = mx.pickWeighted([{ value: 'a', weight: 1 }, { value: 'b', weight: 0 }]);
    if (v === 'b') return false;
  }
  return true;
})());

const cd = new mx.Cooldown(1);
ok('cooldown starts ready', cd.ready());
ok('cooldown use', cd.use() === true);
ok('cooldown blocks', cd.use() === false);
cd.tick(1.01);
ok('cooldown recovers', cd.ready());

const sm = new mx.Smoothed(4);
sm.push(0); sm.push(10); sm.push(0); sm.push(10);
ok('smoothed averages', near(sm.value, 5));

// ---- pool ----

const poolMod = await import('../src/util/pool.js');

let made = 0;
const pool = new poolMod.Pool(() => ({ id: made++, live: false }), {
  prefill: 2,
  max: 4,
  whenEmpty: 'skip',
  reset: (o) => { o.live = false; }
});

const a1 = pool.borrow();
const a2 = pool.borrow();
ok('pool reuses prefill', made === 2, 'made ' + made);
pool.borrow();
pool.borrow();
ok('pool respects max', pool.borrow() === null);
ok('pool active count', pool.activeCount() === 4);
pool.release(a1);
ok('release returns to free', pool.freeCount() === 1 && pool.activeCount() === 3);
pool.sweep(() => true);
ok('sweep clears', pool.activeCount() === 0);
ok('released objects reset', a2.live === false);

// ---- spatial grid ----

const sp = await import('../src/physics/spatial.js');

const grid = new sp.SpatialGrid(2);
grid.insert(0, 0, 0, 'origin');
grid.insert(1.5, 0, 0, 'close');
grid.insert(50, 0, 0, 'far');

const hits = grid.query(0, 0, 0, 2);
ok('grid finds near', hits.indexOf('origin') !== -1 && hits.indexOf('close') !== -1);
ok('grid excludes far', hits.indexOf('far') === -1);
ok('grid counts', grid.count === 3);

// negative coordinates were a real bug with packed integer keys
grid.clear();
grid.insert(-7.5, -3.2, -9.9, 'neg');
ok('grid handles negatives', grid.query(-7.5, -3.2, -9.9, 1).indexOf('neg') !== -1);
ok('grid clear resets', grid.count === 1);

// fake belt for the index
const fakeBelt = {
  count: 300,
  alive: new Uint8Array(300).fill(1),
  angle: new Float32Array(300),
  speed: new Float32Array(300),
  radius: new Float32Array(300),
  height: new Float32Array(300)
};

for (let i = 0; i < 300; i++) {
  fakeBelt.angle[i] = (i / 300) * Math.PI * 2;
  fakeBelt.radius[i] = 17 + (i % 3) * 0.4;
  fakeBelt.speed[i] = 0;
}

const index = new sp.BeltIndex(fakeBelt, 2.2);
const found = index.near({ x: 17, y: 0, z: 0 }, 2.5, 0);

ok('belt index returns candidates', found.length > 0 && found.length < 300,
  'found ' + found.length);
ok('belt index caches per time', (() => {
  const before = index.rebuilds;
  index.near({ x: 0, y: 0, z: 0 }, 1, 0);
  return index.rebuilds === before;
})());
ok('belt index rebuilds on new time', (() => {
  const before = index.rebuilds;
  index.near({ x: 0, y: 0, z: 0 }, 1, 5);
  return index.rebuilds === before + 1;
})());

// ---- storage ----

const st = await import('../src/util/storage.js');

st.store.wipe();
ok('save starts empty', st.store.getCredits() === 0);
st.store.addCredits(500);
ok('credits add', st.store.getCredits() === 500);
ok('cannot overspend', st.store.spendCredits(900) === false);
ok('spend works', st.store.spendCredits(200) === true && st.store.getCredits() === 300);
st.store.setUpgradeLevel('hull', 3);
ok('upgrade level persists', st.store.upgradeLevel('hull') === 3);
st.store.save();
ok('save round trips', (() => {
  const copy = new st.SaveStore();
  return copy.getCredits() === 300 && copy.upgradeLevel('hull') === 3;
})());
ok('corrupt save recovers', (() => {
  store.set('orbital.save.v2', '{not json');
  const copy = new st.SaveStore();
  return copy.getCredits() === 0;
})());

st.store.wipe();
st.store.recordScore({ score: 100, wave: 2 });
st.store.recordScore({ score: 900, wave: 5 });
st.store.recordScore({ score: 400, wave: 3 });
ok('scores sorted', st.store.topScores()[0].score === 900);
ok('best score tracked', st.store.stat('bestScore') === 900);
ok('achievement unlocks once', st.store.unlockAchievement('x') === true &&
  st.store.unlockAchievement('x') === false);

// ---- weapons ----

const wt = await import('../src/game/WeaponTypes.js');

ok('weaponById falls back', wt.weaponById('nope').id === 'pulse');
ok('all weapons have cooldown', wt.WEAPONS.every((w) => w.cooldown !== undefined));

const sink = new wt.HeatSink({});
for (let i = 0; i < 50; i++) sink.add(0.1);
ok('heat locks out', sink.locked === true);
for (let i = 0; i < 400; i++) sink.update(0.016);
ok('heat releases', sink.locked === false, 'heat ' + sink.value.toFixed(2));

const cell = new wt.EnergyCell({ max: 10 });
ok('energy drains', cell.drain(4) === true && near(cell.value, 6));
ok('energy blocks overdraw', cell.drain(100) === false);

const lo = new wt.Loadout();
ok('starts with pulse and beam', lo.has('pulse') && lo.has('beam'));
ok('missiles start empty', lo.ammoFor('missile') === 0);
ok('cannot fire without ammo', lo.useAmmo('missile', 1) === false);
lo.addAmmo('missile', 5);
ok('ammo adds', lo.ammoFor('missile') === 5);
ok('ammo caps', (() => { lo.addAmmo('missile', 999); return lo.ammoFor('missile') === lo.maxAmmo.missile; })());
ok('pulse ammo unlimited', lo.ammoFor('pulse') === Infinity);
ok('cycles weapons', (() => { const first = lo.currentId(); lo.next(); return lo.currentId() !== first; })());

// ---- upgrades ----

const up = await import('../src/game/Upgrades.js');

st.store.wipe();

const mgr = new up.UpgradeManager({});
ok('base stats present', mgr.stats.hullMax === 100);
ok('cannot buy broke', mgr.buy('hull').ok === false);

st.store.addCredits(100000);
const bought = mgr.buy('hull');
ok('buy succeeds', bought.ok === true && bought.level === 1);
ok('stats recomputed', mgr.stats.hullMax === 125, 'hull ' + mgr.stats.hullMax);
ok('cost grows', mgr.costOf('hull') > up.upgradeById('hull').baseCost);

for (let i = 0; i < 10; i++) mgr.buy('hull');
ok('respects max level', mgr.isMaxed('hull') === true);
ok('maxed cost zero', mgr.costOf('hull') === 0);
ok('categories cover all', up.CATEGORIES.reduce((n, c) => n + mgr.byCategory(c).length, 0) === up.UPGRADES.length);

// applyTo should push numbers into fake systems
const fakeCtx = {
  ship: { hull: 50, hullMax: 100 },
  cargo: { setCapacity(n) { this.capacity = n; } },
  loadout: { maxAmmo: { missile: 0 } }
};

mgr.applyTo(fakeCtx);
ok('applyTo sets hull cap', fakeCtx.ship.hullMax === mgr.stats.hullMax);
ok('applyTo sets cargo', fakeCtx.cargo.capacity === mgr.stats.cargoCapacity);

// ---- game state ----

const gs = await import('../src/game/GameState.js');

const game = new gs.GameState();
ok('starts in menu', game.is(gs.STATE.MENU));
game.start();
ok('start plays', game.isPlaying());
game.togglePause();
ok('pause works', game.is(gs.STATE.PAUSED));
game.togglePause();
ok('resume works', game.isPlaying());
game.addScore(250);
ok('score adds', game.score === 250);
ok('wave budget grows', game.droneCountForWave(1) < game.droneCountForWave(9));
ok('wave count caps', game.droneCountForWave(99) <= 8);
game.die();
ok('die moves state', game.is(gs.STATE.DEAD));
ok('cannot win after death', (() => { game.win(); return game.is(gs.STATE.DEAD); })());

// ---- achievements ----

const ach = await import('../src/game/Achievements.js');

st.store.wipe();
const tracker = new ach.AchievementTracker({});
ok('nothing unlocked at first', tracker.unlockedCount() === 0);
st.store.bump('kills', 1);
tracker.check();
ok('first blood unlocks', st.store.hasAchievement('first_blood'));
ok('unlocked count tracks', tracker.unlockedCount() === 1);
ok('total matches list', tracker.total() === ach.ACHIEVEMENTS.length);
ok('every achievement has a check', ach.ACHIEVEMENTS.every((a) => typeof a.check === 'function'));

// ---- timekeeper ----

const tk = await import('../src/physics/timekeeper.js');

const clock = new tk.Timekeeper({ daysPerSecond: 6 });
clock.tick();
ok('clock advances', clock.time >= 0);
clock.pause();
const frozen = clock.time;
clock.tick();
ok('pause freezes sim', clock.time === frozen);
clock.resume();
ok('resume unfreezes', clock.paused === false);
ok('scale applies', (() => { clock.setScale(4); return clock.getScale() === 4; })());
ok('formats elapsed', typeof clock.formatElapsed() === 'string');

// ---- events ----

const ev = await import('../src/util/events.js');

let got = 0;
const off = ev.bus.on('test', () => { got++; });
ev.bus.emit('test');
ok('handler fires', got === 1);
off();
ev.bus.emit('test');
ok('unsubscribe works', got === 1);
ev.bus.once('solo', () => { got++; });
ev.bus.emit('solo');
ev.bus.emit('solo');
ok('once only fires once', got === 2);
ok('event names unique', (() => {
  const vals = Object.values(ev.EV);
  return new Set(vals).size === vals.length;
})());

console.log('');
console.log('passed ' + pass + ', failed ' + fail);

process.exit(fail > 0 ? 1 : 0);
