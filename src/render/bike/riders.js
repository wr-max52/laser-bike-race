// The eight riders: how each sits (POSES), how they are built (BUILD), what they wear and
// carry (GEAR), and the one body they all share (makeRider).
import * as THREE from 'three';
import { TAU, paint } from './kit.js';
import { part, box, slab, plate, outline, tube, limb, ring, mirror, seg, tbox, ball, spike } from './parts.js';

// ---------- How each rider sits ----------
// Each joint is [height, distance back from the bike's centre]. `toe` is where the
// boot points from the ankle, `reach` is how far out to the side the hands are, and
// `bars` picks the control the machine carries there.
export const POSES = {
  // Flat along the spine, feet trailing by the rear hoop.
  spectre: { hip: [1.0, 0.36], chest: [1.0, -0.22], head: [1.15, -0.5], look: -0.2, knee: [0.62, 0.22], foot: [0.5, 0.56], toe: [-0.1, 0.14], hand: [0.9, -0.62], reach: 0.25, bars: 'clip' },
  // Stretched out low ahead of the big rear wheel, arms out to low drag bars either
  // side of the nose, chin up behind the cobra hood.
  viper: { hip: [0.84, 0.06], chest: [0.86, -0.52], head: [1.05, -0.7], look: -0.15, knee: [0.46, -0.1], foot: [0.34, 0.3], toe: [-0.04, 0.17], hand: [0.7, -0.9], reach: 0.26, bars: 'clip' },
  // Sport tuck: knees up against the tank, chin on it.
  hornet: { hip: [1.06, 0.4], chest: [1.14, -0.18], head: [1.3, -0.44], look: -0.25, knee: [0.78, -0.04], foot: [0.6, 0.42], toe: [-0.1, 0.14], hand: [1.02, -0.68], reach: 0.25, bars: 'clip' },
  // Perched high on the open frame like the insect itself.
  mantis: { hip: [1.14, 0.42], chest: [1.2, -0.16], head: [1.38, -0.4], look: -0.3, knee: [0.8, 0.06], foot: [0.62, 0.5], toe: [-0.1, 0.14], hand: [1.02, -0.6], reach: 0.3, bars: 'clip' },
  // Upright in the saddle behind wide high bars.
  juggernaut: { hip: [1.02, 0.3], chest: [1.46, 0.12], head: [1.69, 0.04], look: -0.1, knee: [1.0, -0.2], foot: [0.56, -0.12], toe: [0, -0.2], hand: [1.3, -0.42], reach: 0.36, bars: 'wide' },
  // Cafe racer crouch over a long flat tank.
  ronin: { hip: [0.98, 0.42], chest: [1.06, -0.14], head: [1.22, -0.4], look: -0.25, knee: [0.68, 0.02], foot: [0.5, 0.42], toe: [-0.1, 0.14], hand: [0.96, -0.62], reach: 0.22, bars: 'clip' },
  // Lying back feet first, a lever in each hand.
  phantom: { hip: [0.76, 0.2], chest: [1.02, 0.72], head: [1.28, 0.76], look: 0.12, knee: [0.96, -0.3], foot: [0.72, -0.76], toe: [0.16, -0.1], hand: [0.82, -0.14], reach: 0.34, bars: 'levers' },
  // Sat back and proud, boots forward, hands on pulled-back bars.
  seraph: { hip: [0.86, 0.34], chest: [1.34, 0.42], head: [1.58, 0.38], look: 0, knee: [0.88, -0.16], foot: [0.48, -0.36], toe: [0.02, -0.2], hand: [1.1, -0.12], reach: 0.34, bars: 'ape' },
};

// ---------- Riders ----------
// What sets each rider apart: the helmet, the armour and what they carry. `t` is the
// torso (y runs up the spine from the hips, +z is the rider's back, -z their chest),
// `head` looks along its own -z, and `arm(sx)` and `leg(sx)` are the limbs, which
// take parts placed in the rider's own space (`arm` is the forearm and hand, `leg`
// the thigh). In a race the camera sits behind, so
// each rider's back is where most of the character goes.
export const GEAR = {
  // The ghost runner: a slim light-suit, a teardrop helmet whose visor wraps right
  // round, and a blade of a fin from the crown of the head down the spine.
  spectre(k, { t, head, len, tw }) {
    ball(head, k.suit, 0.19, 0, 0, 0.06, 0.86, 0.84, 1.5);
    box(head, k.neon, 0.3, 0.05, 0.2, 0, 0.0, -0.16);                       // visor
    box(head, k.paint, 0.2, 0.07, 0.14, 0, -0.1, -0.17, 0.25);              // chin
    mirror((sx) => {
      box(head, k.neon, 0.02, 0.03, 0.3, sx * 0.158, 0.0, 0.06, 0, sx * 0.12);   // the visor's light runs on down each side
      box(head, k.paint, 0.03, 0.1, 0.22, sx * 0.15, -0.07, 0.1, -0.2, sx * 0.1);
      // Shoulder blades swept back, and a bar of light either side of the spine.
      box(t, k.paint, 0.1, 0.07, 0.34, sx * (tw / 2 + 0.03), len - 0.02, 0.08, -0.3);
      box(t, k.neon, 0.022, len * 0.66, 0.02, sx * 0.1, len * 0.55, 0.185);
      box(t, k.hot, 0.04, 0.03, 0.02, sx * 0.1, len * 0.9, 0.187);
    });
    slab(head, k.paint, [[-0.16, 0.14], [0.36, 0.26], [0.52, 0.08], [0.1, 0.12]], 0.03, { bevel: 0 });
    tbox(t, k.paint, tw * 0.46, 0.05, tw * 0.82, 0.05, len * 0.86, 0, len * 0.14, 0.16);        // back plate
    outline(slab(t, k.paint, [[0.17, len * 0.16], [0.38, len * 0.74], [0.17, len * 1.04]], 0.03, { bevel: 0 }), k.edge);
    box(t, k.dim, tw * 0.5, 0.03, 0.02, 0, len * 0.3, 0.19);
  },

  // The serpent: a snake's flat head with slit eyes, fangs and a flicking tongue, a
  // cobra hood flared behind it, and scales lapped down the spine.
  viper(k, { t, head, len, tw }) {
    outline(slab(head, k.paint, [[-0.36, -0.05], [-0.32, 0.05], [-0.04, 0.16], [0.2, 0.14], [0.22, -0.1], [-0.1, -0.1]], 0.27, { bevel: 0.03 }), k.seam);
    box(head, k.dark, 0.2, 0.05, 0.28, 0, -0.125, -0.15, -0.1);            // lower jaw
    box(head, k.red, 0.02, 0.012, 0.12, 0, -0.09, -0.42);                  // tongue
    mirror((sx) => {
      box(head, k.red, 0.014, 0.012, 0.07, sx * 0.022, -0.09, -0.5, 0, sx * -0.45);
      box(head, k.neon, 0.02, 0.04, 0.1, sx * 0.168, 0.06, -0.17, 0.3);     // slit eye
      box(head, k.dark, 0.05, 0.03, 0.18, sx * 0.15, 0.105, -0.16, 0.3);    // brow
      spike(head, k.hot, 0.022, 0.12, sx * 0.07, -0.15, -0.3, Math.PI);     // fang
      box(head, k.dark, 0.02, 0.02, 0.02, sx * 0.05, 0.045, -0.35);         // nostril
      // The hood: spread wide either side of the neck, an eye-spot on the back of it.
      outline(plate(head, k.paint, [[0, -0.24], [0.2, -0.14], [0.3, 0.1], [0.18, 0.28], [0, 0.2]], 0.03, sx * 0.06, -0.03, 0.2, 0.2, sx > 0 ? 0 : Math.PI, 0), k.edge);
      ring(head, k.neon, 0.03, 0.055, sx * 0.17, 0.03, 0.225, 'z', 1, 8);
      box(t, k.paint, 0.11, 0.06, 0.26, sx * (tw / 2 + 0.03), len - 0.01, 0.04, -0.2);
    });
    box(head, k.dim, 0.03, 0.4, 0.02, 0, 0.0, 0.222);
    // Scales down the spine, each with a stud of light.
    for (let i = 0; i < 5; i++) {
      box(t, k.paint, 0.28 - i * 0.03, 0.12, 0.07, 0, len * (0.1 + i * 0.2), 0.17, 0.5);
      box(t, k.neon, 0.05, 0.02, 0.02, 0, len * (0.16 + i * 0.2), 0.225);
      mirror((sx) => box(t, k.paint, 0.1, 0.08, 0.05, sx * 0.14, len * (0.2 + i * 0.2), 0.15, 0.5, 0, sx * 0.5));
    }
  },

  // The wasp: a round head with big compound eyes, jaws and feelers, a ruff of fur,
  // a banded thorax and two pairs of glassy wings laid back along it.
  hornet(k, { t, head, len, tw }) {
    ball(head, k.paint, 0.21, 0, 0, 0, 0.95, 0.9, 1.08);
    box(head, k.dark, 0.13, 0.2, 0.1, 0, -0.03, -0.17);                    // face
    box(head, k.dark, 0.03, 0.03, 0.4, 0, 0.185, 0.0);                     // a stripe over the crown
    mirror((sx) => {
      ball(head, k.neon, 0.1, sx * 0.125, 0.03, -0.13, 0.75, 1.15, 0.9, 0);                // eye
      tube(head, k.dark, [sx * 0.06, 0.16, -0.1], [sx * 0.13, 0.36, -0.18], 0.012, 4);     // feeler
      tube(head, k.dark, [sx * 0.13, 0.36, -0.18], [sx * 0.17, 0.4, -0.36], 0.01, 4);
      box(head, k.neon, 0.035, 0.035, 0.035, sx * 0.17, 0.4, -0.37);
      spike(head, k.metal, 0.03, 0.14, sx * 0.055, -0.17, -0.2, Math.PI - 0.5, 0, sx * -0.35);   // jaw
      // Wings: a long pair over a short pair.
      outline(box(t, k.glass, 0.012, 0.64, 0.17, sx * 0.14, len * 0.34, 0.31, -0.42, 0, sx * 0.3), k.seam);
      outline(box(t, k.glass, 0.012, 0.42, 0.13, sx * 0.19, len * 0.46, 0.22, -0.2, 0, sx * 0.55), k.seam);
      box(t, k.dark, 0.07, 0.08, 0.1, sx * 0.12, len * 0.86, 0.19);        // where the wings are rooted
    });
    ball(t, k.paint, 0.17, 0, len + 0.09, 0.02, 1.35, 0.5, 1.15, 0);       // ruff
    // Thorax: black and colour, band about.
    [0.14, 0.36, 0.58, 0.8].forEach((f, i) => box(t, i % 2 ? k.dark : k.paint, tw + 0.03, len * 0.16, 0.35, 0, len * f + 0.06, 0));
    box(t, k.neon, 0.2, 0.03, 0.02, 0, len * 0.5 + 0.03, 0.18);
  },

  // The mantis: a wedge of a head with eyes out on its corners and long feelers, a
  // hooked blade along each forearm, and wing cases folded down a narrow back.
  mantis(k, { t, head, len, p, arm }) {
    outline(slab(head, k.paint, [[-0.32, -0.12], [-0.1, 0.15], [0.2, 0.17], [0.2, -0.1]], 0.2, { bevel: 0.02 }), k.seam);
    box(head, k.metal, 0.07, 0.07, 0.07, 0, -0.12, -0.26);                 // mouthparts
    mirror((sx) => {
      ball(head, k.neon, 0.095, sx * 0.15, 0.07, -0.05, 0.7, 1, 1.3, 0);
      box(head, k.metal, 0.02, 0.09, 0.02, sx * 0.04, -0.16, -0.24, 0.3, 0, sx * -0.3);
      tube(head, k.dim, [sx * 0.07, 0.15, -0.1], [sx * 0.16, 0.4, 0.14], 0.012, 3);
      tube(head, k.dim, [sx * 0.16, 0.4, 0.14], [sx * 0.24, 0.34, 0.62], 0.008, 3);
      // Forearm blades, toothed along the edge, the points past the elbow.
      const [hy, hz] = p.hand, x = sx * (p.reach + 0.09);
      outline(limb(arm(sx), k.paint, [x, hy + 0.05, hz], [x + sx * 0.02, hy + 0.27, hz + 0.5], 0.02, 0.11), k.edge);
      for (let i = 0; i < 4; i++) spike(arm(sx), k.hot, 0.018, 0.07, x + sx * 0.005 * i, hy + 0.15 + i * 0.05, hz + 0.1 + i * 0.1, -0.5);
      spike(t, k.paint, 0.05, 0.2, sx * 0.2, len + 0.1, 0.06, 0.5, 0, sx * -0.5);                 // shoulder spines
      // Wing cases over glass wings.
      outline(box(t, k.paint, 0.13, len * 0.8, 0.03, sx * 0.075, len * 0.52, 0.19, 0.1, 0, sx * 0.06), k.seam);
      box(t, k.glass, 0.15, len * 0.9, 0.012, sx * 0.1, len * 0.1, 0.24, 0.3, 0, sx * 0.12);
    });
    box(t, k.neon, 0.022, len * 0.8, 0.02, 0, len * 0.52, 0.2, 0.1);
    for (let i = 0; i < 3; i++) box(t, k.dark, 0.3, 0.025, 0.03, 0, len * (0.3 + i * 0.22), 0.2, 0.1);
  },

  // The heavy: a blast helmet with a slit visor and a crest plate, a respirator
  // piped to the tanks on the back, and spiked slab shoulders.
  juggernaut(k, { t, head, len, tw, arm, p }) {
    outline(box(head, k.suit, 0.38, 0.34, 0.4, 0, 0, 0), k.seam);
    box(head, k.neon, 0.4, 0.045, 0.14, 0, 0.05, -0.15);                   // visor
    box(head, k.paint, 0.42, 0.06, 0.44, 0, 0.19, 0.0);                    // brow plate
    outline(slab(head, k.paint, [[-0.24, 0.2], [-0.16, 0.34], [0.2, 0.3], [0.24, 0.2]], 0.07, { bevel: 0 }), k.edge);   // crest
    box(head, k.metal, 0.22, 0.15, 0.14, 0, -0.12, -0.19);                 // respirator
    for (const y of [-0.08, -0.12, -0.16]) box(head, k.dark, 0.14, 0.015, 0.02, 0, y, -0.265);
    mirror((sx) => {
      tube(head, k.steel, [sx * 0.08, -0.14, -0.2], [sx * 0.2, -0.14, -0.2], 0.055, 6);          // filters
      tube(head, k.dark, [sx * 0.19, -0.14, -0.16], [sx * 0.2, -0.2, 0.2], 0.035, 5);            // hoses
      box(head, k.metal, 0.03, 0.05, 0.05, sx * 0.2, 0.08, 0.12);
      // Shoulders: a slab each, a strip of light, three spikes and a row of bolts.
      const sh = part(t, new THREE.BoxGeometry(0.3, 0.2, 0.4), k.paint);
      sh.position.set(sx * (tw / 2 + 0.09), len + 0.0, 0.02);
      sh.rotation.z = sx * -0.22;
      outline(sh, k.seam);
      box(sh, k.neon, 0.22, 0.025, 0.03, 0, -0.02, 0.2);
      for (const z of [-0.12, 0, 0.12]) { spike(sh, k.metal, 0.035, 0.13, sx * 0.07, 0.16, z); box(sh, k.metal, 0.03, 0.03, 0.03, sx * -0.08, 0.105, z); }
      // Tanks, strapped either side of the spine.
      tube(t, k.metal, [sx * 0.11, len * 0.12, 0.28], [sx * 0.11, len * 0.86, 0.28], 0.09, 6);
      tube(t, k.steel, [sx * 0.11, len * 0.86, 0.28], [sx * 0.11, len * 0.98, 0.28], 0.05, 6);
      box(t, k.neon, 0.05, 0.03, 0.05, sx * 0.11, len * 1.0, 0.28);
      box(t, k.dim, 0.13, 0.03, 0.03, sx * 0.11, len * 0.5, 0.365);
      // Gauntlets with studded knuckles.
      const [hy, hz] = p.hand, x = sx * p.reach;
      outline(box(arm(sx), k.paint, 0.19, 0.17, 0.22, x, hy + 0.02, hz + 0.05), k.seam);
      for (const dx of [-0.05, 0.05]) spike(arm(sx), k.metal, 0.025, 0.07, x + dx, hy + 0.04, hz - 0.08, -Math.PI / 2);
    });
    box(t, k.dark, 0.34, len * 0.7, 0.1, 0, len * 0.5, 0.2);               // the pack the tanks hang on
    box(t, k.steel, 0.4, 0.05, 0.14, 0, len * 0.3, 0.26);
    box(t, k.steel, 0.4, 0.05, 0.14, 0, len * 0.72, 0.26);
    // Breastplate with hazard stripes.
    outline(box(t, k.paint, tw * 0.9, len * 0.5, 0.06, 0, len * 0.7, -0.17), k.seam);
    for (const x of [-0.12, 0, 0.12]) box(t, k.dim, 0.04, len * 0.3, 0.02, x, len * 0.7, -0.205, 0, 0, 0.6);
  },

  // The samurai: a crested war helmet with a layered neck guard and a snarling
  // mask, shoulder and thigh guards of laced plates, headband tails and two swords.
  ronin(k, { t, head, len, tw, leg, p }) {
    ball(head, k.paint, 0.2, 0, 0.03, 0, 0.95, 0.8, 1.05);
    box(head, k.metal, 0.05, 0.05, 0.05, 0, 0.2, 0);                       // the knob on the crown
    box(head, k.paint, 0.38, 0.03, 0.14, 0, 0.06, -0.21, -0.25);            // peak
    // Mask: glowing eyes, bared teeth.
    box(head, k.dark, 0.3, 0.16, 0.14, 0, -0.07, -0.12);
    box(head, k.paint, 0.16, 0.06, 0.08, 0, -0.17, -0.15, 0.3);
    for (const x of [-0.045, -0.015, 0.015, 0.045]) box(head, k.metal, 0.018, 0.035, 0.02, x, -0.105, -0.195);
    // Neck guard: three plates, each wider and lower than the last.
    for (let i = 0; i < 3; i++) {
      slab(head, k.paint, [[0.04, -0.0 - i * 0.06], [0.3 + i * 0.05, -0.14 - i * 0.07], [0.27 + i * 0.05, -0.19 - i * 0.07], [0.02, -0.06 - i * 0.06]], 0.42 + i * 0.08, { bevel: 0 });
      box(head, k.dim, 0.36 + i * 0.08, 0.015, 0.02, 0, -0.165 - i * 0.07, 0.29 + i * 0.05);   // lacing
    }
    mirror((sx) => {
      box(head, k.neon, 0.07, 0.025, 0.03, sx * 0.07, -0.03, -0.19, 0, 0, sx * 0.3);          // eye
      plate(head, k.neon, [[0.02, 0], [0.11, 0.24], [0.24, 0.36], [0.08, 0.27], [0, 0.07]], 0.02, sx * 0.02, 0.12, -0.19, -0.2, sx > 0 ? 0 : Math.PI, 0);   // crest
      outline(box(head, k.paint, 0.03, 0.14, 0.1, sx * 0.21, -0.02, -0.08, 0, sx * -0.5), k.edge);   // the helmet's turned-back wings
      // Headband tails, streaming.
      limb(head, k.red, [sx * 0.05, 0.0, 0.2], [sx * 0.11, 0.02, 0.56], 0.05, 0.012);
      limb(head, k.red, [sx * 0.11, 0.02, 0.56], [sx * 0.2, -0.08, 0.84], 0.04, 0.012);
      // Shoulder guards: four plates stepping down the arm.
      for (let i = 0; i < 4; i++) {
        box(t, k.paint, 0.22, 0.035, 0.32, sx * (tw / 2 + 0.07 + i * 0.022), len - 0.0 - i * 0.07, 0.03, 0, 0, sx * -0.38);
        box(t, k.dim, 0.02, 0.02, 0.3, sx * (tw / 2 + 0.17 + i * 0.022), len - 0.065 - i * 0.07, 0.03);
      }
      // Thigh guards hanging from the belt.
      const hip = [sx * 0.27, p.hip[0] + 0.1, p.hip[1] - 0.02], to = [sx * 0.34, p.hip[0] + (p.knee[0] - p.hip[0]) * 0.6 + 0.09, p.hip[1] + (p.knee[1] - p.hip[1]) * 0.6];
      outline(limb(leg(sx), k.paint, hip, to, 0.035, 0.2), k.seam);
      limb(leg(sx), k.dim, [hip[0] + sx * 0.02, (hip[1] + to[1]) / 2, (hip[2] + to[2]) / 2 - 0.1], [hip[0] + sx * 0.02, (hip[1] + to[1]) / 2, (hip[2] + to[2]) / 2 + 0.1], 0.02, 0.02);
    });
    // Body armour: laced bands right round.
    for (let i = 0; i < 4; i++) {
      box(t, k.paint, tw + 0.02 - (3 - i) * 0.025, len * 0.17, 0.33, 0, len * (0.16 + i * 0.22) + 0.06, 0);
      box(t, k.dim, tw * 0.7, 0.015, 0.345, 0, len * (0.27 + i * 0.22) + 0.06, 0);
    }
    // The long sword across the back, hilt over the right shoulder; the short one at the hip.
    limb(t, k.dark, [-0.24, len * 0.0, 0.22], [0.22, len * 1.06, 0.22], 0.055, 0.04);
    box(t, k.metal, 0.13, 0.03, 0.1, 0.225, len * 1.08, 0.22, 0, 0, -0.42);
    limb(t, k.paint, [0.23, len * 1.1, 0.22], [0.31, len * 1.4, 0.22], 0.045, 0.04);
    for (const f of [1.17, 1.25, 1.33]) box(t, k.neon, 0.055, 0.02, 0.05, 0.23 + (f - 1.1) * 0.27, len * f, 0.22, 0, 0, -0.42);
    limb(t, k.dark, [-0.25, 0.1, -0.2], [-0.27, -0.06, 0.34], 0.045, 0.035);
    limb(t, k.paint, [-0.25, 0.1, -0.2], [-0.245, 0.14, -0.36], 0.04, 0.035);
    box(t, k.metal, 0.09, 0.09, 0.025, -0.25, 0.1, -0.2, 0.3);
  },

  // The wraith: a helmet shaped like a skull, its visor a cross (a bar across the
  // eyes, a bar down through the nose and teeth) with light behind it; ribs showing
  // on the chest, clawed gauntlets and a torn cloak streaming out behind.
  phantom(k, { r, t, head, len, tw, arm, p }) {
    // Gloss black, and it stays black under any shop finish.
    const bone = { ...paint('#15131f', 'lit', 'metal'), name: 'skull' };
    outline(ball(head, bone, 0.19, 0, 0.1, 0.03, 0.97, 0.84, 1.12), k.seam, 30);   // cranium
    outline(tbox(head, bone, 0.11, 0.13, 0.27, 0.23, 0.21, 0, -0.17, -0.06), k.seam);   // cheeks narrowing to the chin
    box(head, bone, 0.3, 0.03, 0.05, 0, 0.068, -0.165, 0.2);               // brow
    outline(box(head, k.dark, 0.285, 0.07, 0.06, 0, 0.02, -0.16), k.edge);  // the bar across the eyes, rimmed with light
    outline(box(head, k.dark, 0.05, 0.2, 0.05, 0, -0.085, -0.15, -0.2), k.edge);   // the bar down the face
    box(head, k.dim, 0.016, 0.15, 0.02, 0, -0.09, -0.172, -0.2);
    box(head, k.paint, 0.035, 0.03, 0.3, 0, 0.26, 0.05);                   // a ridge over the crown
    mirror((sx) => {
      box(head, k.neon, 0.075, 0.03, 0.02, sx * 0.075, 0.02, -0.19, 0, 0, sx * 0.2);          // eyes
      box(head, bone, 0.06, 0.04, 0.06, sx * 0.115, -0.04, -0.15, 0, 0, sx * 0.45);           // cheekbone
      for (const x of [0.04, 0.062]) box(head, k.dim, 0.01, 0.055, 0.02, sx * x, -0.125, -0.142, -0.2);    // teeth
      box(head, k.steel, 0.03, 0.09, 0.09, sx * 0.18, 0.02, 0.04);                           // where the visor hinges
      // Ribs.
      for (let i = 0; i < 3; i++) box(t, k.dim, tw * 0.36, 0.03, 0.02, sx * tw * 0.21, len * (0.5 + i * 0.16), -0.195, 0, 0, sx * 0.3);
      // The mantle over the shoulders, a spine standing on each.
      outline(box(t, k.suit, 0.28, 0.07, 0.4, sx * (tw / 2 + 0.02), len + 0.05, 0.03, 0, 0, sx * -0.3), k.seam);
      spike(t, k.paint, 0.045, 0.2, sx * (tw / 2 + 0.1), len + 0.14, 0.03, 0, 0, sx * -0.5);
      // Claws.
      const [hy, hz] = p.hand, x = sx * p.reach;
      for (const dx of [-0.04, 0, 0.04]) spike(arm(sx), k.metal, 0.016, 0.11, x + dx, hy + 0.11, hz - 0.07, -0.6);
    });
    box(t, k.dim, 0.03, len * 0.44, 0.02, 0, len * 0.66, -0.195);          // breastbone
    box(t, k.neon, 0.07, 0.07, 0.02, 0, len * 0.94, -0.2, 0, 0, Math.PI / 4);   // the clasp
    // The cloak: tatters from the back of the helmet, streaming back between the tail fins.
    const y0 = p.head[0] - 0.02, z0 = p.head[1] + 0.2;
    [[-0.1, 0.78, 0.1, 0.02], [0, 1.1, 0.14, 0.1], [0.1, 0.9, 0.11, 0.05]].forEach(([x, far, w, lift], i) => {
      const a = [x, y0, z0], b = [x * 1.5, y0 + 0.1 + lift, z0 + far * 0.5], c = [x * 1.9, y0 + lift - 0.02, z0 + far];
      limb(r, k.suit, a, b, w, 0.014);
      limb(r, k.suit, b, c, w * 0.75, 0.014);
      box(r, i === 1 ? k.neon : k.dim, w * 0.6, 0.02, 0.02, c[0], c[1], c[2]);
    });
  },

  // The angel: a winged helm with a cross-slit visor under a gold crown, gold
  // shoulder plates, and a pair of feathered wings spread from the back.
  seraph(k, { t, head, len, tw }) {
    ball(head, k.suit, 0.2, 0, 0, 0, 0.9, 1, 1.05);
    box(head, k.dark, 0.2, 0.035, 0.1, 0, 0.02, -0.165);                   // visor: a cross
    box(head, k.dark, 0.035, 0.2, 0.1, 0, -0.04, -0.165);
    box(head, k.dim, 0.14, 0.012, 0.02, 0, 0.02, -0.217);
    box(head, k.paint, 0.38, 0.04, 0.3, 0, 0.09, -0.02);                   // brow band
    // The crown: a gold band on the crown of the helm, five points, a glowing tip on each.
    const band = part(head, new THREE.CylinderGeometry(0.1, 0.09, 0.05, 10, 1, true), k.paint);
    band.position.y = 0.19;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2, x = Math.cos(a) * 0.095, z = Math.sin(a) * 0.095;
      spike(head, k.paint, 0.024, 0.07, x, 0.245, z);
      part(head, new THREE.OctahedronGeometry(0.014), k.dim).position.set(x, 0.285, z);
    }
    mirror((sx) => {
      // Helm wings: three feathers swept back from each temple.
      for (let i = 0; i < 3; i++) box(head, i ? k.suit : k.paint, 0.02, 0.07, 0.26 - i * 0.05, sx * 0.19, 0.06 + i * 0.065, 0.08 + i * 0.02, 0.35 + i * 0.25, sx * 0.25);
      // Shoulder plates, two deep.
      outline(box(t, k.paint, 0.22, 0.12, 0.32, sx * (tw / 2 + 0.07), len + 0.02, 0.02, 0, 0, sx * -0.25), k.seam);
      outline(box(t, k.paint, 0.16, 0.09, 0.28, sx * (tw / 2 + 0.15), len - 0.08, 0.02, 0, 0, sx * -0.6), k.seam);
      // A wing: five feathers fanned from a gold root on the shoulder blade, splayed
      // out clear of the bike's halo.
      const wing = new THREE.Group();
      wing.position.set(sx * 0.13, len * 0.74, 0.17);
      wing.rotation.y = sx * 0.75;
      t.add(wing);
      box(wing, k.paint, 0.07, 0.2, 0.14, 0, 0, 0.04);
      [[1.3, 0.4], [1.05, 0.52], [0.8, 0.64], [0.55, 0.72], [0.3, 0.66]].forEach(([a, l], i) => {
        const f = box(wing, k.suit, 0.022, l, 0.13, i * 0.012, Math.sin(a) * (l / 2 + 0.04), Math.cos(a) * (l / 2 + 0.04), Math.PI / 2 - a);
        outline(f, k.seam);
        box(f, i === 2 ? k.neon : k.paint, 0.028, 0.07, 0.1, 0, l / 2, 0);
      });
    });
    // A gold spine and a sun on the back.
    box(t, k.paint, 0.08, len * 0.7, 0.03, 0, len * 0.45, 0.165);
    const sun = part(t, new THREE.CylinderGeometry(0.09, 0.09, 0.03, 8), k.paint);
    sun.position.set(0, len * 0.8, 0.17);
    sun.rotation.x = Math.PI / 2;
    box(t, k.dim, 0.06, 0.06, 0.02, 0, len * 0.8, 0.19, 0, 0, Math.PI / 4);
  },
};

// How each rider is built: shoulder and waist width, how thick the limbs are, the
// size of the shoulder caps (0 for riders whose gear brings its own) and whether the
// piping down the limbs is fully lit.
export const BUILD = {
  spectre: { waist: 0.3, pad: 0.85, lit: true },
  viper: { torso: 0.4, waist: 0.3, limb: 0.9, pad: 0 },
  hornet: { waist: 0.28, pad: 1 },
  mantis: { torso: 0.34, waist: 0.24, limb: 0.72, pad: 0 },
  juggernaut: { torso: 0.54, waist: 0.46, limb: 1.25, pad: 0 },
  ronin: { pad: 0 },
  phantom: { torso: 0.4, waist: 0.28, limb: 0.9, pad: 0 },
  seraph: { pad: 0 },
};

// Every rider shares one body: a tapered torso with a breastplate, armoured limbs
// with piping down the outside, boots with soles and fists on the controls.
// `loose` gives the rider joints (listed in `userData.limbs`): shoulders, elbows,
// hips, knees and the neck, each a pivot that everything below it hangs from, so a
// thrown rider can fall as a jointed body (ragdoll.js). `userData.skeleton` says where
// those joints are. A riding rider is one welded piece.
export function makeRider(k, design, loose = false) {
  const p = POSES[design];
  const { torso: tw, waist, limb: lw, pad, lit } = { torso: 0.44, waist: 0.32, limb: 1, pad: 1, lit: false, ...BUILD[design] };
  const pipe = lit ? k.neon : k.dim;
  const r = new THREE.Group();
  const limbs = [];
  // A group that turns about `joint`; parts go in it at their usual coordinates.
  // `from` is the limb this one grows out of (an elbow hangs from the upper arm).
  const hang = (joint, kind, side, from = r) => {
    if (!loose) return r;
    const pivot = new THREE.Group(), inner = new THREE.Group();
    pivot.position.set(...joint);
    pivot.userData.joint = true;
    inner.position.set(-joint[0], -joint[1], -joint[2]);
    pivot.add(inner);
    from.add(pivot);
    limbs.push({ pivot, kind, side });
    return inner;
  };
  const at = (joint, x = 0) => [x, joint[0], joint[1]];
  // Which way a joint sticks out: from the middle of the limb to the joint.
  const bend = (a, j, b) => j.map((v, i) => v - (a[i] + b[i]) / 2);
  const legs = {}, arms = {};
  const skeleton = { hip: at(p.hip), chest: at(p.chest), head: at(p.head), look: p.look, arm: {}, leg: {} };
  // Legs
  mirror((sx) => {
    const x = sx * 0.3, hip = at(p.hip, sx * 0.19), knee = at(p.knee, x), foot = at(p.foot, x);
    const thigh = legs[sx] = hang(hip, 'leg', sx), leg = hang(knee, 'shin', sx, thigh);
    skeleton.leg[sx] = [hip, knee, foot];
    const out = bend(hip, knee, foot);
    const th = seg(thigh, hip, knee, out), sh = seg(leg, knee, foot, out);
    tbox(th.g, k.suit, 0.19 * lw, 0.2 * lw, 0.14 * lw, 0.15 * lw, th.len);
    tbox(th.g, k.paint, 0.15 * lw, 0.03, 0.12 * lw, 0.03, th.len * 0.62, 0, th.len * 0.16, th.f * 0.095 * lw);   // thigh plate
    box(th.g, pipe, 0.02, th.len * 0.6, 0.03, sx * 0.088 * lw, th.len * 0.5, 0);
    tbox(sh.g, k.suit, 0.14 * lw, 0.15 * lw, 0.1 * lw, 0.11 * lw, sh.len);
    tbox(sh.g, k.paint, 0.13 * lw, 0.04, 0.1 * lw, 0.04, sh.len * 0.8, 0, sh.len * 0.08, sh.f * 0.075 * lw);    // shin guard
    box(sh.g, pipe, 0.02, sh.len * 0.6, 0.03, sx * 0.066 * lw, sh.len * 0.5, 0);
    const cap = box(leg, k.paint, 0.15 * lw, 0.12 * lw, 0.12 * lw, ...knee, Math.PI / 4);                       // kneecap
    cap.position.addScaledVector(new THREE.Vector3(...out).normalize(), 0.05 * lw);
    const toe = [x, p.foot[0] + p.toe[0], p.foot[1] + p.toe[1]];
    const bt = seg(leg, foot, toe, bend(foot, knee, foot));
    box(leg, k.dark, 0.16 * lw, 0.13, 0.16 * lw, ...foot);                                                    // ankle
    tbox(bt.g, k.dark, 0.15 * lw, 0.13, 0.13 * lw, 0.09, bt.len + 0.04, 0, -0.02, 0);                         // boot
    box(bt.g, k.tyre, 0.155 * lw, bt.len + 0.06, 0.025, 0, bt.len / 2, -bt.f * 0.06);                         // sole
    box(bt.g, k.paint, 0.14 * lw, 0.06, 0.07, 0, bt.len, bt.f * 0.015);                                       // toecap
  });
  // Torso runs from the hips to the shoulders, its back facing away from the bike.
  const dy = p.chest[0] - p.hip[0], dz = p.chest[1] - p.hip[1], len = Math.hypot(dy, dz);
  const t = new THREE.Group();
  t.position.set(0, p.hip[0], p.hip[1]);
  t.rotation.x = Math.atan2(dz, dy);
  r.add(t);
  box(t, k.dark, waist + 0.07, 0.16, 0.3, 0, 0.03, 0);                                                        // hips and belt
  tbox(t, k.suit, waist, 0.25, tw * 0.88, 0.29, len * 0.55, 0, 0.06, 0);                                      // waist
  outline(tbox(t, k.suit, tw * 0.88, 0.29, tw, 0.31, len * 0.45 + 0.06, 0, 0.06 + len * 0.55, 0), k.seam);    // chest
  tbox(t, k.paint, tw * 0.66, 0.05, tw * 0.84, 0.05, len * 0.36, 0, len * 0.62, -0.155);                      // breastplate
  box(t, k.dark, tw * 0.5, 0.07, 0.26, 0, len + 0.13, 0);                                                     // collar
  // Arms bend at the elbow on the way to the controls.
  const [hy, hz] = p.hand;
  mirror((sx) => {
    const sh = [sx * (tw / 2 + 0.05), p.chest[0], p.chest[1]], hand = [sx * p.reach, hy, hz];
    const el = [(sh[0] + hand[0]) / 2 + sx * 0.07, (sh[1] + hand[1]) / 2 - 0.07, (sh[2] + hand[2]) / 2 + 0.07];
    const upper = hang(sh, 'arm', sx), arm = arms[sx] = hang(el, 'fore', sx, upper);
    skeleton.arm[sx] = [sh, el, hand];
    const out = bend(sh, el, hand);
    const up = seg(upper, sh, el, out), fo = seg(arm, el, hand, out);
    tbox(up.g, k.suit, 0.14 * lw, 0.14 * lw, 0.11 * lw, 0.11 * lw, up.len);
    box(up.g, pipe, 0.02, up.len * 0.5, 0.03, sx * 0.064 * lw, up.len * 0.5, 0);
    tbox(fo.g, k.suit, 0.1 * lw, 0.1 * lw, 0.085 * lw, 0.085 * lw, fo.len);
    tbox(fo.g, k.paint, 0.13 * lw, 0.13 * lw, 0.105 * lw, 0.105 * lw, fo.len * 0.5, 0, fo.len * 0.2, 0);      // bracer
    box(arm, k.dark, 0.11 * lw, 0.11 * lw, 0.11 * lw, ...el);                                                 // elbow
    box(arm, k.dark, 0.11 * lw, 0.1, 0.13, hand[0], hy, hz + 0.01);                                           // fist
    box(arm, k.paint, 0.12 * lw, 0.035, 0.1, hand[0], hy + 0.06, hz);                                         // knuckles
    if (pad) ball(upper, k.paint, 0.11 * pad, sh[0] + sx * 0.02, sh[1] + 0.03, sh[2], 1.1, 0.8, 1.25, 0);       // shoulder cap
  });
  const neck = hang(at(p.chest), 'head', 0);
  limb(neck, k.dark, at(p.chest), at(p.head), 0.13);                                                             // neck
  const head = new THREE.Group();
  head.position.set(0, p.head[0], p.head[1]);
  head.rotation.x = p.look; // eyes on the road whatever the crouch
  neck.add(head);
  GEAR[design](k, { r, t, head, len, tw, p, arm: (sx) => arms[sx], leg: (sx) => legs[sx] });
  r.userData.limbs = limbs;
  r.userData.skeleton = skeleton;
  return r;
}

// ---------- Moving riders ----------
// Called every frame for each living bike (actors.js) and on the turntable (preview.js),
// after the bike's lean has been set. `state` is what the bike is doing: see motion.js for
// every field. `model.rider` is the rider's group (null when the saddle is empty); it is
// one welded piece unless built `loose`, so for now only the whole body can move here.
// Must allocate nothing: it runs for up to six bikes, sixty times a second.
export function animateRider(model, state, dt) {}
