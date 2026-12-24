// Run with `npm test`. A wreck throws the machine and its rider as two separate
// pieces: they must come apart, wherever on the pipe it happens.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRace } from '../src/sim/race.js';
import { makeBike } from '../src/render/bike.js';
import { Wreckage } from '../src/render/wreckage.js';
import { worstGap, qmul, qinv } from '../src/render/ragdoll.js';
import { COLORS, WRECKS } from '../src/config.js';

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
