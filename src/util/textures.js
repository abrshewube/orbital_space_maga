import * as THREE from 'three';

// planet surfaces drawn into a canvas at load time. no image files in
// this project, so bands for the gas giants, craters for the rocks.

const CACHE = {};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hash(x, y, seed) {
  let n = Math.sin(x * 12.9898 + y * 78.233 + seed * 43.123) * 43758.5453;
  return n - Math.floor(n);
}

function smoothNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;

  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);

  return (
    a * (1 - sx) * (1 - sy) +
    b * sx * (1 - sy) +
    c * (1 - sx) * sy +
    d * sx * sy
  );
}

function fbm(x, y, seed, octaves) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;

  for (let i = 0; i < octaves; i++) {
    v += smoothNoise(x * freq, y * freq, seed + i) * amp;
    freq *= 2.03;
    amp *= 0.5;
  }

  return v;
}

function shade(hex, amount) {
  const c = new THREE.Color(hex);

  c.r = Math.min(1, Math.max(0, c.r + amount));
  c.g = Math.min(1, Math.max(0, c.g + amount));
  c.b = Math.min(1, Math.max(0, c.b + amount));

  return '#' + c.getHexString();
}

// jupiter / saturn. horizontal bands that wobble, plus a storm blob
function gasGiant(cfg, size) {
  const w = size;
  const h = size / 2;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const base = new THREE.Color(cfg.color);

  // band boundaries. uneven on purpose, real bands are not regular
  const bands = [];
  let y = 0;

  while (y < h) {
    const thickness = h * (0.025 + Math.random() * 0.075);
    bands.push({
      y: y,
      h: thickness,
      tint: (Math.random() - 0.5) * 0.3
    });
    y += thickness;
  }

  for (let i = 0; i < bands.length; i++) {
    const b = bands[i];

    ctx.fillStyle = shade(base.getHex(), b.tint);
    ctx.fillRect(0, b.y, w, b.h + 1);
  }

  // smear the bands sideways so the edges arent dead straight
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const copy = new Uint8ClampedArray(data);

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const wobble = Math.round(
        (fbm(px * 0.012, py * 0.06, 7, 3) - 0.5) * 26
      );

      const sy = Math.min(h - 1, Math.max(0, py + wobble));
      const src = (sy * w + px) * 4;
      const dst = (py * w + px) * 4;

      data[dst] = copy[src];
      data[dst + 1] = copy[src + 1];
      data[dst + 2] = copy[src + 2];
      data[dst + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  // the great red spot, roughly
  if (cfg.id === 'jupiter') {
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = '#b5513a';
    ctx.beginPath();
    ctx.ellipse(w * 0.34, h * 0.62, w * 0.055, h * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return canvas;
}

// mercury, mars, the moon. noise for the ground then craters on top
function rocky(cfg, size) {
  const w = size;
  const h = size / 2;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const base = new THREE.Color(cfg.color);

  ctx.fillStyle = '#' + base.getHexString();
  ctx.fillRect(0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const n = fbm(px * 0.02, py * 0.02, 3, 5);
      const d = (n - 0.5) * 0.34;

      const i = (py * w + px) * 4;

      data[i] = Math.min(255, Math.max(0, data[i] + d * 255));
      data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + d * 255));
      data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + d * 255));
    }
  }

  ctx.putImageData(img, 0, 0);

  // craters. dark ring with a lighter floor, which is enough to read
  // as a crater from a distance
  const count = Math.floor(w / 9);

  for (let i = 0; i < count; i++) {
    const cx = Math.random() * w;
    const cy = Math.random() * h;
    const r = (2 + Math.pow(Math.random(), 2.6) * 26) * (w / 1024);

    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = shade(base.getHex(), -0.22);
    ctx.lineWidth = Math.max(1, r * 0.3);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.18;
    ctx.fillStyle = shade(base.getHex(), 0.1);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return canvas;
}

// earth. continents from thresholded noise, ice at the poles
function terrestrial(cfg, size) {
  const w = size;
  const h = size / 2;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const ocean = new THREE.Color('#1b3f6b');
  const land = new THREE.Color('#2f6b35');
  const sand = new THREE.Color('#9c8b5e');
  const ice = new THREE.Color('#e8f0f5');

  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let py = 0; py < h; py++) {
    // latitude, 0 at the equator, 1 at the poles
    const lat = Math.abs(py / h - 0.5) * 2;

    for (let px = 0; px < w; px++) {
      const n = fbm(px * 0.011, py * 0.018, 11, 5);

      let c;

      if (n < 0.46) {
        c = ocean;
      } else if (n < 0.49) {
        c = sand;
      } else {
        c = land;
      }

      // poles go white, with a soft edge
      if (lat > 0.78) {
        const t = Math.min(1, (lat - 0.78) / 0.14);
        c = c.clone().lerp(ice, t);
      }

      const i = (py * w + px) * 4;

      data[i] = c.r * 255;
      data[i + 1] = c.g * 255;
      data[i + 2] = c.b * 255;
      data[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  return canvas;
}

// venus, uranus, neptune. soft swirls, no hard features
function cloudy(cfg, size) {
  const w = size;
  const h = size / 2;

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const base = new THREE.Color(cfg.color);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      // stretched on x so the swirls run round the planet
      const n = fbm(px * 0.006, py * 0.022, 19, 4);
      const d = (n - 0.5) * 0.3;

      const i = (py * w + px) * 4;

      data[i] = Math.min(255, Math.max(0, (base.r + d) * 255));
      data[i + 1] = Math.min(255, Math.max(0, (base.g + d) * 255));
      data[i + 2] = Math.min(255, Math.max(0, (base.b + d) * 255));
      data[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  return canvas;
}

const BUILDERS = {
  mercury: rocky,
  venus: cloudy,
  earth: terrestrial,
  mars: rocky,
  jupiter: gasGiant,
  saturn: gasGiant,
  uranus: cloudy,
  neptune: cloudy
};

export function planetTexture(cfg) {
  if (CACHE[cfg.id]) {
    return CACHE[cfg.id];
  }

  const build = BUILDERS[cfg.id];

  if (!build) {
    return null;
  }

  // big planets get a bigger map, you fly closer to them
  const size = cfg.radius > 1 ? 1024 : 512;

  const canvas = build(cfg, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;

  CACHE[cfg.id] = tex;

  return tex;
}

// grey noise for the moons, they all look much the same
export function moonTexture(seedId) {
  const key = 'moon-' + seedId;

  if (CACHE[key]) {
    return CACHE[key];
  }

  const tex = new THREE.CanvasTexture(
    rocky({ id: key, color: '#9a9a96', radius: 0.2 }, 256)
  );

  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;

  CACHE[key] = tex;

  return tex;
}

export function disposeTextures() {
  const keys = Object.keys(CACHE);

  for (let i = 0; i < keys.length; i++) {
    CACHE[keys[i]].dispose();
    delete CACHE[keys[i]];
  }
}
