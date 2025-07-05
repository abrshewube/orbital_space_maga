import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makePlanetBody, makeSun } from './bodies/PlanetFactory.js';
import { Timekeeper } from './physics/timekeeper.js';
import { OrbitRings } from './scene/OrbitRings.js';
import { InputMap } from './interaction/InputMap.js';
import { DebugStats } from './util/debug.js';
import { Picker } from './interaction/Picker.js';
import { InfoPanel } from './ui/InfoPanel.js';
import { Ship } from './game/Ship.js';
import { FlightControls } from './game/FlightControls.js';

// moved all the planet numbers out to a json file. editing main.js every
// time i wanted to nudge a radius was getting old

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

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 3;
controls.maxDistance = 400;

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

keys.bind('x', 'inertia dampeners', function () {
  flight.toggleDampeners();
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
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

window.addEventListener('resize', onResize);

function animate() {
  requestAnimationFrame(animate);

  stats.begin();
  clock.tick();

  flight.update(clock.lastDelta);

  if (sun) {
    sun.rotation.y = (clock.time / 27.0) * Math.PI * 2;
  }

  for (let i = 0; i < planets.length; i++) {
    planets[i].update(clock.time);
  }

  ship.update();

  controls.update();

  renderer.render(scene, camera);

  stats.end();
}

// NOTE opening index.html by double clicking does not work anymore.
// fetch refuses file:// urls (CORS). spent 20 min on this thinking
// my json was malformed. you need an actual http server.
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
