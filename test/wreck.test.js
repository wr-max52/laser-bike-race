// Run with `npm test`. A wreck throws the machine and its rider as two separate
// pieces: they must come apart, wherever on the pipe it happens.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRace } from '../src/sim/race.js';
import { pipeAt } from '../src/sim/track.js';
import { makeBike } from '../src/render/bike.js';
import { Wreckage } from '../src/render/wreckage.js';
import { worstGap, eachPoint, launch, qmul, qinv } from '../src/render/ragdoll.js';
import { eachSpot } from '../src/render/tumble.js';
import { COLORS, WRECKS, TRAIL } from '../src/config.js';

// Wreck a bike at `th` around the pipe (`h` meters past the lip if it was in the air
// there) and say how far apart rider and machine are after `seconds`.
function apart({ th, h = 0, hv = 0, om = 0, t, seconds = 1 }) {
  const race = createRace({ seed: 7, racers: [{ id: 'a' }, { id: 'b' }] });
  race.t = t;
  const b = race.bikes[0];
  Object.assign(b, { s: 600, th, h, hv, om, v: 55, lip: h > 0, air: h > 0, alive: false });
  const wreckage = new Wreckage(new THREE.Group());
  wreckage.throw(race, b, { s: b.s, th, h, om, hop: 0 }, makeBike(COLORS[0].hex, { loose: true }));
  const [machine, rider] = wreckage.focus('a').parts;
  let widest = 0, last = 0;
  for (let i = 0; i < seconds * 60; i++) {
    wreckage.update(race, 1 / 60);
    last = machine.holder.position.distanceTo(rider.holder.position);
    widest = Math.max(widest, last);
  }
  return { widest, last };
}
// Over many different wrecks: the least they ever get apart in the first second
// (`widest`), and the least they are apart at the end of it (`last`). In the pipe the
// two can cross paths again as they bounce, so only `widest` is asked of them there.
function closest(where) {
  const least = { widest: Infinity, last: Infinity };
  for (let i = 0; i < 40; i++) {
    const got = apart({ ...where, t: 5 + i * 0.731 });
    least.widest = Math.min(least.widest, got.widest);
    least.last = Math.min(least.last, got.last);
  }
  return least;
}

test('rider and machine come apart in a wreck low in the pipe', () => {
  const { widest } = closest({ th: 0.2 });
  assert.ok(widest > 2.5, `they got no further apart than ${widest} m`);
});

test('rider and machine come apart in a wreck at the lip', () => {
  const race = createRace({ seed: 7, racers: [{ id: 'a' }] });
  for (const side of [-1, 1]) {
    const least = closest({ th: side * (race.track.thMax - 0.05), om: side * 1.2 });
    assert.ok(least.last > 4, `closest ${least.last} m after a second`);
  }
});

test('rider and machine come apart in a wreck in the air past the lip', () => {
  const race = createRace({ seed: 7, racers: [{ id: 'a' }] });
  for (const side of [-1, 1]) {
    const least = closest({ th: side * race.track.thMax, h: 2.5, hv: 6 });
    assert.ok(least.last > 4, `closest ${least.last} m after a second`);
  }
});

// Throw one rider and call `each` with the body, its piece and the step, for `seconds`.
function ride(hex, { th = 0.1, t = 9, seconds = 12, fps = 60 }, each) {
  const race = createRace({ seed: 7, racers: [{ id: 'a' }, { id: 'b' }] });
  race.t = t;
  const b = race.bikes[0];
  Object.assign(b, { s: 600, th, v: 55, alive: false });
  const wreckage = new Wreckage(new THREE.Group());
  wreckage.throw(race, b, { s: b.s, th, hop: 0 }, makeBike(hex, { loose: true }));
  const part = wreckage.focus('a').parts[1];
  for (let i = 0; i < seconds * fps; i++) {
    wreckage.update(race, 1 / fps);
    each(part, i / fps);
  }
  return part;
}
// How far a joint is turned from standing straight, for every joint.
const turns = (doll) => doll.joints.map((j) => qmul(qinv(j.a.q), j.b.q));
const apartBy = (p, q) => 2 * Math.acos(Math.min(1, Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3])));

for (const c of COLORS) {
  test(`${c.model}: a thrown rider stays in one piece, bends only where a body does, and comes to rest on the deck`, () => {
    for (const t of [9, 12.3, 15.7]) {
      let rested = null, lowest = Infinity;
      const part = ride(c.hex, { t }, ({ doll, piece, free }, at) => {
        assert.ok(doll.com.every(Number.isFinite), 'its place is a number');
        assert.ok(worstGap(doll) < 0.09, `a joint came ${worstGap(doll)} m apart`);
        for (const j of doll.joints) {
          if (!j.hinge) continue;
          // Elbows bend forward and knees back, never the other way.
          const q = qmul(qinv(j.a.q), j.b.q), [lo, hi] = WRECKS.RAGDOLL.JOINTS[j.kind].bend;
          const bend = 2 * Math.atan2(q[0] * Math.sign(q[3] || 1), Math.abs(q[3]));
          assert.ok(bend > lo - 0.35 && bend < hi + 0.35, `${j.kind} bent to ${bend} at ${at}`);
        }
        if (!free) for (const p of doll.parts) if (at > 0.5) lowest = Math.min(lowest, p.p[1]);
        if (piece.rest && rested === null) rested = at;
      });
      if (part.free) continue; // over the side: there is no deck to rest on
      assert.ok(rested !== null && rested < 9, `it came to rest after ${rested} s`);
      assert.ok(lowest > -0.1, `no part sank into the deck (${lowest})`);
    }
  });
}

test('a falling rider flails, and one who has hit the deck hard goes limp', () => {
  let was = null, swung = 0, before = null;
  const part = ride(COLORS[0].hex, { th: 0.1 }, ({ doll }, at) => {
    const now = turns(doll);
    // In the air after the blast: add up how far every joint moves.
    if (was && at > 0.3 && at < 0.8) swung += now.reduce((n, q, i) => n + apartBy(q, was[i]), 0) / now.length;
    if (at < 0.8) before = doll.tone;
    was = now;
  });
  assert.ok(swung > 1.2, `each joint swung only ${swung} radians in half a second`);
  assert.ok(before > 0.9, 'nothing has knocked the fight out of them yet');
  assert.ok(part.doll.tone < 0.4, `limp after landing (${part.doll.tone})`);
});

test('a rider who goes over the lip flails all the way down', () => {
  let was = null, late = 0;
  const part = ride(COLORS[3].hex, { th: 1.45, seconds: 4 }, ({ doll }, at) => {
    const now = turns(doll);
    if (was && at > 3) late += now.reduce((n, q, i) => n + apartBy(q, was[i]), 0) / now.length;
    was = now;
  });
  assert.ok(part.free, 'over the side');
  assert.ok(late > 1.5, `still kicking in the fourth second (${late})`);
});

test('the fall is much the same at any frame rate, slow motion included', () => {
  const end = (fps) => ride(COLORS[0].hex, { seconds: 0.8, fps }, () => {}).doll.com;
  const a = end(60), b = end(215);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.6, `${a} and ${b}`);
});

// ---------- Meeting the race ----------
// Throw a rider at `x0` meters across the deck beside a laser wall of bike `owner`
// running along `line(s)`, going sideways at `vx`, and call `each` every frame.
function beside({ x0, prevX = x0, line, vx, t, owner = 1, low = false, seconds = 3 }, each) {
  const race = createRace({ seed: 7, racers: [{ id: 'a' }, { id: 'b' }] });
  race.t = t;
  const [b] = race.bikes, R = race.R, other = race.bikes[1];
  other.alive = false; // its wall stands on by itself
  for (let s = 560; s < 900; s += 3) race.bikes[owner].trail.push({ s, x: line(s), t, gap: false });
  Object.assign(b, { s: 600, prevS: 599, th: x0 / R, prevTh: prevX / R, om: vx / R, v: 55, alive: false });
  const wreckage = new Wreckage(new THREE.Group());
  wreckage.throw(race, b, { s: b.s, th: b.th, hop: 0 }, makeBike(COLORS[0].hex, { loose: true }));
  const part = wreckage.focus('a').parts[1];
  // A blast throws a rider up over most walls. Keep this one down where the wall is.
  if (low) launch(part.doll, [vx, 1, -30], part.piece.w);
  for (let i = 0; i < seconds * 60 && !part.free; i++) {
    wreckage.update(race, 1 / 60);
    each(part, i / 60, race, wreckage);
  }
  return part;
}
// The furthest any part has got through the wall, on a body that is not clear over it.
function through({ doll }, R, line, side) {
  let worst = -Infinity, lowest = Infinity;
  eachPoint(doll, R, (x, y, z, r) => {
    worst = Math.max(worst, (line(doll.s0 - z) - x) * side);
    lowest = Math.min(lowest, y - r);
  });
  return lowest > TRAIL.HEIGHT ? null : worst;
}

test("a thrown rider never goes through a rival's laser wall", () => {
  const lines = [() => 0, (s) => (s - 600) * 0.15, (s) => 2 * Math.sin((s - 600) / 9)];
  let met = 0;
  for (const line of lines) for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
    let over = false;
    beside({ x0: line(600) + side * 1.4, line, vx: -side * 25, t: 9 + i * 1.37, low: i % 4 > 0 }, (part, at, race) => {
      const deep = through(part, race.R, line, side);
      if (deep === null) over = true; // up and over the top is allowed
      if (over) return;
      if (deep > -0.3) met++;
      assert.ok(deep < 0.05, `${deep} m through at ${at} s`);
      assert.ok(worstGap(part.doll) < 0.12, `a joint came ${worstGap(part.doll)} m apart`);
    });
  }
  assert.ok(met > 50, `the wall was hardly touched (${met} frames)`);
});

test('a rider who wrecks on a wall, even just past it, ends up on the side they came from', () => {
  for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
    let over = false;
    beside({ x0: -side * 0.2, prevX: side * 0.4, line: () => 0, vx: -side * 12, t: 9 + i * 1.37, low: i % 2 > 0 }, (part, at, race) => {
      const deep = through(part, race.R, () => 0, side);
      if (deep === null) over = true;
      if (!over && at > 0.4) assert.ok(deep < 0.05, `${deep} m through at ${at} s`);
    });
  }
});

test("a rider's own wall does not stop them", () => {
  let crossed = false;
  for (let i = 0; i < 3; i++) beside({ x0: 1.4, line: () => 0, vx: -25, t: 9 + i, owner: 0, low: true }, (part, at, race) => {
    if (through(part, race.R, () => 0, 1) > 0.5) crossed = true;
  });
  assert.ok(crossed);
});

// Let a rider come to rest, then ride a bike at them, `off` meters to one side.
function rideInto(off, hop = 0) {
  const race = createRace({ seed: 7, racers: [{ id: 'a' }, { id: 'b' }] });
  race.t = 9;
  const [a, b] = race.bikes, R = race.R;
  Object.assign(a, { s: 600, prevS: 599, th: 0.1, prevTh: 0.1, v: 55, alive: false });
  b.s = b.prevS = 100;
  const wreckage = new Wreckage(new THREE.Group());
  wreckage.throw(race, a, { s: 600, th: 0.1, hop: 0 }, makeBike(COLORS[0].hex, { loose: true }));
  const wreck = wreckage.focus('a'), part = wreck.parts[1];
  for (let i = 0; i < 9 * 60 && !part.piece.rest; i++) wreckage.update(race, 1 / 60);
  assert.ok(part.piece.rest, 'lying still');
  const from = part.piece.s;
  wreck.parts[0].piece.s = from - 200; // the machine, well behind the bike
  Object.assign(b, { s: from - 30, th: (part.piece.x + off) / R, v: 60, hop });
  const before = { ...b };
  let top = 0, hits = 0, rested = false;
  for (let i = 0; i < 10 * 60; i++) {
    b.s += b.v / 60; before.s = b.s;
    wreckage.update(race, 1 / 60);
    hits += wreckage.bumps.filter((p) => p.hit > 30).length;
    top = Math.max(top, part.piece.y);
    if (part.piece.rest && b.s > from + 50) rested = true;
  }
  assert.deepEqual({ ...b }, before, 'the bike feels nothing');
  return { top, hits, moved: part.piece.s - from, rested, off: !!part.free };
}

test('a living bike sends a body lying on the deck flying again', () => {
  for (const off of [-0.3, 0, 0.3]) {
    const got = rideInto(off);
    assert.equal(got.hits, 1, 'hit once, not again and again');
    assert.ok(got.top > 1.5, `only ${got.top} m up`);
    assert.ok(got.moved > 15, `only ${got.moved} m on`);
    assert.ok(got.rested || got.off, 'and comes to rest again');
  }
});

test('a bike that passes to one side, or hops over, leaves the body alone', () => {
  for (const got of [rideInto(4), rideInto(0, 2)]) assert.deepEqual([got.hits, got.moved], [0, 0]);
});

test("a thrown machine never goes through a rival's laser wall either", () => {
  let met = 0;
  for (const line of [() => 0, (s) => (s - 600) * 0.15]) for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
    let first = true, over = false;
    beside({ x0: line(600) + side * 3, line, vx: -side * 15, t: 9 + i * 1.37 }, (part, at, race, wreckage) => {
      const { piece, free } = wreckage.focus('a').parts[0];
      // Keep it low and heading for the wall.
      if (first) { first = false; piece.vx = -side * 20; piece.vy = 1; piece.vs = 30; return; }
      let worst = -Infinity, lowest = Infinity;
      eachSpot(piece, (x, y, z) => { worst = Math.max(worst, (line(-z) - x) * side); lowest = Math.min(lowest, y); });
      if (free || lowest > TRAIL.HEIGHT) over = true;
      if (over) return;
      if (worst > -0.3) met++;
      assert.ok(worst < 0.1, `${worst} m through at ${at} s`);
    });
  }
  assert.ok(met > 50, `the wall was hardly touched (${met} frames)`);
});

test('a living bike sends a machine lying on the deck flying again', () => {
  const race = createRace({ seed: 7, racers: [{ id: 'a' }, { id: 'b' }] });
  race.t = 9;
  const [a, b] = race.bikes;
  Object.assign(a, { s: 600, prevS: 599, th: 0.1, prevTh: 0.1, v: 55, alive: false });
  b.s = b.prevS = 100;
  const wreckage = new Wreckage(new THREE.Group());
  wreckage.throw(race, a, { s: 600, th: 0.1, hop: 0 }, makeBike(COLORS[0].hex, { loose: true }));
  const { piece } = wreckage.focus('a').parts[0];
  for (let i = 0; i < 12 * 60 && !piece.rest; i++) wreckage.update(race, 1 / 60);
  assert.ok(piece.rest, 'lying still');
  const from = piece.s;
  Object.assign(b, { s: from - 10, th: piece.x / race.R, v: 60 });
  let top = 0;
  for (let i = 0; i < 5 * 60; i++) { b.s += 1; wreckage.update(race, 1 / 60); top = Math.max(top, piece.y); }
  assert.ok(top > 1, `only ${top} m up`);
  assert.ok(piece.s - from > 10, `only ${piece.s - from} m on`);
});

// Over the side the track is still solid. Wreck a bike at the lip in many places round a
// circuit and follow both pieces: where they are against the pipe (pipeAt), every frame.
function overTheSide(each) {
  const at = { s: 0, th: 0, y: 0, over: false };
  for (let i = 0; i < 72; i++) {
    const race = createRace({ seed: 7 + (i % 3), racers: [{ id: 'a' }, { id: 'b' }] });
    race.t = 5 + i * 0.731;
    const b = race.bikes[0], s = 400 + i * 91, th = (i % 2 ? -1 : 1) * (i % 3 ? race.track.thMax - 0.05 : 1);
    Object.assign(b, { s, prevS: s, th, prevTh: th, v: 55, alive: false });
    const wreckage = new Wreckage(new THREE.Group());
    wreckage.throw(race, b, { s, th, hop: 0 }, makeBike(COLORS[i % COLORS.length].hex, { loose: true }));
    const { parts } = wreckage.focus('a');
    for (let k = 0; k < 6 * 60 && wreckage.focus('a'); k++) {
      wreckage.update(race, 1 / 60);
      for (const part of parts) each(part, pipeAt(race.track, part.holder.position.toArray(), part.free ? part.free.s : part.piece.s, at), race, i);
    }
  }
}

test('a rider or machine that goes over the side never falls through the track', () => {
  const was = new Map();
  let went = 0, landed = 0, hull = 0;
  overTheSide((part, at, race, i) => {
    const y = was.get(part);
    if (at.over && y !== undefined) assert.ok(y * at.y >= 0, `wreck ${i}: the ${part.doll ? 'rider' : 'machine'} went through the ${y > 0 ? 'road' : 'hull'} (${y} m off it, then ${at.y})`);
    if (at.over) was.set(part, at.y); else was.delete(part);
    if (part.free && !part.went) went += part.went = 1;
    if (part.went && !part.free && !part.back) landed += part.back = 1;
    if (part.free && at.over && at.y < 0 && at.y > -0.6 && !part.hull) hull += part.hull = 1;
  });
  // These wrecks do put the track in the way: both ways of meeting it come up.
  assert.ok(went > 60, `${went} pieces went over`);
  assert.ok(landed >= 5, `${landed} came back down in the pipe`);
  assert.ok(hull >= 2, `${hull} met the hull from outside`);
});

test('a rider who comes back down in the pipe stays in one piece and on the deck', () => {
  let landed = 0;
  overTheSide((part, at, race, i) => {
    if (part.free) part.went = true;
    if (!part.doll || !part.went || part.free) return;
    landed++;
    assert.ok(worstGap(part.doll) < 0.05, `wreck ${i}: a joint came ${worstGap(part.doll)} m apart`);
    const pace = Math.hypot(...part.doll.vel);
    assert.ok(pace < 60, `wreck ${i}: landing sent them off at ${pace} m/s`);
    assert.ok(Math.abs(part.piece.x) <= race.track.thMax * race.R + 1e-6 && part.piece.y > -0.05 && part.piece.y < 2 * race.R, `wreck ${i}: at ${part.piece.x} across, ${part.piece.y} up`);
  });
  assert.ok(landed > 0);
});
