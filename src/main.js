import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ok so first attempt at three.js. just getting something on screen.
// following along with the docs example mostly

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

// the sun. basic material because it should look like it glows,
// not like its being lit by something else
const sunGeo = new THREE.SphereGeometry(2, 32, 32);
const sunMat = new THREE.MeshBasicMaterial({ color: 0xffdd66 });
const sun = new THREE.Mesh(sunGeo, sunMat);
scene.add(sun);

// light comes from the middle, obviously
const sunLight = new THREE.PointLight(0xffffff, 2, 0, 0);
scene.add(sunLight);

// tiny bit of ambient otherwise the dark sides are pure black and
// you cant tell theres a planet there at all
scene.add(new THREE.AmbientLight(0x222222));

// planets. just three for now to see if this even works
const planets = [];

function addPlanet(dist, size, color, speed) {
  const g = new THREE.SphereGeometry(size, 24, 24);
  const m = new THREE.MeshStandardMaterial({ color: color, roughness: 0.8 });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.x = dist;
  scene.add(mesh);
  planets.push({
    mesh: mesh,
    dist: dist,
    speed: speed,
    angle: Math.random() * Math.PI * 2
  });
  return mesh;
}

// speeds are made up. closer = faster, thats about as much physics
// as im doing right now
// distances are NOT to scale, if they were neptune would be off screen
// and mercury would be inside the sun
addPlanet(5,    0.38, 0x8c8c8c, 0.0210);   // mercury
addPlanet(7,    0.55, 0xd9b38c, 0.0160);   // venus
addPlanet(9.5,  0.58, 0x4477aa, 0.0130);   // earth
addPlanet(12,   0.45, 0xc1440e, 0.0105);   // mars
addPlanet(17,   1.30, 0xd8ca9d, 0.0058);   // jupiter
addPlanet(22,   1.10, 0xe3dccb, 0.0043);   // saturn
addPlanet(27,   0.80, 0x9fd6e8, 0.0030);   // uranus
addPlanet(31,   0.78, 0x4169b5, 0.0024);   // neptune

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

window.addEventListener('resize', onResize);

function animate() {
  requestAnimationFrame(animate);

  sun.rotation.y += 0.001;

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    p.angle += p.speed;
    p.mesh.position.x = Math.cos(p.angle) * p.dist;
    p.mesh.position.z = Math.sin(p.angle) * p.dist;
  }

  controls.update();

  renderer.render(scene, camera);
}

animate();
