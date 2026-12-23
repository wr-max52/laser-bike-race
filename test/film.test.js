// The film of the lap of honour: the camera's shots once the race is over.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ChaseCam } from '../src/render/camera.js';
import { buildTrack, frameAt, newFrame, surfacePoint } from '../src/sim/track.js';
import { FILM, TRACK } from '../src/config.js';

// Ride a bike up the track at `speed` for `secs`, filming it, and note every frame.
// It weaves on one side of the middle, as a bike in a split has to.
function film(seed, { speed = 70, secs = 45, from = 1200, th = (t) => 0.7 + Math.sin(t * 0.7) * 0.6 } = {}) {
  const track = buildTrack(seed);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 2000);
  const cam = new ChaseCam(camera);
  const frames = [], f = newFrame(), P = [0, 0, 0];
  const dt = 1 / 60;
  for (let t = 0, s = from; t < secs; t += dt, s += speed * dt) {
    const v = { s, th: th(t), h: 0, hop: 0 };
    cam.filmShot(track, TRACK.RADIUS, v, speed, t, dt);
    surfacePoint(track, frameAt(track, s, f), v.th, 0, P, null);
    frames.push({ t, kind: cam.film.kind, n: cam.film.n, pos: camera.position.clone(), bike: new THREE.Vector3(...P), zoom: camera.zoom, look: cam.look.clone() });
  }
  return frames;
}

test('the film cuts through every kind of shot, and each holds for a while', () => {
  const frames = film(5);
  const kinds = new Set(frames.map((x) => x.kind));
  for (const k of FILM.ORDER) assert.ok(kinds.has(k), `no ${k} shot in 45 seconds`);
  const shots = new Map();
  for (const x of frames) shots.set(x.n, (shots.get(x.n) || 0) + 1 / 60);
  const lengths = [...shots.values()].slice(0, -1); // the last one is cut off by the end of the test
  assert.ok(lengths.length >= 8, `${lengths.length} shots`);
  // A shot may be passed over (a still camera that would stand in a split still ahead), but one that is shown stays up.
  assert.ok(lengths.every((l) => l > 1 && l < 6), `shot lengths ${lengths.map((l) => l.toFixed(1))}`);
});

test('some shots are close, some are far away, and the still cameras do not move', () => {
  const frames = film(5);
  const dist = (kind) => frames.filter((x) => x.kind === kind).map((x) => x.pos.distanceTo(x.bike));
  for (const kind of ['side', 'low', 'nose']) assert.ok(Math.max(...dist(kind)) < 14, `${kind} is a close shot: ${Math.max(...dist(kind)).toFixed(1)} m`);
  for (const kind of ['heli', 'tower']) assert.ok(Math.min(...dist(kind)) > 25, `${kind} is a far shot: ${Math.min(...dist(kind)).toFixed(1)} m`);
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    if (a.n !== b.n || !FILM[b.kind.toUpperCase()].LEAD) continue;
    assert.ok(a.pos.distanceTo(b.pos) < 1e-9, `the ${b.kind} camera moved at ${b.t.toFixed(2)} s`);
  }
});

test('the camera keeps the bike in the middle of the picture and never loses it', () => {
  for (const seed of [5, 21, 77]) {
    for (const x of film(seed, { secs: 30 })) {
      assert.ok([...x.pos.toArray(), x.zoom].every(Number.isFinite));
      assert.ok(x.pos.distanceTo(x.bike) < 260, `${x.kind} is ${x.pos.distanceTo(x.bike).toFixed(0)} m from the bike`);
      // The view is aimed within 8 m of the bike (a still camera pans a little behind it).
      assert.ok(x.look.distanceTo(x.bike) < 8, `${x.kind} is aimed ${x.look.distanceTo(x.bike).toFixed(1)} m off the bike at ${x.t.toFixed(2)} s`);
    }
  }
});

test('the film works on a bike that has stopped', () => {
  const frames = film(5, { speed: 0, secs: 30 });
  assert.ok(new Set(frames.map((x) => x.kind)).size >= 5);
  assert.ok(frames.every((x) => x.pos.distanceTo(x.bike) > 1.5), 'the camera never sits on the bike');
});
