// The track itself: a decked halfpipe with a ribbed hull underneath, ring gates,
// holo-signs overhead and roadblocks. Its paint, sky, roadside scenery and roadblock
// shapes come from the current theme (see themes.js, sky.js, roadside.js and blocks.js).
import * as THREE from 'three';
import { RACE, TRACK, FINISH, SPLIT, LOOK } from '../config.js';
import { frameAt, newFrame, surfacePoint, splitAt, splitShape, wallAngle } from '../sim/track.js';
import { signTexture } from './textures.js';
import { COMMON_SIGNS } from './themes.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildSky } from './sky.js';
import { buildProps } from './roadside.js';
import { neon, disposeMaterial } from './materials.js';
import { roadMaterial, wear } from './decks.js';
import { sweep, hoop, block, structure, hullMaterial } from './trackkit.js';
import { roadblock, blockMaterial, BLOCK_SHEET } from './blocks.js';
import { lighter, addLevels, pickLevel, ORDER } from './detail.js';
import { mulberry32 } from '../sim/rng.js';
import { blockShift } from '../sim/race.js';

const ACROSS = 40;
const SHIFT = [0.25, 0.75, 0, 0.5]; // where each road tile across the pipe starts, in tiles
const tmpF = newFrame();
const tmpP = [0, 0, 0], tmpN = [0, 0, 0];

// Orientation at (s, th): x = across the pipe, y = inward normal, z = backwards.
const tmpM = new THREE.Matrix4(), tmpM2 = new THREE.Matrix4();
const axisX = new THREE.Vector3(), axisY = new THREE.Vector3(), axisZ = new THREE.Vector3();

export function basisAt(track, s, th, h, outPos, outQuat) {
  const f = frameAt(track, s, tmpF);
  surfacePoint(track, f, th, h, tmpP, tmpN);
  outPos.set(tmpP[0], tmpP[1], tmpP[2]);
  if (outQuat) {
    const a = wallAngle(track, f.split, th);
    const c = Math.cos(a), sn = Math.sin(a);
    axisX.set(sn * f.u[0] + c * f.r[0], sn * f.u[1] + c * f.r[1], sn * f.u[2] + c * f.r[2]);
    axisY.set(tmpN[0], tmpN[1], tmpN[2]);
    axisZ.set(-f.t[0], -f.t[1], -f.t[2]);
    outQuat.setFromRotationMatrix(tmpM.makeBasis(axisX, axisY, axisZ));
  }
  return tmpN;
}

// One stretch of the pipe, from track sample i0 to i1. Besides the usual, each corner says
// which way the road runs (`along`), how near it is to a lip (`lip`, 0 in the middle to 1)
// and its angle round the pipe, which the road's material uses for its bumps and for the light the rails throw on it.
// `tile` is how many deck tiles fit across the pipe and how many meters one runs.
function pipeGeometry(track, tints, i0, i1, [across, along] = [8, 7]) {
  const { thMax } = track;
  const rows = i1 - i0 + 1;
  // Every column where one tile meets the next is doubled, with no deck between the two.
  // Each tile across the pipe can then start at its own place along the road, so that
  // their marks don't line up in rows; and the middle pair can part in a split.
  const HALF = ACROSS / 2, WIDE = ACROSS / across;
  const stride = ACROSS + across;
  const pos = new Float32Array(rows * stride * 3);
  const nor = new Float32Array(rows * stride * 3);
  const uv = new Float32Array(rows * stride * 2);
  const col = new Float32Array(rows * stride * 3);
  const along3 = new Float32Array(rows * stride * 3), lip = new Float32Array(rows * stride * 2);
  const f = newFrame();
  const p = [0, 0, 0], nn = [0, 0, 0];
  const lo = new THREE.Color(tints[0]), hi = new THREE.Color(tints[1]), c = new THREE.Color();
  for (let i = 0; i < rows; i++) {
    const s = (i0 + i) * TRACK.STEP;
    frameAt(track, s, f);
    for (let jj = 0; jj < stride; jj++) {
      const tile = Math.min(across - 1, Math.floor(jj / (WIDE + 1))), j = jj - tile;
      const th = j === HALF ? (tile < across / 2 ? -1e-6 : 1e-6) : -thMax + (2 * thMax * j) / ACROSS;
      surfacePoint(track, f, th, 0, p, nn);
      const k = i * stride + jj;
      pos.set(p, k * 3);
      // Pointing out of the pipe: right for the hull, and the deck's material, which draws
      // the other side of the same mesh, turns them round.
      nor[k * 3] = -nn[0]; nor[k * 3 + 1] = -nn[1]; nor[k * 3 + 2] = -nn[2];
      uv[k * 2] = (j / ACROSS) * across;
      uv[k * 2 + 1] = s / along + SHIFT[tile % SHIFT.length];
      along3.set(f.t, k * 3);
      lip[k * 2] = Math.abs(th) / thMax;
      lip[k * 2 + 1] = wallAngle(track, f.split, th);
      c.copy(lo).lerp(hi, Math.pow(lip[k * 2], 1.5)).multiplyScalar(wear(s, th / thMax));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
  }
  const idx = new Uint16Array((rows - 1) * ACROSS * 6);
  let q = 0;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < stride - 1; j++) {
      if (j % (WIDE + 1) === WIDE) continue;
      const a = i * stride + j, b = a + 1, d = a + stride, e = d + 1;
      idx[q++] = a; idx[q++] = d; idx[q++] = b;
      idx[q++] = b; idx[q++] = d; idx[q++] = e;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('along', new THREE.BufferAttribute(along3, 3));
  g.setAttribute('lip', new THREE.BufferAttribute(lip, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  // From further off, every other point each way will do. The seams between tiles stay.
  const cols = [], far = [];
  for (let j = 0; j < stride; j++) if ((j % (WIDE + 1)) % 2 === 0 || j % (WIDE + 1) === WIDE) cols.push(j);
  for (let i = 0; i < rows - 1; i += 2) for (let k = 0; k < cols.length - 1; k++) {
    if (cols[k] % (WIDE + 1) === WIDE) continue;
    const next = Math.min(rows - 1, i + 2), a = i * stride + cols[k], b = i * stride + cols[k + 1], d = next * stride + cols[k], e = next * stride + cols[k + 1];
    far.push(a, d, b, b, d, e);
  }
  addLevels(g, [{ cell: LOOK.DETAIL.TRACK, index: far }]);
  // Some places all over it, and the way out of the pipe at each: see pickSide.
  const faces = [];
  for (let i = 0; i < rows; i += 4) for (let j = 0; j < stride; j += WIDE) {
    const k = (i * stride + j) * 3, x = nor[k], y = nor[k + 1], z = nor[k + 2];
    faces.push(x, y, z, x * pos[k] + y * pos[k + 1] + z * pos[k + 2]);
  }
  g.userData.faces = new Float32Array(faces);
  return g;
}
// The road and the hull are the two sides of one sheet. For a mesh's onBeforeRender: leaves
// out the one that is turned away from the camera all over, as the hull is while you ride
// inside it. `out` is 1 for the hull and -1 for the road.
const eye = new THREE.Vector3();
const pickSide = (out) => function (renderer, scene, camera, geometry) {
  pickLevel.call(this, renderer, scene, camera, geometry);
  eye.setFromMatrixPosition(camera.matrixWorld);
  const { faces } = geometry.userData;
  for (let i = 0; i < faces.length; i += 4) if ((faces[i] * eye.x + faces[i + 1] * eye.y + faces[i + 2] * eye.z - faces[i + 3]) * out > -0.7) return;
  geometry.setDrawRange(0, 0);
};

// The places a rail along the track passes through, for `sweep`: at angle `th`, x points
// off the edge of the deck and y into the pipe. `off` is 1 when "off the edge" is up the
// wall (a lip) and -1 when it is toward the middle (the ridge of a split); `size` may
// shrink the rail where the pipe is only starting to part.
const EDGE_STEP = 2; // track samples between them: bends are gentle enough
function edgeStations(track, th, i0, i1, off = 1, size = null) {
  const f = newFrame(), p = [0, 0, 0], nn = [0, 0, 0], out = [];
  const sg = (th >= 0 ? 1 : -1) * off;
  for (let i = i0; i <= i1; i = i === i1 ? i + 1 : Math.min(i1, i + EDGE_STEP)) {
    frameAt(track, i * TRACK.STEP, f);
    surfacePoint(track, f, th, 0, p, nn);
    const a = wallAngle(track, f.split, th), sn = Math.sin(a), c = Math.cos(a);
    out.push({ o: [...p], x: f.u.map((u, k) => sg * (sn * u + c * f.r[k])), y: [...nn], u: i * TRACK.STEP, k: size ? size(f.split) : 1 });
  }
  return out;
}
// How far the ridge between the two halves of a split has risen, 0 to 1.
const risen = (k) => Math.min(1, k / SPLIT.MARGIN_BY);

// The lip barrier, seen from its end: x off the deck, y into the pipe. A striped kerb, a
// sloping face with the lit strip set in it, a rounded top, and armor down the outside.
const LIP = [
  { band: 'panel', pts: [[-0.5, -0.02], [-0.3, -0.62], [0.25, -0.86], [0.62, -0.6], [0.66, 0.05]] },
  { band: 'trim', pts: [[0.66, 0.05], [0.6, 0.36], [0.4, 0.56], [0.1, 0.6]] },
  { band: 'dark', pts: [[0.1, 0.6], [-0.18, 0.1]] },
  { band: 'kerb', pts: [[-0.18, 0.1], [-0.3, 0.075], [-0.78, 0.055]] },
];
const LIP_LIGHT = [[0.065, 0.575], [-0.135, 0.21]], LIP_CAP = [[0.34, 0.6], [0.24, 0.615]];
// The rail along the ridge of a split: slimmer, since the two stand back to back.
const RIDGE = [
  { band: 'dark', pts: [[0.1, -0.3], [0.1, 0.4]] },
  { band: 'trim', pts: [[0.1, 0.4], [0.05, SPLIT.RAIL + 0.04], [-0.08, SPLIT.RAIL + 0.04]] },
  { band: 'dark', pts: [[-0.08, SPLIT.RAIL + 0.04], [-0.3, 0.05]] },
  { band: 'kerb', pts: [[-0.3, 0.06], [-0.58, 0.05]] },
];
const RIDGE_LIGHT = [[-0.085, SPLIT.RAIL + 0.03], [-0.28, 0.1]], GUIDE_FLAT = [[0, 0.045], [-0.07, 0.045]];

// A glowing ribbon between two points of a rail's outline, held just clear of the rail.
function ribbon(stations, [a, b], flat = null) {
  const pos = [], idx = [];
  stations.forEach((st, i) => {
    const t = flat ? st.k : 1;
    for (const [p, q] of [[a, flat?.[0]], [b, flat?.[1]]]) {
      const x = q ? q[0] + (p[0] - q[0]) * t : p[0], y = q ? q[1] + (p[1] - q[1]) * t : p[1];
      for (let k = 0; k < 3; k++) pos.push(st.o[k] + st.x[k] * (x - 0.02 * t) + st.y[k] * (y + 0.012));
    }
    if (i) { const n = i * 2; idx.push(n - 2, n, n - 1, n - 1, n, n + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// Two stacked chevrons painted on the deck just inside a lip, pointing at it.
function chevronGeometry(track, s, side) {
  const p = [0, 0, 0], nn = [0, 0, 0], f = newFrame();
  const verts = [], idx = [];
  const put = (ds, dth) => {
    frameAt(track, s + ds, f);
    surfacePoint(track, f, side * (track.thMax - dth), 0, p, nn);
    verts.push(p[0] + nn[0] * 0.07, p[1] + nn[1] * 0.07, p[2] + nn[2] * 0.07);
  };
  // dth is how far below the lip, in radians (the pipe's radius makes 0.1 about 1 m).
  for (const base of [0.06, 0.2]) {
    for (const leg of [-1, 1]) {
      const a = verts.length / 3;
      put(0, base); put(0, base + 0.045); put(leg * 1.7, base + 0.13); put(leg * 1.7, base + 0.175);
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
  g.setIndex(idx);
  return g;
}

// Unlit glowing parts are merged into one mesh per stretch of track and told apart by
// vertex color, so a whole stretch of rails, beacons and gate neon is a single draw.
function painted(geo, color) {
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// Ribs hug the outside of the hull: a flanged beam (x is out from the pipe, y along it).
const RIB = [
  { band: 'dark', pts: [[0.04, -0.62], [0.3, -0.62]] },
  { band: 'trim', pts: [[0.3, -0.62], [0.42, -0.5], [0.46, -0.26]] },
  { band: 'dark', pts: [[0.46, -0.26], [0.86, -0.26]] },
  { band: 'trim', pts: [[0.86, -0.26], [1.0, -0.42], [1.08, -0.34], [1.08, -0.1]] },
  { band: 'lamp', pts: [[1.08, -0.1], [1.08, 0.1]] },
  { band: 'trim', pts: [[1.08, 0.1], [1.08, 0.34], [1.0, 0.42], [0.86, 0.26]] },
  { band: 'dark', pts: [[0.86, 0.26], [0.46, 0.26]] },
  { band: 'trim', pts: [[0.46, 0.26], [0.42, 0.5], [0.3, 0.62]] },
  { band: 'dark', pts: [[0.3, 0.62], [0.04, 0.62]] },
];
// Ring gates: a deep hoop with paneled sides and a bevel, where its light sits, turned to
// the riders both coming and going.
const GATE = [
  { band: 'panel', pts: [[2.55, -0.75], [2.55, 0.75]] },
  { band: 'trim', pts: [[2.55, 0.75], [2.42, 0.96], [2.2, 1.04]] },
  { band: 'face', pts: [[2.2, 1.04], [1.45, 1.0]] },
  { band: 'dark', pts: [[1.45, 1.0], [0.98, 0.5]] },
  { band: 'trim', pts: [[0.98, 0.5], [0.9, 0.3], [0.9, -0.3], [0.98, -0.5]] },
  { band: 'dark', pts: [[0.98, -0.5], [1.45, -1.0]] },
  { band: 'face', pts: [[1.45, -1.0], [2.2, -1.04]] },
  { band: 'trim', pts: [[2.2, -1.04], [2.42, -0.96], [2.55, -0.75]] },
];
const lights = (...lines) => lines.map((pts) => ({ band: 'white', pts }));
const GATE_LIGHT = lights([[1.36, 0.93], [1.05, 0.6]], [[1.05, -0.6], [1.36, -0.93]], [[2.33, 1.03], [2.24, 1.06]]);
// The finish: slimmer hoops, more light.
const ARCH = [
  { band: 'panel', pts: [[1.7, -0.4], [1.7, 0.4]] },
  { band: 'trim', pts: [[1.7, 0.4], [1.5, 0.6]] },
  { band: 'dark', pts: [[1.5, 0.6], [0.9, 0.42]] },
  { band: 'trim', pts: [[0.9, 0.42], [0.82, 0], [0.9, -0.42]] },
  { band: 'dark', pts: [[0.9, -0.42], [1.5, -0.6]] },
  { band: 'trim', pts: [[1.5, -0.6], [1.7, -0.4]] },
];
const ARCH_LIGHT = lights([[1.44, 0.6], [0.98, 0.46]], [[0.98, -0.46], [1.44, -0.6]]);

// Many shapes as one mesh, with the lighter version of each for when it is far away. A shape
// that is used over and over brings its own (`light`), worked out once.
const light = (geo, cells = LOOK.DETAIL.FRAME) => { geo.userData.lighter = cells.map((cell) => lighter(geo, cell, false)); return geo; };
function merged(list, cells) {
  const all = list.map((g) => g.userData.lighter ?? light(g, cells).userData.lighter);
  return addLevels(mergeGeometries(list), cells.map((cell, n) => {
    const index = [];
    let from = 0;
    list.forEach((g, k) => { for (const i of all[k][n]) index.push(i + from); from += g.attributes.position.count; });
    return { cell, index };
  }));
}

// The track is built in stretches this many samples long. Stretches further away than
// the fog reaches are not drawn at all.
const CHUNK = 32;
const RIB_GAP = 40;

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.theme = null;
    this.sky = null;
  }

  // Switches circuit: new sky, new paint. The track is rebuilt by the next build().
  setTheme(theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    if (this.sky) {
      this.sky.group.traverse((o) => {
        if (!o.isSprite) o.geometry?.dispose();
        disposeMaterial(o.material);
      });
      this.scene.remove(this.sky.group);
    }
    this.sky = buildSky(theme);
    this.scene.add(this.sky.group);
    this.drawSigns();
  }

  // Called again once the display fonts have loaded, so the signs use them.
  drawSigns() {
    if (!this.theme) return;
    for (const t of [...(this.signs || []), this.startSign, this.finishSign, this.finishAhead, this.splitSign]) t?.dispose();
    this.signs = [...this.theme.signs, ...COMMON_SIGNS].map(([t, sub, col]) => signTexture(t, sub, col));
    this.startSign = signTexture('START GRID', 'LASER WALLS ARM AT 3s', '#ffffff');
    this.finishSign = signTexture('FINISH', `FIRST ACROSS +${(this.bonus ?? FINISH.BONUS).toLocaleString('en-US')}`, '#ffd84a');
    this.splitSign = signTexture('SPLIT AHEAD', 'TWO ROUTES, THE SAME: PICK A SIDE', '#7dffea');
    this.finishAhead = signTexture('FINISH 500 M', 'FIRST ACROSS TAKES THE BONUS', '#ffd84a');
  }

  // `from`/`to` limit the build to a stretch of track (the track picker's pictures only
  // need a few hundred meters of it).
  build(race, { from = 0, to = Infinity } = {}) {
    this.dispose();
    // The finish sign shows the bonus at this race's bet.
    if (this.bonus !== race.bet.bonus) { this.bonus = race.bet.bonus; this.drawSigns(); }
    const { track } = race;
    const theme = this.theme;
    const R = track.radius;
    const g = (this.group = new THREE.Group());
    const f = newFrame();
    const frameMatrix = (s, m) => {
      frameAt(track, s, f);
      return m.makeBasis(new THREE.Vector3(...f.r), new THREE.Vector3(...f.u), new THREE.Vector3(-f.t[0], -f.t[1], -f.t[2]))
        .setPosition(f.p[0], f.p[1], f.p[2]);
    };
    const m = new THREE.Matrix4(), local = new THREE.Matrix4();
    // Where a rib or a gate goes at distance s: one around the whole pipe, or in a
    // split one around each half, scaled down to fit. None while the pipe is parting.
    const stations = (s) => {
      const k = splitAt(track, s);
      if (k <= 0) return [frameMatrix(s, new THREE.Matrix4())];
      if (k < 0.999) return [];
      const { rho, x } = splitShape(track, k), sc = rho / R;
      return [-1, 1].map((side) => {
        frameAt(track, s, f);
        const at = f.p.map((v, i) => v - (R - rho) * f.u[i] + side * x * f.r[i]);
        return new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.r).multiplyScalar(sc), new THREE.Vector3(...f.u).multiplyScalar(sc), new THREE.Vector3(-f.t[0], -f.t[1], -f.t[2]))
          .setPosition(at[0], at[1], at[2]);
      });
    };

    // Stretches of track. Each collects its glowing parts and its structural parts,
    // which are merged into one mesh apiece at the end.
    const chunks = (this.chunks = []);
    const last = track.n - 1;
    for (let i0 = 0; i0 < last; i0 += CHUNK) {
      const i1 = Math.min(last, i0 + CHUNK);
      if (i1 * TRACK.STEP < from || i0 * TRACK.STEP > to) { chunks.push(null); continue; }
      const center = new THREE.Vector3(), v = new THREE.Vector3();
      for (let i = i0; i <= i1; i++) center.add(v.fromArray(track.pos, i * 3));
      center.divideScalar(i1 - i0 + 1);
      let reach = 0;
      for (let i = i0; i <= i1; i++) reach = Math.max(reach, v.fromArray(track.pos, i * 3).distanceTo(center));
      const group = new THREE.Group();
      g.add(group);
      // Gates and signs stand up to ~14 m off the pipe's axis.
      // A split spreads the two halves further out still.
      const wide = splitAt(track, i0 * TRACK.STEP) > 0 || splitAt(track, i1 * TRACK.STEP) > 0 || splitAt(track, (i0 + i1) * TRACK.STEP / 2) > 0;
      chunks.push({ i0, i1, group, center, radius: reach + (wide ? 24 : 14), glow: [], frame: [] });
    }
    const chunkAt = (s) => chunks[Math.min(chunks.length - 1, Math.max(0, Math.floor(s / TRACK.STEP / CHUNK)))];

    const deckMat = roadMaterial(theme.deck, { rail: theme.rail, guide: theme.guide, ...theme.deckSkin });
    const hullMat = hullMaterial(theme);
    const glowMat = neon({ vertexColors: true, side: THREE.DoubleSide });
    const frameMat = structure(theme);
    const railCol = new THREE.Color(theme.rail), capCol = new THREE.Color(theme.cap), guideCol = new THREE.Color(theme.guide);

    // The pipe: the road on the inside, armor plating on the outside. A barrier along each
    // lip with a lit strip set in its face, and a lit line down the middle.
    for (const c of chunks) {
      if (!c) continue;
      const pipeGeo = pipeGeometry(track, theme.pipe, c.i0, c.i1, theme.deckTile);
      for (const [mat, out] of [[deckMat, -1], [hullMat, 1]]) {
        const pipe = new THREE.Mesh(pipeGeo, mat);
        pipe.userData.wide = c.radius; // from its near end, not its middle
        pipe.onBeforeRender = pickSide(out);
        // It hides most of what is behind it, so it goes first.
        pipe.renderOrder = ORDER.TRACK;
        c.group.add(pipe);
      }
      for (const th of [track.thMax, -track.thMax]) {
        const st = edgeStations(track, th, c.i0, c.i1);
        c.frame.push(sweep(LIP, st));
        c.glow.push(painted(ribbon(st, LIP_LIGHT), railCol), painted(ribbon(st, LIP_CAP), capCol));
      }
      // In a split the middle line parts with the deck and rises into a rail along the
      // ridge on each side.
      for (const th of [1e-6, -1e-6]) {
        const st = edgeStations(track, th, c.i0, c.i1, -1, risen);
        c.glow.push(painted(ribbon(st, RIDGE_LIGHT, GUIDE_FLAT), guideCol));
        if (st.some((p) => p.k > 0)) c.frame.push(sweep(RIDGE, st));
      }
    }

    // Launch chevrons along both lips, pointing up and out, so the lip reads as a ramp.
    const rampCol = railCol.clone().lerp(new THREE.Color('#ffffff'), 0.35);
    for (let s = RACE.START_S + 40; s < track.length - 20; s += TRACK.RAMP_GAP) {
      const c = chunkAt(s);
      if (c) for (const side of [-1, 1]) c.glow.push(painted(chevronGeometry(track, s, side), rampCol));
    }

    // Structural ribs hug the outside of the hull, each tipped with a beacon at both lips.
    const arc = 2 * track.thMax + 0.16;
    const ribGeo = light(hoop(RIB, R, -Math.PI / 2 - arc / 2, -Math.PI / 2 + arc / 2, 36));
    const beaconGeo = block(0.34, 0.34, 1.0, { cut: 0.1 });
    const mountGeo = light(mergeGeometries([-0.62, 0.62].map((z) => block(0.56, 0.56, 0.3, { cut: 0.12, bands: ['trim'], end: 'trim' }).translate(0, 0, z))));
    const beaconCols = theme.beacons.map((c) => new THREE.Color(c));
    const bth = track.thMax + 0.085;
    for (let s = RIB_GAP / 2, i = 0; s < track.length; s += RIB_GAP, i++) {
      const c = chunkAt(s);
      if (!c) continue;
      for (const m of stations(s)) {
        c.frame.push(ribGeo.clone().applyMatrix4(m));
        for (const side of [-1, 1]) {
          local.makeRotationZ(side * bth).setPosition(side * (R + 0.55) * Math.sin(bth), -(R + 0.55) * Math.cos(bth), 0).premultiply(m);
          c.glow.push(painted(beaconGeo.clone().applyMatrix4(local), beaconCols[i % beaconCols.length]));
          c.frame.push(mountGeo.clone().applyMatrix4(local));
        }
      }
    }
    for (const geo of [ribGeo, beaconGeo, mountGeo]) geo.dispose();

    // Overhead signs: a lit board in a frame, carried by two legs that rise off the lips.
    // `grand` ones (start and finish) are dressed in checkers.
    const LEG = [[R + 0.75, -1.4], [R + 1.5, 1.6], [R + 1.15, 4.6], [R - 0.5, 6.9], [R - 2.3, 7.5]];
    const legLine = new THREE.CatmullRomCurve3(LEG.map(([x, y]) => new THREE.Vector3(x, y, -0.1)));
    const legRuns = [
      { band: 'panel', pts: [[0.42, -0.4], [0.42, 0.4]] }, { band: 'trim', pts: [[0.42, 0.4], [0.3, 0.52]] },
      { band: 'face', pts: [[0.3, 0.52], [-0.3, 0.52]] }, { band: 'trim', pts: [[-0.3, 0.52], [-0.42, 0.4]] },
      { band: 'dark', pts: [[-0.42, 0.4], [-0.42, -0.4]] }, { band: 'trim', pts: [[-0.42, -0.4], [-0.3, -0.52]] },
      { band: 'face', pts: [[-0.3, -0.52], [0.3, -0.52]] }, { band: 'trim', pts: [[0.3, -0.52], [0.42, -0.4]] },
    ];
    const legStations = (side) => Array.from({ length: 13 }, (_, i) => {
      const p = legLine.getPoint(i / 12), t = legLine.getTangent(i / 12);
      return { o: [side * p.x, p.y, p.z], x: [side * t.y, -t.x, 0], y: [0, 0, 1], u: i * 0.9 };
    });
    const beam = (w, h, d, x, y, z, bands, o = {}) => block(d, h, w, { cut: 0.09, bands, end: 'trim', ...o }).rotateY(Math.PI / 2).translate(x, y, z);
    const post = (w, h, d, x, y, z, bands) => block(w, d, h, { cut: 0.09, bands, end: 'trim' }).rotateX(Math.PI / 2).translate(x, y, z);
    const gantry = (grand) => mergeGeometries([
      ...[-1, 1].map((side) => sweep(legRuns, legStations(side))),
      beam(17.9, 0.42, 0.75, 0, 10.4, -0.1, [grand ? 'checker' : 'face', 'panel', 'panel', 'trim']),
      beam(17.9, 0.42, 0.75, 0, 4.6, -0.1, [grand ? 'checker' : 'face', 'trim', 'panel', 'panel']),
      ...[-1, 1].map((side) => post(0.42, 5.4, 0.75, side * 8.75, 7.5, -0.1, ['trim'])),
      beam(17.2, 5.3, 0.3, 0, 7.5, -0.2, ['dark', 'dark', 'panel', 'dark'], { cut: 0.05 }),
      ...(grand ? [-1, 1].map((side) => beam(2.2, 1.5, 1.3, side * 5.4, 11.35, -0.1, ['checker', 'panel', 'checker', 'trim'], { cut: 0.15 })) : []),
    ]);
    const plainGantry = light(gantry(false)), grandGantry = light(gantry(true));
    // A thread of light up the inside of each leg.
    const legGlow = mergeGeometries([-1, 1].map((side) => sweep([{ band: 'white', pts: [[-0.44, 0.09], [-0.44, -0.09]] }], legStations(side))));
    const signGeo = new THREE.PlaneGeometry(17, 5.3).translate(0, 7.5, 0);
    const beamCol = new THREE.Color(theme.beam), white = new THREE.Color('#ffffff'), gold = new THREE.Color('#ffd84a');
    const addSign = (s, tex, grand = false) => {
      const c = chunkAt(s);
      // No sign hangs over a split: there is no one pipe there to hang it across.
      if (!c || splitAt(track, s) > 0) return;
      frameMatrix(s, m);
      c.frame.push((grand ? grandGantry : plainGantry).clone().applyMatrix4(m));
      c.glow.push(painted(legGlow.clone().applyMatrix4(m), grand ? white : beamCol));
      const face = new THREE.Mesh(signGeo.clone().applyMatrix4(m), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color().setScalar(LOOK.SIGN) }));
      c.group.add(face);
    };

    // Ring gates every 300 m, with a sign hanging between each pair.
    const gateGeo = light(hoop(GATE, R, 0, Math.PI * 2, 80));
    const gateGlow = hoop(GATE_LIGHT, R, 0, Math.PI * 2, 80);
    const clampGeo = light(block(1.5, 1.7, 2.5, { cut: 0.22, bands: ['trim', 'panel', 'trim', 'dark'], end: 'face' }));
    const lampGeo = block(0.62, 0.3, 2.62, { cut: 0.08 }).translate(0, 0.3, 0);
    const ringCols = theme.rings.map((c) => new THREE.Color(c));
    const clampAt = new THREE.Object3D();
    let k = 0;
    for (let s = 300; s < track.length; s += 300, k++) {
      const c = chunkAt(s);
      for (const m of c ? stations(s) : []) {
        const neon = ringCols[k % 3];
        c.frame.push(gateGeo.clone().applyMatrix4(m));
        c.glow.push(painted(gateGlow.clone().applyMatrix4(m), neon));
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + Math.PI / 6;
          clampAt.position.set(Math.cos(a) * (R + 2.0), Math.sin(a) * (R + 2.0), 0);
          clampAt.rotation.set(0, 0, a - Math.PI / 2);
          clampAt.updateMatrix();
          local.multiplyMatrices(m, clampAt.matrix);
          c.frame.push(clampGeo.clone().applyMatrix4(local));
          c.glow.push(painted(lampGeo.clone().applyMatrix4(local), neon));
        }
      }
      // Leave the air clear around a split's own warning sign.
      const crowds = (track.splits || []).some((sp) => Math.abs(s + 150 - (sp.start - SPLIT.SIGN_BEFORE)) < 90);
      if (s + 150 < track.length && !crowds) addSign(s + 150, this.signs[k % this.signs.length]);
    }
    for (const geo of [gateGeo, gateGlow, clampGeo, lampGeo]) geo.dispose();
    addSign(RACE.START_S + 60, this.startSign, true);
    for (const sp of track.splits || []) addSign(sp.start - SPLIT.SIGN_BEFORE, this.splitSign);

    // Things painted on the road: a strip across the pipe from angle `a` to `b`, and `y0`
    // to `y1` meters along the track from s0.
    const lie = (s0, y0, y1, a, b, lift, segs = ACROSS) => {
      const st = [];
      frameAt(track, s0, f);
      for (let i = 0; i <= segs; i++) {
        const th = a + ((b - a) * i) / segs;
        const nn = basisAt(track, s0, th, 0, pos, null);
        st.push({ o: [pos.x + nn[0] * lift, pos.y + nn[1] * lift, pos.z + nn[2] * lift], x: [...f.t], y: [...nn], u: (th - a) * R });
      }
      return [st, [[y1, 0], [y0, 0]]];
    };
    const pos = new THREE.Vector3();
    // Start and finish lines: rows of checkers across the pipe, `cell` meters square.
    const checkers = (s0, rows, cell) => {
      const c = chunkAt(s0);
      if (!c) return;
      for (let i = 0; i < rows; i++) {
        const [st, pts] = lie(s0 + (i - (rows - 1) / 2) * 2 * cell, -cell, cell, -track.thMax + 0.075, track.thMax - 0.075, 0.05);
        for (const p of st) p.u /= cell * 2;
        c.frame.push(sweep([{ band: 'checker', pts }], st));
      }
    };
    checkers(RACE.START_S + 4, 2, 0.5);
    // A painted box for each rider on the grid.
    const paintCol = new THREE.Color('#ffffff').multiplyScalar(0.42), n = race.bikes?.length ?? 0;
    const grid = chunkAt(RACE.START_S);
    for (let i = 0; grid && i < n; i++) {
      const th = n === 1 ? 0 : -RACE.GRID_SPREAD + (2 * RACE.GRID_SPREAD * i) / (n - 1), half = 0.95 / R, thin = 0.13 / R;
      for (const [y0, y1, a, b] of [[1.75, 1.9, -half, half], [-0.6, 1.75, -half, -half + thin], [-0.6, 1.75, half - thin, half]]) {
        const [st, pts] = lie(RACE.START_S, y0, y1, th + a, th + b, 0.045, 3);
        grid.glow.push(painted(sweep([{ band: 'white', pts }], st), paintCol));
      }
    }

    // The finish line, a landmark: a wide checkered band under three lit arches, a tower
    // with a pillar of light at each lip, and signs counting down to it.
    const fin = race.finishS;
    if (Number.isFinite(fin) && fin < track.length - 20 && chunkAt(fin)) {
      checkers(fin, 5, 1);
      const archGeo = light(hoop(ARCH, R, 0, Math.PI * 2, 72)), archGlow = hoop(ARCH_LIGHT, R, 0, Math.PI * 2, 72);
      const tower = mergeGeometries([
        block(1.9, 5, 2.6, { cut: 0.3, bands: ['checker', 'trim', 'checker', 'dark'], end: 'checker' }).translate(0, 1.6, 0),
        block(1.3, 7, 1.8, { cut: 0.25, bands: ['panel', 'trim', 'panel', 'dark'], end: 'panel' }).translate(0, 7, 0),
        block(1.7, 0.7, 2.3, { cut: 0.2, bands: ['trim'] }).translate(0, 10.6, 0),
      ]);
      const pillar = new THREE.CylinderGeometry(0.3, 0.38, 38, 12, 1, true).translate(0, 29.5, 0);
      const lipX = R * Math.sin(track.thMax), lipY = -R * Math.cos(track.thMax);
      [-6, 0, 6].forEach((dz, i) => {
        const c = chunkAt(fin + dz);
        if (!c) return;
        frameMatrix(fin + dz, m);
        c.frame.push(archGeo.clone().applyMatrix4(m));
        c.glow.push(painted(archGlow.clone().applyMatrix4(m), i === 1 ? white : gold));
      });
      const c = chunkAt(fin);
      c.radius += 46; // the pillars stand far above the pipe; don't hide them early
      frameMatrix(fin, m);
      for (const side of [-1, 1]) {
        local.makeTranslation(side * (lipX + 2.4), lipY, 0).premultiply(m);
        c.frame.push(tower.clone().applyMatrix4(local));
        c.glow.push(painted(pillar.clone().applyMatrix4(local), gold));
      }
      for (const geo of [archGeo, archGlow, tower, pillar]) geo.dispose();
      addSign(fin + 14, this.finishSign, true);
      if (fin - 500 > RACE.START_S + 200) addSign(fin - 500, this.finishAhead);
    }
    for (const geo of [plainGantry, grandGantry, legGlow, signGeo]) geo.dispose();

    // Roadblocks. Each is built flat, then bent to sit flush on the curved pipe so it
    // covers exactly the area that counts as a hit: angles th0..th1, distance
    // o.s..o.s+len, height o.height. Only its look depends on the theme.
    const style = theme.block.style, blockMat = blockMaterial(theme), warnCol = new THREE.Color(theme.block.lamp);
    // A stretch's roadblocks are kept apart from the rest of it, so they can all be
    // taken off the track at once when the race is over.
    const blocksOf = (c) => {
      if (!c.blocks) { c.blocks = new THREE.Group(); c.blockGlow = []; c.blockMain = []; c.group.add(c.blocks); }
      return c.blocks;
    };
    // One group per moving roadblock, pivoting on the pipe's axis beside it.
    const moverOf = new Map();
    const mover = (o, c) => {
      let grp = moverOf.get(o);
      if (grp) return grp;
      grp = new THREE.Group();
      grp.matrixAutoUpdate = false;
      const fr = frameAt(track, o.s + o.len / 2, f);
      const axis = new THREE.Vector3(fr.p[0], fr.p[1], fr.p[2]);
      const mid = (o.th0 + o.th1) / 2;
      // Where the block's middle sits, and where it would sit a little further round:
      // the turn between those two is the turn for any slide, scaled.
      const at = (th) => { basisAt(track, o.s + o.len / 2, th, 0, pos, null); return pos.clone().sub(axis).normalize(); };
      const v0 = at(mid), v1 = at(mid + 0.2);
      const spin = new THREE.Vector3().crossVectors(v0, v1).normalize();
      this.movers.push({ o, grp, axis, spin, chunk: c.group });
      moverOf.set(o, grp);
      blocksOf(c).add(grp);
      return grp;
    };
    const rand = mulberry32((race.seed ^ 0xb10c5) >>> 0);
    // Moving roadblocks are kept as their own meshes and swung around the pipe each frame.
    this.movers = [];
    const lampGeo2 = new THREE.SphereGeometry(0.22, 14, 10);
    const lampMat = neon({ color: theme.block.lamp, gain: 2.2 });
    const turn = new THREE.Quaternion(), nv = new THREE.Vector3();
    for (const o of race.obstacles) {
      const mid = (o.th0 + o.th1) / 2;
      const w = (o.th1 - o.th0) * track.radius;
      // Always built, even outside the stretch asked for, so the random numbers that
      // shape each roadblock come out the same.
      const geo = roadblock(style, w, o.height, o.len, rand);
      const c = chunkAt(o.s);
      if (!c) { geo.dispose(); continue; }
      const gp = geo.attributes.position, gn = geo.attributes.normal;
      for (let i = 0; i < gp.count; i++) {
        const nn = basisAt(track, o.s + o.len / 2 - gp.getZ(i), mid + gp.getX(i) / track.radius, 0, pos, turn);
        const lift = gp.getY(i);
        gp.setXYZ(i, pos.x + nn[0] * lift, pos.y + nn[1] * lift, pos.z + nn[2] * lift);
        nv.fromBufferAttribute(gn, i).applyQuaternion(turn);
        gn.setXYZ(i, nv.x, nv.y, nv.z);
      }
      if (o.move) mover(o, c).add(new THREE.Mesh(geo, blockMat));
      else { blocksOf(c); c.blockMain.push(geo); }
      if (o.move && c) {
        // Fair warning: a lit rail across the deck along its whole path, and a lamp on
        // top that flashes as it slides.
        const sm = o.s + o.len / 2, reach = o.move.amp + (o.th1 - o.th0) / 2;
        for (const ds of [-o.len / 2 - 0.5, o.len / 2 + 0.5]) {
          // A steel channel across the deck with the light set in it.
          const [st, pts] = lie(sm + ds, -0.36, 0.36, mid - reach, mid + reach, 0.05, 20);
          c.blockMain.push(sweep([{ band: 'dark', pts: [[pts[0][0], -0.03], [pts[0][0] - 0.06, 0], [pts[1][0] + 0.06, 0], [pts[1][0], -0.03]] }], st, BLOCK_SHEET));
          const [st2, pts2] = lie(sm + ds, -0.2, 0.2, mid - reach, mid + reach, 0.075, 20);
          c.blockGlow.push(painted(sweep([{ band: 'white', pts: pts2 }], st2), warnCol));
        }
        const nn = basisAt(track, sm, mid, 0, pos, null);
        const lamp = new THREE.Mesh(lampGeo2, lampMat);
        lamp.position.set(pos.x + nn[0] * (o.height + 0.4), pos.y + nn[1] * (o.height + 0.4), pos.z + nn[2] * (o.height + 0.4));
        const m0 = mover(o, c);
        m0.add(lamp);
        m0.userData.lamp = lamp;
      }
    }

    for (const c of chunks) {
      if (!c) continue;
      const { FRAME, BLOCK } = LOOK.DETAIL;
      for (const [list, mat, into, cells] of [[c.glow, glowMat, c.group], [c.frame, frameMat, c.group, FRAME], [c.blockMain, blockMat, c.blocks, BLOCK], [c.blockGlow, glowMat, c.blocks]]) {
        if (!list?.length) continue;
        const mesh = new THREE.Mesh(cells ? merged(list, cells) : mergeGeometries(list), mat);
        if (cells) { mesh.userData.wide = c.radius; mesh.onBeforeRender = pickLevel; }
        into.add(mesh);
        for (const geo of list) geo.dispose();
      }
      c.glow = c.frame = c.blockMain = c.blockGlow = null;
    }
    this.chunks = chunks.filter(Boolean);
    this.reach = theme.fog[2];

    // Scenery beside the track, placed where the track never goes.
    const props = buildProps(theme, track, race.seed);
    if (props) g.add(props);

    this.scene.add(g);
  }

  // Take every roadblock off the track: the race is over and the road is clear.
  clearBlocks() {
    for (const c of this.chunks || []) if (c.blocks) c.blocks.visible = false;
    this.movers = [];
  }

  // Slide the moving roadblocks to where the race says they are at race time t.
  moveBlocks(t) {
    for (const mv of this.movers || []) {
      if (!mv.chunk.visible) continue;
      const shift = blockShift(mv.o, t);
      mv.grp.matrix.makeTranslation(mv.axis.x, mv.axis.y, mv.axis.z)
        .multiply(tmpM.makeRotationAxis(mv.spin, shift))
        .multiply(tmpM2.makeTranslation(-mv.axis.x, -mv.axis.y, -mv.axis.z));
      // The lamp is brightest mid-slide, when the block is moving fastest.
      const lamp = mv.grp.userData.lamp;
      if (lamp) lamp.scale.setScalar(0.6 + 1.2 * Math.abs(Math.cos(mv.o.move.phase + mv.o.move.rate * t)));
    }
  }

  update(camera, time = 0) {
    // Nothing past the fog can be seen, so stretches of track out there are skipped.
    for (const c of this.chunks || []) c.group.visible = camera.position.distanceTo(c.center) - c.radius < this.reach;
    this.sky.group.position.copy(camera.position);
    this.sky.update(time);
  }

  dispose() {
    if (!this.group) return;
    this.group.traverse((o) => {
      o.geometry?.dispose();
      for (const mat of [].concat(o.material || [])) disposeMaterial(mat);
    });
    this.scene.remove(this.group);
    this.group = null;
  }
}
