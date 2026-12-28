// The forward shot: fires on pickup at the nearest rider ahead and slows them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { PICKUPS, BIKE, BETS, SLIP } from '../src/config.js';

function setup() {
  const race = createRace({ seed: 21, racers: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] });
  while (race.phase !== 'racing') step(race, {});
  for (let i = 0; i < 120; i++) step(race, {});   // let both settle to cruising speed
  race.obstacles.length = 0;
  race.pickups.length = 0;
  const [a, b] = race.bikes;
  a.th = -0.6; b.th = 0.6; a.om = b.om = 0; a.trail.length = b.trail.length = 0;
  b.s = a.s + 80;
  race.pickups.push({ id: 950, s: a.s + 6, th: a.th, pair: null, type: 'shot' });
  return { race, a, b };
}
const hold = (bike) => (bike.th > 0 ? (bike.om > 0 ? 0 : 0.6) : (bike.om < 0 ? 0 : -0.6));
const run = (race, a, b, ticks, seen) => {
  for (let i = 0; i < ticks; i++) {
    step(race, { a: hold(a), b: hold(b) });
    race.pickups = race.pickups.filter((p) => p.id === 950);
    for (const e of race.events) seen.push(e.type);
  }
};

test('A takes a shot with B 80 m ahead: B slows for the set time, then recovers', () => {
  const { race, a, b } = setup();
  const cruise = b.v, seen = [];
  for (let i = 0; i < 30 && !seen.includes('shot'); i++) run(race, a, b, 1, seen);
  assert.ok(seen.includes('shot'), 'the shot fired on pickup');
  assert.equal(race.shots.length, 1, 'a bolt is travelling');
  run(race, a, b, 110, seen);
  assert.ok(seen.includes('shothit'), 'the bolt arrived');
  assert.ok(b.alive, 'a hit never wrecks');
  assert.ok(b.v < cruise - PICKUPS.SLOW_SPEED * 0.5, `B slowed: ${b.v.toFixed(1)} from ${cruise.toFixed(1)}`);
  assert.equal(a.slow, 0);
  run(race, a, b, Math.ceil((PICKUPS.SLOW_TIME + 2.5) * 60), seen);
  assert.equal(b.slow, 0);
  assert.ok(b.v > cruise - 1.5, `B recovered: ${b.v.toFixed(1)} of ${cruise.toFixed(1)}`);
});

test('a shield on B blocks the shot: no slow, shield gone', () => {
  const { race, a, b } = setup();
  b.shield = 1;
  const cruise = b.v, seen = [];
  run(race, a, b, 150, seen);
  assert.ok(seen.includes('shothit'));
  assert.equal(b.shield, 0);
  assert.equal(b.slow, 0);
  assert.ok(b.v > cruise - 1.5);
});

test('the leader taking a shot wastes it', () => {
  const { race, a, b } = setup();
  b.s = a.s - 40;
  const seen = [];
  run(race, a, b, 60, seen);
  assert.ok(seen.includes('shot'));
  assert.equal(race.shots.length, 0);
  assert.equal(b.slow, 0);
});

// The fastest a rider can go: top base speed at the quickest bet, the top boost tier and a full slipstream.
const topSpeed = BIKE.SPEED_END * Math.max(...BETS.map((bet) => bet.pace)) + Math.max(...PICKUPS.BOOST_TIERS.map((t) => t.speed)) + SLIP.SPEED;

test('a bolt is faster than any rider can go', () => {
  assert.ok(PICKUPS.SHOT_SPEED >= topSpeed + 40, `bolt ${PICKUPS.SHOT_SPEED} m/s against a top speed of ${topSpeed.toFixed(1)}`);
});

test('a bolt catches a rider on a full boost chain', () => {
  const { race, a, b } = setup();
  const seen = [];
  for (let i = 0; i < 600 && !seen.includes('shothit'); i++) {
    b.boost = 1; b.boostTier = PICKUPS.BOOST_TIERS.length; b.slip = 1;   // B holds top speed all the way
    run(race, a, b, 1, seen);
  }
  assert.ok(seen.includes('shot'), 'the shot fired');
  assert.ok(seen.includes('shothit'), 'the bolt caught B');
  assert.ok(b.slow > 0 && b.boost === 0, 'and slowed B and ended the boost');
});
