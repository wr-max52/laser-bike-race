// Run with `npm test`. A few times a race the pipe splits into two mirrored routes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { buildTrack, frameAt, newFrame, surfacePoint, splitAt, pipeAt } from '../src/sim/track.js';
import { SPLIT, TRACK, RACE, FINISH } from '../src/config.js';

const SEEDS = [1, 2, 3, 5, 9, 14, 20260, 777, 4242, 31337];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('a race has splits, the same ones every time for a seed, clear of the start, the finish and every set piece but a hairpin', () => {
  let total = 0;
  for (const seed of SEEDS) {
    const a = buildTrack(seed), b = buildTrack(seed);
    assert.deepEqual(a.splits, b.splits);
    assert.ok(a.splits.length <= SPLIT.COUNT);
    total += a.splits.length;
    a.splits.forEach((sp, i) => {
      assert.ok(sp.start >= SPLIT.FIRST, 'not before the first allowed spot');
      assert.ok(sp.start + sp.len <= RACE.START_S + FINISH.DISTANCE - SPLIT.BEFORE_FINISH, 'rejoined well before the line');
      if (i) assert.ok(sp.start - (a.splits[i - 1].start + a.splits[i - 1].len) >= SPLIT.APART, 'plain track between splits');
      // A split may run around a hairpin, which is one big banked turn. Nothing else.
      for (const f of a.features) assert.ok(f.type === 'hairpin' || sp.start + sp.len <= f.start || sp.start >= f.start + f.len, `clear of the ${f.type}`);
    });
  }
  assert.ok(total >= SEEDS.length * 2, `${total} splits over ${SEEDS.length} tracks`);
});

test('the two routes are mirror images, and each is as wide as half the whole deck', () => {
  const track = buildTrack(3), f = newFrame(), p = [0, 0, 0], q = [0, 0, 0];
  const sp = track.splits[0];
  for (const ds of [15, 40, 70, sp.len / 2, sp.len - 30]) {
    frameAt(track, sp.start + ds, f);
    assert.ok(f.split > 0 && f.split <= 1);
    // Mirror: the same distance to the right of the middle as its twin is to the left, at the same height.
    for (const th of [0.05, 0.4, 0.9, 1.5]) {
      surfacePoint(track, f, th, 0, p); surfacePoint(track, f, -th, 0, q);
      // The line between the pair runs straight across the pipe, and its middle is straight above the centre line.
      const across = [0, 1, 2].map((k) => p[k] - q[k]), mid = [0, 1, 2].map((k) => (p[k] + q[k]) / 2 - f.p[k]);
      const cross = (a, b) => Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
      assert.ok(cross(across, f.r) < 1e-6 && cross(mid, f.u) < 1e-6, `mirrored at th ${th}`);
    }
    // Width: walk the surface from the ridge to the lip and add up the steps.
    let len = 0;
    surfacePoint(track, f, 1e-9, 0, p);
    for (let i = 1; i <= 400; i++) { surfacePoint(track, f, (track.thMax * i) / 400, 0, q); len += dist(p, q); p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; }
    assert.ok(Math.abs(len - track.thMax * track.radius) < 0.01, `half deck is ${len.toFixed(3)} m at split ${f.split.toFixed(2)}`);
  }
  // Fully open, there is air between the two.
  frameAt(track, sp.start + sp.len / 2, f);
  surfacePoint(track, f, 1e-9, 0, p); surfacePoint(track, f, -1e-9, 0, q);
  assert.ok(dist(p, q) >= 2 * SPLIT.GAP - 0.01, `ridges ${dist(p, q).toFixed(1)} m apart`);
  // Where the pipe is whole, nothing has changed: the middle is one place.
  frameAt(track, sp.start - 5, f);
  surfacePoint(track, f, 1e-9, 0, p); surfacePoint(track, f, -1e-9, 0, q);
  assert.ok(dist(p, q) < 1e-6);
});

test('every roadblock in a split has a twin in the mirrored spot, none sits across the ridge, and none slides', () => {
  let seen = 0;
  for (const seed of SEEDS) {
    const race = createRace({ seed, racers: [{ id: 'a' }] });
    for (const o of race.obstacles) {
      if (!(splitAt(race.track, o.s) > 0 || splitAt(race.track, o.s + o.len) > 0)) continue;
      seen++;
      assert.ok(o.th0 * o.th1 > 0, 'wholly on one side');
      assert.ok(Math.min(Math.abs(o.th0), Math.abs(o.th1)) * race.R >= SPLIT.MARGIN - 1e-9, 'clear of the ridge');
      assert.ok(!o.move, 'does not slide');
      const twin = race.obstacles.find((t) => t !== o && t.s === o.s && t.len === o.len && Math.abs(t.th0 + o.th1) < 1e-9 && Math.abs(t.th1 + o.th0) < 1e-9);
      assert.ok(twin, `roadblock at ${o.s.toFixed(0)} m has its twin`);
    }
    for (let i = 1; i < race.obstacles.length; i++) assert.ok(race.obstacles[i].s >= race.obstacles[i - 1].s, 'still in order along the track');
  }
  assert.ok(seen >= 8, `${seen} roadblocks in splits`);
});

function rider(th, at) {
  const race = createRace({ seed: 3, racers: [{ id: 'a' }] });
  race.phase = 'racing'; race.t = 1;
  race.obstacles.length = 0; race.pickups.length = 0;
  const b = race.bikes[0], sp = race.track.splits[0];
  b.s = b.prevS = sp.start + at; b.th = th; b.om = 0;
  return { race, b, sp };
}

test('inside a split a bike cannot change sides, and it is not wrecked or launched for trying', () => {
  for (const side of [-1, 1]) {
    const { race, b, sp } = rider(side * 0.6, 90);
    let events = 0;
    while (b.s < sp.start + sp.len - 90) {
      step(race, { a: -side });
      events += race.events.filter((e) => e.type === 'wreck' || e.type === 'jump').length;
      assert.ok(b.th * side >= SPLIT.MARGIN / race.R - 1e-9, `kept to its side at ${b.s.toFixed(0)} m`);
    }
    assert.equal(events, 0);
    assert.ok(b.alive);
  }
});

test('before the split and after it rejoins, the whole deck is open again', () => {
  const before = rider(0.6, -200);
  for (let i = 0; i < 60; i++) step(before.race, { a: -1 });
  assert.ok(before.b.th < -0.2, 'crossed the middle before the split');
  const { race, b, sp } = rider(0.6, 150);
  while (b.s < sp.start + sp.len + 5) step(race, { a: 0 });
  for (let i = 0; i < 60; i++) step(race, { a: -1 });
  assert.ok(b.th < -0.2, 'crossed the middle after it rejoined');
});

test('a bike in the very middle is eased to one side as the ridge rises, never thrown', () => {
  const { race, b, sp } = rider(0.001, -10);
  let worst = 0;
  while (b.s < sp.start + SPLIT.RAMP) {
    const was = b.th;
    step(race, { a: 0 });
    worst = Math.max(worst, Math.abs(b.th - was) * race.R * 60);
  }
  assert.ok(b.th * race.R >= SPLIT.MARGIN - 1e-9);
  assert.ok(worst < 6, `moved aside at ${worst.toFixed(1)} m/s at most`);
});

test('the ridge is uphill: steering toward it from the bottom of a route is slower than steering away from the lip', () => {
  const go = (th, input) => { const { race, b } = rider(th, 100); for (let i = 0; i < 12; i++) step(race, { a: input }); return Math.abs(b.th - th) * race.R; };
  // 0.75 is the bottom of the right-hand route when fully split. From 0.3 the ridge side is steep.
  const upToRidge = go(0.3, -1), downFromRidge = go(0.3, 1);
  assert.ok(downFromRidge > upToRidge * 1.3, `up ${upToRidge.toFixed(2)} m, down ${downFromRidge.toFixed(2)} m`);
});

test('pickups in a split come as a pair, one for each route', () => {
  let seen = 0;
  for (const seed of SEEDS.slice(0, 4)) {
    const race = createRace({ seed, racers: [{ id: 'a' }, { id: 'b' }] });
    race.phase = 'racing'; race.t = 1; race.obstacles.length = 0;
    for (const b of race.bikes) b.invuln = 1e9;
    for (let i = 0; i < 60 * 55 && race.phase === 'racing'; i++) {
      step(race, {});
      for (const p of race.pickups) {
        if (!(splitAt(race.track, p.s) > 0)) continue;
        seen++;
        assert.ok(p.pair !== null && !p.h && p.type === 'boost', `a ${p.type} in a split at ${p.s.toFixed(0)} m`);
        const twin = race.pickups.find((q) => q.pair === p.pair && q !== p);
        if (twin) assert.ok(Math.abs(twin.th + p.th) < 1e-9, 'its twin is mirrored');
      }
    }
  }
  assert.ok(seen > 0);
});

test('a point in the world can be found again on the pipe, whole or split, inside it or under the hull', () => {
  const track = buildTrack(3), f = newFrame(), p = [0, 0, 0], n = [0, 0, 0], at = {};
  const sp = track.splits[0];
  for (const s of [300.5, 911, sp.start + 30, sp.start + SPLIT.RAMP + 40, sp.start + sp.len - 20, 5003.3]) {
    for (const th of [-1.45, -0.8, -0.2, 0.3, 1.1, 1.49]) {
      for (const y of [-3, -0.4, 0, 0.5, 4]) {
        frameAt(track, s, f);
        surfacePoint(track, f, th, 0, p, n);
        // A guess some way off, as for something that has moved since it was last found.
        pipeAt(track, p.map((v, i) => v + n[i] * y), s + 9, at);
        const where = `s ${s}, th ${th}, y ${y}: found s ${at.s}, th ${at.th}, y ${at.y}`;
        assert.ok(at.over, where);
        assert.ok(Math.abs(at.s - s) < 0.05 && Math.abs(at.th - th) * track.radius < 0.02 && Math.abs(at.y - y) < 0.02, where);
      }
    }
    // Past a lip there is no deck.
    frameAt(track, s, f);
    surfacePoint(track, f, track.thMax, 2, p, n);
    assert.ok(!pipeAt(track, p, s, at).over, `past the lip at ${s}`);
  }
});
