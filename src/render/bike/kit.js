// What a bike and its rider are made of: paints, the colours of each machine, how its
// surfaces shine, and the weld that turns dozens of small parts into a handful of draws.
// Shared by the machines (machines.js) and the riders (riders.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const UP = new THREE.Vector3(0, 1, 0);
export const TAU = Math.PI * 2;
export const BLANK = new THREE.MeshBasicMaterial();

// A paint is a colour and how it is drawn: 'lit' takes the scene lights, 'glow' is
// unlit neon, 'line' is a 1px edge, 'glass' is see-through. A lit paint also has a
// surface: 'body' for painted panels and armour, 'metal' for bare metal, 'soft' for
// cloth and rubber. Each surface has its own pixel texture and shine, and all three
// are drawn together by one material.
export const paint = (c, kind = 'lit', surf = 'body') => ({ c: new THREE.Color(c), kind, surf });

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

export function makeKit(hex, design) {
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
export const additive = (color, opacity) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

// The materials one bike is drawn with. Colours live in the vertices, so the whole
// machine shares these few.
export function makeMats(k, design) {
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
export function weld(container, mats) {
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
