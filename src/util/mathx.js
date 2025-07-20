// scalar and random helpers. three has Vector3 maths covered, this is
// the stuff it doesnt.

export const TAU = Math.PI * 2;

export function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

export function clamp01(v) {
  return clamp(v, 0, 1);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function inverseLerp(a, b, v) {
  if (a === b) {
    return 0;
  }
  return (v - a) / (b - a);
}

export function remap(v, inLo, inHi, outLo, outHi) {
  return lerp(outLo, outHi, inverseLerp(inLo, inHi, v));
}

export function smoothstep(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function smootherstep(t) {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

// frame rate independent approach to a target. the naive
// current += (target - current) * 0.1 moves faster at high fps
export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

export function approach(current, target, maxDelta) {
  if (current < target) {
    return Math.min(current + maxDelta, target);
  }
  return Math.max(current - maxDelta, target);
}

export function sign(v) {
  if (v > 0) return 1;
  if (v < 0) return -1;
  return 0;
}

// shortest signed angle from a to b
export function angleDelta(a, b) {
  let d = (b - a) % TAU;

  if (d > Math.PI) {
    d -= TAU;
  } else if (d < -Math.PI) {
    d += TAU;
  }

  return d;
}

export function randRange(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

export function randInt(lo, hi) {
  return Math.floor(randRange(lo, hi + 1));
}

export function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// weighted pick. entries are { value, weight }
export function pickWeighted(entries) {
  let total = 0;

  for (let i = 0; i < entries.length; i++) {
    total += entries[i].weight;
  }

  let r = Math.random() * total;

  for (let i = 0; i < entries.length; i++) {
    r -= entries[i].weight;
    if (r <= 0) {
      return entries[i].value;
    }
  }

  return entries[entries.length - 1].value;
}

export function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

// mulberry32. needed a repeatable sequence for the mission generator so
// the same seed gives the same contracts
export function seededRandom(seed) {
  let a = seed >>> 0;

  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 0 at the edges, 1 in the middle. for fade in/out over a lifetime
export function pulse(t) {
  return Math.sin(clamp01(t) * Math.PI);
}

export function formatNumber(n) {
  return Math.round(n).toLocaleString();
}

export function formatCredits(n) {
  const v = Math.round(n);

  if (Math.abs(v) >= 1000000) {
    return (v / 1000000).toFixed(2) + 'M';
  }

  if (Math.abs(v) >= 10000) {
    return (v / 1000).toFixed(1) + 'k';
  }

  return v.toLocaleString();
}

export function formatDistance(units) {
  if (units < 1) {
    return (units * 1000).toFixed(0) + 'm';
  }

  if (units < 100) {
    return units.toFixed(1) + 'u';
  }

  return Math.round(units).toLocaleString() + 'u';
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;

  return m + ':' + (rem < 10 ? '0' : '') + rem;
}

// rolling average, for anything that jitters frame to frame
export class Smoothed {

  constructor(size, initial) {
    this.size = size || 20;
    this.values = [];
    this.value = initial || 0;
  }

  push(v) {
    this.values.push(v);

    if (this.values.length > this.size) {
      this.values.shift();
    }

    let total = 0;
    for (let i = 0; i < this.values.length; i++) {
      total += this.values[i];
    }

    this.value = total / this.values.length;

    return this.value;
  }

  reset(v) {
    this.values = [];
    this.value = v || 0;
  }
}

// counts down and tells you when it fires, so i stop writing the same
// three lines everywhere
export class Cooldown {

  constructor(duration) {
    this.duration = duration;
    this.remaining = 0;
  }

  tick(dt) {
    if (this.remaining > 0) {
      this.remaining -= dt;
    }
    return this.ready();
  }

  ready() {
    return this.remaining <= 0;
  }

  // true if it fired, and starts the next cycle
  use() {
    if (!this.ready()) {
      return false;
    }
    this.remaining = this.duration;
    return true;
  }

  progress() {
    if (this.duration <= 0) {
      return 1;
    }
    return clamp01(1 - this.remaining / this.duration);
  }

  reset() {
    this.remaining = 0;
  }
}
