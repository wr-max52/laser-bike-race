// Open Street: riding a city in any direction. Pure rules with no rendering, like race.js.
// A bike is at (x, z) on flat ground, facing heading `a` (0 is +x, and turning right adds
// to it), moving at `v`. It drives itself; the rider steers and hops.
import { RACE, BIKE, TRAIL, HOP, STREET } from '../config.js';
import { buildCity, touching, clearAt, sees } from './city.js';
import { mulberry32, range } from './rng.js';
import { newMind, think } from './streetbot.js';

const R = STREET.RIDE, V = STREET.RIVALS, P = STREET.PICKUPS, S = STREET.SLIP;
const hit = { solid: null, push: 0, nx: 0, nz: 0 };

// `riders` are { id, name, color, isBot, seat }. The first is the player, put at the city's
// start. `rivals` are { name, color, seat }: each is a seat that is kept filled, with a new
// rider joining near the player whenever the last one has wrecked.
export function createStreet({ seed, riders = [], rivals = [] }) {
  const street = { seed, city: buildCity(seed), t: 0, tick: 0, bikes: [], events: [], rand: mulberry32((seed ^ 0x7f4a7c15) >>> 0), seenAt: 0, broughtAt: -9, longest: 0 };
  for (const r of riders) addBike(street, r, street.city.start);
  street.player = street.bikes[0] || null;
  // Every pickup the city has, and when each was last taken.
  street.pickups = street.city.pickups.map((p, id) => ({ id, kind: p.kind, x: p.x, z: p.z, takenAt: -1e9, by: null }));
  // Hunters and wanderers turn about, so whoever is riding, about half are after the player.
  street.seats = rivals.map((r, i) => ({ ...r, role: i % 2 ? 'wanderer' : 'hunter', skill: range(street.rand, ...V.SKILL), bike: null, lives: 0 }));
  street.fillAt = 0;
  if (street.player) for (const seat of street.seats.slice(0, V.COUNT)) join(street, seat, false);
  return street;
}

// Put a rider on the road at { x, z, a }.
export function addBike(street, who, at) {
  const b = {
    ...who,
    x: at.x, z: at.z, a: at.a, prevX: at.x, prevZ: at.z, prevA: at.a,
    v: R.SPEED * 0.6, steer: 0, input: 0,
    hop: 0, hopV: 0, air: false, airTime: 0, hopCd: 0, slip: 0, slow: 0,
    alive: true, cause: null, born: street.t,
    boost: 0, boostTier: 0, shield: 0, invuln: 0, ownSafe: 0, unstable: 0,
    slipHold: 0, slipChain: 0, slipGap: Infinity, wallDist: Infinity, wallOf: null, wallX: 0, wallZ: 0,
    dist: 0, trail: [], trailClock: 0, earned: 0,
    stats: { top: 0, wrecks: 0, saves: 0, boosts: 0 },
  };
  street.bikes.push(b);
  return b;
}

export function step(street, inputs) {
  const dt = RACE.TICK, { city } = street;
  street.events.length = 0;
  street.t += dt;
  street.tick++;
  if (street.seats.length) crowd(street);
  for (const b of street.bikes) {
    if (!b.alive) continue;
    const inp = b.mind ? think(street, b, street.player) : inputs[b.id] || {};
    b.input = Math.max(-1, Math.min(1, inp.steer || 0));
    b.prevX = b.x; b.prevZ = b.z; b.prevA = b.a;

    // Hop: straight up and down again. There is no steering in the air.
    b.hopCd = Math.max(0, b.hopCd - dt);
    if (inp.jump && !b.air && b.hopCd <= 0) {
      b.air = true; b.airTime = 0; b.hop = 0; b.hopV = HOP.SPEED; b.hopCd = HOP.COOLDOWN;
      street.events.push({ type: 'hop', id: b.id });
    }
    if (b.air) {
      b.airTime += dt;
      b.hopV -= BIKE.GRAVITY * dt;
      b.hop += b.hopV * dt;
      if (b.hop <= 0) { b.hop = 0; b.hopV = 0; b.air = false; street.events.push({ type: 'land', id: b.id }); }
    }

    // The bars follow the controls, and the bike turns with them.
    // Turning in is gentle; letting go, or swapping sides, straightens up at once.
    const want = b.air ? 0 : b.input, most = (Math.abs(want) < Math.abs(b.steer) || want * b.steer < 0 ? R.STEER_BACK : R.STEER_RATE) * dt;
    b.steer += Math.max(-most, Math.min(most, want - b.steer));
    b.unstable = Math.max(0, b.unstable - dt);
    b.invuln = Math.max(0, b.invuln - dt);
    b.ownSafe = Math.max(0, b.ownSafe - dt);
    b.a += b.steer * R.TURN * dt * (b.unstable > 0 ? 0.55 : 1);
    if (b.a > Math.PI) b.a -= Math.PI * 2; else if (b.a < -Math.PI) b.a += Math.PI * 2;

    b.boost = Math.max(0, b.boost - dt);
    if (b.boost === 0) b.boostTier = 0;
    slipstream(street, b);
    const target = R.SPEED * (1 - R.CORNER * Math.abs(b.steer)) + (b.boost > 0 ? P.BOOST_TIERS[b.boostTier - 1].speed : 0) + S.SPEED * b.slip;
    b.v += (target - b.v) * Math.min(1, R.RESPONSE * dt);
    if (b.v > b.stats.top) b.stats.top = b.v;
    b.x += Math.cos(b.a) * b.v * dt; b.z += Math.sin(b.a) * b.v * dt;
    b.dist += b.v * dt;

    collide(street, b);
    if (b.alive) walls(street, b);
    if (!b.alive) continue;
    if (!b.air) collect(street, b);

    // The laser wall: a point every so often, none while in the air or before it is armed.
    b.trailClock += dt;
    if (b.trailClock >= TRAIL.SAMPLE) {
      b.trailClock -= TRAIL.SAMPLE;
      b.trail.push({ x: b.x, z: b.z, t: street.t, s: b.dist, gap: b.air || street.t - b.born < (b.mind ? V.ARM_AFTER : STREET.ARM_AFTER) });
      while (b.trail.length && street.t - b.trail[0].t > STREET.WALL_LIFE + 0.5) b.trail.shift();
    }
  }
}

// Buildings and the like turn a bike aside; a roadblock wrecks it.
function collide(street, b) {
  const { city } = street;
  for (let pass = 0; pass < 2; pass++) {
    const dx = Math.cos(b.a), dz = Math.sin(b.a);
    touching(city, b.x + dx * R.NOSE, b.z + dz * R.NOSE, R.RADIUS, b.air ? b.hop - R.CLEARS : 0, hit);
    const o = hit.solid;
    if (!o) return;
    if (o.wreck) {
      if (b.invuln > 0) return;
      if (saved(street, b, { kind: 'roadblock' })) return;
      wreck(street, b, { kind: 'roadblock' });
      return;
    }
    b.x += hit.nx * hit.push; b.z += hit.nz * hit.push;
    const into = -(dx * hit.nx + dz * hit.nz);
    if (into <= 0) continue;
    const hard = into > R.HEAD_ON;
    // Square on, it bounces back the way a ball would. Otherwise it is turned along the wall.
    const k = hard ? 2 : 1, tx = dx + k * into * hit.nx, tz = dz + k * into * hit.nz;
    b.a = Math.atan2(tz, tx);
    b.v *= hard ? R.BOUNCE_KEEP : 1 - R.SCRAPE * into;
    // Bounced straight back, it is let through its own wall, which is right there.
    if (hard) { b.unstable = R.DAZE; b.steer = 0; b.ownSafe = 1.2; }
    street.events.push({ type: 'scrape', id: b.id, x: b.x + dx * R.NOSE - hit.nx * R.RADIUS, z: b.z + dz * R.NOSE - hit.nz * R.RADIUS, nx: hit.nx, nz: hit.nz, hard, into, what: o.kind });
  }
}

// Is this pickup there to be taken?
export const lying = (street, p) => street.t - p.takenAt >= P.BACK_AFTER;

// A bike on the ground takes any pickup it rides over. The taken one is back later.
function collect(street, b) {
  for (const p of street.pickups) {
    if (Math.abs(p.x - b.x) > P.RADIUS || Math.abs(p.z - b.z) > P.RADIUS || !lying(street, p)) continue;
    if (Math.hypot(p.x - b.x, p.z - b.z) > P.RADIUS) continue;
    if (p.kind === 'shield') {
      if (b.shield >= P.SHIELD_MAX) continue; // left for somebody who can use it
      b.shield++;
    } else {
      giveBoost(b);
      b.stats.boosts++;
    }
    p.takenAt = street.t; p.by = b.id;
    street.events.push({ type: 'pickup', id: b.id, kind: p.kind, pickup: p.id, x: p.x, z: p.z, level: p.kind === 'shield' ? b.shield : b.boostTier });
  }
}

// Start a boost on `b`, from a pickup or from a held slipstream, and return its tier, as
// race.js does. It chains one tier up from a boost that is still burning. While a
// slipstream is being held the chain also outlasts the burn: the next boost goes one up
// from the last, however it came. `least` is the lowest tier it may start at.
function giveBoost(b, least = 1) {
  const holding = b.slipGap <= S.HOLD_GRACE;
  const from = Math.max(b.boost > 0 ? b.boostTier : 0, holding ? b.slipChain : 0);
  b.boostTier = Math.min(P.BOOST_TIERS.length, Math.max(least, from + 1));
  b.boost = P.BOOST_TIERS[b.boostTier - 1].time;
  b.slipChain = holding ? b.boostTier : 0;
  return b.boostTier;
}

// ---------- Slipstream ----------
// How much slipstream a wall `d` meters to the side gives, 0..1: nothing at S.RANGE,
// everything just outside the distance that wrecks.
export function slipGain(d) {
  if (!(d < S.RANGE)) return 0;
  const k = (S.RANGE - d) / (S.RANGE - TRAIL.HALF_WIDTH);
  return Math.min(1, Math.max(0, k)) ** S.CURVE;
}

// The nearest stretch of a living rival's laser wall that `b` is riding alongside: level
// with the bike, and running roughly the way it is heading (either way along it). A wall
// across the bike's path is not a slipstream, it is a wreck about to happen. Sets
// b.wallDist, b.wallOf and where on the wall (b.wallX, b.wallZ); wallOf is null with none.
function wallBeside(street, b) {
  // A stretch is up to about 4 m long, and only its newer end is looked at to throw it out.
  const hx = Math.cos(b.a), hz = Math.sin(b.a), reach = S.RANGE + S.LEVEL + 5;
  let best = S.RANGE;
  b.wallOf = null;
  for (const o of street.bikes) {
    if (o === b || !o.alive) continue;
    const pts = o.trail;
    for (let k = pts.length - 1; k > 0; k--) {
      const q = pts[k], p = pts[k - 1];
      if (street.t - p.t > STREET.WALL_LIFE) break;
      // Most of the wall is nowhere near: those stretches cost two comparisons each.
      if (Math.abs(q.x - b.x) > reach || Math.abs(q.z - b.z) > reach || p.gap || q.gap) continue;
      const ux = q.x - p.x, uz = q.z - p.z, len = Math.hypot(ux, uz);
      if (len < 1e-6 || Math.abs(ux * hx + uz * hz) < S.PARALLEL * len) continue;
      // How far along the stretch the bike is. A little past either end still counts, so
      // the outside of a bend in the wall has no holes in it.
      const along = ((b.x - p.x) * ux + (b.z - p.z) * uz) / len;
      if (along < -S.LEVEL || along > len + S.LEVEL) continue;
      const u = Math.max(0, Math.min(1, along / len)), wx = p.x + ux * u, wz = p.z + uz * u;
      const d = Math.hypot(b.x - wx, b.z - wz);
      if (d < best) { best = d; b.wallOf = o.id; b.wallX = wx; b.wallZ = wz; }
    }
  }
  b.wallDist = b.wallOf === null ? Infinity : best;
}

// Riding beside a rival's wall gives speed, the closer the more, and held long enough it
// pays out a boost, again and again. The same rules as a race's (race.js), on flat ground.
function slipstream(street, b) {
  const dt = RACE.TICK;
  if (b.air) { b.wallOf = null; b.wallDist = Infinity; } else wallBeside(street, b);
  const want = slipGain(b.wallDist);
  // A hop does not break a slipstream: the gain and the charge are held while in the air.
  const flying = b.air && b.airTime <= S.AIR_HOLD;
  if (!flying) {
    b.slip += (want - b.slip) * Math.min(1, (want > b.slip ? S.BUILD : S.FADE) * dt);
    if (want === 0 && b.slip < 0.002) b.slip = 0;
  }
  // The charge and the chain wait out a short break: only S.HOLD_GRACE seconds away from
  // any wall empties the one and ends the other.
  if (flying) { /* held */ } else if (want >= S.HOLD_GAIN) {
    b.slipGap = 0;
    b.slipHold += dt;
    if (b.slipHold >= S.HOLD_TIME - 1e-9) {
      b.slipHold = 0;
      street.events.push({ type: 'slipboost', id: b.id, level: giveBoost(b, S.HOLD_TIER) });
    }
  } else if ((b.slipGap += dt) > S.HOLD_GRACE) { b.slipHold = 0; b.slipChain = 0; }
}

// A shield takes the hit in the bike's place, and nothing else can hurt it for a moment.
// `from` is what it was saved from, as a wreck's cause would say it.
function saved(street, b, from) {
  if (b.shield <= 0) return false;
  b.shield--; b.invuln = 1; b.stats.saves++;
  street.events.push({ type: 'shield', id: b.id, from, left: b.shield });
  return true;
}

// How near two stretches come to each other: (ax, az)-(bx, bz) and (cx, cz)-(dx, dz).
function pointToStretch(px, pz, ax, az, bx, bz) {
  const ux = bx - ax, uz = bz - az, len2 = ux * ux + uz * uz, t = len2 ? Math.max(0, Math.min(1, ((px - ax) * ux + (pz - az) * uz) / len2)) : 0;
  return Math.hypot(px - ax - ux * t, pz - az - uz * t);
}
export function stretchGap(ax, az, bx, bz, cx, cz, dx, dz) {
  const side = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  if (side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0) return 0;
  return Math.min(pointToStretch(ax, az, cx, cz, dx, dz), pointToStretch(bx, bz, cx, cz, dx, dz), pointToStretch(cx, cz, ax, az, bx, bz), pointToStretch(dx, dz, ax, az, bx, bz));
}

// Other riders: their laser walls wreck a bike that rides into one, and pay whoever's wall
// it was. A bike's own wall wrecks it too, all but the newest of it, and pays nobody. A wrecked rider's wall breaks up and is
// gone: it hurts nobody from the moment of the wreck. Two bikes that touch knock each other unsteady.
function walls(street, b) {
  const reach = b.v * RACE.TICK + 4;
  for (const o of street.bikes) {
    if (!o.alive) continue;
    const own = o === b;
    if (!own && !b.air && !o.air && b.unstable <= 0 && Math.hypot(o.x - b.x, o.z - b.z) < V.BUMP) {
      b.unstable = o.unstable = R.DAZE;
      street.events.push({ type: 'bump', id: b.id, other: o.id, x: (b.x + o.x) / 2, z: (b.z + o.z) / 2 });
    }
    if (b.hop > TRAIL.HEIGHT || b.invuln > 0) continue;
    const pts = o.trail, n = pts.length;
    let struck = false;
    // The newest stretch runs from the last point up to just behind the bike itself.
    if (!own && !o.air && n && !pts[n - 1].gap) {
      const q = pts[n - 1], tx = o.x - Math.cos(o.a), tz = o.z - Math.sin(o.a);
      struck = Math.abs(q.x - b.x) <= reach && Math.abs(q.z - b.z) <= reach && stretchGap(b.prevX, b.prevZ, b.x, b.z, q.x, q.z, tx, tz) <= TRAIL.HALF_WIDTH;
    }
    for (let k = n - 1; k > 0 && !struck; k--) {
      const q = pts[k], p = pts[k - 1];
      if (own && (b.ownSafe > 0 || street.t - q.t < STREET.OWN_WALL_AFTER)) continue;
      if (street.t - p.t > STREET.WALL_LIFE) break;
      if (p.gap || q.gap || Math.abs(q.x - b.x) > reach || Math.abs(q.z - b.z) > reach) continue;
      struck = stretchGap(b.prevX, b.prevZ, b.x, b.z, p.x, p.z, q.x, q.z) <= TRAIL.HALF_WIDTH;
    }
    if (!struck) continue;
    if (saved(street, b, { laser: o.id })) return;
    wreck(street, b, { laser: o.id });
    if (own) return;
    o.stats.wrecks++;
    o.earned += STREET.BOUNTY;
    street.events.push({ type: 'bounty', id: o.id, from: b.id, amount: STREET.BOUNTY });
    return;
  }
}

// ---------- The crowd ----------
// A place for a rival to join: near the player, out of their sight if there is such a place,
// and ahead of them when one is being brought into view (`ahead`).
function findSpot(street, ahead) {
  const me = street.player, { city } = street, dx = Math.cos(me.a), dz = Math.sin(me.a);
  // At the very start they are kept further off, so the run opens with room to move.
  const near = street.t < 1 ? V.START_CLEAR : V.NEAR[0];
  let best = null, top = -1e9;
  for (const far of [near + V.NEAR[1] - V.NEAR[0], V.FAR]) {
    for (const s of city.spots) {
      const rx = s.x - me.x, rz = s.z - me.z, d = Math.hypot(rx, rz);
      if (d < near || d > far) continue;
      const front = (rx * dx + rz * dz) / d;
      if (ahead && front < 0.35) continue;
      let score = front * (ahead ? 2 : 0.8) - d / V.NEAR[1] + street.rand() * 0.7;
      if (score < top - 1.2) continue;
      if (!sees(city, me.x, me.z, s.x, s.z)) score += 1.2;
      if (score <= top) continue;
      if (street.bikes.some((o) => o.alive && Math.hypot(o.x - s.x, o.z - s.z) < V.APART)) continue;
      top = score; best = s;
    }
    if (best) break;
  }
  if (!best) return null;
  // Facing the way that brings it toward where the player is going.
  const lead = me.alive ? me.v * 1.2 : 0, tx = me.x + dx * lead - best.x, tz = me.z + dz * lead - best.z;
  const a = tx * Math.cos(best.a) + tz * Math.sin(best.a) >= 0 ? best.a : best.a - Math.PI;
  return { x: best.x, z: best.z, a: a < -Math.PI ? a + Math.PI * 2 : a };
}

// Fill a seat with a new rider.
function join(street, seat, ahead) {
  const at = findSpot(street, ahead);
  if (!at) return null;
  if (seat.bike) street.bikes.splice(street.bikes.indexOf(seat.bike), 1);
  const b = addBike(street, { id: `${seat.seat}.${++seat.lives}`, name: seat.name, color: seat.color, isBot: true, seat: seat.seat }, at);
  b.mind = newMind(seat.role, seat.skill, at.a);
  if (ahead) b.mind.drawn = street.t + 6;
  b.v = R.SPEED;
  seat.bike = b;
  street.events.push({ type: 'join', id: b.id });
  return b;
}

// Is rival `b` in front of the player, where they can see it?
function inView(street, b) {
  const me = street.player, rx = b.x - me.x, rz = b.z - me.z, d = Math.hypot(rx, rz);
  if (d > V.SEEN_WITHIN) return false;
  if (d > 6 && (rx * Math.cos(me.a) + rz * Math.sin(me.a)) / d < V.SEEN_CONE) return false;
  return sees(street.city, me.x, me.z, b.x, b.z);
}

// Keep rivals near the player, and one in view often enough.
function crowd(street) {
  const me = street.player;
  let riding = 0;
  for (const seat of street.seats) {
    const b = seat.bike;
    if (!b || !b.alive) continue;
    riding++;
    if (street.tick % 30 === seat.seat % 30 && Math.hypot(b.x - me.x, b.z - me.z) > V.FAR) join(street, seat, false);
  }
  // A rival short: another joins, in a seat whose last rider's wall has finished breaking up.
  if (riding < Math.min(V.COUNT, street.seats.length) && street.t >= street.fillAt) {
    const free = street.seats.find((seat) => !seat.bike || (!seat.bike.alive && street.t - seat.bike.wreckT > STREET.WALL_DIES + 0.1));
    if (free && join(street, free, false)) street.fillAt = street.t + 0.25;
  }
  if (street.tick % 6 || !me.alive) { if (!me.alive) street.seenAt = street.t; return; }
  let far = null, most = 0;
  for (const seat of street.seats) {
    const b = seat.bike;
    if (!b || !b.alive) continue;
    if (inView(street, b)) { street.seenAt = street.t; return; }
    const d = Math.hypot(b.x - me.x, b.z - me.z);
    if (d > most) { most = d; far = seat; }
  }
  street.longest = Math.max(street.longest, street.t - street.seenAt);
  if (far && street.t - street.seenAt > V.BRING_AFTER && street.t - street.broughtAt > 2 && join(street, far, true)) street.broughtAt = street.t;
}

export function wreck(street, b, cause) {
  b.alive = false;
  b.cause = cause;
  b.wreckT = street.t;
  if (b.mind) street.fillAt = Math.max(street.fillAt, street.t + V.RESPAWN);
  b.slip = 0; b.slipHold = 0; b.slipChain = 0; b.slipGap = Infinity; b.wallOf = null; b.wallDist = Infinity;
  street.events.push({ type: 'wreck', id: b.id, cause, x: b.x, z: b.z });
}
