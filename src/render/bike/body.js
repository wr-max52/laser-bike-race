// Smooth body parts for the riders, and the figure they are put together in.
//
// A shape is a surface: a function `at(u, v, lift, out)` that gives the point `u` of the way
// round and `v` of the way along, `lift` meters off the skin. Limbs, the trunk and helmets
// are all surfaces, so armour, panels, seams and lit piping are cut from the surface they
// sit on (`patch`, `strip`) and always fit it.
//
// Which way round is the same everywhere. On a trunk (running up): u = 0 is the right side,
// 0.25 the back, 0.5 the left, 0.75 the chest. On a leg or an arm (running down it): 0 is the
// outside, 0.25 the shin or the back of the hand, 0.75 the calf or the elbow. On a helmet: 0
// right, 0.25 the back, 0.75 the face, and v runs from under the chin to the crown.
//
// A part is plain numbers, { p, n, uv, t, i }: points, normals, texture place in meters, how
// far along each point is (0 to 1), and triangles. No browser is needed to build one.
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BLANK } from './kit.js';
import { WELD_SURFACES, weldedMaterial } from '../materials.js';
import { LOOK } from '../../config.js';

const TAU = Math.PI * 2;
const mix = (a, b, f) => a + (b - a) * f;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const smooth = (a, b, x) => { const f = clamp01((x - a) / (b - a)); return f * f * (3 - 2 * f); };
const unit = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= n; v[1] /= n; v[2] /= n; return v; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// A smooth curve through a list of numbers, `f` of the way along it.
function through(list, f) {
  const n = list.length - 1, x = clamp01(f) * n, i = Math.min(n - 1, Math.floor(x)), t = x - i;
  const b = list[i], c = list[i + 1], a = list[i - 1] ?? 2 * b - c, d = list[i + 2] ?? 2 * c - b;
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

// ---------- Surfaces ----------
// A tube along a curve. Each station is [x, y, z, half width, half depth, power]: `side` is
// the way its width runs, and `power` 2 is an oval, 3 and up goes boxy.
export function tube(stations, side = [1, 0, 0]) {
  const col = [0, 1, 2, 3, 4, 5].map((k) => stations.map((s) => s[k] ?? (k === 4 ? s[3] : 2)));
  let len = 0, wide = 0;
  for (let i = 1; i < stations.length; i++) len += Math.hypot(...[0, 1, 2].map((k) => stations[i][k] - stations[i - 1][k]));
  for (const s of stations) wide += (s[3] + (s[4] ?? s[3])) / 2 / stations.length;
  const T = [0, 0, 0];
  const at = (u, v, lift, out) => {
    const e = 0.02, v0 = Math.max(0, v - e), v1 = Math.min(1, v + e);
    for (let k = 0; k < 3; k++) T[k] = through(col[k], v1) - through(col[k], v0);
    unit(T);
    const d = dot(side, T), X = unit([side[0] - T[0] * d, side[1] - T[1] * d, side[2] - T[2] * d]), Z = cross(X, T);
    const a = u * TAU, c = Math.cos(a), s = Math.sin(a), pw = 2 / through(col[5], v);
    const w = Math.max(0, through(col[3], v)) + lift, h = Math.max(0, through(col[4], v)) + lift;
    const x = Math.sign(c) * Math.abs(c) ** pw * w, z = Math.sign(s) * Math.abs(s) ** pw * h;
    for (let k = 0; k < 3; k++) out[k] = through(col[k], v) + X[k] * x + Z[k] * z;
    return out;
  };
  return { at, round: wide * TAU, long: len };
}

// A ball, stretched, then pushed into shape by `mold(p, dir)`, which may move the point p
// (`dir` is the way it faces, each part -1 to 1). For helmets, heads, caps and packs.
export function globe(rx, ry, rz, mold = null, [cx, cy, cz] = [0, 0, 0]) {
  const at = (u, v, lift, out) => {
    const a = u * TAU, b = (clamp01(v) - 0.5) * Math.PI, dir = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
    out[0] = dir[0] * rx; out[1] = dir[1] * ry; out[2] = dir[2] * rz;
    if (mold) mold(out, dir);
    const n = lift ? unit([out[0] / (rx * rx), out[1] / (ry * ry), out[2] / (rz * rz)]) : dir;
    out[0] += n[0] * lift + cx; out[1] += n[1] * lift + cy; out[2] += n[2] * lift + cz;
    return out;
  };
  return { at, round: ((rx + rz) / 2) * TAU, long: ry * Math.PI };
}

// ---------- Cutting parts from a surface ----------
// A piece of a surface: `u` and `v` are how much of it, each [from, to], or a function of how
// far across the other way (0 to 1) for a piece with shaped edges. Straight off the skin it
// is a panel. With `lift` it stands off it, and with `rim` (meters) its edges roll over and
// down into the skin, which is what makes armour of it. `puff` swells the middle.
export function patch(S, { u = [0, 1], v = [0, 1], nu = 6, nv = 4, lift = 0, rim = 0, puff = 0, sink = 0.004 } = {}) {
  const U = typeof u === 'function' ? u : () => u, V = typeof v === 'function' ? v : () => v;
  const closed = typeof u !== 'function' && Math.abs(u[1] - u[0]) >= 0.9999;
  const place = (s, t, off, out) => { const a = U(t), b = V(s); return S.at(mix(a[0], a[1], s), mix(b[0], b[1], t), off, out); };
  const p0 = [0, 0, 0], p1 = [0, 0, 0], span = (dir) => {
    let sum = 0;
    for (let k = 0; k < 6; k++) { const a = k / 6, b = (k + 1) / 6; if (dir) { place(a, 0.5, 0, p0); place(b, 0.5, 0, p1); } else { place(0.5, a, 0, p0); place(0.5, b, 0, p1); } sum += Math.hypot(p0[0] - p1[0], p0[1] - p1[1], p0[2] - p1[2]); }
    return sum || 1;
  };
  const knots = (n, e) => {
    const out = [];
    if (!e) { for (let k = 0; k <= n; k++) out.push(k / n); return out; }
    if (n === 2) return [0, 0.5, 1];
    out.push(0);
    for (let k = 0; k <= n - 2; k++) out.push(mix(e, 1 - e, k / Math.max(1, n - 2)));
    out.push(1);
    return out;
  };
  const ss = knots(nu, rim && !closed ? Math.min(0.3, rim / span(true)) : 0), ts = knots(nv, rim ? Math.min(0.3, rim / span(false)) : 0);
  const offAt = (i, j) => {
    if (!rim && !puff) return lift;
    const edge = rim && (j === 0 || j === nv || (!closed && (i === 0 || i === nu)));
    if (edge) return -sink;
    const a = closed ? 1 : Math.sin(Math.PI * ss[i]), b = Math.sin(Math.PI * ts[j]);
    return lift + puff * Math.sqrt(Math.max(0, a * b));
  };
  const g = { p: [], n: [], uv: [], t: [], i: [] }, q = [0, 0, 0], du = [0, 0, 0], dv = [0, 0, 0], e = 0.004;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = ss[i], t = ts[j], a = U(t), b = V(s);
    place(s, t, offAt(i, j), q);
    g.p.push(q[0], q[1], q[2]);
    g.uv.push(mix(a[0], a[1], s) * S.round, mix(b[0], b[1], t) * S.long);
    g.t.push(t);
    if (rim || puff) { g.n.push(0, 0, 0); continue; }
    // Bare skin: measure the slope on either side, so neighbouring panels meet without a crease.
    const uu = mix(a[0], a[1], s), vv = mix(b[0], b[1], t), m = Math.max(0, Math.min(1, vv));
    const va = Math.max(0.0005, m - e), vb = Math.min(0.9995, m + e), um = Math.max(0.002, Math.min(0.998, m));
    S.at(uu - e, um, lift, p0); S.at(uu + e, um, lift, p1);
    for (let k = 0; k < 3; k++) du[k] = p1[k] - p0[k];
    S.at(uu, va, lift, p0); S.at(uu, vb, lift, p1);
    for (let k = 0; k < 3; k++) dv[k] = p1[k] - p0[k];
    g.n.push(...unit(cross(dv, du)));
  }
  const W = nu + 1, back = (U(0.5)[1] < U(0.5)[0]) !== (V(0.5)[1] < V(0.5)[0]);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    if (back) tri(g, a, b, c), tri(g, b, d, c); else tri(g, a, c, b), tri(g, b, c, d);
  }
  if (rim || puff) {
    average(g);
    if (closed) for (let j = 0; j <= nv; j++) join(g, j * W, j * W + nu);
  }
  return g;
}

// Leave out triangles squashed flat, such as those round the crown of a ball.
function tri(g, a, b, c) {
  const near = (x, y) => Math.abs(g.p[x * 3] - g.p[y * 3]) + Math.abs(g.p[x * 3 + 1] - g.p[y * 3 + 1]) + Math.abs(g.p[x * 3 + 2] - g.p[y * 3 + 2]) < 1e-5;
  if (!near(a, b) && !near(b, c) && !near(a, c)) g.i.push(a, b, c);
}
function average(g) {
  const { p, n, i } = g;
  n.length = p.length; n.fill(0);
  for (let k = 0; k < i.length; k += 3) {
    const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3];
    const f = cross([p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]]);
    for (const v of [a, b, c]) for (let m = 0; m < 3; m++) n[v + m] += f[m];
  }
  for (let k = 0; k < n.length; k += 3) { const v = unit([n[k], n[k + 1], n[k + 2]]); n[k] = v[0]; n[k + 1] = v[1]; n[k + 2] = v[2]; }
}
function join(g, a, b) {
  const v = unit([0, 1, 2].map((m) => g.n[a * 3 + m] + g.n[b * 3 + m]));
  for (let m = 0; m < 3; m++) g.n[a * 3 + m] = g.n[b * 3 + m] = v[m];
}

// A raised line drawn on a surface through the [u, v] places given: piping, seams, lit trim.
// `wide` in meters, `n` stretches along it.
export function strip(S, places, wide = 0.014, lift = 0.006, n = 8) {
  const us = places.map((q) => q[0]), vs = places.map((q) => q[1]);
  const g = { p: [], n: [], uv: [], t: [], i: [] }, a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], e = [0, 0, 0];
  for (let k = 0; k <= n; k++) {
    const f = k / n, at = (x, l, out) => S.at(through(us, x), through(vs, x), l, out);
    at(f, 0, a); at(f, 0.02, e);
    at(Math.max(0, f - 0.02), 0, b); at(Math.min(1, f + 0.02), 0, c);
    const N = unit([e[0] - a[0], e[1] - a[1], e[2] - a[2]]), B = unit(cross(N, [c[0] - b[0], c[1] - b[1], c[2] - b[2]]));
    // Tapers off at both ends.
    const w = (wide / 2) * Math.min(1, 0.25 + 4 * Math.min(f, 1 - f));
    for (const [x, y] of [[-w, -0.002], [0, lift], [w, -0.002]]) {
      for (let m = 0; m < 3; m++) { g.p.push(a[m] + B[m] * x + N[m] * y); g.n.push(N[m] + (B[m] * x) / w * 0.7); }
      g.uv.push(x, f); g.t.push(f);
    }
    for (let v = g.n.length - 9; v < g.n.length; v += 3) { const u = unit([g.n[v], g.n[v + 1], g.n[v + 2]]); g.n[v] = u[0]; g.n[v + 1] = u[1]; g.n[v + 2] = u[2]; }
  }
  for (let k = 0; k < n; k++) for (let s = 0; s < 2; s++) { const q = k * 3 + s; g.i.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
  return g;
}

// ---------- Whole parts ----------
export const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, nu = 10, nv = 6) => patch(globe(r * sx, r * sy, r * sz, null, [x, y, z]), { nu, nv });
// A cord through some points, from thickness r0 to r1, its ends closed. For feelers, hoses,
// hilts, horns, claws.
export function cord(pts, r0, r1 = r0, { sides = 6, n = 3 * (pts.length - 1), side = [1, 0, 0], flat = 1, tip = 0 } = {}) {
  const at = (f) => [0, 1, 2].map((k) => through(pts.map((p) => p[k]), f)), st = [];
  const m = pts.length > 2 ? pts.length * 2 - 1 : 1;
  for (let k = 0; k <= m; k++) { const f = k / m, r = mix(r0, r1, f); st.push([...at(f), r, r * flat]); }
  const S = tube(st, side), g = patch(S, { nu: sides, nv: n });
  return tip === null ? g : close(g, sides, n);
}
// Put a lid on each end of an open tube.
function close(g, nu, nv) {
  for (const j of [0, nv]) {
    const c = [0, 0, 0], at = g.p.length / 3, other = j ? j - 1 : 1, d = [0, 0, 0];
    for (let i = 0; i < nu; i++) for (let m = 0; m < 3; m++) { c[m] += g.p[(j * (nu + 1) + i) * 3 + m] / nu; d[m] += (g.p[(j * (nu + 1) + i) * 3 + m] - g.p[(other * (nu + 1) + i) * 3 + m]) / nu; }
    // The lid has points of its own, so its edge is crisp.
    unit(d);
    g.p.push(...c); g.n.push(...d); g.uv.push(0, 0); g.t.push(j / nv);
    for (let i = 0; i <= nu; i++) { const q = (j * (nu + 1) + i) * 3; g.p.push(g.p[q], g.p[q + 1], g.p[q + 2]); g.n.push(...d); g.uv.push(0, 0); g.t.push(j / nv); }
    for (let i = 0; i < nu; i++) { const a = at + 1 + i; if (j) tri(g, a, at, a + 1); else tri(g, a, a + 1, at); }
  }
  return g;
}
// A flat, tapering blade along a curve: feathers, fins, ribbons, swords, horns. `wide` is a
// list of half widths along it, `side` the way they run, `thick` the half thickness.
export function leaf(pts, wide, thick, side = [1, 0, 0], { nu = 6, nv = 5 } = {}) {
  const n = Math.max(pts.length, wide.length, 4), st = [];
  for (let k = 0; k < n; k++) {
    const f = k / (n - 1), w = Math.max(0.001, through(wide, f));
    st.push([0, 1, 2].map((m) => through(pts.map((p) => p[m]), f)).concat(w, Math.min(thick, w)));
  }
  return patch(tube(st, side), { nu, nv });
}
export const cone = (r, from, to, sides = 6) => cord([from, to], r, r * 0.06, { sides, n: 1, tip: null, side: Math.abs(to[0] - from[0]) > Math.abs(to[1] - from[1]) + Math.abs(to[2] - from[2]) ? [0, 1, 0] : [1, 0, 0] });
// A flat shape with rounded edges, cut from an outline of [z, y] points; it stands in the
// rider's side plane, `thick` meters thick, at `x`. The outline is a smooth curve through
// the points, except that one marked [z, y, 1] is a sharp corner.
export function fin(outline, thick, x = 0, bevel = 0.008, steps = 3) {
  const n = outline.length, first = Math.max(0, outline.findIndex((q) => q[2])), pts = [], runs = [];
  const loop = [...outline.slice(first), ...outline.slice(0, first), outline[first]];
  let run = [loop[0]];
  for (let k = 1; k <= n; k++) { run.push(loop[k]); if (loop[k][2] || k === n) { runs.push(run); run = [loop[k]]; } }
  for (const r of runs) {
    const m = (r.length - 1) * (r.length > 2 ? steps : 1);
    for (let k = 0; k < m; k++) pts.push(new THREE.Vector2(through(r.map((q) => q[0]), k / m), through(r.map((q) => q[1]), k / m)));
  }
  let geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: Math.max(0.001, thick - bevel * 2), bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 });
  geo.rotateY(-Math.PI / 2);
  geo.translate(thick / 2 - bevel + x, 0, 0);
  geo = toCreasedNormals(geo, 0.95);
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo, 1e-4);
  const p = [...geo.attributes.position.array], uv = [], t = [];
  for (let k = 0; k < p.length; k += 3) { uv.push(p[k + 2], p[k + 1]); t.push(0); }
  return { p, n: [...geo.attributes.normal.array], uv, t, i: [...geo.index.array] };
}

const M = new THREE.Matrix4(), V = new THREE.Vector3(), N3 = new THREE.Matrix3();
// The same part moved, turned or mirrored by a matrix.
export function moved(g, m) {
  const p = [], n = [];
  N3.getNormalMatrix(m);
  for (let k = 0; k < g.p.length; k += 3) {
    V.set(g.p[k], g.p[k + 1], g.p[k + 2]).applyMatrix4(m); p.push(V.x, V.y, V.z);
    V.set(g.n[k], g.n[k + 1], g.n[k + 2]).applyMatrix3(N3).normalize(); n.push(V.x, V.y, V.z);
  }
  let i = g.i;
  if (m.determinant() < 0) { i = []; for (let k = 0; k < g.i.length; k += 3) i.push(g.i[k], g.i[k + 2], g.i[k + 1]); }
  return { ...g, p, n, i };
}
const FLIP = new THREE.Matrix4().makeScale(-1, 1, 1);
export const turned = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

// ---------- The figure ----------
// Parts are hung on bones: `bone(name, parent, joint)` says where each turns. A riding
// figure becomes one mesh whose points follow the bones (a single draw however many there
// are); a loose one, for wrecks, is separate pieces hung on the joints it can fall by.
const SIDED = new Set(['arm', 'fore', 'hand', 'leg', 'shin', 'foot']);
export class Figure {
  constructor() { this.bones = []; this.parts = []; this.sided = new Set(SIDED); }
  bone(name, parent, joint) { this.bones.push({ name, parent, joint }); }
  // A bone on each side: `name`R as given and `name`L mirrored.
  bonePair(name, parent, [x, y, z]) {
    this.sided.add(name);
    const up = (s) => (this.sided.has(parent) ? parent + s : parent);
    this.bone(name + 'R', up('R'), [x, y, z]); this.bone(name + 'L', up('L'), [-x, y, z]);
  }
  index(name) { const i = this.bones.findIndex((b) => b.name === name); if (i < 0) throw new Error(`no bone called ${name}`); return i; }
  // `on` is a bone, or a chain of them for a part that bends from one to the next along its length.
  add(on, geo, paint, m = null) { this.parts.push({ on: [].concat(on), geo: m ? moved(geo, m) : geo, paint }); }
  // The part as made, on the right, and its mirror image on the left.
  pair(on, geo, paint, m = null) {
    const g = m ? moved(geo, m) : geo, names = (s) => [].concat(on).map((b) => (this.sided.has(b) ? b + s : b));
    this.add(names('R'), g, paint);
    this.add(names('L'), moved(g, FLIP), paint);
  }

  // One mesh that bends. `lit` is its material.
  weld(lit) {
    const { attributes, index, paints } = (this.points ??= this.gather());
    const g = new THREE.BufferGeometry();
    for (const [name, arr, size] of attributes) g.setAttribute(name, new THREE.BufferAttribute(arr.slice(), size));
    g.setIndex(new THREE.BufferAttribute(index.slice(), 1));
    const mesh = new THREE.SkinnedMesh(g, lit), bones = new Bones(this.bones.length);
    mesh.name = 'lit';
    mesh.userData.paints = paints; // which run of points wears which paint (applyFinish in looks.js)
    // The bones are worked out in the rider's own space, so far from the start of the track
    // they are as exact as at the start.
    mesh.bindMode = 'detached';
    mesh.bind(bones, new THREE.Matrix4());
    // Three would measure these point by point. A rider is never bigger than this.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0.1), 1.9);
    mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-1, 0, -1.4), new THREE.Vector3(1, 2.4, 1.9));
    g.addEventListener('dispose', () => bones.dispose());
    return mesh;
  }

  // Every solid part's numbers, end to end.
  gather() {
    const solid = this.parts.filter((q) => q.paint.kind !== 'glass');
    let nv = 0, ni = 0;
    for (const { geo } of solid) { nv += geo.p.length / 3; ni += geo.i.length; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), surf = new Float32Array(nv);
    const bone = new Uint8Array(nv * 4), weight = new Float32Array(nv * 4), idx = new Uint16Array(ni), paints = [];
    let a = 0, b = 0;
    for (const { on, geo, paint } of solid) {
      const n = geo.p.length / 3, bones = on.map((name) => this.index(name)), lamp = paint.kind === 'glow', gain = lamp ? LOOK.NEON.BIKE : 1;
      pos.set(geo.p, a * 3); nor.set(geo.n, a * 3); uv.set(geo.uv, a * 2);
      surf.fill(lamp ? LAMP : Math.max(0, WELD_SURFACES.indexOf(paint.surf)), a, a + n);
      for (let k = 0; k < n; k++) {
        const q = a + k;
        col[q * 3] = paint.c.r * gain; col[q * 3 + 1] = paint.c.g * gain; col[q * 3 + 2] = paint.c.b * gain;
        // Along a chain, each point is shared between the two bones it lies between.
        const f = Math.max(0, Math.min(bones.length - 1, geo.t[k] * bones.length - 0.5)), i = Math.min(bones.length - 1, Math.floor(f));
        const w = smooth(0, 1, f - i);
        bone[q * 4] = bones[i]; weight[q * 4] = 1 - w;
        bone[q * 4 + 1] = bones[Math.min(bones.length - 1, i + 1)]; weight[q * 4 + 1] = w;
      }
      for (let k = 0; k < geo.i.length; k++) idx[b + k] = geo.i[k] + a;
      paints.push({ name: paint.name, start: a, count: n });
      a += n; b += geo.i.length;
    }
    return {
      paints, index: idx,
      attributes: [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2], ['surf', surf, 1], ['skinIndex', bone, 4], ['skinWeight', weight, 4]],
    };
  }

  // The see-through parts, one mesh for each bone they are on. Points are in rider space.
  glass(material) {
    const by = new Map(), out = [];
    for (const { on, geo, paint } of this.parts) if (paint.kind === 'glass') by.set(on[0], [...(by.get(on[0]) || []), geo]);
    for (const [name, geos] of by) {
      const mesh = new THREE.Mesh(merged(geos), material);
      mesh.name = 'glass';
      mesh.matrixAutoUpdate = false;
      out.push({ mesh, bone: this.index(name) });
    }
    return out;
  }

  // Separate pieces: `hang(bone name)` gives the group a bone's parts go in, still in rider space.
  scatter(hang) {
    for (const { on, geo, paint } of this.parts) {
      let name = on[0], group = null;
      while (!(group = hang(name))) name = this.bones[this.index(name)].parent;
      const mesh = new THREE.Mesh(merged([geo]), BLANK);
      mesh.userData.paint = paint;
      group.add(mesh);
    }
  }
}
function merged(geos) {
  const g = new THREE.BufferGeometry(), p = [], n = [], idx = [];
  for (const q of geos) { const a = p.length / 3; for (const x of q.p) p.push(x); for (const x of q.n) n.push(x); for (const x of q.i) idx.push(x + a); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3));
  g.setIndex(idx);
  return g;
}

// A set of bone matrices that ride.js writes straight into, in place of three's own, which
// wants an object in the scene for every bone and walks them all each frame.
class Bones extends THREE.Skeleton {
  constructor(count) {
    super();
    const size = count > 16 ? 16 : 8; // four texels a bone
    this.boneMatrices = new Float32Array(size * size * 4);
    for (let i = 0; i < count; i++) M.identity().toArray(this.boneMatrices, i * 16);
    this.boneTexture = new THREE.DataTexture(this.boneMatrices, size, size, THREE.RGBAFormat, THREE.FloatType);
    this.boneTexture.needsUpdate = true;
  }
  update() {}
  dispose() { this.boneTexture.dispose(); } // it is made again by itself if drawn again
}

// ---------- What a rider is drawn with ----------
// The bike's own surfaces, plus lamps: neon in the same draw. A lamp's `surf` is a quarter
// past the last surface, which the shared shader rounds away and this one looks for. The
// edge of the body also catches a little of the sky (LOOK.RIDER.RIM), so a dark suit never
// melts into a dark deck.
const RIM = new THREE.Vector2(...LOOK.RIDER.RIM);
const LAMP = WELD_SURFACES.length - 1 + 0.25;
export function riderMaterial(mats, dress) {
  const m = weldedMaterial(mats.lit.userData.u.uDetail.value);
  m.userData.u.uRim = { value: RIM };
  dress(m);
  // The painted panels are the bike's: one shop finish does both.
  m.userData.u.uSurf.value[0] = mats.lit.userData.u.uSurf.value[0];
  m.userData.u.uPattern.value[0] = mats.lit.userData.u.uPattern.value[0];
  m.userData.weld = m.onBeforeCompile;
  m.onBeforeCompile = riderShader;
  return m;
}
function riderShader(shader) {
  this.userData.weld.call(this, shader);
  // Each point hangs on two bones at most, where three allows for four: half the reading.
  shader.vertexShader = shader.vertexShader
    .replace('#include <skinbase_vertex>', `#ifdef USE_SKINNING
      mat4 pull = getBoneMatrix(skinIndex.x) * skinWeight.x;
      if (skinWeight.y > 0.0) pull += getBoneMatrix(skinIndex.y) * skinWeight.y;
    #endif`)
    .replace('#include <skinnormal_vertex>', `#ifdef USE_SKINNING
      objectNormal = mat3(pull) * objectNormal;
    #endif`)
    .replace('#include <skinning_vertex>', `#ifdef USE_SKINNING
      transformed = (pull * vec4(transformed, 1.0)).xyz;
    #endif`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uRim;').replace('#include <opaque_fragment>', `
    float brink = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
    outgoingLight += (diffuseColor.rgb * uRim.x + uRim.y) * brink * brink * brink;
    if (fract(vSurf) > 0.1) outgoingLight = vColor.rgb;
    #include <opaque_fragment>`);
}
