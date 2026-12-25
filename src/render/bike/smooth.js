// Smooth forms for the machines: bodywork, pipes, turned metal, guards and blades. Each is a
// grid of points bent into shape, so its normals are worked out from the surface itself and
// it shades as one skin; a hard edge is where one grid stops and the next begins. Like the
// helpers in parts.js, each takes the group it goes in and a paint from the kit, and is
// welded with the rest. Unlike them, they bring their own texture coordinates, in meters:
// u runs along a part and v round it from its top, so scales and weave follow the form.
//
//   loft      bodywork: rounded cross-sections strung along the bike
//   sweep     pipes, tubes, horns, tails: a round section along a curve
//   turned    anything off a lathe: hubs, lamps, nozzles, tyres
//   sheet     thin curved panels: guards, wings, blades
//   wrap, stripe, band   paint and light laid on the skin of a loft or a sweep
//   rbox, cut, orb, torus   blocks and plates with rounded edges
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { part } from './parts.js';

const { sin, cos, abs, max, min, hypot, PI, sign } = Math;
const clamp = (x, a, b) => max(a, min(b, x));

// A smooth curve through rows of numbers, keyed by each row's first number. It never swings
// past the values it is given, so a body stays as thin or as wide as it is drawn.
export function through(rows) {
  const n = rows.length, m = max(...rows.map((r) => r.length));
  const full = rows.map((r) => Array.from({ length: m }, (_, i) => r[i] ?? 0));
  const slope = full.map((r, i) => r.map((_, c) => {
    const d = (a, b) => (full[b][c] - full[a][c]) / (full[b][0] - full[a][0] || 1e-9);
    if (n < 2) return 0;
    if (i === 0) return d(0, 1);
    if (i === n - 1) return d(n - 2, n - 1);
    const a = d(i - 1, i), b = d(i, i + 1);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  }));
  const out = new Array(m);
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > full[i + 1][0]) i++;
    if (n < 2) return full[0];
    const A = full[i], B = full[i + 1], h = B[0] - A[0] || 1e-9, t = clamp((x - A[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
    for (let c = 0; c < m; c++) {
      out[c] = A[c] * (2 * t3 - 3 * t2 + 1) + B[c] * (3 * t2 - 2 * t3) + h * (slope[i][c] * (t3 - 2 * t2 + t) + slope[i + 1][c] * (t3 - t2));
    }
    return out;
  };
}

// Of the places `ts` along a form, keep only those it takes to stay within `off` meters of it:
// a straight run needs no more than its two ends. `f(t)` gives the numbers that matter there.
function thin(ts, f, off) {
  const all = ts.map((t) => f(t)), keep = [0];
  for (let a = 0, c = 2; c <= ts.length; c++) {
    let bad = c === ts.length;
    for (let b = a + 1; b < c && !bad; b++) {
      const k = (ts[b] - ts[a]) / (ts[c] - ts[a]);
      bad = all[b].some((v, i) => abs(v - (all[a][i] + (all[c][i] - all[a][i]) * k)) > off);
    }
    if (bad) { a = c - 1; keep.push(a); }
  }
  return keep.map((i) => ts[i]);
}

// ---------- Grids ----------
// `at(i, j, out)` puts a point in `out`. The outside is on the right of the way i runs seen
// with j upward (dj x di); `flip` turns it round. `wrap` closes the grid along j: its last
// column lies on its first. `top` is the column texture v counts from.
const p3 = [0, 0, 0];
function grid(rows, cols, at, { flip = false, wrap = false, top = 0, uv = null } = {}) {
  const n = rows * cols, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), tex = new Float32Array(n * 2), idx = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { at(i, j, p3); pos.set(p3, (i * cols + j) * 3); }
  const dist = (a, b) => hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  const s = flip ? -1 : 1;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const jl = j > 0 ? j - 1 : wrap ? cols - 2 : 0, jr = j < cols - 1 ? j + 1 : wrap ? 1 : cols - 1;
    const a = (i * cols + jl) * 3, b = (i * cols + jr) * 3, c = (max(0, i - 1) * cols + j) * 3, d = (min(rows - 1, i + 1) * cols + j) * 3;
    const vx = pos[b] - pos[a], vy = pos[b + 1] - pos[a + 1], vz = pos[b + 2] - pos[a + 2];
    const ux = pos[d] - pos[c], uy = pos[d + 1] - pos[c + 1], uz = pos[d + 2] - pos[c + 2];
    const x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux, l = hypot(x, y, z);
    if (l > 1e-10) nor.set([(s * x) / l, (s * y) / l, (s * z) / l], (i * cols + j) * 3);
  }
  // Where a grid closes to a point its edges have no direction: take the ring beside it.
  for (const [i, k] of [[0, 1], [rows - 1, rows - 2]]) {
    if (rows < 2 || dist(i * cols, i * cols + (cols >> 1)) > 1e-6 || dist(i * cols, i * cols + (cols >> 2)) > 1e-6) continue;
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < cols - (wrap ? 1 : 0); j++) { const q = (k * cols + j) * 3; x += nor[q]; y += nor[q + 1]; z += nor[q + 2]; }
    const l = hypot(x, y, z) || 1;
    for (let j = 0; j < cols; j++) nor.set([x / l, y / l, z / l], (i * cols + j) * 3);
  }
  for (let j = 0; j < cols; j++) for (let i = 1, u = 0; i < rows; i++) tex[(i * cols + j) * 2] = u += dist(i * cols + top, (i - 1) * cols + top);
  for (let i = 0; i < rows; i++) {
    for (let j = 1, v = 0; j < cols; j++) tex[(i * cols + j) * 2 + 1] = v += dist(i * cols + j, i * cols + j - 1);
    const mid = tex[(i * cols + top) * 2 + 1];
    for (let j = 0; j < cols; j++) tex[(i * cols + j) * 2 + 1] -= mid;
  }
  if (uv) for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const k = (i * cols + j) * 2; uv(i, j, tex, k); }
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
    // Corners that lie on one another make no triangle.
    const tri = (p, q, r) => { if (dist(p, q) > 1e-6 && dist(q, r) > 1e-6 && dist(p, r) > 1e-6) idx.push(p, flip ? r : q, flip ? q : r); };
    tri(a, b, c); tri(b, d, c);
  }
  return { pos, nor, tex, idx };
}
// Put grids together as one part.
function fuse(parent, p, grids) {
  let n = 0, k = 0;
  for (const g of grids) { n += g.pos.length / 3; k += g.idx.length; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), tex = new Float32Array(n * 2), idx = new Uint16Array(k);
  let v = 0, e = 0;
  for (const g of grids) {
    pos.set(g.pos, v * 3); nor.set(g.nor, v * 3); tex.set(g.tex, v * 2);
    for (const i of g.idx) idx[e++] = i + v;
    v += g.pos.length / 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(tex, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.userData.meters = true;
  return part(parent, geo, p);
}
// A flat lid on a ring of points: `ring(j, out)`, facing `n`.
function lid(cols, ring, mid, n) {
  const g = grid(2, cols, (i, j, o) => { if (i) { o[0] = mid[0]; o[1] = mid[1]; o[2] = mid[2]; } else ring(j, o); });
  const out = (g.nor[0] * n[0] + g.nor[1] * n[1] + g.nor[2] * n[2]) >= 0 ? g : grid(2, cols, (i, j, o) => { if (i) { o[0] = mid[0]; o[1] = mid[1]; o[2] = mid[2]; } else ring(j, o); }, { flip: true });
  for (let i = 0; i < out.nor.length; i += 3) out.nor.set(n, i);
  return out;
}

// ---------- Bodywork ----------
// The outline of a cross-section at angle `a` (0 right, half pi up): a softened rectangle.
// `n` is how square it is (2 an ellipse, 5 nearly a box), `tuck` pulls its underside in and
// `peak` its top.
function outlineAt(a, w, up, dn, n, tuck, peak, o) {
  const c = cos(a), s = sin(a), e = 2 / n, y = sign(s) * abs(s) ** e;
  o[0] = w * sign(c) * abs(c) ** e * (1 - (y < 0 ? tuck * -y : peak * y));
  o[1] = y * (y > 0 ? up : dn);
}
// Bodywork strung along the bike. Each row is one cross-section, front (most negative z)
// first: [z, top, bottom, half-width, n = 2.5, tuck, peak, waist = 0.55], where `waist` is
// how far up its widest point is. `caps` are how far the rounded ends bulge past the first
// and last rows, in meters; 0 cuts the end off flat.
export function loft(parent, p, rows, { steps = 2, around = 16, caps = [0.03, 0.03], x = 0 } = {}) {
  const f = through(rows.map(([z, t, b, w, n = 2.5, tuck = 0, peak = 0, waist = 0.55]) => [z, t, b, w, n, tuck, peak, waist]));
  const z0 = rows[0][0], z1 = rows[rows.length - 1][0], stations = [], o = [0, 0];
  const point = (z, a, k, dz, out) => {
    const [, t, b, w, n, tuck, peak, waist] = f(clamp(z, z0, z1)), y = b + (t - b) * waist;
    outlineAt(a, w * k, (t - y) * k, (y - b) * k, n, tuck, peak, o);
    out[0] = x + o[0]; out[1] = y + o[1]; out[2] = z + dz;
  };
  const round = [0.45, 1, PI / 2];
  if (caps[0]) for (const r of [...round].reverse()) stations.push([z0, max(0, cos(r)), -caps[0] * sin(r)]);
  const zs = [];
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < steps; k++) zs.push(rows[i][0] + ((rows[i + 1][0] - rows[i][0]) * k) / steps);
  for (const z of thin([...zs, z1], (q) => f(q).slice(1, 4), 0.003)) stations.push([z, 1, 0]);
  if (caps[1]) for (const r of round) stations.push([z1, max(0, cos(r)), caps[1] * sin(r)]);
  const cols = around + 1, angle = (j) => -PI / 2 + ((j % around) * 2 * PI) / around;
  const grids = [grid(stations.length, cols, (i, j, q) => point(stations[i][0], angle(j), stations[i][1], stations[i][2], q), { wrap: true, top: around / 2 })];
  const mid = [0, 0, 0];
  if (!caps[0]) { point(z0, 0, 0, 0, mid); grids.push(lid(cols, (j, q) => point(z0, angle(j), 1, 0, q), [...mid], [0, 0, -1])); }
  if (!caps[1]) { point(z1, 0, 0, 0, mid); grids.push(lid(cols, (j, q) => point(z1, angle(j), 1, 0, q), [...mid], [0, 0, 1])); }
  const m = fuse(parent, p, grids);
  // Where a spot on the skin is: `t` is z, `a` the angle from the top, + to the right.
  m.userData.skin = {
    at: (t, a, out) => point(t, PI / 2 - a, 1, 0, out),
    // The angle from the top at which the flank stands `y` high.
    level(z, y) {
      let lo = 0, hi = PI;
      for (let i = 0; i < 22; i++) { const a = (lo + hi) / 2; point(z, PI / 2 - a, 1, 0, p3); if (p3[1] > y) lo = a; else hi = a; }
      return (lo + hi) / 2;
    },
  };
  return m;
}

// ---------- Tubes ----------
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
// A round section run along a smooth curve through `path` ([x, y, z] each). `radii` is one
// number or a row of them spread along it, each r or [across, tall]. `ends` rounds them
// ('round'), closes them flat ('flat') or leaves them open. `n` squares the section.
export function sweep(parent, p, path, radii, { sides = 7, steps = 3, ends = 'round', n = 2, hard = false } = {}) {
  const pts = path.map(v3), last = path.length - 1;
  const curve = last > 1 && !hard ? new THREE.CatmullRomCurve3(pts, false, 'centripetal') : null;
  const list = Array.isArray(radii) ? radii : [radii, radii];
  const size = through(list.map((r, i) => (Array.isArray(r) ? [i / (list.length - 1), r[0], r[1]] : [i / (list.length - 1), r, r])));
  const spot = (t, out) => {
    if (curve) return curve.getPoint(t, out);
    const i = min(last - 1, Math.floor(t * last)), k = t * last - i;
    return out.copy(pts[i]).lerp(pts[i + 1], k);
  };
  const count = last === 1 && list.length === 2 ? 1 : max(last * steps, (list.length - 1) * 2);
  const P = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
  const o = [0, 0];
  // The way its section lies is measured against one axis the whole way, so it never twists:
  // across the bike, unless the tube runs that way itself.
  let ref = X;
  const most = { x: 0, y: 0, z: 0 };
  for (let i = 0; i <= 24; i++) {
    if (curve) curve.getTangent(clamp(i / 24, 1e-3, 1 - 1e-3), T); else T.copy(pts[min(last, 1 + Math.floor((i / 25) * last))]).sub(pts[Math.floor((i / 25) * last)]).normalize();
    for (const c of ['x', 'y', 'z']) most[c] = max(most[c], abs(T[c]));
  }
  if (most.x > 0.9) ref = most.z <= most.y ? Z : new THREE.Vector3(0, 1, 0);
  // Everything about the tube at t: where its middle is and which way its section lies.
  const frame = (t) => {
    spot(t, P);
    if (curve) curve.getTangent(clamp(t, 1e-3, 1 - 1e-3), T); else { const i = min(last - 1, Math.floor(t * last)); T.copy(pts[i + 1]).sub(pts[i]).normalize(); }
    S.copy(ref).addScaledVector(T, -ref.dot(T)).normalize();
    U.crossVectors(T, S);
  };
  const point = (t, a, k, d, out) => {
    frame(t);
    const [, rx, ry] = size(t);
    outlineAt(a, rx * k, ry * k, ry * k, n, 0, 0, o);
    A.copy(P).addScaledVector(S, o[0]).addScaledVector(U, o[1]).addScaledVector(T, d * min(rx, ry));
    out[0] = A.x; out[1] = A.y; out[2] = A.z;
  };
  const stations = [], round = sides > 9 ? [0.5, 1.05, PI / 2] : [0.8, PI / 2];
  if (ends === 'round') for (const r of [...round].reverse()) stations.push([0, max(0, cos(r)), -sin(r)]);
  const ts = thin(Array.from({ length: count + 1 }, (_, i) => i / count), (t) => { spot(t, P); const q = size(t); return [P.x, P.y, P.z, q[1], q[2]]; }, 0.0022);
  for (const t of ts) stations.push([t, 1, 0]);
  if (ends === 'round') for (const r of round) stations.push([1, max(0, cos(r)), sin(r)]);
  const cols = sides + 1, angle = (j) => -PI / 2 + ((j % sides) * 2 * PI) / sides;
  const grids = [grid(stations.length, cols, (i, j, q) => point(stations[i][0], angle(j), stations[i][1], stations[i][2], q), { wrap: true, top: sides >> 1 })];
  if (ends === 'flat') for (const t of [0, 1]) {
    frame(t);
    const s = t ? 1 : -1;
    grids.push(lid(cols, (j, q) => point(t, angle(j), 1, 0, q), [P.x, P.y, P.z], [T.x * s, T.y * s, T.z * s]));
  }
  const m = fuse(parent, p, grids);
  m.userData.skin = { at: (t, a, out) => point(t, PI / 2 - a, 1, 0, out) };
  return m;
}
// Points along part of a circle standing in the bike's side plane, for a sweep. Angles run
// from 0 (forward) through half pi (up) to pi (back), as in `arc`.
export const curved = (R, y, z, from, to, x = 0, n = 7) => Array.from({ length: n }, (_, i) => { const a = from + ((to - from) * i) / (n - 1); return [x, y + R * sin(a), z - R * cos(a)]; });

// ---------- Turned metal ----------
// A profile spun round an axis. `prof` is [radius, distance along] each; the outside is on
// the left as it is walked, so run it from the back of the middle, out, forward along the
// side and in again. Corners sharper than about 35 degrees stay sharp.
const CREASE = 0.6;
export function turned(parent, p, prof, { at = [0, 0, 0], dir = [0, 0, 1], segs = 20, from = 0, tread = 0 } = {}) {
  const T = v3(dir).normalize(), S = new THREE.Vector3(), U = new THREE.Vector3(), O = v3(at);
  S.set(1, 0, 0); if (abs(T.x) > 0.85) S.set(0, 0, 1);
  S.addScaledVector(T, -S.dot(T)).normalize();
  U.crossVectors(T, S);
  const runs = [[0]];
  for (let i = 1; i < prof.length; i++) {
    runs[runs.length - 1].push(i);
    if (i === prof.length - 1) break;
    const a = Math.atan2(prof[i][1] - prof[i - 1][1], prof[i][0] - prof[i - 1][0]), b = Math.atan2(prof[i + 1][1] - prof[i][1], prof[i + 1][0] - prof[i][0]);
    let turn = abs(b - a); if (turn > PI) turn = 2 * PI - turn;
    if (turn > CREASE) runs.push([i]);
  }
  // A tyre's tread has to meet itself after a whole turn, with u at 0 on the middle line.
  const big = max(...prof.map((q) => q[0])), whole = tread ? max(1, Math.round((big * 2 * PI) / tread)) * tread : 0;
  let along = 0;
  const run = [0]; for (let i = 1; i < prof.length; i++) run.push(along += hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const uv = tread ? (r) => (i, j, tex, k) => { tex[k] = run[r[i]] - along / 2; tex[k + 1] = (whole * j) / segs; } : () => null;
  return fuse(parent, p, runs.map((r) => grid(r.length, segs + 1, (i, j, q) => {
    const a = from + ((j % segs) * 2 * PI) / segs, [rad, d] = prof[r[i]], c = cos(a) * rad, s = sin(a) * rad;
    q[0] = O.x + S.x * c + U.x * s + T.x * d; q[1] = O.y + S.y * c + U.y * s + T.y * d; q[2] = O.z + S.z * c + U.z * s + T.z * d;
  }, { wrap: true, uv: uv(r) })));
}
// A plain disc or ring facing along `dir`.
export const disc = (parent, p, r0, r1, at, dir, segs = 20) => turned(parent, p, [[r1, 0], [r0, 0]], { at, dir, segs });

// ---------- Thin curved panels ----------
// `f(u, v, out)` is the middle of the panel, u and v 0 to 1. It is `thick` in the middle and
// thins to nothing at its edges (at the sides only, with `butt`), so every edge is a clean line.
export function sheet(parent, p, f, { rows = 8, cols = 4, thick = 0.03, butt = false } = {}) {
  const mid = grid(rows + 1, cols + 1, (i, j, o) => f(i / rows, j / cols, o));
  const side = (s) => grid(rows + 1, cols + 1, (i, j, o) => {
    const k = (i * (cols + 1) + j) * 3, v = (2 * j) / cols - 1, u = (2 * i) / rows - 1;
    const t = (s * thick * 0.5) * Math.sqrt(max(0, 1 - v * v)) * (butt ? 1 : Math.sqrt(max(0, 1 - u ** 6)));
    o[0] = mid.pos[k] + mid.nor[k] * t; o[1] = mid.pos[k + 1] + mid.nor[k + 1] * t; o[2] = mid.pos[k + 2] + mid.nor[k + 2] * t;
  }, { flip: s < 0, top: cols >> 1 });
  return fuse(parent, p, [side(1), side(-1)]);
}
// A panel between two curves, each a row of points. `bow` pushes its middle out sideways.
export function blade(parent, p, a, b, { rows = 8, cols = 4, thick = 0.03, bow = 0, butt = false } = {}) {
  const line = (pts) => (pts.length > 2 ? new THREE.CatmullRomCurve3(pts.map(v3), false, 'centripetal') : new THREE.LineCurve3(v3(pts[0]), v3(pts[1])));
  const A = line(a), B = line(b), P = new THREE.Vector3(), Q = new THREE.Vector3(), R = new THREE.Vector3(), N = new THREE.Vector3();
  A.getPoint(0.5, P); B.getPoint(0.5, Q); A.getTangent(0.5, R);
  N.subVectors(Q, P).cross(R).normalize();
  return sheet(parent, p, (u, v, o) => {
    A.getPoint(u, P); B.getPoint(u, Q);
    P.lerp(Q, v).addScaledVector(N, bow * 4 * v * (1 - v));
    o[0] = P.x; o[1] = P.y; o[2] = P.z;
  }, { rows, cols, thick, butt });
}
// A mudguard: a shell over part of a wheel, wrapping `drop` meters down its sides. Angles as
// in `curved`; `tip` is how narrow it gets at each end, as a share of its width.
export function guard(parent, p, { R, w, y, z, from, to, drop = 0.05, thick = 0.025, tip = [0.6, 0.6], x = 0, rows = 14, cols = 6 }) {
  return sheet(parent, p, (u, v, o) => {
    const a = from + (to - from) * u, s = 2 * v - 1, e = u < 0.5 ? tip[0] : tip[1], k = e + (1 - e) * Math.sqrt(max(0, 1 - abs(2 * u - 1) ** 3));
    const r = R - drop * k * abs(s) ** 2.6;
    o[0] = x - s * (w / 2) * k * (1 - 0.06 * s * s); o[1] = y + r * sin(a); o[2] = z - r * cos(a);
  }, { rows, cols, thick });
}

// ---------- Laid on the skin ----------
// These follow the surface of a loft or a sweep, standing `off` meters clear of it. In all
// of them `t` is z on a loft and 0 to 1 along a sweep, and angles are from the top, in
// radians, + to the right.
const e1 = [0, 0, 0], e2 = [0, 0, 0], e0 = [0, 0, 0];
function lift(skin, t, a, off, out) {
  const h = 1e-3;
  skin.at(t, a, e0); skin.at(t, a + 0.02, e1); skin.at(t + h, a, e2);
  const ax = e1[0] - e0[0], ay = e1[1] - e0[1], az = e1[2] - e0[2], bx = e2[0] - e0[0], by = e2[1] - e0[1], bz = e2[2] - e0[2];
  let x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax;
  const l = hypot(x, y, z) || 1;
  out[0] = e0[0] + (x / l) * off; out[1] = e0[1] + (y / l) * off; out[2] = e0[2] + (z / l) * off;
}
// A panel of another paint. Each row is [t, from angle, to angle]; it runs smoothly from row
// to row. `both` lays it on both flanks.
export function wrap(parent, m, p, rows, { off = 0.005, steps = 3, across = 6, both = false } = {}) {
  const f = through(rows), t0 = rows[0][0], n = (rows.length - 1) * steps, sides = both ? [1, -1] : [1];
  const spot = (i) => { const q = Math.floor(i / steps), k = (i % steps) / steps; return q >= rows.length - 1 ? rows[rows.length - 1][0] : rows[q][0] + (rows[q + 1][0] - rows[q][0]) * k; };
  return fuse(parent, p, sides.map((s) => grid(n + 1, across + 1, (i, j, o) => {
    const t = spot(i), [, a, b] = f(t0 + (t - t0));
    lift(m.userData.skin, t, s * (b + ((a - b) * j) / across), off, o);
  }, { flip: s < 0, top: across >> 1 })));
}
// A line of light or a groove run along both flanks of a loft through [z, y] points.
export function stripe(parent, m, p, pts, width = 0.02, { off = 0.006, steps = 4, both = true } = {}) {
  const skin = m.userData.skin, line = new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(0, y, z)), false, 'centripetal');
  const n = (pts.length - 1) * (pts.length > 2 ? steps : 3), P = new THREE.Vector3(), T = new THREE.Vector3();
  const one = (s) => grid(n + 1, 2, (i, j, o) => {
    const u = i / n, k = (j ? 0.5 : -0.5) * width;
    line.getPoint(u, P); line.getTangent(clamp(u, 0.001, 0.999), T);
    const z = P.z - T.y * k, y = P.y + T.z * k;
    lift(skin, z, s * skin.level(z, y), off, o);
  }, { flip: s < 0 });
  return fuse(parent, p, both ? [one(1), one(-1)] : [one(both === 0 ? -1 : 1)]);
}
// A ring round a loft or a sweep between t0 and t1.
export const belt = (parent, m, p, t0, t1, { off = 0.005, around = 16, half = PI } = {}) =>
  wrap(parent, m, p, [[t0, -half, half], [t1, -half, half]], { off, steps: 1, across: around });

// A racing number on both flanks, drawn with a round pen. (z, y) is its middle; with no
// loft given it is laid flat, x meters out.
const STROKES = {
  1: [[[-0.22, 0.3], [0.08, 0.5], [0.08, -0.5]]],
  2: [[[-0.28, 0.28], [-0.1, 0.5], [0.2, 0.44], [0.26, 0.2], [0.0, -0.12], [-0.28, -0.48]], [[-0.3, -0.48], [0.3, -0.48]]],
  3: [[[-0.26, 0.4], [0.0, 0.5], [0.26, 0.3], [0.04, 0.04], [0.28, -0.24], [0.0, -0.5], [-0.28, -0.38]]],
  4: [[[0.12, -0.5], [0.12, 0.5], [-0.3, -0.18]], [[-0.3, -0.18], [0.32, -0.18]]],
  5: [[[0.26, 0.48], [-0.22, 0.48]], [[-0.22, 0.48], [-0.24, 0.06]], [[-0.24, 0.06], [0.08, 0.14], [0.28, -0.16], [0.06, -0.48], [-0.28, -0.4]]],
  6: [[[0.2, 0.48], [-0.14, 0.24], [-0.28, -0.14], [-0.08, -0.48], [0.22, -0.36], [0.22, -0.06], [-0.02, 0.06], [-0.24, -0.1]]],
  7: [[[-0.28, 0.48], [0.28, 0.48]], [[0.28, 0.48], [0.02, 0.0], [-0.08, -0.5]]],
  8: [[[0.0, 0.03], [-0.24, 0.24], [0.0, 0.5], [0.24, 0.24], [0.0, 0.03], [-0.28, -0.24], [0.0, -0.5], [0.28, -0.24], [0.0, 0.03]]],
};
export function numeral(parent, p, n, size, z, y, { on = null, x = 0, pen = 0.15 } = {}) {
  const skin = on?.userData.skin, grids = [];
  for (const s of [1, -1]) for (const stroke of STROKES[n]) {
    const sharp = stroke.length < 4;
    const pts = stroke.map(([a, b]) => new THREE.Vector3(a * size, b * size, 0));
    const line = sharp ? null : new THREE.CatmullRomCurve3(pts, false, 'centripetal'), P = new THREE.Vector3(), T = new THREE.Vector3();
    const cuts = sharp ? pts.slice(1).map((q, i) => [pts[i], q]) : [null];
    for (const cut of cuts) {
      const m = cut ? 2 : (pts.length - 1) * 4;
      grids.push(grid(m + 1, 2, (i, j, o) => {
        const u = i / m;
        if (cut) { T.copy(cut[1]).sub(cut[0]).normalize(); P.copy(cut[0]).lerp(cut[1], u).addScaledVector(T, (u - 0.5) * pen * size); } else { line.getPoint(u, P); line.getTangent(u, T); }
        const k = (j ? 0.5 : -0.5) * pen * size, a = P.x - T.y * k, b = P.y + T.x * k;
        // Read from the right the front of the bike is on the right, from the left on the left.
        const zz = z - s * a, yy = y + b;
        if (skin) lift(skin, zz, s * skin.level(zz, yy), 0.007, o); else { o[0] = s * x; o[1] = yy; o[2] = zz; }
      }, { flip: true }));
    }
  }
  return fuse(parent, p, grids);
}

// ---------- Blocks and plates ----------
export function rbox(parent, p, w, h, d, x, y, z, { rx = 0, ry = 0, rz = 0, r = 0.02, fine = 1 } = {}) {
  const m = part(parent, new RoundedBoxGeometry(w, h, d, fine, min(r, w / 2.01, h / 2.01, d / 2.01)), p);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}
// Cut the corners off an outline, twice over, so it comes out rounded. A point with a third
// number set stays a sharp corner.
function soften(pts, times) {
  for (let k = 0; k < times; k++) {
    pts = pts.flatMap((b, i) => {
      if (b[2]) return [b];
      const a = pts[(i + pts.length - 1) % pts.length], c = pts[(i + 1) % pts.length], q = 0.25;
      return [[b[0] + (a[0] - b[0]) * q, b[1] + (a[1] - b[1]) * q], [b[0] + (c[0] - b[0]) * q, b[1] + (c[1] - b[1]) * q]];
    });
  }
  return pts;
}
// A plate cut from an outline, with rounded corners and an eased edge. In the side plane
// (points [z, y], centred on `x`) or, with `flat`, in its own XY plane for the caller to place.
export function cut(parent, p, outline, thick, { x = 0, soft = 2, bevel = 0.01, flat = false, holes = [] } = {}) {
  const shape = new THREE.Shape(soften(outline, soft).map(([a, b]) => new THREE.Vector2(a, b)));
  for (const h of holes) shape.holes.push(new THREE.Path(soften(h, soft).map(([a, b]) => new THREE.Vector2(a, b))));
  const t = max(0.001, thick - bevel * 2);
  let g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, -t / 2);
  if (!flat) { g.rotateY(-PI / 2); g.translate(x, 0, 0); }
  g = toCreasedNormals(g, 0.75);
  return part(parent, g, p);
}
export function orb(parent, p, r, x, y, z, { sx = 1, sy = 1, sz = 1, w = 12, h = 8 } = {}) {
  const m = part(parent, new THREE.SphereGeometry(r, w, h), p);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}
export function torus(parent, p, R, r, at, dir = [1, 0, 0], { segs = 28, sides = 6, arc = 2 * PI, turn = 0 } = {}) {
  const m = part(parent, new THREE.TorusGeometry(R, r, sides, segs, arc), p);
  m.position.set(...at);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v3(dir).normalize());
  m.rotateZ(turn);
  return m;
}
