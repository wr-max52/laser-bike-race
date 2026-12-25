// A wreck's blast: a flash, a fireball, smoke that lingers and drifts, sparks and torn metal
// that arc down and bounce, and a shock wave over the deck, in the style of the wreck effect
// the rider wears (WRECK_STYLES in looks.js). It plays in whatever group it is given, so the
// race and the shop's turntable use the very same one. Everything comes out of the shared
// pools (particles.js, rings.js): a blast adds at most two draws, however many are going off.
import * as THREE from 'three';
import { FX } from '../config.js';
import { WRECK_STYLES } from './looks.js';
import { Particles, TILE } from './particles.js';
import { Rings } from './rings.js';

const B = FX.BLAST;
const up = new THREE.Vector3(), across = new THREE.Vector3(), along = new THREE.Vector3(), v = new THREE.Vector3(), base = new THREE.Vector3();
const c = new THREE.Color(), d = new THREE.Color(), WHITE = new THREE.Color('#ffffff'), WARM = [new THREE.Color('#ffd27a'), new THREE.Color('#ff9a2a'), new THREE.Color('#ffb84d')];
const between = ([a, b]) => a + Math.random() * (b - a);
// The palettes as colors, made once each.
const colors = new Map();
const paletteOf = (list) => { let p = colors.get(list); if (!p) colors.set(list, (p = list.map((h) => new THREE.Color(h)))); return p; };
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export class Blasts {
  // `soft` and `rings` are the pools to use. Without them it makes its own and runs them.
  constructor(group, soft = null, rings = null) {
    this.own = !soft;
    this.soft = soft || new Particles(group, 700);
    this.rings = rings || new Rings(group, 1e4); // on its own it stands on something flat
    this.drop = this.own ? group.position.y / group.scale.y : 0; // how far under the middle of the group the ground is
    this.pending = [];
  }

  // A particle `r` meters or less from the middle, flying off at `speed` or less. `flat`
  // squashes it toward the deck's plane, `lift` sends it up.
  piece(r, speed, flat = 1, lift = 0) {
    const p = this.soft.take();
    v.randomDirection();
    const u = v.dot(up);
    v.addScaledVector(up, (Math.abs(u) * flat - u)); // never down into the deck
    p.x = base.x + v.x * r; p.y = base.y + v.y * r; p.z = base.z + v.z * r;
    p.vx = v.x * speed + up.x * lift; p.vy = v.y * speed + up.y * lift; p.vz = v.z * speed + up.z * lift;
    p.up = up; p.across = across;
    p.height = B.LIFT * this.lift + Math.abs(u) * flat * r;
    p.turn = Math.random() * 6.28;
    return p;
  }

  explode(at, color, quat, look, th = 0) {
    const st = WRECK_STYLES[look] || WRECK_STYLES.standard, { soft } = this, S = st.size;
    up.set(0, 1, 0).applyQuaternion(quat); across.set(1, 0, 0).applyQuaternion(quat); along.set(0, 0, 1).applyQuaternion(quat);
    // A shell goes off up in the air, a scrape right on the deck.
    this.lift = look === 'shell' ? 4 : st.scrape ? 0.15 : 1;
    base.copy(at).addScaledVector(up, look === 'shell' ? 0 : B.LIFT * this.lift);
    const heat = st.heat ? paletteOf(st.heat) : null, palette = st.palette ? paletteOf(st.palette) : null;

    // The flash: a hard white heart in a wide soft bloom, gone in a blink.
    let p = this.piece(0, 0);
    p.r0 = 3 + 1.3 * st.flash; p.r1 = 4 + 2.4 * st.flash; p.life = 0.14 + 0.07 * st.flash;
    if (st.scrape) { p.r0 = 0.5; p.r1 = 0.9; }
    soft.put(Particles.paint(p, c.copy(heat ? heat[0] : color).lerp(WHITE, 0.35), 1.5, color, 0.4));
    p = this.piece(0, 0);
    p.r0 = 1.5 * S * Math.min(1.2, st.flash); p.r1 = p.r0 * 1.6; p.life = 0.12 + 0.05 * st.flash;
    soft.put(Particles.paint(p, WHITE, 3, WHITE, 1));

    // The fireball: lumps of fire that swell, darken and are eaten away from inside.
    for (let i = 0; i < st.fire; i++) {
      p = this.piece(0.7 * S * Math.random(), (2 + 8 * Math.random()) * S, 0.9, 2);
      p.tile = i % 2 ? TILE.PUFF : TILE.WISP;
      p.life = between(B.FIRE_LIFE) * (0.8 + 0.3 * S);
      if (st.rays) p.life *= 0.7;
      p.r0 = 0.7 * S; p.r1 = (2 + Math.random() * 1.4) * S;
      p.drag = 3.2; p.fall = -3; p.height = -1;
      p.spin = (Math.random() - 0.5) * 2.4; p.eat = 0.62;
      p.solid = st.rays ? 0.55 : 0.92; p.solid1 = st.rays ? 0.35 : 0.85;
      if (st.rays) p.eat = 0.85; // thick enough to stand out against a bright sky
      soft.put(Particles.paint(p, c.copy(heat[0]).lerp(heat[1], i % 3 ? 0.25 + Math.random() * 0.4 : 0), i % 3 ? 1.25 : 2, d.copy(heat[2]).lerp(color, 0.05), 1));
    }
    // Smoke comes up out of the fire, hangs there and drifts off.
    for (let i = 0; i < st.smoke; i++) {
      p = this.piece(1.1 * S * Math.random(), (1 + 3.5 * Math.random()) * S, 0.8, st.scrape ? 0.5 : 1.8);
      p.life = between(B.SMOKE_LIFE) * (st.scrape ? 0.45 : 1); p.wait = st.scrape ? 0 : 0.07 + Math.random() * 0.2;
      p.r0 = 0.6 * S; p.r1 = (1.9 + Math.random() * 0.9) * S;
      p.drag = 1.5; p.fall = -0.7; p.height = -1;
      p.spin = (Math.random() - 0.5) * 0.9; p.eat = 0.42;
      soft.put(Particles.smoke(p, i % 3 ? '#45424c' : '#6d6a78', B.SMOKE_SOLID * (st.scrape ? 0.6 : 1), B.SMOKE_SOLID * 0.5));
    }
    // Sparks: streaks that arc out, fall and bounce on the deck.
    for (let i = 0; i < st.sparks; i++) {
      const far = Math.random();
      p = this.piece(0.4 * S, (5 + 19 * far * (st.rays ? 0.6 + far : 1)) * st.speed, st.glitter ? 1 : 0.75, st.glitter ? 0 : 3 * st.speed);
      if (st.glitter) { const w = 11 + 6 * Math.random(), l = Math.hypot(p.vx, p.vy, p.vz) || 1; p.vx *= w / l; p.vy *= w / l; p.vz *= w / l; p.height = -1; }
      p.life = between(B.SPARK_LIFE) * (st.glitter ? 1.2 : 1);
      p.fall = st.glitter ? 5 : st.rays ? 4 : B.FALL; p.drag = st.glitter ? 2.2 : st.rays ? 2.4 : 0.9;
      p.tail = B.SPARK_TAIL * (st.rays ? 3 : st.glitter ? 2.4 : 1);
      p.r0 = (0.045 + 0.05 * Math.random()) * (0.5 + 0.5 * S) * (st.rays ? 1.3 : st.glitter ? 1.8 : 1); p.r1 = p.r0 * 0.5;
      const own = look === 'shell' ? color : palette ? pick(palette) : i % 5 === 0 ? color : pick(WARM);
      soft.put(Particles.paint(p, c.copy(own).lerp(WHITE, 0.25), st.glitter ? 3.4 : 2.6, own, 1.1));
    }
    // Torn pieces of the bike, tumbling: dark metal, some with the bike's paint on.
    for (let i = 0; i < st.debris; i++) {
      p = this.piece(0.5 * S, (4 + 11 * Math.random()) * st.speed, 0.8, 5 * st.speed);
      p.tile = TILE.SHARD;
      p.life = between(B.DEBRIS_LIFE) * (st.scrape ? 0.5 : 1);
      p.r0 = p.r1 = (0.14 + 0.24 * Math.random()) * (0.6 + 0.4 * S);
      p.fall = B.FALL; p.drag = 0.5; p.spin = (Math.random() < 0.5 ? -1 : 1) * (5 + 9 * Math.random());
      p.solid = 1; p.solid1 = 0.9;
      c.set('#4a4c5c'); if (i % 3 === 0) c.lerp(color, 0.65);
      soft.put(Particles.paint(p, c, 1, c, 0.7));
    }
    // Blocks of light, flying off along a coarse grid in a few set speeds.
    for (let i = 0; i < (st.cubes || 0); i++) {
      const g = st.blocks, tile = 0.55;
      p = this.piece(0, 1);
      const a = Math.round(v.dot(across) * 2.4) * g, h = Math.round(Math.abs(v.dot(up)) * 2.2) * g * 0.7, l = Math.round(v.dot(along) * 2.4) * g, slow = 0.5 + 0.5 * Math.floor(Math.random() * 3);
      p.vx = (across.x * a + up.x * h + along.x * l) * slow; p.vy = (across.y * a + up.y * h + along.y * l) * slow; p.vz = (across.z * a + up.z * h + along.z * l) * slow;
      for (const [dir, n] of [[across, 3], [up, 3], [along, 5]]) { const k = (Math.floor(Math.random() * n) - (n - 1) / 2) * tile; p.x += dir.x * k; p.y += dir.y * k; p.z += dir.z * k; }
      p.tile = TILE.CUBE; p.turn = 0; p.height = -1;
      p.life = 0.5 + Math.random() * 0.9; p.drag = 1.5;
      p.r0 = pick([0.16, 0.24, 0.24, 0.4]); p.r1 = p.r0;
      const own = i % 4 === 0 ? color : pick(palette);
      p.solid = 0.4; p.solid1 = 0.3;
      soft.put(Particles.paint(p, own, 1.7, own, 1.1));
    }
    if (st.rings) {
      if (this.drop) at = at.clone().addScaledVector(up, -this.drop);
      this.rings.add(at, quat, st.rays ? heat[0] : color, { r0: 0.8, r1: 9.5 * S * (0.6 + 0.4 * st.speed), life: 0.62, gain: 1.15, white: 0.6, th });
      if (st.rings > 1) this.rings.add(at, quat, heat[1], { r0: 0.8, r1: 12 * S, life: 0.75, gain: 1.25, white: 0.6, wait: 0.2, th });
    }
    // Shells: smaller bursts go off around the wreck a moment later.
    for (let i = 0; i < (st.shells || 0); i++) {
      v.randomDirection().multiplyScalar(4 + Math.random() * 3);
      const h = v.dot(up);
      const where = at.clone().add(v).addScaledVector(up, Math.abs(h) - h + 4.5);
      // In a race you are on it in half a second, so they go off one after another up the road.
      if (!this.own) where.addScaledVector(along, -(8 + i * 9));
      this.pending.push({ at: where, color: palette[i % palette.length], quat: quat.clone(), wait: 0.06 + i * 0.13 });
    }
  }

  update(dt) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if ((p.wait -= dt) > 0) continue;
      this.pending.splice(i, 1);
      this.explode(p.at, p.color, p.quat, 'shell');
    }
    if (!this.own) return;
    this.soft.update(dt);
    this.rings.update(dt);
  }

  clear() {
    this.pending.length = 0;
    this.soft.clear();
    this.rings.clear();
  }
}
