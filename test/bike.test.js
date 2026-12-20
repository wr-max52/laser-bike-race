// Run with `npm test`. The bike models are built from plain geometry (no canvas
// textures), so they can be put together here without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBike, designFor, spinWheels, disposeBike } from '../src/render/bike.js';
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
    const a = plain[group].children.find((o) => o.name === 'lit'), b = gold[group].children.find((o) => o.name === 'lit');
    const changed = new Set();
    for (const { name, start } of a.userData.paints) {
      const same = [0, 1, 2].every((k) => a.geometry.attributes.color.array[start * 3 + k] === b.geometry.attributes.color.array[start * 3 + k]);
      if (!same) changed.add(name);
    }
    if (group === 'machine') assert.ok(changed.has('hull') && !changed.has('tyre'));
    else assert.ok(changed.has('paint'), 'armour takes the finish');
  }
  // Glowing parts keep the bike's own color.
  const glowA = plain.machine.children.find((o) => o.name === 'glow'), glowB = gold.machine.children.find((o) => o.name === 'glow');
  assert.deepEqual([...glowA.geometry.attributes.color.array], [...glowB.geometry.attributes.color.array]);
});
