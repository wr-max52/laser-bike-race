// What a bike and its rider are made of: paints, the colours of each machine, how its
// surfaces shine, and the weld that turns dozens of small parts into a handful of draws.
// Shared by the machines (machines.js) and the riders (riders.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LOOK } from '../../config.js';
import { WELD_SURFACES, weldedMaterial, dressSurface, neon } from '../materials.js';

export const UP = new THREE.Vector3(0, 1, 0);
export const TAU = Math.PI * 2;
export const BLANK = new THREE.MeshBasicMaterial();

// A paint is a colour and how it is drawn: 'lit' takes the light, 'glow' is neon and
// brighter than white (LOOK.NEON.BIKE), 'line' is a 1px edge, 'glass' is see-through. A
// lit paint also has a surface, one of WELD_SURFACES (materials.js): 'body' for painted
// panels and armour, 'metal' or 'chrome', 'rubber', 'soft' for cloth, 'leather', 'visor',
// 'matte'. One material draws them all, so a new surface costs nothing.
export const paint = (c, kind = 'lit', surf = 'body') => ({ c: new THREE.Color(c), kind, surf });

// ---------- Paint jobs ----------
// Small tiling patterns, made from numbers so they need no canvas. Each is shades of
// grey laid over the paint colour; darker spots are also rougher, so scratches and seams
// catch the light differently. `v` is the brightness of each pixel, 0 to 1.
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

// How each machine is finished. `pattern` is one of PATTERNS and `tile` is how many metres
// one covers; the rest is what the light does with it (see LOOK.SURFACES in config.js,
// which also says how the surfaces not listed here look).
const SURFACES = {
  spectre: { body: { pattern: 'carbon', tile: 0.2, rough: 0.34, metal: 0.45, grain: 0.35 }, metal: { pattern: 'brushed', tile: 0.5, rough: 0.12, grain: 0.15 } },
  viper: { body: { pattern: 'scales', tile: 0.3, rough: 0.36, metal: 0.5, grain: 0.5 }, metal: { pattern: 'brushed', tile: 0.5, rough: 0.12, grain: 0.15 } },
  hornet: { body: { pattern: 'flake', tile: 0.3, rough: 0.3, metal: 0.55, grain: 0.3 }, metal: { pattern: 'brushed', tile: 0.4, rough: 0.3 } },
  mantis: { body: { pattern: 'pearl', tile: 0.4, rough: 0.28, metal: 0.4, grain: 0.3 }, metal: { pattern: 'brushed', tile: 0.4, rough: 0.28 } },
  juggernaut: { body: { pattern: 'iron', tile: 0.5, rough: 0.55, metal: 0.45, coat: 0.25, grain: 0.7 }, metal: { pattern: 'iron', tile: 0.3, rough: 0.45, grain: 0.6 } },
  ronin: { body: { pattern: 'lacquer', tile: 0.4, rough: 0.25, metal: 0.3, grain: 0.3 }, metal: { pattern: 'hammered', tile: 0.3, rough: 0.28, grain: 0.5 } },
  phantom: { body: { pattern: 'stealth', tile: 0.6, rough: 0.5, metal: 0.4, coat: 0.2, grain: 0.5 }, metal: { pattern: 'brushed', tile: 0.4, rough: 0.4 } },
  seraph: { body: { pattern: 'pearl', tile: 0.4, rough: 0.3, metal: 0.25, grain: 0.3 }, metal: { pattern: 'chrome', tile: 0.5, rough: 0.08, grain: 0.1 } },
};
const SOFT = { pattern: 'cloth', tile: 0.25 };

// Every pattern as one layer of a single stacked texture, shared by all the bikes. Each is
// evened out so that 0.5 is its average: "as painted".
const LAYERS = Object.keys(PATTERNS);
let stack = null;
function detail() {
  if (stack) return stack;
  const data = new Uint8Array(N * N * LAYERS.length);
  LAYERS.forEach((name, k) => {
    const v = new Float32Array(N * N).fill(1);
    const at = (x, y) => (((y % N) + N) % N) * N + (((x % N) + N) % N);
    PATTERNS[name]({ rand: rng(name.length * 977 + name.charCodeAt(0)), put: (x, y, val) => { v[at(x, y)] = val; }, mul: (x, y, by) => { v[at(x, y)] *= by; } });
    let sum = 0;
    for (const x of v) sum += x;
    for (let i = 0; i < N * N; i++) data[k * N * N + i] = Math.round(Math.max(0, Math.min(1, (v[i] * N * N * 0.5) / sum)) * 255);
  });
  stack = new THREE.DataArrayTexture(data, N, N, LAYERS.length);
  stack.format = THREE.RedFormat;
  stack.wrapS = stack.wrapT = THREE.RepeatWrapping;
  stack.magFilter = THREE.LinearFilter;
  stack.minFilter = THREE.LinearMipmapLinearFilter; // far away a pattern melts into its average
  stack.generateMipmaps = true;
  stack.anisotropy = 4;
  stack.needsUpdate = true;
  return stack;
}

// Give one of a model's surfaces (any of WELD_SURFACES) a finish:
// { pattern, tile, rough, metal, coat, grain }. What is left out stays as it was.
export function setSurface(mats, which, { pattern, ...skin }) {
  dressSurface(mats.lit, which, pattern ? { ...skin, layer: LAYERS.indexOf(pattern) } : skin);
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
    hull: paint(pale ? '#a4abd0' : new THREE.Color('#17172c').lerp(color, 0.12)),
    dark: paint(pale ? '#4a5078' : '#0e0e1c'),
    paint: paint(pale ? '#c09434' : tint(0.4)),
    metal: paint(METALS[design]?.[0] || '#8b92b8', 'lit', 'metal'),
    steel: paint(METALS[design]?.[1] || '#3c4060', 'lit', 'metal'),
    suit: paint(pale ? '#9aa1c6' : new THREE.Color('#1c1c32').lerp(color, 0.012), 'lit', 'soft'),
    tyre: paint('#0a0a14', 'lit', 'rubber'),
    tread: paint('#34364e', 'lit', 'rubber'),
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
// machine shares these few. The lit one is the bike's own, so that a paint finish can
// change it, but it is the same shader for every bike.
export function makeMats(k, design) {
  const mats = {
    lit: weldedMaterial(detail()),
    glow: neonMat,
    line: lineMat,
    glass: new THREE.MeshBasicMaterial({ color: k.color, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }),
  };
  for (const [name, skin] of Object.entries({ soft: SOFT, ...SURFACES[design] })) setSurface(mats, name, skin);
  return mats;
}
// Neon and edge lines look the same on every bike: the colours are in the mesh.
const neonMat = neon({ gain: LOOK.NEON.BIKE, vertexColors: true });
const lineMat = Object.assign(new THREE.LineBasicMaterial({ vertexColors: true }), { userData: { keep: true } });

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
      geo.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(count).fill(Math.max(0, WELD_SURFACES.indexOf(p.surf))), 1));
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
