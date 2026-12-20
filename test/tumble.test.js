// Run with `npm test`. Wreckage is looks only, but it must stay in the pipe.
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

test('a piece thrown hard at the wall never passes the lip and ends up low in the pipe', () => {
  for (const side of [-1, 1]) {
    const p = newPiece({ s: 900, x: side * 6, y: 0.5, vs: 20, vx: side * 30, vy: 12, spin: [-6, 3, -4], half: [0.3, 0.3, 0.5], seed: 11 });
    const { lowest, widest, stopped } = fly(p, 12);
    const edge = thMax * R;
    assert.ok(widest < edge, `it stayed inside the lips (${widest} of ${edge})`);
    assert.ok(lowest > -1e-6);
    assert.ok(stopped !== null, 'it came to rest');
    assert.ok(Math.abs(p.x) < edge * 0.5, `it slid back down the wall (${p.x})`);
  }
});

test('the same throw plays out the same way twice', () => {
  const make = () => newPiece({ s: 100, x: 0, y: 0.6, vs: 25, vy: 9, spin: [-7, 1, 2], seed: 5 });
  const a = make(), b = make();
  fly(a); fly(b);
  assert.deepEqual([a.s, a.x, a.q], [b.s, b.x, b.q]);
});
