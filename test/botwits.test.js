// The 1,000 bet sharpens the bots a little, and more while the player is ahead of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/sim/race.js';
import { createBrain, botInput, witsOf } from '../src/sim/bot.js';
import { mulberry32 } from '../src/sim/rng.js';

function setup(bet, youAt) {
  const race = createRace({ seed: 5, racers: [{ id: 'you' }, { id: 'bot', isBot: true }], bet });
  race.phase = 'racing'; race.t = 5;
  race.obstacles.length = 0; race.pickups.length = 0;
  const [you, bot] = race.bikes;
  bot.s = 300; bot.th = 0; you.s = youAt; you.th = 1.2;
  return { race, you, bot, brain: createBrain(0.5, mulberry32(1)) };
}

test('at the 1,000 bet a bot is sharper than its skill, and sharper still behind the player', () => {
  const front = setup(1000, 200), back = setup(1000, 600);
  const ahead = witsOf(front.race, front.bot, front.brain).skill, behind = witsOf(back.race, back.bot, back.brain).skill;
  assert.ok(0.5 < ahead && ahead < behind && behind < 1, `${ahead} ahead, ${behind} behind`);
  back.you.alive = false;
  assert.equal(witsOf(back.race, back.bot, back.brain).skill, ahead, 'a wrecked player is not chased');
});

test('the lower bets leave the bots as they were', () => {
  for (const bet of [10, 100]) {
    const { race, bot, brain } = setup(bet, 600);
    assert.deepEqual(witsOf(race, bot, brain), { lift: 0, skill: 0.5 });
  }
});

test('a bot behind the player lines up for a boost beyond its look-ahead', () => {
  // The boost is 110 m up the track and to one side: count the first choices toward it.
  const toward = (youAt) => {
    let n = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { race, bot } = setup(1000, youAt);
      race.pickups.push({ id: 1, s: bot.s + 110, th: 0.7, pair: null, type: 'boost' });
      n += botInput(race, bot, createBrain(0.5, mulberry32(seed)));
    }
    return n;
  };
  const behind = toward(600), ahead = toward(200);
  assert.ok(behind > ahead + 20, `${behind} behind, ${ahead} ahead`);
});
