// Small canvas-drawn textures, sampled with nearest filtering for the pixel look.
import * as THREE from 'three';

function canvasTex(w, h, draw, { repeat = true, mip = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = mip ? THREE.NearestMipmapLinearFilter : THREE.NearestFilter;
  t.generateMipmaps = mip;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function gridTexture() {
  return canvasTex(32, 32, (g, w, h) => {
    g.fillStyle = '#0d0526';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#29e6ff';
    g.fillRect(0, 0, w, 2);
    g.fillRect(0, 0, 2, h);
  });
}

export function hazardTexture() {
  return canvasTex(16, 16, (g, w, h) => {
    g.fillStyle = '#1a0206';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff3355';
    for (let i = -h; i < w; i += 8) {
      for (let y = 0; y < h; y++) g.fillRect(i + y, y, 4, 1);
    }
  });
}

export function checkerTexture() {
  return canvasTex(8, 2, (g, w, h) => {
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      g.fillStyle = (x + y) % 2 ? '#6e6890' : '#0d0526'; // muted so the glow pass leaves it alone
      g.fillRect(x, y, 1, 1);
    }
  }, { mip: false });
}

export function sunTexture() {
  return canvasTex(64, 64, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffe14d');
    grad.addColorStop(0.5, '#ff5ea8');
    grad.addColorStop(1, '#a02bff');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2);
    g.fill();
    // Retro horizontal cut lines across the lower half.
    g.globalCompositeOperation = 'destination-out';
    for (let y = h / 2, gap = 1; y < h; y += 4 + gap, gap++) g.fillRect(0, y, w, gap);
  }, { repeat: false, mip: false });
}
