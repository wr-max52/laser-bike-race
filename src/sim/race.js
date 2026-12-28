// Race simulation. Pure logic with no rendering, so it can later run on a server
// for real multiplayer. Each bike is described in track space:
//   s  distance along the track      th  angle around the pipe (0 = bottom)
//   om angular speed around the pipe h   height above the lip while airborne
//   hop height off the deck during a hop (straight out from the surface)
import { RACE, TRACK, BIKE, TRAIL, PICKUPS, OBSTACLES, HOP, FINISH, SLIP, SPLIT, BUMP, betFor } from '../config.js';
import { buildTrack, splitAt, splitMargin, wallAngle } from './track.js';
import { mulberry32, range } from './rng.js';
import { settle } from './economy.js';

const BIKE_LEN = 2.4;

// `bet` is the ante (10, 100, 1,000 or 10,000). It decides the pickup mix and the payouts.
export function createRace({ seed, racers, bet: ante }) {
  const bet = betFor(ante);
  const track = buildTrack(seed, bet.finish);
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const R = track.radius;
  const n = racers.length;

  // The grid is shuffled for every race, so nobody starts in the same spot each time.
  // It has a random stream of its own, so the rest of the layout stays what it was for a seed.
  const gridRand = mulberry32(seed ^ 0x2f6b1d35);
  const slots = racers.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(gridRand() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }

  const bikes = racers.map((r, i) => {
    const th = n === 1 ? 0 : -RACE.GRID_SPREAD + (2 * RACE.GRID_SPREAD * slots[i]) / (n - 1);
    return {
      ...r,
      s: RACE.START_S, prevS: RACE.START_S,
      th, prevTh: th, om: 0,
      v: BIKE.SPEED_START * bet.pace,
      h: 0, hv: 0, air: false, airTime: 0,
      hop: 0, hopV: 0, lip: false, hopCd: 0,
      slip: 0, wallDist: Infinity, wallX: 0, wallOf: null,
      alive: true, wreckT: 0, cause: null,
      boost: 0, boostTier: 0, slipHold: 0, slipChain: 0, slipGap: Infinity, shield: 0, invuln: 0, slow: 0, takenPairs: new Set(),
      unstable: 0, bumpGrace: 0,
      input: 0,
      trail: [], trailClock: 0,
      // What the race report shows: top speed in m/s, rivals taken out, pickups taken,
      // shots that landed and crashes a shield soaked up.
      stats: { top: 0, kills: 0, boosts: 0, shields: 0, shots: 0, hits: 0, saves: 0 },
    };
  });

  // Roadblocks along the whole track, decided up front from the seed. Lower bets space
  // them further apart and double them up less often.
  const obstacles = [];
  for (let s = OBSTACLES.FIRST; s < track.length - 50; s += range(rand, OBSTACLES.GAP_MIN * bet.blockGap, OBSTACLES.GAP_MAX * bet.blockGap)) {
    const count = rand() < bet.doubles ? 2 : 1;
    let lastC = null;
    for (let k = 0; k < count; k++) {
      let c = range(rand, -1.25, 1.25);
      if (lastC !== null && Math.abs(c - lastC) < 0.9) c = lastC > 0 ? lastC - 1.1 : lastC + 1.1;
      lastC = c;
      const half = range(rand, OBSTACLES.HALF_ANGLE_MIN, OBSTACLES.HALF_ANGLE_MAX);
      obstacles.push({ s: s + k * range(rand, 0, 18), len: range(rand, OBSTACLES.LEN_MIN, OBSTACLES.LEN_MAX), th0: c - half, th1: c + half, height: OBSTACLES.HEIGHT });
    }
  }
  obstacles.sort((a, b) => a.s - b.s);
  const inSplit = (o) => splitAt(track, o.s) > 0 || splitAt(track, o.s + o.len) > 0;
  // Some of them slide across the pipe. A separate random stream decides which, so the
  // layout above stays what it was for a given seed.
  const moveRand = mulberry32(seed ^ 0x51ed270b);
  const edge = track.thMax - 0.06;
  for (const o of obstacles) {
    const pick = moveRand(), reach = range(moveRand, OBSTACLES.MOVE_REACH_MIN, OBSTACLES.MOVE_REACH_MAX) / R;
    const period = range(moveRand, OBSTACLES.MOVE_PERIOD_MIN, OBSTACLES.MOVE_PERIOD_MAX), phase = moveRand() * Math.PI * 2;
    if (o.s < OBSTACLES.MOVE_FIRST || pick >= bet.moving || inSplit(o)) continue;
    // Keep the whole trip on the deck: pull the middle in from a lip if it needs the room.
    const half = (o.th1 - o.th0) / 2, room = edge - half;
    const amp = Math.min(reach, room);
    const mid = Math.max(-room + amp, Math.min(room - amp, (o.th0 + o.th1) / 2));
    o.th0 = mid - half; o.th1 = mid + half;
    o.move = { amp, rate: (Math.PI * 2) / period, phase };
  }
  // In a split the two routes are the same: every roadblock sits wholly on one side
  // and has a twin in the mirrored spot on the other. Twins would double how many
  // there are, so every other roadblock in a split is taken out first.
  const ridge = SPLIT.MARGIN / R;
  obstacles.filter(inSplit).forEach((o, i) => {
    if (i % 2) { obstacles.splice(obstacles.indexOf(o), 1); return; }
    const half = (o.th1 - o.th0) / 2, mid = (o.th0 + o.th1) / 2;
    const c = Math.max(ridge + half, Math.abs(mid));
    o.th0 = c - half; o.th1 = c + half;
    obstacles.push({ ...o, th0: -o.th1, th1: -o.th0 });
  });
  obstacles.sort((a, b) => a.s - b.s);
  // The run to the finish line is clear. Taking these out last leaves the rest of the
  // layout what it was for a seed.
  const finishS = RACE.START_S + bet.finish;
  const clear = obstacles.findIndex((o) => o.s + o.len > finishS - OBSTACLES.FINISH_CLEAR);
  if (clear >= 0) obstacles.length = clear;

  const race = {
    seed, track, rand, R,
    bet,
    t: -RACE.COUNTDOWN,
    phase: 'countdown',
    bikes, obstacles,
    pickups: [], pickupId: 0,
    shots: [], shotId: 0,
    finishS,
    finisher: null,          // id of the first rider across the finish line, if anyone made it
    after: false,            // the race is over and the living bikes are on their lap of honour
    events: [],
    result: null,
    standings: null,         // the final order with every rider's numbers, set when the race ends
    opened: 0,               // how many of the bet's opening list have been placed
    openEnd: -Infinity,      // where the furthest of them sits
    surged: 0,               // how many of the bet's surges have gone off
  };
  // At all but the mayhem bet the opening pickups sit past the point where the laser walls switch on.
  const firstPickup = RACE.START_S + BIKE.SPEED_START * bet.pace * bet.first;
  for (let i = 0; i < race.bet.slots(n); i++) spawnPickup(race, firstPickup + i * 70);  // the opening set spaces itself
  for (let i = 0; i < PICKUPS.FLOAT_COUNT; i++) spawnPickup(race, firstPickup + 100 + i * 160, true);
  return race;
}

function spawnPickup(race, minS, float = false) {
  const { rand } = race;
  // The first deck pickups of a race are set: the bet's opening list, in order up the track.
  // Each sits past the one before, and nothing random is placed in among them. After it
  // the bet's chances decide.
  const { bet } = race;
  const set = float ? undefined : bet.opening[race.opened];
  const shield = set ? set === 'shield' : rand() < bet.shield;
  const isShot = set ? set === 'shot' : !float && rand() < bet.shot;
  const thMax = race.track.thMax;
  if (set) minS = Math.max(minS, race.openEnd + PICKUPS.OPENING_GAP);
  else if (!float) minS = Math.max(minS, race.openEnd + 15);
  for (let tries = 0; tries < 20; tries++) {
    const s = minS + range(rand, 0, set ? PICKUPS.OPENING_JITTER + tries * 10 : PICKUPS.SPAWN_AHEAD_MAX - PICKUPS.SPAWN_AHEAD_MIN);
    // In a split both routes get the same: only boost pairs, one boost on each side.
    const split = splitAt(race.track, s - PICKUPS.RADIUS_S) > 0 || splitAt(race.track, s + PICKUPS.RADIUS_S) > 0;
    if (split && (float || shield || isShot)) continue;
    if (float) {
      // One pickup above a lip. The run up to it and the landing after stay clear of roadblocks.
      const sg = rand() < 0.5 ? -1 : 1;
      const edge = (o) => { const m = o.move ? o.move.amp : 0; return sg > 0 ? o.th1 + m > thMax - 0.45 : o.th0 - m < -thMax + 0.45; };
      if (race.obstacles.some((o) => o.s > s - 90 && o.s < s + 70 && edge(o))) continue;
      if (race.pickups.some((p) => Math.abs(p.s - s) < 15)) continue;
      race.pickups.push({ id: race.pickupId++, s, th: sg * thMax, h: PICKUPS.FLOAT_H, pair: null, type: shield ? 'shield' : 'boost' });
      return;
    }
    // Boosts come as a pair side by side across the pipe, too far apart to take both.
    const spread = PICKUPS.PAIR_SPREAD / 2;
    const single = shield || isShot;
    const ths = single ? [range(rand, -1.2, 1.2)] : [split ? 0 : range(rand, -1.2 + spread, 1.2 - spread)].map((c) => [c - spread, c + spread])[0];
    // A moving roadblock keeps its whole path clear of pickups.
    const blocked = ths.some((th) => race.obstacles.some((o) => { const m = o.move ? o.move.amp : 0; return Math.abs(o.s - s) < 18 && th > o.th0 - m - 0.25 && th < o.th1 + m + 0.25; }));
    const crowded = race.pickups.some((p) => Math.abs(p.s - s) < 15);
    if (blocked || crowded) continue;
    const pair = single ? null : race.pickupId;
    for (const th of ths) race.pickups.push({ id: race.pickupId++, s, th, pair, type: isShot ? 'shot' : shield ? 'shield' : 'boost' });
    if (set) { race.opened++; race.openEnd = s; }
    return;
  }
}

const floating = (race) => race.pickups.reduce((n, p) => n + (p.h ? 1 : 0), 0);

// A boost pair takes one slot, like a single shield. Floating pickups have slots of their own.
function pickupSlots(race) {
  const pairs = new Set();
  let n = 0;
  for (const p of race.pickups) {
    if (p.h) continue;
    if (p.pair === null) n++;
    else if (!pairs.has(p.pair)) { pairs.add(p.pair); n++; }
  }
  return n;
}

export function leader(race) {
  let best = null;
  for (const b of race.bikes) if (b.alive && (!best || b.s > best.s)) best = b;
  return best;
}

export function aliveCount(race) {
  return race.bikes.reduce((n, b) => n + (b.alive ? 1 : 0), 0);
}

// One fixed step. inputs: { [bikeId]: steer } or { [bikeId]: { steer, jump } },
// where steer is -1..1 and jump asks for a hop this tick.
export function step(race, inputs) {
  const dt = RACE.TICK;
  race.events.length = 0;
  const wallsWereOff = race.t < TRAIL.ARM_AFTER;
  race.t += dt;

  if (race.phase === 'countdown') {
    if (race.t >= 0) { race.phase = 'racing'; race.events.push({ type: 'go' }); }
    return;
  }
  // After the flag the living bikes ride on, a lap of honour: nothing counts any more.
  const after = race.phase === 'finished';
  if (after && !race.after) {
    race.after = true;
    race.pickups.length = 0;
    race.shots.length = 0;
    race.obstacles.length = 0; // the roadblocks come off the track
  }

  if (wallsWereOff && race.t >= TRAIL.ARM_AFTER) race.events.push({ type: 'walls' });

  // A surge: every living rider gets a boost at the same moment.
  if (!after && race.t >= race.bet.surges[race.surged]) {
    race.surged++;
    for (const b of race.bikes) if (b.alive) race.events.push({ type: 'surge', id: b.id, level: giveBoost(b) });
  }

  const progress = Math.min(1, race.t / RACE.DURATION);
  const baseSpeed = (BIKE.SPEED_START + (BIKE.SPEED_END - BIKE.SPEED_START) * progress) * race.bet.pace;
  const { R } = race;
  const thMax = race.track.thMax;

  for (const b of race.bikes) {
    if (!b.alive) continue;
    const inp = inputs[b.id];
    b.input = (typeof inp === 'object' && inp ? inp.steer : inp) || 0;
    b.prevS = b.s; b.prevTh = b.th;

    // Hop: off the deck, or within a moment of riding off the lip (coyote time),
    // where it adds to the jump. Either way it starts the cooldown.
    b.hopCd = Math.max(0, b.hopCd - dt);
    if (typeof inp === 'object' && inp && inp.jump && b.hopCd <= 0) {
      const late = b.air && b.lip && b.airTime <= HOP.COYOTE;
      if (!b.air || late) {
        if (late) b.hv += HOP.SPEED;
        else { b.air = true; b.lip = false; b.airTime = 0; b.hop = 0; b.hopV = HOP.SPEED; }
        b.hopCd = HOP.COOLDOWN;
        race.events.push({ type: 'hop', id: b.id, late });
      }
    }

    // Slipstream: how close the nearest rival wall is decides how much speed it gives.
    const near = b.air ? null : nearestWall(race, b, b.s, b.th * R, SLIP.RANGE);
    b.wallDist = near ? near.d : Infinity;
    b.wallX = near ? near.x : 0;
    b.wallOf = near ? near.id : null;
    const want = slipGain(b.wallDist);
    // A jump does not break a slipstream: for the first SLIP.AIR_HOLD seconds in the air
    // the gain and the charge stay exactly as they were, so a rider can hop a wall and
    // carry on. A longer flight loses them like any other break.
    const flying = b.air && b.airTime <= SLIP.AIR_HOLD;
    if (!flying) {
      b.slip += (want - b.slip) * Math.min(1, (want > b.slip ? SLIP.BUILD : SLIP.FADE) * dt);
      if (want === 0 && b.slip < 0.002) b.slip = 0;
    }
    // A slipstream held without a break charges up and pays out a boost, again and again.
    // What counts is where the bike is now, not the gain still fading from where it was.
    // A short break (a gap in the wall) is forgiven.
    if (flying) { /* held */ } else if (want >= SLIP.HOLD_GAIN) {
      b.slipGap = 0;
      b.slipHold += dt;
      if (b.slipHold >= SLIP.HOLD_TIME - 1e-9) {
        b.slipHold = 0;
        race.events.push({ type: 'slipboost', id: b.id, level: giveBoost(b, SLIP.HOLD_TIER) });
      }
    } else if ((b.slipGap += dt) > SLIP.HOLD_GRACE) { b.slipHold = 0; b.slipChain = 0; }

    let target = baseSpeed + (b.boost > 0 ? PICKUPS.BOOST_TIERS[b.boostTier - 1].speed : 0) + SLIP.SPEED * b.slip - (b.slow > 0 ? PICKUPS.SLOW_SPEED : 0);
    // On the lap of honour a bike eases off and rolls to a stop before the road runs out.
    if (after) target = Math.min(target, Math.max(0, (race.track.length - FINISH.STOP_BEFORE - b.s) * FINISH.STOP_RATE));
    b.slow = Math.max(0, b.slow - dt);
    b.v += (target - b.v) * Math.min(1, BIKE.SPEED_RESPONSE * dt);
    if (!after && b.v > b.stats.top) b.stats.top = b.v;
    b.boost = Math.max(0, b.boost - dt);
    if (b.boost === 0) b.boostTier = 0;
    b.invuln = Math.max(0, b.invuln - dt);
    b.unstable = Math.max(0, b.unstable - dt);
    b.bumpGrace = Math.max(0, b.bumpGrace - dt);

    if (!b.air) {
      b.om += lateralPush(slopeAt(race.track, b.s, b.th), b.om, b.input, R) * dt;
      b.th += b.om * dt;
      if (Math.abs(b.th) >= thMax) {
        const sg = Math.sign(b.th);
        b.th = sg * thMax;
        if (b.om * sg > 0.05) {
          // Off the lip: fly straight up out of the pipe and fall back onto the same wall.
          b.air = true; b.lip = true; b.airTime = 0;
          b.h = 0; b.hv = Math.abs(b.om) * R * BIKE.LAUNCH_KEEP;
          b.om = 0;
          race.events.push({ type: 'jump', id: b.id });
        } else b.om = 0;
      }
      b.om = keepSide(race.track, b.s, b, b.om);
    } else if (!b.lip) {
      // Hopping: no steering in the air; the bike keeps drifting the way it was going.
      b.airTime += dt;
      b.th += b.om * dt;
      if (Math.abs(b.th) >= thMax) { b.th = Math.sign(b.th) * thMax; b.om = 0; }
      b.om = keepSide(race.track, b.s, b, b.om);
      b.hopV -= BIKE.GRAVITY * dt;
      b.hop += b.hopV * dt;
      if (b.hop <= 0) {
        b.air = false; b.hop = 0; b.hopV = 0;
        race.events.push({ type: 'land', id: b.id, hop: true });
      }
    } else {
      b.airTime += dt;
      b.hv -= BIKE.GRAVITY * dt;
      b.h += b.hv * dt;
      if (b.h <= 0) {
        const sg = Math.sign(b.th);
        b.air = false; b.lip = false; b.h = 0;
        b.om = -sg * (Math.abs(b.hv) * BIKE.LAND_KEEP) / R;
        b.th = sg * (thMax - 0.001);
        race.events.push({ type: 'land', id: b.id });
      }
    }
    b.s += b.v * dt;

    // Laser trail: drop a point on a timer while on the pipe; break the wall while airborne.
    b.trailClock += dt;
    if (b.air) {
      if (b.trail.length && !b.trail[b.trail.length - 1].gap) b.trail.push({ s: b.s, x: b.th * R, t: race.t, gap: true });
    } else if (b.trailClock >= TRAIL.SAMPLE && race.t >= TRAIL.ARM_AFTER && b.v > 1) {
      b.trailClock = 0;
      b.trail.push({ s: b.s, x: b.th * R, t: race.t, gap: false });
    }
  }

  // Fade old trail points, including those of wrecked bikes.
  for (const b of race.bikes) {
    while (b.trail.length && race.t - b.trail[0].t > race.bet.wallLife) b.trail.shift();
  }

  collide(race);
  // After the flag nothing is picked up and nobody can win.
  if (after) return;

  // Pickups
  for (const b of race.bikes) {
    if (!b.alive || (b.air && !b.lip)) continue;
    for (let i = race.pickups.length - 1; i >= 0; i--) {
      const p = race.pickups[i];
      if (p.pair !== null && b.takenPairs.has(p.pair)) continue;
      // A floating pickup is only for a bike in the air off its lip; the rest only for bikes on the deck.
      const got = p.h
        ? b.air && b.th * p.th > 0 && Math.abs(p.s - b.s) < PICKUPS.FLOAT_RADIUS_S && Math.abs(p.h - b.h) < PICKUPS.FLOAT_RADIUS_H
        : !b.air && Math.abs(p.s - b.s) < PICKUPS.RADIUS_S && Math.abs((p.th - b.th) * R) < PICKUPS.RADIUS_X;
      if (got) {
        race.pickups.splice(i, 1);
        if (p.pair !== null) b.takenPairs.add(p.pair);
        // `level` is the boost tier or the shield layers the bike has after taking it.
        let level = 0;
        if (p.type === 'boost') {
          level = giveBoost(b);
          b.stats.boosts++;
        } else if (p.type === 'shot') { fire(race, b); b.stats.shots++; }
        else { level = b.shield = Math.min(PICKUPS.SHIELD_MAX, b.shield + 1); b.stats.shields++; }
        race.events.push({ type: 'pickup', id: b.id, kind: p.type, float: !!p.h, level });
      }
    }
  }
  flyShots(race, dt);

  const lead = leader(race);
  const want = race.bet.slots(race.bikes.length);
  if (lead) {
    // Drop pickups the whole pack has passed, then top back up ahead of the leader.
    let last = Infinity;
    for (const b of race.bikes) if (b.alive) last = Math.min(last, b.s);
    race.pickups = race.pickups.filter((p) => p.s > last - 10);
    for (let i = 0; i < want && pickupSlots(race) < want; i++) spawnPickup(race, lead.s + PICKUPS.SPAWN_AHEAD_MIN);
    for (let i = 0; i < PICKUPS.FLOAT_COUNT && floating(race) < PICKUPS.FLOAT_COUNT; i++) spawnPickup(race, lead.s + PICKUPS.SPAWN_AHEAD_MIN, true);
  }

  // First across the finish line ends the race and earns the bonus. If two cross in
  // the same tick, the one who got there earlier in the tick has it.
  let firstAt = Infinity;
  for (const b of race.bikes) {
    if (!b.alive || b.s < race.finishS || b.prevS >= race.finishS) continue;
    const at = (race.finishS - b.prevS) / (b.s - b.prevS);
    if (at < firstAt) { firstAt = at; race.finisher = b.id; }
  }
  if (race.finisher !== null) { finish(race); return; }

  // Last rider standing wins on the spot and takes the whole pot.
  const alive = aliveCount(race);
  if (race.t >= RACE.DURATION || alive === 0 || (alive === 1 && race.bikes.length > 1)) finish(race);
}

// The nearest living rider ahead of `b` within the shot's range, or null.
export function shotTarget(race, b) {
  return shotTargets(race, b, 1)[0] ?? null;
}

// The nearest `n` living riders ahead of `b` within the shot's range, nearest first.
function shotTargets(race, b, n) {
  return race.bikes
    .filter((o) => o !== b && o.alive && o.s > b.s && o.s - b.s <= PICKUPS.SHOT_RANGE)
    .sort((x, y) => x.s - y.s)
    .slice(0, n);
}

// Taking a shot pickup fires it at once, a bolt for each target the bet allows. With
// nobody ahead it is simply used up. `to` is the nearest target and `all` every one.
function fire(race, b) {
  const all = shotTargets(race, b, race.bet.volley).map((o) => o.id);
  for (const to of all) race.shots.push({ id: race.shotId++, from: b.id, to, s: b.s + BIKE.NOSE, th: b.th });
  race.events.push({ type: 'shot', id: b.id, to: all[0] ?? null, all });
}

// Bolts run up the track and bend toward their target. A hit slows the target, or
// takes one layer off its shield and does nothing else. A hit also ends a boost. A bolt whose target is gone fizzles.
function flyShots(race, dt) {
  for (let i = race.shots.length - 1; i >= 0; i--) {
    const sh = race.shots[i];
    const to = race.bikes.find((b) => b.id === sh.to);
    if (!to || !to.alive) { race.shots.splice(i, 1); race.events.push({ type: 'shotgone', shot: sh.id }); continue; }
    sh.s += PICKUPS.SHOT_SPEED * dt;
    sh.th += (to.th - sh.th) * Math.min(1, PICKUPS.SHOT_TURN * dt);
    if (sh.s < to.s) continue;
    race.shots.splice(i, 1);
    const blocked = to.shield > 0;
    if (blocked) { to.shield--; to.invuln = PICKUPS.SHIELD_INVULN; race.events.push({ type: 'shield', id: to.id, left: to.shield }); }
    else {
      to.slow = PICKUPS.SLOW_TIME; to.boost = 0; to.boostTier = 0; to.slipHold = 0; to.slipChain = 0; to.slipGap = Infinity;
      const from = race.bikes.find((b) => b.id === sh.from);
      if (from) from.stats.hits++;
    }
    race.events.push({ type: 'shothit', id: to.id, from: sh.from, blocked });
  }
}

function wreck(race, b, cause) {
  if (b.shield > 0) {
    b.shield--;
    b.invuln = PICKUPS.SHIELD_INVULN;
    b.stats.saves++;
    race.events.push({ type: 'shield', id: b.id, left: b.shield });
    return;
  }
  b.alive = false;
  b.wreckT = race.t;
  b.cause = cause;
  // A kill goes to the rider whose laser wall or whose bike did it, living or not.
  const by = race.bikes.find((o) => o !== b && o.id === (cause.laser ?? cause.bike));
  if (by) by.stats.kills++;
  b.boost = 0; b.boostTier = 0; b.slipHold = 0; b.slipChain = 0; b.slipGap = Infinity; b.slip = 0; b.slow = 0; b.unstable = 0;
  race.events.push({ type: 'wreck', id: b.id, cause });
}

// Distance from point (px,py) to segment (ax,ay)-(bx,by)
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function segCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (d === 0) return false;
  const u = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const v = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1;
}

// Walls of one bike as segments in (s, x) space, including the live piece from its
// newest trail point up to the bike itself.
export function forEachWall(b, R, fn) {
  const tr = b.trail;
  for (let i = 1; i < tr.length; i++) {
    const p = tr[i - 1], q = tr[i];
    if (p.gap || q.gap) continue;
    fn(p.s, p.x, q.s, q.x);
  }
  if (b.alive && !b.air && tr.length && !tr[tr.length - 1].gap) {
    const p = tr[tr.length - 1];
    fn(p.s, p.x, b.s, b.th * R);
  }
}

// How far up its wall a bike at (s, th) is, as an angle from the bottom. In a split
// that is the bottom of its own half, so the ridge is uphill too.
export function slopeAt(track, s, th) {
  return wallAngle(track, splitAt(track, s), th);
}

// The sideways push on a bike that is on the deck, in radians per second squared
// around the pipe. `th` is how far up the wall it is (see slopeAt), `om` how fast it is moving around the pipe and
// `input` the steering, -1 to 1. A bike holds its line: nothing pulls it to the bottom.
// The slope is felt through the steering instead, which is weaker going up the wall
// and stronger coming down, the more so the steeper the wall is there. Letting go
// adds grip, so the bike stops sliding and stays where it was put.
// The race and the bots' planning both use this, so they cannot disagree.
export function lateralPush(th, om, input, R) {
  const slope = 1 - BIKE.SLOPE * Math.sin(th) * Math.sign(input);
  const grip = BIKE.LATERAL_DAMP + BIKE.GRIP * (1 - Math.min(1, Math.abs(input)));
  return (input * BIKE.STEER * slope) / R - grip * om;
}

// In a split a bike keeps to the side it came in on: the ridge between the two routes
// turns it back, without a wreck and without a jump. `at` is anything with a `th`
// (a bike, or a bot's guess at where it will be); the return value is its sideways
// speed after the ridge has had its say.
export function keepSide(track, s, at, om) {
  const k = splitAt(track, s);
  if (k <= 0) return om;
  const m = splitMargin(track, k), sg = at.th >= 0 ? 1 : -1;
  if (at.th * sg >= m) return om;
  at.th = sg * m;
  return om * sg < 0 ? 0 : om;
}

// Start a boost on `b`, from a pickup or from a held slipstream, and return its tier.
// It chains one tier up from a boost that is still burning, and the burn starts over.
// While a slipstream is being held the chain also outlasts the burn: the next boost
// goes one up from the last, however it came. `least` is the lowest tier it may start at.
function giveBoost(b, least = 1) {
  const holding = b.slipGap <= SLIP.HOLD_GRACE;
  const from = Math.max(b.boost > 0 ? b.boostTier : 0, holding ? b.slipChain : 0);
  b.boostTier = Math.min(PICKUPS.BOOST_TIERS.length, Math.max(least, from + 1));
  b.boost = PICKUPS.BOOST_TIERS[b.boostTier - 1].time;
  b.slipChain = holding ? b.boostTier : 0;
  return b.boostTier;
}

// How much slipstream a wall `d` meters to the side gives, 0..1.
export function slipGain(d) {
  if (!(d < SLIP.RANGE)) return 0;
  const k = (SLIP.RANGE - d) / (SLIP.RANGE - TRAIL.HALF_WIDTH);
  return Math.min(1, Math.max(0, k)) ** SLIP.CURVE;
}

// The nearest rival laser wall beside the point (s, x), within `range` meters.
// Returns { d, x, id }: the distance, where on the wall, and whose wall it is.
const nearOut = { d: 0, x: 0, id: null };
// A living rival's wall only counts once you are SLIP.MIN_BEHIND meters behind them:
// riding neck and neck is not slipstreaming. `from` is where the rider is now, for
// callers that ask about a point further up the track than they are.
export function nearestWall(race, self, s, x, range, from = s) {
  let best = range, bx = 0, id = null;
  // Once a split has opened, the wall on the other route is across open air.
  const apart = splitAt(race.track, s) > SPLIT.OPEN;
  for (const other of race.bikes) {
    if (other === self) continue;
    if (other.alive && other.s - from < SLIP.MIN_BEHIND) continue;
    forEachWall(other, race.R, (as, ax, bs, bxx) => {
      // Only wall that is level with the bike counts, not wall ahead of or behind it.
      const lo = Math.min(as, bs), hi = Math.max(as, bs);
      if (s < lo || s > hi) return;
      const u = hi - lo > 1e-6 ? (s - as) / (bs - as) : 0;
      const wx = ax + (bxx - ax) * u;
      const d = Math.abs(wx - x);
      if (apart && wx * x < 0) return;
      if (d < best) { best = d; bx = wx; id = other.id; }
    });
  }
  if (id === null) return null;
  nearOut.d = best; nearOut.x = bx; nearOut.id = id;
  return nearOut;
}

// How far a roadblock has slid from its middle at race time t, in radians around the pipe.
export function blockShift(o, t) {
  return o.move ? o.move.amp * Math.sin(o.move.phase + o.move.rate * t) : 0;
}

// The piece of laser wall the last hitsSomething call ran into, as a segment in (s, x).
const hitWall = { as: 0, ax: 0, bs: 0, bx: 0 };

// Shared hit test used by both the race and the bots' look-ahead. `t` is the race
// time being tested, so a bot looking ahead sees where a moving roadblock will be.
// With `blocks` false only laser walls are tested, for a bike in its shield's grace.
export function hitsSomething(race, self, s0, x0, s1, x1, h, t = race.t, blocks = true) {
  const R = race.R;
  const th = x1 / R;
  // Roadblocks hit the bike's whole body (nose to tail, side to side), not just its center.
  const front = s1 + BIKE.NOSE, back = Math.min(s0, s1) - BIKE.TAIL;
  for (const o of blocks ? race.obstacles : []) {
    if (o.s > front + 1) break;
    if (front < o.s || back > o.s + o.len || h >= o.height) continue;
    const shift = blockShift(o, t);
    if (x1 + BIKE.HALF_WIDTH >= (o.th0 + shift) * R && x1 - BIKE.HALF_WIDTH <= (o.th1 + shift) * R) return 'barrier';
  }
  if (h > TRAIL.HEIGHT) return null;
  let hit = null;
  for (const other of race.bikes) {
    if (other === self || hit) continue;
    // Right alongside a live bike you bump it rather than hit its wall.
    if (other.alive && s1 > other.s - BIKE_LEN) continue;
    forEachWall(other, R, (as, ax, bs, bx) => {
      if (hit) return;
      if (Math.max(as, bs) < Math.min(s0, s1) - 1 || Math.min(as, bs) > Math.max(s0, s1) + 1) return;
      if (segDist(s1, x1, as, ax, bs, bx) < TRAIL.HALF_WIDTH || segCross(s0, x0, s1, x1, as, ax, bs, bx)) {
        hit = other.id;
        hitWall.as = as; hitWall.ax = ax; hitWall.bs = bs; hitWall.bx = bx;
      }
    });
  }
  return hit === null ? null : { laser: hit };
}

// How hard a bike can be hit sideways before it wrecks, and how long a lighter hit
// leaves it unstable. Bots are held to the same rules with less to spare.
export const slamSpeed = (b) => BUMP.SLAM * (b.isBot ? BUMP.BOT_SLAM : 1);
const unstableTime = (b) => BUMP.UNSTABLE * (b.isBot ? BUMP.BOT_UNSTABLE : 1);

// A sideways hit at `speed` meters a second, on a laser wall or another bike. A slam
// wrecks, and so does any touch while still unstable from the last one. Anything less
// is a bump: the bike loses a little speed and is unstable for a while. Touches in the
// moment right after a bump are part of the same bump. Returns true when it was a
// wrecking hit (a shield may still have saved the rider).
//
// Another bike is far more forgiving than a wall: it takes about twice the speed to
// wreck on one, a rub costs less speed and a shorter spell unstable, and rubbing a
// rival while unstable is only another rub. Riders trade paint; walls do not give.
function sideHit(race, b, speed, cause, other = null) {
  const bike = other !== null, soft = b.isBot ? BUMP.BOT_SLAM : 1;
  // After the flag any touch is only a bump: nobody wrecks on the lap of honour.
  if (!race.after && (speed >= (bike ? BUMP.BIKE_SLAM * soft : slamSpeed(b)) || (!bike && b.unstable > 0 && b.bumpGrace <= 0))) { wreck(race, b, cause); return true; }
  if (b.bumpGrace > 0) return false;
  b.unstable = Math.max(b.unstable, unstableTime(b) * (bike ? BUMP.BIKE_UNSTABLE / BUMP.UNSTABLE : 1));
  b.bumpGrace = BUMP.GRACE;
  b.v *= 1 - (bike ? BUMP.BIKE_SPEED_LOSS : BUMP.SPEED_LOSS);
  race.events.push({ type: 'rub', id: b.id, speed, wall: cause.laser ?? null, with: other });
  return false;
}

// A bike that touched the wall in hitWall: judge the hit by how fast the bike was
// moving into the wall, across the wall's own direction, then stand it back off on
// the side it came from, moving away. A laser wall is solid even to a shield: a bike
// whose shield took the hit is stood off like any other, and so is one that touches a
// wall during the grace after (`safe`), which costs it nothing.
function hitLaser(race, b, owner, safe = false) {
  const R = race.R, w = hitWall;
  const ds = w.bs - w.as, dx = w.bx - w.ax, len = Math.hypot(ds, dx) || 1;
  const vx = ((b.th - b.prevTh) * R) / RACE.TICK;
  const speed = Math.abs(b.v * dx - vx * ds) / len;
  if (!safe) sideHit(race, b, speed, { laser: owner });
  if (!b.alive) return;
  // Where the wall's line is level with the bike, before this step and after it.
  const lineAt = (s) => (Math.abs(ds) > 1e-6 ? w.ax + (dx * (s - w.as)) / ds : w.ax);
  const wx = lineAt(b.s);
  const side = Math.sign(b.prevTh * R - lineAt(b.prevS)) || Math.sign(b.th * R - wx) || 1;
  const thMax = race.track.thMax;
  b.th = Math.max(-thMax, Math.min(thMax, (wx + side * (TRAIL.HALF_WIDTH + BUMP.STAND_OFF)) / R));
  b.om = (side * Math.max(BUMP.BOUNCE, speed * BUMP.SPRING)) / R;
  b.om = keepSide(race.track, b.s, b, b.om);
}

function collide(race) {
  const R = race.R;
  const bikes = race.bikes;
  for (const b of bikes) {
    if (!b.alive) continue;
    // In the grace after a shield breaks a bike rides through roadblocks, but never
    // through a laser wall.
    const safe = b.invuln > 0;
    const hit = hitsSomething(race, b, b.prevS, b.prevTh * R, b.s, b.th * R, b.h + b.hop, race.t, !safe);
    if (hit === 'barrier') wreck(race, b, { barrier: true });
    else if (hit) hitLaser(race, b, hit.laser, safe);
  }
  // Bikes touching each other: judged by the sideways speed they close at, then
  // pushed apart. Their sideways speeds as they came in are read before any of
  // them is changed.
  for (let i = 0; i < bikes.length; i++) {
    const a = bikes[i];
    if (!a.alive || a.air) continue;
    for (let j = i + 1; j < bikes.length; j++) {
      const c = bikes[j];
      if (!c.alive || c.air) continue;
      const dx = (c.th - a.th) * R;
      if (Math.abs(c.s - a.s) >= BIKE_LEN || Math.abs(dx) >= BUMP.BIKE_GAP) continue;
      const sg = Math.sign(dx) || 1;
      const closing = (((a.th - a.prevTh) - (c.th - c.prevTh)) * R * sg) / RACE.TICK;
      // Rubbing paint is only a nudge, and so is any touch before the laser walls
      // are on, while the grid spreads out. Anything firmer counts for both of them.
      if (closing >= BUMP.BIKE_TOUCH && race.t >= TRAIL.ARM_AFTER) {
        if (a.invuln <= 0) sideHit(race, a, closing, { bike: c.id }, c.id);
        if (c.invuln <= 0) sideHit(race, c, closing, { bike: a.id }, a.id);
      }
      // Part them, harder the harder they met.
      const apart = Math.max(BUMP.BIKE_BOUNCE, closing * BUMP.SPRING) / R;
      if ((c.om - a.om) * sg < apart) {
        const mid = (a.om + c.om) / 2;
        a.om = mid - (sg * apart) / 2; c.om = mid + (sg * apart) / 2;
      }
      race.events.push({ type: 'bump', a: a.id, b: c.id });
    }
  }
}

function finish(race) {
  race.phase = 'finished';
  const ids = race.bikes.map((b) => b.id);
  const survivors = race.bikes.filter((b) => b.alive).map((b) => b.id);
  // The living rider furthest up the track, who earns part of the bonus if nobody made the line.
  let lead = null;
  for (const b of race.bikes) if (b.alive && (!lead || b.s > lead.s)) lead = b;
  race.result = settle(ids, survivors, race.bet.ante, undefined, race.finisher, race.bet.bonus, lead && lead.id);
  race.standings = standings(race);
  race.events.push({ type: 'finish', line: race.finisher !== null, id: race.finisher });
}

// The final order, taken the moment the race ends (the living ride on after it, so their
// numbers would drift). First is whoever crossed the line, or else the living rider
// furthest up the track; then the other survivors by distance; then the wrecked, the
// one who lasted longest first. Each row: place from 1, `time` in seconds (the race's
// length for a survivor, when they wrecked for the rest), `dist` in meters ridden,
// `cause` as wreck() was given it, and the rider's stats.
export function standings(race) {
  const rows = race.bikes.map((b) => ({
    id: b.id, alive: b.alive,
    time: Math.max(0, b.alive ? race.t : b.wreckT),
    dist: Math.max(0, b.s - RACE.START_S),
    cause: b.alive ? null : b.cause,
    ...b.stats,
  }));
  const first = (r) => (r.id === race.finisher ? 1 : 0);
  rows.sort((a, b) => first(b) - first(a) || b.alive - a.alive || (a.alive ? 0 : b.time - a.time) || b.dist - a.dist);
  rows.forEach((r, i) => { r.place = i + 1; });
  return rows;
}
