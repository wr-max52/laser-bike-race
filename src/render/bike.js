// Laser bikes and their riders. Every color has its own machine: a different frame,
// wheels and silhouette, and a rider dressed to match. They all handle the same;
// only the look differs.
//
// A model faces -Z with +Y up:
//   root     placed on the track by the caller
//   lean     tilts into turns
//   machine  the bike itself: frame, wheels, controls, lights and boost flames
//   rider    the cyborg on top (null when built without one)
//   wheels   spin with speed (each has userData.spin = the axis it turns on)
//   flame    boost exhausts, one child per thruster
// The machine and the rider are separate groups under `lean`, so a crash can throw
// them apart. Nothing in the rider is needed by the machine: seat, bars and pegs
// all belong to the bike.
//
// Parts are modelled from small coloured pieces and then welded: each group ends up
// as one lit mesh, one glowing mesh and one set of lines, with the colours stored
// per vertex. Dark lit bodywork carries small bright unlit neon; the glow pass
// makes the neon bloom, so lit areas are kept small on purpose.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS } from '../config.js';

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const BLANK = new THREE.MeshBasicMaterial();

// A paint is a colour and how it is drawn: 'lit' takes the scene lights, 'glow' is
// unlit neon, 'line' is a 1px edge, 'glass' is see-through. A lit paint also has a
// surface: 'body' for painted panels and armour, 'metal' for bare metal, 'soft' for
// cloth and rubber. Each surface has its own pixel texture and shine, and all three
// are drawn together by one material.
const paint = (c, kind = 'lit', surf = 'body') => ({ c: new THREE.Color(c), kind, surf });

// ---------- Paint jobs ----------
// Small tiling pixel textures, made from numbers so they need no canvas. Each is
// shades of grey laid over the paint colour (and over its shine, so scratches and
// seams catch the light differently). `v` is the brightness of each pixel, 0 to 1.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const N = 32; // pixels along a tile's side
const PATTERNS = {
  // Brushed metal: long streaks, some bright, some dark.
  brushed({ put, rand }) {
    for (let y = 0; y < N; y++) {
      const base = 0.84 + rand() * 0.1;
      for (let x = 0; x < N;) {
        const run = 2 + Math.floor(rand() * 9), r = rand();
        const val = r < 0.12 ? 1 : r > 0.9 ? 0.68 : base + (rand() - 0.5) * 0.1;
        for (let i = 0; i < run && x < N; i++, x++) put(x, y, val);
      }
    }
  },
  // Polished metal: a bright sky, a dark horizon line and a dimmer floor, as chrome
  // is drawn in pixel art, with a few hairline scratches.
  chrome({ put, rand }) {
    for (let y = 0; y < N; y++) {
      const val = y < 10 ? 1 - y * 0.012 : y < 13 ? 0.6 : y < 15 ? 0.74 : 0.8 + (y - 15) * 0.009;
      for (let x = 0; x < N; x++) put(x, y, val);
    }
    for (let i = 0; i < 7; i++) {
      const y = Math.floor(rand() * N), x0 = Math.floor(rand() * N), len = 4 + Math.floor(rand() * 12);
      for (let x = 0; x < len; x++) put(x0 + x, y, i % 2 ? 1 : 0.7);
    }
  },
  // Raw iron plate: blotchy and pitted, a seam along two sides with a rivet in each
  // corner, and a few streaks of grime running down it.
  iron({ put, mul, rand }) {
    for (let by = 0; by < N; by += 4) for (let bx = 0; bx < N; bx += 4) {
      const base = 0.76 + rand() * 0.18;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) put(bx + x, by + y, base + (rand() - 0.5) * 0.1);
    }
    for (let i = 0; i < 16; i++) { const x = Math.floor(rand() * N), y = Math.floor(rand() * N); put(x, y, 0.5); put(x + 1, y + 1, 1); }
    for (let i = 0; i < 4; i++) {
      const x = 3 + Math.floor(rand() * 26), y0 = Math.floor(rand() * N), len = 5 + Math.floor(rand() * 8);
      for (let y = 0; y < len; y++) mul(x, y0 - y, 0.8);
    }
    for (let i = 0; i < N; i++) { put(i, 0, 0.5); put(i, N - 1, 1); put(0, i, 0.5); put(1, i, 1); }
    for (const [x, y] of [[5, 5], [26, 5], [5, 26], [26, 26]]) { put(x, y, 1); put(x + 1, y, 1); put(x, y - 1, 0.45); put(x + 1, y - 1, 0.45); }
  },
  // Snake scales: rows of rounded plates, each row half a scale out of step.
  scales({ put }) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const row = Math.floor(y / 8), cy = 7 - (y % 8), cx = ((x + (row % 2) * 4) % 8) - 3.5;
      const d = Math.hypot(cx / 4.2, cy / 7.4);
      put(x, y, d > 1.02 ? 0.95 : d > 0.84 ? 0.55 : 1 - cy * 0.035);
    }
  },
  // Carbon fibre: a two-by-two twill weave.
  carbon({ put }) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      put(x, y, ((x >> 1) + (y >> 1)) & 1 ? (x & 1 ? 0.98 : 0.86) : (y & 1 ? 0.76 : 0.66));
    }
  },
  // Stealth skin: flat, with the faint outlines of access panels.
  stealth({ put, rand }) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) put(x, y, 0.9 + rand() * 0.05);
    for (const [x0, y0, w, h] of [[2, 3, 13, 9], [18, 7, 11, 15], [4, 17, 10, 12], [19, 26, 9, 4]]) {
      for (let x = 0; x < w; x++) { put(x0 + x, y0, 0.66); put(x0 + x, y0 + h - 1, 0.66); }
      for (let y = 0; y < h; y++) { put(x0, y0 + y, 0.66); put(x0 + w - 1, y0 + y, 0.66); }
      put(x0 + 2, y0 + h - 3, 1);
    }
  },
  // Lacquer: deep and even, with only a mote of dust here and there.
  lacquer({ put, rand }) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) put(x, y, 0.95 + 0.04 * Math.sin(((x + y) * Math.PI) / 16));
    for (let i = 0; i < 10; i++) put(Math.floor(rand() * N), Math.floor(rand() * N), i % 3 ? 1 : 0.8);
  },
  // Metal-flake paint: a dark base full of bright specks.
  flake({ put, rand }) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const r = rand(); put(x, y, r < 0.1 ? 1 : r > 0.93 ? 0.72 : 0.86 + rand() * 0.04); }
  },
  // Pearl: slow bands of sheen with a scatter of sparkle.
  pearl({ put, rand }) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) put(x, y, 0.9 + 0.07 * Math.sin(((x + y * 0.5) * Math.PI) / 8) + (rand() < 0.05 ? 0.1 : 0));
  },
  // Hammered steel: shallow dimples, bright in the middle and dark where they meet.
  hammered({ put, rand }) {
    const pts = Array.from({ length: 14 }, () => [rand() * N, rand() * N]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let d = 99;
      for (const [px, py] of pts) {
        const dx = Math.abs(x - px), dy = Math.abs(y - py);
        d = Math.min(d, Math.hypot(Math.min(dx, N - dx), Math.min(dy, N - dy)));
      }
      put(x, y, Math.max(0.62, 1 - d * 0.075));
    }
  },
  // Woven suit cloth with a stitched seam.
  cloth({ put }) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) put(x, y, (x + y) & 1 ? 0.96 : 0.8);
    for (let i = 0; i < N; i++) { if (i % 4 < 3) { put(i, 15, 0.6); put(15, i, 0.6); } put(i, 16, 1); }
  },
};

// How each machine is finished: [pattern, metres per tile, how strongly it shines
// (0 to 1), how tight the highlight is]. `soft` is the rider's suit and the tyres.
const SOFT = ['cloth', 0.25, 0.08, 12];
const SURFACES = {
  spectre: { body: ['carbon', 0.2, 0.5, 60], metal: ['chrome', 0.5, 1, 90] },
  viper: { body: ['scales', 0.3, 0.6, 50], metal: ['chrome', 0.5, 1, 90] },
  hornet: { body: ['flake', 0.3, 0.7, 70], metal: ['brushed', 0.4, 0.8, 40] },
  mantis: { body: ['pearl', 0.4, 0.8, 90], metal: ['brushed', 0.4, 0.9, 50] },
  juggernaut: { body: ['iron', 0.5, 0.25, 14], metal: ['iron', 0.3, 0.5, 22] },
  ronin: { body: ['lacquer', 0.4, 1, 120], metal: ['hammered', 0.3, 0.8, 45] },
  phantom: { body: ['stealth', 0.6, 0.15, 18], metal: ['brushed', 0.4, 0.5, 30] },
  seraph: { body: ['pearl', 0.4, 0.7, 80], metal: ['chrome', 0.5, 1, 100] },
};

// The three surfaces of one bike share a single texture, side by side (bodywork,
// metal, soft), so all its lit parts can be one mesh drawn with one material.
const SURF = ['lit', 'metal', 'soft'];
const tones = {}, atlases = {};
function tone(name) {
  if (tones[name]) return tones[name];
  const v = new Float32Array(N * N).fill(1);
  const at = (x, y) => (((y % N) + N) % N) * N + (((x % N) + N) % N);
  PATTERNS[name]({ rand: rng(name.length * 977 + name.charCodeAt(0)), put: (x, y, val) => { v[at(x, y)] = val; }, mul: (x, y, by) => { v[at(x, y)] *= by; } });
  let sum = 0;
  for (let i = 0; i < N * N; i++) sum += v[i] = Math.round(Math.max(0, Math.min(1, v[i])) * 255) / 255;
  // The texture can only darken the paint under it, so the material makes up the difference.
  return (tones[name] = { v, gain: (N * N) / sum });
}

function atlas(names) {
  const key = names.join();
  if (atlases[key]) return atlases[key];
  const data = new Uint8Array(N * 3 * N * 4);
  names.forEach((name, k) => {
    const { v } = tone(name);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const b = Math.round(v[y * N + x] * 255);
      data.set([b, b, b, 255], (y * N * 3 + k * N + x) * 4);
    }
  });
  const t = new THREE.DataTexture(data, N * 3, N);
  // The pixels stay pixels up close. There are no smaller copies for far away: the
  // shader fades the pattern to its average grey there instead, which costs less.
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return (atlases[key] = t);
}

// The lit material's own shader work. Each vertex says which surface it wears
// (`surf`); the pixel shader tiles that surface's third of the texture, in metres,
// and takes its shine from the same table. The texture's grey also scales the
// highlight, so scratches and seams catch the light differently.
function surfaceShader(shader) {
  Object.assign(shader.uniforms, this.userData.u);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float surf;\nvarying float vSurf;')
    .replace('#include <color_vertex>', '#include <color_vertex>\nvSurf = surf;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vSurf;\nuniform vec3 uTile;\nuniform vec3 uGain;\nuniform vec3 uShine;\nuniform vec3 uSpec[3];')
    .replace('#include <map_fragment>', `
      int si = int(vSurf + 0.5);
      vec2 suv = vMapUv * uTile[si];
      vec2 cuv = fract(suv);
      cuv.x = (clamp(cuv.x, 0.5 / ${N}.0, 1.0 - 0.5 / ${N}.0) + float(si)) / 3.0;
      // Smaller on screen than about a pixel of texture to a pixel of picture, the
      // pattern would shimmer, so it fades to its average grey (1 / gain).
      vec2 span = fwidth(suv) * ${N}.0;
      float far = clamp(max(span.x, span.y) - 1.0, 0.0, 1.0);
      float tone = mix(texture2D(map, cuv).r * uGain[si], 1.0, far);
      diffuseColor.rgb *= tone;`)
    .replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\nmaterial.specularColor = uSpec[si] * tone;\nmaterial.specularShininess = uShine[si];');
}

// Give one of a model's surfaces ('lit' for bodywork, 'metal' or 'soft') a finish.
// `tint` colours the highlights, as paint does; bare metal shines white.
export function setSurface(mats, which, [pattern, tile, shine, tight], tint) {
  const m = mats.lit, u = m.userData.u, i = SURF.indexOf(which);
  m.userData.patterns[i] = pattern;
  m.map = atlas(m.userData.patterns);
  u.uTile.value.setComponent(i, 1 / tile);
  u.uGain.value.setComponent(i, tone(pattern).gain);
  u.uShine.value.setComponent(i, tight);
  // A tight highlight is drawn brighter than a broad one, so it is turned down to
  // match: `shine` then sets how bright the glint is whatever its size.
  u.uSpec.value[i].set('#ffffff');
  if (tint) u.uSpec.value[i].lerp(tint, 0.6);
  u.uSpec.value[i].multiplyScalar((shine * 0.42) / (tight / 2 + 1));
}

// Bare metal differs from machine to machine: [bright parts, dark parts].
const METALS = {
  spectre: ['#a6b0d8', '#454a6c'],   // chrome
  viper: ['#a2a8cc', '#40446a'],
  mantis: ['#8fa0a4', '#3a4a50'],    // titanium
  juggernaut: ['#77717c', '#3a363e'], // cast iron
  ronin: ['#6f79a0', '#2e3350'],     // blued steel
  phantom: ['#625f90', '#2c2a4c'],   // dark anodised
  seraph: ['#bcc3e4', '#5a6088'],    // polished silver
};

function makeKit(hex, design) {
  const color = new THREE.Color(hex);
  const pale = design === 'seraph';
  const tint = (m) => color.clone().multiplyScalar(m);
  const kit = {
    color,
    pale,
    hull: paint(pale ? '#8f96bd' : new THREE.Color('#17172c').lerp(color, 0.05)),
    dark: paint(pale ? '#4a5078' : '#0e0e1c'),
    paint: paint(pale ? '#a8822e' : tint(0.2)),
    metal: paint(METALS[design]?.[0] || '#8b92b8', 'lit', 'metal'),
    steel: paint(METALS[design]?.[1] || '#3c4060', 'lit', 'metal'),
    suit: paint(pale ? '#9aa1c6' : new THREE.Color('#1c1c32').lerp(color, 0.012), 'lit', 'soft'),
    tyre: paint('#0a0a14', 'lit', 'soft'),
    tread: paint('#34364e', 'lit', 'soft'),
    neon: paint(color, 'glow'),
    dim: paint(pale ? '#8a6a20' : tint(0.42), 'glow'),
    hot: paint('#ffffff', 'glow'),
    red: paint('#ff2a3a', 'glow'),
    edge: paint(color, 'line'),
    seam: paint(pale ? '#c9a544' : tint(0.36), 'line'),
    glass: paint(color, 'glass'),
  };
  // Each paint knows its own name, so a shop finish can find the panels it repaints.
  for (const [name, p] of Object.entries(kit)) if (p && p.kind) p.name = name;
  return kit;
}

// ---------- Building blocks ----------
function part(parent, geo, p) {
  const m = new THREE.Mesh(geo, BLANK);
  m.userData.paint = p;
  parent.add(m);
  return m;
}

function box(parent, p, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = part(parent, new THREE.BoxGeometry(w, h, d), p);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

// A side profile, points as [z, y] (z negative is forward), extruded to a width
// and centered on x.
function slab(parent, p, pts, width, { bevel = 0.03, x = 0 } = {}) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  g.rotateY(-Math.PI / 2); // shape x → world z, extrude depth → world -x
  g.translate(width / 2 + x, 0, 0);
  return part(parent, g, p);
}

// A flat plate cut from an outline in its own XY plane; the caller places and turns it.
function plate(parent, p, pts, thick, x, y, z, rx = 0, ry = 0, rz = 0) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  g.translate(0, 0, -thick / 2);
  const m = part(parent, g, p);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

// Trace a part's hard edges with thin lines: `k.seam` for quiet panel lines,
// `k.edge` for a bright outline.
function outline(m, p, angle = 25) {
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, angle), BLANK);
  l.userData.paint = p;
  m.add(l);
  return m;
}

// A rod between two points; r2 lets it taper.
function tube(parent, p, a, b, r = 0.03, sides = 5, r2 = r) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const len = d.length();
  const m = part(parent, new THREE.CylinderGeometry(r2, r, len, sides), p);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}

// A box stretched between two points, for arms, legs and flat struts.
function limb(parent, p, a, b, w, t = w) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const m = part(parent, new THREE.BoxGeometry(w, d.length(), t), p);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}

// Part of a hoop standing in the bike's side plane, centred on (y, z). Angles run
// from 0 (pointing forward) through π/2 (up) to π (back).
function arc(parent, p, R, thick, y, z, from, to, { x = 0, segs = 10, sides = 4 } = {}) {
  const m = part(parent, new THREE.TorusGeometry(R, thick, sides, segs, to - from), p);
  m.position.set(x, y, z);
  m.rotation.set(0, Math.PI / 2, from);
  return m;
}

// A thin fin cut from a side profile ([z, y] from its root), canted outward from
// upright and splayed away from the centre line. sx picks the side it leans to.
function fin(parent, p, pts, thick, root, sx, cant, splay = 0) {
  const g = new THREE.Group();
  g.position.set(...root);
  g.rotation.set(0, sx * splay, -sx * cant);
  parent.add(g);
  return slab(g, p, pts, thick, { bevel: 0 });
}

// A flat ring: axis 'x' faces sideways (sx picks the side), 'y' faces up, 'z' faces back.
function ring(parent, p, r0, r1, x, y, z, axis = 'x', sx = 1, segs = 20) {
  const m = part(parent, new THREE.RingGeometry(r0, r1, segs), p);
  m.position.set(x, y, z);
  if (axis === 'x') m.rotation.y = (sx * Math.PI) / 2;
  else if (axis === 'y') m.rotation.x = (-sx * Math.PI) / 2;
  else if (sx < 0) m.rotation.y = Math.PI;
  return m;
}

let glowMap = null;
// Soft round glow, made from numbers so it needs no canvas.
function glowTexture() {
  if (glowMap) return glowMap;
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.min(1, Math.hypot(x - 15.5, y - 15.5) / 16);
    const a = d < 0.25 ? 1 - (d / 0.25) * 0.45 : 0.55 * (1 - (d - 0.25) / 0.75);
    data.set([255, 255, 255, Math.round(a * 255)], (y * n + x) * 4);
  }
  glowMap = new THREE.DataTexture(data, n, n);
  glowMap.colorSpace = THREE.SRGBColorSpace;
  glowMap.magFilter = glowMap.minFilter = THREE.LinearFilter;
  glowMap.needsUpdate = true;
  return glowMap;
}

function glow(parent, color, size, x, y, z, opacity = 0.8) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.scale.set(size, size, 1);
  s.position.set(x, y, z);
  parent.add(s);
  return s;
}

const mirror = (fn) => { fn(-1); fn(1); };

// A group that flips whatever is built in it to the left side when sx is -1, so a
// shaped part only has to be described once, for the right.
function side(parent, sx) {
  const g = new THREE.Group();
  g.scale.x = sx;
  parent.add(g);
  return g;
}

// A racing number on a flank, built from seven little bars. sx is the side it is on.
const DIGITS = ['', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg'];
function digit(parent, p, n, size, sx, x, y, z) {
  const w = size * 0.5, t = size * 0.14, h = size / 2;
  const seg = { a: [0, h, 1], g: [0, 0, 1], d: [0, -h, 1], f: [-w / 2, h / 2, 0], b: [w / 2, h / 2, 0], e: [-w / 2, -h / 2, 0], c: [w / 2, -h / 2, 0] };
  for (const s of DIGITS[n] || '') {
    const [u, v, flat] = seg[s];
    box(parent, p, 0.012, flat ? t : h, flat ? w : t, x, y + v, z - sx * u);
  }
}

// ---------- Wheels ----------
// Every wheel is a group that spins on x. The tyre is turned from a profile so it
// has a flat tread and rounded shoulders; `rin` is where the tyre meets the rim.
function tyreGeo(r, rin, w, segs = segsFor(r)) {
  const s = Math.min(0.06, w * 0.3), h = w / 2;
  const prof = [[rin, -h], [r - s, -h], [r, -h + s], [r, h - s], [r - s, h], [rin, h], [rin, -h]];
  const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), segs);
  g.rotateZ(Math.PI / 2);
  return g;
}

const segsFor = (r) => (r > 0.4 ? 20 : 16);

function wheel(k, machine, { r, z, w, style, x = 0, twin = 0 }) {
  const g = new THREE.Group();
  g.position.set(x, r, z);
  g.userData.spin = 'x';
  g.userData.radius = r;
  machine.add(g);
  const hubless = style === 'hoop';
  const rin = r - (hubless ? 0.15 : style === 'fat' ? 0.2 : 0.12);
  const offs = twin ? [-twin, twin] : [0];
  for (const ox of offs) {
    part(g, tyreGeo(r, rin, w), k.tyre).position.x = ox;
    // A lit groove round the tread: from behind, this line is what says "wheel".
    const band = part(g, new THREE.CylinderGeometry(r + 0.004, r + 0.004, Math.min(0.05, w * 0.16), segsFor(r), 1, true), hubless ? k.neon : k.dim);
    band.rotation.z = Math.PI / 2;
    band.position.x = ox;
    // Tread bars, so the spin shows from behind.
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      box(g, k.tread, w * 0.62, 0.035, 0.07, ox, Math.cos(a) * (r + 0.002), Math.sin(a) * (r + 0.002), a);
    }
  }
  const out = (twin || 0) + w / 2 + 0.006;
  mirror((sx) => {
    // The lit rim.
    ring(g, k.neon, rin - (k.pale ? 0.016 : 0.03), rin + 0.008, sx * out, 0, 0, 'x', sx);
    if (hubless) {
      ring(g, k.steel, rin - 0.075, rin - 0.035, sx * out, 0, 0, 'x', sx);
      return;
    }
    if (style === 'blade' || style === 'turbine' || style === 'fat') {
      const n = style === 'turbine' ? 8 : style === 'fat' ? 0 : 5;
      part(g, new THREE.CircleGeometry(rin - 0.035, 20), style === 'fat' ? k.steel : k.dark).position.x = sx * (out - 0.004);
      g.children[g.children.length - 1].rotation.y = (sx * Math.PI) / 2;
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n;
        const len = rin * (style === 'turbine' ? 0.62 : 0.7), mid = rin * 0.52;
        box(g, style === 'turbine' ? k.dim : k.neon, 0.012, len, style === 'turbine' ? 0.07 : 0.035, sx * (out + 0.004), Math.cos(a) * mid, Math.sin(a) * mid, a + sx * (style === 'turbine' ? 0.7 : 0.45));
      }
      if (style === 'fat') {
        ring(g, k.metal, rin * 0.3, rin * 0.62, sx * (out + 0.004), 0, 0, 'x', sx, 8);
        for (let i = 0; i < 5; i++) {
          const a = (i * TAU) / 5;
          box(g, k.dim, 0.03, 0.05, 0.05, sx * (out + 0.01), Math.cos(a) * rin * 0.46, Math.sin(a) * rin * 0.46, a);
        }
      }
    }
  });
  if (hubless) {
    // Studs inside the rim so the spin shows.
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + 0.4;
      box(g, k.hot, w + 0.03, 0.035, 0.07, 0, Math.cos(a) * (rin - 0.02), Math.sin(a) * (rin - 0.02), a);
    }
  } else if (style === 'spoke' || style === 'sun') {
    const n = style === 'sun' ? 6 : 3;
    for (let i = 0; i < n; i++) box(g, style === 'sun' ? k.paint : k.dim, 0.03, rin * 2, style === 'sun' ? 0.022 : 0.04, 0, 0, 0, (i * Math.PI) / n);
    tube(g, k.metal, [-(out + 0.03), 0, 0], [out + 0.03, 0, 0], 0.07, 6);
    mirror((sx) => ring(g, k.steel, rin * 0.34, rin * 0.56, sx * (out - 0.03), 0, 0, 'x', sx, 12)); // brake discs
  } else {
    const cone = style === 'turbine' ? 0.14 : 0.06;
    mirror((sx) => tube(g, k.metal, [sx * (out - 0.01), 0, 0], [sx * (out + cone), 0, 0], rin * (style === 'turbine' ? 0.3 : 0.2), 8, style === 'turbine' ? 0.02 : rin * 0.12));
  }
  return g;
}

// Anti-grav pod for the hover bike: a ring housing with a rotor turning inside and
// a column of light underneath.
function hoverPod(k, machine, z) {
  const R = 0.36, y = 0.36;
  const hoop = part(machine, new THREE.TorusGeometry(R, 0.075, 5, 20), k.hull);
  hoop.position.set(0, y, z);
  hoop.rotation.x = Math.PI / 2;
  const lit = part(machine, new THREE.TorusGeometry(R + 0.01, 0.022, 4, 20), k.neon);
  lit.position.set(0, y - 0.07, z);
  lit.rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + Math.PI / 4;
    box(machine, k.metal, 0.1, 0.1, 0.12, Math.sin(a) * (R + 0.02), y + 0.02, z + Math.cos(a) * (R + 0.02), 0, a);
  }
  part(machine, new THREE.CylinderGeometry(R - 0.1, R + 0.04, y - 0.04, 12, 1, true), k.glass).position.set(0, (y - 0.04) / 2, z);
  const rotor = new THREE.Group();
  rotor.position.set(0, y, z);
  rotor.userData.spin = 'y';
  rotor.userData.radius = 0.9;
  machine.add(rotor);
  for (let i = 0; i < 3; i++) box(rotor, k.dim, 0.07, 0.015, (R - 0.06) * 2, 0, 0, 0, 0, (i * Math.PI) / 3);
  tube(rotor, k.metal, [0, -0.06, 0], [0, 0.08, 0], 0.07, 6, 0.03);
  glow(machine, k.color, 0.8, 0, 0.12, z, 0.5);
  return rotor;
}

// ---------- How each rider sits ----------
// Each joint is [height, distance back from the bike's centre]. `toe` is where the
// boot points from the ankle, `reach` is how far out to the side the hands are, and
// `bars` picks the control the machine carries there.
const POSES = {
  // Flat along the spine, feet trailing by the rear hoop.
  spectre: { hip: [1.0, 0.36], chest: [1.0, -0.22], head: [1.15, -0.5], look: -0.2, knee: [0.62, 0.22], foot: [0.5, 0.56], toe: [-0.1, 0.14], hand: [0.9, -0.62], reach: 0.25, bars: 'clip' },
  // Stretched out low ahead of the big rear wheel, arms out to low drag bars either
  // side of the nose, chin up behind the cobra hood.
  viper: { hip: [0.84, 0.06], chest: [0.86, -0.52], head: [1.05, -0.7], look: -0.15, knee: [0.46, -0.1], foot: [0.34, 0.3], toe: [-0.04, 0.17], hand: [0.7, -0.9], reach: 0.26, bars: 'clip' },
  // Sport tuck: knees up against the tank, chin on it.
  hornet: { hip: [1.06, 0.4], chest: [1.14, -0.18], head: [1.3, -0.44], look: -0.25, knee: [0.78, -0.04], foot: [0.6, 0.42], toe: [-0.1, 0.14], hand: [1.02, -0.68], reach: 0.25, bars: 'clip' },
  // Perched high on the open frame like the insect itself.
  mantis: { hip: [1.14, 0.42], chest: [1.2, -0.16], head: [1.38, -0.4], look: -0.3, knee: [0.8, 0.06], foot: [0.62, 0.5], toe: [-0.1, 0.14], hand: [1.02, -0.6], reach: 0.3, bars: 'clip' },
  // Upright in the saddle behind wide high bars.
  juggernaut: { hip: [1.02, 0.3], chest: [1.46, 0.12], head: [1.69, 0.04], look: -0.1, knee: [1.0, -0.2], foot: [0.56, -0.12], toe: [0, -0.2], hand: [1.3, -0.42], reach: 0.36, bars: 'wide' },
  // Cafe racer crouch over a long flat tank.
  ronin: { hip: [0.98, 0.42], chest: [1.06, -0.14], head: [1.22, -0.4], look: -0.25, knee: [0.68, 0.02], foot: [0.5, 0.42], toe: [-0.1, 0.14], hand: [0.96, -0.62], reach: 0.22, bars: 'clip' },
  // Lying back feet first, a lever in each hand.
  phantom: { hip: [0.76, 0.2], chest: [1.02, 0.72], head: [1.28, 0.76], look: 0.12, knee: [0.96, -0.3], foot: [0.72, -0.76], toe: [0.16, -0.1], hand: [0.82, -0.14], reach: 0.34, bars: 'levers' },
  // Sat back and proud, boots forward, hands on pulled-back bars.
  seraph: { hip: [0.86, 0.34], chest: [1.34, 0.42], head: [1.58, 0.38], look: 0, knee: [0.88, -0.16], foot: [0.48, -0.36], toe: [0.02, -0.2], hand: [1.1, -0.12], reach: 0.34, bars: 'ape' },
};

// The controls the rider holds. They are part of the machine.
function controls(k, m, design) {
  const p = POSES[design], [hy, hz] = p.hand;
  if (p.bars === 'clip') {
    mirror((sx) => {
      tube(m, k.metal, [sx * 0.08, hy, hz - 0.02], [sx * (p.reach + 0.1), hy - 0.02, hz + 0.02], 0.022, 4);
      box(m, k.neon, 0.03, 0.055, 0.055, sx * (p.reach + 0.11), hy - 0.02, hz + 0.02);
    });
  } else if (p.bars === 'wide') {
    tube(m, k.metal, [-p.reach - 0.08, hy, hz], [p.reach + 0.08, hy, hz], 0.025, 5);
    mirror((sx) => {
      tube(m, k.metal, [sx * 0.12, hy, hz], [sx * 0.12, hy - 0.3, hz - 0.16], 0.03, 4);
      box(m, k.neon, 0.03, 0.06, 0.06, sx * (p.reach + 0.09), hy, hz);
    });
  } else if (p.bars === 'ape') {
    mirror((sx) => {
      tube(m, k.paint, [sx * 0.1, hy - 0.2, hz - 0.5], [sx * p.reach, hy + 0.04, hz - 0.3], 0.02, 4);
      tube(m, k.paint, [sx * p.reach, hy + 0.04, hz - 0.3], [sx * p.reach, hy, hz + 0.05], 0.02, 4);
      box(m, k.hot, 0.04, 0.04, 0.04, sx * p.reach, hy, hz + 0.07);
    });
  } else {
    mirror((sx) => {
      tube(m, k.metal, [sx * p.reach, hy - 0.22, hz + 0.06], [sx * p.reach, hy + 0.08, hz - 0.02], 0.022, 4);
      box(m, k.neon, 0.05, 0.05, 0.05, sx * p.reach, hy + 0.1, hz - 0.02);
    });
  }
  // Footpegs.
  mirror((sx) => box(m, k.metal, 0.16, 0.03, 0.07, sx * 0.27, p.foot[0] - 0.07, p.foot[1]));
}

// ---------- Riders ----------
// A stretch of limb: a group that sits at `a` with its own y running on to `b`.
// `f` says which way along the group's z the joint bends outward (the kneecap side
// of a leg, the elbow side of an arm), so armour can be put on the right face.
function seg(parent, a, b, out) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const g = new THREE.Group();
  const len = d.length();
  g.position.copy(A);
  g.quaternion.setFromUnitVectors(UP, d.normalize());
  parent.add(g);
  const z = new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion);
  return { g, len, f: z.dot(new THREE.Vector3(...out)) < 0 ? -1 : 1 };
}

// A box that tapers along y: w0 × t0 at its foot, w1 × t1 at its top, `len` tall,
// its foot at (x, y, z).
function tbox(parent, p, w0, t0, w1, t1, len, x = 0, y = 0, z = 0) {
  const geo = new THREE.BoxGeometry(1, len, 1), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const top = pos.getY(i) > 0;
    pos.setXYZ(i, pos.getX(i) * (top ? w1 : w0), pos.getY(i), pos.getZ(i) * (top ? t1 : t0));
  }
  const m = part(parent, geo, p);
  m.position.set(x, y + len / 2, z);
  return m;
}

// A faceted ball, stretched to sx × sy × sz.
function ball(parent, p, r, x, y, z, sx = 1, sy = 1, sz = 1, detail = 1) {
  const m = part(parent, new THREE.IcosahedronGeometry(r, detail), p);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}

// A spike standing at (x, y, z), then tipped by the rotation given.
function spike(parent, p, r, h, x, y, z, rx = 0, ry = 0, rz = 0, sides = 4) {
  const m = part(parent, new THREE.ConeGeometry(r, h, sides), p);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

// What sets each rider apart: the helmet, the armour and what they carry. `t` is the
// torso (y runs up the spine from the hips, +z is the rider's back, -z their chest),
// `head` looks along its own -z, and `arm(sx)` and `leg(sx)` are the limbs, which
// take parts placed in the rider's own space (`arm` is the forearm and hand, `leg`
// the thigh). In a race the camera sits behind, so
// each rider's back is where most of the character goes.
const GEAR = {
  // The ghost runner: a slim light-suit, a teardrop helmet whose visor wraps right
  // round, and a blade of a fin from the crown of the head down the spine.
  spectre(k, { t, head, len, tw }) {
    ball(head, k.suit, 0.19, 0, 0, 0.06, 0.86, 0.84, 1.5);
    box(head, k.neon, 0.3, 0.05, 0.2, 0, 0.0, -0.16);                       // visor
    box(head, k.paint, 0.2, 0.07, 0.14, 0, -0.1, -0.17, 0.25);              // chin
    mirror((sx) => {
      box(head, k.neon, 0.02, 0.03, 0.3, sx * 0.158, 0.0, 0.06, 0, sx * 0.12);   // the visor's light runs on down each side
      box(head, k.paint, 0.03, 0.1, 0.22, sx * 0.15, -0.07, 0.1, -0.2, sx * 0.1);
      // Shoulder blades swept back, and a bar of light either side of the spine.
      box(t, k.paint, 0.1, 0.07, 0.34, sx * (tw / 2 + 0.03), len - 0.02, 0.08, -0.3);
      box(t, k.neon, 0.022, len * 0.66, 0.02, sx * 0.1, len * 0.55, 0.185);
      box(t, k.hot, 0.04, 0.03, 0.02, sx * 0.1, len * 0.9, 0.187);
    });
    slab(head, k.paint, [[-0.16, 0.14], [0.36, 0.26], [0.52, 0.08], [0.1, 0.12]], 0.03, { bevel: 0 });
    tbox(t, k.paint, tw * 0.46, 0.05, tw * 0.82, 0.05, len * 0.86, 0, len * 0.14, 0.16);        // back plate
    outline(slab(t, k.paint, [[0.17, len * 0.16], [0.38, len * 0.74], [0.17, len * 1.04]], 0.03, { bevel: 0 }), k.edge);
    box(t, k.dim, tw * 0.5, 0.03, 0.02, 0, len * 0.3, 0.19);
  },

  // The serpent: a snake's flat head with slit eyes, fangs and a flicking tongue, a
  // cobra hood flared behind it, and scales lapped down the spine.
  viper(k, { t, head, len, tw }) {
    outline(slab(head, k.paint, [[-0.36, -0.05], [-0.32, 0.05], [-0.04, 0.16], [0.2, 0.14], [0.22, -0.1], [-0.1, -0.1]], 0.27, { bevel: 0.03 }), k.seam);
    box(head, k.dark, 0.2, 0.05, 0.28, 0, -0.125, -0.15, -0.1);            // lower jaw
    box(head, k.red, 0.02, 0.012, 0.12, 0, -0.09, -0.42);                  // tongue
    mirror((sx) => {
      box(head, k.red, 0.014, 0.012, 0.07, sx * 0.022, -0.09, -0.5, 0, sx * -0.45);
      box(head, k.neon, 0.02, 0.04, 0.1, sx * 0.168, 0.06, -0.17, 0.3);     // slit eye
      box(head, k.dark, 0.05, 0.03, 0.18, sx * 0.15, 0.105, -0.16, 0.3);    // brow
      spike(head, k.hot, 0.022, 0.12, sx * 0.07, -0.15, -0.3, Math.PI);     // fang
      box(head, k.dark, 0.02, 0.02, 0.02, sx * 0.05, 0.045, -0.35);         // nostril
      // The hood: spread wide either side of the neck, an eye-spot on the back of it.
      outline(plate(head, k.paint, [[0, -0.24], [0.2, -0.14], [0.3, 0.1], [0.18, 0.28], [0, 0.2]], 0.03, sx * 0.06, -0.03, 0.2, 0.2, sx > 0 ? 0 : Math.PI, 0), k.edge);
      ring(head, k.neon, 0.03, 0.055, sx * 0.17, 0.03, 0.225, 'z', 1, 8);
      box(t, k.paint, 0.11, 0.06, 0.26, sx * (tw / 2 + 0.03), len - 0.01, 0.04, -0.2);
    });
    box(head, k.dim, 0.03, 0.4, 0.02, 0, 0.0, 0.222);
    // Scales down the spine, each with a stud of light.
    for (let i = 0; i < 5; i++) {
      box(t, k.paint, 0.28 - i * 0.03, 0.12, 0.07, 0, len * (0.1 + i * 0.2), 0.17, 0.5);
      box(t, k.neon, 0.05, 0.02, 0.02, 0, len * (0.16 + i * 0.2), 0.225);
      mirror((sx) => box(t, k.paint, 0.1, 0.08, 0.05, sx * 0.14, len * (0.2 + i * 0.2), 0.15, 0.5, 0, sx * 0.5));
    }
  },

  // The wasp: a round head with big compound eyes, jaws and feelers, a ruff of fur,
  // a banded thorax and two pairs of glassy wings laid back along it.
  hornet(k, { t, head, len, tw }) {
    ball(head, k.paint, 0.21, 0, 0, 0, 0.95, 0.9, 1.08);
    box(head, k.dark, 0.13, 0.2, 0.1, 0, -0.03, -0.17);                    // face
    box(head, k.dark, 0.03, 0.03, 0.4, 0, 0.185, 0.0);                     // a stripe over the crown
    mirror((sx) => {
      ball(head, k.neon, 0.1, sx * 0.125, 0.03, -0.13, 0.75, 1.15, 0.9, 0);                // eye
      tube(head, k.dark, [sx * 0.06, 0.16, -0.1], [sx * 0.13, 0.36, -0.18], 0.012, 4);     // feeler
      tube(head, k.dark, [sx * 0.13, 0.36, -0.18], [sx * 0.17, 0.4, -0.36], 0.01, 4);
      box(head, k.neon, 0.035, 0.035, 0.035, sx * 0.17, 0.4, -0.37);
      spike(head, k.metal, 0.03, 0.14, sx * 0.055, -0.17, -0.2, Math.PI - 0.5, 0, sx * -0.35);   // jaw
      // Wings: a long pair over a short pair.
      outline(box(t, k.glass, 0.012, 0.64, 0.17, sx * 0.14, len * 0.34, 0.31, -0.42, 0, sx * 0.3), k.seam);
      outline(box(t, k.glass, 0.012, 0.42, 0.13, sx * 0.19, len * 0.46, 0.22, -0.2, 0, sx * 0.55), k.seam);
      box(t, k.dark, 0.07, 0.08, 0.1, sx * 0.12, len * 0.86, 0.19);        // where the wings are rooted
    });
    ball(t, k.paint, 0.17, 0, len + 0.09, 0.02, 1.35, 0.5, 1.15, 0);       // ruff
    // Thorax: black and colour, band about.
    [0.14, 0.36, 0.58, 0.8].forEach((f, i) => box(t, i % 2 ? k.dark : k.paint, tw + 0.03, len * 0.16, 0.35, 0, len * f + 0.06, 0));
    box(t, k.neon, 0.2, 0.03, 0.02, 0, len * 0.5 + 0.03, 0.18);
  },

  // The mantis: a wedge of a head with eyes out on its corners and long feelers, a
  // hooked blade along each forearm, and wing cases folded down a narrow back.
  mantis(k, { t, head, len, p, arm }) {
    outline(slab(head, k.paint, [[-0.32, -0.12], [-0.1, 0.15], [0.2, 0.17], [0.2, -0.1]], 0.2, { bevel: 0.02 }), k.seam);
    box(head, k.metal, 0.07, 0.07, 0.07, 0, -0.12, -0.26);                 // mouthparts
    mirror((sx) => {
      ball(head, k.neon, 0.095, sx * 0.15, 0.07, -0.05, 0.7, 1, 1.3, 0);
      box(head, k.metal, 0.02, 0.09, 0.02, sx * 0.04, -0.16, -0.24, 0.3, 0, sx * -0.3);
      tube(head, k.dim, [sx * 0.07, 0.15, -0.1], [sx * 0.16, 0.4, 0.14], 0.012, 3);
      tube(head, k.dim, [sx * 0.16, 0.4, 0.14], [sx * 0.24, 0.34, 0.62], 0.008, 3);
      // Forearm blades, toothed along the edge, the points past the elbow.
      const [hy, hz] = p.hand, x = sx * (p.reach + 0.09);
      outline(limb(arm(sx), k.paint, [x, hy + 0.05, hz], [x + sx * 0.02, hy + 0.27, hz + 0.5], 0.02, 0.11), k.edge);
      for (let i = 0; i < 4; i++) spike(arm(sx), k.hot, 0.018, 0.07, x + sx * 0.005 * i, hy + 0.15 + i * 0.05, hz + 0.1 + i * 0.1, -0.5);
      spike(t, k.paint, 0.05, 0.2, sx * 0.2, len + 0.1, 0.06, 0.5, 0, sx * -0.5);                 // shoulder spines
      // Wing cases over glass wings.
      outline(box(t, k.paint, 0.13, len * 0.8, 0.03, sx * 0.075, len * 0.52, 0.19, 0.1, 0, sx * 0.06), k.seam);
      box(t, k.glass, 0.15, len * 0.9, 0.012, sx * 0.1, len * 0.1, 0.24, 0.3, 0, sx * 0.12);
    });
    box(t, k.neon, 0.022, len * 0.8, 0.02, 0, len * 0.52, 0.2, 0.1);
    for (let i = 0; i < 3; i++) box(t, k.dark, 0.3, 0.025, 0.03, 0, len * (0.3 + i * 0.22), 0.2, 0.1);
  },

  // The heavy: a blast helmet with a slit visor and a crest plate, a respirator
  // piped to the tanks on the back, and spiked slab shoulders.
  juggernaut(k, { t, head, len, tw, arm, p }) {
    outline(box(head, k.suit, 0.38, 0.34, 0.4, 0, 0, 0), k.seam);
    box(head, k.neon, 0.4, 0.045, 0.14, 0, 0.05, -0.15);                   // visor
    box(head, k.paint, 0.42, 0.06, 0.44, 0, 0.19, 0.0);                    // brow plate
    outline(slab(head, k.paint, [[-0.24, 0.2], [-0.16, 0.34], [0.2, 0.3], [0.24, 0.2]], 0.07, { bevel: 0 }), k.edge);   // crest
    box(head, k.metal, 0.22, 0.15, 0.14, 0, -0.12, -0.19);                 // respirator
    for (const y of [-0.08, -0.12, -0.16]) box(head, k.dark, 0.14, 0.015, 0.02, 0, y, -0.265);
    mirror((sx) => {
      tube(head, k.steel, [sx * 0.08, -0.14, -0.2], [sx * 0.2, -0.14, -0.2], 0.055, 6);          // filters
      tube(head, k.dark, [sx * 0.19, -0.14, -0.16], [sx * 0.2, -0.2, 0.2], 0.035, 5);            // hoses
      box(head, k.metal, 0.03, 0.05, 0.05, sx * 0.2, 0.08, 0.12);
      // Shoulders: a slab each, a strip of light, three spikes and a row of bolts.
      const sh = part(t, new THREE.BoxGeometry(0.3, 0.2, 0.4), k.paint);
      sh.position.set(sx * (tw / 2 + 0.09), len + 0.0, 0.02);
      sh.rotation.z = sx * -0.22;
      outline(sh, k.seam);
      box(sh, k.neon, 0.22, 0.025, 0.03, 0, -0.02, 0.2);
      for (const z of [-0.12, 0, 0.12]) { spike(sh, k.metal, 0.035, 0.13, sx * 0.07, 0.16, z); box(sh, k.metal, 0.03, 0.03, 0.03, sx * -0.08, 0.105, z); }
      // Tanks, strapped either side of the spine.
      tube(t, k.metal, [sx * 0.11, len * 0.12, 0.28], [sx * 0.11, len * 0.86, 0.28], 0.09, 6);
      tube(t, k.steel, [sx * 0.11, len * 0.86, 0.28], [sx * 0.11, len * 0.98, 0.28], 0.05, 6);
      box(t, k.neon, 0.05, 0.03, 0.05, sx * 0.11, len * 1.0, 0.28);
      box(t, k.dim, 0.13, 0.03, 0.03, sx * 0.11, len * 0.5, 0.365);
      // Gauntlets with studded knuckles.
      const [hy, hz] = p.hand, x = sx * p.reach;
      outline(box(arm(sx), k.paint, 0.19, 0.17, 0.22, x, hy + 0.02, hz + 0.05), k.seam);
      for (const dx of [-0.05, 0.05]) spike(arm(sx), k.metal, 0.025, 0.07, x + dx, hy + 0.04, hz - 0.08, -Math.PI / 2);
    });
    box(t, k.dark, 0.34, len * 0.7, 0.1, 0, len * 0.5, 0.2);               // the pack the tanks hang on
    box(t, k.steel, 0.4, 0.05, 0.14, 0, len * 0.3, 0.26);
    box(t, k.steel, 0.4, 0.05, 0.14, 0, len * 0.72, 0.26);
    // Breastplate with hazard stripes.
    outline(box(t, k.paint, tw * 0.9, len * 0.5, 0.06, 0, len * 0.7, -0.17), k.seam);
    for (const x of [-0.12, 0, 0.12]) box(t, k.dim, 0.04, len * 0.3, 0.02, x, len * 0.7, -0.205, 0, 0, 0.6);
  },

  // The samurai: a crested war helmet with a layered neck guard and a snarling
  // mask, shoulder and thigh guards of laced plates, headband tails and two swords.
  ronin(k, { t, head, len, tw, leg, p }) {
    ball(head, k.paint, 0.2, 0, 0.03, 0, 0.95, 0.8, 1.05);
    box(head, k.metal, 0.05, 0.05, 0.05, 0, 0.2, 0);                       // the knob on the crown
    box(head, k.paint, 0.38, 0.03, 0.14, 0, 0.06, -0.21, -0.25);            // peak
    // Mask: glowing eyes, bared teeth.
    box(head, k.dark, 0.3, 0.16, 0.14, 0, -0.07, -0.12);
    box(head, k.paint, 0.16, 0.06, 0.08, 0, -0.17, -0.15, 0.3);
    for (const x of [-0.045, -0.015, 0.015, 0.045]) box(head, k.metal, 0.018, 0.035, 0.02, x, -0.105, -0.195);
    // Neck guard: three plates, each wider and lower than the last.
    for (let i = 0; i < 3; i++) {
      slab(head, k.paint, [[0.04, -0.0 - i * 0.06], [0.3 + i * 0.05, -0.14 - i * 0.07], [0.27 + i * 0.05, -0.19 - i * 0.07], [0.02, -0.06 - i * 0.06]], 0.42 + i * 0.08, { bevel: 0 });
      box(head, k.dim, 0.36 + i * 0.08, 0.015, 0.02, 0, -0.165 - i * 0.07, 0.29 + i * 0.05);   // lacing
    }
    mirror((sx) => {
      box(head, k.neon, 0.07, 0.025, 0.03, sx * 0.07, -0.03, -0.19, 0, 0, sx * 0.3);          // eye
      plate(head, k.neon, [[0.02, 0], [0.11, 0.24], [0.24, 0.36], [0.08, 0.27], [0, 0.07]], 0.02, sx * 0.02, 0.12, -0.19, -0.2, sx > 0 ? 0 : Math.PI, 0);   // crest
      outline(box(head, k.paint, 0.03, 0.14, 0.1, sx * 0.21, -0.02, -0.08, 0, sx * -0.5), k.edge);   // the helmet's turned-back wings
      // Headband tails, streaming.
      limb(head, k.red, [sx * 0.05, 0.0, 0.2], [sx * 0.11, 0.02, 0.56], 0.05, 0.012);
      limb(head, k.red, [sx * 0.11, 0.02, 0.56], [sx * 0.2, -0.08, 0.84], 0.04, 0.012);
      // Shoulder guards: four plates stepping down the arm.
      for (let i = 0; i < 4; i++) {
        box(t, k.paint, 0.22, 0.035, 0.32, sx * (tw / 2 + 0.07 + i * 0.022), len - 0.0 - i * 0.07, 0.03, 0, 0, sx * -0.38);
        box(t, k.dim, 0.02, 0.02, 0.3, sx * (tw / 2 + 0.17 + i * 0.022), len - 0.065 - i * 0.07, 0.03);
      }
      // Thigh guards hanging from the belt.
      const hip = [sx * 0.27, p.hip[0] + 0.1, p.hip[1] - 0.02], to = [sx * 0.34, p.hip[0] + (p.knee[0] - p.hip[0]) * 0.6 + 0.09, p.hip[1] + (p.knee[1] - p.hip[1]) * 0.6];
      outline(limb(leg(sx), k.paint, hip, to, 0.035, 0.2), k.seam);
      limb(leg(sx), k.dim, [hip[0] + sx * 0.02, (hip[1] + to[1]) / 2, (hip[2] + to[2]) / 2 - 0.1], [hip[0] + sx * 0.02, (hip[1] + to[1]) / 2, (hip[2] + to[2]) / 2 + 0.1], 0.02, 0.02);
    });
    // Body armour: laced bands right round.
    for (let i = 0; i < 4; i++) {
      box(t, k.paint, tw + 0.02 - (3 - i) * 0.025, len * 0.17, 0.33, 0, len * (0.16 + i * 0.22) + 0.06, 0);
      box(t, k.dim, tw * 0.7, 0.015, 0.345, 0, len * (0.27 + i * 0.22) + 0.06, 0);
    }
    // The long sword across the back, hilt over the right shoulder; the short one at the hip.
    limb(t, k.dark, [-0.24, len * 0.0, 0.22], [0.22, len * 1.06, 0.22], 0.055, 0.04);
    box(t, k.metal, 0.13, 0.03, 0.1, 0.225, len * 1.08, 0.22, 0, 0, -0.42);
    limb(t, k.paint, [0.23, len * 1.1, 0.22], [0.31, len * 1.4, 0.22], 0.045, 0.04);
    for (const f of [1.17, 1.25, 1.33]) box(t, k.neon, 0.055, 0.02, 0.05, 0.23 + (f - 1.1) * 0.27, len * f, 0.22, 0, 0, -0.42);
    limb(t, k.dark, [-0.25, 0.1, -0.2], [-0.27, -0.06, 0.34], 0.045, 0.035);
    limb(t, k.paint, [-0.25, 0.1, -0.2], [-0.245, 0.14, -0.36], 0.04, 0.035);
    box(t, k.metal, 0.09, 0.09, 0.025, -0.25, 0.1, -0.2, 0.3);
  },

  // The wraith: a helmet shaped like a skull, its visor a cross (a bar across the
  // eyes, a bar down through the nose and teeth) with light behind it; ribs showing
  // on the chest, clawed gauntlets and a torn cloak streaming out behind.
  phantom(k, { r, t, head, len, tw, arm, p }) {
    // Gloss black, and it stays black under any shop finish.
    const bone = { ...paint('#15131f', 'lit', 'metal'), name: 'skull' };
    outline(ball(head, bone, 0.19, 0, 0.1, 0.03, 0.97, 0.84, 1.12), k.seam, 30);   // cranium
    outline(tbox(head, bone, 0.11, 0.13, 0.27, 0.23, 0.21, 0, -0.17, -0.06), k.seam);   // cheeks narrowing to the chin
    box(head, bone, 0.3, 0.03, 0.05, 0, 0.068, -0.165, 0.2);               // brow
    outline(box(head, k.dark, 0.285, 0.07, 0.06, 0, 0.02, -0.16), k.edge);  // the bar across the eyes, rimmed with light
    outline(box(head, k.dark, 0.05, 0.2, 0.05, 0, -0.085, -0.15, -0.2), k.edge);   // the bar down the face
    box(head, k.dim, 0.016, 0.15, 0.02, 0, -0.09, -0.172, -0.2);
    box(head, k.paint, 0.035, 0.03, 0.3, 0, 0.26, 0.05);                   // a ridge over the crown
    mirror((sx) => {
      box(head, k.neon, 0.075, 0.03, 0.02, sx * 0.075, 0.02, -0.19, 0, 0, sx * 0.2);          // eyes
      box(head, bone, 0.06, 0.04, 0.06, sx * 0.115, -0.04, -0.15, 0, 0, sx * 0.45);           // cheekbone
      for (const x of [0.04, 0.062]) box(head, k.dim, 0.01, 0.055, 0.02, sx * x, -0.125, -0.142, -0.2);    // teeth
      box(head, k.steel, 0.03, 0.09, 0.09, sx * 0.18, 0.02, 0.04);                           // where the visor hinges
      // Ribs.
      for (let i = 0; i < 3; i++) box(t, k.dim, tw * 0.36, 0.03, 0.02, sx * tw * 0.21, len * (0.5 + i * 0.16), -0.195, 0, 0, sx * 0.3);
      // The mantle over the shoulders, a spine standing on each.
      outline(box(t, k.suit, 0.28, 0.07, 0.4, sx * (tw / 2 + 0.02), len + 0.05, 0.03, 0, 0, sx * -0.3), k.seam);
      spike(t, k.paint, 0.045, 0.2, sx * (tw / 2 + 0.1), len + 0.14, 0.03, 0, 0, sx * -0.5);
      // Claws.
      const [hy, hz] = p.hand, x = sx * p.reach;
      for (const dx of [-0.04, 0, 0.04]) spike(arm(sx), k.metal, 0.016, 0.11, x + dx, hy + 0.11, hz - 0.07, -0.6);
    });
    box(t, k.dim, 0.03, len * 0.44, 0.02, 0, len * 0.66, -0.195);          // breastbone
    box(t, k.neon, 0.07, 0.07, 0.02, 0, len * 0.94, -0.2, 0, 0, Math.PI / 4);   // the clasp
    // The cloak: tatters from the back of the helmet, streaming back between the tail fins.
    const y0 = p.head[0] - 0.02, z0 = p.head[1] + 0.2;
    [[-0.1, 0.78, 0.1, 0.02], [0, 1.1, 0.14, 0.1], [0.1, 0.9, 0.11, 0.05]].forEach(([x, far, w, lift], i) => {
      const a = [x, y0, z0], b = [x * 1.5, y0 + 0.1 + lift, z0 + far * 0.5], c = [x * 1.9, y0 + lift - 0.02, z0 + far];
      limb(r, k.suit, a, b, w, 0.014);
      limb(r, k.suit, b, c, w * 0.75, 0.014);
      box(r, i === 1 ? k.neon : k.dim, w * 0.6, 0.02, 0.02, c[0], c[1], c[2]);
    });
  },

  // The angel: a winged helm with a cross-slit visor under a gold crown, gold
  // shoulder plates, and a pair of feathered wings spread from the back.
  seraph(k, { t, head, len, tw }) {
    ball(head, k.suit, 0.2, 0, 0, 0, 0.9, 1, 1.05);
    box(head, k.dark, 0.2, 0.035, 0.1, 0, 0.02, -0.165);                   // visor: a cross
    box(head, k.dark, 0.035, 0.2, 0.1, 0, -0.04, -0.165);
    box(head, k.dim, 0.14, 0.012, 0.02, 0, 0.02, -0.217);
    box(head, k.paint, 0.38, 0.04, 0.3, 0, 0.09, -0.02);                   // brow band
    // The crown: a gold band on the crown of the helm, five points, a glowing tip on each.
    const band = part(head, new THREE.CylinderGeometry(0.1, 0.09, 0.05, 10, 1, true), k.paint);
    band.position.y = 0.19;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2, x = Math.cos(a) * 0.095, z = Math.sin(a) * 0.095;
      spike(head, k.paint, 0.024, 0.07, x, 0.245, z);
      part(head, new THREE.OctahedronGeometry(0.014), k.dim).position.set(x, 0.285, z);
    }
    mirror((sx) => {
      // Helm wings: three feathers swept back from each temple.
      for (let i = 0; i < 3; i++) box(head, i ? k.suit : k.paint, 0.02, 0.07, 0.26 - i * 0.05, sx * 0.19, 0.06 + i * 0.065, 0.08 + i * 0.02, 0.35 + i * 0.25, sx * 0.25);
      // Shoulder plates, two deep.
      outline(box(t, k.paint, 0.22, 0.12, 0.32, sx * (tw / 2 + 0.07), len + 0.02, 0.02, 0, 0, sx * -0.25), k.seam);
      outline(box(t, k.paint, 0.16, 0.09, 0.28, sx * (tw / 2 + 0.15), len - 0.08, 0.02, 0, 0, sx * -0.6), k.seam);
      // A wing: five feathers fanned from a gold root on the shoulder blade, splayed
      // out clear of the bike's halo.
      const wing = new THREE.Group();
      wing.position.set(sx * 0.13, len * 0.74, 0.17);
      wing.rotation.y = sx * 0.75;
      t.add(wing);
      box(wing, k.paint, 0.07, 0.2, 0.14, 0, 0, 0.04);
      [[1.3, 0.4], [1.05, 0.52], [0.8, 0.64], [0.55, 0.72], [0.3, 0.66]].forEach(([a, l], i) => {
        const f = box(wing, k.suit, 0.022, l, 0.13, i * 0.012, Math.sin(a) * (l / 2 + 0.04), Math.cos(a) * (l / 2 + 0.04), Math.PI / 2 - a);
        outline(f, k.seam);
        box(f, i === 2 ? k.neon : k.paint, 0.028, 0.07, 0.1, 0, l / 2, 0);
      });
    });
    // A gold spine and a sun on the back.
    box(t, k.paint, 0.08, len * 0.7, 0.03, 0, len * 0.45, 0.165);
    const sun = part(t, new THREE.CylinderGeometry(0.09, 0.09, 0.03, 8), k.paint);
    sun.position.set(0, len * 0.8, 0.17);
    sun.rotation.x = Math.PI / 2;
    box(t, k.dim, 0.06, 0.06, 0.02, 0, len * 0.8, 0.19, 0, 0, Math.PI / 4);
  },
};

// How each rider is built: shoulder and waist width, how thick the limbs are, the
// size of the shoulder caps (0 for riders whose gear brings its own) and whether the
// piping down the limbs is fully lit.
const BUILD = {
  spectre: { waist: 0.3, pad: 0.85, lit: true },
  viper: { torso: 0.4, waist: 0.3, limb: 0.9, pad: 0 },
  hornet: { waist: 0.28, pad: 1 },
  mantis: { torso: 0.34, waist: 0.24, limb: 0.72, pad: 0 },
  juggernaut: { torso: 0.54, waist: 0.46, limb: 1.25, pad: 0 },
  ronin: { pad: 0 },
  phantom: { torso: 0.4, waist: 0.28, limb: 0.9, pad: 0 },
  seraph: { pad: 0 },
};

// Every rider shares one body: a tapered torso with a breastplate, armoured limbs
// with piping down the outside, boots with soles and fists on the controls.
// `loose` gives the rider joints (listed in `userData.limbs`): shoulders, elbows,
// hips, knees and the neck, each a pivot that everything below it hangs from, so a
// thrown rider can fall as a jointed body (ragdoll.js). `userData.skeleton` says where
// those joints are. A riding rider is one welded piece.
function makeRider(k, design, loose = false) {
  const p = POSES[design];
  const { torso: tw, waist, limb: lw, pad, lit } = { torso: 0.44, waist: 0.32, limb: 1, pad: 1, lit: false, ...BUILD[design] };
  const pipe = lit ? k.neon : k.dim;
  const r = new THREE.Group();
  const limbs = [];
  // A group that turns about `joint`; parts go in it at their usual coordinates.
  // `from` is the limb this one grows out of (an elbow hangs from the upper arm).
  const hang = (joint, kind, side, from = r) => {
    if (!loose) return r;
    const pivot = new THREE.Group(), inner = new THREE.Group();
    pivot.position.set(...joint);
    pivot.userData.joint = true;
    inner.position.set(-joint[0], -joint[1], -joint[2]);
    pivot.add(inner);
    from.add(pivot);
    limbs.push({ pivot, kind, side });
    return inner;
  };
  const at = (joint, x = 0) => [x, joint[0], joint[1]];
  // Which way a joint sticks out: from the middle of the limb to the joint.
  const bend = (a, j, b) => j.map((v, i) => v - (a[i] + b[i]) / 2);
  const legs = {}, arms = {};
  const skeleton = { hip: at(p.hip), chest: at(p.chest), head: at(p.head), look: p.look, arm: {}, leg: {} };
  // Legs
  mirror((sx) => {
    const x = sx * 0.3, hip = at(p.hip, sx * 0.19), knee = at(p.knee, x), foot = at(p.foot, x);
    const thigh = legs[sx] = hang(hip, 'leg', sx), leg = hang(knee, 'shin', sx, thigh);
    skeleton.leg[sx] = [hip, knee, foot];
    const out = bend(hip, knee, foot);
    const th = seg(thigh, hip, knee, out), sh = seg(leg, knee, foot, out);
    tbox(th.g, k.suit, 0.19 * lw, 0.2 * lw, 0.14 * lw, 0.15 * lw, th.len);
    tbox(th.g, k.paint, 0.15 * lw, 0.03, 0.12 * lw, 0.03, th.len * 0.62, 0, th.len * 0.16, th.f * 0.095 * lw);   // thigh plate
    box(th.g, pipe, 0.02, th.len * 0.6, 0.03, sx * 0.088 * lw, th.len * 0.5, 0);
    tbox(sh.g, k.suit, 0.14 * lw, 0.15 * lw, 0.1 * lw, 0.11 * lw, sh.len);
    tbox(sh.g, k.paint, 0.13 * lw, 0.04, 0.1 * lw, 0.04, sh.len * 0.8, 0, sh.len * 0.08, sh.f * 0.075 * lw);    // shin guard
    box(sh.g, pipe, 0.02, sh.len * 0.6, 0.03, sx * 0.066 * lw, sh.len * 0.5, 0);
    const cap = box(leg, k.paint, 0.15 * lw, 0.12 * lw, 0.12 * lw, ...knee, Math.PI / 4);                       // kneecap
    cap.position.addScaledVector(new THREE.Vector3(...out).normalize(), 0.05 * lw);
    const toe = [x, p.foot[0] + p.toe[0], p.foot[1] + p.toe[1]];
    const bt = seg(leg, foot, toe, bend(foot, knee, foot));
    box(leg, k.dark, 0.16 * lw, 0.13, 0.16 * lw, ...foot);                                                    // ankle
    tbox(bt.g, k.dark, 0.15 * lw, 0.13, 0.13 * lw, 0.09, bt.len + 0.04, 0, -0.02, 0);                         // boot
    box(bt.g, k.tyre, 0.155 * lw, bt.len + 0.06, 0.025, 0, bt.len / 2, -bt.f * 0.06);                         // sole
    box(bt.g, k.paint, 0.14 * lw, 0.06, 0.07, 0, bt.len, bt.f * 0.015);                                       // toecap
  });
  // Torso runs from the hips to the shoulders, its back facing away from the bike.
  const dy = p.chest[0] - p.hip[0], dz = p.chest[1] - p.hip[1], len = Math.hypot(dy, dz);
  const t = new THREE.Group();
  t.position.set(0, p.hip[0], p.hip[1]);
  t.rotation.x = Math.atan2(dz, dy);
  r.add(t);
  box(t, k.dark, waist + 0.07, 0.16, 0.3, 0, 0.03, 0);                                                        // hips and belt
  tbox(t, k.suit, waist, 0.25, tw * 0.88, 0.29, len * 0.55, 0, 0.06, 0);                                      // waist
  outline(tbox(t, k.suit, tw * 0.88, 0.29, tw, 0.31, len * 0.45 + 0.06, 0, 0.06 + len * 0.55, 0), k.seam);    // chest
  tbox(t, k.paint, tw * 0.66, 0.05, tw * 0.84, 0.05, len * 0.36, 0, len * 0.62, -0.155);                      // breastplate
  box(t, k.dark, tw * 0.5, 0.07, 0.26, 0, len + 0.13, 0);                                                     // collar
  // Arms bend at the elbow on the way to the controls.
  const [hy, hz] = p.hand;
  mirror((sx) => {
    const sh = [sx * (tw / 2 + 0.05), p.chest[0], p.chest[1]], hand = [sx * p.reach, hy, hz];
    const el = [(sh[0] + hand[0]) / 2 + sx * 0.07, (sh[1] + hand[1]) / 2 - 0.07, (sh[2] + hand[2]) / 2 + 0.07];
    const upper = hang(sh, 'arm', sx), arm = arms[sx] = hang(el, 'fore', sx, upper);
    skeleton.arm[sx] = [sh, el, hand];
    const out = bend(sh, el, hand);
    const up = seg(upper, sh, el, out), fo = seg(arm, el, hand, out);
    tbox(up.g, k.suit, 0.14 * lw, 0.14 * lw, 0.11 * lw, 0.11 * lw, up.len);
    box(up.g, pipe, 0.02, up.len * 0.5, 0.03, sx * 0.064 * lw, up.len * 0.5, 0);
    tbox(fo.g, k.suit, 0.1 * lw, 0.1 * lw, 0.085 * lw, 0.085 * lw, fo.len);
    tbox(fo.g, k.paint, 0.13 * lw, 0.13 * lw, 0.105 * lw, 0.105 * lw, fo.len * 0.5, 0, fo.len * 0.2, 0);      // bracer
    box(arm, k.dark, 0.11 * lw, 0.11 * lw, 0.11 * lw, ...el);                                                 // elbow
    box(arm, k.dark, 0.11 * lw, 0.1, 0.13, hand[0], hy, hz + 0.01);                                           // fist
    box(arm, k.paint, 0.12 * lw, 0.035, 0.1, hand[0], hy + 0.06, hz);                                         // knuckles
    if (pad) ball(upper, k.paint, 0.11 * pad, sh[0] + sx * 0.02, sh[1] + 0.03, sh[2], 1.1, 0.8, 1.25, 0);       // shoulder cap
  });
  const neck = hang(at(p.chest), 'head', 0);
  limb(neck, k.dark, at(p.chest), at(p.head), 0.13);                                                             // neck
  const head = new THREE.Group();
  head.position.set(0, p.head[0], p.head[1]);
  head.rotation.x = p.look; // eyes on the road whatever the crouch
  neck.add(head);
  GEAR[design](k, { r, t, head, len, tw, p, arm: (sx) => arms[sx], leg: (sx) => legs[sx] });
  r.userData.limbs = limbs;
  r.userData.skeleton = skeleton;
  return r;
}

// ---------- Shared machine parts ----------
function headlamp(k, m, w, h, y, z, x = 0) {
  box(m, k.hot, w, h, 0.04, x, y, z);
  if (x >= 0) glow(m, '#ffffff', 0.34, 0, y, z - 0.08, 0.45);
}

// Two fork legs from the axle up to the yoke.
function fork(k, m, axle, top, x, r = 0.03) {
  mirror((sx) => {
    tube(m, k.metal, [sx * x, axle[0], axle[1]], [sx * x, top[0], top[1]], r, 5);
    box(m, k.steel, 0.05, 0.12, 0.12, sx * x, axle[0], axle[1]);
  });
  box(m, k.steel, x * 2 + 0.08, 0.05, 0.12, 0, top[0], top[1]);
}

// Two arms from the frame back to the rear axle.
function swingarm(k, m, pivot, axle, x, p = k.metal, h = 0.07) {
  mirror((sx) => {
    limb(m, p, [sx * x, pivot[0], pivot[1]], [sx * x, axle[0], axle[1]], 0.04, h);
    box(m, k.steel, 0.05, 0.12, 0.12, sx * x, axle[0], axle[1]);
  });
}

// ---------- The eight machines ----------
const DESIGNS = {
  // Two see-through hoops with a slim wedge slung between them. An arch grips each
  // hoop from above; a light blade runs the length of the flank.
  spectre(k, m) {
    const zf = -1.1, zr = 1.06, r = 0.46, R = r + 0.08;
    // One bone-shaped shell: its shoulders reach up over both hoops and the rider lies in the dip.
    const cut = (zc, dir, a) => [zc + dir * R * Math.cos(a), r + R * Math.sin(a)];
    const body = [[-1.0, 1.07], [-0.66, 1.0], [-0.3, 0.84], [0.2, 0.82], [0.62, 0.98], [0.96, 1.07]];
    for (const a of [1.4, 0.96, 0.52, 0.09, -0.35]) body.push(cut(zr, -1, a));
    body.push([0.3, 0.2], [-0.3, 0.2]);
    for (const a of [-0.35, 0.09, 0.52, 0.96, 1.4]) body.push(cut(zf, 1, a));
    outline(slab(m, k.hull, body, 0.3), k.seam);
    slab(m, k.paint, [[-0.98, 1.09], [-0.66, 1.02], [-0.3, 0.86], [-0.3, 0.8], [-0.7, 0.93], [-0.96, 1.0]], 0.2, { bevel: 0.02 });
    slab(m, k.paint, [[0.94, 1.09], [0.62, 1.0], [0.36, 0.9], [0.4, 0.84], [0.7, 0.93], [0.92, 1.0]], 0.2, { bevel: 0.02 });
    box(m, k.dark, 0.24, 0.05, 0.5, 0, 0.855, 0.06, -0.03);                     // seat
    // Thin guards carry the line on over each hoop, each ending in a lamp.
    outline(arc(m, k.hull, R + 0.01, 0.05, r, zf, 0.2, 1.75, { segs: 8 }), k.seam, 40);
    outline(arc(m, k.hull, R + 0.01, 0.05, r, zr, 1.4, 2.9, { segs: 8 }), k.seam, 40);
    mirror((sx) => {
      arc(m, k.neon, R + 0.01, 0.018, r, zf, 0.3, 1.5, { x: sx * 0.056, sides: 3, segs: 8 });
      arc(m, k.neon, R + 0.01, 0.018, r, zr, 1.6, 2.8, { x: sx * 0.056, sides: 3, segs: 8 });
      box(m, k.neon, 0.02, 0.03, 1.0, sx * 0.165, 0.5, 0.0);                    // light blade
      for (const z of [-0.3, -0.2, -0.1]) box(m, k.dim, 0.02, 0.1, 0.03, sx * 0.165, 0.33, z, -0.5);   // vents
      digit(m, k.hot, 1, 0.14, sx, sx * 0.168, 0.68, -0.34);
      ring(m, k.neon, 0.05, 0.085, sx * 0.172, 0.36, 0.16, 'x', sx, 8);
      box(m, k.steel, 0.03, 0.1, 0.1, sx * 0.11, r - 0.33, zf + 0.12);          // rollers the hoops ride on
      box(m, k.steel, 0.03, 0.1, 0.1, sx * 0.11, r - 0.33, zr - 0.12);
    });
    slab(m, k.paint, [[-1.7, 0.56], [-1.6, 0.74], [-1.5, 0.7], [-1.56, 0.56]], 0.14, { bevel: 0.02 });   // beak
    headlamp(k, m, 0.12, 0.05, 0.6, -1.7);
    slab(m, k.paint, [[1.3, 1.0], [1.62, 1.3], [1.6, 0.84], [1.5, 0.8]], 0.03, { bevel: 0 });            // tail fin
    box(m, k.red, 0.2, 0.05, 0.04, 0, 0.62, 1.63, 0.3);
    // The coil that drives it, seen through a port in the belly.
    tube(m, k.dark, [-0.17, 0.36, 0.16], [0.17, 0.36, 0.16], 0.12, 8);
    tube(m, k.metal, [0, 0.36, 0.5], [0, 0.4, 0.66], 0.05, 6);                  // thruster
    tube(m, k.neon, [0, 0.4, 0.655], [0, 0.401, 0.67], 0.04, 6);
    controls(k, m, 'spectre');
    return { wheels: [wheel(k, m, { r, z: zf, w: 0.16, style: 'hoop' }), wheel(k, m, { r, z: zr, w: 0.2, style: 'hoop' })], exhausts: [[0, 0.4, 0.7]] };
  },

  // Dragster: a tiny front wheel on a long fork, a huge turbine-faced rear wheel
  // with a jet engine riding on top of it, a hooded snake's head and a wheelie bar.
  viper(k, m) {
    const zf = -1.26, zr = 0.84, rf = 0.29, rr = 0.58;
    outline(slab(m, k.hull, [[-1.0, 0.56], [-0.96, 0.8], [-0.7, 0.86], [-0.2, 0.74], [0.18, 0.6], [0.22, 0.4], [0.06, 0.24], [-0.6, 0.22], [-0.9, 0.36]], 0.28), k.seam);
    slab(m, k.paint, [[-0.94, 0.82], [-0.7, 0.88], [-0.2, 0.76], [-0.2, 0.7], [-0.7, 0.8]], 0.2, { bevel: 0.02 });
    for (const z of [-0.62, -0.5, -0.38]) box(m, k.dark, 0.29, 0.2, 0.035, 0, 0.5, z, -0.45);    // gills
    // Hood and fangs.
    mirror((sx) => {
      // Stands ahead of the rider with a notch in the middle to see through.
      outline(plate(m, k.paint, [[0, 0], [0.3, 0.2], [0.34, 0.44], [0.2, 0.56], [0, 0.4]], 0.04, sx * 0.02, 0.66, -1.1, 0.3, sx > 0 ? 0 : Math.PI, 0), k.edge);
      const fang = part(m, new THREE.ConeGeometry(0.035, 0.26, 4), k.hot);
      fang.rotation.x = Math.PI - 0.35;
      fang.position.set(sx * 0.09, 0.62, -1.24);
      box(m, k.neon, 0.07, 0.035, 0.03, sx * 0.15, 0.98, -1.2, 0.5, 0, sx * 0.4);  // eyes
    });
    slab(m, k.hull, [[-1.34, 0.72], [-1.06, 1.06], [-0.94, 0.8], [-1.02, 0.66]], 0.22, { bevel: 0.03 });
    headlamp(k, m, 0.12, 0.05, 0.78, -1.33);
    fork(k, m, [rf, zf], [0.72, -1.0], 0.115, 0.028);
    // Rear end: fat swingarm, the turbine and its stays, the wheelie bar.
    swingarm(k, m, [0.42, 0.1], [rr, zr], 0.27, k.steel, 0.12);
    const jet = tube(m, k.hull, [0, 1.36, 0.3], [0, 1.4, 1.3], 0.2, 10, 0.16);
    outline(jet, k.seam, 50);
    tube(m, k.metal, [0, 1.352, 0.06], [0, 1.36, 0.3], 0.03, 8, 0.15);          // intake cone
    tube(m, k.neon, [0, 1.36, 0.28], [0, 1.361, 0.32], 0.215, 10);               // intake lip
    tube(m, k.metal, [0, 1.4, 1.3], [0, 1.404, 1.42], 0.16, 10, 0.12);           // nozzle
    ring(m, k.neon, 0.085, 0.125, 0, 1.404, 1.425, 'z', 1, 10);
    ring(m, k.dim, 0, 0.085, 0, 1.404, 1.424, 'z', 1, 10);
    for (const z of [0.55, 0.8, 1.05]) tube(m, k.dim, [0, 1.36 + z * 0.04, z], [0, 1.361 + z * 0.04, z + 0.03], 0.2 - (z - 0.3) * 0.04, 10);
    mirror((sx) => {
      tube(m, k.metal, [sx * 0.27, rr, zr], [sx * 0.14, 1.26, 0.62], 0.028, 4);
      tube(m, k.metal, [sx * 0.27, rr, zr], [sx * 0.13, 1.28, 1.14], 0.028, 4);
      tube(m, k.steel, [sx * 0.27, rr - 0.04, zr], [sx * 0.14, 0.1, 1.5], 0.022, 4);   // wheelie bar
      tube(m, k.metal, [sx * 0.19, 0.3, -0.7], [sx * 0.19, 0.3, 0.2], 0.05, 6);        // side pipes
      tube(m, k.neon, [sx * 0.19, 0.3, 0.18], [sx * 0.19, 0.3, 0.22], 0.058, 6);
      digit(m, k.hot, 2, 0.14, sx, sx * 0.158, 0.52, -0.45);
      box(m, k.neon, 0.02, 0.03, 0.7, sx * 0.155, 0.38, -0.36, -0.08);
    });
    tube(m, k.metal, [-0.17, 0.09, 1.5], [0.17, 0.09, 1.5], 0.07, 8);
    box(m, k.dark, 0.22, 0.05, 0.4, 0, 0.7, 0.0, -0.36);                         // seat pad
    box(m, k.red, 0.2, 0.05, 0.04, 0, 1.2, 1.36);
    controls(k, m, 'viper');
    return {
      wheels: [wheel(k, m, { r: rf, z: zf, w: 0.16, style: 'blade' }), wheel(k, m, { r: rr, z: zr, w: 0.42, style: 'turbine' })],
      exhausts: [[0, 1.4, 1.46]],
    };
  },

  // Sport bike with a wasp's body: a beaked fairing, a banded tail that climbs to
  // a stinger, and two glassy wings swept back from behind the seat.
  hornet(k, m) {
    const zf = -1.06, zr = 1.0, r = 0.43;
    outline(slab(m, k.paint, [[-1.38, 0.84], [-1.14, 1.04], [-0.74, 1.1], [-0.56, 1.0], [-0.6, 0.86], [-0.9, 0.9]], 0.32), k.seam);   // nose
    outline(slab(m, k.paint, [[-0.56, 0.88], [-0.54, 1.0], [-0.3, 1.07], [0.0, 1.0], [0.16, 0.86], [0.1, 0.8]], 0.3), k.seam);        // tank
    outline(slab(m, k.hull, [[-0.6, 0.86], [0.1, 0.8], [0.22, 0.6], [0.04, 0.34], [-0.3, 0.24], [-0.56, 0.3], [-0.64, 0.5]], 0.36), k.seam); // belly
    slab(m, k.dark, [[-1.04, 1.08], [-0.66, 1.22], [-0.58, 1.06]], 0.22, { bevel: 0.01 });                                           // screen
    box(m, k.dark, 0.33, 0.05, 0.2, 0, 1.03, -0.94, 0.25);                                                                           // wasp band on the nose
    for (const z of [-0.4, -0.28, -0.16]) box(m, k.dim, 0.37, 0.16, 0.025, 0, 0.5, z, -0.4);                                          // vents
    // Tail: seat, then three bands rising to the sting.
    box(m, k.dark, 0.26, 0.06, 0.4, 0, 0.9, 0.36, 0.1);
    outline(slab(m, k.paint, [[0.14, 0.7], [0.18, 0.86], [0.56, 0.94], [1.0, 1.12], [1.34, 1.26], [1.02, 0.98], [0.6, 0.76]], 0.24), k.seam);
    for (const [z, y, h] of [[0.72, 0.9, 0.2], [0.98, 1.04, 0.18], [1.2, 1.15, 0.13]]) box(m, k.dark, 0.3, h, 0.09, 0, y, z, 0.42);
    const sting = part(m, new THREE.ConeGeometry(0.05, 0.36, 4), k.neon);
    sting.rotation.x = Math.PI / 2 + 0.5;
    sting.position.set(0, 1.32, 1.46);
    box(m, k.red, 0.16, 0.04, 0.04, 0, 1.12, 1.3, 0.4);
    mirror((sx) => {
      // Wings.
      outline(fin(m, k.glass, [[0, 0], [0.08, 0.2], [0.7, 0.42], [0.86, 0.3], [0.4, 0.05]], 0.012, [sx * 0.1, 0.98, 0.44], sx, 0.5, 0.22), k.seam);
      // Nose winglets and the twin eyes.
      outline(box(m, k.paint, 0.26, 0.025, 0.2, sx * 0.28, 0.9, -1.0, 0, sx * -0.3, sx * -0.3), k.seam);
      box(m, k.hot, 0.07, 0.05, 0.04, sx * 0.08, 0.93, -1.3, -0.6);
      tube(m, k.metal, [sx * 0.08, 0.96, 0.9], [sx * 0.08, 1.0, 1.16], 0.04, 6);                        // under-tail pipes
      tube(m, k.neon, [sx * 0.08, 1.0, 1.15], [sx * 0.08, 1.002, 1.18], 0.046, 6);
      digit(m, k.hot, 3, 0.15, sx, sx * 0.195, 0.68, -0.2);
      box(m, k.neon, 0.02, 0.03, 0.56, sx * 0.19, 0.85, -0.26, -0.085);
    });
    glow(m, '#ffffff', 0.42, 0, 0.94, -1.38, 0.5);
    fork(k, m, [r, zf], [1.0, -0.8], 0.11);
    arc(m, k.paint, r + 0.06, 0.04, r, zf, 0.9, 2.3, { segs: 6 });                                      // front mudguard
    swingarm(k, m, [0.46, 0.08], [r, zr], 0.17);
    tube(m, k.dim, [0, 0.52, 0.22], [0, 0.82, 0.4], 0.035, 5);                                           // shock
    controls(k, m, 'hornet');
    return {
      wheels: [wheel(k, m, { r, z: zf, w: 0.18, style: 'spoke' }), wheel(k, m, { r, z: zr, w: 0.26, style: 'spoke' })],
      exhausts: [[-0.08, 1.0, 1.2], [0.08, 1.0, 1.2]],
    };
  },

  // All bones: an open tube frame around a bare reactor, tall thin wheels, a small
  // wedge head on a long neck and a pair of folded claws reaching past the front wheel.
  mantis(k, m) {
    const zf = -1.0, zr = 1.02, r = 0.5;
    const H = [1.02, -0.62], T = [1.0, 0.0], S = [0.98, 0.5], B1 = [0.36, -0.32], B2 = [0.36, 0.3], A = [r, zr];
    mirror((sx) => {
      const x = sx * 0.13, at = (n) => [x, n[0], n[1]];
      for (const [a, b] of [[H, T], [T, S], [H, B1], [B1, B2], [B2, S], [T, B1], [T, B2]]) tube(m, k.metal, at(a), at(b), 0.028, 4);
      tube(m, k.metal, at(S), at(A), 0.024, 4);
      tube(m, k.metal, at(B2), at(A), 0.03, 4);
      tube(m, k.neon, [x, 0.36, -0.3], [x, 0.36, 0.28], 0.012, 3);
      // Claws: up and out from the shoulder, then folded down ahead of the wheel.
      const cx = sx * 0.3;
      tube(m, k.metal, [x, 0.96, -0.66], [cx, 1.24, -1.12], 0.03, 4);
      outline(slab(m, k.paint, [[-1.1, 1.3], [-1.22, 1.28], [-1.68, 0.68], [-1.63, 0.58], [-1.53, 0.74], [-1.5, 0.84], [-1.42, 0.86], [-1.4, 0.96], [-1.32, 0.98], [-1.3, 1.08], [-1.22, 1.1], [-1.2, 1.2]], 0.045, { bevel: 0, x: cx }), k.edge);
      box(m, k.hot, 0.06, 0.06, 0.06, cx, 1.24, -1.12);
      // Eyes.
      const eye = part(m, new THREE.IcosahedronGeometry(0.055, 0), k.hot);
      eye.position.set(sx * 0.12, 1.14, -1.0);
      // Abdomen ribs.
      tube(m, k.metal, [x, 0.98, 0.5], [sx * 0.03, 1.5, 1.44], 0.022, 4);
      digit(m, k.hot, 4, 0.13, sx, sx * 0.1, 1.16, 0.84);
    });
    for (const [n, w] of [[H, 0.3], [T, 0.3], [S, 0.3], [B1, 0.3], [B2, 0.3]]) tube(m, k.steel, [-w / 2, n[0], n[1]], [w / 2, n[0], n[1]], 0.035, 5);
    // Head.
    outline(slab(m, k.hull, [[-1.22, 1.0], [-0.98, 1.24], [-0.84, 1.2], [-0.86, 1.02]], 0.2, { bevel: 0.03 }), k.seam);
    tube(m, k.metal, [0, 1.02, -0.62], [0, 1.08, -0.9], 0.04, 5);
    glow(m, '#ffffff', 0.36, 0, 1.1, -1.2, 0.45);
    // Reactor: a bright core in a cage, with a heat sink above.
    const core = part(m, new THREE.OctahedronGeometry(0.15, 0), k.neon);
    core.position.set(0, 0.66, 0.0);
    core.scale.set(0.75, 1.15, 1.3);
    const cage = part(m, new THREE.OctahedronGeometry(0.24, 0), k.steel);
    cage.position.copy(core.position);
    cage.scale.copy(core.scale);
    cage.userData.paint = null; // only its edges are kept
    outline(cage, paint('#ffffff', 'line'), 1);
    glow(m, k.color, 0.7, 0, 0.66, 0.0, 0.45);
    for (const z of [-0.14, 0.0, 0.14]) box(m, k.steel, 0.2, 0.03, 0.08, 0, 0.94, z);
    // Seat pad and the long tail.
    box(m, k.dark, 0.2, 0.05, 0.44, 0, 1.03, 0.3);
    for (let i = 0; i < 4; i++) outline(limb(m, i % 2 ? k.hull : k.paint, [0, 1.02 + i * 0.13, 0.56 + i * 0.235], [0, 1.13 + i * 0.13, 0.76 + i * 0.235], 0.15 - i * 0.025, 0.13 - i * 0.02), k.seam);
    box(m, k.red, 0.1, 0.05, 0.04, 0, 1.5, 1.5, -0.5);
    fork(k, m, [r, zf], [1.06, -0.66], 0.1, 0.024);
    controls(k, m, 'mantis');
    return {
      wheels: [wheel(k, m, { r, z: zf, w: 0.1, style: 'spoke' }), wheel(k, m, { r, z: zr, w: 0.1, style: 'spoke' })],
      exhausts: [[0, 0.42, 0.5]],
    };
  },

  // A hauler in plate armour: V-plow up front, one fat front tyre and twin rears,
  // a cargo block with two exhaust stacks, and thrusters let into its tail.
  juggernaut(k, m) {
    const zf = -0.84, zr = 0.94, rf = 0.48, rr = 0.5;
    outline(slab(m, k.hull, [[-0.3, 0.34], [-0.36, 0.7], [-0.2, 0.98], [0.18, 0.96], [0.5, 1.02], [1.34, 1.02], [1.44, 0.86], [1.4, 0.56], [0.5, 0.32]], 0.36, { bevel: 0.02 }), k.seam);
    // Hood over the front wheel, with the lamps on its lip.
    outline(slab(m, k.paint, [[-1.36, 0.92], [-1.3, 1.08], [-0.3, 1.14], [-0.14, 1.0], [-0.3, 0.9], [-0.36, 1.02], [-1.2, 1.0]], 0.62, { bevel: 0.02 }), k.seam);
    mirror((sx) => {
      // V-plow.
      outline(plate(m, k.paint, [[0, 0.08], [0, 0.62], [0.44, 0.84], [0.5, 0.74], [0.5, 0.08]], 0.05, 0, 0.0, -1.62, 0, sx > 0 ? -1.05 : Math.PI + 1.05, 0), k.edge);
      box(m, k.metal, 0.05, 0.06, 0.5, sx * 0.22, 0.12, -1.48, 0, sx * 0.52);
      limb(m, k.steel, [sx * 0.3, 0.5, -0.4], [sx * 0.3, 0.44, -1.34], 0.05, 0.09);            // plow arms
      box(m, k.hot, 0.14, 0.09, 0.04, sx * 0.2, 1.0, -1.38);                                   // lamps
      limb(m, k.steel, [sx * 0.3, rf, zf], [sx * 0.3, 1.0, zf + 0.1], 0.05, 0.1);              // front struts
      // Side armour with bolts and a light strip.
      outline(box(m, k.paint, 0.06, 0.42, 0.7, sx * 0.2, 0.66, 0.02), k.seam);
      for (const z of [-0.24, 0.02, 0.28]) box(m, k.metal, 0.03, 0.05, 0.05, sx * 0.235, 0.82, z);
      box(m, k.neon, 0.02, 0.04, 0.6, sx * 0.235, 0.52, 0.02);
      digit(m, k.hot, 5, 0.16, sx, sx * 0.236, 0.68, 0.02);
      // Exhaust stacks.
      tube(m, k.metal, [sx * 0.27, 0.9, 0.62], [sx * 0.27, 1.74, 0.66], 0.06, 6);
      tube(m, k.steel, [sx * 0.27, 1.2, 0.634], [sx * 0.27, 1.56, 0.652], 0.075, 6);
      tube(m, k.neon, [sx * 0.27, 1.74, 0.66], [sx * 0.27, 1.76, 0.661], 0.05, 6);
      // Thrusters in the back of the cargo block.
      tube(m, k.metal, [sx * 0.17, 1.2, 1.3], [sx * 0.17, 1.2, 1.46], 0.12, 8);
      ring(m, k.neon, 0.06, 0.095, sx * 0.17, 1.2, 1.465, 'z', 1, 8);
      ring(m, k.dark, 0, 0.06, sx * 0.17, 1.2, 1.464, 'z', 1, 8);
      box(m, k.red, 0.12, 0.05, 0.04, sx * 0.2, 0.98, 1.45);
      for (let i = 0; i < 3; i++) box(m, k.dim, 0.012, 0.3, 0.05, sx * 0.332, 1.2, 0.84 + i * 0.16, -0.6);   // hazard stripes
    });
    glow(m, '#ffffff', 0.42, 0, 1.0, -1.46, 0.5);
    outline(box(m, k.hull, 0.64, 0.38, 0.62, 0, 1.2, 1.02), k.seam);                           // cargo block
    box(m, k.metal, 0.5, 0.04, 0.5, 0, 1.41, 1.02);
    box(m, k.dark, 0.34, 0.08, 0.5, 0, 1.0, 0.28);                                             // saddle
    controls(k, m, 'juggernaut');
    return {
      wheels: [wheel(k, m, { r: rf, z: zf, w: 0.46, style: 'fat' }), wheel(k, m, { r: rr, z: zr, w: 0.26, style: 'fat', twin: 0.19 })],
      exhausts: [[-0.17, 1.2, 1.5], [0.17, 1.2, 1.5]],
    };
  },

  // Bare cafe racer dressed for war: a crescent crest over a round lamp, a long
  // lacquered tank, a finned engine in the open, a sword on one flank, a scabbard
  // pipe on the other and a banner on its back.
  ronin(k, m) {
    const zf = -1.06, zr = 1.02, r = 0.44;
    outline(slab(m, k.paint, [[-0.64, 0.8], [-0.58, 1.0], [-0.12, 1.02], [0.14, 0.9], [0.12, 0.8]], 0.3), k.seam);    // tank
    box(m, k.neon, 0.03, 0.02, 0.6, 0, 1.035, -0.3);
    box(m, k.dark, 0.26, 0.07, 0.5, 0, 0.87, 0.38);                                                                    // seat
    outline(slab(m, k.paint, [[0.6, 0.82], [0.62, 0.98], [0.94, 1.0], [1.14, 0.88], [0.9, 0.8]], 0.26), k.seam);       // tail hump
    box(m, k.red, 0.16, 0.05, 0.04, 0, 0.9, 1.15);
    // Engine: a block of cooling fins and a round side cover.
    box(m, k.dark, 0.3, 0.3, 0.52, 0, 0.5, -0.16);
    for (let i = 0; i < 4; i++) box(m, k.metal, 0.36, 0.025, 0.4, 0, 0.56 + i * 0.055, -0.2, 0.0);
    mirror((sx) => {
      tube(m, k.steel, [sx * 0.15, 0.42, 0.0], [sx * 0.2, 0.42, 0.0], 0.13, 8);
      ring(m, k.neon, 0.07, 0.1, sx * 0.203, 0.42, 0.0, 'x', sx, 8);
      // Cradle frame.
      const x = sx * 0.12;
      tube(m, k.metal, [x, 0.94, -0.66], [x, 0.3, -0.46], 0.028, 4);
      tube(m, k.metal, [x, 0.3, -0.46], [x, 0.3, 0.2], 0.028, 4);
      tube(m, k.metal, [x, 0.3, 0.2], [x, 0.84, 0.36], 0.028, 4);
      tube(m, k.dim, [sx * 0.15, 0.82, 0.74], [sx * 0.17, 0.48, 0.96], 0.03, 5);                                       // shocks
      digit(m, k.hot, 6, 0.13, sx, sx * 0.157, 0.92, -0.3);
    });
    swingarm(k, m, [0.44, 0.2], [r, zr], 0.17);
    fork(k, m, [r, zf], [1.0, -0.72], 0.11);
    arc(m, k.paint, r + 0.05, 0.035, r, zf, 0.25, 2.2, { segs: 7 });                                                   // blade mudguard
    // Lamp and crest.
    tube(m, k.steel, [0, 0.92, -0.78], [0, 0.92, -0.92], 0.14, 10);
    tube(m, k.hot, [0, 0.92, -0.92], [0, 0.92, -0.93], 0.11, 10);
    glow(m, '#ffffff', 0.44, 0, 0.92, -1.0, 0.5);
    const crest = part(m, new THREE.TorusGeometry(0.2, 0.022, 4, 10, Math.PI * 0.9), k.neon);
    crest.position.set(0, 1.3, -0.84);
    crest.rotation.z = Math.PI * 1.05;
    // Scabbard pipe on the right, sword on the left.
    tube(m, k.dark, [0.21, 0.34, -0.3], [0.23, 0.66, 1.28], 0.055, 6);
    for (const f of [0.3, 0.6]) tube(m, k.neon, [0.21 + f * 0.02, 0.34 + f * 0.32, -0.3 + f * 1.58], [0.21 + f * 0.02, 0.34 + f * 0.32 + 0.008, -0.3 + f * 1.58 + 0.04], 0.062, 6);
    tube(m, k.hot, [0.23, 0.66, 1.28], [0.23, 0.662, 1.3], 0.04, 6);
    limb(m, k.paint, [-0.2, 0.7, 0.2], [-0.22, 0.86, 1.34], 0.03, 0.07);
    limb(m, k.metal, [-0.2, 0.66, -0.08], [-0.2, 0.7, 0.2], 0.035, 0.05);
    box(m, k.neon, 0.04, 0.04, 0.04, -0.2, 0.655, -0.1);
    box(m, k.metal, 0.03, 0.13, 0.03, -0.2, 0.7, 0.2);
    // Banner.
    tube(m, k.metal, [0, 0.96, 1.02], [0, 2.0, 1.22], 0.02, 4);
    const flag = new THREE.Group();
    flag.position.set(0, 1.58, 1.16);
    flag.rotation.set(-0.19, 0.5, 0);
    m.add(flag);
    box(flag, k.dim, 0.36, 0.8, 0.02, 0.2, 0, 0);
    box(flag, k.neon, 0.4, 0.03, 0.03, 0.2, 0.41, 0);
    for (const s of [-1, 1]) {
      ring(flag, k.neon, 0.085, 0.115, 0.2, 0.12, s * 0.012, 'z', s, 10);
      for (const y of [-0.12, -0.22]) box(flag, k.dark, 0.24, 0.05, 0.03, 0.2, y, 0);
    }
    controls(k, m, 'ronin');
    return {
      wheels: [wheel(k, m, { r, z: zf, w: 0.2, style: 'blade' }), wheel(k, m, { r, z: zr, w: 0.26, style: 'blade' })],
      exhausts: [[0.23, 0.66, 1.34]],
    };
  },

  // No wheels at all: a manta with a ring pod under each end, riding on two columns
  // of light. The pilot lies back in a cradle under a tall V tail.
  phantom(k, m) {
    outline(slab(m, k.hull, [[-1.52, 0.52], [-1.3, 0.72], [-0.8, 0.82], [-0.3, 0.68], [0.3, 0.62], [0.7, 0.8], [1.2, 0.98], [1.5, 0.92], [1.56, 0.74], [1.2, 0.56], [0.4, 0.46], [-0.6, 0.46], [-1.2, 0.48]], 0.3), k.seam);
    slab(m, k.paint, [[0.5, 0.74], [0.7, 0.84], [1.2, 1.02], [1.5, 0.96], [1.2, 0.9], [0.8, 0.76]], 0.2, { bevel: 0.02 });   // headrest cowl
    box(m, k.dark, 0.26, 0.05, 0.5, 0, 0.67, 0.1, 0.1);                                                                // cradle
    slab(m, k.glass, [[-1.2, 0.74], [-0.86, 0.96], [-0.74, 0.82]], 0.24, { bevel: 0 });
    mirror((sx) => {
      // Manta wings, drooping at the tips.
      outline(plate(m, k.paint, [[0.12, -0.5], [0.12, 1.1], [0.5, 0.5], [0.84, -0.32], [0.56, -0.26]], 0.035, 0, 0.58, 0, -Math.PI / 2, sx > 0 ? 0 : Math.PI, sx * -0.0), k.edge);
      box(m, k.neon, 0.04, 0.04, 0.26, sx * 0.8, 0.58, 0.28, 0, sx * -0.2);
      // V tail.
      outline(fin(m, k.paint, [[0, 0], [0.5, 0.6], [0.64, 0.56], [0.42, 0]], 0.03, [sx * 0.1, 0.9, 1.0], sx, 0.5, 0.1), k.edge);
      tube(m, k.metal, [sx * 0.1, 0.5, -1.02], [sx * 0.1, 0.4, -1.02], 0.04, 5);
      tube(m, k.metal, [sx * 0.1, 0.5, 1.0], [sx * 0.1, 0.4, 1.0], 0.04, 5);
      digit(m, k.hot, 7, 0.13, sx, sx * 0.157, 0.62, -0.5);
      box(m, k.dim, 0.02, 0.025, 1.3, sx * 0.155, 0.52, -0.4);
    });
    box(m, k.neon, 0.05, 0.03, 1.2, 0, 0.455, 0);                                                                      // keel light
    headlamp(k, m, 0.16, 0.04, 0.54, -1.54);
    box(m, k.red, 0.2, 0.05, 0.04, 0, 0.84, 1.57);
    tube(m, k.metal, [0, 0.72, 1.42], [0, 0.72, 1.6], 0.07, 6);                                                        // thruster
    controls(k, m, 'phantom');
    return { wheels: [hoverPod(k, m, -1.02), hoverPod(k, m, 1.0)], exhausts: [[0, 0.72, 1.64]], hover: true };
  },

  // Long, low pearl cruiser trimmed in gold: deep mudguards, a V engine, trumpet
  // pipes, feathered wings fanned off the tail and a halo for a backrest.
  seraph(k, m) {
    const zf = -1.08, zr = 1.04, r = 0.46;
    outline(slab(m, k.hull, [[-0.66, 0.8], [-0.56, 1.0], [-0.2, 1.02], [0.14, 0.82], [0.7, 0.74], [0.72, 0.6], [0.2, 0.54], [-0.5, 0.66]], 0.3), k.seam);
    box(m, k.paint, 0.05, 0.03, 0.6, 0, 1.035, -0.32, -0.02);
    box(m, k.dark, 0.28, 0.07, 0.48, 0, 0.78, 0.36, -0.06);
    // Deep mudguards.
    outline(arc(m, k.hull, r + 0.07, 0.085, r, zf, 0.5, 2.5, { segs: 9 }), k.seam, 40);
    outline(arc(m, k.hull, r + 0.07, 0.095, r, zr, 0.5, 2.95, { segs: 10 }), k.seam, 40);
    box(m, k.red, 0.12, 0.07, 0.04, 0, 0.6, 1.6, 0.2);
    // V engine and frame.
    mirror((sx) => {
      tube(m, k.paint, [sx * 0.13, 0.4, -0.06], [sx * 0.18, 0.4, -0.06], 0.14, 8);
      ring(m, k.neon, 0.06, 0.085, sx * 0.183, 0.4, -0.06, 'x', sx, 8);
      const x = sx * 0.12;
      tube(m, k.metal, [x, 0.96, -0.62], [x, 0.3, -0.42], 0.028, 4);
      tube(m, k.metal, [x, 0.3, -0.42], [x, 0.3, 0.3], 0.028, 4);
      tube(m, k.metal, [x, 0.3, 0.3], [x, 0.62, 0.6], 0.028, 4);
      // Trumpet pipes.
      tube(m, k.paint, [sx * 0.2, 0.28, -0.2], [sx * 0.24, 0.34, 1.36], 0.035, 6, 0.1);
      tube(m, k.dim, [sx * 0.24, 0.34, 1.355], [sx * 0.24, 0.3401, 1.365], 0.075, 6);
      tube(m, k.hot, [sx * 0.24, 0.34, 1.36], [sx * 0.24, 0.3401, 1.37], 0.03, 6);
      // Wings: three feathers a side, fanned up and back.
      for (let i = 0; i < 3; i++) {
        const len = 1.0 - i * 0.16;
        const f = box(m, k.hull, 0.03, 0.14, len, sx * (0.2 + i * 0.09), 0.98 + i * 0.2, 0.96 + i * 0.03 + len * 0.1, 0.36 + i * 0.2, sx * 0.2, 0);
        outline(f, k.seam);
        box(f, i === 2 ? k.neon : k.paint, 0.035, 0.06, 0.16, 0, 0, len / 2);
      }
      digit(m, k.dim, 8, 0.13, sx, sx * 0.157, 0.86, -0.34);
    });
    for (const [z, a] of [[-0.24, -0.4], [0.1, 0.4]]) {
      tube(m, k.metal, [0, 0.44, -0.06], [0, 0.78, z], 0.085, 6);
      for (const f of [0.5, 0.7, 0.9]) box(m, k.paint, 0.22, 0.02, 0.2, 0, 0.44 + f * 0.34, -0.06 + f * (z + 0.06), a);
    }
    swingarm(k, m, [0.4, 0.3], [r, zr], 0.17);
    fork(k, m, [r, zf], [1.08, -0.6], 0.12, 0.032);
    tube(m, k.paint, [0, 0.98, -0.72], [0, 0.98, -0.9], 0.15, 10);
    tube(m, k.hot, [0, 0.98, -0.9], [0, 0.98, -0.91], 0.115, 10);
    glow(m, '#ffffff', 0.44, 0, 0.98, -0.98, 0.5);
    // Halo backrest.
    const halo = part(m, new THREE.TorusGeometry(0.2, 0.018, 4, 16), k.neon);
    halo.position.set(0, 1.22, 0.72);
    halo.rotation.x = -0.25;
    mirror((sx) => tube(m, k.paint, [sx * 0.1, 0.76, 0.62], [sx * 0.12, 1.06, 0.7], 0.018, 4));
    controls(k, m, 'seraph');
    return {
      wheels: [wheel(k, m, { r, z: zf, w: 0.2, style: 'sun' }), wheel(k, m, { r, z: zr, w: 0.26, style: 'sun' })],
      exhausts: [[-0.24, 0.34, 1.4], [0.24, 0.34, 1.4]],
    };
  },
};

const additive = (color, opacity) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

// The materials one bike is drawn with. Colours live in the vertices, so the whole
// machine shares these few.
function makeMats(k, design) {
  const mats = makeMatsBare(k);
  const look = SURFACES[design];
  setSurface(mats, 'lit', look.body, k.color);
  setSurface(mats, 'metal', look.metal);
  setSurface(mats, 'soft', SOFT);
  return mats;
}

function surfaceMaterial() {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true });
  m.userData.patterns = ['cloth', 'cloth', 'cloth'];
  m.userData.u = {
    uTile: { value: new THREE.Vector3(1, 1, 1) }, uGain: { value: new THREE.Vector3(1, 1, 1) },
    uShine: { value: new THREE.Vector3(30, 30, 30) }, uSpec: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
  };
  m.onBeforeCompile = surfaceShader; // the same for every bike, so they all share one program
  return m;
}

function makeMatsBare(k) {
  return {
    lit: surfaceMaterial(),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    line: new THREE.LineBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshBasicMaterial({ color: k.color, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }),
  };
}

// Texture coordinates for a welded part: each triangle is mapped flat along the axis
// it faces most, in metres.
function flatUVs(pos) {
  const uv = new Float32Array(pos.count * 2), a = pos.array;
  for (let t = 0; t + 2 < pos.count; t += 3) {
    const i = t * 3;
    const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2];
    const vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
    const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
    // Facing sideways: along the bike and up. Facing up: across and along. Else across and up.
    const [p, q] = nx >= ny && nx >= nz ? [2, 1] : ny >= nz ? [2, 0] : [0, 1];
    for (let k = 0; k < 3; k++) {
      uv[(t + k) * 2] = a[(t + k) * 3 + p];
      uv[(t + k) * 2 + 1] = a[(t + k) * 3 + q];
    }
  }
  return uv;
}

// A group is modelled from dozens of small parts. Once built, every part that never
// moves on its own is welded into one mesh per kind of paint, so a bike costs a
// handful of draws instead of a hundred. Parts that spin (anything with
// userData.spin) and a loose rider's joints are left alone and welded separately; so
// are sprites.
function weld(container, mats) {
  container.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const byKind = new Map(), parts = [];
  const visit = (o) => {
    if (o !== container && (o.userData.spin || o.userData.joint)) return;
    if (o.material === BLANK) parts.push(o);
    for (const c of o.children) visit(c);
  };
  visit(container);
  for (const o of parts) {
    const p = o.userData.paint;
    if (!p) continue;
    const line = !!o.isLineSegments;
    if (line !== (p.kind === 'line')) throw new Error(`a ${p.kind} paint on the wrong kind of part`);
    const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && (line || name !== 'normal')) geo.deleteAttribute(name);
    const count = geo.attributes.position.count;
    if (!line && !geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(rel);
    if (!line && rel.determinant() < 0) {
      // A mirrored part: put its triangles back the right way round.
      for (const attr of Object.values(geo.attributes)) {
        const arr = attr.array, n = attr.itemSize;
        for (let t = 0; t + 2 < count; t += 3) for (let i = 0; i < n; i++) {
          const a = (t + 1) * n + i, b = (t + 2) * n + i, tmp = arr[a];
          arr[a] = arr[b]; arr[b] = tmp;
        }
      }
    }
    if (p.kind !== 'glass') {
      const col = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) col.set([p.c.r, p.c.g, p.c.b], i * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    // A lit part's texture is laid on flat from whichever side it mostly faces, so a
    // pattern runs unbroken across parts, and each vertex is told which surface it wears.
    const kind = p.kind;
    if (kind === 'lit') {
      geo.setAttribute('uv', new THREE.BufferAttribute(flatUVs(geo.attributes.position), 2));
      geo.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(count).fill(Math.max(0, SURF.indexOf(p.surf))), 1));
    }
    if (!byKind.has(kind)) byKind.set(kind, { geos: [], paints: [], at: 0 });
    const group = byKind.get(kind);
    group.geos.push(geo);
    group.paints.push({ name: p.name, start: group.at, count });
    group.at += count;
  }
  for (const o of parts) { o.removeFromParent(); o.geometry.dispose(); }
  for (const kind of ['lit', 'glow', 'glass', 'line']) {
    const { geos, paints } = byKind.get(kind) || {};
    if (!geos) continue;
    const geo = geos.length > 1 ? mergeGeometries(geos) : geos[0];
    if (geos.length > 1) for (const g of geos) g.dispose();
    const mesh = kind === 'line' ? new THREE.LineSegments(geo, mats.line) : new THREE.Mesh(geo, mats[kind]);
    mesh.name = kind;
    // Which run of vertices wears which paint (see applyFinish in looks.js).
    if (kind === 'lit') mesh.userData.paints = paints;
    container.add(mesh);
  }
}

export function designFor(hex) {
  const c = COLORS.find((x) => x.hex === hex);
  return c && DESIGNS[c.design] ? c.design : 'spectre';
}

// Build the model for a color. `rider: false` leaves the saddle empty.
export function makeBike(hex, { rider: withRider = true, loose = false } = {}) {
  const design = designFor(hex);
  const k = makeKit(hex, design);
  const mats = makeMats(k, design);
  const root = new THREE.Group();
  const lean = new THREE.Group();
  const machine = new THREE.Group();
  machine.name = 'machine';
  root.add(lean);
  lean.add(machine);

  const { wheels, exhausts, hover = false } = DESIGNS[design](k, machine);
  weld(machine, mats);
  for (const w of wheels) weld(w, mats);

  let rider = null;
  if (withRider) {
    rider = makeRider(k, design, loose);
    rider.name = 'rider';
    lean.add(rider);
    // Each stretch of a loose limb is welded on its own, so it can turn on its joint.
    for (const l of rider.userData.limbs) weld(l.pivot, mats);
    weld(rider, mats);
  }

  // Boost exhaust: a hot core inside a colored plume, one per thruster.
  const flame = new THREE.Group();
  const scale = exhausts.length > 1 ? 0.75 : 1;
  for (const [x, y, z] of exhausts) {
    const f = new THREE.Group();
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.22 * scale, 1.6, 6), additive(k.color, 0.5));
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.09 * scale, 1.0, 6), additive('#ffffff', 0.7));
    for (const c of [plume, core]) c.rotation.x = Math.PI / 2;
    plume.position.z = 0.8;
    core.position.z = 0.5;
    f.add(plume, core);
    f.position.set(x, y, z);
    flame.add(f);
  }
  machine.add(flame);

  return { root, lean, machine, rider, wheels, flame, color: k.color, hover, design, mats };
}

// Turn the wheels (or rotors) for a distance travelled.
export function spinWheels(model, distance) {
  for (const w of model.wheels) w.rotation[w.userData.spin] -= distance / w.userData.radius;
}

export function disposeBike(model) {
  const seen = new Set();
  model.root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) if (!seen.has(m)) { seen.add(m); m.dispose(); }
  });
}
