// Run with `npm test`. A bike holds its line; the slope is felt through the steering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';

function rider(th) {
  const race = createRace({ seed: 9, racers: [{ id: 'a' }] });
  race.phase = 'racing'; race.t = 1;
  race.obstacles.length = 0; race.pickups.length = 0;
  const b = race.bikes[0];
  b.th = th; b.om = 0;
  return { race, b };
}
const ride = (race, input, seconds) => { for (let i = 0; i < seconds * 60; i++) step(race, { a: input }); };

test('let go anywhere on the wall and the bike holds its line', () => {
  for (const th of [-1.2, -0.5, 0.3, 0.9, 1.3]) {
    const { race, b } = rider(th);
    ride(race, 0, 3);
    assert.ok(Math.abs(b.th - th) * race.R < 0.5, `started at ${th}, drifted ${((b.th - th) * race.R).toFixed(2)} m`);
  }
});

test('a bike that is sliding stops within a meter and a half of letting go', () => {
  const { race, b } = rider(0.2);
  ride(race, 1, 0.6);
  const at = b.th;
  ride(race, 0, 2);
  assert.ok((b.th - at) * race.R < 1.5, `slid ${((b.th - at) * race.R).toFixed(2)} m`);
  assert.ok(Math.abs(b.om) < 0.001, 'and has stopped');
});

test('steering up the wall is slower than steering down it', () => {
  const up = rider(0.8), down = rider(0.8);
  ride(up.race, 1, 1);
  ride(down.race, -1, 1);
  const climbed = up.b.th - 0.8, dropped = 0.8 - down.b.th;
  assert.ok(climbed > 0.1 && dropped > climbed * 1.5, `climbed ${climbed.toFixed(2)}, dropped ${dropped.toFixed(2)}`);
});

test('holding a direction from the bottom still reaches the lip and jumps', () => {
  const { race, b } = rider(0);
  let jumped = false, top = 0;
  for (let i = 0; i < 60 * 6; i++) { step(race, { a: 1 }); if (b.lip) { jumped = true; top = Math.max(top, b.h); } }
  assert.ok(jumped, 'it launched off the lip');
  assert.ok(top > 1.5, `and flew ${top.toFixed(2)} m above it`);
});

test('half the steering gets half the push, slope and all', () => {
  const full = rider(0.6), half = rider(0.6);
  step(full.race, { a: 1 }); step(half.race, { a: 0.5 });
  assert.ok(Math.abs(full.b.om / half.b.om - 2) < 0.35, `ratio ${(full.b.om / half.b.om).toFixed(2)}`);
});
