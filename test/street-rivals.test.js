// Open Street's rivals, laser walls and coins: src/sim/street.js, streetbot.js, economy.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStreet, addBike, step, stretchGap } from '../src/sim/street.js';
import { newMind, think } from '../src/sim/streetbot.js';
import { streetRun } from '../src/sim/economy.js';
import { STREET, RACE, TRAIL } from '../src/config.js';

const YOU = { id: 'you', name: 'YOU', color: '#0ff', isBot: false, seat: 0 };
const RIVALS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name, i) => ({ name, color: '#fff', seat: i + 1 }));
const V = STREET.RIVALS;

// The player, ridden by the same brain the rivals use, and not able to be hurt.
function autopilot(street) {
  const me = street.player, mind = newMind('wanderer', 1, me.a);
  return () => { me.invuln = 1; me.mind = mind; const inp = { ...think(street, me, null) }; me.mind = null; return { you: inp }; };
}
// A long straight avenue to set things up on: the start, heading for the centre.
function onTheAvenue(seed = 1) {
  const street = createStreet({ seed, riders: [YOU] }), me = street.player;
  return { street, me };
}
const ride = (street, ticks, inputs = {}) => { const seen = []; for (let i = 0; i < ticks; i++) { step(street, inputs); seen.push(...street.events.map((e) => ({ ...e }))); } return seen; };

test('a rival is in view at least every 10 seconds, in six cities for two minutes each', () => {
  for (const seed of [1, 2, 3, 7, 11, 42]) {
    const street = createStreet({ seed, riders: [YOU], rivals: RIVALS }), drive = autopilot(street);
    for (let i = 0; i < 60 * 120; i++) step(street, drive());
    assert.ok(street.longest <= V.SEEN_EVERY, `seed ${seed}: ${street.longest.toFixed(1)} s went by with no rival in view`);
  }
});

test('five rivals are kept riding, and they join out of reach', () => {
  const street = createStreet({ seed: 5, riders: [YOU], rivals: RIVALS }), me = street.player, drive = autopilot(street);
  const riding = () => street.bikes.filter((b) => b !== me && b.alive).length;
  assert.equal(riding(), V.COUNT);
  for (const b of street.bikes.slice(1)) assert.ok(Math.hypot(b.x - me.x, b.z - me.z) >= V.START_CLEAR, 'nobody starts on top of the player');
  let short = 0, longest = 0;
  for (let i = 0; i < 60 * 90; i++) {
    step(street, drive());
    for (const e of street.events) if (e.type === 'join') {
      const b = street.bikes.find((o) => o.id === e.id);
      assert.ok(Math.hypot(b.x - me.x, b.z - me.z) >= V.NEAR[0] - 1, 'a rival joins at a distance');
    }
    assert.ok(riding() <= V.COUNT, 'never more riding than there should be');
    assert.ok(street.bikes.length <= 1 + V.SEATS, 'never more riders than seats');
    short = riding() < V.COUNT - 1 ? short + 1 : 0;
    longest = Math.max(longest, short);
  }
  assert.ok(longest / 60 < 4, `two short for ${(longest / 60).toFixed(1)} s at the longest`);
  assert.ok(street.seats.some((s) => s.role === 'hunter') && street.seats.some((s) => s.role === 'wanderer'));
});

test('a wrecked rider\'s wall is gone with them: it wrecks nobody', () => {
  for (const wrecked of [false, true]) {
    const { street, me } = onTheAvenue();
    const lead = addBike(street, { id: 'r', name: 'R', color: '#f00', isBot: true, seat: 1 }, { x: me.x - 14, z: me.z - 75, a: 0 });
    lead.born = -10;
    ride(street, 30); // its wall is across the avenue
    if (wrecked) { lead.alive = false; lead.wreckT = street.t; }
    ride(street, 60 * 2);
    assert.equal(me.alive, wrecked, wrecked ? 'the wall had gone' : 'the wall was there');
  }
});

test('the newest stretch of a wall, right behind the bike, wrecks too', () => {
  const { street, me } = onTheAvenue();
  ride(street, 60 * 4);
  // Someone crosses just behind the player, nearer than the last point their wall has dropped.
  const other = addBike(street, { id: 'r', name: 'R', color: '#f00', isBot: true, seat: 1 }, { x: me.x - 5, z: me.z + 1.4 + 42 * 0.1, a: 0 });
  ride(street, 12);
  assert.equal(other.alive, false);
  assert.equal(me.earned, STREET.BOUNTY);
});

test('a rival that rides into your laser wall wrecks and pays you 30', () => {
  const { street, me } = onTheAvenue();
  ride(street, 60 * 4); // long enough for the wall to arm
  assert.ok(me.trail.some((p) => !p.gap), 'the wall is up');
  // Someone crosses the wall a little way behind the player, square on.
  const p = me.trail[me.trail.length - 12];
  const other = addBike(street, { id: 'r', name: 'R', color: '#f00', isBot: true, seat: 1 }, { x: p.x - 6, z: p.z, a: 0 });
  const seen = ride(street, 20);
  assert.equal(other.alive, false);
  assert.deepEqual(other.cause, { laser: 'you' });
  assert.equal(me.earned, STREET.BOUNTY);
  assert.equal(me.stats.wrecks, 1);
  assert.equal(seen.filter((e) => e.type === 'bounty' && e.id === 'you' && e.amount === 30).length, 1, 'paid once');
});

test('your own wall wrecks you too, and pays nobody; a wall that is not armed yet does nothing to anyone', () => {
  const { street, me } = onTheAvenue(3);
  // Riding straight never touches it: only the newest of it is behind you.
  const straight = ride(street, 60 * 4.5);
  assert.equal(me.alive, true);
  assert.equal(straight.filter((e) => e.type === 'wreck').length, 0);
  // Come back across the part laid a second ago.
  const old = me.trail[me.trail.length - 20];
  Object.assign(me, { x: old.x - 6, z: old.z, a: 0 });
  const seen = ride(street, 20);
  assert.equal(me.alive, false);
  assert.deepEqual(me.cause, { laser: 'you' });
  assert.equal(me.earned, 0);
  assert.equal(seen.filter((e) => e.type === 'bounty').length, 0);

  // Bounced straight back off a building, a bike is let through the wall right behind it.
  const b = onTheAvenue(3);
  ride(b.street, 60 * 4);
  Object.assign(b.me, { a: 0 }); // turn square on to the buildings along the avenue
  const hits = ride(b.street, 60 * 1.5);
  assert.ok(hits.some((e) => e.type === 'scrape' && e.hard), 'it bounced');
  assert.equal(b.me.alive, true);

  const fresh = onTheAvenue(2);
  ride(fresh.street, 60); // one second in: no wall yet
  const p = fresh.me;
  const other = addBike(fresh.street, { id: 'r', name: 'R', color: '#f00', isBot: true, seat: 1 }, { x: p.x - 6, z: p.z + 12, a: 0 });
  ride(fresh.street, 20);
  assert.equal(other.alive, true);
});

test('hitting a rival\'s wall ends your run and pays nobody but them; a shield takes the hit once', () => {
  const { street, me } = onTheAvenue();
  const lead = addBike(street, { id: 'r', name: 'R', color: '#f00', isBot: true, seat: 1 }, { x: me.x - 14, z: me.z - 60, a: 0 });
  lead.born = -10; // its wall is armed from the off
  me.shield = 1;
  const seen = ride(street, 60 * 2.5);
  assert.equal(seen.filter((e) => e.type === 'shield' && e.id === 'you').length, 1);
  assert.equal(me.alive, true, 'the shield took it');
  // Turn round and go back through it with no shield.
  me.a = Math.PI / 2; me.invuln = 0;
  const lead2 = addBike(street, { id: 'r2', name: 'R2', color: '#f00', isBot: true, seat: 2 }, { x: me.x - 14, z: me.z + 60, a: 0 });
  lead2.born = -10;
  ride(street, 60 * 3);
  assert.equal(me.alive, false);
  const by = street.bikes.find((b) => b.id === me.cause.laser);
  assert.ok(by && by !== me, 'it was a rival\'s wall');
  assert.equal(me.earned, 0);
  assert.equal(by.earned, STREET.BOUNTY);
  assert.equal(lead.earned + lead2.earned, STREET.BOUNTY, 'and only that rival was paid');
});

test('a hop clears a laser wall, and without the hop it wrecks you', () => {
  for (const hop of [false, true]) {
    const { street, me } = onTheAvenue(), wallZ = me.z - 70;
    const lead = addBike(street, { id: 'r', name: 'R', color: '#f00', isBot: true, seat: 1 }, { x: me.x - 14, z: wallZ, a: 0 });
    lead.born = -10;
    let jumped = false;
    for (let i = 0; i < 150; i++) {
      const jump = hop && !jumped && me.z - wallZ < 19; // leave the ground so as to be highest over the wall
      if (jump) jumped = true;
      step(street, { you: { jump } });
    }
    assert.equal(me.alive, hop);
    if (hop) assert.ok(me.z < wallZ - 5, 'and it is past the wall');
  }
});

test('stretchGap: crossing stretches are 0 apart, others as far as their nearest ends', () => {
  assert.equal(stretchGap(0, 0, 2, 0, 1, -1, 1, 1), 0);
  assert.equal(stretchGap(0, 0, 2, 0, 0, 1, 2, 1), 1);
  assert.ok(Math.abs(stretchGap(0, 0, 1, 0, 2, 0, 3, 0) - 1) < 1e-9);
  assert.ok(stretchGap(0, 0, 2, 0, 1, 0.2, 1, 3) < TRAIL.HALF_WIDTH);
});

test('the coins: 100 to join, 30 a wreck, and four wrecks to come out ahead', () => {
  assert.deepEqual(streetRun(0), { ante: 100, bounty: 30, wrecks: 0, earned: 0, net: -100, even: 4 });
  assert.equal(streetRun(3).net, -10);
  assert.equal(streetRun(4).net, 20);
  // The same sums the long way round: each wreck adds 30 to what the run has made.
  let net = -STREET.ANTE;
  for (let w = 1; w <= 10; w++) { net += STREET.BOUNTY; assert.equal(streetRun(w).net, net); }
});

test('the same seed and the same riding give the same run', () => {
  const run = () => { const s = createStreet({ seed: 9, riders: [YOU], rivals: RIVALS }), drive = autopilot(s); for (let i = 0; i < 60 * 30; i++) step(s, drive()); return s.bikes.map((b) => [b.id, b.x.toFixed(3), b.z.toFixed(3), b.alive]).join('|') + s.player.earned; };
  assert.equal(run(), run());
});
