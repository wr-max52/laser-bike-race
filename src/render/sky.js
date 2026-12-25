// The sky of each circuit: everything too far away to ever get closer. It travels with the
// camera and is drawn after everything solid.
//
//   the dome    gas, cloud, sea, streets or lava: painted once onto a cube by a shader
//               (skyglsl.js) and looked up from then on, with the sun drawn live on top
//   the stars   one draw of soft dots that twinkle, blink or fly
//   the cards   planets, moons, a volcano: a sheet painted once, all in one draw
//   and one far solid thing: the habitat wheel, or a skyline
//
// Also the air: what far things fade into, for every material in the game (HAZE).
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { LOOK } from '../config.js';
import { mulberry32 } from '../sim/rng.js';
import { skyShader, cardShader, HAZE_UNIFORMS, HAZE_FN } from './skyglsl.js';
import { litMaterial } from './materials.js';
import { stationTextures, wheelGeometry, skylineGeometry, skylineTexture } from './landmarks.js';

const S = LOOK.SKY;
const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

// ---------- The air ----------
// Three's fog is one color whichever way you look, so towers far off stood in front of the
// sky as flat cut-outs. Ours takes the color of the sky behind: see hazeAt in skyglsl.js.
// The numbers are shared by every material: three copies a shader's uniforms for each one,
// but hands plain typed arrays on as they are. It also goes by true distance, not depth, so
// things don't clear as they slide to the edge of the screen.
const HAZE = {
  uHazeUp: { value: new Float32Array(3) }, uHazeDown: { value: new Float32Array(3) },
  uHazeSun: { value: new Float32Array(3) }, uHazeDir: { value: new Float32Array(4) },
};
Object.assign(THREE.UniformsLib.fog, HAZE);
for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms?.fogColor) Object.assign(lib.uniforms, HAZE);
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n  varying vec3 vFogRay;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n  vFogRay = mvPosition.xyz * mat3(viewMatrix);\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogNear, fogFar;
  varying vec3 vFogRay;
  ${HAZE_UNIFORMS}${HAZE_FN}
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float fogAway = length(vFogRay), fogFactor = smoothstep(fogNear, fogFar, fogAway);
  if (fogFactor > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeAt(fogColor, vFogRay / fogAway), fogFactor);
#endif`;

const lin = (hex, gain = 1) => new THREE.Color(hex).multiplyScalar(gain);

function setHaze(theme, sunDir) {
  const level = lin(theme.fog[0]), { up, down, sun } = theme.sky.haze;
  const put = (u, c) => u.value.set([c.r, c.g, c.b]);
  // Straight up and down are stored as the difference from the horizon.
  const less = (hex) => { const c = lin(hex); return { r: c.r - level.r, g: c.g - level.g, b: c.b - level.b }; };
  put(HAZE.uHazeUp, less(up)); put(HAZE.uHazeDown, less(down));
  put(HAZE.uHazeSun, lin(sun[0], sun[1]));
  HAZE.uHazeDir.value.set([sunDir.x, sunDir.y, sunDir.z, sun[2]]);
}

// ---------- Painting it, once ----------
// Runs a shader over a texture without disturbing the drawing that is going on.
function paint(renderer, target, material, faces, each) {
  const was = [renderer.getRenderTarget(), renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel()], clear = renderer.autoClear;
  const quad = new FullScreenQuad(material);
  renderer.autoClear = false;
  for (let i = 0; i < faces; i++) { each(i); renderer.setRenderTarget(target, target.isWebGLCubeRenderTarget ? i : 0); quad.render(renderer); }
  renderer.autoClear = clear;
  renderer.setRenderTarget(...was);
  quad.dispose();
  material.dispose(); // used once: don't keep the program
}
const VERT = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const painter = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });

// ---------- The dome ----------
const DOME_VERT = 'varying vec3 vDir;\nvoid main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const DOME_FRAG = `
  varying vec3 vDir;
  uniform samplerCube uSky;
  uniform vec3 uSun, uSunCol, uGlowCol, uShimmer;
  uniform vec4 uSunLook;     // radius, brightness, brightness of the glow, how tight the glow is
  uniform vec2 uDrift, uBeat; // how far the clouds have moved; the shimmer's time and strength
  void main() {
    vec3 d = normalize(vDir), q = d;
    q.xz += uDrift * smoothstep(0.02, 0.6, d.y);
    vec4 s = textureCube(uSky, q);
    vec3 c = s.rgb * s.rgb;
    float high = smoothstep(0.0, 0.02, d.y), clear = mix(1.0, s.a, high);
    float off = length(d - uSun);
    #ifdef SUN_DISC
      c = mix(c, uSunCol * uSunLook.y, smoothstep(uSunLook.x + 0.0012, uSunLook.x - 0.0012, off) * clear);
    #endif
    c += uGlowCol * (uSunLook.z * exp2(-off * uSunLook.w) + 0.16 * uSunLook.z * exp2(-off * uSunLook.w * 0.3)) * (0.35 + 0.65 * clear);
    #ifdef SUN_RAYS
      if (off < 0.9) {
        // The star a lens makes of a hard white sun.
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uSun)), top = cross(uSun, side);
        vec2 a = abs(vec2(dot(d, side), dot(d, top))), b = abs(vec2(a.x + a.y, a.x - a.y)) * 0.7071;
        float ray = exp2(-a.x * 180.0 - a.y * 7.0) + exp2(-a.y * 260.0 - a.x * 4.5) + 0.4 * exp2(-b.y * 240.0 - b.x * 10.0);
        c += uGlowCol * ray * uSunLook.z * smoothstep(0.9, 0.2, off) * step(0.0, dot(d, uSun));
      }
    #endif
    #ifdef SHIMMER
      c += uShimmer * s.a * smoothstep(-0.006, -0.03, d.y) * uBeat.y * (0.5 + 0.5 * sin(s.a * 40.0 + d.x * 90.0 + uBeat.x));
    #endif
    gl_FragColor = vec4(c, 1.0);
  }`;

function makeDome(theme, sunDir, paintUniforms, cards) {
  const { kind, sun, drift = 0, shimmer } = theme.sky;
  const size = PHONE ? S.CUBE_PHONE : S.CUBE;
  const cube = new THREE.WebGLCubeRenderTarget(size, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const m = new THREE.ShaderMaterial({
    vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, side: THREE.BackSide, depthWrite: false,
    defines: { ...(sun.size > 0 && { SUN_DISC: '' }), ...(sun.rays && { SUN_RAYS: '' }), ...(shimmer && { SHIMMER: '' }) },
    uniforms: {
      uSky: { value: cube.texture }, uSun: { value: sunDir }, uSunCol: { value: lin(sun.color) }, uGlowCol: { value: lin(sun.glowColor ?? sun.color) },
      uSunLook: { value: new THREE.Vector4(sun.size, sun.gain, sun.glow, sun.tight) },
      uDrift: { value: new THREE.Vector2() }, uBeat: { value: new THREE.Vector2(0, shimmer?.[1] ?? 0) }, uShimmer: { value: lin(shimmer?.[0] ?? '#000') },
    },
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1100, 1100, 1100), m);
  mesh.renderOrder = 1;
  let painted = false;
  mesh.onBeforeRender = (renderer) => {
    if (painted) return;
    painted = true;
    const p = painter(skyShader(kind), { ...paintUniforms, uFace: { value: 0 }, uSize: { value: size } });
    paint(renderer, cube, p, 6, (i) => { p.uniforms.uFace.value = i; });
    cards?.paint(renderer);
  };
  m.addEventListener('dispose', () => cube.dispose());
  const tick = (time) => {
    const u = m.uniforms;
    u.uDrift.value.set(Math.sin(time * S.DRIFT_RATE), Math.sin(time * S.DRIFT_RATE * 0.7 + 1)).multiplyScalar(drift);
    u.uBeat.value.x = (time * S.SHIMMER_RATE) % (Math.PI * 2);
  };
  return { mesh, tick };
}

// ---------- The stars ----------
// `how` says how each one behaves: its size, where in its beat it is, `blink` from 0 steady
// to 1 on and off, and `fly`, radians a second round the horizon (aircraft).
const STAR_VERT = `
  attribute vec3 color;
  attribute vec4 how;       // size, phase, blink, fly
  uniform float uTime, uPx;
  varying vec3 vCol;
  void main() {
    float a = how.w * uTime, c = cos(a), s = sin(a);
    vec3 at = vec3(c * position.x - s * position.z, position.y, s * position.x + c * position.z);
    float beat = 0.5 + 0.5 * sin(uTime * (1.3 + how.y) + how.y * 40.0);
    vCol = color * mix(1.0, how.z > 0.6 ? smoothstep(0.55, 0.75, beat) : beat, how.z);
    gl_PointSize = how.x * uPx;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
  }`;
const STAR_FRAG = `
  varying vec3 vCol;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = dot(p, p);
    gl_FragColor = vec4(vCol * (exp2(-r * 5.0) - 0.03) * step(r, 1.0), 1.0);
  }`;

const pointSize = (u) => (renderer) => {
  const t = renderer.getRenderTarget(), h = t ? t.height : renderer.domElement.height;
  u.uPx.value = Math.max(0.6, h / 720);
};

function makeStars({ count, minY = -1, tints, flights, flightTints }) {
  const rand = mulberry32(99), pos = [], col = [], how = [], cols = tints.map((c) => lin(c)), v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    do v.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1); while (v.lengthSq() > 1 || v.lengthSq() < 0.01 || v.y / v.length() < minY);
    v.normalize().multiplyScalar(500);
    // Few bright ones, very many faint.
    const big = Math.pow(rand(), 14), c = cols[Math.floor(rand() * cols.length)], b = (0.16 + 0.5 * rand() * rand() + 2.2 * big) * Math.min(1, (v.y / 500 - minY) * 5 + 0.1);
    pos.push(v.x, v.y, v.z); col.push(c.r * b, c.g * b, c.b * b);
    how.push(2.4 + rand() * 1.3 + 5.5 * big, rand(), 0.15 + 0.4 * rand(), 0);
  }
  // Air traffic: lanes of lights crossing the sky at different heights.
  const ft = (flightTints || []).map((c) => lin(c));
  for (let lane = 0; lane < (flights || 0); lane++) {
    const y = 0.05 + 0.34 * rand(), from = rand() * 6.28, dir = rand() < 0.5 ? -1 : 1, spd = dir * (0.006 + 0.012 * rand()), n = 14 + Math.floor(rand() * 18), c = ft[lane % ft.length];
    for (let i = 0; i < n; i++) {
      const a = from + i * (0.035 + 0.02 * rand()), up = y + 0.10 * Math.sin(a * 1.0 + lane), k = 480 / Math.hypot(1, up);
      pos.push(Math.cos(a) * k, up * k, Math.sin(a) * k); col.push(c.r, c.g, c.b);
      how.push(3 + 2 * rand(), rand(), rand() < 0.25 ? 1 : 0.1, spd);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('how', new THREE.Float32BufferAttribute(how, 4));
  const uniforms = { uTime: { value: 0 }, uPx: { value: 1 } };
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, uniforms, blending: THREE.AdditiveBlending, depthWrite: false }));
  pts.renderOrder = 2;
  pts.frustumCulled = false;
  pts.onBeforeRender = pointSize(uniforms);
  return { mesh: pts, tick: (time) => { uniforms.uTime.value = time % 5000; } };
}

// Embers (or dust): a box of drifting specks round the camera. One that leaves by one side
// comes back in at the other, so they stream past at the speed you ride without end.
const EMBER_VERT = `
  attribute vec4 seed;
  uniform float uTime, uPx, uBox;
  uniform vec3 uRise;
  varying float vHeat;
  void main() {
    vec3 at = seed.xyz * uBox + uRise * uTime * (0.5 + seed.w)
      + vec3(sin(uTime * 0.7 + seed.w * 50.0), 0.0, cos(uTime * 0.6 + seed.w * 70.0)) * 2.5;
    at = mod(at - cameraPosition, uBox) - uBox * 0.5;
    float away = length(at);
    vHeat = smoothstep(uBox * 0.5, uBox * 0.3, away) * smoothstep(3.0, 9.0, away) * (0.5 + 0.5 * sin(uTime * (2.0 + 5.0 * seed.w) + seed.w * 90.0));
    gl_PointSize = clamp((1.0 + 2.0 * seed.w * seed.w) * 110.0 / away, 2.5, 10.0) * uPx;
    gl_Position = projectionMatrix * viewMatrix * vec4(at + cameraPosition, 1.0);
  }`;
const EMBER_FRAG = `
  varying float vHeat;
  uniform vec3 uCool, uHot;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    gl_FragColor = vec4(mix(uCool, uHot, vHeat) * vHeat * exp2(-dot(p, p) * 5.0), 1.0);
  }`;
function makeEmbers({ count, box, rise, cool, hot }) {
  const rand = mulberry32(7), geo = new THREE.BufferGeometry();
  geo.setAttribute('seed', new THREE.Float32BufferAttribute(Array.from({ length: count * 4 }, rand), 4));
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const uniforms = { uTime: { value: 0 }, uPx: { value: 1 }, uBox: { value: box }, uRise: { value: new THREE.Vector3(...rise) }, uCool: { value: lin(...cool) }, uHot: { value: lin(...hot) } };
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: EMBER_VERT, fragmentShader: EMBER_FRAG, uniforms, blending: THREE.AdditiveBlending, depthWrite: false }));
  pts.renderOrder = 5;
  pts.frustumCulled = false;
  pts.onBeforeRender = pointSize(uniforms);
  return { mesh: pts, tick: (time) => { uniforms.uTime.value = time % 3000; } };
}

// ---------- The cards ----------
// Laid out on one sheet. `at` is the way to look for it, `wide` how many degrees across it
// is; `rect` is its place on the sheet: x, y, width, height, in shares of it.
function makeCards(theme, sunDir, paintUniforms) {
  const { kind, cards } = theme.sky;
  if (!cards?.length) return null;
  const size = PHONE ? S.SHEET_PHONE : S.SHEET;
  const tall = Math.max(...cards.map(({ rect: [, y,, h] }) => y + h));
  const sheet = new THREE.WebGLRenderTarget(size, Math.round(size * tall), { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const pos = [], uv = [], idx = [], bases = [];
  cards.forEach(({ at, wide, rect: [x, y, w, h] }, i) => {
    const out = new THREE.Vector3(...at).normalize(), right = new THREE.Vector3(-out.z, 0, out.x).normalize(), up = new THREE.Vector3().crossVectors(right, out);
    const D = 520, hw = D * Math.tan(THREE.MathUtils.degToRad(wide / 2)), hh = hw * h / w;
    bases.push({ out, right, up });
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = out.clone().multiplyScalar(D).addScaledVector(right, a * hw).addScaledVector(up, b * hh);
      pos.push(p.x, p.y, p.z); uv.push(x + (a + 1) / 2 * w, (y + (b + 1) / 2 * h) / tall);
    }
    idx.push(...[0, 1, 2, 0, 2, 3].map((k) => k + i * 4));
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    uniforms: { uSheet: { value: sheet.texture } },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform sampler2D uSheet;\nvoid main() { vec4 c = texture2D(uSheet, vUv); gl_FragColor = vec4(c.rgb * c.rgb, c.a); }',
    // Not marked see-through, or it would be drawn after (over) the lasers.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false,
  });
  m.addEventListener('dispose', () => sheet.dispose());
  const mesh = new THREE.Mesh(geo, m);
  mesh.renderOrder = 3;
  const paintAll = (renderer) => {
    const p = painter(cardShader(kind), { ...paintUniforms, L: { value: new THREE.Vector3() }, uAspect: { value: 1 }, uRect: { value: new THREE.Vector4() }, uCard: { value: 0 } });
    // Every pixel outside a card's own rectangle is cut off, so they can be painted in turn.
    sheet.scissorTest = true;
    paint(renderer, sheet, p, cards.length, (i) => {
      const [x, y, w, h] = cards[i].rect.map((v) => v * size), b = bases[i], u = p.uniforms;
      sheet.scissor.set(x, y, w, h);
      u.uRect.value.set(x, y, w, h);
      u.uAspect.value = h / w;
      u.uCard.value = i;
      // Light from behind would show nothing but a sliver, so it comes round to our side a little.
      if (cards[i].lit) u.L.value.set(...cards[i].lit).normalize();
      else u.L.value.set(sunDir.dot(b.right), sunDir.dot(b.up), -sunDir.dot(b.out) + (cards[i].face ?? 0.7)).normalize();
    });
  };
  return { mesh, paint: paintAll };
}

// ---------- Far solid things ----------
function makeWheel({ at, tilt, away, rate }) {
  const { map, glowMap } = stationTextures();
  const wheel = new THREE.Mesh(wheelGeometry(), litMaterial({ map, glowMap, glow: S.WHEEL_GLOW, gloss: 0.5, vertexColors: true, fog: false }));
  wheel.renderOrder = 4;
  const hold = new THREE.Group();
  hold.add(wheel);
  hold.rotation.set(...tilt);
  hold.position.set(...at).normalize().multiplyScalar(away);
  return { mesh: hold, tick: (time) => { wheel.rotation.z = time * rate; } };
}

// Rows of towers all the way round, each row paler with distance.
function makeSkyline(theme) {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...HAZE, uMap: { value: skylineTexture() }, uLevel: { value: lin(theme.fog[0]) }, uWall: { value: lin(theme.sky.skyline.wall) }, uGain: { value: theme.sky.skyline.gain } },
    vertexShader: `attribute vec3 tone; attribute vec2 how; varying vec3 vDir, vTone; varying vec2 vUv, vHow;
      void main() { vDir = position; vUv = uv; vHow = how; vTone = tone; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vDir, vTone; varying vec2 vUv, vHow; uniform sampler2D uMap; uniform vec3 uLevel, uWall; uniform float uGain;
      ${HAZE_UNIFORMS}${HAZE_FN}
      void main() {
        // how: how clear of haze it is, and 1 for a lit sign.
        vec3 c = mix(uWall * vTone + texture2D(uMap, vUv).rgb * uGain, vTone, vHow.y);
        float up = normalize(vDir).y, clear = vHow.x * smoothstep(-0.10, 0.16, up);
        gl_FragColor = vec4(mix(hazeAt(uLevel, normalize(vDir)), c, clear), smoothstep(-0.26, -0.04, up));
      }`,
  });
  // Drawn far row first and faded out at the foot, so the streets show through below.
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.depthWrite = false;
  const mesh = new THREE.Mesh(skylineGeometry(theme.sky.skyline), m);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  return { mesh };
}

export function buildSky(theme) {
  const { kind, palette, cardPalette, stars, embers, wheel, skyline } = theme.sky;
  const group = new THREE.Group(), sunDir = new THREE.Vector3(...theme.light.sun).normalize();
  setHaze(theme, sunDir);
  const paintUniforms = { P: { value: palette.map((c) => lin(c)) }, SUN: { value: sunDir }, uLevel: { value: lin(theme.fog[0]) }, ...HAZE };
  const cards = makeCards(theme, sunDir, { ...paintUniforms, P: { value: cardPalette.map((c) => lin(c)) } });
  const parts = [makeDome(theme, sunDir, paintUniforms, cards), stars && makeStars(stars), cards, wheel && makeWheel(wheel), skyline && makeSkyline(theme), embers && makeEmbers(embers)].filter(Boolean);
  for (const p of parts) group.add(p.mesh);
  group.name = `sky-${kind}`;
  return { group, update: (time) => { for (const p of parts) p.tick?.(time); } };
}
