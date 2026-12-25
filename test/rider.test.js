// Run with `npm test`. The riders move as they ride (src/render/bike/ride.js), with hands on
// the bars and feet on the pegs whatever the rest of them is doing.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeBike, animateRider, newMotion } from '../src/render/bike.js';
import { POSES } from '../src/render/bike/riders.js';
import { COLORS } from '../src/config.js';

const DT = 1 / 60;
const run = (model, state, seconds) => { for (let t = 0; t < seconds; t += DT) { state.time += DT; animateRider(model, state, DT); } };
const at = (model, name) => model.rider.userData.ride.by[name].J.slice();
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const racing = (more) => Object.assign(newMotion(), { phase: 'racing', pace: 0.95, speed: 60 }, more);

// How far a limb's far bone ends from the grip or peg it is meant to be holding.
function slip(limb) {
  const { B, E, goal } = limb, d = E.rest.map((v, i) => v - B.rest[i]), R = B.R;
  const end = [0, 1, 2].map((i) => B.J[i] + R[i * 3] * d[0] + R[i * 3 + 1] * d[1] + R[i * 3 + 2] * d[2]);
  return gap(end, goal);
}

for (const c of COLORS) {
  test(`${c.model}'s rider is drawn all in one, or with a pane for each glass wing`, () => {
    let draws = 0, tris = 0;
    makeBike(c.hex).rider.traverse((o) => { if (o.geometry) { draws++; tris += o.geometry.index.count / 3; } });
    assert.ok(draws <= 3, `${draws} draws`);
    assert.ok(tris < 9000, `${tris} triangles`);
  });

  test(`${c.model}'s rider keeps hold of the bars and pegs through turns, jumps, boosts and knocks`, () => {
    const model = makeBike(c.hex), p = POSES[c.design], { arms, legs } = model.rider.userData.ride;
    for (const more of [{ lean: 0.5, om: -2 }, { lean: -0.5, om: 2 }, { boost: 3, pace: 1.4 }, { air: true, airTime: 1 }, { landed: 1 }, { jolted: 1, om: 1 }, { slowed: true }, { phase: 'countdown', pace: 0 }, { phase: 'garage', pace: 0 }]) {
      const state = racing(more);
      for (let i = 0; i < 60; i++) {
        state.time += DT; animateRider(model, state, DT);
        for (const L of [...arms, ...legs]) assert.ok(slip(L) < 0.04, `${JSON.stringify(more)}: the ${L.B.name} ends ${slip(L).toFixed(3)} m from its hold`);
      }
      const hand = at(model, 'handR'), foot = at(model, 'footL');
      assert.ok(gap(hand, [p.reach, p.hand[0], p.hand[1]]) < 1e-6 && Math.abs(foot[1] - p.foot[0]) < 1e-6);
      for (const v of model.rider.userData.ride.out) assert.ok(Number.isFinite(v));
    }
  });
}

test('a rider leans into a turn, sits up in the air, gets down on a boost and looks at a rival', () => {
  const model = makeBike(COLORS[0].hex), still = racing();
  run(model, still, 2);
  const up = at(model, 'head')[1];
  const left = racing({ lean: 0.35, om: -1.5 }); run(model, left, 1.5);
  assert.ok(at(model, 'head')[0] < -0.05, 'leaning left, the head is out to the left');
  run(model, racing(), 2);
  run(model, racing({ air: true, airTime: 0.6 }), 1);
  assert.ok(at(model, 'head')[1] > up + 0.05);
  run(model, racing(), 2);
  run(model, racing({ boost: 2, pace: 1.3 }), 1);
  assert.ok(at(model, 'head')[1] < up - 0.01);
  run(model, racing(), 2);
  run(model, racing({ rival: 1, rivalNear: 0.8 }), 0.5);
  assert.ok(model.rider.userData.ride.by.head.R[2] < -0.4, 'the head turns to the right');
});

test('after the flag the riders with something to wave put an arm up, and the heavy moves less than the wasp', () => {
  const lifted = (hex) => { const m = makeBike(hex); run(m, racing({ phase: 'finished' }), 2.5); return at(m, 'handR')[1] - at(m, 'handL')[1]; };
  assert.ok(lifted(COLORS.find((c) => c.design === 'seraph').hex) > 0.4);
  assert.ok(Math.abs(lifted(COLORS.find((c) => c.design === 'ronin').hex)) < 0.01, 'the samurai bows instead');
  const swing = (design) => { const m = makeBike(COLORS.find((c) => c.design === design).hex); run(m, racing(), 1); const a = at(m, 'head')[0]; run(m, racing({ lean: 0.3, om: -1.4 }), 1.5); return Math.abs(at(m, 'head')[0] - a); };
  assert.ok(swing('juggernaut') < swing('hornet'));
});

test('the bones a rider is drawn with leave them just as they were built when nothing moves them', () => {
  const { rider } = makeBike(COLORS[2].hex), mesh = rider.children[0], M = new THREE.Matrix4();
  for (let i = 0; i < rider.userData.ride.bones.length; i++) assert.ok(M.fromArray(mesh.skeleton.boneMatrices, i * 16).equals(new THREE.Matrix4()));
});
