// Open Street's riding rules: buildings turn a bike aside, roadblocks wreck it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStreet, addBike, step } from '../src/sim/street.js';
import { STREET, TRAIL, HOP } from '../src/config.js';

const R = STREET.RIDE;
// These are about the riding alone: nothing is left lying in the road (see street-pickups.test.js).
const ride = (seed = 5) => { const street = createStreet({ seed, riders: [{ id: 'you', name: 'YOU', color: '#29e6ff' }] }); street.pickups.length = 0; return { street, me: street.bikes[0] }; };
const run = (street, ticks, input = {}) => { const seen = []; for (let i = 0; i < ticks; i++) { step(street, { you: typeof input === 'function' ? input(i) : input }); seen.push(...street.events.map((e) => ({ ...e }))); } return seen; };
const put = (b, x, z, a) => Object.assign(b, { x, z, a, steer: 0, v: R.SPEED });
// A plain building with room in front of its north wall.
const northWall = (city) => city.solids.find((o) => o.kind === 'building' && !o.rim && o.poly.length === 8 && o.x1 - o.x0 > 30);

test('a rider starts on the road and rides off down it', () => {
  const { street, me } = ride();
  const from = { x: me.x, z: me.z };
  run(street, 120);
  assert.ok(me.alive);
  assert.ok(Math.hypot(me.x - from.x, me.z - from.z) > 60, 'two seconds of riding cover some ground');
  assert.ok(me.v > R.SPEED * 0.95 && me.v <= R.SPEED + 1e-6, 'up to speed');
});

test('holding a side turns the bike that way, and costs a little speed', () => {
  const { street, me } = ride();
  const a0 = me.a;
  run(street, 30, { steer: 1 });
  assert.ok(me.a > a0 + 0.55, 'turned right');
  assert.ok(me.v < R.SPEED * (1 - R.CORNER * 0.5));
});

test('the bars turn in gently and come back to straight quickly', () => {
  const { street, me } = ride();
  run(street, 6, { steer: 1 }); // a tap of a tenth of a second
  assert.ok(me.steer > 0.3 && me.steer < 0.6, `a tap is a nudge: ${me.steer.toFixed(2)}`);
  run(street, 10, { steer: 1 });
  assert.ok(me.steer > 0.999, 'held, it is at full lock in a quarter of a second');
  run(street, 6);
  assert.ok(Math.abs(me.steer) < 1e-9, 'let go, it is straight again within a tenth of a second');
  // A full turn at cornering speed is a circle about 20 m in radius.
  const radius = (R.SPEED * (1 - R.CORNER)) / R.TURN;
  assert.ok(radius > 18 && radius < 23, `${radius.toFixed(1)} m`);
});

test('a building never wrecks a bike: a glancing hit slides along it', () => {
  const { street, me } = ride();
  const w = northWall(street.city);
  put(me, w.x0 + 4, w.z0 - 2.5, 0.35); // heading east and a little into the wall to the south
  const seen = run(street, 40);
  assert.ok(me.alive);
  const scrape = seen.find((e) => e.type === 'scrape');
  assert.ok(scrape && !scrape.hard, 'it scraped');
  assert.ok(Math.abs(me.a) < 0.02, 'now riding along the wall');
  assert.ok(me.z < w.z0 - R.RADIUS + 0.01, 'and outside it');
  assert.equal(me.unstable, 0);
});

test('a head-on hit bounces the bike back, slower and unsteady', () => {
  const { street, me } = ride();
  const w = northWall(street.city);
  put(me, (w.x0 + w.x1) / 2, w.z0 - 6, Math.PI / 2); // straight at the wall
  const seen = run(street, 12);
  assert.ok(me.alive);
  assert.ok(seen.some((e) => e.type === 'scrape' && e.hard));
  assert.ok(Math.sin(me.a) < -0.9, 'heading back north');
  assert.ok(me.v < R.SPEED * 0.6 && me.unstable > 0);
});

test('a roadblock wrecks, a shield saves one crash, and the rider cannot ride on dead', () => {
  const { street, me } = ride();
  const o = street.city.solids.find((s) => s.kind === 'roadblock');
  const alongX = o.across === 'z', aim = () => put(me, (o.x0 + o.x1) / 2 - (alongX ? 20 : 0), (o.z0 + o.z1) / 2 - (alongX ? 0 : 20), alongX ? 0 : Math.PI / 2);
  aim(); me.shield = 1;
  let seen = run(street, 60);
  assert.ok(me.alive && me.shield === 0 && seen.some((e) => e.type === 'shield'), 'the shield took it');
  aim(); me.invuln = 0;
  seen = run(street, 60);
  assert.ok(!me.alive);
  assert.deepEqual(me.cause, { kind: 'roadblock' });
  assert.equal(seen.filter((e) => e.type === 'wreck').length, 1);
  const at = { x: me.x, z: me.z };
  run(street, 30);
  assert.deepEqual({ x: me.x, z: me.z }, at);
});

test('a hop clears a parked car but not a building', () => {
  const { street, me } = ride();
  const car = street.city.solids.find((s) => s.kind === 'car');
  const long = car.x1 - car.x0 > car.z1 - car.z0;
  // Across the car's short side, so the hop is at its top over the car.
  const aim = () => put(me, (car.x0 + car.x1) / 2 - (long ? 0 : 18), (car.z0 + car.z1) / 2 - (long ? 18 : 0), long ? Math.PI / 2 : 0);
  aim();
  let seen = run(street, 40, (i) => ({ jump: i === 2 }));
  assert.ok(seen.some((e) => e.type === 'hop') && !seen.some((e) => e.type === 'scrape'), 'over the top');
  assert.ok(me.hopCd > 0 && me.hopCd < HOP.COOLDOWN);
  aim(); me.hopCd = 0; me.air = false; me.hop = 0;
  seen = run(street, 40);
  assert.ok(seen.some((e) => e.type === 'scrape' && e.what === 'car'), 'on the ground it is in the way');
});

test('the laser wall switches on a few seconds after a rider appears, and is not laid in the air', () => {
  const { street, me } = ride();
  run(street, Math.round((STREET.ARM_AFTER - 0.5) * 60));
  assert.ok(me.trail.length > 0 && me.trail.every((p) => p.gap), 'not armed yet');
  run(street, 60);
  assert.ok(!me.trail[me.trail.length - 1].gap, 'armed');
  run(street, 4, (i) => ({ jump: i === 0 }));
  run(street, 6);
  assert.ok(me.trail[me.trail.length - 1].gap, 'none while hopping');
  me.invuln = 99; // whatever it rides into on the way
  run(street, 600, (i) => ({ steer: i % 240 < 40 ? 1 : 0 }));
  assert.ok(me.trail.every((p) => street.t - p.t <= STREET.WALL_LIFE + 0.5 + TRAIL.SAMPLE), 'old wall is forgotten');
});

test('a second rider can be put anywhere on the road', () => {
  const { street } = ride();
  const spot = street.city.spots[10], b = addBike(street, { id: 'r1', name: 'NYX', color: '#ff2bd6', isBot: true }, spot);
  assert.equal(street.bikes.length, 2);
  assert.ok(b.alive && b.x === spot.x && b.born === street.t);
});
