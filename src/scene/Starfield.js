import * as THREE from 'three';

// background stars. a point cloud on a big sphere, not a cube texture -
// no image files anywhere in this project and i want to keep it that way.

const COUNT = 7000;
const RADIUS = 900;

// rough star colours. most stars are boring white/yellow, a few are
// blue or orange, so weight the pick
const PALETTE = [
  { c: 0xffffff, w: 46 },
  { c: 0xfff4e0, w: 22 },
  { c: 0xffe4b5, w: 12 },
  { c: 0xcfe0ff, w: 11 },
  { c: 0xffd0a0, w: 6 },
  { c: 0xffb0b0, w: 3 }
];

function pickColor() {
  let total = 0;
  for (let i = 0; i < PALETTE.length; i++) {
    total += PALETTE[i].w;
  }

  let r = Math.random() * total;

  for (let i = 0; i < PALETTE.length; i++) {
    r -= PALETTE[i].w;
    if (r <= 0) {
      return PALETTE[i].c;
    }
  }

  return 0xffffff;
}

export class Starfield {

  constructor(scene, opts) {
    const o = opts || {};

    this.scene = scene;
    this.count = o.count || COUNT;
    this.radius = o.radius || RADIUS;

    this._build();
  }

  _build() {
    const positions = new Float32Array(this.count * 3);
    const colors = new Float32Array(this.count * 3);
    const sizes = new Float32Array(this.count);

    const col = new THREE.Color();

    for (let i = 0; i < this.count; i++) {
      // even distribution on a sphere. doing it with two random angles
      // clumps everything at the poles, which looked very wrong
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);

      // push out a bit randomly so it doesnt read as a flat wall
      const r = this.radius * (0.86 + Math.random() * 0.14);

      positions[i * 3] = Math.cos(theta) * s * r;
      positions[i * 3 + 1] = u * r;
      positions[i * 3 + 2] = Math.sin(theta) * s * r;

      col.setHex(pickColor());

      // dim most of them, a handful bright. mostly faint sky
      const b = 0.25 + Math.pow(Math.random(), 3.2) * 0.75;

      colors[i * 3] = col.r * b;
      colors[i * 3 + 1] = col.g * b;
      colors[i * 3 + 2] = col.b * b;

      sizes[i] = 1.2 + Math.pow(Math.random(), 4) * 4.5;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    // PointsMaterial gives every point the same size, so a custom shader
    // it is. sizeAttenuation off, these are meant to be infinitely far
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: window.devicePixelRatio || 1 }
      },
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.points = new THREE.Points(geo, mat);
    this.points.name = 'starfield';
    this.points.frustumCulled = false;

    // always behind everything
    this.points.renderOrder = -10;

    this.scene.add(this.points);
  }

  // keep the stars centred on the camera so you can never fly out of
  // the sphere and see the edge of the sky
  update(cameraPosition) {
    this.points.position.copy(cameraPosition);
  }

  setPixelRatio(r) {
    this.points.material.uniforms.uPixelRatio.value = r;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.scene.remove(this.points);
  }
}

const STAR_VERT = `
  attribute float aSize;
  varying vec3 vColor;
  uniform float uPixelRatio;

  void main() {
    vColor = color;

    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio;
  }
`;

const STAR_FRAG = `
  varying vec3 vColor;

  void main() {
    // round off the square point, with a soft edge
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d);

    if (r > 0.5) {
      discard;
    }

    float a = 1.0 - smoothstep(0.18, 0.5, r);

    gl_FragColor = vec4(vColor, a);
  }
`;
