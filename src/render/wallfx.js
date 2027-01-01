// The laser walls: sheets of energy. Each has a white-hot top edge, a see-through body with
// currents running through it, a bright line where it meets the deck and light spilling onto
// the deck on both sides. All the bikes' walls are one draw.
//
// A wall is a row of short stretches, one between each pair of trail points. Trail points
// never move, so a stretch is sent to the graphics card once, when it is laid; fading with
// age and fading in behind the bike are worked out there from the race clock. Only the last
// stretch, up to the bike itself, is sent every frame.
import * as THREE from 'three';
import { TRAIL, FX, LOOK, TRACK } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';
import { GLOW_BLEND, fogUniforms, cloud, sendRange } from './particles.js';

const W = FX.WALL, STYLES = W.STYLES, TV = FX.STATIC, num = (x) => x.toFixed(4), MAX = 8;       // most bikes in a race
const SLOTS = 176;                // stretches kept per bike: the longest wall life, 20 points a second, and some over
const POINT = 12, FLOATS = POINT * 2;
export const STYLE_NUMBER = { standard: 0, pulse: 1, ember: 2, prism: 3 };

// Currents (red) and tongues of flame (green), smooth and repeating both ways.
let flow = null;
function flowTexture() {
  if (flow) return flow;
  const w = 128, h = 128, data = new Uint8Array(w * h * 4), a = cloud(31), b = cloud(907);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h, n = a(u, v), m = b(u, v);
    const thread = 1 - Math.min(1, Math.abs(n - 0.5) * 9);     // thin bright threads where the hills cross the middle
    const c = Math.min(1, Math.max(0, (m - 0.25) * 1.9));
    data.set([Math.min(255, (0.25 + (n - 0.3) * 0.9 + thread * thread * 0.6) * 255), c * 255, 0, 255], (y * w + x) * 4);
  }
  flow = new THREE.DataTexture(data, w, h);
  flow.wrapS = flow.wrapT = THREE.RepeatWrapping;
  flow.magFilter = THREE.LinearFilter;
  flow.minFilter = THREE.LinearMipmapLinearFilter;
  flow.generateMipmaps = true;
  flow.needsUpdate = true;
  return flow;
}

const VERT = `
  // Each end of the stretch: its foot and distance along the track, the way off the deck and
  // when it was laid, the way across the deck and whose it is.
  attribute vec4 aFootA, aUpA, aSideA, aFootB, aUpB, aSideB;
  attribute float aPart;        // 0 the sheet, 1 the light on the deck, 2 the top edge seen from above
  uniform float uClock, uLife, uHeight, uSpill, uRadius;
  uniform vec4 uBike[${MAX}];   // where the bike is along the track, is it alive, its wall's style
  uniform vec3 uColor[${MAX}];
  // "centroid": running away from the camera, a wall's top edge is a sliver thinner than a
  // pixel. Smoothing the picture then asks for these at a point off the sliver, where they can
  // come out thousands of times too big or below nothing, and the glow spreads that one pixel
  // over the whole screen. This keeps them on it.
  centroid varying vec4 vAt;    // across, up, meters along, part
  centroid varying vec4 vCol;   // color, and how much is left of it
  centroid varying float vStyle, vThin, vDie;
  #ifdef USE_FOG
    centroid varying float vFogDepth;
  #endif
  void main() {
    vec4 foot = position.x < 0.5 ? aFootA : aFootB, up = position.x < 0.5 ? aUpA : aUpB;
    vec3 side = position.x < 0.5 ? aSideA.xyz : aSideB.xyz;
    int who = int(aSideA.w + 0.5);
    vec4 bike = uBike[who];
    float s = foot.w, age = max(0.0, uClock - up.w);
    // A wall fades in over the first few meters behind its bike, so the one right in front
    // of the chase camera doesn't fill the view, and out as it gets old.
    // A wrecked bike's ends softly too.
    float head = bike.y > 0.5 ? clamp((bike.x - s - 1.5) / 10.0, 0.0, 1.0) : clamp((bike.x - s) / 5.0, 0.0, 1.0);
    float left = pow(max(0.0, 1.0 - age / uLife), 0.6) * head;
    // Open Street: a wrecked rider's wall glitches out. bike.w is how long ago the wreck
    // was, as a share of the time that takes; past 1 there is no wall.
    vDie = min(1.0, bike.w);
    if (bike.w >= 1.0) left = 0.0;
    if (aPart > 1.5) left *= head * head; // seen from above, the edge starts behind the rider's back, not on it
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vAt = vec4(0.0); vCol = vec4(0.0); vStyle = bike.z; vThin = 0.0;
    #ifdef USE_FOG
      vFogDepth = 0.0;
    #endif
    if (uClock - max(aUpA.w, aUpB.w) >= uLife) return;

    vec3 at = foot.xyz + up.xyz * (0.02 + position.z * uHeight * (1.0 - 0.5 * vDie * vDie));
    if (vDie > 0.0) {
      // Whole lengths of it jump sideways and up, a different way many times a second.
      vec2 cell = vec2(floor(s / 5.0), floor(uClock * 22.0));
      float j1 = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453), j2 = fract(sin(dot(cell, vec2(39.346, 11.135))) * 24634.6345);
      at += (side * (j1 - 0.5) * 2.2 + up.xyz * (j2 - 0.5) * 0.9) * step(0.45, j2) * vDie;
    }
    float depth = -(modelViewMatrix * vec4(at, 1.0)).z;
    vThin = 0.0013 * max(depth, 0.0);   // about a pixel, as a share of the wall's height
    // Seen edge on right in front of the camera it is only a line drawn over your own bike.
    vec3 gaze = cameraPosition - at;
    float close = length(gaze), across = abs(dot(gaze, side)) / close;
    if (aPart < 0.5 || aPart > 1.5) left *= mix(smoothstep(0.06, 0.4, across), 1.0, smoothstep(${W.EDGE_ON[0].toFixed(1)}, ${W.EDGE_ON[1].toFixed(1)}, close));
    if (aPart > 1.5) at += side * position.y * max(${W.EDGE.toFixed(3)}, depth * 0.0011);
    else if (aPart > 0.5) {
      float x = position.y * uSpill;
      at += side * x + up.xyz * (x * x / (2.0 * uRadius) + 0.035);
    }
    vec4 mv = modelViewMatrix * vec4(at, 1.0);
    gl_Position = projectionMatrix * mv;
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
    vAt = vec4(position.y, position.z, s, aPart);
    vec3 c = uColor[who];
    if (bike.z > 2.5) {
      vec3 h = abs(fract(s * ${num(STYLES.PRISM.WAVE)} + uClock * ${num(STYLES.PRISM.RATE)} + position.z * 0.10 + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0;
      c = clamp(h, 0.0, 1.0);
      c = c * c * 0.92 + 0.08;
    }
    vCol = vec4(c, left);
  }`;
const FRAG = `
  uniform sampler2D uFlow;
  uniform float uClock, uGain, uSolid, uGrain;
  centroid varying vec4 vAt, vCol;
  centroid varying float vStyle, vThin, vDie;
  #ifdef USE_FOG
    uniform float fogNear, fogFar;
    centroid varying float vFogDepth;
  #endif
  float snow(vec3 p) { // a random number from 0 to 1 for each whole-number spot
    p = fract(mod(p, 1024.0) * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  // Old TV static over a wall's own light: grains of snow, scan lines, rows torn sideways and
  // a rolling bar. It comes in waves that run back down the wall, with a cleaner picture
  // between them. Only the light changes: the wall is where it always was.
  vec3 tv(vec3 own, float s, float h, float near) {
    float tick = floor(uClock * ${num(TV.RATE)}), slow = floor(uClock * ${num(TV.TEAR_RATE)});
    float wave = 0.5 + 0.5 * sin(s * ${num(6.2832 / TV.WAVE)} + uClock * ${num((TV.WAVE_SPEED * 6.2832) / TV.WAVE)} + 1.3 * sin(s * 0.11 - uClock * 1.7));
    float bad = mix(${num(TV.CALM)}, 1.0, smoothstep(0.35, 0.9, wave)) * near;
    // Some rows of the picture slip sideways.
    float row = floor(h * ${num(TV.ROWS)});
    float torn = step(1.0 - ${num(TV.TEAR)} * bad, snow(vec3(floor(row / 3.0), slow, floor(s / 7.0))));
    float along = s + torn * (snow(vec3(row, slow, 5.0)) - 0.5) * 4.0;
    // Snow: short dashes, reshuffled many times a second.
    float grain = snow(vec3(floor(along * uGrain), row, tick));
    float speck = step(1.0 - ${num(TV.SNOW)} * bad, grain), dark = step(grain, ${num(TV.HOLES)} * bad);
    // The bar that rolls up a set that has lost its hold.
    float bar = smoothstep(0.16, 0.0, abs(fract(h * 0.8 - uClock * ${num(TV.ROLL)}) - 0.5)) * bad;
    float line = 0.5 + 0.5 * cos(h * ${num(TV.ROWS * 3.1416)});
    // The wall is far fainter at its foot than along its top edge, so snow there is lifted more.
    float lift = mix(${num(TV.LIFT[0])}, ${num(TV.LIFT[1])}, h), grey = max(own.r, max(own.g, own.b));
    // Torn rows lose their color lock: red one side, blue the other.
    vec3 split = snow(vec3(row, slow, 9.0)) < 0.5 ? vec3(1.0, 0.25, 0.65) : vec3(0.25, 0.75, 1.0);
    own = mix(own, grey * split, torn * 0.65);
    own *= (1.0 - 0.35 * bad * line) * (1.0 - 0.55 * dark) * (1.0 + bar);
    return own + mix(own, vec3(grey), 0.75) * speck * lift * (0.5 + 0.5 * snow(vec3(row, tick, floor(along * uGrain))));
  }
  void main() {
    // Held to what they can be on a wall, whatever the graphics card makes of a sliver.
    float across = clamp(vAt.x, -1.0, 1.0), h = clamp(vAt.y, 0.0, 1.0), s = vAt.z, left = clamp(vCol.a, 0.0, 1.0), thin = max(vThin, 0.0);
    vec3 c = clamp(vCol.rgb, 0.0, 1.0), hot = mix(c, vec3(1.0), 0.72), sum;
    float solid = 0.0, beat = 1.0;
    if (vStyle > 0.5 && vStyle < 1.5) {
      // Pulse: bands with a sharp bright front race along it toward the bike. Its static is added below.
      float p = fract((s * ${num(STYLES.PULSE.WAVE)} - uClock * ${num(STYLES.PULSE.RATE)}) * 0.15915);
      p = p * p * p * smoothstep(1.0, 0.94, p);
      beat = 0.62 + 2.0 * p;
      c = mix(c, vec3(1.0), p * ${num(STYLES.PULSE.WHITE)});
    }
    if (vAt.w > 1.5) sum = mix(c, vec3(1.0), 0.6 - 0.45 * abs(across)) * (1.35 - 0.6 * abs(across));
    else if (vAt.w > 0.5) {
      float near = 1.0 - abs(across);
      sum = c * near * near * near * ${W.SPILL_GAIN.toFixed(3)};
    } else {
      float top = 1.0 - h, line = ${W.EDGE.toFixed(3)} + thin;
      float edge = smoothstep(line * 1.5, line * 0.4, top), foot = smoothstep(line * 1.6, 0.0, h);
      if (vStyle > 1.5 && vStyle < 2.5) {
        // Ember: tongues of flame that climb the wall, deep red at the foot of the dark gaps
        // and yellow in the heart of the fire.
        float slow = texture2D(uFlow, vec2(s * 0.045, h * 0.32 - uClock * 0.55)).g, fast = texture2D(uFlow, vec2(s * 0.12 + 0.37, h * 0.5 - uClock * 1.25)).g;
        float fire = slow * 0.8 + fast * 0.62 - 0.1 - h * 0.12;
        float lick = smoothstep(0.45, 0.8, fire), heart = smoothstep(0.75, 1.0, fire);
        sum = vec3(0.30, 0.014, 0.002) + vec3(0.62, 0.105, 0.004) * lick + vec3(0.22, 0.27, 0.03) * heart;
        sum += vec3(0.9, 0.20, 0.01) * h * h * h * h * h * h * 0.45;
        sum = mix(sum, vec3(2.4, 1.0, 0.16), edge) + vec3(1.2, 0.3, 0.03) * foot;
        solid = uSolid * (0.9 + 1.2 * lick);
      } else {
        float run = texture2D(uFlow, vec2(s * 0.05 - uClock * 0.35, h * 0.6 + s * 0.012)).r;
        float body = 0.13 + 0.29 * h * h, halo = h * h * h * h * h * h;
        sum = c * (body * (0.3 + 1.3 * run * run + 0.35 * run) + halo * 0.34 + (1.0 - h) * (1.0 - h) * (1.0 - h) * 0.16);
        sum = mix(sum, hot * 1.75, edge) + hot * foot * 0.85;
        // Pulse is a picture that won't hold. Far off, where a row is finer than a pixel, it settles.
        if (vStyle > 0.5 && vStyle < 1.5) sum = tv(sum, s, h, 1.0 - smoothstep(${num(0.4 / TV.ROWS)}, ${num(1 / TV.ROWS)}, vThin));
        solid = uSolid * (0.55 + 0.45 * h);
      }
    }
    if (vDie > 0.0) {
      // Glitching out: rows and blocks of the picture drop away, more of them every moment,
      // what is left splits into pink, cyan and white, and it all starts with a flash.
      float tick = floor(uClock * 30.0), row = floor(h * 12.0);
      float r = snow(vec3(row, tick, floor(s / 5.0))), b = snow(vec3(floor(s / 2.5), tick, 7.0));
      vec3 split = r < 0.33 ? vec3(1.0, 0.15, 0.6) : r < 0.66 ? vec3(0.15, 1.0, 1.0) : vec3(1.0);
      sum = mix(sum, split * 1.5, 0.6 * snow(vec3(row, tick, 3.0))) + vec3(max(0.0, 1.0 - vDie * 5.0));
      left *= step(vDie * 1.1, r) * step(vDie * 0.8, b) * (1.0 + 1.4 * (1.0 - vDie));
      solid *= 1.0 - vDie;
    }
    vec4 outc = vec4(sum * uGain * beat, solid) * left;
    #ifdef USE_FOG
      outc *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor = outc;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Fire is fire, whatever the bike's color.
const EMBER = STYLES.EMBER;
const colorOf = (b) => new THREE.Color(!b ? '#ffffff' : b.style === 'ember' ? EMBER : b.color);

const fr = newFrame(), P = [0, 0, 0], N = [0, 0, 0];
// One trail point as the shader wants it, into `out` at `o`.
function pointAt(track, R, s, x, t, who, out, o = 0) {
  frameAt(track, s, fr);
  surfacePoint(track, fr, x / R, 0, P, N);
  const f = fr.t;
  out[o] = P[0]; out[o + 1] = P[1]; out[o + 2] = P[2]; out[o + 3] = s;
  out[o + 4] = N[0]; out[o + 5] = N[1]; out[o + 6] = N[2]; out[o + 7] = t;
  // Across the deck: square to the way it points off the deck and to the track.
  const ax = f[1] * N[2] - f[2] * N[1], ay = f[2] * N[0] - f[0] * N[2], az = f[0] * N[1] - f[1] * N[0], l = Math.hypot(ax, ay, az) || 1;
  out[o + 8] = ax / l; out[o + 9] = ay / l; out[o + 10] = az / l; out[o + 11] = who;
}

// The cross-section, as strips from one end of a stretch (x = 0) to the other (x = 1):
// y is across, z is up.
function crossSection() {
  const pos = [], part = [], idx = [];
  const strip = (kind, a, b) => {
    const k = pos.length / 3;
    for (const end of [0, 1]) for (const [y, z] of [a, b]) { pos.push(end, y, z); part.push(kind); }
    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  };
  strip(1, [-1, 0], [0, 0]); strip(1, [0, 0], [1, 0]);
  strip(0, [0, 0], [0, 1]);
  strip(2, [-1, 1], [1, 1]);
  return { pos, part, idx };
}

const TIP = { x: 0, z: 0, s: 0, t: 0 };

export class Walls {
  // `bikes` is a list of { color, style } (style: a key of STYLE_NUMBER), in race order.
  constructor(parent, bikes, { height = TRAIL.HEIGHT, spill = W.SPILL } = {}) {
    this.last = new Float32Array(bikes.length * POINT);       // the newest trail point of each
    this.bikes = bikes.map(() => ({ seen: null, next: 0 }));
    this.data = new Float32Array(bikes.length * SLOTS * FLOATS);
    const { pos, part, idx } = crossSection();
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    geo.setIndex(idx);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS).setUsage(THREE.DynamicDrawUsage);
    ['aFootA', 'aUpA', 'aSideA', 'aFootB', 'aUpB', 'aSideB'].forEach((name, i) => geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geo.instanceCount = 0;
    this.uniforms = {
      ...fogUniforms(), uFlow: { value: flowTexture() }, uClock: { value: 0 }, uLife: { value: TRAIL.LIFE }, uHeight: { value: height }, uSpill: { value: spill },
      uRadius: { value: TRACK.RADIUS }, uGain: { value: LOOK.NEON.WALL * W.GAIN }, uSolid: { value: W.SOLID }, uGrain: { value: 1 / TV.GRAIN },
      uBike: { value: Array.from({ length: MAX }, (_, i) => new THREE.Vector4(0, 1, STYLE_NUMBER[bikes[i]?.style] || 0, 0)) },
      uColor: { value: Array.from({ length: MAX }, (_, i) => colorOf(bikes[i])) },
    };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -20, ...GLOW_BLEND,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.material.userData.keep = true; // so the shader outlives a race
    this.mesh.renderOrder = -0.5; // over the shadows on the deck, under everything else see-through
    this.all = bikes.length * SLOTS;
    this.clear();
    parent.add(this.mesh);
  }

  clear() {
    for (let i = 0; i < this.bikes.length; i++) this.empty(i);
  }

  // Take bike `i`'s wall down.
  empty(i) {
    const from = i * SLOTS;
    for (let k = from; k < from + SLOTS; k++) this.data[k * FLOATS + 7] = this.data[k * FLOATS + POINT + 7] = -1e6;
    this.bikes[i].seen = null;
    this.send(from, SLOTS);
  }

  send(slot, n) {
    sendRange(this.buffer, slot * FLOATS, n * FLOATS);
  }

  // The stretch from bike `i`'s newest point to (s, x), in slot `k` of its own.
  stretch(track, R, i, k, s, x, t) {
    const slot = i * SLOTS + k, o = slot * FLOATS, from = i * POINT;
    for (let j = 0; j < POINT; j++) this.data[o + j] = this.last[from + j];
    pointAt(track, R, s, x, t, i, this.data, o + POINT);
    this.send(slot, 1);
  }

  begin(race) {
    this.uniforms.uClock.value = race.t;
    this.uniforms.uLife.value = race.bet.wallLife;
    this.live = false;
  }

  // Bring bike number `i`'s wall up to date. `at` is where the bike is drawn.
  update(race, i, b, at) {
    const me = this.bikes[i], pts = b.trail, n = pts.length;
    this.uniforms.uBike.value[i].set(at.s, b.alive ? 1 : 0, this.uniforms.uBike.value[i].z, b.alive ? 0 : Math.max(1e-3, (clock - b.wreckT) / this.dies));
    if (n) this.live = true;
    const newest = n ? pts[n - 1] : null;
    if (newest !== me.seen) {
      // Lay what is new since last frame.
      let k = n;
      while (k > 0 && pts[k - 1] !== me.seen) k--;
      if (k === 0 && me.seen) this.empty(i);
      for (; k < n; k++) {
        const p = pts[k], was = k ? pts[k - 1] : null;
        if (was && !was.gap && !p.gap) {
          this.stretch(race.track, race.R, i, me.next, p.s, p.x, p.t);
          for (let j = 0; j < POINT; j++) this.last[i * POINT + j] = this.data[(i * SLOTS + me.next) * FLOATS + POINT + j];
          me.next = (me.next + 1) % (SLOTS - 1);
        } else if (!p.gap) pointAt(race.track, race.R, p.s, p.x, p.t, i, this.last, i * POINT);
      }
      me.seen = newest;
    }
    // The last stretch, from the newest point to just behind the bike.
    const tip = SLOTS - 1, on = b.alive && !b.air && n && !newest.gap;
    if (on) this.stretch(race.track, race.R, i, tip, at.s - 1, at.th * race.R, race.t);
    else if (me.tip) {
      const o = (i * SLOTS + tip) * FLOATS;
      this.data[o + 7] = this.data[o + POINT + 7] = -1e6;
      this.send(i * SLOTS + tip, 1);
    }
    me.tip = on;
  }

  // ---------- Flat ground (Open Street) ----------
  // There a trail point is { x, z, s, t, gap }: where it is, how far the bike had ridden,
  // and when. `begin` is given the clock and the wall life themselves.
  beginFlat(clock, life, dies = 0.5) {
    this.dies = dies;
    this.uniforms.uClock.value = clock;
    this.uniforms.uLife.value = life;
    this.uniforms.uRadius.value = 1e7; // the ground does not curve up at the sides
    this.live = false;
  }

  // The stretch from point a to point b, in slot `k` of bike `i`.
  flatStretch(i, k, a, b) {
    const slot = i * SLOTS + k, d = this.data, len = Math.hypot(b.x - a.x, b.z - a.z) || 1, sx = -(b.z - a.z) / len, sz = (b.x - a.x) / len;
    [a, b].forEach((p, end) => {
      const o = slot * FLOATS + end * POINT;
      d[o] = p.x; d[o + 1] = 0; d[o + 2] = p.z; d[o + 3] = p.s;
      d[o + 4] = 0; d[o + 5] = 1; d[o + 6] = 0; d[o + 7] = p.t;
      d[o + 8] = sx; d[o + 9] = 0; d[o + 10] = sz; d[o + 11] = i;
    });
    this.send(slot, 1);
  }

  // Bring bike number `i`'s wall up to date. `at` is where it is drawn: { x, z, a, s }.
  updateFlat(i, b, at, clock) {
    const me = this.bikes[i], pts = b.trail, n = pts.length;
    this.uniforms.uBike.value[i].set(at.s, b.alive ? 1 : 0, this.uniforms.uBike.value[i].z, b.alive ? 0 : Math.max(1e-3, (clock - b.wreckT) / this.dies));
    if (n) this.live = true;
    const newest = n ? pts[n - 1] : null;
    if (newest !== me.seen) {
      let k = n;
      while (k > 0 && pts[k - 1] !== me.seen) k--;
      if (k === 0 && me.seen) this.empty(i);
      for (; k < n; k++) {
        const p = pts[k], was = k ? pts[k - 1] : null;
        if (!was || was.gap || p.gap) continue;
        this.flatStretch(i, me.next, was, p);
        me.next = (me.next + 1) % (SLOTS - 1);
      }
      me.seen = newest;
    }
    // The last stretch, from the newest point to just behind the bike.
    const tip = SLOTS - 1, on = b.alive && !b.air && n && !newest.gap;
    if (on) {
      TIP.x = at.x - Math.cos(at.a); TIP.z = at.z - Math.sin(at.a); TIP.s = at.s - 1; TIP.t = clock;
      if (TIP.s > newest.s) this.flatStretch(i, tip, newest, TIP);
    } else if (me.tip) {
      const o = (i * SLOTS + tip) * FLOATS;
      this.data[o + 7] = this.data[o + POINT + 7] = -1e6;
      this.send(i * SLOTS + tip, 1);
    }
    me.tip = on;
  }

  end() {
    this.mesh.geometry.instanceCount = this.live ? this.all : 0;
    this.mesh.visible = this.live || !this.warm;
    this.warm = true;
  }
}

// A short stretch of wall for the shop's turntable: it stands behind the bike from `from` to
// `from + length` meters along z, with `meters` of real wall squeezed into it, streaming back.
export class ShowWall {
  constructor(parent, { from, length, meters, scale, speed }) {
    this.walls = new Walls(parent, [{ color: '#ffffff', style: 'standard' }], { height: TRAIL.HEIGHT * scale, spill: 0.3 });
    Object.assign(this, { from, length, meters, speed, n: 14 });
    const u = this.walls.uniforms;
    u.uLife.value = 1;
    // Static is drawn to the wall's scale here, not squeezed along with the pattern.
    u.uGrain.value = length / (TV.GRAIN * scale * meters);
    this.visible = true;
  }

  get visible() { return this.walls.mesh.visible; }
  set visible(on) { this.walls.mesh.visible = on; }

  paint(style, color, time) {
    const { walls, n } = this, u = walls.uniforms, d = walls.data;
    u.uClock.value = time;
    u.uBike.value[0].set(1e6, 0, STYLE_NUMBER[style] || 0, 0);
    u.uColor.value[0].copy(style === 'ember' ? SHOW.set(EMBER) : color);
    for (let i = 0; i < n; i++) for (let end = 0; end < 2; end++) {
      const o = i * FLOATS + end * POINT, k = (i + end) / n;
      d[o] = 0; d[o + 1] = 0; d[o + 2] = this.from + k * this.length; d[o + 3] = time * this.speed - k * this.meters;
      d[o + 4] = 0; d[o + 5] = 1; d[o + 6] = 0; d[o + 7] = time - k * 0.999;
      d[o + 8] = 1; d[o + 9] = 0; d[o + 10] = 0; d[o + 11] = 0;
    }
    walls.buffer.clearUpdateRanges();
    walls.send(0, n);
    walls.mesh.geometry.instanceCount = n;
  }
}
const SHOW = new THREE.Color();
