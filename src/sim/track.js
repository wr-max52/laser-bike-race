// The track is a halfpipe swept along a winding 3D path.
//
// The path is built like a turtle: a frame (forward T, up U, right R = T x U) is
// stepped forward and gently turned, pitched and rolled. Loops and corkscrews come
// from pitching or rolling a full turn. Gravity in the game is always toward the
// bottom of the pipe (-U), so the track can go upside down.
//
// A point on the pipe is addressed by (s, th): distance along the path, and the
// angle from the bottom of the pipe (negative = left wall, positive = right wall).

import { TRACK } from '../config.js';
import { mulberry32, range } from './rng.js';

function rotate(v, k, a) {
  // Rodrigues rotation of v about unit axis k by angle a (in place).
  const c = Math.cos(a), s = Math.sin(a);
  const kx = k[0], ky = k[1], kz = k[2];
  const dot = kx * v[0] + ky * v[1] + kz * v[2];
  const cx = ky * v[2] - kz * v[1];
  const cy = kz * v[0] - kx * v[2];
  const cz = kx * v[1] - ky * v[0];
  v[0] = v[0] * c + cx * s + kx * dot * (1 - c);
  v[1] = v[1] * c + cy * s + ky * dot * (1 - c);
  v[2] = v[2] * c + cz * s + kz * dot * (1 - c);
}

const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= l; v[1] /= l; v[2] /= l;
};
const cross = (a, b, o) => {
  const x = a[1] * b[2] - a[2] * b[1];
  const y = a[2] * b[0] - a[0] * b[2];
  const z = a[0] * b[1] - a[1] * b[0];
  o[0] = x; o[1] = y; o[2] = z;
};

function waves(rand, count, amp, minLen, maxLen) {
  const list = [];
  for (let i = 0; i < count; i++) {
    list.push({ k: (Math.PI * 2) / range(rand, minLen, maxLen), p: rand() * Math.PI * 2, a: amp * range(rand, 0.5, 1) });
  }
  return (s) => list.reduce((sum, w) => sum + w.a * Math.sin(w.k * s + w.p), 0);
}

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// Two parts of the track whose axes are closer than this would overlap on screen.
const CLEARANCE = 2 * TRACK.RADIUS + 10;
const AVOID_RANGE = CLEARANCE + 45;
const CELL = 32;
const cellKey = (cx, cy, cz) => (cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791);

// Places where parts of the track far apart along its length come too close in space.
export function countOverlaps(track) {
  const { n, pos } = track;
  const skip = Math.ceil(150 / TRACK.STEP);
  let hits = 0;
  for (let i = 0; i < n; i += 2) {
    for (let j = i + skip; j < n; j += 2) {
      const d = Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]);
      if (d < CLEARANCE) { hits++; j += 20; }
      // Two points can't close distance faster than 2 m per sample step, so jump ahead.
      else j += Math.max(0, Math.floor((d - CLEARANCE) / (2 * TRACK.STEP)) - 1);
    }
  }
  return hits;
}

// Builds the track for a seed. If a layout passes through itself, try the next
// variation of that seed (still deterministic) and keep the cleanest one.
export function buildTrack(seed) {
  let best = null;
  for (let attempt = 0; attempt < 30; attempt++) {
    const t = generate((seed + attempt * 0x9e3779b1) >>> 0);
    t.seed = seed;
    t.overlaps = countOverlaps(t);
    if (!best || t.overlaps < best.overlaps) best = t;
    if (t.overlaps === 0) break;
  }
  return best;
}

function generate(seed) {
  const rand = mulberry32(seed);
  const { LENGTH, STEP, RADIUS, TH_MAX, STRAIGHT_START } = TRACK;
  const n = Math.ceil(LENGTH / STEP) + 1;
  const pos = new Float32Array(n * 3);
  const fwd = new Float32Array(n * 3);
  const up = new Float32Array(n * 3);
  const right = new Float32Array(n * 3);

  const yaw = waves(rand, 3, 0.0045, 300, 900);
  const pitch = waves(rand, 2, 0.0022, 400, 1100);
  const roll = waves(rand, 2, 0.003, 350, 900);

  // Set pieces: full loops and corkscrews spaced along the track.
  const features = [];
  for (let s = 700; s < LENGTH - 600; s += range(rand, 550, 950)) {
    const r = rand();
    const type = r < 0.4 ? 'loop' : r < 0.8 ? 'corkscrew' : 'hairpin';
    const len = type === 'loop' ? range(rand, 260, 340) : type === 'corkscrew' ? range(rand, 220, 320) : range(rand, 180, 240);
    features.push({ type, start: s, len, dir: rand() < 0.5 ? -1 : 1 });
  }

  const p = [0, 0, 0];
  const T = [0, 0, -1];
  const U = [0, 1, 0];
  const R = [0, 0, 0];
  cross(T, U, R);

  // Spatial hash of samples already laid, used to steer away from earlier track.
  const grid = new Map();
  const loopSide = [0, 0, 0];
  let avoidYaw = 0, avoidPitch = 0;
  const probe = [0, 0, 0], rep = [0, 0, 0];
  const LOOP_SHIFT = CLEARANCE + 8; // sideways offset so a loop's exit clears its entry

  for (let i = 0; i < n; i++) {
    const s = i * STEP;
    pos.set(p, i * 3);
    up.set(U, i * 3);
    const key = cellKey(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL), Math.floor(p[2] / CELL));
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);

    const active = features.find((f) => s >= f.start && s <= f.start + f.len);

    // Every few meters, look ahead and push away from any older track nearby.
    if (i % 4 === 0 && !(active && active.type === 'loop')) {
      rep[0] = rep[1] = rep[2] = 0;
      for (const d of [30, 70, 110]) {
        for (let k = 0; k < 3; k++) probe[k] = p[k] + T[k] * d;
        const cx = Math.floor(probe[0] / CELL), cy = Math.floor(probe[1] / CELL), cz = Math.floor(probe[2] / CELL);
        const reach = Math.ceil(AVOID_RANGE / CELL);
        for (let ax = -reach; ax <= reach; ax++) for (let ay = -reach; ay <= reach; ay++) for (let az = -reach; az <= reach; az++) {
          const cell = grid.get(cellKey(cx + ax, cy + ay, cz + az));
          if (!cell) continue;
          for (const j of cell) {
            if ((i - j) * STEP < 220) continue;
            const dx = probe[0] - pos[j * 3], dy = probe[1] - pos[j * 3 + 1], dz = probe[2] - pos[j * 3 + 2];
            const dist = Math.hypot(dx, dy, dz) || 1;
            if (dist > AVOID_RANGE) continue;
            const w = (1 - dist / AVOID_RANGE) ** 2 / dist;
            rep[0] += dx * w; rep[1] += dy * w; rep[2] += dz * w;
          }
        }
      }
      const clamp = (v) => Math.max(-0.016, Math.min(0.016, v));
      avoidYaw = clamp(-(rep[0] * R[0] + rep[1] * R[1] + rep[2] * R[2]) * 0.01);
      avoidPitch = clamp((rep[0] * U[0] + rep[1] * U[1] + rep[2] * U[2]) * 0.01);
    }

    const ramp = smooth(STRAIGHT_START, STRAIGHT_START + 250, s);
    let y = yaw(s) * ramp + avoidYaw;
    let pt = pitch(s) * ramp + avoidPitch;
    let rl = roll(s) * ramp;
    let shift = 0;
    if (active) {
      // Smooth bump so the rate integrates to exactly one full turn over the feature.
      const u = (s - active.start) / active.len;
      const bump = 1 - Math.cos(u * Math.PI * 2);
      const rate = ((Math.PI * 2) / active.len) * bump;
      if (active.type === 'loop') {
        if (s - active.start < STEP) loopSide.splice(0, 3, R[0] * active.dir, R[1] * active.dir, R[2] * active.dir);
        y = 0; rl = 0; pt = rate;
        shift = (LOOP_SHIFT * bump * STEP) / active.len;
      } else if (active.type === 'corkscrew') rl += rate * active.dir;
      else y += rate * 0.5 * active.dir; // hairpin: a 180° turn
    }

    rotate(T, U, y * STEP); rotate(R, U, y * STEP);
    rotate(T, R, pt * STEP); rotate(U, R, pt * STEP);
    rotate(U, T, rl * STEP); rotate(R, T, rl * STEP);
    norm(T);
    cross(T, U, R); norm(R);
    cross(R, T, U); norm(U);

    for (let k = 0; k < 3; k++) p[k] += T[k] * STEP + loopSide[k] * shift;
  }

  // Rebuild the frames from the path actually laid (loops are shifted sideways),
  // so bikes and the pipe always face the way the track really goes.
  const t = [0, 0, 0], u = [0, 0, 0], r = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    for (let k = 0; k < 3; k++) { t[k] = pos[b * 3 + k] - pos[a * 3 + k]; u[k] = up[i * 3 + k]; }
    norm(t);
    cross(t, u, r); norm(r);
    cross(r, t, u); norm(u);
    fwd.set(t, i * 3); up.set(u, i * 3); right.set(r, i * 3);
  }

  return { seed, n, length: (n - 1) * STEP, radius: RADIUS, thMax: TH_MAX, pos, fwd, up, right, features };
}

// Interpolated frame at distance s. Writes into out = {p, t, u, r} (arrays of 3).
export function frameAt(track, s, out) {
  const f = Math.min(Math.max(s / TRACK.STEP, 0), track.n - 1.0001);
  const i = Math.floor(f), a = f - i;
  // Position follows a smooth curve through the samples (Catmull-Rom). Straight
  // segments put a small kink every STEP meters, which shows up as a vibration
  // between the bike and the camera riding a few meters behind it.
  const j0 = Math.max(0, i - 1) * 3, j1 = i * 3, j2 = j1 + 3, j3 = Math.min(track.n - 1, i + 2) * 3;
  const a2 = a * a, a3 = a2 * a;
  for (let k = 0; k < 3; k++) {
    const p0 = track.pos[j0 + k], p1 = track.pos[j1 + k], p2 = track.pos[j2 + k], p3 = track.pos[j3 + k];
    out.p[k] = 0.5 * (2 * p1 + (p2 - p0) * a + (2 * p0 - 5 * p1 + 4 * p2 - p3) * a2 + (3 * p1 - p0 - 3 * p2 + p3) * a3);
  }
  lerp3(track.fwd, j1, a, out.t);
  lerp3(track.up, j1, a, out.u);
  lerp3(track.right, j1, a, out.r);
  return out;
}

// Blend of two neighbouring samples, normalized.
function lerp3(arr, j, a, o) {
  const x = arr[j] + (arr[j + 3] - arr[j]) * a;
  const y = arr[j + 1] + (arr[j + 4] - arr[j + 1]) * a;
  const z = arr[j + 2] + (arr[j + 5] - arr[j + 2]) * a;
  const l = Math.hypot(x, y, z) || 1;
  o[0] = x / l; o[1] = y / l; o[2] = z / l;
}

export const newFrame = () => ({ p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], r: [0, 0, 0] });

// World position on the pipe surface at angle th, lifted by h along the wall
// (h is only non-zero for a bike flying off the lip). Also returns the inward normal.
export function surfacePoint(track, frame, th, h, outPos, outNormal) {
  const R = track.radius;
  const c = Math.cos(th), sn = Math.sin(th);
  const { p, u, r } = frame;
  for (let k = 0; k < 3; k++) {
    // Pipe axis sits R above the bottom; surface = axis + R*(-cos*U + sin*R)
    outPos[k] = p[k] + R * (-c * u[k] + sn * r[k]);
    if (h) {
      // Direction up the wall at this angle.
      const sg = th >= 0 ? 1 : -1;
      outPos[k] += h * (Math.abs(sn) * u[k] + c * sg * r[k]);
    }
    if (outNormal) outNormal[k] = c * u[k] - sn * r[k];
  }
}
