// The running gear the eight machines share: wheels, forks, swingarms, lamps, seats, engine
// parts and the controls the rider holds. Built from the smooth forms in smooth.js.
import * as THREE from 'three';
import { TAU, TREAD } from './kit.js';
import { mirror, box } from './parts.js';
import { sweep, turned, disc, blade, loft, rbox, torus, orb } from './smooth.js';
import { POSES } from './riders.js';

const { sin, cos, abs, sign, PI } = Math;

// ---------- Parts that move ----------
// A group that animateMachine turns or slides, hung at `at` ([x, y, z]). Build in `inner`
// at the machine's own coordinates. `role` says what moves it. It is welded by itself, so
// each costs a draw, or two if anything on it glows.
export function hinge(parent, role, at = [0, 0, 0], more = {}) {
  const g = new THREE.Group(), inner = new THREE.Group();
  g.position.set(...at);
  inner.position.set(-at[0], -at[1], -at[2]);
  g.userData = { joint: true, role, home: g.position.clone(), ...more };
  g.add(inner);
  parent.add(g);
  return { g, inner };
}
// The front end: fork, wheel and mudguard, which turn about the steering head and slide up
// and down along it. `head` and `axle` are [y, z].
export function frontEnd(m, head, axle) {
  const axis = new THREE.Vector3(0, head[0] - axle[0], head[1] - axle[1]).normalize();
  return hinge(m, 'front', [0, ...head], { axis, z: axle[1] });
}
// The back end: swingarm and wheel, turning about the pivot.
export const backEnd = (m, pivot, axle) => hinge(m, 'back', [0, ...pivot], { reach: axle[1] - pivot[1], z: axle[1] });

// ---------- Wheels ----------
// Every wheel is a group that spins on x. The crown is round like a motorcycle's, or
// flattened by `square` (2 round, 5 a truck's).
function tyre(k, g, { r, rin, w, square, x, segs }) {
  const h = w / 2, wide = rin + (r - rin) * 0.45, e = 2 / square, prof = [[rin, -h * 0.74], [rin + (r - rin) * 0.2, -h * 0.94]];
  for (let i = 0; i <= 6; i++) { const a = (i * PI) / 6; prof.push([wide + (r - wide) * abs(sin(a)) ** e, -h * sign(cos(a)) * abs(cos(a)) ** e]); }
  prof.push([rin + (r - rin) * 0.2, h * 0.94], [rin, h * 0.74]);
  const m = turned(g, k.tyre, prof, { at: [x, 0, 0], dir: [1, 0, 0], segs, tread: TREAD });
  // Fit the tread to the crown and leave the sidewalls plain.
  const uv = m.geometry.attributes.uv, crown = w * 1.15;
  for (let i = 0; i < uv.count; i++) uv.setX(i, Math.max(-0.499, Math.min(0.499, uv.getX(i) / crown)) * TREAD);
}

export function wheel(k, parent, { r, z, w, style, twin = 0 }) {
  const g = new THREE.Group();
  g.position.set(0, r, z);
  g.userData.spin = 'x';
  g.userData.radius = r;
  g.userData.home = r;
  parent.add(g);
  const hoop = style === 'hoop', fat = style === 'fat', segs = r > 0.4 ? 28 : 22, X = [1, 0, 0];
  const rin = r - (hoop ? 0.115 : fat ? 0.2 : style === 'turbine' ? 0.15 : 0.1), e = (w / 2) * 0.76;
  for (const x of twin ? [-twin, twin] : [0]) {
    tyre(k, g, { r, rin, w, square: fat ? 4.5 : style === 'turbine' ? 3.4 : 2.3, x, segs });
    // A thin lit line round the tread: from behind, this is what says "wheel".
    turned(g, hoop ? k.neon : k.dim, [[r + 0.003, -0.011], [r + 0.003, 0.011]], { at: [x, 0, 0], dir: X, segs });
  }
  const out = twin + e;
  if (hoop) {
    // No hub and no spokes: a polished hoop with a band of light let into its inside face.
    turned(g, k.chrome, [[rin + 0.01, e], [rin - 0.012, e], [rin - 0.045, e * 0.55], [rin - 0.045, -e * 0.55], [rin - 0.012, -e], [rin + 0.01, -e]], { dir: X, segs });
    turned(g, k.neon, [[rin - 0.049, e * 0.3], [rin - 0.049, -e * 0.3]], { dir: X, segs });
    mirror((s) => disc(g, k.neon, rin - 0.012, rin + 0.012, [s * (e + 0.004), 0, 0], [s, 0, 0], segs));
    for (let i = 0; i < 6; i++) { // drive magnets
      const a = (i * TAU) / 6;
      box(g, i % 3 ? k.steel : k.hot, e * 1.3, 0.02, 0.08, 0, cos(a) * (rin - 0.052), sin(a) * (rin - 0.052), a);
    }
    return g;
  }
  // The rim: a lip each side and the barrel between.
  const well = Math.min(0.045, rin * 0.16);
  turned(g, k.pale ? k.paint : k.alloy, [[rin + 0.012, out], [rin - 0.014, out], [rin - well, out * 0.72], [rin - well, -out * 0.72], [rin - 0.014, -out], [rin + 0.012, -out]], { dir: X, segs });
  mirror((s) => disc(g, k.neon, rin - 0.004, rin + 0.009, [s * (out + 0.003), 0, 0], [s, 0, 0], segs));
  const rh = rin * (style === 'turbine' ? 0.34 : 0.2), reach = rin - well * 0.7;
  if (style === 'blade') {
    // Five swept blades, like katana cut from one billet.
    for (let i = 0; i < 5; i++) {
      const a = (i * TAU) / 5, at = (rad, d, x) => [x, cos(a + d) * rad, sin(a + d) * rad];
      blade(g, k.alloy, [at(rh * 0.7, 0, -0.03), at(reach * 0.6, 0.14, -0.02), at(reach, 0.5, -0.012)], [at(rh * 0.7, 0.75, 0.03), at(reach * 0.6, 0.5, 0.02), at(reach, 0.72, 0.012)], { rows: 3, cols: 3, thick: 0.045 });
    }
  } else if (style === 'spoke') {
    // Three spokes that fork before the rim.
    for (let i = 0; i < 3; i++) {
      const a = (i * TAU) / 3, at = (rad, d) => [0, cos(a + d) * rad, sin(a + d) * rad];
      mirror((s) => sweep(g, k.alloy, [at(rh * 0.6, 0), at(reach * 0.5, s * 0.1), at(reach, s * 0.36)], [[0.03, 0.034], [0.02, 0.022], [0.016, 0.02]], { sides: 6, steps: 3, ends: 'open' }));
    }
  } else if (style === 'sun') {
    // Fine rays, laced from either end of the hub.
    for (let i = 0; i < 16; i++) {
      const a = (i * TAU) / 16, s = i % 2 ? 1 : -1;
      sweep(g, k.chrome, [[s * 0.05, cos(a) * rh * 0.8, sin(a) * rh * 0.8], [s * 0.012, cos(a + s * 0.12) * reach, sin(a + s * 0.12) * reach]], [0.007, 0.007], { sides: 4, ends: 'open' });
    }
  } else if (style === 'turbine') {
    // A jet's face on each side: a ring of twisted blades over a glow, round a polished cone.
    mirror((s) => {
      disc(g, k.dim, rh * 0.9, reach * 0.8, [s * out * 0.52, 0, 0], [s, 0, 0], segs);
      disc(g, k.dark, reach * 0.8, rin - 0.005, [s * out * 0.53, 0, 0], [s, 0, 0], segs);
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12, at = (rad, d, x) => [s * x, cos(a + d) * rad, sin(a + d) * rad];
        blade(g, k.alloy, [at(rh * 0.9, 0, out * 0.98), at(reach, s * 0.12, out * 0.95)], [at(rh * 0.9, s * 0.5, out * 0.62), at(reach, s * 0.42, out * 0.72)], { rows: 2, cols: 2, thick: 0.02, bow: 0.012, butt: true });
      }
    });
  } else {
    // A dished steel truck wheel: hand holes, a ring of nuts, a heavy hub.
    mirror((s) => {
      turned(g, k.alloy, s > 0 ? [[rin * 0.97, out * 0.86], [rin * 0.72, out * 0.6], [rin * 0.5, out * 0.9], [rin * 0.26, out * 0.92]] : [[rin * 0.26, -out * 0.92], [rin * 0.5, -out * 0.9], [rin * 0.72, -out * 0.6], [rin * 0.97, -out * 0.86]], { dir: X, segs: 20 });
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        orb(g, k.chrome, 0.018, s * out * 0.93, cos(a) * rin * 0.38, sin(a) * rin * 0.38, { w: 5, h: 2 });
        disc(g, i % 2 ? k.dark : k.dim, 0, 0.03, [s * (out * 0.7 + 0.004), cos(a) * rin * 0.8, sin(a) * rin * 0.8], [s, cos(a) * -0.3, sin(a) * -0.3], 8);
      }
      // Lugs on the shoulders, for bite.
      for (const x of twin ? [twin] : [0]) for (let i = 0; i < 14; i++) {
        const a = ((i + (s > 0 ? 0.5 : 0)) * TAU) / 14;
        box(g, k.tread, w * 0.2, 0.03, 0.08, s * (x + w * 0.43), cos(a) * (r - 0.014), sin(a) * (r - 0.014), a);
      }
    });
  }
  // Hub, and a brake disc each side on a carrier in the bike's color.
  const b = out * (style === 'turbine' ? 1 : 0.8);
  if (style === 'turbine' || fat) {
    mirror((s) => turned(g, k.chrome, [[rh, 0], [rh * 0.96, 0.03], [rh * 0.6, 0.09], [0, 0.13]], { at: [s * b * (fat ? 0.9 : 0.8), 0, 0], dir: [s, 0, 0], segs: 14 }));
  } else {
    turned(g, k.metal, [[0, -b], [rh * 0.6, -b], [rh * 0.8, -b * 0.8], [rh * 0.8, b * 0.8], [rh * 0.6, b], [0, b]], { dir: X, segs: 10 });
    const r0 = rin * 0.5, r1 = rin * 0.68;
    mirror((s) => {
      const x = s * b * 0.86;
      // Coned a little, so it always finds some light to mirror.
      turned(g, k.chrome, s > 0 ? [[r1, x - 0.004], [r1, x + 0.004], [r1 * 0.88, x + 0.012], [r0, x + 0.008]] : [[r0, x - 0.008], [r1 * 0.88, x - 0.012], [r1, x - 0.004], [r1, x + 0.004]], { dir: X, segs: 20 });
      disc(g, k.paint, rh * 0.5, rh * 1.05, [s * (b * 0.82), 0, 0], [s, 0, 0], 12);
    });
  }
  return g;
}

// ---------- Suspension ----------
// Two legs from the axle ([y, z]) up to the yoke: a stout slider with the bright tube
// running down into it, and a brake caliper behind each.
export function fork(k, g, axle, top, x, { r = 0.028, slider = null, brakes = true, split = 0.55, yoke = true } = {}) {
  const dy = top[0] - axle[0], dz = top[1] - axle[1], L = Math.hypot(dy, dz), dir = [0, dy, dz];
  mirror((s) => {
    turned(g, slider || k.metal, [[0, -0.05], [r * 0.9, -0.045], [r * 1.35, -0.01], [r * 1.35, L * 0.1], [r * 1.12, L * 0.16], [r * 1.12, L * split], [r * 1.3, L * split + 0.005], [r * 1.3, L * split + 0.03], [r * 0.8, L * split + 0.035]], { at: [s * x, ...axle], dir, segs: 10 });
    turned(g, k.chrome, [[r * 0.8, L * split], [r * 0.8, L]], { at: [s * x, ...axle], dir, segs: 10 });
    turned(g, k.steel, [[0, -0.02], [0.03, -0.018], [0.03, 0.012], [0.018, 0.02], [0, 0.022]], { at: [s * (x + r), ...axle], dir: [s, 0, 0], segs: 8 });
    if (brakes) rbox(g, k.paint, 0.045, 0.13, 0.06, s * (x - 0.012), axle[0] + 0.09, axle[1] + 0.12, { rx: 0.5, r: 0.018 });
  });
  if (yoke) rbox(g, k.steel, x * 2 + 0.1, 0.04, 0.11, 0, top[0], top[1], { rx: Math.atan2(dz, dy), r: 0.018 });
}

// Two arms from the frame back to the rear axle, with the chain adjusters at their ends.
export function swingarm(k, g, pivot, axle, x, { p = k.alloy, h = 0.05, w = 0.022, rise = 0.05, brace = true } = {}) {
  mirror((s) => {
    sweep(g, p, [[s * x * 0.7, ...pivot], [s * x, pivot[0] * 0.6 + axle[0] * 0.4 + rise, pivot[1] * 0.6 + axle[1] * 0.4], [s * x, axle[0], axle[1]]], [[w, h], [w, h * 1.1], [w, h * 0.7]], { sides: 8, steps: 4, n: 3.2 });
    turned(g, k.steel, [[0, -0.03], [0.045, -0.03], [0.045, 0.01], [0.022, 0.018], [0.02, 0.035], [0, 0.036]], { at: [s * x, ...axle], dir: [s, 0, 0], segs: 10 });
  });
  if (brace) sweep(g, p, [[-x, pivot[0] * 0.65 + axle[0] * 0.35 + rise, pivot[1] * 0.62 + axle[1] * 0.38], [x, pivot[0] * 0.65 + axle[0] * 0.35 + rise, pivot[1] * 0.62 + axle[1] * 0.38]], [0.026, 0.026], { sides: 6, ends: 'open' });
}

// A damper with its spring round it.
export function shock(k, g, a, b, { r = 0.034, coils = 7, p = k.paint } = {}) {
  sweep(g, k.chrome, [a, b], [r * 0.42, r * 0.42], { sides: 6 });
  const D = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...D), prof = [[r * 0.45, L * 0.1]];
  for (let i = 0; i < coils; i++) { const t = L * (0.12 + (0.76 * i) / coils), c = (L * 0.76) / coils; prof.push([r * 0.74, t], [r, t + c * 0.3], [r, t + c * 0.6]); }
  prof.push([r * 0.45, L * 0.9]);
  turned(g, p, prof, { at: a, dir: D, segs: 6 });
}

// ---------- Engine parts ----------
// A finned barrel between two points: ribs with dark gaps between them.
export function finned(k, g, a, b, r, { fins = 5, p = k.metal, segs = 12 } = {}) {
  const D = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), L = D.length(), prof = [[r * 0.84, 0]], s = L / fins;
  for (let i = 0; i < fins; i++) prof.push([r * 0.84, s * (i + 0.12)], [r, s * (i + 0.16)], [r, s * (i + 0.62)], [r * 0.84, s * (i + 0.66)]);
  prof.push([r * 0.84, L]);
  turned(g, p, prof, { at: a, dir: [D.x, D.y, D.z], segs });
}
// A round engine cover facing sideways, with a ring of light let into it.
export function cover(k, g, s, r, x, y, z, { p = k.metal, lit = k.neon } = {}) {
  turned(g, p, [[r, -0.04], [r, 0.0], [r * 0.9, 0.022], [r * 0.72, 0.026], [r * 0.7, 0.014], [r * 0.5, 0.014], [r * 0.45, 0.034], [0, 0.04]], { at: [s * x, y, z], dir: [s, 0, 0], segs: 14 });
  disc(g, lit, r * 0.54, r * 0.66, [s * (x + 0.0165), y, z], [s, 0, 0], 14);
}
// The mouth of an exhaust: a flared chrome tip, sooty inside, with a ring of heat in it.
export function mouth(k, g, r, at, dir = [0, 0, 1], { len = 0.14, p = k.chrome, lit = k.neon } = {}) {
  turned(g, p, [[r * 0.82, -len], [r * 0.9, -len * 0.5], [r, 0], [r * 0.88, 0.004], [r * 0.8, -len * 0.3]], { at, dir, segs: 16 });
  const D = new THREE.Vector3(...dir).normalize(), back = (d) => [at[0] + D.x * d, at[1] + D.y * d, at[2] + D.z * d];
  disc(g, lit, r * 0.5, r * 0.82, back(-len * 0.28), dir, 16);
  disc(g, k.dark, 0, r * 0.5, back(-len * 0.27), dir, 12);
}

// ---------- Lamps, seat, controls ----------
export function headlamp(k, g, r, at, dir = [0, -0.08, -1], { p = k.chrome, deep = 0.14 } = {}) {
  turned(g, p, [[0, -deep], [r * 0.5, -deep * 0.95], [r * 0.92, -deep * 0.5], [r * 1.08, -0.02], [r * 1.1, 0.012], [r * 0.98, 0.016], [r * 0.94, -0.012]], { at, dir, segs: 20 });
  const D = new THREE.Vector3(...dir).normalize(), f = (d) => [at[0] + D.x * d, at[1] + D.y * d, at[2] + D.z * d];
  turned(g, k.hot, [[r * 0.72, 0], [r * 0.4, 0.018], [0, 0.026]], { at: f(-0.008), dir, segs: 16 });
  disc(g, k.neon, r * 0.76, r * 0.95, f(-0.006), dir, 20);
}
// A tail lamp: a red bar with rounded ends, bowed round the tail.
export function tailLamp(k, g, w, y, z, { h = 0.018, bow = 0.03, x = 0 } = {}) {
  sweep(g, k.dark, [[x - w / 2 - 0.012, y, z - bow - 0.006], [x, y, z - 0.008], [x + w / 2 + 0.012, y, z - bow - 0.006]], [h * 1.7, h * 1.7], { sides: 6, steps: 3 });
  sweep(g, k.red, [[x - w / 2, y, z - bow + 0.012], [x, y, z + 0.012], [x + w / 2, y, z - bow + 0.012]], [h, h], { sides: 6, steps: 3 });
}
// A stitched pad: rows of [z, top, bottom, half-width].
export const seat = (k, g, rows, around = 14) => loft(g, k.seat, rows.map((r) => [...r, 3.4]), { around, steps: 2, caps: [0.02, 0.02] });

// The controls the rider holds, and the pegs under their boots. They are part of the machine
// and stand where the rider's POSES row says the hands and feet are.
export function controls(k, m, design) {
  const p = POSES[design], [hy, hz] = p.hand;
  const grip = (s, a, b, lever = true) => {
    sweep(m, k.grip, [a, b], [0.024, 0.024], { sides: 8 });
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), u = d.map((v) => v / L);
    turned(m, k.alloy, [[0, -0.004], [0.031, 0], [0.031, 0.026], [0.02, 0.036], [0, 0.038]], { at: b, dir: d, segs: 8 });
    turned(m, k.neon, [[0.0325, 0.008], [0.0325, 0.018]], { at: b, dir: d, segs: 8 });
    if (lever) sweep(m, k.chrome, [[a[0], a[1], a[2] - 0.03], [a[0] + u[0] * 0.05, a[1] + 0.005, a[2] - 0.075], [b[0] - u[0] * 0.01, b[1], b[2] - 0.07]], [0.011, 0.006], { sides: 5, steps: 3 });
  };
  if (p.bars === 'clip') {
    mirror((s) => {
      const a = [s * (p.reach - 0.07), hy, hz - 0.005], b = [s * (p.reach + 0.09), hy - 0.02, hz + 0.02];
      sweep(m, k.steel, [[s * 0.08, hy + 0.005, hz - 0.03], a], [0.02, 0.02], { sides: 6 });
      grip(s, a, b);
    });
  } else if (p.bars === 'wide') {
    mirror((s) => {
      const a = [s * (p.reach - 0.08), hy, hz], b = [s * (p.reach + 0.09), hy - 0.005, hz + 0.02];
      sweep(m, k.chrome, [[s * 0.1, hy - 0.32, hz - 0.18], [s * 0.12, hy - 0.08, hz - 0.05], [s * 0.2, hy, hz], a], [0.024, 0.022], { sides: 8 });
      grip(s, a, b);
    });
    sweep(m, k.chrome, [[-0.18, hy - 0.05, hz - 0.03], [0.18, hy - 0.05, hz - 0.03]], [0.016, 0.016], { sides: 6 });
  } else if (p.bars === 'ape') {
    mirror((s) => {
      const a = [s * p.reach, hy + 0.012, hz - 0.1], b = [s * p.reach, hy - 0.005, hz + 0.06];
      sweep(m, k.chrome, [[s * 0.06, hy - 0.2, hz - 0.5], [s * 0.2, hy - 0.06, hz - 0.46], [s * (p.reach - 0.02), hy + 0.05, hz - 0.3], a], [0.018, 0.018], { sides: 8 });
      grip(s, a, b, false);
    });
  } else {
    mirror((s) => {
      sweep(m, k.steel, [[s * (p.reach - 0.08), hy - 0.24, hz + 0.08], [s * p.reach, hy - 0.16, hz + 0.05], [s * p.reach, hy - 0.05, hz + 0.02]], [0.024, 0.02], { sides: 7 });
      sweep(m, k.grip, [[s * p.reach, hy - 0.05, hz + 0.02], [s * p.reach, hy + 0.08, hz - 0.02]], [[0.024, 0.028], [0.027, 0.03], [0.022, 0.026]], { sides: 8 });
      orb(m, k.neon, 0.02, s * p.reach, hy + 0.1, hz - 0.025, { w: 8, h: 6 });
    });
  }
  // Footpegs: knurled, on a bracket that comes out from the frame, or (`peg`) bolted straight
  // to whatever is already out there.
  mirror((s) => {
    const y = p.foot[0] - 0.07, z = p.foot[1];
    turned(m, k.alloy, [[0, 0], [0.02, 0.002], [0.02, 0.03], [0.026, 0.035], [0.026, 0.13], [0.018, 0.14], [0, 0.142]], { at: [s * (p.peg || 0.21), y, z], dir: [s, 0, 0], segs: 8 });
    if (!p.peg) sweep(m, k.steel, [[s * 0.13, y + 0.05, z - 0.09], [s * 0.18, y + 0.01, z - 0.03], [s * 0.22, y, z]], [[0.012, 0.024], [0.014, 0.02]], { sides: 6, steps: 2 });
  });
}
export { torus };
