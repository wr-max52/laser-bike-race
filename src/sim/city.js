// A city from a seed, for Open Street. Pure numbers with no rendering, like track.js.
//
// The city is a grid of roads of three widths (alleys, streets, thoroughfares) with the
// blocks between them cut into buildings. On top of the grid: a round centre with a
// monument where two thoroughfares cross, a diagonal avenue or two running out of it,
// whole blocks left open as plazas and parking lots, streets built over or closed off by
// barriers, and roadblocks part-way along some of the rest.
//
// Everything that can be hit is a `solid`: a convex outline or a circle, with a height and
// whether it wrecks (`wreck`) or only turns a bike aside. x is east, z is south.
import { STREET } from '../config.js';
import { mulberry32, range } from './rng.js';

const C = STREET.CITY;
const pick = (rand, lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const rect = (x0, z0, x1, z1) => [x0, z0, x1, z0, x1, z1, x0, z1];

// ---------- Outlines ----------
// An outline is [x0, z0, x1, z1, ...], corners in order. Keep the part where
// nx * x + nz * z >= d.
export function clip(poly, nx, nz, d) {
  const out = [], n = poly.length / 2;
  for (let i = 0; i < n; i++) {
    const ax = poly[i * 2], az = poly[i * 2 + 1], bx = poly[((i + 1) % n) * 2], bz = poly[((i + 1) % n) * 2 + 1];
    const da = nx * ax + nz * az - d, db = nx * bx + nz * bz - d;
    if (da >= 0) out.push(ax, az);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push(ax + (bx - ax) * t, az + (bz - az) * t); }
  }
  return out;
}
export function area(poly) {
  let a = 0;
  for (let i = 0, n = poly.length / 2; i < n; i++) { const j = (i + 1) % n; a += poly[i * 2] * poly[j * 2 + 1] - poly[j * 2] * poly[i * 2 + 1]; }
  return Math.abs(a) / 2;
}
const middle = (poly) => { let x = 0, z = 0; const n = poly.length / 2; for (let i = 0; i < n; i++) { x += poly[i * 2]; z += poly[i * 2 + 1]; } return [x / n, z / n]; };
// The nearest point of an outline to (x, z): { d, x, z, inside }. `d` is 0 inside.
const near = { d: 0, x: 0, z: 0, inside: false };
export function nearestOn(poly, x, z, out = near) {
  let best = Infinity, inside = true, sign = 0;
  const n = poly.length / 2;
  for (let i = 0; i < n; i++) {
    const ax = poly[i * 2], az = poly[i * 2 + 1], bx = poly[((i + 1) % n) * 2], bz = poly[((i + 1) % n) * 2 + 1];
    const ex = bx - ax, ez = bz - az, cross = ex * (z - az) - ez * (x - ax);
    if (cross !== 0) { if (sign === 0) sign = Math.sign(cross); else if (Math.sign(cross) !== sign) inside = false; }
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const px = ax + ex * t, pz = az + ez * t, d = (x - px) ** 2 + (z - pz) ** 2;
    if (d < best) { best = d; out.x = px; out.z = pz; }
  }
  out.inside = inside;
  out.d = Math.sqrt(best);
  return out;
}

// ---------- Roads ----------
// The lines of one direction: where each road's middle is and how wide it is.
function roadLines(rand) {
  const kinds = ['avenue'];
  let until = pick(rand, ...C.AVENUE_EVERY), span = 0;
  const sizes = [];
  while (span < C.SIZE) {
    const size = range(rand, ...C.BLOCK);
    sizes.push(size);
    const kind = --until <= 0 ? 'avenue' : rand() < C.ALLEY_SHARE ? 'alley' : 'street';
    if (kind === 'avenue') until = pick(rand, ...C.AVENUE_EVERY);
    kinds.push(kind);
    span += size + C.WIDTH[kind];
  }
  kinds[kinds.length - 1] = 'avenue';
  // The round centre needs two thoroughfares to cross near the middle.
  const mid = Math.round((kinds.length - 1) / 2);
  kinds[mid] = 'avenue';
  for (const k of [mid - 1, mid + 1]) if (kinds[k] === 'avenue' && k > 0 && k < kinds.length - 1) kinds[k] = 'street';
  const at = [0];
  for (let i = 1; i < kinds.length; i++) at.push(at[i - 1] + C.WIDTH[kinds[i - 1]] / 2 + sizes[i - 1] + C.WIDTH[kinds[i]] / 2);
  const shift = at[mid];
  return { n: kinds.length, mid, kinds, at: at.map((v) => v - shift), wide: kinds.map((k) => C.WIDTH[k]) };
}

export function buildCity(seed) {
  const rand = mulberry32((seed ^ 0x43e9b4a1) >>> 0);
  const X = roadLines(rand), Z = roadLines(rand);
  const nx = X.n, nz = Z.n;
  const lo = (L, i) => L.at[i] - L.wide[i] / 2, hi = (L, i) => L.at[i] + L.wide[i] / 2;
  const bounds = { x0: lo(X, 0), z0: lo(Z, 0), x1: hi(X, nx - 1), z1: hi(Z, nz - 1) };

  // Streets between crossings. h[j][i] runs along x on line j, from crossing i to i + 1;
  // v[i][j] runs along z on line i, from crossing j to j + 1. Each is 'open', 'closed'
  // (barriers at both ends) or 'built' (a building stands on it).
  const segs = [];
  const H = [], V = [];
  for (let j = 0; j < nz; j++) {
    H.push([]);
    for (let i = 0; i < nx - 1; i++) {
      const s = { dir: 'h', i, j, kind: Z.kinds[j], wide: Z.wide[j], state: 'open', x0: hi(X, i), x1: lo(X, i + 1), z0: lo(Z, j), z1: hi(Z, j), a: i + j * nx, b: i + 1 + j * nx };
      H[j].push(s); segs.push(s);
    }
  }
  for (let i = 0; i < nx; i++) {
    V.push([]);
    for (let j = 0; j < nz - 1; j++) {
      const s = { dir: 'v', i, j, kind: X.kinds[i], wide: X.wide[i], state: 'open', x0: lo(X, i), x1: hi(X, i), z0: hi(Z, j), z1: lo(Z, j + 1), a: i + j * nx, b: i + (j + 1) * nx };
      V[i].push(s); segs.push(s);
    }
  }
  const edge = (s) => (s.dir === 'h' ? s.j === 0 || s.j === nz - 1 : s.i === 0 || s.i === nx - 1);
  for (const s of segs) {
    s.len = s.dir === 'h' ? s.x1 - s.x0 : s.z1 - s.z0;
    if (s.kind === 'avenue' || edge(s)) continue;
    const r = rand();
    if (r < C.MERGED) s.state = 'built'; else if (r < C.MERGED + C.CLOSED) s.state = 'closed';
  }
  // Every crossing has to be reachable from every other: open streets again until it is.
  const reached = () => {
    const seen = new Uint8Array(nx * nz), todo = [0];
    seen[0] = 1;
    while (todo.length) { const k = todo.pop(); for (const s of segs) if (s.state === 'open' && (s.a === k || s.b === k)) { const o = s.a === k ? s.b : s.a; if (!seen[o]) { seen[o] = 1; todo.push(o); } } }
    return seen;
  };
  for (let guard = 0; guard < 200; guard++) {
    const seen = reached(), fix = segs.find((s) => s.state !== 'open' && seen[s.a] !== seen[s.b]);
    if (!fix) break;
    fix.state = 'open';
  }

  // ---------- The open places ----------
  const centre = { x: X.at[X.mid], z: Z.at[Z.mid], r: C.CIRCLE.RADIUS, monument: C.CIRCLE.MONUMENT };
  const diagonals = [];
  if (rand() < C.DIAGONAL.CHANCE) {
    const first = Math.PI / 4 + pick(rand, 0, 3) * Math.PI / 2 + range(rand, -0.16, 0.16);
    diagonals.push(first);
    if (rand() < C.DIAGONAL.SECOND) diagonals.push(first + (rand() < 0.5 ? Math.PI : Math.PI / 2 * (rand() < 0.5 ? 1 : -1)) + range(rand, -0.14, 0.14));
  }
  // Blocks: cell (i, j) lies between lines i, i + 1 and j, j + 1.
  const blocks = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    blocks.push({ i, j, x0: hi(X, i), z0: hi(Z, j), x1: lo(X, i + 1), z1: lo(Z, j + 1), kind: 'built' });
  }
  const blockAt = (i, j) => blocks[i + j * (nx - 1)];
  const byCentre = (b) => (b.i === X.mid || b.i === X.mid - 1) && (b.j === Z.mid || b.j === Z.mid - 1);
  const free = () => blocks.filter((b) => b.kind === 'built' && !byCentre(b) && b.i > 0 && b.j > 0 && b.i < nx - 2 && b.j < nz - 2);
  const take = (kind, count) => {
    for (let k = 0; k < count; k++) {
      // Not next to another open block, so the open places are spread about.
      const pool = free().filter((b) => ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dj]) => blockAt(b.i + di, b.j + dj)?.kind !== 'built'));
      if (!pool.length) return;
      pool[Math.floor(rand() * pool.length)].kind = kind;
    }
  };
  take('plaza', pick(rand, ...C.PLAZAS));
  take('parking', pick(rand, ...C.PARKING));

  // ---------- Buildings ----------
  const solids = [];
  const half = Math.min(bounds.x1 - bounds.x0, bounds.z1 - bounds.z0) / 2;
  const tallAt = (x, z, r = rand) => {
    const fall = Math.max(0.12, 1 - Math.hypot(x - centre.x, z - centre.z) / (half * 0.8));
    return C.TALL[0] + (C.TALL[1] - C.TALL[0]) * fall * (0.25 + 0.75 * r() ** 1.5);
  };
  // What the open places cut away from a lot: the diagonals part it in two, the round
  // centre takes a flat slice off the side that faces it.
  const carve = (poly) => {
    let parts = [poly];
    for (const a of diagonals) {
      const nxn = -Math.sin(a), nzn = Math.cos(a), ax = Math.cos(a), az = Math.sin(a), d0 = nxn * centre.x + nzn * centre.z, w = C.DIAGONAL.WIDTH / 2;
      const next = [];
      for (const p of parts) {
        // The avenue only runs outward from the centre, so lots behind it are left whole.
        const [mx, mz] = middle(p), along = (mx - centre.x) * ax + (mz - centre.z) * az;
        const reach = Math.sqrt(area(p));
        if (along < -reach) { next.push(p); continue; }
        next.push(...[clip(p, nxn, nzn, d0 + w), clip(p, -nxn, -nzn, -d0 + w)].filter((q) => q.length >= 6));
      }
      parts = next;
    }
    return parts.map((p) => {
      if (nearestOn(p, centre.x, centre.z).d >= centre.r) return p;
      const [mx, mz] = middle(p), d = Math.hypot(mx - centre.x, mz - centre.z) || 1, ux = (mx - centre.x) / d, uz = (mz - centre.z) / d;
      return clip(p, ux, uz, ux * centre.x + uz * centre.z + centre.r);
    }).filter((p) => p.length >= 6 && area(p) > 90);
  };
  const building = (poly, tall) => { for (const p of carve(poly)) { const [x, z] = middle(p); solids.push({ kind: 'building', poly: p, h: tall ?? tallAt(x, z), wreck: false }); } };
  // Cut a block into lots: split the long side until every piece is small enough.
  const lots = (x0, z0, x1, z1, out = []) => {
    const w = x1 - x0, d = z1 - z0, most = range(rand, ...C.LOT);
    if (Math.max(w, d) <= most) { out.push([x0, z0, x1, z1]); return out; }
    const t = range(rand, 0.38, 0.62);
    if (w >= d) { lots(x0, z0, x0 + w * t, z1, out); lots(x0 + w * t, z0, x1, z1, out); } else { lots(x0, z0, x1, z0 + d * t, out); lots(x0, z0 + d * t, x1, z1, out); }
    return out;
  };
  const places = []; // open ground worth drawing: { kind, x0, z0, x1, z1 } or { kind: 'circle', x, z, r }
  for (const b of blocks) {
    if (b.kind === 'plaza') {
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, inset = 11;
      places.push({ kind: 'plaza', x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1 });
      solids.push({ kind: 'fountain', x: cx, z: cz, r: C.FOUNTAIN, h: 3.2, wreck: false });
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) solids.push({ kind: 'planter', x: sx > 0 ? b.x1 - inset : b.x0 + inset, z: sz > 0 ? b.z1 - inset : b.z0 + inset, r: 2.4, h: 5, wreck: false });
    } else if (b.kind === 'parking') {
      places.push({ kind: 'parking', x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1 });
      // Rows of bays across the short side, with lanes between; a few cars are in.
      const along = b.x1 - b.x0 >= b.z1 - b.z0, len = along ? b.x1 - b.x0 : b.z1 - b.z0, deep = along ? b.z1 - b.z0 : b.x1 - b.x0;
      b.rows = [];
      for (let r = 14; r < deep - 10; r += 19) {
        b.rows.push(r);
        for (let p = 9; p < len - 9; p += 3) {
          if (rand() > 0.16) continue;
          for (const side of [-1, 1]) {
            if (rand() < 0.45) continue;
            const c = r + side * 2.7, u0 = p - 1, u1 = p + 1, v0 = c - 2.3, v1 = c + 2.3;
            solids.push({ kind: 'car', poly: along ? rect(b.x0 + u0, b.z0 + v0, b.x0 + u1, b.z0 + v1) : rect(b.x0 + v0, b.z0 + u0, b.x0 + v1, b.z0 + u1), h: 1.5, wreck: false, hue: Math.floor(rand() * 6) });
          }
        }
      }
      b.along = along;
      for (const [fx, fz] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) solids.push({ kind: 'mast', x: b.x0 + (b.x1 - b.x0) * fx, z: b.z0 + (b.z1 - b.z0) * fz, r: 0.9, h: 14, wreck: false });
    } else {
      let gaps = 0;
      for (const [x0, z0, x1, z1] of lots(b.x0, b.z0, b.x1, b.z1)) {
        const onEdge = x0 === b.x0 || z0 === b.z0 || x1 === b.x1 || z1 === b.z1;
        if (onEdge && !gaps && !byCentre(b) && rand() < C.GAP) { gaps++; places.push({ kind: 'court', x0, z0, x1, z1 }); continue; }
        building(rect(x0, z0, x1, z1));
      }
    }
  }
  // A street that was built over is one more building, as tall as its neighbours.
  for (const s of segs) if (s.state === 'built') building(rect(s.x0, s.z0, s.x1, s.z1));
  // The wall of buildings round the outside.
  const rim = C.RIM, B = bounds;
  for (const [x0, z0, x1, z1] of [[B.x0 - rim, B.z0 - rim, B.x1 + rim, B.z0], [B.x0 - rim, B.z1, B.x1 + rim, B.z1 + rim], [B.x0 - rim, B.z0, B.x0, B.z1], [B.x1, B.z0, B.x1 + rim, B.z1]]) {
    for (const [a, b, c, d] of lots(x0, z0, x1, z1)) solids.push({ kind: 'building', poly: rect(a, b, c, d), h: range(rand, 26, 80), wreck: false, rim: true });
  }
  solids.push({ kind: 'monument', x: centre.x, z: centre.z, r: centre.monument, h: 58, wreck: false });
  places.push({ kind: 'circle', x: centre.x, z: centre.z, r: centre.r });

  // ---------- Things in the road ----------
  // The stretch the player starts on is left alone.
  const south = V[X.mid].filter((s) => s.j >= Z.mid).find((s) => s.z0 > centre.z + centre.r + 60) || V[X.mid][V[X.mid].length - 1];
  for (const s of segs) {
    const h = s.dir === 'h';
    if (s.state === 'closed') {
      // A barrier across each end, set a little way in from the crossing.
      for (const end of [0, 1]) {
        const at = (h ? (end ? s.x1 : s.x0) : (end ? s.z1 : s.z0)) + (end ? -3 : 3);
        solids.push({ kind: 'barrier', poly: h ? rect(at - 0.9, s.z0, at + 0.9, s.z1) : rect(s.x0, at - 0.9, s.x1, at + 0.9), h: 3.4, wreck: false, across: h ? 'z' : 'x' });
      }
    } else if (s.state === 'open' && s !== south && !edge(s) && s.len > 84 && rand() < C.ROADBLOCKS) {
      const cover = s.wide * range(rand, ...C.BLOCK_COVER), at = (h ? s.x0 : s.z0) + s.len * range(rand, 0.32, 0.68), left = rand() < 0.5, deep = range(rand, 2.2, 4);
      const c0 = h ? s.z0 : s.x0, c1 = h ? s.z1 : s.x1, u0 = left ? c0 : c1 - cover, u1 = left ? c0 + cover : c1;
      solids.push({ kind: 'roadblock', poly: h ? rect(at - deep / 2, u0, at + deep / 2, u1) : rect(u0, at - deep / 2, u1, at + deep / 2), h: 2.4, wreck: true, across: h ? 'z' : 'x' });
    }
  }
  // A diagonal may run through any of the above: it is kept clear.
  const onDiagonal = (x, z, room) => diagonals.some((a) => {
    const dx = x - centre.x, dz = z - centre.z, along = dx * Math.cos(a) + dz * Math.sin(a);
    return along > 0 && Math.abs(-dx * Math.sin(a) + dz * Math.cos(a)) < C.DIAGONAL.WIDTH / 2 + room;
  });
  for (let k = solids.length - 1; k >= 0; k--) {
    const o = solids[k];
    if (o.kind === 'building' || o.kind === 'monument') continue;
    const [x, z] = o.poly ? middle(o.poly) : [o.x, o.z], r = o.poly ? Math.sqrt(area(o.poly)) : o.r;
    if (onDiagonal(x, z, r) || (o.kind !== 'fountain' && Math.hypot(x - centre.x, z - centre.z) < centre.r + r)) solids.splice(k, 1);
  }

  // ---------- Finding things ----------
  for (const o of solids) {
    if (o.poly) {
      o.x0 = o.z0 = Infinity; o.x1 = o.z1 = -Infinity;
      for (let k = 0; k < o.poly.length; k += 2) { o.x0 = Math.min(o.x0, o.poly[k]); o.x1 = Math.max(o.x1, o.poly[k]); o.z0 = Math.min(o.z0, o.poly[k + 1]); o.z1 = Math.max(o.z1, o.poly[k + 1]); }
    } else { o.x0 = o.x - o.r; o.x1 = o.x + o.r; o.z0 = o.z - o.r; o.z1 = o.z + o.r; }
  }
  const ox = B.x0 - rim, oz = B.z0 - rim, wide = B.x1 - B.x0 + rim * 2, deep = B.z1 - B.z0 + rim * 2;
  // The map: one byte a square. 0 open road, 1 something solid, 2 something that wrecks.
  const cw = Math.ceil(wide / C.CELL), ch = Math.ceil(deep / C.CELL), map = new Uint8Array(cw * ch);
  // The index: which solids reach into each bigger square.
  const bw = Math.ceil(wide / C.BUCKET), bh = Math.ceil(deep / C.BUCKET), buckets = Array.from({ length: bw * bh }, () => []);
  solids.forEach((o, k) => {
    for (let bz = Math.max(0, Math.floor((o.z0 - oz) / C.BUCKET)); bz <= Math.min(bh - 1, Math.floor((o.z1 - oz) / C.BUCKET)); bz++) for (let bx = Math.max(0, Math.floor((o.x0 - ox) / C.BUCKET)); bx <= Math.min(bw - 1, Math.floor((o.x1 - ox) / C.BUCKET)); bx++) buckets[bx + bz * bw].push(k);
    const mark = o.wreck ? 2 : 1, boxy = o.poly && o.poly.length === 8 && o.poly[1] === o.poly[3] && o.poly[0] === o.poly[6] && o.poly[2] === o.poly[4] && o.poly[5] === o.poly[7];
    for (let cz = Math.max(0, Math.floor((o.z0 - oz) / C.CELL)); cz <= Math.min(ch - 1, Math.floor((o.z1 - oz) / C.CELL)); cz++) for (let cx = Math.max(0, Math.floor((o.x0 - ox) / C.CELL)); cx <= Math.min(cw - 1, Math.floor((o.x1 - ox) / C.CELL)); cx++) {
      const x = ox + (cx + 0.5) * C.CELL, z = oz + (cz + 0.5) * C.CELL;
      if (boxy || (o.poly ? nearestOn(o.poly, x, z).inside : (x - o.x) ** 2 + (z - o.z) ** 2 <= o.r * o.r)) map[cx + cz * cw] = mark;
    }
  });

  const city = {
    seed, bounds, X, Z, nx, nz, segs, blocks, places, solids, centre, diagonals,
    grid: { x: ox, z: oz, cell: C.CELL, w: cw, h: ch, map },
    index: { x: ox, z: oz, cell: C.BUCKET, w: bw, h: bh, buckets },
  };

  // The player starts on the thoroughfare south of the centre, riding toward it.
  city.start = { x: centre.x, z: Math.min((south.z0 + south.z1) / 2, B.z1 - 20), a: -Math.PI / 2 };
  // Which squares of road can be ridden to from there. A court behind a street that was
  // built over, or the road between two barriers, cannot: nothing is ever put in those.
  const reach = (city.grid.reach = new Uint8Array(cw * ch)), todo = [Math.floor((city.start.x - ox) / C.CELL) + Math.floor((city.start.z - oz) / C.CELL) * cw];
  reach[todo[0]] = 1;
  while (todo.length) {
    const k = todo.pop(), cx = k % cw;
    if (cx + 1 < cw && !reach[k + 1] && !map[k + 1]) { reach[k + 1] = 1; todo.push(k + 1); }
    if (cx > 0 && !reach[k - 1] && !map[k - 1]) { reach[k - 1] = 1; todo.push(k - 1); }
    if (k + cw < reach.length && !reach[k + cw] && !map[k + cw]) { reach[k + cw] = 1; todo.push(k + cw); }
    if (k >= cw && !reach[k - cw] && !map[k - cw]) { reach[k - cw] = 1; todo.push(k - cw); }
  }

  // ---------- Where things start ----------
  // Spots to spawn at: the middle of every open street, facing either way along it.
  city.spots = [];
  for (const s of segs) {
    if (s.state !== 'open') continue;
    const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2;
    if (clearAt(city, x, z, 5) && reachAt(city, x, z)) city.spots.push({ x, z, a: s.dir === 'h' ? 0 : Math.PI / 2, wide: s.wide });
  }
  // Pickups: boosts in threes down the middle of thoroughfares and round the centre,
  // shields in the quiet places: alleys, plazas, parking lots and courts.
  const pickups = [];
  const put = (kind, x, z) => { if (clearAt(city, x, z, 3) && reachAt(city, x, z)) pickups.push({ kind, x, z }); };
  for (const s of segs) {
    if (s.state !== 'open' || s.len < 70) continue;
    const h = s.dir === 'h', cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    if (s.kind === 'avenue' && rand() < 0.45) for (const k of [-1, 0, 1]) put('boost', cx + (h ? k * 12 : 0), cz + (h ? 0 : k * 12));
    else if (s.kind === 'alley' && rand() < 0.5) put('shield', cx, cz);
    else if (s.kind === 'street' && rand() < 0.16) put(rand() < 0.7 ? 'boost' : 'shield', cx + (h ? 0 : range(rand, -4, 4)), cz + (h ? range(rand, -4, 4) : 0));
  }
  for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2, r = (centre.r + centre.monument) / 2 + 4; put('boost', centre.x + Math.cos(a) * r, centre.z + Math.sin(a) * r); }
  for (const p of places) {
    if (p.kind === 'plaza') for (const [fx, fz] of [[0.5, 0.2], [0.5, 0.8], [0.2, 0.5], [0.8, 0.5]]) put(fx === 0.5 ? 'shield' : 'boost', p.x0 + (p.x1 - p.x0) * fx, p.z0 + (p.z1 - p.z0) * fz);
    if (p.kind === 'parking') { put('shield', (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2); put('boost', p.x0 + (p.x1 - p.x0) * 0.5, p.z0 + 5); }
    if (p.kind === 'court') put('shield', (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2);
  }
  city.pickups = pickups;
  return city;
}

// ---------- Questions the ride asks ----------
// What is at (x, z) on the map: 0 open, 1 solid, 2 something that wrecks. Off the map is solid.
export function mapAt(city, x, z) {
  const g = city.grid, cx = Math.floor((x - g.x) / g.cell), cz = Math.floor((z - g.z) / g.cell);
  return cx < 0 || cz < 0 || cx >= g.w || cz >= g.h ? 1 : g.map[cx + cz * g.w];
}
// Can (x, z) be ridden to from the start?
export function reachAt(city, x, z) {
  const g = city.grid, cx = Math.floor((x - g.x) / g.cell), cz = Math.floor((z - g.z) / g.cell);
  return cx >= 0 && cz >= 0 && cx < g.w && cz < g.h && g.reach[cx + cz * g.w] === 1;
}
// Is there nothing within `room` meters of (x, z)? Read off the map, so good to a square.
export function clearAt(city, x, z, room = 2) {
  const c = city.grid.cell;
  for (let dz = -room; dz <= room; dz += c) for (let dx = -room; dx <= room; dx += c) if (mapAt(city, x + dx, z + dz)) return false;
  return true;
}
// How far can be seen from (x, z) along heading `a`, up to `far`, and what stops it
// (0 for nothing). Steps a square of the map at a time.
const sight = { d: 0, hit: 0 };
export function look(city, x, z, a, far, out = sight) {
  const step = city.grid.cell, dx = Math.cos(a) * step, dz = Math.sin(a) * step;
  out.hit = 0;
  for (let d = step; d <= far; d += step) {
    x += dx; z += dz;
    const m = mapAt(city, x, z);
    if (m) { out.d = d - step; out.hit = m; return out; }
  }
  out.d = far;
  return out;
}
// Can (x0, z0) see (x1, z1)? Only buildings and the like are in the way.
export function sees(city, x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0);
  if (d < 1e-6) return true;
  return look(city, x0, z0, Math.atan2(z1 - z0, x1 - x0), d).d >= d - city.grid.cell * 2;
}
// The solid that a circle of radius r at (x, z) is touching most deeply, or null. Anything
// no taller than `over` is passed over (a bike in the air clears it). On a
// hit, `out` says how far to push it out (`push`), which way (`nx`, `nz`) and what it hit.
const touch = { solid: null, push: 0, nx: 0, nz: 0 }, np = { d: 0, x: 0, z: 0, inside: false };
export function touching(city, x, z, r, over = 0, out = touch) {
  const ix = city.index, bx = Math.floor((x - ix.x) / ix.cell), bz = Math.floor((z - ix.z) / ix.cell);
  out.solid = null; out.push = 0;
  if (bx < 0 || bz < 0 || bx >= ix.w || bz >= ix.h) return out;
  for (const k of ix.buckets[bx + bz * ix.w]) {
    const o = city.solids[k];
    if (o.h <= over || x < o.x0 - r || x > o.x1 + r || z < o.z0 - r || z > o.z1 + r) continue;
    let push, ux, uz;
    if (o.poly) {
      nearestOn(o.poly, x, z, np);
      if (!np.inside && np.d >= r) continue;
      const d = np.d || 1e-6;
      // Inside, the way out is through the nearest side; outside, straight away from it.
      ux = (x - np.x) / d * (np.inside ? -1 : 1); uz = (z - np.z) / d * (np.inside ? -1 : 1);
      push = np.inside ? np.d + r : r - np.d;
    } else {
      const d = Math.hypot(x - o.x, z - o.z) || 1e-6;
      if (d >= o.r + r) continue;
      ux = (x - o.x) / d; uz = (z - o.z) / d; push = o.r + r - d;
    }
    if (push > out.push) { out.solid = o; out.push = push; out.nx = ux; out.nz = uz; }
  }
  return out;
}
