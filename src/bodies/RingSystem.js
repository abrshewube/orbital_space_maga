import * as THREE from 'three';

// saturns rings. a flat ring with a canvas texture for the gaps, and
// the uvs rewritten so the texture runs outwards instead of around.

function ringTexture(cfg) {
  const w = 512;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = 1;

  const ctx = canvas.getContext('2d');

  const base = new THREE.Color(cfg.color || '#cdbfa0');

  // bands of varying brightness, then a couple of hard gaps
  for (let x = 0; x < w; x++) {
    const t = x / w;

    let b = 0.55 + Math.sin(t * 46) * 0.12 + Math.sin(t * 13.3) * 0.16;

    // cassini division
    if (t > 0.63 && t < 0.70) {
      b *= 0.18;
    }

    // encke, much narrower
    if (t > 0.88 && t < 0.90) {
      b *= 0.3;
    }

    // fade both edges out so it doesnt end in a hard line
    if (t < 0.06) {
      b *= t / 0.06;
    }
    if (t > 0.97) {
      b *= (1 - t) / 0.03;
    }

    const c = base.clone().multiplyScalar(Math.max(0, Math.min(1.4, b)));

    ctx.fillStyle = '#' + c.getHexString();
    ctx.globalAlpha = Math.max(0, Math.min(1, b * 1.25));
    ctx.fillRect(x, 0, 1, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  return tex;
}

export function makeRings(cfg) {
  const ring = cfg.rings;

  if (!ring) {
    return null;
  }

  const inner = cfg.radius * (ring.inner || 1.3);
  const outer = cfg.radius * (ring.outer || 2.3);

  const geo = new THREE.RingGeometry(inner, outer, 96, 1);

  // RingGeometry uvs go round the ring, which means the texture smears
  // in circles. remap so u is the distance out from the centre
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);

    const d = v.length();
    const u = (d - inner) / (outer - inner);

    uv.setXY(i, u, 0.5);
  }

  uv.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    map: ringTexture(ring),
    transparent: true,
    opacity: ring.opacity === undefined ? 0.92 : ring.opacity,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
    depthWrite: false
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = cfg.id + '-rings';

  // RingGeometry is built standing up in the xy plane, lie it flat
  mesh.rotation.x = Math.PI / 2;

  // you should be able to shoot through the rings, and clicking them
  // should not count as clicking the planet
  mesh.userData.pickable = false;

  return mesh;
}
