import * as THREE from 'three';
import { makePlanetBody, makeSun } from './bodies/PlanetFactory.js';

import { Timekeeper } from './physics/timekeeper.js';
import { OrbitRings } from './scene/OrbitRings.js';
import { InputMap } from './interaction/InputMap.js';
import { DebugStats } from './util/debug.js';
import { Picker } from './interaction/Picker.js';
import { InfoPanel } from './ui/InfoPanel.js';
import { Ship } from './game/Ship.js';
import { FlightControls } from './game/FlightControls.js';
import { ChaseCamera } from './game/ChaseCamera.js';
import { HUD } from './ui/HUD.js';
import { AsteroidField } from './game/AsteroidField.js';
import { CollisionSystem } from './game/Collision.js';
import { Weapons } from './game/Weapons.js';
import { Explosions } from './game/Explosions.js';
import { DroneManager } from './game/Drones.js';
import { EnemyFire } from './game/EnemyFire.js';
import { GameState, STATE } from './game/GameState.js';
import { Objectives } from './game/Objectives.js';
import { SoundBoard } from './game/Audio.js';
import { Screens } from './ui/Screens.js';
import { Starfield } from './scene/Starfield.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';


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
camera.position.z = 45;
camera.position.y = 18;
camera.lookAt(0, 0, 0);


scene.add(new THREE.AmbientLight(0x222222));

const planets = [];
let sun = null;

const clock = new Timekeeper({ daysPerSecond: 6 });
const rings = new OrbitRings(scene);
const keys = new InputMap(window);

const picker = new Picker(camera, renderer.domElement);
const panel = new InfoPanel();

panel.onClose = function () {
  select(null);
};

const stats = new DebugStats({ visible: false });
stats.attachRenderer(renderer);

keys.bind('r', 'show/hide orbit rings', function () {
  rings.toggle();
});

keys.bind('f', 'fps counter', function () {
  stats.toggle();
});

keys.bind('space', 'pause time', function () {
  clock.toggle();
});

keys.bind(',', 'slow down', function () {
  clock.setScale(clock.getScale() / 2);
});

keys.bind('.', 'speed up', function () {
  clock.setScale(clock.getScale() * 2);
});

let selected = null;

function select(planet) {
  if (selected) {
    selected.setSelected(false);
  }

  selected = planet;

  if (selected) {
    selected.setSelected(true);
    rings.highlight(selected.id);
    panel.show(selected);
  } else {
    rings.clearHighlight();
    panel.hide();
  }
}

picker.onSelect = function (mesh) {
  const planet = mesh.userData.planet;
  if (planet) {
    select(planet);
  }
};

picker.onMissed = function () {
  select(null);
};

const ship = new Ship();
ship.root.position.set(0, 1.5, 16);
scene.add(ship.root);

const flight = new FlightControls(ship, renderer.domElement);
const chase = new ChaseCamera(camera, ship);
chase.snap();

const hud = new HUD();
hud.setObjective('fly around. shift to burn, wasd to steer');

const belt = new AsteroidField(scene);
const stars = new Starfield(scene);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

// threshold has to be above 1 or the planets glow too. the sun shader
// pushes past 1 on purpose so only it gets caught
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.85,
  0.6,
  1.05
);
composer.addPass(bloom);

const guns = new Weapons(scene, ship);
const fx = new Explosions(scene);

guns.onHit = function (idx, killed, at) {
  if (killed) {
    fx.burst(at, belt.getRadius(idx) * 6, 0xffb066);
    hud.addScore(25);
    game.addScore(25);
    game.rocksDestroyed++;
    sfx.explosion(0.7);
  } else {
    fx.burst(at, 0.4, 0xaad8ff);
  }
};

const game = new GameState();
const screens = new Screens(game);
const sfx = new SoundBoard();

keys.bind('m', 'mute', function () {
  const m = sfx.toggleMute();
  hud.toast(m ? 'muted' : 'sound on');
});

const drones = new DroneManager(scene, { max: 12 });
const enemyFire = new EnemyFire(scene);

function startRun() {
  sfx.unlock();

  ship.respawn(new THREE.Vector3(0, 1.5, 16));
  chase.snap();

  drones.killAll();
  enemyFire.clear();
  guns.clear();
  fx.clear();
  belt.reset();

  hud.score = 0;
  hud.setVisible(true);
  hud.setScan(0, null);
  panel.hide();

  if (objectives) {
    objectives.reset();
  }

  game.start();
}

screens.onStart = startRun;
screens.onRestart = startRun;

screens.onResume = function () {
  game.togglePause();
};

keys.bind('esc', 'pause', function () {
  game.togglePause();
});

enemyFire.onPlayerHit = function (dmg) {
  hud.flashDamage();
  chase.addShake(0.35);
  sfx.impact();
};

guns.onDroneHit = function (drone, killed) {
  if (killed) {
    fx.burst(drone.root.position, 2.2, 0xff8855);
    hud.addScore(150);
    game.addScore(150);
    game.kills++;
    hud.toast('drone down +150', 'good');
    sfx.explosion(1.4);
  }
};

keys.bind('p', 'spawn a wave (testing)', function () {
  drones.spawnWave(4, ship.root.position, 38);
  hud.toast('drones inbound', 'bad');
});

let collisions = null;
let objectives = null;

// hold to fire
let firing = false;

renderer.domElement.addEventListener('pointerdown', function (ev) {
  if (ev.button === 0) {
    firing = true;
  }
});

window.addEventListener('pointerup', function () {
  firing = false;
});

keys.bind('x', 'inertia dampeners', function () {
  flight.toggleDampeners();
});

keys.bind('c', 'camera view', function () {
  chase.cycleMode();
});

function build(data) {
  sun = makeSun(data.sun);
  scene.add(sun);
  picker.add(sun);

  const light = new THREE.PointLight(0xffffff, 2.2, 0, 0);
  scene.add(light);

  for (let i = 0; i < data.planets.length; i++) {
    const cfg = data.planets[i];

    // every planet was starting at mean anomaly 0 so they were all lined
    // up in a row on the same side of the sun, looked ridiculous.
    // spreading them out with an arbitrary offset for now
    cfg.phase = i * 2.4;

    const planet = makePlanetBody(cfg);
    scene.add(planet.root);
    rings.addFor(cfg);
    picker.addAll(planet.pickTargets());

    planets.push(planet);
  }

  objectives = new Objectives(planets);

  objectives.onProgress = function (p, planet) {
    const tooFast = planet && ship.speed() > 7;
    hud.setScan(p, planet, tooFast);
  };

  objectives.onScanned = function (planet, points) {
    hud.addScore(points);
    game.addScore(points);
    hud.toast(planet.name + ' scanned +' + points, 'good');
    panel.show(planet);
    fx.burst(planet.root.position, 2, 0x9fe6ff);
    sfx.scanDone();
  };

  objectives.onAllDone = function () {
    game.win();
  };

  collisions = new CollisionSystem(ship, belt, planets, sun);

  collisions.onAsteroidHit = function (idx, dmg) {
    hud.flashDamage();
    hud.toast('hull -' + Math.round(dmg), 'bad');
    chase.addShake(0.5);
    sfx.impact();
  };

  collisions.onSunHit = function () {
    hud.toast('you flew into the sun', 'bad');
  };
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
}

window.addEventListener('resize', onResize);

function animate() {
  requestAnimationFrame(animate);

  stats.begin();
  clock.tick();

  const dt = clock.realDelta;
  const live = game.isPlaying();

  if (live) {
    flight.update(dt);
  }

  if (sun) {
    sun.rotation.y = (clock.time / 27.0) * Math.PI * 2;
    sun.material.uniforms.uTime.value = clock.time;
  }

  for (let i = 0; i < planets.length; i++) {
    planets[i].update(clock.time);
  }

  belt.update(clock.time);

  if (live) {
    if (firing && guns.fire()) {
      sfx.laser();
    }

    sfx.updateEngine(ship.thrust, ship.speed());

    guns.update(dt, belt, clock.time, drones);

    enemyFire.addAll(drones.update(dt, ship));
    enemyFire.update(dt, ship);

    if (collisions) {
      collisions.update(dt, clock.time);
    }

    const wave = game.tickWaves(dt);

    if (wave > 0) {
      const n = game.droneCountForWave(wave);
      drones.spawnWave(n, ship.root.position, 42);
      hud.toast('wave ' + wave + ' - ' + n + ' drones', 'bad');
      sfx.alarm();
    }

    if (objectives) {
      objectives.update(dt, ship);
      hud.setObjective(objectives.statusText(ship.root.position));
    }

    if (!ship.alive) {
      fx.burst(ship.root.position, 4, 0xffaa55);
      chase.addShake(1.2);
      hud.setScan(0, null);
      sfx.explosion(2.5);
      game.die();
    }
  }

  fx.update(dt);

  ship.update();
  hud.update(ship, chase.mode);

  chase.update(dt);
  stars.update(camera.position);

  composer.render();

  stats.end();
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
