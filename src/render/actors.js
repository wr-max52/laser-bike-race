// Things that move: bikes with cyborg riders, laser walls, pickups and explosions.
import * as THREE from 'three';
import { basisAt } from './world.js';

import { makeBike, spinWheels, animateMachine, animateRider, newMotion, readMotion } from './bike.js';
import { TRAIL_STYLES, applyFinish } from './looks.js';
import { Blasts } from './blast.js';
import { PowerupFx, inkOf } from './powerups.js';
import { Wreckage } from './wreckage.js';
import { Sparks } from './sparks.js';
import { Ground } from './ground.js';
import { disposeMaterial } from './materials.js';
import { lightenBike, isFar } from './detail.js';
import { Particles } from './particles.js';
import { Rings } from './rings.js';
import { Walls, STYLE_NUMBER } from './wallfx.js';
import { jetTime } from './jet.js';
import { feel } from './camera.js';
import { FX, BUMP } from '../config.js';

const upV = new THREE.Vector3(), backV = new THREE.Vector3(), pos = new THREE.Vector3(), quat = new THREE.Quaternion();

export class Actors {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    // Smoke, fire, sparks and shock rings: made once for the scene and shared by every effect.
    this.soft = Particles.of(scene);
    this.rings = Rings.of(scene);
  }

  // `looks` maps a racer's id to the shop looks they wear: { trail, finish, wreck }.
  build(race, looks = {}) {
    this.dispose();
    this.group = new THREE.Group();
    this.bikes = new Map();
    for (const b of race.bikes) {
      const model = lightenBike(makeBike(b.color));
      const look = looks[b.id] || {};
      applyFinish(model, look.finish);
      this.group.add(model.root);
      // A second copy with loose limbs waits off stage: it is what gets thrown in a wreck.
      const spare = lightenBike(makeBike(b.color, { loose: true }), true);
      applyFinish(spare, look.finish);

      this.bikes.set(b.id, { model, spare, body: model.rider.children.find((o) => o.isSkinnedMesh), wasAlive: true, lean: null, pitch: 0, motion: newMotion(), trail: TRAIL_STYLES[look.trail] || null, wreck: look.wreck });
    }
    // Pickups, and what a bike wears while a power-up is working.
    this.powerups = new PowerupFx(this.group, race, this.bikes, this.scene);
    this.walls = new Walls(this.group, race.bikes.map((b) => ({ color: b.color, style: (looks[b.id] || {}).trail in STYLE_NUMBER ? looks[b.id].trail : 'standard' })));
    this.soft.clear();
    this.rings.clear();
    this.blasts = new Blasts(this.group, this.soft, this.rings);
    this.wreckage = new Wreckage(this.group, this.soft);
    this.sparks = new Sparks(this.group, 0, this.soft);
    this.ground = new Ground(this.group, race.bikes.map((b) => this.bikes.get(b.id).model.color));
    this.scene.add(this.group);
  }

  // A burst of sparks where bike `b` has just rubbed a wall or a rival. It has been
  // bounced away by now, so what it touched is on the side it is moving away from.
  rubSparks(race, b) {
    const side = -Math.sign(b.om) || 1, quat = new THREE.Quaternion(), at = new THREE.Vector3();
    const up = basisAt(race.track, b.s, b.th + (side * 0.45) / race.R, b.h, at, quat);
    upV.set(up[0], up[1], up[2]);
    backV.set(0, 0, 1).applyQuaternion(quat);
    // They start at the bike's own speed and fall back past it as they slow.
    this.sparks.emit('rub', BUMP.SPARKS.COUNT, at, upV, backV, -b.v * BUMP.SPARKS.KEEP, 1, BUMP.SPARKS);
  }

  // `view` maps bike id -> { s, th, h, om } blended between the last two simulation
  // ticks, so motion is smooth whatever the screen's refresh rate. Without it the
  // bikes are drawn where the simulation last left them.
  update(race, time, dtFrame, view = null) {
    const ease = 1 - Math.exp(-dtFrame * 14);
    jetTime(time);
    this.turn = (this.turn || 0) + 1;
    this.walls.begin(race);
    for (const [i, b] of race.bikes.entries()) {
      const a = this.bikes.get(b.id);
      const { model } = a;
      const at = (view && view.get(b.id)) || b;
      if (b.alive) {
        const up = basisAt(race.track, at.s, at.th, at.h, pos, quat);
        // A hop lifts the bike straight off the deck.
        if (at.hop) { pos.x += up[0] * at.hop; pos.y += up[1] * at.hop; pos.z += up[2] * at.hop; }
        model.root.position.copy(pos);
        model.root.quaternion.copy(quat);
        // Lean and nose-up ease toward their targets, so a bump or a landing
        // doesn't snap the bike over in one frame.
        // An unstable bike rocks a little and its back wheel steps out from side to
        // side, swinging about the front wheel. Both settle as it steadies.
        const loose = b.unstable > 0 ? Math.min(1, b.unstable / 0.6) : 0;
        const rock = loose * BUMP.WOBBLE * Math.sin(time * BUMP.WOBBLE_RATE + model.root.id);
        const slide = loose * BUMP.SLIDE * Math.sin(time * BUMP.SLIDE_RATE + model.root.id);
        const lean = -at.om * 0.22, pitch = b.air ? Math.min(0.5, b.airTime * 1.2) : 0;
        if (a.lean === null) { a.lean = lean; a.pitch = pitch; }
        a.lean += (lean - a.lean) * ease;
        a.pitch += (pitch - a.pitch) * ease;
        model.lean.rotation.z = a.lean + rock;
        model.lean.rotation.x = a.pitch;
        model.lean.rotation.y = slide;
        model.lean.position.x = BUMP.SLIDE_PIVOT * Math.sin(slide);
        model.lean.position.z = -BUMP.SLIDE_PIVOT * (1 - Math.cos(slide));
        if (model.hover) model.lean.position.y = 0.06 + Math.sin(time * 5 + model.root.id) * 0.05;
        spinWheels(model, b.v * dtFrame);
        // Whatever else moves on the machine and its rider (see bike/motion.js).
        const motion = readMotion(a.motion, race, b, at, a.lean + rock, a.pitch, time, dtFrame);
        animateMachine(model, motion, dtFrame);
        // A rider far off moves in bigger steps: one frame in three, each on its own turn.
        a.waited = (a.waited || 0) + dtFrame;
        if (!isFar(a.body) || (this.turn + i) % 3 === 0) { animateRider(model, motion, a.waited); a.waited = 0; }
        // A burning wall throws sparks from where it is being laid, just behind the bike.
        if (a.trail && a.trail.sparks && !b.air && race.phase === 'racing') {
          upV.set(up[0], up[1], up[2]);
          backV.set(0, 0, 1).applyQuaternion(quat);
          pos.addScaledVector(backV, FX.SPARKS.BEHIND);
          this.sparks.emit(b.id, dtFrame, pos, upV, backV);
        }
        // The exhausts burn at full length on a boost, longer and hotter for a moment as it
        // lights. In a slipstream they light as a
        // smaller jet that grows with the gain, so the rider sees the push build.
        const J = FX.SLIP_JET;
        const jet = b.boost > 0 ? 1 : b.slip > J.FROM ? b.slip : 0;
        a.jet = (a.jet || 0) + (jet - (a.jet || 0)) * Math.min(1, dtFrame * J.RATE);
        a.kick = b.boost > 0 ? Math.max(0, (a.kick ?? 1) - dtFrame * 3) : 1;
        model.flame.visible = b.boost > 0 || a.jet > 0.02;
        if (model.flame.visible) {
          const boosting = b.boost > 0;
          const len = boosting ? 1 : J.LENGTH[0] + (J.LENGTH[1] - J.LENGTH[0]) * a.jet;
          // On a boost they burn in the boost's color, longer and wider with each tier.
          const more = boosting ? Math.max(1, b.boostTier) - 1 : 0;
          const wide = boosting ? FX.JET.BOOST_WIDE * (1 + more * FX.BOOST.TIER_WIDTH) : J.WIDTH[0] + (J.WIDTH[1] - J.WIDTH[0]) * a.jet;
          const flick = boosting ? FX.JET.BOOST_FLICKER : J.FLICKER, burn = model.flame.children[0].userData.jet;
          burn.color.copy(boosting ? inkOf('boost', b.boostTier).color : model.color);
          burn.length = len * (1 + more * FX.BOOST.TIER_LENGTH) * (1 - flick / 2 + Math.random() * flick) * (boosting ? 1 + 0.35 * a.kick : 1);
          burn.wide = wide * (boosting ? 1 + 0.4 * a.kick : 1);
          burn.gain = FX.JET.GAIN * (boosting ? 1 + 0.6 * a.kick : 0.45 + 0.55 * a.jet);
        }
      }
      if (a.wasAlive && !b.alive) {
        this.explode(model.root.position.clone(), model.color, model.root.quaternion, a.wreck, at.th);
        // The bike and its rider come out of the blast and tumble on down the pipe.
        this.wreckage.throw(race, b, at, a.spare);
      }
      model.root.visible = b.alive;
      // Past the lip there is no deck under it.
      this.ground.place(i, race.track, at.s, at.th, at.hop || 0, b.alive && !at.h);
      a.wasAlive = b.alive;
      this.walls.update(race, i, b, at);
    }
    this.walls.end();

    this.powerups.update(race, time, dtFrame);

    this.sparks.update(dtFrame);
    this.wreckage.update(race, dtFrame, view);
    for (const bump of this.wreckage.bumps) this.explode(bump.at, bump.color, bump.quat, 'bump');

    this.blasts.update(dtFrame);
    this.soft.update(dtFrame);
    this.rings.update(dtFrame);
  }

  explode(at, color, quat, look, th = 0) {
    this.blasts.explode(at, color, quat, look, th);
    if (look !== 'bump') feel('blast', at, look === 'supernova' ? 1.3 : 1);
  }

  // Where a wrecked bike's pieces are now, for the camera: { pos, s, x }, or null.
  wreckOf(id) {
    return this.wreckage ? this.wreckage.focus(id) : null;
  }

  dispose() {
    if (!this.group) return;
    this.group.traverse((o) => {
      if (!o.isSprite) o.geometry?.dispose();
      for (const m of [].concat(o.material || [])) disposeMaterial(m);
      if (o.isInstancedMesh) o.dispose();
    });
    this.scene.remove(this.group);
    this.group = null;
  }
}
