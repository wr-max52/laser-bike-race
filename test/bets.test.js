// The four bets: each sets the ante, the finish bonus and the pickup mix of the race.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { BETS, betFor, PICKUPS, FINISH, ECONOMY, TRAIL, OBSTACLES, BIKE, RACE, SPLIT } from '../src/config.js';
import { mainButton } from '../src/sim/economy.js';

const racers = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id }));

// Every deck pickup that ever appears in a full race where nobody crashes, by kind.
// A boost pair counts once. Floating pickups are counted apart.
function census(ante, seed) {
  const race = createRace({ seed, racers, bet: ante });
  const seen = new Set();
  const deck = { boost: 0, shield: 0, shot: 0 }, float = { boost: 0, shield: 0, shot: 0 };
  const note = () => {
    for (const p of race.pickups) {
      const key = p.pair ?? `p${p.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      (p.h ? float : deck)[p.type]++;
    }
  };
  note();
  for (let i = 0; i < 60 * 70 && race.phase !== 'finished'; i++) {
    race.obstacles.length = 0;
    for (const b of race.bikes) { b.invuln = 1; b.trail.length = 0; }
    step(race, {});
    note();
  }
  return { race, deck, float };
}

test('there are four bets: 10, 100, 1,000 and 10,000', () => {
  assert.deepEqual(BETS.map((b) => b.ante), [10, 100, 1000, 10000]);
});

test('the 1,000 bet is the game as it was', () => {
  const b = betFor(1000);
  assert.equal(b.opening, PICKUPS.OPENING);
  assert.equal(b.shield, PICKUPS.SHIELD_CHANCE);
  assert.equal(b.shot, PICKUPS.SHOT_CHANCE);
  assert.equal(b.bonus, FINISH.BONUS);
  for (let n = 2; n <= 8; n++) assert.equal(b.slots(n), PICKUPS.countFor(n));
  // A race made without a bet is a 1,000 bet, and so is an ante that is not a bet.
  assert.equal(createRace({ seed: 1, racers }).bet, b);
  assert.equal(betFor(555), betFor(ECONOMY.ANTE));
});

test('the finish bonus is 2.5 times the ante at every bet', () => {
  for (const b of BETS) assert.equal(b.bonus, b.ante * 2.5);
});

test('a race settles at its own bet', () => {
  for (const b of BETS) {
    const race = createRace({ seed: 3, racers, bet: b.ante });
    race.phase = 'racing';
    race.finisher = 'a';
    step(race, {});
    const r = race.result;
    assert.equal(r.ante, b.ante);
    assert.equal(r.antes, b.ante * racers.length);
    assert.equal(r.bonuses[0].amount, b.bonus);
    // Every racer finished, so each gets the pot back split five ways.
    assert.equal(r.share, Math.floor((b.ante * 5 - Math.round(b.ante * 5 * ECONOMY.HOUSE_CUT)) / 5));
  }
});

test('the main button refills only when the picked bet is out of reach', () => {
  assert.equal(mainButton(50, 10).action, 'race');
  assert.equal(mainButton(50, 100).action, 'refill');
  assert.equal(mainButton(9, 10).action, 'refill');
});

test('the 10 bet has shields and some boosts, and never a shot', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const { deck, float } = census(10, seed);
    assert.equal(deck.shot + float.shot, 0, `seed ${seed}`);
    assert.ok(deck.shield > 0 && deck.boost > 0, `seed ${seed}`);
  }
});

test('the 100 bet has more shields and boosts than the 10 bet, and some shots', () => {
  const sum = (ante) => {
    const t = { boost: 0, shield: 0, shot: 0 };
    for (let seed = 1; seed <= 30; seed++) {
      const { deck, float } = census(ante, seed);
      for (const k in t) t[k] += deck[k] + float[k];
    }
    return t;
  };
  const ten = sum(10), hundred = sum(100);
  assert.ok(hundred.shield > ten.shield, `shields ${hundred.shield} vs ${ten.shield}`);
  assert.ok(hundred.boost > ten.boost, `boosts ${hundred.boost} vs ${ten.boost}`);
  assert.ok(hundred.shot > 0, 'some shots');
  assert.equal(ten.shot, 0);
});

test('every bet opens with its own list, in order', () => {
  for (const b of BETS) {
    for (let seed = 1; seed <= 10; seed++) {
      const race = createRace({ seed, racers, bet: b.ante });
      const seen = new Set(), kinds = [];
      for (const p of [...race.pickups].sort((x, y) => x.s - y.s)) {
        if (p.h || (p.pair !== null && seen.has(p.pair))) continue;
        if (p.pair !== null) seen.add(p.pair);
        kinds.push(p.type);
      }
      assert.equal(kinds.length, b.slots(racers.length), `${b.ante} seed ${seed}`);
      assert.deepEqual(kinds, b.opening.slice(0, kinds.length), `${b.ante} seed ${seed}`);
    }
  }
});

// Lower bets are slower and less hostile by nature. Only the 1,000 bet sharpens the bots (test/botwits.test.js).
const at1000 = betFor(1000);

test('the 1,000 bet keeps the speed, walls and roadblocks it had', () => {
  assert.equal(at1000.pace, 1);
  assert.equal(at1000.finish, FINISH.DISTANCE);
  assert.equal(at1000.wallLife, TRAIL.LIFE);
  assert.equal(at1000.blockGap, 1);
  assert.equal(at1000.doubles, OBSTACLES.DOUBLE_SHARE);
  assert.equal(at1000.moving, OBSTACLES.MOVE_SHARE);
});

test('each lower bet is slower, with shorter laser walls and fewer, calmer roadblocks', () => {
  for (let i = 1; i < BETS.length; i++) {
    const lo = BETS[i - 1], hi = BETS[i];
    assert.ok(lo.pace < hi.pace && lo.wallLife < hi.wallLife && lo.finish < hi.finish, `${lo.ante} vs ${hi.ante}`);
    assert.ok(lo.blockGap > hi.blockGap && lo.doubles < hi.doubles && lo.moving < hi.moving, `${lo.ante} vs ${hi.ante}`);
  }
  assert.equal(betFor(10).moving, 0, 'no moving roadblocks at the 10 bet');
});

test('a race rides at its bet\'s pace and drops its walls at its bet\'s wall life', () => {
  for (const b of BETS) {
    // One rider alone, so no slipstream from a rival's wall adds speed.
    const race = createRace({ seed: 5, racers: racers.slice(0, 1), bet: b.ante });
    race.obstacles.length = 0; race.pickups.length = 0;
    const bike = race.bikes[0];
    assert.equal(bike.v, BIKE.SPEED_START * b.pace);
    for (let i = 0; i < 60 * (RACE.COUNTDOWN + 12); i++) { race.pickups.length = 0; bike.invuln = 1; step(race, {}); }
    // No wall point is older than the bet's wall life, and the oldest is close to it.
    const age = race.t - bike.trail[0].t;
    assert.ok(age <= b.wallLife && age > b.wallLife - 0.2, `${b.ante}: oldest wall ${age.toFixed(2)} s`);
    assert.ok(Math.abs(bike.v - (BIKE.SPEED_START + (BIKE.SPEED_END - BIKE.SPEED_START) * race.t / RACE.DURATION) * b.pace) < 1, `${b.ante}: speed ${bike.v}`);
  }
});

test('lower bets lay fewer roadblocks, and the 10 bet none that move', () => {
  const count = (ante) => {
    let all = 0, moving = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const race = createRace({ seed, racers, bet: ante });
      const ahead = race.obstacles.filter((o) => o.s < race.finishS);
      all += ahead.length; moving += ahead.filter((o) => o.move).length;
    }
    return { all, moving };
  };
  const ten = count(10), hundred = count(100), thousand = count(1000);
  assert.ok(ten.all < hundred.all && hundred.all < thousand.all, `${ten.all} < ${hundred.all} < ${thousand.all}`);
  assert.equal(ten.moving, 0);
  assert.ok(hundred.moving > 0 && hundred.moving < thousand.moving, `${hundred.moving} < ${thousand.moving}`);
});

test('at every bet the finish line is out of reach at base speed alone, and splits rejoin before it', () => {
  for (const b of BETS) {
    const base = ((BIKE.SPEED_START + BIKE.SPEED_END) / 2) * b.pace * RACE.DURATION;
    assert.ok(b.finish > base + 300, `${b.ante}: base speed covers ${base} m of ${b.finish}`);
    for (let seed = 1; seed <= 10; seed++) {
      const race = createRace({ seed, racers, bet: b.ante });
      for (const sp of race.track.splits) assert.ok(sp.start + sp.len <= race.finishS - SPLIT.BEFORE_FINISH, `${b.ante} seed ${seed}`);
    }
  }
});

test('no roadblock stands in the last stretch before the finish line, at any bet', () => {
  for (const b of BETS) {
    for (let seed = 1; seed <= 20; seed++) {
      const race = createRace({ seed, racers, bet: b.ante });
      const from = race.finishS - OBSTACLES.FINISH_CLEAR;
      assert.ok(race.obstacles.every((o) => o.s + o.len <= from), `${b.ante} seed ${seed}`);
      assert.ok(race.obstacles.some((o) => o.s > from - 400), `${b.ante} seed ${seed}: roadblocks right up to it`);
    }
  }
});

test('the track still turns in the last stretch', () => {
  for (const b of BETS) {
    let total = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { track, finishS } = createRace({ seed, racers, bet: b.ante });
      for (let i = Math.floor((finishS - OBSTACLES.FINISH_CLEAR) / 2) * 3; i < (finishS / 2) * 3 - 3; i += 3) {
        total += Math.acos(Math.min(1, [0, 1, 2].reduce((d, k) => d + track.fwd[i + k] * track.fwd[i + 3 + k], 0)));
      }
    }
    const mean = (total / 20) * (180 / Math.PI);
    assert.ok(mean > 80, `${b.ante}: ${mean.toFixed(0)} degrees of bend on average`);
  }
});
