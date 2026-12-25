// Run with `npm test`. The effects round the bikes: walls, particles, and what the chase
// camera feels. None of it may get in the way of seeing the road.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FX, TRAIL, RACE } from '../src/config.js';
import { createRace, step } from '../src/sim/race.js';
import { ChaseCam, feel } from '../src/render/camera.js';
import { Particles } from '../src/render/particles.js';
import { Blasts } from '../src/render/blast.js';
import { WRECK_STYLES } from '../src/render/looks.js';
import { Walls } from '../src/render/wallfx.js';

const race = createRace({ seed: 7, racers: [{ id: 'a' }, { id: 'b' }] });
// Follow a bike riding straight on for a while. `at(i, cam)` can make things happen on the way.
function chase(at = () => {}, h = () => 0) {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 2000), cam = new ChaseCam(camera), out = [];
  for (let i = 0; i < 240; i++) {
    at(i, cam);
    cam.target(race.track, 60 + i * 0.8, 0.1, h(i), 1 / 60);
    out.push({ pos: camera.position.clone(), quat: camera.quaternion.clone(), zoom: camera.zoom });
  }
  return out;
}
const furthest = (a, b) => ({
  angle: Math.max(...a.map((x, i) => x.quat.angleTo(b[i].quat))),
  move: Math.max(...a.map((x, i) => x.pos.distanceTo(b[i].pos))),
  zoom: Math.max(...a.map((x) => Math.abs(x.zoom - 1))),
});

test('a boost, a blast beside the camera, a bump and a landing are felt, but only just', () => {
  const calm = chase(), here = new THREE.Vector3();
  const rough = chase((i, cam) => {
    cam.boosting = i > 30 && i < 120;
    if (i === 60) feel('blast', here.copy(cam.pos), 1.3);
    if (i === 90) cam.shake(0.35);
    if (i === 100) feel('land', here.copy(cam.look).lerp(cam.pos, 0.6), 1);
  });
  // The boost itself moves the camera back; that part was always there.
  const pull = FX.BOOST.CAM_BACK + FX.BOOST.CAM_UP;
  const got = furthest(rough, calm);
  assert.ok(got.angle > 0.002, `nothing was felt (${got.angle})`);
  assert.ok(got.angle < 0.06, `the view swung ${got.angle} radians`);
  assert.ok(got.move < pull + FX.FEEL.DIP * 1.5, `the camera moved ${got.move} m`);
  assert.ok(got.zoom <= FX.FEEL.BOOST_ZOOM + 1e-6, `the lens moved ${got.zoom}`);
  // And it is over soon after.
  assert.ok(rough.at(-1).quat.angleTo(calm.at(-1).quat) < 0.004);
});

test('coming down off a lip dips the camera once and it settles', () => {
  const calm = chase(), jump = chase(undefined, (i) => (i > 20 && i < 60 ? 2 : 0));
  assert.ok(jump.at(-1).pos.distanceTo(calm.at(-1).pos) < 0.02);
});

test('a blast far away is not felt', () => {
  const far = new THREE.Vector3(1e4, 0, 0);
  assert.ok(furthest(chase((i) => { if (i === 40) feel('blast', far); }), chase()).angle < 1e-6);
});

test('every wreck effect fits in the pool, and all of it burns out', () => {
  for (const look of Object.keys(WRECK_STYLES)) {
    const soft = new Particles(new THREE.Group()), rings = { add() {}, clear() {}, update() {} }, blasts = new Blasts(new THREE.Group(), soft, rings);
    blasts.explode(new THREE.Vector3(), new THREE.Color('#00f0ff'), new THREE.Quaternion(), look);
    for (let i = 0; i < 90; i++) { blasts.update(1 / 60); soft.update(1 / 60); }
    assert.ok(soft.used > 0 && soft.used < FX.SOFT.POOL * 0.35, `${look} throws ${soft.used}`);
    assert.ok(soft.data.every(Number.isFinite), `${look}: a number went missing`);
    for (let i = 0; i < 240; i++) { blasts.update(1 / 60); soft.update(1 / 60); }
    assert.ok(!soft.mesh.visible, `${look} is still burning after five seconds`);
  }
});

test('a wall is drawn exactly where the trail points say, in every stretch between them', () => {
  const r = createRace({ seed: 7, racers: [{ id: 'a' }, { id: 'b' }] });
  const walls = new Walls(new THREE.Group(), [{ color: '#00f0ff' }, { color: '#ff2a3a', style: 'ember' }]);
  for (let i = 0; i < (RACE.COUNTDOWN + TRAIL.ARM_AFTER + 9) / RACE.TICK; i++) {
    step(r, { a: { steer: Math.sin(i / 90) * 0.15 }, b: { steer: 0 } });
    // Drawn at an uneven rate, as on a real screen.
    if (i % 3 && i % 7) continue;
    walls.begin(r);
    r.bikes.forEach((b, k) => walls.update(r, k, b, b));
    walls.end();
  }
  r.bikes.forEach((b, k) => {
    // What the shader has: every stretch still young enough to show, by when its ends were laid.
    const laid = new Set(), n = walls.data.length / r.bikes.length / 24;
    for (let j = 0; j < n - 1; j++) {
      const o = (k * n + j) * 24;
      if (walls.data[o + 19] > r.t - TRAIL.LIFE) laid.add(walls.data[o + 3].toFixed(1) + '>' + walls.data[o + 15].toFixed(1));
    }
    let want = 0;
    for (let i = 1; i < b.trail.length; i++) {
      if (b.trail[i].gap || b.trail[i - 1].gap) continue;
      want++;
      assert.ok(laid.has(Math.fround(b.trail[i - 1].s).toFixed(1) + '>' + Math.fround(b.trail[i].s).toFixed(1)), `bike ${k} has no wall at ${b.trail[i].s}`);
    }
    if (b.alive) assert.ok(want > 60, `bike ${k} has only ${want} stretches`);
  });
});
