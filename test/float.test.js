// Floating pickups: only a bike in the air off that lip can take one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, step } from '../src/sim/race.js';
import { PICKUPS } from '../src/config.js';

function setup() {
  const race = createRace({ seed: 11, racers: [{ id: 'fly', name: 'Fly' }, { id: 'deck', name: 'Deck' }] });
  while (race.phase !== 'racing') step(race, {});
  race.obstacles.length = 0;
  race.pickups.length = 0;
  return race;
}

test('a bike that leaves the lip under a floating boost collects it; one on the deck below does not', () => {
  const race = setup();
  const [fly, deck] = race.bikes;
  const thMax = race.track.thMax;
  // Both ride the right-hand wall. One heads for the lip, one holds its line just below it.
  fly.th = 0.9; fly.om = 0; deck.th = thMax - 0.08; deck.om = 0; deck.s = fly.s + 30;
  race.pickups.push({ id: 900, s: fly.s + 75, th: thMax, h: PICKUPS.FLOAT_H, pair: null, type: 'boost' });
  let took = null, jumped = false;
  for (let i = 0; i < 240 && !took; i++) {
    // The deck rider steers just enough to hold its height on the wall.
    step(race, { fly: 1, deck: deck.om > 0 ? 0 : 1 });
    for (const e of race.events) {
      if (e.type === 'jump' && e.id === 'fly') jumped = true;
      if (e.type === 'pickup') took = e;
    }
    if (deck.air) assert.fail('the deck rider was meant to stay on the deck');
    if (deck.s > fly.s + 75 + 200) break;
  }
  assert.ok(jumped, 'the flying bike left the lip');
  assert.ok(took, 'someone took the floating boost');
  assert.equal(took.id, 'fly');
  assert.equal(took.float, true);
  assert.ok(fly.boost > 0);
  assert.equal(deck.boost, 0);
});

test('a hop from the deck does not reach a floating pickup', () => {
  const race = setup();
  const [fly] = race.bikes;
  const thMax = race.track.thMax;
  fly.th = thMax - 0.05; fly.om = 0;
  race.pickups.push({ id: 901, s: fly.s + 12, th: thMax, h: PICKUPS.FLOAT_H, pair: null, type: 'shield' });
  step(race, { fly: { steer: 0, jump: true } });
  for (let i = 0; i < 40; i++) step(race, { fly: 0 });
  assert.equal(fly.shield, false);
});

test('some pickups float, always above a lip, and deck pickups are unchanged', () => {
  let floats = 0, total = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const race = createRace({ seed, racers: [1, 2, 3, 4, 5].map((i) => ({ id: 'r' + i, name: 'R' + i })) });
    for (const p of race.pickups) {
      total++;
      if (p.h) { floats++; assert.equal(Math.abs(p.th), race.track.thMax); assert.equal(p.pair, null); }
      else assert.ok(Math.abs(p.th) <= 1.2);
    }
  }
  assert.ok(floats > 0 && floats < total, `${floats} of ${total} float`);
});
