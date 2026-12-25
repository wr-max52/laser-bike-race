// What the power-ups and their effects are made of: three materials, and a way to draw many
// copies of a thing at once. Everything in the power-up area is drawn with these, so a race
// needs only three shaders for it, and one draw for each kind of thing however many there are.
//
//   solid()   metal, paint and lit glass: what a pickup, a bolt and a shard are built from
//   shell()   see-through glass that mirrors the sky: a pickup's orb and the shield bubble
//   energy()  light: beams, pools, flames, rings, lightning
import * as THREE from 'three';
import { FX, TRACK } from '../../config.js';
import { RIG } from '../lighting.js';
import { leanLight } from '../shade.js';
import { once, rng } from '../textures.js';

// Seconds, for everything that moves by itself. PowerupFx sets it once a frame.
export const CLOCK = { value: 0 };

const keep = (m) => { m.userData.keep = true; return m; };

// Each corner carries `surf`: how rough, how metallic, how strongly it is lit from inside,
// and 1 if it belongs to the holder, which turns on its own under the pickup.
export const solid = () => once('pu-solid', () => {
  const m = keep(new THREE.MeshStandardMaterial({ vertexColors: true, fog: false }));
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = CLOCK;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 surf; varying vec3 vSurf; uniform float uTime;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vSurf = surf.xyz;
        float turn = uTime * ${FX.PICKUP.HOLDER_SPIN.toFixed(3)} * surf.w, tc = cos(turn), ts = sin(turn);
        objectNormal.xz = mat2(tc, -ts, ts, tc) * objectNormal.xz;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.xz = mat2(tc, -ts, ts, tc) * transformed.xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurf;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      // Light inside colored glass is strongest where you look straight into it.
      .replace('#include <emissivemap_fragment>', `
        // and at its edges the color deepens. Little of it is paint, so the sun can't bleach it.
        if (vSurf.z > 1.0) { totalEmissiveRadiance = diffuseColor.rgb * vSurf.z; diffuseColor.rgb *= 0.1; }
        else if (vSurf.z > 0.0) {
          float into = abs(dot(normal, normalize(vViewPosition)));
          totalEmissiveRadiance = mix(diffuseColor.rgb * diffuseColor.rgb, diffuseColor.rgb, into) * vSurf.z * (0.3 + 0.75 * into * into);
          diffuseColor.rgb *= 0.28;
        }`);
    leanLight(shader);
  };
  return m;
});

// Light is added, but each spot can also hide a little of what is behind it (alpha), so it
// keeps its color in front of a bright sky.
const LIGHT = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const INSTANCE = 'attribute vec3 iColor, iHot; attribute vec4 iState;';

// The glass. Its mesh is a ball of six-sided tiles (`shellGeometry`), so it can come apart.
// iState: how visible, how strongly it flashes, how far it has come apart (0 whole to 1
// gone), and how many layers (0 for plain glass with no tiles showing).
export const shell = () => once('pu-shell', () => keep(new THREE.ShaderMaterial({
  ...LIGHT,
  uniforms: { uTime: CLOCK, uRigEnv: RIG.uRigEnv, uRigEnvPower: RIG.uRigEnvPower, uRigReflect: RIG.uRigReflect, uRigSky: RIG.uRigSky, uRigGround: RIG.uRigGround },
  vertexShader: `
    ${INSTANCE}
    attribute vec3 cell; attribute vec2 tile;
    varying vec3 vFacing, vToEye, vColor, vHot; varying vec4 vState; varying vec3 vTile; varying float vUp;
    void main() {
      vec3 p = position, face = position;
      float apart = iState.z;
      if (apart > 0.0) {
        // Each tile tumbles away from the middle, shrinking as it goes.
        vec3 axis = normalize(cross(cell, vec3(tile.y - 0.5, 0.6, 0.31)) + 0.01);
        float a = apart * (2.0 + 7.0 * tile.y), c = cos(a), s = sin(a);
        vec3 q = (p - cell) * (1.0 - apart * apart);
        q = q * c + cross(axis, q) * s + axis * dot(axis, q) * (1.0 - c);
        face = face * c + cross(axis, face) * s + axis * dot(axis, face) * (1.0 - c);
        p = cell * (1.0 + (1.0 - (1.0 - apart) * (1.0 - apart)) * (0.35 + 1.2 * tile.y)) + q;
      }
      vec3 size = vec3(dot(instanceMatrix[0], instanceMatrix[0]), dot(instanceMatrix[1], instanceMatrix[1]), dot(instanceMatrix[2], instanceMatrix[2]));
      vec4 at = modelMatrix * instanceMatrix * vec4(p, 1.0);
      vFacing = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * (face / size));
      vToEye = cameraPosition - at.xyz;
      vColor = iColor; vHot = iHot; vState = iState;
      vTile = vec3(tile, p.y);
      // Height off the deck, which curves up to either side.
      float x = p.x * sqrt(size.x);
      vUp = p.y * sqrt(size.y) + ${FX.SHIELD.HEIGHT.toFixed(2)} - x * x / ${(TRACK.RADIUS * 2).toFixed(1)};
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `
    uniform float uTime, uRigEnvPower, uRigReflect; uniform samplerCube uRigEnv; uniform vec3 uRigSky, uRigGround;
    varying vec3 vFacing, vToEye, vColor, vHot; varying vec4 vState; varying vec3 vTile; varying float vUp;
    void main() {
      vec3 face = normalize(vFacing), eye = normalize(vToEye), bounce = reflect(-eye, face);
      float look = min(1.0, abs(dot(eye, face))), rim = 1.0 - look;
      float rim3 = rim * rim * rim;
      vec3 sky = uRigReflect > 0.5 ? min(textureLod(uRigEnv, bounce, 0.0).rgb * uRigEnvPower, vec3(3.0)) : mix(uRigGround, uRigSky, bounce.y * 0.5 + 0.5);
      float mirror = 0.05 + 0.5 * rim3 * rim;
      float flash = vState.y, on = step(0.5, vState.w);
      // The tiles: a fine line round each, a soft light inside it, and now and then one lights up.
      float in1 = clamp(vTile.x, 0.0, 1.0), px = fwidth(vTile.x);
      float line = 1.0 - smoothstep(0.018, 0.018 + max(px * 1.5, 0.015), in1);
      float inner = (1.0 - in1) * (1.0 - in1);
      float band = pow(0.5 + 0.5 * sin(vTile.z * 3.0 - uTime * 3.4), 14.0);
      float wink = pow(0.5 + 0.5 * sin(uTime * 2.3 + vTile.y * 40.0), 24.0);
      float broken = min(1.0, vState.z * 6.0);
      // Seen through from behind it is clear glass: the tiles come up only toward its edge.
      float show = clamp(0.035 + 0.9 * rim3 + 0.22 * band * (0.25 + rim) + flash * 0.7 + broken * 0.5, 0.0, 1.0);
      float lit = on * (line * show * 0.9 + inner * inner * (0.01 + 0.3 * rim3 + 0.08 * band + flash * 0.2) + wink * 0.05 * (1.0 - in1 * 0.6));
      // The edge of the ball, and one more line inside it for each extra layer.
      float out1 = sqrt(max(0.0, 1.0 - look * look)), w = 0.004 + fwidth(out1);
      float edge = pow(rim, 5.0) * 0.95;
      edge += (1.0 - smoothstep(w, w * 2.0, abs(out1 - 0.9))) * step(1.5, vState.w) * 0.6;
      edge += (1.0 - smoothstep(w, w * 2.0, abs(out1 - 0.81))) * step(2.5, vState.w) * 0.6;
      edge *= 1.0 - broken;
      // A line of light where it stands on the deck.
      float foot = on * (1.0 - broken) * exp(-max(vUp, 0.0) * 9.0) * 0.6;
      float light = lit + edge + foot + flash * (0.04 + 0.2 * rim);
      vec3 col = mix(vColor, vHot, clamp(line * band + pow(rim, 9.0) * 0.6 + flash * 0.45, 0.0, 1.0)) * light * ${FX.SHIELD.GLOW.toFixed(2)};
      col += sky * mirror * (0.65 + 0.35 * vColor);
      gl_FragColor = vec4(col, clamp(mirror * 0.45 + light * 0.3, 0.0, 0.6)) * vState.x * smoothstep(0.0, 0.22, look);
    }`,
})));

// Soft clouds that repeat, in two sizes (red and green): what flames and lightning move by.
// Made from numbers, so it needs no page.
const cloudTexture = () => once('pu-clouds', () => {
  const n = 128, data = new Uint8Array(n * n * 4), rand = rng(907), S = 64, seeds = Array.from({ length: S * S }, () => rand());
  const smooth = (t) => t * t * (3 - 2 * t);
  const noise = (x, y, cells) => {
    const X = x * cells, Y = y * cells, xi = Math.floor(X), yi = Math.floor(Y), u = smooth(X - xi), v = smooth(Y - yi);
    const at = (i, j) => seeds[((j % cells) * S + (i % cells) + cells * 7) % seeds.length];
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, i = (y * n + x) * 4;
    data[i] = 255 * (noise(u, v, 6) * 0.6 + noise(u, v, 13) * 0.4);
    data[i + 1] = 255 * (noise(u, v, 16) * 0.6 + noise(u, v, 32) * 0.4);
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
});

// Light of every sort. The mesh says what each piece is (see Light in glow.js):
//   tone   how bright, how white-hot, how much it hides, and which of the patterns below
//   base   the piece's middle, and 1 if it always faces the camera, 2 if it only
//          turns to it about its own Y axis (3: its Z axis)
//   slide  how far it travels in one cycle, and where in the cycle it starts
//   cycle  cycles a second (0: it follows the copy's own progress instead), how much it has
//          grown at the end, and 1 if it fades on the way
// iState: brightness, progress 0 to 1, (spare), and a number that makes two copies differ.
export const energy = () => once('pu-energy', () => keep(new THREE.ShaderMaterial({
  ...LIGHT, side: THREE.DoubleSide,
  uniforms: { uTime: CLOCK, uClouds: { value: cloudTexture() } },
  vertexShader: `
    ${INSTANCE}
    attribute vec4 tone, base, slide; attribute vec3 cycle;
    uniform float uTime;
    varying vec2 vUv; varying vec4 vTone; varying vec3 vColor, vHot; varying float vT, vSeed;
    void main() {
      float t = cycle.x > 0.0 ? fract(uTime * cycle.x + slide.w) : clamp((iState.y - slide.w) / (1.0 - slide.w), 0.0, 1.0);
      vec3 p = position * mix(1.0, cycle.y, t), c = base.xyz + slide.xyz * t;
      vec4 mv;
      if (base.w > 1.5) {
        // Lies along its own Y axis (or Z, for 3) and turns about it to face the camera.
        vec3 axis = base.w > 2.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
        mv = modelViewMatrix * instanceMatrix * vec4(c + p * axis, 1.0);
        vec3 stem = (modelViewMatrix * instanceMatrix * vec4(axis, 0.0)).xyz;
        mv.xyz += normalize(cross(stem, mv.xyz)) * p.x * length(stem);
      } else if (base.w > 0.5) {
        mv = modelViewMatrix * instanceMatrix * vec4(c, 1.0);
        mv.xy += p.xy * length(instanceMatrix[0].xyz);
      } else mv = modelViewMatrix * instanceMatrix * vec4(c + p, 1.0);
      vUv = uv; vTone = tone; vT = t; vSeed = iState.w;
      vColor = iColor; vHot = iHot;
      vTone.x *= iState.x * (cycle.z > 0.5 ? (1.0 - t) * smoothstep(0.0, 0.12, t + step(cycle.x, 0.0)) : 1.0);
      if (cycle.x <= 0.0) vTone.x *= step(slide.w, iState.y); // its turn has not come yet
      vTone.x *= smoothstep(0.7, 3.2, -mv.z); // never a wall of light right at the camera
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform float uTime; uniform sampler2D uClouds;
    varying vec2 vUv; varying vec4 vTone; varying vec3 vColor, vHot; varying float vT, vSeed;
    void main() {
      // (Smoothed edges are read a little past the sheet's end, where 1 - u * u would go black.)
      float u = clamp(vUv.x, -1.0, 1.0), v = vUv.y, a = 0.0, hot = 0.0, au = abs(u);
      int kind = int(vTone.w + 0.5);
      if (kind == 0) {            // a soft round light
        float g = max(0.0, 1.0 - length(vUv));
        a = g * g; hot = a * a;
      } else if (kind == 1) {     // a shaft of light, drifting
        float g = 1.0 - u * u;
        a = g * g * (0.7 + 0.6 * texture2D(uClouds, vec2(u * 0.2 + vSeed, v * 0.35 - uTime * 0.12)).r); hot = g * g * g * g;
      } else if (kind == 2) {     // a clean line or bar
        a = 1.0 - smoothstep(0.55, 1.0, au); hot = 1.0 - au;
      } else if (kind == 3) {     // a flame, torn along its length: v is 0 at the nozzle, 1 at the tip
        float n = texture2D(uClouds, vec2(u * 0.22 + vSeed, v * 0.5 - uTime * 1.9)).r + texture2D(uClouds, vec2(u * 0.35 - vSeed, v * 0.9 - uTime * 3.1)).g - 1.0;
        float wide = (0.45 + 0.6 * smoothstep(0.0, 0.15, v)) * (1.0 - v * 0.8);
        float body = 1.0 - au / max(wide, 0.05) + n * (0.35 + 1.3 * v);
        // A white-hot dart down the middle, inside a colored tongue with ragged edges.
        float core = 1.0 - smoothstep(0.0, max(0.02, 0.3 * (1.0 - v)), au);
        a = (smoothstep(0.0, 0.7, body) * 0.55 + core * 0.9) * (1.0 - v) * (1.0 - smoothstep(0.85, 1.0, au));
        hot = core;
      } else if (kind == 4) {     // air rushing past: bright at the front, fading behind
        float k = fract(uTime * ${FX.BOOST.STREAK_SPEED.toFixed(2)} - v);
        a = (1.0 - u * u) * pow(1.0 - k, 7.0) * smoothstep(0.0, 0.04, k); hot = 1.0;
      } else if (kind == 5) {     // lightning: a jagged line that jumps about
        float jump = floor(uTime * 22.0) * 0.137 + vSeed;
        float mid = (texture2D(uClouds, vec2(v * 0.5 + jump, jump * 1.7)).g - 0.5) * 1.5;
        float d = abs(u - mid);
        a = (1.0 - smoothstep(0.05, 0.2, d)) + 0.35 * max(0.0, 1.0 - d * 1.4);
        a *= (0.45 + 0.9 * texture2D(uClouds, vec2(jump, v * 0.3)).r) * (1.0 - au * au); hot = 1.0 - smoothstep(0.0, 0.16, d);
      } else {                    // a shock wave: a ring that runs outward and thins
        float d = length(vUv), out1 = 1.0 - (1.0 - vT) * (1.0 - vT), r = mix(0.12, 0.9, out1), w = mix(0.1, 0.02, out1);
        float e = d - r;
        a = (e > 0.0 ? 1.0 - smoothstep(0.0, w * 0.5, e) : pow(max(0.0, 1.0 + e / (w * 2.6)), 3.0)) * (1.0 - vT);
        hot = 1.0 - smoothstep(0.0, w * 0.5, abs(e));
      }
      a = max(a, 0.0);
      vec4 tone = max(vTone, 0.0);
      gl_FragColor = vec4(mix(vColor, vHot, clamp(hot * tone.y, 0.0, 1.0)) * a * tone.x, clamp(a * min(tone.x, 1.0) * tone.z, 0.0, 1.0));
    }`,
})));

// Many copies of one mesh in one draw. Every frame: begin(), add() each one, end(). The
// geometry can be shared; the lists that differ from copy to copy belong to this batch.
export class Batch {
  constructor(parent, geometry, material, max, order = 0) {
    const own = new THREE.BufferGeometry();
    own.setIndex(geometry.index);
    for (const name in geometry.attributes) own.setAttribute(name, geometry.attributes[name]);
    this.mesh = new THREE.InstancedMesh(own, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = order;
    this.max = max;
    this.count = 0;
    const list = (size) => new THREE.InstancedBufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage);
    this.lists = [this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)];
    if (material.isShaderMaterial) {
      this.colors = list(3); this.hots = list(3); this.states = list(4);
      own.setAttribute('iColor', this.colors); own.setAttribute('iHot', this.hots); own.setAttribute('iState', this.states);
      this.lists.push(this.colors, this.hots, this.states);
    } else {
      this.colors = this.mesh.instanceColor = list(3);
      this.lists.push(this.colors);
    }
    parent.add(this.mesh);
  }
  begin() { this.count = 0; }
  // `look` is { color, hot } as THREE.Colors; a solid thing only uses the color.
  add(matrix, look, a = 1, b = 0, c = 0, d = 0) {
    if (this.count >= this.max) return;
    const i = this.count++;
    matrix.toArray(this.mesh.instanceMatrix.array, i * 16);
    look.color.toArray(this.colors.array, i * 3);
    if (!this.states) return;
    look.hot.toArray(this.hots.array, i * 3);
    const s = this.states.array, j = i * 4;
    s[j] = a; s[j + 1] = b; s[j + 2] = c; s[j + 3] = d;
  }
  end() {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const l of this.lists) { l.clearUpdateRanges(); l.addUpdateRange(0, this.count * l.itemSize); l.needsUpdate = true; }
  }
}
