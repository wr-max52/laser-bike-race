// The three bets: each sets the ante, the finish bonus and the pickup mix of the race.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { BETS, betFor, PICKUPS, FINISH, ECONOMY } from '../src/config.js';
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

test('there are three bets: 10, 100 and 1,000', () => {
  assert.deepEqual(BETS.map((b) => b.ante), [10, 100, 1000]);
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
