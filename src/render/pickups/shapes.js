// The solid shapes: the three pickups, their holder, the bolt, and the glass ball. Built in
// numbers only, so they can be made without a page. Pickups are about 2 units tall and stand
// on the origin's level, facing both ways, so a half turn shows the same thing again.
//
// Each is made twice: `fine` to be looked at, and plain for the ones far up the track.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Ready-made surfaces: [rough, metallic, lit from inside]. Past 1 the light is a lamp.
const GEM = [0.1, 0, 0.95], CHROME = [0.14, 1, 0], DARK = [0.24, 0.8, 0], LAMP = [0.4, 0, 1.35];
const STEEL = '#aab4cc', GUN = '#20242f';

// Paint a whole piece one color and one surface. `turns` marks the holder.
function dress(geo, color, [rough, metal, glow], turns = 0) {
  const g = geo.index ? geo : mergeVertices(geo), n = g.attributes.position.count, c = new THREE.Color(color);
  g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  const col = new Float32Array(n * 3), surf = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { c.toArray(col, i * 3); surf.set([rough, metal, glow, turns], i * 4); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 4));
  return g;
}

// A closed outline with its corners rounded off by `r`, as [x, y] points.
function rounded(points, r, steps) {
  const out = [], n = points.length;
  points.forEach(([x, y, own = r], i) => {
    const [ax, ay] = points[(i + n - 1) % n], [bx, by] = points[(i + 1) % n];
    const la = Math.hypot(ax - x, ay - y), lb = Math.hypot(bx - x, by - y), k = Math.min(own, la * 0.45, lb * 0.45);
    if (k < 1e-3) { out.push([x, y]); return; }
    const p = [x + ((ax - x) / la) * k, y + ((ay - y) / la) * k], q = [x + ((bx - x) / lb) * k, y + ((by - y) / lb) * k];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      out.push([u * u * p[0] + 2 * u * t * x + t * t * q[0], u * u * p[1] + 2 * u * t * y + t * t * q[1]]);
    }
  });
  return out;
}

// The spot on a bent line nearest to a point.
function nearest(line, x, y) {
  let best = line[0], gap = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const px = ax + dx * t, py = ay + dy * t, d = Math.hypot(x - px, y - py);
    if (d < gap) { gap = d; best = [px, py]; }
  }
  return best;
}

// A cushion: the outline swells up to `h` front and back over its `spine`, the line down its
// middle. `from` and `to` pick a band of it, 0 the outline and 1 the spine.
function cushion(outline, spine, h, rows, from = 0, to = 1) {
  const n = outline.length, parts = [];
  for (const side of [1, -1]) {
    const pos = [], index = [];
    for (let r = 0; r <= rows; r++) {
      const t = from + (to - from) * (r / rows), z = side * h * Math.pow(Math.sin((t * Math.PI) / 2), 0.75);
      for (const [x, y] of outline) { const [cx, cy] = nearest(spine, x, y); pos.push(x + (cx - x) * t, y + (cy - y) * t, z); }
    }
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
      const a = r * n + i, b = r * n + ((i + 1) % n), c = a + n, d = b + n;
      if (side > 0) index.push(a, b, d, a, d, c); else index.push(a, d, b, a, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts);
}

// A bar that follows a line, `w` across and `d` front to back, with a rounded section.
function rail(points, w, d, sides, closed = true, z = 0) {
  const n = points.length, pos = [], index = [];
  for (let i = 0; i < n; i++) {
    const [ax, ay] = points[closed ? (i + n - 1) % n : Math.max(0, i - 1)], [bx, by] = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const l = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / l, ny = -(bx - ax) / l;
    for (let s = 0; s < sides; s++) {
      const a = ((s + 0.5) / sides) * Math.PI * 2, c = Math.cos(a), e = Math.sin(a);
      pos.push(points[i][0] + nx * c * w, points[i][1] + ny * c * w, z + e * d);
    }
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let s = 0; s < sides; s++) {
    const a = i * sides + s, b = i * sides + ((s + 1) % sides), j = (i + 1) % n, c = j * sides + s, e = j * sides + ((s + 1) % sides);
    index.push(a, b, e, a, e, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// ---------- The three ----------
// Boost: two fat arrowheads of lit glass in metal frames, one over the other.
export function boostShape(look, fine) {
  const parts = [], steps = fine ? 3 : 1, w = 0.92, rise = 0.8, t = 0.46;
  for (const [y, color] of [[-1.2, look.deep], [-0.26, look.color]]) {
    const line = rounded([[0, y + rise + t, 0.16], [-w, y + t, 0.14], [-w, y, 0.14], [0, y + rise, 0.1], [w, y, 0.14], [w, y + t, 0.14]], 0.14, steps);
    const spine = [[-w + 0.2, y + t / 2 + 0.13], [0, y + rise + t / 2], [w - 0.2, y + t / 2 + 0.13]];
    parts.push(dress(cushion(line, spine, 0.3, fine ? 4 : 1), color, GEM));
    // Dark metal round it: what makes the shape stand out from a bright sky.
    parts.push(dress(rail(line, 0.085, 0.2, fine ? 8 : 4), GUN, DARK));
    if (fine) {
      // A lit thread along the ridge, bent gently at the point.
      const [[x0, y0], [, y1], [x1]] = spine, thread = [[x0, y0], [-0.12, y1 - 0.09], [0, y1 - 0.03], [0.12, y1 - 0.09], [x1, y0]];
      for (const z of [0.29, -0.29]) parts.push(dress(rail(thread, 0.035, 0.035, 4, false, z), look.hot, LAMP));
    }
  }
  return finish(parts);
}

// Shield: a knight's crest, a deep band of metal round a swollen panel of golden glass, with
// a raised lamp in the middle.
export function shieldShape(look, fine) {
  const crest = (k) => {
    const out = [[0, 1.06 * k, 0.12]], right = [];
    right.push([0.92 * k, 0.8 * k, 0.12], [0.92 * k, 0.05 * k, 0.3]);
    right.push([0.62 * k, -0.62 * k, 0.4], [0, -1.12 * k, 0.1]);
    // Anticlockwise from the top: the left side is the right side in a mirror.
    out.push(...right.slice(0, 3).map(([x, y, r]) => [-x, y, r]), right[3], ...right.slice(0, 3).reverse());
    return rounded(out, 0.12, fine ? 4 : 1);
  };
  const spine = [[0, 0.42], [0, -0.42]], parts = [], edge = crest(0.98), joint = fine ? 0.3 : 0.42;
  // A bright band outside, a deeper panel inside, a lit seam where they meet.
  parts.push(dress(cushion(edge, spine, 0.36, fine ? 3 : 1, 0, joint), look.color, GEM));
  parts.push(dress(cushion(edge, spine, 0.36, fine ? 4 : 1, joint, 1), look.deep, GEM));
  parts.push(dress(rail(crest(1.05), 0.1, 0.17, fine ? 8 : 4), GUN, DARK));
  if (fine) {
    const seam = edge.map(([x, y]) => { const [cx, cy] = nearest(spine, x, y); return [x + (cx - x) * joint, y + (cy - y) * joint]; });
    const z = 0.36 * Math.pow(Math.sin((joint * Math.PI) / 2), 0.75);
    for (const side of [z, -z]) parts.push(dress(rail(seam, 0.03, 0.03, 4, true, side), look.hot, LAMP));
  }
  // The lamp: a long six-sided stone set in a metal collar, front and back.
  const stone = [[0, 0.5], [-0.27, 0.2], [-0.27, -0.2], [0, -0.52], [0.27, -0.2], [0.27, 0.2]];
  parts.push(dress(cushion(rounded(stone, 0.05, fine ? 2 : 1), [[0, 0.12], [0, -0.12]], 0.52, fine ? 3 : 1), look.hot, [0.15, 0, 1.1]));
  if (fine) for (const z of [0.33, -0.33]) parts.push(dress(rail(stone, 0.06, 0.09, 5, true, z), look.metal, CHROME));
  return finish(parts);
}

// A dart, nose up the +Y axis: a bright metal needle with a lit body and four swept fins.
function dart(look, k, fine) {
  const turn = fine ? 14 : 6, lathe = (pts, color, surf) => dress(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r * k, y * k)), turn), color, surf);
  const parts = [
    lathe([[0.26, 0.32], [0.24, 0.52], [0.15, 0.86], [0.05, 1.12], [0, 1.18]], '#fff0f2', [0.12, 0.3, 0.6]),
    lathe([[0.15, -0.62], [0.24, -0.4], [0.27, 0], [0.26, 0.32]], look.color, GEM),
    lathe([[0, -0.86], [0.13, -0.78], [0.15, -0.62]], look.hot, LAMP),
  ];
  if (fine) parts.push(lathe([[0.28, 0.24], [0.31, 0.29], [0.31, 0.35], [0.27, 0.4]], look.hot, LAMP));
  const fin = rounded([[0.16, 0.02], [0.16, -0.62], [0.56, -0.98], [0.52, -0.46]].map(([x, y]) => [x * k, y * k]), 0.06 * k, fine ? 2 : 1).reverse();
  for (let i = 0; i < 4; i++) parts.push(dress(cushion(fin, [[0.24 * k, -0.34 * k], [0.46 * k, -0.66 * k]], 0.08 * k, fine ? 2 : 1).rotateY((i * Math.PI) / 2), look.color, [0.16, 0, 0.95]));
  return parts;
}

// Shot: the dart inside a diamond of red lacquer and dark metal.
export function shotShape(look, fine) {
  const r = 1.24, frame = rounded([[0, r], [-r, 0], [0, -r], [r, 0]], 0.24, fine ? 4 : 1), parts = dart(look, 0.8, fine);
  parts.push(dress(rail(frame, 0.13, 0.15, fine ? 8 : 4), look.color, [0.12, 0, 0.95]));
  parts.push(dress(rail(frame.map(([x, y]) => [x * 1.09, y * 1.09]), 0.07, 0.19, fine ? 6 : 4), GUN, DARK));
  if (fine) for (const z of [0.15, -0.15]) parts.push(dress(rail(frame, 0.024, 0.024, 4, true, z), look.hot, LAMP));
  return finish(parts);
}

// ---------- The holder ----------
// What a pickup sits in, like a stone in a ring: a small machined foot with a lit band, and
// three claws round the lower half of the glass. It turns by itself (see solid()). Only near
// ones have it: from far off it would muddle the shape.
export function holder(look, orb) {
  const foot = -orb - 0.2, turn = 18, parts = [];
  const lathe = (pts, color, surf) => dress(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, foot + y)), turn), color, surf, 1);
  parts.push(lathe([[0, -0.16], [0.2, -0.13], [0.44, 0.02], [0.5, 0.1]], GUN, DARK));
  parts.push(lathe([[0.5, 0.1], [0.53, 0.13], [0.53, 0.19], [0.5, 0.22]], look.color, LAMP));
  parts.push(lathe([[0.5, 0.22], [0.42, 0.28], [0.2, 0.24], [0, 0.23]], GUN, DARK));
  const n = 8, claw = [];
  for (let i = 0; i <= n; i++) { const a = -1.22 + (i / n) * 1.0, r = orb + 0.06; claw.push([Math.cos(a) * r, Math.sin(a) * r]); }
  for (let i = 0; i < 3; i++) {
    parts.push(dress(rail(claw, 0.05, 0.1, 6, false).rotateY((i * Math.PI * 2) / 3), STEEL, CHROME, 1));
    const [x, y] = claw[n];
    parts.push(dress(new THREE.SphereGeometry(0.075, 8, 6).translate(x, y, 0).rotateY((i * Math.PI * 2) / 3), look.color, LAMP, 1));
  }
  return parts;
}

function finish(parts) { return mergeGeometries(parts); }

// The bolt in flight: the same dart, twice the length, nose down the -Z axis.
export const boltShape = (look) => finish(dart(look, 1, true)).scale(1.5, 2.3, 1.5).rotateX(-Math.PI / 2);

// A splinter of glass, flat and pointed.
export function splinter() {
  const g = new THREE.OctahedronGeometry(1, 0).scale(0.55, 1, 0.16);
  g.computeVertexNormals();
  const n = g.attributes.position.count;
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.setAttribute('surf', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [0.12, 0.1, 1, 0]).flat(), 4));
  return g;
}

// Half a hoop of heavy metal with lamps let into it: the cuff that grips a slowed bike.
// Color is left white where the copy's own color should show.
export function cuffShape(radius) {
  const arc = (from, to, n, r) => Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [Math.cos(a) * r, Math.sin(a) * r]; });
  const parts = [];
  for (const half of [0, Math.PI]) {
    parts.push(dress(rail(arc(half + 0.24, half + Math.PI - 0.24, 12, radius), 0.07, 0.12, 6, false), '#4a4550', DARK));
    parts.push(dress(rail(arc(half + 0.4, half + Math.PI - 0.4, 12, radius + 0.06), 0.035, 0.04, 4, false), '#ffffff', LAMP));
    for (const end of [0.22, Math.PI - 0.22]) parts.push(dress(new THREE.SphereGeometry(0.095, 8, 6).translate(Math.cos(half + end) * radius, Math.sin(half + end) * radius, 0), '#ffffff', LAMP));
  }
  return finish(parts);
}

// ---------- The glass ball ----------
// A ball tiled like a football, mostly six-sided. Every corner knows the middle of its tile,
// how far in from the tile's edge it is (0 to 1), and a number for the tile, so the shader
// can draw the joints and send the tiles flying. `detail` 3 is 92 tiles.
export function shellGeometry(detail) {
  const ico = new THREE.IcosahedronGeometry(1, detail - 1), p = ico.attributes.position;
  const pos = [], nor = [], cell = [], tile = [], v = new THREE.Vector3();
  const at = (i) => new THREE.Vector3().fromBufferAttribute(p, i).normalize();
  const chance = (c) => { const s = Math.sin(c.x * 127.1 + c.y * 311.7 + c.z * 74.7) * 43758.5453; return s - Math.floor(s); };
  // Round it off so the same tile gets the same number from every triangle it is part of.
  const snap = (c) => new THREE.Vector3(...c.toArray().map((x) => Math.round(x * 1000) / 1000));
  for (let i = 0; i < p.count; i += 3) {
    const c = [at(i), at(i + 1), at(i + 2)], mid = c[0].clone().add(c[1]).add(c[2]).normalize();
    for (let k = 0; k < 3; k++) {
      const a = c[k], ab = a.clone().add(c[(k + 1) % 3]).normalize(), ca = a.clone().add(c[(k + 2) % 3]).normalize(), id = chance(snap(a));
      for (const [q, inside] of [[a, 1], [ab, 0], [mid, 0], [a, 1], [mid, 0], [ca, 0]]) {
        v.copy(q); pos.push(v.x, v.y, v.z); nor.push(v.x, v.y, v.z);
        cell.push(a.x, a.y, a.z); tile.push(inside, id);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('cell', new THREE.Float32BufferAttribute(cell, 3));
  g.setAttribute('tile', new THREE.Float32BufferAttribute(tile, 2));
  return g;
}
