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

const cache = {};
export const once = (key, make) => (cache[key] ??= make());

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
