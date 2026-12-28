// A thruster's jet: a white-hot throat, a plume of the bike's color with shock diamonds
// standing in it, and a flicker of heat along it. Used by the exhausts (bike.js) and by the
// thruster that lifts a hop (hopfx.js). One draw for all of a bike's thrusters.
//
// The plume is a closed shell, bright where you look through the thick of it and fading to
// nothing at its rim, so it has no edge. Soft discs across it are what you see from behind.
import * as THREE from 'three';
import { FX } from '../config.js';
import { GLOW_BLEND, fogUniforms } from './particles.js';

const VERT = `
  attribute vec4 aFlame;   // which thruster it leaves (its place), and how far along the jet this corner is
  attribute float aDisc;
  uniform float uTime, uLength, uWide, uSeed;
  varying vec3 vN, vEye;
  varying vec4 vAt;        // across a disc (x, y), along the jet, disc or shell
  #ifdef USE_FOG
    varying float vFogDepth;
  #endif
  void main() {
    // The plume swells and shivers more the further it gets from the nozzle.
    float t = aFlame.w, shiver = 1.0 + 0.10 * t * sin(uTime * 61.0 + t * 9.0 + uSeed * 7.0) + 0.06 * t * sin(uTime * 97.0 - t * 17.0 + uSeed);
    vec3 p = vec3(position.xy * uWide * shiver, position.z * uLength);
    vec4 mv = modelViewMatrix * vec4(aFlame.xyz + p, 1.0);
    gl_Position = projectionMatrix * mv;
    vN = normalMatrix * vec3(normal.xy, normal.z * uWide / max(uLength, 0.2));
    vEye = -mv.xyz;
    vAt = vec4(uv, t, aDisc);
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
  }`;
const FRAG = `
  uniform vec3 uColor;
  uniform float uTime, uSeed, uGain;
  varying vec3 vN, vEye;
  varying vec4 vAt;
  #ifdef USE_FOG
    uniform float fogNear, fogFar;
    varying float vFogDepth;
  #endif
  void main() {
    // Held to the jet's own length. At the nozzle, where it is nothing, the graphics card may
    // hand over a hair less than nothing, and the root of that below is not a number: one such
    // pixel, and the glow spreads it over the whole screen as a black flash.
    float t = clamp(vAt.z, 0.0, 1.0), heat, hot;
    if (vAt.w > 0.5) {
      float r = max(0.0, 1.0 - length(vAt.xy));
      heat = r * r * (1.0 - t) * 1.2;
      hot = r * r * r * (1.0 - t) * 1.1;
    } else {
      float deep = abs(dot(normalize(vN), normalize(vEye)));
      deep *= deep;
      // Shock diamonds: bright beads that stand still in the stream and get closer and fainter.
      float bead = 0.5 + 0.5 * cos(sqrt(t) * 27.0 - 1.2);
      bead *= bead * bead;
      float gust = 0.82 + 0.18 * sin(t * 13.0 - uTime * 54.0 + uSeed * 5.0);
      float left = 1.0 - t;
      heat = deep * left * (0.35 + 0.9 * left) * gust + deep * bead * left * 0.35;
      hot = deep * deep * (smoothstep(0.42, 0.0, t) * 1.1 + bead * left * left * 0.9);
    }
    vec3 c = (uColor * heat * 1.5 + mix(uColor, vec3(1.0), 0.75) * hot * 1.6) * uGain;
    #ifdef USE_FOG
      c *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor = vec4(c, 0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const TIME = { value: 0 };
let material = null;
const jetMaterial = () => material || (material = Object.assign(new THREE.ShaderMaterial({
  uniforms: { ...fogUniforms(), uTime: TIME, uLength: { value: 1 }, uWide: { value: 1 }, uSeed: { value: 0 }, uGain: { value: 1 }, uColor: { value: new THREE.Color() } },
  vertexShader: VERT, fragmentShader: FRAG, fog: true, ...GLOW_BLEND,
}), { userData: { keep: true } }));

const SIDES = 10, ROWS = 8, DISCS = [0.02, 0.16, 0.36];
// How wide the plume is along its way: out of the nozzle, a bulge, then a long taper.
const girth = (t) => (0.62 + 0.7 * Math.sin(Math.min(1, t / 0.3) * Math.PI * 0.5) * 0.6) * (1 - t) ** 0.75 + 0.02;

// A mesh for thrusters at these places ([x, y, z]), all blowing toward +z. Set its
// userData.jet as it burns: `length` and `wide` against a boost's flame, `gain` its brightness.
export function makeJet(places, color, size = 1) {
  const J = FX.JET, pos = [], nor = [], uv = [], flame = [], disc = [], idx = [];
  const put = (o, x, y, z, nx, ny, nz, u, v, t, flat) => { pos.push(x, y, z); nor.push(nx, ny, nz); uv.push(u, v); flame.push(...o, t); disc.push(flat); return pos.length / 3 - 1; };
  for (const o of places) {
    const R = J.RADIUS * size, first = pos.length / 3;
    for (let j = 0; j <= ROWS; j++) {
      const t = (j / ROWS) ** 1.3, r = R * girth(t), slope = (girth(Math.max(0, t - 0.02)) - girth(Math.min(1, t + 0.02))) * R / (0.04 * J.LENGTH);
      for (let i = 0; i <= SIDES; i++) {
        const a = (i / SIDES) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
        put(o, x * r, y * r, t * J.LENGTH, x, y, slope, 0, 0, t, 0);
        if (j < ROWS && i < SIDES) { const k = first + j * (SIDES + 1) + i, n = k + SIDES + 1; idx.push(k, k + 1, n, n, k + 1, n + 1); }
      }
    }
    for (const t of DISCS) {
      const r = R * girth(t) * (1.7 - t), k = pos.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(o, x * r, y * r, t * J.LENGTH, 0, 0, 1, x, y, t, 1);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aFlame', new THREE.Float32BufferAttribute(flame, 4));
  geo.setAttribute('aDisc', new THREE.Float32BufferAttribute(disc, 1));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, jetMaterial());
  mesh.name = 'jet';
  mesh.renderOrder = 2;
  mesh.frustumCulled = false; // it grows past the size it was made at
  mesh.userData.jet = { color: new THREE.Color(color), length: 1, wide: 1, gain: 1, seed: mesh.id % 17 };
  mesh.onBeforeRender = setJet;
  return mesh;
}
// The material is shared by every jet, so each sets its own numbers just before it is drawn.
function setJet(renderer, scene, camera, geometry, mat) {
  const u = mat.uniforms, j = this.userData.jet;
  u.uColor.value.copy(j.color);
  u.uLength.value = j.length; u.uWide.value = j.wide; u.uGain.value = j.gain; u.uSeed.value = j.seed;
  mat.uniformsNeedUpdate = true;
}
export function jetTime(seconds) { TIME.value = seconds % 1000; }
