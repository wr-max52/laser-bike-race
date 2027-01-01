// Open Street's feedback (src/streetfx.js, src/render/streetcam.js): what is told to the
// player and when. The looks themselves are the race's and are tested with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createStreet, addBike, step } from '../src/sim/street.js';
import { createStreetFx } from '../src/streetfx.js';
import { StreetCam } from '../src/render/streetcam.js';
import { feel } from '../src/render/camera.js';
import { Rings } from '../src/render/rings.js';
import { STREET, FX, TRACK } from '../src/config.js';

const YOU = { id: 'you', name: 'YOU', color: '#0ff', isBot: false, seat: 0 };
// A ride with one rival standing by, and everything the feedback would show written down.
function ride() {
  const street = createStreet({ seed: 3, riders: [YOU] }), me = street.player, told = { banners: [], flashes: 0, sparks: [], hops: [], whooshes: [] };
  const rival = addBike(street, { id: 'r', name: 'RUNE', color: '#f00', isBot: true, seat: 1 }, { x: me.x + 200, z: me.z + 200, a: 0 });
  rival.born = -10; rival.trailClock = -1e9;
  const scene = new THREE.Scene(), cam = { shake: 0 };
  const g = { scene, banner: (html) => told.banners.push(html), flash: () => told.flashes++, hopFx: { flat: (b, color, landed) => told.hops.push(landed), flatJets() {} } };
  const riders = { seats: [{ model: { color: new THREE.Color('#0ff') } }, { model: { color: new THREE.Color('#f00') } }], scrape: (e) => told.sparks.push(e) };
  const sfx = { whoosh: (pan, vol) => told.whooshes.push({ pan, vol }), crash() {}, shieldBreak() {}, bump() {} };
  const fx = createStreetFx(g, riders, cam, sfx);
  fx.start(street);
  const go = (ticks, inputs = {}) => { for (let i = 0; i < ticks; i++) { rival.x = me.x + 200; rival.z = me.z + 200; step(street, inputs); for (const e of street.events) fx.event(e); fx.tick(); } };
  // The rival's wall: a straight line between two points, each so far to the player's right
  // and so far ahead of them.
  const wall = (r0, f0, r1, f1) => {
    const c = Math.cos(me.a), s = Math.sin(me.a), at = (r, f) => ({ x: me.x + c * f - s * r, z: me.z + s * f + c * r });
    rival.trail = Array.from({ length: 21 }, (_, i) => ({ ...at(r0 + (r1 - r0) * i / 20, f0 + (f1 - f0) * i / 20), t: street.t, s: i, gap: false }));
  };
  return { street, me, rival, told, cam, fx, go, wall, scene };
}

test('a laser wall passed close by is told with sparks and a jolt; one passed wide is not', () => {
  const near = ride();
  near.wall(1.4, 15, 1.4, 45); // alongside the way the player rides, 1.4 m off
  near.go(90);
  assert.equal(near.me.alive, true);
  assert.ok(near.told.sparks.filter((e) => e.id === 'near').length > 5, 'sparks all the way along it');
  assert.equal(near.told.whooshes.length, 1, 'and one whoosh as it is left behind');
  assert.ok(near.told.whooshes[0].pan > 0, 'from the side it was on');
  assert.ok(near.cam.shake > 0 && near.cam.shake <= STREET.FX.NEAR_SHAKE);
  const wide = ride();
  wide.wall(STREET.FX.NEAR + 1, 15, STREET.FX.NEAR + 1, 45);
  wide.go(90);
  assert.equal(wide.told.sparks.length + wide.told.whooshes.length, 0);
});

test('a wall that wrecks the player is no near miss', () => {
  const r = ride();
  r.wall(-10, 30, 10, 30);
  r.go(90);
  assert.equal(r.me.alive, false);
  assert.equal(r.told.whooshes.length, 0);
});

test('a shield that takes the hit says so: what it saved you from, a flash, a jolt, and no near miss', () => {
  const r = ride();
  r.me.shield = 2;
  r.wall(-10, 30, 10, 30);
  r.go(90);
  assert.equal(r.me.alive, true);
  assert.equal(r.me.shield, 1);
  assert.equal(r.told.flashes, 1);
  assert.equal(r.cam.shake, STREET.FX.SAVE_SHAKE);
  assert.match(r.told.banners[0], /SHIELD SAVED YOU.*RUNE'S LASER WALL.*1 LEFT/);
  assert.equal(r.told.whooshes.length, 0);
});

test('a hop shows its ring at launch and at landing', () => {
  const r = ride();
  r.go(1, { you: { jump: true } });
  r.go(120);
  assert.deepEqual(r.told.hops, [false, true]);
});

test('rings of light lie flat on the street, and bend with the pipe again after', () => {
  const r = ride(), pipe = Rings.of(r.scene).mesh.material.uniforms.uRadius;
  assert.ok(pipe.value > 1000);
  r.fx.stop();
  assert.equal(pipe.value, TRACK.RADIUS);
});

test('the street camera feels a boost, a blast near it and a landing, and nothing from far off', () => {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 2000), cam = new StreetCam(camera), city = createStreet({ seed: 3, riders: [YOU] }).city;
  const at = { ...city.start, hop: 0 }, frame = (boost = false) => cam.follow(city, at, 0, boost, 1 / 60);
  frame();
  const still = camera.quaternion.clone(), y = camera.position.y;
  feel('blast', new THREE.Vector3(at.x + 500, 0, at.z), 1);
  frame();
  assert.ok(camera.quaternion.angleTo(still) < 1e-6, 'a blast far away');
  feel('blast', new THREE.Vector3(at.x, 0, at.z), 1);
  frame(); frame(); frame();
  const shaken = camera.quaternion.angleTo(still);
  assert.ok(shaken > 1e-4 && shaken <= FX.FEEL.MAX * 1.5, `a blast beside it: ${shaken}`);
  for (let i = 0; i < 240; i++) frame();
  assert.ok(camera.quaternion.angleTo(still) < 1e-4, 'it dies away');
  frame(true); frame(true); frame(true);
  assert.ok(camera.zoom < 1 && camera.zoom > 1 - FX.FEEL.BOOST_ZOOM - 1e-6, 'the lens gives as a boost lights');
  for (let i = 0; i < 240; i++) frame(true);
  assert.equal(camera.zoom, 1);
  feel('land', new THREE.Vector3(at.x, 0, at.z), 1);
  let low = y;
  for (let i = 0; i < 60; i++) { frame(true); low = Math.min(low, camera.position.y); }
  assert.ok(y - low > 0.05 && y - low < FX.FEEL.DIP * 1.5, `a landing dips it: ${y - low}`);
  cam.shake = 1;
  frame(true); frame(true);
  assert.ok(camera.quaternion.angleTo(still) > 1e-4, 'a bump');
});
