// Things that move: bikes with cyborg riders, laser walls, pickups and explosions.
import * as THREE from 'three';
import { TRAIL } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';
import { basisAt } from './world.js';

import { makeBike, spinWheels, animateMachine, animateRider, newMotion, readMotion } from './bike.js';
import { TRAIL_STYLES, applyFinish } from './looks.js';
import { Blasts } from './blast.js';
import { PowerupFx } from './powerups.js';
import { Wreckage } from './wreckage.js';
import { Sparks } from './sparks.js';
import { Ground } from './ground.js';
import { disposeMaterial } from './materials.js';
import { FX, BUMP, LOOK } from '../config.js';

const head = { s: 0, x: 0, t: 0 };

const fr = newFrame();
const P = [0, 0, 0], N = [0, 0, 0];

// Where a laser wall's foot and top sit in the world at one trail point. A trail point
// never moves, so this is worked out once per point instead of every frame.
const wallEnds = new WeakMap();
const headEnds = new Float32Array(6);
function endsAt(track, R, p, out) {
  frameAt(track, p.s, fr);
  surfacePoint(track, fr, p.x / R, 0, P, N);
  for (let k = 0; k < 3; k++) {
    out[k] = P[k] + N[k] * 0.02;
    out[k + 3] = P[k] + N[k] * TRAIL.HEIGHT;
  }
  return out;
}
function endsOf(track, R, p) {
  let e = wallEnds.get(p);
  if (!e) wallEnds.set(p, (e = endsAt(track, R, p, new Float32Array(6))));
  return e;
}

const styled = new THREE.Color();
const upV = new THREE.Vector3(), backV = new THREE.Vector3();

export class Actors {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
  }

  // `looks` maps a racer's id to the shop looks they wear: { trail, finish, wreck }.
  build(race, looks = {}) {
    this.dispose();
    this.group = new THREE.Group();
    this.bikes = new Map();
    for (const b of race.bikes) {
      const model = makeBike(b.color);
      const look = looks[b.id] || {};
      applyFinish(model, look.finish);
      this.group.add(model.root);
      // A second copy with loose limbs waits off stage: it is what gets thrown in a wreck.
      const spare = makeBike(b.color, { loose: true });
      applyFinish(spare, look.finish);

      const cap = 400;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 6 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cap * 6 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const wall = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: new THREE.Color().setScalar(LOOK.NEON.WALL), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      wall.frustumCulled = false;
      wall.visible = false;
      geo.setDrawRange(0, 0);
      this.group.add(wall);
      this.bikes.set(b.id, { model, wall, cap, spare, wasAlive: true, lean: null, pitch: 0, motion: newMotion(), trail: TRAIL_STYLES[look.trail] || null, wreck: look.wreck });
    }
    // Pickups, and what a bike wears while a power-up is working.
    this.powerups = new PowerupFx(this.group, race, this.bikes, this.scene);
    this.blasts = new Blasts(this.group);
    this.wreckage = new Wreckage(this.group);
    this.sparks = new Sparks(this.group);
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
    const R = race.R;
    const ease = 1 - Math.exp(-dtFrame * 14);
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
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
        animateRider(model, motion, dtFrame);
        // A burning wall throws sparks from where it is being laid, just behind the bike.
        if (a.trail && a.trail.sparks && !b.air && race.phase === 'racing') {
          upV.set(up[0], up[1], up[2]);
          backV.set(0, 0, 1).applyQuaternion(quat);
          pos.addScaledVector(backV, FX.SPARKS.BEHIND);
          this.sparks.emit(b.id, dtFrame, pos, upV, backV);
        }
        // The exhausts burn at full length on a boost. In a slipstream they light as a
        // smaller jet that grows with the gain, so the rider sees the push build.
        const J = FX.SLIP_JET;
        const jet = b.boost > 0 ? 1 : b.slip > J.FROM ? b.slip : 0;
        a.jet = (a.jet || 0) + (jet - (a.jet || 0)) * Math.min(1, dtFrame * J.RATE);
        model.flame.visible = b.boost > 0 || a.jet > 0.02;
        if (model.flame.visible) {
          const boosting = b.boost > 0;
          const len = boosting ? 1 : J.LENGTH[0] + (J.LENGTH[1] - J.LENGTH[0]) * a.jet;
          const wide = boosting ? 1 : J.WIDTH[0] + (J.WIDTH[1] - J.WIDTH[0]) * a.jet;
          const flick = boosting ? 0.6 : J.FLICKER;
          for (const fl of model.flame.children) fl.scale.set(wide, wide, len * (1 - flick / 2 + Math.random() * flick));
        }
      }
      if (a.wasAlive && !b.alive) {
        this.explode(model.root.position.clone(), model.color, model.root.quaternion, a.wreck);
        // The bike and its rider come out of the blast and tumble on down the pipe.
        this.wreckage.throw(race, b, at, a.spare);
      }
      model.root.visible = b.alive;
      // Past the lip there is no deck under it.
      this.ground.place(i, race.track, at.s, at.th, at.hop || 0, b.alive && !at.h);
      a.wasAlive = b.alive;
      this.updateWall(race, b, a, R, at);
    }

    this.powerups.update(race, time, dtFrame);

    this.sparks.update(dtFrame);
    this.wreckage.update(race, dtFrame, view);
    for (const bump of this.wreckage.bumps) this.explode(bump.at, bump.color, quat, 'bump');

    this.blasts.update(dtFrame);
  }

  updateWall(race, b, a, R, at = b) {
    const posArr = a.wall.geometry.attributes.position.array;
    const colArr = a.wall.geometry.attributes.color.array;
    const base = a.model.color, style = a.trail;
    let c = base;
    let v = 0;
    const pts = b.trail;
    const put = (e, s, age, top) => {
      const k = v * 3, j = top ? 3 : 0;
      posArr[k] = e[j]; posArr[k + 1] = e[j + 1]; posArr[k + 2] = e[j + 2];
      // Walls fade in over the first ~10 m behind the bike, so the one right in front
      // of the chase camera doesn't fill the screen.
      const head = b.alive ? Math.min(1, Math.max(0, (at.s - s - 1.5) / 10)) : 1;
      const fade = Math.pow(Math.max(0, 1 - age / race.bet.wallLife), 0.6) * (top ? 0.8 : 0.13) * head;
      if (style) { style(styled, base, s, race.t, top); c = styled; }
      const white = top && !(style && style.pure) ? 0.25 * fade : 0;
      colArr[k] = c.r * fade + white;
      colArr[k + 1] = c.g * fade + white;
      colArr[k + 2] = c.b * fade + white;
      v++;
    };
    const quad = (p, q, ep, eq) => {
      if (v + 6 > a.cap * 6) return;
      const ap = race.t - p.t, aq = race.t - q.t;
      put(ep, p.s, ap, false); put(eq, q.s, aq, false); put(ep, p.s, ap, true);
      put(ep, p.s, ap, true); put(eq, q.s, aq, false); put(eq, q.s, aq, true);
    };
    for (let i = 1; i < pts.length; i++) {
      if (pts[i - 1].gap || pts[i].gap) continue;
      quad(pts[i - 1], pts[i], endsOf(race.track, R, pts[i - 1]), endsOf(race.track, R, pts[i]));
    }
    if (b.alive && !b.air && pts.length && !pts[pts.length - 1].gap) {
      const tip = pts[pts.length - 1];
      head.s = at.s - 1.0; head.x = at.th * R; head.t = race.t;
      quad(tip, head, endsOf(race.track, R, tip), endsAt(race.track, R, head, headEnds));
    }
    // Nothing to send to the graphics card while a wall is empty and stays empty.
    if (!v && !a.drawn) return;
    a.drawn = v;
    a.wall.visible = v > 0;
    a.wall.geometry.setDrawRange(0, v);
    for (const attr of [a.wall.geometry.attributes.position, a.wall.geometry.attributes.color]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, Math.max(3, v * 3)); // only the part in use
      attr.needsUpdate = true;
    }
  }

  explode(at, color, quat, look) {
    this.blasts.explode(at, color, quat, look);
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
