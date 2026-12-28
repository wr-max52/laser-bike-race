// Can a camera at one point see another, or is the track in the way? The film cameras
// ask this before they choose where to stand, and again every frame while they shoot.
//
// The track is a thin shell: the deck from lip to lip, or two half decks in a split. A
// line of sight is walked in short steps, and it is blocked where it passes through that
// shell, or through a roadblock standing on it. Looks only: the race never asks.
import { TRACK } from '../config.js';
import { frameAt, newFrame, splitShape } from '../sim/track.js';
import { blockShift } from '../sim/race.js';

const f = newFrame();
const STEP = 0.5;       // meters between the points tested along a line of sight
const LIP = 0.05;       // radians past the lip that still block: the rail along it
const SKIN = 0.3;       // meters under the deck a line of sight may dip, for a step, and still see
const BLOCK_PAD = 0.3;  // meters a roadblock is taken to be bigger than it is

// Where a point is, measured from the track: `s` along it, then `x` to the right of the
// pipe's axis there and `y` above it. `hint` is a distance along the track known to be
// near, and `reach` how many meters either side of it to search.
export function locate(track, px, py, pz, hint, reach, out) {
  const { pos, fwd, n } = track, S = TRACK.STEP;
  const i0 = Math.max(0, Math.floor((hint - reach) / S)), i1 = Math.min(n - 1, Math.ceil((hint + reach) / S));
  let best = i0, least = Infinity;
  for (let i = i0; i <= i1; i++) {
    const dx = px - pos[i * 3], dy = py - pos[i * 3 + 1], dz = pz - pos[i * 3 + 2], d = dx * dx + dy * dy + dz * dz;
    if (d < least) { least = d; best = i; }
  }
  const j = best * 3, dx = px - pos[j], dy = py - pos[j + 1], dz = pz - pos[j + 2];
  const s = best * S + dx * fwd[j] + dy * fwd[j + 1] + dz * fwd[j + 2];
  // Past either end of the track there is nothing to be behind.
  out.beyond = s < -1 || s > track.length + 1;
  out.s = Math.max(0, Math.min(track.length, s));
  frameAt(track, out.s, f);
  const ex = px - f.p[0], ey = py - f.p[1], ez = pz - f.p[2];
  out.x = ex * f.r[0] + ey * f.r[1] + ez * f.r[2];
  out.y = ex * f.u[0] + ey * f.u[1] + ez * f.u[2];
  out.split = f.split;
  return out;
}

// For the half of the pipe on side `sg` (+1 right, -1 left) at a point found by `locate`:
// how far the point is above that half's deck (negative: below or outside it) and its
// angle around the half, from the half's own bottom toward its lip.
function half(track, at, sg, out) {
  const k = at.split;
  let rho = track.radius, cx = 0;
  if (k) { const shape = splitShape(track, k); rho = shape.rho; cx = sg * shape.x; }
  const vx = at.x - cx, vy = at.y + (track.radius - rho);
  out.above = rho - Math.hypot(vx, vy);
  out.angle = sg * Math.atan2(vx, -vy);
  out.from = -k * track.thMax; // the ridge of a split, or the middle of a whole pipe
  out.rho = rho;
}

const here = { s: 0, x: 0, y: 0, split: 0, beyond: false };
const now = [{}, {}], was = [{}, {}];

// Is the straight line from a to b (each [x, y, z] or a Vector3) blocked by the track?
// `hint` is a distance along the track near the line. `blocks`, if given, is
// { list, t }: the race's roadblocks and the race clock, and they block too.
export function hidden(track, a, b, hint, blocks = null) {
  const ax = a.x ?? a[0], ay = a.y ?? a[1], az = a.z ?? a[2];
  const dx = (b.x ?? b[0]) - ax, dy = (b.y ?? b[1]) - ay, dz = (b.z ?? b[2]) - az;
  const len = Math.hypot(dx, dy, dz), steps = Math.max(1, Math.ceil(len / STEP));
  let s = hint, reach = 120;
  for (const old of was) { old.above = old.angle = old.under = 0; old.deck = false; }
  // The far end is looked at first, on its own (i = -1), to see whether it is inside a roadblock.
  let skip = null;
  for (let i = blocks ? -1 : 0; i <= steps; i++) {
    const k = i < 0 ? 1 : i / steps;
    locate(track, ax + dx * k, ay + dy * k, az + dz * k, i < 0 ? hint : s, reach, here);
    if (i >= 0) { s = here.s; reach = 8; }
    for (let h = 0; h < 2; h++) {
      const sg = h ? 1 : -1, cur = now[h], old = was[h];
      half(track, here, sg, cur);
      if (here.beyond || i < 0) {
        if (i < 0 && !here.beyond) skip = inside(track, blocks, here, sg, cur) || skip;
        old.above = old.under = 0;
        continue;
      }
      // `under` counts the points in a row on the far side of this half's deck.
      const under = cur.above < 0 ? old.under + 1 : 0;
      if (i && cur.above * old.above < 0) {
        // The line has gone through this half's circle: was that where there is deck?
        const m = old.above / (old.above - cur.above), angle = old.angle + (cur.angle - old.angle) * m;
        old.deck = angle > cur.from - 1e-6 && angle < track.thMax + LIP;
        // Coming back up through it. (Going down is judged on the next point or two.)
        if (old.deck && cur.above > 0 && (old.under > 1 || old.above < -SKIN)) return true;
      }
      // A line that only skims the deck, as one to a rider lying on it may, is not blocked:
      // it has to go a little way under.
      if (old.deck && under && (under > 1 || cur.above < -SKIN)) return true;
      if (!under) old.deck = false;
      // (Wreckage can come to rest inside a roadblock, which does not stop it. That one is let off.)
      const block = blocks && inside(track, blocks, here, sg, cur);
      if (block && block !== skip) return true;
      old.above = cur.above; old.angle = cur.angle; old.under = under;
    }
  }
  return false;
}

// The roadblock a point is inside, if any. `cur` is where it is on the half of the pipe on side `sg`.
function inside(track, { list, t }, at, sg, cur) {
  if (cur.above <= 0 || cur.angle < cur.from || cur.angle > track.thMax) return null;
  const pad = BLOCK_PAD / track.radius;
  // Around the whole pipe, as the race measures it.
  const th = sg * (cur.angle + at.split * track.thMax) / (1 + at.split);
  for (const o of list) {
    if (o.s > at.s + BLOCK_PAD) break;
    if (at.s > o.s + o.len + BLOCK_PAD || cur.above > o.height + BLOCK_PAD) continue;
    const shift = blockShift(o, t);
    if (th > o.th0 + shift - pad && th < o.th1 + shift + pad) return o;
  }
  return null;
}

// How much clear air a point has around it: meters to the nearest deck, measured through
// the shell either way. A camera wants some, or the deck fills the picture.
export function clearance(track, p, hint) {
  locate(track, p.x ?? p[0], p.y ?? p[1], p.z ?? p[2], hint, 120, here);
  if (here.beyond) return Infinity;
  let least = Infinity;
  for (let h = 0; h < 2; h++) {
    const cur = now[h];
    half(track, here, h ? 1 : -1, cur);
    if (cur.angle > cur.from - 0.1 && cur.angle < track.thMax + LIP) least = Math.min(least, Math.abs(cur.above));
    else {
      // Beside the deck rather than over or under it: how far from its nearest edge.
      const edge = cur.angle <= cur.from ? cur.from : track.thMax;
      const r = cur.rho - cur.above;
      least = Math.min(least, Math.hypot(r * Math.cos(cur.angle - edge) - cur.rho, r * Math.sin(cur.angle - edge)));
    }
  }
  return least;
}
