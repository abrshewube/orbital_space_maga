// all the orbit math lives here now. main.js was starting to look like
// a maths textbook and i couldnt find anything in it.
//
// nothing in here is a real physics sim. there is no gravity, no n-body,
// nothing integrating forces. every body just gets told where it should
// be for a given time value. parametric, not simulated.

export const TWO_PI = Math.PI * 2;
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

// keeps an angle in 0..2pi. javascript % goes negative for negative
// numbers which broke my orbit angles when i let time run backwards
export function wrapAngle(a) {
  let x = a % TWO_PI;
  if (x < 0) {
    x += TWO_PI;
  }
  return x;
}

// plain circular orbit. x/z plane, y stays 0.
// this is what i started with and honestly it looks fine for most of
// the planets since their real orbits are nearly circular anyway
export function circularPosition(radius, angle, out) {
  out.x = Math.cos(angle) * radius;
  out.y = 0;
  out.z = Math.sin(angle) * radius;
  return out;
}

// how far round the orbit a body moves in one "day" of sim time
export function angularStep(speed, dt) {
  return speed * dt;
}

// mean anomaly is just how far through the orbit we are as an angle,
// assuming constant speed. its the starting point for the elliptical
// stuff i havent written yet
export function meanAnomaly(speed, time, phase) {
  return wrapAngle(speed * time + (phase || 0));
}

// period in sim days from the speed value in the json. mostly so the
// info panel can print something meaningful instead of "0.0130"
export function periodFromSpeed(speed) {
  if (speed === 0) {
    return Infinity;
  }
  return TWO_PI / Math.abs(speed);
}

// orbital velocity magnitude for a circular orbit, in scene units per
// sim day. only used for the readout in the panel
export function circularSpeed(radius, speed) {
  return Math.abs(speed) * radius;
}

// spin angle for a body at a given time. rotationPeriod is in days and
// can be negative (venus and uranus spin the other way)
export function spinAngle(rotationPeriod, time) {
  if (!rotationPeriod) {
    return 0;
  }
  return wrapAngle((time / rotationPeriod) * TWO_PI);
}

// ---- elliptical orbits -------------------------------------------------
//
// read about this for way too long last night. the short version:
//
//   mean anomaly M     = where the body would be if it moved at a constant
//                        rate. easy to compute, not where the body actually is
//   eccentric anomaly E = the angle you need to go from M to a real position
//                        on the ellipse. no closed form solution, M = E - e*sin(E)
//                        has to be solved numerically
//   true anomaly v     = the actual angle from the focus to the body
//
// so M -> E needs iteration, then E -> v is just trig.

const KEPLER_TOL = 1e-8;
const KEPLER_MAX_ITER = 24;

// newton-raphson on E - e*sin(E) - M = 0
export function solveKepler(M, e) {
  // circular orbit, E is just M, dont waste iterations on it
  if (e < 1e-9) {
    return M;
  }

  // starting guess. for low eccentricity M is already close enough,
  // for high e this one converges faster
  let E = e < 0.8 ? M : Math.PI;

  for (let i = 0; i < KEPLER_MAX_ITER; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);

    const dE = f / fp;
    E = E - dE;

    if (Math.abs(dE) < KEPLER_TOL) {
      break;
    }
  }

  return E;
}

// E -> true anomaly
export function trueAnomaly(E, e) {
  if (e < 1e-9) {
    return E;
  }

  const sv = Math.sqrt(1 - e * e) * Math.sin(E);
  const cv = Math.cos(E) - e;

  return Math.atan2(sv, cv);
}

// distance from the focus (the sun) at a given true anomaly.
// a is the semi major axis
export function radiusAt(a, e, v) {
  return (a * (1 - e * e)) / (1 + e * Math.cos(v));
}

// full chain: time -> position on an inclined ellipse
export function ellipticalPosition(orbit, time, out) {
  const a = orbit.orbitRadius;
  const e = orbit.eccentricity || 0;

  const M = meanAnomaly(orbit.orbitSpeed, time, orbit.phase);
  const E = solveKepler(M, e);
  const v = trueAnomaly(E, e);
  const r = radiusAt(a, e, v);

  // flat orbit first
  let x = Math.cos(v) * r;
  let z = Math.sin(v) * r;
  let y = 0;

  // then tip the whole thing over by the inclination. rotating about
  // the x axis, so z bleeds into y
  const inc = (orbit.inclination || 0) * DEG2RAD;
  if (inc !== 0) {
    const ci = Math.cos(inc);
    const si = Math.sin(inc);
    const z2 = z * ci;
    y = z * si;
    z = z2;
  }

  out.x = x;
  out.y = y;
  out.z = z;

  return out;
}

// sample the orbit into an array of points, for drawing the ring.
// walks true anomaly evenly rather than time, otherwise the points
// bunch up at perihelion where the body moves fastest
export function orbitPathPoints(orbit, steps) {
  const a = orbit.orbitRadius;
  const e = orbit.eccentricity || 0;
  const inc = (orbit.inclination || 0) * DEG2RAD;
  const ci = Math.cos(inc);
  const si = Math.sin(inc);

  const pts = [];

  for (let i = 0; i <= steps; i++) {
    const v = (i / steps) * TWO_PI;
    const r = radiusAt(a, e, v);

    const x = Math.cos(v) * r;
    const zFlat = Math.sin(v) * r;

    pts.push({
      x: x,
      y: zFlat * si,
      z: zFlat * ci
    });
  }

  return pts;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

// smoothstep, for easing. t is expected 0..1
export function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}
