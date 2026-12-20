// Canvas-drawn textures. Each one is laid out on a small grid of units (w × h) but
// drawn `scale` times larger and sampled smoothly, so edges stay sharp up close.
// Everything is drawn from a fixed seed so the art is the same on every load.
import * as THREE from 'three';

const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export function canvasTex(w, h, draw, { repeat = true, scale = 8 } = {}) {
  const c = document.createElement('canvas');
  c.width = w * scale; c.height = h * scale;
  const g = c.getContext('2d');
  g.scale(scale, scale);
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = PHONE ? 4 : 8; // keeps the deck sharp where it stretches away from the camera
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Brushed metal: fine light and dark streaks running across a rectangle.
export function grain(g, rand, x, y, w, h, amount = 0.08) {
  const row = 0.25;
  for (let py = y; py < y + h; py += row) {
    let px = x;
    while (px < x + w) {
      const len = Math.min(x + w - px, 0.5 + rand() * 5);
      const r = rand();
      if (r < 0.3) { g.fillStyle = `rgba(255,255,255,${amount * 0.7 * rand()})`; g.fillRect(px, py, len, row); }
      else if (r > 0.7) { g.fillStyle = `rgba(0,0,0,${amount * 1.4 * rand()})`; g.fillRect(px, py, len, row); }
      px += len;
    }
  }
}

const cache = {};
export const once = (key, make) => (cache[key] ??= make());

// Riding surface: station deck plating with glowing seams. One tile is about
// 4 m across and 7 m along the track; "up" on the canvas is the way you ride.
export const deckTexture = () => once('deck', () => canvasTex(64, 64, (g, w, h) => {
  const rand = rng(11);
  g.fillStyle = '#0b0722';
  g.fillRect(0, 0, w, h);
  // Four plates per tile, each a slightly different shade.
  const shades = ['#1c1250', '#150d3e', '#22165c', '#181046'];
  let k = 0;
  for (const [x, y] of [[0, 0], [32, 0], [0, 32], [32, 32]]) {
    g.fillStyle = shades[k++];
    g.fillRect(x + 1, y + 1, 30, 30);
    grain(g, rand, x + 1, y + 1, 30, 30, 0.07);
    // Bevel: light top-left edge, dark bottom-right edge.
    g.fillStyle = 'rgba(170,150,255,0.3)';
    g.fillRect(x + 1, y + 1, 30, 1); g.fillRect(x + 1, y + 1, 1, 30);
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(x + 1, y + 30, 30, 1); g.fillRect(x + 30, y + 1, 1, 30);
    // Rivets in the corners.
    g.fillStyle = '#6e60c0';
    for (const [rx, ry] of [[4, 4], [27, 4], [4, 27], [27, 27]]) g.fillRect(x + rx, y + ry, 1, 1);
  }
  // Dim chevrons pointing down-track on two plates.
  g.strokeStyle = '#8a3ac8'; g.lineWidth = 2; g.lineCap = 'butt'; g.lineJoin = 'miter';
  for (const [cx, cy] of [[16, 14], [48, 46]]) {
    g.beginPath(); g.moveTo(cx - 5, cy + 5.5); g.lineTo(cx, cy + 0.5); g.lineTo(cx + 5, cy + 5.5); g.stroke();
  }
  // Vent slats on the other two.
  g.fillStyle = '#05030f';
  for (const [vx, vy] of [[41, 10], [9, 42]]) for (let i = 0; i < 4; i++) g.fillRect(vx, vy + i * 3, 14, 1);
  // Glowing seams along the tile's edges: bright core, soft halo.
  g.fillStyle = '#1b6f8f';
  g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
  g.fillRect(0, h - 1, w, 1); g.fillRect(w - 1, 0, 1, h);
  g.fillStyle = '#7ff4ff';
  g.fillRect(0, 1, w, 1); g.fillRect(1, 0, 1, h);
  // Short dashes of light on the inner seams.
  g.fillStyle = '#c23ad6';
  for (let i = 4; i < w; i += 16) { g.fillRect(i, 32, 6, 1); g.fillRect(32, i, 1, 6); }
}));

// Outside of the pipe: dark hull plates with scattered lit windows.
export const hullTexture = () => once('hull', () => canvasTex(64, 64, (g, w, h) => {
  const rand = rng(23);
  g.fillStyle = '#07050f';
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) {
    const off = (y / 16) % 2 ? 12 : 0;
    for (let x = -off; x < w; x += 24) {
      const v = 16 + Math.floor(rand() * 14);
      g.fillStyle = `rgb(${v},${v - 4},${v + 20})`;
      g.fillRect(x + 1, y + 1, 22, 14);
      grain(g, rand, Math.max(0, x + 1), y + 1, 22, 14, 0.1);
      g.fillStyle = 'rgba(150,140,220,0.18)';
      g.fillRect(x + 1, y + 1, 22, 1);
    }
  }
  const lights = ['#ffd27a', '#7ff4ff', '#ff5ad1', '#ffd27a'];
  for (let i = 0; i < 26; i++) {
    g.fillStyle = lights[Math.floor(rand() * lights.length)];
    const x = Math.floor(rand() * 30) * 2 + 2, y = Math.floor(rand() * 4) * 16 + 5 + Math.floor(rand() * 2) * 5;
    g.fillRect(x, y, rand() < 0.3 ? 3 : 1, 1);
  }
  g.fillStyle = '#2a1f55';
  g.fillRect(0, 31, w, 2);
}));

// Roadblocks: armored barrier with warning chevrons and a hot core strip.
export const hazardTexture = () => once('hazard', () => canvasTex(32, 32, (g, w, h) => {
  const rand = rng(5);
  g.fillStyle = '#16040a';
  g.fillRect(0, 0, w, h);
  grain(g, rand, 0, 0, w, h, 0.1);
  g.fillStyle = '#ff3355';
  for (let i = -h; i < w + h; i += 12) {
    g.beginPath(); g.moveTo(i, 10); g.lineTo(i + 5, 10); g.lineTo(i + 17, 22); g.lineTo(i + 12, 22); g.fill();
  }
  g.fillStyle = '#16040a';
  g.fillRect(0, 22, w, 10);
  g.fillStyle = '#3a0a14';
  g.fillRect(0, 0, w, 9); g.fillRect(0, 23, w, 9);
  g.fillStyle = '#ffb37a';
  g.fillRect(0, 4, w, 1);
  g.fillStyle = '#ff5a3c';
  g.fillRect(0, 3, w, 1); g.fillRect(0, 5, w, 1);
  g.fillStyle = '#7a1424';
  for (let x = 2; x < w; x += 8) { g.fillRect(x, 26, 4, 3); }
  g.fillStyle = '#000';
  g.fillRect(0, 9, w, 1); g.fillRect(0, 22, w, 1);
}));

export const checkerTexture = () => once('checker', () => canvasTex(8, 2, (g, w, h) => {
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    g.fillStyle = (x + y) % 2 ? '#6e6890' : '#0d0526'; // muted so the glow pass leaves it alone
    g.fillRect(x, y, 1, 1);
  }
}, { scale: 16 }));

// The retro striped sun, kept from the first build but now a distant star.
export const sunTexture = () => once('sun', () => canvasTex(64, 64, (g, w, h) => {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#ffe14d');
  grad.addColorStop(0.5, '#ff5ea8');
  grad.addColorStop(1, '#a02bff');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = 'destination-out';
  for (let y = h / 2, gap = 1; y < h; y += 4 + gap, gap++) g.fillRect(0, y, w, gap);
}, { repeat: false }));

// A banded gas giant with a ring, lit from the upper left.
export const planetTexture = () => once('planet', () => canvasTex(160, 96, (g, w, h) => {
  const rand = rng(77);
  const cx = w / 2, cy = h / 2, r = 34;
  const ring = (front) => {
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.32);
    g.scale(1, 0.26);
    for (const [rad, col, lw] of [[72, 'rgba(255,94,200,0.75)', 3], [66, 'rgba(127,244,255,0.8)', 4], [58, 'rgba(180,120,255,0.55)', 5], [50, 'rgba(255,225,120,0.5)', 2]]) {
      g.strokeStyle = col; g.lineWidth = lw;
      g.beginPath();
      g.arc(0, 0, rad, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      g.stroke();
    }
    g.restore();
  };
  ring(false);
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
  const bands = ['#2a0e5c', '#5b1c96', '#a42bb8', '#ff5ea8', '#ff9a5a', '#ffd06a', '#ff7a8c', '#8a2bc8', '#3a1478', '#1c0a48'];
  let y = cy - r;
  while (y < cy + r) {
    const bh = 3 + Math.floor(rand() * 6);
    g.fillStyle = bands[Math.floor(rand() * bands.length)];
    g.fillRect(cx - r, y, r * 2, bh);
    y += bh;
  }
  // Storm spots and a dark side.
  g.fillStyle = 'rgba(255,240,200,0.7)';
  g.fillRect(cx - 14, cy + 6, 9, 3); g.fillRect(cx + 8, cy - 12, 5, 2);
  const shade = g.createRadialGradient(cx - 14, cy - 14, 6, cx, cy, r * 1.15);
  shade.addColorStop(0, 'rgba(255,255,255,0.12)');
  shade.addColorStop(0.55, 'rgba(10,0,30,0.1)');
  shade.addColorStop(1, 'rgba(4,0,14,0.92)');
  g.fillStyle = shade;
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
  g.restore();
  ring(true);
}, { repeat: false }));

export const moonTexture = () => once('moon', () => canvasTex(32, 32, (g, w, h) => {
  const rand = rng(3);
  g.beginPath(); g.arc(16, 16, 14, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#8fa6d8';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#5f74ad';
  for (let i = 0; i < 9; i++) { const s = 1 + rand() * 2.2; g.beginPath(); g.arc(2 + rand() * 28, 2 + rand() * 28, s, 0, Math.PI * 2); g.fill(); }
  const shade = g.createLinearGradient(4, 4, 28, 28);
  shade.addColorStop(0.35, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(4,0,14,0.95)');
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
}, { repeat: false }));

// Wrapped around the whole sky: dim clouds of gas, kept dark enough that the
// glow pass leaves them alone.
export const nebulaTexture = () => once('nebula', () => canvasTex(256, 128, (g, w, h) => {
  const rand = rng(41);
  g.fillStyle = '#05010d';
  g.fillRect(0, 0, w, h);
  const cols = ['64,20,140', '150,24,130', '20,70,140', '90,20,160', '16,90,110'];
  for (let i = 0; i < 46; i++) {
    const x = rand() * w, y = h * (0.15 + rand() * 0.7), r = 14 + rand() * 46;
    for (const dx of [-w, 0, w]) { // wrap around the seam
      const grad = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
      const c = cols[Math.floor(rand() * cols.length)];
      grad.addColorStop(0, `rgba(${c},${0.16 + rand() * 0.22})`);
      grad.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = grad;
      g.fillRect(x + dx - r, y - r, r * 2, r * 2);
    }
  }
  // Dust lanes.
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(0,0,0,${rand() * 0.35})`;
    g.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 0.5);
  }
}, { scale: 4 }));

// Soft round glow for headlights, thrusters and beacons.
export const glowTexture = () => once('glow', () => canvasTex(32, 32, (g) => {
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
}, { repeat: false, scale: 4 }));

// Bodywork: brushed panels with seams, a vent and bolt heads. Drawn in greys so
// each bike's paint tints it.
export const panelTexture = () => once('panel', () => canvasTex(32, 32, (g, w, h) => {
  const rand = rng(8);
  g.fillStyle = '#b9b9c8';
  g.fillRect(0, 0, w, h);
  grain(g, rand, 0, 0, w, h, 0.07);
  g.fillStyle = '#55556a';
  g.fillRect(0, 15, w, 1); g.fillRect(15, 0, 1, 15); g.fillRect(24, 16, 1, 16);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 16, w, 1); g.fillRect(16, 0, 1, 15);
  g.fillStyle = '#3c3c50';
  for (let i = 0; i < 3; i++) g.fillRect(4, 20 + i * 3, 12, 1);
  for (const [x, y] of [[2, 2], [12, 2], [19, 2], [29, 2], [2, 12], [29, 12], [27, 19], [27, 29]]) g.fillRect(x, y, 1, 1);
}));

// Tyre tread, wrapped around the wheel so you can see it spin.
export const treadTexture = () => once('tread', () => canvasTex(16, 8, (g, w, h) => {
  g.fillStyle = '#0a0a14';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#2c2c44';
  for (let x = 0; x < w; x += 4) { g.fillRect(x, 0, 2, 3); g.fillRect(x + 2, 5, 2, 3); }
  g.fillStyle = '#3d3d5c';
  g.fillRect(0, 3, w, 2);
}));

// Wheel faces, drawn white on clear so the bike's color tints them.
export const wheelFaceTexture = (style) => once('wheel-' + style, () => canvasTex(32, 32, (g) => {
  const c = 16;
  g.translate(c, c);
  if (style === 'turbine') {
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      g.rotate((Math.PI * 2) / 7);
      g.beginPath(); g.moveTo(3, 0); g.quadraticCurveTo(8, 5, 13, 3); g.stroke();
    }
    g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(0, 0, 3, 0, Math.PI * 2); g.fill();
  } else if (style === 'blade') {
    g.fillStyle = 'rgba(255,255,255,0.1)';
    g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    for (let i = 0; i < 3; i++) {
      g.rotate((Math.PI * 2) / 3);
      g.beginPath(); g.moveTo(0, -2); g.lineTo(13, -4); g.lineTo(13, 1); g.lineTo(0, 2); g.fill();
    }
    g.strokeStyle = '#fff'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.stroke();
  } else { // 'sun': solid disc with slots
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff';
    for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.fillRect(8, -1, 4, 2); }
  }
}, { repeat: false }));

// Holographic signs that hang over the track.
export function signTexture(text, sub, color) {
  return canvasTex(128, 40, (g, w, h) => {
    g.fillStyle = 'rgba(8,2,24,0.72)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2);
    g.fillRect(0, 0, 2, 8); g.fillRect(w - 2, 0, 2, 8); g.fillRect(0, h - 8, 2, 8); g.fillRect(w - 2, h - 8, 2, 8);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 17px Orbitron, "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    g.fillText(text, w / 2, sub ? 15 : 21, w - 10);
    if (sub) {
      g.fillStyle = '#ffffff';
      g.font = '8.5px "Share Tech Mono", Menlo, Consolas, monospace';
      g.fillText(sub, w / 2, 31, w - 10);
    }
    // Faint holo scanlines.
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < h; y += 2) g.fillRect(0, y, w, 0.6);
  }, { repeat: false });
}

// Power-up effects. Both are drawn white on black and added onto the picture, so
// black is clear.

// Honeycomb for the shield bubble.
export const hexTexture = () => once('fx-hex', () => canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  const r = w / 2 / Math.sqrt(3);          // two columns across the tile
  g.scale(1, h / (3 * r));                 // squeezed a little so it repeats exactly
  g.lineWidth = 1.5;
  g.strokeStyle = '#fff';
  for (let j = -1; j <= 3; j++) {
    for (let i = -1; i <= 2; i++) {
      const cx = i * (w / 2) + (j & 1 ? w / 4 : 0), cy = j * 1.5 * r;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      g.closePath();
      g.stroke();
    }
  }
}, { scale: 4 }));

// Boost exhaust and speed streaks, which scroll along their length. The left half is
// a flame: bright down the middle and torn into streaks. The right half is eight
// lanes, each with a couple of dashes, one lane per speed streak.
export const streakTexture = () => once('fx-streak', () => canvasTex(64, 64, (g, w, h) => {
  const rand = rng(1818);
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  const half = w / 2;
  const across = g.createLinearGradient(1, 0, half - 1, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)');
  across.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  across.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = across;
  g.fillRect(1, 0, half - 2, h);
  for (let i = 0; i < 60; i++) {
    const x = half / 2 + (rand() + rand() + rand() - 1.5) * 8;
    const len = 8 + rand() * 30, y = rand() * h, wd = 0.5 + rand() * 1.6;
    g.fillStyle = `rgba(255,255,255,${0.12 + rand() * 0.3})`;
    for (const yy of [y, y - h]) g.fillRect(x, yy, wd, len); // drawn twice so it wraps
  }
  for (let lane = 0; lane < 8; lane++) {
    const x = half + lane * 4 + 2;
    for (let d = 0; d < 2; d++) {
      const len = 10 + rand() * 16, y = rand() * h;
      for (const yy of [y, y - h]) {
        const fade = g.createLinearGradient(0, yy, 0, yy + len);
        fade.addColorStop(0, 'rgba(255,255,255,0)');
        fade.addColorStop(0.75, 'rgba(255,255,255,0.9)');
        fade.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = fade;
        g.fillRect(x - 0.9, yy, 1.8, len);
      }
    }
  }
}, { scale: 4 }));
