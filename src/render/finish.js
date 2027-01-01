// The last two passes over the picture: the glow round bright things, and the finish
// (tone mapping, a little grading, and the step to the screen's own colors).
//
// Both of three's own passes work, but the glow is added to the big smoothed picture,
// which then has to be smoothed down a second time. Here the glow is only worked out, and
// the finish adds it in as it goes: one full-screen draw instead of three.
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { LOOK } from '../config.js';

const VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// One pixel of the scene can come out wrong: not a number at all, less than no light, or
// brighter than anything painted (a sliver of a triangle will do it). Left alone the glow
// blurs it over the whole picture, which goes black for a frame. So it is held to black, or
// to the brightest there is, before anything is worked out from it.
const SANE = 'vec3 sane(vec3 c) { return isnan(c.r + c.g + c.b) ? vec3(0.0) : clamp(c, 0.0, 512.0); }';

export class Bloom extends UnrealBloomPass {
  constructor(scale) {
    super(new THREE.Vector2(256, 256), 1, LOOK.BLOOM.RADIUS, LOOK.BLOOM.THRESHOLD);
    this.scale = scale;
    this.materialHighPassFilter.dispose();
    // What is bright enough to glow. Judged by the strongest channel, not by how bright it
    // looks to the eye, or pure red and blue neon would hardly glow at all. Four taps cover
    // every pixel of the big picture, so thin lines don't sparkle as they move.
    this.highPassUniforms = {
      tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() },
      luminosityThreshold: { value: 0 }, uKnee: { value: LOOK.BLOOM.KNEE },
    };
    this.materialHighPassFilter = new THREE.ShaderMaterial({
      uniforms: this.highPassUniforms, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float luminosityThreshold, uKnee;
        ${SANE}
        void main() {
          vec3 c = sane(texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, -1.0)).rgb) + sane(texture2D(tDiffuse, vUv + uTexel * vec2(1.0, -1.0)).rgb)
                 + sane(texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, 1.0)).rgb) + sane(texture2D(tDiffuse, vUv + uTexel * vec2(1.0, 1.0)).rgb);
          c = min(c * 0.25, vec3(8.0)); // one white-hot pixel can't light up the whole screen
          float v = max(c.r, max(c.g, c.b));
          gl_FragColor = vec4(c * smoothstep(luminosityThreshold, luminosityThreshold + uKnee, v), 1.0);
        }`,
    });
  }

  // The glow, ready to be added to the picture.
  get texture() { return this.renderTargetsHorizontal[0].texture; }

  setSize(w, h) {
    this.highPassUniforms.uTexel.value.set(1 / w, 1 / h);
    super.setSize(Math.max(64, Math.round(w * this.scale)), Math.max(64, Math.round(h * this.scale)));
  }

  // As three's, up to adding the glow to the picture: Finish does that.
  render(renderer, writeBuffer, readBuffer) {
    const draw = (material, target) => { this._fsQuad.material = material; renderer.setRenderTarget(target); this._fsQuad.render(renderer); };
    const clear = renderer.autoClear;
    renderer.autoClear = false; // every pixel is about to be drawn over
    this.highPassUniforms.tDiffuse.value = readBuffer.texture;
    this.highPassUniforms.luminosityThreshold.value = this.threshold;
    draw(this.materialHighPassFilter, this.renderTargetBright);
    let from = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const u = this.separableBlurMaterials[i].uniforms;
      u.colorTexture.value = from.texture;
      u.direction.value = UnrealBloomPass.BlurDirectionX;
      draw(this.separableBlurMaterials[i], this.renderTargetsHorizontal[i]);
      u.colorTexture.value = this.renderTargetsHorizontal[i].texture;
      u.direction.value = UnrealBloomPass.BlurDirectionY;
      draw(this.separableBlurMaterials[i], this.renderTargetsVertical[i]);
      from = this.renderTargetsVertical[i];
    }
    const c = this.compositeMaterial.uniforms;
    c.bloomStrength.value = this.strength;
    c.bloomRadius.value = this.radius;
    draw(this.compositeMaterial, this.renderTargetsHorizontal[0]);
    renderer.autoClear = clear;
  }
}

// How light past white is folded back into the screen's range. Ours leaves everything up to
// about three quarters of white exactly as painted and only bends what is brighter, toward
// white, so colors stay as saturated as they were chosen. (Three's own "neutral" is the same
// but takes a little off the darkest tones, which turns our night scenes to mud.) Put where
// three keeps its spare curve, so a renderer without these passes (the turntable) has it too.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float peak = max( color.r, max( color.g, color.b ) );
    if ( peak < 0.76 ) return color;
    float d = 0.24, top = 1.0 - d * d / ( peak + d - 0.76 );
    return mix( color * ( top / peak ), vec3( top ), 1.0 - 1.0 / ( 0.15 * ( peak - top ) + 1.0 ) );
  }`,
);
const TONES = { vivid: 'CustomToneMapping', neutral: 'NeutralToneMapping', aces: 'ACESFilmicToneMapping', agx: 'AgXToneMapping' };
// The same, as three names them for a renderer.
export const TONE_OF = { vivid: THREE.CustomToneMapping, neutral: THREE.NeutralToneMapping, aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping };

export class Finish extends Pass {
  constructor(bloom, look = LOOK.FINISH) {
    super();
    this.bloom = bloom;
    this.exposure = 1; // set by the circuit
    this.uniforms = {
      tScene: { value: null }, tGlow: { value: null }, uGlow: { value: 0 }, toneMappingExposure: { value: 1 },
      uContrast: { value: look.CONTRAST }, uSaturation: { value: look.SATURATION }, uVignette: { value: look.VIGNETTE },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false,
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D tScene, tGlow; uniform float uGlow, uContrast, uSaturation, uVignette;
        #include <tonemapping_pars_fragment>
        ${SANE}
        void main() {
          vec3 c = sane(texture2D(tScene, vUv).rgb);
          if (uGlow > 0.0) c += sane(texture2D(tGlow, vUv).rgb);
          vec2 q = vUv - 0.5;
          c *= 1.0 - uVignette * smoothstep(0.12, 0.6, dot(q, q) * 1.2);
          c = ${TONES[look.TONE] || TONES.vivid}(max(c, vec3(0.0)));
          c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uSaturation), vec3(0.0));
          c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
          c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
          // A grain finer than the screen's steps, so dark skies don't show bands.
          c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.uniforms;
    u.tScene.value = readBuffer.texture;
    u.tGlow.value = this.bloom.texture;
    u.uGlow.value = this.bloom.enabled ? 1 : 0;
    u.toneMappingExposure.value = this.exposure;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() { this.material.dispose(); this.quad.dispose(); }
}
