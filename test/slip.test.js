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

test('right on the wall is worth half of a boost, and the reach is wider than the old 4.5 m', () => {
  assert.equal(SLIP.SPEED, PICKUPS.BOOST_TIERS[0].speed * SLIP.BOOST_SHARE);
  assert.equal(SLIP.BOOST_SHARE, 0.5);
  assert.ok(SLIP.RANGE > 4.5);
  const { riders } = ride([SLIP.RANGE + 1.5, 6, TRAIL.HALF_WIDTH + 0.15], 4);
  const [far, wide, tight] = riders;
  assert.ok(wide.slip > 0, 'a wall 6 m away gives a little');
  assert.ok(wide.v - far.v < SLIP.SPEED * 0.1, 'but only a little');
  assert.ok(tight.v - far.v > SLIP.SPEED * 0.8, `right on the wall: +${(tight.v - far.v).toFixed(1)} m/s of ${SLIP.SPEED}`);
});

test('close is worth the risk: 1 m from the wall gives at least five times what 4 m gives', () => {
  assert.ok(slipGain(1) > slipGain(4) * 5, `${slipGain(1)} against ${slipGain(4)}`);
  // And no distance is worse than it was at the old 4.5 m range, +14 m/s and curve 1.4.
  const old = (d) => (d < 4.5 ? 14 * Math.min(1, (4.5 - d) / (4.5 - TRAIL.HALF_WIDTH)) ** 1.4 : 0);
  for (let d = TRAIL.HALF_WIDTH; d < SLIP.RANGE; d += 0.25) assert.ok(SLIP.SPEED * slipGain(d) >= old(d), `at ${d} m`);
});
