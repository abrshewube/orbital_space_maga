import * as THREE from 'three';
import { clamp } from '../util/mathx.js';

// steering behaviours. every behaviour returns a desired velocity, the
// caller blends them and turns the result into acceleration. this is
// the usual reynolds set, written out because the drones were just
// "point at player, full throttle" and it showed.

const _tmp = new THREE.Vector3();
const _tmp2 = new THREE.Vector3();

// straight at the target
export function seek(position, target, maxSpeed, out) {
  const v = out || new THREE.Vector3();

  v.copy(target).sub(position);

  if (v.lengthSq() < 1e-8) {
    return v.set(0, 0, 0);
  }

  return v.setLength(maxSpeed);
}

export function flee(position, target, maxSpeed, out) {
  const v = seek(position, target, maxSpeed, out);
  return v.negate();
}

// seek, but slow down as you get close so you dont overshoot
export function arrive(position, target, maxSpeed, slowRadius, out) {
  const v = out || new THREE.Vector3();

  v.copy(target).sub(position);

  const dist = v.length();

  if (dist < 1e-5) {
    return v.set(0, 0, 0);
  }

  let speed = maxSpeed;

  if (dist < slowRadius) {
    speed = maxSpeed * (dist / slowRadius);
  }

  return v.setLength(speed);
}

// aim where the target is going to be, not where it is
export function pursue(position, target, targetVelocity, maxSpeed, out) {
  const v = out || new THREE.Vector3();

  _tmp.copy(target).sub(position);

  const dist = _tmp.length();

  // longer lead the further away you are, capped so it stays sensible
  const lead = clamp(dist / Math.max(1, maxSpeed), 0, 2.5);

  _tmp2.copy(target).addScaledVector(targetVelocity, lead);

  return seek(position, _tmp2, maxSpeed, v);
}

export function evade(position, target, targetVelocity, maxSpeed, out) {
  const v = pursue(position, target, targetVelocity, maxSpeed, out);
  return v.negate();
}

// circle the target at a set distance. needs an axis so the ring has an
// orientation, and a direction so it picks a side and sticks to it
export function orbitAround(position, target, radius, dir, maxSpeed, axis, out) {
  const v = out || new THREE.Vector3();

  _tmp.copy(position).sub(target);

  const dist = _tmp.length();

  if (dist < 1e-5) {
    return v.set(maxSpeed, 0, 0);
  }

  const up = axis || new THREE.Vector3(0, 1, 0);

  // tangent to the circle
  _tmp2.copy(up).cross(_tmp);

  if (_tmp2.lengthSq() < 1e-8) {
    // we are on the axis, any perpendicular will do
    _tmp2.set(1, 0, 0).cross(_tmp);

    if (_tmp2.lengthSq() < 1e-8) {
      _tmp2.set(0, 0, 1);
    }
  }

  _tmp2.normalize().multiplyScalar(dir >= 0 ? 1 : -1);

  // plus a correction to hold the radius
  const err = clamp((dist - radius) / Math.max(0.001, radius), -1, 1);

  _tmp.normalize().multiplyScalar(-err);

  v.copy(_tmp2).add(_tmp);

  if (v.lengthSq() < 1e-8) {
    return v.set(0, 0, 0);
  }

  return v.setLength(maxSpeed);
}

// smooth random drift, for idle. keeps a persistent target on a sphere
// in front of the body and nudges it each frame
export function wander(state, forward, maxSpeed, dt, out) {
  const v = out || new THREE.Vector3();

  if (!state.target) {
    state.target = new THREE.Vector3(
      Math.random() - 0.5,
      Math.random() - 0.5,
      Math.random() - 0.5
    ).normalize();
  }

  const jitter = (state.jitter === undefined ? 0.8 : state.jitter) * dt;

  state.target.x += (Math.random() - 0.5) * jitter;
  state.target.y += (Math.random() - 0.5) * jitter;
  state.target.z += (Math.random() - 0.5) * jitter;
  state.target.normalize();

  v.copy(forward).normalize().multiplyScalar(0.7);
  v.addScaledVector(state.target, 0.6);

  if (v.lengthSq() < 1e-8) {
    return v.copy(forward).setLength(maxSpeed);
  }

  return v.setLength(maxSpeed);
}

// push away from anything too close. `others` is a list of objects with
// a .position, which covers drones, rocks and the station
export function separate(position, others, range, out) {
  const v = out || new THREE.Vector3();
  v.set(0, 0, 0);

  if (!others || others.length === 0) {
    return v;
  }

  let n = 0;

  for (let i = 0; i < others.length; i++) {
    const other = others[i];
    const p = other.position || other;

    _tmp.copy(position).sub(p);

    const d = _tmp.length();

    if (d > 1e-4 && d < range) {
      // the closer it is the harder the push
      _tmp.divideScalar(d).multiplyScalar(1 - d / range);
      v.add(_tmp);
      n++;
    }
  }

  if (n > 0) {
    v.divideScalar(n);
  }

  return v;
}

// steer around an obstacle youre about to fly into. only reacts to
// things roughly ahead, so it ignores what you have already passed
export function avoid(position, velocity, obstacles, lookAhead, out) {
  const v = out || new THREE.Vector3();
  v.set(0, 0, 0);

  if (!obstacles || obstacles.length === 0) {
    return v;
  }

  const speed = velocity.length();

  if (speed < 1e-4) {
    return v;
  }

  _tmp2.copy(velocity).divideScalar(speed);

  let worst = null;
  let worstDist = Infinity;

  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    const p = ob.position || ob;
    const r = (ob.radius || 0.5) + 0.6;

    _tmp.copy(p).sub(position);

    const along = _tmp.dot(_tmp2);

    if (along < 0 || along > lookAhead) {
      continue;
    }

    // perpendicular distance from our path to the obstacle centre
    const perp2 = _tmp.lengthSq() - along * along;

    if (perp2 > r * r) {
      continue;
    }

    if (along < worstDist) {
      worstDist = along;
      worst = { point: p, radius: r };
    }
  }

  if (!worst) {
    return v;
  }

  // sidestep: the component of the offset perpendicular to our heading,
  // reversed
  _tmp.copy(worst.point).sub(position);

  const along = _tmp.dot(_tmp2);

  _tmp.addScaledVector(_tmp2, -along);

  if (_tmp.lengthSq() < 1e-8) {
    // dead on, pick any sideways direction
    _tmp.set(_tmp2.y, -_tmp2.x, 0);

    if (_tmp.lengthSq() < 1e-8) {
      _tmp.set(1, 0, 0);
    }
  }

  const urgency = 1 - worstDist / lookAhead;

  return v.copy(_tmp).normalize().multiplyScalar(-urgency);
}

// blends weighted behaviours into one desired velocity, then clamps.
// pass { vector, weight } entries.
export function blend(parts, maxSpeed, out) {
  const v = out || new THREE.Vector3();
  v.set(0, 0, 0);

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];

    if (!p || !p.vector) {
      continue;
    }

    v.addScaledVector(p.vector, p.weight === undefined ? 1 : p.weight);
  }

  if (v.length() > maxSpeed) {
    v.setLength(maxSpeed);
  }

  return v;
}

// turn a desired velocity into an acceleration this frame, respecting
// how hard the thing can actually push
export function applySteering(velocity, desired, maxForce, dt) {
  _tmp.copy(desired).sub(velocity);

  const mag = _tmp.length();

  if (mag > maxForce) {
    _tmp.setLength(maxForce);
  }

  velocity.addScaledVector(_tmp, dt);

  return velocity;
}

// rotate an object to face where it is going, at a limited rate
export function faceDirection(quaternion, direction, up, turnRate, dt) {
  if (direction.lengthSq() < 1e-8) {
    return quaternion;
  }

  const m = new THREE.Matrix4();

  _tmp.copy(direction).normalize();

  m.lookAt(new THREE.Vector3(0, 0, 0), _tmp, up || new THREE.Vector3(0, 1, 0));

  const target = new THREE.Quaternion().setFromRotationMatrix(m);

  quaternion.slerp(target, Math.min(1, turnRate * dt));

  return quaternion;
}
