// What a wreck leaves flying: the machine and its rider, thrown apart, tumbling down
// the pipe until they slide to a stop, or over the lip and away. Each is one piece in
// src/render/tumble.js, and the rider's is a jointed body in src/render/ragdoll.js;
// this file throws them, draws them and lets the ones that left the track fall.
// Both meet the race as they lie there: rivals' laser walls stop them and a living bike
// sends them flying again. Looks only: the race itself never feels any of it.
import * as THREE from 'three';
import { WRECKS, TRAIL, BIKE, SPLIT, TRACK, FX } from '../config.js';
import { basisAt } from './world.js';
import { splitAt, frameAt, newFrame } from '../sim/track.js';
import { forEachWall } from '../sim/race.js';
import { newPiece, stepAmong, eachSpot, spotsOf, lineAt, rand } from './tumble.js';
import { newRagdoll, newLump, stepRagdoll, moveBy, pushBy, launch, eachPoint, qmul, qinv } from './ragdoll.js';
import { stretchesNear, arcsAt, around } from './hull.js';
import { spinWheels } from './bike.js';
import { Particles } from './particles.js';

const v3 = new THREE.Vector3(), outV = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), local = new THREE.Quaternion();
const box = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3();
const frame = newFrame();
const upV = new THREE.Vector3(), acrossV = new THREE.Vector3(), velV = new THREE.Vector3();
const FIRE = new THREE.Color('#ffb861'), EMBER = new THREE.Color('#ff4a0c');
const between = ([a, b], r) => a + (b - a) * r;

// Put `part` in a holder that turns about the part's middle, and say how big it is.
function hold(part) {
  part.removeFromParent();
  part.position.set(0, 0, 0);
  part.updateWorldMatrix(false, true);
  box.setFromObject(part);
  box.getCenter(mid);
  box.getSize(size);
  const holder = new THREE.Group();
  part.position.copy(mid).negate();
  holder.add(part);
  return { holder, mid: mid.clone(), half: [size.x * 0.42, size.y * 0.42, size.z * 0.42] };
}

// Burn a machine: soot in uneven patches over its bodywork and most of its lights out. The
// colors are in its own mesh (see bike/kit.js), so this changes nothing about how it is drawn.
function scorch(machine, seed) {
  const S = FX.SCORCH, a = (seed % 97) * 0.13;
  machine.traverse((o) => {
    const col = o.geometry?.attributes.color, p = o.geometry?.attributes.position;
    if (!col || !p || (o.name !== 'lit' && o.name !== 'glow')) return;
    for (let i = 0; i < col.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 0.5 + 0.28 * Math.sin(x * 5.3 + z * 3.1 + a) + 0.22 * Math.sin(y * 7.7 - z * 4.3 + a * 2.3);
      if (o.name === 'glow') { const k = n > 0.62 ? S.LIGHTS * 2 : S.LIGHTS * 0.3; col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k); continue; }
      const k = 1 - S.SOOT * Math.min(1, Math.max(0, n * 1.5 - 0.15)), burnt = (1 - k) * 0.03;
      col.setXYZ(i, col.getX(i) * k + burnt, col.getY(i) * k + burnt * 0.7, col.getZ(i) * k + burnt * 0.6);
    }
    col.needsUpdate = true;
  });
}

// Read the piece's place and speed off the jointed body it stands for.
function follow(piece, doll) {
  const { com, vel } = doll;
  piece.x = com[0]; piece.y = com[1]; piece.s = doll.s0 - com[2];
  piece.vx = vel[0]; piece.vy = vel[1]; piece.vs = -vel[2];
}

// Once a split has opened, the other route is across open air: nothing there is in reach.
const apart = (track, s, x, x2) => x * x2 < 0 && splitAt(track, s) > SPLIT.OPEN;

// Where a part's own z is measured from, and which side of each laser wall it is on.
const zeroOf = ({ doll }) => (doll ? doll.s0 : 0);
const sidesOf = (part) => (part.doll || part).sides;

// The rival laser walls within reach of a part this frame, in its own measure.
function wallsNear(race, id, part, dt) {
  const { piece } = part, s0 = zeroOf(part), reach = 3 + Math.abs(piece.vs) * dt, walls = [];
  for (const b of race.bikes) {
    if (b.id === id) continue;
    const segs = [];
    forEachWall(b, race.R, (as, ax, bs, bx) => {
      if (Math.max(as, bs) < piece.s - reach || Math.min(as, bs) > piece.s + reach) return;
      if (apart(race.track, piece.s, piece.x, (ax + bx) / 2)) return;
      segs.push(as > bs ? { z0: s0 - as, x0: ax, z1: s0 - bs, x1: bx } : { z0: s0 - bs, x0: bx, z1: s0 - as, x1: ax });
    });
    if (segs.length) walls.push({ id: b.id, height: TRAIL.HEIGHT, segs });
    else sidesOf(part).delete(b.id);
  }
  return walls;
}

// Move a jointed rider on by dt. Returns how hard they hit the deck, or 0.
function fall({ piece, doll }, dt, { R, track }, c, walls) {
  // The same pull as any piece in tumble.js: toward the deck and down the wall.
  const th = piece.x / R, slope = doll.touching > 0 ? c.SLOPE : c.SLOPE_AIR;
  const g = [-c.GRAVITY * slope * Math.sin(th), -c.GRAVITY * (0.35 + 0.65 * Math.cos(th)), 0];
  // (Each half of a split curves tighter than the whole pipe.)
  const hit = stepRagdoll(doll, dt, g, R / (1 + splitAt(track, piece.s)), c.RAGDOLL, walls);
  follow(piece, doll);
  piece.life += dt;
  piece.rest = doll.rest;
  if (Math.abs(piece.x) > track.thMax * R) { piece.off = piece.air = true; piece.rest = doll.rest = false; }
  return hit;
}

// Move a part that has left the deck on by dt. It falls in the directions it had at the lip
// (`free.quat`), which stay put, and hits whatever stretch of track is in its way. Returns
// how hard, or 0.
function drop(part, dt, { track }, c) {
  const { free, holder, doll } = part, d = doll || free.lump, { from, start, quat: q } = free;
  const back = q.clone().invert();
  const toWorld = (com) => outV.set(com[0] - from[0], com[1] - from[1], com[2] - from[2]).applyQuaternion(q).add(start).toArray();
  const turnIn = (v) => outV.set(v[0], v[1], v[2]).applyQuaternion(back).toArray();
  const speed = Math.hypot(...d.vel) + c.GRAVITY * dt;
  // (A split reaches further out to the side than the plain pipe does.)
  const near = stretchesNear(track, toWorld(d.com), WIDEST + speed * dt);
  const hull = near.length && ((com) => {
    const p = toWorld(com), arcs = [];
    near.forEach((s, i) => {
      for (const arc of arcsAt(track, s, p)) {
        near[i] = arc.s;
        // The same arc in the directions the part is falling in.
        const m = turnIn(arc.c.map((v, k) => v - start.getComponent(k)));
        arcs.push({ ...arc, c: [m[0] + from[0], m[1] + from[1], m[2] + from[2]], u: turnIn(arc.u), r: turnIn(arc.r) });
      }
    });
    return arcs;
  });
  const hit = stepRagdoll(d, dt, free.pull, 0, c.RAGDOLL, [], hull || null);
  holder.position.fromArray(toWorld(d.com));
  holder.quaternion.copy(q);
  if (!doll) holder.quaternion.multiply(local.fromArray(d.parts[0].q));
  free.vel.fromArray(d.vel).applyQuaternion(q);
  // Falling through nothing at all for long enough, it is gone.
  free.t = d.touching > 0 || d.rest ? 0 : free.t + dt;
  const arc = hull && hull(d.com).find((a) => inside(d, a, track, c));
  if (arc) land(part, d, arc, track);
  return hit;
}
const WIDEST = 2 * TRACK.RADIUS + SPLIT.GAP + 4;

// Is all of a falling part in the pipe, and close enough to the deck to be back on the track?
function inside(d, arc, track, c) {
  const at = around(arc, d.com);
  if (at.a < arc.lo + 0.02 || at.a > arc.hi - 0.02 || at.d > arc.rho || at.d < arc.rho - c.HULL.LAND) return false;
  // (In a split, not on the ridge.)
  if (arc.k >= SPLIT.MARGIN_BY && at.a * arc.sg < -arc.k * track.thMax + 0.1) return false;
  return sunk(d, arc) < 0.15;
}

// How far the lowest spot of a part reaches past the deck of an arc, meters.
function sunk(d, arc) {
  let most = 0;
  for (const p of d.parts) {
    local.fromArray(p.q);
    for (const pt of p.points) {
      v3.fromArray(pt.at).applyQuaternion(local);
      most = Math.max(most, around(arc, [p.p[0] + v3.x, p.p[1] + v3.y, p.p[2] + v3.z]).d + pt.r - arc.rho);
    }
  }
  return most;
}

// Back in the pipe, on whichever stretch it came down in: from here it is a piece on the
// deck again, sliding, bouncing and coming to rest there, with that deck's own "down".
function land(part, d, arc, track) {
  const { piece, doll, free } = part, at = around(arc, d.com), { k, s } = arc;
  const th = k ? arc.sg * (at.a * arc.sg + k * track.thMax) / (1 + k) : at.a;
  basisAt(track, s, th, 0, pos, quat);
  const turn = quat.clone().invert().multiply(free.quat), q = turn.toArray();
  const turned = (v) => v3.fromArray(v).applyQuaternion(turn).toArray();
  const x = th * track.radius, y = arc.rho - at.d + sunk(d, arc); // set down on the deck, not in it
  if (doll) {
    const com = [...d.com];
    for (const p of d.parts) {
      const [a, b, e] = turned([p.p[0] - com[0], p.p[1] - com[1], p.p[2] - com[2]]);
      p.p = [a + x, b + y, e + doll.s0 - s];
      p.v = turned(p.v); p.o = turned(p.o); p.q = qmul(q, p.q);
    }
    moveBy(doll, [0, 0, 0]);
    follow(piece, doll);
  } else {
    const [vx, vy, vz] = turned(d.vel);
    Object.assign(piece, { x, y, s, vx, vy, vs: -vz, w: turned(d.parts[0].o), q: qmul(q, d.parts[0].q) });
  }
  if (doll) doll.rest = false;
  piece.off = piece.rest = false;
  piece.air = true;
  sidesOf(part).clear();
  part.free = null;
}

// Set the drawn rider's joints to match the body. The holder stands at the balance point.
function pose({ doll, body }) {
  const { limbs, skeleton: k } = body.userData, [torso] = doll.parts;
  const turned = (p) => qmul(p.q, qinv(p.rest)); // how far a part has turned since the saddle
  const q = turned(torso);
  body.quaternion.fromArray(q);
  // The torso's middle is halfway from hips to shoulders in the rider's own space.
  mid.set(0, (k.hip[1] + k.chest[1]) / 2, (k.hip[2] + k.chest[2]) / 2).applyQuaternion(body.quaternion);
  body.position.set(torso.p[0] - doll.com[0], torso.p[1] - doll.com[1], torso.p[2] - doll.com[2]).sub(mid);
  for (const j of doll.joints) {
    const kind = PIVOT[j.kind];
    limbs.find((l) => l.kind === kind && l.side === j.side).pivot.quaternion.fromArray(qmul(qinv(turned(j.a)), turned(j.b)));
  }
}
const PIVOT = { neck: 'head', shoulder: 'arm', elbow: 'fore', hip: 'leg', knee: 'shin' };

// Which way the surface a part has just hit faces, for its sparks.
function facing(race, { piece, doll }, loose) {
  if (!loose) basisAt(race.track, piece.s, piece.x / race.R, 0, pos, quat);
  else quat.setFromUnitVectors(UP, v3.fromArray((doll || loose.lump).face || [0, 1, 0]).applyQuaternion(loose.quat));
  return quat.clone();
}

export class Wreckage {
  // `soft` is the pool of particles its smoke and sparks come out of (none: it doesn't burn).
  constructor(parent, soft = null) {
    this.parent = parent;
    this.soft = soft;
    this.wrecks = new Map(); // bike id -> what is left of it
    this.bumps = [];         // hard bounces this frame: { id, hit, at, quat, color }
  }

  // `model` is a bike built with `loose` limbs that is not in the scene. `at` is where
  // the bike was drawn when it wrecked: { s, th, hop }.
  throw(race, b, at, model, c = WRECKS) {
    let seed = (Math.imul(race.bikes.indexOf(b) + 1, 2654435761) ^ Math.round(race.t * 1000)) >>> 0 || 1;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const either = () => rnd() * 2 - 1;
    model.flame.removeFromParent();
    scorch(model.machine, seed);
    const speed = Math.max(8, b.v * c.KEEP), R = race.R;
    const parts = [];
    // A bike in the air past the lip (`at.h` meters past it) starts from where it is,
    // with the speed it left the lip at.
    const lip = race.track.thMax * R, edge = at.th > 0 ? 1 : -1;
    // The rider comes off the machine: they push apart, across the deck and up from
    // it, and the lighter of the two gets most of that speed. `share` is how much of
    // it a piece gets, and which way.
    // Near a lip the rider is the one shoved toward it, so the push never works
    // against the throw over the side.
    const toward = lip - Math.abs(at.th * R) < c.EDGE * 2 || at.h ? edge : rnd() < 0.5 ? -1 : 1;
    const kick = between(c.PART, rnd()), turn = toward * between(c.PART_TILT, rnd());
    const kickX = kick * Math.sin(turn), kickY = kick * Math.cos(turn);
    const add = (part, up, ahead, skeleton, share, drag, over) => {
      const { holder, mid: m, half } = hold(part);
      const x = at.th * R + m.x + edge * (at.h || 0);
      let vx = either() * c.SIDE + c.OUT * at.th / race.track.thMax + (at.om || 0) * R * c.CARRY + edge * (b.lip ? b.hv : 0) * c.CARRY;
      // Squeezed out at the edge: over the side they go.
      if (lip - Math.abs(x) < c.EDGE) vx = edge * Math.max(c.OUT, Math.abs(vx));
      const piece = newPiece({
        s: at.s - m.z, x, y: m.y + (at.hop || 0),
        vs: speed * between(ahead, rnd()), vx: vx + kickX * share, vy: between(up, rnd()) + kickY * share,
        spin: [-between(c.TUMBLE, rnd()), either() * c.TWIST, either() * c.TWIST],
        half, seed: seed + parts.length * 7919, drag,
      });
      let doll = null;
      if (skeleton) {
        // The rider falls as a jointed body, starting out just as they sat. The piece
        // follows its balance point from here on.
        doll = newRagdoll(skeleton, { at: [x - m.x, at.hop || 0, 0], vel: [piece.vx, piece.vy, -piece.vs], spin: piece.w, seed: piece.seed }, c.RAGDOLL);
        doll.s0 = at.s;
        follow(piece, doll);
      }
      this.parent.add(holder);
      // `over` is how hard this piece is flung if it goes over a lip.
      const thrown = { holder, piece, doll, body: part, over: between(over, rnd()), sides: new Map(), struck: new Map() };
      // The bike may have wrecked partly through a wall: its pieces stay on the side it came from.
      for (const wall of wallsNear(race, b.id, thrown, 0)) {
        sidesOf(thrown).set(wall.id, b.prevTh * R >= lineAt(wall.segs, zeroOf(thrown) - b.prevS).x ? 1 : -1);
      }
      parts.push(thrown);
    };
    add(model.machine, c.BIKE_UP, model.rider ? c.BIKE_AHEAD : [0.9, 1.1], null, model.rider ? -(1 - c.RIDER_SHARE) : 0, c.BIKE_AIR, c.BIKE_OVER);
    if (model.rider) add(model.rider, c.RIDER_UP, c.RIDER_AHEAD, model.rider.userData.skeleton, c.RIDER_SHARE, c.RIDER_AIR, c.RIDER_OVER);
    // The camera stays on the rider, wherever they go.
    const wreck = { id: b.id, model, parts, star: parts[parts.length - 1], color: model.color, wheels: b.v, age: 0, stopped: 0, pos: new THREE.Vector3(), s: at.s, x: at.th * R, off: false };
    this.wrecks.set(b.id, wreck);
    this.place(race, wreck);
  }

  place(race, wreck) {
    for (const part of wreck.parts) {
      const { holder, piece } = part;
      if (part.doll) pose(part);
      if (part.free) continue;
      // Past the lip the wall is carried straight on, the way a jumping bike is drawn.
      const lip = race.track.thMax, th = piece.x / race.R;
      const n = basisAt(race.track, piece.s, Math.max(-lip, Math.min(lip, th)), Math.max(0, Math.abs(th) - lip) * race.R, pos, quat);
      holder.position.set(pos.x + n[0] * piece.y, pos.y + n[1] * piece.y, pos.z + n[2] * piece.y);
      holder.quaternion.copy(quat);
      if (!part.doll) holder.quaternion.multiply(local.fromArray(piece.q));
      // Over the lip: from here it falls free of the track, keeping the speed and spin
      // it left with. "Down" is the track's own down where it left.
      if (piece.off) {
        frameAt(race.track, piece.s, frame);
        const side = piece.x > 0 ? 1 : -1;
        const off = new THREE.Vector3(...frame.u), out = new THREE.Vector3(...frame.r).multiplyScalar(side);
        const vel = new THREE.Vector3(piece.vx, piece.vy, -piece.vs).applyQuaternion(quat);
        // It always arcs up and out over the lip, far enough to come down outside the
        // wall. Both pieces leave the lip moving much alike, so each is flung by its
        // own amount (`over`): the rider higher and wider, the machine less.
        // That is only for the throw itself: a piece that has been back on the track since
        // goes over as it comes.
        if (!part.flung) {
          part.flung = true;
          const rise = Math.max(WRECKS.OFF_UP, vel.dot(off)) * part.over;
          const clear = (Math.max(0, piece.y) + WRECKS.OFF_CLEAR * part.over * part.over) * WRECKS.GRAVITY / (2 * rise);
          vel.addScaledVector(off, rise - vel.dot(off));
          vel.addScaledVector(out, Math.max(clear, vel.dot(out)) - vel.dot(out));
        }
        // From here it falls in the directions it had at the lip, which stay put (see drop).
        const back = quat.clone().invert(), v = vel.clone().applyQuaternion(back).toArray(), d = part.doll;
        const down = off.negate(), pull = down.clone().applyQuaternion(back).multiplyScalar(WRECKS.GRAVITY).toArray();
        if (d) pushBy(d, [v[0] - d.vel[0], v[1] - d.vel[1], v[2] - d.vel[2]]);
        part.free = {
          t: 0, vel, down, pull, quat: quat.clone(), from: d ? [...d.com] : [0, 0, 0], start: holder.position.clone(),
          lump: d ? null : newLump({ half: piece.half, q: piece.q, vel: v, spin: piece.w, drag: piece.drag, points: spotsOf(piece.half) }),
        };
      }
    }
    const star = wreck.star;
    wreck.pos.copy(star.holder.position);
    wreck.s = star.piece.s;
    wreck.x = star.piece.x;
    wreck.off = !!star.free;
    // How far apart the pieces have flown, so the camera can keep clear of them all
    // (while they are all still in the pipe).
    wreck.spread = wreck.parts.length > 1 && !wreck.parts.some((p) => p.free) ? wreck.parts[0].holder.position.distanceTo(wreck.parts[1].holder.position) / 2 : 0;
  }

  // Where the camera should look for this bike's wreck, or null: { pos, s, x, spread, off }.
  // `pos` is the rider. Once they are `off` the track, s and x are where they left it.
  focus(id) {
    return this.wrecks.get(id) || null;
  }

  // Has a living bike just run into this rider or machine? Then off it flies again. Returns how hard.
  // `view` is where the bikes are drawn, as in actors.js.
  runOver(race, wreck, part, dt, view, c) {
    const { doll, piece, struck } = part, H = c.RUN_OVER, R = race.R, s0 = zeroOf(part);
    for (const [id, t] of struck) if (t > dt) struck.set(id, t - dt); else struck.delete(id);
    if (wreck.age < H.GRACE || wreck.stopped > c.LINGER || dt <= 0) return 0;
    for (const b of race.bikes) {
      if (!b.alive || b.id === wreck.id || b.lip || struck.has(b.id)) continue;
      const at = (view && view.get(b.id)) || b, x = at.th * R, hop = at.hop || 0;
      // Its whole length, and the ground it covered since the last frame.
      const front = at.s + BIKE.NOSE, back = at.s - BIKE.TAIL - b.v * dt;
      if (piece.s > front + 2 || piece.s < back - 2 || Math.abs(piece.x - x) > 3 || apart(race.track, piece.s, piece.x, x)) continue;
      let hit = false;
      const touch = (px, py, pz, r = 0) => {
        const s = s0 - pz;
        if (s + r > back && s - r < front && Math.abs(px - x) < H.WIDTH + r && py - r < hop + H.HEIGHT && py + r > hop) hit = true;
      };
      if (doll) eachPoint(doll, R / (1 + splitAt(race.track, piece.s)), touch); else eachSpot(piece, touch);
      if (!hit) continue;
      const aside = Math.max(-1, Math.min(1, (piece.x - x) / H.WIDTH)) * H.SIDE;
      const share = doll ? 1 : H.MACHINE;
      const on = share * b.v * between(H.KEEP, rand(piece)), spin = () => share * (rand(piece) * 2 - 1) * H.SPIN;
      // They tumble head over heels the way the bike was going.
      const vx = share * aside + (at.om || 0) * R * 0.5, vy = share * between(H.UP, rand(piece));
      const turn = [-share * H.SPIN * (0.5 + rand(piece) * 0.5), spin(), spin()];
      if (doll) { launch(doll, [vx, vy, -on], turn); follow(piece, doll); }
      else { piece.vx = vx; piece.vy = vy; piece.vs = on; piece.w = turn; piece.air = true; }
      piece.rest = false;
      wreck.stopped = 0;
      struck.set(b.id, H.AGAIN);
      return Math.max(c.BUMP_MIN + 1, Math.abs(on));
    }
    return 0;
  }

  // Smoke, a little fire and, where it scrapes along the deck, sparks off a burnt machine.
  burn(race, wreck, part, dt) {
    const S = FX.SCORCH, { soft } = this, { piece, holder, free } = part, at = holder.position;
    const n = basisAt(race.track, piece.s, Math.max(-race.track.thMax, Math.min(race.track.thMax, piece.x / race.R)), 0, pos, quat);
    if (free) upV.copy(free.down).negate(); else upV.set(n[0], n[1], n[2]);
    acrossV.set(1, 0, 0).applyQuaternion(quat);
    if (free) velV.copy(free.vel); else velV.set(piece.vx, piece.vy, -piece.vs).applyQuaternion(quat);
    const left = 1 - wreck.age / S.SMOKE_FOR;
    for (wreck.smoke = (wreck.smoke || 0) + S.SMOKE * dt * Math.max(0, left); wreck.smoke >= 1; wreck.smoke--) {
      const fire = Math.random() < 1 - wreck.age / S.FIRE_FOR, back = Math.random() * dt, p = soft.take();
      p.x = at.x - velV.x * back + (Math.random() - 0.5) * 0.7; p.y = at.y - velV.y * back + (Math.random() - 0.5) * 0.7; p.z = at.z - velV.z * back + (Math.random() - 0.5) * 0.7;
      const keep = fire ? 0.6 : 0.42;
      p.vx = velV.x * keep + upV.x; p.vy = velV.y * keep + upV.y; p.vz = velV.z * keep + upV.z;
      p.up = upV; p.fall = -1.4; p.drag = 1.8; p.turn = Math.random() * 6; p.spin = Math.random() - 0.5; p.eat = 0.6;
      if (fire) {
        p.tile = Math.random() < 0.5 ? 0 : 1; p.life = 0.25 + Math.random() * 0.2; p.r0 = 0.45; p.r1 = 0.8;
        p.solid = 0.4; p.solid1 = 0.4;
        soft.put(Particles.paint(p, FIRE, 1.7, EMBER, 0.5));
      } else {
        p.life = 0.8 + Math.random() * 0.8; p.r0 = 0.4; p.r1 = 1.5 + Math.random();
        p.eat = 0.4;
        soft.put(Particles.smoke(p, '#4b4853', 0.75 * (0.4 + 0.6 * left), 0.3));
      }
    }
    // Metal on the deck.
    const pace = velV.length();
    if (free || piece.air || piece.rest || pace < 5) return;
    for (wreck.grind = (wreck.grind || 0) + S.SPARKS * dt * Math.min(1, pace / 20); wreck.grind >= 1; wreck.grind--) {
      const p = soft.take(), k = 0.4 + Math.random() * 0.5, out = (Math.random() - 0.5) * 6, rise = 1 + Math.random() * 4;
      p.x = at.x - n[0] * piece.y; p.y = at.y - n[1] * piece.y; p.z = at.z - n[2] * piece.y;
      p.vx = velV.x * k + acrossV.x * out + upV.x * rise; p.vy = velV.y * k + acrossV.y * out + upV.y * rise; p.vz = velV.z * k + acrossV.z * out + upV.z * rise;
      p.up = upV; p.across = acrossV; p.height = 0.02; p.fall = 18; p.drag = 0.8;
      p.life = 0.3 + Math.random() * 0.5; p.r0 = 0.04; p.r1 = 0.02; p.tail = 0.03;
      soft.put(Particles.paint(p, FIRE, 2.4, EMBER, 1.2));
    }
  }

  update(race, dt, view = null, c = WRECKS) {
    this.bumps.length = 0;
    const { thMax } = race.track;
    for (const wreck of this.wrecks.values()) {
      wreck.age += dt;
      let moving = false;
      for (const part of wreck.parts) {
        const { piece } = part;
        const side = piece.x >= 0 ? 1 : -1;
        const struck = part.free ? 0 : this.runOver(race, wreck, part, dt, view, c);
        const walls = part.free ? [] : wallsNear(race, wreck.id, part, dt);
        const loose = part.free;
        const hit = loose ? drop(part, dt, race, c) : Math.max(struck, part.doll ? fall(part, dt, race, c, walls) : stepAmong(piece, dt, race.R, thMax, walls, part.sides, c));
        if (loose) {
          // (Lying still on the outside of the pipe, it stays there like any wreckage.)
          if (!part.free) moving = true;
          else if (loose.t >= c.FALL_GONE) part.holder.visible = false;
          else if (!(part.doll || loose.lump).rest) moving = true;
        } else {
          // In a split, wreckage stays on the route it fell on: it bounces back off the ridge.
          if (piece.x * side < 0 && splitAt(race.track, piece.s) > 0) {
            const to = side * 0.05, vx = piece.vx * -c.BOUNCE;
            if (part.doll) { moveBy(part.doll, [to - piece.x, 0, 0]); pushBy(part.doll, [vx - piece.vx, 0, 0]); }
            piece.x = to; piece.vx = vx;
          }
          if (!piece.rest) moving = true;
        }
        if (hit > c.BUMP_MIN) this.bumps.push({ id: wreck.id, hit, at: part.holder.position.clone(), quat: facing(race, part, loose), color: wreck.color });
        if (this.soft && !part.doll && moving && wreck.age < FX.SCORCH.SMOKE_FOR && dt > 0) this.burn(race, wreck, part, dt);
      }
      // The wheels run down.
      wreck.wheels *= Math.exp(-dt * 0.9);
      if (wreck.wheels > 0.5) spinWheels(wreck.model, wreck.wheels * dt);
      if (moving) this.place(race, wreck);
      else wreck.stopped += dt;
      // After a while the wreckage sinks away.
      const gone = (wreck.stopped - c.LINGER) / 0.6;
      if (gone > 0) for (const { holder } of wreck.parts) holder.scale.setScalar(Math.max(0.001, 1 - gone));
      if (gone >= 1) {
        for (const { holder } of wreck.parts) holder.visible = false;
        this.wrecks.delete(wreck.id);
      }
    }
  }
}
