// Soft glowing lines and spots with real width, always facing the camera: slipstream arcs
// and the air streaking past. A bunch of them is one draw. A line whose two ends are in the
// same place is a round glow.
import * as THREE from 'three';
import { GLOW_BLEND, fogUniforms } from './particles.js';

const FLOATS = 12;
const VERT = `
  attribute vec4 aFrom, aTo, aCol;   // place and half width; place and whether it thins out at its ends; color and how white its heart is
  varying vec4 vCol, vAt;
  varying float vThin;
  #ifdef USE_FOG
    varying float vFogDepth;
  #endif
  void main() {
    vec4 p = modelViewMatrix * vec4(aFrom.xyz, 1.0), q = modelViewMatrix * vec4(aTo.xyz, 1.0);
    vec3 dir = q.xyz - p.xyz;
    float len = length(dir), w = max(aFrom.w, -p.z * 0.0011); // never thinner than about a pixel
    dir = len > 1e-4 ? dir / len : vec3(1.0, 0.0, 0.0);
    vec3 side = cross(dir, p.xyz);
    float sl = length(side);
    side = sl > 1e-5 ? side / sl : vec3(0.0, 1.0, 0.0);
    float along = mix(-w, len + w, position.x);
    vec4 mv = vec4(p.xyz + dir * along + side * position.y * w, 1.0);
    gl_Position = projectionMatrix * mv;
    if (len < 1e-4) {
      // A round glow counts as nearer than it is, so the deck does not cut it off in a hard line.
      vec4 front = projectionMatrix * vec4(mv.xy, min(mv.z + w * 1.5, -0.5), 1.0);
      gl_Position.z = front.z / front.w * gl_Position.w;
    }
    vCol = aCol * vec4(vec3(aFrom.w / w), 1.0);
    vAt = vec4(along, position.y * w, len, w);
    vThin = aTo.w;
    #ifdef USE_FOG
      vFogDepth = -mv.z;
    #endif
  }`;
const FRAG = `
  varying vec4 vCol, vAt;
  varying float vThin;
  #ifdef USE_FOG
    uniform float fogNear, fogFar;
    varying float vFogDepth;
  #endif
  void main() {
    float past = vAt.x - clamp(vAt.x, 0.0, vAt.z);
    float near = max(0.0, 1.0 - length(vec2(past, vAt.y)) / vAt.w);
    float f = near * near;
    if (vThin > 0.5) { float a = clamp(vAt.x / max(vAt.z, 0.01), 0.0, 1.0); f *= 4.0 * a * (1.0 - a); }
    float heart = smoothstep(0.62, 0.9, near) * vCol.a;
    vec3 c = vCol.rgb * f + mix(vCol.rgb, vec3(max(vCol.r, max(vCol.g, vCol.b))), 0.85) * heart * 1.6;
    #ifdef USE_FOG
      c *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor = vec4(c, 0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Bolts {
  constructor(parent, count, { onTop = false } = {}) {
    this.count = count;
    this.n = 0;
    this.data = new Float32Array(count * FLOATS);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS).setUsage(THREE.DynamicDrawUsage);
    ['aFrom', 'aTo', 'aCol'].forEach((name, i) => geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: fogUniforms(), vertexShader: VERT, fragmentShader: FRAG, fog: true, side: THREE.DoubleSide, depthTest: !onTop, ...GLOW_BLEND,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    parent.add(this.mesh);
  }

  // Start this frame's lines over.
  begin() { this.n = 0; }

  line(ax, ay, az, bx, by, bz, width, r, g, b, white = 1, thin = 0) {
    if (this.n >= this.count) return;
    const o = this.n++ * FLOATS, d = this.data;
    d[o] = ax; d[o + 1] = ay; d[o + 2] = az; d[o + 3] = width;
    d[o + 4] = bx; d[o + 5] = by; d[o + 6] = bz; d[o + 7] = thin;
    d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = white;
  }
  glow(x, y, z, size, r, g, b, white = 0) { this.line(x, y, z, x, y, z, size, r, g, b, white); }

  end() {
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0 || !this.warm; // drawn once with nothing in it, to get the shader ready
    this.warm = true;
    if (!this.n) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.n * FLOATS);
    this.buffer.needsUpdate = true;
  }
}
