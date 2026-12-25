// Canvas-drawn textures. Each one is laid out on a small grid of units (w × h) but
// drawn `scale` times larger and sampled smoothly, so edges stay sharp up close.
// Everything is drawn from a fixed seed so the art is the same on every load.
import * as THREE from 'three';
import { roadTexture } from './decks.js';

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

// The station's road, for the garage's turntable.
export const deckTexture = () => roadTexture('station');

// Dark hull plates with scattered lit windows, for the habitat wheel in the sky.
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


// Soft round glow for headlights, thrusters and beacons.
export const glowTexture = () => once('glow', () => canvasTex(32, 32, (g) => {
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
}, { repeat: false, scale: 4 }));

// The boards that hang over the track: dark glass lit from behind, the words in the sign's
// color with a wash of it around them, and running lights along the edge.
export function signTexture(text, sub, color) {
  return canvasTex(256, 80, (g, w, h) => {
    g.fillStyle = '#070912';
    g.fillRect(0, 0, w, h);
    const tint = (a) => { g.globalAlpha = a; g.fillStyle = color; };
    // The panel's backlight: strongest behind the words.
    const wash = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    wash.addColorStop(0, color); wash.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.globalAlpha = 0.3; g.translate(w / 2, 32); g.scale(w * 0.62, 46); g.fillStyle = wash; g.fillRect(-1, -1, 2, 2); g.restore();
    // A band of slanted light at each end, and a thin double frame.
    for (const flip of [1, -1]) {
      g.save(); g.translate(w / 2, 0); g.scale(flip, 1);
      for (let i = 0; i < 4; i++) { tint(0.75 - i * 0.17); g.beginPath(); g.moveTo(w / 2 - 6 - i * 6, 6); g.lineTo(w / 2 - 9.5 - i * 6, 6); g.lineTo(w / 2 - 15.5 - i * 6, 18); g.lineTo(w / 2 - 12 - i * 6, 18); g.fill(); }
      g.restore();
    }
    g.globalAlpha = 1; g.strokeStyle = color; g.lineWidth = 1.6;
    g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, 5); g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 35px Orbitron, "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    const wide = w - 26, y = sub ? 32 : 42;
    tint(1); g.shadowColor = color; g.shadowBlur = 60;
    g.fillText(text, w / 2, y, wide);
    g.shadowBlur = 0;
    // The middle of a lit tube is whiter than its edge.
    g.globalAlpha = 0.42; g.fillStyle = '#ffffff'; g.fillText(text, w / 2, y, wide);
    if (sub) {
      tint(0.9); g.fillRect(14, 54, w - 28, 0.9);
      g.globalAlpha = 1; g.fillStyle = '#ffffff';
      g.font = '16.5px "Share Tech Mono", Menlo, Consolas, monospace';
      g.fillText(sub, w / 2, 65, w - 24);
    }
    g.globalAlpha = 1;
  }, { repeat: false, scale: 4 });
}
