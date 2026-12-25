// What the circuit is built from, apart from the road: shapes swept along a line, and the
// one picture ("sheet") that every rail, rib, gate, gantry and sign frame on a circuit is
// painted from, so that a whole stretch of them is a single draw.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex, rng, once } from './textures.js';
import { litMaterial, glossyTexture } from './materials.js';

// ---------- Shapes ----------
// A profile is a list of runs, each a smooth line of [x, y] points wearing one band of the
// sheet: `{ band, pts, u }`. Runs that meet make a hard edge. Draw them anticlockwise, seen
// with the sweep coming toward you, and the outside is the lit side.
// `stations` are the places it passes through: { o: origin, x: axis, y: axis, u: meters
// along }, all arrays of three.
export function sweep(runs, stations, sheet = BANDS) {
  const pos = [], nor = [], uv = [], idx = [];
  const [s0, s1] = stations, d = s0.o.map((v, i) => s1.o[i] - v), X = s0.x, Y = s0.y;
  const turn = (X[1] * Y[2] - X[2] * Y[1]) * d[0] + (X[2] * Y[0] - X[0] * Y[2]) * d[1] + (X[0] * Y[1] - X[1] * Y[0]) * d[2] > 0;
  for (const { band, pts } of runs) {
    const [v0, v1] = sheet.rows[band], n = pts.length, base = pos.length / 3;
    const seg = pts.slice(1).map((p, i) => { const dx = p[0] - pts[i][0], dy = p[1] - pts[i][1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l, l]; });
    const whole = seg.reduce((a, s) => a + s[2], 0);
    let run = 0;
    const ring = pts.map((p, i) => {
      const a = seg[Math.max(0, i - 1)], b = seg[Math.min(n - 2, i)], l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
      if (i) run += seg[i - 1][2];
      return [p[0], p[1], (a[0] + b[0]) / l, (a[1] + b[1]) / l, v0 + (v1 - v0) * (run / whole)];
    });
    for (const st of stations) for (const [x, y, nx, ny, v] of ring) {
      const k = st.k ?? 1;
      for (let a = 0; a < 3; a++) pos.push(st.o[a] + (st.x[a] * x + st.y[a] * y) * k);
      for (let a = 0; a < 3; a++) nor.push(st.x[a] * nx + st.y[a] * ny);
      uv.push(st.u / sheet.tile, v);
    }
    for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < n - 1; j++) {
      const a = base + i * n + j, b = a + 1, c = a + n, e = c + 1;
      if (turn) idx.push(a, b, c, b, e, c); else idx.push(a, c, b, b, c, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// A profile swept round the pipe's axis: x is out from radius `r`, y is along the axis.
export function hoop(runs, r, from, to, segs) {
  const st = [];
  for (let i = 0; i <= segs; i++) {
    const a = from + ((to - from) * i) / segs, c = Math.cos(a), s = Math.sin(a);
    st.push({ o: [c * r, s * r, 0], x: [c, s, 0], y: [0, 0, 1], u: (a - from) * r });
  }
  return sweep(runs, st);
}

// The outline of a w x h block with its corners cut (by `cut` meters), anticlockwise,
// as one run a side. `bands` names each side: right, top, left, bottom.
export function outline(w, h, cut, bands, trim = 'trim') {
  const X = w / 2, Y = h / 2, c = cut, [r, t, l, b] = [].concat(bands, bands, bands, bands);
  return [
    { band: r, pts: [[X, -Y + c], [X, Y - c]] }, { band: trim, pts: [[X, Y - c], [X - c, Y]] },
    { band: t, pts: [[X - c, Y], [-X + c, Y]] }, { band: trim, pts: [[-X + c, Y], [-X, Y - c]] },
    { band: l, pts: [[-X, Y - c], [-X, -Y + c]] }, { band: trim, pts: [[-X, -Y + c], [-X + c, -Y]] },
    { band: b, pts: [[-X + c, -Y], [X - c, -Y]] }, { band: trim, pts: [[X - c, -Y], [X, -Y + c]] },
  ];
}

// The flat end of a swept shape: `pts` anticlockwise, facing along +`z` (or away).
function cap(pts, z, facing, band, sheet) {
  const [v0, v1] = sheet.rows[band], pos = [0, 0, 0], idx = [];
  let far = 0;
  const m = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  pos[0] = m[0]; pos[1] = m[1]; pos[2] = z;
  for (const [x, y] of pts) { pos.push(x, y, z); far = Math.max(far, Math.abs(x - m[0]), Math.abs(y - m[1])); }
  for (let i = 1; i <= pts.length; i++) { const j = (i % pts.length) + 1; if (facing > 0) idx.push(0, i, j); else idx.push(0, j, i); }
  const n = pos.length / 3, nor = [], uv = [];
  for (let i = 0; i < n; i++) { nor.push(0, 0, facing); uv.push((pos[i * 3] - m[0]) / sheet.tile, (v0 + v1) / 2 + ((pos[i * 3 + 1] - m[1]) / far) * (v1 - v0) * 0.48); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// A solid bar of any outline, `len` long and centred on z, with its ends beveled.
// `runs` must go all the way round. `segs` cuts it up lengthways, for bars that get bent.
export function bar(runs, len, { bevel = 0.06, end = 'trim', segs = 1, sheet = BANDS } = {}) {
  const pts = [];
  for (const r of runs) for (const p of r.pts) { const q = pts[pts.length - 1]; if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-4) pts.push(p); }
  if (Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-4) pts.pop();
  const wide = Math.max(...pts.map((p) => Math.hypot(...p))), k = Math.max(0.2, 1 - bevel / wide), at = [];
  for (let i = 0; i <= segs; i++) at.push([-len / 2 + bevel + ((len - 2 * bevel) * i) / segs, 1]);
  if (bevel) { at.unshift([-len / 2, k]); at.push([len / 2, k]); }
  const st = at.map(([z, s]) => ({ o: [0, 0, z], x: [1, 0, 0], y: [0, 1, 0], u: z + len / 2, k: s }));
  const small = pts.map(([x, y]) => [x * (bevel ? k : 1), y * (bevel ? k : 1)]);
  return mergeGeometries([sweep(runs, st, sheet), cap(small, len / 2, 1, end, sheet), cap(small, -len / 2, -1, end, sheet)]);
}
// A bar with cut corners: w across, h up, d deep.
export const block = (w, h, d, { cut = 0.08, bands = ['panel'], trim = 'trim', ...rest } = {}) => bar(outline(w, h, cut, bands, trim), d, { bevel: cut, ...rest });

// A round thing standing on y = 0: `pts` are [radius, height] from the bottom up.
export function turned(runs, segs, { sheet = BANDS } = {}) {
  const wide = Math.max(...runs.flatMap((r) => r.pts.map((p) => p[0])));
  const parts = runs.map(({ band, pts }) => {
    const lathe = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs), uv = lathe.attributes.uv, [v0, v1] = sheet.rows[band];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * wide * 2 * Math.PI) / sheet.tile, v0 + (v1 - v0) * uv.getY(i));
    return lathe;
  });
  return parts.length > 1 ? mergeGeometries(parts) : parts[0];
}

// ---------- The sheet ----------
// Strips, one above the other. Each repeats along its length every `tile` meters.
const ROWS = [
  ['panel', 116],   // painted panels with gaps, vents and small lit windows
  ['dark', 60],     // machinery between them
  ['face', 88],     // the face of the lip barrier: panels, a stripe and marker lamps
  ['trim', 40],     // plain metal
  ['kerb', 64],     // the striped edge of the road
  ['checker', 64],  // two rows of the start and finish line
  ['lamp', 32],     // a lit strip, in the circuit's own color
  ['white', 24],    // and in white
  ['hazard', 24],   // warning stripes
];
const SHEET_W = 1024, SHEET_H = 512, GAP = 5; // pixels kept between strips, so they don't bleed into each other far away
// Where each strip lies: `rows` in texture space, `px` in pixels from the top.
export function bandsOf(rows, tall, tile, gap = GAP) {
  const out = { tile, rows: {}, px: {} };
  let y = 0;
  for (const [name, h] of rows) { out.px[name] = [y, h]; out.rows[name] = [1 - (y + h - gap) / tall, 1 - (y + gap) / tall]; y += h; }
  return out;
}
export const BANDS = bandsOf(ROWS, SHEET_H, 8);

// Paints one strip, in pixels, clipped to it; its own top left is 0, 0.
export const stripOf = (px, w) => (g, name, draw) => { const [y, h] = px[name]; g.save(); g.beginPath(); g.rect(0, y, w, h); g.clip(); g.translate(0, y); draw(w, h); g.restore(); };
const strip = stripOf(BANDS.px, SHEET_W);
export const rr = (g, x, y, w, h, r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
export const slant = (g, w, h, step, thick, color) => { g.fillStyle = color; for (let x = -h - step; x < w + h; x += step) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + thick, h); g.lineTo(x + thick + h, 0); g.lineTo(x + h, 0); g.fill(); } };

// `p` is the circuit's `build` row: { body, body2, dark, trim, accent, lamp, kerb: [a, b], hazard: [a, b], check: [a, b] }
const layout = (seed) => {
  // The same panels for the color, the gloss and the glow.
  const rand = rng(seed), panels = [], windows = [];
  for (let x = 0; x < SHEET_W;) { let w = 84 + Math.floor(rand() * 3) * 46; if (SHEET_W - x - w < 84) w = SHEET_W - x; panels.push([x, w, rand()]); x += w; }
  for (const [x, w, k] of panels) if (k > 0.45) for (let i = 0; i < 2 + k * 4; i++) windows.push([x + 14 + i * 13, k > 0.72 ? 26 : 78]);
  return { panels, windows };
};
function sheetColor(p, seed) {
  const { panels, windows } = layout(seed);
  return (g) => {
    g.fillStyle = p.dark; g.fillRect(0, 0, SHEET_W, SHEET_H);
    strip(g, 'panel', (w, h) => {
      for (const [x, pw, k] of panels) {
        rr(g, x + 2, 2, pw - 4, h - 4, 9, k > 0.7 ? p.body2 : p.body);
        if (k < 0.3) for (let i = 0; i < 5; i++) rr(g, x + 16, 34 + i * 11, pw - 32, 5, 2.5, p.dark);
        else if (k < 0.45) { rr(g, x + 14, 18, pw - 28, h - 36, 7, p.dark); rr(g, x + 17, 21, pw - 34, h - 42, 5, p.body2); }
        for (const bx of [x + 11, x + pw - 11]) for (const by of [12, h - 12]) { g.fillStyle = p.trim; g.beginPath(); g.arc(bx, by, 2.4, 0, 7); g.fill(); }
      }
      for (const [x, y] of windows) rr(g, x, y, 8, 5, 2, p.lamp);
      g.fillStyle = p.accent; g.fillRect(0, h / 2 - 2, w, 4);
    });
    strip(g, 'dark', (w, h) => { for (let x = 0; x < w; x += 32) { rr(g, x + 3, 6, 20, h - 12, 5, p.dark2); } });
    strip(g, 'face', (w, h) => {
      for (let i = 0; i < 4; i++) { const x = i * 256; rr(g, x + 2, 0, 252, h, 7, i & 1 ? p.body2 : p.body); rr(g, x + 226, 20, 14, h - 40, 4, p.dark); }
      g.fillStyle = p.accent; g.fillRect(0, h * 0.68, w, 7);
      for (let i = 0; i < 4; i++) { rr(g, i * 256 + 229, 30, 8, h - 60, 3, p.lamp); }
    });
    strip(g, 'trim', (w, h) => { g.fillStyle = p.trim; g.fillRect(0, 0, w, h); });
    strip(g, 'kerb', (w, h) => { g.fillStyle = p.kerb[0]; g.fillRect(0, 0, w, h); g.fillStyle = p.kerb[1]; for (let i = 0; i < 4; i++) g.fillRect(i * 256, 0, 128, h); g.fillStyle = 'rgba(0,0,0,0.28)'; for (let i = 0; i < 8; i++) g.fillRect(i * 128 - 1.5, 0, 3, h); });
    strip(g, 'checker', (w, h) => { const c = 64; for (let i = 0; i < w / c; i++) for (let j = 0; j < 2; j++) { g.fillStyle = p.check[(i + j) & 1]; g.fillRect(i * c, j * h / 2, c, h / 2); } });
    strip(g, 'lamp', (w, h) => { g.fillStyle = p.lamp; g.fillRect(0, 0, w, h); });
    strip(g, 'white', (w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); });
    strip(g, 'hazard', (w, h) => { g.fillStyle = p.hazard[0]; g.fillRect(0, 0, w, h); slant(g, w, h, 64, 32, p.hazard[1]); });
  };
}
const sheetGloss = (seed) => (g) => {
  const { panels } = layout(seed), grey = (v) => `rgb(${v},${v},${v})`;
  g.fillStyle = grey(120); g.fillRect(0, 0, SHEET_W, SHEET_H);
  strip(g, 'panel', (w, h) => { g.fillStyle = grey(60); g.fillRect(0, 0, w, h); for (const [x, pw, k] of panels) rr(g, x + 2, 2, pw - 4, h - 4, 9, grey(150 + k * 90)); });
  strip(g, 'face', (w, h) => { g.fillStyle = grey(60); g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) rr(g, i * 256 + 2, 0, 252, h, 7, grey(i & 1 ? 235 : 205)); });
  strip(g, 'trim', (w, h) => { g.fillStyle = grey(255); g.fillRect(0, 0, w, h); });
  strip(g, 'kerb', (w, h) => { g.fillStyle = grey(190); g.fillRect(0, 0, w, h); });
  strip(g, 'checker', (w, h) => { g.fillStyle = grey(200); g.fillRect(0, 0, w, h); });
};
const sheetGlow = (p, seed) => canvasTex(SHEET_W, SHEET_H, (g) => {
  const { windows } = layout(seed);
  g.fillStyle = '#000'; g.fillRect(0, 0, SHEET_W, SHEET_H);
  strip(g, 'panel', () => { for (const [x, y] of windows) rr(g, x, y, 8, 5, 2, p.lamp); });
  strip(g, 'face', (w, h) => { for (let i = 0; i < 4; i++) rr(g, i * 256 + 229, 30, 8, h - 60, 3, p.lamp); });
  strip(g, 'lamp', (w, h) => { g.fillStyle = p.lamp; g.fillRect(0, 0, w, h); });
  strip(g, 'white', (w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); });
}, { scale: 1 });

// The one material for everything built on a circuit apart from its road and roadblocks.
export const structure = (theme) => once('sheet-' + theme.id, () => {
  const p = theme.build;
  return litMaterial({ map: glossyTexture('sheet-' + theme.id, SHEET_W, SHEET_H, sheetColor(p, 71), sheetGloss(71)), glowMap: sheetGlow(p, 71), glow: 1.5, gloss: 0.8, glossMap: true, metal: p.metal ?? 0.25, color: theme.gateTint });
});

// ---------- The outside of the pipe ----------
// Shares the road's own mesh and layout (two lanes by 14 m a tile): long armor plates, a
// service trench with pipes in it, and lit windows.
const HULL = 512;
const hullPlan = (seed) => {
  const rand = rng(seed), plates = [], lights = [];
  for (let row = 0; row < 4; row++) for (let x = row % 2 ? -64 : 0; x < HULL;) {
    const w = 96 + Math.floor(rand() * 3) * 32, k = rand();
    plates.push([x, row * 128, w, k, row]);
    if (k > 0.4) { const n = 2 + Math.floor(rand() * 4), y = row * 128 + 34 + Math.floor(rand() * 3) * 22; for (let i = 0; i < n; i++) lights.push([x + 16 + i * 15, y, rand()]); }
    x += w;
  }
  return { plates, lights };
};
const twice = (g, draw) => { for (const dx of [0, HULL]) { g.save(); g.translate(dx, 0); draw(); g.restore(); } };
const hullColor = (p, seed) => (g) => {
  const { plates, lights } = hullPlan(seed);
  g.fillStyle = p.dark; g.fillRect(0, 0, HULL, HULL);
  twice(g, () => {
    for (const [x, y, w, k] of plates) {
      rr(g, x + 2, y + 2, w - 4, 108, 7, k > 0.72 ? p.body2 : p.body);
      if (k < 0.3) rr(g, x + 14, y + 18, w - 28, 60, 6, p.dark2);
      if (k < 0.3) for (let i = 0; i < 5; i++) rr(g, x + 20, y + 25 + i * 10, w - 40, 5, 2, p.dark);
    }
    for (const [x, y] of lights) rr(g, x, y, 9, 6, 2, p.lamp);
  });
  // The trench between rows: two pipes and their brackets.
  for (let row = 0; row < 4; row++) {
    const y = row * 128 + 112;
    g.fillStyle = p.dark2; g.fillRect(0, y + 2, HULL, 5); g.fillStyle = row % 2 ? p.accent : p.trim; g.fillRect(0, y + 9, HULL, 3);
    for (let x = 20; x < HULL; x += 64) rr(g, x, y, 10, 14, 2, p.dark2);
  }
};
const hullGloss = (seed) => (g) => { const { plates } = hullPlan(seed); g.fillStyle = '#404040'; g.fillRect(0, 0, HULL, HULL); twice(g, () => { for (const [x, y, w, k] of plates) { const v = Math.round(110 + k * 110); rr(g, x + 2, y + 2, w - 4, 108, 7, `rgb(${v},${v},${v})`); } }); };
const hullGlow = (p, seed) => canvasTex(HULL, HULL, (g) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, HULL, HULL);
  twice(g, () => { for (const [x, y, k] of hullPlan(seed).lights) rr(g, x, y, 9, 6, 2, k < 0.25 ? p.accent : p.lamp); });
}, { scale: 1 });
export const hullMaterial = (theme) => once('hullmat-' + theme.id, () => litMaterial({
  map: glossyTexture('hull-' + theme.id, HULL, HULL, hullColor(theme.build, 83), hullGloss(83)), glowMap: hullGlow(theme.build, 83), glow: 1.5, gloss: 0.7, glossMap: true, metal: theme.build.metal ?? 0.25, color: theme.hullTint,
}));
