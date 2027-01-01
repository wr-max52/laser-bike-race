// Open Street's city, drawn: the ground with the light of the signs lying on it, paint on
// the road, the buildings with their neon, and everything that stands in the open places.
//
// It is built once from the city's numbers (src/sim/city.js). Buildings and signs are welded
// into a mesh each and drawn in part, as the towers beside a circuit are (roadside.js).
// The ground is cut into squares so that only the ones in view are drawn. Nothing here is
// made or changed in a frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STREET } from '../config.js';
import { nearestOn, mapAt } from '../sim/city.js';
import { rng } from './textures.js';
import { litMaterial, glossyTexture, disposeMaterial } from './materials.js';
import { weld, shape, rgb, cityMaterials, BAY, BAYS, FLOORS, WHITE } from './roadside.js';
import { roadblock, blockMaterial } from './blocks.js';
import './sky.js'; // the haze

const NEONS = ['#ffb030', '#ff3355', '#ff8a30', '#3aa8ff', '#ffe04a', '#ff4a8a', '#c03aff', '#3affd0'];
const SHADES = ['#8c94b8', '#a89cc0', '#7c90b4', '#b4a498', '#8888a8'];
const CARS = ['#c8303c', '#2a6acc', '#d8d8e0', '#2a2c38', '#e0a020', '#5a2a90'];
const LAMP = '#ffd98a';
const LIGHT = 12;      // meters between the corners of the ground, where its light is worked out
const SQUARE = 288;     // meters to a square of ground
const TILE = 24;       // meters one tile of asphalt covers
const PAVE = 16;       // and one of paving
const GLOW = 4;      // how strongly the signs light the road
const W4 = [WHITE, WHITE, WHITE, WHITE];

// ---------- Textures ----------
// Wet asphalt with nothing painted on it: the paint is laid on top, where the roads are.
const asphalt = () => glossyTexture('street', 512, 512, (g, w, h) => {
  const r = rng(411);
  g.fillStyle = '#2b2d36'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { const v = 40 + r() * 34; g.fillStyle = `rgba(${v},${v},${v + 8},${0.25 + r() * 0.4})`; g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5); }
  // Patches where it was dug up, and the tar that sealed them.
  for (let i = 0; i < 4; i++) { const x = r() * w, y = r() * h, a = 24 + r() * 50, b = 16 + r() * 40; g.fillStyle = 'rgba(30,31,40,0.3)'; g.fillRect(x, y, a, b); g.strokeStyle = 'rgba(16,17,24,0.45)'; g.lineWidth = 1.5; g.strokeRect(x, y, a, b); }
  g.strokeStyle = 'rgba(18,19,26,0.75)'; g.lineWidth = 1.6; g.lineCap = 'round';
  for (let i = 0; i < 9; i++) { let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 46; y += (r() - 0.5) * 46; g.lineTo(x, y); } g.stroke(); }
}, (g, w, h) => {
  const r = rng(412);
  g.fillStyle = '#5c5c5c'; g.fillRect(0, 0, w, h);
  // Standing water in the low spots: soft-edged pools, some joined up.
  for (let i = 0; i < 26; i++) {
    const x = r() * w, y = r() * h, rad = 18 + r() * 60, grad = g.createRadialGradient(x, y, rad * 0.3, x, y, rad);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { g.save(); g.translate(x + ox, y + oy); g.scale(1, 0.5 + r() * 0.8); g.beginPath(); g.arc(0, 0, rad, 0, 7); g.fill(); g.restore(); }
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.25})`; g.fillRect(r() * w, r() * h, 3, 3); }
});
// Polished stone slabs for the plazas, with a darker joint between them.
const paving = () => glossyTexture('paving', 512, 512, (g, w, h) => {
  const r = rng(431), n = 8, s = w / n;
  g.fillStyle = '#2c2833'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = r();
    g.fillStyle = (x + y) % 2 ? `rgb(${84 + v * 16},${76 + v * 14},${98 + v * 16})` : `rgb(${74 + v * 16},${68 + v * 14},${90 + v * 16})`;
    g.fillRect(x * s + 1.5, y * s + 1.5, s - 3, s - 3);
  }
}, (g, w, h) => {
  const r = rng(432), n = 8, s = w / n;
  g.fillStyle = '#303030'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = 170 + r() * 80; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x * s + 1.5, y * s + 1.5, s - 3, s - 3); }
});

// The road is wet: it lets through a share of what lies under it, and under it is the city
// again, upside down. `dry` and `wet` are how much shows through where the texture says
// the road is dry and where water stands.
function wetMaterial(map, gloss, dry, wet) {
  const m = litMaterial({ map, vertexColors: true, gloss, glossMap: true, transparent: true, mirror: `${dry}/${wet}` });
  if (m.userData.wet) return m;
  m.userData.wet = m.onBeforeCompile;
  m.onBeforeCompile = function (shader, renderer) {
    this.userData.wet.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.a = 1.0 - (${dry.toFixed(3)} + ${(wet - dry).toFixed(3)} * sampledDiffuseColor.a);`);
  };
  m.customProgramCacheKey = () => `wet|${dry}|${wet}`;
  return m;
}

// ---------- Shapes ----------
const ringOf = (x, z, r, n, turn = 0) => Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
const pointsOf = (poly) => Array.from({ length: poly.length / 2 }, (_, i) => [poly[i * 2], poly[i * 2 + 1]]);
const centreOf = (pts) => { let x = 0, z = 0; for (const p of pts) { x += p[0]; z += p[1]; } return [x / pts.length, z / pts.length]; };
const shrunk = (pts, k, c = centreOf(pts)) => pts.map(([x, z]) => [c[0] + (x - c[0]) * k, c[1] + (z - c[1]) * k]);
// Each side of an outline with the way out of it: fn(p, q, nx, nz, length).
function sides(pts, fn) {
  const c = centreOf(pts);
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 0.05) return;
    let nx = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len;
    if (nx * ((p[0] + q[0]) / 2 - c[0]) + nz * ((p[1] + q[1]) / 2 - c[1]) < 0) { nx = -nx; nz = -nz; }
    // Given in the order that makes the face look outward.
    if (-(q[1] - p[1]) * nx + (q[0] - p[0]) * nz > 0) fn(p, q, nx, nz, len); else fn(q, p, nx, nz, len);
  });
}
// A flat top over an outline, facing up.
function lid(sh, pts, y, uv, col) {
  const a = pts[0], b = pts[1], c = pts[2], up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
  const order = up ? pts : [...pts].reverse();
  sh.face(order.map(([x, z]) => [x, y, z]), order.map(() => uv), [col], [0, 1, 0]);
}
// A block of one flat color standing on an outline, with a top.
function prism(sh, pts, y0, y1, col, top = col) {
  sides(pts, (p, q) => sh.face([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], null, [col]));
  lid(sh, pts, y1, [0, 0], top);
}
// A lit band round an outline, standing `out` meters off it.
function band(sh, pts, y, tall, out, col) {
  sides(pts, (p, q, nx, nz) => sh.face([[p[0] + nx * out, y, p[1] + nz * out], [q[0] + nx * out, y, q[1] + nz * out], [q[0] + nx * out, y + tall, q[1] + nz * out], [p[0] + nx * out, y + tall, p[1] + nz * out]], W4, [col]));
}

// ---------- One building ----------
// A body the shape of its lot, perhaps with a narrower tower on a podium; a lit awning at
// street height, and signs low enough to be seen from a bike. `lights` collects what it
// throws on the road.
function building(o, r, lights) {
  const wall = shape(), sign = shape(), base = pointsOf(o.poly), c = centreOf(base), h = o.h;
  const shade = rgb(SHADES[Math.floor(r() * SHADES.length)]), hue = NEONS[Math.floor(r() * NEONS.length)], shift = Math.floor(r() * FLOORS);
  const body = (pts, y0, y1) => {
    const V = (v) => (v - h) / BAY + shift / FLOORS;
    sides(pts, (p, q, nx, nz, len) => {
      const reps = Math.max(1, Math.round(len / 3)) / BAYS;
      wall.face([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [[0, V(y0)], [reps, V(y0)], [reps, V(y1)], [0, V(y1)]], [shade]);
    });
    lid(wall, pts, y1, [0.001, 0.995], shade.map((v) => v * 0.6));
  };
  let crown = base, from = 0;
  if (h > 52 && !o.rim && r() < 0.75) {
    const step = Math.max(16, h * (0.28 + r() * 0.24));
    body(base, 0, step);
    if (r() < 0.6) band(sign, base, step - 1.4, 0.9, 0.35, rgb(hue, 1.6));
    crown = shrunk(base, 0.62 + r() * 0.2, c); from = step;
  }
  body(crown, from, h);
  if (r() < 0.45) band(sign, crown, h - 1.5, 0.9, 0.35, rgb(hue, 1.7));
  if (h > 80) {
    // A mast with a red lamp, as the towers beside the circuit have.
    const top = h + 10 + r() * 22, k = 0.5, [x, z] = centreOf(crown), red = rgb('#ff2a3a', 2.4);
    wall.face([[x - k, h, z], [x + k, h, z], [x, top, z]], null, [shade], [0, 0, 1]);
    wall.face([[x + k, h, z], [x - k, h, z], [x, top, z]], null, [shade], [0, 0, -1]);
    for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) sign.face([[x + a, top, z + b], [x + b, top, z - a], [x, top + 1.8, z]], [WHITE, WHITE, WHITE], [red]);
  }
  if (o.rim) return { wall: wall.done(), sign: sign.done() };

  // The awning: a thin line of the building's own color just over head height.
  const lit = r() < 0.72;
  if (lit) {
    band(sign, base, 4.3, 0.42, 0.3, rgb(hue, 1.35));
    lights.push({ poly: o.poly, x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1, color: hue, power: 0.5 + r() * 0.4, reach: 16 });
  }
  sides(base, (p, q, nx, nz, len) => {
    const ex = (q[0] - p[0]) / len, ez = (q[1] - p[1]) / len;
    // A screen on a long wall.
    if (len > 15 && h > 13 && r() < 0.3) {
      const i = Math.floor(r() * 3), half = Math.min(len * 0.32, 10), tall = half * 2 * 0.27, y1 = Math.min(h - 1, 7 + tall + r() * 7), at = len * (0.35 + r() * 0.3), v1 = 1 - (i * 140) / 512, v0 = v1 - 136 / 512;
      const P = (s, y) => [p[0] + ex * (at + s * half) + nx * 0.55, y, p[1] + ez * (at + s * half) + nz * 0.55];
      sign.face([P(-1, y1 - tall), P(1, y1 - tall), P(1, y1), P(-1, y1)], [[0.5, v0], [1, v0], [1, v1], [0.5, v1]], [rgb('#ffffff', 1.2)]);
      lights.push({ x: p[0] + ex * at + nx * 5, z: p[1] + ez * at + nz * 5, color: ['#c03aff', '#ffb020', '#3ad8ff'][i], power: 0.7, reach: 20 });
    }
    // A blade standing out from the wall near one end.
    if (len > 9 && h > 20 && r() < 0.22) {
      const i = Math.floor(r() * 4), tall = Math.min(h * 0.55, 11 + r() * 12), wide = tall / 4, u0 = i / 8, y1 = Math.min(h - 1, 8 + tall + r() * 8), at = r() < 0.5 ? 1.5 : len - 1.5, k = rgb('#ffffff', 1.45);
      const a = [p[0] + ex * at + nx * 0.5, p[1] + ez * at + nz * 0.5], b = [a[0] + nx * wide, a[1] + nz * wide], uvs = [[u0, 0], [u0 + 0.125, 0], [u0 + 0.125, 1], [u0, 1]];
      sign.face([[a[0], y1 - tall, a[1]], [b[0], y1 - tall, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], uvs, [k]);
      sign.face([[b[0], y1 - tall, b[1]], [a[0], y1 - tall, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]], uvs, [k]);
    }
  });
  return { wall: wall.done(), sign: sign.done() };
}

// ---------- What stands in the open places ----------
// Each adds to `lit` (one flat-colored mesh under the circuit's light) and `glow`.
const STONE = rgb('#5a5468'), DARK = rgb('#22232e'), STEEL = rgb('#70788c');
const PROPS = {
  monument(o, lit, glow, lights) {
    const { x, z, r, h } = o, gold = rgb('#ffd84a', 1.9), pink = rgb('#ff4a9a', 1.6);
    prism(lit, ringOf(x, z, r, 16), 0, 1.1, DARK, STONE);
    prism(lit, ringOf(x, z, r * 0.74, 16), 1.1, 2.3, STONE);
    prism(lit, ringOf(x, z, r * 0.42, 8, 0.39), 2.3, 9, STONE);
    prism(lit, ringOf(x, z, r * 0.24, 8, 0.39), 9, h * 0.8, rgb('#8a84a0'));
    prism(lit, ringOf(x, z, r * 0.16, 8, 0.39), h * 0.8, h * 0.94, rgb('#a49cc0'));
    band(glow, ringOf(x, z, r * 0.74, 16), 2.3, 0.3, 0.05, pink);
    band(glow, ringOf(x, z, r * 0.42, 8, 0.39), 9, 0.5, 0.1, gold);
    band(glow, ringOf(x, z, r * 0.24, 8, 0.39), h * 0.8, 0.8, 0.1, gold);
    const tip = ringOf(x, z, r * 0.16, 4, 0.78);
    tip.forEach((p, i) => { const q = tip[(i + 1) % 4]; glow.face([[q[0], h * 0.94, q[1]], [p[0], h * 0.94, p[1]], [x, h, z]], [WHITE, WHITE, WHITE], [gold]); });
    lights.push({ x, z, color: '#ffd84a', power: 1.1, reach: 54 });
  },
  fountain(o, lit, glow, lights) {
    const { x, z, r } = o, water = rgb('#2ab8d8', 1.0);
    prism(lit, ringOf(x, z, r, 20), 0, 0.9, STONE, DARK);
    lid(glow, ringOf(x, z, r - 0.6, 20), 0.93, WHITE, water);
    prism(lit, ringOf(x, z, 1.1, 8), 0.9, 2.4, STONE);
    const jet = ringOf(x, z, 0.5, 6);
    jet.forEach((p, i) => { const q = jet[(i + 1) % 6]; glow.face([[q[0], 2.4, q[1]], [p[0], 2.4, p[1]], [x, 5.4, z]], [WHITE, WHITE, WHITE], [rgb('#9af0ff', 1.8)]); });
    lights.push({ x, z, color: '#3ad8ff', power: 1.0, reach: 26 });
  },
  planter(o, lit, glow, lights) {
    const { x, z, r } = o;
    prism(lit, ringOf(x, z, r, 8, 0.39), 0, 0.8, STONE, DARK);
    band(glow, ringOf(x, z, r, 8, 0.39), 0.8, 0.12, 0.03, rgb('#3affd0', 1.5));
    prism(lit, ringOf(x, z, 0.32, 5), 0.8, 3, rgb('#4a3a36'));
    // A clipped crown: two pyramids base to base.
    const crown = ringOf(x, z, r * 0.95, 6), leaf = rgb('#1f7a52'), leaf2 = rgb('#2a9a68');
    crown.forEach((p, i) => { const q = crown[(i + 1) % 6]; lit.face([[q[0], 3.6, q[1]], [p[0], 3.6, p[1]], [x, o.h + 1.2, z]], null, [leaf2]); lit.face([[p[0], 3.6, p[1]], [q[0], 3.6, q[1]], [x, 2.4, z]], null, [leaf]); });
    lights.push({ x, z, color: '#3affd0', power: 0.5, reach: 9 });
  },
  mast(o, lit, glow, lights) {
    const { x, z, h } = o, lamp = rgb('#fff2cc', 2.2);
    prism(lit, ringOf(x, z, o.r, 6), 0, 0.7, rgb('#c8a020'), DARK);
    prism(lit, ringOf(x, z, 0.2, 5), 0.7, h, STEEL);
    // Two heads, seen from below.
    for (const s of [-1, 1]) {
      const q = [[x + s * 0.4, h - 0.2, z - 0.5], [x + s * 2.8, h - 0.2, z - 0.5], [x + s * 2.8, h - 0.2, z + 0.5], [x + s * 0.4, h - 0.2, z + 0.5]];
      glow.face(s > 0 ? q : q.reverse(), W4, [lamp], [0, -1, 0]);
    }
    prism(lit, [[x - 2.9, z - 0.6], [x + 2.9, z - 0.6], [x + 2.9, z + 0.6], [x - 2.9, z + 0.6]], h - 0.18, h + 0.1, STEEL);
    lights.push({ x, z, color: '#fff2cc', power: 0.9, reach: 30 });
  },
  car(o, lit, glow, lights) {
    const pts = pointsOf(o.poly), paint = rgb(CARS[o.hue % CARS.length]), long = o.x1 - o.x0 > o.z1 - o.z0;
    prism(lit, shrunk(pts, 0.96), 0.32, 0.95, paint);
    const cab = long ? [[o.x0 + 1.1, o.z0 + 0.18], [o.x1 - 0.9, o.z0 + 0.18], [o.x1 - 0.9, o.z1 - 0.18], [o.x0 + 1.1, o.z1 - 0.18]] : [[o.x0 + 0.18, o.z0 + 1.1], [o.x1 - 0.18, o.z0 + 1.1], [o.x1 - 0.18, o.z1 - 0.9], [o.x0 + 0.18, o.z1 - 0.9]];
    prism(lit, cab, 0.95, 1.5, rgb('#10131c'), paint.map((v) => v * 0.8));
    // Tail lamps at one end, head lamps at the other.
    const ends = long ? [[o.x0, 'x', -1], [o.x1, 'x', 1]] : [[o.z0, 'z', -1], [o.z1, 'z', 1]];
    ends.forEach(([at, axis, s], k) => {
      const col = rgb(k ? '#fff0d0' : '#ff2030', k ? 1.6 : 1.8), e = at + s * 0.03, a0 = (long ? o.z0 : o.x0) + 0.25, a1 = (long ? o.z1 : o.x1) - 0.25;
      const P = (a, y) => (axis === 'x' ? [e, y, a] : [a, y, e]);
      const quad = [P(a0, 0.62), P(a1, 0.62), P(a1, 0.8), P(a0, 0.8)];
      glow.face((axis === 'x') === (s > 0) ? quad.reverse() : quad, W4, [col]);
    });
  },
};

// ---------- The ground's light ----------
// How much colored light falls on each corner of the ground: every lit awning, screen,
// lamp and fountain adds its color, fading with distance.
function groundLight(city, lights) {
  const g = city.grid, w = Math.ceil((g.w * g.cell) / LIGHT) + 1, h = Math.ceil((g.h * g.cell) / LIGHT) + 1, data = new Float32Array(w * h * 3), c = new THREE.Color();
  for (const l of lights) {
    const reach = l.reach, x0 = l.poly ? l.x0 : l.x, x1 = l.poly ? l.x1 : l.x, z0 = l.poly ? l.z0 : l.z, z1 = l.poly ? l.z1 : l.z;
    c.set(l.color);
    for (let iz = Math.max(0, Math.floor((z0 - reach - g.z) / LIGHT)); iz <= Math.min(h - 1, Math.ceil((z1 + reach - g.z) / LIGHT)); iz++) for (let ix = Math.max(0, Math.floor((x0 - reach - g.x) / LIGHT)); ix <= Math.min(w - 1, Math.ceil((x1 + reach - g.x) / LIGHT)); ix++) {
      const x = g.x + ix * LIGHT, z = g.z + iz * LIGHT;
      let d;
      if (l.poly) { const n = nearestOn(l.poly, x, z); if (n.inside) continue; d = n.d; } else d = Math.hypot(x - l.x, z - l.z);
      if (d >= reach) continue;
      const k = (1 - d / reach) ** 2 * l.power * GLOW, o = (ix + iz * w) * 3;
      data[o] += c.r * k; data[o + 1] += c.g * k; data[o + 2] += c.b * k;
    }
  }
  // The light at any spot, between the corners.
  const at = (x, z, out) => {
    const fx = Math.max(0, Math.min(w - 1.001, (x - g.x) / LIGHT)), fz = Math.max(0, Math.min(h - 1.001, (z - g.z) / LIGHT)), ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
    for (let k = 0; k < 3; k++) {
      const a = data[(ix + iz * w) * 3 + k], b = data[(ix + 1 + iz * w) * 3 + k], cc = data[(ix + (iz + 1) * w) * 3 + k], d = data[(ix + 1 + (iz + 1) * w) * 3 + k];
      out[k] = a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
    }
    return out;
  };
  return { w, h, data, at };
}

// ---------- Paint and inlaid light ----------
// Thin strips lying on the road. Collected by region, so the ones out of view are skipped.
function painter(city, size = 320) {
  const g = city.grid, cols = Math.ceil((g.w * g.cell) / size), rows = Math.ceil((g.h * g.cell) / size), cells = new Map();
  const cell = (x, z) => { const k = Math.floor((x - g.x) / size) + Math.floor((z - g.z) / size) * cols; let c = cells.get(k); if (!c) cells.set(k, (c = { pos: [], col: [], idx: [] })); return c; };
  // A strip from (x0, z0) to (x1, z1), `wide` across.
  const line = (x0, z0, x1, z1, wide, col, y = 0.035) => {
    const len = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / len * wide / 2, nz = (x1 - x0) / len * wide / 2, c = cell((x0 + x1) / 2, (z0 + z1) / 2), n = c.pos.length / 3;
    c.pos.push(x0 + nx, y, z0 + nz, x0 - nx, y, z0 - nz, x1 - nx, y, z1 - nz, x1 + nx, y, z1 + nz);
    for (let k = 0; k < 4; k++) c.col.push(col[0], col[1], col[2]);
    c.idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
  };
  const dashes = (x0, z0, x1, z1, wide, col, on = 4, off = 10) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    for (let d = off / 2; d + on <= len; d += on + off) line(x0 + ux * d, z0 + uz * d, x0 + ux * (d + on), z0 + uz * (d + on), wide, col);
  };
  const ring = (x, z, r, wide, col, n = 64) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832; line(x + Math.cos(a) * r, z + Math.sin(a) * r, x + Math.cos(b) * r, z + Math.sin(b) * r, wide, col); } };
  const meshes = (material) => [...cells.values()].map((c) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c.col, 3));
    geo.setIndex(c.idx);
    const m = new THREE.Mesh(geo, material);
    m.renderOrder = 1;
    return m;
  });
  return { line, dashes, ring, meshes };
}

export class Cityscape {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
  }

  build(city, theme) {
    this.dispose();
    const group = (this.group = new THREE.Group()), g = city.grid, far = theme.fog[2];
    const walls = [], signs = [], lights = [], blocks = [];
    const lit = shape(), glow = shape();

    // Buildings, each with a random stream of its own so one more or less changes no other.
    city.solids.forEach((o, k) => {
      if (o.kind === 'building') {
        const { wall, sign } = building(o, rng(city.seed * 7919 + k * 31 + 5), lights);
        const x = (o.x0 + o.x1) / 2, z = (o.z0 + o.z1) / 2, at = { x, y: o.h / 2, z, r: Math.hypot(o.x1 - o.x0, o.z1 - o.z0, o.h) / 2 + 14 };
        walls.push({ geos: [wall], ...at });
        if (sign.index.count) signs.push({ geos: [sign], ...at }); else sign.dispose();
      } else if (PROPS[o.kind]) PROPS[o.kind](o, lit, glow, lights);
      else if (o.kind === 'barrier' || o.kind === 'roadblock') {
        const alongX = o.across === 'z', w = alongX ? o.z1 - o.z0 : o.x1 - o.x0, len = alongX ? o.x1 - o.x0 : o.z1 - o.z0;
        const geo = roadblock(theme.block.style, w, o.h, Math.max(len, 1.8), rng(k + 17));
        if (alongX) geo.rotateY(Math.PI / 2);
        geo.translate((o.x0 + o.x1) / 2, 0, (o.z0 + o.z1) / 2);
        blocks.push({ geos: [geo], x: (o.x0 + o.x1) / 2, y: o.h / 2, z: (o.z0 + o.z1) / 2, r: Math.hypot(o.x1 - o.x0, o.z1 - o.z0, o.h) / 2 });
        lights.push({ x: (o.x0 + o.x1) / 2, z: (o.z0 + o.z1) / 2, color: o.wreck ? theme.block.lamp : '#ff3355', power: 0.8, reach: 12 + w / 2 });
      }
    });

    // Lamps over the thoroughfares, and strings of light over the alleys.
    const P = painter(city), white = rgb('#aeb4c8', 0.42), yellow = rgb('#d8a818', 0.5), kerb = rgb(theme.build.lamp, 0.5), lampCol = rgb(LAMP, 2.1);
    const street = shape();
    for (const s of city.segs) {
      if (s.state === 'built') continue;
      const h = s.dir === 'h', a0 = h ? s.x0 : s.z0, a1 = h ? s.x1 : s.z1, c = h ? (s.z0 + s.z1) / 2 : (s.x0 + s.x1) / 2, half = s.wide / 2;
      const at = (along, across) => (h ? [along, c + across] : [c + across, along]);
      const run = (across, wide, col, dash) => { const [x0, z0] = at(a0, across), [x1, z1] = at(a1, across); if (dash) P.dashes(x0, z0, x1, z1, wide, col); else P.line(x0, z0, x1, z1, wide, col); };
      if (s.state === 'closed') { run(0, 0.5, rgb('#ff3355', 0.9), true); continue; }
      if (s.kind === 'avenue') {
        run(-0.35, 0.22, yellow); run(0.35, 0.22, yellow);
        run(-half / 2, 0.2, white, true); run(half / 2, 0.2, white, true);
        run(-half + 3.4, 0.28, kerb); run(half - 3.4, 0.28, kerb);
        for (let d = a0 + 14; d < a1 - 6; d += 30) for (const side of [-1, 1]) {
          const [x, z] = at(d, side * (half - 2.6)), [ax, az] = at(d, side * half), y = 9.5, e = 0.45;
          const quad = h ? [[x - 1.3, y, z - e], [x + 1.3, y, z - e], [x + 1.3, y, z + e], [x - 1.3, y, z + e]] : [[x - e, y, z - 1.3], [x - e, y, z + 1.3], [x + e, y, z + 1.3], [x + e, y, z - 1.3]];
          street.face(h ? quad : quad.reverse(), W4, [lampCol], [0, -1, 0]);
          // The arm it hangs from.
          street.face([[ax, y + 0.1, az], [x, y + 0.1, z], [x, y + 0.3, z], [ax, y + 0.3, az]], W4, [rgb('#3a3e50')]);
          street.face([[x, y + 0.1, z], [ax, y + 0.1, az], [ax, y + 0.3, az], [x, y + 0.3, z]], W4, [rgb('#3a3e50')]);
          lights.push({ x, z, color: LAMP, power: 0.55, reach: 17 });
        }
      } else if (s.kind === 'street') {
        run(0, 0.2, white, true);
        run(-half + 2.2, 0.22, kerb); run(half - 2.2, 0.22, kerb);
      } else {
        // An alley: strings of colored light from wall to wall.
        const r = rng(s.i * 131 + s.j * 17 + (h ? 3 : 9));
        for (let d = a0 + 8 + r() * 8; d < a1 - 6; d += 13 + r() * 10) {
          const col = NEONS[Math.floor(r() * NEONS.length)], y = 6.5 + r() * 3.5, [x0, z0] = at(d, -half), [x1, z1] = at(d, half), k = rgb(col, 1.5);
          street.face([[x0, y, z0], [x1, y, z1], [x1, y + 0.16, z1], [x0, y + 0.16, z0]], W4, [k]);
          street.face([[x1, y, z1], [x0, y, z0], [x0, y + 0.16, z0], [x1, y + 0.16, z1]], W4, [k]);
          lights.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, color: col, power: 0.45, reach: 11 });
        }
      }
      // A crossing at each end of anything wider than an alley.
      if (s.kind !== 'alley') for (const end of [a0 + 2.6, a1 - 2.6]) for (let u = -half + 3.2; u < half - 3.6; u += 2.1) { const [x0, z0] = at(end - 1.6, u + 0.5), [x1, z1] = at(end + 1.6, u + 0.5); P.line(x0, z0, x1, z1, 1, white); }
    }
    signs.push({ geos: [street.done()], x: 0, y: 0, z: 0, r: 1e5 });
    // The diagonals: a broken line down the middle.
    for (const a of city.diagonals) P.dashes(city.centre.x + Math.cos(a) * (city.centre.r + 4), city.centre.z + Math.sin(a) * (city.centre.r + 4), city.centre.x + Math.cos(a) * 2000, city.centre.z + Math.sin(a) * 2000, 0.26, yellow, 4, 7);

    // Open places: inlaid lines of light in the plazas and the round centre, bays in the lots.
    const inlay = rgb('#ff4a9a', 1.15), inlay2 = rgb('#3ad8ff', 1.1), bay = rgb('#aeb4c8', 0.5);
    const places = shape();
    const slab = (x0, z0, x1, z1) => {
      const nx = Math.max(1, Math.round((x1 - x0) / LIGHT)), nz = Math.max(1, Math.round((z1 - z0) / LIGHT));
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const xa = x0 + (x1 - x0) * i / nx, xb = x0 + (x1 - x0) * (i + 1) / nx, za = z0 + (z1 - z0) * j / nz, zb = z0 + (z1 - z0) * (j + 1) / nz;
        places.face([[xa, 0.02, zb], [xb, 0.02, zb], [xb, 0.02, za], [xa, 0.02, za]], [[xa / PAVE, zb / PAVE], [xb / PAVE, zb / PAVE], [xb / PAVE, za / PAVE], [xa / PAVE, za / PAVE]], null, [0, 1, 0]);
      }
    };
    for (const p of city.places) {
      if (p.kind === 'plaza') {
        slab(p.x0, p.z0, p.x1, p.z1);
        const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2, m = 5;
        for (const [x0, z0, x1, z1] of [[p.x0 + m, p.z0 + m, p.x1 - m, p.z0 + m], [p.x1 - m, p.z0 + m, p.x1 - m, p.z1 - m], [p.x1 - m, p.z1 - m, p.x0 + m, p.z1 - m], [p.x0 + m, p.z1 - m, p.x0 + m, p.z0 + m]]) P.line(x0, z0, x1, z1, 0.3, inlay, 0.05);
        P.ring(cx, cz, 12, 0.3, inlay2, 32); P.ring(cx, cz, 20, 0.22, inlay, 40);
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) P.line(cx + sx * 15, cz + sz * 15, sx > 0 ? p.x1 - 14 : p.x0 + 14, sz > 0 ? p.z1 - 14 : p.z0 + 14, 0.22, inlay2, 0.05);
      } else if (p.kind === 'parking') {
        const b = city.blocks.find((q) => q.kind === 'parking' && q.x0 === p.x0 && q.z0 === p.z0);
        const len = b.along ? p.x1 - p.x0 : p.z1 - p.z0;
        for (const row of b.rows) {
          const L = (u0, v0, u1, v1, w) => (b.along ? P.line(p.x0 + u0, p.z0 + v0, p.x0 + u1, p.z0 + v1, w, bay) : P.line(p.x0 + v0, p.z0 + u0, p.x0 + v1, p.z0 + u1, w, bay));
          L(8, row, len - 8, row, 0.16);
          for (let u = 8; u <= len - 8; u += 3) L(u, row - 5, u, row + 5, 0.14);
        }
      } else if (p.kind === 'circle') {
        const n = 56, rings = Math.ceil(p.r / LIGHT);
        for (let k = 0; k < rings; k++) for (let i = 0; i < n; i++) {
          const r0 = p.r * k / rings, r1 = p.r * (k + 1) / rings, a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832;
          const q = [[p.x + Math.cos(a) * r0, p.z + Math.sin(a) * r0], [p.x + Math.cos(a) * r1, p.z + Math.sin(a) * r1], [p.x + Math.cos(b) * r1, p.z + Math.sin(b) * r1], [p.x + Math.cos(b) * r0, p.z + Math.sin(b) * r0]];
          q.reverse(); // so that it faces up
          places.face(q.map(([x, z]) => [x, 0.02, z]), q.map(([x, z]) => [x / PAVE, z / PAVE]), null, [0, 1, 0]);
        }
        P.ring(p.x, p.z, p.r - 3, 0.4, inlay, 96); P.ring(p.x, p.z, city.centre.monument + 7, 0.35, rgb('#ffd84a', 1.2), 64);
        P.ring(p.x, p.z, (p.r + city.centre.monument) / 2 + 4, 0.22, inlay2, 80);
      }
    }

    // The ground's light, now that everything that throws any is known.
    const light = groundLight(city, lights), L = [0, 0, 0];
    const paint = (geo, base) => {
      const pos = geo.attributes.position, col = geo.attributes.color;
      for (let i = 0; i < pos.count; i++) { light.at(pos.getX(i), pos.getZ(i), L); col.setXYZ(i, base + L[0], base + L[1], base + L[2]); }
    };
    const ground = wetMaterial(asphalt(), 0.9, ...STREET.WET.ROAD);
    const per = SQUARE / LIGHT, wide = g.w * g.cell, deep = g.h * g.cell;
    for (let z0 = 0; z0 < deep; z0 += SQUARE) for (let x0 = 0; x0 < wide; x0 += SQUARE) {
      const geo = new THREE.PlaneGeometry(SQUARE, SQUARE, per, per).rotateX(-Math.PI / 2).translate(g.x + x0 + SQUARE / 2, 0, g.z + z0 + SQUARE / 2), pos = geo.attributes.position, uv = geo.attributes.uv;
      geo.setAttribute('color', new THREE.Float32BufferAttribute(pos.count * 3, 3));
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / TILE, pos.getZ(i) / TILE);
      paint(geo, 0.62);
      // No ground is laid under a building: nobody will ever see it.
      const all = geo.index.array, kept = [];
      for (let k = 0; k < all.length; k += 6) {
        const cx = (pos.getX(all[k]) + pos.getX(all[k + 1]) + pos.getX(all[k + 2]) + pos.getX(all[k + 4])) / 4, cz = (pos.getZ(all[k]) + pos.getZ(all[k + 1]) + pos.getZ(all[k + 2]) + pos.getZ(all[k + 4])) / 4;
        let hidden = true;
        for (let dz = -LIGHT / 2 + g.cell / 2; hidden && dz < LIGHT / 2; dz += g.cell) for (let dx = -LIGHT / 2 + g.cell / 2; dx < LIGHT / 2; dx += g.cell) if (mapAt(city, cx + dx, cz + dz) !== 1) { hidden = false; break; }
        if (!hidden) for (let j = 0; j < 6; j++) kept.push(all[k + j]);
      }
      if (!kept.length) { geo.dispose(); continue; }
      geo.setIndex(kept);
      const mesh = new THREE.Mesh(geo, ground);
      mesh.renderOrder = -3; // the first of everything see-through
      group.add(mesh);
    }
    const placeGeo = places.done();
    if (placeGeo.index.count) {
      paint(placeGeo, 0.9);
      const mesh = new THREE.Mesh(placeGeo, wetMaterial(paving(), 0.85, ...STREET.WET.PAVING));
      mesh.renderOrder = -2.9;
      group.add(mesh);
    }
    for (const m of P.meshes(new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -16 }))) group.add(m);

    const mats = cityMaterials();
    // Each welded mesh is drawn twice: as it stands, and upside down under the road, which
    // is what the wet road mirrors. The second draw uses the first one's list of what is in view.
    const add = (items, material) => {
      const m = weld(items, material, far);
      if (!m) return;
      const under = new THREE.Mesh(m.geometry, material);
      under.scale.y = -1;
      under.frustumCulled = false;
      under.renderOrder = 0.5;
      group.add(m, under);
      this.mirrors.push(under);
    };
    this.mirrors = [];
    add(walls, mats.wall);
    const glowGeo = glow.done();
    if (glowGeo.index.count) signs.push({ geos: [glowGeo], x: 0, y: 0, z: 0, r: 1e5 });
    add(signs, mats.sign);
    const litGeo = lit.done();
    if (litGeo.index.count) group.add(new THREE.Mesh(litGeo, litMaterial({ vertexColors: true, gloss: 0.45 })));
    // Barriers and roadblocks: one draw, of only the ones in view.
    const blockMesh = weld(blocks, blockMaterial(theme), far);
    if (blockMesh) group.add(blockMesh);

    // Under the mirrored city lies the mirrored sky: without it the lights the circuit's sky
    // shows far below a track would be seen through the road.
    const under = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: theme.sky.haze.up, fog: false }));
    under.position.set(city.centre.x, -(STREET.CITY.TALL[1] + 40), city.centre.z);
    group.add(under);

    this.light = light;
    this.scene.add(group);
  }

  // The buildings mirrored in the wet road: the first thing a slow device gives up here.
  mirror(on) { for (const m of this.mirrors || []) m.visible = on; }

  dispose() {
    if (!this.group) return;
    for (const m of this.mirrors || []) m.geometry = null; // shared with the mesh it mirrors
    this.group.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) disposeMaterial(m); });
    this.scene.remove(this.group);
    this.group = null;
  }
}
