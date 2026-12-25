// What a bike and its rider are made of: paints, the colours of each machine, how its
// surfaces shine, and the weld that turns dozens of small parts into a handful of draws.
// Shared by the machines (machines.js) and the riders (riders.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LOOK } from '../../config.js';
import { WELD_SURFACES, weldedMaterial, dressSurface, neon } from '../materials.js';

export const UP = new THREE.Vector3(0, 1, 0);
export const TAU = Math.PI * 2;
export const TREAD = 0.24; // meters of tyre one tile of tread covers
export const BLANK = new THREE.MeshBasicMaterial();

// A paint is a colour and how it is drawn: 'lit' takes the light, 'glow' is neon and
// brighter than white (LOOK.NEON.BIKE), 'line' is a 1px edge, 'glass' is see-through. A
// lit paint also has a surface, one of WELD_SURFACES (materials.js): 'body' for painted
// panels and armour, 'metal' or 'chrome', 'rubber', 'soft' for cloth, 'leather', 'visor',
// 'matte'. One material draws them all, so a new surface costs nothing.
export const paint = (c, kind = 'lit', surf = 'body') => ({ c: new THREE.Color(c), kind, surf });

// ---------- Paint jobs ----------
// Small tiling patterns, made from numbers so they need no canvas. Each is shades of grey
// laid over the paint colour, and a height that bends the light; darker spots are also
// rougher, so scratches and seams catch the light differently.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A tile is N x N spots. Each pattern is a function of a spot on the tile (u, v, both 0 to 1,
// and it must meet itself at the edges) that gives [tone, height]: how light the paint is
// there and how high it stands. Everything is drawn with soft edges, so it holds up close
// and melts away far off.
const N = 256;
const fract = (x) => x - Math.floor(x);
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Smooth noise that repeats after `px` by `py` cells.
function noise(px, py, seed) {
  const rand = rng(seed), g = Float32Array.from({ length: px * py }, rand);
  return (u, v) => {
    const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y), a = step(0, 1, x - i), b = step(0, 1, y - j);
    const at = (p, q) => g[(((q % py) + py) % py) * px + (((p % px) + px) % px)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}
// Cells grown round scattered points, `n` by `n` of them: gives [distance to the nearest
// point, how much nearer it is than the next one, a number of its own], in cells.
function cells(n, seed, wild = 0.8) {
  const rand = rng(seed), p = Float32Array.from({ length: n * n * 3 }, rand), out = [0, 0, 0];
  return (u, v) => {
    const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
    let d1 = 9, d2 = 9, id = 0;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const k = ((((j + b) % n) + n) % n * n + ((((i + a) % n) + n) % n)) * 3;
      const dx = i + a + 0.5 + (p[k] - 0.5) * wild - x, dy = j + b + 0.5 + (p[k + 1] - 0.5) * wild - y, d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; id = p[k + 2]; } else if (d < d2) d2 = d;
    }
    out[0] = Math.sqrt(d1); out[1] = Math.sqrt(d2) - out[0]; out[2] = id;
    return out;
  };
}
// How near a spot is to the outline of a rounded box (0 on the line, below 0 inside).
const boxed = (u, v, x, y, w, h, r) => {
  const a = Math.abs(u - x) - w / 2 + r, b = Math.abs(v - y) - h / 2 + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)) - r;
};
// How far x is from c, the short way round the tile.
const near = (x, c) => fract(x - c + 0.5) - 0.5;
const PATTERNS = {
  // Brushed metal: long fine streaks.
  brushed() {
    const a = noise(3, 128, 11), b = noise(7, 64, 12);
    return (u, v) => { const x = a(u, v) * 0.6 + b(u, v) * 0.4; return [0.8 + x * 0.4, x]; };
  },
  // Polished metal: nothing at all but a breath of unevenness.
  chrome() { const a = noise(5, 5, 21); return (u, v) => [0.97 + a(u, v) * 0.06, a(u, v)]; },
  // Cast iron plate: a sandy skin with blotches, a seam round the plate and a row of domed
  // rivets inside it.
  iron() {
    const a = noise(6, 6, 31), b = noise(90, 90, 32);
    return (u, v) => {
      const line = -boxed(u, v, 0.5, 0.5, 1, 1, 0.04), seam = step(0.0, 0.014, line);
      const ru = fract(u * 4) - 0.5, rv = fract(v * 4) - 0.5, rim = Math.min(u, 1 - u, v, 1 - v) < 0.25;
      const rivet = rim ? 1 - step(0.06, 0.13, Math.hypot(ru, rv)) : 0, ring = rim ? step(0.1, 0.13, Math.hypot(ru, rv)) * (1 - step(0.13, 0.19, Math.hypot(ru, rv))) : 0;
      return [(0.8 + a(u, v) * 0.28 + b(u, v) * 0.1) * (0.5 + 0.5 * seam) * (1 - ring * 0.25) + rivet * 0.12, 0.3 * seam + rivet * 0.55 + b(u, v) * 0.08];
    };
  },
  // Snake scales: rounded plates lapped like roof tiles, each row half a scale out of step.
  scales() {
    const C = 7, R = 10;
    return (u, v) => {
      let best = -1, tone = 0.5;
      for (let k = 1; k >= 0; k--) { // the plate ahead lies over this one
        const row = Math.floor(u * R) - k, x = fract(v * C + (((row % 2) + 2) % 2) * 0.5) - 0.5, y = u * R - row; // y: 0 at its root to 1.7 at its tip
        const d = Math.hypot(x / 0.56, Math.max(0, y - 0.55) / 1.1) ** 2.2;
        if (d >= 1) continue;
        best = 0.35 + 0.4 * (y / 1.65) + 0.25 * (1 - (x / 0.5) ** 2) * step(0, 0.35, 1 - d);
        tone = 0.72 + 0.42 * step(0, 0.3, 1 - d) - 0.1 * (1 - y / 1.65);
        break;
      }
      return [best < 0 ? 0.55 : tone, Math.max(0, best)];
    };
  },
  // Carbon fibre: a two-by-two twill, each tow a flattened rope that catches the light its
  // own way.
  carbon() {
    const C = 16;
    return (u, v) => {
      const x = u * C, y = v * C, i = Math.floor(x), j = Math.floor(y), over = (((i + j) % 4) + 4) % 4 < 2;
      const across = over ? x - i : y - j, arch = 1 - (2 * across - 1) ** 2, hair = 0.05 * Math.sin((over ? x : y) * Math.PI * 8);
      return [(over ? 1.12 : 0.78) * (0.7 + 0.3 * arch) + hair, 0.2 + 0.8 * arch * (over ? 1 : 0.8)];
    };
  },
  // Stealth skin: flat plates of a few sizes with hairline gaps, and a fastener here and there.
  stealth() {
    const plates = [[0.24, 0.3, 0.44, 0.54], [0.73, 0.2, 0.46, 0.34], [0.73, 0.64, 0.46, 0.46], [0.24, 0.79, 0.44, 0.36]], a = noise(40, 40, 61);
    return (u, v) => {
      let d = 9;
      for (const p of plates) d = Math.min(d, Math.abs(boxed(near(u, p[0]), near(v, p[1]), 0, 0, p[2], p[3], 0.03)));
      let dot = 9;
      for (const p of plates) dot = Math.min(dot, Math.hypot(Math.abs(u - p[0]) - p[2] / 2 + 0.05, Math.abs(v - p[1]) - p[3] / 2 + 0.05));
      const gap = step(0.002, 0.009, d);
      return [0.55 + 0.45 * gap + a(u, v) * 0.04 - 0.2 * (1 - step(0.008, 0.013, dot)), gap];
    };
  },
  // Lacquer: many coats deep and dead smooth.
  lacquer() { const a = noise(4, 4, 71); return (u, v) => [0.96 + 0.08 * a(u, v), a(u, v)]; },
  // Metal flake: fine chips, each lying at its own angle.
  flake() {
    const a = cells(56, 81);
    return (u, v) => { const [d, , id] = a(u, v); return [0.78 + 0.5 * id * id, 0.5 + (id - 0.5) * (1 - d)]; };
  },
  // Pearl: slow drifts of sheen with a dust of mica in them.
  pearl() {
    const a = noise(3, 5, 91), b = cells(64, 92);
    return (u, v) => { const id = b(u, v)[2]; return [0.9 + 0.16 * a(u, v) + (id > 0.8 ? 0.12 : 0), 0.5 + (id - 0.5) * 0.4]; };
  },
  // Hammered steel: shallow dimples that meet in soft ridges.
  hammered() {
    const a = cells(9, 101, 0.7);
    return (u, v) => { const [d] = a(u, v); return [0.86 + 0.2 * step(0.1, 0.75, d), Math.min(1, d * d * 1.6)]; };
  },
  // Suit cloth: a tight technical weave.
  cloth() {
    const C = 48;
    return (u, v) => {
      const x = u * C, y = v * C, over = (Math.floor(x) + Math.floor(y)) & 1, a = fract(x) * 2 - 1, b = fract(y) * 2 - 1;
      const h = over ? 1 - a * a : 1 - b * b;
      return [0.78 + 0.34 * h, h];
    };
  },
  // Leather: small soft pebbles with creases between them.
  leather() {
    const a = cells(26, 121), b = noise(5, 5, 122);
    return (u, v) => { const gap = a(u, v)[1]; return [0.75 + 0.25 * step(0, 0.35, gap) + 0.12 * b(u, v), step(0, 0.5, gap)]; };
  },
  // A tyre's tread: u runs across it with the middle at 0, v round it. Swept grooves cut in
  // from each shoulder and stop short of the middle.
  tread() {
    return (u, v) => {
      const x = Math.min(u, 1 - u) * 2, w = fract(v * 3 - x * 0.75 + (u > 0.5 ? 0.5 : 0)); // x: 0 middle, 1 edge
      const cut = (1 - step(0.09, 0.15, Math.abs(w - 0.5))) * step(0.12, 0.2, x) * (1 - step(0.86, 0.96, x));
      return [1 - 0.55 * cut, 1 - cut];
    };
  },
};

// How each machine is finished. `pattern` is one of PATTERNS and `tile` is how many metres
// one covers; the rest is what the light does with it (see LOOK.SURFACES in config.js,
// which also says how the surfaces not listed here look).
const SURFACES = {
  spectre: { body: { pattern: 'carbon', tile: 0.24, rough: 0.34, metal: 0.45, grain: 0.75, relief: 0.0012, flop: ['#5a7cff', 0.35] }, metal: { pattern: 'brushed', tile: 0.5, rough: 0.12, grain: 0.15 } },
  viper: { body: { pattern: 'scales', tile: 0.36, rough: 0.3, metal: 0.5, grain: 0.7, relief: 0.006, flop: ['#7a30ff', 0.6] }, metal: { pattern: 'brushed', tile: 0.5, rough: 0.12, grain: 0.15 } },
  hornet: { body: { pattern: 'flake', tile: 0.22, rough: 0.3, metal: 0.55, grain: 0.6, relief: 0.0012, flop: ['#ff8a00', 0.5] }, metal: { pattern: 'brushed', tile: 0.4, rough: 0.28, relief: 0.0003 } },
  mantis: { body: { pattern: 'pearl', tile: 0.4, rough: 0.28, metal: 0.4, grain: 0.6, relief: 0.0006, flop: ['#00d0c0', 0.7] }, metal: { pattern: 'brushed', tile: 0.4, rough: 0.26, relief: 0.0003 } },
  juggernaut: { body: { pattern: 'iron', tile: 0.42, rough: 0.5, metal: 0.35, coat: 0.35, grain: 0.75, relief: 0.008 }, metal: { pattern: 'iron', tile: 0.3, rough: 0.4, grain: 0.5, relief: 0.003 } },
  ronin: { body: { pattern: 'lacquer', tile: 0.4, rough: 0.22, metal: 0.3, grain: 0.3, flop: ['#5a0010', 0.7] }, metal: { pattern: 'hammered', tile: 0.3, rough: 0.24, grain: 0.35, relief: 0.0014 } },
  phantom: { body: { pattern: 'stealth', tile: 0.62, rough: 0.48, metal: 0.4, coat: 0.2, grain: 0.8, relief: 0.003, flop: ['#3050ff', 0.6] }, metal: { pattern: 'brushed', tile: 0.4, rough: 0.35 } },
  seraph: { body: { pattern: 'pearl', tile: 0.4, rough: 0.28, metal: 0.2, grain: 0.5, relief: 0.0005, flop: ['#ff9ad8', 0.45] }, metal: { pattern: 'chrome', tile: 0.5, rough: 0.24, metal: 0.72, grain: 0.1 } },
};
// And the soft parts, which are the same stuff on every machine.
const COMMON = {
  soft: { pattern: 'cloth', tile: 0.25, relief: 0.0008 },
  leather: { pattern: 'leather', tile: 0.2, grain: 0.3, relief: 0.0006 },
  rubber: { pattern: 'tread', tile: TREAD, grain: 0.6, relief: 0.006 },
};

// Every pattern as one layer of a single stacked texture, shared by all the bikes: the tone
// in the first channel, evened out so that 0.5 is its average ("as painted"), and the height
// in the second.
const LAYERS = Object.keys(PATTERNS);
// These have no fine edges, so they are worked out at half size: it is done while the game loads.
const COARSE = new Set(['brushed', 'chrome', 'iron', 'lacquer', 'flake', 'pearl', 'hammered']);
let stack = null;
function detail() {
  if (stack) return stack;
  const data = new Uint8Array(N * N * 2 * LAYERS.length), tone = new Float32Array(N * N);
  LAYERS.forEach((name, k) => {
    const at = PATTERNS[name](), from = k * N * N * 2;
    const by = COARSE.has(name) ? 2 : 1, n = N / by, some = new Float32Array(n * n * 2);
    let sum = 0;
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 2) some.set(at((x + 0.5) / n, (y + 0.5) / n), i);
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      // Between four spots of the half-size picture, or just the spot itself.
      const a = (y >> (by - 1)) * n, b = by > 1 && y & 1 ? (a + n) % (n * n) : a, c = x >> (by - 1), d = by > 1 && x & 1 ? (c + 1) % n : c;
      const mix = (o) => (some[(a + c) * 2 + o] + some[(a + d) * 2 + o] + some[(b + c) * 2 + o] + some[(b + d) * 2 + o]) / 4;
      sum += tone[i] = mix(0);
      data[from + i * 2 + 1] = Math.max(0, Math.min(1, mix(1))) * 255;
    }
    for (let i = 0; i < N * N; i++) data[from + i * 2] = Math.round(Math.max(0, Math.min(1, (tone[i] * N * N * 0.5) / sum)) * 255);
  });
  stack = new THREE.DataArrayTexture(data, N, N, LAYERS.length);
  stack.format = THREE.RGFormat;
  stack.wrapS = stack.wrapT = THREE.RepeatWrapping;
  stack.magFilter = THREE.LinearFilter;
  stack.minFilter = THREE.LinearMipmapLinearFilter; // far away a pattern melts into its average
  stack.generateMipmaps = true;
  stack.anisotropy = 1; // more would sharpen a pattern seen edge on, at twice the price of the rest of this lookup
  stack.needsUpdate = true;
  return stack;
}

// Give one of a model's surfaces (any of WELD_SURFACES) a finish:
// { pattern, tile, rough, metal, coat, grain, relief, flop }. What is left out stays as it was.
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

const ALLOYS = {
  spectre: '#aab4d4', viper: '#4c4a62', hornet: '#b99a58', mantis: '#9aa8a4', juggernaut: '#6e6a72', ronin: '#5a6284', phantom: '#6a6696', seraph: '#c9cde0',
};

export function makeKit(hex, design) {
  const color = new THREE.Color(hex);
  const pale = design === 'seraph';
  const tint = (m) => color.clone().multiplyScalar(m);
  const kit = {
    color,
    pale,
    hull: paint(pale ? '#c4c9e2' : new THREE.Color('#12121f').lerp(color, 0.05)),
    dark: paint(pale ? '#3a3f5e' : '#0c0c16'),
    paint: paint(pale ? '#d8a23a' : tint(0.72), 'lit', pale ? 'metal' : 'body'),
    metal: paint(METALS[design]?.[0] || '#8b92b8', 'lit', 'metal'),
    steel: paint(METALS[design]?.[1] || '#3c4060', 'lit', 'metal'),
    suit: paint(pale ? '#9aa1c6' : new THREE.Color('#1c1c32').lerp(color, 0.012), 'lit', 'soft'),
    tyre: paint('#0a0a14', 'lit', 'rubber'),
    tread: paint('#1d1e2a', 'lit', 'rubber'),
    chrome: paint('#d4d9ea', 'lit', 'chrome'),
    alloy: paint(ALLOYS[design] || '#8a90a8', 'lit', 'metal'),      // cast wheels, swingarms, levers
    grip: paint('#16161e', 'lit', 'matte'),
    seat: paint(pale ? '#6a4a3a' : '#191620', 'lit', 'leather'),
    screen: paint(new THREE.Color('#05060c').lerp(color, 0.04), 'lit', 'visor'),  // tinted glass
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
  for (const [name, skin] of Object.entries({ ...COMMON, ...SURFACES[design] })) setSurface(mats, name, skin);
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
    // Smooth parts (smooth.js) bring their own texture coordinates and keep their shared
    // corners, which is less for the graphics card to do.
    const own = !line && !!o.geometry.userData.meters;
    const geo = o.geometry.index && !own ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && (line || (name !== 'normal' && !(own && name === 'uv' && p.kind === 'lit')))) geo.deleteAttribute(name);
    const count = geo.attributes.position.count;
    if (!line && !geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(rel);
    if (!line && rel.determinant() < 0) {
      // A mirrored part: put its triangles back the right way round.
      if (own) { const ix = geo.index.array; for (let t = 0; t < ix.length; t += 3) { const tmp = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = tmp; } }
      else for (const attr of Object.values(geo.attributes)) {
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
      if (!own) geo.setAttribute('uv', new THREE.BufferAttribute(flatUVs(geo.attributes.position), 2));
      geo.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(count).fill(Math.max(0, WELD_SURFACES.indexOf(p.surf))), 1));
    }
    if (!line && !own) geo.setIndex(Array.from({ length: count }, (_, i) => i));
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
