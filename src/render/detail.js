// Level of detail: far away a shape is drawn with fewer triangles, from the moment what is
// left out is smaller than about a pixel. That is worked out from how big a meter is on
// the screen, so it holds for any screen, lens or camera, and nothing is seen to change.
//
// The lighter versions share the shape's own points and only list fewer triangles, all in
// one index, so stepping between them costs nothing: no new mesh, no upload, no draw.
import * as THREE from 'three';
import { LOOK } from '../config.js';

const D = LOOK.DETAIL;

// What is drawn first among solid things. Bikes stand in front of the road and the road in
// front of the scenery, and what is hidden behind something already drawn costs nothing. The
// rest of the solid scene has 0, and the sky, behind everything, comes last (sky.js).
export const ORDER = { BIKE: -2, TRACK: -1 };

// ---------- How far is far ----------
// Set by the quality step (`setDetail`): how many pixels may be missing.
let slack = D.PIXELS;
export const setDetail = (pixels = D.PIXELS) => { slack = pixels; };
// How far from the camera something `size` meters across is as small as the slack.
export function tooSmall(size, camera, tall) {
  return Math.max(D.NEAR, (size * tall * 0.5 * camera.projectionMatrix.elements[5]) / slack);
}
// How many pixels tall the picture being drawn is.
export const tallOf = (renderer) => renderer.getRenderTarget()?.height ?? renderer.domElement.height;

// ---------- Fewer triangles ----------
// The triangles left when every point within the same small box (`cell` meters across),
// facing much the same way, is taken for one point. Points on a lamp stay as they are:
// a rider's lamps are thin, and are what shows from far off.
export function lighter(geo, cell, sided = true) {
  const p = geo.attributes.position.array, n = geo.attributes.normal?.array, surf = geo.attributes.surf?.array, ix = geo.index.array, count = p.length / 3;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const { x: x0, y: y0, z: z0 } = geo.boundingBox.min, nx = Math.ceil((geo.boundingBox.max.x - x0) / cell) + 1, ny = Math.ceil((geo.boundingBox.max.y - y0) / cell) + 1;
  const of = new Int32Array(count), seen = new Map(), sum = [];
  for (let i = 0, k = 0; i < count; i++, k += 3) {
    const s = surf ? surf[i] : 0;
    if (s % 1) { of[i] = -1; continue; }
    // Which of six ways it faces, so the two sides of a thin panel stay apart.
    let way = 0;
    if (n && sided) { const a = Math.abs(n[k]), b = Math.abs(n[k + 1]), c = Math.abs(n[k + 2]); way = a >= b && a >= c ? (n[k] < 0 ? 0 : 1) : b >= c ? (n[k + 1] < 0 ? 2 : 3) : n[k + 2] < 0 ? 4 : 5; }
    const key = ((((Math.floor((p[k + 2] - z0) / cell) * ny + Math.floor((p[k + 1] - y0) / cell)) * nx + Math.floor((p[k] - x0) / cell)) * 6 + way) * 8) + s;
    let c = seen.get(key);
    if (c === undefined) { seen.set(key, (c = sum.length / 4)); sum.push(0, 0, 0, 0); }
    of[i] = c;
    sum[c * 4] += p[k]; sum[c * 4 + 1] += p[k + 1]; sum[c * 4 + 2] += p[k + 2]; sum[c * 4 + 3]++;
  }
  // The one nearest their middle stands for them all.
  const best = new Int32Array(sum.length / 4), miss = new Float32Array(best.length).fill(Infinity);
  for (let i = 0, k = 0; i < count; i++, k += 3) {
    const c = of[i], q = c * 4;
    if (c < 0) continue;
    const w = sum[q + 3], d = (p[k] - sum[q] / w) ** 2 + (p[k + 1] - sum[q + 1] / w) ** 2 + (p[k + 2] - sum[q + 2] / w) ** 2;
    if (d < miss[c]) { miss[c] = d; best[c] = i; }
  }
  const out = [], drawn = new Set(), at = (i) => (of[i] < 0 ? i : best[of[i]]);
  for (let t = 0; t < ix.length; t += 3) {
    const a = at(ix[t]), b = at(ix[t + 1]), c = at(ix[t + 2]);
    if (a === b || b === c || a === c) continue;
    // Many small triangles end up as the same one: once is enough.
    const m = Math.min(a, b, c), key = m === a ? (a * count + b) * count + c : m === b ? (b * count + c) * count + a : (c * count + a) * count + b;
    if (drawn.has(key)) continue;
    drawn.add(key);
    out.push(a, b, c);
  }
  return out;
}

// ---------- Choosing ----------
// Puts lighter lists of triangles after a geometry's own: `lists` are [{ cell, index }],
// from fine to coarse.
export function addLevels(geo, lists) {
  const own = geo.index.array, levels = [{ start: 0, count: own.length, cell: 0 }];
  let at = own.length;
  for (const { cell, index } of lists) { levels.push({ start: at, count: index.length, cell }); at += index.length; }
  const all = new own.constructor(at);
  all.set(own);
  lists.forEach(({ index }, i) => all.set(index, levels[i + 1].start));
  geo.setIndex(new THREE.BufferAttribute(all, 1));
  if (!geo.boundingSphere) geo.computeBoundingSphere(); // pickLevel measures from it
  geo.userData.levels = levels;
  geo.setDrawRange(0, own.length);
  return geo;
}

// Which of a geometry's levels to draw `away` meters off. `now` is the one drawn last: it
// takes going a little past the line to change, so nothing flickers on it.
export function levelAt(levels, away, now, camera, tall) {
  let i = 0;
  while (i + 1 < levels.length && away > tooSmall(levels[i + 1].cell, camera, tall) * (i + 1 > now ? 1 + D.STICK : 1)) i++;
  return i;
}

const at = new THREE.Vector3(), eye = new THREE.Vector3();
// For a mesh's onBeforeRender: works for whatever camera is drawing it, and not at all
// when it is out of view.
export function pickLevel(renderer, scene, camera, geometry) {
  const { levels } = geometry.userData, ball = this.boundingSphere || geometry.boundingSphere;
  const away = at.copy(ball.center).applyMatrix4(this.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)) - (this.userData.wide ?? 0);
  const i = (this.userData.level = levelAt(levels, away, this.userData.level ?? 0, camera, tallOf(renderer)));
  geometry.setDrawRange(levels[i].start, levels[i].count);
}

// Was a mesh last drawn from so far that it is down to its lightest?
export const isFar = (mesh) => !!mesh?.userData.level && mesh.userData.level === mesh.geometry.userData.levels.length - 1;

// ---------- Bikes ----------
// Gives every lit part of a bike and its rider its lighter versions. Two bikes of one
// design are made of the same points, so each design is worked out once.
const known = new Map();
export function lightenBike(model, loose = false) {
  let part = 0;
  model.root.traverse((o) => {
    if (o.isMesh && !o.material.transparent) o.renderOrder = ORDER.BIKE;
    if (o.name !== 'lit' || !o.geometry.index) return;
    const key = `${model.design}|${loose}|${part++}`, count = o.geometry.index.count;
    let lists = known.get(key);
    if (!lists) {
      lists = [];
      let last = count;
      for (const cell of D.BIKE) {
        const index = lighter(o.geometry, cell, cell < 0.05);
        if (index.length < last * 0.8) { lists.push({ cell, index }); last = index.length; }
      }
      known.set(key, lists);
    }
    addLevels(o.geometry, lists);
    o.onBeforeRender = pickLevel;
  });
  return model;
}
