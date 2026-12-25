// The roadblocks: five shapes, one for each circuit, and the skins they wear. A roadblock
// is one mesh in one material: lamps and lit strips are painted into its sheet, so they
// cost no draws of their own.
//
// Every shape must read from far off as "do not hit": a band of warning stripes facing the
// rider, lamps along the top, and a solid body that fills the box that counts as a hit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bar, block, turned, bandsOf, stripOf, rr, slant } from './trackkit.js';
import { canvasTex, rng, once } from './textures.js';
import { litMaterial, glossyTexture } from './materials.js';

const PX = 512;
const SHEET = bandsOf([
  ['skin', 190],    // the body: v runs from the deck up
  ['mark', 146],    // warning stripes
  ['trim', 40],     // plain metal
  ['dark', 48],     // plinths and gaps
  ['lamp', 40],     // lit, in the circuit's warning color
  ['white', 48],    // lit, white-hot
], PX, 4);
export { SHEET as BLOCK_SHEET };
const strip = stripOf(SHEET.px, PX);
const O = { sheet: SHEET };

// ---------- Shapes ----------
// Built flat: x across (centered), y up from the deck, z along the track (centered).
// Together the pieces fill the w x h x len box that counts as a hit.

// A many-sided stone standing up, every face flat: `rings` are [radius, height, v] from the
// bottom up, `v` how far up the skin; a last ring of radius 0 makes a point.
function stone(sides, rings, turn, lean = [0, 0]) {
  const pos = [], nor = [], uv = [], idx = [], [v0, v1] = SHEET.rows.skin;
  const at = (k, [r, y]) => { const a = turn + (k / sides) * Math.PI * 2; return [Math.cos(a) * r + lean[0] * y, y, Math.sin(a) * r + lean[1] * y]; };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const face = (pts, uvs) => {
    n.crossVectors(a.fromArray(pts[1]).sub(b.fromArray(pts[0])), new THREE.Vector3(...pts[2]).sub(b)).normalize();
    const base = pos.length / 3;
    pts.forEach((p, i) => { pos.push(...p); nor.push(n.x, n.y, n.z); uv.push(uvs[i][0], v0 + (v1 - v0) * uvs[i][1]); });
    for (let i = 1; i < pts.length - 1; i++) idx.push(base, base + i, base + i + 1);
  };
  for (let k = 0; k < sides; k++) for (let i = 0; i < rings.length - 1; i++) {
    const lo = rings[i], hi = rings[i + 1], u0 = (k * 0.21 + turn) % 1, u1 = u0 + 0.16;
    if (hi[0] > 1e-3) face([at(k, lo), at(k, hi), at(k + 1, hi), at(k + 1, lo)], [[u0, lo[2]], [u0, hi[2]], [u1, hi[2]], [u1, lo[2]]]);
    else face([at(k, lo), at(k, hi), at(k + 1, lo)], [[u0, lo[2]], [(u0 + u1) / 2, hi[2]], [u1, lo[2]]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// A bar lying across the road, `w` long: its outline is drawn with x toward the rider.
const across = (runs, w, segs, opts) => bar(runs, w, { segs, ...O, ...opts }).rotateY(-Math.PI / 2);
const chunk = (w, h, d, x, y, z, bands, opts) => block(w, h, d, { bands: [].concat(bands), cut: 0.05, ...O, ...opts }).translate(x, y + h / 2, z);
// A warning lamp: a dark collar and a lit dome.
const beacon = (r, x, y, z) => turned([
  { band: 'dark', pts: [[r * 1.25, 0], [r * 1.25, r * 0.5], [r, r * 0.7]] },
  { band: 'lamp', pts: [[r, r * 0.7], [r * 0.92, r * 1.4], [r * 0.6, r * 1.85], [0.001, r * 2]] },
], 10, O).translate(x, y, z);

const SHAPES = {
  // One slab of station armor, wider at the foot, with a lit slot and three clamps.
  barrier(w, h, len, segs) {
    const H = h - 0.3, a = len / 2, b = len / 2 - 0.42, top = b - 0.16;
    const wall = [
      { band: 'dark', pts: [[a, 0], [a, 0.34]] }, { band: 'trim', pts: [[a, 0.34], [b + 0.04, 0.52]] },
      { band: 'mark', pts: [[b + 0.04, 0.52], [b, H - 0.42]] },
      { band: 'lamp', pts: [[b - 0.08, H - 0.42], [b - 0.08, H - 0.24]] },
      { band: 'trim', pts: [[b, H - 0.24], [b - 0.03, H - 0.1], [top, H]] },
    ];
    const back = wall.map((r) => ({ band: r.band, pts: r.pts.map(([x, y]) => [-x, y]).reverse() })).reverse();
    const parts = [across([...wall, { band: 'skin', pts: [[top, H], [-top, H]] }, ...back, { band: 'dark', pts: [[-a, 0], [a, 0]] }], w, segs, { end: 'skin', bevel: 0.1 })];
    const n = w > 4 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.26 + (i * (w - 0.52)) / (n - 1);
      for (const s of [-1, 1]) parts.push(chunk(0.34, H + 0.06, 0.42, x, 0, s * (a - 0.24), ['trim', 'trim', 'trim', 'dark'], { cut: 0.07, end: 'trim', trim: 'trim' }));
      parts.push(beacon(0.13, x, H + 0.04, a - 0.3), beacon(0.13, x, H + 0.04, -a + 0.3));
    }
    return parts;
  },

  // Shards of starglass breaking up through a striped collar.
  crystal(w, h, len, segs, rand) {
    const parts = [across([
      { band: 'mark', pts: [[len / 2, 0], [len / 2, 0.42]] }, { band: 'lamp', pts: [[len / 2, 0.42], [len / 2 - 0.1, 0.52]] },
      { band: 'dark', pts: [[len / 2 - 0.1, 0.52], [-len / 2 + 0.1, 0.52]] },
      { band: 'lamp', pts: [[-len / 2 + 0.1, 0.52], [-len / 2, 0.42]] }, { band: 'mark', pts: [[-len / 2, 0.42], [-len / 2, 0]] },
      { band: 'dark', pts: [[-len / 2, 0], [len / 2, 0]] },
    ], w, segs, { end: 'mark', bevel: 0.06 })];
    const nx = Math.max(2, Math.round(w / 1.0)), nz = Math.max(2, Math.round(len / 1.25)), cx = (w - 0.2) / nx, cz = (len - 0.2) / nz;
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      // Tallest in the middle of the bed, so it reads as one cluster.
      const mid = 1 - 0.25 * Math.abs((i + 0.5) / nx * 2 - 1);
      const r = Math.min(cx, cz) * (0.5 + rand() * 0.12), tall = (h - 0.3) * mid * (0.72 + 0.28 * rand());
      const lean = [((i + 0.5) / nx - 0.5) * 0.35 + (rand() - 0.5) * 0.12, ((k + 0.5) / nz - 0.5) * 0.3 + (rand() - 0.5) * 0.12];
      parts.push(stone(6, [[r * 0.78, 0, 0], [r, tall * 0.62, 0.62], [r * 0.12, tall, 1], [0, tall, 1]], rand() * 6.28, lean)
        .translate((-w / 2 + 0.1 + cx * (i + 0.5)) * 0.92, 0.3, (-len / 2 + 0.1 + cz * (k + 0.5)) * 0.92));
    }
    return parts;
  },

  // Chrome posts with domed heads, tied together by lit rails.
  bollards(w, h, len, segs) {
    const parts = [across([
      { band: 'mark', pts: [[len / 2, 0], [len / 2 - 0.05, 0.26]] }, { band: 'dark', pts: [[len / 2 - 0.05, 0.26], [-len / 2 + 0.05, 0.26]] },
      { band: 'mark', pts: [[-len / 2 + 0.05, 0.26], [-len / 2, 0]] }, { band: 'dark', pts: [[-len / 2, 0], [len / 2, 0]] },
    ], w, segs, { end: 'mark', bevel: 0.03 })];
    const r = 0.3, nx = Math.max(2, Math.round(w / 1.25) + 1), rows = len > 3.5 ? [-1, 0, 1] : [-1, 1];
    for (const row of rows) {
      const z = row * (len / 2 - r - 0.12);
      for (let i = 0; i < nx; i++) parts.push(turned([
        { band: 'dark', pts: [[r * 1.22, 0.24], [r * 1.22, 0.36], [r, 0.44]] },
        { band: 'skin', pts: [[r, 0.44], [r, h * 0.7]] },
        { band: 'lamp', pts: [[r * 0.9, h * 0.7], [r * 0.9, h * 0.78]] },
        { band: 'trim', pts: [[r, h * 0.78], [r, h * 0.85]] },
        { band: 'trim', pts: [[r * 1.04, h * 0.85], [r * 0.98, h * 0.93], [r * 0.66, h * 0.98], [0.001, h]] },
      ], 14, O).translate(-w / 2 + r + 0.1 + (i * (w - 2 * r - 0.2)) / (nx - 1), 0, z));
      // A striped board across the front and the back, under a lit rail.
      if (row) parts.push(across([
        { band: 'mark', pts: [[0.05, -0.27], [0.05, 0.27]] }, { band: 'trim', pts: [[0.05, 0.27], [-0.05, 0.27]] }, { band: 'mark', pts: [[-0.05, 0.27], [-0.05, -0.27]] }, { band: 'trim', pts: [[-0.05, -0.27], [0.05, -0.27]] },
      ], w - 0.3, segs, { bevel: 0.02, end: 'trim' }).translate(0, 0.86, z + row * (r + 0.02)));
      if (row) parts.push(across([{ band: 'lamp', pts: Array.from({ length: 7 }, (_, k) => [Math.cos(k * Math.PI / 3) * 0.075, Math.sin(k * Math.PI / 3) * 0.075]) }], w - 0.5, segs, { bevel: 0, end: 'lamp' }).translate(0, 1.36, z + row * (r + 0.02)));
    }
    return parts;
  },

  // Two rows of concrete crash barrier with a deck of steel between them.
  jersey(w, h, len, segs) {
    const parts = [], H = h - 0.26, d = Math.min(len / 2, 1.15);
    const wall = [
      { band: 'skin', pts: [[d / 2, 0], [d / 2, 0.24], [d * 0.3, 0.72]] },
      { band: 'mark', pts: [[d * 0.3, 0.72], [d * 0.2, H - 0.08]] },
      { band: 'trim', pts: [[d * 0.2, H - 0.08], [d * 0.12, H], [-d * 0.12, H], [-d * 0.2, H - 0.08]] },
      { band: 'mark', pts: [[-d * 0.2, H - 0.08], [-d * 0.3, 0.72]] },
      { band: 'skin', pts: [[-d * 0.3, 0.72], [-d / 2, 0.24], [-d / 2, 0]] },
      { band: 'dark', pts: [[-d / 2, 0], [d / 2, 0]] },
    ];
    // Cast in lengths of about two and a half meters, with a gap you can see between them.
    const n = Math.max(1, Math.round(w / 2.4)), each = w / n;
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const x = -w / 2 + each * (i + 0.5), z = s * (len / 2 - d / 2);
      parts.push(across(wall, each - 0.05, Math.max(1, Math.round(segs / n)), { end: 'skin', bevel: 0.05 }).translate(x, 0, z));
      for (const dx of [-0.26, 0.26]) parts.push(beacon(0.14, x + dx * each, H - 0.02, z));
    }
    if (len - d * 2 > 0.1) parts.push(across([
      { band: 'dark', pts: [[len / 2 - d * 0.6, 0.9], [-len / 2 + d * 0.6, 0.9]] }, { band: 'dark', pts: [[-len / 2 + d * 0.6, 0.9], [-len / 2 + d * 0.6, 0]] },
      { band: 'dark', pts: [[-len / 2 + d * 0.6, 0], [len / 2 - d * 0.6, 0]] }, { band: 'dark', pts: [[len / 2 - d * 0.6, 0], [len / 2 - d * 0.6, 0.9]] },
    ], w - 0.1, segs, { end: 'dark', bevel: 0 }));
    return parts;
  },

  // Columns of basalt still hot at the root, held by an iron belt.
  basalt(w, h, len, segs, rand) {
    const parts = [across([
      { band: 'dark', pts: [[len / 2, 0], [len / 2, 0.12]] }, { band: 'lamp', pts: [[len / 2, 0.12], [len / 2 - 0.16, 0.2]] }, { band: 'lamp', pts: [[len / 2 - 0.16, 0.2], [-len / 2 + 0.16, 0.2]] },
      { band: 'lamp', pts: [[-len / 2 + 0.16, 0.2], [-len / 2, 0.12]] }, { band: 'dark', pts: [[-len / 2, 0.12], [-len / 2, 0]] }, { band: 'dark', pts: [[-len / 2, 0], [len / 2, 0]] },
    ], w, segs, { end: 'dark', bevel: 0.04 })];
    const r = 0.56, nx = Math.max(2, Math.floor((w - 2 * r) / (r * 1.7)) + 1), nz = Math.max(2, Math.floor((len - 2 * r) / (r * 1.6)) + 1);
    for (let k = 0; k < nz; k++) {
      const z = -len / 2 + r + (k * (len - 2 * r)) / (nz - 1), odd = k & 1, n = nx - odd;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + r + ((i + odd * 0.5) * (w - 2 * r)) / (nx - 1), tall = h * (0.6 + 0.4 * rand());
        parts.push(stone(6, [[r * 1.02, 0.02, 0], [r * 0.95, tall - 0.1, tall / h * 0.9], [r * 0.8, tall, 0.97], [0, tall, 1]], Math.PI / 6 + (rand() - 0.5) * 0.12).translate(x, 0, z));
      }
    }
    for (const s of [-1, 1]) {
      const z = s * (len / 2 - 0.06);
      parts.push(across([
        { band: 'mark', pts: [[0.08, 0.76], [0.08, 1.18]] }, { band: 'trim', pts: [[0.08, 1.18], [0.02, 1.25], [-0.08, 1.25]] }, { band: 'dark', pts: [[-0.08, 1.25], [-0.08, 0.7]] }, { band: 'trim', pts: [[-0.08, 0.7], [0.02, 0.7], [0.08, 0.76]] },
      ].map((run) => (s > 0 ? run : { band: run.band, pts: run.pts.map(([x, y]) => [-x, y]).reverse() })), w - 0.04, segs, { end: 'trim', bevel: 0.03 }).translate(0, 0, z));
      for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) parts.push(chunk(0.3, 1.5, 0.3, x, 0, s * (len / 2 - 0.16), ['trim'], { end: 'trim' }), beacon(0.13, x, 1.5, s * (len / 2 - 0.16)));
    }
    return parts;
  },
};

// The whole roadblock as one geometry, still flat: `bend` it onto the pipe afterwards.
export function roadblock(style, w, h, len, rand) {
  const parts = SHAPES[style](w, h, len, Math.max(2, Math.ceil(w / 0.8)), rand);
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return g;
}

// ---------- Skins ----------
// `p`: { mark: [a, b], lamp, trim, dark } and `skin` how the body is drawn.
const SKINS = {
  // Painted armor with panel gaps.
  armor(g, w, h) { g.fillStyle = '#3b3f66'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) rr(g, i * 128 + 3, 4, 122, h - 8, 8, i & 1 ? '#4c517e' : '#555b8c'); },
  // Deep teal at the root, clear at the tip.
  shard(g, w, h) {
    const s = g.createLinearGradient(0, 0, 0, h);
    for (const [at, c] of [[0, '#d6fff6'], [0.2, '#5fe6d2'], [0.55, '#1d8f98'], [1, '#2a2a78']]) s.addColorStop(at, c);
    g.fillStyle = s; g.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let i = 0; i < 26; i++) { const x = r() * w, l = 14 + r() * 30; g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(10,20,80,0.16)'; g.beginPath(); g.moveTo(x, h); g.lineTo(x + l, h); g.lineTo(x + l * 0.6 + 16, 0); g.lineTo(x + 16, 0); g.fill(); }
  },
  chrome(g, w, h) { g.fillStyle = '#dfe5ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#7d8798'; g.fillRect(0, h - 40, w, 5); },
  // Cast concrete: soft blotches, a seam, drips below the paint.
  concrete(g, w, h) {
    g.fillStyle = '#a3a39f'; g.fillRect(0, 0, w, h);
    const r = rng(14);
    for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, s = 14 + r() * 46; for (const dx of [-w, 0, w]) { const b = g.createRadialGradient(x + dx, y, 0, x + dx, y, s); b.addColorStop(0, r() < 0.5 ? 'rgba(60,60,64,0.14)' : 'rgba(255,255,250,0.12)'); b.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = b; g.fillRect(x + dx - s, y - s, s * 2, s * 2); } }
    for (let i = 0; i < 150; i++) { g.fillStyle = 'rgba(50,50,54,0.3)'; g.beginPath(); g.arc(r() * w, r() * h, 0.6 + r() * 1.3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(40,40,46,0.45)'; g.fillRect(0, h * 0.72, w, 2);
  },
  rock(g, w, h) {
    g.fillStyle = '#63524d'; g.fillRect(0, 0, w, h);
    const r = rng(27);
    for (let i = 0; i < 90; i++) { const x = r() * w, y = r() * h, s = 6 + r() * 20; g.fillStyle = r() < 0.5 ? 'rgba(30,20,20,0.22)' : 'rgba(170,140,125,0.14)'; g.beginPath(); g.ellipse(x, y, s * 0.5, s * 1.5, 0, 0, 7); g.fill(); }
    const s = g.createLinearGradient(0, h * 0.45, 0, h); s.addColorStop(0, 'rgba(150,40,14,0)'); s.addColorStop(1, 'rgba(190,56,14,0.95)');
    g.fillStyle = s; g.fillRect(0, 0, w, h);
  },
};
// What of the body gives off light.
const LIT = {
  shard(g, w, h) { const s = g.createLinearGradient(0, 0, 0, h); for (const [at, c] of [[0, '#5fd8c4'], [0.25, '#0d5a52'], [0.6, '#0a2430'], [1, '#6a1f78']]) s.addColorStop(at, c); g.fillStyle = s; g.fillRect(0, 0, w, h); },
  rock(g, w, h) {
    const s = g.createLinearGradient(0, h * 0.6, 0, h); s.addColorStop(0, 'rgba(255,70,10,0)'); s.addColorStop(1, 'rgba(255,90,16,0.75)');
    g.fillStyle = s; g.fillRect(0, 0, w, h);
    g.lineJoin = 'round';
    for (const [c, lw] of [['#5a1604', 5], ['#ff6a1c', 2]]) {
      const r = rng(28);
      g.strokeStyle = c; g.lineWidth = lw;
      for (let i = 0; i < 7; i++) { let x = 20 + (i / 7) * w, y = h; const stop = h * (0.15 + r() * 0.5); g.beginPath(); g.moveTo(x, y); while (y > stop) { x += (r() - 0.5) * 20; y -= 9 + r() * 14; g.lineTo(x, y); } g.stroke(); }
    }
  },
};

const skinColor = (b) => (g) => {
  g.fillStyle = b.dark; g.fillRect(0, 0, PX, PX);
  strip(g, 'skin', (w, h) => SKINS[b.skin](g, w, h));
  strip(g, 'mark', (w, h) => { g.fillStyle = b.mark[0]; g.fillRect(0, 0, w, h); slant(g, w, h, 128, 64, b.mark[1]); });
  strip(g, 'trim', (w, h) => { g.fillStyle = b.trim; g.fillRect(0, 0, w, h); });
  strip(g, 'lamp', (w, h) => { g.fillStyle = b.lamp; g.fillRect(0, 0, w, h); });
  strip(g, 'white', (w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); });
};
const skinGloss = (b) => (g) => {
  const [skin, mark] = b.wet;
  const put = (v) => { g.fillStyle = `rgb(${v * 255},${v * 255},${v * 255})`; };
  put(0.3); g.fillRect(0, 0, PX, PX);
  strip(g, 'skin', (w, h) => { put(skin); g.fillRect(0, 0, w, h); });
  strip(g, 'mark', (w, h) => { put(mark); g.fillRect(0, 0, w, h); });
  strip(g, 'trim', (w, h) => { put(1); g.fillRect(0, 0, w, h); });
};
const skinGlow = (b) => canvasTex(PX, PX, (g) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, PX, PX);
  if (LIT[b.skin]) strip(g, 'skin', (w, h) => LIT[b.skin](g, w, h));
  strip(g, 'lamp', (w, h) => { g.fillStyle = b.lamp; g.fillRect(0, 0, w, h); });
  strip(g, 'white', (w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); });
}, { scale: 1 });

export const blockMaterial = (theme) => once('blockmat-' + theme.id, () => {
  const b = theme.block;
  return litMaterial({ map: glossyTexture('block-' + theme.id, PX, PX, skinColor(b), skinGloss(b)), glowMap: skinGlow(b), glow: 1.8, gloss: 0.9, glossMap: true, metal: b.metal ?? 0.2 });
});
