// The material kit: what everything in the game is made of. docs/art-direction.md says
// which to use where and what each costs. All the numbers are LOOK in src/config.js.
//
//   litMaterial()     big areas and scenery: light per corner, one reflection. Cheap.
//   carPaint() metal() chrome() rubber() cloth() leather() glass()   three's full
//                     physical materials, for things that are small on screen.
//   neon()            things that give off light.
//   weldedMaterial()  the bikes: one material, many surfaces, picked per corner.
//
// Ask for the same thing twice and you get the same material back, so nothing here is ever
// thrown away between races: use disposeMaterial() when clearing a group of meshes, and it
// leaves these alone. Nothing in this file touches the page until a texture is asked for,
// so it can be loaded by the tests.
import * as THREE from 'three';
import { LOOK } from '../config.js';
import { RIG } from './lighting.js';
import { leanLight } from './shade.js';

const kept = new Map();
// Make once, keep for good. Shaders are only compiled again if every material using them is
// thrown away, and compiling is what makes a phone stutter.
const keep = (m) => { m.userData.keep = true; return m; };
const shared = (key, make) => { let m = kept.get(key); if (!m) kept.set(key, (m = keep(make()))); return m; };
export function disposeMaterial(m) { if (m && !m.userData.keep) m.dispose(); }

let ids = 0;
const idOf = (t) => (t ? (t.userData.kitId ??= ++ids) : 0);
const keyOf = (kind, o) => kind + '|' + Object.entries(o).map(([k, v]) => `${k}:${v?.isTexture ? 't' + idOf(v) : v?.isColor ? v.r + ',' + v.g + ',' + v.b : v}`).join('|');

// ---------- Glow ----------
// A color brighter than white, for vertex colors or a material. 1 is as painted; the glow
// pass picks it up from about LOOK.BLOOM.THRESHOLD.
export const bright = (color, gain = LOOK.NEON.TRACK) => new THREE.Color(color).multiplyScalar(gain);
// Something lit from inside. With `vertexColors` the colors come from the mesh and `gain`
// makes them all brighter.
export const neon = ({ color = '#ffffff', gain = LOOK.NEON.TRACK, vertexColors = false, side = THREE.FrontSide, fog = true } = {}) =>
  shared(keyOf('neon', { color, gain, vertexColors, side, fog }), () => new THREE.MeshBasicMaterial({ color: bright(color, gain), vertexColors, side, fog }));

// ---------- Physical materials ----------
// `opts` can override any three.js property (map, normalMap, roughnessMap, side, ...).
// They take the sun, the lamp and the circuit's reflections by themselves.
const physical = (kind, base, opts) => {
  const o = { ...base, ...opts };
  return shared(keyOf(kind, o), () => (o.clearcoat ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o)));
};
const K = LOOK.KIT;
export const carPaint = (color = '#ffffff', opts = {}) => physical('paint', { color, roughness: K.paint.rough, metalness: K.paint.metal, clearcoat: K.paint.coat, clearcoatRoughness: LOOK.COAT_ROUGH }, opts);
export const metal = (color = '#9aa0b0', opts = {}) => physical('metal', { color, roughness: K.metal.rough, metalness: 1 }, opts);
export const chrome = (color = '#e8ecf4', opts = {}) => physical('chrome', { color, roughness: K.chrome.rough, metalness: 1 }, opts);
export const rubber = (color = '#101014', opts = {}) => physical('rubber', { color, roughness: K.rubber.rough, metalness: 0 }, opts);
export const cloth = (color = '#303040', opts = {}) => physical('cloth', { color, roughness: K.cloth.rough, metalness: 0 }, opts);
export const leather = (color = '#201820', opts = {}) => physical('leather', { color, roughness: K.leather.rough, metalness: 0 }, opts);
// See-through, but with a full-strength reflection. Not three's `transmission`, which
// draws the whole scene again.
export const glass = (color = '#ffffff', opts = {}) => physical('glass', { color, roughness: K.glass.rough, metalness: 0, transparent: true, opacity: K.glass.opacity, depthWrite: false }, opts);

// ---------- Cheap light for large areas ----------
// The sun, sky, ground and lamp are worked out at each corner of the mesh and one look at
// the sky's reflection is taken per pixel, so it costs little more than no light at all.
// Fit for the deck, the hull, gates, buildings, rocks. The mesh needs normals, and enough
// corners for the light to change across it (a big flat box is fine, it doesn't).
//
//   map, color, vertexColors, side, transparent, opacity, fog   as in three.js. BackSide
//             turns the normals round by itself; a DoubleSide mesh is lit from its front.
//   gloss     0 dry to 1 a sheet of water. 0 (or left out) skips the reflection altogether.
//   glossMap  true: the map's alpha says how glossy each spot is, times `gloss`
//             (see glossyTexture below). Costs nothing: no second texture is read.
//   metal     0 paint or stone, whose reflection is clear, to 1 bare metal, which colors it.
//   glowMap   a texture (laid out like `map`) of what gives off light: windows, lava,
//             lamps. `glow` is its strength, brighter than white past 1.
export function litMaterial({ gloss = 0, glossMap = false, metal = 0, glowMap = null, glow = 2, ...opts } = {}) {
  return shared(keyOf('lit', { gloss, glossMap, metal, glowMap, glow, ...opts }), () => {
    const m = new THREE.MeshBasicMaterial(opts);
    const u = { uGloss: { value: gloss }, uMetal: { value: metal }, uGlowMap: { value: glowMap }, uGlow: { value: glow }, uEdge: { value: new THREE.Vector2(LOOK.DECK.FACING, LOOK.DECK.EDGE) } };
    if (glowMap) glowMap.anisotropy = 2; // lamps are soft and bright: they need no more, and it is half the price of 8
    m.defines = {};
    if (gloss > 0) m.defines.LIT_REFLECT = '';
    if (glossMap) m.defines.LIT_GLOSS_MAP = '';
    if (glowMap) m.defines.LIT_GLOW = '';
    m.userData.u = u;
    m.onBeforeCompile = litShader;
    return m;
  });
}

const RIG_GLSL = 'uniform vec3 uRigSun, uRigSunCol, uRigFill, uRigFillCol, uRigSky, uRigGround;';
function litShader(shader) {
  Object.assign(shader.uniforms, RIG, this.userData.u);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      ${RIG_GLSL}
      varying vec3 vLight;
      #ifdef LIT_REFLECT
        varying vec3 vFacing, vToEye;
      #endif`)
    .replace('#include <fog_vertex>', `#include <fog_vertex>
      vec3 facing = normal;
      vec4 spot = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        facing = mat3(instanceMatrix) * facing;
        spot = instanceMatrix * spot;
      #endif
      facing = normalize(mat3(modelMatrix) * facing);
      #ifdef FLIP_SIDED
        facing = -facing;
      #endif
      vLight = mix(uRigGround, uRigSky, facing.y * 0.5 + 0.5)
        + uRigSunCol * max(0.0, dot(facing, uRigSun)) + uRigFillCol * max(0.0, dot(facing, uRigFill));
      #ifdef LIT_REFLECT
        vFacing = facing;
        vToEye = cameraPosition - (modelMatrix * spot).xyz;
      #endif`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vLight;
      #ifdef LIT_REFLECT
        varying vec3 vFacing, vToEye;
        uniform samplerCube uRigEnv;
        uniform vec3 uRigSky, uRigGround;
        uniform float uRigEnvLod, uRigEnvPower, uRigReflect, uGloss, uMetal;
        uniform vec2 uEdge;
      #endif
      #ifdef LIT_GLOW
        uniform sampler2D uGlowMap;
        uniform float uGlow;
      #endif`)
    .replace('#include <envmap_fragment>', `
      outgoingLight *= vLight;
      #ifdef LIT_REFLECT
        float gloss = uGloss;
        #if defined(LIT_GLOSS_MAP) && defined(USE_MAP)
          gloss *= sampledDiffuseColor.a;
        #endif
        vec3 eye = normalize(vToEye), face = normalize(vFacing), bounce = reflect(-eye, face);
        float rim = 1.0 - clamp(dot(eye, face), 0.0, 1.0);
        float share = mix(uEdge.x, uEdge.y, rim * rim * rim) * gloss;
        #if defined(USE_MAP) && !defined(LIT_GLOSS_MAP)
          // Nothing says where it is wet, so the light parts of the picture shine more: it
          // breaks the reflection up along the grain.
          share *= min(1.0, 0.4 + 2.5 * sampledDiffuseColor.g);
        #endif
        vec3 seen;
        if (uRigReflect > 0.5) {
          float rough = 1.0 - gloss;
          seen = textureLod(uRigEnv, bounce, uRigEnvLod * rough * (2.0 - rough)).rgb * uRigEnvPower;
        } else {
          seen = mix(uRigGround, uRigSky, bounce.y * 0.5 + 0.5) * 0.5; // reflections given up for speed
        }
        outgoingLight = mix(outgoingLight + seen * share, outgoingLight * 0.35 + seen * diffuseColor.rgb * 1.6, uMetal);
      #endif
      #ifdef LIT_GLOW
        outgoingLight += texture2D(uGlowMap, vMapUv).rgb * uGlow;
      #endif`);
}

// The riding surface: a glossy litMaterial seen from the inside of the pipe.
export const deck = (map, opts = {}) => litMaterial({ map, vertexColors: true, side: THREE.BackSide, gloss: LOOK.DECK.GLOSS, ...opts });

// ---------- Many surfaces in one draw ----------
// A bike is welded into one mesh. Each corner says which surface it wears (`surf`, a row of
// WELD_SURFACES) and how it is colored (`color`); a small table on the material says how
// rough, metallic, lacquered and patterned each surface is, so a change of finish is a
// change of numbers. `uv` is in meters. `detail` is a stack of grey patterns, 0.5 meaning
// "as painted"; a darker spot is also rougher. Its second channel is height, which bends the
// light under the lacquer (`relief`, in meters). `flop` is a second color the bodywork turns
// to where it curves away from the eye, as pearl and candy paint do.
export const WELD_SURFACES = ['body', 'metal', 'soft', 'chrome', 'rubber', 'leather', 'visor', 'matte'];

export function weldedMaterial(detail) {
  // `clearcoat` only has to be on: the table says how much each surface has.
  const m = keep(new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: LOOK.COAT_ROUGH }));
  m.userData.u = {
    uDetail: { value: detail },
    uSurf: { value: WELD_SURFACES.map(() => new THREE.Vector4(0.5, 0, 0, 0)) },     // rough, metal, coat, grain
    uPattern: { value: WELD_SURFACES.map(() => new THREE.Vector3(0, 1, 0)) },        // which pattern, tiles per meter, relief
    uFlop: { value: new THREE.Vector4(1, 1, 1, 0) },                                 // color and strength
  };
  WELD_SURFACES.forEach((name) => dressSurface(m, name, LOOK.SURFACES[name]));
  m.onBeforeCompile = weldedShader; // the same for every bike, so they all share one program
  return m;
}

// Change how one surface of a welded material looks: any of { rough, metal, coat, grain,
// layer (which pattern), tile (meters across one), relief (meters), flop ([color, strength],
// 'body' only) }. What is left out stays as it was.
const flopColor = new THREE.Color();
export function dressSurface(m, name, { rough, metal: met, coat, grain, layer, tile, relief, flop } = {}) {
  const i = WELD_SURFACES.indexOf(name), s = m.userData.u.uSurf.value[i], p = m.userData.u.uPattern.value[i];
  s.set(rough ?? s.x, met ?? s.y, coat ?? s.z, grain ?? s.w);
  p.set(layer ?? p.x, tile ? 1 / tile : p.y, relief ?? p.z);
  if (flop && i === 0) { flopColor.set(flop[0]); m.userData.u.uFlop.value.set(flopColor.r, flopColor.g, flopColor.b, flop[1]); }
}

function weldedShader(shader) {
  Object.assign(shader.uniforms, this.userData.u);
  const n = WELD_SURFACES.length;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float surf;\nflat varying float vSurf;\nvarying vec2 vMeters;')
    .replace('#include <color_vertex>', '#include <color_vertex>\nvSurf = surf;\nvMeters = uv;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      flat varying float vSurf;
      varying vec2 vMeters;
      uniform sampler2DArray uDetail;
      uniform vec4 uSurf[${n}];
      uniform vec3 uPattern[${n}];
      uniform vec4 uFlop;`)
    .replace('#include <map_fragment>', `
      int si = int(vSurf + 0.5);
      vec4 skin = uSurf[si];
      vec2 weave = texture(uDetail, vec3(vMeters * uPattern[si].y, uPattern[si].x)).rg;
      float tone = mix(1.0, weave.r * 2.0, skin.w);
      diffuseColor.rgb *= tone;`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(skin.x * (2.0 - tone), 0.03, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = skin.y;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        // Bumps from the pattern's height. The lacquer on top (clearcoat) stays smooth.
        float high = weave.g * uPattern[si].z;
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
        float det = dot(px, r1) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * (dFdx(high) * r1 + dFdy(high) * r2) + normal * 1e-9);
        if (si == 0) {
          float turned = 1.0 - clamp(dot(nonPerturbedNormal, normalize(vViewPosition)), 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, uFlop.rgb * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), uFlop.a * turned);
        }
      }`);
  leanLight(shader, { coat: 'skin.z', blur: 'skin.x' });
}

// ---------- Textures drawn in code ----------
// These need a page to draw on: call them while building a scene, never at the top of a file.
const canvasOf = (size, draw) => {
  const c = document.createElement('canvas');
  c.width = size[0]; c.height = size[1];
  const g = c.getContext('2d', { willReadFrequently: true });
  draw(g, size[0], size[1]);
  return g.getImageData(0, 0, size[0], size[1]).data;
};
const textures = new Map();
const once = (key, make) => { let t = textures.get(key); if (!t) textures.set(key, (t = make())); return t; };
const tiling = (data, w, h, srgb, repeat) => {
  const t = new THREE.DataTexture(data, w, h);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
};
// A canvas's first row is its top; a texture's is its bottom.
const flip = (src, w, h) => { const out = new Uint8Array(src.length), row = w * 4; for (let y = 0; y < h; y++) out.set(src.subarray(y * row, (y + 1) * row), (h - 1 - y) * row); return out; };

// A color texture with "how glossy" (grey, white is wet) tucked into its alpha, for
// litMaterial's `glossMap`. Both are drawn on a w x h canvas by the functions given. Drawn
// apart because a canvas throws away the color under anything see-through.
// `key` names it: the same key gives the same texture back.
export const glossyTexture = (key, w, h, drawColor, drawGloss) => once('glossy|' + key, () => {
  const a = flip(canvasOf([w, h], drawColor), w, h), b = flip(canvasOf([w, h], drawGloss), w, h);
  for (let i = 0; i < a.length; i += 4) a[i + 3] = b[i];
  return tiling(a, w, h, true, true);
});

// Bumps and roughness from one grey height picture (white is high), for the physical
// materials: { normalMap, roughnessMap }, to be spread into their options. `depth` is how
// steep the bumps are; `rough` is [roughness of the high spots, of the low ones], and
// multiplies the material's own. 256 is plenty for anything smaller than a wall.
export const reliefMaps = (key, w, h, drawHeight, { depth = 2, rough = [0.7, 1] } = {}) => once('relief|' + key, () => {
  const src = flip(canvasOf([w, h], drawHeight), w, h), nor = new Uint8Array(w * h * 4), rgh = new Uint8Array(w * h * 4);
  const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * depth, dy = (at(x, y - 1) - at(x, y + 1)) * depth, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    nor.set([(dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], i);
    const r = (rough[1] + (rough[0] - rough[1]) * at(x, y)) * 255;
    rgh.set([r, r, r, 255], i); // three reads the green channel
  }
  return { normalMap: tiling(nor, w, h, false, true), roughnessMap: tiling(rgh, w, h, false, true) };
});
