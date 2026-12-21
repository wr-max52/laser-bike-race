// A pooled stream of sparks: one set of points, one draw call, however many bikes are
// throwing them. A wall style switches it on by carrying a `sparks` entry (see looks.js).
// The race and the shop turntable both use it. Looks only.
import * as THREE from 'three';
import { FX } from '../config.js';

const hot = new THREE.Color(), cool = new THREE.Color(), c = new THREE.Color();

export class Sparks {
  constructor(group, count = FX.SPARKS.POOL) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);   // seconds left
    this.span = new Float32Array(count);   // seconds it was given
    this.next = 0;
    this.live = 0;
    this.owed = new Map(); // who is throwing -> the fraction of a spark not yet thrown
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: FX.SPARKS.SIZE, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    group.add(this.points);
  }

  // Throw sparks for `dt` seconds from a bike. `at` is the foot of its wall just behind
  // it, `up` points off the deck and `back` points behind the bike (both unit vectors),
  // and `drift` is how fast the sparks leave backwards: nothing in a race, where the bike
  // rides away from them, and a few meters per second on the turntable, where it stands.
  // A style with TIGHT set keeps its sparks close to that speed, for a burst that travels with a bike.
  emit(key, dt, at, up, back, drift = 0, scale = 1, k = FX.SPARKS) {
    let owed = (this.owed.get(key) || 0) + k.RATE * dt;
    for (; owed >= 1; owed--) {
      const i = this.next, j = i * 3;
      this.next = (i + 1) % this.count;
      const h = Math.random() * k.HEIGHT * scale, b = Math.random() * k.SPREAD * scale;
      const rise = (k.RISE[0] + Math.random() * (k.RISE[1] - k.RISE[0])) * scale;
      const out = (Math.random() - 0.5) * k.SIDE * scale, away = drift * (k.TIGHT ? 0.9 + Math.random() * 0.15 : 0.6 + Math.random() * 0.8);
      // Sideways is across both of the directions given.
      const sx = up.y * back.z - up.z * back.y, sy = up.z * back.x - up.x * back.z, sz = up.x * back.y - up.y * back.x;
      this.pos[j] = at.x + up.x * h + back.x * b;
      this.pos[j + 1] = at.y + up.y * h + back.y * b;
      this.pos[j + 2] = at.z + up.z * h + back.z * b;
      this.vel[j] = up.x * rise + back.x * away + sx * out;
      this.vel[j + 1] = up.y * rise + back.y * away + sy * out;
      this.vel[j + 2] = up.z * rise + back.z * away + sz * out;
      this.life[i] = this.span[i] = k.LIFE[0] + Math.random() * (k.LIFE[1] - k.LIFE[0]);
    }
    this.owed.set(key, owed);
  }

  update(dt, k = FX.SPARKS) {
    hot.set(k.HOT); cool.set(k.COOL);
    let live = 0;
    const drag = Math.exp(-dt * k.DRAG);
    for (let i = 0; i < this.count; i++) {
      const j = i * 3;
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.col[j] = this.col[j + 1] = this.col[j + 2] = 0; continue; }
      live++;
      for (let a = 0; a < 3; a++) { this.vel[j + a] *= drag; this.pos[j + a] += this.vel[j + a] * dt; }
      // A spark starts yellow-hot, cools to red and fades.
      const age = 1 - this.life[i] / this.span[i];
      c.copy(hot).lerp(cool, Math.min(1, age * 1.4)).multiplyScalar(k.GLOW * (1 - age * age));
      this.col[j] = c.r; this.col[j + 1] = c.g; this.col[j + 2] = c.b;
    }
    // Nothing to send to the graphics card once the last spark is out.
    if (!live && !this.live) return;
    this.live = live;
    this.points.visible = live > 0;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
