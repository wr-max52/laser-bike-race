// The thrown rider: a real jointed body. Ten rigid parts (torso, head, upper and lower
// arms and legs), each with its own weight, place and speed, held together at the
// joints. Every part feels gravity and the air, hits the deck on its own and drags the
// rest along, so nothing here is a posed animation: a caught foot swings the whole body.
// On top of that the muscles kick and windmill while the rider is awake and in the air,
// and every hard knock takes some of that out of them until they are limp.
//
// Looks only, and no graphics library needed, so it can be tested on its own.
//
// The method is position based dynamics with small steps (Müller et al., "Detailed
// Rigid Body Simulation with Extended Position Based Dynamics"): move every part
// freely, push the parts back to where the joints and the deck allow, then read each
// part's new speed off how far it really moved.
//
// Lengths are in the same directions as a piece in tumble.js: x across the deck from
// the bottom of the pipe, y up off it, z back down the track (so s = s0 - z).
// Every part has its own axes: y up along the bone (away from the hand, foot or hips), x to
// the rider's right, z out of their back. Standing to attention, all ten agree.
import { WRECKS } from '../config.js';
import { airKeep, lineAt } from './tumble.js';
import { touchArc } from './hull.js';

// ---------- Small vector and turn helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a) => { const n = Math.hypot(a[0], a[1], a[2]); return n > 1e-9 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0]; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
export function rotate(q, v) {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
const about = (axis, a) => { const s = Math.sin(a / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]; };
// A turn as one vector: the axis, as long as the angle.
function turnOf(q) {
  const k = q[3] < 0 ? -1 : 1, n = Math.hypot(q[0], q[1], q[2]);
  if (n < 1e-9) return [0, 0, 0];
  return scale([q[0], q[1], q[2]], (k * 2 * Math.atan2(n, k * q[3])) / n);
}
// The turn that takes standard axes to these three.
function fromAxes(x, y, z) {
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2];
  const t = m00 + m11 + m22;
  let q;
  if (t > 0) q = [m21 - m12, m02 - m20, m10 - m01, 1 + t];
  else if (m00 > m11 && m00 > m22) q = [1 + m00 - m11 - m22, m01 + m10, m02 + m20, m21 - m12];
  else if (m11 > m22) q = [m01 + m10, 1 + m11 - m00 - m22, m12 + m21, m02 - m20];
  else q = [m02 + m20, m12 + m21, 1 + m22 - m00 - m11, m10 - m01];
  const n = Math.hypot(...q);
  return q.map((v) => v / n);
}
// Axes for a bone with `y` up along it and x as near to `right` as that allows.
function boneTurn(y, right) {
  const Y = unit(y), Z = unit(cross(right, Y));
  return fromAxes(cross(Y, Z), Y, Z);
}

// ---------- Building the body ----------

function makePart(name, mass, size, p, q, points) {
  const [w, l, d] = size, k = 12 / mass;
  return {
    name, w: 1 / mass, mass, p: [...p], q: [...q], v: [0, 0, 0], o: [0, 0, 0], p0: [...p], q0: [...q],
    I: [k / (l * l + d * d), k / (w * w + d * d), k / (w * w + l * l)], // one over the inertia, about each axis
    points, // where it can touch the deck: { at: [in its own axes], r: how thick it is there }
    rest: [...q], drag: 1,
  };
}

// `skel` says where the rider's joints are in the saddle (bike.js writes it), `at` where that
// rider is in the pipe, `vel` and `spin` how the whole body is thrown.
export function newRagdoll(skel, { at = [0, 0, 0], vel = [0, 0, 0], spin = [0, 0, 0], seed = 1 }, c = WRECKS.RAGDOLL) {
  let state = seed >>> 0 || 1;
  const rnd = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const parts = [], joints = [], M = c.MASS;
  const place = (v) => [v[0] + at[0], v[1] + at[1], v[2] + at[2]];

  const spine = sub(skel.chest, skel.hip), L = Math.hypot(...spine);
  const qT = boneTurn(spine, [1, 0, 0]);
  const middle = scale([skel.hip[0] + skel.chest[0], skel.hip[1] + skel.chest[1], skel.hip[2] + skel.chest[2]], 0.5);
  const W = Math.abs(skel.arm[1][0][0]), box = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    box.push({ at: [x * W * 0.62, L / 2, z * 0.06], r: 0.1 }, { at: [x * W * 0.45, -L / 2, z * 0.05], r: 0.1 });
  }
  const torso = makePart('torso', M.torso, [W * 1.8, L + 0.15, 0.28], place(middle), qT, box);
  torso.axis = [[0, -L / 2, 0], [0, L / 2, 0]]; // the line limbs are kept clear of
  parts.push(torso);

  // Hang `child` off `parent` at the point `joint`.
  const link = (parent, child, joint, how) => {
    const p = place(joint);
    joints.push({
      a: parent, b: child, ra: rotate(qinv(parent.q), sub(p, parent.p)), rb: rotate(qinv(child.q), sub(p, child.p)),
      phase: rnd() * 6.283, rate: 0.85 + rnd() * 0.3, ...how,
    });
  };
  const bone = (name, from, to, q, mass, r, points) => {
    const len = Math.hypot(...sub(to, from)), mid = place(scale([from[0] + to[0], from[1] + to[1], from[2] + to[2]], 0.5));
    const part = makePart(name, mass, [r * 2, len, r * 2], mid, q, points.map(([y, rr, z = 0]) => ({ at: [0, y * len, z], r: rr })));
    part.tip = [0, -len / 2, 0];
    parts.push(part);
    return part;
  };

  const headQ = about([1, 0, 0], skel.look);
  const head = makePart('head', M.head, [0.26, 0.28, 0.32], place(skel.head), headQ, [{ at: [0, 0, 0], r: c.HEAD }]);
  parts.push(head);
  link(torso, head, skel.chest, { kind: 'neck', side: 0 });

  for (const side of [-1, 1]) {
    const [sh, el, hand] = skel.arm[side], [hip, knee, foot] = skel.leg[side];
    // The way a limb is bent in the saddle says which way its hinge runs.
    const hinge = (u, l) => { const n = cross(u, l); return Math.hypot(...n) > 0.05 * Math.hypot(...u) * Math.hypot(...l) ? unit(n) : [1, 0, 0]; };
    const elbow = hinge(sub(el, sh), sub(hand, el)), kneeAxis = hinge(sub(foot, knee), sub(knee, hip));
    const arm = bone('arm', sh, el, boneTurn(sub(sh, el), elbow), M.arm, 0.08, [[-0.5, 0.06]]);
    link(torso, arm, sh, { kind: 'shoulder', side });
    const fore = bone('fore', el, hand, boneTurn(sub(el, hand), elbow), M.fore, 0.07, [[-0.5, 0.065]]);
    link(arm, fore, el, { kind: 'elbow', side, hinge: true });
    const thigh = bone('thigh', hip, knee, boneTurn(sub(hip, knee), kneeAxis), M.thigh, 0.1, [[-0.5, 0.08]]);
    link(torso, thigh, hip, { kind: 'hip', side });
    const shin = bone('shin', knee, foot, boneTurn(sub(knee, foot), kneeAxis), M.shin, 0.09, [[-0.5, 0.08], [-0.5, 0.06, -0.15]]);
    link(thigh, shin, knee, { kind: 'knee', side, hinge: true });
  }

  let mass = 0;
  for (const p of parts) mass += p.mass;
  const doll = { parts, joints, mass, com: [0, 0, 0], vel: [0, 0, 0], tone: 1, life: 0, still: 0, touching: 0, rest: false, quiet: 0,
    sides: new Map() }; // which side of each laser wall it is on
  measure(doll);
  for (const p of parts) {
    p.drag = c.AIR[p.name];
    const r = sub(p.p, doll.com), w = cross(spin, r);
    // The blast jolts every limb a little differently, so no two start out in step.
    for (let i = 0; i < 3; i++) { p.v[i] = vel[i] + w[i]; p.o[i] = spin[i] + (p === torso ? 0 : (rnd() * 2 - 1) * c.BLAST); }
  }
  for (const j of joints) {
    const T = c.JOINTS[j.kind];
    if (T.about) j.mid = boneTurn(scale(unit([T.about[0] * j.side, T.about[1], T.about[2]]), -1), [1, 0, 0]);
    // In the saddle a joint may be bent past what looks right in a fall (a racer's
    // neck). It starts out allowed that much and is eased back.
    const now = bent(j);
    j.over = [Math.max(0, now[0] - now[2]), Math.max(0, Math.abs(now[1]) - now[3])];
  }
  measure(doll);
  return doll;

  function bent(j) {
    const T = c.JOINTS[j.kind], rel = qmul(qinv(j.a.q), j.b.q);
    if (j.hinge) return [0, 0, 0, 0];
    const r = j.mid ? qmul(qinv(j.mid), rel) : rel, y = rotate(r, [0, 1, 0]);
    return [Math.acos(clamp(y[1], -1, 1)), twistOf(r), T.swing, T.twist];
  }
}

const twistOf = (q) => { const a = 2 * Math.atan2(q[1], q[3]); return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a; };

// A solid box that falls the way a rider does, as a body of one part: the machine, once it
// has left the deck. `points` are spots over its surface, in its own axes.
export function newLump({ half, q, vel, spin, drag, points }) {
  const p = makePart('machine', 220, half.map((h) => h * 2), [0, 0, 0], q, points.map((at) => ({ at, r: 0.06 })));
  // A core down its middle, so a lip can't work its way in between the spots on its faces.
  for (let k = -1; k <= 1; k += 0.25) p.points.push({ at: [0, 0, k * half[2] * 0.9], r: Math.min(half[0], half[1]) * 0.9 });
  p.v = [...vel]; p.o = [...spin]; p.drag = drag;
  return { parts: [p], joints: [], mass: p.mass, com: [0, 0, 0], vel: [...vel], tone: 0, life: 0, still: 0, touching: 0, rest: false, quiet: 0, sides: new Map() };
}

// Where the body's balance point is and how fast it is going.
function measure(doll) {
  const { com, vel, parts, mass } = doll;
  for (let i = 0; i < 3; i++) {
    com[i] = vel[i] = 0;
    for (const p of parts) { com[i] += p.p[i] * p.mass / mass; vel[i] += p.v[i] * p.mass / mass; }
  }
}

// Slide the whole body, or change the speed of all of it at once.
export function moveBy(doll, d) { for (const p of doll.parts) for (let i = 0; i < 3; i++) p.p[i] += d[i]; measure(doll); }
export function pushBy(doll, dv) { for (const p of doll.parts) for (let i = 0; i < 3; i++) p.v[i] += dv[i]; measure(doll); }

// Knock the whole body away at `vel`, spinning at `spin`, awake or lying still.
export function launch(doll, vel, spin) {
  for (const p of doll.parts) {
    const w = cross(spin, sub(p.p, doll.com));
    for (let i = 0; i < 3; i++) { p.v[i] = vel[i] + w[i]; p.o[i] = spin[i]; }
  }
  doll.rest = false;
  doll.still = doll.touching = 0;
  measure(doll);
}

// Every point of the body that can touch something: fn(x, y, z, r), measured as onDeck does.
export function eachPoint(doll, R, fn) {
  for (const p of doll.parts) for (const pt of p.points) {
    const d = onDeck(p.p, p.q, pt.at, doll.com[0], R);
    fn(d.x, d.y, d.z, pt.r);
  }
}

// ---------- Solving ----------
// One over the inertia of `b`, applied to a vector in the pipe's directions.
function easeOf(b, v) {
  const l = rotate(qinv(b.q), v);
  l[0] *= b.I[0]; l[1] *= b.I[1]; l[2] *= b.I[2];
  return rotate(b.q, l);
}
function turnBy(b, r) {
  const d = qmul([r[0], r[1], r[2], 0], b.q), q = b.q;
  for (let i = 0; i < 4; i++) q[i] += 0.5 * d[i];
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  for (let i = 0; i < 4; i++) q[i] /= n;
}
// Move `a` and `b` (null is the deck) so the points ra and rb on them close the gap d.
function shift(a, ra, b, rb, d, soft = 0) {
  const len = Math.hypot(d[0], d[1], d[2]);
  if (len < 1e-9) return 0;
  const n = scale(d, 1 / len), ca = cross(ra, n), ea = easeOf(a, ca);
  let w = a.w + dot(ca, ea), eb = null;
  if (b) { const cb = cross(rb, n); eb = easeOf(b, cb); w += b.w + dot(cb, eb); }
  const k = len / (w + soft);
  for (let i = 0; i < 3; i++) a.p[i] += n[i] * k * a.w;
  turnBy(a, scale(ea, k));
  if (b) {
    for (let i = 0; i < 3; i++) b.p[i] -= n[i] * k * b.w;
    turnBy(b, scale(eb, -k));
  }
  return k;
}
// Turn `b` by r against `a`, each giving way by how easily it turns.
function twist(a, b, r, soft = 0) {
  const len = Math.hypot(r[0], r[1], r[2]);
  if (len < 1e-7) return;
  const n = scale(r, 1 / len), ea = easeOf(a, n), eb = easeOf(b, n);
  const k = len / (dot(n, ea) + dot(n, eb) + soft);
  turnBy(a, scale(ea, -k));
  turnBy(b, scale(eb, k));
}

// Where a kicking, windmilling rider wants this joint, as a turn of the child against
// its parent. Two rhythms that never line up keep it from looking like a loop.
function wanted(j, t, F) {
  const s = j.side || 1, a = t * j.rate, slow = Math.sin(a * F.DRIFT + j.phase * 2);
  if (j.kind === 'shoulder') {
    const p = a * F.ARM_RATE + (s > 0 ? 0 : 2.4) + j.phase * 0.25;
    return qmul(about([0, 0, 1], s * (F.ARM_OUT + 0.55 * Math.cos(p) + 0.2 * slow)), about([1, 0, 0], F.ARM_UP + 1.25 * Math.sin(p)));
  }
  if (j.kind === 'elbow') return about([1, 0, 0], 0.55 + 0.5 * Math.sin(a * F.ARM_RATE + j.phase) + 0.2 * slow);
  const p = t * F.LEG_RATE + (s > 0 ? 0 : 2.7);
  if (j.kind === 'hip') return qmul(about([0, 0, 1], s * (0.25 + 0.15 * slow)), about([1, 0, 0], 0.55 + 0.75 * Math.sin(p)));
  if (j.kind === 'knee') return about([1, 0, 0], -0.95 - 0.75 * Math.sin(p + 1.3));
  return qmul(about([0, 1, 0], 0.4 * slow), about([1, 0, 0], 0.15 + 0.25 * Math.sin(a * 5 + j.phase)));
}

function solveJoint(j, h2, tone, open, t, c) {
  const { a, b } = j, T = c.JOINTS[j.kind];
  if (tone > 0.02) {
    // Muscle: a spring toward where they want the limb. It pulls on both parts alike,
    // so the body twists against its own flailing arms.
    const goal = qmul(a.q, wanted(j, t, c.FLAIL));
    twist(a, b, turnOf(qmul(goal, qinv(b.q))), 1 / (T.muscle * tone * h2));
  }
  if (j.hinge) {
    // An elbow or a knee bends about one axis only, between two stops.
    const xa = rotate(a.q, [1, 0, 0]), xb = rotate(b.q, [1, 0, 0]);
    twist(a, b, cross(xb, xa));
    const rel = qmul(qinv(a.q), b.q);
    let ang = 2 * Math.atan2(rel[0], rel[3]);
    if (ang > Math.PI) ang -= 2 * Math.PI; else if (ang < -Math.PI) ang += 2 * Math.PI;
    const off = clamp(ang, T.bend[0], T.bend[1]) - ang;
    if (off) twist(a, b, scale(rotate(a.q, [1, 0, 0]), off));
  } else {
    // A shoulder, hip or neck swings inside a cone and turns a little about itself.
    const base = j.mid ? qmul(a.q, j.mid) : a.q;
    const y0 = rotate(base, [0, 1, 0]), y1 = rotate(b.q, [0, 1, 0]);
    const ang = Math.acos(clamp(dot(y0, y1), -1, 1)), far = ang - T.swing - j.over[0] * open;
    if (far > 0) twist(a, b, scale(unit(cross(y1, y0)), far));
    const tw = twistOf(qmul(qinv(base), b.q)), lim = T.twist + j.over[1] * open;
    // (Swung nearly right round, there is no telling which way it is twisted.)
    if (Math.abs(tw) > lim && ang < 2.6) twist(a, b, scale(rotate(b.q, [0, 1, 0]), clamp(tw, -lim, lim) - tw));
  }
  const ra = rotate(a.q, j.ra), rb = rotate(b.q, j.rb);
  shift(a, ra, b, rb, [b.p[0] + rb[0] - a.p[0] - ra[0], b.p[1] + rb[1] - a.p[1] - ra[1], b.p[2] + rb[2] - a.p[2] - ra[2]]);
}

// Hands, elbows, knees and feet stay out of the chest, and the legs out of each other.
function keepClear(doll, c) {
  const [torso] = doll.parts, legs = [];
  const A = rotate(torso.q, torso.axis[0]), B = rotate(torso.q, torso.axis[1]), AB = sub(B, A), L2 = dot(AB, AB);
  for (const p of doll.parts) {
    if (!p.tip) continue;
    const r = rotate(p.q, p.tip), at = [p.p[0] + r[0], p.p[1] + r[1], p.p[2] + r[2]];
    if (p.name === 'thigh' || p.name === 'shin') legs.push([p, r, at]);
    const k = clamp(dot(sub(sub(at, torso.p), A), AB) / L2, 0, 1);
    const near = [A[0] + AB[0] * k, A[1] + AB[1] * k, A[2] + AB[2] * k];
    const d = sub(at, [torso.p[0] + near[0], torso.p[1] + near[1], torso.p[2] + near[2]]), n = Math.hypot(...d);
    if (n < c.CHEST && n > 1e-6) shift(p, r, torso, near, scale(d, (c.CHEST - n) / n));
  }
  for (const [i, j] of [[0, 2], [1, 3]]) {
    const d = sub(legs[i][2], legs[j][2]), n = Math.hypot(...d);
    if (n < c.LEGS && n > 1e-6) shift(legs[i][0], legs[i][1], legs[j][0], legs[j][1], scale(d, (c.LEGS - n) / n));
  }
}

// ---------- Laser walls ----------
// Where one point of a part is on the deck: `x` across it (measured along the curve),
// `z` back down the track, `y` up off it, and the deck's own up direction there.
function onDeck(p, q, at, mx, R) {
  const r = rotate(q, at), x = p[0] + r[0] - mx, y = p[1] + r[1], far = Math.hypot(x, R - y);
  return { r, x: mx + Math.atan2(x, R - y) * R, y: R - far, z: p[2] + r[2], up: [-x / far, (R - y) / far, 0] };
}
// Which side of a wall the body is on, or 0 if it is free of it. The side is settled as
// the body comes level with the wall and holds until all of it is past an end or over the
// top, so nothing can slip through however hard it is pushed.
function sideOf(doll, wall, R) {
  let level = false, lowest = Infinity;
  for (const p of doll.parts) for (const pt of p.points) {
    const d = onDeck(p.p, p.q, pt.at, doll.com[0], R);
    lowest = Math.min(lowest, d.y - pt.r);
    level = level || lineAt(wall.segs, d.z).on;
  }
  if (!level || lowest > wall.height) { doll.sides.delete(wall.id); return 0; }
  let side = doll.sides.get(wall.id);
  if (!side) {
    side = doll.com[0] >= lineAt(wall.segs, doll.com[2]).x ? 1 : -1;
    doll.sides.set(wall.id, side);
  }
  return side;
}

// Push every part back to the body's own side of the wall, and list what touched it.
function meetWall(doll, wall, R, h, hits, W) {
  const side = sideOf(doll, wall, R), mx = doll.com[0];
  if (!side) return;
  for (const p of doll.parts) for (const pt of p.points) {
    const d = onDeck(p.p, p.q, pt.at, mx, R), line = lineAt(wall.segs, d.z);
    if (!line.on) continue;
    // Square to the wall, along the deck, pointing to the body's side.
    const k = side / Math.hypot(1, line.dx), room = pt.r + W.THICK;
    const deep = room - (d.x - line.x) * k;
    if (deep <= 0) continue;
    const out = [d.up[1] * k, -d.up[0] * k, -line.dx * k];
    // What came in during this step goes straight back. What was already through (a
    // wreck on the wall itself, or a wall laid across them) is eased out instead.
    const b = onDeck(p.p0, p.q0, pt.at, mx, R), was0 = lineAt(wall.segs, b.z);
    const before = Math.max(0, room - (b.x - was0.x) * side / Math.hypot(1, was0.dx));
    const back = Math.min(deep, deep - before + W.EASE * h);
    if (back <= 0) continue;
    const foot = [d.r[0] - out[0] * pt.r, d.r[1] - out[1] * pt.r, d.r[2] - out[2] * pt.r];
    const was = dot(speedAt(p, foot), out);
    hits.push({ p, up: out, foot, was, wall: true, push: shift(p, foot, null, null, scale(out, back)) / h });
  }
}

// Keep every part out of the nearby stretches of track, whichever face it came to, and
// list what touched. Thin limbs are checked at their middles too, so none can hang through a lip.
function meetHull(doll, arcs, h, hits, W) {
  for (const p of doll.parts) for (const pt of p.name === 'machine' ? p.points : [...p.points, MIDDLE[p.name]]) {
    if (!pt) continue;
    const r = rotate(p.q, pt.at), at = [p.p[0] + r[0], p.p[1] + r[1], p.p[2] + r[2]];
    const r0 = rotate(p.q0, pt.at), from = [p.p0[0] + r0[0], p.p0[1] + r0[1], p.p0[2] + r0[2]];
    for (const arc of arcs) {
      const t = touchArc(arc, at, from, pt.r, W);
      if (!t) continue;
      const back = Math.min(t.deep, t.deep - t.before + W.EASE * h);
      if (back <= 0) continue;
      const { out } = t, foot = [r[0] - out[0] * pt.r, r[1] - out[1] * pt.r, r[2] - out[2] * pt.r];
      const was = dot(speedAt(p, foot), out);
      hits.push({ p, up: out, foot, was, how: W, push: shift(p, foot, null, null, scale(out, back)) / h });
      doll.face = out;
    }
  }
}
const MIDDLE = { torso: { at: [0, 0, 0], r: 0.15 }, arm: { at: [0, 0, 0], r: 0.06 }, fore: { at: [0, 0, 0], r: 0.06 }, thigh: { at: [0, 0, 0], r: 0.08 }, shin: { at: [0, 0, 0], r: 0.08 } };

const speedAt = (p, r) => { const w = cross(p.o, r); return [p.v[0] + w[0], p.v[1] + w[1], p.v[2] + w[2]]; };
function kick(p, r, dv) {
  const len = Math.hypot(dv[0], dv[1], dv[2]);
  if (len < 1e-9) return;
  const n = scale(dv, 1 / len), cr = cross(r, n), e = easeOf(p, cr), k = len / (p.w + dot(cr, e));
  for (let i = 0; i < 3; i++) { p.v[i] += n[i] * k * p.w; p.o[i] += e[i] * k; }
}

// Move the body on by dt seconds. `g` is the pull on it, [x, y, z]. `R` is how tightly
// the deck under it curves, or 0 when there is no deck left to hit. Returns how hard it
// hit the deck, in meters per second, or 0 when it didn't. `walls` are the laser walls
// near it: { id, height, segs: [{ z0, x0, z1, x1 }] }, each piece with z0 <= z1. For a body off
// the deck, `hull` gives the stretches of track around a point (see hull.js).
export function stepRagdoll(doll, dt, g, R, c = WRECKS.RAGDOLL, walls = [], hull = null) {
  if (doll.rest || dt <= 0) return 0;
  const n = Math.max(1, Math.ceil(dt / c.STEP - 1e-6)), h = dt / n, h2 = h * h;
  let knock = 0, touched = false;
  for (let k = 0; k < n; k++) {
    doll.life += h;
    const open = Math.max(0, 1 - doll.life / c.EASE_IN);
    // Stunned by the blast for a moment, then every muscle at once.
    const tone = doll.tone * clamp((doll.life - c.STUN) / 0.25, 0, 1);
    for (const p of doll.parts) {
      const keep = airKeep(p.drag, Math.hypot(p.v[0], p.v[1], p.v[2]), h);
      for (let i = 0; i < 3; i++) {
        p.v[i] = (p.v[i] + g[i] * h) * keep;
        p.p0[i] = p.p[i];
        p.p[i] += p.v[i] * h;
      }
      for (let i = 0; i < 4; i++) p.q0[i] = p.q[i];
      turnBy(p, scale(p.o, h));
    }
    for (const j of doll.joints) solveJoint(j, h2, tone, open, doll.life, c);
    if (doll.joints.length) keepClear(doll, c);
    const hits = [];
    if (R) {
      const mx = doll.com[0];
      for (const p of doll.parts) for (const pt of p.points) {
        const r = rotate(p.q, pt.at);
        const x = p.p[0] + r[0] - mx, y = p.p[1] + r[1];
        // The deck curves up either side of the point under the body.
        const far = Math.hypot(x, R - y), deep = far + pt.r - R;
        if (deep <= 0) continue;
        const up = [-x / far, (R - y) / far, 0], foot = [r[0] - up[0] * pt.r, r[1] - up[1] * pt.r, r[2]];
        const was = dot(speedAt(p, foot), up);
        hits.push({ p, up, foot, was, push: shift(p, foot, null, null, scale(up, deep)) / h });
      }
      for (const wall of walls) meetWall(doll, wall, R, h, hits, c.WALL);
    }
    if (hull) meetHull(doll, hull(doll.com), h, hits, WRECKS.HULL);
    // Once more without the muscles, so the deck can't force a joint past its stop.
    if (hits.length) for (const j of doll.joints) solveJoint(j, h2, 0, open, doll.life, c);
    for (const p of doll.parts) {
      for (let i = 0; i < 3; i++) p.v[i] = (p.p[i] - p.p0[i]) / h;
      const d = qmul(p.q, qinv(p.q0)), s = d[3] < 0 ? -2 / h : 2 / h;
      for (let i = 0; i < 3; i++) p.o[i] = d[i] * s;
    }
    for (const { p, up, foot, was, push, wall, how } of hits) {
      if (!wall) touched = true;
      const { BOUNCE, GRIP } = how || (wall ? c.WALL : c);
      const v = speedAt(p, foot), out = dot(v, up);
      // Bodies hardly bounce: only a hard knock comes back up at all.
      kick(p, foot, scale(up, (was < -c.BOUNCE_MIN ? -was * BOUNCE : 0) - out));
      const slide = speedAt(p, foot), along = dot(slide, up);
      for (let i = 0; i < 3; i++) slide[i] -= up[i] * along;
      const fast = Math.hypot(...slide);
      if (fast > 1e-6) {
        const cr = cross(foot, slide), grip = GRIP * push * (p.w + dot(cr, easeOf(p, cr)) / (fast * fast));
        kick(p, foot, scale(slide, -Math.min(1, grip / fast)));
      }
      const heavy = p.name === 'torso' || p.name === 'head' || p.name === 'machine';
      if (heavy) knock = Math.max(knock, -was);
      // Each knock takes some of the fight out of them, the head's the most.
      if (-was > c.KNOCK_MIN) doll.tone *= Math.exp((was + c.KNOCK_MIN) / (heavy ? c.KNOCK : c.KNOCK * 4));
    }
    // Joints are not frictionless: relative spin dies away, faster on a limp body lying down.
    const stiff = Math.min(1, (touched || doll.touching > 0 ? c.DAMP_DOWN : c.DAMP) * h);
    for (const { a, b } of doll.joints) {
      const d = sub(b.o, a.o), len = Math.hypot(...d);
      if (len < 1e-6) continue;
      const m = scale(d, 1 / len), ea = easeOf(a, m), eb = easeOf(b, m), q = len * stiff / (dot(m, ea) + dot(m, eb));
      for (let i = 0; i < 3; i++) { a.o[i] += ea[i] * q; b.o[i] -= eb[i] * q; }
    }
    measure(doll);
  }
  doll.touching = touched ? 0.12 : Math.max(0, doll.touching - dt);
  // Lying still: stop for good once nothing has moved to speak of for a moment.
  // (A limb wedged against the body can go on trembling about its own axis; that is not moving.)
  let busy = Math.hypot(...doll.parts[0].o) * 0.2;
  for (const p of doll.parts) busy = Math.max(busy, Math.hypot(...p.v));
  // Nearly there: let the last of it drain away instead of twitching on.
  if (touched && busy < c.STILL * 4) {
    const keep = Math.exp(-c.SETTLE * dt);
    for (const p of doll.parts) for (let i = 0; i < 3; i++) { p.v[i] *= keep; p.o[i] *= keep; }
    measure(doll);
  }
  doll.still = (R || touched) && busy < c.STILL ? doll.still + dt : 0;
  if (doll.still > 0.3) doll.rest = true;
  // One thud per landing, not one for every elbow.
  doll.quiet = Math.max(0, doll.quiet - dt);
  if (knock <= WRECKS.BUMP_MIN || doll.quiet > 0) return 0;
  doll.quiet = 0.2;
  return knock;
}

// How far apart the two sides of the worst joint are, in meters. For tests.
export function worstGap(doll) {
  let worst = 0;
  for (const { a, b, ra, rb } of doll.joints) {
    const p = rotate(a.q, ra), q = rotate(b.q, rb);
    worst = Math.max(worst, Math.hypot(...sub([a.p[0] + p[0], a.p[1] + p[1], a.p[2] + p[2]], [b.p[0] + q[0], b.p[1] + q[1], b.p[2] + q[2]])));
  }
  return worst;
}
