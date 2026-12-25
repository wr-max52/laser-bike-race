// The eight machines. Each entry in DESIGNS builds one bike, without its rider, from the
// smooth forms in smooth.js and the running gear in chassis.js.
//
// A design returns `wheels` (groups that spin), `exhausts` (where a boost's flame comes
// from) and `moving` (hinges, which animateMachine at the end of this file moves).
import * as THREE from 'three';
import { LOOK } from '../../config.js';
import { TAU, paint } from './kit.js';
import { mirror, side, box } from './parts.js';
import { loft, sweep, curved, turned, disc, sheet, blade, guard, wrap, stripe, belt, numeral, rbox, cut, orb, torus } from './smooth.js';
import { hinge, frontEnd, backEnd, wheel, fork, swingarm, shock, finned, cover, mouth, headlamp, tailLamp, seat, controls } from './chassis.js';

const { sin, cos, max, min, PI } = Math;

export const DESIGNS = {
  // Two see-through hoops with one bone-shaped shell slung between them. Its shoulders reach
  // over both hoops and the rider lies in the dip; a line of light follows the bone.
  spectre(k, m) {
    const zf = -1.1, zr = 1.06, r = 0.46, R = r + 0.075;
    const front = frontEnd(m, [1.02, -1.02], [r, zf]);
    const shell = loft(m, k.hull, [
      [-1.04, 1.075, 1.0, 0.055], [-0.84, 1.06, 0.95, 0.1], [-0.68, 1.01, 0.84, 0.135], [-0.57, 0.95, 0.6, 0.15], [-0.47, 0.9, 0.34, 0.165],
      [-0.3, 0.845, 0.22, 0.18], [0, 0.82, 0.19, 0.185], [0.2, 0.825, 0.2, 0.18], [0.36, 0.87, 0.27, 0.172], [0.46, 0.92, 0.42, 0.162],
      [0.56, 0.96, 0.66, 0.145], [0.72, 1.02, 0.86, 0.125], [0.98, 1.075, 1.0, 0.06]].map((q) => [...q, 2.7, 0.18, 0.12]), { around: 18, caps: [0.05, 0.05] });
    // Colour poured over each shoulder, running to a point along the flank.
    wrap(m, shell, k.paint, [[-1.03, -1.7, 1.7], [-0.7, -1.55, 1.55], [-0.45, -1.25, 1.25], [-0.2, -0.9, 0.9]]);
    wrap(m, shell, k.paint, [[0.34, -0.9, 0.9], [0.5, -1.25, 1.25], [0.74, -1.55, 1.55], [0.97, -1.7, 1.7]]);
    wrap(m, shell, k.paint, [[-0.2, 0.75, 0.9], [0.1, 0.95, 1.05], [0.34, 0.75, 0.9]], { both: true, across: 2 });
    stripe(m, shell, k.neon, [[-0.98, 1.03], [-0.68, 0.9], [-0.46, 0.62], [-0.2, 0.47], [0.1, 0.45], [0.32, 0.56], [0.52, 0.78], [0.74, 0.93], [0.95, 1.03]], 0.02, { steps: 4 });
    for (const [i, z] of [-0.3, -0.21, -0.12].entries()) stripe(m, shell, i === 1 ? k.dim : k.dark, [[z - 0.03, 0.4], [z + 0.03, 0.27]], 0.035);
    numeral(m, k.hot, 1, 0.13, -0.34, 0.7, { on: shell });
    seat(k, m, [[-0.2, 0.86, 0.8, 0.1], [0.05, 0.88, 0.8, 0.125], [0.3, 0.9, 0.82, 0.11]]);
    // The coil that drives it shows through a port in the belly.
    mirror((s) => cover(k, m, s, 0.1, 0.176, 0.36, 0.17, { p: k.metal }));
    mouth(k, m, 0.058, [0, 0.4, 0.68], [0, 0.06, 1], { len: 0.24 });
    // Slim guards carry the line on over each hoop, and end in a lamp fore and aft.
    const F = front.inner, G = { R: R + 0.03, y: r, drop: 0.035, thick: 0.03, rows: 14 };
    guard(F, k.hull, { ...G, w: 0.2, z: zf, from: 0.12, to: 1.7, tip: [0.35, 0.9] });
    guard(m, k.paint, { ...G, w: 0.24, z: zr, from: 1.45, to: 2.95, tip: [0.9, 0.4] });
    sweep(F, k.neon, curved(R + 0.043, r, zf, 0.3, 1.45), [[0.012, 0.008], [0.016, 0.008]], { sides: 6, steps: 2 });
    sweep(m, k.neon, curved(R + 0.043, r, zr, 1.7, 2.72), [[0.018, 0.008], [0.012, 0.008]], { sides: 6, steps: 2 });
    mirror((s) => { // yokes that grip the hoops at the axle line
      sweep(F, k.alloy, [[s * 0.075, 0.99, -1.0], [s * 0.125, 0.82, -0.74], [s * 0.115, 0.5, -0.64]], [[0.018, 0.04], [0.02, 0.035], [0.016, 0.022]], { sides: 6, steps: 3 });
      rbox(F, k.chrome, 0.05, 0.11, 0.07, s * 0.1, 0.5, -0.665, { r: 0.02 });
      sweep(m, k.alloy, [[s * 0.1, 0.96, 0.84], [s * 0.14, 0.72, 0.62], [s * 0.13, 0.5, 0.59]], [[0.018, 0.035], [0.022, 0.035], [0.016, 0.022]], { sides: 6, steps: 3 });
      rbox(m, k.chrome, 0.05, 0.11, 0.07, s * 0.115, 0.5, 0.62, { r: 0.02 });
    });
    const beak = loft(F, k.paint, [[-1.72, 0.625, 0.585, 0.045], [-1.66, 0.7, 0.58, 0.075], [-1.56, 0.79, 0.62, 0.08], [-1.46, 0.87, 0.75, 0.05]].map((q) => [...q, 2.6]), { around: 14, steps: 2, caps: [0.02, 0.04] });
    wrap(F, beak, k.hot, [[-1.725, -0.6, 0.6], [-1.69, -0.62, 0.62]], { steps: 2, off: 0.006 });
    // Tail fin: a shark's, with the lamp at its foot.
    blade(m, k.paint, [[0, 0.99, 1.24], [0, 1.16, 1.44], [0, 1.34, 1.66]], [[0, 0.74, 1.54], [0, 0.98, 1.6], [0, 1.33, 1.67]], { rows: 8, cols: 4, thick: 0.045 });
    tailLamp(k, m, 0.17, 0.66, 1.64);
    controls(k, m, 'spectre');
    return { wheels: [wheel(k, F, { r, z: zf, w: 0.17, style: 'hoop' }), wheel(k, m, { r, z: zr, w: 0.21, style: 'hoop' })], exhausts: [[0, 0.4, 0.7]], moving: [front.g] };
  },

  // Dragster: a tiny front wheel on a long fork, a huge turbine-faced rear wheel with a jet
  // engine riding on top of it, a hooded snake's head and a wheelie bar. It is long ahead of
  // the rear wheel, with a flat deck for the rider to lie along.
  viper(k, m) {
    const zf = -1.66, zr = 0.84, rf = 0.29, rr = 0.58;
    const front = frontEnd(m, [0.72, -1.4], [rf, zf]);
    const body = loft(m, k.paint, [
      [-1.4, 0.76, 0.5, 0.08], [-1.28, 0.83, 0.38, 0.135], [-1.1, 0.855, 0.27, 0.165], [-0.82, 0.78, 0.22, 0.18], [-0.5, 0.735, 0.2, 0.185],
      [-0.2, 0.705, 0.2, 0.185], [0.06, 0.65, 0.23, 0.165], [0.2, 0.58, 0.31, 0.12]].map((q) => [...q, 2.6, 0.25, 0.1, 0.5]), { around: 18, caps: [0.03, 0.05] });
    // A black belly, with the light along its edge.
    wrap(m, body, k.hull, [[-1.32, 2.0, PI], [-0.9, 1.78, PI], [0.0, 1.72, PI], [0.18, 1.7, PI]], { both: true, across: 5 });
    stripe(m, body, k.neon, [[-1.3, 0.5], [-1.0, 0.46], [-0.4, 0.42], [0.14, 0.42]], 0.018);
    for (const z of [-1.08, -0.97, -0.86]) stripe(m, body, k.dark, [[z - 0.04, 0.68], [z + 0.0, 0.6], [z + 0.05, 0.53]], 0.04, { steps: 3 }); // gills
    numeral(m, k.hot, 2, 0.13, -0.5, 0.56, { on: body });
    // The snake's head: a flat wedge with brows, eyes and fangs, ahead of a flared hood.
    const head = loft(m, k.paint, [[-1.78, 0.79, 0.71, 0.06], [-1.68, 0.89, 0.69, 0.115], [-1.54, 0.985, 0.68, 0.14], [-1.4, 0.96, 0.68, 0.125], [-1.26, 0.87, 0.7, 0.08]].map((q) => [...q, 2.8, 0.05, 0.25, 0.45]), { around: 18, caps: [0.035, 0.03] });
    stripe(m, head, k.dark, [[-1.81, 0.735], [-1.6, 0.735], [-1.4, 0.76]], 0.018);  // the line of its mouth
    stripe(m, head, k.neon, [[-1.7, 0.83], [-1.6, 0.89], [-1.5, 0.915]], 0.035);     // eyes
    headlamp(k, m, 0.035, [0, 0.76, -1.825], [0, -0.1, -1], { deep: 0.06 });
    mirror((s) => {
      sweep(m, k.chrome, [[s * 0.085, 0.72, -1.71], [s * 0.088, 0.63, -1.72], [s * 0.08, 0.53, -1.65]], [0.024, 0.017, 0.002], { sides: 8 });
      // The hood stands ahead of the rider with a notch in the middle to see through.
      const h = side(m, s);
      blade(h, k.paint, [[0.03, 0.68, -1.4], [0.05, 0.86, -1.43], [0.06, 1.0, -1.39], [0.16, 1.2, -1.26]], [[0.1, 0.62, -1.32], [0.32, 0.78, -1.3], [0.37, 1.02, -1.24], [0.17, 1.215, -1.25]], { rows: 10, cols: 5, thick: 0.03, bow: -0.035 });
      sweep(h, k.neon, [[0.12, 0.64, -1.315], [0.325, 0.78, -1.3], [0.375, 1.02, -1.24], [0.18, 1.21, -1.25]], [0.004, 0.009, 0.009, 0.004], { sides: 5, steps: 3 });
      for (const [a, b] of [[0.82, 0.8], [0.95, 0.98]]) sweep(h, k.hull, [[0.07, a, -1.43], [0.2, (a + b) / 2, -1.39], [0.3, b, -1.28]], [0.01, 0.012, 0.004], { sides: 5, steps: 3 }); // ribs
      // Side pipes.
      sweep(m, k.chrome, [[s * 0.14, 0.42, -1.18], [s * 0.2, 0.32, -1.02], [s * 0.21, 0.29, -0.3], [s * 0.215, 0.29, 0.22]], [0.03, 0.045, 0.048, 0.045], { sides: 10, steps: 3 });
      mouth(k, m, 0.056, [s * 0.215, 0.29, 0.3], [0, 0, 1], { len: 0.12 });
    });
    fork(k, front.inner, [rf, zf], [0.74, -1.38], 0.115, { r: 0.024, split: 0.45 });
    guard(front.inner, k.paint, { R: rf + 0.055, w: 0.17, y: rf, z: zf, from: 0.7, to: 2.3, drop: 0.03, tip: [0.5, 0.6], rows: 9, cols: 6 });
    // Rear end: a deep swingarm, the jet and its stays, the wheelie bar.
    swingarm(k, m, [0.42, 0.1], [rr, zr], 0.265, { p: k.steel, h: 0.07, w: 0.026, brace: false });
    turned(m, k.hull, [[0.1681, 0.0], [0.182, 0.05], [0.1853, 0.25], [0.1763, 0.6], [0.1558, 0.95], [0.1443, 1.0]], { at: [0, 1.32, 0.3], dir: [0, 0.04, 1], segs: 26 });
    turned(m, k.paint, [[0.1833, 0.0], [0.1902, 0.03], [0.1919, 0.2], [0.1902, 0.3], [0.1833, 0.31]], { at: [0, 1.323, 0.36], dir: [0, 0.04, 1], segs: 26 });
    turned(m, k.chrome, [[0.1312, 0.12], [0.146, 0.02], [0.164, -0.025], [0.1804, 0.0], [0.1837, 0.06]], { at: [0, 1.32, 0.28], dir: [0, 0.04, 1], segs: 26 });   // intake lip
    disc(m, k.dim, 0.041, 0.139, [0, 1.324, 0.39], [0, -0.04, -1], 24);
    for (const [z, rad] of [[0.74, 0.1837], [1.0, 0.1747]]) turned(m, k.neon, [[rad, 0], [rad, 0.018]], { at: [0, 1.32 + (z - 0.3) * 0.04, z], dir: [0, 0.04, 1], segs: 26 });
    turned(m, k.metal, [[0.1476, 0], [0.141, 0.06], [0.1107, 0.17], [0.1025, 0.17], [0.1066, 0.06]], { at: [0, 1.36, 1.28], dir: [0, 0.04, 1], segs: 24 });             // nozzle
    disc(m, k.neon, 0.037, 0.107, [0, 1.364, 1.37], [0, 0.04, 1], 22);
    disc(m, k.hot, 0, 0.037, [0, 1.365, 1.372], [0, 0.04, 1], 14);
    const fan = hinge(m, 'fan', [0, 1.321, 0.33]);
    fan.g.rotation.x = -0.04;
    turned(fan.g, k.chrome, [[0, -0.09], [0.0164, -0.075], [0.0451, 0], [0.0451, 0.05]].map(([a, d]) => [a, d]), { segs: 14 });
    for (let i = 0; i < 11; i++) {
      const a = (i * TAU) / 11, at = (rad, d, z) => [cos(a + d) * rad, sin(a + d) * rad, z];
      blade(fan.g, k.alloy, [at(0.041, 0, 0), at(0.139, 0.1, 0.0)], [at(0.041, 0.6, 0.04), at(0.139, 0.42, 0.05)], { rows: 2, cols: 2, thick: 0.012, butt: true });
    }
    mirror((s) => {
      sweep(m, k.chrome, [[s * 0.265, rr, zr], [s * 0.24, 0.95, 0.68], [s * 0.15, 1.25, 0.58]], [0.02, 0.022, 0.02], { sides: 7, steps: 3 });
      sweep(m, k.chrome, [[s * 0.265, rr, zr], [s * 0.24, 0.98, 1.06], [s * 0.13, 1.28, 1.14]], [0.02, 0.022, 0.02], { sides: 7, steps: 3 });
      sweep(m, k.steel, [[s * 0.265, rr - 0.04, zr], [s * 0.2, 0.26, 1.2], [s * 0.13, 0.1, 1.5]], [0.02, 0.018, 0.016], { sides: 6, steps: 3 });   // wheelie bar
      turned(m, k.tyre, [[0.03, -0.035], [0.062, -0.03], [0.07, 0], [0.062, 0.03], [0.03, 0.035]], { at: [s * 0.13, 0.08, 1.5], dir: [1, 0, 0], segs: 14 });
    });
    sweep(m, k.chrome, [[-0.17, 0.08, 1.5], [0.17, 0.08, 1.5]], [0.022, 0.022], { sides: 8 });
    // A pad the length of the deck, from the chest to the hips.
    seat(k, m, [[-0.88, 0.805, 0.7, 0.1], [-0.6, 0.77, 0.66, 0.125], [-0.3, 0.735, 0.62, 0.125], [0.0, 0.69, 0.58, 0.115], [0.1, 0.665, 0.56, 0.1]]);
    tailLamp(k, m, 0.18, 1.19, 1.31, { h: 0.015 });
    controls(k, m, 'viper');
    return {
      wheels: [wheel(k, front.inner, { r: rf, z: zf, w: 0.16, style: 'blade' }), wheel(k, m, { r: rr, z: zr, w: 0.42, style: 'turbine' })],
      exhausts: [[0, 1.36, 1.46]], moving: [front.g, fan.g],
    };
  },

  // Sport bike with a wasp's body: a beaked fairing, a banded tail that climbs to a stinger,
  // and two glassy wings swept back from behind the seat.
  hornet(k, m) {
    const zf = -1.06, zr = 1.0, r = 0.43;
    const front = frontEnd(m, [1.0, -0.8], [r, zf]);
    const nose = loft(m, k.paint, [[-1.4, 0.91, 0.84, 0.045], [-1.3, 0.985, 0.82, 0.1], [-1.14, 1.045, 0.81, 0.155], [-0.92, 1.085, 0.81, 0.185], [-0.72, 1.08, 0.82, 0.18], [-0.54, 1.0, 0.86, 0.14]].map((q) => [...q, 2.7, 0.1, 0.3, 0.42]), { around: 18, caps: [0.035, 0.04] });
    const belly = loft(m, k.hull, [[-0.74, 0.92, 0.58, 0.1], [-0.62, 0.92, 0.4, 0.165], [-0.4, 0.9, 0.27, 0.195], [-0.1, 0.86, 0.24, 0.195], [0.1, 0.8, 0.31, 0.17], [0.24, 0.68, 0.44, 0.11]].map((q) => [...q, 2.8, 0.35, 0, 0.62]), { around: 18, caps: [0.04, 0.04] });
    // A yellow slash down the flank, and gills behind it.
    wrap(m, belly, k.paint, [[-0.72, 0.6, 2.1], [-0.5, 0.7, 2.0], [-0.25, 0.75, 1.5], [0.05, 0.8, 1.15], [0.2, 0.9, 1.0]], { both: true });
    for (const z of [-0.3, -0.2, -0.1]) stripe(m, belly, k.dim, [[z - 0.05, 0.5], [z + 0.03, 0.4]], 0.018);
    stripe(m, belly, k.neon, [[-0.7, 0.55], [-0.45, 0.4], [-0.1, 0.33], [0.16, 0.42]], 0.018);
    numeral(m, k.hull, 3, 0.15, -0.42, 0.72, { on: belly });
    const tank = loft(m, k.paint, [[-0.58, 1.02, 0.84, 0.1], [-0.42, 1.07, 0.82, 0.155], [-0.22, 1.065, 0.8, 0.165], [0.0, 0.99, 0.78, 0.135], [0.15, 0.91, 0.78, 0.095]].map((q) => [...q, 2.6, 0.15, 0.15, 0.5]), { around: 20, caps: [0.03, 0.03] });
    wrap(m, tank, k.hull, [[-0.57, -0.35, 0.35], [-0.3, -0.42, 0.42], [0.12, -0.3, 0.3]], { across: 4 });
    stripe(m, tank, k.neon, [[-0.55, 0.9], [-0.25, 0.885], [0.1, 0.84]], 0.016);
    belt(m, nose, k.hull, -1.0, -0.88, { half: 2.2, around: 18 });          // a wasp's band across the nose
    loft(m, k.screen, [[-1.1, 1.07, 1.0, 0.06], [-0.95, 1.15, 1.02, 0.115], [-0.78, 1.205, 1.03, 0.13], [-0.66, 1.21, 1.06, 0.115]].map((q) => [...q, 2.2]), { around: 16, steps: 2, caps: [0.02, 0.01] });
    // The twin eyes.
    stripe(m, nose, k.hot, [[-1.38, 0.9], [-1.28, 0.925], [-1.17, 0.95]], 0.034);
    stripe(m, nose, k.dark, [[-1.38, 0.868], [-1.2, 0.888], [-1.08, 0.915]], 0.02, { off: 0.004 });
    seat(k, m, [[0.14, 0.93, 0.8, 0.09], [0.32, 0.94, 0.82, 0.13], [0.54, 0.99, 0.87, 0.11]]);
    // Tail: an abdomen in segments, each pinched where the next begins, rising to the sting.
    const path = [[0, 0.8, 0.2], [0, 0.875, 0.55], [0, 1.02, 0.95], [0, 1.18, 1.26], [0, 1.27, 1.4]];
    const tail = sweep(m, k.paint, path, [[0.1, 0.07], [0.142, 0.098], [0.12, 0.08], [0.135, 0.098], [0.108, 0.075], [0.115, 0.085], [0.08, 0.055], [0.078, 0.058], [0.03, 0.026]], { sides: 16, steps: 5, n: 2.3 });
    for (const [a, b] of [[0.42, 0.52], [0.66, 0.76], [0.86, 0.93]]) belt(m, tail, k.hull, a, b, { around: 16, off: 0.006 });
    sweep(m, k.chrome, [[0, 1.255, 1.37], [0, 1.3, 1.44]], [0.04, 0.03], { sides: 10 });
    sweep(m, k.neon, [[0, 1.29, 1.42], [0, 1.36, 1.54], [0, 1.47, 1.63]], [0.026, 0.017, 0.002], { sides: 8 });
    tailLamp(k, m, 0.15, 1.1, 1.29, { h: 0.014 });
    mirror((s) => {
      const g = side(m, s);
      sheet(g, k.paint, (u, v, o) => { o[0] = 0.15 + u * 0.26; o[1] = 0.93 + u * 0.05 - v * 0.02; o[2] = -1.12 + u * 0.17 + v * (0.2 - u * 0.1); }, { rows: 5, cols: 4, thick: 0.022 });   // nose winglets
      sweep(m, k.chrome, [[s * 0.1, 0.46, 0.1], [s * 0.14, 0.62, 0.42], [s * 0.1, 0.86, 0.82], [s * 0.082, 0.95, 1.08]], [0.026, 0.03, 0.036, 0.036], { sides: 7 });     // under-tail pipes
      mouth(k, m, 0.046, [s * 0.08, 0.98, 1.16], [0, 0.3, 1], { len: 0.1 });
    });
    const f = front.inner;
    fork(k, f, [r, zf], [1.0, -0.8], 0.115, { slider: k.alloy });
    guard(f, k.paint, { R: r + 0.05, w: 0.19, y: r, z: zf, from: 0.8, to: 2.35, drop: 0.045, tip: [0.45, 0.7], rows: 12, cols: 6 });
    swingarm(k, m, [0.46, 0.1], [r, zr], 0.17);
    shock(k, m, [0, 0.5, 0.2], [0, 0.8, 0.36]);
    // Wings: a long pane over a short one each side, beating together.
    const wings = hinge(m, 'wings', [0, 0.98, 0.42]);
    mirror((s) => {
      const g = side(wings.inner, s), pane = (a, b2) => blade(g, k.glass, a, b2, { rows: 8, cols: 3, thick: 0.006, bow: 0.02 });
      pane([[0.09, 1.0, 0.42], [0.24, 1.22, 0.62], [0.4, 1.36, 1.0], [0.44, 1.35, 1.22]], [[0.1, 0.97, 0.56], [0.27, 1.06, 0.86], [0.41, 1.18, 1.16], [0.45, 1.33, 1.24]]);
      pane([[0.1, 0.96, 0.5], [0.28, 1.04, 0.7], [0.42, 1.06, 0.98]], [[0.1, 0.93, 0.6], [0.26, 0.93, 0.88], [0.42, 1.04, 1.0]]);
      sweep(g, k.hull, [[0.08, 0.99, 0.4], [0.24, 1.22, 0.62], [0.4, 1.36, 1.0], [0.44, 1.35, 1.22]], [0.012, 0.009, 0.006, 0.003], { sides: 5, steps: 3 });
      sweep(g, k.hull, [[0.1, 0.98, 0.48], [0.26, 1.13, 0.74], [0.42, 1.25, 1.1]], [0.006, 0.005, 0.002], { sides: 4, steps: 3 });
      sweep(g, k.hull, [[0.09, 0.95, 0.48], [0.28, 1.04, 0.7], [0.42, 1.06, 0.98]], [0.01, 0.007, 0.003], { sides: 5, steps: 3 });
      orb(g, k.chrome, 0.028, 0.09, 0.97, 0.46, { w: 8, h: 6 });
    });
    controls(k, m, 'hornet');
    return {
      wheels: [wheel(k, f, { r, z: zf, w: 0.18, style: 'spoke' }), wheel(k, m, { r, z: zr, w: 0.26, style: 'spoke' })],
      exhausts: [[-0.08, 1.0, 1.2], [0.08, 1.0, 1.2]], moving: [front.g, wings.g],
    };
  },

  // All bones: an open frame of drawn titanium round a bare reactor, tall thin wheels, a
  // small wedge of a head on a long neck and a pair of folded claws past the front wheel.
  mantis(k, m) {
    const zf = -1.0, zr = 1.02, r = 0.5;
    const front = frontEnd(m, [1.06, -0.66], [r, zf]), back = backEnd(m, [0.38, 0.28], [r, zr]);
    mirror((s) => {
      const bone = (p, pts, rad, o) => sweep(m, p, pts.map(([x, y, z]) => [s * x, y, z]), rad, { sides: 7, steps: 3, ends: 'open', ...o });
      bone(k.metal, [[0.05, 1.03, -0.66], [0.12, 1.02, -0.4], [0.14, 0.99, 0.0], [0.12, 0.99, 0.36], [0.07, 1.02, 0.56]], [0.034, 0.03, 0.027, 0.027, 0.03]);
      bone(k.metal, [[0.05, 0.96, -0.66], [0.14, 0.72, -0.5], [0.17, 0.42, -0.34], [0.17, 0.34, -0.1], [0.16, 0.34, 0.2], [0.13, 0.46, 0.34], [0.12, 0.76, 0.42], [0.08, 0.98, 0.52]], [0.032, 0.03, 0.03, 0.032, 0.032, 0.03, 0.026, 0.026]);
      bone(k.alloy, [[0.13, 1.0, -0.12], [0.18, 0.7, -0.3], [0.17, 0.4, -0.3]], [0.018, 0.016, 0.018]);
      bone(k.alloy, [[0.13, 1.0, 0.06], [0.18, 0.7, 0.22], [0.16, 0.42, 0.3]], [0.018, 0.016, 0.018]);
      bone(k.neon, [[0.196, 0.352, -0.26], [0.2, 0.345, 0.0], [0.19, 0.35, 0.22]], [0.007, 0.007, 0.007], { sides: 5 });
      // Eyes, high on the corners of the head.
      orb(m, k.neon, 0.048, s * 0.105, 1.155, -0.99, { sx: 0.7, sy: 1, sz: 1.35, w: 10, h: 8 });
    });
    for (const [y, z] of [[1.0, 0.02], [0.33, -0.12], [0.335, 0.18]]) sweep(m, k.steel, [[-0.15, y, z], [0.15, y, z]], [0.024, 0.024], { sides: 7 });
    const head = loft(m, k.paint, [[-1.24, 1.05, 1.0, 0.035], [-1.14, 1.13, 0.985, 0.075], [-1.0, 1.215, 0.99, 0.11], [-0.86, 1.2, 1.02, 0.09], [-0.74, 1.12, 1.03, 0.055]].map((q) => [...q, 2.6, 0.25, 0.1, 0.6]), { around: 18, caps: [0.025, 0.03] });
    stripe(m, head, k.hot, [[-1.22, 1.03], [-1.12, 1.045]], 0.022, { steps: 3 });
    wrap(m, head, k.hull, [[-1.2, -0.3, 0.3], [-1.0, -0.45, 0.45], [-0.76, -0.4, 0.4]], { across: 4 });
    sweep(m, k.steel, [[0, 1.02, -0.62], [0, 1.08, -0.8]], [0.045, 0.036], { sides: 8 });
    // Reactor: a bright core held in a cage of ribs, a heat sink above it.
    const at = [0, 0.66, 0.0];
    orb(m, k.neon, 0.098, ...at, { sx: 0.85, sy: 1.1, sz: 1.3 });
    orb(m, k.hot, 0.052, ...at, { sx: 1.75, sy: 1, sz: 1.3, w: 10, h: 6 });
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 + 0.3, q = (d, rad) => [sin(a) * rad * 0.8, at[1] + cos(a) * rad, at[2] + d];
      sweep(m, k.chrome, [q(-0.24, 0.05), q(-0.13, 0.15), q(0, 0.185), q(0.13, 0.15), q(0.24, 0.05)], [0.014, 0.013, 0.015, 0.013, 0.014], { sides: 6, steps: 3, ends: 'open' });
    }
    mirror((s) => turned(m, k.metal, [[0, s * -0.02], [0.06, s * -0.02], [0.065, s * 0.02], [0.045, s * 0.06], [0, s * 0.07]].sort((a, b) => (a[1] - b[1])), { at: [0, at[1], s * 0.24], segs: 14 }));
    finned(k, m, [0, 0.82, 0.0], [0, 0.96, 0.0], 0.1, { fins: 4, p: k.alloy });
    seat(k, m, [[0.08, 1.05, 0.99, 0.07], [0.3, 1.055, 0.99, 0.115], [0.52, 1.1, 1.0, 0.085]]);
    // The long abdomen, in overlapping plates.
    const tail = sweep(m, k.paint, [[0, 1.0, 0.46], [0, 1.1, 0.72], [0, 1.28, 1.08], [0, 1.47, 1.42]], [[0.05, 0.04], [0.09, 0.07], [0.075, 0.055], [0.082, 0.062], [0.062, 0.045], [0.067, 0.05], [0.046, 0.033], [0.048, 0.036], [0.015, 0.015]], { sides: 14, steps: 5, n: 2.4 });
    for (const [a, b] of [[0.33, 0.39], [0.57, 0.63], [0.8, 0.86]]) belt(m, tail, k.hull, a, b, { around: 14, off: 0.004 });
    wrap(m, tail, k.dim, [[0.14, -0.1, 0.1], [0.5, -0.12, 0.12], [0.9, -0.1, 0.1]], { across: 2, off: 0.008, steps: 4 });
    tailLamp(k, m, 0.07, 1.465, 1.445, { h: 0.016, bow: 0.015 });
    mouth(k, m, 0.05, [0, 0.44, 0.52], [0, 0.1, 1], { len: 0.16 });
    numeral(m, k.hot, 4, 0.1, 0.27, 0.86, { x: 0.105 });
    fork(k, front.inner, [r, zf], [1.06, -0.66], 0.095, { r: 0.02, slider: k.alloy, split: 0.35 });
    guard(front.inner, k.paint, { R: r + 0.04, w: 0.1, y: r, z: zf, from: 1.0, to: 2.2, drop: 0.02, tip: [0.3, 0.5], rows: 10, cols: 4 });
    swingarm(k, back.inner, [0.38, 0.28], [r, zr], 0.115, { p: k.metal, h: 0.034, w: 0.018, rise: 0.09 });
    // Claws: up and out from the shoulder, then folded down ahead of the wheel, toothed inside.
    const claws = hinge(m, 'claws', [0, 1.0, -0.66]);
    mirror((s) => {
      const c = claws.inner, x = s * 0.3;
      sweep(c, k.metal, [[s * 0.07, 0.98, -0.66], [s * 0.2, 1.1, -0.84], [x, 1.25, -1.12]], [0.03, 0.036, 0.024], { sides: 7 });
      orb(c, k.chrome, 0.042, x, 1.255, -1.13, { w: 10, h: 8 });
      sweep(c, k.paint, [[x, 1.29, -1.1], [x, 1.18, -1.28], [x, 0.93, -1.47], [x, 0.7, -1.64], [x, 0.555, -1.655]], [[0.02, 0.035], [0.034, 0.075], [0.03, 0.064], [0.02, 0.04], [0.003, 0.004]], { sides: 12, steps: 4, n: 2.2 });
      for (let i = 0; i < 6; i++) { const t = i / 5, y = 1.09 - t * 0.4, z = -1.27 - t * 0.3; sweep(c, k.chrome, [[x, y, z - 0.02], [x, y - 0.055, z + 0.03]], [0.014, 0.002], { sides: 5 }); }
    });
    controls(k, m, 'mantis');
    return {
      wheels: [wheel(k, front.inner, { r, z: zf, w: 0.1, style: 'spoke' }), wheel(k, back.inner, { r, z: zr, w: 0.11, style: 'spoke' })],
      exhausts: [[0, 0.42, 0.5]], moving: [front.g, claws.g, back.g],
    };
  },

  // A hauler in plate armour: V-plow up front, one fat front tyre and twin rears, a cargo
  // block with two exhaust stacks, and thrusters let into its tail.
  juggernaut(k, m) {
    const zf = -0.84, zr = 0.94, rf = 0.48, rr = 0.5;
    const front = frontEnd(m, [1.0, -0.74], [rf, zf]);
    loft(m, k.hull, [[-0.36, 0.78, 0.42, 0.14], [-0.26, 0.95, 0.34, 0.185], [0.0, 0.97, 0.3, 0.2], [0.42, 0.99, 0.32, 0.2], [0.8, 1.02, 0.5, 0.19], [1.34, 1.02, 0.58, 0.18], [1.46, 0.96, 0.66, 0.15]].map((q) => [...q, 4.5, 0.1]), { around: 20, steps: 2, caps: [0.02, 0.03] });
    // Hood over the front wheel, with the lamps let into its lip.
    const hood = loft(m, k.paint, [[-1.38, 1.05, 0.93, 0.27], [-1.26, 1.1, 0.975, 0.315], [-0.8, 1.14, 1.0, 0.32], [-0.4, 1.15, 0.98, 0.29], [-0.16, 1.08, 0.9, 0.2]].map((q) => [...q, 4, 0, 0.12]), { around: 20, caps: [0.05, 0.04] });
    wrap(m, hood, k.hull, [[-1.38, -0.28, 0.28], [-0.8, -0.34, 0.34], [-0.2, -0.3, 0.3]], { across: 4 });
    for (const z of [-0.95, -0.82, -0.69]) rbox(m, k.dark, 0.22, 0.03, 0.06, 0, 1.146, z, { r: 0.012 });      // louvres
    mirror((s) => {
      const g = side(m, s);
      headlamp(k, m, 0.062, [s * 0.18, 0.995, -1.435], [0, -0.05, -1], { deep: 0.08 });
      // Side armour: a plate standing proud on bolts, a digit and a strip of light.
      cut(g, k.paint, [[-0.36, 0.5], [-0.32, 0.86], [0.3, 0.86], [0.38, 0.74], [0.34, 0.46], [-0.24, 0.44]], 0.05, { x: 0.225, soft: 1, bevel: 0.014 });
      for (const [z, y] of [[-0.27, 0.8], [0.02, 0.81], [0.27, 0.8], [-0.24, 0.52], [0.28, 0.52]]) orb(g, k.chrome, 0.017, 0.25, y, z, { sx: 0.6, w: 6, h: 3 });
      sweep(g, k.neon, [[0.255, 0.545, -0.17], [0.255, 0.545, 0.2]], [0.012, 0.012], { sides: 6 });
      // Exhaust stacks: chrome, in pierced heat shields, with rain flaps.
      sweep(m, k.metal, [[s * 0.24, 0.62, 0.46], [s * 0.28, 0.76, 0.6], [s * 0.285, 1.1, 0.64], [s * 0.285, 1.7, 0.66]], [0.045, 0.055, 0.055, 0.055], { sides: 10, steps: 2, ends: 'open' });
      turned(m, k.steel, [[0.055, 0], [0.076, 0.02], [0.076, 0.34], [0.055, 0.36]], { at: [s * 0.285, 1.16, 0.642], dir: [0, 1, 0.03], segs: 10 });
      for (let i = 0; i < 3; i++) turned(m, k.dark, [[0.0775, 0], [0.0775, 0.03]], { at: [s * 0.285, 1.21 + i * 0.075, 0.6435], dir: [0, 1, 0.03], segs: 10 });
      mouth(k, m, 0.066, [s * 0.285, 1.765, 0.668], [0, 1, 0.12], { len: 0.1, p: k.metal });
      // Thrusters in the back of the cargo block.
      mouth(k, m, 0.115, [s * 0.16, 1.2, 1.46], [0, 0, 1], { len: 0.16, p: k.metal });
      tailLamp(k, m, 0.13, 0.985, 1.475, { x: s * 0.13, bow: 0.012, h: 0.017 });
      for (let i = 0; i < 3; i++) box(m, k.paint, 0.012, 0.25, 0.055, s * 0.332, 1.2, 0.86 + i * 0.15, -0.55);       // hazard stripes
    });
    // Cargo block: a rounded crate with ribs and a hatch.
    rbox(m, k.hull, 0.65, 0.38, 0.62, 0, 1.2, 1.02, { r: 0.05 });
    rbox(m, k.hull, 0.46, 0.03, 0.46, 0, 1.392, 1.02, { r: 0.014 });
    mirror((s) => rbox(m, k.paint, 0.05, 0.4, 0.05, s * 0.3, 1.2, 1.315, { r: 0.018 }));
    sweep(m, k.chrome, [[-0.12, 1.4, 1.02], [-0.11, 1.44, 1.02], [0.11, 1.44, 1.02], [0.12, 1.4, 1.02]], [0.012, 0.012], { sides: 6, steps: 3 });
    numeral(m, k.hot, 5, 0.17, -0.02, 0.69, { x: 0.2535 });
    seat(k, m, [[0.04, 1.0, 0.93, 0.13], [0.24, 1.035, 0.93, 0.175], [0.44, 1.07, 0.95, 0.17], [0.56, 1.14, 0.98, 0.15]]);
    // The front wheel hangs in a heavy girder fork.
    const f = front.inner;
    mirror((s) => {
      sweep(f, k.steel, [[s * 0.24, 1.0, -0.74], [s * 0.3, 0.86, -0.78], [s * 0.3, rf, zf]], [[0.03, 0.05], [0.03, 0.055], [0.026, 0.045]], { sides: 8, n: 3.5 });
      turned(f, k.chrome, [[0, 0], [0.06, 0], [0.06, 0.03], [0.03, 0.045], [0, 0.047]], { at: [s * 0.29, rf, zf], dir: [s, 0, 0], segs: 12 });
      shock(k, f, [s * 0.3, 0.6, -0.72], [s * 0.26, 0.98, -0.6], { r: 0.04 });
    });
    // V-plow on two arms: hollow-faced, with a steel cutting edge.
    const plow = hinge(m, 'plow', [0, 0.52, -0.36]);
    mirror((s) => {
      const g = side(plow.inner, s);
      const face = (u, v, o) => { const h = 0.1 + v * (0.56 + u * 0.24 - 0.12 * u * u), c = 0.1 * sin(PI * min(1, v * 0.95)); o[0] = u * 0.45; o[1] = h; o[2] = -1.63 + u * 0.27 + c * 0.9 - v * 0.05; };
      sheet(g, k.paint, (u, v, o) => face(1 - u, v, o), { rows: 4, cols: 5, thick: 0.045 });
      sheet(g, k.chrome, (u, v, o) => { face(1 - u, v * 0.16, o); o[2] -= 0.028; o[1] -= 0.02; }, { rows: 6, cols: 2, thick: 0.03 });
      for (const u of [0.35, 0.72]) sweep(g, k.hull, [0.24, 0.45, 0.68, 0.9].map((v) => { const o = [0, 0, 0]; face(u, v, o); return [o[0], o[1], o[2] - 0.024]; }), [[0.012, 0.012], [0.014, 0.012]], { sides: 6, steps: 2 });
      sweep(g, k.steel, [[0.31, 0.5, -0.36], [0.335, 0.46, -0.8], [0.32, 0.42, -1.25], [0.24, 0.4, -1.46]], [[0.022, 0.045], [0.022, 0.045], [0.022, 0.04]], { sides: 8, n: 3.5 });
      turned(g, k.chrome, [[0, 0], [0.05, 0], [0.05, 0.02], [0, 0.026]], { at: [0.325, 0.5, -0.36], dir: [1, 0, 0], segs: 12 });
    });
    sweep(plow.inner, k.chrome, [[0, 0.06, -1.655], [0, 0.4, -1.6], [0, 0.68, -1.7]], [[0.02, 0.02], [0.022, 0.024], [0.006, 0.01]], { sides: 8 });
    controls(k, m, 'juggernaut');
    return {
      wheels: [wheel(k, f, { r: rf, z: zf, w: 0.44, style: 'fat' }), wheel(k, m, { r: rr, z: zr, w: 0.26, style: 'fat', twin: 0.19 })],
      exhausts: [[-0.17, 1.2, 1.5], [0.17, 1.2, 1.5]], moving: [front.g, plow.g],
    };
  },

  // Bare cafe racer dressed for war: a crescent crest over a round lamp, a long lacquered
  // tank, a finned engine in the open, a sword on one flank, a scabbard pipe on the other
  // and a banner on its back.
  ronin(k, m) {
    const zf = -1.06, zr = 1.02, r = 0.44;
    const front = frontEnd(m, [1.0, -0.72], [r, zf]);
    const tank = loft(m, k.paint, [[-0.66, 0.93, 0.81, 0.075], [-0.56, 1.0, 0.79, 0.13], [-0.36, 1.035, 0.78, 0.165], [-0.1, 1.01, 0.785, 0.15], [0.08, 0.93, 0.79, 0.105], [0.16, 0.88, 0.8, 0.08]].map((q) => [...q, 2.5, 0.12, 0.05, 0.42]), { around: 18, caps: [0.035, 0.03] });
    stripe(m, tank, k.alloy, [[-0.62, 0.85], [-0.36, 0.86], [0.1, 0.84]], 0.022);
    wrap(m, tank, k.neon, [[-0.64, -0.05, 0.05], [-0.3, -0.07, 0.07], [0.12, -0.05, 0.05]], { across: 2, off: 0.006 });
    turned(m, k.chrome, [[0.036, 0], [0.036, 0.014], [0.026, 0.02], [0, 0.022]], { at: [0, 1.028, -0.42], dir: [0, 1, -0.08], segs: 14 });
    numeral(m, k.hot, 6, 0.12, -0.3, 0.93, { on: tank });
    seat(k, m, [[0.13, 0.9, 0.82, 0.1], [0.38, 0.905, 0.82, 0.13], [0.62, 0.95, 0.83, 0.115]]);
    const hump = loft(m, k.paint, [[0.58, 0.95, 0.82, 0.12], [0.72, 1.01, 0.81, 0.135], [0.92, 1.0, 0.81, 0.115], [1.1, 0.92, 0.82, 0.075]].map((q) => [...q, 2.5, 0.2]), { around: 18, caps: [0.02, 0.06] });
    stripe(m, hump, k.alloy, [[0.6, 0.86], [1.08, 0.86]], 0.018);
    tailLamp(k, m, 0.12, 0.865, 1.17, { h: 0.014 });
    // Engine: a block, two finned barrels and polished covers.
    rbox(m, k.steel, 0.27, 0.24, 0.46, 0, 0.42, -0.06, { r: 0.05 });
    finned(k, m, [0, 0.5, -0.24], [0, 0.78, -0.34], 0.125, { fins: 5 });
    finned(k, m, [0, 0.52, 0.03], [0, 0.78, 0.1], 0.11, { fins: 5 });
    mirror((s) => {
      cover(k, m, s, 0.12, 0.15, 0.4, 0.04, { p: k.chrome });
      const x = s * 0.125;
      sweep(m, k.steel, [[s * 0.04, 0.98, -0.7], [x, 0.72, -0.56], [x, 0.36, -0.42], [x, 0.265, -0.24], [x, 0.265, 0.14], [x, 0.36, 0.28], [x, 0.62, 0.32], [s * 0.1, 0.84, 0.42], [s * 0.09, 0.84, 0.9]], [0.026, 0.026], { sides: 7 });
      shock(k, m, [s * 0.15, 0.83, 0.74], [s * 0.17, 0.49, 0.94]);
    });
    swingarm(k, m, [0.42, 0.24], [r, zr], 0.17, { h: 0.036, rise: 0.02 });
    const f = front.inner;
    fork(k, f, [r, zf], [1.0, -0.72], 0.115, { slider: k.steel });
    guard(f, k.paint, { R: r + 0.045, w: 0.17, y: r, z: zf, from: 0.35, to: 2.2, drop: 0.035, tip: [0.25, 0.6], rows: 13, cols: 6 });
    // Lamp and crest.
    headlamp(k, m, 0.115, [0, 0.93, -0.93], [0, -0.06, -1], { deep: 0.2 });
    sweep(m, k.neon, Array.from({ length: 9 }, (_, i) => { const a = PI * (1.06 + (0.88 * i) / 8); return [cos(a) * 0.21, 1.3 + sin(a) * 0.21, -0.86 + (sin(a) + 1) * 0.05]; }), [[0.003, 0.004], [0.014, 0.018], [0.02, 0.028], [0.014, 0.018], [0.003, 0.004]], { sides: 8, steps: 2 });
    sweep(m, k.chrome, [[0, 1.0, -0.84], [0, 1.1, -0.86]], [0.022, 0.014], { sides: 8 });
    // Header pipes into the scabbard on the right, the sword on the left.
    sweep(m, k.chrome, [[0.06, 0.66, -0.42], [0.1, 0.52, -0.56], [0.17, 0.32, -0.46], [0.205, 0.32, -0.2]], [0.028, 0.03, 0.032, 0.036], { sides: 9, steps: 4, ends: 'open' });
    const pipe = sweep(m, k.hull, [[0.205, 0.32, -0.24], [0.225, 0.44, 0.4], [0.235, 0.645, 1.2]], [[0.034, 0.046], [0.038, 0.056], [0.036, 0.052]], { sides: 12, steps: 4 });
    for (const t of [0.12, 0.4, 0.68]) { belt(m, pipe, k.alloy, t, t + 0.05, { around: 12, off: 0.006 }); belt(m, pipe, k.neon, t + 0.06, t + 0.068, { around: 12, off: 0.005 }); }
    mouth(k, m, 0.052, [0.236, 0.665, 1.27], [0, 0.26, 1], { len: 0.1 });
    sweep(m, k.paint, [[-0.2, 0.69, 0.2], [-0.215, 0.755, 0.72], [-0.22, 0.88, 1.34]], [[0.016, 0.034], [0.016, 0.034], [0.012, 0.028]], { sides: 10, steps: 4 });
    sweep(m, k.seat, [[-0.2, 0.655, -0.1], [-0.2, 0.685, 0.17]], [[0.019, 0.026], [0.018, 0.026]], { sides: 8 });
    turned(m, k.alloy, [[0.02, -0.008], [0.062, -0.008], [0.066, 0], [0.062, 0.008], [0.02, 0.008]], { at: [-0.2, 0.688, 0.185], dir: [0, 0.1, 1], segs: 16 });
    orb(m, k.neon, 0.022, -0.2, 0.652, -0.115, { w: 8, h: 6 });
    for (const [y, z] of [[0.742, 0.62], [0.82, 1.06]]) turned(m, k.chrome, [[0.036, -0.012], [0.038, 0], [0.036, 0.012]], { at: [-0.216, y, z], dir: [0, 0.2, 1], segs: 12 });
    // Banner, on a hinge so it can stream.
    sweep(m, k.chrome, [[0, 0.95, 1.02], [0, 1.45, 1.12], [0, 2.02, 1.225]], [0.016, 0.013, 0.01], { sides: 7 });
    orb(m, k.neon, 0.024, 0, 2.04, 1.228, { w: 8, h: 6 });
    const flag = hinge(m, 'flag', [0, 1.6, 1.147], { lean: 0.182 });
    flag.inner.position.set(0, 0, 0);
    flag.g.rotation.set(0.182, 0.5, 0);
    const cloth = paint(k.color.clone().multiplyScalar(0.5), 'lit', 'soft'), pale = paint('#f2ead8', 'lit', 'soft'), ink = paint('#120a0e', 'lit', 'soft');
    const wave = (d) => (u, v, o) => { const x = v * 0.36; o[0] = x; o[1] = 0.4 - u * 0.8; o[2] = 0.03 * sin(v * 5.2 + u * 1.6) * v ** 0.5 + d; };
    sheet(flag.g, cloth, wave(0), { rows: 6, cols: 8, thick: 0.012, butt: true });
    for (const d of [-0.009, 0.009]) {
      const at = (x, y) => { const o = [0, 0, 0]; wave(d)((0.4 - y) / 0.8, x / 0.36, o); return o; };
      sweep(flag.g, pale, Array.from({ length: 13 }, (_, i) => at(0.18 + cos((i * TAU) / 12) * 0.1, 0.14 + sin((i * TAU) / 12) * 0.1)), [0.013, 0.013], { sides: 4, steps: 1, ends: 'open' });
      for (const [y, w] of [[-0.06, 0.12], [-0.15, 0.09], [-0.24, 0.12]]) sweep(flag.g, ink, [at(0.18 - w, y), at(0.18, y + 0.01), at(0.18 + w, y - 0.01)], [[0.012, 0.004], [0.02, 0.005], [0.006, 0.004]], { sides: 4, steps: 3 });
    }
    sweep(flag.g, k.chrome, [[-0.01, 0.405, 0], [0.37, 0.405, 0]], [0.012, 0.012], { sides: 6 });
    controls(k, m, 'ronin');
    return {
      wheels: [wheel(k, f, { r, z: zf, w: 0.2, style: 'blade' }), wheel(k, m, { r, z: zr, w: 0.26, style: 'blade' })],
      exhausts: [[0.23, 0.66, 1.34]], moving: [front.g, flag.g],
    };
  },

  // No wheels at all: a manta with a ring pod under each end, riding on two pools of light.
  // The pilot lies back in a cradle under a tall V tail.
  phantom(k, m) {
    const body = loft(m, k.hull, [
      [-1.54, 0.6, 0.53, 0.05], [-1.4, 0.69, 0.49, 0.11], [-1.12, 0.79, 0.47, 0.165], [-0.8, 0.82, 0.46, 0.19], [-0.42, 0.72, 0.455, 0.2], [0.0, 0.665, 0.455, 0.2],
      [0.34, 0.65, 0.46, 0.195], [0.6, 0.75, 0.47, 0.185], [0.9, 0.9, 0.5, 0.17], [1.2, 0.985, 0.56, 0.15], [1.44, 0.94, 0.67, 0.115], [1.56, 0.86, 0.72, 0.07]].map((q) => [...q, 2.5, 0.3, 0.1, 0.45]), { around: 20, caps: [0.05, 0.04] });
    wrap(m, body, k.paint, [[-1.52, -0.5, 0.5], [-1.2, -0.75, 0.75], [-0.85, -0.6, 0.6], [-0.6, -0.25, 0.25]]);
    wrap(m, body, k.paint, [[0.62, -0.5, 0.5], [0.95, -0.8, 0.8], [1.3, -0.7, 0.7], [1.54, -0.3, 0.3]]);                       // headrest cowl
    loft(m, k.screen, [[-1.2, 0.785, 0.74, 0.05], [-1.02, 0.88, 0.76, 0.11], [-0.86, 0.945, 0.78, 0.13], [-0.76, 0.94, 0.8, 0.11]].map((q) => [...q, 2.2]), { around: 16, steps: 2, caps: [0.02, 0.01] });
    seat(k, m, [[-0.24, 0.72, 0.62, 0.12], [0.05, 0.69, 0.6, 0.14], [0.35, 0.7, 0.6, 0.14], [0.56, 0.82, 0.64, 0.125], [0.68, 0.94, 0.72, 0.1]]);
    stripe(m, body, k.neon, [[-1.5, 0.555], [-1.1, 0.545], [-0.3, 0.52], [0.5, 0.53], [1.1, 0.62], [1.5, 0.76]], 0.014, { steps: 4 });
    numeral(m, k.hot, 7, 0.1, -0.86, 0.69, { on: body });
    mirror((s) => {
      const g = side(m, s);
      // Manta wings, thick at the root, drooping at the tips.
      const lead = [[0.13, 0.62, -1.14], [0.3, 0.615, -0.78], [0.56, 0.59, -0.36], [0.76, 0.54, 0.04], [0.9, 0.46, 0.44]], trail = [[0.13, 0.6, 0.62], [0.32, 0.6, 0.42], [0.56, 0.585, 0.32], [0.76, 0.54, 0.34], [0.905, 0.455, 0.46]];
      blade(g, k.paint, trail, lead, { rows: 10, cols: 6, thick: 0.085, bow: 0.012 });
      sweep(g, k.neon, trail.map(([x, y, z]) => [x, y, z + 0.004]), [0.004, 0.008, 0.009, 0.008, 0.003], { sides: 5, steps: 3 });
      sweep(g, k.hull, [[0.17, 0.655, -0.8], [0.36, 0.64, -0.42], [0.62, 0.59, 0.1]], [[0.02, 0.008], [0.03, 0.01], [0.004, 0.004]], { sides: 6, steps: 3 });   // a rib along the wing
      // V tail.
      blade(g, k.paint, [[0.09, 0.9, 1.0], [0.22, 1.14, 1.26], [0.41, 1.44, 1.58]], [[0.1, 0.88, 1.46], [0.24, 1.12, 1.56], [0.42, 1.44, 1.72]], { rows: 8, cols: 5, thick: 0.04 });
      sweep(g, k.neon, [[0.105, 0.9, 1.475], [0.245, 1.12, 1.575], [0.422, 1.44, 1.73]], [0.007, 0.008, 0.003], { sides: 5, steps: 3 });
      for (const z of [-1.02, 1.0]) sweep(g, k.metal, [[0.08, 0.6, z], [0.14, 0.52, z], [0.24, 0.44, z]], [0.034, 0.026, 0.02], { sides: 7, steps: 3 });     // pod struts
    });
    sweep(m, k.neon, [[0, 0.452, -0.6], [0, 0.45, 0.6]], [[0.018, 0.008], [0.018, 0.008]], { sides: 6 });                         // keel light
    wrap(m, body, k.hot, [[-1.545, 0.9, 1.75], [-1.47, 1.02, 1.6]], { both: true, across: 3, steps: 3 });                         // lamps, like narrowed eyes
    tailLamp(k, m, 0.16, 0.855, 1.585, { h: 0.013 });
    mouth(k, m, 0.075, [0, 0.745, 1.65], [0, 0, 1], { len: 0.16, p: k.metal });
    controls(k, m, 'phantom');
    const pods = [-1.02, 1.0].map((z) => hoverPod(k, m, z));
    return { wheels: pods.map((p) => p.rotor), exhausts: [[0, 0.72, 1.64]], hover: true, moving: pods.map((p) => p.g) };
  },

  // Long, low pearl cruiser trimmed in gold: deep mudguards, a V engine, trumpet pipes,
  // feathered wings fanned off the tail and a halo for a backrest.
  seraph(k, m) {
    const zf = -1.08, zr = 1.04, r = 0.46;
    const front = frontEnd(m, [1.08, -0.6], [r, zf]);
    const tank = loft(m, k.hull, [[-0.68, 0.94, 0.8, 0.07], [-0.56, 1.01, 0.76, 0.13], [-0.34, 1.035, 0.7, 0.17], [-0.08, 0.96, 0.63, 0.16], [0.16, 0.8, 0.57, 0.135], [0.45, 0.76, 0.56, 0.135], [0.74, 0.76, 0.62, 0.11]].map((q) => [...q, 2.5, 0.2, 0.05, 0.5]), { around: 18, caps: [0.035, 0.04] });
    wrap(m, tank, k.paint, [[-0.67, -0.09, 0.09], [-0.35, -0.16, 0.16], [0.08, -0.07, 0.07]], { across: 2 });
    stripe(m, tank, k.paint, [[-0.62, 0.86], [-0.4, 0.84], [-0.1, 0.77], [0.2, 0.66], [0.7, 0.68]], 0.016);
    numeral(m, k.paint, 8, 0.12, -0.36, 0.93, { on: tank });
    seat(k, m, [[0.12, 0.81, 0.72, 0.12], [0.34, 0.815, 0.72, 0.165], [0.58, 0.87, 0.74, 0.15]]);
    // V engine: two finned pearl-and-gold barrels over round covers.
    rbox(m, k.metal, 0.24, 0.22, 0.4, 0, 0.4, -0.04, { r: 0.06 });
    for (const [z, y] of [[-0.29, 0.77], [0.15, 0.75]]) {
      finned(k, m, [0, 0.46, -0.06 + (z + 0.06) * 0.25], [0, y, z], 0.115, { fins: 5 });
      turned(m, k.paint, [[0.1, 0], [0.118, 0.012], [0.118, 0.045], [0.08, 0.07], [0, 0.074]], { at: [0, y - 0.01, z], dir: [0, y - 0.46, (z + 0.06) * 0.8], segs: 16 });
    }
    mirror((s) => {
      cover(k, m, s, 0.125, 0.14, 0.4, -0.04, { p: k.paint });
      const x = s * 0.125;
      sweep(m, k.chrome, [[s * 0.04, 1.0, -0.62], [x, 0.7, -0.54], [x, 0.34, -0.42], [x, 0.255, -0.24], [x, 0.255, 0.2], [x, 0.36, 0.42], [x, 0.6, 0.62]], [0.025, 0.025], { sides: 7 });
      // Trumpet pipes, in gold.
      sweep(m, k.paint, [[s * 0.1, 0.56, -0.28], [s * 0.18, 0.42, -0.36], [s * 0.21, 0.27, -0.24], [s * 0.225, 0.26, 0.3], [s * 0.235, 0.31, 1.0], [s * 0.24, 0.335, 1.32]], [0.026, 0.028, 0.032, 0.036, 0.048, 0.085], { sides: 10, steps: 2, ends: 'open' });
      mouth(k, m, 0.105, [s * 0.24, 0.342, 1.4], [0, 0.07, 1], { len: 0.11, p: k.paint });
      sweep(m, k.paint, [[s * 0.1, 0.76, 0.6], [s * 0.13, 0.92, 0.69], [s * 0.1, 1.06, 0.7]], [0.014, 0.012, 0.01], { sides: 6, steps: 3 });
    });
    swingarm(k, m, [0.4, 0.3], [r, zr], 0.17, { h: 0.034, rise: 0.0 });
    // Deep mudguards, with a gold spine down each.
    const f = front.inner, G = { y: r, drop: 0.13, thick: 0.03, rows: 13, cols: 6 };
    guard(f, k.hull, { ...G, R: r + 0.075, w: 0.27, z: zf, from: 0.42, to: 2.6, tip: [0.55, 0.75] });
    guard(m, k.hull, { ...G, R: r + 0.085, w: 0.34, z: zr, from: 0.6, to: 3.0, tip: [0.7, 0.55], drop: 0.16 });
    sweep(f, k.paint, curved(r + 0.092, r, zf, 0.5, 2.5), [[0.004, 0.006], [0.012, 0.01], [0.004, 0.006]], { sides: 6, steps: 2 });
    sweep(m, k.paint, curved(r + 0.102, r, zr, 0.8, 2.92), [[0.006, 0.006], [0.014, 0.01], [0.006, 0.006]], { sides: 6, steps: 2 });
    orb(f, k.paint, 0.026, 0, 0.71, -1.6, { sy: 1.2, sz: 1.6, w: 10, h: 6 });
    fork(k, f, [r, zf], [1.08, -0.6], 0.145, { r: 0.027, slider: k.chrome, split: 0.5 });
    headlamp(k, m, 0.125, [0, 0.985, -0.9], [0, -0.06, -1], { p: k.paint, deep: 0.24 });
    tailLamp(k, m, 0.12, 0.6, 1.625, { h: 0.018 });
    // Halo backrest.
    torus(m, k.neon, 0.2, 0.015, [0, 1.24, 0.73], [0, 0.25, 1], { segs: 28, sides: 6 });
    // Wings: five feathers a side, fanned up and back, each tipped with gold.
    const wings = hinge(m, 'wings', [0, 0.8, 0.72]);
    mirror((s) => {
      const g = side(wings.inner, s);
      for (let i = 0; i < 5; i++) {
        const a = 0.16 + i * 0.19, L = 1.02 - i * 0.1, x = 0.17 + i * 0.035, y = 0.84 + i * 0.045, z = 0.74 - i * 0.015, out = 0.16 + i * 0.05;
        const at = (u, w) => { const b = a + (1 - u) * 0.12 - u * u * 0.18; return [x + out * u ** 1.3, y + sin(b) * L * u + cos(b) * w, z + cos(b) * L * u - sin(b) * w]; };
        const vane = (p, u0, u1, w, th) => { const e = (sg) => Array.from({ length: 6 }, (_, q) => { const u = u0 + ((u1 - u0) * q) / 5; return at(u, sg * w * Math.sqrt(max(0.02, sin(PI * min(1, 0.18 + u * 0.8))))); }); blade(g, p, e(-1), e(1), { rows: u0 ? 2 : 6, cols: 2, thick: th, bow: 0.012 }); };
        vane(k.hull, 0, 1, 0.06, 0.02);
        vane(k.paint, 0.8, 1.02, 0.058, 0.027);
      }
      sweep(g, k.paint, [[0.13, 0.74, 0.68], [0.18, 0.86, 0.72], [0.31, 1.06, 0.7]], [0.03, 0.036, 0.014], { sides: 7 });
    });
    controls(k, m, 'seraph');
    return {
      wheels: [wheel(k, f, { r, z: zf, w: 0.19, style: 'sun' }), wheel(k, m, { r, z: zr, w: 0.25, style: 'sun' })],
      exhausts: [[-0.24, 0.34, 1.4], [0.24, 0.34, 1.4]], moving: [front.g, wings.g],
    };
  },
};

// Phantom's pod: a ring housing with a rotor turning inside, and light spilling from under it.
function hoverPod(k, machine, z) {
  const R = 0.35, y = 0.36, { g } = hinge(machine, 'pod', [0, y, z], { z }), Y = [0, 1, 0];
  turned(g, k.hull, [[R - 0.05, 0.05], [R - 0.055, 0], [R - 0.045, -0.07], [R + 0.02, -0.085], [R + 0.075, -0.045], [R + 0.085, 0.015], [R + 0.05, 0.065], [R - 0.01, 0.075], [R - 0.05, 0.05]], { dir: Y, segs: 32 });
  turned(g, k.neon, [[R + 0.0865, 0.002], [R + 0.0865, 0.018]], { dir: Y, segs: 32 });
  turned(g, k.neon, [[R + 0.028, -0.0865], [R - 0.045, -0.074]], { dir: Y, segs: 32 });
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + PI / 4;
    rbox(g, k.paint, 0.13, 0.09, 0.05, sin(a) * (R + 0.075), 0.005, cos(a) * (R + 0.075), { ry: a, r: 0.02 });
    sweep(g, k.metal, [[sin(a) * 0.05, 0.02, cos(a) * 0.05], [sin(a) * (R - 0.03), 0.02, cos(a) * (R - 0.03)]], [[0.012, 0.016], [0.012, 0.016]], { sides: 5, ends: 'open' });
  }
  // The column of light it stands on.
  turned(g, k.glass, [[R + 0.02, -y + 0.03], [R - 0.06, -0.09]], { dir: Y, segs: 20 });
  const rotor = new THREE.Group();
  rotor.userData = { spin: 'y', radius: 0.9 };
  g.add(rotor);
  for (let i = 0; i < 7; i++) {
    const a = (i * TAU) / 7, at = (rad, d, h) => [sin(a + d) * rad, h, cos(a + d) * rad];
    blade(rotor, k.alloy, [at(0.06, 0, -0.03), at(R - 0.07, 0.12, -0.02)], [at(0.06, 0.7, 0.01), at(R - 0.07, 0.5, 0.012)], { rows: 3, cols: 2, thick: 0.014, bow: 0.01, butt: true });
  }
  turned(rotor, k.chrome, [[0, -0.05], [0.05, -0.045], [0.07, -0.01], [0.06, 0.03], [0.03, 0.07], [0, 0.08]], { dir: Y, segs: 12 });
  return { g, rotor };
}

// ---------- Moving parts ----------
// Called every frame for each living bike (actors.js) and on the turntable (preview.js),
// after the lean, the wobble and the wheels' spin have been set. `state` is what the bike
// is doing: see motion.js for every field. The body rides on a spring: it sinks and tips on
// `model.lean`, taking the rider with it, and the wheels are moved the other way by as much,
// so they stay on the deck. Everything else is a hinge that knows its `role`.
// Must allocate nothing: it runs for up to six bikes, sixty times a second.
const S = LOOK.RIDE;
const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-dt * rate));
const newRide = () => ({ sink: 0, vSink: 0, tip: 0, vTip: 0, steer: 0, landed: 0, kicked: 0, open: 0, fan: 0, flap: 0, bank: 0 });

export function animateMachine(model, state, dt) {
  const a = (model.ride ??= newRide()), t = state.time, step = min(dt, 1 / 30);
  // Springs: what they are pressed by, and the knocks they take.
  if (state.landed > a.landed + 0.1) { a.vSink += S.LANDING * state.landed; a.vTip -= S.KICK * state.landed; }
  if (state.kicked > a.kicked + 0.1) a.vTip += S.KICK;
  a.landed = state.landed; a.kicked = state.kicked;
  const press = state.air ? 0 : S.CORNER * Math.abs(state.lean) + (state.boost ? 0.008 : 0), tip = state.air ? 0 : (state.boost ? S.SQUAT : 0) - (state.slowed ? S.DIVE : 0);
  const w = S.SPRING, c = 2 * S.DAMPING * w;
  a.vSink += (w * w * (press - a.sink) - c * a.vSink) * step; a.sink += a.vSink * step;
  a.vTip += (w * w * (tip - a.tip) - c * a.vTip) * step; a.tip += a.vTip * step;
  a.sink = max(-0.03, min(0.065, a.sink)); a.tip = max(-0.05, min(0.05, a.tip));
  a.steer = ease(a.steer, state.phase === 'garage' ? 0.35 * sin(t * 0.7) : state.steer, S.STEER_RATE, dt);
  a.open = ease(a.open, state.air ? 1 : state.boost ? 0.55 : state.landed * 0.5, state.air ? 7 : 4, dt);
  a.bank = ease(a.bank, state.steer, 6, dt);
  // The engine shakes the bike on the grid, and hums under it on the move.
  const idle = state.phase === 'countdown' ? 1 : state.phase === 'garage' ? 0.25 : 0.4, buzz = S.IDLE * idle;
  model.machine.position.y = buzz * sin(t * 71) * 0.6;
  model.machine.rotation.z = buzz * sin(t * 47 + 1);

  const lean = model.lean;
  lean.rotation.x = state.pitch + a.tip;
  if (model.hover) lean.position.y -= a.sink * 0.8; else lean.position.y = -a.sink;
  // How far up into the body a wheel z meters behind the middle goes.
  const hang = state.air ? S.DROOP : 0;
  a.droop = ease(a.droop || 0, hang, state.air ? 9 : 20, dt);
  const rise = (z) => max(S.TRAVEL[0], min(S.TRAVEL[1], a.sink + z * a.tip - a.droop));
  for (const wh of model.wheels) if (wh.userData.home && wh.parent === model.machine) wh.position.y = wh.userData.home + rise(wh.position.z);
  for (const g of model.moving) {
    const u = g.userData, home = u.home;
    if (u.role === 'front') {
      g.quaternion.setFromAxisAngle(u.axis, -a.steer * S.STEER);
      g.position.copy(home).addScaledVector(u.axis, rise(u.z) / u.axis.y);
    } else if (u.role === 'back') g.rotation.x = -rise(u.z) / u.reach;
    else if (u.role === 'fan') { a.fan = (a.fan + dt * (6 + 22 * state.pace + 20 * (state.boost ? 1 : 0))) % TAU; g.rotation.z = a.fan; }
    else if (u.role === 'wings') {
      // Held back at speed, spread in the air and on a boost. A wasp's also beat.
      const wasp = model.design === 'hornet';
      const beat = wasp ? sin(t * 55) * (0.05 + 0.1 * a.open) : sin(t * 2.3) * 0.025 + sin(t * 13) * 0.012 * state.pace;
      g.rotation.x = beat - a.open * (wasp ? 0.16 : 0.22);
      g.rotation.z = a.bank * 0.1;
      g.scale.x = 1 + a.open * (wasp ? 0.35 : 0.6) + beat * 0.6;
    } else if (u.role === 'claws') {
      // They flex as it rides, open on a boost or in the air, and snap when a rival is close.
      const snap = state.rivalNear > 0 ? state.rivalNear * 0.12 * sin(t * 16) : 0;
      g.rotation.x = 0.03 * sin(t * 1.9) + a.open * 0.3 + snap;
      g.rotation.z = -a.bank * 0.06;
    } else if (u.role === 'plow') g.rotation.x = 0.004 * sin(t * 39) * min(1, state.pace) + a.open * 0.12 + a.sink * 0.6;
    else if (u.role === 'flag') {
      // Streams back with speed, and flaps faster the faster it goes.
      const p = min(1.4, state.pace);
      g.rotation.y = 0.35 - 1.85 * min(1, p * 1.3) + (0.1 + 0.05 * p) * sin(t * (3 + 11 * p)) - a.bank * 0.12;
      g.rotation.z = 0.03 * sin(t * (2 + 7 * p) + 1);
    } else if (u.role === 'pod') {
      const s = u.z < 0 ? 1 : -1;
      g.position.y = home.y + 0.014 * sin(t * 4.2 + s) + rise(u.z) * 0.7 - (state.air ? 0.02 : 0);
      g.rotation.z = -a.bank * 0.3 + 0.03 * sin(t * 2.7 + s * 2);
      g.rotation.x = -0.1 * min(1.3, state.pace) - (state.boost ? 0.14 : 0) + 0.02 * sin(t * 3.1 + s) + (state.slowed ? 0.25 : 0);
    }
  }
}
