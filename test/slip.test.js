import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step, slipGain } from '../src/sim/race.js';
import { SLIP, TRAIL, BIKE, PICKUPS } from '../src/config.js';

// Four riders beside one long wall owned by a fifth, each held at a fixed distance from it.
function ride(dists, seconds = 2) {
  const ids = ['w', ...dists.map((_, i) => 'r' + i)];
  const race = createRace({ seed: 5, racers: ids.map((id) => ({ id })) });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [w, ...riders] = race.bikes;
  const wallX = -3;
  for (let i = 0; i < seconds * 60; i++) {
    // Keep the owner far ahead and its wall straight; keep each rider on its line.
    w.s = 5000; w.th = 0.5; w.trail = [{ s: 0, x: wallX, t: race.t, gap: false }, { s: 4000, x: wallX, t: race.t, gap: false }];
    riders.forEach((r, k) => { r.th = (wallX + dists[k]) / race.R; r.om = 0; r.s = 300 + k * 40; r.trail.length = 0; });
    step(race, {});
  }
  return { race, riders };
}

test('near a wall gives some speed, close gives more, and out of range gives none', () => {
  const outer = SLIP.RANGE - 0.4, mid = (SLIP.RANGE + TRAIL.HALF_WIDTH) / 2, close = TRAIL.HALF_WIDTH + 0.4;
  const { riders } = ride([SLIP.RANGE + 1.5, outer, mid, close]);
  const [far, a, b, c] = riders;
  assert.ok(riders.every((r) => r.alive), 'nobody touched the wall');
  assert.equal(far.slip, 0);
  assert.ok(a.slip > 0 && a.slip < b.slip && b.slip < c.slip, `gains ${a.slip} ${b.slip} ${c.slip}`);
  assert.ok(far.v < a.v && a.v < b.v && b.v < c.v, `speeds ${far.v} ${a.v} ${b.v} ${c.v}`);
  assert.ok(c.v - far.v > SLIP.SPEED * 0.6, 'close to the wall is worth most of the full gain');
});

test('staying on the wall still wrecks', () => {
  // The first touch is only a bump now; a rider who is still on the wall after it wrecks.
  const { riders } = ride([TRAIL.HALF_WIDTH - 0.1], 0.8);
  assert.equal(riders[0].alive, false);
});

test("a rider's own wall gives nothing", () => {
  const race = createRace({ seed: 5, racers: [{ id: 'a' }, { id: 'b' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [a, b] = race.bikes;
  b.s = 5000;
  for (let i = 0; i < 90; i++) { a.th = 0; a.om = 0; b.trail.length = 0; step(race, {}); }
  assert.ok(a.trail.length > 5, 'the rider has laid a wall');
  assert.equal(a.slip, 0);
});

test('the gain curve is zero at the edge of range and full at the wreck distance', () => {
  assert.equal(slipGain(SLIP.RANGE), 0);
  assert.equal(slipGain(SLIP.RANGE + 5), 0);
  assert.equal(slipGain(TRAIL.HALF_WIDTH), 1);
  assert.ok(slipGain(2) > slipGain(3));
});

// Two riders side by side, 2 m apart, the second `behind` meters back from the first.
function pair(behind, seconds = 1.5) {
  const race = createRace({ seed: 5, racers: [{ id: 'lead' }, { id: 'me' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [lead, me] = race.bikes;
  lead.s = 400; me.s = 400 - behind;
  for (let i = 0; i < seconds * 60; i++) {
    lead.th = 0; lead.om = 0; me.th = 2 / race.R; me.om = 0;
    me.v = lead.v; me.s = lead.s - behind; me.trail.length = 0;
    step(race, {});
  }
  return me;
}

test('neck and neck gives no slipstream; tucked in behind does', () => {
  assert.equal(pair(0).slip, 0, 'level with the rival');
  assert.equal(pair(1).slip, 0, '1 m behind their middle');
  assert.equal(pair(SLIP.MIN_BEHIND - 1.5).slip, 0, 'short of the distance');
  assert.ok(pair(8).slip > 0.2, `8 m behind: ${pair(8).slip}`);
});

test('nobody has slipstream riding straight off the start line', () => {
  const race = createRace({ seed: 3, racers: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id })) });
  race.obstacles.length = 0; race.pickups.length = 0;
  const lanes = race.bikes.map((b) => b.th);
  let most = 0;
  for (let i = 0; i < 60 * 9 && race.phase !== 'finished'; i++) {
    race.bikes.forEach((b, k) => { b.th = lanes[k]; b.om = 0; });
    step(race, {});
    if (race.phase === 'racing') for (const b of race.bikes) most = Math.max(most, b.slip);
  }
  assert.ok(race.t > TRAIL.ARM_AFTER + 2, 'the walls were on for a while');
  assert.equal(most, 0);
});

test('right on the wall is worth three quarters of a boost, and the reach is wider than the old 4.5 m', () => {
  assert.equal(SLIP.SPEED, PICKUPS.BOOST_TIERS[0].speed * SLIP.BOOST_SHARE);
  assert.equal(SLIP.BOOST_SHARE, 0.75);
  assert.ok(SLIP.RANGE > 4.5);
  const { riders } = ride([SLIP.RANGE + 1.5, 6, TRAIL.HALF_WIDTH + 0.15], 4);
  const [far, wide, tight] = riders;
  assert.ok(wide.slip > 0, 'a wall 6 m away gives a little');
  assert.ok(wide.v - far.v < SLIP.SPEED * 0.1, 'but only a little');
  assert.ok(tight.v - far.v > SLIP.SPEED * 0.8, `right on the wall: +${(tight.v - far.v).toFixed(1)} m/s of ${SLIP.SPEED}`);
});

test('close is still worth more: 1 m from the wall gives at least three times what 4 m gives', () => {
  assert.ok(slipGain(1) > slipGain(4) * 3, `${slipGain(1)} against ${slipGain(4)}`);
  // And no distance is worse than it was at the old 4.5 m range, +14 m/s and curve 1.4.
  const old = (d) => (d < 4.5 ? 14 * Math.min(1, (4.5 - d) / (4.5 - TRAIL.HALF_WIDTH)) ** 1.4 : 0);
  for (let d = TRAIL.HALF_WIDTH; d < SLIP.RANGE; d += 0.25) assert.ok(SLIP.SPEED * slipGain(d) >= old(d), `at ${d} m`);
});

// One rider held `dist` meters from a long rival wall for `seconds`, or as `distAt(t)` says.
// Returns the rider and every slipstream boost it was paid, with the time of each.
function hold(distAt, seconds) {
  const race = createRace({ seed: 5, racers: [{ id: 'w' }, { id: 'r' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [w, r] = race.bikes;
  const wallX = -3, paid = [], t0 = race.t;
  for (let i = 0; i < seconds * 60; i++) {
    w.s = 5000; w.th = 0.5; w.trail = [{ s: 0, x: wallX, t: race.t, gap: false }, { s: 4000, x: wallX, t: race.t, gap: false }];
    r.th = (wallX + distAt(race.t - t0)) / race.R; r.om = 0; r.s = 300; r.trail.length = 0;
    race.pickups.length = 0;
    step(race, {});
    for (const e of race.events) if (e.type === 'slipboost' && e.id === 'r') paid.push({ t: race.t - t0, level: e.level });
  }
  return { r, paid };
}

test('a slipstream held for 3 seconds pays out a tier 2 boost, and held longer chains to tier 3', () => {
  const { paid } = hold(() => 1.5, 13);
  assert.deepEqual(paid.map((p) => p.level), [SLIP.HOLD_TIER, 3, 3, 3]);
  assert.equal(SLIP.HOLD_TIER, 2);
  // The first comes after 3 s beside the wall, the rest every 3 s after that.
  assert.ok(Math.abs(paid[0].t - SLIP.HOLD_TIME) < 0.05, `first at ${paid[0].t.toFixed(2)} s`);
  for (let i = 1; i < paid.length; i++) assert.ok(Math.abs(paid[i].t - paid[i - 1].t - SLIP.HOLD_TIME) < 0.05);
});

test('the boost it pays is a real one: the burn and speed of its tier', () => {
  const { r } = hold(() => 1.5, SLIP.HOLD_TIME + 1);
  assert.equal(r.boostTier, SLIP.HOLD_TIER);
  assert.ok(r.boost > 0 && r.boost <= PICKUPS.BOOST_TIERS[SLIP.HOLD_TIER - 1].time);
});

test('too far out for the charge: in range, some gain, but no boost', () => {
  const { r, paid } = hold(() => 6, 10);
  assert.ok(r.slip > 0 && r.slip < SLIP.HOLD_GAIN);
  assert.equal(paid.length, 0);
});

test('leaving the slipstream empties the charge and ends the chain', () => {
  // 2.5 s in, 2 s out, then back in: no boost until 3 s after coming back, and it is tier 1.
  const short = hold((t) => (t < 2.5 || t > 4.5 ? 1.5 : 20), 7);
  assert.equal(short.paid.length, 0, 'the first 2.5 s did not count');
  // 7 s in (tier 2 and 3), 2 s out, back in for 4: the next boost starts over at tier 2.
  const again = hold((t) => (t < 7 || t > 9 ? 1.5 : 20), 13.5);
  assert.deepEqual(again.paid.map((p) => p.level), [2, 3, 2]);
});

test('a boost picked up while holding a chain goes one tier up, even after the last burn ended', () => {
  const race = createRace({ seed: 5, racers: [{ id: 'w' }, { id: 'r' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0;
  const [w, r] = race.bikes;
  const wallX = -3;
  let got = null;
  for (let i = 0; i < 5.9 * 60; i++) {
    w.s = 5000; w.th = 0.5; w.trail = [{ s: 0, x: wallX, t: race.t, gap: false }, { s: 4000, x: wallX, t: race.t, gap: false }];
    r.th = (wallX + 1.5) / race.R; r.om = 0; r.s = 300; r.trail.length = 0;
    // 5.5 s in: the tier 2 slipstream boost has burned out, and the chain is still held.
    race.pickups = i === 5.5 * 60 ? [{ id: 990, s: r.s + 1, th: r.th, pair: null, type: 'boost' }] : [];
    if (i === 5.5 * 60) assert.equal(r.boost, 0);
    step(race, {});
    got = race.events.find((e) => e.type === 'pickup' && e.id === 'r') || got;
  }
  assert.ok(got, 'the pickup was taken');
  assert.equal(got.level, 3);
});

test('a short break is forgiven: a quarter second out of the slipstream keeps the charge', () => {
  const { paid } = hold((t) => (t > 1 && t < 1 + SLIP.HOLD_GRACE * 0.6 ? 20 : 1.5), 4);
  assert.equal(paid.length, 1);
  assert.ok(paid[0].t < SLIP.HOLD_TIME + SLIP.HOLD_GRACE, `paid at ${paid[0].t.toFixed(2)} s`);
});

// A follower tucked in `side` meters beside the leader's wall, starting `back` meters behind
// at the same speed. Returns how far ahead of the leader it gets within 8 seconds.
function chase(back, side) {
  const race = createRace({ seed: 5, racers: [{ id: 'lead' }, { id: 'me' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  const [lead, me] = race.bikes;
  lead.s = 600;
  const tick = () => { race.obstacles.length = 0; race.pickups.length = 0; lead.th = 0; lead.om = 0; me.om = 0; me.trail.length = 0; step(race, {}); };
  // The leader lays three seconds of wall first, with the follower well out of it.
  for (let i = 0; i < 180; i++) { me.th = 1; me.s = lead.s - 300; tick(); }
  me.s = lead.s - back; me.v = lead.v;
  let best = -Infinity;
  for (let i = 0; i < 60 * 8; i++) { me.th = side / race.R; tick(); best = Math.max(best, me.s - lead.s); }
  return best;
}

test('a rider close behind can pass: the slipstream carries them a clear bike length or more ahead', () => {
  for (const back of [8, 15, 25]) {
    const ahead = chase(back, 1.5);
    assert.ok(ahead > BIKE.NOSE + BIKE.TAIL + 10, `from ${back} m behind: ${ahead.toFixed(1)} m ahead`);
  }
});

test('the 3 second kick really kicks: from 60 m back it puts the rider far ahead', () => {
  const ahead = chase(60, 1.5);
  assert.ok(ahead > 60, `${ahead.toFixed(1)} m ahead`);
});

test('the kick is a boost and nothing more: speed builds, with no jump the instant it pays out', () => {
  const race = createRace({ seed: 5, racers: [{ id: 'w' }, { id: 'r' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [w, r] = race.bikes;
  let before = 0, jump = null;
  for (let i = 0; i < (SLIP.HOLD_TIME + 0.5) * 60 && jump === null; i++) {
    w.s = 5000; w.th = 0.5; w.trail = [{ s: 0, x: -3, t: race.t, gap: false }, { s: 4000, x: -3, t: race.t, gap: false }];
    r.th = (-3 + 1.5) / race.R; r.om = 0; r.s = 300; r.trail.length = 0;
    before = r.v;
    step(race, {});
    if (race.events.some((e) => e.type === 'slipboost')) jump = r.v - before;
  }
  assert.ok(jump !== null, 'it paid out');
  assert.ok(jump < 2, `speed changed ${jump.toFixed(2)} m/s in the tick it paid out`);
});

// One rider held 1.5 m from a long rival wall, who hops once `hopAt` seconds in.
// Returns what the slipstream looked like at takeoff and at landing, and when it paid out.
function hopBesideWall(hopAt, seconds) {
  const race = createRace({ seed: 5, racers: [{ id: 'w' }, { id: 'r' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [w, r] = race.bikes;
  const t0 = race.t, out = { paid: [], takeoff: null, landing: null, airTime: 0 };
  let wasAir = false, hopped = false;
  for (let i = 0; i < seconds * 60; i++) {
    w.s = 5000; w.th = 0.5; w.trail = [{ s: 0, x: -3, t: race.t, gap: false }, { s: 4000, x: -3, t: race.t, gap: false }];
    r.th = (-3 + 1.5) / race.R; r.om = 0; r.s = 300; r.trail.length = 0;
    race.pickups.length = 0;
    const jump = !hopped && race.t - t0 >= hopAt;
    if (jump) { hopped = true; out.takeoff = { slip: r.slip, hold: r.slipHold }; }
    step(race, { r: { steer: 0, jump } });
    if (r.air) out.airTime += 1 / 60;
    if (wasAir && !r.air) out.landing = { slip: r.slip, hold: r.slipHold };
    wasAir = r.air;
    for (const e of race.events) if (e.type === 'slipboost' && e.id === 'r') out.paid.push(race.t - t0);
  }
  return out;
}

test('a hop does not break a slipstream: the gain and the charge are as they were on landing', () => {
  const { takeoff, landing, airTime } = hopBesideWall(2, 4);
  assert.ok(airTime > SLIP.HOLD_GRACE && airTime < SLIP.AIR_HOLD, `the hop lasted ${airTime.toFixed(2)} s`);
  assert.ok(takeoff.hold > 1.9, 'two seconds of charge at takeoff');
  assert.ok(landing.hold >= takeoff.hold, `charge ${takeoff.hold.toFixed(2)} s before, ${landing.hold.toFixed(2)} s after`);
  assert.ok(landing.slip >= takeoff.slip - 0.01, `gain ${takeoff.slip.toFixed(2)} before, ${landing.slip.toFixed(2)} after`);
});

test('after a hop the boost still comes: 3 seconds of slipstream, not counting the time in the air', () => {
  const { paid, airTime } = hopBesideWall(2, 5);
  assert.equal(paid.length, 1);
  assert.ok(Math.abs(paid[0] - (SLIP.HOLD_TIME + airTime)) < 0.1, `paid at ${paid[0].toFixed(2)} s after ${airTime.toFixed(2)} s in the air`);
});

test('a chain survives a hop: the boost after it is one tier up', () => {
  const race = createRace({ seed: 5, racers: [{ id: 'w' }, { id: 'r' }] });
  race.t = TRAIL.ARM_AFTER + 1; race.phase = 'racing';
  race.obstacles.length = 0; race.pickups.length = 0;
  const [w, r] = race.bikes;
  const t0 = race.t, levels = [];
  let hopped = false;
  for (let i = 0; i < 8 * 60; i++) {
    w.s = 5000; w.th = 0.5; w.trail = [{ s: 0, x: -3, t: race.t, gap: false }, { s: 4000, x: -3, t: race.t, gap: false }];
    r.th = (-3 + 1.5) / race.R; r.om = 0; r.s = 300; r.trail.length = 0;
    race.pickups.length = 0;
    const jump = !hopped && race.t - t0 >= 4;
    if (jump) hopped = true;
    step(race, { r: { steer: 0, jump } });
    for (const e of race.events) if (e.type === 'slipboost' && e.id === 'r') levels.push(e.level);
  }
  assert.deepEqual(levels, [2, 3]);
});
