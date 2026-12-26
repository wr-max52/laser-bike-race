import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step, slamSpeed } from '../src/sim/race.js';
import { BUMP, TRAIL, RACE } from '../src/config.js';

const WALL_X = 3;

// One rider beside a long straight laser wall that a far-off rival owns. The rider
// starts a meter short of the wall, moving sideways toward it at `vx` meters a second.
function setup(vx, rider = {}) {
  const race = createRace({ seed: 5, racers: [{ id: 'a', ...rider }, { id: 'w' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [a, w] = race.bikes;
  a.s = 300; a.th = (WALL_X - 1.5) / race.R; a.om = vx / race.R;
  w.s = 5000; w.th = -1;
  return { race, a, w };
}
// Keep the wall where it is and the rider's own wall out of the way, then step.
// `hold` keeps the rider's sideways speed up, as steering into the wall would.
function tick(race, a, w, hold = null) {
  w.s = 5000; w.th = -1;
  w.trail = [{ s: 0, x: WALL_X, t: race.t, gap: false }, { s: 4000, x: WALL_X, t: race.t, gap: false }];
  if (hold !== null) a.om = hold / race.R;
  step(race, {});
  return race.events.filter((e) => e.type === 'rub' && e.id === a.id);
}
// Run until the rider's first bump, wreck or broken shield. Returns the bump event, if there was one.
function untilHit(race, a, w, hold) {
  for (let i = 0; i < 240; i++) {
    a.vWas = a.v;
    const rubs = tick(race, a, w, hold);
    if (rubs.length || !a.alive || race.events.some((e) => e.type === 'shield' && e.id === a.id)) return rubs[0] || null;
  }
  return null;
}

test('a light bump on a wall bounces the bike off, slower and unstable', () => {
  const { race, a, w } = setup(3);
  const rub = untilHit(race, a, w, 3);
  assert.ok(rub, 'the bike reached the wall and bumped it');
  assert.equal(a.alive, true);
  assert.ok(Math.abs(rub.speed - 3) < 0.5, `hit speed ${rub.speed}`);
  assert.ok(a.unstable > BUMP.UNSTABLE - 0.1);
  assert.ok(a.om < 0, 'moving away from the wall');
  assert.ok(WALL_X - a.th * race.R > TRAIL.HALF_WIDTH, 'clear of the wall');
  assert.ok(Math.abs(a.v / a.vWas - (1 - BUMP.SPEED_LOSS)) < 0.02, `speed ${a.vWas} to ${a.v}`);
  // Left alone, it rides on and steadies.
  for (let i = 0; i < (BUMP.UNSTABLE + 0.5) / RACE.TICK; i++) tick(race, a, w);
  assert.equal(a.alive, true);
  assert.equal(a.unstable, 0);
});

test('steering still works while unstable', () => {
  const { race, a, w } = setup(3);
  untilHit(race, a, w, 3);
  const th = a.th;
  for (let i = 0; i < 30; i++) { w.s = 5000; w.trail.length = 0; step(race, { a: -1 }); }
  assert.ok(a.unstable > 0 && a.th < th - 0.1, 'the bike answered the steering');
});

test('a second bump while unstable wrecks', () => {
  const { race, a, w } = setup(3);
  untilHit(race, a, w, 3);
  // Ride clear for a moment, then drift back in before the bike has steadied.
  for (let i = 0; i < 0.6 / RACE.TICK; i++) tick(race, a, w);
  assert.ok(a.alive && a.unstable > 0);
  untilHit(race, a, w, 3);
  assert.equal(a.alive, false);
  assert.deepEqual(a.cause, { laser: 'w' });
});

test('a second bump once steady again is only a bump', () => {
  const { race, a, w } = setup(3);
  untilHit(race, a, w, 3);
  for (let i = 0; i < (BUMP.UNSTABLE + 0.2) / RACE.TICK; i++) tick(race, a, w);
  assert.ok(untilHit(race, a, w, 3), 'bumped again');
  assert.equal(a.alive, true);
});

test('a slam wrecks on the first touch', () => {
  const { race, a, w } = setup(BUMP.SLAM + 3);
  assert.equal(untilHit(race, a, w, BUMP.SLAM + 3), null);
  assert.equal(a.alive, false);
});

test('a shield is spent on a slam and kept through a light bump', () => {
  const light = setup(3); light.a.shield = 1;
  untilHit(light.race, light.a, light.w, 3);
  assert.ok(light.a.alive && light.a.shield && light.a.unstable > 0);
  const hard = setup(BUMP.SLAM + 3); hard.a.shield = 1;
  untilHit(hard.race, hard.a, hard.w, BUMP.SLAM + 3);
  assert.ok(hard.a.alive && !hard.a.shield);
});

test('a shield spent on a wall does not let the bike through it', () => {
  const { race, a, w } = setup(BUMP.SLAM + 3); a.shield = 1;
  untilHit(race, a, w, BUMP.SLAM + 3);
  assert.ok(a.alive && !a.shield && a.invuln > 0, 'the shield took the slam');
  assert.ok(a.th * race.R < WALL_X - TRAIL.HALF_WIDTH && a.om < 0, 'stood off on its own side, moving away');
  // Steering hard back into the wall for the whole grace still does not get through, and costs nothing.
  const v = a.v;
  while (a.invuln > 2 * RACE.TICK) {
    tick(race, a, w, BUMP.SLAM + 3);
    assert.ok(a.th * race.R < WALL_X, `through the wall at ${a.th * race.R}`);
  }
  assert.ok(a.alive && a.unstable === 0 && a.v >= v - 1, 'no wreck, no wobble, no speed lost');
});

test('the grace after a shield still carries the bike through a roadblock', () => {
  const { race, a, w } = setup(0); a.shield = 1;
  race.obstacles.push({ s: a.s + 6, len: 30, th0: a.th - 0.3, th1: a.th + 0.3, height: 3 });
  for (let i = 0; i < 40; i++) tick(race, a, w, 0);
  assert.ok(a.alive && !a.shield && a.s > 300 + 36, 'rode out the far side');
});

test('a bot wrecks at a sideways speed the player rides out', () => {
  const vx = BUMP.SLAM * (BUMP.BOT_SLAM + 1) / 2;
  const you = setup(vx), bot = setup(vx, { isBot: true });
  untilHit(you.race, you.a, you.w, vx);
  untilHit(bot.race, bot.a, bot.w, vx);
  assert.equal(you.a.alive, true);
  assert.equal(bot.a.alive, false);
  assert.ok(slamSpeed(bot.a) < slamSpeed(you.a));
});

test('a bot stays unstable longer than the player', () => {
  const you = setup(2), bot = setup(2, { isBot: true });
  untilHit(you.race, you.a, you.w, 2);
  untilHit(bot.race, bot.a, bot.w, 2);
  assert.ok(bot.a.alive && Math.abs(bot.a.unstable / you.a.unstable - BUMP.BOT_UNSTABLE) < 0.05);
});

// Two riders side by side, closing on each other at `closing` meters a second.
function pair(closing) {
  const race = createRace({ seed: 5, racers: [{ id: 'a' }, { id: 'c' }, { id: 'far' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [a, c, far] = race.bikes;
  a.s = c.s = 300; far.s = 3000;
  a.th = -1.5 / race.R; c.th = 1.5 / race.R;
  a.om = closing / 2 / race.R; c.om = -closing / 2 / race.R;
  let rubs = [];
  for (let i = 0; i < 120 && !rubs.length && a.alive && c.alive; i++) {
    a.om = closing / 2 / race.R; c.om = -closing / 2 / race.R;
    step(race, {});
    rubs = race.events.filter((e) => e.type === 'rub');
  }
  return { race, a, c, rubs };
}

test('two bikes rubbing paint only nudge apart', () => {
  const race = createRace({ seed: 5, racers: [{ id: 'a' }, { id: 'c' }, { id: 'far' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [a, c, far] = race.bikes;
  a.s = c.s = 300; far.s = 3000;
  a.th = -1.5 / race.R; c.th = 1.5 / race.R;
  const half = (BUMP.BIKE_TOUCH - 1) / 2 / race.R;
  let touched = false;
  for (let i = 0; i < 240; i++) { a.om = half; c.om = -half; step(race, {}); touched ||= race.events.some((e) => e.type === 'bump'); }
  assert.ok(touched, 'they met');
  assert.ok(a.alive && c.alive && a.unstable === 0 && c.unstable === 0);
});

test('a firmer rub leaves both unstable for a shorter spell than a wall does', () => {
  const { a, c, rubs } = pair(BUMP.BIKE_TOUCH + 2);
  assert.equal(rubs.length, 2);
  assert.ok(a.alive && c.alive && a.unstable > 0 && c.unstable > 0);
  assert.ok(a.unstable <= BUMP.BIKE_UNSTABLE && BUMP.BIKE_UNSTABLE < BUMP.UNSTABLE);
  assert.ok(a.om < 0 && c.om > 0, 'moving apart');
});

test('two bikes survive meeting at a speed that would wreck on a wall', () => {
  const { a, c } = pair(BUMP.SLAM + 3);
  assert.ok(BUMP.SLAM + 3 < BUMP.BIKE_SLAM);
  assert.ok(a.alive && c.alive);
});

test('two bikes closing very hard both wreck', () => {
  const { a, c } = pair(BUMP.BIKE_SLAM + 3);
  assert.equal(a.alive, false);
  assert.equal(c.alive, false);
  assert.deepEqual(a.cause, { bike: 'c' });
});

test('rubbing a rival while unstable is only another rub', () => {
  const race = createRace({ seed: 5, racers: [{ id: 'a' }, { id: 'c' }, { id: 'far' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [a, c, far] = race.bikes;
  a.s = c.s = 300; far.s = 3000;
  a.th = -1.5 / race.R; c.th = 1.5 / race.R;
  a.unstable = 5;
  let rubbed = false;
  for (let i = 0; i < 120 && !rubbed; i++) { a.om = 2.5 / race.R; c.om = -2.5 / race.R; step(race, {}); rubbed = race.events.some((e) => e.type === 'rub'); }
  assert.ok(rubbed);
  assert.ok(a.alive && c.alive && c.unstable > 0);
  assert.equal(a.unstable > 4, true, 'still unstable from before, not reset shorter');
});

test('before the laser walls are on, bikes only nudge each other', () => {
  const race = createRace({ seed: 5, racers: [{ id: 'a' }, { id: 'c' }] });
  race.t = 0.5; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [a, c] = race.bikes;
  a.s = c.s = 300; a.th = -1.5 / race.R; c.th = 1.5 / race.R;
  for (let i = 0; i < 60; i++) { a.om = 6 / race.R; c.om = -6 / race.R; step(race, {}); }
  assert.ok(a.alive && c.alive && a.unstable === 0 && c.unstable === 0);
});
