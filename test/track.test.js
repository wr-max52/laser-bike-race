// Run with `npm test`. The track is laid out so the road ahead stays in view at speed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/sim/track.js';
import { TRACK, RACE, FINISH } from '../src/config.js';

const SEEDS = [1, 2, 3, 5, 9, 14, 20260, 777, 4242, 31337];
const tracks = SEEDS.map((seed) => buildTrack(seed));
const END = RACE.START_S + FINISH.DISTANCE;

// How hard the track bends at sample i, split into the part toward the deck's own
// up (positive lifts the road ahead into view, negative is a crest) and the part
// across the deck (a flat turn). Both in 1 / meters, measured over 16 m.
function bend(track, i) {
  const a = i * 3, b = (i + 8) * 3, d = 8 * TRACK.STEP;
  const t = [0, 1, 2].map((k) => (track.fwd[b + k] - track.fwd[a + k]) / d);
  const along = (v) => t[0] * v[a] + t[1] * v[a + 1] + t[2] * v[a + 2];
  return { up: along(track.up), across: along(track.right) };
}

test('the same seed builds the same track, and no track passes through itself', () => {
  for (const [n, track] of tracks.entries()) {
    assert.equal(track.overlaps, 0, `seed ${SEEDS[n]}`);
    assert.deepEqual(buildTrack(SEEDS[n]).pos, track.pos);
  }
});

test('no crest and no flat turn is sharp enough to hide the road ahead', () => {
  for (const [n, track] of tracks.entries()) {
    for (let i = 0; i * TRACK.STEP < END; i++) {
      const { up, across } = bend(track, i);
      // The limits hold at every step of the path. Measured over 16 m while the pipe is
      // rolling, some of a hard upward bend reads as crest or flat turn, so allow for that.
      assert.ok(up > -TRACK.CREST * 1.8, `seed ${SEEDS[n]} at ${i * TRACK.STEP} m: a crest of radius ${Math.round(-1 / up)} m`);
      assert.ok(Math.abs(across) < TRACK.FLAT * 1.6, `seed ${SEEDS[n]} at ${i * TRACK.STEP} m: a flat turn of radius ${Math.round(1 / Math.abs(across))} m`);
    }
  }
});

test('no bend is tighter than the tightest allowed, loops and corkscrews included', () => {
  const tightest = Math.max(TRACK.PULL, (Math.PI * 2) / (0.75 * Math.min(TRACK.LOOP[0], TRACK.CORKSCREW[0])));
  for (const [n, track] of tracks.entries()) {
    for (let i = 0; i * TRACK.STEP < END; i++) {
      const { up } = bend(track, i);
      assert.ok(up < tightest * 1.15, `seed ${SEEDS[n]} at ${i * TRACK.STEP} m: radius ${Math.round(1 / up)} m`);
    }
  }
});

test('every kind of set piece turns up, and each is long enough to take at full boost', () => {
  const seen = new Set();
  for (const track of tracks) {
    for (const f of track.features) {
      seen.add(f.type);
      assert.ok(f.len >= TRACK[f.type.toUpperCase()][0], `${f.type} of ${Math.round(f.len)} m`);
    }
  }
  assert.deepEqual([...seen].sort(), Object.keys(TRACK.MIX).sort());
});

test('climbs go up steeply and dives go down steeply', () => {
  const slopeAt = (track, s) => Math.asin(track.fwd[Math.round(s / TRACK.STEP) * 3 + 1]);
  let climbs = 0, dives = 0;
  for (const track of tracks) {
    for (const f of track.features) {
      if (f.start + f.len > track.length - 100) continue;
      let hi = -9, lo = 9;
      for (let s = f.start; s < f.start + f.len; s += 10) { hi = Math.max(hi, slopeAt(track, s)); lo = Math.min(lo, slopeAt(track, s)); }
      if (f.type === 'climb') { climbs++; assert.ok(hi > 0.55, `a climb reached only ${hi.toFixed(2)} rad`); }
      if (f.type === 'dive') { dives++; assert.ok(lo < -0.55, `a dive reached only ${lo.toFixed(2)} rad`); }
    }
  }
  assert.ok(climbs > 3 && dives > 3, `${climbs} climbs and ${dives} dives`);
});
