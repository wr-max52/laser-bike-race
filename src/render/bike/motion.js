// What a bike is doing this frame, for the animation hooks: `animateMachine(model, state,
// dt)` in machines.js and `animateRider(model, state, dt)` in riders.js. Each bike has one
// of these, filled in again every frame; read it, don't keep it or write to it. It is
// looks only: nothing here goes back to the race.
import { BIKE } from '../../config.js';

const FADE = 5;       // how fast an impulse dies away, per second (a fifth is left after 0.3 s)
const NEAR_S = 7;     // a rival this many meters ahead or behind, or closer,
const NEAR_X = 5;     // and this far to the side, counts as beside you

export const newMotion = () => ({
  time: 0,          // seconds, always running; for idle movement
  speed: 0,         // meters per second
  pace: 0,          // speed against the top base speed: 0.75 to 1 is cruising, a boost goes past it
  steer: 0,         // the bars, -1 (left) to 1 (right)
  om: 0,            // how fast the bike is moving round the pipe, radians per second, + is right
  lean: 0,          // the lean already on model.lean, radians, + leans left
  pitch: 0,         // the nose-up already on model.lean, radians
  air: false,       // off the deck, by a hop or over a lip
  airTime: 0,       // seconds since it left the deck
  hop: 0,           // meters off the deck in a hop
  boost: 0,         // boost tier burning now, 0 to 3
  slip: 0,          // slipstream gain, 0 to 1
  shield: 0,        // shield layers, 0 to 3
  slowed: false,    // hit by a shot and still slowed
  unstable: 0,      // how badly it is wobbling after a bump, 0 to 1
  landed: 0,        // impulse: jumps to 0.3..1 on touching down (harder from higher), then fades
  jolted: 0,        // impulse: jumps to 1 on a bump against a wall or a rival, then fades
  kicked: 0,        // impulse: jumps to 1 when a boost lights or steps up a tier, then fades
  rival: 0,         // the side the nearest rival beside you is on: -1 left, 1 right, 0 nobody
  rivalNear: 0,     // and how close they are, 0 to 1
  phase: 'racing',  // 'countdown' | 'racing' | 'finished' (a lap of honour) | 'garage' (the turntable)
});

// Fill in `m` for bike `b`, drawn at `at` with `lean` and `pitch` on it.
export function readMotion(m, race, b, at, lean, pitch, time, dt) {
  const fade = Math.exp(-dt * FADE), boost = b.boost > 0 ? b.boostTier : 0;
  const loose = b.unstable > 0 ? Math.min(1, b.unstable / 0.6) : 0;
  m.landed = m.air && !b.air ? Math.min(1, 0.3 + m.airTime * 0.6) : m.landed * fade;
  m.jolted = loose > m.unstable + 0.2 ? 1 : m.jolted * fade;
  m.kicked = boost > m.boost ? 1 : m.kicked * fade;
  m.time = time;
  m.speed = b.v;
  m.pace = b.v / BIKE.SPEED_END;
  m.steer = b.input || 0;
  m.om = at.om;
  m.lean = lean;
  m.pitch = pitch;
  m.air = b.air;
  m.airTime = b.air ? b.airTime : 0;
  m.hop = at.hop || 0;
  m.boost = boost;
  m.slip = b.slip;
  m.shield = b.shield;
  m.slowed = b.slow > 0;
  m.unstable = loose;
  m.rival = m.rivalNear = 0;
  for (const o of race.bikes) {
    if (o === b || !o.alive) continue;
    const ds = Math.abs(o.s - b.s), dx = (o.th - b.th) * race.R;
    if (ds > NEAR_S || Math.abs(dx) > NEAR_X) continue;
    const near = 1 - Math.max(ds / NEAR_S, Math.abs(dx) / NEAR_X);
    if (near > m.rivalNear) { m.rivalNear = near; m.rival = dx < 0 ? -1 : 1; }
  }
  m.phase = race.phase;
  return m;
}
