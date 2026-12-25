// The track itself: a decked halfpipe with a ribbed hull underneath, ring gates,
// holo-signs overhead and roadblocks. Its paint, sky, roadside scenery and roadblock
// shapes come from the current theme (see themes.js and scenery.js).
import * as THREE from 'three';
import { RACE, TRACK, FINISH, SPLIT } from '../config.js';
import { frameAt, newFrame, surfacePoint, splitAt, splitShape, wallAngle } from '../sim/track.js';
import { checkerTexture, signTexture } from './textures.js';
import { COMMON_SIGNS } from './themes.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildSky, buildProps, roadblockParts, mergeParts } from './scenery.js';
import { deck, litMaterial, neon, disposeMaterial } from './materials.js';
import { mulberry32 } from '../sim/rng.js';
import { blockShift } from '../sim/race.js';

const ACROSS = 40;
const tmpF = newFrame();
const tmpP = [0, 0, 0], tmpN = [0, 0, 0];

// Orientation at (s, th): x = across the pipe, y = inward normal, z = backwards.
const tmpM = new THREE.Matrix4(), tmpM2 = new THREE.Matrix4();

export function basisAt(track, s, th, h, outPos, outQuat) {
  const f = frameAt(track, s, tmpF);
  surfacePoint(track, f, th, h, tmpP, tmpN);
  outPos.set(tmpP[0], tmpP[1], tmpP[2]);
  if (outQuat) {
    const a = wallAngle(track, f.split, th);
    const c = Math.cos(a), sn = Math.sin(a);
    const ax = new THREE.Vector3(sn * f.u[0] + c * f.r[0], sn * f.u[1] + c * f.r[1], sn * f.u[2] + c * f.r[2]);
    const ny = new THREE.Vector3(tmpN[0], tmpN[1], tmpN[2]);
    const bz = new THREE.Vector3(-f.t[0], -f.t[1], -f.t[2]);
    outQuat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax, ny, bz));
  }
  return tmpN;
}

// One stretch of the pipe, from track sample i0 to i1.
// `tile` is how many deck tiles fit across the pipe and how many meters one runs.
function pipeGeometry(track, tints, i0, i1, [across, along] = [8, 7]) {
  const { thMax } = track;
  const rows = i1 - i0 + 1;
  // The middle column is doubled, one for each half, with no deck between the two:
  // where the pipe is whole they sit on the same spot, and in a split they part.
  const HALF = ACROSS / 2;
  const stride = ACROSS + 2;
  const pos = new Float32Array(rows * stride * 3);
  const nor = new Float32Array(rows * stride * 3);
  const uv = new Float32Array(rows * stride * 2);
  const col = new Float32Array(rows * stride * 3);
  const f = newFrame();
  const p = [0, 0, 0], nn = [0, 0, 0];
  const lo = new THREE.Color(tints[0]), hi = new THREE.Color(tints[1]), c = new THREE.Color();
  for (let i = 0; i < rows; i++) {
    const s = (i0 + i) * TRACK.STEP;
    frameAt(track, s, f);
    for (let jj = 0; jj < stride; jj++) {
      const j = jj > HALF ? jj - 1 : jj;
      const th = jj === HALF ? -1e-6 : jj === HALF + 1 ? 1e-6 : -thMax + (2 * thMax * j) / ACROSS;
      surfacePoint(track, f, th, 0, p, nn);
      const k = i * stride + jj;
      pos.set(p, k * 3);
      // Pointing out of the pipe: right for the hull, and the deck's material, which draws
      // the other side of the same mesh, turns them round.
      nor[k * 3] = -nn[0]; nor[k * 3 + 1] = -nn[1]; nor[k * 3 + 2] = -nn[2];
      uv[k * 2] = (j / ACROSS) * across;
      uv[k * 2 + 1] = s / along;
      c.copy(lo).lerp(hi, Math.pow(Math.abs(th) / thMax, 1.5));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
  }
  const idx = new Uint16Array((rows - 1) * ACROSS * 6);
  let q = 0;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < stride - 1; j++) {
      if (j === HALF) continue;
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
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// A ribbon running along the track at a fixed angle, standing up from the surface.
function railGeometry(track, th, height, lift, i0, i1) {
  const rows = i1 - i0 + 1;
  const pos = new Float32Array(rows * 2 * 3);
  const f = newFrame();
  const p = [0, 0, 0], nn = [0, 0, 0];
  for (let i = 0; i < rows; i++) {
    frameAt(track, (i0 + i) * TRACK.STEP, f);
    surfacePoint(track, f, th, lift, p, nn);
    const tall = typeof height === 'function' ? height(f.split) : height;
    pos.set(p, i * 6);
    pos.set([p[0] + nn[0] * tall, p[1] + nn[1] * tall, p[2] + nn[2] * tall], i * 6 + 3);
  }
  const idx = [];
  for (let i = 0; i < rows - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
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
const tileUV = (geo, x) => {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * x);
  return geo;
};

// The track is built in stretches this many samples long. Stretches further away than
// the fog reaches are not drawn at all.
const CHUNK = 32;
const RIB_GAP = 40;
const tiled = (tex, x, y) => {
  const t = tex.clone();
  t.repeat.set(x, y);
  t.needsUpdate = true;
  return t;
};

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
    // Kept once made: the materials that use them are kept too.
    const hull = theme.hull();
    this.tex = (this.tiles ??= {})[theme.id] ??= { pipe: tiled(hull, 0.75, 0.5), frame: tiled(hull, 1, 1) };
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

    const deckMat = deck(theme.deck(), theme.deckSkin);
    const hullMat = litMaterial({ map: this.tex.pipe, color: theme.hullTint });
    const glowMat = neon({ vertexColors: true, side: THREE.DoubleSide });
    const frameMat = litMaterial({ map: this.tex.frame, color: theme.gateTint, gloss: 0.5 });
    const railCol = new THREE.Color(theme.rail), capCol = new THREE.Color(theme.cap), guideCol = new THREE.Color(theme.guide);

    // The pipe: decking on the inside, hull plating on the outside. Lip rails: a
    // glowing wall with a white-hot cap, and a guide line down the middle.
    for (const c of chunks) {
      if (!c) continue;
      const pipeGeo = pipeGeometry(track, theme.pipe, c.i0, c.i1, theme.deckTile);
      c.group.add(new THREE.Mesh(pipeGeo, deckMat), new THREE.Mesh(pipeGeo, hullMat));
      for (const th of [track.thMax, -track.thMax]) {
        c.glow.push(painted(railGeometry(track, th, 0.5, 0, c.i0, c.i1), railCol));
        c.glow.push(painted(railGeometry(track, th, 0.08, 0.5, c.i0, c.i1), capCol));
      }
      // The guide line down the middle. In a split it parts with the deck and stands up
      // into a rail along the ridge on each side.
      const ridge = (k) => 0.04 + (SPLIT.RAIL - 0.04) * Math.min(1, k / SPLIT.MARGIN_BY);
      for (const th of [1e-6, -1e-6]) c.glow.push(painted(railGeometry(track, th, ridge, 0, c.i0, c.i1), guideCol));
    }

    // Launch chevrons along both lips, pointing up and out, so the lip reads as a ramp.
    const rampCol = railCol.clone().lerp(new THREE.Color('#ffffff'), 0.35);
    for (let s = RACE.START_S + 40; s < track.length - 20; s += TRACK.RAMP_GAP) {
      const c = chunkAt(s);
      if (c) for (const side of [-1, 1]) c.glow.push(painted(chevronGeometry(track, s, side), rampCol));
    }

    // Structural ribs hug the outside of the hull, each tipped with a beacon at both lips.
    const arc = 2 * track.thMax + 0.2;
    const ribGeo = tileUV(new THREE.TorusGeometry(R + 0.5, 0.42, 4, 40, arc), 6);
    ribGeo.rotateZ(-Math.PI / 2 - arc / 2);
    const beaconGeo = new THREE.BoxGeometry(0.5, 0.5, 1.4);
    const beaconCols = theme.beacons.map((c) => new THREE.Color(c));
    const bth = track.thMax + 0.07;
    for (let s = RIB_GAP / 2, i = 0; s < track.length; s += RIB_GAP, i++) {
      const c = chunkAt(s);
      if (!c) continue;
      for (const m of stations(s)) {
        c.frame.push(ribGeo.clone().applyMatrix4(m));
        for (const side of [-1, 1]) {
          local.makeTranslation(side * (R + 0.55) * Math.sin(bth), -(R + 0.55) * Math.cos(bth), 0).premultiply(m);
          c.glow.push(painted(beaconGeo.clone().applyMatrix4(local), beaconCols[i % beaconCols.length]));
        }
      }
    }
    ribGeo.dispose();
    beaconGeo.dispose();

    // Ring gates every 300 m, with a holo-sign hanging between each pair.
    const gateGeo = tileUV(new THREE.TorusGeometry(R + 1.7, 0.8, 6, 72), 20);
    const innerGeo = new THREE.TorusGeometry(R + 0.8, 0.14, 4, 72);
    const outerGeo = new THREE.TorusGeometry(R + 2.6, 0.07, 4, 72);
    const clampGeo = tileUV(new THREE.BoxGeometry(1.1, 2.4, 1.5), 20);
    const lampGeo = new THREE.BoxGeometry(0.5, 0.3, 1.7).translate(0, 1.2, 0);
    const ringCols = theme.rings.map((c) => new THREE.Color(c));
    const signGeo = new THREE.PlaneGeometry(17, 5.3);
    const beamMat = new THREE.LineBasicMaterial({ color: theme.beam, transparent: true, opacity: 0.6 });
    const addSign = (s, tex) => {
      const c = chunkAt(s);
      // No sign hangs over a split: there is no one pipe there to hang it across.
      if (!c || splitAt(track, s) > 0) return;
      const sign = new THREE.Group();
      sign.applyMatrix4(frameMatrix(s, m));
      const face = new THREE.Mesh(signGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      face.position.y = 7.5;
      sign.add(face);
      // Projector beams from the lips up to the sign's corners.
      const lipX = R * Math.sin(track.thMax), lipY = -R * Math.cos(track.thMax) + 0.6;
      const pts = [];
      for (const sx of [-1, 1]) pts.push(sx * lipX, lipY, 0, sx * 8.5, 4.85, 0);
      const beams = new THREE.BufferGeometry();
      beams.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      sign.add(new THREE.LineSegments(beams, beamMat));
      c.group.add(sign);
    };
    const clampAt = new THREE.Object3D();
    let k = 0;
    for (let s = 300; s < track.length; s += 300, k++) {
      const c = chunkAt(s);
      for (const m of c ? stations(s) : []) {
        const neon = ringCols[k % 3];
        c.frame.push(gateGeo.clone().applyMatrix4(m));
        c.glow.push(painted(innerGeo.clone().applyMatrix4(m), neon), painted(outerGeo.clone().applyMatrix4(m), neon));
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + Math.PI / 6;
          clampAt.position.set(Math.cos(a) * (R + 1.9), Math.sin(a) * (R + 1.9), 0);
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
    for (const geo of [gateGeo, innerGeo, outerGeo, clampGeo, lampGeo]) geo.dispose();
    addSign(RACE.START_S + 60, this.startSign);
    for (const sp of track.splits || []) addSign(sp.start - SPLIT.SIGN_BEFORE, this.splitSign);

    // Start and finish lines: a checkered band across the pipe.
    // A plane bent to hug the pipe: x runs across, y along the track.
    const band = (s0, len) => {
      const chunk = chunkAt(s0);
      if (!chunk) return;
      const checker = checkerTexture();
      checker.repeat.set(16, Math.max(1, Math.round(len / 3)));
      const bent = new THREE.PlaneGeometry(1, 1, 24, 1);
      const bp = bent.attributes.position;
      const tmp = new THREE.Vector3();
      for (let i = 0; i < bp.count; i++) {
        const u = bp.getX(i) + 0.5, v = bp.getY(i);
        const nn = basisAt(track, s0 + v * len, -track.thMax + u * 2 * track.thMax, 0, tmp, null);
        bp.setXYZ(i, tmp.x + nn[0] * 0.05, tmp.y + nn[1] * 0.05, tmp.z + nn[2] * 0.05);
      }
      chunk.group.add(new THREE.Mesh(bent, new THREE.MeshBasicMaterial({ map: checker, side: THREE.DoubleSide })));
    };
    band(RACE.START_S + 4, 3);

    // The finish line, a landmark: a wide checkered band under three bright rings,
    // with a pillar of light at each lip and signs counting down to it.
    const fin = race.finishS;
    if (Number.isFinite(fin) && fin < track.length - 20 && chunkAt(fin)) {
      band(fin, 9);
      const white = new THREE.Color('#ffffff'), gold = new THREE.Color('#ffd84a');
      const ring = new THREE.TorusGeometry(R + 0.9, 0.3, 4, 72);
      const pillar = new THREE.BoxGeometry(0.9, 46, 0.9).translate(0, 23, 0);
      const lipX = R * Math.sin(track.thMax), lipY = -R * Math.cos(track.thMax);
      [-6, 0, 6].forEach((dz, i) => {
        const c = chunkAt(fin + dz);
        if (!c) return;
        frameMatrix(fin + dz, m);
        c.glow.push(painted(ring.clone().applyMatrix4(m), i === 1 ? white : gold));
      });
      const c = chunkAt(fin);
      c.radius += 46; // the pillars stand far above the pipe; don't hide them early
      frameMatrix(fin, m);
      for (const side of [-1, 1]) {
        local.makeTranslation(side * (lipX + 1.2), lipY, 0).premultiply(m);
        c.glow.push(painted(pillar.clone().applyMatrix4(local), gold));
      }
      ring.dispose(); pillar.dispose();
      addSign(fin + 14, this.finishSign);
      if (fin - 500 > RACE.START_S + 200) addSign(fin - 500, this.finishAhead);
    }

    // Roadblocks. Each is built flat, then bent to sit flush on the curved pipe so it
    // covers exactly the area that counts as a hit: angles th0..th1, distance
    // o.s..o.s+len, height o.height. Only its look depends on the theme.
    const block = theme.block;
    const blockMat = litMaterial({ map: block.tex(), gloss: 0.5, ...block.skin });
    const blockCols = { glow: new THREE.Color(block.glow || block.edge), base: new THREE.Color(block.base || '#000000') };
    const edgeMat = new THREE.LineBasicMaterial({ color: block.edge });
    const pos = new THREE.Vector3();
    // A stretch's roadblocks are kept apart from the rest of it, so they can all be
    // taken off the track at once when the race is over.
    const blocksOf = (c) => {
      if (!c.blocks) { c.blocks = new THREE.Group(); c.blockGlow = []; c.group.add(c.blocks); }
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
    const warnCol = new THREE.Color(block.glow || block.edge);
    const lampGeo2 = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    const lampMat = neon({ gain: 2 });
    for (const o of race.obstacles) {
      const mid = (o.th0 + o.th1) / 2;
      const w = (o.th1 - o.th0) * track.radius;
      // Always built, even outside the stretch asked for, so the random numbers that
      // shape each roadblock come out the same.
      const geos = mergeParts(roadblockParts(block.style, w, o.height, o.len, rand));
      const c = chunkAt(o.s);
      for (const [key, geo] of Object.entries(geos)) {
        if (!c) { geo.dispose(); continue; }
        const gp = geo.attributes.position;
        for (let i = 0; i < gp.count; i++) {
          const nn = basisAt(track, o.s + o.len / 2 - gp.getZ(i), mid + gp.getX(i) / track.radius, 0, pos, null);
          const lift = gp.getY(i);
          gp.setXYZ(i, pos.x + nn[0] * lift, pos.y + nn[1] * lift, pos.z + nn[2] * lift);
        }
        if (key === 'main') {
          geo.computeVertexNormals(); // it has just been bent
          const mesh = new THREE.Mesh(geo, blockMat);
          mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), edgeMat));
          (o.move ? mover(o, c) : blocksOf(c)).add(mesh);
        } else if (o.move) mover(o, c).add(new THREE.Mesh(painted(geo, blockCols[key]), glowMat));
        else { blocksOf(c); c.blockGlow.push(painted(geo, blockCols[key])); }
      }
      if (o.move && c) {
        // Fair warning: a lit rail across the deck along its whole path, and a lamp on
        // top that flashes as it slides.
        const sm = o.s + o.len / 2, reach = o.move.amp + (o.th1 - o.th0) / 2;
        for (const ds of [-o.len / 2 - 0.5, o.len / 2 + 0.5]) {
          const rail = new THREE.PlaneGeometry(1, 1, 16, 1);
          const rp = rail.attributes.position;
          for (let i = 0; i < rp.count; i++) {
            const nn = basisAt(track, sm + ds + rp.getY(i) * 0.5, mid + rp.getX(i) * 2 * reach, 0, pos, null);
            rp.setXYZ(i, pos.x + nn[0] * 0.06, pos.y + nn[1] * 0.06, pos.z + nn[2] * 0.06);
          }
          c.blockGlow.push(painted(rail, warnCol));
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
      for (const [list, mat] of [[c.glow, glowMat], [c.frame, frameMat]]) {
        if (!list.length) continue;
        c.group.add(new THREE.Mesh(mergeGeometries(list), mat));
        for (const geo of list) geo.dispose();
      }
      if (c.blockGlow?.length) {
        c.blocks.add(new THREE.Mesh(mergeGeometries(c.blockGlow), glowMat));
        for (const geo of c.blockGlow) geo.dispose();
      }
      c.glow = c.frame = c.blockGlow = null;
    }
    this.chunks = chunks.filter(Boolean);
    this.reach = theme.fog[2] + 5;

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
