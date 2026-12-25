// The whole track as something solid, for wreckage that has left the deck. A piece in
// the pipe lives in track coordinates (tumble.js, ragdoll.js) and only ever meets the deck
// under it. One that went over a lip falls through open space, and may come down on any
// stretch of track: the outside of the pipe it left, a side wall that curves across its
// path, or a stretch from much earlier or later that passes underneath.
//
// Cut across, the pipe is a thin arc with a barrier along each end (in a split, two such
// arcs). Both faces of the arc are solid, and so are its ends.
//
// No graphics library needed, so it can be tested on its own.
import { TRACK, SPLIT } from '../config.js';
import { frameAt, newFrame, splitShape } from '../sim/track.js';

const f = newFrame();
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// The stretches of track that come within `reach` meters of the point `p`: for each, the
// distance along the track of its nearest place.
export function stretchesNear(track, p, reach) {
  const { pos, n } = track, out = [], r2 = reach * reach;
  let best = -1, least = Infinity;
  for (let i = 0; i <= n; i++) {
    let d2 = Infinity;
    if (i < n) { const x = pos[i * 3] - p[0], y = pos[i * 3 + 1] - p[1], z = pos[i * 3 + 2] - p[2]; d2 = x * x + y * y + z * z; }
    if (d2 < r2) { if (d2 < least) { least = d2; best = i; } } else if (best >= 0) { out.push(best * TRACK.STEP); best = -1; least = Infinity; }
  }
  return out;
}

// The pipe cut across level with the point `p`, near distance `s` along the track: one arc,
// or the two halves of a split. Each is { s, k, sg, c, u, r, rho, lo, hi }: the middle of
// the arc, the directions up and right, its radius, and the angles of its two ends.
export function arcsAt(track, s, p) {
  const back = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    frameAt(track, s, f);
    for (let k = 0; k < 3; k++) back[k] = p[k] - f.p[k];
    if (i < 2) s = Math.max(0, Math.min(track.length, s + dot(back, f.t)));
  }
  if (Math.abs(dot(back, f.t)) > 2) return []; // past either end of the track
  const k = f.split, { thMax } = track, u = [...f.u], r = [...f.r];
  if (!k) return [{ s, k, sg: 0, c: [...f.p], u, r, rho: track.radius, lo: -thMax, hi: thMax }];
  const { rho, x } = splitShape(track, k), drop = track.radius - rho;
  return [-1, 1].map((sg) => ({
    s, k, sg, u, r, rho, c: f.p.map((v, i) => v - drop * u[i] + sg * x * r[i]),
    lo: sg > 0 ? -k * thMax : -thMax, hi: sg > 0 ? thMax : k * thMax,
  }));
}

// Where `p` is around an arc: its angle `a` from the bottom, how far it is from the middle
// (`d`), its place in the cut (`X` right, `Y` up), and whether the arc runs as far as `a`.
export function around(arc, p) {
  const v = [p[0] - arc.c[0], p[1] - arc.c[1], p[2] - arc.c[2]];
  const X = dot(v, arc.r), Y = dot(v, arc.u), a = Math.atan2(X, -Y);
  return { X, Y, a, d: Math.hypot(X, Y), on: a > arc.lo && a < arc.hi };
}

// Is a ball of radius `r` at `p` touching the arc? `p0` is where it was a step ago, which
// says which face of the sheet it is on. Returns { deep, before, out }: how far it is in,
// how far it was in already, and the way out. Or null.
export function touchArc(arc, p, p0, r, W) {
  const now = around(arc, p);
  if (now.d > arc.rho + r + 2 || now.d < arc.rho - r - 2) return null;
  const was = around(arc, p0);
  let best = null;
  const offer = (deep, before, x, y) => {
    if (deep <= 0 || (best && best.deep >= deep)) return;
    best = { deep, before: Math.max(0, before), out: arc.r.map((v, i) => v * x + arc.u[i] * y) };
  };
  if (now.on) {
    const face = (was.on ? was.d : now.d) < arc.rho ? -1 : 1, skin = face > 0 ? W.SKIN : 0;
    const into = (d) => r + skin - face * (d - arc.rho), deep = into(now.d);
    offer(deep, was.on ? into(was.d) : deep, (face * now.X) / now.d, (face * now.Y) / now.d);
  }
  // The barrier along each end. (The ridge of a split has none until the halves part.)
  for (const end of [arc.lo, arc.hi]) {
    if (end * arc.sg < 0 && arc.k < SPLIT.MARGIN_BY) continue;
    const ex = arc.rho * Math.sin(end), ey = -arc.rho * Math.cos(end);
    const x = now.X - ex, y = now.Y - ey, far = Math.hypot(x, y) || 1e-6;
    offer(r + W.LIP - far, r + W.LIP - Math.hypot(was.X - ex, was.Y - ey), x / far, y / far);
  }
  return best;
}
