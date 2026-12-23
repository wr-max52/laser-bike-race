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

test('with the line out of reach the race ends on the timer and the leader gets half the bonus', () => {
  const race = setup();
  race.t = RACE.DURATION - 0.5;
  race.bikes.forEach((b) => { b.s = race.finishS - 2000; });
  race.bikes[1].s += 50;
  let guard = 0;
  while (race.phase !== 'finished' && guard++ < 120) step(race, {});
  assert.ok(race.t >= RACE.DURATION);
  assert.equal(race.finisher, null);
  assert.deepEqual(race.result.bonuses, [{ id: 'b', name: 'Leader', amount: FINISH.BONUS / 2 }]);
  assert.equal(race.result.payouts.b, race.result.share + FINISH.BONUS / 2);
  assert.equal(race.result.payouts.a, race.result.share);
});

test('a wrecked rider in front does not get the leader bonus: the best living rider does', () => {
  const race = setup();
  const [a, b, c] = race.bikes;
  a.s = 1500; b.s = 1400; c.s = 1300;
  a.alive = false;
  race.t = RACE.DURATION;
  step(race, {});
  assert.deepEqual(race.result.bonuses.map((x) => x.id), ['b']);
  assert.equal(race.result.payouts.a, 0);
});

test('the last rider standing is the leader, and with everyone wrecked nobody is', () => {
  const race = setup();
  race.bikes[0].alive = race.bikes[1].alive = false;
  step(race, {});
  assert.deepEqual(race.result.bonuses.map((x) => x.id), ['c']);

  const none = setup();
  none.bikes.forEach((b) => { b.alive = false; });
  step(none, {});
  assert.deepEqual(none.result.bonuses, []);
});

test('the leader bonus is paid in whole credits', () => {
  assert.equal(settle(['a', 'b'], ['a', 'b'], 10, 0.05, null, 25, 'a').bonuses[0].amount, 12);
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

// ---------- After the flag: the lap of honour ----------
function finished() {
  const race = createRace({ seed: 11, racers: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] });
  race.phase = 'racing';
  race.bikes.forEach((b, i) => { b.th = (i - 1) * 0.5; b.om = 0; b.s = 2000 + i * 40; });
  race.t = RACE.DURATION - 0.1;
  let guard = 0;
  while (race.phase !== 'finished' && guard++ < 120) step(race, {});
  return race;
}

test('after the flag the living bikes ride on and the result does not change', () => {
  const race = finished();
  const result = JSON.stringify(race.result);
  const from = race.bikes.map((b) => b.s);
  for (let i = 0; i < 300; i++) step(race, {});
  race.bikes.forEach((b, i) => assert.ok(b.s > from[i] + 200, `${b.id} rode on ${Math.round(b.s - from[i])} m in 5 s`));
  assert.equal(race.phase, 'finished');
  assert.equal(JSON.stringify(race.result), result);
  assert.equal(race.finisher, null, 'crossing the line after the flag wins nothing');
});

test('after the flag the roadblocks and pickups are off the track and nothing wrecks a bike', () => {
  const race = finished();
  assert.ok(race.obstacles.length > 0 && race.pickups.length > 0, 'still there on the tick the race ends');
  step(race, {});
  assert.equal(race.obstacles.length, 0);
  assert.equal(race.pickups.length, 0);
  // Steer one bike hard across the others' laser walls for 10 seconds.
  const [a] = race.bikes;
  for (let i = 0; i < 600; i++) step(race, { a: i % 240 < 120 ? 1 : -1 });
  assert.ok(race.bikes.every((b) => b.alive), 'everyone who finished is still riding');
  assert.ok(race.events.every((e) => e.type !== 'wreck'));
  assert.ok(Math.abs(a.th) <= race.track.thMax);
});

test('on the lap of honour a bike rolls to a stop before the road runs out', () => {
  const race = finished();
  const [a] = race.bikes;
  a.s = race.track.length - 900;
  for (let i = 0; i < 60 * 60; i++) step(race, {});
  assert.ok(a.v < 0.5, `still doing ${a.v} m/s`);
  assert.ok(a.s < race.track.length - FINISH.STOP_BEFORE + 1 && a.s > race.track.length - FINISH.STOP_BEFORE - 30, `stopped at ${Math.round(a.s)} of ${race.track.length}`);
});
