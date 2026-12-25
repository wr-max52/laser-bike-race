// Smoke, fire, sparks, flying bits and soft flashes: one pool of soft pictures that always
// face the camera, all drawn in one go. Any effect can throw into it:
//
//   const soft = Particles.of(scene);      // the one pool that belongs to this scene
//   const p = soft.take();                 // a blank particle, the same object every time
//   p.x = 1; p.life = 0.5; p.r0 = 2; ...   // fill in what matters (the fields are below)
//   soft.put(p);                           // and it is on its way
//
// A particle is written to the graphics card once, when it is thrown. Where it is, how big
// and what color at any moment is worked out there from the time alone (it flies, slows,
// falls and bounces off the deck), so hundreds of them cost the processor nothing.
//
// The colors are light added to the picture; `solid` is how much of what is behind is hidden.
// So fire (bright, not solid) and smoke (dull, solid) can share the draw. Colors past 1 glow.
import * as THREE from 'three';
import { FX, TRACK } from '../config.js';
import { RIG } from './lighting.js';

// The pictures. Puffs are eaten away as they age (`eat`); shards and cubes are solid shapes.
export const TILE = { PUFF: 0, WISP: 1, GLOW: 2, SHARD: 3, CUBE: 4 };

const FLOATS = 32;       // numbers per particle
const T = 128, COLS = 4, ROWS = 2;

// Smooth random hills that repeat every `n` steps.
function hills(seed, n) {
  let a = seed;
  const v = Float32Array.from({ length: n * n }, () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; });
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y);
    let u = x - i, w = y - j;
    u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w);
    const at = (p, q) => v[(((q % n) + n) % n) * n + (((p % n) + n) % n)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
  };
}
export const cloud = (seed) => {
  const h = [4, 8, 16, 32].map((n, i) => hills(seed + i * 7919, n));
  return (u, v) => h[0](u * 4, v * 4) * 0.5 + h[1](u * 8, v * 8) * 0.27 + h[2](u * 16, v * 16) * 0.15 + h[3](u * 32, v * 32) * 0.08;
};

// Red is how thick the picture is at each spot, green how much light falls there.
let atlas = null;
function pictures() {
  if (atlas) return atlas;
  const W = T * COLS, data = new Uint8Array(W * T * ROWS * 4);
  const clouds = [cloud(11), cloud(5077)];
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const puff = (n, k) => (u, v) => {
    // Round lumps on a round body, lit from above.
    const r = Math.hypot(u, v), lump = n(u * 0.5 + 0.5, v * 0.5 + 0.5), above = n(u * 0.5 + 0.5, v * 0.5 + 0.54);
    const body = clamp((1 - r) * 1.5);
    return [clamp(body * (0.25 + 1.35 * lump * k)) * clamp((1 - r) * 5), clamp(0.5 + v * 0.22 + (lump - above) * 3.4 + (lump - 0.5) * 0.6)];
  };
  const DRAW = [
    puff(clouds[0], 1),
    puff(clouds[1], 0.9),
    (u, v) => { const r = clamp(1 - Math.hypot(u, v)); return [r * r * (0.25 + 0.75 * r), 1]; },
    // A torn piece of panel: five straight cuts, one bright face, one dark.
    (u, v) => {
      let d = 1;
      for (const [a, reach] of [[0.3, 0.52], [1.7, 0.4], [2.75, 0.66], [4.1, 0.36], [5.2, 0.6]]) d = Math.min(d, reach - (u * Math.cos(a) + v * Math.sin(a)));
      return [clamp(d * 26), clamp(u * 0.9 - v * 0.6 > 0.05 ? 0.95 : 0.35) + (d < 0.07 ? 0.25 : 0)];
    },
    // A block of light with rounded corners: brightest round its rim.
    (u, v) => {
      const q = Math.hypot(Math.max(0, Math.abs(u) - 0.56), Math.max(0, Math.abs(v) - 0.56)) - 0.16;
      return [clamp(-q * 24) * clamp(0.34 + Math.exp(-Math.abs(q + 0.07) * 20)), clamp(0.62 + v * 0.3 + u * 0.2)];
    },
  ];
  DRAW.forEach((at, k) => {
    const ox = (k % COLS) * T, oy = Math.floor(k / COLS) * T;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const [d, l] = at(((x + 0.5) / T) * 2 - 1, ((y + 0.5) / T) * 2 - 1);
      data.set([d * 255, clamp(l) * 255, 0, 255], ((oy + y) * W + ox + x) * 4);
    }
  });
  atlas = new THREE.DataTexture(data, W, T * ROWS);
  atlas.magFilter = THREE.LinearFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.needsUpdate = true;
  return atlas;
}

const VERT = `
  attribute vec4 aPos, aVel, aUp, aAcross, aLook, aFrom, aTo, aMove;
  uniform float uNow, uRadius;
  uniform vec3 uRigSky, uRigGround, uRigSunCol;
  varying vec2 vUv;
  varying vec4 vCol;
  varying vec3 vCut;   // eaten this far, how sharp the edge is, how much the picture's shading shows
  #ifdef USE_FOG
    varying float vFogDepth;
  #endif
  void main() {
    float age = uNow - aPos.w, t = age / aVel.w;
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, which is where the dead ones stay
    vUv = vec2(0.0); vCol = vec4(0.0); vCut = vec3(0.0);
    #ifdef USE_FOG
      vFogDepth = 0.0;
    #endif
    if (age < 0.0 || t >= 1.0) return;
    float kind = aLook.w;
    bool cube = kind > 3.5;
    if (cube) age = floor(age * 16.0) / 16.0; // blocks move in jumps

    // Where it is: along the deck it only slows; off the deck it falls, and bounces twice.
    vec3 up = aUp.xyz, vel = aVel.xyz;
    float g = aMove.x, keep = exp(-aMove.y * age), gone = aMove.y > 0.0 ? (1.0 - keep) / aMove.y : age;
    float climb = dot(vel, up), rise, rate;
    vec3 flat_ = (vel - up * climb), move = flat_ * gone;
    if (aUp.w >= 0.0 && g > 0.0) {
      float h = aUp.w, v = climb, left = age;
      for (int i = 0; i < 3; i++) {
        float hit = sqrt(v * v + 2.0 * g * h), when = (v + hit) / g;
        if (left < when) break;
        left -= when; h = 0.0; v = hit * 0.45;
      }
      rise = max(0.0, h + v * left - 0.5 * g * left * left) - aUp.w;
      rate = v - g * left;
      // The deck is a pipe: moving across it is moving round it.
      float x = dot(move, aAcross.xyz), a = clamp(x / uRadius, -1.4, 1.4);
      move += aAcross.xyz * (uRadius * sin(a) - x) + up * uRadius * (1.0 - cos(a));
    } else {
      rise = climb * gone - 0.5 * g * age * age;
      rate = climb * keep - g * age;
    }
    vec3 at = aPos.xyz + move + up * rise, going = flat_ * keep + up * rate;

    float scale = length(modelMatrix[0].xyz);
    float size = mix(aLook.x, aLook.y, 1.0 - (1.0 - t) * (1.0 - t)) * scale;
    vec4 mv = modelViewMatrix * vec4(at, 1.0);
    // Big soft ones melt away as the camera comes up to them: they never fill the view.
    float seen = smoothstep(0.35 * scale, 0.5 * scale + size * (aLook.z > 0.0 ? 2.6 : 5.2), -mv.z);
    if (seen * (1.0 - t * t) < 0.08) return;
    if (kind < 1.5) size *= 0.55 + 0.45 * seen; // and shrink: a puff right at the lens is a lot of dots for a faint haze
    // A puff leaves the rim of its picture empty: don't draw that part.
    vec2 c = position.xy * (kind < 1.5 ? 0.88 : 1.0), spun;
    if (aLook.z > 0.0) {
      // A streak: from where it is back to where it was a moment ago.
      vec4 tail = modelViewMatrix * vec4(at - going * min(aLook.z, age + 0.004), 1.0);
      tail.z = min(tail.z, -0.3);
      vec2 dir = mv.xy / max(0.3, -mv.z) - tail.xy / -tail.z;
      float len = length(dir);
      dir = len > 1e-5 ? dir / len : vec2(0.0, 1.0);
      if (c.y < 0.0) mv = tail;
      mv.xy += (dir * c.y + vec2(dir.y, -dir.x) * c.x) * size;
    } else {
      float a = aAcross.w + aMove.z * age;
      spun = vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a));
      // Bits of metal tumble: they show their edge and then their face.
      if (kind > 2.5 && kind < 3.5) spun *= vec2(1.0, 0.25 + 0.75 * abs(cos(a * 1.7)));
      mv.xy += spun * size;
    }
    gl_Position = projectionMatrix * mv;
    if (aLook.z <= 0.0 && kind < 2.5) {
      // Sorted as if a little nearer than it is, so the deck and walls don't slice through it.
      vec4 nearer = projectionMatrix * vec4(mv.xy, min(mv.z + size * (kind > 1.5 ? 3.0 : 0.85), -0.31), 1.0);
      gl_Position.z = nearer.z / nearer.w * gl_Position.w;
    }
    vUv = (vec2(mod(kind, ${COLS}.0), floor(kind / ${COLS}.0)) + 0.5 + c * 0.49) / vec2(${COLS}.0, ${ROWS}.0);

    vCol = mix(aFrom, aTo, t);
    // What hides the view is a thing, and takes the circuit's light; fire, while it is hot, has its own.
    float heat = smoothstep(0.45, 0.9, max(vCol.r, max(vCol.g, vCol.b)));
    vec3 light = (uRigSky + uRigGround) * 0.55 + uRigSunCol * 0.45;
    vCol.rgb *= mix(vec3(1.0), light, min(1.0, vCol.a * 1.5) * (1.0 - heat));
    float puff = step(kind, 1.5);
    vCol *= seen * (1.0 - t * t) * (cube ? 1.0 : mix(1.0, min(1.0, t * 14.0), puff * step(0.01, aTo.a)));
    vCut = vec3(aMove.w * t, mix(1.0, 1.9, puff), mix(0.0, 1.0, max(puff, step(2.5, kind))));
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
  }`;
const FRAG = `
  uniform sampler2D uAtlas;
  varying vec2 vUv;
  varying vec4 vCol;
  varying vec3 vCut;
  #ifdef USE_FOG
    uniform vec3 fogColor;
    uniform float fogNear, fogFar;
    varying float vFogDepth;
  #endif
  void main() {
    vec2 pic = texture2D(uAtlas, vUv).rg;
    float d = clamp((pic.r - vCut.x) * vCut.y, 0.0, 1.0);
    vec4 c = vCol * d;
    c.rgb *= mix(1.0, 0.45 + 1.1 * pic.g, vCut.z);
    #ifdef USE_FOG
      float far = smoothstep(fogNear, fogFar, vFogDepth);
      c.rgb = c.rgb * (1.0 - far) + fogColor * c.a * far;
    #endif
    gl_FragColor = c;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// How things that give off light and things that hide what is behind them share a draw.
export const GLOW_BLEND = {
  transparent: true, depthWrite: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
};
// Ask for part of a buffer to be sent when it is next drawn. Parts asked for earlier and not
// drawn yet stay asked for (three clears the list once it has sent them); if nothing has been
// drawn for a while the list is swapped for all of it.
export function sendRange(buffer, start, count) {
  if (buffer.updateRanges.length > 40) { buffer.clearUpdateRanges(); start = 0; count = buffer.array.length; }
  buffer.addUpdateRange(start, count);
  buffer.needsUpdate = true;
}
export const fogUniforms = () => ({ fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } });

const quad = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
const pools = new WeakMap();
// The share of the smoke and fireballs that is drawn (QUALITY.STEPS): they cover the most of
// the screen, in the most layers. Sparks and flying bits are never thinned.
let smoke = 1, owed = 0;
export const setSmoke = (share) => { smoke = share; };
const col = new THREE.Color();

export class Particles {
  // The pool that belongs to a scene (or any other parent), made the first time it is asked for.
  static of(parent) {
    let p = pools.get(parent);
    if (!p) pools.set(parent, (p = new Particles(parent)));
    return p;
  }

  constructor(parent, count = FX.SOFT.POOL) {
    this.count = count;
    this.now = 0;
    this.until = 0;          // when the last one alive goes out
    this.next = 0;
    this.from = Infinity;    // the run of particles not sent to the graphics card yet
    this.to = 0;
    this.used = 0;           // no particle past this one has ever been thrown
    this.data = new Float32Array(count * FLOATS);
    for (let i = 0; i < count; i++) this.data[i * FLOATS + 3] = -1e6;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS).setUsage(THREE.DynamicDrawUsage);
    ['aPos', 'aVel', 'aUp', 'aAcross', 'aLook', 'aFrom', 'aTo', 'aMove'].forEach((name, i) => geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: {
        ...fogUniforms(), uAtlas: { value: pictures() }, uNow: { value: 0 }, uRadius: { value: TRACK.RADIUS },
        uRigSky: RIG.uRigSky, uRigGround: RIG.uRigGround, uRigSunCol: RIG.uRigSunCol,
      },
      vertexShader: VERT, fragmentShader: FRAG, fog: true, side: THREE.DoubleSide, ...GLOW_BLEND,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3; // smoke hangs in front of what glows behind it
    this.mesh.userData.keep = true;
    parent.add(this.mesh);
    // The blank handed out by take().
    this.blank = {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      up: null, across: null,   // the deck's directions where it was thrown (vectors), for falling and bouncing
      height: -1,               // meters off the deck at the start; below zero and it never meets the deck
      life: 1,                  // seconds
      wait: 0,                  // seconds before it shows
      r0: 1, r1: 1,             // half its size at the start and the end, meters
      tail: 0,                  // drawn as a streak covering the last this many seconds of its flight
      tile: TILE.GLOW,
      red: 1, green: 1, blue: 1, solid: 0,       // its color at the start
      red1: 0, green1: 0, blue1: 0, solid1: 0,   // and at the end
      fall: 0,                  // meters per second squared toward the deck; below zero it rises
      drag: 0, spin: 0, turn: 0, eat: 0,
    };
    this.fresh = { ...this.blank };
  }

  take() { return Object.assign(this.blank, this.fresh); }

  put(p) {
    if (smoke < 1 && p.solid > 0 && (p.tile === TILE.PUFF || p.tile === TILE.WISP)) {
      if ((owed += smoke) < 1) return;
      owed -= 1;
    }
    const i = this.next, o = i * FLOATS, d = this.data, up = p.up || UP, ac = p.across || RIGHT;
    this.next = (i + 1) % this.count;
    d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = this.now + p.wait;
    d[o + 4] = p.vx; d[o + 5] = p.vy; d[o + 6] = p.vz; d[o + 7] = p.life;
    d[o + 8] = up.x; d[o + 9] = up.y; d[o + 10] = up.z; d[o + 11] = p.height;
    d[o + 12] = ac.x; d[o + 13] = ac.y; d[o + 14] = ac.z; d[o + 15] = p.turn;
    d[o + 16] = p.r0; d[o + 17] = p.r1; d[o + 18] = p.tail; d[o + 19] = p.tile;
    d[o + 20] = p.red; d[o + 21] = p.green; d[o + 22] = p.blue; d[o + 23] = p.solid;
    d[o + 24] = p.red1; d[o + 25] = p.green1; d[o + 26] = p.blue1; d[o + 27] = p.solid1;
    d[o + 28] = p.fall; d[o + 29] = p.drag; d[o + 30] = p.spin; d[o + 31] = p.eat;
    // The pool goes round: past its end the run to send is simply all of it.
    if (i < this.from && this.to) { this.from = 0; this.to = this.count; } else { this.from = Math.min(this.from, i); this.to = Math.max(this.to, i + 1); }
    this.used = Math.max(this.used, i + 1);
    this.until = Math.max(this.until, this.now + p.wait + p.life);
  }

  // Color a blank: from `a` times `gain` to `b` times `gain1` (THREE.Color).
  static paint(p, a, gain, b = a, gain1 = 0) {
    p.red = a.r * gain; p.green = a.g * gain; p.blue = a.b * gain;
    p.red1 = b.r * gain1; p.green1 = b.g * gain1; p.blue1 = b.b * gain1;
    return p;
  }

  // Make a blank a puff of smoke of this shade that hides `solid` of the view to begin with.
  static smoke(p, shade, solid, end = 0) {
    col.set(shade);
    p.tile = Math.random() < 0.5 ? TILE.PUFF : TILE.WISP;
    p.solid = solid; p.solid1 = end;
    return Particles.paint(p, col, solid, col, end);
  }

  // Once a frame, by whoever owns the pool.
  update(dt) {
    this.now += dt;
    const live = this.now < this.until;
    // Nothing in the air: start the clock again, so it never grows too big to be exact.
    if (!live && this.now > 60) this.clear();
    const geo = this.mesh.geometry;
    geo.instanceCount = live ? this.used : 0;
    // The first frame draws nothing but gets the shader ready, so the first blast doesn't stutter.
    this.mesh.visible = live || !this.warm;
    this.warm = true;
    this.mesh.material.uniforms.uNow.value = this.now;
    if (this.to) {
      sendRange(this.buffer, this.from * FLOATS, (this.to - this.from) * FLOATS);
      this.from = Infinity; this.to = 0;
    }
  }

  clear() {
    for (let i = 0; i < this.used; i++) this.data[i * FLOATS + 3] = -1e6;
    this.from = 0; this.to = Math.max(this.to, this.used); // and whatever was still waiting to be sent
    this.now = this.until = this.next = this.used = 0;
  }
}
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);
