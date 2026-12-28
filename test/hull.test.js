// Wreckage that leaves the deck still meets the track: any stretch of it, inside or out.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRace } from '../src/sim/race.js';
import { frameAt, newFrame } from '../src/sim/track.js';
import { makeBike } from '../src/render/bike.js';
import { Wreckage } from '../src/render/wreckage.js';
import { stretchesNear, arcsAt, around } from '../src/render/hull.js';
import { launch, worstGap } from '../src/render/ragdoll.js';
import { COLORS, WRECKS } from '../src/config.js';

const makeRace = (seed) => createRace({ seed, racers: [{ id: 'a' }, { id: 'b' }] });
function wreckAt(race, s, th, t = 9) {
  const b = race.bikes[0];
  race.t = t;
  Object.assign(b, { s, prevS: s - 1, th, prevTh: th, om: Math.sign(th) * 0.6, v: 70, alive: false });
  const wreckage = new Wreckage(new THREE.Group());
  wreckage.throw(race, b, { s, th, om: b.om, hop: 0 }, makeBike(COLORS[0].hex, { loose: true }));
  return { wreckage, parts: wreckage.focus('a').parts };
}
// Says whether the middle of a piece has just gone through the sheet of the pipe.
function watcher(track, part) {
  let was = part.holder.position.toArray();
  return () => {
    const now = part.holder.position.toArray();
    assert.ok(now.every(Number.isFinite), 'its place is a number');
    let through = false;
    for (const s of stretchesNear(track, now, 32)) for (const arc of arcsAt(track, s, now)) {
      const a = around(arc, was), b = around(arc, now);
      if (a.on && b.on && a.d < arc.rho !== b.d < arc.rho && Math.abs(a.d - b.d) < 3) through = true;
    }
    was = now;
    return through;
  };
}

for (const seed of [1, 3]) {
  test(`no thrown rider or machine goes through the track, in the pipe or off it (seed ${seed})`, () => {
    const race = makeRace(seed);
    let left = 0, back = 0;
    for (let s = 447; s < 3800; s += 294) for (const th of [-1.3, 0.9, 1.3]) {
      const { wreckage, parts } = wreckAt(race, s, th, 5 + s / 100 + th);
      const checks = parts.map((p) => watcher(race.track, p)), off = [false, false];
      for (let i = 0; i < 8 * 60; i++) {
        wreckage.update(race, 1 / 60);
        parts.forEach((p, j) => {
          if (p.holder.visible) assert.ok(!checks[j](), `${j ? 'rider' : 'machine'} from ${s} m went through after ${i / 60} s`);
          if (p.free && !off[j]) left++;
          if (!p.free && off[j]) back++;
          off[j] = !!p.free;
        });
      }
    }
    assert.ok(left > 20 && back > 5, `${left} left the deck and ${back} came down on it again`);
  });
}

// Take a wreck that has gone over the side and drop both its pieces somewhere else: `off`
// ([right, up] from the middle of the pipe at `s`), moving at `vel` in the same directions.
function dropAt(race, s, off, vel) {
  const { wreckage, parts } = wreckAt(race, 447, 1.3);
  for (let i = 0; i < 120 && !parts.every((p) => p.free); i++) wreckage.update(race, 1 / 60);
  assert.ok(parts.every((p) => p.free), 'both went over the side');
  const f = frameAt(race.track, s, newFrame());
  // Right, up and back, as the track itself lies there.
  const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...f.r), new THREE.Vector3(...f.u), new THREE.Vector3(...f.t).negate()));
  parts.forEach((p, i) => {
    const { free } = p, d = p.doll || free.lump;
    launch(d, [vel[0], vel[1], 0], [2, 1, 0]);
    free.quat.copy(quat);
    free.from = [...d.com];
    // (One well behind the other, so they land apart.)
    free.start.fromArray(f.p.map((v, k) => v + f.r[k] * off[0] + f.u[k] * off[1] - f.t[k] * i * 5));
    free.pull = [0, -WRECKS.GRAVITY, 0];
    free.t = 0;
    p.holder.position.copy(free.start);
  });
  return { wreckage, parts };
}

test('a piece that falls into another stretch of track lands on its deck, slides and comes to rest', () => {
  const race = makeRace(1);
  // Plain track, a climb, a hairpin, and one half of a split.
  for (const [s, across, up] of [[250, 2, 25], [2000, 2, 25], [3000, 2, 25], [1380, 13, 6]]) {
    const { wreckage, parts } = dropAt(race, s, [across, up], [0, -20]);
    for (let i = 0; i < 12 * 60; i++) {
      wreckage.update(race, 1 / 60);
      for (const p of parts) if (p.doll) assert.ok(worstGap(p.doll) < 0.12, 'still in one piece');
    }
    for (const p of parts) {
      assert.ok(!p.free, 'back on the track');
      assert.ok(Math.abs(p.piece.s - s) < 120, `on the stretch it fell on (${p.piece.s} for ${s})`);
      assert.ok(p.piece.rest, 'lying still');
    }
  }
});

test('a piece that hits the outside of the pipe bounces off it', () => {
  const race = makeRace(1);
  for (const side of [-1, 1]) {
    const { wreckage, parts } = dropAt(race, 250, [side * 20, -3], [-side * 30, 0]);
    const checks = parts.map((p) => watcher(race.track, p));
    let hits = 0;
    for (let i = 0; i < 60; i++) {
      wreckage.update(race, 1 / 60);
      hits += wreckage.bumps.length;
      for (const c of checks) assert.ok(!c(), 'it went through');
    }
    assert.ok(hits >= 2, 'both hit it');
    for (const p of parts) assert.ok(p.free, 'and fell away outside');
  }
});
