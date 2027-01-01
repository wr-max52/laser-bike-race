// Open Street's riders, drawn: the bikes, their laser walls, the pool of light under each,
// sparks off the buildings and the blast of a wreck. The same parts a race is drawn with
// (actors.js), placed on flat ground by where a bike is and which way it faces.
import * as THREE from 'three';
import { makeBike, spinWheels, animateMachine, animateRider, newMotion, readMotion } from './bike.js';
import { TRAIL_STYLES, applyFinish } from './looks.js';
import { Blasts } from './blast.js';
import { Sparks } from './sparks.js';
import { Ground } from './ground.js';
import { disposeMaterial } from './materials.js';
import { lightenBike, isFar } from './detail.js';
import { Particles } from './particles.js';
import { Rings } from './rings.js';
import { Walls, STYLE_NUMBER } from './wallfx.js';
import { jetTime } from './jet.js';
import { inkOf } from './powerups.js';
import { feel } from './camera.js';
import { StreetWrecks } from './streetwrecks.js';
import { FX, BUMP, STREET } from '../config.js';

const UP = new THREE.Vector3(0, 1, 0), at3 = new THREE.Vector3(), out3 = new THREE.Vector3(), quat = new THREE.Quaternion();
// What the animation hooks want to know about the race, on a street.
const NOBODY = { bikes: [], R: 1, phase: 'racing' };

export class Riders {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.soft = Particles.of(scene);
    this.rings = Rings.of(scene);
  }

  // `seats` are { color, look: { trail, finish, wreck } }: one for every rider there can be
  // at once, the player first. A model is built for each now, so nobody joining later costs
  // a frame. A rider's `seat` says which is theirs.
  build(seats) {
    this.dispose();
    this.group = new THREE.Group();
    this.seats = seats.map(({ color, look = {} }) => {
      const model = lightenBike(makeBike(color));
      applyFinish(model, look.finish);
      model.root.visible = false;
      this.group.add(model.root);
      return { model, body: model.rider.children.find((o) => o.isSkinnedMesh), lean: 0, pitch: 0, yaw: null, motion: newMotion(), trail: TRAIL_STYLES[look.trail] || null, wreck: look.wreck, rider: null, wasAlive: false };
    });
    this.walls = new Walls(this.group, seats.map(({ color, look = {} }) => ({ color, style: look.trail in STYLE_NUMBER ? look.trail : 'standard' })));
    this.soft.clear();
    this.rings.clear();
    this.blasts = new Blasts(this.group, this.soft, this.rings);
    this.sparks = new Sparks(this.group, 0, this.soft);
    this.ground = new Ground(this.group, this.seats.map((s) => s.model.color));
    // What a wreck throws: the machine and its rider, tumbling on down the street.
    this.wrecks = new StreetWrecks(this.group, this.soft, seats);
    this.scene.add(this.group);
  }

  // `view` maps a rider's id to { x, z, a, hop } blended between the last two ticks.
  update(street, time, dt, view = null) {
    const ease = 1 - Math.exp(-dt * 14);
    jetTime(time);
    this.turn = (this.turn || 0) + 1;
    this.walls.beginFlat(street.t, STREET.WALL_LIFE, STREET.WALL_DIES);
    const bySeat = new Map(street.bikes.map((b) => [b.seat, b]));
    this.seats.forEach((seat, i) => {
      const b = bySeat.get(i), { model } = seat;
      if (!b) { model.root.visible = false; this.ground.placeFlat(i, 0, 0, 0, 0, false); seat.rider = null; seat.wasAlive = false; return; }
      const at = (view && view.get(b.id)) || b;
      // Somebody new has this seat: nothing of the last rider's carries over.
      if (seat.rider !== b.id) { seat.rider = b.id; seat.wasAlive = false; seat.yaw = null; seat.lean = 0; }
      if (b.alive) {
        model.root.position.set(at.x, at.hop || 0, at.z);
        model.root.quaternion.setFromAxisAngle(UP, -at.a - Math.PI / 2);
        const loose = b.unstable > 0 ? Math.min(1, b.unstable / 0.6) : 0;
        const rock = loose * BUMP.WOBBLE * Math.sin(time * BUMP.WOBBLE_RATE + i), slide = loose * BUMP.SLIDE * Math.sin(time * BUMP.SLIDE_RATE + i);
        const lean = -b.steer * 0.52, pitch = b.air ? Math.min(0.35, b.airTime * 0.9) : 0;
        seat.lean += (lean - seat.lean) * ease;
        seat.pitch += (pitch - seat.pitch) * ease;
        model.lean.rotation.z = seat.lean + rock;
        model.lean.rotation.x = seat.pitch;
        model.lean.rotation.y = slide;
        if (model.hover) model.lean.position.y = 0.06 + Math.sin(time * 5 + i) * 0.05;
        spinWheels(model, b.v * dt);
        at.om = b.steer * 1.6;
        const motion = readMotion(seat.motion, NOBODY, b, at, seat.lean + rock, seat.pitch, time, dt);
        animateMachine(model, motion, dt);
        seat.waited = (seat.waited || 0) + dt;
        if (!isFar(seat.body) || (this.turn + i) % 3 === 0) { animateRider(model, motion, seat.waited); seat.waited = 0; }
        // The exhausts burn on a boost, in the boost's color.
        const boosting = b.boost > 0;
        seat.jet = (seat.jet || 0) + ((boosting ? 1 : b.slip > FX.SLIP_JET.FROM ? b.slip : 0) - (seat.jet || 0)) * Math.min(1, dt * FX.SLIP_JET.RATE);
        model.flame.visible = boosting;
        if (boosting) {
          const more = Math.max(1, b.boostTier) - 1, burn = model.flame.children[0].userData.jet;
          burn.color.copy(inkOf('boost', b.boostTier).color);
          burn.length = (1 + more * FX.BOOST.TIER_LENGTH) * (1 - FX.JET.BOOST_FLICKER / 2 + Math.random() * FX.JET.BOOST_FLICKER);
          burn.wide = FX.JET.BOOST_WIDE * (1 + more * FX.BOOST.TIER_WIDTH);
          burn.gain = FX.JET.GAIN;
        }
        // ---------- Slipstream ----------
        // In a slipstream the exhausts light as a smaller jet in the bike's own color that
        // grows with the gain, as in a race (actors.js), so the rider sees the push build.
        else if (seat.jet > 0.02) {
          const J = FX.SLIP_JET, burn = model.flame.children[0].userData.jet;
          model.flame.visible = true;
          burn.color.copy(model.color);
          burn.length = (J.LENGTH[0] + (J.LENGTH[1] - J.LENGTH[0]) * seat.jet) * (1 - J.FLICKER / 2 + Math.random() * J.FLICKER);
          burn.wide = J.WIDTH[0] + (J.WIDTH[1] - J.WIDTH[0]) * seat.jet;
          burn.gain = FX.JET.GAIN * (0.45 + 0.55 * seat.jet);
        }
      }
      if (seat.wasAlive && !b.alive && !b.left) {
        this.explode(model.root.position.clone(), model.color, model.root.quaternion, seat.wreck);
        this.wrecks.throw(street, b, at, i, view);
      }
      model.root.visible = b.alive;
      this.ground.placeFlat(i, at.x, at.z, at.a, at.hop || 0, b.alive);
      seat.wasAlive = b.alive;
      this.walls.updateFlat(i, b, { x: at.x, z: at.z, a: at.a, s: b.dist }, street.t);
    });
    this.walls.end();
    this.sparks.update(dt);
    this.wrecks.update(street, dt, view);
    for (const bump of this.wrecks.bumps) this.explode(bump.at, bump.color, bump.quat, 'bump');
    this.blasts.update(dt);
    this.soft.update(dt);
    this.rings.update(dt);
  }

  // Sparks where a bike has scraped something: `e` is the street's 'scrape' event. A hard
  // hit throws the burst a race's bump does; a slide throws a few each time, which adds up
  // to a stream. (BUMP.SPARKS counts sparks, not seconds: its RATE is 1.)
  scrape(e, speed, sparks = e.hard ? BUMP.SPARKS.COUNT : STREET.FX.SLIDE_SPARKS) {
    at3.set(e.x, 0.5, e.z);
    out3.set(e.nx, 0, e.nz);
    this.sparks.emit('scrape' + e.id, sparks, at3, UP, out3, speed * 0.12, e.hard ? 1.4 : 1, BUMP.SPARKS);
  }

  explode(at, color, q, look) {
    this.blasts.explode(at, color, q, look);
    if (look !== 'bump') feel('blast', at, look === 'supernova' ? 1.3 : 1);
  }

  dispose() {
    if (!this.group) return;
    this.wrecks.dispose();
    this.group.traverse((o) => {
      if (!o.isSprite) o.geometry?.dispose();
      for (const m of [].concat(o.material || [])) disposeMaterial(m);
      if (o.isInstancedMesh) o.dispose();
    });
    this.scene.remove(this.group);
    this.group = null;
  }
}
