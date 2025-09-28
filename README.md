# orbital

a space game i built to learn three.js properly. you fly a ship around
the solar system, mine asteroids, sell the ore at a station, buy better
parts, and try to survey all 8 planets before the drones finish you off.

runs straight in the browser. no build step, no npm, no node_modules.
three.js comes off a cdn with an importmap.

## running it

fetch refuses to load the json over file:// so double clicking
index.html wont work. theres a tiny python server in here:

    python serve.py

then go to http://localhost:8000

any static server does the job, i only wrote mine because
`python -m http.server` kept giving me a cached copy of the json after
id edited it.

## controls

    w a s d    pitch and yaw
    q e        roll
    shift      main engine
    z          reverse
    r f        strafe up / down
    click      shoot / hold the mining beam
    1 - 5      pick a weapon
    c          camera - chase, cockpit, slow orbit
    x          inertia dampeners
    m          star chart
    j          autopilot to the nav target
    k          settings
    o          orbit rings
    t y        labels / radar
    i          fps
    n          mute
    `          debug console
    esc        pause, or back out of a screen

a gamepad works too if one is plugged in. left stick steers, right
stick rolls, right trigger is the engine, A shoots.

## how you win

fly up close to a planet and hold roughly still, it scans after a
couple of seconds. do that to all 8. the catch is that drone waves keep
arriving on a timer, and holding still is the worst possible time to be
holding still. every fifth wave sends a dreadnought instead.

## the loop

- shoot rocks for score, mine them with the beam for ore
- dock at the station (slowly, and lined up) to sell the ore
- spend the credits on hull, shields, engines, guns, cargo, scanners
- take contracts off the board at the station for a lot more money
- upgrades are permanent, so dying is not a total loss

## how it works, roughly

- orbits are elliptical and solved properly, mean anomaly -> eccentric
  anomaly with newton raphson -> true anomaly. its not a physics sim
  though, nothing exerts force on anything, every body is just told
  where it should be for a given time
- distances are nowhere near to scale. if they were, neptune would be
  about 30 screens away and mercury would be inside the sun
- the asteroid belt is 2600 rocks in a single instancedmesh, and the
  "whats near me" lookups go through a uniform grid because a linear
  scan per bullet per frame showed up in the profile
- enemies use steering behaviours (seek, pursue, orbit, separate,
  avoid) rather than pointing at you and flooring it. each type
  behaves differently in its attack state
- no image files and no audio files anywhere. the sun is a noise
  shader, the atmospheres are fresnel rims, the stars are a point cloud
  with a custom point shader, planet surfaces are drawn into a canvas
  at load, and every sound including the background music is built with
  web audio
- 11 moons hanging off their planets root group so they come along for
  the ride. saturn and uranus have rings
- the ship, drones, boss, station and rocks are all primitives stuck
  together

## things that took me embarrassingly long

- the axial tilt kept getting eaten by the daily spin. euler angles
  apply in XYZ order so you need a separate group per transform
- the fresnel was inverted so every planet had a bright spot in the
  middle like a torch was pointed at it, instead of a rim
- the whole asteroid belt vanished whenever the sun left the screen.
  frustum culling on an instancedmesh uses the geometry bounds, which
  is one unit sphere at the origin
- i had invisible walls all over the belt. collision was using the
  geometry radius, which is 1, not the per instance scale
- my object pool applied its "pool is empty" rule before it had grown
  to its own maximum, so the gun was recycling bullets that were still
  in the air. found that with the smoke test, not by playing

## tests

theres no framework, just a script that imports the modules which dont
touch three.js or the dom and checks them. the kepler solver, the
spatial grid, the save file, the economy, the pools:

    node tests/smoke.mjs

441 checks last time i ran it.

## still want to do

- the moons are decoration, you cant land on or scan them
- drones never shoot at the asteroids, which they realistically would
- the cockpit camera clips into the ship model
- contracts could use a proper reputation system
- no sound when the shields take a hit, only when the hull does
