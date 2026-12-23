// Run with `npm test`. A wreck throws the machine and its rider as two separate
// pieces: they must come apart, wherever on the pipe it happens.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRace } from '../src/sim/race.js';
import { makeBike } from '../src/render/bike.js';
import { Wreckage } from '../src/render/wreckage.js';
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

test('a thrown rider thrashes a little, goes limp, and no joint turns further than it can', () => {
  for (const c of COLORS) {
    const race = createRace({ seed: 7, racers: [{ id: 'a' }, { id: 'b' }] });
    race.t = 9;
    const b = race.bikes[0];
    Object.assign(b, { s: 600, th: 0.1, v: 55, alive: false });
    const wreckage = new Wreckage(new THREE.Group());
    const model = makeBike(c.hex, { loose: true });
    wreckage.throw(race, b, { s: b.s, th: b.th, hop: 0 }, model);
    const limbs = model.rider.userData.limbs;
    let moved = 0, flopped = 0;
    const turn = () => limbs.map((l) => [l.pivot.rotation.x - (l.base || 0), l.pivot.rotation.z]);
    for (let i = 0; i < 12 * 60; i++) {
      const was = turn();
      wreckage.update(race, 1 / 60);
      const now = turn();
      limbs.forEach((l, k) => {
        const [back, fwd, sideways] = WRECKS.JOINTS[l.kind].lim;
        assert.ok(now[k][0] >= back - 1e-9 && now[k][0] <= fwd + 1e-9, `${c.model} ${l.kind} bent to ${now[k][0]}`);
        assert.ok(Math.abs(now[k][1]) <= sideways + 1e-9, `${c.model} ${l.kind} splayed to ${now[k][1]}`);
        // Well after the thrashing has died away, still tumbling, the limbs are still flopping.
        if (i > 60 && i < 100) flopped = Math.max(flopped, Math.abs(now[k][0] - was[k][0]), Math.abs(now[k][1] - was[k][1]));
        if (i === 12 * 60 - 1) moved = Math.max(moved, Math.abs(now[k][0] - was[k][0]), Math.abs(now[k][1] - was[k][1]));
      });
    }
    // Twelve seconds on, lying on the deck (or long gone over the side), nothing is still swinging.
    assert.ok(moved < 0.01, `${c.model} is still swinging: ${moved}`);
    assert.ok(flopped > 0.03, `${c.model} went stiff in the air: ${flopped}`);
  }
});
