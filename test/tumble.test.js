// Run with `npm test`. Wreckage is looks only: it stays on the deck or leaves over a lip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newPiece, stepPiece, reach } from '../src/render/tumble.js';

import { createRace } from '../src/sim/race.js';

const race = createRace({ seed: 7, racers: [{ id: 'a' }] });
const { R } = race, { thMax } = race.track;

function fly(piece, seconds = 8) {
  const dt = 1 / 60;
  let lowest = Infinity, widest = 0, bounces = 0, stopped = null;
  for (let t = 0; t < seconds; t += dt) {
    if (stepPiece(piece, dt, R, thMax) > 0) bounces++;
    lowest = Math.min(lowest, piece.y - reach(piece));
    widest = Math.max(widest, Math.abs(piece.x));
    if (piece.rest && stopped === null) stopped = t;
  }
  return { lowest, widest, bounces, stopped };
}

test('a thrown piece bounces, slides to a stop and stays on the deck', () => {
  const p = newPiece({ s: 500, x: 2, y: 0.6, vs: 28, vx: 3, vy: 8, spin: [-8, 2, 3], half: [0.35, 0.55, 1.1], seed: 3 });
  const { lowest, bounces, stopped } = fly(p);
  assert.ok(bounces >= 2, `it bounced ${bounces} times`);
  assert.ok(stopped !== null && stopped < 6, `it came to rest after ${stopped} s`);
  assert.ok(lowest > -1e-6, `it never went below the deck (lowest ${lowest})`);
  assert.ok(p.s > 510 && p.s < 600, `it travelled on up the track (${p.s - 500} m)`);
  assert.ok(Math.abs(p.y - 0.35) < 0.02, `it lies on its side (${p.y} off the deck)`);
});

test('a piece thrown gently up the wall comes back and ends up low in the pipe', () => {
  for (const side of [-1, 1]) {
    const p = newPiece({ s: 900, x: side * 6, y: 0.5, vs: 20, vx: side * 6, vy: 6, spin: [-6, 3, -4], half: [0.3, 0.3, 0.5], seed: 11 });
    const { lowest, widest, stopped } = fly(p, 12);
    const edge = thMax * R;
    assert.ok(!p.off, 'it stayed on the track');
    assert.ok(widest < edge, `it stayed inside the lips (${widest} of ${edge})`);
    assert.ok(lowest > -1e-6);
    assert.ok(stopped !== null, 'it came to rest');
    assert.ok(Math.abs(p.x) < edge * 0.5, `it slid back down the wall (${p.x})`);
  }
});

test('a piece thrown hard at the wall goes over the lip and leaves the track for good', () => {
  for (const side of [-1, 1]) {
    const p = newPiece({ s: 900, x: side * 6, y: 0.5, vs: 20, vx: side * 30, vy: 12, spin: [-6, 3, -4], half: [0.3, 0.3, 0.5], seed: 11 });
    const { stopped, bounces } = fly(p, 2);
    assert.ok(p.off, 'it went over the side');
    assert.ok(Math.abs(p.x) > thMax * R && p.x * side > 0, `past the lip it was thrown at (${p.x})`);
    assert.equal(stopped, null, 'it never comes to rest on the deck');
    assert.equal(bounces, 0, 'it met no deck on the way');
    // Its numbers are left as they were when it went, for whoever draws the fall.
    const left = [p.s, p.x, p.y, p.vs, p.vx, p.vy];
    fly(p, 2);
    assert.deepEqual([p.s, p.x, p.y, p.vs, p.vx, p.vy], left);
  }
});

test('the same throw plays out the same way twice', () => {
  const make = () => newPiece({ s: 100, x: 0, y: 0.6, vs: 25, vy: 9, spin: [-7, 1, 2], seed: 5 });
  const a = make(), b = make();
  fly(a); fly(b);
  assert.deepEqual([a.s, a.x, a.q], [b.s, b.x, b.q]);
});

test('gravity is the same for all, but the air holds a light piece back more than a heavy one', () => {
  const make = (drag) => newPiece({ s: 100, x: 0, y: 30, vs: 30, vy: 0, half: [0.3, 0.3, 0.3], seed: 5, drag });
  const none = make(0), heavy = make(0.003), light = make(0.008);
  for (let i = 0; i < 30; i++) for (const p of [none, heavy, light]) stepPiece(p, 1 / 60, R, thMax);
  // Half a second in, all still in the air: the heavier one has fallen further and gone further.
  assert.ok(none.y < heavy.y && heavy.y < light.y, `heights ${none.y} ${heavy.y} ${light.y}`);
  assert.ok(none.s > heavy.s && heavy.s > light.s, `distances ${none.s} ${heavy.s} ${light.s}`);
  assert.ok(light.y - heavy.y < 0.5, 'but only by a little this early: they start out falling alike');
});
