// The race report: the final order and every rider's numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step, standings } from '../src/sim/race.js';
import { RACE } from '../src/config.js';

const riders = (n = 5) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: `R${i}`, color: '#fff', isBot: true }));
const go = (race) => { while (race.phase === 'countdown') step(race, {}); };
// Take every roadblock and pickup away, so only what the test does happens.
const bare = (seed = 7, n = 5) => {
  const race = createRace({ seed, racers: riders(n), bet: 1000 });
  go(race);
  race.obstacles.length = 0;
  race.pickups.length = 0;
  return race;
};
const kill = (race, b, cause) => { b.alive = false; b.wreckT = race.t; b.cause = cause; };

test('the order is the winner, then survivors by distance, then the wrecked by how long they lasted', () => {
  const race = bare();
  const [a, b, c, d, e] = race.bikes;
  race.t = 40;
  kill(race, d, { barrier: true }); d.wreckT = 12;
  kill(race, e, { laser: a.id }); e.wreckT = 31;
  a.s = 900; b.s = 1400; c.s = 1100;
  assert.deepEqual(standings(race).map((r) => r.id), [b.id, c.id, a.id, e.id, d.id]);
  assert.deepEqual(standings(race).map((r) => r.place), [1, 2, 3, 4, 5]);
  // Whoever crossed the line is first, even if a rival is level or ahead on the tick it ended.
  race.finisher = a.id;
  assert.deepEqual(standings(race).map((r) => r.id), [a.id, b.id, c.id, e.id, d.id]);
});

test('with nobody left the one who lasted longest is on top, and distance settles a tie', () => {
  const race = bare();
  const [a, b, c, d, e] = race.bikes;
  [3, 20, 9, 20, 15].forEach((t, i) => { kill(race, race.bikes[i], { barrier: true }); race.bikes[i].wreckT = t; });
  b.s = 500; d.s = 700;
  assert.deepEqual(standings(race).map((r) => r.id), [d.id, b.id, e.id, c.id, a.id]);
});

test('a row says how long, how far and why', () => {
  const race = bare();
  const [a, b] = race.bikes;
  race.t = 25;
  kill(race, b, { laser: a.id }); b.wreckT = 10.5; b.s = RACE.START_S + 640;
  a.s = RACE.START_S + 1800;
  const rows = standings(race);
  const ra = rows.find((r) => r.id === a.id), rb = rows.find((r) => r.id === b.id);
  assert.equal(ra.time, 25);
  assert.equal(ra.dist, 1800);
  assert.equal(ra.cause, null);
  assert.equal(rb.time, 10.5);
  assert.equal(rb.dist, 640);
  assert.deepEqual(rb.cause, { laser: a.id });
});

test('top speed is the fastest a bike went, and stops counting at the flag', () => {
  const race = bare();
  const [a] = race.bikes;
  for (let i = 0; i < 120; i++) step(race, {});
  assert.ok(Math.abs(a.stats.top - a.v) < 1e-9, 'a bike that only speeds up is at its top speed now');
  a.boostTier = 3; a.boost = 1;
  for (let i = 0; i < 90; i++) step(race, {});
  const peak = a.stats.top;
  for (let i = 0; i < 240; i++) step(race, {});
  assert.ok(a.v < peak - 5, 'the boost has worn off');
  assert.equal(a.stats.top, peak);
});

test('a wreck on a laser wall is a kill for the rider who laid it, and a shield save is nobody\'s', () => {
  const race = bare(11, 2);
  const [a, b] = race.bikes;
  while (race.t < 4) step(race, {});
  // Put b just behind a on a's line and steer it across the wall.
  const cross = () => {
    b.s = a.s - 12; b.prevS = b.s; b.th = a.th + 0.08; b.prevTh = b.th; b.om = 0; b.invuln = 0;
    for (let i = 0; i < 240 && b.alive && b.stats.saves === saves; i++) step(race, { [b.id]: -1 });
  };
  let saves = 0;
  b.shield = 1;
  cross();
  assert.equal(b.stats.saves, 1);
  assert.ok(b.alive);
  assert.equal(a.stats.kills, 0);
  saves = 1;
  cross();
  assert.ok(!b.alive, 'the second time there is no shield');
  assert.deepEqual(b.cause, { laser: a.id });
  assert.equal(a.stats.kills, 1);
  assert.equal(b.stats.kills, 0);
});

test('pickups taken and shots landed are counted', () => {
  const race = createRace({ seed: 3, racers: riders(2), bet: 1000 });
  go(race);
  race.obstacles.length = 0;
  const [a, b] = race.bikes;
  const take = (bike, type) => {
    race.pickups.length = 0;
    race.pickups.push({ id: 999, type, s: bike.s + 2, th: bike.th, pair: null, h: 0 });
    step(race, {});
  };
  b.s = a.s + 60; b.prevS = b.s;
  take(a, 'boost'); take(a, 'shield'); take(a, 'shield'); take(a, 'shot');
  assert.deepEqual([a.stats.boosts, a.stats.shields, a.stats.shots], [1, 2, 1]);
  race.pickups.length = 0;
  for (let i = 0; i < 600 && race.shots.length; i++) { step(race, {}); race.pickups.length = 0; }
  assert.equal(a.stats.hits, 1);
  assert.equal(b.stats.hits, 0);
});

test('the standings are set when the race ends and do not move on the lap of honour', () => {
  const race = bare();
  race.bikes[0].s = race.finishS - 1;
  while (race.phase !== 'finished') step(race, {});
  assert.equal(race.standings[0].id, race.bikes[0].id);
  const then = JSON.stringify(race.standings);
  for (let i = 0; i < 300; i++) step(race, {});
  assert.equal(JSON.stringify(race.standings), then);
});
