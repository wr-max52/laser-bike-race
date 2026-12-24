// A thrown piece on the pipe: wreckage, and anything else that should fly, bounce and
// slide to a stop, or go over the lip and off the track for good. Looks only. Nothing here is part of the race rules, and it needs
// no graphics library, so it can be tested on its own.
//
// A piece lives in track coordinates:
//   s   meters along the track
//   x   meters across the deck from the bottom of the pipe (angle = x / R)
//   y   meters off the deck, measured to the piece's middle
//   q   its turn [x, y, z, w] against the deck under it (x across, y up, -z forward)
//   w   how fast it spins, radians per second about those same three directions
//   half  half its width, height and length: how much room it needs lying each way
//   drag  how much the air slows it, per meter: light, wide things have more than heavy ones
import { WRECKS } from '../config.js';

export function newPiece({ s, x, y, vs = 0, vx = 0, vy = 0, spin = [0, 0, 0], half = [0.3, 0.3, 0.3], seed = 1, drag = 0 }) {
  return { s, x, y, vs, vx, vy, drag, q: [0, 0, 0, 1], w: [...spin], half: [...half], seed: seed >>> 0 || 1, rest: false, off: false, air: true, life: 0 };
}

// A cheap repeatable random number from 0 to 1, so a throw plays out the same each time.
export function rand(p) {
  p.seed = (Math.imul(p.seed, 1664525) + 1013904223) >>> 0;
  return p.seed / 4294967296;
}

function mul(a, b, out) {
  const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1];
  const y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0];
  const z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3];
  const w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
  out[0] = x; out[1] = y; out[2] = z; out[3] = w;
  return out;
}

function normalize(q) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  q[0] /= n; q[1] /= n; q[2] /= n; q[3] /= n;
}

// How far the piece reaches toward the deck from its middle, turned as it is.
export function reach(p) {
  const [x, y, z, w] = p.q, h = p.half;
  return Math.abs(2 * (x * y + w * z)) * h[0] + Math.abs(1 - 2 * (x * x + z * z)) * h[1] + Math.abs(2 * (y * z - w * x)) * h[2];
}

// The share of its speed a piece keeps after dt seconds of air at `speed` meters a second.
export const airKeep = (drag, speed, dt) => 1 / (1 + drag * speed * dt);

const dq = [0, 0, 0, 0], goal = [0, 0, 0, 1], yaw = [0, 0, 0, 1], roll = [0, 0, 0, 1];

// Move one piece on by dt seconds. Returns how hard it hit the deck this step
// (meters per second), or 0 when it didn't. Once `off` is set the piece has left the
// track: its numbers stay as they were at that moment and whoever draws it lets it fall.
export function stepPiece(p, dt, R, thMax, c = WRECKS) {
  if (p.rest) return 0;
  p.life += dt;
  if (p.off) return 0;
  const th = p.x / R;
  // "Down" is toward the deck, and along the deck toward the bottom of the pipe.
  p.vy -= c.GRAVITY * (0.35 + 0.65 * Math.cos(th)) * dt;
  // (In the air that pull is weak, so a piece thrown up the wall can clear the lip.)
  p.vx -= c.GRAVITY * (p.air ? c.SLOPE_AIR : c.SLOPE) * Math.sin(th) * dt;
  // Air: it slows a flying piece by the square of its speed, so everything falls
  // alike at first and the lighter things are left behind as the speed builds.
  if (p.air && p.drag > 0) {
    const keep = airKeep(p.drag, Math.hypot(p.vs, p.vx, p.vy), dt);
    p.vs *= keep; p.vx *= keep; p.vy *= keep;
  }
  p.s += p.vs * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  // Spin.
  dq[0] = p.w[0]; dq[1] = p.w[1]; dq[2] = p.w[2]; dq[3] = 0;
  mul(dq, p.q, dq);
  for (let i = 0; i < 4; i++) p.q[i] += 0.5 * dt * dq[i];
  normalize(p.q);

  // Past the lip there is no deck: the piece is over the side and gone.
  if (Math.abs(p.x) > thMax * R) {
    p.off = p.air = true;
    return 0;
  }

  let hit = 0;
  const floor = reach(p);
  p.air = p.y > floor + 0.02;
  if (p.y <= floor) {
    p.y = floor;
    if (p.vy < -c.BOUNCE_MIN) {
      // A bounce: some speed is lost and the spin gets knocked about.
      hit = -p.vy;
      p.vy = hit * c.BOUNCE;
      p.vs *= 1 - c.SCRUB;
      p.vx *= 1 - c.SCRUB;
      for (let i = 0; i < 3; i++) p.w[i] = p.w[i] * 0.55 + (rand(p) - 0.5) * c.KICK * Math.min(hit, 8);
    } else if (p.vy <= c.BOUNCE_MIN) {
      // Sliding: friction slows it, the spin dies and it rolls onto its side.
      p.vy = 0;
      const speed = Math.hypot(p.vs, p.vx);
      const k = speed > 0 ? Math.max(0, speed - c.FRICTION * dt) / speed * Math.exp(-c.DRAG * dt) : 0;
      p.vs *= k;
      p.vx *= k;
      const damp = Math.exp(-c.SPIN_DAMP * dt);
      p.w[0] *= damp; p.w[2] *= damp;
      p.w[1] *= Math.exp(-c.SPIN_DAMP * 0.35 * dt); // it can keep turning flat on the deck a little longer
      // Where it wants to lie: on whichever side is nearer the deck, pointing where it points now.
      const [x, y, z, w] = p.q;
      const fx = -2 * (x * z + w * y), fz = -(1 - 2 * (x * x + y * y));
      const a = Math.atan2(-fx, -fz) / 2;
      const side = 2 * (x * y + w * z) >= 0 ? 1 : -1;
      yaw[1] = Math.sin(a); yaw[3] = Math.cos(a);
      roll[2] = side * Math.SQRT1_2; roll[3] = Math.SQRT1_2;
      mul(yaw, roll, goal);
      const dot = goal[0] * x + goal[1] * y + goal[2] * z + goal[3] * w;
      const t = 1 - Math.exp(-c.SETTLE * dt), sgn = dot < 0 ? -1 : 1;
      for (let i = 0; i < 4; i++) p.q[i] += (goal[i] * sgn - p.q[i]) * t;
      normalize(p.q);
      p.y = reach(p);
      const spin = Math.hypot(p.w[0], p.w[1], p.w[2]);
      if (speed < 0.25 && spin < 0.4 && Math.abs(dot) > 0.999) {
        p.rest = true;
        p.vs = p.vx = p.vy = 0;
        p.w[0] = p.w[1] = p.w[2] = 0;
      }
    }
  }
  return hit;
}
