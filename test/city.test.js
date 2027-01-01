// Open Street's city: every seed builds one that can be ridden all over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCity, mapAt, clearAt, reachAt, touching, look, sees, clip, area } from '../src/sim/city.js';
import { cityMap } from '../src/sim/citymap.js';
import { STREET } from '../src/config.js';

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919 + 1);

test('the same seed builds the same city, and another seed a different one', () => {
  const a = buildCity(42), b = buildCity(42), c = buildCity(43);
  assert.deepEqual(a.solids, b.solids);
  assert.deepEqual(a.pickups, b.pickups);
  assert.deepEqual(a.start, b.start);
  assert.notDeepEqual(a.solids.length + ':' + a.X.at.join(), c.solids.length + ':' + c.X.at.join());
});

test('in 200 cities every open road can be reached, and nothing starts inside a building', () => {
  for (const seed of SEEDS) {
    const city = buildCity(seed), can = (x, z) => reachAt(city, x, z);
    assert.equal(mapAt(city, city.start.x, city.start.z), 0, `seed ${seed}: the start is clear`);
    assert.ok(clearAt(city, city.start.x, city.start.z, 4), `seed ${seed}: there is room at the start`);
    assert.ok(city.spots.length > 60, `seed ${seed}: plenty of places to spawn`);
    // Every crossing of two open roads can be ridden to: the roads are all joined up.
    for (let j = 0; j < city.nz; j++) for (let i = 0; i < city.nx; i++) assert.ok(can(city.X.at[i], city.Z.at[j]) || Math.hypot(city.X.at[i] - city.centre.x, city.Z.at[j] - city.centre.z) < 1, `seed ${seed}: crossing ${i}, ${j} can be reached`);
    for (const p of city.spots) assert.ok(can(p.x, p.z), `seed ${seed}: the street at ${p.x.toFixed(0)}, ${p.z.toFixed(0)} can be reached`);
    for (const p of city.pickups) {
      assert.equal(mapAt(city, p.x, p.z), 0, `seed ${seed}: a pickup is in the open`);
      assert.ok(can(p.x, p.z), `seed ${seed}: the pickup at ${p.x.toFixed(0)}, ${p.z.toFixed(0)} can be reached`);
    }
  }
});

test('every city has tight streets, thoroughfares and open places', () => {
  for (const seed of SEEDS.slice(0, 60)) {
    const city = buildCity(seed), kinds = new Set(city.segs.filter((s) => s.state === 'open').map((s) => s.kind)), places = city.places.map((p) => p.kind);
    assert.ok(kinds.has('avenue') && kinds.has('street'), `seed ${seed}: streets and thoroughfares`);
    for (const kind of ['circle', 'plaza', 'parking']) assert.ok(places.includes(kind), `seed ${seed}: a ${kind}`);
    assert.ok(city.solids.some((o) => o.kind === 'monument'), `seed ${seed}: a monument in the round centre`);
    // The round centre is open ground from the monument out to its edge.
    const C = city.centre;
    for (let a = 0; a < 6.28; a += 0.3) assert.equal(mapAt(city, C.x + Math.cos(a) * (C.r - 6), C.z + Math.sin(a) * (C.r - 6)), 0, `seed ${seed}: the ring is clear`);
    assert.ok(city.pickups.some((p) => p.kind === 'boost') && city.pickups.some((p) => p.kind === 'shield'), `seed ${seed}: boosts and shields`);
  }
  // Over many cities some streets are closed, some have roadblocks, some have a diagonal.
  const all = SEEDS.slice(0, 60).map(buildCity);
  assert.ok(all.some((c) => c.diagonals.length > 0) && all.some((c) => c.diagonals.length === 0));
  assert.ok(all.every((c) => c.solids.some((o) => o.kind === 'barrier')));
  assert.ok(all.every((c) => c.solids.some((o) => o.wreck)));
});

test('a diagonal avenue is clear from the round centre to the edge of the city', () => {
  const city = SEEDS.map(buildCity).find((c) => c.diagonals.length);
  const a = city.diagonals[0], C = city.centre, b = city.bounds;
  for (let d = C.r; ; d += 4) {
    const x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d;
    if (x < b.x0 + 4 || x > b.x1 - 4 || z < b.z0 + 4 || z > b.z1 - 4) break;
    assert.equal(mapAt(city, x, z), 0, `clear ${d} m out`);
  }
});

test('building a city is quick', () => {
  buildCity(1);
  const t0 = performance.now();
  for (let s = 2; s < 22; s++) buildCity(s);
  assert.ok((performance.now() - t0) / 20 < 50, 'under 50 ms a city');
});

test('a circle is pushed out of what it touches, and sight stops at a building', () => {
  const city = buildCity(5), wall = city.solids.find((o) => o.kind === 'building' && !o.rim && o.poly.length === 8);
  const x = (wall.x0 + wall.x1) / 2, hit = touching(city, x, wall.z0 - 0.3, 1);
  assert.equal(hit.solid, wall);
  assert.ok(Math.abs(hit.push - 0.7) < 1e-6 && hit.nz < -0.99, 'pushed straight back out of the north wall');
  assert.equal(touching(city, x, wall.z0 - 3, 1).solid, null);
  // Anything no taller than `over` is cleared.
  assert.equal(touching(city, x, wall.z0 - 0.3, 1, wall.h).solid, null);
  const s = city.start;
  assert.ok(look(city, s.x, s.z, s.a, 60).d >= 58, 'the road ahead of the start is open');
  assert.ok(sees(city, s.x, s.z, s.x, s.z - 50));
  assert.ok(!sees(city, s.x, s.z, s.x + 200, s.z + 3), 'not through a block of buildings');
});

test('clipping keeps the near side of a line', () => {
  const half = clip([0, 0, 10, 0, 10, 10, 0, 10], 1, 0, 4);
  assert.equal(area(half), 60);
});

test('the map of a city is one picture with every building on it', () => {
  const city = buildCity(9), svg = cityMap(city);
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
  assert.equal((svg.match(/<polygon/g) || []).length, city.solids.filter((o) => o.poly).length + 1);
  assert.ok(STREET.CITY.WIDTH.alley < STREET.CITY.WIDTH.street && STREET.CITY.WIDTH.street < STREET.CITY.WIDTH.avenue);
});
