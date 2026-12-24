// A pooled stream of sparks: one set of points, one draw call, however many bikes are
// throwing them. A wall style switches it on by carrying a `sparks` entry (see looks.js).
// The race and the shop turntable both use it. Looks only.
import * as THREE from 'three';
import { FX } from '../config.js';

const core = new THREE.Color(), hot = new THREE.Color(), cool = new THREE.Color(), c = new THREE.Color();

export class Sparks {
  constructor(group, count = FX.SPARKS.POOL) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);   // seconds left
    this.span = new Float32Array(count);   // seconds it was given
    this.up = new Float32Array(count * 3);  // off the deck, where each was thrown
    this.grain = new Float32Array(count);  // how big it is drawn, against the material's size
    this.size = new Float32Array(count);   // how big it started
    this.soft = new Float32Array(count);   // 1 for a round ember, 0 for a hard square chip
    this.phase = new Float32Array(count);  // so no two waver or flicker together
    this.next = 0;
    this.live = 0;
    this.owed = new Map(); // who is throwing -> the fraction of a spark not yet thrown
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('grain', new THREE.BufferAttribute(this.grain, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('soft', new THREE.BufferAttribute(this.soft, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('going', new THREE.BufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.PointsMaterial({
      size: FX.SPARKS.SIZE, vertexColors: true, transparent: true, depthWrite: false,
      // Adds light and leaves the picture's own transparency alone: the turntable is drawn on a
      // see-through canvas, where plain additive blending turns a fading spark into a dark dot.
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute float grain;\nattribute float soft;\nattribute vec3 going;\nvarying float vSoft;\nvarying vec3 vStreak;\n${shader.vertexShader}`
        .replace('#include <logdepthbuf_vertex>', `
  gl_PointSize = max(gl_PointSize * grain, 2.0);
  vSoft = soft;
  // Which way it is flying as seen on screen, and how drawn out that makes it.
  vec4 on = projectionMatrix * modelViewMatrix * vec4(position + going * 0.01, 1.0);
  vec2 way = (on.xy / max(on.w, 0.01) - gl_Position.xy / max(gl_Position.w, 0.01)) * vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.0);
  float far = length(way);
  vStreak = vec3(far > 1e-6 ? way / far : vec2(0.0, 1.0), 1.0 + min(${FX.SPARKS.FIRE.STREAK.toFixed(2)}, length(going) * 0.7));
#include <logdepthbuf_vertex>`);
      // An ember is a short streak along its path, bright in the middle and fading to nothing at its edge.
      shader.fragmentShader = `varying float vSoft;\nvarying vec3 vStreak;\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', `#include <color_fragment>
  vec2 p = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  float away = 2.0 * length(vec2(dot(p, vStreak.xy), (p.x * vStreak.y - p.y * vStreak.x) * vStreak.z));
  diffuseColor.rgb *= mix(1.0, 1.0 - smoothstep(0.2, 1.0, away), vSoft);`);
    };
    this.points = new THREE.Points(geo, material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    group.add(this.points);
  }

  // Throw sparks for `dt` seconds from a bike. `at` is the foot of its wall just behind
  // it, `up` points off the deck and `back` points behind the bike (both unit vectors),
  // and `drift` is how fast the sparks leave backwards: nothing in a race, where the bike
  // rides away from them, and a few meters per second on the turntable, where it stands.
  // Settings with FIRE in them throw round embers; without, hard square chips.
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
      this.up[j] = up.x; this.up[j + 1] = up.y; this.up[j + 2] = up.z;
      const F = k.FIRE;
      this.soft[i] = F ? 1 : 0;
      this.size[i] = this.grain[i] = F ? (F.SIZE[0] + (F.SIZE[1] - F.SIZE[0]) * Math.random() ** 2) / FX.SPARKS.SIZE : 1;
      this.phase[i] = Math.random() * 6.283;
      this.life[i] = this.span[i] = k.LIFE[0] + Math.random() * (k.LIFE[1] - k.LIFE[0]);
    }
    this.owed.set(key, owed);
  }

  // `scale` is how big the scene is against the real thing.
  update(dt, scale = 1, k = FX.SPARKS) {
    const F = k.FIRE;
    core.set(k.CORE); hot.set(k.HOT); cool.set(k.COOL);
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
      if (this.soft[i]) {
        // An ember rides the hot air: up, and pushed this way and that.
        const p = this.phase[i], t = this.span[i] - this.life[i], push = F.SWAY * scale * dt, lift = F.LIFT * scale * dt;
        this.vel[j] += this.up[j] * lift + Math.sin(p + t * 13) * push;
        this.vel[j + 1] += this.up[j + 1] * lift + Math.sin(p * 2 + t * 11) * push;
        this.vel[j + 2] += this.up[j + 2] * lift + Math.sin(p * 3 + t * 15) * push;
        const flick = 1 - F.FLICKER * (0.5 + 0.5 * Math.sin(p * 5 + t * 47) * Math.sin(p + t * 29));
        this.grain[i] = this.size[i] * (1 - 0.6 * age);
        if (age < 0.15) c.copy(core).lerp(hot, age / 0.15);
        else c.copy(hot).lerp(cool, Math.min(1, (age - 0.15) * 1.5));
        c.multiplyScalar(F.GLOW * flick * (1 - age * age));
      } else c.copy(hot).lerp(cool, Math.min(1, age * 1.4)).multiplyScalar(k.GLOW * (1 - age * age));
      this.col[j] = c.r; this.col[j + 1] = c.g; this.col[j + 2] = c.b;
    }
    // Nothing to send to the graphics card once the last spark is out.
    if (!live && !this.live) return;
    this.live = live;
    this.points.visible = live > 0;
    this.points.geometry.attributes.position.needsUpdate = true;
    for (const name of ['color', 'grain', 'soft', 'going']) this.points.geometry.attributes[name].needsUpdate = true;
  }
}
