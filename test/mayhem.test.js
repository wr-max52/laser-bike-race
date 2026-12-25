// Mayhem mode, the 10,000 bet: a sixth rider, boosts for everyone at once, and shots that hit two.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { BETS, betFor, RACE, TRAIL } from '../src/config.js';

const mayhem = betFor(10000);
const riders = (bet) => Array.from({ length: bet.racers }, (_, i) => ({ id: `r${i}`, name: `R${i}` }));
const start = (bet) => createRace({ seed: 11, racers: riders(bet), bet: bet.ante });
// Ride with nothing in the way and nothing to pick up, noting every surge.
function ride(race, until, surges = []) {
  while (race.t < until && race.phase !== 'finished') {
    race.obstacles.length = 0; race.pickups.length = 0;
    for (const b of race.bikes) { b.invuln = 1; b.trail.length = 0; }
    step(race, {});
    for (const e of race.events) if (e.type === 'surge') surges.push({ id: e.id, t: race.t });
  }
  return surges;
}

test('mayhem has one rider more than the other bets', () => {
  assert.equal(mayhem.racers, RACE.RACERS + 1);
  for (const b of BETS) if (b !== mayhem) assert.equal(b.racers, RACE.RACERS);
  assert.equal(start(mayhem).bikes.length, 6);
});

test('everyone is boosted at GO, and again at each surge', () => {
  const race = start(mayhem);
  ride(race, 0.1);
  assert.ok(race.bikes.every((b) => b.boost > 0), 'all boosted off the line');
  const again = ride(start(mayhem), 41);
  for (const at of mayhem.surges) {
    assert.equal(again.filter((e) => Math.abs(e.t - at) < 0.05).length, 6, `surge at ${at} s`);
  }
  assert.equal(again.length, mayhem.surges.length * 6);
});

test('a wrecked rider gets no surge', () => {
  const race = start(mayhem);
  ride(race, 1);
  race.bikes[2].alive = false;
  assert.deepEqual(ride(race, 21).map((e) => e.id), ['r0', 'r1', 'r3', 'r4', 'r5']);
});

test('the other bets have no surges', () => {
  for (const b of BETS) if (b !== mayhem) assert.equal(ride(start(b), 25).length, 0, `${b.ante}`);
});

test('the first pickup is a boost, reached before the laser walls switch on', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const race = createRace({ seed, racers: riders(mayhem), bet: 10000 });
    const first = race.pickups.filter((p) => !p.h).sort((a, b) => a.s - b.s)[0];
    assert.equal(first.type, 'boost');
    assert.ok(first.s - RACE.START_S < race.bikes[0].v * TRAIL.ARM_AFTER, `seed ${seed}: ${first.s}`);
  }
});

test('one shot pickup fires at the two nearest riders ahead, and at one at the 1,000 bet', () => {
  for (const [bet, want] of [[mayhem, ['r2', 'r3']], [betFor(1000), ['r2']]]) {
    const race = start(bet);
    race.phase = 'racing'; race.t = 5;
    race.obstacles.length = 0; race.pickups.length = 0;
    const s = { r0: 500, r1: 400, r2: 540, r3: 580, r4: 620 };
    for (const b of race.bikes) { b.s = s[b.id] ?? 660; b.th = 0; }
    race.pickups.push({ id: 900, s: 501, th: 0, pair: null, type: 'shot' });
    step(race, {});
    assert.deepEqual(race.shots.map((x) => x.to), want);
    const e = race.events.find((x) => x.type === 'shot');
    assert.equal(e.to, 'r2');
    assert.deepEqual(e.all, want);
    assert.ok(race.shots.every((x) => x.from === 'r0'));
  }
});
