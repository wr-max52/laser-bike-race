// What changes from circuit to circuit besides paint: the sky, the things standing
// beside the track, and the shape of the roadblocks. None of it affects the race.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK } from '../config.js';
import { frameAt, newFrame, splitAt } from '../sim/track.js';

const SPLIT_ROOM = 10;
import { mulberry32, range } from '../sim/rng.js';
import { hullTexture, sunTexture, planetTexture, moonTexture, glowTexture } from './textures.js';
import { windowTexture, basaltTexture } from './themes.js';

const sprite = (map, w, h, color = '#ffffff', additive = false) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, fog: false, depthWrite: false, transparent: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
  s.scale.set(w, h, 1);
  return s;
};

// ---------- Sky ----------
// Everything in here travels with the camera, so it never gets closer.
export function buildSky(theme) {
  const { kind, dome, stars, tints, minY = -1 } = theme.sky;
  const sky = new THREE.Group();
  let spin = null;
  // Drawn after everything solid, and the stars after that, so that no time is spent on
  // sky that the track is about to cover.
  const backdrop = new THREE.Mesh(
    new THREE.SphereGeometry(950, 32, 16),
    new THREE.MeshBasicMaterial({ map: dome(), side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  backdrop.renderOrder = 1;
  sky.add(backdrop);

  // Stars (or drifting embers): small dim ones and a few fat bright ones.
  const cols = tints.map((c) => new THREE.Color(c));
  const rand = mulberry32(99);
  [[stars[0], 1.2, 0.75], [stars[1], 2.4, 1]].forEach(([count, size, bright]) => {
    const geo = new THREE.BufferGeometry();
    const sp = new Float32Array(count * 3), sc = new Float32Array(count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      do v.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1); while (v.lengthSq() > 1 || v.lengthSq() < 0.01 || v.y / v.length() < minY);
      v.normalize().multiplyScalar(900);
      sp.set([v.x, v.y, v.z], i * 3);
      const c = cols[Math.floor(rand() * cols.length)];
      const b = bright * (0.5 + rand() * 0.5);
      sc.set([c.r * b, c.g * b, c.b * b], i * 3);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: size * Math.min(window.devicePixelRatio || 1, 2), vertexColors: true, sizeAttenuation: false, fog: false }));
    points.renderOrder = 2;
    sky.add(points);
  });

  const place = (obj, x, y, z, dist) => { obj.position.set(x, y, z).normalize().multiplyScalar(dist); sky.add(obj); return obj; };

  if (kind === 'orbital') {
    place(sprite(planetTexture(), 760, 456), -0.55, 0.3, -1, 820);
    place(sprite(sunTexture(), 150, 150), 0.75, 0.12, -0.8, 850);
    place(sprite(moonTexture(), 60, 60), -0.2, 0.75, 0.5, 840);
    place(sprite(moonTexture(), 26, 26), 0.5, 0.5, 0.9, 840);
    // A habitat wheel turning slowly in the distance.
    const tiled = hullTexture().clone();
    tiled.repeat.set(28, 2);
    tiled.needsUpdate = true;
    const wheel = new THREE.Group();
    const hullMat = new THREE.MeshBasicMaterial({ map: tiled, color: '#b9b0ff', fog: false });
    const neonA = new THREE.MeshBasicMaterial({ color: '#29e6ff', fog: false });
    const neonB = new THREE.MeshBasicMaterial({ color: '#ff2bd6', fog: false });
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(90, 8, 6, 72), hullMat));
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(99.5, 0.8, 4, 72), neonA));
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(80.5, 0.8, 4, 72), neonB));
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(170, 5, 5), hullMat);
      spoke.rotation.z = (i * Math.PI) / 3;
      wheel.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 40, 8), hullMat);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    const cap = new THREE.Mesh(new THREE.TorusGeometry(16, 0.9, 4, 16), neonA);
    cap.position.z = 20;
    wheel.add(cap);
    const tilt = new THREE.Group();
    tilt.add(wheel);
    tilt.rotation.set(0.5, -0.7, 0.2);
    place(tilt, 0.9, 0.42, 0.25, 640);
    spin = wheel;
  } else if (kind === 'veil') {
    // Newborn stars burning inside the gas.
    place(sprite(glowTexture(), 240, 240, '#998f7e', true), -0.5, 0.35, -1, 860);
    place(sprite(glowTexture(), 120, 120, '#5f9990', true), 0.8, -0.3, -0.6, 860);
    place(sprite(glowTexture(), 90, 90, '#995c82', true), 0.3, 0.6, 0.8, 860);
    place(sprite(moonTexture(), 44, 44, '#b8fff0'), 0.6, 0.4, -0.9, 840);
  } else if (kind === 'coast') {
    place(sprite(glowTexture(), 520, 300, '#ff7a4a', true), 0, 0.1, -1, 870);
    place(sprite(sunTexture(), 250, 250), 0, 0.12, -1, 850);
  } else if (kind === 'city') {
    place(sprite(moonTexture(), 70, 70, '#e8e4ff'), -0.5, 0.6, -0.8, 840);
  }
  return { group: sky, update: (time) => { if (spin) spin.rotation.z = time * 0.05; } };
}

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

// ---------- Scenery beside the track ----------
// Picks spots near the track and keeps only the ones the track never comes close to.
// 'column' scenery runs the whole height of the world (towers, palms, rock spires), so
// it has to stay clear of the track as seen from above. 'float' scenery only has to
// keep its distance in space.
function scatter(track, rand, { gap, reach, column }, spec, place) {
  const f = newFrame();
  const { pos, n } = track;
  const clearOf = (x, y, z, clear) => {
    const c2 = clear * clear;
    for (let i = 0; i < n; i += 2) {
      const dx = pos[i * 3] - x, dz = pos[i * 3 + 2] - z, dy = column ? 0 : pos[i * 3 + 1] - y;
      const d2 = dx * dx + dy * dy + dz * dz;
      // A split is two pipes side by side, so it needs more room than the one pipe.
      if (d2 < c2 || (d2 < (clear + SPLIT_ROOM) ** 2 && splitAt(track, i * TRACK.STEP) > 0)) return false;
    }
    return true;
  };
  for (let s = 40; s < track.length; s += gap * (0.6 + rand() * 0.8)) {
    frameAt(track, s, f);
    const item = spec(rand);
    // The pipe is TRACK.RADIUS wide and gates, signs and jumping bikes reach a little past it.
    const clear = item.radius + TRACK.RADIUS + 12;
    const a = rand() * Math.PI * 2, d = clear + rand() * reach;
    const dir = column ? [Math.cos(a), 0, Math.sin(a)] : f.r.map((r, k) => Math.cos(a) * r + Math.sin(a) * f.u[k]);
    const x = f.p[0] + dir[0] * d, y = f.p[1] + dir[1] * d, z = f.p[2] + dir[2] * d;
    if (clearOf(x, y, z, clear)) place(item, x, y, z, rand);
  }
}

const DEPTH = 700; // how far columns run down into the haze
const tint = (geo, colorAt) => {
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { colorAt(c, p.getX(i), p.getY(i), p.getZ(i), i); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
};
const strip = (geo, ...names) => { for (const name of names) geo.deleteAttribute(name); return geo; };

export function buildProps(theme, track, seed) {
  if (!theme.props) return null;
  const rand = mulberry32((seed ^ 0x5ce7e4) >>> 0);
  const group = new THREE.Group();
  const add = (geos, mat) => { if (geos.length) group.add(new THREE.Mesh(mergeGeometries(geos), mat)); };

  if (theme.props === 'towers') {
    // City blocks: towers rising past the track from far below. Buildings only ever
    // stand where the track never passes, so they are backdrop and nothing else.
    const walls = [], neon = [];
    const shades = ['#8a94c8', '#b0a0d8', '#7aa0c0', '#c8b090', '#9090a8'].map((c) => new THREE.Color(c));
    const signs = ['#ff2bd6', '#29e6ff', '#ffe600', '#ff3355', '#39ff14', '#ff7a00'].map((c) => new THREE.Color(c));
    scatter(track, rand, { gap: 13, reach: 130, column: true }, (r) => {
      const w = range(r, 14, 34), d = range(r, 14, 34);
      return { w, d, radius: Math.hypot(w, d) / 2 };
    }, ({ w, d }, x, y, z, r) => {
      const top = y + range(r, -50, 110);
      const geo = new THREE.BoxGeometry(w, DEPTH, d).translate(x, top - DEPTH / 2, z);
      // Windows repeat every 16 m; the roof and underside stay dark.
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4);
        if (face === 2 || face === 3) uv.setXY(i, 0.01, 0.01);
        else uv.setXY(i, uv.getX(i) * ((face < 2 ? d : w) / 16), uv.getY(i) * (DEPTH / 16));
      }
      const shade = shades[Math.floor(r() * shades.length)];
      walls.push(tint(geo, (c) => c.copy(shade)));
      const glow = signs[Math.floor(r() * signs.length)];
      const lit = (g) => neon.push(tint(strip(g, 'uv', 'normal'), (c) => c.copy(glow)));
      lit(new THREE.BoxGeometry(w + 0.8, 0.9, d + 0.8).translate(x, top, z));
      if (r() < 0.45) lit(new THREE.BoxGeometry(0.9, range(r, 40, 140), 0.9).translate(x + (r() < 0.5 ? -1 : 1) * w / 2, top - range(r, 30, 90), z + (r() < 0.5 ? -1 : 1) * d / 2));
      if (r() < 0.3) { const mast = range(r, 8, 22); lit(new THREE.BoxGeometry(0.5, mast, 0.5).translate(x, top + mast / 2, z)); }
    });
    add(walls, new THREE.MeshBasicMaterial({ map: windowTexture(), vertexColors: true }));
    add(neon, new THREE.MeshBasicMaterial({ vertexColors: true }));
  } else if (theme.props === 'palms') {
    // Giant palms: trunks out of the haze, crowns up around the track.
    const geos = [];
    const bark = new THREE.Color('#3a1c3c'), root = new THREE.Color('#0c2a2a'), tip = new THREE.Color('#5affc0'), ring = new THREE.Color('#ff8a3c');
    scatter(track, rand, { gap: 20, reach: 100, column: true }, (r) => ({ radius: 9, len: range(r, 6.5, 9) }), ({ len }, x, y, z, r) => {
      const top = y + range(r, 0, 32);
      geos.push(tint(strip(new THREE.CylinderGeometry(0.45, 1.1, DEPTH, 6, 1, true).translate(x, top - DEPTH / 2, z), 'uv', 'normal'), (c) => c.copy(bark)));
      for (let b = 1; b < 6; b++) geos.push(tint(strip(new THREE.CylinderGeometry(0.62 + b * 0.012, 0.62 + b * 0.012, 0.22, 6, 1, true).translate(x, top - b * 3.2, z), 'uv', 'normal'), (c) => c.copy(ring)));
      const fronds = 8, turn = r() * 6.28;
      for (let i = 0; i < fronds; i++) {
        // A tapering blade that rises a little, then droops.
        const a = turn + (i / fronds) * Math.PI * 2 + (r() - 0.5) * 0.3, L = len * (0.85 + r() * 0.3), ca = Math.cos(a), sa = Math.sin(a);
        const pts = [], cols = [], idx = [], N = 6;
        for (let k = 0; k <= N; k++) {
          const t = k / N, out = L * t, up = L * (0.22 * t - 0.6 * t * t), half = 0.15 + 0.95 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - t * 0.5);
          for (const side of [-1, 1]) pts.push(x + ca * out - sa * side * half, top + up - Math.abs(side) * 0.0, z + sa * out + ca * side * half);
          const c = root.clone().lerp(tip, t * t);
          cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
          if (k < N) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        g.setIndex(idx);
        geos.push(g);
      }
    });
    add(geos, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  } else if (theme.props === 'spires') {
    // Basalt stacks standing in the lava, each with a jagged crown.
    const geos = [];
    scatter(track, rand, { gap: 16, reach: 120, column: true }, (r) => ({ radius: range(r, 5, 13) }), ({ radius }, x, y, z, r) => {
      const top = y + range(r, -40, 50), crown = range(r, 20, 60), turn = r() * 6.28;
      const reps = Math.max(1, Math.round((radius * 6.28) / 18));
      const scaleUV = (geo, vr) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * reps, uv.getY(i) * vr); return geo; };
      geos.push(scaleUV(new THREE.CylinderGeometry(radius * 0.8, radius, DEPTH, 7, 1, true).rotateY(turn).translate(x, top - DEPTH / 2, z), DEPTH / 18));
      geos.push(scaleUV(new THREE.CylinderGeometry(radius * 0.12, radius * 0.8, crown, 7, 1, true).rotateY(turn).translate(x + (r() - 0.5) * radius * 0.4, top + crown / 2, z), crown / 18));
    });
    add(geos, new THREE.MeshBasicMaterial({ map: basaltTexture(), color: '#d8b0a0' }));
  } else if (theme.props === 'crystals') {
    // Shards of starglass hanging in space, shaded per facet.
    const geos = [];
    const cols = ['#19f5c1', '#ff5ad1', '#ffd27a', '#7a8cff', '#9ffff0'].map((c) => new THREE.Color(c));
    const light = new THREE.Vector3(0.4, 0.8, 0.45).normalize();
    scatter(track, rand, { gap: 22, reach: 110, column: false }, (r) => { const size = range(r, 2, 7), stretch = range(r, 2, 4); return { size, stretch, radius: size * stretch }; }, ({ size, stretch }, x, y, z, r) => {
      const geo = new THREE.OctahedronGeometry(1, 0).scale(size, size * stretch, size)
        .applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6.28, r() * 6.28, r() * 6.28)));
      geo.computeVertexNormals();
      const nrm = geo.attributes.normal, base = cols[Math.floor(r() * cols.length)], n = new THREE.Vector3();
      tint(geo, (c, px, py, pz, i) => c.copy(base).multiplyScalar(0.16 + 0.6 * Math.max(0, n.fromBufferAttribute(nrm, i).dot(light)) ** 1.5));
      geos.push(strip(geo.translate(x, y, z), 'uv', 'normal'));
    });
    add(geos, new THREE.MeshBasicMaterial({ vertexColors: true }));
  }
  group.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  return group;
}
