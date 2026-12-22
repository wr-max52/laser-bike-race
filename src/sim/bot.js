// Bot riders. Every so often each bot tries a few steering plans in a quick
// look-ahead and keeps the one that survives longest, with a pull toward pickups.
// Skill (0..1) sets how far ahead it looks, how fast it reacts and how often it slips.
import { BIKE, PICKUPS, HOP, SLIP, BUMP } from '../config.js';
import { hitsSomething, nearestWall, slipGain, lateralPush, keepSide, slopeAt } from './race.js';

const PLANS = [
  [-1, -1], [0, 0], [1, 1],
  [-1, 0], [1, 0],
  [-1, 1], [1, -1],
];

export function createBrain(skill, rand) {
  return { skill, rand, next: 0, plan: PLANS[1], planT: 0, half: 0.4, jump: false, salt: Math.floor(rand() * 4294967296) };
}

// Does this bot overlook this pickup? Decided once per bot and pickup, so it does
// not change its mind halfway there. It can still ride through one by luck.
function overlooks(brain, p) {
  return (Math.imul(p.id + 1, 2654435761) ^ brain.salt) >>> 0 < PICKUPS.BOT_MISS * 4294967296;
}

// Distance from a point to the wall another bike will have laid by time t,
// assuming it keeps its current speed and sideways drift.
function nearPredictedWall(o, t, s, x) {
  const es = o.s + o.v * t, ex = o.x + o.vx * t;
  if (s > es - 2 || s < o.s) return false;
  const u = (s - o.s) / (es - o.s || 1);
  return Math.abs(x - (o.x + (ex - o.x) * u)) < 1.1;
}

// Would a bike at (s, x) be touching another bike at time t, if that one keeps its
// speed and sideways drift? Touching is a bump at best, so bots keep off each other.
function nearPredictedBike(o, t, s, x) {
  return Math.abs(s - (o.s + o.v * t)) < BUMP.BOT_ROOM_S && Math.abs(x - (o.x + o.vx * t)) < BUMP.BOT_ROOM_X;
}

const at = { th: 0 };

function simulatePlan(race, b, brain, plan, horizon, dt, others, slipWant = 0) {
  const R = race.R;
  const thMax = race.track.thMax;
  let s = b.s, th = b.th, om = b.om;
  const half = horizon / 2;
  let score = 0, flown = false;
  // A shot is worth more the further back the bot is: the leader only wants to deny it.
  let ahead = 0, alive = 0;
  for (const o of race.bikes) if (o.alive) { alive++; if (o.s > b.s) ahead++; }
  const shotWant = 10 + (PICKUPS.SHOT_BOT_WANT - 10) * (alive > 1 ? ahead / (alive - 1) : 0);
  for (let t = dt; t <= horizon; t += dt) {
    const input = t < half ? plan[0] : plan[1];
    om += lateralPush(slopeAt(race.track, s, th), om, input, R) * dt;
    const s0 = s, x0 = th * R;
    th += om * dt;
    if (Math.abs(th) > thMax) {
      const sg = Math.sign(th);
      // This plan rides off the lip: a little fun in itself, and worth more when a
      // floating pickup hangs just ahead on that side.
      if (om * sg > 0.05 && !flown) {
        flown = true;
        score += BIKE.LIP_BOT_WANT;
        for (const p of race.pickups) if (p.h && p.th * sg > 0 && p.s - s > 2 && p.s - s < PICKUPS.FLOAT_BOT_AHEAD) score += PICKUPS.FLOAT_BOT_WANT;
      }
      th = sg * thMax; om = 0;
    }
    s += b.v * dt;
    at.th = th; om = keepSide(race.track, s, at, om); th = at.th;
    if (hitsSomething(race, b, s0, x0, s, th * R, 0, race.t + t)) return -1000 + t * 100;
    for (const o of others) if (nearPredictedWall(o, t, s, th * R)) return -600 + t * 100;
    for (const o of others) if (!o.close && nearPredictedBike(o, t, s, th * R)) return -400 + t * 100;
    // Slipstream is worth riding beside, from a safe distance. A wall further out than
    // the slipstream reaches still pulls a little, so a bot drifts over to one it can see
    // rather than only using one it happens to be next to.
    if (slipWant > 0) {
      const w = nearestWall(race, b, s, th * R, SLIP.BOT_SEEK, b.s);
      if (w && w.d >= SLIP.BOT_MARGIN) score += (slipGain(w.d) + SLIP.BOT_PULL * (1 - w.d / SLIP.BOT_SEEK)) * slipWant * dt;
    }
    for (const p of race.pickups) {
      if (p.h || (p.pair !== null && b.takenPairs.has(p.pair)) || overlooks(brain, p)) continue;
      if (Math.abs(p.s - s) < PICKUPS.RADIUS_S && Math.abs((p.th - th) * R) < PICKUPS.RADIUS_X) score += p.type === 'shot' ? shotWant : 25;
    }
  }
  // Mild preference for the lower part of the pipe, where there is room to dodge.
  return score - Math.abs(th) * 3;
}

// Would hopping right now carry the bike over whatever is ahead and land it safely?
// Mirrors the hop in race.js: no steering in the air, then a moment back on the deck.
function hopSurvives(race, b, dt) {
  const R = race.R;
  const thMax = race.track.thMax;
  let s = b.s, th = b.th, om = b.om, h = 0, hv = HOP.SPEED, air = true;
  for (let t = dt; t <= 2 * HOP.SPEED / BIKE.GRAVITY + 0.35; t += dt) {
    if (!air) om += lateralPush(slopeAt(race.track, s, th), om, 0, R) * dt;
    const s0 = s, x0 = th * R;
    th += om * dt;
    if (Math.abs(th) > thMax) { th = Math.sign(th) * thMax; om = 0; }
    s += b.v * dt;
    at.th = th; om = keepSide(race.track, s, at, om); th = at.th;
    if (air) { hv -= BIKE.GRAVITY * dt; h += hv * dt; if (h <= 0) { h = 0; air = false; } }
    if (hitsSomething(race, b, s0, x0, s, th * R, h, race.t + t)) return false;
  }
  return true;
}

// Returns the steering (-1, 0 or 1). `brain.jump` is set when the bot also wants to hop.
export function botInput(race, b, brain) {
  brain.jump = false;
  if (!b.alive || b.air) return b.air ? 0 : brain.plan[0];
  brain.planT += 1 / 60;
  if (race.t < brain.next) {
    return brain.planT < brain.half ? brain.plan[0] : brain.plan[1];
  }
  const { skill, rand } = brain;
  brain.next = race.t + 0.25 - skill * 0.17 + rand() * 0.05;

  const horizon = 0.55 + skill * 0.6;
  const R = race.R;
  const others = [];
  for (const o of race.bikes) {
    if (o === b || !o.alive || o.air) continue;
    if (o.s < b.s - 20 || o.s > b.s + 80) continue;
    const near = { s: o.s, x: o.th * R, v: o.v, vx: o.om * R * 0.5, close: false };
    // One that is already too close can't be planned around: every plan would look the same.
    near.close = nearPredictedBike(near, 0, b.s, b.th * R);
    others.push(near);
  }
  // Bots go looking for a slipstream, but they do not stack it: once one has paid out
  // its kick, the bot stops seeking walls until that chain has ended.
  const slipWant = b.slipChain > 0 ? 0 : skill * SLIP.BOT_WANT / horizon;
  let best = PLANS[1], bestScore = -Infinity;
  for (const plan of PLANS) {
    let sc = simulatePlan(race, b, brain, plan, horizon, 1 / 30, others, slipWant);
    if (plan === brain.plan) sc += 2; // don't dither
    sc += (rand() - 0.5) * 6;          // personality
    if (sc > bestScore) { bestScore = sc; best = plan; }
  }
  // Lower-skill bots sometimes make a bad call.
  if (rand() < (1 - skill) * 0.08) best = PLANS[Math.floor(rand() * PLANS.length)];
  // Every plan ends in a wreck: hop it if the hop is ready and gets the bike clear.
  if (bestScore < -500 && b.hopCd <= 0 && rand() < HOP.BOT_USE + skill * (1 - HOP.BOT_USE) && hopSurvives(race, b, 1 / 30)) brain.jump = true;
  brain.plan = best;
  brain.half = horizon / 2;
  brain.planT = 0;
  return best[0];
}
