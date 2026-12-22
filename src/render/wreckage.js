// What a wreck leaves flying: the machine and its rider, thrown apart, tumbling down
// the pipe until they slide to a stop, or over the lip and away. Each is one piece in
// src/render/tumble.js; this file throws them, draws them and lets the ones that left
// the track fall. Looks only: nothing here can be hit.
import * as THREE from 'three';
import { WRECKS } from '../config.js';
import { basisAt } from './world.js';
import { splitAt, frameAt, newFrame } from '../sim/track.js';
import { newPiece, stepPiece, airKeep } from './tumble.js';
import { spinWheels } from './bike.js';

const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), local = new THREE.Quaternion();
const box = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3();
const frame = newFrame();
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

export class Wreckage {
  constructor(parent) {
    this.parent = parent;
    this.wrecks = new Map(); // bike id -> what is left of it
    this.bumps = [];         // hard bounces this frame: { id, hit, at, color }
  }

  // `model` is a bike built with `loose` limbs that is not in the scene. `at` is where
  // the bike was drawn when it wrecked: { s, th, hop }.
  throw(race, b, at, model, c = WRECKS) {
    let seed = (Math.imul(race.bikes.indexOf(b) + 1, 2654435761) ^ Math.round(race.t * 1000)) >>> 0 || 1;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const either = () => rnd() * 2 - 1;
    model.flame.removeFromParent();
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
    const add = (part, up, ahead, limbs, share, drag, over) => {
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
      this.parent.add(holder);
      // `over` is how hard this piece is flung if it goes over a lip.
      parts.push({ holder, piece, limbs, flail: 1, phase: rnd() * 6, over: between(over, rnd()) });
    };
    add(model.machine, c.BIKE_UP, model.rider ? c.BIKE_AHEAD : [0.9, 1.1], null, model.rider ? -(1 - c.RIDER_SHARE) : 0, c.BIKE_AIR, c.BIKE_OVER);
    if (model.rider) add(model.rider, c.RIDER_UP, c.RIDER_AHEAD, model.rider.userData.limbs, c.RIDER_SHARE, c.RIDER_AIR, c.RIDER_OVER);
    // The camera stays on the rider, wherever they go.
    const wreck = { id: b.id, model, parts, star: parts[parts.length - 1], color: model.color, wheels: b.v, age: 0, stopped: 0, pos: new THREE.Vector3(), s: at.s, x: at.th * R, off: false };
    this.wrecks.set(b.id, wreck);
    this.place(race, wreck);
  }

  place(race, wreck) {
    for (const part of wreck.parts) {
      const { holder, piece } = part;
      if (part.free) continue;
      // Past the lip the wall is carried straight on, the way a jumping bike is drawn.
      const lip = race.track.thMax, th = piece.x / race.R;
      const n = basisAt(race.track, piece.s, Math.max(-lip, Math.min(lip, th)), Math.max(0, Math.abs(th) - lip) * race.R, pos, quat);
      holder.position.set(pos.x + n[0] * piece.y, pos.y + n[1] * piece.y, pos.z + n[2] * piece.y);
      holder.quaternion.copy(quat).multiply(local.fromArray(piece.q));
      // Over the lip: from here it falls free of the track, keeping the speed and spin
      // it left with. "Down" is the track's own down where it left.
      if (piece.off) {
        frameAt(race.track, piece.s, frame);
        const side = piece.x > 0 ? 1 : -1;
        const upV = new THREE.Vector3(...frame.u), out = new THREE.Vector3(...frame.r).multiplyScalar(side);
        const vel = new THREE.Vector3(piece.vx, piece.vy, -piece.vs).applyQuaternion(quat);
        // It always arcs up and out over the lip, far enough to come down outside the
        // wall. Both pieces leave the lip moving much alike, so each is flung by its
        // own amount (`over`): the rider higher and wider, the machine less.
        const rise = Math.max(WRECKS.OFF_UP, vel.dot(upV)) * part.over;
        const clear = (Math.max(0, piece.y) + WRECKS.OFF_CLEAR * part.over * part.over) * WRECKS.GRAVITY / (2 * rise);
        vel.addScaledVector(upV, rise - vel.dot(upV));
        vel.addScaledVector(out, Math.max(clear, vel.dot(out)) - vel.dot(out));
        part.free = { t: 0, vel, down: upV.negate(), axis: new THREE.Vector3(piece.w[0], piece.w[1], piece.w[2]).applyQuaternion(quat) };
        part.free.rate = part.free.axis.length();
        part.free.axis.normalize();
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

  update(race, dt, c = WRECKS) {
    this.bumps.length = 0;
    const { thMax } = race.track;
    for (const wreck of this.wrecks.values()) {
      wreck.age += dt;
      let moving = false;
      for (const part of wreck.parts) {
        const { piece } = part;
        const side = piece.x >= 0 ? 1 : -1;
        const hit = stepPiece(piece, dt, race.R, thMax, c);
        if (part.free) {
          const free = part.free;
          free.t += dt;
          free.vel.addScaledVector(free.down, c.GRAVITY * dt);
          // Gravity is the same for both, but the air holds the rider back more than
          // the machine, so the machine falls away from them.
          free.vel.multiplyScalar(airKeep(piece.drag, free.vel.length(), dt));
          part.holder.position.addScaledVector(free.vel, dt);
          part.holder.quaternion.premultiply(quat.setFromAxisAngle(free.axis, free.rate * dt));
          if (free.t < c.FALL_GONE) moving = true;
          else part.holder.visible = false;
        } else {
          // In a split, wreckage stays on the route it fell on: it bounces back off the ridge.
          if (piece.x * side < 0 && splitAt(race.track, piece.s) > 0) { piece.x = side * 0.05; piece.vx *= -c.BOUNCE; }
          if (!piece.rest) moving = true;
        }
        if (hit > c.BUMP_MIN) this.bumps.push({ id: wreck.id, hit, at: part.holder.position.clone(), color: wreck.color });
        if (!part.limbs) continue;
        // Limbs swing while the rider is in the air and go limp once they are down.
        part.flail += ((piece.air ? 1 : 0) - part.flail) * (1 - Math.exp(-dt * (piece.air ? 12 : 4)));
        const f = part.flail, t = piece.life * c.FLAIL + part.phase;
        for (const [i, l] of part.limbs.entries()) {
          const swing = Math.sin(t + i * 1.9) * c.FLAIL_SWING * f;
          if (l.kind === 'head') l.pivot.rotation.x = l.base + swing * 0.35;
          else {
            l.pivot.rotation.x = swing + (l.kind === 'arm' ? -0.5 : 0.25) * (1 - f);
            l.pivot.rotation.z = l.side * ((l.kind === 'arm' ? 0.9 : 0.3) * (1 - f) + Math.abs(Math.cos(t * 0.7 + i)) * 0.6 * f);
          }
        }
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
