// Bots go looking for a slipstream: they drift over to a wall they can see and ride
// beside it. They do not go looking to stack it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { createBrain, botInput } from '../src/sim/bot.js';
import { mulberry32 } from '../src/sim/rng.js';
import { SLIP, TRAIL } from '../src/config.js';

// A skilled bot in the middle of the pipe, with one long straight wall `away` meters to
// its left. Returns how far from the wall it is riding after `seconds`.
function beside(away, seconds, each = () => {}) {
  const race = createRace({ seed: 5, racers: [{ id: 'w' }, { id: 'bot', isBot: true }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  const [w, bot] = race.bikes;
  const brain = createBrain(0.95, mulberry32(9));
  const wallX = -away;
  bot.s = 300; bot.th = 0; bot.om = 0;
  let inSlip = 0;
  for (let i = 0; i < seconds * 60; i++) {
    race.obstacles.length = 0; race.pickups.length = 0; bot.trail.length = 0;
    w.s = 5000; w.th = 0.5; w.trail = [{ s: 0, x: wallX, t: race.t, gap: false }, { s: 4000, x: wallX, t: race.t, gap: false }];
    each(bot);
    step(race, { bot: botInput(race, bot, brain) });
    if (bot.slip > 0) inSlip++;
  }
  return { bot, dist: Math.abs(bot.th * race.R - wallX), inSlip: inSlip / 60 };
}

test('a bot drifts over to a wall that is out of slipstream reach and rides beside it', () => {
  const away = SLIP.RANGE + 4;
  assert.ok(away < SLIP.BOT_SEEK, 'the wall is close enough to notice');
  // Checked before its boost pays out, since after that it stops seeking.
  const { bot, dist, inSlip } = beside(away, 2.5);
  assert.ok(bot.alive, 'it did not hit the wall');
  assert.ok(dist < SLIP.RANGE && dist >= TRAIL.HALF_WIDTH, `riding ${dist.toFixed(1)} m from the wall`);
  assert.ok(inSlip > 1, `in the slipstream for ${inSlip.toFixed(1)} s of 2.5`);
});

test('a bot that has had its slipstream kick does not go looking for more', () => {
  const away = SLIP.RANGE + 4;
  const { dist, inSlip } = beside(away, 5, (bot) => { bot.slipChain = 2; });
  assert.ok(dist > SLIP.RANGE, `still ${dist.toFixed(1)} m from the wall`);
  assert.equal(inSlip, 0);
});
