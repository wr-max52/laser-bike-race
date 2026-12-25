// Rings of light that run out over the deck: a blast's shock wave, a hop's launch and
// landing. They bend with the pipe. A fixed number are made once and reused, and all of
// them are one draw.
import * as THREE from 'three';
import { TRACK } from '../config.js';
import { GLOW_BLEND, fogUniforms } from './particles.js';

const COUNT = 14, ROUND = 64, FLOATS = 20;
const VERT = `
  attribute vec4 aPos, aUp, aAcross, aCol, aLook;
  uniform float uNow, uRadius, uLip;
  varying float vR;
  varying vec4 vCol;
  #ifdef USE_FOG
    varying float vFogDepth;
  #endif
  void main() {
    float t = (uNow - aPos.w) / aUp.w;
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vR = 0.0; vCol = vec4(0.0);
    #ifdef USE_FOG
      vFogDepth = 0.0;
    #endif
    if (t < 0.0 || t >= 1.0) return;
    float out_ = 1.0 - (1.0 - t) * (1.0 - t), size = mix(aLook.x, aLook.y, out_);
    vec3 up = aUp.xyz, across = aAcross.xyz, along = cross(across, up);
    float a = position.x * size / uRadius, there = clamp(aAcross.w + a, -uLip, uLip);
    a = there - aAcross.w; // it stops at the lip
    vec3 at = aPos.xyz + across * uRadius * sin(a) + up * (uRadius * (1.0 - cos(a)) + 0.07 * cos(a)) + along * position.z * size;
    vec4 mv = modelViewMatrix * vec4(at, 1.0);
    gl_Position = projectionMatrix * mv;
    vR = position.y;
    vCol = vec4(aCol.rgb, aLook.z) * pow(1.0 - t, 1.4);
    vCol.a = aLook.z;
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
  }`;
const FRAG = `
  varying float vR;   // 0 at the inside edge, 1 at the outside
  varying vec4 vCol;
  #ifdef USE_FOG
    uniform float fogNear, fogFar;
    varying float vFogDepth;
  #endif
  void main() {
    float front = smoothstep(1.0, 0.95, vR) * smoothstep(0.8, 0.95, vR), wake = vR * vR * smoothstep(1.0, 0.85, vR);
    vec3 c = vCol.rgb * (wake * 0.4 + front) + vec3(vCol.a) * front * front * max(vCol.r, max(vCol.g, vCol.b));
    #ifdef USE_FOG
      c *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor = vec4(c, 0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const pools = new WeakMap();
const X = new THREE.Vector3(), Y = new THREE.Vector3();

export class Rings {
  static of(parent) {
    let p = pools.get(parent);
    if (!p) pools.set(parent, (p = new Rings(parent)));
    return p;
  }

  // `radius` is the pipe's; a very big one makes the deck flat.
  constructor(parent, radius = TRACK.RADIUS) {
    // A flat ring one meter across the middle: x and z place it, y says inside or outside.
    const pos = [], idx = [];
    for (let i = 0; i <= ROUND; i++) {
      const a = (i / ROUND) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      pos.push(x * 0.55, 0, z * 0.55, x, 1, z);
      if (i < ROUND) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    this.data = new Float32Array(COUNT * FLOATS);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS).setUsage(THREE.DynamicDrawUsage);
    ['aPos', 'aUp', 'aAcross', 'aCol', 'aLook'].forEach((name, i) => geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { ...fogUniforms(), uNow: { value: 0 }, uRadius: { value: radius }, uLip: { value: TRACK.TH_MAX } },
      vertexShader: VERT, fragmentShader: FRAG, fog: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40, ...GLOW_BLEND,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.userData.keep = true;
    parent.add(this.mesh);
    this.clear();
  }

  // `at` on the deck, turned like a bike there (`quat`), growing from r0 to r1 meters over
  // `life` seconds. `th` is how far round the pipe it is, so it can stop at the lip.
  add(at, quat, color, { r0 = 0.5, r1 = 5, life = 0.4, gain = 1, white = 0.5, wait = 0, th = 0 }) {
    const o = this.next * FLOATS, d = this.data;
    this.next = (this.next + 1) % COUNT;
    X.set(1, 0, 0).applyQuaternion(quat); Y.set(0, 1, 0).applyQuaternion(quat);
    d[o] = at.x; d[o + 1] = at.y; d[o + 2] = at.z; d[o + 3] = this.now + wait;
    d[o + 4] = Y.x; d[o + 5] = Y.y; d[o + 6] = Y.z; d[o + 7] = life;
    d[o + 8] = X.x; d[o + 9] = X.y; d[o + 10] = X.z; d[o + 11] = Math.max(-TRACK.TH_MAX, Math.min(TRACK.TH_MAX, th));
    d[o + 12] = color.r * gain; d[o + 13] = color.g * gain; d[o + 14] = color.b * gain; d[o + 15] = 0;
    d[o + 16] = r0; d[o + 17] = r1; d[o + 18] = white;
    this.until = Math.max(this.until, this.now + wait + life);
    this.buffer.needsUpdate = true;
  }

  update(dt) {
    this.now += dt;
    const live = this.now < this.until;
    if (!live && this.now > 60) this.clear();
    this.mesh.geometry.instanceCount = live ? COUNT : 0;
    this.mesh.visible = live || !this.warm;
    this.warm = true;
    this.mesh.material.uniforms.uNow.value = this.now;
  }

  clear() {
    for (let i = 0; i < COUNT; i++) { this.data[i * FLOATS + 3] = -1e6; this.data[i * FLOATS + 7] = 1; }
    this.buffer.needsUpdate = true;
    this.now = this.until = this.next = 0;
  }
}
