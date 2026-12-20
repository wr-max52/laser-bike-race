import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { settle } from '../src/sim/economy.js';
import { BIKE, ECONOMY, FINISH, RACE } from '../src/config.js';

function setup() {
  const race = createRace({ seed: 11, racers: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] });
  race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  race.bikes.forEach((b, i) => { b.th = (i - 1) * 0.5; b.om = 0; });
  return race;
}

test('first across the line ends the race and gets the bonus on top of the split', () => {
  const race = setup();
  const [a, b, c] = race.bikes;
  race.t = 59;
  a.s = race.finishS - 10; b.s = race.finishS - 200; c.s = race.finishS - 400;
  let guard = 0;
  while (race.phase !== 'finished' && guard++ < 120) step(race, {});
  assert.ok(race.t < RACE.DURATION, 'ended on the line, before the timer');
  assert.equal(race.finisher, 'a');
  const r = race.result;
  const pot = 3 * ECONOMY.ANTE * (1 - ECONOMY.HOUSE_CUT);
  assert.equal(r.share, Math.floor(pot / 3));
  assert.equal(r.payouts.a, r.share + FINISH.BONUS);
  assert.equal(r.payouts.b, r.share);
  assert.deepEqual(r.bonuses, [{ id: 'a', name: 'Finish line', amount: FINISH.BONUS }]);
});

test('with the line out of reach the race ends on the timer and nobody gets the bonus', () => {
  const race = setup();
  race.t = RACE.DURATION - 0.5;
  race.bikes.forEach((b) => { b.s = race.finishS - 2000; });
  let guard = 0;
  while (race.phase !== 'finished' && guard++ < 120) step(race, {});
  assert.ok(race.t >= RACE.DURATION);
  assert.equal(race.finisher, null);
  assert.deepEqual(race.result.bonuses, []);
  assert.equal(race.result.payouts.a, race.result.share);
});

test('the line is out of reach at base speed alone', () => {
  const base = ((BIKE.SPEED_START + BIKE.SPEED_END) / 2) * RACE.DURATION;
  assert.ok(FINISH.DISTANCE > base + 300, `base speed covers ${base} m`);
});

test('a wrecked finisher cannot happen: only living riders can cross', () => {
  const r = settle(['a', 'b'], ['b'], 1000, 0.05, null);
  assert.equal(r.payouts.b, 1900);
  assert.deepEqual(r.bonuses, []);
});
