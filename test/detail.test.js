// Level of detail: far things lose triangles, near things never do.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeBike } from '../src/render/bike.js';
import { lightenBike, levelAt, tooSmall, isFar } from '../src/render/detail.js';
import { weld } from '../src/render/roadside.js';
import { COLORS, LOOK } from '../src/config.js';

const TALL = 720;
const camera = (x, y, z) => { const c = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 2000); c.position.set(x, y, z); c.lookAt(0, 0.8, 0); c.updateMatrixWorld(); return c; };
const screen = { getRenderTarget: () => ({ height: TALL }) };
const lit = (model) => { const out = []; model.root.traverse((o) => { if (o.name === 'lit') out.push(o); }); return out; };
// What a frame would do just before drawing each part.
const draw = (model, cam) => { model.root.updateMatrixWorld(true); for (const o of lit(model)) o.onBeforeRender(screen, null, cam, o.geometry); };
const whole = (o) => o.geometry.drawRange.start === 0 && o.geometry.drawRange.count === o.geometry.userData.levels[0].count;

for (const c of COLORS) {
  test(`${c.model}: whole from anywhere the camera follows from, lighter far away`, () => {
    const model = lightenBike(makeBike(c.hex)), plain = makeBike(c.hex);
    const mine = lit(model), theirs = lit(plain);
    // The shape's own triangles are untouched, and still come first.
    mine.forEach((o, i) => assert.deepEqual([...o.geometry.index.array.subarray(0, o.geometry.userData.levels[0].count)], [...theirs[i].geometry.index.array]));
    for (const at of [[0, 2, -4], [3, 1, 6], [0, 3, -9]]) { draw(model, camera(...at)); assert.ok(mine.every(whole), `whole from ${at}`); }
    const drawn = () => mine.reduce((n, o) => n + o.geometry.drawRange.count, 0), all = drawn();
    draw(model, camera(0, 10, -90));
    assert.ok(drawn() < all * 0.4, 'under half of it at 90 meters');
    const body = model.rider.children.find((o) => o.isSkinnedMesh);
    assert.ok(isFar(body), 'and its rider moves in bigger steps');
    for (const o of mine) for (const i of o.geometry.index.array) assert.ok(i < o.geometry.attributes.position.count);
    draw(model, camera(0, 2, -4));
    assert.ok(mine.every(whole), 'and whole again when it comes back');
    assert.ok(!isFar(body));
  });
}

test('a detail is only dropped once it is about a pixel, and does not flicker on the line', () => {
  const cam = camera(0, 0, -5), levels = [{ cell: 0 }, { cell: 0.1 }], line = tooSmall(0.1, cam, TALL);
  const pixels = (0.1 * TALL * 0.5 * cam.projectionMatrix.elements[5]) / line;
  assert.ok(Math.abs(pixels - LOOK.DETAIL.PIXELS) < 1e-6);
  assert.equal(levelAt(levels, line * 1.05, 0, cam, TALL), 0, 'just past it, still whole');
  assert.equal(levelAt(levels, line * 1.05, 1, cam, TALL), 1, 'and still light if it was light');
  assert.equal(levelAt(levels, line * 0.99, 1, cam, TALL), 0);
  assert.equal(levelAt(levels, line * 2, 0, cam, TALL), 1);
  assert.ok(tooSmall(0.001, cam, TALL) >= LOOK.DETAIL.NEAR, 'never closer than this');
});

test('scenery out of view is not drawn, and is drawn as soon as the camera turns to it', () => {
  const box = (x, z) => { const g = new THREE.BoxGeometry(4, 4, 4).translate(x, 0, z); return { geos: [g], x, y: 0, z, r: 4 }; };
  const mesh = weld([box(0, 100), box(0, -100), box(0, 900)], new THREE.MeshBasicMaterial(), 400);
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 2000);
  const look = (z) => { cam.lookAt(0, 0, z); cam.updateMatrixWorld(); mesh.onBeforeRender(screen, null, cam); return mesh.geometry.drawRange.count; };
  assert.equal(look(1), 36, 'the one ahead: not the one behind, nor the one lost in the haze');
  const ahead = mesh.geometry.index.getX(0);
  assert.equal(look(-1), 36);
  assert.notEqual(mesh.geometry.index.getX(0), ahead, 'the other one');
});
