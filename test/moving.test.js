import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step, blockShift } from '../src/sim/race.js';
import { OBSTACLES, TRAIL } from '../src/config.js';

test('some roadblocks move, none near the start, and every trip stays on the deck', () => {
  let moving = 0, total = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const race = createRace({ seed, racers: [{ id: 'a' }, { id: 'b' }] });
    for (const o of race.obstacles) {
      total++;
      if (!o.move) continue;
      moving++;
      assert.ok(o.s >= OBSTACLES.MOVE_FIRST);
      assert.ok(o.th1 + o.move.amp <= race.track.thMax && o.th0 - o.move.amp >= -race.track.thMax);
      const period = (Math.PI * 2) / o.move.rate;
      assert.ok(period >= OBSTACLES.MOVE_PERIOD_MIN && period <= OBSTACLES.MOVE_PERIOD_MAX);
    }
  }
  assert.ok(moving > 10 && moving < total * 0.5, `${moving} of ${total} move`);
});

test('the same seed gives the same motion', () => {
  const a = createRace({ seed: 9, racers: [{ id: 'a' }, { id: 'b' }] });
  const b = createRace({ seed: 9, racers: [{ id: 'a' }, { id: 'b' }] });
  assert.deepEqual(a.obstacles, b.obstacles);
  const o = a.obstacles.find((x) => x.move);
  assert.equal(blockShift(o, 12.5), blockShift(b.obstacles[a.obstacles.indexOf(o)], 12.5));
});

// One bike riding a fixed line into a single moving roadblock, arriving at race time `at`.
function pass(at) {
  const race = createRace({ seed: 3, racers: [{ id: 'a' }, { id: 'b' }] });
  race.phase = 'racing'; race.pickups.length = 0;
  const period = 3;
  // Slides 4 m each way around the bottom of the pipe; at t = 0 it sits in the middle.
  const o = { s: 1000, len: 3, th0: -0.15, th1: 0.15, height: OBSTACLES.HEIGHT, move: { amp: 4 / race.R, rate: (Math.PI * 2) / period, phase: 0 } };
  race.obstacles.length = 0; race.obstacles.push(o);
  const [a, b] = race.bikes;
  b.s = 3000;
  a.s = 940; a.th = 0; a.om = 0;
  race.t = at - (o.s - a.s) / a.v; // so the bike reaches the roadblock at `at`
  for (let i = 0; i < 150 && a.alive && a.s < 1010; i++) { a.th = 0; a.om = 0; step(race, {}); }
  return a.alive;
}

test('a line that is clear at one moment is blocked half a cycle later', () => {
  assert.equal(pass(0.75), true, 'roadblock is 4 m to the side: the line is clear');
  assert.equal(pass(1.5), false, 'roadblock is back in the middle: the line is blocked');
  assert.equal(pass(2.25), true, 'roadblock is 4 m to the other side: clear again');
});
