// How a rival rides Open Street. It looks along a fan of rays for buildings, roadblocks and
// other riders' laser walls, and steers down the clearest one that goes where it wants to
// go. A hunter wants to cut across the player's nose; a wanderer picks streets as it likes.
// The less skilled a rival, the later it sees a wall: that is how it comes to hit yours.
import { STREET } from '../config.js';
import { look } from './city.js';
import { range } from './rng.js';

const V = STREET.RIVALS;
const sight = { d: 0, hit: 0 }, clear = new Float32Array(V.RAYS.length), out = { steer: 0, jump: false };
const turned = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

// What a rival carries in its head. `role` is 'hunter' or 'wanderer'.
export function newMind(role, skill, a = 0) {
  return { role, skill, want: a, turnAt: 0, drawn: 0, steer: 0 };
}

// How far each ray is clear, into `clear`.
function scan(street, b, mind) {
  const { city } = street, wallSight = V.WALL_SIGHT[0] + (V.WALL_SIGHT[1] - V.WALL_SIGHT[0]) * mind.skill;
  for (let i = 0; i < V.RAYS.length; i++) {
    const a = b.a + V.RAYS[i], dx = Math.cos(a), dz = Math.sin(a);
    // Two rays a bike's width apart: what one misses the other catches.
    let d = Math.min(look(city, b.x - dz * 1.1, b.z + dx * 1.1, a, V.SIGHT, sight).d, look(city, b.x + dz * 1.1, b.z - dx * 1.1, a, V.SIGHT, sight).d);
    for (const o of street.bikes) {
      if (!o.alive) continue;
      if (Math.abs(o.x - b.x) > wallSight + 160 || Math.abs(o.z - b.z) > wallSight + 160) continue;
      for (const p of o.trail) {
        if (p.gap || street.t - p.t > STREET.WALL_LIFE || (o === b && street.t - p.t < 0.8)) continue;
        const rx = p.x - b.x, rz = p.z - b.z, along = rx * dx + rz * dz;
        if (along < 0 || along > wallSight || along > d) continue;
        if (Math.abs(rx * dz - rz * dx) < 1.7) d = Math.max(0, along - 1);
      }
    }
    clear[i] = d;
  }
}

// The controls for rival `b` this tick: { steer, jump }. `target` is the player's bike.
export function think(street, b, target) {
  const mind = b.mind;
  out.jump = false;
  if ((street.tick + b.seat) % V.THINK) { out.steer = mind.steer; return out; }
  scan(street, b, mind);

  // Where it wants to go.
  const hunting = target && target.alive && target !== b && street.t > V.GRACE && (mind.role === 'hunter' || street.t < mind.drawn);
  let want = mind.want, chasing = false;
  if (hunting) {
    const d = Math.hypot(target.x - b.x, target.z - b.z);
    if (d < V.HUNT_WITHIN) {
      const lead = 10 + d * V.LEAD;
      want = Math.atan2(target.z + Math.sin(target.a) * lead - b.z, target.x + Math.cos(target.a) * lead - b.x);
      chasing = true;
    }
  }
  if (!chasing) {
    // A wanderer keeps to its street until it is time for a change, or the street runs out.
    let ahead = 0, best = 1e9;
    for (let i = 0; i < V.RAYS.length; i++) { const off = Math.abs(turned(b.a + V.RAYS[i] - mind.want)); if (off < best) { best = off; ahead = clear[i]; } }
    if (street.t >= mind.turnAt || ahead < 30 || best > 0.8) {
      let pick = -1, top = -1;
      for (let i = 0; i < V.RAYS.length; i++) {
        if (clear[i] < 34) continue;
        const score = street.rand() * (clear[i] / V.SIGHT) * (Math.abs(V.RAYS[i]) < 0.3 ? 1.6 : 1);
        if (score > top) { top = score; pick = i; }
      }
      if (pick < 0) for (let i = 0; i < V.RAYS.length; i++) if (clear[i] > top) { top = clear[i]; pick = i; }
      mind.want = turned(b.a + V.RAYS[pick]);
      mind.turnAt = street.t + range(street.rand, ...V.TURN_EVERY);
    }
    want = mind.want;
  }

  // The clearest ray that goes that way.
  let pick = 0, top = -1e9;
  for (let i = 0; i < V.RAYS.length; i++) {
    const off = turned(b.a + V.RAYS[i] - want);
    let score = clear[i] / V.SIGHT + 0.6 * Math.cos(off) - 0.08 * Math.abs(V.RAYS[i]);
    if (clear[i] < V.DANGER) score -= 2.5 * (1 - clear[i] / V.DANGER);
    if (score > top) { top = score; pick = i; }
  }
  // Down a clear road it turns straight for what it wants; otherwise down the ray it chose.
  const straight = clear[pick] >= V.DANGER && Math.abs(turned(want - (b.a + V.RAYS[pick]))) < 0.25;
  const turn = straight ? turned(want - b.a) : V.RAYS[pick];
  mind.steer = out.steer = Math.max(-1, Math.min(1, turn * V.STEER_GAIN));
  return out;
}
