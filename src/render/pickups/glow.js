// The light round the power-ups, as meshes for energy() in surfaces.js. A piece of light is a
// few flat sheets; what they look like and how they move is written on their corners, so one
// draw can hold a beam, a pool, rings and climbing arrows all at once.
import * as THREE from 'three';
import { FX, TRACK } from '../../config.js';

// The patterns energy() knows.
export const GLOW = 0, SHAFT = 1, LINE = 2, FLAME = 3, RUSH = 4, SPARK = 5, WAVE = 6;

export class Light {
  constructor() { this.a = { position: [], uv: [], tone: [], base: [], slide: [], cycle: [] }; }
  // Four corners in order round the sheet, each [x, y, z, u, v, brightness]. `o`:
  //   kind    a pattern above          hot    0 to 1, how white it burns
  //   hide    0 to 1, how much of what is behind it is hidden
  //   base    its middle [x, y, z]     facing 1: always turned to the camera, 2: turned to it
//                                    about its own Y axis, like a pillar, 3: its Z axis
  //   slide   how far it moves a cycle, from `phase` 0 to 1 in the cycle
  //   rate    cycles a second; 0 follows the copy's own progress
  //   grow    its size at the end      fades  true: dies away on the way
  quad(corners, { kind = LINE, hot = 0.5, hide = 0, base = [0, 0, 0], facing = 0, slide = [0, 0, 0], phase = 0, rate = 0, grow = 1, fades = false } = {}) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z, u, v, bright] = corners[i];
      this.a.position.push(x, y, z); this.a.uv.push(u, v);
      this.a.tone.push(bright, hot, hide, kind);
      this.a.base.push(...base, facing); this.a.slide.push(...slide, phase); this.a.cycle.push(rate, grow, fades ? 1 : 0);
    }
    return this;
  }
  // A square facing the camera, `w` by `h` from its middle.
  flare(w, h, bright, o) { return this.quad([[-w, -h, 0, -1, -1, bright], [w, -h, 0, 1, -1, bright], [w, h, 0, 1, 1, bright], [-w, h, 0, -1, 1, bright]], { kind: GLOW, facing: 1, ...o }); }
  // A band along a line: `at(t)` gives the middle, `across(t)` half its width as [x, y, z],
  // `bright(t)` its strength. `long` is how far v runs.
  ribbon(steps, at, across, bright, o, long = 1, from = 0) {
    const row = (i) => { const t = i / steps, p = at(t), w = across(t), b = bright(t), v = from + t * long; return [[p[0] - w[0], p[1] - w[1], p[2] - w[2], -1, v, b], [p[0] + w[0], p[1] + w[1], p[2] + w[2], 1, v, b]]; };
    for (let i = 0; i < steps; i++) { const [a, b] = row(i), [d, c] = row(i + 1); this.quad([a, b, c, d], o); }
    return this;
  }
  // A flat hoop round the Z axis: its band faces along Z, `w` half its width.
  hoop(r, w, steps, bright, o, long = 1) {
    return this.ribbon(steps, (t) => [Math.cos(t * Math.PI * 2) * r, Math.sin(t * Math.PI * 2) * r, 0], (t) => [Math.cos(t * Math.PI * 2) * w, Math.sin(t * Math.PI * 2) * w, 0], () => bright, o, long);
  }
  build() {
    const g = new THREE.BufferGeometry(), size = { position: 3, uv: 2, tone: 4, base: 4, slide: 4, cycle: 3 };
    for (const k in size) g.setAttribute(k, new THREE.Float32BufferAttribute(this.a[k], size[k]));
    return g;
  }
}

// How far the deck curves up, x meters across from the bottom.
const lift = (x) => TRACK.RADIUS - Math.sqrt(Math.max(0, TRACK.RADIUS ** 2 - x * x));

// A patch of light bent to lie on the deck.
function pool(l, r, long, bright, o, up = 0.06) {
  const n = 6;
  for (let i = 0; i < n; i++) {
    const u0 = (i / n) * 2 - 1, u1 = ((i + 1) / n) * 2 - 1, x0 = u0 * r, x1 = u1 * r;
    l.quad([[x0, lift(x0) + up, -long, u0, -1, bright], [x1, lift(x1) + up, -long, u1, -1, bright], [x1, lift(x1) + up, long, u1, 1, bright], [x0, lift(x0) + up, long, u0, 1, bright]], o);
  }
}
// A ring lying on the deck, whole or cut into `cuts` pieces.
function deckRing(l, r, w, steps, bright, o, cuts = 0, up = 0.09) {
  for (let i = 0; i < steps; i++) {
    if (cuts && (i % (steps / cuts)) >= (steps / cuts) * 0.62) continue;
    const pt = (q, k, u) => { const a = (k / steps) * Math.PI * 2, x = Math.cos(a) * q; return [x, lift(x) + up, Math.sin(a) * q, u, 0, bright]; };
    l.quad([pt(r - w, i, -1), pt(r + w, i, 1), pt(r + w, i + 1, 1), pt(r - w, i + 1, -1)], o);
  }
}

// Under and over a pickup on the deck: the pool of light and its rings, a ripple that keeps
// running out from it, the thread of light that holds it up, and the tall beam over it.
export function pickupLight() {
  const P = FX.PICKUP, l = new Light();
  pool(l, P.DECK_GLOW, P.DECK_GLOW * 1.2, P.DECK_GLOW_STRENGTH, { kind: GLOW, hot: 0.25 });
  deckRing(l, P.DECK_RING, 0.13, 28, 1.25, { hot: 0.45, hide: 0.5 });
  deckRing(l, P.DECK_RING + 0.5, 0.06, 24, 0.8, { hot: 0.2, hide: 0.3 }, 6);
  // Ripple: a wave on a flat square, just clear of the deck's curve at its edges.
  const w = P.DECK_RING * 1.5, y = lift(w) + 0.05;
  for (const s of [-1, 1]) l.quad([[0, 0.12, -w, 0, -1, 0.5], [s * w, y, -w, s, -1, 0.5], [s * w, y, w, s, 1, 0.5], [0, 0.12, w, 0, 1, 0.5]], { kind: WAVE, hot: 0.3, rate: 0.55 });
  // From the deck up into the holder's foot.
  const pillar = { kind: SHAFT, facing: 2 }, y0 = P.HOVER + (P.ORB + 0.05) * P.SIZE, H = P.BEAM_HEIGHT, f = P.BEAM_WIDTH;
  l.ribbon(1, (t) => [0, 0.1 + t * (P.HOVER - P.ORB * P.SIZE - 0.25), 0], (t) => [0.8 - 0.4 * t, 0, 0], (t) => 0.9 - t * 0.3, { ...pillar, hot: 0.4 }, 0.4);
  // And over the glass, fading out high above the track.
  const glow = [0, 1, 0.45, 0], tall = [y0, y0 + 1, y0 + (H - y0) * 0.42, H];
  for (let i = 0; i < 3; i++) l.ribbon(1, (t) => [0, tall[i + t], 0], () => [f, 0, 0], (t) => glow[i + t] * P.BEAM_GLOW, { ...pillar, hot: 0.12 }, (tall[i + 1] - tall[i]) * 0.1, tall[i] * 0.1);
  return l.build();
}

// A floating pickup's light, in meters with the lip at the origin and "up the wall" as +Y.
// The pickup hangs at y = `h`. Arrows climb from down the wall, over the lip and up to it.
export function floatLight(h) {
  const F = FX.FLOAT, l = new Light(), top = h + F.BEAM_OVER;
  const pillar = { kind: SHAFT, facing: 2 };
  l.ribbon(1, (t) => [0, t * h, 0], () => [0.85, 0, 0], () => F.BEAM_GLOW, { ...pillar, hot: 0.2 }, 0.6);
  l.ribbon(1, (t) => [0, t * (h - 1.2), 0], () => [0.09, 0, 0], () => 1.2, { kind: LINE, facing: 2, hot: 0.8, hide: 0.4 });
  // Past the pickup and on up, so it is seen from far down the track.
  l.ribbon(2, (t) => [0, h + 1.2 + t * (top - h - 1.2), 0], (t) => [0.9 - 0.3 * t, 0, 0], (t) => (t < 0.1 ? 0.2 : (1 - t) * 2 * F.BEAM_GLOW), { ...pillar, hot: 0.15 }, 1.2);
  // Where it stands on the lip: a lamp and a bright bar along the edge.
  l.flare(2.4, 2.4, 0.8, { hot: 0.6 });
  l.flare(4.2, 0.35, 0.7, { hot: 0.9 });
  for (const r of [0, 0.5]) l.ribbon(20, (t) => [Math.cos(t * Math.PI * 2) * 1.3, 0, Math.sin(t * Math.PI * 2) * 1.3], (t) => [Math.cos(t * Math.PI * 2) * 0.09, 0, Math.sin(t * Math.PI * 2) * 0.09], () => 1.3, { hot: 0.4, rate: 0.55, phase: r, slide: [0, h - 1.4, 0], grow: 0.45, fades: true });
  // Climbing arrows, always turned to show their shape.
  const from = -F.RUNWAY, way = h - 1.1 - from;
  for (let i = 0; i < F.CLIMBERS; i++) for (const s of [-1, 1]) {
    const w = 0.62, r = 0.5, t = 0.24;
    l.quad([[0, r, 0, -1, 0, 1.5], [0, r + t * 1.5, 0, 1, 0, 1.5], [s * w, t * 1.2, 0, 1, 0, 1.2], [s * w, 0, 0, -1, 0, 1.2]],
      { facing: 2, hot: 0.3, hide: 0.5, base: [0, from, 0], slide: [0, way, 0], phase: i / F.CLIMBERS, rate: F.CLIMB, grow: 0.55, fades: true });
  }
  return l.build();
}

// What a boosting bike wears, in the bike's own frame (it rides toward -Z): the flame, its
// hot spots, shock rings running back off the tail, light on the deck, and air rushing past.
export function boostLight() {
  const B = FX.BOOST, l = new Light(), y = 0.62, z0 = 1.0, L = B.FLAME_LENGTH, W = B.FLAME_WIDTH;
  // Three sheets crossed like a star, so it is round from any side.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + 0.3, c = Math.cos(a), s = Math.sin(a);
    l.ribbon(4, (t) => [0, y, z0 + t * L], () => [c * W * 0.72, s * W * 0.72, 0], () => B.FLAME_GLOW, { kind: FLAME, hot: 0.85, hide: 0.25 });
  }
  // From right behind the sheets are edge on: these are what shows there.
  l.flare(W * 0.8, W * 0.8, 0.4, { hot: 0.5, base: [0, y, z0 + 0.15] });
  l.flare(W * 1.7, 0.07, 0.8, { hot: 1, base: [0, y, z0 + 0.1] });
  for (const [t, r] of [[0.16, 0.3], [0.33, 0.24], [0.5, 0.17]]) l.flare(W * r, W * r, 1.2, { hot: 1, base: [0, y, z0 + t * L] });
  // The deck lit up under it.
  pool(l, 1.7, L * 0.75, B.POOL, { kind: GLOW, hot: 0.2, base: [0, 0, z0 + L * 0.35] }, 0.1);
  // Shock rings: each opens out and thins as it falls behind.
  const n = 3;
  for (let i = 0; i < n; i++) l.hoop(B.RING_START, B.RING_START * 0.1, 28, B.RING_GLOW, { hot: 0.55, hide: 0.3, base: [0, y, z0 + 0.1], slide: [0, 0.35, L * 0.75], phase: i / n, rate: B.RING_RATE, grow: B.RING_END / B.RING_START, fades: true });
  // Speed lines down both sides, none where the chase camera sits.
  const half = B.STREAK_LENGTH / 2;
  for (let i = 0; i < B.STREAKS; i++) {
    const side = i % 2 ? 1 : -1, x = side * (1.7 + ((i * 0.618) % 1) * 2.8), sy = 0.3 + ((i * 0.37) % 1) * 3, w = B.STREAK_WIDTH * (0.6 + ((i * 0.71) % 1) * 0.8);
    l.ribbon(2, (t) => [0, 0, 1 + (t * 2 - 1) * half], () => [w, 0, 0], (t) => (t === 0.5 ? B.STREAK_GLOW : 0), { kind: RUSH, facing: 3, hot: 0.75, hide: 0.1, base: [x, sy + lift(x), 0] }, 1.4, (i * 0.29) % 1);
  }
  return l.build();
}

// The moment a pickup is taken, or a layer of shield breaks. It plays by the copy's own
// progress: a flash and a star, a ring the bike punches through or a ripple over the deck,
// rays thrown out, and streaks drawn in to the bike.
export function burstLight(ground) {
  const B = FX.BURST, l = new Light(), y = 0.8, gone = { fades: true };
  l.flare(B.FLASH_SIZE * 0.5, B.FLASH_SIZE * 0.5, B.FLASH_STRENGTH, { ...gone, hot: 0.7, base: [0, y, 0], grow: 1.5 });
  l.flare(B.FLASH_SIZE * 0.85, 0.14, 1.1, { ...gone, hot: 1, base: [0, y, 0], grow: 0.2 });
  l.flare(0.1, B.FLASH_SIZE * 0.5, 0.9, { ...gone, hot: 1, base: [0, y, 0], grow: 0.2 });
  const R = B.RING_SIZE;
  if (ground) for (const phase of [0, 0.22]) {
    const e = lift(R * 0.8) * 0.7;
    for (const s of [-1, 1]) l.quad([[0, 0.12, -R, 0, -1, 1.2], [s * R, e, -R, s, -1, 1.2], [s * R, e, R, s, 1, 1.2], [0, 0.12, R, 0, 1, 1.2]], { kind: WAVE, hot: 0.7, hide: 0.3, phase });
  } else for (const [phase, back] of [[0, 1.2], [0.2, 2.2]]) {
    l.quad([[-R, -R, 0, -1, -1, 1.2], [R, -R, 0, 1, -1, 1.2], [R, R, 0, 1, 1, 1.2], [-R, R, 0, -1, 1, 1.2]], { kind: WAVE, hot: 0.7, hide: 0.3, base: [0, y, 0], slide: [0, 0, back], phase });
  }
  // Rays out, and streaks in: long thin leaves along their own line of travel.
  const leaf = (dir, side, long, wide, bright, o) => l.quad([
    [dir[0] * long, dir[1] * long, dir[2] * long, 0, 0, 0], [side[0] * wide, side[1] * wide, side[2] * wide, 1, 0, bright],
    [-dir[0] * long, -dir[1] * long, -dir[2] * long, 0, 0, 0], [-side[0] * wide, -side[1] * wide, -side[2] * wide, -1, 0, bright]], { hot: 0.8, ...gone, ...o });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2, c = Math.cos(a), s = Math.sin(a), far = 2.2 + (i % 3) * 0.9;
    leaf([c, s, 0], [-s, c, 0], 0.95, 0.055, 1.5, { base: [c * 0.8, y + s * 0.8, 0], slide: [c * far, s * far, 1.5], grow: 0.35 });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = 3.1, d = [c * 0.75, s * 0.75, -0.66];
    leaf(d, [-s, c, 0], 1.1, 0.075, 1.4, { base: [c * r, y + s * r, -2.6], slide: [-c * r, -s * r, 2.6], phase: (i % 4) * 0.08, grow: 0.25 });
  }
  return l.build();
}

// Round the bolt in flight (nose at -Z): its glare, a sheath of heat, and a wake of rings.
export function boltLight() {
  const l = new Light(), S = FX.SHOT;
  l.flare(S.GLARE, S.GLARE, 0.4, { hot: 0.3, base: [0, 0, -0.4] });
  l.flare(S.GLARE * 1.7, 0.12, 0.9, { hot: 1, base: [0, 0, -0.4] });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    l.ribbon(4, (t) => [0, 0, 0.6 + t * S.FLAME], () => [c * 0.75, s * 0.75, 0], () => 1.3, { kind: FLAME, hot: 0.9, hide: 0.3 });
  }
  for (let i = 0; i < 3; i++) l.hoop(0.42, 0.07, 20, 1.1, { hot: 0.5, hide: 0.2, base: [0, 0, 0.8], slide: [0, 0, S.FLAME * 1.2], phase: i / 3, rate: 2.6, grow: 2.6, fades: true });
  return l.build();
}

// One hoop of lightning, turned about by its copies to make the cage on a slowed rider.
export const cageLight = (r) => new Light()
  .hoop(r, 0.34, 28, 1.5, { kind: SPARK, hot: 0.95, hide: 0.2 }, 3)
  .build();
