// Far landmarks that are real shapes rather than paintings: the habitat wheel over
// Nova-9 and the skyline round Neon District. Also the station plating both the wheel and
// the satellites beside the track are made of.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../sim/rng.js';
import { once, rng, canvasTex } from './textures.js';
import { glossyTexture } from './materials.js';

// ---------- Station plating ----------
// One sheet, repeating sideways only. From the top: three strips that are nothing but light
// (so that lamps can be part of the same draw), solar cells, bare white panel, and hull.
export const PLATE = { white: [0.945, 0.985], cyan: [0.885, 0.925], amber: [0.825, 0.865], solar: [0.62, 0.79], plain: [0.52, 0.59], hull: [0.01, 0.49] };
const STRIP = { white: '#ffffff', cyan: '#35dfff', amber: '#ffb050' };

export const stationTextures = () => {
  const map = glossyTexture('station', 512, 512, (g, w, h) => {
    const rand = rng(23), Y = (v) => (1 - v) * h;
    g.fillStyle = '#c4c6d4'; g.fillRect(0, 0, w, h);
    for (const k in STRIP) { const [a, b] = PLATE[k]; g.fillStyle = '#20222c'; g.fillRect(0, Y(b) - 6, w, (b - a) * h + 12); }
    // Solar cells.
    g.fillStyle = '#10163a'; g.fillRect(0, Y(0.80), w, 0.19 * h);
    for (let x = 0; x < w; x += 32) for (let y = 0; y < 3; y++) { g.fillStyle = ['#1c2a72', '#22348a', '#1a2466'][Math.floor(rand() * 3)]; g.fillRect(x + 2, Y(0.79) + y * 30 + 2, 28, 26); }
    // Hull: big soft-edged panels in three pale greys with darker trenches between.
    g.fillStyle = '#6a6d80'; g.fillRect(0, Y(0.50), w, 0.5 * h);
    for (let row = 0; row < 4; row++) {
      let x = 0;
      while (x < w) {
        const pw = Math.min(w - x, 40 + Math.floor(rand() * 5) * 16), v = 176 + Math.floor(rand() * 50);
        g.fillStyle = `rgb(${v},${v},${v + 8})`;
        g.beginPath(); g.roundRect(x + 2, Y(0.50) + row * 64 + 3, pw - 4, 58, 5); g.fill();
        if (rand() < 0.35) { g.fillStyle = '#7f8296'; g.fillRect(x + 10, Y(0.50) + row * 64 + 14, pw * 0.4, 10); }
        x += pw;
      }
    }
    // Dark glass behind the windows (lit ones are on the glow sheet).
    g.fillStyle = '#1a1c2a';
    for (const [row, y] of [[1, 22], [2, 22]]) for (let x = 0; x < w; x += 16) g.fillRect(x + 3, Y(0.50) + row * 64 + y, 10, 20);
  }, (g, w, h) => {
    g.fillStyle = '#707070'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0.20 * h, w, 0.19 * h);
  });
  const glowMap = once('station-glow', () => canvasTex(512, 512, (g, w, h) => {
    const rand = rng(24), Y = (v) => (1 - v) * h;
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (const k in STRIP) { const [a, b] = PLATE[k]; g.fillStyle = STRIP[k]; g.fillRect(0, Y(b) - 5, w, (b - a) * h + 10); }
    for (const [row, y] of [[1, 22], [2, 22]]) for (let x = 0; x < w; x += 16) {
      const r = rand();
      if (r < 0.72) { g.fillStyle = r < 0.5 ? '#ffd9a0' : r < 0.62 ? '#a8e8ff' : '#7a5a38'; g.fillRect(x + 3, Y(0.50) + row * 64 + y, 10, 20); }
    }
  }, { scale: 1 }));
  return { map, glowMap };
};

// Lays a shape's own 0 to 1 texture coordinates onto a strip of the plating. `across` is
// how many times it repeats; `swap` turns it a quarter.
export function plated(geo, strip, across = 1, { swap = false, color = '#ffffff', gain = 1 } = {}) {
  const uv = geo.attributes.uv, [a, b] = PLATE[strip], c = new THREE.Color(color).multiplyScalar(gain), n = uv.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = swap ? uv.getY(i) : uv.getX(i), v = swap ? uv.getX(i) : uv.getY(i);
    uv.setXY(i, u * across, a + (b - a) * v);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function wheelGeometry() {
  const parts = [], out = (geo, ...how) => parts.push(plated(geo, ...how));
  const rim = new THREE.TorusGeometry(90, 9, 14, 96);
  out(rim, 'hull', 14, { swap: false });
  // A torus's u runs round the wheel and v round the tube, which is just how the hull tiles.
  out(new THREE.TorusGeometry(99.6, 0.9, 5, 96), 'cyan', 1);
  for (const z of [-7.6, 7.6]) out(new THREE.TorusGeometry(84.6, 0.55, 4, 96).translate(0, 0, z), 'amber', 1);
  out(new THREE.TorusGeometry(47, 2.4, 8, 64), 'hull', 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, spoke = (r0, r1, fat, thin) => new THREE.CylinderGeometry(thin, fat, r1 - r0, 10, 1, true).translate(0, (r0 + r1) / 2, 0).rotateZ(a);
    out(spoke(12, 48, 4.4, 3), 'hull', 1); out(spoke(48, 84, 3, 4), 'hull', 1);
    out(new THREE.BoxGeometry(0.7, 66, 0.7).translate(3.6, 49, 0).rotateZ(a), 'white', 1);
  }
  // The hub is a long spindle with a dock at each end and wings of solar cells.
  out(new THREE.LatheGeometry([[0, -46], [5, -45], [7, -40], [7, -30], [13, -24], [17, -12], [17, 12], [13, 24], [7, 30], [7, 40], [5, 45], [0, 46]].map(([x, y]) => new THREE.Vector2(x, y)), 20).rotateX(Math.PI / 2), 'hull', 5);
  for (const z of [-20, 20]) out(new THREE.TorusGeometry(15.4, 0.7, 5, 32).translate(0, 0, z), 'cyan', 1);
  for (const side of [-1, 1]) for (const z of [-37, 37]) out(new THREE.BoxGeometry(44, 13, 0.6).translate(side * 30, 0, z), 'solar', 3);
  const geo = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  for (const p of parts) p.dispose();
  return geo;
}

// ---------- The skyline ----------
export const skylineTexture = () => once('skyline', () => canvasTex(256, 256, (g, w, h) => {
  const rand = rng(202), lit = ['#ffcf8a', '#ffb45e', '#ffe6c0', '#8fd4ff', '#ffc070'];
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 8) {
    const busy = rand() < 0.12 ? 0.9 : 0.16 + rand() * 0.3, tone = lit[Math.floor(rand() * lit.length)];
    for (let x = 0; x < w; x += 8) if (rand() < busy) { g.globalAlpha = 0.25 + rand() * 0.75; g.fillStyle = busy > 0.8 ? tone : lit[Math.floor(rand() * lit.length)]; g.fillRect(x + 1.5, y + 2, 5, 4); }
  }
}, { scale: 1 }));

// `rows` from far to near: how far, how many, how tall, how clear of the haze.
export function skylineGeometry({ rows, signs }) {
  const rand = mulberry32(505), pos = [], uv = [], tone = [], how = [], idx = [];
  const glow = signs.map((c) => new THREE.Color(c));
  // An upright panel from (x0, z0) to (x1, z1), as seen from the middle.
  const panel = (p0, p1, y0, y1, c, clear, sign) => {
    const n = pos.length / 3, wide = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    for (const [p, y, u] of [[p0, y0, 0], [p1, y0, wide], [p1, y1, wide], [p0, y1, 0]]) { pos.push(p[0], y, p[1]); uv.push(u / 110, y / 110); tone.push(...c); how.push(clear, sign); }
    idx.push(n, n + 2, n + 1, n, n + 3, n + 2, n, n + 1, n + 2, n, n + 2, n + 3); // both ways round
  };
  for (const { away, count, tall: [lo, hi], wide: [thin, fat], clear } of rows) for (let i = 0; i < count; i++) {
    const a = ((i + rand() * 0.8) / count) * Math.PI * 2, turn = a + (rand() - 0.5) * 1.1;
    // Downtowns: some quarters stand much taller than others.
    const town = 0.35 + 0.65 * Math.max(0, Math.sin(a * 2 + 0.6) * 0.6 + Math.sin(a * 3 - 1.1) * 0.5 + 0.15);
    let w = thin + rand() * (fat - thin), y = -140;
    const top = lo + (hi - lo) * Math.pow(rand(), 1.8) * town, cx = Math.cos(a) * away, cz = Math.sin(a) * away, shade = 0.75 + rand() * 0.5;
    const tiers = top > lo + 25 && rand() < 0.7 ? 2 + Math.floor(rand() * 2) : 1;
    for (let k = 0; k < tiers; k++) {
      const y1 = k === tiers - 1 ? top : top * (0.62 + 0.16 * k), ax = -Math.sin(turn) * w / 2, az = Math.cos(turn) * w / 2, bx = Math.cos(turn) * w / 2, bz = Math.sin(turn) * w / 2;
      // Only the front and the two sides that could show: we are always inside the ring.
      const front = [[cx - bx - ax, cz - bz - az], [cx - bx + ax, cz - bz + az]], back = [[cx + bx - ax, cz + bz - az], [cx + bx + ax, cz + bz + az]];
      const c = (f) => [shade * f, shade * f, shade * f];
      panel(front[0], front[1], y, y1, c(1), clear, 0);
      panel(back[0], front[0], y, y1, c(0.6), clear, 0);
      panel(front[1], back[1], y, y1, c(1.35), clear, 0);
      if (rand() < (k ? 0.35 : 0.12)) { // a lit edge along the top, or a sign down the front
        const g = glow[Math.floor(rand() * glow.length)], e = 0.985, col = [g.r * 1.5, g.g * 1.5, g.b * 1.5];
        const near = ([x, z]) => [x * e, z * e];
        if (rand() < 0.5) panel(near(front[0]), near(front[1]), y1 - 2.2, y1, col, Math.min(1, clear * 1.5), 1);
        else { const f0 = near(front[0]), f1 = near(front[1]), at = 0.15 + rand() * 0.6, mid = (t) => [f0[0] + (f1[0] - f0[0]) * t, f0[1] + (f1[1] - f0[1]) * t]; panel(mid(at), mid(at + 0.16), y1 * 0.45, y1 * 0.92, col, Math.min(1, clear * 1.4), 1); }
      }
      y = y1; w *= 0.62 + rand() * 0.2;
    }
    if (top > lo + 30 && rand() < 0.55) { const m = 0.8; panel([cx - Math.sin(a) * -m, cz + Math.cos(a) * -m], [cx - Math.sin(a) * m, cz + Math.cos(a) * m], top, top + 10 + rand() * 24, [0.8, 0.8, 0.8], clear, 0); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 3));
  geo.setAttribute('how', new THREE.Float32BufferAttribute(how, 2));
  geo.setIndex(idx);
  return geo;
}
