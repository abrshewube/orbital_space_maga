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
