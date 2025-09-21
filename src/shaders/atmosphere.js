import * as THREE from 'three';

// fresnel rim glow. a slightly bigger sphere around the planet, drawn
// back faces only, brightest where you are looking along the surface.

export const ATMO_VERT = `
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    // back faces, so flip the normal or the whole thing is inside out
    vNormal = normalize(normalMatrix * -normal);

    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mv.xyz);

    gl_Position = projectionMatrix * mv;
  }
`;

export const ATMO_FRAG = `
  uniform vec3 uColor;
  uniform float uStrength;
  uniform float uPower;

  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    // 1 - dot, not dot. facing the camera means no glow, edge on means
    // all the glow. i had this the wrong way round and every planet had
    // a bright spot in the middle like a torch pointing at it
    float f = 1.0 - abs(dot(vNormal, vViewDir));
    f = clamp(f, 0.0, 1.0);
    f = pow(f, uPower);

    gl_FragColor = vec4(uColor, f * uStrength);
  }
`;

export function makeAtmosphere(cfg) {
  const atmo = cfg.atmosphere;

  if (!atmo) {
    return null;
  }

  // 6% bigger than the planet. much more than that and it reads as a
  // separate ball of gas
  const geo = new THREE.SphereGeometry(cfg.radius * 1.06, 36, 36);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(atmo.color) },
      uStrength: { value: atmo.strength === undefined ? 1 : atmo.strength },
      uPower: { value: atmo.power || 2.4 }
    },
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = cfg.id + '-atmosphere';

  // never pick the glow instead of the planet
  mesh.userData.pickable = false;

  return mesh;
}

export function setAtmosphereStrength(mesh, s) {
  if (mesh && mesh.material.uniforms.uStrength) {
    mesh.material.uniforms.uStrength.value = s;
  }
}
