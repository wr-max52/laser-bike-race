// The opening pickups: two shields, then boosts, then the first shot, in that order up the track.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { PICKUPS } from '../src/config.js';

const racers = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id }));
// Deck pickups in order up the track, a boost pair counted once.
const deck = (race) => {
  const seen = new Set(), out = [];
  for (const p of [...race.pickups].sort((x, y) => x.s - y.s)) {
    if (p.h || (p.pair !== null && seen.has(p.pair))) continue;
    if (p.pair !== null) seen.add(p.pair);
    out.push(p);
  }
  return out;
};

test('the opening list is two shields, then boosts, then a shot', () => {
  const o = PICKUPS.OPENING;
  assert.deepEqual(o.slice(0, 2), ['shield', 'shield']);
  assert.equal(o[o.length - 1], 'shot');
  assert.ok(o.slice(2, -1).length >= 2 && o.slice(2, -1).every((k) => k === 'boost'));
});

test('on the start grid of any track, the deck pickups are the start of the opening list, in order', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const race = createRace({ seed, racers });
    const kinds = deck(race).map((p) => p.type);
    assert.equal(kinds.length, PICKUPS.countFor(racers.length), `seed ${seed}`);
    assert.deepEqual(kinds, PICKUPS.OPENING.slice(0, kinds.length), `seed ${seed}`);
  }
});

test('riders meet the whole opening list in order before anything random', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const race = createRace({ seed, racers });
    // Follow every deck pickup that ever appears, by where it sits.
    const all = new Map();
    const note = () => { for (const p of deck(race)) all.set(p.pair ?? p.id, p); };
    note();
    // Ride until the whole list has been placed, never crashing, taking what comes.
    for (let i = 0; i < 60 * 40 && race.opened < PICKUPS.OPENING.length && race.phase !== 'finished'; i++) {
      race.obstacles.length = 0;
      for (const b of race.bikes) { b.invuln = 1; b.trail.length = 0; }
      const lead = race.bikes[0];
      const next = deck(race).find((p) => p.s > lead.s);
      if (next && lead.s > next.s - 30 && !lead.air) { lead.th = next.th; lead.om = 0; }
      step(race, {});
      note();
    }
    assert.equal(race.opened, PICKUPS.OPENING.length, `seed ${seed}: the whole list was placed`);
    const order = [...all.values()].sort((x, y) => x.s - y.s).map((p) => p.type);
    assert.deepEqual(order.slice(0, PICKUPS.OPENING.length), PICKUPS.OPENING, `seed ${seed}`);
  }
});
