// Run with `npm test`. The bike models are built from plain geometry (no canvas
// textures), so they can be put together here without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBike, designFor, spinWheels, disposeBike, animateMachine, newMotion } from '../src/render/bike.js';
import { applyFinish } from '../src/render/looks.js';
import { COLORS } from '../src/config.js';

// Everything that makes up a group: each drawn part, how big it is and where its
// points are.
function fingerprint(group) {
  const parts = [];
  group.updateWorldMatrix(true, true);
  group.traverse((o) => {
    if (!o.geometry && !o.isSprite) return;
    const pos = o.geometry?.attributes.position;
    let sum = 0;
    if (pos) for (let i = 0; i < pos.array.length; i++) sum += pos.array[i] * ((i % 7) + 1);
    parts.push([o.type, o.name, pos ? pos.count : 0, Math.round(sum * 1e4), o.position.toArray().map((v) => Math.round(v * 1e4)).join()].join(':'));
  });
  return parts;
}

const drawn = (group) => { let n = 0; group.traverse((o) => { if (o.geometry || o.isSprite) n++; }); return n; };

test('there is a machine for every color', () => {
  assert.equal(new Set(COLORS.map((c) => designFor(c.hex))).size, COLORS.length);
});

for (const c of COLORS) {
  test(`${c.model} builds with a rider and without one`, () => {
    const ridden = makeBike(c.hex);
    const bare = makeBike(c.hex, { rider: false });
    assert.equal(ridden.design, c.design);
    assert.equal(bare.rider, null);
    assert.ok(ridden.rider.isGroup && ridden.machine.isGroup);
    assert.equal(ridden.rider.parent, ridden.lean);
    assert.equal(ridden.machine.parent, ridden.lean);
    assert.ok(drawn(ridden.rider) > 0, 'the rider has something to draw');
    assert.ok(drawn(bare.machine) >= 4, 'the machine has bodywork, lights and wheels');
    assert.ok(bare.wheels.length >= 2);
    for (const w of bare.wheels) {
      assert.ok(w.userData.radius > 0 && 'xyz'.includes(w.userData.spin));
      let up = w; while (up && up !== bare.machine) up = up.parent;
      assert.equal(up, bare.machine, 'wheels belong to the machine');
    }
    // No part of the rider is inside the machine, and the bare machine is the same machine.
    ridden.machine.traverse((o) => assert.notEqual(o, ridden.rider));
    assert.deepEqual(fingerprint(ridden.machine), fingerprint(bare.machine));
    assert.equal(drawn(bare.root), drawn(bare.machine), 'with no rider, the machine is all there is');
  });

  test(`${c.model}: taking the rider off leaves the machine unchanged`, () => {
    const model = makeBike(c.hex);
    const before = fingerprint(model.machine);
    const parts = drawn(model.root);
    const riderParts = drawn(model.rider);
    model.lean.remove(model.rider);
    assert.deepEqual(fingerprint(model.machine), before);
    assert.equal(drawn(model.root), parts - riderParts);
    // The machine still works on its own: wheels turn, a finish repaints it, it can be thrown away.
    const turn = model.wheels.map((w) => w.rotation[w.userData.spin]);
    spinWheels(model, 1);
    model.wheels.forEach((w, i) => assert.notEqual(w.rotation[w.userData.spin], turn[i]));
    for (const look of ['midnight', 'chrome', 'gold']) applyFinish(model, look);
    disposeBike(model);
  });
}

test('a paint finish repaints bodywork and armour, and leaves tyres and glowing parts alone', () => {
  const plain = makeBike(COLORS[0].hex), gold = makeBike(COLORS[0].hex);
  applyFinish(gold, 'gold');
  for (const group of ['machine', 'rider']) {
    const changed = new Set(), kept = new Set();
    // The wheels are welded on their own. Both bikes are built alike, part for part.
    const lit = (model) => { const out = []; model[group].traverse((o) => { if (o.userData.paints) out.push(o); }); return out; };
    const theirs = lit(gold);
    lit(plain).forEach((a, i) => {
      const b = theirs[i];
      for (const { name, start } of a.userData.paints) {
        const same = [0, 1, 2].every((k) => a.geometry.attributes.color.array[start * 3 + k] === b.geometry.attributes.color.array[start * 3 + k]);
        (same ? kept : changed).add(name);
      }
    });
    if (group === 'machine') assert.ok(kept.has('tyre'), 'tyres stay rubber');
    if (group === 'machine') assert.ok(changed.has('hull') && changed.has('metal'));
    else assert.ok(changed.has('paint'), 'armour takes the finish');
  }
  // Glowing parts keep the bike's own color.
  const glowA = plain.machine.children.find((o) => o.name === 'glow'), glowB = gold.machine.children.find((o) => o.name === 'glow');
  assert.deepEqual([...glowA.geometry.attributes.color.array], [...glowB.geometry.attributes.color.array]);
});

for (const c of COLORS) {
  test(`${c.model}: every lit part has a textured, shining surface`, () => {
    const model = makeBike(c.hex);
    let lit = 0;
    model.root.traverse((o) => {
      if (!o.userData.paints) return;
      lit++;
      assert.ok(o.material.isMeshPhysicalMaterial && o.material.userData.u.uDetail.value.isDataArrayTexture, `${o.name} has a texture`);
      assert.equal(o.geometry.attributes.uv.count, o.geometry.attributes.position.count);
      assert.equal(o.geometry.attributes.surf.count, o.geometry.attributes.position.count);
    });
    assert.equal(lit, 2 + model.wheels.length + model.moving.length, 'one lit mesh each for the machine, the rider, every wheel and every moving part');
    // A shop finish brings its own surface for the bodywork.
    const skin = () => model.mats.lit.userData.u.uSurf.value[0].toArray();
    const own = skin();
    applyFinish(model, 'gold');
    assert.notDeepEqual(skin(), own, 'gold shines like metal');
    disposeBike(model);
  });

  test(`${c.model}: a loose rider has shoulders, elbows, hips, knees and a neck`, () => {
    const { rider } = makeBike(c.hex, { loose: true });
    const kinds = rider.userData.limbs.map((l) => l.kind + (l.side || '')).sort();
    assert.deepEqual(kinds, ['arm-1', 'arm1', 'fore-1', 'fore1', 'head', 'leg-1', 'leg1', 'shin-1', 'shin1']);
    for (const l of rider.userData.limbs) {
      assert.ok(drawn(l.pivot) > 0, `the ${l.kind} has something to draw`);
      // A forearm hangs from its upper arm and a shin from its thigh, so they move with them.
      const from = { fore: 'arm', shin: 'leg' }[l.kind];
      if (!from) continue;
      const parent = rider.userData.limbs.find((o) => o.kind === from && o.side === l.side);
      let up = l.pivot; while (up && up !== parent.pivot) up = up.parent;
      assert.equal(up, parent.pivot);
    }
    // Riding, the same rider is one welded piece with no joints.
    assert.equal(makeBike(c.hex).rider.userData.limbs.length, 0);
  });
}

// Every state a machine can be asked to show, one after another.
const DOING = [
  { phase: 'countdown' }, { speed: 90, pace: 1, steer: 1, lean: -0.4 }, { speed: 90, pace: 1, steer: -1, lean: 0.4, slip: 1 }, { pace: 1.4, boost: 3, kicked: 1 },
  { pace: 1, air: true, airTime: 0.5, hop: 3 }, { pace: 1, landed: 1 }, { pace: 0.6, slowed: true, unstable: 1, jolted: 1 }, { pace: 1, rival: 1, rivalNear: 1 }, { phase: 'garage' },
];
for (const c of COLORS) {
  test(`${c.model}: its parts move with what it is doing, but never carry the bike away`, () => {
    const model = makeBike(c.hex);
    const state = { ...newMotion() }, was = model.root.matrix.clone();
    const seen = new Set();
    for (const doing of DOING) {
      Object.assign(state, newMotion(), { time: state.time }, doing);
      for (let i = 0; i < 90; i++) {
        state.time += 1 / 60;
        if (model.hover) model.lean.position.y = 0.06; // actors.js sets this every frame
        animateMachine(model, state, 1 / 60);
        assert.ok(Math.abs(model.lean.position.y) < 0.15 && Math.abs(model.machine.position.y) < 0.02, 'the body stays within its springs');
        assert.ok(Math.abs(model.lean.rotation.x - state.pitch) < 0.1);
        for (const g of [...model.wheels, ...model.moving]) {
          for (const v of [...g.position.toArray(), ...g.quaternion.toArray()]) assert.ok(Number.isFinite(v));
          if (g.userData.home?.isVector3) assert.ok(g.position.distanceTo(g.userData.home) < 0.15);
        }
      }
      seen.add(model.moving.map((g) => g.quaternion.toArray().concat(g.position.toArray()).map((v) => v.toFixed(3)).join()).join());
    }
    model.root.updateMatrix();
    assert.deepEqual(model.root.matrix.toArray(), was.toArray(), 'where the bike is is not its business');
    assert.ok(seen.size > 4, 'and it does move');
    disposeBike(model);
  });
}

test('smooth parts have normals that agree with their faces', () => {
  for (const c of COLORS) {
    const model = makeBike(c.hex, { rider: false });
    model.root.traverse((o) => {
      if (o.name !== 'lit') return;
      const p = o.geometry.attributes.position, n = o.geometry.attributes.normal, ix = o.geometry.index;
      let agree = 0;
      for (let i = 0; i < ix.count; i += 3) {
        const [a, b, d] = [0, 1, 2].map((k) => [p.getX(ix.getX(i + k)), p.getY(ix.getX(i + k)), p.getZ(ix.getX(i + k))]);
        const u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]);
        const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], at = ix.getX(i);
        if (face[0] * n.getX(at) + face[1] * n.getY(at) + face[2] * n.getZ(at) >= 0) agree++;
      }
      assert.ok(agree > (ix.count / 3) * 0.99, `${c.model}: faces and normals agree`);
      for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.02, `${c.model}: every normal has a length of 1`);
    });
  }
});
