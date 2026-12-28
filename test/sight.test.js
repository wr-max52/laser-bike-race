// The film of your own wreck has a director: it only uses a camera that can see the
// rider past the track, and cuts when the one it is using loses them.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRace } from '../src/sim/race.js';
import { buildTrack, frameAt, newFrame, surfacePoint } from '../src/sim/track.js';
import { makeBike } from '../src/render/bike.js';
import { Wreckage } from '../src/render/wreckage.js';
import { ChaseCam } from '../src/render/camera.js';
import { hidden, clearance } from '../src/render/sight.js';
import { COLORS, WRECKS, TRACK } from '../src/config.js';

const R = TRACK.RADIUS;
// A point `h` meters off the deck at (s, x across); or, with `axis`, x to the right of the
// pipe's axis and h above it.
function at(track, s, x, h, axis = false) {
  const f = frameAt(track, s, newFrame()), P = [0, 0, 0], N = [0, 0, 0];
  if (axis) return f.p.map((p, i) => p + f.r[i] * x + f.u[i] * h);
  surfacePoint(track, f, x / R, 0, P, N);
  return P.map((p, i) => p + N[i] * h);
}

test('across the open pipe you can see; through the deck you cannot', () => {
  const track = buildTrack(5), s = 700;
  assert.equal(hidden(track, at(track, s, -6, 1), at(track, s + 20, 7, 0.5), s), false, 'from one side of the deck to the other');
  assert.equal(hidden(track, at(track, s, 0, 6, true), at(track, s + 10, 3, 0.5), s), false, 'from above the pipe down into it');
  assert.equal(hidden(track, at(track, s, 0, -R - 4, true), at(track, s, 0, 0.5), s), true, 'from under the pipe');
  assert.equal(hidden(track, at(track, s, R + 6, -6, true), at(track, s, 5, 0.5), s), true, 'from outside the wall, below the lip');
  assert.equal(hidden(track, at(track, s, R + 2, 12, true), at(track, s, 5, 0.5), s), false, 'from outside the wall, over the lip');
  // A rider lying on the deck is seen from a camera low on the same deck.
  assert.equal(hidden(track, at(track, s, 4, 0.6), at(track, s + 30, -3, 0.2), s), false, 'skimming the deck');
});

test('in a split, one deck cannot see down into the other', () => {
  const track = buildTrack(5), s = track.splits[0].start + 150;
  assert.equal(hidden(track, at(track, s, -5, 1), at(track, s + 12, 5, 0.4), s), true, 'low on the left, looking at the right');
  assert.equal(hidden(track, at(track, s, 4, 1), at(track, s + 12, 9, 0.4), s), false, 'both on the right');
  assert.ok(clearance(track, at(track, s, 5, 1), s) > 0.9 && clearance(track, at(track, s, 5, 0.2), s) < 0.3);
});

test('a roadblock hides what is behind it, but not what lies inside it', () => {
  const race = createRace({ seed: 7, racers: [{ id: 'a' }] });
  const o = race.obstacles.find((b) => !b.move && frameAt(race.track, b.s, newFrame()).split === 0);
  const x = ((o.th0 + o.th1) / 2) * R, blocks = { list: race.obstacles, t: 0 };
  const cam = at(race.track, o.s - 8, x, 1), behind = at(race.track, o.s + o.len + 4, x, 0.5);
  assert.equal(hidden(race.track, cam, behind, o.s, blocks), true);
  assert.equal(hidden(race.track, cam, behind, o.s), false, 'with the roadblocks cleared away');
  assert.equal(hidden(race.track, cam, at(race.track, o.s + o.len / 2, x, 0.5), o.s, blocks), false);
});

// Wreck a bike at (s, th) and film it. Returns, for the whole film, the longest the rider
// was out of sight, the kinds of camera used and how many cuts there were.
function film(seed, s, th) {
  const race = createRace({ seed, racers: [{ id: 'a' }, { id: 'b' }] });
  race.t = 9;
  const b = race.bikes[0];
  Object.assign(b, { s, th, v: 60, alive: false, prevS: s, prevTh: th });
  const wreckage = new Wreckage(new THREE.Group());
  wreckage.throw(race, b, { s, th, hop: 0 }, makeBike(COLORS[0].hex, { loose: true }));
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 2000), cam = new ChaseCam(camera);
  const c = WRECKS.CINE, dt = 1 / 30, blocks = { list: race.obstacles, t: race.t };
  const out = { lost: 0, kinds: [], cuts: 0, sameDeck: true };
  let run = 0;
  for (let t = 0; t < c.END; t += dt) {
    wreckage.update(race, dt * (c.SLOW + (1 - c.SLOW) * Math.max(0, Math.min(1, (t - c.SLOW_END) / c.SLOW_EASE))));
    const w = wreckage.focus('a');
    cam.wreckShot(race.track, race.R, w, t, dt, c, blocks);
    assert.ok([...camera.position.toArray(), camera.zoom].every(Number.isFinite));
    run = hidden(race.track, camera.position, w.pos, w.s, blocks) ? run + dt : 0;
    out.lost = Math.max(out.lost, run);
    if (cam.cine.shot.kind !== out.kinds[out.kinds.length - 1]) out.kinds.push(cam.cine.shot.kind);
    out.cuts = cam.cine.cuts;
  }
  return out;
}

test('on open track the wreck film is the planned three shots', () => {
  const got = film(5, 700, 0.2);
  assert.deepEqual(got.kinds, ['low', 'orbit', 'pull']);
  assert.equal(got.cuts, 3);
  assert.ok(got.lost < 0.2, `rider out of sight for ${got.lost.toFixed(2)} s`);
});

test('a wreck in a split is filmed from where the rider can be seen', () => {
  for (const seed of [5, 8]) {
    const [split] = buildTrack(seed).splits;
    // Coming into the split, in the middle of it, hard against the ridge and up the outer wall.
    for (const [into, th] of [[40, 0.3], [150, 0.05], [150, -0.05], [120, -1.2], [270, 0.6]]) {
      const got = film(seed, split.start + into, th);
      assert.ok(got.lost <= 0.5, `seed ${seed}, ${into} m in at ${th}: rider out of sight for ${got.lost.toFixed(2)} s`);
      assert.ok(got.cuts <= 6, `${got.cuts} cuts`);
    }
  }
});
