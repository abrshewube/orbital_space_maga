import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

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

function buildSun(cfg) {
  const geo = new THREE.SphereGeometry(cfg.radius, 48, 48);
  const mat = new THREE.MeshBasicMaterial({ color: cfg.color });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  const light = new THREE.PointLight(0xffffff, 2.2, 0, 0);
  scene.add(light);

  return mesh;
}

function buildPlanet(cfg) {
  const geo = new THREE.SphereGeometry(cfg.radius, 32, 32);
  const mat = new THREE.MeshStandardMaterial({
    color: cfg.color,
    roughness: 0.85,
    metalness: 0.0
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.x = cfg.orbitRadius;

  // store the config on the mesh, going to need it later for the info panel
  mesh.userData.config = cfg;

  scene.add(mesh);

  planets.push({
    id: cfg.id,
    mesh: mesh,
    dist: cfg.orbitRadius,
    speed: cfg.orbitSpeed,
    angle: Math.random() * Math.PI * 2,
    config: cfg
  });

  return mesh;
}

function build(data) {
  sun = buildSun(data.sun);

  for (let i = 0; i < data.planets.length; i++) {
    buildPlanet(data.planets[i]);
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

  if (sun) {
    sun.rotation.y += 0.001;
  }

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    p.angle += p.speed;
    p.mesh.position.x = Math.cos(p.angle) * p.dist;
    p.mesh.position.z = Math.sin(p.angle) * p.dist;
  }

  controls.update();

  renderer.render(scene, camera);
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
