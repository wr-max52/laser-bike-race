// Open Street: riding a city in any direction. Pure rules with no rendering, like race.js.
// A bike is at (x, z) on flat ground, facing heading `a` (0 is +x, and turning right adds
// to it), moving at `v`. It drives itself; the rider steers and hops.
import { RACE, BIKE, TRAIL, HOP, STREET } from '../config.js';
import { buildCity, touching } from './city.js';
import { mulberry32 } from './rng.js';

const R = STREET.RIDE;
const hit = { solid: null, push: 0, nx: 0, nz: 0 };

// `riders` are { id, name, color, isBot }. The first is put at the city's start.
export function createStreet({ seed, riders = [] }) {
  const street = { seed, city: buildCity(seed), t: 0, bikes: [], events: [], rand: mulberry32((seed ^ 0x7f4a7c15) >>> 0) };
  for (const r of riders) addBike(street, r, street.city.start);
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
    boost: 0, boostTier: 0, shield: 0, invuln: 0, unstable: 0,
    dist: 0, trail: [], trailClock: 0,
    stats: { top: 0, wrecks: 0 },
  };
  street.bikes.push(b);
  return b;
}

export function step(street, inputs) {
  const dt = RACE.TICK, { city } = street;
  street.events.length = 0;
  street.t += dt;
  for (const b of street.bikes) {
    if (!b.alive) continue;
    const inp = inputs[b.id] || {};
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
    const want = b.air ? 0 : b.input, most = R.STEER_RATE * dt;
    b.steer += Math.max(-most, Math.min(most, want - b.steer));
    b.unstable = Math.max(0, b.unstable - dt);
    b.invuln = Math.max(0, b.invuln - dt);
    b.a += b.steer * R.TURN * dt * (b.unstable > 0 ? 0.55 : 1);
    if (b.a > Math.PI) b.a -= Math.PI * 2; else if (b.a < -Math.PI) b.a += Math.PI * 2;

    b.boost = Math.max(0, b.boost - dt);
    if (b.boost === 0) b.boostTier = 0;
    const target = R.SPEED * (1 - R.CORNER * Math.abs(b.steer));
    b.v += (target - b.v) * Math.min(1, R.RESPONSE * dt);
    if (b.v > b.stats.top) b.stats.top = b.v;
    b.x += Math.cos(b.a) * b.v * dt; b.z += Math.sin(b.a) * b.v * dt;
    b.dist += b.v * dt;

    collide(street, b);
    if (!b.alive) continue;

    // The laser wall: a point every so often, none while in the air or before it is armed.
    b.trailClock += dt;
    if (b.trailClock >= TRAIL.SAMPLE) {
      b.trailClock -= TRAIL.SAMPLE;
      b.trail.push({ x: b.x, z: b.z, t: street.t, s: b.dist, gap: b.air || street.t - b.born < STREET.ARM_AFTER });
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
      if (b.shield > 0) { b.shield--; b.invuln = 1; street.events.push({ type: 'shield', id: b.id }); return; }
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
    if (hard) { b.unstable = R.DAZE; b.steer = 0; }
    street.events.push({ type: 'scrape', id: b.id, x: b.x + dx * R.NOSE - hit.nx * R.RADIUS, z: b.z + dz * R.NOSE - hit.nz * R.RADIUS, nx: hit.nx, nz: hit.nz, hard, into, what: o.kind });
  }
}

export function wreck(street, b, cause) {
  b.alive = false;
  b.cause = cause;
  b.wreckT = street.t;
  street.events.push({ type: 'wreck', id: b.id, cause, x: b.x, z: b.z });
}
