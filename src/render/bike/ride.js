// The riders moving as they ride. Every bone of a riding figure (body.js) is worked out
// here each frame in the rider's own space and written straight to its mesh: the hips and
// trunk move, and the arms and legs reach from there to grips and pegs that stay put.
// Must allocate nothing: it runs for up to six bikes, sixty times a second.
import { RIDERS as C } from '../../config.js';

// ---------- Small vector and turn helpers ----------
// A turn is nine numbers, row by row; a bone has a turn `R` and says where its joint is, `J`.
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const ease = (a, b, x) => { const f = clamp((x - a) / (b - a), 0, 1); return f * f * (3 - 2 * f); };
function euler(m, x, y, z) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  m[0] = c * e; m[1] = -c * f; m[2] = d;
  m[3] = a * f + b * e * d; m[4] = a * e - b * f * d; m[5] = -b * c;
  m[6] = b * f - a * e * d; m[7] = b * e + a * f * d; m[8] = a * c;
  return m;
}
const tmp = new Float64Array(9);
function mul(out, a, b) {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) tmp[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  for (let i = 0; i < 9; i++) out[i] = tmp[i];
  return out;
}
// Where a point of the resting body is once its bone `b` has moved.
function carry(out, b, p) {
  const x = p[0] - b.rest[0], y = p[1] - b.rest[1], z = p[2] - b.rest[2], R = b.R;
  out[0] = b.J[0] + R[0] * x + R[1] * y + R[2] * z;
  out[1] = b.J[1] + R[3] * x + R[4] * y + R[5] * z;
  out[2] = b.J[2] + R[6] * x + R[7] * y + R[8] * z;
  return out;
}
const norm = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= n; v[1] /= n; v[2] /= n; return n; };

// The axes of a bone running a to b in a limb that bends toward `pole`, as a turn's columns.
const Y = [0, 0, 0], X = [0, 0, 0];
function axes(m, a, b, pole) {
  Y[0] = b[0] - a[0]; Y[1] = b[1] - a[1]; Y[2] = b[2] - a[2];
  norm(Y);
  const px = pole[0], py = pole[1], pz = pole[2];
  X[0] = py * Y[2] - pz * Y[1]; X[1] = pz * Y[0] - px * Y[2]; X[2] = px * Y[1] - py * Y[0];
  norm(X);
  m[0] = X[0]; m[3] = X[1]; m[6] = X[2];
  m[1] = Y[0]; m[4] = Y[1]; m[7] = Y[2];
  m[2] = X[1] * Y[2] - X[2] * Y[1]; m[5] = X[2] * Y[0] - X[0] * Y[2]; m[8] = X[0] * Y[1] - X[1] * Y[0];
  return m;
}

// ---------- Setting a rider up ----------
// `figure` lists the bones and `mesh` is what they move. Returns what animateRider needs.
export function rig(figure, mesh, panes, design, pose) {
  const bones = figure.bones.map((b) => ({ rest: b.joint, R: euler(new Float64Array(9), 0, 0, 0), J: [...b.joint], up: null, name: b.name }));
  figure.bones.forEach((b, i) => { if (b.parent) bones[i].up = bones[figure.index(b.parent)]; });
  const by = Object.fromEntries(bones.map((b) => [b.name, b]));
  // An arm or a leg: two bones reaching from a joint on the body to a place that stays put.
  const reach = (a, b, end, root, side) => {
    const A = by[a + side], B = by[b + side], E = by[end + side], L = {
      A, B, E, root, l1: 0, l2: 0, goal: [...E.rest], pole: [0, 0, 0], a0: new Float64Array(9), b0: new Float64Array(9), hint: [0, 0, 0],
    };
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    L.l1 = dist(A.rest, B.rest); L.l2 = dist(B.rest, E.rest);
    // At rest: the turns that undo each bone's own axes.
    bendOf(L.pole, A.rest, B.rest, E.rest);
    for (const [m, p, q] of [[L.a0, A.rest, B.rest], [L.b0, B.rest, E.rest]]) {
      axes(m, p, q, L.pole);
      for (const [i, j] of [[1, 3], [2, 6], [5, 7]]) { const t = m[i]; m[i] = m[j]; m[j] = t; }
    }
    return L;
  };
  const arms = ['R', 'L'].map((s) => reach('arm', 'fore', 'hand', by.chest, s)), legs = ['R', 'L'].map((s) => reach('leg', 'shin', 'foot', by.hips, s));
  const extra = bones.filter((b) => b.up && !['root', 'hips', 'chest', 'head'].includes(b.name) && !arms.concat(legs).some((L) => L.A === b || L.B === b || L.E === b));
  for (const b of extra) {
    // 'tailR1' is the second link of the tail on the right.
    const m = /^([a-z]+)([RL]?)(\d*)$/.exec(b.name);
    b.kind = m[1]; b.side = m[2] === 'L' ? -1 : m[2] === 'R' ? 1 : 0; b.link = Number(m[3] || 0); b.local = new Float64Array(9); b.slide = 0;
  }
  return {
    bones, by, arms, legs, extra, panes, mesh, who: C.WHO[design], out: mesh.skeleton.boneMatrices, seed: design.length * 7 + design.charCodeAt(0),
    recline: pose.chest[1] > pose.hip[1] + 0.2 ? -1 : 1, // lying back, down is the other way
    // Each of these eases after its target like a weight on a spring: [where, how fast].
    lean: [0, 0], hang: [0, 0], tuck: [0, 0], rise: [0, 0], drop: [0, 0], roll: [0, 0], yaw: [0, 0], nod: [0, 0], wag: [0, 0],
    looking: 0, rest: 0, side: 0, over: 0, slowed: false, jolt: 0, landed: 0,
  };
}
// The way a limb bends: from the straight line between its ends to its middle joint.
function bendOf(out, a, m, b) {
  let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const f = ((m[0] - a[0]) * dx + (m[1] - a[1]) * dy + (m[2] - a[2]) * dz) / (dx * dx + dy * dy + dz * dz);
  out[0] = m[0] - a[0] - dx * f; out[1] = m[1] - a[1] - dy * f; out[2] = m[2] - a[2] - dz * f;
  norm(out);
}

function spring(s, to, dt, speed) {
  const k = C.SPRING.STIFF * speed * speed, d = C.SPRING.DAMP * speed;
  s[1] += ((to - s[0]) * k - s[1] * d) * dt;
  s[0] += s[1] * dt;
  return s[0];
}
// Turn a body's bone by angles about its joint, and set the joint by its parent.
const E = new Float64Array(9);
function pose(b, x, y, z) { euler(b.R, x, y, z); carry(b.J, b.up, b.rest); }

const A = [0, 0, 0], D = [0, 0, 0], P = [0, 0, 0], K = [0, 0, 0];
// Reach from the shoulder or hip to `L.goal`, bending the way the limb does at rest.
function solve(L) {
  const { A: a, B: b, E: e, goal, l1, l2 } = L;
  carry(a.J, L.root, a.rest);
  D[0] = goal[0] - a.J[0]; D[1] = goal[1] - a.J[1]; D[2] = goal[2] - a.J[2];
  const far = norm(D), d = clamp(far, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.999);
  // At full stretch the shoulder itself comes forward, as a real one does, rather than the
  // hand leaving the grip.
  const short = clamp(far - d, 0, 0.09);
  for (let k = 0; k < 3; k++) a.J[k] += D[k] * short;
  // The way it bends turns with the trunk a little, and never runs along the limb itself.
  const h = L.hint, w = D[0] * (L.pole[0] + h[0]) + D[1] * (L.pole[1] + h[1]) + D[2] * (L.pole[2] + h[2]);
  P[0] = L.pole[0] + h[0] - D[0] * w; P[1] = L.pole[1] + h[1] - D[1] * w; P[2] = L.pole[2] + h[2] - D[2] * w;
  norm(P);
  const along = (d * d + l1 * l1 - l2 * l2) / (2 * d), off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  for (let k = 0; k < 3; k++) { b.J[k] = a.J[k] + D[k] * along + P[k] * off; e.J[k] = goal[k]; }
  mul(a.R, axes(a.R, a.J, b.J, P), L.a0);
  mul(b.R, axes(b.R, b.J, goal, P), L.b0);
}

// A cheap wobble that never repeats in step, and a number that jumps about, from -1 to 1.
const wave = (t, s) => (Math.sin(t + s) + Math.sin(t * 1.618 + s * 2.3)) / 2;
const jump = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };

// `state` is what the bike is doing: see motion.js for every field.
export function ride(r, state, dt) {
  const w = r.who, T = state.time + r.seed, by = r.by, m = w.move;
  const h = clamp(dt, 0, 0.05), racing = state.phase === 'racing', done = state.phase === 'finished', still = state.phase === 'garage' || state.phase === 'countdown';

  // ---- What the body wants to do ----
  // Something hit them: a shove to the side, then back.
  if (state.jolted > r.jolt + 0.3 || (state.slowed && !r.slowed)) {
    const to = (state.jolted > r.jolt + 0.3 ? Math.sign(state.om) : 0) || (jump(state.time * 7) < 0 ? -1 : 1);
    r.roll[1] += to * C.FLINCH.ROLL * m * 14; r.nod[1] -= C.FLINCH.HEAD * m * 9; r.wag[1] += to * C.FLINCH.HEAD * m * 12;
    r.rise[1] += C.FLINCH.PITCH * 20;
  }
  r.jolt = state.jolted; r.slowed = state.slowed;
  if (state.landed > r.landed + 0.15) r.drop[1] += state.landed * 16 * (0.6 + 0.4 * m);
  r.landed = state.landed;
  // A look across at whoever is alongside, now and then.
  const G = C.GLANCE;
  r.rest -= h;
  if (r.looking > 0) r.looking -= h;
  else if (racing && r.rest <= 0 && state.rivalNear > G.NEAR && !state.air && Math.abs(state.lean) < 0.3) {
    r.looking = G.FOR / Math.sqrt(w.speed); r.side = state.rival; r.rest = r.looking + G.REST * (1 + 0.5 * jump(state.time));
  }
  if (r.looking > 0 && state.rival && state.rivalNear > 0.1) r.side = state.rival;
  r.over = done ? r.over + h : 0;
  const cheer = done ? ease(C.CHEER.WAIT, C.CHEER.WAIT + 0.7 / w.speed, r.over) : 0;

  // ---- Settle each of them ----
  let lean = 0, hang = 0, tuck = 0, rise = 0, drop = 0, roll = 0, yaw = 0, nod = 0, wag = 0;
  for (let left = h; left > 1e-5; left -= 1 / 90) {
    const q = Math.min(left, 1 / 90), v = w.speed;
    lean = spring(r.lean, clamp(state.lean * C.LEAN * m, -C.LEAN_MAX, C.LEAN_MAX), q, v);
    hang = spring(r.hang, clamp(-state.lean * C.HANG * m, -C.HANG_MAX, C.HANG_MAX), q, v);
    tuck = spring(r.tuck, state.boost ? 0.7 + 0.15 * state.boost : racing && !state.air ? 0.25 * state.slip : 0, q, v);
    rise = spring(r.rise, state.air ? 1 : done ? 0.55 * cheer : 0, q, v);
    drop = spring(r.drop, 0, q, 1);
    roll = spring(r.roll, 0, q, 1);
    yaw = spring(r.yaw, r.looking > 0 ? -r.side * G.YAW * (0.7 + 0.3 * m) : state.lean * C.LOOK, q, v * 1.15);
    nod = spring(r.nod, 0, q, 1.1);
    wag = spring(r.wag, 0, q, 1.2);
  }

  // ---- Little things that never stop ----
  const pace = still ? 0 : clamp(state.pace, 0, 1.4), idle = still ? 1 : 0.35;
  const breath = Math.sin(T * 2.1 * (0.6 + 0.4 * w.speed)) * C.BREATH * (still ? 1 : 0.5);
  const sway = w.sway * Math.sin(T * (still ? 1.5 : 2.6)) * (still ? 0.075 : 0.05);
  const beat = Math.floor(T * (still ? 1.6 : 2.4)), dart = w.twitch * (jump(beat) > 0.1 ? 1 : 0) * (1 - ease(0.35, 0.6, T * (still ? 1.6 : 2.4) - beat));
  const dy = dart * jump(beat + 0.3) * 0.4 * idle, dz = dart * jump(beat + 0.7) * 0.3 * idle;
  const shake = C.WIND * pace * pace * m * Math.sin(T * 41), fx = w.drift * wave(T * 0.8, 1) * 0.05, fy = w.drift * wave(T * 0.63, 4) * 0.02;
  // On the grid they blip the throttle and look about them.
  let rev = 0;
  if (state.phase === 'countdown') {
    const f = (T * (0.8 + 0.2 * w.speed)) % C.REV.EVERY;
    rev = ease(0, 0.09, f) * (1 - ease(0.16, 0.42, f)) + 0.6 * ease(0.45, 0.52, f) * (1 - ease(0.56, 0.8, f));
  }
  const about = still ? wave(T * 0.55, r.seed) * 0.32 * (0.5 + 0.5 * m) : 0;
  const pump = cheer * w.pump * Math.sin(r.over * C.CHEER.RATE * (0.5 + 0.5 * w.speed));
  const rear = (w.rear || 0) * cheer, bow = w.bow * cheer * ease(0.6, 1.2, r.over) * (1 - ease(2.4, 3.2, r.over));

  // ---- Hips, trunk, head ----
  const { hips, chest, head } = by, back = r.recline;
  const pitch = (rise * C.RISE.PITCH + rear - bow) * (back < 0 ? 0.35 : 1) - tuck * C.TUCK.PITCH * w.tuck - drop * C.LAND.PITCH * back + breath + (w.sit || 0) - rev * 0.03 * m;
  hips.J[0] = hips.rest[0] + hang + fx * 0.5;
  hips.J[1] = hips.rest[1] + clamp(rise * C.RISE.LIFT * (back < 0 ? 0.4 : 1) - tuck * C.TUCK.DROP * 0.4 - drop * C.LAND.DROP, -0.05, 0.12) + fy;
  hips.J[2] = hips.rest[2] + tuck * 0.02;
  euler(hips.R, pitch * 0.35, -lean * 0.12, lean * 0.45 + roll * 0.3 + sway * 0.4);
  pose(chest, pitch, -(lean * 0.25) + yaw * 0.12 + sway * 0.5, lean + roll + sway + fx * 0.6);
  const level = -(state.lean + lean) * C.LEVEL * 0.5;
  pose(head,
    clamp(nod + pitch * 0.25 - rise * C.RISE.NOD + tuck * C.TUCK.NOD - drop * C.LAND.NOD - rev * 0.07 * m - bow * 1.3 + shake + pump * 0.08, -0.7, 0.6),
    clamp(yaw + wag * 0.5 + about + dy - sway * 1.6, -1.1, 1.1),
    lean * 0.35 + level + wag * 0.3 + dz + sway * 0.6 + fx);

  // ---- Hands and feet ----
  for (let i = 0; i < 2; i++) {
    const L = r.arms[i], e = L.E, sx = i ? -1 : 1, up = !i ? cheer * w.cheer : 0;
    L.goal[0] = e.rest[0]; L.goal[1] = e.rest[1]; L.goal[2] = e.rest[2];
    L.hint[0] = sx * (0.35 * tuck * -1 + 0.4 * Math.max(0, rise)); L.hint[1] = 0.2 * rise; L.hint[2] = 0;
    euler(e.R, i ? 0 : -rev * C.REV.TWIST, 0, 0);
    if (up > 0.001) {
      // Up goes the right arm: from the grip, out to the side and overhead.
      const a = L.A.J, len = L.l1 + L.l2, f = ease(0, 1, up);
      carry(a, chest, L.A.rest);
      const gx = a[0] + 0.16 + 0.12 * (1 - f), gy = a[1] + len * (0.78 + 0.13 * pump), gz = a[2] - 0.08;
      const out = Math.sin(f * Math.PI) * 0.22;
      L.goal[0] += (gx - L.goal[0]) * f + out; L.goal[1] += (gy - L.goal[1]) * f; L.goal[2] += (gz - L.goal[2]) * f;
      L.hint[0] += f * 1.2; L.hint[2] -= f * 0.3;
    }
    solve(L);
    if (up > 0.001) {
      // The fist turns from the grip to follow the forearm.
      const f = ease(0.1, 0.8, up), R = e.R, B = L.B.R;
      for (let k = 0; k < 9; k++) R[k] += (B[k] - R[k]) * f;
      square(R);
    }
  }
  for (let i = 0; i < 2; i++) {
    const L = r.legs[i];
    L.hint[0] = (i ? -1 : 1) * 0.5 * clamp((i ? 1 : -1) * lean, 0, 0.5) * 2; // the knee on the inside drops out
    solve(L);
  }

  // ---- What trails behind them ----
  const W = C.TRAIL, gust = 0.35 + 0.65 * clamp(pace, 0, 1.2), side = clamp(state.om * W.SIDE, -0.5, 0.5);
  for (let i = 0; i < r.extra.length; i++) {
    const b = r.extra[i], s = b.side, n = b.link;
    let x = 0, y = 0, z = 0;
    switch (b.kind) {
      case 'tail': case 'cloak': case 'sash': {
        // Streams out level at speed and hangs when still, with a ripple running down it.
        const t = T * W.RATE * gust - n * 1.15 + s * 0.9, big = b.kind === 'cloak' ? 0.75 : 1;
        x = Math.sin(t) * W.SWEEP * gust * (0.6 + n * 0.5) * big + (n ? 0.3 : 1) * W.DROOP * (1 - clamp(pace * 1.25, 0, 1)) * big + rise * 0.1 - drop * 0.15;
        // A bowed head must not lift what hangs from it: gravity and the wind don't bow.
        if (b.kind === 'tail' && !n) x += Math.asin(clamp(b.up.R[5], -1, 1));
        y = Math.sin(t * 0.73 + s) * W.SWEEP * gust * (0.5 + n * 0.5) - side * (0.6 + 0.4 * n) * 0.6;
        z = Math.sin(t * 0.6) * 0.1 * gust;
        break;
      }
      case 'feeler':
        x = Math.sin(T * (still ? 3.1 : 13) + s * 1.7 + n) * (still ? 0.1 : 0.045) + pace * 0.22 + drop * 0.3;
        y = wave(T * (still ? 2.3 : 9), s) * (still ? 0.12 : 0.05); z = s * wave(T * 1.9, s * 3) * 0.08;
        break;
      case 'wing': {
        // Insect wings buzz in bursts and lift off the back in the air.
        const buzz = still ? ease(0.55, 0.9, Math.sin(T * 0.9)) : 0.5 + 0.5 * tuck;
        y = s * (0.1 + 0.28 * rise + 0.2 * cheer + 0.075 * buzz * Math.sin(T * 47 + s) + 0.03 * Math.sin(T * 2));
        x = -0.06 * buzz + 0.12 * rise + 0.05 * tuck; z = s * -0.1 * rise;
        break;
      }
      case 'plume': {
        // Feathered wings: a slow beat at rest, laid back by speed, thrown open in the air.
        const open = 0.5 * rise + 0.6 * cheer - 0.34 * clamp(pace - 0.5, 0, 1) - 0.25 * tuck + 0.05 * Math.sin(T * (still ? 1.3 : 3.1)) + drop * 0.5;
        y = s * open * (n ? 0.55 : 1) + (n ? s * 0.03 * Math.sin(T * 6.3 + s) * gust : 0);
        x = (n ? 0.04 : 0.02) * Math.sin(T * (still ? 1.3 : 5) + 0.8) - 0.06 * tuck; z = s * -0.05 * open;
        break;
      }
      case 'hood':
        // The cobra's hood opens wide on a boost and a shock, and breathes.
        y = s * (-0.18 * tuck - 0.12 * rise - 0.3 * cheer + 0.05 * Math.sin(T * 1.7)); z = s * 0.05 * Math.sin(T * 1.7);
        break;
      case 'tongue': {
        const f = (T * 0.8) % 1.9, flick = ease(0, 0.08, f) * (1 - ease(0.5, 0.62, f));
        x = flick * Math.sin(T * 34) * 0.32; b.slide = (1 - flick) * 0.16;
        break;
      }
      case 'jaw': x = -0.1 - 0.12 * Math.max(0, Math.sin(T * 1.1)) * idle - 0.25 * cheer; break;
    }
    mul(b.R, b.up.R, euler(b.local, x, y, z));
    carry(b.J, b.up, b.rest);
    if (b.slide) { const R = b.up.R; b.J[0] += R[2] * b.slide; b.J[1] += R[5] * b.slide; b.J[2] += R[8] * b.slide; }
  }

  // ---- Hand it to the mesh ----
  const out = r.out;
  for (let i = 0; i < r.bones.length; i++) write(out, i * 16, r.bones[i]);
  r.mesh.skeleton.boneTexture.needsUpdate = true;
  for (let i = 0; i < r.panes.length; i++) { const q = r.panes[i]; write(q.mesh.matrix.elements, 0, r.bones[q.bone]); q.mesh.matrixWorldNeedsUpdate = true; }
}
// Make a blended turn a true one again.
function square(m) {
  A[0] = m[0]; A[1] = m[3]; A[2] = m[6]; norm(A);
  K[0] = m[1]; K[1] = m[4]; K[2] = m[7];
  const d = A[0] * K[0] + A[1] * K[1] + A[2] * K[2];
  K[0] -= A[0] * d; K[1] -= A[1] * d; K[2] -= A[2] * d; norm(K);
  m[0] = A[0]; m[3] = A[1]; m[6] = A[2]; m[1] = K[0]; m[4] = K[1]; m[7] = K[2];
  m[2] = A[1] * K[2] - A[2] * K[1]; m[5] = A[2] * K[0] - A[0] * K[2]; m[8] = A[0] * K[1] - A[1] * K[0];
}
function write(out, at, b) {
  const R = b.R, p = b.rest;
  out[at] = R[0]; out[at + 1] = R[3]; out[at + 2] = R[6]; out[at + 3] = 0;
  out[at + 4] = R[1]; out[at + 5] = R[4]; out[at + 6] = R[7]; out[at + 7] = 0;
  out[at + 8] = R[2]; out[at + 9] = R[5]; out[at + 10] = R[8]; out[at + 11] = 0;
  out[at + 12] = b.J[0] - R[0] * p[0] - R[1] * p[1] - R[2] * p[2];
  out[at + 13] = b.J[1] - R[3] * p[0] - R[4] * p[1] - R[5] * p[2];
  out[at + 14] = b.J[2] - R[6] * p[0] - R[7] * p[1] - R[8] * p[2];
  out[at + 15] = 1;
}
