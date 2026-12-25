// The riding surface of each circuit, and the material that draws it.
//
// One tile is TILE meters: two lanes across, 14 m along the way you ride ("up" on the
// canvas). Four of them sit side by side across the pipe, so the edge of a tile falls on
// the middle of the pipe and on the line halfway up each wall. Each circuit draws four
// pictures of its tile, all in meters:
//   color   the paint and stone, flat, with no light or shadow in it
//   gloss   grey: white is wet, black is dry
//   height  grey: white is high. Becomes the tilt of the surface, which bends reflections
//   glow    white where the color gives off its own light
// The first two share one texture and the last two another, so the whole road is two
// texture reads. What would show as a repeating pattern far off (wear, stains, the dark
// line the riders leave) is not in the tile at all: it is in the mesh's corners (`wear`).
import * as THREE from 'three';
import { LOOK } from '../config.js';
import { litMaterial, glossyTexture } from './materials.js';
import { rng, once } from './textures.js';

const TILE = [8.25, 14];
const SIZE = 1024, FINE = 512;    // pixels: color and gloss, then tilt and glow
const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const [W, H] = TILE;

// ---------- Drawing helpers ----------
// Smooth random hills that tile, `nx` by `ny` of them across `size` pixels, 0 to 1.
function hills(size, nx, ny, seed) {
  const rand = rng(seed), grid = Float32Array.from({ length: nx * ny }, rand), out = new Float32Array(size * size);
  const ease = (t) => t * t * (3 - 2 * t);
  const i0 = new Uint16Array(size), i1 = new Uint16Array(size), f = new Float64Array(size);
  for (let x = 0; x < size; x++) { const u = (x / size) * nx, i = Math.floor(u); i0[x] = i % nx; i1[x] = (i + 1) % nx; f[x] = ease(u - i); }
  // Each row of hills is smoothed across once, and the pixel rows between two only blend them.
  const across = (j, row) => { const a = (j % ny) * nx; for (let x = 0; x < size; x++) { const l = grid[a + i0[x]]; row[x] = l + (grid[a + i1[x]] - l) * f[x]; } return row; };
  let top = new Float64Array(size), low = new Float64Array(size), at = -1;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * ny, j = Math.floor(v), t = ease(v - j), o = y * size;
    if (j !== at) {
      if (j === at + 1 && at >= 0) { [top, low] = [low, top]; across(j + 1, low); } else { across(j, top); across(j + 1, low); }
      at = j;
    }
    for (let x = 0; x < size; x++) out[o + x] = top[x] + (low[x] - top[x]) * t;
  }
  return out;
}
// Draw in meters, then hand every pixel to `each` for the grain.
const inMeters = (draw, each) => (g, w, h) => {
  g.save();
  g.scale(w / W, h / H);
  draw(g);
  g.restore();
  if (!each) return;
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < w * h; i++) each(d, i * 4, i);
  g.putImageData(img, 0, 0);
};
const fill = (g, color) => { g.fillStyle = color; g.fillRect(-1, -1, W + 2, H + 2); };
// Anything that hangs over the edge of the tile has to come back in on the other side.
const wrap = (g, draw) => { for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) { g.save(); g.translate(dx, dy); draw(g); g.restore(); } };
const slab = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const grey = (v) => { const c = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${c},${c},${c})`; };
// A line down the road: `x` its middle, `w` its width; dashes as [from, length], or the lot.
const stripe = (g, color, x, w, dashes = [[-1, H + 2]]) => { g.fillStyle = color; for (const dx of [0, W, -W]) for (const [y, l] of dashes) g.fillRect(x + dx - w / 2, y, w, l); };
const arrow = (g, x, y, k = 1) => {
  g.beginPath();
  for (const [ax, ay] of [[0, 0], [0.62, 1.5], [0.2, 1.3], [0.2, 3.9], [-0.2, 3.9], [-0.2, 1.3], [-0.62, 1.5]]) g.lineTo(x + ax * k, y + ay * k);
  g.closePath();
  g.fill();
};
const shade = (d, i, k) => { d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; };

// ---------- The five roads ----------
// Nova-9: painted station plating. Big rounded plates, a hatch, vents, a lit seam.
const station = () => {
  const plates = [];
  for (const [x, ys] of [[0, [0, 5.6, 9.1]], [W / 2, [-2.4, 3.2, 7.2]]]) ys.forEach((y, i) => plates.push([x, y, W / 2, (ys[i + 1] ?? ys[0] + H) - y, plates.length]));
  const tones = ['#494a5c', '#414253', '#525366', '#45465a', '#4d4e62', '#3f4051'];
  const each = (g, fn, gap = 0.035, r = 0.22) => wrap(g, () => plates.forEach(([x, y, w, h, k]) => { slab(g, x + gap, y + gap, w - gap * 2, h - gap * 2, r); fn(k, x, y, w, h); }));
  const inset = (g, fn) => { slab(g, 0.7, 6.3, 2.7, 2.1, 0.3); fn(0); slab(g, 5.0, 8.2, 2.4, 3.1, 0.3); fn(1); };
  const vents = (g) => { for (let i = 0; i < 6; i++) { slab(g, 5.35, 8.65 + i * 0.4, 1.7, 0.17, 0.08); g.fill(); } };
  const bolts = (g, r) => wrap(g, () => plates.forEach(([x, y, w, h]) => { for (const bx of [0.3, w - 0.3]) for (const by of [0.3, h - 0.3]) { g.beginPath(); g.ellipse(x + bx, y + by, r, r, 0, 0, 7); g.fill(); } }));
  const marks = (g) => {
    g.fillStyle = '#a9adc6'; arrow(g, 6.18, 0.6, 0.62);
    // Hazard corners on the hatch.
    g.strokeStyle = '#a8843a'; g.lineWidth = 0.08;
    for (const [x, y, dx, dy] of [[0.85, 6.45, 1, 1], [3.25, 6.45, -1, 1], [0.85, 8.25, 1, -1], [3.25, 8.25, -1, -1]]) { g.beginPath(); g.moveTo(x + dx * 0.45, y); g.lineTo(x, y); g.lineTo(x, y + dy * 0.45); g.stroke(); }
  };
  const grain = hills(SIZE, 256, 128, 1), stain = hills(SIZE, 9, 7, 2), scuff = hills(SIZE, 150, 6, 3);
  return {
    color: inMeters((g) => {
      fill(g, '#14141f');
      each(g, (k) => { g.fillStyle = tones[k % tones.length]; g.fill(); });
      inset(g, (k) => { g.fillStyle = k ? '#353646' : '#3f4052'; g.fill(); });
      g.fillStyle = '#1d1e2a'; vents(g);
      g.fillStyle = '#7c7f98'; bolts(g, 0.055);
      marks(g);
      stripe(g, '#22c9ea', 0, 0.09);
      stripe(g, '#e04fe0', W / 2, 0.1, [[1, 1.6], [8, 1.6]]);
    }, (d, i, p) => shade(d, i, 0.9 + grain[p] * 0.12 + stain[p] * 0.1)),
    gloss: inMeters((g) => {
      fill(g, grey(0.25));
      each(g, (k) => { g.fillStyle = grey([0.9, 0.62, 0.78, 1, 0.7, 0.84][k % 6]); g.fill(); });
      inset(g, (k) => { g.fillStyle = grey(k ? 0.4 : 0.55); g.fill(); });
    }, (d, i, p) => shade(d, i, 0.72 + stain[p] * 0.3 + scuff[p] * 0.12)),
    height: inMeters((g) => {
      fill(g, grey(0.2));
      each(g, () => { g.fillStyle = grey(0.42); g.fill(); }, 0.03);
      each(g, () => { g.fillStyle = grey(0.62); g.fill(); }, 0.055);
      inset(g, () => { g.fillStyle = grey(0.45); g.fill(); g.strokeStyle = grey(0.3); g.lineWidth = 0.05; g.stroke(); });
      g.fillStyle = grey(0.2); vents(g);
      g.fillStyle = grey(0.85); bolts(g, 0.06);
    }),
    glow: inMeters((g) => { fill(g, '#000'); stripe(g, '#fff', 0, 0.09); stripe(g, '#fff', W / 2, 0.1, [[1, 1.6], [8, 1.6]]); }),
  };
};

// Veil Nebula: hexagons of grown crystal. Each is a facet leaning its own way, so the sky
// breaks up over them; light runs in some of the joints.
const crystal = () => {
  const cols = 4, rows = 8, cw = W / cols, ch = H / rows, rx = cw / Math.sqrt(3), ry = ch / 1.5;
  const rand = rng(31), cells = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) cells.push({ x: (i + (j & 1) / 2) * cw, y: j * ch, tone: rand(), lean: rand() * Math.PI * 2, lit: false });
  cells[5].lit = cells[19].lit = cells[26].lit = true;
  const hex = (g, c, k) => { g.beginPath(); for (let a = 0; a < 6; a++) { const t = Math.PI / 6 + a * Math.PI / 3; g.lineTo(c.x + Math.cos(t) * rx * k, c.y + Math.sin(t) * ry * k); } g.closePath(); };
  const each = (g, k, fn) => wrap(g, () => cells.forEach((c) => { hex(g, c, k); fn(c); }));
  const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getStyle();
  const grain = hills(SIZE, 170, 170, 4), cloud = hills(SIZE, 7, 10, 5), vein = hills(SIZE, 14, 22, 6), patch = hills(FINE, 5, 7, 50);
  return {
    color: inMeters((g) => {
      fill(g, '#0c6a66');
      each(g, 0.972, (c) => {
        g.fillStyle = c.lit ? '#4c3074' : c.tone < 0.22 ? mix('#2c3568', '#38447c', c.tone * 4) : mix('#123f4c', '#1f5f69', c.tone);
        g.fill();
      });
      // The heart of each crystal is clearer.
      for (let i = 0; i < 14; i++) { const k = 0.93 - i * 0.058, a = 0.013; each(g, k, (c) => { g.fillStyle = c.lit ? `rgba(255,130,220,${a * 2.2})` : `rgba(130,240,230,${a})`; g.fill(); }); }
      stripe(g, '#f0b84a', 0, 0.12, [[1.2, 5]]);
      stripe(g, '#bff6ee', W / 2, 0.07, [[1.2, 2], [8.2, 2]]);
    }, (d, i, p) => shade(d, i, 0.86 + grain[p] * 0.08 + cloud[p] * 0.22)),
    gloss: inMeters((g) => { fill(g, grey(0.4)); each(g, 0.972, (c) => { g.fillStyle = grey(0.86 + c.tone * 0.14); g.fill(); }); }, (d, i, p) => shade(d, i, 0.85 + vein[p] * 0.15)),
    height: inMeters((g) => {
      fill(g, grey(0.1));
      each(g, 0.97, (c) => {
        const dx = Math.cos(c.lean) * rx, dy = Math.sin(c.lean) * ry, s = g.createLinearGradient(c.x - dx, c.y - dy, c.x + dx, c.y + dy);
        s.addColorStop(0, grey(0.12)); s.addColorStop(1, grey(0.88));
        g.fillStyle = s; g.fill();
      });
    }),
    // The joints are lit in patches, so they come and go instead of drawing a net.
    glow: inMeters((g) => {
      fill(g, '#fff');
      each(g, 0.972, (c) => { g.fillStyle = c.lit ? '#303030' : '#000'; g.fill(); });
      stripe(g, '#fff', 0, 0.12, [[1.2, 5]]);
    }, (d, i, p) => { const k = Math.max(0.06, Math.min(1, (patch[p] - 0.42) * 4)); d[i] = d[i + 1] = d[i + 2] = d[i] > 60 ? d[i] * k : d[i]; }),
  };
};

// Chrome Coast: long plates of brushed steel, screwed down, with a hot seam between.
const steel = () => {
  const plates = [[0, 0, W / 2, H, 0], [W / 2, -4.4, W / 2, H, 1]], tones = ['#868d98', '#7b828d'];
  const each = (g, gap, fn) => wrap(g, () => plates.forEach(([x, y, w, h, k]) => { slab(g, x + gap, y + gap, w - gap * 2, h - gap * 2, 0.12); fn(k); }));
  const screws = (g, r) => wrap(g, () => { for (const [x, y] of [[0, 0], [W / 2, -4.4]]) for (const sx of [0.35, W / 4, W / 2 - 0.35]) for (const sy of [0.35, H - 0.35]) { g.beginPath(); g.ellipse(x + sx, y + sy, r, r, 0, 0, 7); g.fill(); } });
  const brush = hills(SIZE, 512, 7, 7), brush2 = hills(SIZE, 190, 4, 8), sheen = hills(SIZE, 5, 4, 9);
  const fine = hills(FINE, 240, 5, 7), broad = hills(FINE, 24, 3, 10);
  return {
    color: inMeters((g) => {
      fill(g, '#1f2430');
      each(g, 0.03, (k) => { g.fillStyle = tones[k]; g.fill(); });
      // A darker lane down each plate where tyres have laid rubber.
      for (const x of [W / 4, W * 3 / 4]) { const s = g.createLinearGradient(x - 1.2, 0, x + 1.2, 0); s.addColorStop(0, 'rgba(40,38,52,0)'); s.addColorStop(0.5, 'rgba(40,38,52,0.3)'); s.addColorStop(1, 'rgba(40,38,52,0)'); g.fillStyle = s; g.fillRect(x - 1.2, -1, 2.4, H + 2); }
      g.fillStyle = '#4d5464'; screws(g, 0.07);
      stripe(g, '#ff8a3a', 0, 0.1);
      stripe(g, '#31e0d2', W / 2, 0.11, [[2, 1.8], [9, 1.8]]);
      g.fillStyle = '#e9eef6'; arrow(g, W / 4, 5.2, 0.6);
    }, (d, i, p) => shade(d, i, 0.84 + brush[p] * 0.09 + brush2[p] * 0.09 + sheen[p] * 0.1)),
    gloss: inMeters((g) => { fill(g, grey(0.3)); each(g, 0.03, (k) => { g.fillStyle = grey(k ? 0.92 : 1); g.fill(); }); }, (d, i, p) => shade(d, i, 0.72 + brush2[p] * 0.16 + sheen[p] * 0.16)),
    height: inMeters((g) => {
      fill(g, grey(0.25));
      each(g, 0.03, () => { g.fillStyle = grey(0.4); g.fill(); });
      each(g, 0.06, () => { g.fillStyle = grey(0.55); g.fill(); });
      g.fillStyle = grey(0.35); screws(g, 0.08);
    }, (d, i, p) => { const v = d[i] + (fine[p] - 0.5) * 14 + (broad[p] - 0.5) * 40; d[i] = d[i + 1] = d[i + 2] = v; }),
    glow: inMeters((g) => { fill(g, '#000'); stripe(g, '#fff', 0, 0.1); stripe(g, '#ddd', W / 2, 0.11, [[2, 1.8], [9, 1.8]]); }),
  };
};

// Neon District: wet asphalt. Fine stone, standing water in the low spots, worn paint.
const asphalt = () => {
  const stone = hills(SIZE, 512, 512, 11), stone2 = hills(SIZE, 230, 260, 12), damp = hills(SIZE, 5, 6, 13), damp2 = hills(SIZE, 13, 16, 14), chip = hills(SIZE, 120, 190, 15);
  const bumps = hills(FINE, 250, 250, 16), low = hills(FINE, 5, 6, 13), low2 = hills(FINE, 13, 16, 14);
  const water = (a, b) => { const v = Math.max(0, Math.min(1, (a * 0.6 + b * 0.4 - 0.38) * 3)); return v * v * (3 - 2 * v) * 0.85; };
  // Paint is held apart so the wear can eat it and not the road.
  const paint = (g) => {
    stripe(g, '#e8b41e', -0.11, 0.1); stripe(g, '#e8b41e', 0.11, 0.1);
    stripe(g, '#c6cad6', W / 2, 0.14, [[1, 4.6], [8, 4.6]]);
    g.fillStyle = '#b4b8c6'; arrow(g, W / 4, 8.4, 0.8);
  };
  const joints = (g) => { g.fillRect(-1, 0, W + 2, 0.05); };
  const lid = (g) => { g.beginPath(); g.ellipse(W * 3 / 4, 11.2, 0.52, 0.52, 0, 0, 7); };
  const tar = (g) => {
    g.lineWidth = 0.09; g.lineJoin = g.lineCap = 'round';
    wrap(g, () => { const r = rng(18); for (let k = 0; k < 4; k++) { let x = r() * W, y = r() * H; g.beginPath(); g.moveTo(x, y); for (let n = 0; n < 5; n++) { x += (r() - 0.5) * 1.1; y += 0.5 + r() * 0.8; g.lineTo(x, y); } g.stroke(); } });
  };
  return {
    color: (g, w, h) => {
      inMeters((c) => {
        fill(c, '#35373f');
        // A square patch where the road was dug up, and the tar that sealed it.
        c.fillStyle = '#2e3038'; slab(c, 0.9, 1.2, 2.4, 4.4, 0.05); c.fill();
        c.strokeStyle = '#1d1f28'; tar(c);
        c.lineWidth = 0.05; slab(c, 0.9, 1.2, 2.4, 4.4, 0.05); c.stroke();
        c.fillStyle = '#1c1d25'; joints(c);
        c.fillStyle = '#2b2d36'; lid(c); c.fill();
        c.strokeStyle = '#565a68'; c.lineWidth = 0.05; c.stroke();
        for (let i = -3; i <= 3; i++) { c.fillStyle = '#4b4f5c'; const y = i * 0.13, half = Math.sqrt(0.2 - y * y); c.fillRect(W * 3 / 4 - half, 11.2 + y - 0.025, half * 2, 0.05); }
      }, (d, i, p) => {
        const wet = water(damp[p], damp2[p]), s = 0.8 + stone[p] * 0.24 + stone2[p] * 0.2;
        shade(d, i, s * (1 - wet * 0.22));
      })(g, w, h);
      const over = document.createElement('canvas');
      over.width = w; over.height = h;
      const o = over.getContext('2d', { willReadFrequently: true });
      inMeters(paint)(o, w, h);
      const img = o.getImageData(0, 0, w, h), d = img.data;
      for (let p = 0; p < w * h; p++) if (d[p * 4 + 3]) {
        // Worn through in flecks, more where the stones stand proud.
        d[p * 4 + 3] *= Math.max(0.4, Math.min(0.94, (chip[p] * 0.7 + stone2[p] * 0.4 - 0.1) * 3.4));
      }
      o.putImageData(img, 0, 0);
      g.drawImage(over, 0, 0);
    },
    gloss: inMeters((g) => { fill(g, grey(0.56)); g.strokeStyle = grey(0.8); tar(g); g.fillStyle = grey(0.7); lid(g); g.fill(); }, (d, i, p) => {
      const wet = water(damp[p], damp2[p]), v = d[i] * (0.62 + stone2[p] * 0.4);
      d[i] = d[i + 1] = d[i + 2] = v + (255 - v) * wet;
    }),
    height: inMeters((g) => {
      fill(g, grey(0.5));
      g.fillStyle = grey(0.35); joints(g);
      g.fillStyle = grey(0.42); lid(g); g.fill();
    }, (d, i, p) => { const wet = water(low[p], low2[p]); const v = d[i] + (bumps[p] - 0.5) * 24 * (1 - wet); d[i] = d[i + 1] = d[i + 2] = v; }),
    glow: inMeters((g) => { fill(g, '#000'); }),
  };
};

// Magma Forge: slabs of cooled basalt. The joints are open and a few still run hot.
const basalt = () => {
  const NX = 5, NY = 8, rand = rng(41), seeds = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) seeds.push([(i + 0.18 + rand() * 0.64) / NX, (j + 0.18 + rand() * 0.64) / NY, rand(), rand(), rand()]);
  // For each spot: how far it is from the nearest joint (meters), and which slab it is on.
  const slabs = (size) => once('basalt-slabs-' + size, () => {
    const edge = new Float32Array(size * size), id = new Uint8Array(size * size);
    const w1 = hills(size, 16, 26, 42), w2 = hills(size, 16, 26, 43);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const p = y * size + x, u = x / size + (w1[p] - 0.5) * 0.035, v = y / size + (w2[p] - 0.5) * 0.022;
      const ci = Math.floor(u * NX), cj = Math.floor(v * NY);
      let a = 1e9, b = 1e9, ax = 0, ay = 0, bx = 0, by = 0, who = 0;
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        const n = ((j + NY) % NY) * NX + ((i + NX) % NX), s = seeds[n];
        const px = (s[0] + (i - ((i + NX) % NX)) / NX - u) * W, py = (s[1] + (j - ((j + NY) % NY)) / NY - v) * H, d2 = px * px + py * py;
        if (d2 < a) { b = a; bx = ax; by = ay; a = d2; ax = px; ay = py; who = n; } else if (d2 < b) { b = d2; bx = px; by = py; }
      }
      const ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey) || 1;
      edge[p] = ((ax + bx) / 2 * ex + (ay + by) / 2 * ey) / l;
      id[p] = who;
    }
    return { edge, id };
  });
  const big = slabs(SIZE), small = slabs(FINE);
  const pits = hills(SIZE, 300, 420, 44), pits2 = hills(SIZE, 90, 140, 45), hot = hills(SIZE, 4, 6, 46), soot = hills(SIZE, 11, 16, 47);
  const hotF = hills(FINE, 4, 6, 46), rough = hills(FINE, 130, 200, 48), rough2 = hills(FINE, 34, 56, 49);
  const heat = (v) => Math.max(0, Math.min(1, (v - 0.62) * 6));
  const bands = (g) => { stripe(g, g.fillStyle, 0, 0.34); };
  const rivets = (g, r) => { for (const x of [0, W]) for (let y = 0.5; y < H; y += 1) { g.beginPath(); g.ellipse(x, y, r, r, 0, 0, 7); g.fill(); } };
  return {
    color: (g, w, h) => {
      const img = g.createImageData(w, h), d = img.data;
      for (let p = 0; p < w * h; p++) {
        const s = seeds[big.id[p]], e = big.edge[p], t = heat(hot[p]);
        const k = (0.72 + s[2] * 0.36) * (0.78 + pits[p] * 0.22 + pits2[p] * 0.2) * (0.84 + soot[p] * 0.26);
        // Warm grey stone; toward a hot joint it turns rust red, and the joint itself burns.
        const warm = t * Math.max(0, 1 - e / 0.3) * 0.7, gap = Math.max(0, Math.min(1, 1 - (e - 0.022) / 0.02));
        let r = (66 + warm * 80) * k, gr = (72 - warm * 6) * k, b = (84 - warm * 44) * k;
        const jr = 26 + t * 229, jg = 16 + t * 92, jb = 15 + t * 12;
        r += (jr - r) * gap; gr += (jg - gr) * gap; b += (jb - b) * gap;
        d.set([r, gr, b, 255], p * 4);
      }
      g.putImageData(img, 0, 0);
      inMeters((c) => {
        // Forged iron straps, riveted, hold it together along the lane lines.
        c.fillStyle = '#4a3c3a'; bands(c);
        c.fillStyle = '#8a7068'; rivets(c, 0.055);
        stripe(c, '#ffb648', 0, 0.09, [[1.2, 4.4], [8.2, 4.4]]);
        stripe(c, '#d8c4b4', W / 2, 0.1, [[2, 3], [9, 3]]);
      })(g, w, h);
    },
    gloss: inMeters((g) => { fill(g, grey(0.62)); }, (d, i, p) => {
      const s = seeds[big.id[p]], v = (0.55 + s[3] * 0.45) * (0.65 + pits2[p] * 0.5) * (big.edge[p] < 0.05 ? 0.3 : 1) * 255;
      d[i] = d[i + 1] = d[i + 2] = v;
    }),
    height: inMeters((g) => { fill(g, '#000'); }, (d, i, p) => {
      const s = seeds[small.id[p]], e = small.edge[p], rise = Math.min(1, Math.max(0, e - 0.02) / 0.12);
      const v = (0.1 + rise * (2 - rise) * 0.5 + (rough[p] - 0.5) * 0.045 + (rough2[p] - 0.5) * 0.1 + s[4] * 0.06) * 255;
      d[i] = d[i + 1] = d[i + 2] = v;
    }),
    glow: inMeters((g) => { fill(g, '#000'); }, (d, i, p) => {
      const v = heat(hotF[p]) * Math.max(0, Math.min(1, 1 - (small.edge[p] - 0.02) / 0.025)) * 255;
      d[i] = d[i + 1] = d[i + 2] = v;
    }),
  };
};

const ROADS = { station, crystal, steel, asphalt, basalt };

// ---------- Textures ----------
// Tilt across (red) and along (green) the road, and how much it glows (blue).
function reliefTexture(key, height, glow) {
  const n = FINE, read = (draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true });
    draw(g, n, n);
    return g.getImageData(0, 0, n, n).data;
  };
  const h = read(height), l = read(glow), out = new Uint8Array(n * n * 4);
  const at = (x, y) => h[(((y + n) % n) * n + ((x + n) % n)) * 4];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // A canvas's first row is its top; a texture's is its bottom.
    const o = ((n - 1 - y) * n + x) * 4;
    out[o] = Math.max(0, Math.min(255, 128 + (at(x - 1, y) - at(x + 1, y)) * 0.8));
    out[o + 1] = Math.max(0, Math.min(255, 128 + (at(x, y + 1) - at(x, y - 1)) * 0.8));
    out[o + 2] = l[(y * n + x) * 4];
    out[o + 3] = 255;
  }
  const t = new THREE.DataTexture(out, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 1; // left soft into the distance: that is what stops glints crawling at speed
  t.needsUpdate = true;
  return t;
}

const drawn = (name) => once('road-' + name, () => {
  const { color, gloss, height, glow } = ROADS[name]();
  const map = glossyTexture('road-' + name, SIZE, SIZE, color, gloss);
  map.anisotropy = PHONE ? 4 : 8; // keeps the road sharp where it stretches away
  return { map, relief: reliefTexture(name, height, glow) };
});
export const roadTexture = (name) => drawn(name).map;

// ---------- The material ----------
// The kit's deck, plus the tilt and glow above and the neon of the rails lying on the road.
// `rail` and `guide` are the colors of the light at the lips and down the middle.
export function roadMaterial(name, { rail, guide, gloss = LOOK.DECK.GLOSS, metal = 0, relief = LOOK.DECK.RELIEF, glow = LOOK.DECK.GLOW, blur = LOOK.DECK.BLUR } = {}) {
  const { map, relief: tilt } = drawn(name);
  const m = litMaterial({ map, vertexColors: true, side: THREE.BackSide, gloss, glossMap: true, metal });
  if (m.userData.road) return m;
  m.userData.road = m.onBeforeCompile;
  Object.assign(m.userData.u, {
    uTilt: { value: tilt }, uRelief: { value: relief }, uRoadGlow: { value: glow }, uBlur: { value: blur },
    uRail: { value: new THREE.Color(rail).multiplyScalar(LOOK.DECK.SPILL) },
    uMirrored: { value: new THREE.Color(rail).multiplyScalar(LOOK.DECK.MIRRORED) },
    uGuide: { value: new THREE.Color(guide).multiplyScalar(LOOK.DECK.SPILL_GUIDE) },
  });
  m.onBeforeCompile = roadShader; // the same for every circuit, so they share one program
  return m;
}

const f = (v) => v.toFixed(4);
function roadShader(shader, renderer) {
  this.userData.road.call(this, shader, renderer);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec3 along;
      attribute vec2 lip;
      varying vec3 vAlong;
      varying vec2 vTurn;
      uniform vec3 uRail, uGuide;`)
    .replace('#include <fog_vertex>', `#include <fog_vertex>
      vAlong = along;
      vTurn = vec2(cos(lip.y), sin(lip.y));
      float nearLip = lip.x * lip.x, nearMid = max(0.0, 1.0 - lip.x * 5.0);
      vLight += uRail * (nearLip * nearLip * nearLip * nearLip) + uGuide * nearMid * nearMid;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vAlong;
      varying vec2 vTurn;
      uniform sampler2D uTilt;
      uniform float uRelief, uRoadGlow, uBlur, uRigRelief;
      uniform vec3 uRigSun, uRigFill, uMirrored;`)
    .replace('outgoingLight *= vLight;', `
      vec3 tilt = vec3(0.502, 0.502, 0.0);
      if (uRigRelief > 0.5) tilt = texture2D(uTilt, vMapUv).rgb;
      vec3 lean = (vAlong * (tilt.y - 0.502) + cross(vAlong, vFacing) * (tilt.x - 0.502)) * uRelief;
      // Slopes facing the sun or the lamp catch a little more of it.
      outgoingLight *= vLight * (1.0 + dot(lean, uRigSun * 0.6 + uRigFill * 0.8));`)
    // Bumps bend what the road mirrors.
    .replace('face = normalize(vFacing)', 'face = normalize(vFacing + lean)')
    .replace('rim * rim * rim', 'rim * rim')
    // The road is the inside of a pipe, so it mirrors the pipe before it mirrors the sky.
    // Follow the bounced ray across the pipe to the far side: `rise` is how high up it comes
    // out, 0 at the lips. Below them it meets more road, which is dark; at them, the lit
    // rails, which is what draws their long streaks down a wet deck.
    .replace('vec3 seen;', `
      vec2 way = vec2(dot(bounce, cross(vAlong, vFacing)), dot(bounce, vFacing));
      float rise = 2.0 * way.y * (way.y * vTurn.x + way.x * vTurn.y) / (dot(way, way) + 0.002) - vTurn.x + 0.07;
      float wide = 0.05 + 0.3 * (1.0 - gloss);
      vec3 seen;`)
    // One sharpness of sky for the whole road: a lookup whose blur changes from pixel to
    // pixel costs three times as much. How wet a spot is still sets how strongly it mirrors.
    .replace('float rough = 1.0 - gloss;', 'float rough = uBlur;')
    // No need to look at the sky where the far wall hides it.
    .replace('uRigReflect > 0.5', 'uRigReflect > 0.5 && rise > -wide')
    .replace('outgoingLight = mix(outgoingLight + seen', `
      seen = seen * mix(${f(LOOK.DECK.INSIDE)}, 1.0, smoothstep(-wide, wide, rise)) + uMirrored / (1.0 + rise * rise / (wide * wide * 0.3));
      outgoingLight = mix(outgoingLight + seen`)
    .replace('#include <opaque_fragment>', `
      outgoingLight += diffuseColor.rgb * tilt.z * uRoadGlow;
      #include <opaque_fragment>`);
}

// ---------- Wear ----------
// How light or dark the road is at distance s and angle `t` (-1 to 1 across it), as a
// multiplier for the mesh's corners. Slow drifts of tone, and the darker line the riders
// follow as it wanders from side to side. Never repeats, so the tile's own repeat is hidden.
export function wear(s, t) {
  const W = LOOK.DECK.WEAR;
  const drift = Math.sin(s * 0.037 + t * 2.1) * Math.sin(s * 0.0113 - t * 3.7) + 0.6 * Math.sin(s * 0.091 + t * 5.3 + 2 * Math.sin(s * 0.021));
  const line = 0.32 * Math.sin(s * 0.0147) + 0.14 * Math.sin(s * 0.0331 + 1), off = (t - line) / 0.2;
  return (1 + W.DRIFT * drift) * (1 - W.LINE * Math.exp(-off * off));
}
