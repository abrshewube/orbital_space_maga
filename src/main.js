import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { makePlanetBody, makeSun } from './bodies/PlanetFactory.js';
import { Timekeeper } from './physics/timekeeper.js';
import { BeltIndex } from './physics/spatial.js';
import { OrbitRings } from './scene/OrbitRings.js';
import { Starfield } from './scene/Starfield.js';

import { InputMap } from './interaction/InputMap.js';
import { Picker } from './interaction/Picker.js';

import { Ship } from './game/Ship.js';
import { FlightControls } from './game/FlightControls.js';
import { ChaseCamera } from './game/ChaseCamera.js';
import { ShieldSystem } from './game/Shields.js';
import { AsteroidField } from './game/AsteroidField.js';
import { CollisionSystem } from './game/Collision.js';
import { Weapons } from './game/Weapons.js';
import { MissileSystem } from './game/Missiles.js';
import { Loadout, HeatSink, EnergyCell, weaponById } from './game/WeaponTypes.js';
import { Explosions } from './game/Explosions.js';
import { DebrisField, RockSplitter } from './game/Debris.js';
import { CargoHold, MiningBeam, OrePickups, oreById } from './game/Mining.js';
import { DroneManager } from './game/Drones.js';
import { EnemyDirector, enemyType } from './game/Enemies.js';
import { EnemyFire } from './game/EnemyFire.js';
import { Boss } from './game/Boss.js';
import { Station } from './game/Station.js';
import { Market } from './game/Trade.js';
import { UpgradeManager, UPGRADES } from './game/Upgrades.js';
import { MissionBoard } from './game/Missions.js';
import { Objectives } from './game/Objectives.js';
import { Autopilot } from './game/Autopilot.js';
import { GameState, STATE } from './game/GameState.js';
import { SoundBoard } from './game/Audio.js';
import { MusicDirector } from './game/Music.js';
import { AchievementTracker } from './game/Achievements.js';

import { HUD } from './ui/HUD.js';
import { InfoPanel } from './ui/InfoPanel.js';
import { Screens } from './ui/Screens.js';
import { Radar } from './ui/Radar.js';
import { Labels } from './ui/Labels.js';
import { StarChart } from './ui/StarChart.js';
import { StationUI } from './ui/StationUI.js';
import { SettingsMenu } from './ui/SettingsMenu.js';
import { DebugConsole } from './ui/DebugConsole.js';
import { Tutorial } from './ui/Tutorial.js';

import { DebugStats } from './util/debug.js';
import { store } from './util/storage.js';
import { bus, EV } from './util/events.js';
import { formatCredits } from './util/mathx.js';

const canvas = document.getElementById('c');

const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  2000
);
camera.position.set(0, 18, 45);
camera.lookAt(0, 0, 0);

scene.add(new THREE.AmbientLight(0x222222));

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

// threshold above 1 or the planets glow too. the sun shader pushes past
// 1 on purpose so only it gets caught
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.85,
  0.6,
  1.05
);
composer.addPass(bloom);

// ---- world ----

const planets = [];
let sun = null;

const clock = new Timekeeper({ daysPerSecond: 6 });
const rings = new OrbitRings(scene);
const stars = new Starfield(scene);
const belt = new AsteroidField(scene);
const beltIndex = new BeltIndex(belt, 2.2);

// the belt lookups all go through the grid now. the field keeps its own
// brute force near() for anything that has not been ported over
belt.near = function (point, range, time, out) {
  return beltIndex.near(point, range, time, out);
};

const station = new Station(scene, { orbitRadius: 12.6, phase: 2.2 });
const market = new Market({ seed: 4211 });

// ---- player ----

const START_POS = new THREE.Vector3(0, 2.5, 12.5);

const ship = new Ship();
ship.root.position.copy(START_POS);
scene.add(ship.root);

const flight = new FlightControls(ship, renderer.domElement);
const chase = new ChaseCamera(camera, ship);
chase.snap();

const shields = new ShieldSystem(ship, {});
const cargo = new CargoHold(20);
const loadout = new Loadout();
const heat = new HeatSink({});
const energy = new EnergyCell({});

const missiles = new MissileSystem(scene, {});
const fx = new Explosions(scene);
const debris = new DebrisField(scene, {});
const splitter = new RockSplitter(belt, debris);
const orePickups = new OrePickups(scene, {});
const mining = new MiningBeam(scene, ship, cargo);

const guns = new Weapons(scene, ship, {
  loadout: loadout,
  heat: heat,
  energy: energy,
  missiles: missiles
});

// ---- enemies ----

const drones = new DroneManager(scene, { max: 18 });
const enemyFire = new EnemyFire(scene);
const boss = new Boss(scene, {});
const director = new EnemyDirector(drones, {});

// ---- meta ----

const game = new GameState();
const sfx = new SoundBoard();
const music = new MusicDirector(sfx);
const upgrades = new UpgradeManager({});
const missionBoard = new MissionBoard({ seed: 7703 });
const achievements = new AchievementTracker({});

const keys = new InputMap(window);
const picker = new Picker(camera, renderer.domElement);

const hud = new HUD();
hud.setVisible(false);

const panel = new InfoPanel();
const screens = new Screens(game);
const radar = new Radar({ range: 60 });
const labels = new Labels(camera, { maxDistance: 150 });
const chart = new StarChart({});
const settings = new SettingsMenu({});
const stats = new DebugStats({ visible: false });

stats.attachRenderer(renderer);
radar.setVisible(false);
labels.setVisible(false);

const autopilot = new Autopilot(ship, flight, {});

let objectives = null;
let collisions = null;

// console cheats, flipped from the debug console
const cheats = { god: false, noclip: false };

// everything the station screen, the console and the upgrade system
// need to reach. one object instead of twenty parameters.
const ctx = {
  ship: ship,
  shields: shields,
  flight: flight,
  cargo: cargo,
  loadout: loadout,
  heat: heat,
  energy: energy,
  guns: guns,
  mining: mining,
  market: market,
  missions: missionBoard,
  upgrades: upgrades,
  station: station,
  clock: clock,
  director: director,
  planets: planets,
  drones: drones,
  beltIndex: beltIndex,
  cheats: cheats,
  enemyType: enemyType,
  upgradeList: function () {
    return UPGRADES;
  },
  spawnBoss: function () {
    spawnBoss(director.wave || 1);
  }
};

const stationUI = new StationUI(ctx);
const tutorial = new Tutorial(ctx);
const dev = new DebugConsole(ctx);

let docked = false;
let firing = false;

// ---- damage routing ----

// everything that hurts the player comes through here so shields and
// god mode only have to be handled once
function applyDamage(amount, fromDir, source) {
  if (cheats.god || !ship.alive) {
    return;
  }

  const toHull = shields.absorb(amount, fromDir);

  if (toHull > 0) {
    ship.damage(toHull, source);
  }

  bus.emit(EV.PLAYER_HIT, { amount: amount, hullDamage: toHull, source: source });

  autopilot.interrupt('taking fire');
}

// ---- settings ----

function applySettings() {
  flight.setBindings(settings.bindings());
  flight.setInvertPitch(settings.toggleValue('invertPitch'));
  flight.setSensitivity(settings.sliderValue('sensitivity'));
  flight.setMouseSteer(settings.toggleValue('mouseSteer'));
  flight.dampeners = settings.toggleValue('dampeners');

  labels.setVisible(settings.toggleValue('showLabels') && game.isPlaying());
  radar.setVisible(settings.toggleValue('showRadar') && game.isPlaying());
  rings.setVisible(settings.toggleValue('showOrbits'));

  bloom.enabled = settings.toggleValue('bloom');

  sfx.volume = settings.sliderValue('masterVolume');
  sfx.setMuted(sfx.muted);

  music.setVolume(settings.sliderValue('musicVolume'));

  if (!settings.toggleValue('music')) {
    music.stop();
  }

  const fov = settings.sliderValue('fov');

  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

settings.onChange = applySettings;

// ---- events ----

bus.on(EV.ACHIEVEMENT, function (p) {
  hud.toast('unlocked: ' + p.achievement.name, 'big');
  sfx.scanDone();
});

bus.on(EV.SHIELD_DOWN, function () {
  hud.toast('shields down', 'bad');
  sfx.alarm();
});

bus.on(EV.SUBSYSTEM_HIT, function (p) {
  hud.toast(p.name + ' offline', 'bad');
});

bus.on(EV.CARGO_FULL, function () {
  hud.toast('cargo hold full', 'bad');
});

bus.on(EV.ORE_COLLECTED, function (p) {
  missionBoard.reportMining(p.qty);
});

bus.on(EV.ENEMY_KILLED, function () {
  missionBoard.reportKill();
});

bus.on(EV.NAV_ARRIVED, function (p) {
  hud.toast('arrived at ' + p.name, 'good');
});

// ---- callbacks ----

guns.onFire = function (def) {
  if (def.kind === 'missile') {
    sfx.impact();
  } else {
    sfx.laser();
  }
};

guns.onOverheat = function () {
  hud.toast('weapon overheated', 'bad');
};

guns.onHit = function (idx, killed, at) {
  if (!killed) {
    fx.burst(at, 0.4, 0xaad8ff);
    return;
  }

  const size = belt.getRadius(idx);

  fx.burst(at, size * 6, 0xffb066);
  sfx.explosion(0.7);

  hud.addScore(25);
  game.addScore(25);
  game.rocksDestroyed++;

  splitter.split(idx, clock.time, null);

  // big rocks sometimes leave ore you can scoop up
  if (size > 0.12 && Math.random() < 0.55) {
    const ore = oreById(Math.random() < 0.2 ? 'silica' : 'iron');
    orePickups.drop(at, ore, 1);
  }
};

guns.onDroneHit = function (drone, killed, at) {
  if (!killed) {
    fx.burst(at, 0.5, 0xffd0a0);
    return;
  }

  fx.burst(drone.root.position, 2.2, 0xff8855);
  sfx.explosion(1.4);

  const score = drone.scoreValue();
  const credits = drone.creditValue();

  hud.addScore(score);
  game.addScore(score);
  game.kills++;

  store.addCredits(credits);

  hud.toast(drone.type.name + ' down +' + score, 'good');
};

guns.onBossHit = function (b, killed, at) {
  fx.burst(at, 0.8, 0xffd0a0);

  if (killed) {
    onBossKilled();
  }
};

missiles.onDetonate = function (at, radius) {
  fx.burst(at, radius * 2.2, 0xffa060);
  sfx.explosion(1.6);
  chase.addShake(0.4);
};

mining.onExtract = function (ore, qty, at, destroyed, index) {
  fx.burst(at, 0.5, ore.color);
  hud.toast('+' + qty + ' ' + ore.name, 'good');

  if (destroyed) {
    splitter.split(index, clock.time, null);
    sfx.explosion(0.5);
  }
};

enemyFire.applyDamage = applyDamage;

enemyFire.onPlayerHit = function () {
  hud.flashDamage();
  chase.addShake(0.35);
  sfx.impact();
};

chart.onSelect = function (body, label) {
  if (!body) {
    return;
  }

  autopilot.setTarget(body, body.name || label);
  radar.navTarget = body;
  hud.toast('nav target: ' + (body.name || label));
};

stationUI.onUndock = function () {
  undock();
};

stationUI.onMessage = function (text) {
  hud.toast(text);
};

picker.onSelect = function (mesh) {
  if (game.isPlaying()) {
    return;
  }

  const planet = mesh.userData.planet;

  if (planet) {
    panel.show(planet);
  }
};

picker.onMissed = function () {
  if (!game.isPlaying()) {
    panel.hide();
  }
};

// ---- boss ----

function spawnBoss(wave) {
  const a = Math.random() * Math.PI * 2;

  const at = new THREE.Vector3(
    ship.root.position.x + Math.cos(a) * 55,
    ship.root.position.y + 4,
    ship.root.position.z + Math.sin(a) * 55
  );

  boss.maxHull = 700 + wave * 120;
  boss.spawn(at);

  hud.toast('DREADNOUGHT INBOUND', 'big');
  sfx.alarm();
}

function onBossKilled() {
  fx.burst(boss.position(), 9, 0xffc070);
  sfx.explosion(3);
  chase.addShake(1.4);

  hud.addScore(boss.score);
  game.addScore(boss.score);
  store.addCredits(boss.credits);

  missionBoard.reportBossKill();

  hud.toast('dreadnought destroyed +' + boss.score, 'big');
}

director.onBossWave = function (wave) {
  spawnBoss(wave);
};

// ---- docking ----

function dock() {
  if (docked) {
    return;
  }

  docked = true;

  flight.enabled = false;
  autopilot.disengage('docked');

  hud.setVisible(false);
  hud.setDockPrompt(null);

  stationUI.show();

  sfx.scanDone();
}

function undock() {
  if (!docked) {
    return;
  }

  docked = false;

  station.undock(ship);

  flight.enabled = true;
  stationUI.hide();
  hud.setVisible(true);

  // upgrades may have changed while we were inside
  upgrades.applyTo(ctx);
}

bus.on(EV.DOCKED, function () {
  dock();
});

// ---- run lifecycle ----

function startRun() {
  sfx.unlock();

  if (settings.toggleValue('music')) {
    music.start();
  }

  ship.respawn(START_POS);
  chase.snap();

  shields.reset();
  heat.reset();
  energy.refill();
  cargo.clear();

  loadout.reset();
  loadout.refillAmmo();

  // weapons bought in previous runs are permanent
  const bought = store.getSetting('ownedWeapons', []);

  for (let i = 0; i < bought.length; i++) {
    loadout.own(bought[i]);
  }

  drones.killAll();
  boss.kill();
  enemyFire.clear();
  guns.clear();
  missiles.clear();
  fx.clear();
  debris.clear();
  orePickups.clear();
  belt.reset();

  // the index caches by time value, force a rebuild
  beltIndex.lastBuiltAt = -1;

  director.reset();
  missionBoard.reset();

  if (objectives) {
    objectives.reset();
  }

  labels.clearScanned();

  hud.score = 0;
  hud.setVisible(true);
  hud.setScan(0, null);
  hud.setBoss(null);
  hud.setDockPrompt(null);

  panel.hide();
  docked = false;
  flight.enabled = true;

  upgrades.applyTo(ctx);
  applySettings();

  achievements.startRun();
  game.start();

  if (tutorial.shouldRun()) {
    tutorial.start();
  }
}

function endRun(won) {
  achievements.endRun(won);

  store.bump('runs');

  if (won) {
    store.bump('wins');
  } else {
    store.bump('deaths');
  }

  if (ship.lastDamageSource === 'sun') {
    store.bump('sunDeaths');
  }

  const record = store.recordScore({
    score: game.score,
    wave: director.wave,
    kills: game.kills,
    scanned: objectives ? objectives.doneCount() : 0,
    seconds: game.elapsedSeconds(),
    won: won
  });

  if (record) {
    hud.toast('new high score', 'big');
  }

  music.setMood(won ? 'triumph' : 'calm');
}

screens.onStart = startRun;
screens.onRestart = startRun;

screens.onResume = function () {
  game.togglePause();
};

game.on(function (to) {
  if (to === STATE.DEAD) {
    endRun(false);
  } else if (to === STATE.WON) {
    endRun(true);
  }

  const playing = to === STATE.PLAYING;

  radar.setVisible(playing && settings.toggleValue('showRadar'));
  labels.setVisible(playing && settings.toggleValue('showLabels'));
});

// ---- keys ----

keys.bind('esc', 'pause', function () {
  if (dev.open) {
    dev.hide();
    return;
  }

  if (chart.open) {
    chart.hide();
    return;
  }

  if (settings.open) {
    settings.hide();
    return;
  }

  if (docked) {
    undock();
    return;
  }

  game.togglePause();
});

keys.bind('o', 'show/hide orbit rings', function () {
  rings.toggle();
});

keys.bind('i', 'fps counter', function () {
  stats.toggle();
});

keys.bind('t', 'labels', function () {
  labels.toggle();
});

keys.bind('y', 'radar', function () {
  radar.toggle();
});

keys.bind('m', 'star chart', function () {
  if (docked) {
    return;
  }

  chart.toggle();
});

keys.bind('j', 'autopilot', function () {
  if (!autopilot.hasTarget()) {
    hud.toast('no nav target. press M and pick one.', 'bad');
    return;
  }

  autopilot.toggle();
});

keys.bind('k', 'settings', function () {
  settings.toggle();
});

keys.bind('x', 'inertia dampeners', function () {
  const on = flight.toggleDampeners();
  hud.toast('dampeners ' + (on ? 'on' : 'off'));
});

keys.bind('c', 'camera view', function () {
  chase.cycleMode();
});

keys.bind('n', 'mute', function () {
  const m = sfx.toggleMute();
  hud.toast(m ? 'muted' : 'sound on');
});

keys.bind('`', 'console', function () {
  dev.toggle();
});

for (let w = 1; w <= 5; w++) {
  keys.bind(String(w), 'weapon ' + w, function () {
    const id = ['pulse', 'cannon', 'scatter', 'beam', 'missile'][w - 1];

    if (!loadout.has(id)) {
      hud.toast('you dont own the ' + weaponById(id).name, 'bad');
      return;
    }

    loadout.selectById(id);
    hud.toast(weaponById(id).name);
  });
}

renderer.domElement.addEventListener('pointerdown', function (ev) {
  if (ev.button === 0) {
    firing = true;
  }
});

window.addEventListener('pointerup', function () {
  firing = false;
});

// ---- build ----

function build(data) {
  sun = makeSun(data.sun);
  scene.add(sun);
  picker.add(sun);

  const light = new THREE.PointLight(0xffffff, 2.2, 0, 0);
  scene.add(light);

  for (let i = 0; i < data.planets.length; i++) {
    const cfg = data.planets[i];

    const planet = makePlanetBody(cfg);
    scene.add(planet.root);
    rings.addFor(cfg);
    picker.addAll(planet.pickTargets());

    planets.push(planet);
  }

  objectives = new Objectives(planets);
  ctx.objectives = objectives;

  objectives.onProgress = function (p, planet) {
    const tooFast = planet && ship.speed() > 7;
    hud.setScan(p, planet, tooFast);
    labels.setActive(planet);
  };

  objectives.onScanned = function (planet, points, credits) {
    hud.addScore(points);
    game.addScore(points);
    store.addCredits(credits);

    hud.toast(planet.name + ' scanned +' + points, 'good');

    panel.show(planet);
    fx.burst(planet.root.position, 2, 0x9fe6ff);
    sfx.scanDone();

    labels.markScanned(planet);

    bus.emit(EV.PLANET_SCANNED, { planet: planet });
    missionBoard.reportScan();
  };

  objectives.onAllDone = function () {
    game.win();
  };

  collisions = new CollisionSystem(ship, belt, planets, sun);
  collisions.applyDamage = applyDamage;

  collisions.onAsteroidHit = function (idx, dmg) {
    hud.flashDamage();
    chase.addShake(0.5);
    sfx.impact();
  };

  collisions.onSunHit = function () {
    hud.toast('you flew into the sun', 'bad');
  };

  labels.addAll(planets);

  radar.setSources(ship, planets, station, drones, objectives);

  chart.setSources(ship, planets, station, drones, objectives);
  chart.belt = { inner: belt.inner, outer: belt.outer };

  upgrades.applyTo(ctx);
  applySettings();
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
}

window.addEventListener('resize', onResize);

// ---- loop ----

function animate() {
  requestAnimationFrame(animate);

  stats.begin();
  clock.tick();

  const dt = clock.realDelta;
  const live = game.isPlaying() && !docked;

  // the world keeps turning even on the menu, it looks better behind
  // the start screen
  if (sun) {
    sun.rotation.y = (clock.time / 27.0) * Math.PI * 2;
    sun.material.uniforms.uTime.value = clock.time;
  }

  for (let i = 0; i < planets.length; i++) {
    planets[i].update(clock.time);
  }

  belt.update(clock.time);
  station.update(dt, clock.time, live ? ship : null);

  if (live) {
    updatePlaying(dt);
  } else {
    sfx.updateEngine(0, 0);
  }

  shields.update(dt);
  heat.update(dt);
  energy.update(dt);

  fx.update(dt);
  debris.update(dt);

  ship.update();

  hud.update(ship, chase.mode, {
    shields: shields,
    heat: heat,
    credits: formatCredits(store.getCredits()),
    weapon: loadout.current(),
    loadout: loadout,
    cargo: cargo,
    nav: autopilot.statusLine(),
    mission: missionBoard.summary()
  });

  hud.setBoss(boss.alive ? boss : null);

  chase.update(dt);
  stars.update(camera.position);

  labels.update();
  radar.update();

  if (chart.open) {
    chart.draw();
  }

  music.updateMood(drones.aliveCount(), boss.alive, ship.alive);

  composer.render();

  stats.end();

  stats.set('rocks', belt.aliveCount());
  stats.set('enemies', drones.aliveCount());
  stats.set('shots', guns.count());
}

function updatePlaying(dt) {
  autopilot.update(dt);

  // a broken engine makes the ship sluggish
  flight.setEfficiency(shields.efficiency('engine'));
  flight.update(dt);

  tutorial.noteTurning(flight);
  tutorial.update(dt);

  sfx.updateEngine(Math.abs(flight.throttle), ship.speed());

  const weapon = loadout.current();

  // the beam is held down, everything else is per shot
  if (weapon.kind === 'beam') {
    const broken = shields.isBroken('weapons');
    const canBeam = firing && !broken && energy.has(1);

    if (canBeam) {
      energy.drain(weapon.energyPerSecond * dt);
      heat.add(weapon.heatPerSecond * dt);
    }

    mining.update(dt, canBeam && heat.ready(), belt, clock.time);
  } else {
    mining.update(dt, false, belt, clock.time);

    if (firing && !shields.isBroken('weapons')) {
      guns.fire(drones, boss);
    }
  }

  guns.update(dt, belt, clock.time, drones, boss);
  missiles.update(dt, belt, clock.time, drones, boss);

  orePickups.update(dt, ship, cargo);

  // enemies
  const shots = director.drive(dt, ship);
  enemyFire.addAll(shots);

  if (boss.alive) {
    const bossShots = boss.update(dt, ship);

    if (bossShots) {
      enemyFire.addAll(bossShots);
    }
  }

  enemyFire.update(dt, ship);

  director.update(dt, ship);

  if (collisions) {
    collisions.enabled = !cheats.noclip;
    collisions.update(dt, clock.time);
  }

  if (objectives) {
    objectives.update(dt, ship);
    hud.setObjective(objectives.statusText(ship.root.position));
  }

  // docking prompt
  const dockCheck = station.canDock(ship);

  if (dockCheck.distance < station.dockRange * 2.2) {
    if (dockCheck.ok) {
      hud.setDockPrompt('docking... ' + Math.round(station.dockProgress() * 100) + '%');
    } else {
      hud.setDockPrompt(station.name + ': ' + dockCheck.reason);
    }
  } else {
    hud.setDockPrompt(null);
  }

  market.update(clock.lastDelta);
  missionBoard.expire(clock.time);

  if (!ship.alive) {
    fx.burst(ship.root.position, 4, 0xffaa55);
    chase.addShake(1.2);
    hud.setScan(0, null);
    sfx.explosion(2.5);
    game.die();
  }
}

// needs an http server, fetch refuses file:// urls
fetch('src/data/planets.json')
  .then(function (res) {
    if (!res.ok) {
      throw new Error('planets.json came back ' + res.status);
    }
    return res.json();
  })
  .then(function (data) {
    build(data);
    animate();
  })
  .catch(function (err) {
    console.error('could not load planet data', err);
    document.body.innerHTML =
      '<p style="color:#fff;font-family:monospace;padding:20px">' +
      'couldnt load planets.json - are you running this over http?</p>';
  });
