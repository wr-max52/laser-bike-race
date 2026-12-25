// The room the garage bike stands in: a polished dark floor and a wall of tall lamps behind
// it. Two plain quads. The floor works out what it mirrors of the wall for itself, and is
// see-through where it should mirror the bike, which preview.js draws upside down under it.
import * as THREE from 'three';
import { LOOK } from '../config.js';

const S = LOOK.STUDIO;

// The wall, by where on it you look, in meters: panels, lamps between them, and a line of the
// bike's color along the foot. `soft` blurs it for the floor, which is not a perfect mirror.
const WALL = `
  uniform vec3 uColor;
  vec3 wall(vec2 p, float soft) {
    float pitch = 2.3, near = abs(fract(p.x / pitch) - 0.5) * pitch, d = near;
    float edge = exp(-p.x * p.x * 0.045);
    vec3 c = mix(vec3(0.006, 0.007, 0.016), vec3(0.03, 0.034, 0.068), edge) * (0.45 + 0.75 * exp(-pow(p.y - 2.2, 2.0) * 0.22));
    // The seam between two panels, and the lamp set in the middle of each.
    c *= 1.0 - 0.55 * smoothstep(0.03 + soft, 0.0, pitch * 0.5 - near);
    float tall = smoothstep(0.35 - soft, 0.5 + soft, p.y) * smoothstep(3.1 + soft, 2.7 - soft, p.y);
    float tube = 1.0 - smoothstep(0.035, 0.055 + soft, d);
    c += (vec3(0.75, 0.82, 1.0) * tube / (1.0 + soft * 9.0) + mix(vec3(0.16, 0.2, 0.42), uColor * 0.4, 0.35) * exp(-d * 4.0) * 0.32) * tall * (0.3 + 0.7 * edge);
    c += uColor * (exp(-abs(p.y - 0.12) * 34.0 / (1.0 + soft * 10.0)) * 0.8 + exp(-max(p.y, 0.0) * 1.7) * 0.07);
    return c;
  }`;
const END = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

export class Showroom {
  constructor() {
    this.color = new THREE.Color('#ffffff');
    this.at = { value: new THREE.Vector4(0, 0, 1, 1) }; // the bike: x, cos and sin of its turn, 1 if it is there
    this.group = new THREE.Group();
    const uColor = { value: this.color };
    const quad = (w, h, uniforms, fragmentShader, opts) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
        uniforms: { uColor, ...uniforms }, fragmentShader, depthWrite: false, ...opts,
        vertexShader: `varying vec3 vAt; void main() { vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }`,
      }));
      this.group.add(m);
      return m;
    };
    const back = quad(40, 12, {}, `varying vec3 vAt; ${WALL}
      void main() { gl_FragColor = vec4(wall(vAt.xy, 0.0), 1.0); ${END} }`);
    back.position.set(0, 6, -S.WALL);
    back.renderOrder = -2;
    const floor = quad(40, 30, { uAt: this.at }, `varying vec3 vAt; uniform vec4 uAt; ${WALL}
      void main() {
        vec3 look = normalize(vAt - cameraPosition);
        float slope = 1.0 - abs(look.y), fresnel = 0.16 + 0.84 * pow(slope, 5.0);
        float far = (vAt.z + ${S.WALL.toFixed(1)}) / max(0.05, -look.z);
        vec3 c = vec3(0.012, 0.013, 0.024) + wall(vec2(vAt.x + look.x * far, -look.y * far), 0.06 + far * 0.012) * fresnel * 0.9;
        // The bike's own frame on the floor: across it and along it.
        vec2 p = vAt.xz - vec2(uAt.x, 0.0);
        float r = length(p), px = fwidth(r);
        vec2 q = vec2(p.x * uAt.y - p.y * uAt.z, p.x * uAt.z + p.y * uAt.y);
        // Its light on the floor, the shade under it, and the ring set round it.
        c += uColor * exp(-r * r * 0.5) * 0.09 * uAt.w;
        float shade = uAt.w * exp(-(q.x * q.x * 9.0 + pow(max(abs(q.y) - 0.7, 0.0), 2.0) * 8.0));
        c *= 1.0 - 0.8 * shade;
        float d = abs(r - ${S.PAD.toFixed(2)}), ring = 1.0 - smoothstep(0.018, 0.022 + px, d);
        float turn = atan(q.y, q.x) / 6.2832 * 72.0, marks = smoothstep(0.32, 0.4, abs(fract(turn) - 0.5)) * (1.0 - smoothstep(0.04, 0.045 + px, abs(r - ${(S.PAD - 0.13).toFixed(2)})));
        c += uColor * (ring * 1.1 + exp(-d * 9.0) * 0.1 + marks * 0.14);
        float clear = ${S.MIRROR.toFixed(2)} * (0.55 + fresnel) * smoothstep(3.2, 1.2, r) * (1.0 - ring);
        gl_FragColor = vec4(c, 1.0 - clear);
        ${END}
      }`, { transparent: true });
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 15 - S.WALL;
    floor.renderOrder = -1;
  }

  // Where the bike stands, how far it has turned, and whether it is there.
  place(x, angle, there) { this.at.value.set(x, Math.cos(angle), Math.sin(angle), there); }
}
