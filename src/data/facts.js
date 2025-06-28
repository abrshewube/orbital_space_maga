// real numbers and blurbs for the info panel. the json file is for stuff
// the renderer needs (radius, orbit, colour). this is for stuff a person
// reads. keeping them apart because i kept scrolling past paragraphs of
// text looking for an orbit radius to tweak.
//
// numbers from wikipedia / nasa fact sheets. took ages to type out.
// mass is in kg, distances in km, temps in celsius.

export const FACTS = {

  sun: {
    blurb:
      'A G-type main sequence star. It is 99.86% of all the mass in the ' +
      'solar system, which means everything else here is basically a ' +
      'rounding error orbiting a rounding error.',
    diameter: 1392700,
    mass: 1.989e30,
    distanceFromSun: 0,
    orbitalPeriod: null,
    dayLength: 609.12,
    moons: 0,
    surfaceTemp: 5505,
    gravity: 274.0,
    discovered: null,
    note: 'Surface temp is the photosphere. The core is about 15 million C.'
  },

  mercury: {
    blurb:
      'Smallest planet and the closest to the Sun. No atmosphere worth ' +
      'the name, so it bakes on the day side and freezes on the night ' +
      'side. A day on Mercury is longer than its year.',
    diameter: 4879,
    mass: 3.285e23,
    distanceFromSun: 57900000,
    orbitalPeriod: 88.0,
    dayLength: 1407.6,
    moons: 0,
    surfaceTemp: 167,
    gravity: 3.7,
    discovered: null,
    note: 'Known since antiquity, no discovery date. Temp swings -173 to 427.'
  },

  venus: {
    blurb:
      'Almost the same size as Earth and nothing like it. The atmosphere ' +
      'is 96% CO2 at 92 times our pressure and the runaway greenhouse ' +
      'effect makes it hotter than Mercury despite being further out.',
    diameter: 12104,
    mass: 4.867e24,
    distanceFromSun: 108200000,
    orbitalPeriod: 224.7,
    dayLength: -5832.5,
    moons: 0,
    surfaceTemp: 464,
    gravity: 8.87,
    discovered: null,
    note: 'Rotates backwards. Its day is longer than its year.'
  },

  earth: {
    blurb:
      'The only one with liquid water on the surface and the only one ' +
      'with anyone to notice. 71% ocean. The Moon is unusually large ' +
      'relative to the planet, which is probably why we have stable ' +
      'seasons at all.',
    diameter: 12756,
    mass: 5.972e24,
    distanceFromSun: 149600000,
    orbitalPeriod: 365.2,
    dayLength: 24.0,
    moons: 1,
    surfaceTemp: 15,
    gravity: 9.807,
    discovered: null,
    note: 'The 23.4 degree tilt is what gives us seasons, not the orbit shape.'
  },

  mars: {
    blurb:
      'Cold, dry, rusty. Has the tallest volcano in the solar system ' +
      '(Olympus Mons, 22km) and a canyon system that would stretch ' +
      'across the United States. Thin CO2 atmosphere, about 1% of ours.',
    diameter: 6792,
    mass: 6.39e23,
    distanceFromSun: 227900000,
    orbitalPeriod: 687.0,
    dayLength: 24.7,
    moons: 2,
    surfaceTemp: -65,
    gravity: 3.71,
    discovered: null,
    note: 'Its two moons, Phobos and Deimos, are probably captured asteroids.'
  },

  jupiter: {
    blurb:
      'Gas giant, more than twice the mass of everything else in the ' +
      'solar system put together. The Great Red Spot is a storm that has ' +
      'been going for at least 190 years and is wider than Earth.',
    diameter: 142984,
    mass: 1.898e27,
    distanceFromSun: 778600000,
    orbitalPeriod: 4331,
    dayLength: 9.9,
    moons: 95,
    surfaceTemp: -110,
    gravity: 24.79,
    discovered: null,
    note: 'Spins fastest of any planet. One day is under 10 hours.'
  },

  saturn: {
    blurb:
      'The rings are the obvious thing but the planet itself is strange ' +
      'too, it is less dense than water. The rings are almost entirely ' +
      'water ice, span 280,000km and are only about 10m thick in places.',
    diameter: 120536,
    mass: 5.683e26,
    distanceFromSun: 1433500000,
    orbitalPeriod: 10747,
    dayLength: 10.7,
    moons: 146,
    surfaceTemp: -140,
    gravity: 10.44,
    discovered: null,
    note: 'Density 0.687 g/cm3. It would float, if you had a big enough bath.'
  },

  uranus: {
    blurb:
      'An ice giant tipped over on its side, 98 degrees of axial tilt. ' +
      'Something very large probably hit it. Each pole gets 42 years of ' +
      'sunlight then 42 years of darkness.',
    diameter: 51118,
    mass: 8.681e25,
    distanceFromSun: 2872500000,
    orbitalPeriod: 30589,
    dayLength: -17.2,
    moons: 28,
    surfaceTemp: -195,
    gravity: 8.87,
    discovered: 1781,
    note: 'First planet found with a telescope, by William Herschel.'
  },

  neptune: {
    blurb:
      'Furthest out and the windiest place in the solar system, gusts ' +
      'over 2000 km/h. Found by maths before anyone looked at it, the ' +
      'orbit of Uranus was wrong and something had to be pulling on it.',
    diameter: 49528,
    mass: 1.024e26,
    distanceFromSun: 4495100000,
    orbitalPeriod: 59800,
    dayLength: 16.1,
    moons: 16,
    surfaceTemp: -200,
    gravity: 11.15,
    discovered: 1846,
    note: 'Predicted by Le Verrier, then spotted within a degree of his guess.'
  }
};

// big numbers are unreadable as raw digits. 1.898e27 means nothing to me
// at a glance so turn it into something with a word on the end.
export function formatMass(kg) {
  if (kg === null || kg === undefined) {
    return '?';
  }

  // relative to earth is more useful than the raw figure for planets
  const earths = kg / 5.972e24;

  if (earths >= 0.01) {
    return earths.toFixed(2) + ' x Earth';
  }

  return kg.toExponential(2) + ' kg';
}

export function formatDistance(km) {
  if (km === null || km === undefined) {
    return '?';
  }

  if (km === 0) {
    return '-';
  }

  // AU once we are past a few million km, otherwise the digits blur
  if (km > 10000000) {
    const au = km / 149597870;
    return au.toFixed(2) + ' AU';
  }

  return Math.round(km).toLocaleString() + ' km';
}

export function formatPeriod(days) {
  if (days === null || days === undefined) {
    return '-';
  }

  if (days < 400) {
    return days.toFixed(1) + ' days';
  }

  const years = days / 365.25;
  return years.toFixed(1) + ' years';
}

export function formatDayLength(hours) {
  if (hours === null || hours === undefined) {
    return '?';
  }

  const retro = hours < 0;
  const h = Math.abs(hours);

  let s;
  if (h < 48) {
    s = h.toFixed(1) + ' hours';
  } else {
    s = (h / 24).toFixed(1) + ' days';
  }

  return retro ? s + ' (retrograde)' : s;
}

export function formatTemp(c) {
  if (c === null || c === undefined) {
    return '?';
  }
  return Math.round(c) + ' C';
}

export function formatGravity(ms2) {
  if (ms2 === null || ms2 === undefined) {
    return '?';
  }

  const g = ms2 / 9.807;
  return ms2.toFixed(2) + ' m/s2 (' + g.toFixed(2) + 'g)';
}

export function factsFor(id) {
  return FACTS[id] || null;
}
