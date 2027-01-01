// The scenery beside the track: towers, palms, rock, crystals, satellites. It only ever
// stands where the track never passes, so it is backdrop and nothing else.
//
// Each kind is welded into one mesh for the whole track (city towers into two), and each
// frame only the pieces near enough to be seen are drawn: that leaves room for shapes with
// some detail to them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK, LOOK } from '../config.js';
import { frameAt, newFrame, splitAt } from '../sim/track.js';
import { mulberry32, range } from '../sim/rng.js';
import { RIG } from './lighting.js';
import { litMaterial, glossyTexture, bright } from './materials.js';
import { canvasTex, once, rng } from './textures.js';
import { lighter, tooSmall, tallOf } from './detail.js';
import { stationTextures, plated } from './landmarks.js';
import './sky.js'; // the haze

const SPLIT_ROOM = 10;
const DEPTH = 700;     // how far columns run down into the haze
const S = LOOK.SKY;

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

// ---------- One mesh, drawn in part ----------
// `items` are { geos, x, y, z, r, column }. Welds them all, and as the camera moves and turns
// writes the list of triangles again with only the items that are in view and not yet lost in
// the haze. Far ones use their lighter list of triangles, if their shape brings one
// (`userData.light`).
const here = new THREE.Vector3(), gaze = new THREE.Vector3(), ball = new THREE.Sphere(), view = new THREE.Frustum(), lens = new THREE.Matrix4();
export function weld(items, material, far) {
  if (!items.length) return null;
  const flat = [], spans = [], few = [];
  let points = 0, at = 0, small = 0;
  for (const it of items) {
    const span = { ...it, geos: null, from: at, count: 0, lightFrom: small, lightCount: 0 };
    let tall = 0;
    for (const g of it.geos) {
      if (it.column) { g.computeBoundingBox(); tall = Math.max(tall, g.boundingBox.max.y); }
      const light = g.userData.light ?? g.index.array;
      for (const i of light) few.push(i + points);
      small += light.length; at += g.index.count; points += g.attributes.position.count;
      flat.push(g);
    }
    span.count = at - span.from; span.lightCount = small - span.lightFrom; span.top = tall;
    spans.push(span);
  }
  const geo = mergeGeometries(flat);
  for (const g of flat) g.dispose();
  const all = geo.index.array.slice(), light = new all.constructor(few), live = geo.index.array;
  geo.index.setUsage(THREE.DynamicDrawUsage);
  const mesh = new THREE.Mesh(geo, material), last = new THREE.Vector3(Infinity, 0, 0), looked = new THREE.Vector3();
  let zoom = 0, detail = 0;
  const { PROPS_STEP: STEP, PROPS_TURN: TURN } = S;
  mesh.frustumCulled = false;
  // Everything within this much more than the picture is listed, so a small move or turn of
  // the camera needs no new list.
  const spare = Math.sin(TURN * 1.5), still = Math.cos(TURN);
  mesh.onBeforeRender = (renderer, scene, camera) => {
    here.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(gaze);
    const lean = camera.projectionMatrix.elements[5], fine = tooSmall(LOOK.DETAIL.PROPS, camera, tallOf(renderer));
    if (here.distanceToSquared(last) < STEP ** 2 && gaze.dot(looked) > still && Math.abs(lean / zoom - 1) < TURN / 2 && fine > detail * 0.8 && fine < detail * 1.25) return;
    last.copy(here); looked.copy(gaze); zoom = lean; detail = fine;
    view.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Nearest first, so that what a tower hides is not worked out and then painted over.
    for (const p of spans) p.away = (p.x - here.x) ** 2 + (p.z - here.z) ** 2 + (p.column ? 0 : (p.y - here.y) ** 2);
    spans.sort((a, b) => a.away - b.away);
    let n = 0;
    for (const p of spans) {
      const reach = far + p.r + STEP, d2 = p.away;
      if (d2 > reach * reach) continue;
      if (!inView(p, far, spare)) continue;
      const small = d2 > fine * fine, from = small ? p.lightFrom : p.from, count = small ? p.lightCount : p.count;
      live.set((small ? light : all).subarray(from, from + count), n);
      n += count;
    }
    geo.index.clearUpdateRanges();
    geo.index.addUpdateRange(0, n);
    geo.index.needsUpdate = true;
    geo.setDrawRange(0, n);
  };
  return mesh;
}
// Is any of a piece inside the picture, or nearly? A column is a stick from its top down as
// far as can be seen, tried a stretch at a time.
function inView(p, far, spare) {
  const step = p.column ? Math.max(40, p.r * 2) : 0, low = here.y - far;
  for (let y = p.column ? p.top : p.y; ; y -= step) {
    ball.center.set(p.x, y - step / 2, p.z);
    ball.radius = p.r + step / 2 + S.PROPS_STEP + ball.center.distanceTo(here) * spare;
    if (view.intersectsSphere(ball)) return true;
    if (!step || y - step < low) return false;
  }
}

// ---------- Small builders ----------
// Shapes with flat sides, corner by corner: { quad, tri } collect them, done() hands back a
// geometry with position, normal, uv and color, which is what every kind here is made of.
export function shape() {
  const pos = [], nor = [], uv = [], col = [], idx = [], ab = new THREE.Vector3(), ac = new THREE.Vector3(), white = [1, 1, 1];
  const face = (pts, uvs, cols, normal) => {
    const n = pos.length / 3;
    if (!normal) { ab.fromArray(pts[1]).sub(ac.fromArray(pts[0])); ac.fromArray(pts[2]).sub(new THREE.Vector3().fromArray(pts[0])); normal = ab.cross(ac).normalize().toArray(); }
    pts.forEach((p, i) => { pos.push(...p); nor.push(...(Array.isArray(normal[0]) ? normal[i] : normal)); uv.push(...(uvs ? uvs[i] : [0, 0])); col.push(...(cols ? cols[i] || cols[0] : white)); });
    for (let i = 2; i < pts.length; i++) idx.push(n, n + i - 1, n + i);
  };
  const done = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
    return g;
  };
  return { face, done };
}
export const rgb = (hex, gain = 1) => new THREE.Color(hex).multiplyScalar(gain).toArray();
const wide32 = (geo) => { if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]); geo.setIndex(new THREE.Uint32BufferAttribute(geo.index.array, 1)); return geo; };

// ---------- City: towers ----------
export const BAY = 48; // meters one tile of facade covers, both ways: 16 bays of 3 m, 12 floors of 4 m
export const FLOORS = 12, BAYS = 16;
const facade = () => glossyTexture('facade', 1024, 1024, (g, w, h) => {
  const rand = rng(202), bw = w / BAYS, fh = h / FLOORS;
  g.fillStyle = '#5d6480'; g.fillRect(0, 0, w, h);
  for (let f = 0; f < FLOORS; f++) for (let b = 0; b < BAYS; b++) {
    g.fillStyle = ['#161b30', '#1a2038', '#12172a'][Math.floor(rand() * 3)];
    g.fillRect(b * bw + 8, f * fh + 16, bw - 16, fh - 30);
  }
  // Stone piers every fourth bay, a service floor of louvres every sixth.
  g.fillStyle = '#7a809c'; for (let b = 0; b < BAYS; b += 4) g.fillRect(b * bw - 9, 0, 18, h);
  for (let f = 5; f < FLOORS; f += 6) { g.fillStyle = '#474c64'; g.fillRect(0, f * fh, w, fh); g.fillStyle = '#23273a'; for (let y = 10; y < fh - 6; y += 12) g.fillRect(0, f * fh + y, w, 6); }
  g.fillStyle = 'rgba(8,9,20,0.35)'; for (let f = 0; f < FLOORS; f++) g.fillRect(0, f * fh, w, 5);
}, (g, w, h) => {
  const bw = w / BAYS, fh = h / FLOORS;
  g.fillStyle = '#383838'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffffff';
  for (let f = 0; f < FLOORS; f++) if (f % 6 !== 5) for (let b = 0; b < BAYS; b++) g.fillRect(b * bw + 8, f * fh + 16, bw - 16, fh - 30);
});
const facadeGlow = () => once('facade-glow', () => canvasTex(1024, 1024, (g, w, h) => {
  const rand = rng(203), bw = w / BAYS, fh = h / FLOORS, warm = ['#ffc27a', '#ffb060', '#ffd9a8', '#ffcb8c'], cool = ['#a8d8ff', '#d8ecff'];
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  for (let f = 0; f < FLOORS; f++) {
    if (f % 6 === 5) { g.fillStyle = '#ff9a3c'; g.fillRect(0, f * fh + 2, w, 4); continue; }
    const office = rand() < 0.25, tone = office ? cool[Math.floor(rand() * 2)] : null;
    for (let b = 0; b < BAYS; b++) {
      if (rand() > (office ? 0.85 : 0.40)) continue;
      const x = b * bw + 8, y = f * fh + 16, ww = bw - 16, hh = fh - 30, c = tone || warm[Math.floor(rand() * warm.length)];
      // Brightest at the ceiling lamps, and often a blind half down or someone at the glass.
      const grad = g.createLinearGradient(0, y, 0, y + hh);
      grad.addColorStop(0, c); grad.addColorStop(1, 'rgba(60,34,18,1)');
      g.globalAlpha = 0.35 + rand() * 0.65; g.fillStyle = grad; g.fillRect(x, y, ww, hh); g.globalAlpha = 1;
      g.fillStyle = '#120c0c';
      if (rand() < 0.3) g.fillRect(x, y, ww, hh * (0.2 + rand() * 0.5));
      g.fillRect(x + ww / 2 - 1.5, y, 3, hh);
      if (rand() < 0.2) { g.beginPath(); g.arc(x + 8 + rand() * (ww - 16), y + hh * 0.55, 4, 0, 7); g.fill(); g.fillRect(x + 8 + rand() * (ww - 16) - 5, y + hh * 0.62, 10, hh * 0.4); }
    }
  }
}, { scale: 1 }));

// The signs: four tall blades, three wide screens, and a white patch for plain strips.
const BLADES = [['HOTEL', '#ff3d6a'], ['RAMEN', '#ffb020'], ['METRO', '#3aa8ff'], ['VOLT', '#ffe04a']];
const SCREENS = [['SYNTH//CORP', 'UPGRADE EVERYTHING', '#c03aff', '#3a1060'], ['COCO VOLT', 'ICED · CHARGED', '#ffb020', '#5a1a10'], ['LASER LEAGUE', 'TONIGHT · CIRCUIT 01', '#3ad8ff', '#0a2450']];
const signSheet = () => once('city-signs', () => canvasTex(1024, 512, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  BLADES.forEach(([word, col], i) => {
    const x = i * 128;
    g.fillStyle = '#0c0a14'; g.fillRect(x, 0, 128, h);
    g.strokeStyle = col; g.lineWidth = 7; g.beginPath(); g.roundRect(x + 11, 11, 106, h - 22, 18); g.stroke();
    g.fillStyle = col; g.font = '900 84px Arial, sans-serif';
    [...word].forEach((ch, k) => g.fillText(ch, x + 64, 36 + (h - 72) * (k + 0.5) / word.length + 4, 84));
  });
  SCREENS.forEach(([word, sub, col, back], i) => {
    const y = i * 140, grad = g.createLinearGradient(512, y, 1024, y + 140);
    grad.addColorStop(0, back); grad.addColorStop(1, col);
    g.fillStyle = grad; g.fillRect(512, y, 512, 136);
    g.fillStyle = 'rgba(255,255,255,0.16)'; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(930, y + 70, 24 + k * 26, 0, 7); g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,0.25)'; g.stroke(); }
    g.fillStyle = '#ffffff'; g.font = '900 62px Arial, sans-serif'; g.fillText(word, 730, y + 56, 410);
    g.font = '700 26px Arial, sans-serif'; g.fillText(sub, 730, y + 104, 400);
  });
  g.fillStyle = '#fff'; g.fillRect(512, 424, 512, 88);
}, { repeat: false, scale: 1 }));
export const WHITE = [0.75, 0.08];
// What towers wear: the wall of windows, and the sheet of signs (blades on the left half,
// screens on the right, a white patch at WHITE for plain lit strips).
export const cityMaterials = () => ({
  wall: litMaterial({ map: facade(), glowMap: facadeGlow(), glow: S.WINDOWS, gloss: 0.75, glossMap: true, vertexColors: true }),
  sign: once('sign-material', () => Object.assign(new THREE.MeshBasicMaterial({ map: signSheet(), vertexColors: true }), { userData: { keep: true } })),
});

function tower(w, d, x, y, z, r) {
  const wall = shape(), sign = shape();
  const top = y + range(r, -50, 110), shade = rgb(['#8c94b8', '#a89cc0', '#7c90b4', '#b4a498', '#8888a8'][Math.floor(r() * 5)]);
  const neonCol = ['#ffb030', '#ff3355', '#ff8a30', '#3aa8ff', '#ffe04a', '#ff4a8a'][Math.floor(r() * 6)];
  const shift = Math.floor(r() * FLOORS), cut = Math.min(w, d) * range(r, 0.12, 0.3);
  // A body with its corners cut off, from y0 to y1; the roof stays plain.
  const ring = (hw, hd, c) => [[-hw + c, hd], [hw - c, hd], [hw, hd - c], [hw, -hd + c], [hw - c, -hd], [-hw + c, -hd], [-hw, -hd + c], [-hw, hd - c]];
  const body = (hw, hd, c, y0, y1) => {
    const pts = ring(hw, hd, c), V = (v) => (v - top) / BAY + shift / FLOORS;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % 8], len = Math.hypot(q[0] - p[0], q[1] - p[1]), reps = Math.max(1, Math.round(len / 3)) / BAYS;
      wall.face([[x + p[0], y0, z + p[1]], [x + q[0], y0, z + q[1]], [x + q[0], y1, z + q[1]], [x + p[0], y1, z + p[1]]], [[0, V(y0)], [reps, V(y0)], [reps, V(y1)], [0, V(y1)]], [shade]);
    });
    // The roof takes its color from a spot of plain wall.
    wall.face(pts.map(([a, b]) => [x + a, y1, z + b]), pts.map(() => [0.001, 0.995]), [shade.map((v) => v * 0.6)], [0, 1, 0]);
  };
  const strip = (hw, hd, c, at, tall, col, gain) => {
    const pts = ring(hw, hd, c), k = rgb(col, gain);
    pts.forEach((p, i) => { const q = pts[(i + 1) % 8]; sign.face([[x + p[0], at, z + p[1]], [x + q[0], at, z + q[1]], [x + q[0], at + tall, z + q[1]], [x + p[0], at + tall, z + p[1]]], [WHITE, WHITE, WHITE, WHITE], [k]); });
  };
  const steps = 1 + Math.floor(r() * 3), heights = [top - 40 * (steps - 1) - (steps > 1 ? range(r, 0, 25) : 0)];
  let hw = w / 2, hd = d / 2, c = cut, y0 = top - DEPTH;
  for (let k = 0; k < steps; k++) {
    const y1 = k === steps - 1 ? top : heights[0] + k * range(r, 22, 38);
    body(hw, hd, c, y0, y1);
    if (k === steps - 1 || r() < 0.4) strip(hw + 0.35, hd + 0.35, c, y1 - 1.5, 0.9, neonCol, 1.7);
    y0 = y1; hw *= 0.74; hd *= 0.74; c *= 0.74;
  }
  // On the roof: a plant room and perhaps a mast with a red lamp.
  hw /= 0.74; hd /= 0.74;
  const ph = range(r, 3, 7);
  body(hw * 0.5, hd * 0.5, hw * 0.1, top, top + ph);
  if (r() < 0.5) {
    const tall = range(r, 14, 40), k = 0.45;
    wall.face([[x - k, top + ph, z], [x + k, top + ph, z], [x, top + ph + tall, z]], null, [shade], [0, 0, 1]);
    wall.face([[x + k, top + ph, z], [x - k, top + ph, z], [x, top + ph + tall, z]], null, [shade], [0, 0, -1]);
    const red = rgb('#ff2a3a', 2.4), e = 0.9, ty = top + ph + tall;
    for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) sign.face([[x + a * e, ty, z + b * e], [x + b * e, ty, z - a * e], [x, ty + 1.6, z]], [WHITE, WHITE, WHITE], [red]);
  }
  // A blade standing out from a corner, or a screen on a face.
  if (r() < 0.6) {
    const i = Math.floor(r() * 4), tall = range(r, 26, 44), wide = tall / 4, u0 = i / 8, y1 = top - range(r, 8, 45) - (steps > 1 ? 40 : 0), k = rgb('#ffffff', 1.5);
    const sx = r() < 0.5 ? -1 : 1, sz = r() < 0.5 ? -1 : 1, px = x + sx * (w / 2 - cut * 0.4), pz = z + sz * (d / 2 - cut * 0.4), dx = sx * 0.7071, dz = sz * 0.7071;
    const a = [px + dx, pz + dz], b = [px + dx * (1 + wide), pz + dz * (1 + wide)];
    const uvs = [[u0, 0], [u0 + 0.125, 0], [u0 + 0.125, 1], [u0, 1]];
    sign.face([[a[0], y1 - tall, a[1]], [b[0], y1 - tall, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], uvs, [k]);
    sign.face([[b[0], y1 - tall, b[1]], [a[0], y1 - tall, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]], uvs, [k]);
  }
  if (r() < 0.5) {
    const i = Math.floor(r() * 3), y1 = Math.min(heights[0], top) - range(r, 6, 60), onX = r() < 0.5, side = r() < 0.5 ? -1 : 1, half = (onX ? d : w) / 2 - cut, tall = half * 2 * 0.27, off = (onX ? w : d) / 2 + 0.6, v1 = 1 - (i * 140) / 512, v0 = v1 - 136 / 512;
    const p = (s, yy) => (onX ? [x + side * off, yy, z - side * s * half] : [x + side * s * half, yy, z + side * off]);
    sign.face([p(-1, y1 - tall), p(1, y1 - tall), p(1, y1), p(-1, y1)], [[0.5, v0], [1, v0], [1, v1], [0.5, v1]], [rgb('#ffffff', 1.25)]);
  }
  return { wall: wall.done(), sign: sign.done() };
}

// ---------- Coast: palms ----------
// One sheet: bark on the left quarter, a feathered leaf on the rest (see-through round it).
const palmSheet = () => once('palm', () => canvasTex(512, 256, (g, w, h) => {
  const rand = rng(81);
  // The color runs on under the clear parts, so that leaf edges don't turn dark.
  g.fillStyle = 'rgba(70,120,70,0.004)'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#8a6a5c'; g.fillRect(0, 0, 118, h);
  for (let y = 0; y < h; y += 32) {
    const grad = g.createLinearGradient(0, y, 0, y + 32);
    grad.addColorStop(0, '#b08a70'); grad.addColorStop(0.75, '#7c5a50'); grad.addColorStop(1, '#4c3238');
    g.fillStyle = grad; g.fillRect(0, y, 118, 32);
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(50,26,30,${rand() * 0.3})`; g.fillRect(rand() * 118, y + rand() * 20, 1.5, 12); }
  }
  // The leaf lies along x from its stalk at the left; the long leaflets are swept to the tip.
  const mid = h / 2, x0 = 134, len = w - x0 - 6;
  for (let i = 0; i < 46; i++) for (const side of [-1, 1]) {
    const t = i / 45, x = x0 + t * len * 0.93, reach = (h / 2 - 8) * Math.pow(Math.sin(Math.PI * (0.13 + 0.80 * t)), 0.7), sweep = 26 + 26 * t;
    const v = Math.floor(rand() * 40);
    g.fillStyle = `rgb(${52 + v},${128 + v * 1.4},${74 + v * 0.6})`;
    g.beginPath(); g.moveTo(x - 1, mid);
    g.quadraticCurveTo(x + sweep * 0.25, mid + side * reach * 0.6, x + sweep, mid + side * reach);
    g.quadraticCurveTo(x + sweep * 0.55 + 5, mid + side * reach * 0.5, x + 9, mid);
    g.fill();
  }
  g.fillStyle = '#c8c070'; g.beginPath(); g.moveTo(x0 - 8, mid - 5); g.lineTo(w - 10, mid - 1); g.lineTo(w - 10, mid + 1); g.lineTo(x0 - 8, mid + 5); g.fill();
}, { repeat: false, scale: 1 }));

function palm(len, x, y, z, r) {
  const geos = [], top = y + range(r, 0, 32), lean = range(r, 2, 7), way = r() * 6.28, lx = Math.cos(way), lz = Math.sin(way);
  // The trunk: straight up out of the haze, then a gentle bow to the crown.
  const rows = [[-DEPTH, 0], [-60, 0], [-34, 0.02], [-22, 0.12], [-13, 0.32], [-6, 0.62], [0, 1]], SIDES = 9;
  const pos = [], nor = [], uv = [], col = [], idx = [];
  rows.forEach(([dy, bow], i) => {
    const rad = i === 0 ? 1.7 : i === 1 ? 1.35 : 0.72 + 0.28 * (-dy / 34), ox = x + lx * lean * bow, oz = z + lz * lean * bow;
    for (let k = 0; k <= SIDES; k++) { const a = (k / SIDES) * Math.PI * 2; pos.push(ox + Math.cos(a) * rad, top + dy, oz + Math.sin(a) * rad); nor.push(Math.cos(a), 0, Math.sin(a)); uv.push((k % 2 ? 0.02 : 0.2), 0.5 + dy / 9); col.push(1, 0.92, 0.95); }
    if (i) for (let k = 0; k < SIDES; k++) { const n = (i - 1) * (SIDES + 1) + k, m = n + SIDES + 1; idx.push(n, m, n + 1, n + 1, m, m + 1); }
  });
  const cx = x + lx * lean, cz = z + lz * lean;
  // Chrome collars with a ring of light, the mark of this coast.
  for (const [dy, bow, rad] of [[-13, 0.32, 1.02], [-22, 0.12, 1.1]]) {
    const n = pos.length / 3, glow = bright('#ff9a4a', 2.6);
    [[-0.5, 0], [0.5, 0]].forEach(([e]) => { for (let k = 0; k <= SIDES; k++) { const a = (k / SIDES) * Math.PI * 2; pos.push(x + lx * lean * bow + Math.cos(a) * rad, top + dy + e * 0.5, z + lz * lean * bow + Math.sin(a) * rad); nor.push(Math.cos(a), 0, Math.sin(a)); uv.push(0.1, 0.99); col.push(glow.r * 1.6, glow.g * 1.6, glow.b * 1.6); } });
    for (let k = 0; k < SIDES; k++) idx.push(n + k, n + k + SIDES + 1, n + k + 1, n + k + 1, n + k + SIDES + 1, n + k + SIDES + 2);
  }
  // The crown: long fronds that rise, arch over and hang, each folded along its rib.
  const FRONDS = 15, N = 6, turn = r() * 6.28;
  for (let i = 0; i < FRONDS; i++) {
    const tier = i % 3, a = turn + i * 2.4 + (r() - 0.5) * 0.3, L = len * (0.82 + r() * 0.3), ca = Math.cos(a), sa = Math.sin(a), n0 = pos.length / 3;
    const rise = [1.05, 0.55, 0.05][tier], fall = [1.05, 1.15, 1.1][tier], half = L * 0.19;
    const g = [0.95 + r() * 0.25, 1, 0.8 + r() * 0.2];
    for (let k = 0; k <= N; k++) {
      const t = k / N, out = L * (t - 0.18 * t * t * t), up = L * (rise * t - fall * t * t), dip = half * (0.35 + 0.5 * t);
      const slope = Math.atan2(rise - 2 * fall * t, 1), ny = Math.cos(slope), nh = -Math.sin(slope), light = 0.55 + 0.6 * t;
      for (const side of [-1, 0, 1]) {
        pos.push(cx + ca * out - sa * side * half, top + up - (side ? dip * 0.6 : 0), cz + sa * out + ca * side * half);
        // Rounder than it is, so that the fold shows as a soft change of light.
        const nx = ca * nh - sa * side * 0.55, nz = sa * nh + ca * side * 0.55, l = Math.hypot(nx, ny, nz);
        nor.push(nx / l, ny / l, nz / l); uv.push(0.255 + 0.74 * t, 0.5 + side * 0.485); col.push(g[0] * light, g[1] * light, g[2] * light);
      }
      if (k < N) for (const s of [0, 1]) { const b = n0 + k * 3 + s; idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  // Far off: a trunk of three sides, and fronds bent once instead of five times.
  const far = [], bends = [0, 3, 6], up = [0, 1, 3, 6];
  for (let i = 1; i < up.length; i++) for (let k = 0; k < SIDES; k += 3) {
    const n = up[i - 1] * (SIDES + 1) + k, m = up[i] * (SIDES + 1) + k;
    far.push(n, m, n + 3, n + 3, m, m + 3);
  }
  for (let i = 0; i < FRONDS; i++) for (let k = 1; k < bends.length; k++) for (const s of [0, 1]) {
    const crown = pos.length / 3 - (FRONDS - i) * (N + 1) * 3, a = crown + bends[k - 1] * 3 + s, b = crown + bends[k] * 3 + s;
    far.push(a, a + 1, b, a + 1, b + 1, b);
  }
  geo.userData.light = far;
  geos.push(geo);
  return geos;
}

// ---------- Forge: basalt ----------
const rock = () => glossyTexture('basalt-wall', 512, 512, (g, w, h) => {
  const rand = rng(27);
  g.fillStyle = '#5c5a62'; g.fillRect(0, 0, w, h);
  // Broad weathered bands, and joints where the columns have snapped across.
  for (let i = 0; i < 120; i++) {
    const x = rand() * w, y = rand() * h, rw = 30 + rand() * 90, rh = 10 + rand() * 40, a = 0.05 + rand() * 0.12;
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { g.fillStyle = rand() < 0.5 ? `rgba(30,18,20,${a})` : `rgba(170,140,130,${a})`; g.beginPath(); g.ellipse(x + dx, y + dy, rw, rh, 0, 0, 7); g.fill(); }
  }
  for (let i = 0; i < 4; i++) { const y = (i + rand() * 0.7) * h / 4; g.strokeStyle = 'rgba(24,18,24,0.45)'; g.lineWidth = 3 + rand() * 9; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 14, w * 0.7, y - 14, w, y); g.stroke(); }
}, (g, w, h) => { g.fillStyle = '#909090'; g.fillRect(0, 0, w, h); });

function spire(radius, x, y, z, r) {
  // Hexagonal columns packed like organ pipes: tallest in the middle, broken off uneven.
  const s = shape(), col = radius * 0.36, tops = y + range(r, -30, 45), crown = range(r, 22, 60), turn = r() * 1.05;
  const spots = [[0, 0]];
  for (let k = 0; k < 6; k++) spots.push([1, k]);
  for (let k = 0; k < 12; k++) if (r() < 0.55) spots.push([2, k]);
  const cold = rgb('#8f97b0'), warm = rgb('#b8583a', 0.8), hot = rgb('#ff4a10', 1.5);
  const columns = spots.map(([ringNo, k]) => {
    const a = turn + (ringNo === 2 ? k * Math.PI / 6 : k * Math.PI / 3), d = ringNo * col * (ringNo === 2 && k % 2 ? 1.5 : 1.732);
    const top = tops + crown * (1 - ringNo * 0.42) * (0.75 + 0.5 * r()) - (ringNo === 2 ? range(r, 0, 60) : 0);
    return { px: x + Math.cos(a) * d, pz: z + Math.sin(a) * d, top, u: r(), tint: 0.8 + r() * 0.4, tilt: (r() - 0.5) * 0.5 };
  });
  for (const { px, pz, top, u, tint, tilt } of columns) {
    // Each stands on its own a little way up, then all are lost in the glow below.
    const rows = [[top - DEPTH, 1, hot], [top - 260, 1, warm], [top - 95, 1, cold], [top - 0.14 * col * 4, 0.985, cold], [top, 0.8, cold]];
    const c6 = (i, f) => { const b = turn + Math.PI / 6 + (i * Math.PI) / 3; return [px + Math.cos(b) * col * f, pz + Math.sin(b) * col * f]; };
    const up = (i, yy, j) => (j < 3 ? yy : yy + tilt * Math.cos((i * Math.PI) / 3) * col), mul = (c) => c.map((v) => v * tint);
    for (let i = 0; i < 6; i++) {
      // Two that stand side by side hide each other's faces, up to just under the lower top.
      const out = turn + ((i + 1) * Math.PI) / 3, nx = px + Math.cos(out) * col * 1.732, nz = pz + Math.sin(out) * col * 1.732;
      const by = columns.find((c) => Math.hypot(c.px - nx, c.pz - nz) < col * 0.1), hidden = by ? by.top - col : -Infinity;
      for (let j = 0; j < rows.length - 1; j++) {
        let [y0, f0, c0] = rows[j];
        const [y1, f1, c1] = rows[j + 1];
        if (y1 <= hidden) continue;
        if (y0 < hidden) { const t = (hidden - y0) / (y1 - y0); c0 = c0.map((v, k) => v + (c1[k] - v) * t); f0 += (f1 - f0) * t; y0 = hidden; }
        const p = c6(i, f0), q = c6(i + 1, f0), p1 = c6(i, f1), q1 = c6(i + 1, f1), u0 = u + i * 0.13;
        s.face([[q[0], up(i + 1, y0, j), q[1]], [p[0], up(i, y0, j), p[1]], [p1[0], up(i, y1, j + 1), p1[1]], [q1[0], up(i + 1, y1, j + 1), q1[1]]], [[u0 + 0.13, y0 / 40], [u0, y0 / 40], [u0, y1 / 40], [u0 + 0.13, y1 / 40]], [mul(c0), mul(c0), mul(c1), mul(c1)]);
      }
    }
    s.face([5, 4, 3, 2, 1, 0].map((i) => { const p = c6(i, 0.8); return [p[0], up(i, top, 4), p[1]]; }), [0, 1, 2, 3, 4, 5].map((i) => [0.1 * Math.cos(i), 0.1 * Math.sin(i)]), [cold.map((v) => v * 1.25)]);
  }
  // The outer columns are drawn first, since they hide most of the inner ones.
  const geo = s.done(), ix = geo.index.array, out = ix.slice();
  for (let i = 0; i < ix.length; i += 3) out.set(ix.subarray(i, i + 3), ix.length - 3 - i);
  geo.setIndex(new THREE.BufferAttribute(out, 1));
  return [geo];
}

// ---------- Veil: starglass ----------
// Light goes into a crystal, bends, and comes out in another color, so what you see in it
// is the sky from somewhere else. Two looks at the sky's reflection: one bent through, one
// off the front.
let glassy = null;
const starglass = () => (glassy ??= Object.assign(new THREE.ShaderMaterial({
  fog: true, vertexColors: true,
  uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...RIG },
  vertexShader: `
    varying vec3 vN, vRay, vTint;
    #include <common>
    #include <fog_pars_vertex>
    void main() {
      vN = normal; vTint = color; vRay = position - cameraPosition;
      vec4 mvPosition = viewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `
    varying vec3 vN, vRay, vTint;
    uniform samplerCube uRigEnv; uniform float uRigEnvPower; uniform vec3 uRigSun, uRigSunCol;
    #include <common>
    #include <fog_pars_fragment>
    void main() {
      vec3 eye = normalize(vRay), n = normalize(vN);
      float face = clamp(-dot(eye, n), 0.0, 1.0), rim = pow(1.0 - face, 4.0);
      vec3 through = textureLod(uRigEnv, refract(eye, n, 0.66), 1.5).rgb, off = textureLod(uRigEnv, reflect(eye, n), 0.5).rgb;
      vec3 c = vTint * (0.06 + 1.9 * through * (0.35 + 0.65 * face)) + (off * (0.22 + 0.78 * rim)) * uRigEnvPower;
      c += vTint * uRigSunCol * (0.55 * max(0.0, dot(n, uRigSun)) + 0.5 * pow(max(0.0, dot(eye, uRigSun)), 6.0));
      // Planes inside it catching the light, brightest where the shard is thin.
      float inner = pow(abs(sin(dot(refract(eye, n, 0.66), vec3(7.0, 11.0, 5.0)) + dot(n, vec3(3.0, 5.0, 9.0)) * 4.0)), 6.0);
      c += mix(vTint, vec3(1.0), 0.35) * inner * (0.20 + 0.45 * dot(through, vec3(0.333)));
      gl_FragColor = vec4(c, 1.0);
      #include <fog_fragment>
    }`,
}), { userData: { keep: true } }));

function crystal(size, stretch, x, y, z, r) {
  const s = shape(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6.28, r() * 6.28, r() * 6.28)), v = new THREE.Vector3();
  const deep = ['#10b89a', '#7a4ae0', '#2aa8d0', '#a040c8'], k = Math.floor(r() * 4), base = rgb(deep[k]), tip = rgb(['#b8fff0', '#e0b8ff', '#c0f4ff', '#ffc0f0'][k]);
  // One long shard and a few shorter ones growing out from its waist.
  const shards = [[0, 0, size * stretch, size * 0.5]], n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) shards.push([(i / n) * 6.28 + r(), range(r, 0.45, 0.95), size * stretch * range(r, 0.4, 0.7), size * range(r, 0.22, 0.36)]);
  for (const [a, out, len, rad] of shards) {
    const dir = new THREE.Vector3(Math.sin(out) * Math.cos(a), Math.cos(out), Math.sin(out) * Math.sin(a)), turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir).premultiply(q);
    const put = (i, f, h) => { const b = (i * Math.PI) / 3 + a; return v.set(Math.cos(b) * rad * f * (i % 2 ? 0.8 : 1), h * len, Math.sin(b) * rad * f * (i % 2 ? 0.8 : 1)).applyQuaternion(turn).add({ x, y, z }).toArray(); };
    const low = out ? 0 : -0.62, rows = [[0, out ? 0 : -1, base], [0.9, low, base], [1, 0.28, base], [0.72, 0.66, tip], [0, 1, tip]];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
      const [f0, h0, c0] = rows[j], [f1, h1, c1] = rows[j + 1];
      if (f0 === 0) { if (!out) s.face([put(0, 0, h0), put(i, f1, h1), put(i + 1, f1, h1)], null, [c0, c1, c1]); }
      else if (f1 === 0) s.face([put(i + 1, f0, h0), put(i, f0, h0), put(0, 0, h1)], null, [c0, c0, c1]);
      else s.face([put(i + 1, f0, h0), put(i, f0, h0), put(i, f1, h1), put(i + 1, f1, h1)], null, [c0, c0, c1, c1]);
    }
  }
  return [s.done()];
}

// ---------- Orbital: satellites ----------
function satellite(size, x, y, z, r) {
  const parts = [], kind = Math.floor(r() * 3), k = size, lamp = r() < 0.5 ? 'cyan' : 'amber';
  const tube = (r0, r1, h, seg = 14) => new THREE.CylinderGeometry(r1, r0, h, seg, 1);
  parts.push(plated(tube(k * 0.3, k * 0.3, k * 1.1), 'hull', 3));
  parts.push(plated(tube(k * 0.3, k * 0.16, k * 0.22).translate(0, k * 0.66, 0), 'plain', 2), plated(tube(k * 0.18, k * 0.3, k * 0.22).translate(0, -k * 0.66, 0), 'plain', 2));
  parts.push(plated(new THREE.TorusGeometry(k * 0.31, k * 0.018, 5, 20).rotateX(Math.PI / 2).translate(0, k * 0.4, 0), lamp, 1));
  if (kind < 2) for (const side of [-1, 1]) { // wings
    parts.push(plated(new THREE.BoxGeometry(k * 1.3, k * 0.42, k * 0.025).translate(side * k * 1.05, 0, 0), 'solar', 3));
    parts.push(plated(new THREE.BoxGeometry(k * 1.36, k * 0.03, k * 0.05).translate(side * k * 1.0, k * 0.22, 0), 'plain', 1), plated(new THREE.BoxGeometry(k * 0.03, k * 0.03, k * 0.03).translate(side * k * 1.72, 0, 0), 'amber', 1));
  } else { // a ring of tanks
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; parts.push(plated(new THREE.CapsuleGeometry(k * 0.2, k * 0.5, 4, 10).translate(Math.cos(a) * k * 0.52, 0, Math.sin(a) * k * 0.52), 'plain', 1, { color: '#e8d8ff' })); }
  }
  if (kind === 1) parts.push(plated(new THREE.SphereGeometry(k * 0.4, 16, 5, 0, 6.29, 0, 1.0).translate(0, -k * 0.4, 0).rotateX(Math.PI).translate(0, k * 0.55, 0), 'plain', 1));
  const geo = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  geo.userData.light = lighter(geo, LOOK.DETAIL.PROPS, false);
  geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6.28, r() * 6.28, r() * 6.28))).translate(x, y, z);
  return [wide32(geo)];
}

// ---------- All of it ----------
export function buildProps(theme, track, seed) {
  if (!theme.props) return null;
  const rand = mulberry32((seed ^ 0x5ce7e4) >>> 0), group = new THREE.Group(), far = theme.fog[2];
  const add = (items, material) => { const m = weld(items, material, far); if (m) group.add(m); };
  const items = [];
  if (theme.props === 'towers') {
    const signs = [];
    scatter(track, rand, { gap: 13, reach: 130, column: true }, (r) => {
      const w = range(r, 16, 36), d = range(r, 16, 36);
      return { w, d, radius: Math.hypot(w, d) / 2 };
    }, ({ w, d, radius }, x, y, z, r) => {
      const { wall, sign } = tower(w, d, x, y, z, r), at = { x, y, z, r: radius + 12, column: true };
      items.push({ geos: [wall], ...at });
      if (sign.index.count) signs.push({ geos: [sign], ...at });
    });
    const { wall, sign } = cityMaterials();
    add(items, wall);
    add(signs, sign);
  } else if (theme.props === 'palms') {
    scatter(track, rand, { gap: 20, reach: 100, column: true }, (r) => ({ radius: 16, len: range(r, 11, 15) }), ({ len, radius }, x, y, z, r) => {
      items.push({ geos: palm(len, x, y, z, r), x, y, z, r: radius, column: true });
    });
    add(items, litMaterial({ map: palmSheet(), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4 }));
  } else if (theme.props === 'spires') {
    scatter(track, rand, { gap: 16, reach: 120, column: true }, (r) => ({ radius: range(r, 6, 15) }), ({ radius }, x, y, z, r) => {
      items.push({ geos: spire(radius, x, y, z, r), x, y, z, r: radius, column: true });
    });
    add(items, litMaterial({ map: rock(), gloss: 0.45, glossMap: true, vertexColors: true }));
  } else if (theme.props === 'crystals') {
    scatter(track, rand, { gap: 22, reach: 110, column: false }, (r) => { const size = range(r, 3, 8), stretch = range(r, 2, 3.4); return { size, stretch, radius: size * stretch }; }, ({ size, stretch, radius }, x, y, z, r) => {
      items.push({ geos: crystal(size, stretch, x, y, z, r), x, y, z, r: radius });
    });
    add(items, starglass());
  } else if (theme.props === 'satellites') {
    const { map, glowMap } = stationTextures();
    scatter(track, rand, { gap: 70, reach: 150, column: false }, (r) => { const size = range(r, 5, 13); return { size, radius: size * 1.8 }; }, ({ size, radius }, x, y, z, r) => {
      items.push({ geos: satellite(size, x, y, z, r), x, y, z, r: radius });
    });
    add(items, litMaterial({ map, glowMap, glow: S.WHEEL_GLOW, gloss: 0.5, glossMap: true, vertexColors: true }));
  }
  return group;
}
