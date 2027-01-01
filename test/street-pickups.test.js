// Open Street's boosts and shields: the pickup rules in src/sim/street.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStreet, addBike, step, lying } from '../src/sim/street.js';
import { reachAt, look } from '../src/sim/city.js';
import { STREET, RACE } from '../src/config.js';

const P = STREET.PICKUPS, YOU = { id: 'you', name: 'YOU', color: '#0ff', isBot: false, seat: 0 };
const fresh = (seed = 3) => { const street = createStreet({ seed, riders: [YOU] }); return { street, me: street.player }; };
// Stand the bike a little short of a pickup, riding at it.
function before(street, me, p, back = 6) { Object.assign(me, { x: p.x, z: p.z + back, a: -Math.PI / 2, v: STREET.RIDE.SPEED }); }
const ride = (street, ticks, inputs = {}) => { const seen = []; for (let i = 0; i < ticks; i++) { step(street, inputs); seen.push(...street.events.map((e) => ({ ...e }))); } return seen; };

test('every city has boosts and shields, all of them where a bike can get to', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 77, 901]) {
    const { street } = fresh(seed);
    assert.ok(street.pickups.filter((p) => p.kind === 'boost').length >= 30, `seed ${seed}: boosts`);
    assert.ok(street.pickups.filter((p) => p.kind === 'shield').length >= 8, `seed ${seed}: shields`);
    for (const p of street.pickups) assert.ok(reachAt(street.city, p.x, p.z), `seed ${seed}: a ${p.kind} out of reach`);
  }
});

test('a boost makes the bike faster for a while, and is back later', () => {
  // One with a long clear road beyond it.
  const { street, me } = fresh(), p = street.pickups.find((q) => q.kind === 'boost' && look(street.city, q.x, q.z + 6, -Math.PI / 2, 140).d >= 140 && !street.pickups.some((o) => o !== q && Math.abs(o.x - q.x) < 3 && o.z < q.z && o.z > q.z - 140));
  before(street, me, p);
  const seen = ride(street, 20);
  const took = seen.filter((e) => e.type === 'pickup');
  assert.equal(took.length, 1);
  assert.deepEqual([took[0].id, took[0].kind, took[0].level], ['you', 'boost', 1]);
  assert.ok(me.boost > 0 && me.boostTier === 1);
  assert.equal(lying(street, p), false, 'it is gone from the road');
  let top = 0;
  for (let i = 0; i < 60 * P.BOOST_TIERS[0].time; i++) { step(street, {}); top = Math.max(top, me.v); }
  assert.ok(top > STREET.RIDE.SPEED + P.BOOST_TIERS[0].speed * 0.6, `it reached ${top.toFixed(1)} m/s`);
  assert.equal(me.boost, 0, 'and the burn has run out');
  street.t += P.BACK_AFTER;
  assert.equal(lying(street, p), true, 'the boost is back');
});

test('a second boost while the first burns moves up a tier, to the top tier and no further', () => {
  const { street, me } = fresh(), boosts = street.pickups.filter((q) => q.kind === 'boost');
  for (let n = 1; n <= P.BOOST_TIERS.length + 1; n++) {
    before(street, me, boosts[n], 3);
    ride(street, 8);
    assert.equal(me.boostTier, Math.min(n, P.BOOST_TIERS.length));
  }
});

test('shields stack to the most a bike can carry; one more is left lying', () => {
  const { street, me } = fresh(), shields = street.pickups.filter((q) => q.kind === 'shield');
  for (let n = 1; n <= P.SHIELD_MAX; n++) { before(street, me, shields[n - 1], 3); ride(street, 8); assert.equal(me.shield, n); }
  const extra = shields[P.SHIELD_MAX];
  before(street, me, extra, 3);
  ride(street, 8);
  assert.equal(me.shield, P.SHIELD_MAX);
  assert.equal(lying(street, extra), true);
});

test('a shield picked up saves the bike from a laser wall once', () => {
  const { street, me } = fresh(1);
  me.shield = 0;
  const shield = street.pickups.find((q) => q.kind === 'shield');
  before(street, me, shield, 3);
  ride(street, 6);
  assert.equal(me.shield, 1);
  // Back on the avenue, with a rival's wall across it.
  Object.assign(me, { ...street.city.start, v: STREET.RIDE.SPEED });
  const lead = addBike(street, { id: 'r', name: 'R', color: '#f00', isBot: true, seat: 1 }, { x: me.x - 14, z: me.z - 60, a: 0 });
  lead.born = -10;
  const seen = ride(street, 60 * 2.5);
  assert.equal(seen.filter((e) => e.type === 'shield' && e.id === 'you').length, 1);
  assert.equal(me.alive, true);
  assert.equal(me.shield, 0);
  assert.equal(me.stats.saves, 1);
});

test('a bike in the air passes over a pickup', () => {
  const { street, me } = fresh(), p = street.pickups.find((q) => q.kind === 'boost');
  before(street, me, p, 14);
  const seen = ride(street, 1, { you: { jump: true } }).concat(ride(street, 30));
  assert.equal(seen.filter((e) => e.type === 'pickup' && e.pickup === p.id).length, 0);
  assert.equal(lying(street, p), true);
});
