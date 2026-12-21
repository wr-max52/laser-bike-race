// Stacking: boosts chain up to three tiers, shields stack up to three layers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { PICKUPS } from '../src/config.js';

const TIERS = PICKUPS.BOOST_TIERS;

// One rider cruising on a clear track, and a rival far ahead and out of the way.
function setup() {
  const race = createRace({ seed: 21, racers: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] });
  while (race.phase !== 'racing') step(race, {});
  for (let i = 0; i < 120; i++) step(race, {});
  race.obstacles.length = 0;
  race.pickups.length = 0;
  const [a, b] = race.bikes;
  a.th = -0.6; b.th = 0.6; a.om = b.om = 0; a.trail.length = b.trail.length = 0;
  b.s = a.s + 2000;
  return { race, a, b };
}
const hold = (bike) => (bike.th > 0 ? (bike.om > 0 ? 0 : 0.6) : (bike.om < 0 ? 0 : -0.6));
let nextId = 900;
// Put a pickup of `type` right on the rider and step once, so it is taken this tick.
// Only pickups a test placed stay on the track. Returns the pickup event.
function give(race, a, b, type) {
  race.pickups = [{ id: nextId++, s: a.s + 1, th: a.th, pair: null, type }];
  step(race, { a: hold(a), b: hold(b) });
  race.pickups.length = 0;
  return race.events.find((e) => e.type === 'pickup' && e.id === a.id);
}
function ride(race, a, b, seconds) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    step(race, { a: hold(a), b: hold(b) });
    race.pickups.length = 0;
  }
}

test('a boost taken while boosting chains up a tier, to a longer and faster burn', () => {
  const { race, a, b } = setup();
  for (const [i, tier] of TIERS.entries()) {
    const e = give(race, a, b, 'boost');
    assert.equal(e.level, i + 1);
    assert.equal(a.boostTier, i + 1);
    assert.ok(Math.abs(a.boost - tier.time) < 1e-9, `the burn starts over at ${tier.time}s`);
    ride(race, a, b, 0.5);
  }
  assert.ok(TIERS[1].time > TIERS[0].time && TIERS[2].time > TIERS[1].time);
  assert.ok(TIERS[1].speed > TIERS[0].speed && TIERS[2].speed > TIERS[1].speed);
});

test('the chain tops out at three', () => {
  const { race, a, b } = setup();
  for (let i = 0; i < 5; i++) give(race, a, b, 'boost');
  assert.equal(a.boostTier, 3);
  assert.ok(Math.abs(a.boost - TIERS[2].time) < 1e-9);
});

test('when the burn runs out the chain is gone: the next boost is tier 1 again', () => {
  const { race, a, b } = setup();
  give(race, a, b, 'boost');
  give(race, a, b, 'boost');
  assert.equal(a.boostTier, 2);
  ride(race, a, b, TIERS[1].time + 0.1);
  assert.equal(a.boost, 0);
  assert.equal(a.boostTier, 0);
  assert.equal(give(race, a, b, 'boost').level, 1);
});

test('a higher tier is faster: tier 3 outruns tier 1 over the same second', () => {
  const dist = (n) => {
    const { race, a, b } = setup();
    for (let i = 0; i < n; i++) give(race, a, b, 'boost');
    const s0 = a.s;
    ride(race, a, b, 1);
    return a.s - s0;
  };
  const one = dist(1), three = dist(3);
  assert.ok(three > one + 3, `tier 3 went ${three.toFixed(1)} m, tier 1 ${one.toFixed(1)} m`);
});

test('a shot that lands ends the boost and its chain', () => {
  const { race, a, b } = setup();
  a.s = b.s + 15;                       // A leads now, so B's shot goes for A
  give(race, a, b, 'boost');
  give(race, a, b, 'boost');
  race.pickups = [{ id: nextId++, s: b.s + 1, th: b.th, pair: null, type: 'shot' }];
  step(race, { a: hold(a), b: hold(b) });
  for (let i = 0; i < 240 && !(a.slow > 0); i++) ride(race, a, b, 1 / 60);
  assert.ok(a.slow > 0, 'the bolt landed');
  assert.equal(a.boost, 0);
  assert.equal(a.boostTier, 0);
});

test('shields stack to three and no further', () => {
  const { race, a, b } = setup();
  for (const want of [1, 2, 3, 3]) {
    assert.equal(give(race, a, b, 'shield').level, want);
    assert.equal(a.shield, want);
  }
  assert.equal(PICKUPS.SHIELD_MAX, 3);
});

test('each crash takes one layer, and the bike wrecks only when none are left', () => {
  const { race, a, b } = setup();
  for (let i = 0; i < 3; i++) give(race, a, b, 'shield');
  for (const left of [2, 1, 0]) {
    race.obstacles.push({ s: a.s + 4, len: 4, th0: a.th - 0.3, th1: a.th + 0.3, height: 3 });
    const seen = [];
    for (let i = 0; i < 30 && !seen.length; i++) {
      step(race, { a: hold(a), b: hold(b) });
      race.pickups.length = 0;
      seen.push(...race.events.filter((e) => e.type === 'shield' && e.id === a.id));
    }
    race.obstacles.length = 0;
    assert.equal(seen.length, 1, 'one layer broke');
    assert.equal(seen[0].left, left);
    assert.equal(a.shield, left);
    assert.ok(a.alive);
    ride(race, a, b, PICKUPS.SHIELD_INVULN + 0.2);
  }
  race.obstacles.push({ s: a.s + 4, len: 4, th0: a.th - 0.3, th1: a.th + 0.3, height: 3 });
  ride(race, a, b, 0.5);
  assert.equal(a.alive, false, 'with no layers left the crash wrecks');
});
