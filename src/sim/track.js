// The track is a halfpipe swept along a winding 3D path.
//
// The path is built like a turtle: a frame (forward T, up U, right R = T x U) is
// stepped forward and turned, pitched and rolled. "Down" in the game is always toward
// the bottom of the pipe (-U), so the track can go upside down.
//
// The path is flown like a plane so the road ahead stays in view: to turn, climb or
// drop, the pipe rolls until its deck faces into the bend and then bends upward into
// it. Flat turns and crests, which hide the road, are kept very gentle (see TRACK in
// config.js). Loops and corkscrews bend upward the whole way round.
//
// A point on the pipe is addressed by (s, th): distance along the path, and the
// angle from the bottom of the pipe (negative = left wall, positive = right wall).

import { TRACK, SPLIT, RACE, FINISH } from '../config.js';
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
// `finish` is how far the finish line is from the start grid; splits rejoin well before it.
export function buildTrack(seed, finish = FINISH.DISTANCE) {
  let best = null;
  for (let attempt = 0; attempt < 30; attempt++) {
    const t = generate((seed + attempt * 0x9e3779b1) >>> 0);
    t.seed = seed;
    t.overlaps = countOverlaps(t);
    if (!best || t.overlaps < best.overlaps) best = t;
    if (t.overlaps === 0) break;
  }
  best.splits = placeSplits(best, seed, finish);
  return best;
}

// Splits: stretches where the pipe parts into two half-width pipes side by side, each
// the mirror image of the other, and then joins up again. They go in plain stretches
// between the set pieces or around a hairpin, one in each part of the race, and only where the wider
// pair stays clear of the rest of the track. A random stream of their own places
// them, so the path of the track for a seed is what it was without them.
function placeSplits(track, seed, finish) {
  const rand = mulberry32((seed ^ 0x5b117a3d) >>> 0);
  const first = SPLIT.FIRST, end = RACE.START_S + finish - SPLIT.BEFORE_FINISH;
  const band = (end - first) / SPLIT.COUNT;
  const plain = (s) => !track.features.some((f) => f.type !== 'hairpin' && s + SPLIT.LENGTH > f.start - SPLIT.CLEAR && s < f.start + f.len + SPLIT.CLEAR);
  // The pair is wider than the pipe, so keep it away from track that passes nearby.
  const reach = splitShape(track, 1);
  const need = 2 * (reach.x + reach.rho) + 12;
  const { pos, n } = track;
  const roomy = (s) => {
    const i0 = Math.floor(s / TRACK.STEP), i1 = Math.ceil((s + SPLIT.LENGTH) / TRACK.STEP);
    const skip = Math.ceil(200 / TRACK.STEP);
    for (let i = i0; i <= i1; i += 4) {
      for (let j = 0; j < n; j += 3) {
        if (j > i0 - skip && j < i1 + skip) continue;
        if (Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]) < need) return false;
      }
    }
    return true;
  };
  const spots = [];
  for (let s = first; s + SPLIT.LENGTH <= end; s += 20) if (plain(s) && roomy(s)) spots.push(s);
  const splits = [];
  const free = (s) => splits.every((o) => Math.abs(o.start - s) >= SPLIT.LENGTH + SPLIT.APART);
  // One in each part of the race where there is room for it, then anywhere left.
  for (let b = 0; b <= SPLIT.COUNT && splits.length < SPLIT.COUNT; b++) {
    const lo = first + b * band;
    const open = spots.filter((s) => free(s) && (b === SPLIT.COUNT || (s >= lo && s < lo + band)));
    const pick = rand();
    if (open.length) { splits.push({ start: open[Math.floor(pick * open.length)], len: SPLIT.LENGTH }); if (b === SPLIT.COUNT) b--; }
  }
  splits.sort((x, y) => x.start - y.start);
  return splits;
}

// How far apart the pipe is at distance s: 0 where it is whole, 1 where the two
// halves are fully apart, in between on the way in and out of a split.
export function splitAt(track, s) {
  const list = track.splits;
  if (!list) return 0;
  for (let i = 0; i < list.length; i++) {
    const a = list[i].start, b = a + list[i].len;
    if (s <= a || s >= b) continue;
    return smooth(a, a + SPLIT.RAMP, s) * (1 - smooth(b - SPLIT.RAMP, b, s));
  }
  return 0;
}

// The closest a bike may come to the middle of the deck, in radians around the pipe,
// when the pipe is `k` apart. This is the ridge between the two routes.
export function splitMargin(track, k) {
  return k > 0 ? (SPLIT.MARGIN / track.radius) * smooth(0, SPLIT.MARGIN_BY, k) : 0;
}

// The shape of each half when the pipe is `k` apart: its radius, and how far its own
// axis sits to the side of the track's. The radius shrinks exactly as the angle each
// half sweeps grows, so a meter across the deck is still a meter and nothing in the
// race needs to know the shape changed.
const shapeOut = { rho: 0, x: 0 };
export function splitShape(track, k) {
  const rho = track.radius / (1 + k);
  shapeOut.rho = rho;
  shapeOut.x = rho * Math.sin(k * track.thMax) + SPLIT.GAP * smooth(SPLIT.GAP_FROM, 1, k);
  return shapeOut;
}

// The angle around its own half of the pipe for a point at `th` on the deck.
export function wallAngle(track, k, th) {
  if (!k) return th;
  const sg = th >= 0 ? 1 : -1;
  return sg * (Math.abs(th) * (1 + k) - k * track.thMax);
}

// The other way round from surfacePoint: where a point in the world is against the
// pipe. Writes into out = { s, th, y, over }: the distance along the track level with it
// (searched for from the guess `s`), the angle round the pipe it is at, how far it is
// off the deck (below 0 it is outside the hull), and whether there is deck there at all
// or it is past a lip or over the gap in a split. `over` is also false when no place
// level with the point was found: far off on the inside of a tight bend there is none to find.
const atF = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], r: [0, 0, 0], split: 0 };
export function pipeAt(track, P, s, out) {
  const f = atF;
  let miss = Infinity;
  for (let i = 0; i < 12 && miss > 0.005; i++) {
    frameAt(track, s, f);
    const d = (P[0] - f.p[0]) * f.t[0] + (P[1] - f.p[1]) * f.t[1] + (P[2] - f.p[2]) * f.t[2];
    s = Math.max(0, Math.min(track.length, s + d));
    miss = Math.abs(d);
  }
  frameAt(track, s, f);
  const k = f.split;
  let across = 0, down = 0;
  for (let i = 0; i < 3; i++) { across += (P[i] - f.p[i]) * f.r[i]; down -= (P[i] - f.p[i]) * f.u[i]; }
  const sg = across >= 0 ? 1 : -1;
  let rho = track.radius;
  if (k) {
    // Measured from the axis of the half it is on.
    const shape = splitShape(track, k);
    rho = shape.rho; across -= sg * shape.x; down -= track.radius - rho;
  }
  const a = sg * Math.atan2(across, down); // round that half, from its bottom toward its lip
  out.s = s;
  out.th = sg * Math.max(k ? 1e-6 : 0, (a + k * track.thMax) / (1 + k));
  out.y = rho - Math.hypot(across, down);
  out.over = miss < 0.5 && a <= track.thMax && a >= -k * track.thMax;
  return out;
}

const WORLD_UP = [0, 1, 0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Rises from 0 to 1 over the first `edge` share of u, holds, and falls over the last.
const plateau = (u, edge) => smooth(0, edge, u) * (1 - smooth(1 - edge, 1, u));

function generate(seed) {
  const rand = mulberry32(seed);
  const { LENGTH, STEP, RADIUS, TH_MAX, STRAIGHT_START } = TRACK;
  const n = Math.ceil(LENGTH / STEP) + 1;
  const pos = new Float32Array(n * 3);
  const fwd = new Float32Array(n * 3);
  const up = new Float32Array(n * 3);
  const right = new Float32Array(n * 3);

  // The winding between set pieces: which way the track turns over the ground, and
  // the slope it tries to hold.
  const turn = waves(rand, 3, TRACK.TURN, ...TRACK.TURN_WAVE);
  const hill = waves(rand, 2, TRACK.HILL, ...TRACK.HILL_WAVE);

  // Set pieces spaced along the track.
  const features = [];
  const kinds = Object.entries(TRACK.MIX);
  for (let s = TRACK.FIRST; s < LENGTH - 700; s += range(rand, ...TRACK.GAP)) {
    let r = rand(), type = kinds[kinds.length - 1][0];
    for (const [name, share] of kinds) { if (r < share) { type = name; break; } r -= share; }
    const f = { type, start: s, len: range(rand, ...TRACK[type.toUpperCase()]), dir: rand() < 0.5 ? -1 : 1 };
    if (type === 'corkscrew') f.pitch = range(rand, ...TRACK.CORKSCREW_PITCH);
    if (type === 'climb') f.angle = range(rand, ...TRACK.CLIMB_ANGLE);
    if (type === 'dive') f.angle = range(rand, ...TRACK.DIVE_ANGLE);
    features.push(f);
  }

  // The turn the track wants at distance s: a hairpin's 180°, or the winding.
  const turnAt = (s) => {
    const f = features.find((f) => f.type === 'hairpin' && s >= f.start && s <= f.start + f.len);
    if (f) return ((f.dir * Math.PI) / (0.75 * f.len)) * plateau((s - f.start) / f.len, 0.25);
    return turn(s) * smooth(STRAIGHT_START, STRAIGHT_START + 250, s);
  };

  const p = [0, 0, 0];
  const T = [0, 0, -1];
  const U = [0, 1, 0];
  const R = [0, 0, 0];
  cross(T, U, R);
  // Level frame for the way the track is heading: straight up as seen from the
  // track (U0) and level to its right (R0).
  const U0 = [0, 1, 0], R0 = [1, 0, 0], want = [0, 0, 0];

  // Spatial hash of samples already laid, used to steer away from earlier track.
  const grid = new Map();
  const loopSide = [0, 0, 0];
  let avoidTurn = 0, avoidClimb = 0, topping = null, slopeNow = 0;
  const probe = [0, 0, 0], rep = [0, 0, 0];
  const LOOP_SHIFT = CLEARANCE + 8; // sideways offset so a loop's exit clears its entry

  for (let i = 0; i < n; i++) {
    const s = i * STEP;
    pos.set(p, i * 3);
    up.set(U, i * 3);
    const key = cellKey(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL), Math.floor(p[2] / CELL));
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);

    let active = features.find((f) => s >= f.start && s <= f.start + f.len);
    // A climb is not over until the track has come back down to level: it runs on
    // past its planned length if it has to, as long as the next piece is not due.
    if (!active && topping) {
      const next = features[features.indexOf(topping) + 1];
      if (slopeNow < 0.12 || (next && s > next.start - 60)) topping = null;
      else { topping.len = s - topping.start; active = topping; }
    }
    if (active && active.type === 'climb') topping = active;
    const u = active ? (s - active.start) / active.len : 0;
    const scripted = active && (active.type === 'loop' || active.type === 'corkscrew');

    // How the track lies in the world: its slope, and how far the pipe is banked.
    const rise = clamp(dot(T, WORLD_UP), -1, 1);
    const level = Math.sqrt(1 - rise * rise);
    if (level > 0.15) {
      for (let k = 0; k < 3; k++) U0[k] = (WORLD_UP[k] - rise * T[k]) / level;
      cross(T, U0, R0);
    }
    const slope = (slopeNow = Math.asin(rise));
    const bank = Math.atan2(dot(U, R0), dot(U, U0)); // positive leans right

    // Every few meters, look ahead and push away from any older track nearby.
    if (i % 4 === 0 && !scripted) {
      rep[0] = rep[1] = rep[2] = 0;
      for (const d of [40, 90, 150, 220]) {
        for (let k = 0; k < 3; k++) probe[k] = p[k] + T[k] * d;
        const cx = Math.floor(probe[0] / CELL), cy = Math.floor(probe[1] / CELL), cz = Math.floor(probe[2] / CELL);
        const reach = Math.ceil(AVOID_RANGE / CELL);
        for (let ax = -reach; ax <= reach; ax++) for (let ay = -reach; ay <= reach; ay++) for (let az = -reach; az <= reach; az++) {
          const cell = grid.get(cellKey(cx + ax, cy + ay, cz + az));
          if (!cell) continue;
          for (const j of cell) {
            if ((i - j) * STEP < 400) continue;
            const dx = probe[0] - pos[j * 3], dy = probe[1] - pos[j * 3 + 1], dz = probe[2] - pos[j * 3 + 2];
            const dist = Math.hypot(dx, dy, dz) || 1;
            if (dist > AVOID_RANGE) continue;
            const w = (1 - dist / AVOID_RANGE) ** 2 / dist;
            rep[0] += dx * w; rep[1] += dy * w; rep[2] += dz * w;
          }
        }
      }
      avoidTurn = clamp(-dot(rep, R0) * 0.006, -TRACK.PULL, TRACK.PULL); // positive turns left
      avoidClimb = clamp(dot(rep, U0) * 0.3, -0.4, 0.4);
    }

    let y = 0, pt = 0, rl = 0, shift = 0;
    if (scripted) {
      // One full turn over the piece, easing in and out. Both bend only up into the
      // deck, so the whole of the piece is in view from inside it.
      const ease = plateau(u, 0.25) / 0.75;
      const rate = ((Math.PI * 2) / active.len) * ease;
      if (active.type === 'loop') {
        if (s - active.start < STEP) loopSide.splice(0, 3, R[0] * active.dir, R[1] * active.dir, R[2] * active.dir);
        pt = rate;
        shift = (LOOP_SHIFT * ease * STEP) / active.len;
      } else {
        // A corkscrew rolls and bends up together, which winds the track once around
        // a wide spiral and brings it out heading the way it went in.
        rl = rate * Math.cos(active.pitch) * active.dir;
        pt = rate * Math.sin(active.pitch);
      }
    } else {
      // What the track wants: a turn over the ground (positive is left), a slope to
      // settle on, and how hard it may push over to get down to that slope.
      let turning = turnAt(s) + avoidTurn;
      let aim = hill(s) * smooth(STRAIGHT_START, STRAIGHT_START + 250, s) + avoidClimb;
      let over = TRACK.CREST, overTurn = 0;
      if (active && active.type === 'climb') {
        if (u < TRACK.CLIMB_TOP) aim = active.angle;
        else { over = TRACK.OVER; overTurn = active.dir * TRACK.OVER_TURN; }
      } else if (active && active.type === 'dive' && u < TRACK.DIVE_END) {
        aim = -active.angle; over = TRACK.OVER; overTurn = active.dir * TRACK.OVER_TURN;
      }
      const tip = clamp((aim - slope) / TRACK.SLOPE_EASE, -over, TRACK.PULL);
      if (tip < -TRACK.CREST) turning += overTurn * (-tip - TRACK.CREST);

      // The bend that asks for, as seen from the track, and the bank that faces the
      // deck into it. A hard push over tips the pipe past its side, so the track
      // rolls over and bends up into the drop instead of cresting it.
      // The bank looks a little way up the road, so the pipe is already leaning when a turn arrives.
      const soon = turning + turnAt(s + TRACK.ROLL_LEAD) - turnAt(s);
      const lean = Math.atan2(-TRACK.LEAN * soon * level, 1 + TRACK.LEAN * tip);
      let off = lean - bank;
      off -= Math.PI * 2 * Math.round(off / (Math.PI * 2));
      rl = clamp(off / TRACK.ROLL_EASE, -TRACK.ROLL, TRACK.ROLL);
      // Until the pipe has rolled round to face the bend, only as much of the bend
      // is laid as stays inside the limits; the rest waits for the roll.
      for (let k = 0; k < 3; k++) want[k] = tip * U0[k] - turning * level * R0[k];
      pt = dot(want, U); y = -dot(want, R);
      const fit = Math.min(1, pt > 0 ? TRACK.PULL / pt : TRACK.CREST / Math.max(-pt, 1e-9), TRACK.FLAT / Math.max(Math.abs(y), 1e-9));
      pt *= fit; y *= fit;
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
  out.split = splitAt(track, s);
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

export const newFrame = () => ({ p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], r: [0, 0, 0], split: 0 });

// World position on the pipe surface at angle th, lifted by h along the wall
// (h is only non-zero for a bike flying off the lip). Also returns the inward normal.
// In a split (frame.split > 0) the point is on the left or right half by the sign of th.
export function surfacePoint(track, frame, th, h, outPos, outNormal) {
  const k = frame.split || 0;
  const sg = th >= 0 ? 1 : -1;
  let rho = track.radius, side = 0, drop = 0, a = th;
  if (k) {
    const shape = splitShape(track, k);
    rho = shape.rho; side = sg * shape.x; drop = track.radius - rho;
    a = wallAngle(track, k, th);
  }
  const c = Math.cos(a), sn = Math.sin(a);
  const { p, u, r } = frame;
  for (let i = 0; i < 3; i++) {
    // The half's axis sits rho above the bottom; surface = axis + rho*(-cos*U + sin*R)
    outPos[i] = p[i] - drop * u[i] + side * r[i] + rho * (-c * u[i] + sn * r[i]);
    // Direction up the wall at this angle.
    if (h) outPos[i] += h * sg * (sn * u[i] + c * r[i]);
    if (outNormal) outNormal[i] = c * u[i] - sn * r[i];
  }
}
