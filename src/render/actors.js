// Things that move: bikes with cyborg riders, laser walls, pickups and explosions.
import * as THREE from 'three';
import { TRAIL } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';
import { basisAt } from './world.js';

import { makeBike, spinWheels } from './bike.js';
import { glowTexture } from './textures.js';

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

export class Actors {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
  }

  build(race) {
    this.dispose();
    this.group = new THREE.Group();
    this.bikes = new Map();
    for (const b of race.bikes) {
      const model = makeBike(b.color);
      this.group.add(model.root);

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
      this.bikes.set(b.id, { model, wall, cap, wasAlive: true, lean: null, pitch: 0 });
    }
    this.pickups = new Map();
    this.pickupGeo = new THREE.OctahedronGeometry(0.9, 0);
    this.haloGeo = new THREE.TorusGeometry(1.25, 0.07, 4, 20);
    this.solidMats = {
      boost: new THREE.MeshBasicMaterial({ color: '#00ffa8' }),
      shield: new THREE.MeshBasicMaterial({ color: '#ffd400' }),
    };
    this.pickupMats = {
      boost: new THREE.MeshBasicMaterial({ color: '#00ffa8', wireframe: true }),
      shield: new THREE.MeshBasicMaterial({ color: '#ffd400', wireframe: true }),
    };
    this.innerMats = {
      boost: new THREE.MeshBasicMaterial({ color: '#00a870' }),
      shield: new THREE.MeshBasicMaterial({ color: '#a88a00' }),
    };
    this.explosions = [];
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
        model.shield.visible = b.shield || b.invuln > 0;
        model.shield.rotation.y = time * 2;
        model.shield.material.opacity = b.invuln > 0 ? 0.2 + 0.3 * Math.abs(Math.sin(time * 30)) : 0.4;
      }
      if (a.wasAlive && !b.alive) this.explode(model.root.position.clone(), model.color, model.root.quaternion);
      model.root.visible = b.alive;
      a.wasAlive = b.alive;
      this.updateWall(race, b, a, R, at);
    }

    // Pickups: add new, drop collected, spin all.
    const seen = new Set();
    for (const p of race.pickups) {
      seen.add(p.id);
      let m = this.pickups.get(p.id);
      if (!m) {
        m = new THREE.Mesh(this.pickupGeo, this.pickupMats[p.type]);
        m.add(new THREE.Mesh(this.pickupGeo, this.innerMats[p.type]));
        m.children[0].scale.setScalar(0.55);
        // A gyro ring and a soft glow so pickups read from far down the track.
        m.add(new THREE.Mesh(this.haloGeo, this.solidMats[p.type]));
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTexture(), color: this.solidMats[p.type].color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        glow.scale.set(5, 5, 1);
        m.add(glow);
        const nn = basisAt(race.track, p.s, p.th, p.h || 0, pos, null);
        m.position.copy(pos).addScaledVector(new THREE.Vector3(nn[0], nn[1], nn[2]), 1.3);
        this.group.add(m);
        this.pickups.set(p.id, m);
      }
      m.rotation.y = time * 3;
      m.rotation.x = time * 1.3;
      m.children[1].rotation.x = time * 4;
    }
    for (const [id, m] of this.pickups) {
      if (!seen.has(id)) { this.group.remove(m); this.pickups.delete(id); }
    }

    this.updateExplosions(dtFrame);
  }

  updateWall(race, b, a, R, at = b) {
    const posArr = a.wall.geometry.attributes.position.array;
    const colArr = a.wall.geometry.attributes.color.array;
    const c = a.model.color;
    let v = 0;
    const pts = b.trail;
    const put = (e, s, age, top) => {
      const k = v * 3, j = top ? 3 : 0;
      posArr[k] = e[j]; posArr[k + 1] = e[j + 1]; posArr[k + 2] = e[j + 2];
      // Walls fade in over the first ~10 m behind the bike, so the one right in front
      // of the chase camera doesn't fill the screen.
      const head = b.alive ? Math.min(1, Math.max(0, (at.s - s - 1.5) / 10)) : 1;
      const fade = Math.pow(Math.max(0, 1 - age / TRAIL.LIFE), 0.6) * (top ? 0.8 : 0.13) * head;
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

  explode(at, color, quat) {
    const count = 160;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = [];
    const palette = [color, new THREE.Color('#ffffff'), new THREE.Color('#ff9a2a'), new THREE.Color('#ffe14d')];
    for (let i = 0; i < count; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      vel.push(new THREE.Vector3().randomDirection().multiplyScalar(4 + Math.random() * 18));
      const pc = palette[i % palette.length];
      col.set([pc.r, pc.g, pc.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 0.7, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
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
    this.group.add(pts, flash, ring);
    this.explosions.push({ pts, flash, ring, vel, life: 0 });
  }

  updateExplosions(dt) {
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
      e.flash.scale.setScalar(1 + e.life * 14);
      e.flash.material.opacity = Math.max(0, 1 - e.life * 4);
      e.ring.scale.setScalar(1 + e.life * 22);
      e.ring.material.opacity = Math.max(0, 1 - e.life * 1.4);
      if (e.life > 2) {
        this.group.remove(e.pts, e.flash, e.ring);
        e.pts.geometry.dispose();
        this.explosions.splice(i, 1);
      }
    }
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
