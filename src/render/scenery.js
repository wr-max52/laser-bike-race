// What changes from circuit to circuit besides paint: the sky (sky.js), the things standing
// beside the track (roadside.js), and the shape of the roadblocks. None of it affects the race.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export { buildSky } from './sky.js';
export { buildProps } from './roadside.js';

// ---------- Roadblocks ----------
// Pieces of one roadblock, built flat: x across (centered), y up from the deck, z along
// the track (centered). Together they fill the w × h × len box that counts as a hit.
// `mat` is 'main' (the theme's roadblock skin), 'glow' or 'base'.
export function roadblockParts(style, w, h, len, rand) {
  const segs = Math.max(2, Math.ceil(w / 0.7));
  const box = (bw, bh, bl, x, y, z, s = 1) => new THREE.BoxGeometry(bw, bh, bl, s, 1, 1).translate(x, y + bh / 2, z);
  const tileU = (geo, reps) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * reps); return geo; };
  const parts = [];

  if (style === 'crystal') {
    // A bed of shards growing out of a low slab.
    parts.push({ mat: 'base', geo: box(w, 0.22, len, 0, 0, 0, segs) });
    const nx = Math.max(2, Math.round(w / 1.1)), nz = Math.max(2, Math.round(len / 1.3));
    const cx = w / nx, cz = len / nz;
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const r = Math.min(cx, cz) * 0.5, tall = h * (0.55 + 0.45 * rand());
      const geo = new THREE.ConeGeometry(r, tall, 5, 1).rotateY(rand() * 6.28).translate(0, tall / 2, 0);
      const lx = (rand() - 0.5) * 0.18, lz = (rand() - 0.5) * 0.18;
      const p = geo.attributes.position;
      for (let v = 0; v < p.count; v++) p.setXYZ(v, p.getX(v) + p.getY(v) * lx, p.getY(v), p.getZ(v) + p.getY(v) * lz);
      geo.translate(-w / 2 + cx * (i + 0.5) + (rand() - 0.5) * cx * 0.2, 0.1, -len / 2 + cz * (k + 0.5) + (rand() - 0.5) * cz * 0.2);
      parts.push({ mat: 'main', geo });
    }
  } else if (style === 'bollards') {
    // A cage of chrome posts tied together with glowing rails.
    parts.push({ mat: 'base', geo: box(w, 0.18, len, 0, 0, 0, segs) });
    const r = 0.3, nx = Math.max(2, Math.round(w / 1.25) + 1);
    const rows = len > 3.5 ? [-1, 0, 1] : [-1, 1];
    for (const row of rows) {
      const z = row * (len / 2 - r - 0.05);
      for (let i = 0; i < nx; i++) {
        const x = -w / 2 + r + 0.05 + (i * (w - 2 * r - 0.1)) / (nx - 1);
        parts.push({ mat: 'main', geo: new THREE.CylinderGeometry(r, r, h, 10, 1).translate(x, h / 2, z) });
      }
      if (row) for (const y of [0.75, 1.75]) parts.push({ mat: 'glow', geo: box(w - 0.3, 0.14, 0.14, 0, y, z, segs) });
    }
    for (const side of [-1, 1]) parts.push({ mat: 'glow', geo: box(0.14, 0.14, len - 0.5, side * (w / 2 - r - 0.05), 1.75, 0) });
  } else if (style === 'jersey') {
    // A concrete crash barrier, wider at the foot, with warning lamps on top.
    const geo = tileU(new THREE.BoxGeometry(w, h, len, segs, 3, 1).translate(0, h / 2, 0), Math.max(1, Math.round(w / 2.4)));
    const p = geo.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const f = p.getY(v) / h;
      p.setZ(v, p.getZ(v) * (f < 0.34 ? 1 - f * 0.9 : 0.69 - (f - 0.34) * 0.35));
    }
    parts.push({ mat: 'main', geo });
    const lamps = Math.max(2, Math.round(w / 1.3));
    for (let i = 0; i < lamps; i++) parts.push({ mat: 'glow', geo: box(0.34, 0.2, 0.34, -w / 2 + (w * (i + 0.5)) / lamps, h, 0) });
  } else if (style === 'basalt') {
    // Six-sided rock columns standing in a pool of lava.
    parts.push({ mat: 'glow', geo: box(w, 0.1, len, 0, 0, 0, segs) });
    const r = 0.55;
    const nx = Math.max(2, Math.floor((w - 2 * r) / (r * 1.7)) + 1), nz = Math.max(2, Math.floor((len - 2 * r) / (r * 1.6)) + 1);
    for (let k = 0; k < nz; k++) {
      const z = -len / 2 + r + (k * (len - 2 * r)) / (nz - 1);
      const odd = k & 1, n = nx - odd;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + r + ((i + odd * 0.5) * (w - 2 * r)) / (nx - 1);
        const tall = h * (0.5 + 0.5 * rand());
        parts.push({ mat: 'main', geo: new THREE.CylinderGeometry(r * 0.94, r * 1.04, tall, 6, 1).rotateY(Math.PI / 6).translate(x, tall / 2, z) });
      }
    }
  } else {
    // 'barrier': one armored slab.
    parts.push({ mat: 'main', geo: tileU(box(w, h, len, 0, 0, 0, segs), Math.max(1, Math.round(w / 2.4))) });
  }
  return parts;
}

// Merges a roadblock's pieces into one geometry per material.
export function mergeParts(parts) {
  const out = {};
  for (const key of ['main', 'glow', 'base']) {
    const geos = parts.filter((p) => p.mat === key).map((p) => p.geo);
    if (geos.length) out[key] = geos.length > 1 ? mergeGeometries(geos) : geos[0];
  }
  return out;
}
