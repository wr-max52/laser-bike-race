// Open Street's wrecks: the machine and its rider thrown apart and tumbling on down the
// street, and the film of your own. Both are the race's (wreckage.js, and the wreck film
// in camera.js), which work along a track. So every wreck here gets a track of its own: a
// dead straight one, laid along the way the bike was going, in a pipe so wide that its deck
// is flat ground. What the race's code does on it, it does on the street.
// On top of that the pieces stop at buildings, and the film's cameras keep out of them.
import * as THREE from 'three';
import { makeBike } from './bike.js';
import { applyFinish } from './looks.js';
import { lightenBike } from './detail.js';
import { disposeMaterial } from './materials.js';
import { Wreckage } from './wreckage.js';
import { moveBy, pushBy } from './ragdoll.js';
import { ChaseCam } from './camera.js';
import { touching, mapAt, sees } from '../sim/city.js';
import { TRACK, WRECKS, STREET } from '../config.js';

const W = STREET.WRECK;
// The pipe's radius. At 100 m to the side its deck has risen 5 mm: flat.
const R = 1e6;
const SAMPLES = Math.ceil(W.RUN / TRACK.STEP) + 1, START = W.RUN / 3;
const hit = { solid: null, push: 0, nx: 0, nz: 0 };
const UP = new THREE.Vector3(0, 1, 0), n3 = new THREE.Vector3();

// A straight, level track with nothing on it yet.
function newTrack() {
  // (Whole numbers, not the 32-bit ones a real track has: the pipe's axis is R up in the air.)
  const list = () => new Float64Array(SAMPLES * 3);
  return { n: SAMPLES, pos: list(), fwd: list(), up: list(), right: list(), radius: R, thMax: TRACK.TH_MAX, length: (SAMPLES - 1) * TRACK.STEP, splits: null };
}

// Lay it through (x, z) along heading `a`. That point is START meters along it.
function lay(frame, x, z, a) {
  const { track } = frame, c = Math.cos(a), s = Math.sin(a);
  Object.assign(frame, { x, z, c, s });
  for (let i = 0, j = 0; i < SAMPLES; i++, j += 3) {
    const d = i * TRACK.STEP - START;
    track.pos[j] = x + c * d; track.pos[j + 1] = R; track.pos[j + 2] = z + s * d;
    track.fwd[j] = c; track.fwd[j + 1] = 0; track.fwd[j + 2] = s;
    track.up[j] = 0; track.up[j + 1] = 1; track.up[j + 2] = 0;
    track.right[j] = -s; track.right[j + 1] = 0; track.right[j + 2] = c;
  }
}
// A place on the street, as that track measures it: meters along, and meters to the right.
const alongOf = (f, x, z) => START + (x - f.x) * f.c + (z - f.z) * f.s;
const acrossOf = (f, x, z) => -(x - f.x) * f.s + (z - f.z) * f.c;

// What has to be put back before a thrown model can be thrown again: where its two halves
// hung, how the rider's joints stood, and the paint the fire burnt off.
function remember(model) {
  const parts = [model.machine, model.rider].filter(Boolean).map((part) => ({ part, parent: part.parent, position: part.position.clone(), quaternion: part.quaternion.clone() }));
  const joints = (model.rider?.userData.limbs || []).map(({ pivot }) => ({ pivot, quaternion: pivot.quaternion.clone() }));
  const paint = [];
  model.machine.traverse((o) => { const col = o.geometry?.attributes.color; if (col && (o.name === 'lit' || o.name === 'glow')) paint.push({ col, was: col.array.slice() }); });
  return { parts, joints, paint };
}
function restore({ parts, joints, paint }) {
  for (const { part, parent, position, quaternion } of parts) {
    const holder = part.parent;
    if (holder === parent) continue; // never thrown
    parent.add(part);
    holder?.removeFromParent();
    part.position.copy(position); part.quaternion.copy(quaternion);
  }
  for (const { pivot, quaternion } of joints) pivot.quaternion.copy(quaternion);
  for (const { col, was } of paint) { col.array.set(was); col.needsUpdate = true; }
}

export class StreetWrecks {
  // `seats` are the riders' { color, look }, as riders.js has them. Each seat gets one model
  // to throw, built now. Rider after rider takes a seat, so the model is put back together
  // once its wreckage has faded, ready for the next.
  constructor(parent, soft, seats) {
    this.bumps = []; // hard knocks this frame: { id, hit, at, quat, color }
    this.slots = seats.map(({ color, look = {} }) => {
      const spare = lightenBike(makeBike(color, { loose: true }), true);
      applyFinish(spare, look.finish);
      const frame = { track: newTrack(), x: 0, z: 0, c: 1, s: 0 };
      return { spare, saved: remember(spare), wreckage: new Wreckage(parent, soft), frame, race: { t: 0, R, track: frame.track, bikes: [] }, busy: false, dead: null };
    });
  }

  // The street's bikes as this wreck's track sees them: the ones near enough to ride into
  // the pieces, and the stretches of their laser walls near enough to stop them.
  crowd(slot, street, view, x, z) {
    const { frame, race } = slot, near = W.NEAR;
    race.t = street.t;
    race.bikes.length = 0;
    if (slot.dead) race.bikes.push(slot.dead);
    for (const b of street.bikes) {
      if (!b.alive || Math.abs(b.x - x) > near + W.WALL_REACH || Math.abs(b.z - z) > near + W.WALL_REACH) continue;
      const at = (view && view.get(b.id)) || b, trail = [];
      let skipped = false;
      // The wall that wrecked it is the one wall it has broken through: the pieces carry on
      // down the street beyond it. Any other wall stops them, as in a race.
      for (const p of b.id === slot.through ? [] : b.trail) {
        if (street.t - p.t > STREET.WALL_LIFE || Math.abs(p.x - x) > near || Math.abs(p.z - z) > near) { skipped = true; continue; }
        // (A gap where points were left out, so no wall is drawn across them.)
        if (skipped && trail.length) trail.push({ s: 0, x: 0, gap: true });
        skipped = false;
        trail.push({ s: alongOf(frame, p.x, p.z), x: acrossOf(frame, p.x, p.z), gap: p.gap });
      }
      if (skipped && trail.length) trail.push({ s: 0, x: 0, gap: true });
      race.bikes.push({ id: b.id, alive: true, air: b.air, lip: false, v: b.v, s: alongOf(frame, at.x, at.z), th: acrossOf(frame, at.x, at.z) / R, hop: at.hop || 0, om: 0, trail });
    }
  }

  // Bike `b` of seat `i` has just wrecked where it was drawn, `at`: { x, z, a, hop }.
  throw(street, b, at, i, view = null) {
    const slot = this.slots[i];
    if (slot.busy) this.clear(slot);
    lay(slot.frame, at.x, at.z, at.a);
    slot.through = b.cause?.laser ?? null;
    slot.dead = { id: b.id, alive: false, v: b.v, lip: false, hv: 0, trail: [], prevS: alongOf(slot.frame, b.prevX, b.prevZ), prevTh: acrossOf(slot.frame, b.prevX, b.prevZ) / R };
    this.crowd(slot, street, view, at.x, at.z);
    slot.wreckage.throw(slot.race, slot.dead, { s: START, th: 0, h: 0, hop: at.hop || 0, om: 0 }, slot.spare);
    slot.busy = true;
  }

  // A piece that has run into a building, or anything else standing in the street, comes
  // back off it. Low things let through what is flying over them.
  solids(slot, city) {
    const { frame } = slot, S = W.SOLID;
    for (const wreck of slot.wreckage.wrecks.values()) {
      for (const part of wreck.parts) {
        const { piece, doll } = part;
        if (part.free || piece.rest) continue;
        const along = piece.s - START, r = doll ? S.RIDER : S.MACHINE;
        touching(city, frame.x + frame.c * along - frame.s * piece.x, frame.z + frame.s * along + frame.c * piece.x, r, piece.y - r, hit);
        if (!hit.solid) continue;
        // The way out of it, as the track measures: along, and across.
        const ns = hit.nx * frame.c + hit.nz * frame.s, nx = -hit.nx * frame.s + hit.nz * frame.c;
        // Moving into it, it comes back off it and loses some of its speed along it.
        const into = Math.max(0, -(piece.vs * ns + piece.vx * nx)), off = into * (1 + S.BOUNCE), grip = into > 0 ? S.GRIP : 0;
        const ds = ns * hit.push, dx = nx * hit.push, dvs = ns * off - piece.vs * grip, dvx = nx * off - piece.vx * grip;
        // (A jointed rider is moved limb by limb; its z runs back down the track.)
        if (doll) { moveBy(doll, [dx, 0, -ds]); pushBy(doll, [dvx, 0, -dvs]); doll.rest = false; }
        piece.s += ds; piece.x += dx; piece.vs += dvs; piece.vx += dvx;
        if (into > WRECKS.BUMP_MIN) this.bumps.push({ id: wreck.id, hit: into, at: part.holder.position.clone(), quat: new THREE.Quaternion().setFromUnitVectors(UP, n3.set(hit.nx, 0, hit.nz)), color: wreck.color });
      }
    }
  }

  update(street, dt, view = null) {
    this.bumps.length = 0;
    for (const slot of this.slots) {
      if (!slot.busy) continue;
      const wreck = slot.wreckage.wrecks.values().next().value;
      // Faded and gone: the model is whole again for whoever has the seat next.
      if (!wreck) { this.clear(slot); continue; }
      this.crowd(slot, street, view, wreck.pos.x, wreck.pos.z);
      if (dt > 0) this.solids(slot, street.city);
      slot.wreckage.update(slot.race, dt, null);
      for (const bump of slot.wreckage.bumps) this.bumps.push(bump);
    }
  }

  // Where rider `id`'s wreck is, for the film: { w, track, R }, with `w` and the track
  // as ChaseCam.wreckShot wants them. Or null.
  focus(id) {
    for (const slot of this.slots) {
      const w = slot.busy && slot.wreckage.focus(id);
      if (w) return { w, track: slot.frame.track, R };
    }
    return null;
  }

  clear(slot) {
    slot.wreckage.wrecks.clear();
    restore(slot.saved);
    slot.busy = false;
    slot.dead = null;
  }

  dispose() {
    for (const slot of this.slots) {
      this.clear(slot);
      for (const top of [slot.spare.root, slot.spare.flame]) {
        top.traverse((o) => {
          if (!o.isSprite) o.geometry?.dispose();
          for (const m of [].concat(o.material || [])) disposeMaterial(m);
        });
      }
    }
    this.slots = [];
  }
}

// The film of your own wreck, shot in a city: the race's film and its director, who here
// also knows that buildings hide a rider and that a camera cannot stand inside one.
export class StreetFilm extends ChaseCam {
  constructor(camera) {
    super(camera);
    this.city = null;
  }

  blocked(track, from, to, s, blocks) {
    return super.blocked(track, from, to, s, blocks) || (!!this.city && !sees(this.city, from.x, from.z, to.x, to.z));
  }

  room(track, at, s) {
    const room = super.room(track, at, s), c = this.city, k = W.CAMERA_ROOM;
    if (!c) return room;
    for (const [dx, dz] of [[0, 0], [k, 0], [-k, 0], [0, k], [0, -k]]) if (mapAt(c, at.x + dx, at.z + dz)) return 0;
    return room;
  }

  // The race's crane hangs over the pipe, and measures from the pipe's axis and by its
  // radius. Over a street it hangs a little above the rider, just off their line.
  ideas(track, w, t, stage, c) {
    const list = super.ideas(track, w, t, stage, c);
    for (const shot of list) {
      if (shot.kind !== 'crane') continue;
      shot.out = (shot.out / track.radius) * W.CRANE_OUT;
      shot.high = W.CRANE_UP - track.radius;
    }
    return list;
  }
}
