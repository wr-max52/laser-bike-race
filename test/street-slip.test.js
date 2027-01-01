// Open Street's slipstream: riding alongside a rival's laser wall. src/sim/street.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStreet, addBike, step, slipGain } from '../src/sim/street.js';
import { STREET, TRAIL } from '../src/config.js';

const YOU = { id: 'you', name: 'YOU', color: '#0ff', isBot: false, seat: 0 };
const S = STREET.SLIP, P = STREET.PICKUPS;
// A wall is a point every couple of meters, as a bike lays it.
const STEPS = Array.from({ length: 41 }, (_, i) => -40 + i * 2);

// The player held on one spot of the start avenue, with a rival's wall laid beside them:
// `side` meters to their right, and turned `turn` radians off the way they are heading.
// `set` can change things before each tick. Returns what happened.
function beside(side, seconds, { turn = 0, set = null, own = false } = {}) {
  const street = createStreet({ seed: 1, riders: [YOU] }), me = street.player, at = { ...street.city.start };
  const w = addBike(street, { id: 'w', name: 'W', color: '#f0f', isBot: true, seat: 1 }, { x: at.x, z: at.z, a: at.a });
  const fx = Math.cos(at.a), fz = Math.sin(at.a), rx = -fz, rz = fx;
  const wx = Math.cos(at.a + turn), wz = Math.sin(at.a + turn);
  const events = [];
  for (let i = 0; i < seconds * 60; i++) {
    // The rival is kept well ahead and off to the side, out of the way.
    Object.assign(w, { x: at.x + fx * 300 + rx * 300, z: at.z + fz * 300 + rz * 300, steer: 0 });
    Object.assign(me, { x: at.x, z: at.z, a: at.a, steer: 0 });
    const wall = STEPS.map((along) => ({ x: at.x + rx * side + wx * along, z: at.z + rz * side + wz * along, t: street.t, s: along, gap: false }));
    w.trail = own ? [] : wall;
    me.trail = own ? wall : [];
    if (set) set({ street, me, w, i });
    step(street, {});
    events.push(...street.events.map((e) => ({ ...e })));
  }
  return { street, me, w, events };
}

test('riding alongside a rival wall builds slipstream and speed, and closer gives more', () => {
  const far = beside(S.RANGE + 2, 1.5).me, outer = beside(S.RANGE - 1, 1.5).me, mid = beside(4, 1.5).me, close = beside(TRAIL.HALF_WIDTH + 0.4, 1.5).me;
  for (const b of [far, outer, mid, close]) assert.ok(b.alive, 'nobody touched the wall');
  assert.equal(far.slip, 0);
  assert.equal(far.wallOf, null);
  assert.ok(outer.slip > 0 && outer.slip < mid.slip && mid.slip < close.slip, `gains ${outer.slip} ${mid.slip} ${close.slip}`);
  assert.ok(far.v < outer.v && outer.v < mid.v && mid.v < close.v, `speeds ${far.v} ${outer.v} ${mid.v} ${close.v}`);
  assert.ok(close.v - far.v > S.SPEED * 0.6, 'right on the wall is worth most of the full gain');
  assert.equal(mid.wallOf, 'w');
  assert.ok(Math.abs(mid.wallDist - 4) < 0.01, `the wall is 4 m off, and it says ${mid.wallDist}`);
  assert.equal(slipGain(S.RANGE), 0);
  assert.equal(slipGain(TRAIL.HALF_WIDTH), 1);
});

test('a wall on the left counts the same, and so does one laid the other way', () => {
  const right = beside(3, 1).me, left = beside(-3, 1).me, back = beside(3, 1, { turn: Math.PI }).me;
  assert.ok(right.slip > 0.4);
  assert.ok(Math.abs(left.slip - right.slip) < 1e-9);
  assert.ok(Math.abs(back.slip - right.slip) < 1e-9);
});

test('riding far from any wall gives none', () => {
  const { me, events } = beside(40, 3);
  assert.equal(me.slip, 0);
  assert.equal(me.slipHold, 0);
  assert.ok(Math.abs(me.v - STREET.RIDE.SPEED) < 0.5, `base speed, and it is ${me.v}`);
  assert.equal(events.filter((e) => e.type === 'slipboost').length, 0);
});

test('your own wall gives none', () => {
  const { me } = beside(2, 3, { own: true });
  assert.ok(me.alive);
  assert.equal(me.slip, 0);
  assert.equal(me.boost, 0);
});

test("a wrecked rider's wall gives none", () => {
  const { me } = beside(2, 3, { set: ({ w }) => { w.alive = false; } });
  assert.equal(me.slip, 0);
  assert.equal(me.wallOf, null);
});

test('a wall across the way is not a slipstream, and neither is one not switched on', () => {
  // It crosses 6 m ahead of the bike, so it is in range and never touched.
  const across = beside(0, 1, { turn: Math.PI / 2, set: ({ w, street }) => { const a = street.city.start.a; for (const p of w.trail) { p.x += Math.cos(a) * 6; p.z += Math.sin(a) * 6; } } }).me;
  assert.ok(across.alive);
  assert.equal(across.slip, 0);
  const off = beside(2, 1, { set: ({ w }) => { for (const p of w.trail) p.gap = true; } }).me;
  assert.equal(off.slip, 0);
});

test('holding it pays out a boost once, and again a tier higher if it is still held', () => {
  const one = beside(2, S.HOLD_TIME + 0.5);
  const paid = one.events.filter((e) => e.type === 'slipboost');
  assert.equal(paid.length, 1);
  assert.deepEqual(paid[0], { type: 'slipboost', id: 'you', level: S.HOLD_TIER });
  assert.equal(one.me.boostTier, S.HOLD_TIER);
  assert.ok(one.me.boost > 0);
  assert.ok(one.me.v > STREET.RIDE.SPEED + S.SPEED, `the boost is on top of the slipstream: ${one.me.v}`);
  const two = beside(2, S.HOLD_TIME * 2 + 0.5).events.filter((e) => e.type === 'slipboost');
  assert.deepEqual(two.map((e) => e.level), [S.HOLD_TIER, Math.min(P.BOOST_TIERS.length, S.HOLD_TIER + 1)]);
  // Not held long enough: nothing.
  assert.equal(beside(2, S.HOLD_TIME - 0.3).events.filter((e) => e.type === 'slipboost').length, 0);
  // At the edge of range there is speed but no charge.
  const edge = beside(S.RANGE - 1, 3);
  assert.ok(edge.me.slip > 0);
  assert.equal(edge.events.filter((e) => e.type === 'slipboost').length, 0);
});

test('the charge waits out a short break, and a long one empties it', () => {
  const ticks = (s) => Math.round(s * 60);
  // 1.5 s on the wall, a break, then back on it: is the boost half a second away or two?
  const after = (gap) => {
    const away = [ticks(1.5), ticks(1.5 + gap)];
    const run = beside(2, 1.5 + gap + 2.5, { set: ({ w, i }) => { if (i >= away[0] && i < away[1]) w.trail = []; } });
    return run.events.filter((e) => e.type === 'slipboost').length;
  };
  assert.equal(after(S.HOLD_GRACE - 1), 2, 'back in time: the first boost comes at once and a second follows');
  assert.equal(after(S.HOLD_GRACE + 0.5), 1, 'too late: the charge starts over');
});

test('a hop holds the slipstream, and a wreck ends it', () => {
  const hop = beside(2, 1.2, { set: ({ me, i }) => { if (i >= 60) { me.air = true; me.airTime = 0.1; me.hop = 1; me.hopV = 0; } } }).me;
  assert.ok(hop.slip > 0.5, `still ${hop.slip} in the air`);
  assert.ok(hop.slipHold > 0.9);
  const hit = beside(TRAIL.HALF_WIDTH - 0.2, 0.5).me;
  assert.equal(hit.alive, false);
  assert.equal(hit.slip, 0);
  assert.equal(hit.slipHold, 0);
});

test('rivals get it too', () => {
  const { w } = beside(0, 1.5, { set: ({ me, w, street }) => {
    // The player's wall, with the rival put 2 m beside it.
    const a = street.city.start.a, at = street.city.start;
    me.trail = STEPS.map((along) => ({ x: at.x + Math.cos(a) * along - Math.sin(a) * 2, z: at.z + Math.sin(a) * along + Math.cos(a) * 2, t: street.t, s: along, gap: false }));
    w.trail = [];
    Object.assign(w, { x: at.x, z: at.z, a });
  } });
  assert.ok(w.alive);
  assert.ok(w.slip > 0.5);
  assert.equal(w.wallOf, 'you');
});
