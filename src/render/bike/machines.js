// The eight machines. Each entry in DESIGNS builds one bike, without its rider, from the
// small parts in parts.js.
import * as THREE from 'three';
import { TAU, paint } from './kit.js';
import { part, box, slab, plate, outline, tube, limb, arc, fin, ring, glow, mirror, side, digit, wheel } from './parts.js';
import { POSES } from './riders.js';

// ---------- Shared machine parts ----------
// Anti-grav pod for the hover bike: a ring housing with a rotor turning inside and
// a column of light underneath.
function hoverPod(k, machine, z) {
  const R = 0.36, y = 0.36;
  const hoop = part(machine, new THREE.TorusGeometry(R, 0.075, 5, 20), k.hull);
  hoop.position.set(0, y, z);
  hoop.rotation.x = Math.PI / 2;
  const lit = part(machine, new THREE.TorusGeometry(R + 0.01, 0.022, 4, 20), k.neon);
  lit.position.set(0, y - 0.07, z);
  lit.rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + Math.PI / 4;
    box(machine, k.metal, 0.1, 0.1, 0.12, Math.sin(a) * (R + 0.02), y + 0.02, z + Math.cos(a) * (R + 0.02), 0, a);
  }
  part(machine, new THREE.CylinderGeometry(R - 0.1, R + 0.04, y - 0.04, 12, 1, true), k.glass).position.set(0, (y - 0.04) / 2, z);
  const rotor = new THREE.Group();
  rotor.position.set(0, y, z);
  rotor.userData.spin = 'y';
  rotor.userData.radius = 0.9;
  machine.add(rotor);
  for (let i = 0; i < 3; i++) box(rotor, k.dim, 0.07, 0.015, (R - 0.06) * 2, 0, 0, 0, 0, (i * Math.PI) / 3);
  tube(rotor, k.metal, [0, -0.06, 0], [0, 0.08, 0], 0.07, 6, 0.03);
  glow(machine, k.color, 0.8, 0, 0.12, z, 0.5);
  return rotor;
}
// The controls the rider holds. They are part of the machine.
function controls(k, m, design) {
  const p = POSES[design], [hy, hz] = p.hand;
  if (p.bars === 'clip') {
    mirror((sx) => {
      tube(m, k.metal, [sx * 0.08, hy, hz - 0.02], [sx * (p.reach + 0.1), hy - 0.02, hz + 0.02], 0.022, 4);
      box(m, k.neon, 0.03, 0.055, 0.055, sx * (p.reach + 0.11), hy - 0.02, hz + 0.02);
    });
  } else if (p.bars === 'wide') {
    tube(m, k.metal, [-p.reach - 0.08, hy, hz], [p.reach + 0.08, hy, hz], 0.025, 5);
    mirror((sx) => {
      tube(m, k.metal, [sx * 0.12, hy, hz], [sx * 0.12, hy - 0.3, hz - 0.16], 0.03, 4);
      box(m, k.neon, 0.03, 0.06, 0.06, sx * (p.reach + 0.09), hy, hz);
    });
  } else if (p.bars === 'ape') {
    mirror((sx) => {
      tube(m, k.paint, [sx * 0.1, hy - 0.2, hz - 0.5], [sx * p.reach, hy + 0.04, hz - 0.3], 0.02, 4);
      tube(m, k.paint, [sx * p.reach, hy + 0.04, hz - 0.3], [sx * p.reach, hy, hz + 0.05], 0.02, 4);
      box(m, k.hot, 0.04, 0.04, 0.04, sx * p.reach, hy, hz + 0.07);
    });
  } else {
    mirror((sx) => {
      tube(m, k.metal, [sx * p.reach, hy - 0.22, hz + 0.06], [sx * p.reach, hy + 0.08, hz - 0.02], 0.022, 4);
      box(m, k.neon, 0.05, 0.05, 0.05, sx * p.reach, hy + 0.1, hz - 0.02);
    });
  }
  // Footpegs.
  mirror((sx) => box(m, k.metal, 0.16, 0.03, 0.07, sx * 0.27, p.foot[0] - 0.07, p.foot[1]));
}

function headlamp(k, m, w, h, y, z, x = 0) {
  box(m, k.hot, w, h, 0.04, x, y, z);
  if (x >= 0) glow(m, '#ffffff', 0.34, 0, y, z - 0.08, 0.45);
}

// Two fork legs from the axle up to the yoke.
function fork(k, m, axle, top, x, r = 0.03) {
  mirror((sx) => {
    tube(m, k.metal, [sx * x, axle[0], axle[1]], [sx * x, top[0], top[1]], r, 5);
    box(m, k.steel, 0.05, 0.12, 0.12, sx * x, axle[0], axle[1]);
  });
  box(m, k.steel, x * 2 + 0.08, 0.05, 0.12, 0, top[0], top[1]);
}

// Two arms from the frame back to the rear axle.
function swingarm(k, m, pivot, axle, x, p = k.metal, h = 0.07) {
  mirror((sx) => {
    limb(m, p, [sx * x, pivot[0], pivot[1]], [sx * x, axle[0], axle[1]], 0.04, h);
    box(m, k.steel, 0.05, 0.12, 0.12, sx * x, axle[0], axle[1]);
  });
}

// ---------- The eight machines ----------
export const DESIGNS = {
  // Two see-through hoops with a slim wedge slung between them. An arch grips each
  // hoop from above; a light blade runs the length of the flank.
  spectre(k, m) {
    const zf = -1.1, zr = 1.06, r = 0.46, R = r + 0.08;
    // One bone-shaped shell: its shoulders reach up over both hoops and the rider lies in the dip.
    const cut = (zc, dir, a) => [zc + dir * R * Math.cos(a), r + R * Math.sin(a)];
    const body = [[-1.0, 1.07], [-0.66, 1.0], [-0.3, 0.84], [0.2, 0.82], [0.62, 0.98], [0.96, 1.07]];
    for (const a of [1.4, 0.96, 0.52, 0.09, -0.35]) body.push(cut(zr, -1, a));
    body.push([0.3, 0.2], [-0.3, 0.2]);
    for (const a of [-0.35, 0.09, 0.52, 0.96, 1.4]) body.push(cut(zf, 1, a));
    outline(slab(m, k.hull, body, 0.3), k.seam);
    slab(m, k.paint, [[-0.98, 1.09], [-0.66, 1.02], [-0.3, 0.86], [-0.3, 0.8], [-0.7, 0.93], [-0.96, 1.0]], 0.2, { bevel: 0.02 });
    slab(m, k.paint, [[0.94, 1.09], [0.62, 1.0], [0.36, 0.9], [0.4, 0.84], [0.7, 0.93], [0.92, 1.0]], 0.2, { bevel: 0.02 });
    box(m, k.dark, 0.24, 0.05, 0.5, 0, 0.855, 0.06, -0.03);                     // seat
    // Thin guards carry the line on over each hoop, each ending in a lamp.
    outline(arc(m, k.hull, R + 0.01, 0.05, r, zf, 0.2, 1.75, { segs: 8 }), k.seam, 40);
    outline(arc(m, k.hull, R + 0.01, 0.05, r, zr, 1.4, 2.9, { segs: 8 }), k.seam, 40);
    mirror((sx) => {
      arc(m, k.neon, R + 0.01, 0.018, r, zf, 0.3, 1.5, { x: sx * 0.056, sides: 3, segs: 8 });
      arc(m, k.neon, R + 0.01, 0.018, r, zr, 1.6, 2.8, { x: sx * 0.056, sides: 3, segs: 8 });
      box(m, k.neon, 0.02, 0.03, 1.0, sx * 0.165, 0.5, 0.0);                    // light blade
      for (const z of [-0.3, -0.2, -0.1]) box(m, k.dim, 0.02, 0.1, 0.03, sx * 0.165, 0.33, z, -0.5);   // vents
      digit(m, k.hot, 1, 0.14, sx, sx * 0.168, 0.68, -0.34);
      ring(m, k.neon, 0.05, 0.085, sx * 0.172, 0.36, 0.16, 'x', sx, 8);
      box(m, k.steel, 0.03, 0.1, 0.1, sx * 0.11, r - 0.33, zf + 0.12);          // rollers the hoops ride on
      box(m, k.steel, 0.03, 0.1, 0.1, sx * 0.11, r - 0.33, zr - 0.12);
    });
    slab(m, k.paint, [[-1.7, 0.56], [-1.6, 0.74], [-1.5, 0.7], [-1.56, 0.56]], 0.14, { bevel: 0.02 });   // beak
    headlamp(k, m, 0.12, 0.05, 0.6, -1.7);
    slab(m, k.paint, [[1.3, 1.0], [1.62, 1.3], [1.6, 0.84], [1.5, 0.8]], 0.03, { bevel: 0 });            // tail fin
    box(m, k.red, 0.2, 0.05, 0.04, 0, 0.62, 1.63, 0.3);
    // The coil that drives it, seen through a port in the belly.
    tube(m, k.dark, [-0.17, 0.36, 0.16], [0.17, 0.36, 0.16], 0.12, 8);
    tube(m, k.metal, [0, 0.36, 0.5], [0, 0.4, 0.66], 0.05, 6);                  // thruster
    tube(m, k.neon, [0, 0.4, 0.655], [0, 0.401, 0.67], 0.04, 6);
    controls(k, m, 'spectre');
    return { wheels: [wheel(k, m, { r, z: zf, w: 0.16, style: 'hoop' }), wheel(k, m, { r, z: zr, w: 0.2, style: 'hoop' })], exhausts: [[0, 0.4, 0.7]] };
  },

  // Dragster: a tiny front wheel on a long fork, a huge turbine-faced rear wheel
  // with a jet engine riding on top of it, a hooded snake's head and a wheelie bar.
  viper(k, m) {
    const zf = -1.26, zr = 0.84, rf = 0.29, rr = 0.58;
    outline(slab(m, k.hull, [[-1.0, 0.56], [-0.96, 0.8], [-0.7, 0.86], [-0.2, 0.74], [0.18, 0.6], [0.22, 0.4], [0.06, 0.24], [-0.6, 0.22], [-0.9, 0.36]], 0.28), k.seam);
    slab(m, k.paint, [[-0.94, 0.82], [-0.7, 0.88], [-0.2, 0.76], [-0.2, 0.7], [-0.7, 0.8]], 0.2, { bevel: 0.02 });
    for (const z of [-0.62, -0.5, -0.38]) box(m, k.dark, 0.29, 0.2, 0.035, 0, 0.5, z, -0.45);    // gills
    // Hood and fangs.
    mirror((sx) => {
      // Stands ahead of the rider with a notch in the middle to see through.
      outline(plate(m, k.paint, [[0, 0], [0.3, 0.2], [0.34, 0.44], [0.2, 0.56], [0, 0.4]], 0.04, sx * 0.02, 0.66, -1.1, 0.3, sx > 0 ? 0 : Math.PI, 0), k.edge);
      const fang = part(m, new THREE.ConeGeometry(0.035, 0.26, 4), k.hot);
      fang.rotation.x = Math.PI - 0.35;
      fang.position.set(sx * 0.09, 0.62, -1.24);
      box(m, k.neon, 0.07, 0.035, 0.03, sx * 0.15, 0.98, -1.2, 0.5, 0, sx * 0.4);  // eyes
    });
    slab(m, k.hull, [[-1.34, 0.72], [-1.06, 1.06], [-0.94, 0.8], [-1.02, 0.66]], 0.22, { bevel: 0.03 });
    headlamp(k, m, 0.12, 0.05, 0.78, -1.33);
    fork(k, m, [rf, zf], [0.72, -1.0], 0.115, 0.028);
    // Rear end: fat swingarm, the turbine and its stays, the wheelie bar.
    swingarm(k, m, [0.42, 0.1], [rr, zr], 0.27, k.steel, 0.12);
    const jet = tube(m, k.hull, [0, 1.36, 0.3], [0, 1.4, 1.3], 0.2, 10, 0.16);
    outline(jet, k.seam, 50);
    tube(m, k.metal, [0, 1.352, 0.06], [0, 1.36, 0.3], 0.03, 8, 0.15);          // intake cone
    tube(m, k.neon, [0, 1.36, 0.28], [0, 1.361, 0.32], 0.215, 10);               // intake lip
    tube(m, k.metal, [0, 1.4, 1.3], [0, 1.404, 1.42], 0.16, 10, 0.12);           // nozzle
    ring(m, k.neon, 0.085, 0.125, 0, 1.404, 1.425, 'z', 1, 10);
    ring(m, k.dim, 0, 0.085, 0, 1.404, 1.424, 'z', 1, 10);
    for (const z of [0.55, 0.8, 1.05]) tube(m, k.dim, [0, 1.36 + z * 0.04, z], [0, 1.361 + z * 0.04, z + 0.03], 0.2 - (z - 0.3) * 0.04, 10);
    mirror((sx) => {
      tube(m, k.metal, [sx * 0.27, rr, zr], [sx * 0.14, 1.26, 0.62], 0.028, 4);
      tube(m, k.metal, [sx * 0.27, rr, zr], [sx * 0.13, 1.28, 1.14], 0.028, 4);
      tube(m, k.steel, [sx * 0.27, rr - 0.04, zr], [sx * 0.14, 0.1, 1.5], 0.022, 4);   // wheelie bar
      tube(m, k.metal, [sx * 0.19, 0.3, -0.7], [sx * 0.19, 0.3, 0.2], 0.05, 6);        // side pipes
      tube(m, k.neon, [sx * 0.19, 0.3, 0.18], [sx * 0.19, 0.3, 0.22], 0.058, 6);
      digit(m, k.hot, 2, 0.14, sx, sx * 0.158, 0.52, -0.45);
      box(m, k.neon, 0.02, 0.03, 0.7, sx * 0.155, 0.38, -0.36, -0.08);
    });
    tube(m, k.metal, [-0.17, 0.09, 1.5], [0.17, 0.09, 1.5], 0.07, 8);
    box(m, k.dark, 0.22, 0.05, 0.4, 0, 0.7, 0.0, -0.36);                         // seat pad
    box(m, k.red, 0.2, 0.05, 0.04, 0, 1.2, 1.36);
    controls(k, m, 'viper');
    return {
      wheels: [wheel(k, m, { r: rf, z: zf, w: 0.16, style: 'blade' }), wheel(k, m, { r: rr, z: zr, w: 0.42, style: 'turbine' })],
      exhausts: [[0, 1.4, 1.46]],
    };
  },

  // Sport bike with a wasp's body: a beaked fairing, a banded tail that climbs to
  // a stinger, and two glassy wings swept back from behind the seat.
  hornet(k, m) {
    const zf = -1.06, zr = 1.0, r = 0.43;
    outline(slab(m, k.paint, [[-1.38, 0.84], [-1.14, 1.04], [-0.74, 1.1], [-0.56, 1.0], [-0.6, 0.86], [-0.9, 0.9]], 0.32), k.seam);   // nose
    outline(slab(m, k.paint, [[-0.56, 0.88], [-0.54, 1.0], [-0.3, 1.07], [0.0, 1.0], [0.16, 0.86], [0.1, 0.8]], 0.3), k.seam);        // tank
    outline(slab(m, k.hull, [[-0.6, 0.86], [0.1, 0.8], [0.22, 0.6], [0.04, 0.34], [-0.3, 0.24], [-0.56, 0.3], [-0.64, 0.5]], 0.36), k.seam); // belly
    slab(m, k.dark, [[-1.04, 1.08], [-0.66, 1.22], [-0.58, 1.06]], 0.22, { bevel: 0.01 });                                           // screen
    box(m, k.dark, 0.33, 0.05, 0.2, 0, 1.03, -0.94, 0.25);                                                                           // wasp band on the nose
    for (const z of [-0.4, -0.28, -0.16]) box(m, k.dim, 0.37, 0.16, 0.025, 0, 0.5, z, -0.4);                                          // vents
    // Tail: seat, then three bands rising to the sting.
    box(m, k.dark, 0.26, 0.06, 0.4, 0, 0.9, 0.36, 0.1);
    outline(slab(m, k.paint, [[0.14, 0.7], [0.18, 0.86], [0.56, 0.94], [1.0, 1.12], [1.34, 1.26], [1.02, 0.98], [0.6, 0.76]], 0.24), k.seam);
    for (const [z, y, h] of [[0.72, 0.9, 0.2], [0.98, 1.04, 0.18], [1.2, 1.15, 0.13]]) box(m, k.dark, 0.3, h, 0.09, 0, y, z, 0.42);
    const sting = part(m, new THREE.ConeGeometry(0.05, 0.36, 4), k.neon);
    sting.rotation.x = Math.PI / 2 + 0.5;
    sting.position.set(0, 1.32, 1.46);
    box(m, k.red, 0.16, 0.04, 0.04, 0, 1.12, 1.3, 0.4);
    mirror((sx) => {
      // Wings.
      outline(fin(m, k.glass, [[0, 0], [0.08, 0.2], [0.7, 0.42], [0.86, 0.3], [0.4, 0.05]], 0.012, [sx * 0.1, 0.98, 0.44], sx, 0.5, 0.22), k.seam);
      // Nose winglets and the twin eyes.
      outline(box(m, k.paint, 0.26, 0.025, 0.2, sx * 0.28, 0.9, -1.0, 0, sx * -0.3, sx * -0.3), k.seam);
      box(m, k.hot, 0.07, 0.05, 0.04, sx * 0.08, 0.93, -1.3, -0.6);
      tube(m, k.metal, [sx * 0.08, 0.96, 0.9], [sx * 0.08, 1.0, 1.16], 0.04, 6);                        // under-tail pipes
      tube(m, k.neon, [sx * 0.08, 1.0, 1.15], [sx * 0.08, 1.002, 1.18], 0.046, 6);
      digit(m, k.hot, 3, 0.15, sx, sx * 0.195, 0.68, -0.2);
      box(m, k.neon, 0.02, 0.03, 0.56, sx * 0.19, 0.85, -0.26, -0.085);
    });
    glow(m, '#ffffff', 0.42, 0, 0.94, -1.38, 0.5);
    fork(k, m, [r, zf], [1.0, -0.8], 0.11);
    arc(m, k.paint, r + 0.06, 0.04, r, zf, 0.9, 2.3, { segs: 6 });                                      // front mudguard
    swingarm(k, m, [0.46, 0.08], [r, zr], 0.17);
    tube(m, k.dim, [0, 0.52, 0.22], [0, 0.82, 0.4], 0.035, 5);                                           // shock
    controls(k, m, 'hornet');
    return {
      wheels: [wheel(k, m, { r, z: zf, w: 0.18, style: 'spoke' }), wheel(k, m, { r, z: zr, w: 0.26, style: 'spoke' })],
      exhausts: [[-0.08, 1.0, 1.2], [0.08, 1.0, 1.2]],
    };
  },

  // All bones: an open tube frame around a bare reactor, tall thin wheels, a small
  // wedge head on a long neck and a pair of folded claws reaching past the front wheel.
  mantis(k, m) {
    const zf = -1.0, zr = 1.02, r = 0.5;
    const H = [1.02, -0.62], T = [1.0, 0.0], S = [0.98, 0.5], B1 = [0.36, -0.32], B2 = [0.36, 0.3], A = [r, zr];
    mirror((sx) => {
      const x = sx * 0.13, at = (n) => [x, n[0], n[1]];
      for (const [a, b] of [[H, T], [T, S], [H, B1], [B1, B2], [B2, S], [T, B1], [T, B2]]) tube(m, k.metal, at(a), at(b), 0.028, 4);
      tube(m, k.metal, at(S), at(A), 0.024, 4);
      tube(m, k.metal, at(B2), at(A), 0.03, 4);
      tube(m, k.neon, [x, 0.36, -0.3], [x, 0.36, 0.28], 0.012, 3);
      // Claws: up and out from the shoulder, then folded down ahead of the wheel.
      const cx = sx * 0.3;
      tube(m, k.metal, [x, 0.96, -0.66], [cx, 1.24, -1.12], 0.03, 4);
      outline(slab(m, k.paint, [[-1.1, 1.3], [-1.22, 1.28], [-1.68, 0.68], [-1.63, 0.58], [-1.53, 0.74], [-1.5, 0.84], [-1.42, 0.86], [-1.4, 0.96], [-1.32, 0.98], [-1.3, 1.08], [-1.22, 1.1], [-1.2, 1.2]], 0.045, { bevel: 0, x: cx }), k.edge);
      box(m, k.hot, 0.06, 0.06, 0.06, cx, 1.24, -1.12);
      // Eyes.
      const eye = part(m, new THREE.IcosahedronGeometry(0.055, 0), k.hot);
      eye.position.set(sx * 0.12, 1.14, -1.0);
      // Abdomen ribs.
      tube(m, k.metal, [x, 0.98, 0.5], [sx * 0.03, 1.5, 1.44], 0.022, 4);
      digit(m, k.hot, 4, 0.13, sx, sx * 0.1, 1.16, 0.84);
    });
    for (const [n, w] of [[H, 0.3], [T, 0.3], [S, 0.3], [B1, 0.3], [B2, 0.3]]) tube(m, k.steel, [-w / 2, n[0], n[1]], [w / 2, n[0], n[1]], 0.035, 5);
    // Head.
    outline(slab(m, k.hull, [[-1.22, 1.0], [-0.98, 1.24], [-0.84, 1.2], [-0.86, 1.02]], 0.2, { bevel: 0.03 }), k.seam);
    tube(m, k.metal, [0, 1.02, -0.62], [0, 1.08, -0.9], 0.04, 5);
    glow(m, '#ffffff', 0.36, 0, 1.1, -1.2, 0.45);
    // Reactor: a bright core in a cage, with a heat sink above.
    const core = part(m, new THREE.OctahedronGeometry(0.15, 0), k.neon);
    core.position.set(0, 0.66, 0.0);
    core.scale.set(0.75, 1.15, 1.3);
    const cage = part(m, new THREE.OctahedronGeometry(0.24, 0), k.steel);
    cage.position.copy(core.position);
    cage.scale.copy(core.scale);
    cage.userData.paint = null; // only its edges are kept
    outline(cage, paint('#ffffff', 'line'), 1);
    glow(m, k.color, 0.7, 0, 0.66, 0.0, 0.45);
    for (const z of [-0.14, 0.0, 0.14]) box(m, k.steel, 0.2, 0.03, 0.08, 0, 0.94, z);
    // Seat pad and the long tail.
    box(m, k.dark, 0.2, 0.05, 0.44, 0, 1.03, 0.3);
    for (let i = 0; i < 4; i++) outline(limb(m, i % 2 ? k.hull : k.paint, [0, 1.02 + i * 0.13, 0.56 + i * 0.235], [0, 1.13 + i * 0.13, 0.76 + i * 0.235], 0.15 - i * 0.025, 0.13 - i * 0.02), k.seam);
    box(m, k.red, 0.1, 0.05, 0.04, 0, 1.5, 1.5, -0.5);
    fork(k, m, [r, zf], [1.06, -0.66], 0.1, 0.024);
    controls(k, m, 'mantis');
    return {
      wheels: [wheel(k, m, { r, z: zf, w: 0.1, style: 'spoke' }), wheel(k, m, { r, z: zr, w: 0.1, style: 'spoke' })],
      exhausts: [[0, 0.42, 0.5]],
    };
  },

  // A hauler in plate armour: V-plow up front, one fat front tyre and twin rears,
  // a cargo block with two exhaust stacks, and thrusters let into its tail.
  juggernaut(k, m) {
    const zf = -0.84, zr = 0.94, rf = 0.48, rr = 0.5;
    outline(slab(m, k.hull, [[-0.3, 0.34], [-0.36, 0.7], [-0.2, 0.98], [0.18, 0.96], [0.5, 1.02], [1.34, 1.02], [1.44, 0.86], [1.4, 0.56], [0.5, 0.32]], 0.36, { bevel: 0.02 }), k.seam);
    // Hood over the front wheel, with the lamps on its lip.
    outline(slab(m, k.paint, [[-1.36, 0.92], [-1.3, 1.08], [-0.3, 1.14], [-0.14, 1.0], [-0.3, 0.9], [-0.36, 1.02], [-1.2, 1.0]], 0.62, { bevel: 0.02 }), k.seam);
    mirror((sx) => {
      // V-plow.
      outline(plate(m, k.paint, [[0, 0.08], [0, 0.62], [0.44, 0.84], [0.5, 0.74], [0.5, 0.08]], 0.05, 0, 0.0, -1.62, 0, sx > 0 ? -1.05 : Math.PI + 1.05, 0), k.edge);
      box(m, k.metal, 0.05, 0.06, 0.5, sx * 0.22, 0.12, -1.48, 0, sx * 0.52);
      limb(m, k.steel, [sx * 0.3, 0.5, -0.4], [sx * 0.3, 0.44, -1.34], 0.05, 0.09);            // plow arms
      box(m, k.hot, 0.14, 0.09, 0.04, sx * 0.2, 1.0, -1.38);                                   // lamps
      limb(m, k.steel, [sx * 0.3, rf, zf], [sx * 0.3, 1.0, zf + 0.1], 0.05, 0.1);              // front struts
      // Side armour with bolts and a light strip.
      outline(box(m, k.paint, 0.06, 0.42, 0.7, sx * 0.2, 0.66, 0.02), k.seam);
      for (const z of [-0.24, 0.02, 0.28]) box(m, k.metal, 0.03, 0.05, 0.05, sx * 0.235, 0.82, z);
      box(m, k.neon, 0.02, 0.04, 0.6, sx * 0.235, 0.52, 0.02);
      digit(m, k.hot, 5, 0.16, sx, sx * 0.236, 0.68, 0.02);
      // Exhaust stacks.
      tube(m, k.metal, [sx * 0.27, 0.9, 0.62], [sx * 0.27, 1.74, 0.66], 0.06, 6);
      tube(m, k.steel, [sx * 0.27, 1.2, 0.634], [sx * 0.27, 1.56, 0.652], 0.075, 6);
      tube(m, k.neon, [sx * 0.27, 1.74, 0.66], [sx * 0.27, 1.76, 0.661], 0.05, 6);
      // Thrusters in the back of the cargo block.
      tube(m, k.metal, [sx * 0.17, 1.2, 1.3], [sx * 0.17, 1.2, 1.46], 0.12, 8);
      ring(m, k.neon, 0.06, 0.095, sx * 0.17, 1.2, 1.465, 'z', 1, 8);
      ring(m, k.dark, 0, 0.06, sx * 0.17, 1.2, 1.464, 'z', 1, 8);
      box(m, k.red, 0.12, 0.05, 0.04, sx * 0.2, 0.98, 1.45);
      for (let i = 0; i < 3; i++) box(m, k.dim, 0.012, 0.3, 0.05, sx * 0.332, 1.2, 0.84 + i * 0.16, -0.6);   // hazard stripes
    });
    glow(m, '#ffffff', 0.42, 0, 1.0, -1.46, 0.5);
    outline(box(m, k.hull, 0.64, 0.38, 0.62, 0, 1.2, 1.02), k.seam);                           // cargo block
    box(m, k.metal, 0.5, 0.04, 0.5, 0, 1.41, 1.02);
    box(m, k.dark, 0.34, 0.08, 0.5, 0, 1.0, 0.28);                                             // saddle
    controls(k, m, 'juggernaut');
    return {
      wheels: [wheel(k, m, { r: rf, z: zf, w: 0.46, style: 'fat' }), wheel(k, m, { r: rr, z: zr, w: 0.26, style: 'fat', twin: 0.19 })],
      exhausts: [[-0.17, 1.2, 1.5], [0.17, 1.2, 1.5]],
    };
  },

  // Bare cafe racer dressed for war: a crescent crest over a round lamp, a long
  // lacquered tank, a finned engine in the open, a sword on one flank, a scabbard
  // pipe on the other and a banner on its back.
  ronin(k, m) {
    const zf = -1.06, zr = 1.02, r = 0.44;
    outline(slab(m, k.paint, [[-0.64, 0.8], [-0.58, 1.0], [-0.12, 1.02], [0.14, 0.9], [0.12, 0.8]], 0.3), k.seam);    // tank
    box(m, k.neon, 0.03, 0.02, 0.6, 0, 1.035, -0.3);
    box(m, k.dark, 0.26, 0.07, 0.5, 0, 0.87, 0.38);                                                                    // seat
    outline(slab(m, k.paint, [[0.6, 0.82], [0.62, 0.98], [0.94, 1.0], [1.14, 0.88], [0.9, 0.8]], 0.26), k.seam);       // tail hump
    box(m, k.red, 0.16, 0.05, 0.04, 0, 0.9, 1.15);
    // Engine: a block of cooling fins and a round side cover.
    box(m, k.dark, 0.3, 0.3, 0.52, 0, 0.5, -0.16);
    for (let i = 0; i < 4; i++) box(m, k.metal, 0.36, 0.025, 0.4, 0, 0.56 + i * 0.055, -0.2, 0.0);
    mirror((sx) => {
      tube(m, k.steel, [sx * 0.15, 0.42, 0.0], [sx * 0.2, 0.42, 0.0], 0.13, 8);
      ring(m, k.neon, 0.07, 0.1, sx * 0.203, 0.42, 0.0, 'x', sx, 8);
      // Cradle frame.
      const x = sx * 0.12;
      tube(m, k.metal, [x, 0.94, -0.66], [x, 0.3, -0.46], 0.028, 4);
      tube(m, k.metal, [x, 0.3, -0.46], [x, 0.3, 0.2], 0.028, 4);
      tube(m, k.metal, [x, 0.3, 0.2], [x, 0.84, 0.36], 0.028, 4);
      tube(m, k.dim, [sx * 0.15, 0.82, 0.74], [sx * 0.17, 0.48, 0.96], 0.03, 5);                                       // shocks
      digit(m, k.hot, 6, 0.13, sx, sx * 0.157, 0.92, -0.3);
    });
    swingarm(k, m, [0.44, 0.2], [r, zr], 0.17);
    fork(k, m, [r, zf], [1.0, -0.72], 0.11);
    arc(m, k.paint, r + 0.05, 0.035, r, zf, 0.25, 2.2, { segs: 7 });                                                   // blade mudguard
    // Lamp and crest.
    tube(m, k.steel, [0, 0.92, -0.78], [0, 0.92, -0.92], 0.14, 10);
    tube(m, k.hot, [0, 0.92, -0.92], [0, 0.92, -0.93], 0.11, 10);
    glow(m, '#ffffff', 0.44, 0, 0.92, -1.0, 0.5);
    const crest = part(m, new THREE.TorusGeometry(0.2, 0.022, 4, 10, Math.PI * 0.9), k.neon);
    crest.position.set(0, 1.3, -0.84);
    crest.rotation.z = Math.PI * 1.05;
    // Scabbard pipe on the right, sword on the left.
    tube(m, k.dark, [0.21, 0.34, -0.3], [0.23, 0.66, 1.28], 0.055, 6);
    for (const f of [0.3, 0.6]) tube(m, k.neon, [0.21 + f * 0.02, 0.34 + f * 0.32, -0.3 + f * 1.58], [0.21 + f * 0.02, 0.34 + f * 0.32 + 0.008, -0.3 + f * 1.58 + 0.04], 0.062, 6);
    tube(m, k.hot, [0.23, 0.66, 1.28], [0.23, 0.662, 1.3], 0.04, 6);
    limb(m, k.paint, [-0.2, 0.7, 0.2], [-0.22, 0.86, 1.34], 0.03, 0.07);
    limb(m, k.metal, [-0.2, 0.66, -0.08], [-0.2, 0.7, 0.2], 0.035, 0.05);
    box(m, k.neon, 0.04, 0.04, 0.04, -0.2, 0.655, -0.1);
    box(m, k.metal, 0.03, 0.13, 0.03, -0.2, 0.7, 0.2);
    // Banner.
    tube(m, k.metal, [0, 0.96, 1.02], [0, 2.0, 1.22], 0.02, 4);
    const flag = new THREE.Group();
    flag.position.set(0, 1.58, 1.16);
    flag.rotation.set(-0.19, 0.5, 0);
    m.add(flag);
    box(flag, k.dim, 0.36, 0.8, 0.02, 0.2, 0, 0);
    box(flag, k.neon, 0.4, 0.03, 0.03, 0.2, 0.41, 0);
    for (const s of [-1, 1]) {
      ring(flag, k.neon, 0.085, 0.115, 0.2, 0.12, s * 0.012, 'z', s, 10);
      for (const y of [-0.12, -0.22]) box(flag, k.dark, 0.24, 0.05, 0.03, 0.2, y, 0);
    }
    controls(k, m, 'ronin');
    return {
      wheels: [wheel(k, m, { r, z: zf, w: 0.2, style: 'blade' }), wheel(k, m, { r, z: zr, w: 0.26, style: 'blade' })],
      exhausts: [[0.23, 0.66, 1.34]],
    };
  },

  // No wheels at all: a manta with a ring pod under each end, riding on two columns
  // of light. The pilot lies back in a cradle under a tall V tail.
  phantom(k, m) {
    outline(slab(m, k.hull, [[-1.52, 0.52], [-1.3, 0.72], [-0.8, 0.82], [-0.3, 0.68], [0.3, 0.62], [0.7, 0.8], [1.2, 0.98], [1.5, 0.92], [1.56, 0.74], [1.2, 0.56], [0.4, 0.46], [-0.6, 0.46], [-1.2, 0.48]], 0.3), k.seam);
    slab(m, k.paint, [[0.5, 0.74], [0.7, 0.84], [1.2, 1.02], [1.5, 0.96], [1.2, 0.9], [0.8, 0.76]], 0.2, { bevel: 0.02 });   // headrest cowl
    box(m, k.dark, 0.26, 0.05, 0.5, 0, 0.67, 0.1, 0.1);                                                                // cradle
    slab(m, k.glass, [[-1.2, 0.74], [-0.86, 0.96], [-0.74, 0.82]], 0.24, { bevel: 0 });
    mirror((sx) => {
      // Manta wings, drooping at the tips.
      outline(plate(m, k.paint, [[0.12, -0.5], [0.12, 1.1], [0.5, 0.5], [0.84, -0.32], [0.56, -0.26]], 0.035, 0, 0.58, 0, -Math.PI / 2, sx > 0 ? 0 : Math.PI, sx * -0.0), k.edge);
      box(m, k.neon, 0.04, 0.04, 0.26, sx * 0.8, 0.58, 0.28, 0, sx * -0.2);
      // V tail.
      outline(fin(m, k.paint, [[0, 0], [0.5, 0.6], [0.64, 0.56], [0.42, 0]], 0.03, [sx * 0.1, 0.9, 1.0], sx, 0.5, 0.1), k.edge);
      tube(m, k.metal, [sx * 0.1, 0.5, -1.02], [sx * 0.1, 0.4, -1.02], 0.04, 5);
      tube(m, k.metal, [sx * 0.1, 0.5, 1.0], [sx * 0.1, 0.4, 1.0], 0.04, 5);
      digit(m, k.hot, 7, 0.13, sx, sx * 0.157, 0.62, -0.5);
      box(m, k.dim, 0.02, 0.025, 1.3, sx * 0.155, 0.52, -0.4);
    });
    box(m, k.neon, 0.05, 0.03, 1.2, 0, 0.455, 0);                                                                      // keel light
    headlamp(k, m, 0.16, 0.04, 0.54, -1.54);
    box(m, k.red, 0.2, 0.05, 0.04, 0, 0.84, 1.57);
    tube(m, k.metal, [0, 0.72, 1.42], [0, 0.72, 1.6], 0.07, 6);                                                        // thruster
    controls(k, m, 'phantom');
    return { wheels: [hoverPod(k, m, -1.02), hoverPod(k, m, 1.0)], exhausts: [[0, 0.72, 1.64]], hover: true };
  },

  // Long, low pearl cruiser trimmed in gold: deep mudguards, a V engine, trumpet
  // pipes, feathered wings fanned off the tail and a halo for a backrest.
  seraph(k, m) {
    const zf = -1.08, zr = 1.04, r = 0.46;
    outline(slab(m, k.hull, [[-0.66, 0.8], [-0.56, 1.0], [-0.2, 1.02], [0.14, 0.82], [0.7, 0.74], [0.72, 0.6], [0.2, 0.54], [-0.5, 0.66]], 0.3), k.seam);
    box(m, k.paint, 0.05, 0.03, 0.6, 0, 1.035, -0.32, -0.02);
    box(m, k.dark, 0.28, 0.07, 0.48, 0, 0.78, 0.36, -0.06);
    // Deep mudguards.
    outline(arc(m, k.hull, r + 0.07, 0.085, r, zf, 0.5, 2.5, { segs: 9 }), k.seam, 40);
    outline(arc(m, k.hull, r + 0.07, 0.095, r, zr, 0.5, 2.95, { segs: 10 }), k.seam, 40);
    box(m, k.red, 0.12, 0.07, 0.04, 0, 0.6, 1.6, 0.2);
    // V engine and frame.
    mirror((sx) => {
      tube(m, k.paint, [sx * 0.13, 0.4, -0.06], [sx * 0.18, 0.4, -0.06], 0.14, 8);
      ring(m, k.neon, 0.06, 0.085, sx * 0.183, 0.4, -0.06, 'x', sx, 8);
      const x = sx * 0.12;
      tube(m, k.metal, [x, 0.96, -0.62], [x, 0.3, -0.42], 0.028, 4);
      tube(m, k.metal, [x, 0.3, -0.42], [x, 0.3, 0.3], 0.028, 4);
      tube(m, k.metal, [x, 0.3, 0.3], [x, 0.62, 0.6], 0.028, 4);
      // Trumpet pipes.
      tube(m, k.paint, [sx * 0.2, 0.28, -0.2], [sx * 0.24, 0.34, 1.36], 0.035, 6, 0.1);
      tube(m, k.dim, [sx * 0.24, 0.34, 1.355], [sx * 0.24, 0.3401, 1.365], 0.075, 6);
      tube(m, k.hot, [sx * 0.24, 0.34, 1.36], [sx * 0.24, 0.3401, 1.37], 0.03, 6);
      // Wings: three feathers a side, fanned up and back.
      for (let i = 0; i < 3; i++) {
        const len = 1.0 - i * 0.16;
        const f = box(m, k.hull, 0.03, 0.14, len, sx * (0.2 + i * 0.09), 0.98 + i * 0.2, 0.96 + i * 0.03 + len * 0.1, 0.36 + i * 0.2, sx * 0.2, 0);
        outline(f, k.seam);
        box(f, i === 2 ? k.neon : k.paint, 0.035, 0.06, 0.16, 0, 0, len / 2);
      }
      digit(m, k.dim, 8, 0.13, sx, sx * 0.157, 0.86, -0.34);
    });
    for (const [z, a] of [[-0.24, -0.4], [0.1, 0.4]]) {
      tube(m, k.metal, [0, 0.44, -0.06], [0, 0.78, z], 0.085, 6);
      for (const f of [0.5, 0.7, 0.9]) box(m, k.paint, 0.22, 0.02, 0.2, 0, 0.44 + f * 0.34, -0.06 + f * (z + 0.06), a);
    }
    swingarm(k, m, [0.4, 0.3], [r, zr], 0.17);
    fork(k, m, [r, zf], [1.08, -0.6], 0.12, 0.032);
    tube(m, k.paint, [0, 0.98, -0.72], [0, 0.98, -0.9], 0.15, 10);
    tube(m, k.hot, [0, 0.98, -0.9], [0, 0.98, -0.91], 0.115, 10);
    glow(m, '#ffffff', 0.44, 0, 0.98, -0.98, 0.5);
    // Halo backrest.
    const halo = part(m, new THREE.TorusGeometry(0.2, 0.018, 4, 16), k.neon);
    halo.position.set(0, 1.22, 0.72);
    halo.rotation.x = -0.25;
    mirror((sx) => tube(m, k.paint, [sx * 0.1, 0.76, 0.62], [sx * 0.12, 1.06, 0.7], 0.018, 4));
    controls(k, m, 'seraph');
    return {
      wheels: [wheel(k, m, { r, z: zf, w: 0.2, style: 'sun' }), wheel(k, m, { r, z: zr, w: 0.26, style: 'sun' })],
      exhausts: [[-0.24, 0.34, 1.4], [0.24, 0.34, 1.4]],
    };
  },
};

// ---------- Moving parts ----------
// Called every frame for each living bike (actors.js) and on the turntable (preview.js),
// after the lean, the wobble and the wheels' spin have been set. `state` is what the bike
// is doing: see motion.js for every field. Welded parts can't move: put a part that
// should (a fork, a flap, a claw) in a group of its own with `userData.joint = true` and
// return it from the design in `moving: [...]`; it is then welded by itself and found here
// as `model.moving`. Each such group is one or two draws more per bike.
// Must allocate nothing: it runs for up to six bikes, sixty times a second.
export function animateMachine(model, state, dt) {}
