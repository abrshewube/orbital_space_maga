import * as THREE from 'three';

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
camera.position.z = 20;
camera.position.y = 6;
camera.lookAt(0, 0, 0);

// the sun. basic material because it should look like it glows,
// not like its being lit by something else
const sunGeo = new THREE.SphereGeometry(2, 32, 32);
const sunMat = new THREE.MeshBasicMaterial({ color: 0xffdd66 });
const sun = new THREE.Mesh(sunGeo, sunMat);
scene.add(sun);

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

window.addEventListener('resize', onResize);

function animate() {
  requestAnimationFrame(animate);

  sun.rotation.y += 0.001;

  renderer.render(scene, camera);
}

animate();
