// Run with `npm test`. Open Street's wrecks are the race's, thrown along a flat, straight
// track laid where the bike wrecked (src/render/streetwrecks.js). They must tumble on the
// way the bike was going, on the ground, stop at buildings, and leave the seat's model
// whole for the next rider. The film of your own must keep its cameras out of buildings.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createStreet } from '../src/sim/street.js';
import { look, mapAt } from '../src/sim/city.js';
import { StreetWrecks, StreetFilm } from '../src/render/streetwrecks.js';
import { COLORS, WRECKS, STREET } from '../src/config.js';

const SEATS = [{ color: COLORS[0].hex, look: {} }];

function ride(seed = 3) {
  const street = createStreet({ seed, riders: [{ id: 'you', name: 'YOU', color: COLORS[0].hex, isBot: false, seat: 0 }] });
  return { street, me: street.bikes[0], wrecks: new StreetWrecks(new THREE.Group(), null, SEATS) };
}
// The place in the city with the longest clear run ahead, or (`short`) one that faces a
// building across its own street.
function spot(city, short = false) {
  let best = null, top = -1;
  for (const s of city.spots) {
    for (const a of short ? [s.a + Math.PI / 2] : [s.a, s.a - Math.PI]) {
      const d = look(city, s.x, s.z, a, 600).d, score = short ? (d > 4 && d < 20 ? 1 : 0) : d;
      if (score > top) { top = score; best = { x: s.x, z: s.z, a, d }; }
    }
  }
  return best;
}
// Wreck the player at `at` and run the wreckage for `seconds`, calling `each` every frame.
function wreckAt({ street, me, wrecks }, at, seconds, each = () => {}) {
  Object.assign(me, { x: at.x, z: at.z, a: at.a, prevX: at.x - Math.cos(at.a), prevZ: at.z - Math.sin(at.a), v: STREET.RIDE.SPEED, alive: false, cause: { kind: 'roadblock' } });
  street.t += 1;
  wrecks.throw(street, me, { x: at.x, z: at.z, a: at.a, hop: 0 }, 0);
  const { parts } = wrecks.focus(me.id).w;
  for (let i = 0; i < seconds * 60; i++) {
    street.t += 1 / 60;
    wrecks.update(street, 1 / 60);
    each(parts, i / 60);
  }
  return parts;
}

test('a wreck tumbles on down the street the way the bike was going, on the ground', () => {
  const r = ride(), at = spot(r.street.city);
  assert.ok(at.d > 200, 'the test needs a long street');
  let highest = 0;
  const parts = wreckAt(r, at, 6, (ps) => { for (const p of ps) { highest = Math.max(highest, p.holder.position.y); assert.ok(p.holder.position.y > -0.05, 'nothing sinks into the road'); } });
  assert.equal(parts.length, 2, 'machine and rider');
  assert.ok(highest > 1, `it is thrown up off the road (${highest.toFixed(1)} m)`);
  for (const p of parts) {
    const dx = p.holder.position.x - at.x, dz = p.holder.position.z - at.z;
    const on = dx * Math.cos(at.a) + dz * Math.sin(at.a), side = -dx * Math.sin(at.a) + dz * Math.cos(at.a);
    assert.ok(on > 15 && on < at.d, `it carries on ahead (${on.toFixed(1)} m)`);
    assert.ok(Math.abs(side) < on, `more ahead than to the side (${side.toFixed(1)} m)`);
    assert.ok(p.holder.position.y < 1.2, `and ends up lying on the road (${p.holder.position.y.toFixed(2)} m up)`);
  }
});

test('wreckage stops at a building', () => {
  for (const seed of [3, 11, 42]) {
    const r = ride(seed), at = spot(r.street.city, true);
    assert.ok(at.d < 20, 'the test needs a building close ahead');
    const parts = wreckAt(r, at, 5, (ps) => {
      for (const p of ps) assert.notEqual(mapAt(r.street.city, p.holder.position.x, p.holder.position.z), 1, 'no piece is ever inside a building');
    });
    for (const p of parts) assert.ok(Math.hypot(p.holder.position.x - at.x, p.holder.position.z - at.z) < at.d + 40, 'it has not gone on through');
  }
});

test('the thrown model is whole again for the next rider in the seat', () => {
  const r = ride(), at = spot(r.street.city), slot = r.wrecks.slots[0], { spare } = slot;
  const paint = [];
  spare.machine.traverse((o) => { const c = o.geometry?.attributes.color; if (c && (o.name === 'lit' || o.name === 'glow')) paint.push([c, c.array.slice()]); });
  const was = { machine: spare.machine.parent, rider: spare.rider.parent, at: spare.rider.position.clone(), turn: spare.rider.quaternion.clone() };
  const group = slot.wreckage.parent;
  wreckAt(r, at, 2);
  assert.notEqual(spare.machine.parent, was.machine, 'thrown, it hangs somewhere else');
  assert.ok(paint.some(([c, a]) => c.array.some((v, i) => v !== a[i])), 'and is burnt');
  // The next rider wrecks before the last wreck has faded: it is cleared and thrown again.
  r.me.id = 'next';
  wreckAt(r, at, 0.5);
  assert.equal(group.children.length, 2, 'only the new wreck is in the scene');
  r.wrecks.clear(slot);
  assert.equal(group.children.length, 0);
  assert.equal(spare.machine.parent, was.machine);
  assert.equal(spare.rider.parent, was.rider);
  assert.ok(spare.rider.position.distanceTo(was.at) < 1e-9 && spare.rider.quaternion.angleTo(was.turn) < 1e-9, 'the rider sits as before');
  for (const [c, a] of paint) assert.deepEqual(Array.from(c.array), Array.from(a), 'the paint is back');
});

test('wreckage fades and frees the model by itself', () => {
  const r = ride(), at = spot(r.street.city);
  wreckAt(r, at, 6);
  assert.ok(r.wrecks.slots[0].busy);
  for (let i = 0; i < (WRECKS.LINGER + 8) * 60; i++) r.wrecks.update(r.street, 1 / 60);
  assert.equal(r.wrecks.slots[0].busy, false);
  assert.equal(r.wrecks.focus('you'), null);
});

test('the film of your own wreck keeps its cameras in the street, on the rider', () => {
  for (const [seed, short] of [[3, false], [3, true], [11, true], [42, false]]) {
    const r = ride(seed), at = spot(r.street.city, short), camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 2000);
    const film = new StreetFilm(camera), c = { ...WRECKS.CINE, ...STREET.WRECK.FILM };
    film.city = r.street.city;
    let real = 0, inside = 0, frames = 0;
    wreckAt(r, at, 3.6, () => {
      // (The film runs on real time, and the wreck in slow motion at first: near enough here.)
      real += 1 / 60 * 1.6;
      const f = r.wrecks.focus('you');
      film.wreckShot(f.track, f.R, f.w, real, 1 / 60, c);
      frames++;
      if (mapAt(r.street.city, camera.position.x, camera.position.z)) inside++;
      assert.ok(camera.position.y > 0.3 && camera.position.y < 40, `the camera is above the road (${camera.position.y.toFixed(1)} m)`);
      assert.ok(camera.position.distanceTo(f.w.pos) < 80, 'and near the rider');
    });
    assert.ok(real > c.END);
    assert.ok(inside <= frames * 0.02, `seed ${seed}: the camera was inside something for ${inside} of ${frames} frames`);
  }
});
