import * as THREE from 'three';

// noisy animated sun. value noise in the fragment shader, no textures.

const SUN_VERT = `
  varying vec3 vPos;
  varying vec2 vUv;

  void main() {
    vPos = position;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SUN_FRAG = `
  uniform float uTime;
  uniform vec3 uHot;
  uniform vec3 uCool;

  varying vec3 vPos;
  varying vec2 vUv;

  // hash based value noise. the usual sin/fract trick
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);

    return mix(
      mix(
        mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x),
        f.y),
      mix(
        mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x),
        f.y),
      f.z);
  }

  // a few octaves stacked
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;

    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.07;
      a *= 0.5;
    }

    return v;
  }

  void main() {
    vec3 p = normalize(vPos) * 2.4;

    // two layers drifting at different speeds so it churns instead of
    // sliding in one direction
    float n1 = fbm(p + vec3(0.0, uTime * 0.05, 0.0));
    float n2 = fbm(p * 1.9 - vec3(uTime * 0.03, 0.0, uTime * 0.02));

    float n = n1 * 0.65 + n2 * 0.35;

    vec3 col = mix(uCool, uHot, smoothstep(0.35, 0.72, n));

    // brighter in the hot spots, and a bit over 1 so bloom catches it
    col *= 1.0 + pow(n, 3.0) * 1.4;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function makeSunMaterial(cfg) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uHot: { value: new THREE.Color(0xfff3c4) },
      uCool: { value: new THREE.Color(cfg && cfg.color ? cfg.color : 0xff8a1f) }
    },
    vertexShader: SUN_VERT,
    fragmentShader: SUN_FRAG
  });
}

// the soft halo around the sun. billboard, always faces the camera
export function makeSunGlow(radius) {
  const geo = new THREE.PlaneGeometry(radius * 7, radius * 7);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffb257) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        float d = length(vUv - vec2(0.5)) * 2.0;
        float a = 1.0 - smoothstep(0.0, 1.0, d);
        a = pow(a, 3.2);
        gl_FragColor = vec4(uColor, a * 0.5);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.pickable = false;

  return mesh;
}
