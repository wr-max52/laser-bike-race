// What a wreck leaves flying: the machine and its rider, thrown apart, tumbling down
// the pipe until they slide to a stop. Each is one piece in src/render/tumble.js; this
// file only throws them and draws them. Looks only: nothing here can be hit.
import * as THREE from 'three';
import { WRECKS } from '../config.js';
import { basisAt } from './world.js';
import { splitAt } from '../sim/track.js';
import { newPiece, stepPiece } from './tumble.js';
import { spinWheels } from './bike.js';

const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), local = new THREE.Quaternion();
const box = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3();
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
    const add = (part, up, ahead, limbs) => {
      const { holder, mid: m, half } = hold(part);
      const piece = newPiece({
        s: at.s - m.z, x: at.th * R + m.x, y: m.y + (at.hop || 0),
        vs: speed * ahead * (0.9 + rnd() * 0.2), vx: either() * c.SIDE + (at.om || 0) * R * 0.3, vy: between(up, rnd()),
        spin: [-between(c.TUMBLE, rnd()), either() * c.TWIST, either() * c.TWIST],
        half, seed: seed + parts.length * 7919,
      });
      this.parent.add(holder);
      parts.push({ holder, piece, limbs, flail: 1, phase: rnd() * 6 });
    };
    add(model.machine, c.BIKE_UP, 1, null);
    if (model.rider) add(model.rider, c.RIDER_UP, c.RIDER_AHEAD, model.rider.userData.limbs);
    const wreck = { id: b.id, model, parts, color: model.color, wheels: b.v, age: 0, stopped: 0, pos: new THREE.Vector3(), s: at.s, x: at.th * R };
    this.wrecks.set(b.id, wreck);
    this.place(race, wreck);
  }

  place(race, wreck) {
    wreck.pos.set(0, 0, 0);
    wreck.s = wreck.x = 0;
    for (const { holder, piece } of wreck.parts) {
      const n = basisAt(race.track, piece.s, piece.x / race.R, 0, pos, quat);
      holder.position.set(pos.x + n[0] * piece.y, pos.y + n[1] * piece.y, pos.z + n[2] * piece.y);
      holder.quaternion.copy(quat).multiply(local.fromArray(piece.q));
      wreck.pos.addScaledVector(holder.position, 1 / wreck.parts.length);
      wreck.s += piece.s / wreck.parts.length;
      wreck.x += piece.x / wreck.parts.length;
    }
    // How far apart the pieces have flown, so the camera can keep clear of them all.
    wreck.spread = wreck.parts.length > 1 ? wreck.parts[0].holder.position.distanceTo(wreck.parts[1].holder.position) / 2 : 0;
  }

  // Where the camera should look for this bike's wreck: { pos, s, x, spread }, or null.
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
        // In a split, wreckage stays on the route it fell on: it bounces back off the ridge.
        if (piece.x * side < 0 && splitAt(race.track, piece.s) > 0) { piece.x = side * 0.05; piece.vx *= -c.BOUNCE; }
        if (!piece.rest) moving = true;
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
