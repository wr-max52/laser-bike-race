// Things that move: bikes with cyborg riders, laser walls, pickups and explosions.
import * as THREE from 'three';
import { TRAIL } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';
import { basisAt } from './world.js';

import { makeBike, spinWheels } from './bike.js';
import { TRAIL_STYLES, WRECK_STYLES, applyFinish } from './looks.js';
import { PowerupFx } from './powerups.js';
import { Wreckage } from './wreckage.js';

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
        vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      wall.frustumCulled = false;
      wall.visible = false;
      geo.setDrawRange(0, 0);
      this.group.add(wall);
      this.bikes.set(b.id, { model, wall, cap, spare, wasAlive: true, lean: null, pitch: 0, trail: TRAIL_STYLES[look.trail] || null, wreck: look.wreck });
    }
    // Pickups, and what a bike wears while a power-up is working.
    this.powerups = new PowerupFx(this.group, race, this.bikes, this.scene);
    this.explosions = [];
    this.pending = [];
    this.wreckage = new Wreckage(this.group);
    this.scene.add(this.group);
  }

  // `view` maps bike id -> { s, th, h, om } blended between the last two simulation
  // ticks, so motion is smooth whatever the screen's refresh rate. Without it the
  // bikes are drawn where the simulation last left them.
  update(race, time, dtFrame, view = null) {
    const R = race.R;
    const ease = 1 - Math.exp(-dtFrame * 14);
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
    for (const b of race.bikes) {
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
        const lean = -at.om * 0.22, pitch = b.air ? Math.min(0.5, b.airTime * 1.2) : 0;
        if (a.lean === null) { a.lean = lean; a.pitch = pitch; }
        a.lean += (lean - a.lean) * ease;
        a.pitch += (pitch - a.pitch) * ease;
        model.lean.rotation.z = a.lean;
        model.lean.rotation.x = a.pitch;
        if (model.hover) model.lean.position.y = 0.06 + Math.sin(time * 5 + model.root.id) * 0.05;
        spinWheels(model, b.v * dtFrame);
        model.flame.visible = b.boost > 0;
        if (model.flame.visible) for (const fl of model.flame.children) fl.scale.z = 0.7 + Math.random() * 0.6;
      }
      if (a.wasAlive && !b.alive) {
        this.explode(model.root.position.clone(), model.color, model.root.quaternion, a.wreck);
        // The bike and its rider come out of the blast and tumble on down the pipe.
        this.wreckage.throw(race, b, at, a.spare);
      }
      model.root.visible = b.alive;
      a.wasAlive = b.alive;
      this.updateWall(race, b, a, R, at);
    }

    this.powerups.update(race, time, dtFrame);

    this.wreckage.update(race, dtFrame);
    for (const bump of this.wreckage.bumps) this.explode(bump.at, bump.color, quat, 'bump');

    this.updateExplosions(dtFrame);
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
      const fade = Math.pow(Math.max(0, 1 - age / TRAIL.LIFE), 0.6) * (top ? 0.8 : 0.13) * head;
      if (style) { style(styled, base, s, race.t, top); c = styled; }
      colArr[k] = c.r * fade + (top ? 0.25 * fade : 0);
      colArr[k + 1] = c.g * fade + (top ? 0.25 * fade : 0);
      colArr[k + 2] = c.b * fade + (top ? 0.25 * fade : 0);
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
    const st = WRECK_STYLES[look] || WRECK_STYLES.standard;
    const count = st.count;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = [];
    const palette = st.palette ? [color, ...st.palette.map((h) => new THREE.Color(h))] : [color, new THREE.Color('#ffffff'), new THREE.Color('#ff9a2a'), new THREE.Color('#ffe14d')];
    for (let i = 0; i < count; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      const v = new THREE.Vector3().randomDirection().multiplyScalar((4 + Math.random() * 18) * st.speed);
      // Blocks: sparks only fly along a coarse grid of directions, in a few set speeds.
      if (st.blocks) v.set(Math.round(v.x / 7) * 7, Math.round(v.y / 7) * 7, Math.round(v.z / 7) * 7).multiplyScalar(st.blocks);
      vel.push(v);
      const pc = palette[i % palette.length];
      col.set([pc.r, pc.g, pc.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: st.size, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    flash.position.copy(at);
    // A shockwave ring in the bike's color.
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.06, 4, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    ring.position.copy(at);
    ring.quaternion.copy(quat);
    ring.rotateX(Math.PI / 2);
    ring.visible = st.rings > 0;
    this.group.add(pts, flash, ring);
    this.explosions.push({ pts, flash, ring, vel, life: 0, flashSize: st.flash, twin: st.rings > 1 });
    // Shells: smaller bursts go off around the wreck a moment later.
    for (let i = 0; i < (st.shells || 0); i++) {
      const where = at.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(5 + Math.random() * 5));
      const shellColor = new THREE.Color(st.palette[i % st.palette.length]);
      this.pending.push({ at: where, color: shellColor, quat: quat.clone(), wait: 0.25 + i * 0.16 });
    }
  }

  updateExplosions(dt) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if ((p.wait -= dt) > 0) continue;
      this.pending.splice(i, 1);
      this.explode(p.at, p.color, p.quat, 'shell');
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.life += dt;
      const arr = e.pts.geometry.attributes.position.array;
      for (let k = 0; k < e.vel.length; k++) {
        const v = e.vel[k];
        v.multiplyScalar(1 - 1.2 * dt);
        arr[k * 3] += v.x * dt; arr[k * 3 + 1] += v.y * dt; arr[k * 3 + 2] += v.z * dt;
      }
      e.pts.geometry.attributes.position.needsUpdate = true;
      e.pts.material.opacity = Math.max(0, 1 - e.life / 2);
      e.flash.scale.setScalar(1 + e.life * 14 * (e.flashSize || 1));
      e.flash.material.opacity = Math.max(0, 1 - e.life * 4);
      // A twin shockwave: the ring runs out, then a second one follows it.
      e.ring.scale.setScalar(1 + (e.twin ? ((e.life * 1.6) % 0.9) / 1.6 * 44 : e.life * 22));
      e.ring.material.opacity = Math.max(0, 1 - e.life * 1.4);
      if (e.life > 2) {
        this.group.remove(e.pts, e.flash, e.ring);
        e.pts.geometry.dispose();
        this.explosions.splice(i, 1);
      }
    }
  }

  // Where a wrecked bike's pieces are now, for the camera: { pos, s, x }, or null.
  wreckOf(id) {
    return this.wreckage ? this.wreckage.focus(id) : null;
  }

  dispose() {
    if (!this.group) return;
    this.group.traverse((o) => {
      if (!o.isSprite) o.geometry?.dispose();
      for (const m of [].concat(o.material || [])) m.dispose();
    });
    this.scene.remove(this.group);
    this.group = null;
  }
}
