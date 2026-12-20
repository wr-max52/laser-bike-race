import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { BIKE, HOP, TRAIL, OBSTACLES, RACE } from '../src/config.js';

// Two riders on a clear, straight piece of track with the race already running.
function setup() {
  const race = createRace({ seed: 7, racers: [{ id: 'a' }, { id: 'b' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [a, b] = race.bikes;
  a.s = 100; a.th = 0; a.om = 0;
  b.s = 400; b.th = 0.9; b.om = 0;
  return { race, a, b };
}
// A laser wall belonging to `owner`, lying along the track at sideways position x.
const wallAt = (race, owner, x, s0, s1) => {
  owner.trail = [{ s: s0, x, t: race.t, gap: false }, { s: s1, x, t: race.t, gap: false }];
};
const run = (race, ticks, input) => { for (let i = 0; i < ticks; i++) step(race, { a: typeof input === 'function' ? input(i) : input }); };

test('the top of a hop is above a laser wall and below a roadblock', () => {
  const peak = HOP.SPEED ** 2 / (2 * BIKE.GRAVITY);
  assert.ok(peak > TRAIL.HEIGHT + 0.3, `peak ${peak}`);
  assert.ok(peak < OBSTACLES.HEIGHT - 0.1, `peak ${peak}`);
  // The same from the simulation, not the formula.
  const { race, a } = setup();
  let top = 0;
  step(race, { a: { steer: 0, jump: true } });
  for (let i = 0; i < 120 && a.air; i++) { top = Math.max(top, a.hop); step(race, { a: 0 }); }
  assert.ok(Math.abs(top - peak) < 0.15, `simulated top ${top} vs ${peak}`);
  assert.equal(a.air, false);
});

test('a hop carries a bike over a laser wall that wrecks a bike on the deck', () => {
  for (const hop of [false, true]) {
    const { race, a, b } = setup();
    // The wall runs along the track 3 m to the side; the bike drifts across it.
    wallAt(race, b, 3, 0, 1000);
    a.om = 7.5 / race.R; // 7.5 m/s sideways
    b.s = 2000;
    // Steering does nothing in the air, so both bikes hold right; only one hops.
    run(race, 50, (i) => ({ steer: 1, jump: hop && i === 0 }));
    if (hop) assert.ok(a.th * race.R > 3.5, 'the hopping bike really crossed the wall line');
    assert.equal(a.alive, hop, hop ? 'hopping bike should clear the wall' : 'deck bike should hit the wall');
  }
});

test('a hop at full height still wrecks on a roadblock', () => {
  const { race, a } = setup();
  const peakT = HOP.SPEED / BIKE.GRAVITY;
  const reach = a.s + a.v * peakT; // where the bike is at the top of its hop
  race.obstacles.push({ s: reach, len: 3, th0: -0.3, th1: 0.3, height: OBSTACLES.HEIGHT });
  step(race, { a: { steer: 0, jump: true } });
  run(race, 60, 0);
  assert.equal(a.alive, false);
  assert.ok(a.cause.barrier);
});

test('the cooldown blocks a second hop until it has run out', () => {
  const { race, a } = setup();
  step(race, { a: { steer: 0, jump: true } });
  while (a.air) step(race, { a: 0 });
  step(race, { a: { steer: 0, jump: true } });
  assert.equal(a.air, false, 'hop pressed during the cooldown does nothing');
  run(race, Math.ceil(HOP.COOLDOWN / RACE.TICK), 0);
  step(race, { a: { steer: 0, jump: true } });
  assert.equal(a.air, true);
});

test('coyote time: a hop 0.1 s after leaving the lip fires, 0.3 s after does not', () => {
  for (const [delay, fires] of [[0.1, true], [0.3, false]]) {
    const { race, a } = setup();
    a.th = race.track.thMax - 0.02; a.om = 0.8; // about to ride off the lip
    let guard = 0;
    while (!a.air && guard++ < 60) step(race, { a: 1 });
    assert.ok(a.air && a.lip, 'bike left the lip');
    run(race, Math.round(delay / RACE.TICK) - 1, 0);
    const before = a.hv;
    step(race, { a: { steer: 0, jump: true } });
    const gained = a.hv - before > HOP.SPEED * 0.8;
    assert.equal(gained, fires, `delay ${delay}`);
    assert.equal(a.hopCd > 0, fires, 'a late hop starts the cooldown');
  }
});
