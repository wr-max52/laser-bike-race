// The eight riders: how each sits (POSES), how they are built (BUILD), what they wear and
// carry (GEAR), and the one body they all share (makeRider). The shapes come from body.js
// and the movement from ride.js.
import * as THREE from 'three';
import { TAU, paint, setSurface } from './kit.js';
import { Figure, tube, globe, patch, strip, ball, cord, cone, leaf, fin, turned, riderMaterial } from './body.js';
import { rig, ride } from './ride.js';

// ---------- How each rider sits ----------
// Each joint is [height, distance back from the bike's centre]. `toe` is where the
// boot points from the ankle, `reach` is how far out to the side the hands are, and
// `bars` picks the control the machine carries there.
export const POSES = {
  // Flat along the spine, feet trailing by the rear hoop.
  spectre: { hip: [1.0, 0.36], chest: [1.1, -0.2], head: [1.25, -0.46], look: -0.2, knee: [0.62, 0.22], foot: [0.5, 0.56], toe: [-0.1, 0.14], hand: [0.9, -0.62], reach: 0.25, bars: 'clip' },
  // Lying flat along the deck, chin behind the hood, arms reaching past it to low drag bars,
  // boots on pegs on the swingarm either side of the rear wheel (`peg`: how far out they start).
  viper: { hip: [0.86, -0.22], chest: [0.94, -0.76], head: [1.07, -1.0], look: -0.2, knee: [0.72, 0.14], foot: [0.66, 0.5], toe: [-0.1, 0.14], hand: [0.72, -1.26], reach: 0.26, bars: 'clip', peg: 0.27 },
  // Sport tuck: knees up against the tank, chin on it.
  hornet: { hip: [1.06, 0.4], chest: [1.24, -0.16], head: [1.4, -0.42], look: -0.25, knee: [0.78, -0.04], foot: [0.6, 0.42], toe: [-0.1, 0.14], hand: [1.02, -0.68], reach: 0.25, bars: 'clip' },
  // Perched high on the open frame like the insect itself.
  mantis: { hip: [1.14, 0.42], chest: [1.32, -0.13], head: [1.5, -0.37], look: -0.3, knee: [0.8, 0.06], foot: [0.62, 0.5], toe: [-0.1, 0.14], hand: [1.02, -0.6], reach: 0.3, bars: 'clip' },
  // Upright in the saddle behind wide high bars.
  juggernaut: { hip: [1.02, 0.3], chest: [1.46, 0.12], head: [1.69, 0.04], look: -0.1, knee: [1.0, -0.2], foot: [0.56, -0.12], toe: [0, -0.2], hand: [1.3, -0.42], reach: 0.36, bars: 'wide' },
  // Cafe racer crouch over a long flat tank.
  ronin: { hip: [0.98, 0.42], chest: [1.18, -0.1], head: [1.35, -0.35], look: -0.25, knee: [0.68, 0.02], foot: [0.5, 0.42], toe: [-0.1, 0.14], hand: [0.96, -0.62], reach: 0.22, bars: 'clip' },
  // Lying back feet first, a lever in each hand.
  phantom: { hip: [0.76, 0.2], chest: [1.02, 0.72], head: [1.28, 0.76], look: 0.12, knee: [0.96, -0.3], foot: [0.72, -0.76], toe: [0.16, -0.1], hand: [0.82, -0.14], reach: 0.34, bars: 'levers' },
  // Sat back and proud, boots forward, hands on pulled-back bars.
  seraph: { hip: [0.86, 0.34], chest: [1.34, 0.42], head: [1.58, 0.38], look: 0, knee: [0.88, -0.16], foot: [0.48, -0.36], toe: [0.02, -0.2], hand: [1.1, -0.12], reach: 0.34, bars: 'ape' },
};

// ---------- What they are made of ----------
// The bike's own paints where they match it, and the riders' own cloth, leather and glass.
// `paint`, `suit`, `dark`, `metal` and `steel` take a shop finish; the rest never change.
const LOOKS = {
  spectre: { suit: '#2c3850', hide: '#141a26', glass: '#0a3a48', armor: 0.5 },
  viper: { suit: '#3c2446', hide: '#1c1022', glass: '#4a0a38', armor: 0.52 },
  hornet: { suit: '#34322a', hide: '#191712', glass: '#8a5a00', armor: 0.62 },
  mantis: { suit: '#26402c', hide: '#101c14', glass: '#1a6a0c', armor: 0.46 },
  juggernaut: { suit: '#54473c', hide: '#261e19', glass: '#5a2400', armor: 0.62 },
  ronin: { suit: '#39262e', hide: '#1a0f13', glass: '#3a0a10', armor: 0.6 },
  phantom: { suit: '#342c56', hide: '#181226', glass: '#1c1038', armor: 0.55 },
  seraph: { suit: '#7c82a4', hide: '#3e4260', glass: '#1a2050', armor: 1 },
};
function paints(k, design) {
  const L = LOOKS[design], own = (name, c, surf, kind = 'lit') => ({ ...paint(c, kind, surf), name });
  // Armour is the bike's color, deep: the light, the lacquer and the lit trim do the rest.
  const armor = { ...k.paint, c: k.pale ? k.paint.c.clone() : k.color.clone().multiplyScalar(L.armor) };
  return {
    armor, trim: { ...k.paint, name: 'trim', c: armor.c.clone().multiplyScalar(0.3) },
    suit: { ...own('suit', L.suit, 'soft') }, hide: own('hide', L.hide, 'leather'),
    black: own('black', '#0b0b12', 'matte'), gloss: own('gloss', '#07070d', 'visor'), glass: own('visor', L.glass, 'visor'),
    metal: k.metal, steel: k.steel, chrome: own('bright', '#c9cfe2', 'chrome'), bone: own('bone', '#d9d2c0', 'matte'),
    sole: own('sole', '#08080c', 'rubber'),
    neon: k.neon, dim: k.dim, hot: k.hot, red: k.red, pane: k.glass,
  };
}
// How the riders' own surfaces take the light (the painted ones are the bike's).
function dress(m) {
  const mats = { lit: m };
  setSurface(mats, 'soft', { pattern: 'cloth', tile: 0.12, rough: 0.78, metal: 0, coat: 0, grain: 0.22 });
  setSurface(mats, 'leather', { rough: 0.42, metal: 0, coat: 0.35, grain: 0 });
  setSurface(mats, 'metal', { pattern: 'brushed', tile: 0.4, rough: 0.26, metal: 0.85, coat: 0, grain: 0.15 });
  setSurface(mats, 'visor', { rough: 0.04, metal: 0.75, coat: 1, grain: 0 });
}

// ---------- Riders ----------
// What sets each rider apart: the helmet, the armour and what they carry. Everything is
// described once, for the right side, and `F.pair` mirrors it. `F.add(bone, shape, paint,
// matrix)` hangs a shape on a bone; `t` places it in the trunk's own space (y runs up the
// spine from the hips, +z is the rider's back) and `hd` in the head's (it looks along its own
// -z). `T` is the trunk's surface, `tv(y)` how far up it a height is, and `S` has the right
// side's limb surfaces, in the rider's own space. In a race the camera sits behind, so each
// rider's back is where most of the character goes.
export const GEAR = {
  // The ghost runner: a slim light-suit, a teardrop helmet whose visor wraps right
  // round, and a blade of a fin from the crown of the head down the spine.
  spectre({ F, P, t, hd, T, tv, len, tw }) {
    const H = globe(0.15, 0.16, 0.19, (p, d) => {
      const b = Math.max(0, d[2]), f = Math.max(0, -d[2]);
      p[2] += 0.24 * b * b; p[0] *= 1 - 0.62 * b * b; p[1] = p[1] * (1 - 0.6 * b * b) + 0.045 * b * b;
      if (p[1] < 0) p[0] *= 1 - 0.25 * f;
    });
    F.add('head', patch(H, { nu: 20, nv: 12 }), P.armor, hd);
    F.add('head', patch(H, { u: (q) => [0.545 + 0.04 * q, 0.955 - 0.04 * q], v: (q) => [0.4 + 0.05 * Math.sin(Math.PI * q), 0.7], nu: 12, nv: 5, lift: 0.007, rim: 0.012 }), P.gloss, hd);
    // The visor's light runs on down each side to the point of the tail.
    F.add('head', strip(H, [[0.75, 0.42], [0.62, 0.385], [0.5, 0.42], [0.38, 0.5], [0.28, 0.5]], 0.016, 0.009, 14), P.neon, hd);
    F.add('head', strip(H, [[0.75, 0.42], [0.88, 0.385], [1.0, 0.42], [1.12, 0.5], [1.22, 0.5]], 0.016, 0.009, 14), P.neon, hd);
    F.add('head', patch(H, { u: [0.63, 0.87], v: [0.1, 0.33], nu: 6, nv: 4, lift: 0.012, rim: 0.02 }), P.trim, hd);
    // The fin: from the crown back over the shoulders.
    F.add('head', fin([[-0.07, 0.13, 1], [0.1, 0.19], [0.3, 0.262], [0.5, 0.29, 1], [0.41, 0.17], [0.37, 0.06, 1], [0.16, 0.08]], 0.026), P.armor, hd);
    F.add('head', cord([[0, 0.187, 0.1], [0, 0.274, 0.33], [0, 0.296, 0.5]], 0.007, 0.004, { sides: 4, n: 4 }), P.neon, hd);
    // Back plate, spine blade, and a bar of light either side.
    F.add(['hips', 'chest'], patch(T, { u: (q) => [0.25 - 0.09 - 0.07 * q, 0.25 + 0.09 + 0.07 * q], v: [tv(len * 0.14), tv(len * 1.0)], nu: 8, nv: 6, lift: 0.022, rim: 0.025 }), P.armor, t);
    F.add('chest', fin([[0.12, len * 0.2, 1], [0.19, len * 0.4], [0.27, len * 0.7], [0.33, len * 0.98, 1], [0.22, len * 1.02], [0.12, len * 1.0, 1]], 0.026), P.armor, t);
    F.add('chest', cord([[0, len * 0.4, 0.2], [0, len * 0.72, 0.318], [0, len * 0.98, 0.338]], 0.007, 0.004, { sides: 4, n: 4 }), P.neon, t);
    F.pair('chest', strip(T, [[0.185, tv(len * 0.3)], [0.17, tv(len * 0.6)], [0.15, tv(len * 0.92)]], 0.024, 0.034, 6), P.neon, t);
    // Shoulder blades, swept back.
    F.pair('chest', leaf([[tw / 2 - 0.02, len + 0.05, -0.04], [tw / 2 + 0.035, len + 0.035, 0.08], [tw / 2 + 0.05, len - 0.12, 0.25]], [0.05, 0.085, 0.002], 0.018, [1, 0.35, 0], { nu: 8, nv: 6 }), P.armor, t);
    F.pair('chest', strip(T, [[0.62, tv(len * 0.9)], [0.66, tv(len * 0.6)], [0.75, tv(len * 0.45)]], 0.014, 0.006, 6), P.neon, t);
  },

  // The serpent: a snake's flat head with slit eyes, fangs and a flicking tongue, a
  // cobra hood flared behind it, and scales lapped down the spine.
  viper({ F, P, t, hd, T, tv, len, tw }) {
    const H = globe(0.17, 0.115, 0.27, (p, d) => {
      const f = Math.max(0, -d[2]), b = Math.max(0, d[2]);
      p[0] *= 1 - 0.42 * f * f * f + 0.12 * b; p[2] = p[2] * (1 - 0.3 * b) - 0.04;
      if (p[1] > 0) p[1] *= 1 - 0.3 * f * f; else p[1] *= 0.75;
      p[0] += Math.sign(d[0]) * 0.02 * Math.exp(-((d[1] - 0.35) ** 2) * 20) * (1 - f * f);
    }, [0, 0.035, 0]);
    F.add('head', patch(H, { nu: 20, nv: 11 }), P.armor, hd);
    // Lower jaw, hanging open a little, with a dark mouth behind it.
    F.bone('jaw', 'head', hd.at(0, -0.03, 0.02));
    F.add('jaw', patch(globe(0.12, 0.045, 0.24, (p, d) => { const f = Math.max(0, -d[2]); p[0] *= 1 - 0.45 * f * f; p[2] = p[2] * (d[2] > 0 ? 0.3 : 1); }, [0, -0.1, -0.02]), { nu: 14, nv: 6 }), P.trim, hd);
    F.add('head', ball(0.1, 0, -0.045, -0.08, 0.95, 0.4, 1.7, 8, 4), P.black, hd);
    F.bone('tongue', 'head', hd.at(0, -0.07, -0.22));
    F.add('tongue', cord([[0, -0.07, -0.18], [0, -0.075, -0.3], [0, -0.06, -0.4]], 0.012, 0.008, { sides: 4, n: 4, flat: 0.5 }), P.red, hd);
    F.pair('tongue', cord([[0, -0.06, -0.39], [0.02, -0.055, -0.44], [0.05, -0.07, -0.49]], 0.008, 0.002, { sides: 4, n: 3 }), P.red, hd);
    // Fangs, nostrils, slit eyes under heavy brows.
    F.pair('head', cord([[0.062, -0.02, -0.235], [0.064, -0.08, -0.25], [0.06, -0.135, -0.225]], 0.02, 0.002, { sides: 6, n: 4 }), P.bone, hd);
    F.pair('head', patch(H, { u: [0.83, 0.905], v: [0.57, 0.71], nu: 6, nv: 4, lift: 0.01, rim: 0.012, puff: 0.012 }), P.neon, hd);
    F.pair('head', strip(H, [[0.868, 0.59], [0.866, 0.7]], 0.012, 0.03, 3), P.black, hd);
    F.pair('head', patch(H, { u: [0.8, 0.95], v: [0.69, 0.8], nu: 6, nv: 4, lift: 0.016, rim: 0.014, puff: 0.01 }), P.trim, hd);
    F.pair('head', ball(0.011, 0.04, 0.045, -0.292, 1, 0.8, 1, 6, 4), P.black, hd);
    // The hood: a cupped fan each side of the neck, ribbed and with an eye-spot on its back.
    F.bonePair('hood', 'head', hd.at(0.04, 0, 0.12));
    const wing = (off) => tube([[0.02, 0.24, 0.08, 0.02, 0.02], [0.085, 0.215, 0.11, 0.1, 0.022], [0.138, 0.08, 0.16, 0.172, 0.026], [0.138, -0.09, 0.2, 0.168, 0.026], [0.08, -0.22, 0.22, 0.09, 0.02], [0.03, -0.3, 0.22, 0.012, 0.012]].map((s) => [s[0], s[1], s[2] + off, s[3], s[4]]), [1, 0, -0.35]);
    const hood = wing(0);
    F.pair('hood', patch(hood, { nu: 12, nv: 9 }), P.armor, hd);
    F.pair('hood', strip(hood, [[0.97, 0.12], [0.985, 0.4], [0.985, 0.65], [0.97, 0.9]], 0.014, 0.006, 8), P.neon, hd);
    const spot = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * TAU; spot.push([0.795 + 0.035 * Math.cos(a), 0.46 + 0.08 * Math.sin(a)]); }
    F.pair('hood', strip(hood, spot, 0.022, 0.008, 12), P.neon, hd);
    F.pair('hood', strip(hood, [[0.7, 0.2], [0.72, 0.5], [0.73, 0.85]], 0.03, 0.008, 6), P.trim, hd);
    F.add('head', leaf([[0, 0.2, 0.1], [0, 0.03, 0.185], [0, -0.2, 0.235]], [0.05, 0.055, 0.045, 0.02], 0.024, [1, 0, 0], { nu: 6, nv: 5 }), P.armor, hd);
    // Scales down the spine, each lapped over the next, with a stud of light.
    for (let i = 0; i < 6; i++) {
      const y = len * (0.02 + i * 0.165), w = 0.085 + 0.016 * i;
      F.add(i < 3 ? 'hips' : 'chest', patch(T, { u: (q) => [0.25 - w * Math.sin(Math.PI * (0.2 + 0.55 * q)), 0.25 + w * Math.sin(Math.PI * (0.2 + 0.55 * q))], v: [tv(y), tv(y + len * 0.24)], nu: 8, nv: 4, lift: 0.014 + 0.006 * (i % 2), rim: 0.02, puff: 0.018 }), P.armor, t);
      F.add(i < 3 ? 'hips' : 'chest', ball(0.013, 0, y + len * 0.15, 0.168 + (i > 2 ? 0.012 : 0), 1.6, 1, 0.8, 6, 4), P.neon, t);
    }
    F.pair('chest', patch(globe(0.1, 0.075, 0.14, null, [tw / 2 + 0.01, len - 0.005, 0.03]), { v: [0.45, 1], nu: 12, nv: 5, lift: 0.006 }), P.armor, t);
    F.pair('chest', patch(globe(0.085, 0.07, 0.12, null, [tw / 2 + 0.045, len - 0.05, 0.03]), { v: [0.45, 1], nu: 12, nv: 4, lift: 0.006 }), P.trim, t);
  },

  // The wasp: a round head with big compound eyes, jaws and feelers, a ruff of fur,
  // a banded thorax and two pairs of glassy wings laid back along it.
  hornet({ F, P, t, hd, T, tv, len }) {
    const H = globe(0.165, 0.165, 0.165, (p, d) => { if (d[1] < 0) p[0] *= 1 + 0.35 * d[1]; if (d[2] < 0) p[2] *= 0.92; });
    F.add('head', patch(H, { nu: 18, nv: 11 }), P.armor, hd);
    F.add('head', patch(H, { u: (q) => [0.75 - 0.05 - 0.03 * q, 0.75 + 0.05 + 0.03 * q], v: [0.12, 0.62], nu: 5, nv: 5, lift: 0.01, rim: 0.015 }), P.black, hd);
    F.add('head', patch(H, { u: [0.21, 0.29], v: [0.3, 1], nu: 4, nv: 6, lift: 0.006, rim: 0.01 }), P.black, hd);
    // Compound eyes, wrapping the corners of the face, with a lit rim.
    const eye = globe(0.078, 0.115, 0.105, null, [0.112, 0.035, -0.09]);
    F.pair('head', patch(eye, { nu: 12, nv: 8 }), P.glass, hd);
    F.pair('head', patch(tube([[0.055, 0.04, -0.035, 0.075, 0.1], [0.125, 0.035, -0.045, 0.09, 0.128], [0.13, 0.034, -0.045, 0.07, 0.1]], [0, 0, 1]), { nu: 14, nv: 2 }), P.neon, hd);
    // Jaws and feelers.
    F.pair('head', cord([[0.075, -0.11, -0.12], [0.085, -0.17, -0.2], [0.03, -0.19, -0.27]], 0.026, 0.003, { n: 5 }), P.steel, hd);
    F.bonePair('feeler', 'head', hd.at(0.05, 0.14, -0.09));
    F.pair('feeler', cord([[0.045, 0.12, -0.09], [0.1, 0.27, -0.13], [0.13, 0.33, -0.2], [0.17, 0.34, -0.36]], 0.013, 0.009, { sides: 5, n: 7 }), P.black, hd);
    F.pair('feeler', ball(0.02, 0.17, 0.34, -0.37, 1, 1, 1.3, 6, 4), P.neon, hd);
    // Ruff of fur.
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * TAU, c = Math.cos(a), s = Math.sin(a), l = 0.11 + 0.025 * (i % 2);
      F.add('chest', cone(0.045, [c * 0.13, len + 0.075, s * 0.1 + 0.015], [c * (0.13 + l), len + 0.03 - 0.02 * (i % 2), s * (0.1 + l * 0.9) + 0.015], 5), i % 2 ? P.trim : P.armor, t);
    }
    // Thorax: black and colour, swollen band after band.
    [[0.0, 'trim'], [0.2, 'armor'], [0.4, 'black'], [0.6, 'armor'], [0.8, 'black']].forEach(([f, p], i) =>
      F.add(f < 0.4 ? 'hips' : 'chest', patch(T, { v: [tv(len * f), tv(len * (f + 0.21))], nu: 16, nv: 4, lift: 0.012, rim: 0.02, puff: 0.016 }), P[p], t));
    F.add('chest', strip(T, [[0.17, tv(len * 0.61)], [0.25, tv(len * 0.58)], [0.33, tv(len * 0.61)]], 0.02, 0.034, 6), P.neon, t);
    // Wings: a long pair over a short pair, veined, from two roots on the shoulders.
    F.bonePair('wing', 'chest', t.at(0.09, len * 0.86, 0.17));
    F.pair('wing', ball(0.045, 0.1, len * 0.86, 0.17, 1, 1.3, 0.9, 8, 5), P.steel, t);
    const pane = (pts, w, sd) => leaf(pts, w, 0.004, sd, { nu: 4, nv: 8 });
    const long = [[0.1, len * 0.86, 0.18], [0.17, len * 0.5, 0.27], [0.25, len * 0.05, 0.36], [0.3, -0.24, 0.4]], short = [[0.1, len * 0.78, 0.17], [0.22, len * 0.52, 0.19], [0.33, len * 0.2, 0.22]];
    F.pair('wing', pane(long, [0.02, 0.075, 0.115, 0.05], [1, 0.25, 0.1]), P.pane, t);
    F.pair('wing', pane(short, [0.02, 0.085, 0.045], [1, 0.4, 0.2]), P.pane, t);
    const edge = (pts, w, s, sd) => pts.map((p, i) => [p[0] + sd[0] * w[i] * s, p[1] + sd[1] * w[i] * s, p[2] + sd[2] * w[i] * s]);
    const lw = [0.02, 0.075, 0.115, 0.03], sw = [0.02, 0.085, 0.035];
    F.pair('wing', cord(edge(long, lw, 0.95, [1, 0.25, 0.1]), 0.009, 0.004, { sides: 4, n: 7 }), P.armor, t);
    F.pair('wing', cord(edge(short, sw, 0.95, [1, 0.4, 0.2]), 0.008, 0.004, { sides: 4, n: 5 }), P.armor, t);
    F.pair('wing', cord(edge(long, lw, -0.1, [1, 0.25, 0.1]), 0.006, 0.003, { sides: 4, n: 6 }), P.dim, t);
    F.pair('wing', cord(edge(long, lw, -0.9, [1, 0.25, 0.1]), 0.006, 0.003, { sides: 4, n: 7 }), P.armor, t);
  },

  // The mantis: a wedge of a head with eyes out on its corners and long feelers, a
  // hooked blade along each forearm, and wing cases folded down a narrow back.
  mantis({ F, P, t, hd, T, tv, len, p }) {
    const H = globe(0.15, 0.17, 0.14, (q, d) => {
      const down = (1 - d[1]) / 2; // 0 at the crown, 1 at the chin
      q[0] *= 1.12 - 0.85 * down * down; q[2] = q[2] * (1 - 0.35 * down) - 0.11 * down * down;
      if (d[2] > 0) q[2] *= 1.15;
    });
    F.add('head', patch(H, { nu: 16, nv: 11 }), P.armor, hd);
    F.add('head', patch(H, { u: (q) => [0.69 - 0.05 * q, 0.81 + 0.05 * q], v: [0.25, 0.62], nu: 6, nv: 4, lift: 0.006, rim: 0.014 }), P.trim, hd);
    F.pair('head', patch(globe(0.07, 0.1, 0.09, null, [0.135, 0.075, -0.045]), { nu: 12, nv: 8 }), P.glass, hd);
    F.pair('head', patch(globe(0.036, 0.055, 0.05, null, [0.178, 0.078, -0.065]), { nu: 8, nv: 5 }), P.neon, hd);
    F.pair('head', cord([[0.03, -0.13, -0.17], [0.05, -0.19, -0.2], [0.012, -0.215, -0.24]], 0.016, 0.002, { sides: 5, n: 4 }), P.steel, hd);
    F.bonePair('feeler', 'head', hd.at(0.05, 0.14, -0.05));
    F.pair('feeler', cord([[0.045, 0.13, -0.05], [0.12, 0.34, 0.02], [0.2, 0.42, 0.24], [0.26, 0.36, 0.56]], 0.012, 0.004, { sides: 5, n: 9 }), P.black, hd);
    // Forearm blades: a hooked, toothed crescent, its point out past the elbow.
    const [hy, hz] = p.hand, x = p.reach + 0.075;
    const blade = tube([[x, hy + 0.0, hz - 0.06, 0.012, 0.012], [x, hy + 0.05, hz + 0.05, 0.045, 0.02], [x + 0.006, hy + 0.1, hz + 0.2, 0.066, 0.024], [x + 0.012, hy + 0.13, hz + 0.36, 0.06, 0.022], [x + 0.012, hy + 0.125, hz + 0.52, 0.038, 0.016], [x + 0.004, hy + 0.09, hz + 0.68, 0.003, 0.003]], [0, 1, 0]);
    F.pair('fore', patch(blade, { nu: 8, nv: 10 }), P.armor);
    F.pair('fore', strip(blade, [[0.0, 0.08], [0, 0.35], [0, 0.65], [0, 0.95]], 0.02, 0.007, 10), P.neon);
    F.pair('fore', strip(blade, [[0.75, 0.2], [0.78, 0.5], [0.75, 0.85]], 0.014, 0.004, 6), P.trim);
    for (let i = 0; i < 5; i++) { const f = i / 4, z = hz + 0.08 + f * 0.36, y = hy + 0.1 + 0.095 * Math.sin(f * 1.75); F.pair('fore', cone(0.017, [x + 0.004, y, z], [x + 0.004, y + 0.06, z - 0.035], 5), P.bone); }
    // Shoulder spines.
    F.pair('chest', cord([[0.17, len + 0.02, 0.03], [0.22, len + 0.11, 0.07], [0.235, len + 0.17, 0.17]], 0.045, 0.004, { n: 5, side: [1, 0, 0] }), P.armor, t);
    // Wing cases, long and glossy, with the glass wings showing under their tips.
    F.bonePair('wing', 'chest', t.at(0.05, len * 0.95, 0.13));
    const shell = tube([[0.05, len * 1.0, 0.12, 0.03, 0.02], [0.08, len * 0.82, 0.16, 0.085, 0.045], [0.088, len * 0.5, 0.175, 0.098, 0.05], [0.082, len * 0.15, 0.18, 0.085, 0.042], [0.06, -0.12, 0.17, 0.045, 0.02], [0.045, -0.2, 0.16, 0.006, 0.006]], [1, 0, -0.3]);
    F.pair('wing', patch(shell, { nu: 10, nv: 9 }), P.armor, t);
    F.pair('wing', strip(shell, [[0.42, 0.12], [0.44, 0.5], [0.42, 0.86]], 0.012, 0.006, 8), P.neon, t);
    F.pair('wing', strip(shell, [[0.2, 0.1], [0.13, 0.5], [0.2, 0.9]], 0.01, 0.004, 8), P.trim, t);
    F.pair('wing', leaf([[0.07, len * 0.4, 0.14], [0.13, -0.04, 0.17], [0.17, -0.34, 0.2]], [0.05, 0.11, 0.05], 0.004, [1, 0.15, -0.2], { nu: 6, nv: 6 }), P.pane, t);
    F.add('chest', patch(T, { u: [0.6, 0.9], v: [tv(len * 0.5), tv(len * 0.98)], nu: 8, nv: 4, lift: 0.016, rim: 0.02, puff: 0.01 }), P.armor, t);
    for (let i = 0; i < 3; i++) F.add(i ? 'chest' : 'hips', patch(T, { u: [0.6, 0.9], v: [tv(len * (0.02 + i * 0.15)), tv(len * (0.15 + i * 0.15))], nu: 6, nv: 3, lift: 0.01, rim: 0.012 }), P.trim, t);
  },

  // The heavy: a blast helmet with a slit visor and a crest plate, a respirator
  // piped to the tanks on the back, and spiked slab shoulders.
  juggernaut({ F, P, t, hd, T, tv, len, tw, S }) {
    const H = tube([[0, -0.2, 0, 0.13, 0.13, 2.4], [0, -0.13, 0, 0.17, 0.18, 2.8], [0, -0.03, 0, 0.185, 0.2, 3], [0, 0.07, 0, 0.185, 0.2, 3], [0, 0.15, 0.005, 0.165, 0.18, 2.6], [0, 0.205, 0.01, 0.1, 0.11, 2.2], [0, 0.225, 0.01, 0.001, 0.001]]);
    F.add('head', patch(H, { nu: 20, nv: 11 }), P.armor, hd);
    F.add('head', patch(H, { u: [0.56, 0.94], v: [0.46, 0.62], nu: 12, nv: 3, lift: 0.004, rim: 0.012 }), P.black, hd);
    F.add('head', patch(H, { u: [0.6, 0.9], v: [0.515, 0.565], nu: 10, nv: 2, lift: 0.016, rim: 0.006 }), P.neon, hd);
    F.add('head', patch(H, { u: [0.53, 0.97], v: [0.62, 0.74], nu: 12, nv: 3, lift: 0.03, rim: 0.018 }), P.trim, hd);
    F.add('head', patch(H, { v: [0.16, 0.3], nu: 18, nv: 3, lift: 0.018, rim: 0.018 }), P.steel, hd);
    // The crest, and bolts either side of it.
    F.add('head', fin([[-0.2, 0.15, 1], [-0.21, 0.24], [-0.12, 0.325], [0.05, 0.345], [0.19, 0.27], [0.24, 0.1, 1], [0.15, 0.06, 1], [0.0, 0.18]], 0.08, 0, 0.02), P.armor, hd);
    F.add('head', fin([[-0.19, 0.245, 1], [-0.11, 0.343], [0.05, 0.362], [0.205, 0.28, 1], [0.05, 0.3], [-0.08, 0.29]], 0.024, 0, 0.006), P.dim, hd);
    F.pair('head', ball(0.024, 0.185, 0.09, 0.02, 0.6, 1, 1, 8, 4), P.metal, hd);
    // Respirator, its filters, and hoses to the tanks.
    F.add('head', patch(globe(0.1, 0.085, 0.09, null, [0, -0.1, -0.19]), { nu: 12, nv: 6 }), P.steel, hd);
    for (const y of [-0.075, -0.1, -0.125]) F.add('head', cord([[-0.045, y, -0.278], [0, y, -0.285], [0.045, y, -0.278]], 0.007, 0.007, { sides: 4, n: 2, side: [0, 1, 0] }), P.black, hd);
    F.pair('head', cord([[0.07, -0.12, -0.21], [0.16, -0.135, -0.25]], 0.052, 0.052, { sides: 10, n: 2, side: [0, 1, 0] }), P.metal, hd);
    F.pair('head', cord([[0.135, -0.13, -0.24], [0.17, -0.137, -0.255]], 0.057, 0.057, { sides: 10, n: 1, side: [0, 1, 0] }), P.trim, hd);
    F.pair('head', cord([[0.11, -0.16, -0.17], [0.2, -0.22, -0.08], [0.21, -0.22, 0.1], [0.14, -0.2, 0.24]], 0.03, 0.03, { sides: 7, n: 8 }), P.sole, hd);
    // Shoulders: a great dome each, a lit slot, three spikes.
    const D = globe(0.17, 0.13, 0.21, (q, d) => { if (d[0] < 0) q[0] *= 0.7; }, [tw / 2 + 0.05, len - 0.02, 0.02]);
    F.pair('chest', patch(D, { v: [0.42, 1], nu: 14, nv: 5 }), P.armor, t);
    F.pair('chest', patch(D, { v: [0.36, 0.48], nu: 14, nv: 2, lift: 0.014, rim: 0.015 }), P.steel, t);
    F.pair('chest', strip(D, [[0.12, 0.57], [0.25, 0.6], [0.38, 0.57]], 0.026, 0.01, 6), P.neon, t);
    for (const [u, v] of [[0.02, 0.7], [0.14, 0.72], [0.88, 0.72]]) { const a = D.at(u, v, -0.01, [0, 0, 0]), b = D.at(u, v, 0.115, [0, 0, 0]); F.pair('chest', cone(0.036, a, b, 6), P.metal, t); F.pair('chest', cord([D.at(u, v, 0, [0, 0, 0]), D.at(u, v, 0.02, [0, 0, 0])], 0.048, 0.044, { sides: 6, n: 1 }), P.steel, t); }
    // Tanks on a pack, strapped down.
    F.add('chest', patch(tube([[0, len * 0.06, 0.17, 0.16, 0.07, 4], [0, len * 0.5, 0.18, 0.19, 0.08, 4], [0, len * 0.95, 0.17, 0.17, 0.07, 4]]), { nu: 14, nv: 3 }), P.hide, t);
    const tank = tube([[0.1, len * 0.02, 0.29, 0.02], [0.1, len * 0.06, 0.29, 0.07], [0.1, len * 0.16, 0.29, 0.09], [0.1, len * 0.5, 0.29, 0.092], [0.1, len * 0.84, 0.29, 0.09], [0.1, len * 0.96, 0.29, 0.068], [0.1, len * 1.0, 0.29, 0.02]]);
    F.pair('chest', patch(tank, { nu: 14, nv: 7 }), P.metal, t);
    F.pair('chest', cord([[0.1, len * 0.98, 0.29], [0.1, len * 1.1, 0.29]], 0.034, 0.03, { sides: 8, n: 1 }), P.steel, t);
    F.pair('chest', ball(0.026, 0.1, len * 1.13, 0.29, 1, 1, 1, 8, 4), P.neon, t);
    for (const f of [0.28, 0.68]) F.pair('chest', patch(tank, { v: [f, f + 0.075], nu: 14, nv: 2, lift: 0.012, rim: 0.008 }), P.trim, t);
    F.pair('chest', patch(tank, { u: [0.14, 0.36], v: [0.42, 0.6], nu: 6, nv: 4, lift: 0.014, rim: 0.008 }), P.dim, t);
    // Breastplate with hazard stripes, and studded gauntlets.
    F.add('chest', patch(T, { u: [0.56, 0.94], v: [tv(len * 0.42), tv(len * 0.98)], nu: 10, nv: 5, lift: 0.035, rim: 0.03, puff: 0.015 }), P.armor, t);
    for (const u of [0.66, 0.73, 0.8]) F.add('chest', strip(T, [[u, tv(len * 0.55)], [u + 0.05, tv(len * 0.85)]], 0.03, 0.062, 3), P.dim, t);
    F.pair('fore', patch(S.fore, { v: [0.42, 0.95], nu: 14, nv: 4, lift: 0.032, rim: 0.02, puff: 0.012 }), P.armor);
    F.pair('fore', patch(S.fore, { v: [0.36, 0.48], nu: 14, nv: 2, lift: 0.045, rim: 0.012 }), P.steel);
    for (const u of [0.15, 0.25, 0.35]) F.pair('fore', cone(0.018, S.fore.at(u, 0.72, 0.035, [0, 0, 0]), S.fore.at(u, 0.72, 0.085, [0, 0, 0]), 6), P.metal);
  },

  // The samurai: a crested war helmet with a layered neck guard and a snarling
  // mask, shoulder and thigh guards of laced plates, headband tails and two swords.
  ronin({ F, P, t, hd, T, tv, len, tw, S }) {
    // The bowl, ridged from the knob on its crown.
    const H = globe(0.17, 0.155, 0.185, (q, d) => { const r = 1 + 0.022 * Math.max(0, d[1] + 0.2) * (1 - d[1] * d[1]) * Math.cos(Math.atan2(d[2], d[0]) * 12) * 1.6; q[0] *= r; q[2] *= r; }, [0, 0.035, 0]);
    F.add('head', patch(H, { v: [0.46, 1], nu: 24, nv: 6 }), P.armor, hd);
    F.add('head', patch(H, { v: [0.44, 0.52], nu: 18, nv: 2, lift: 0.01, rim: 0.01 }), P.steel, hd);
    F.add('head', ball(0.03, 0, 0.19, 0, 1, 0.9, 1, 8, 5), P.metal, hd);
    F.add('head', patch(H, { u: [0.6, 0.9], v: [0.47, 0.56], nu: 10, nv: 2, lift: 0.05, rim: 0.05 }), P.trim, hd);
    // Head, and the mask: glowing eyes under a scowl, bared teeth, a jutting chin.
    F.add('head', patch(globe(0.13, 0.16, 0.15, null, [0, -0.02, 0]), { nu: 14, nv: 8 }), P.black, hd);
    const face = globe(0.125, 0.12, 0.15, (q, d) => { if (d[1] < 0) { q[0] *= 1 + 0.3 * d[1]; q[2] -= 0.02 * d[1] * d[1]; } }, [0, -0.075, -0.02]);
    F.add('head', patch(face, { u: [0.55, 0.95], v: [0.06, 0.66], nu: 12, nv: 7, lift: 0.012, rim: 0.012 }), P.armor, hd);
    F.add('head', patch(face, { u: [0.66, 0.84], v: [0.24, 0.43], nu: 8, nv: 4, lift: 0.024, rim: 0.012 }), P.black, hd);
    for (const u of [0.685, 0.71, 0.737, 0.763, 0.79, 0.815]) F.add('head', strip(face, [[u, 0.28], [u, 0.4]], 0.013, 0.036, 2), P.bone, hd);
    F.pair('head', strip(face, [[0.775, 0.6], [0.825, 0.645], [0.87, 0.7]], 0.03, 0.02, 4), P.neon, hd);
    F.pair('head', strip(face, [[0.84, 0.42], [0.87, 0.5], [0.9, 0.42]], 0.016, 0.02, 4), P.trim, hd);
    // Neck guard: three flared plates, each wider and lower than the last, laced together.
    for (let i = 0; i < 3; i++) {
      const y = -0.005 - i * 0.055, r = 0.175 + i * 0.03, G = tube([[0, y - 0.075, 0.01 + i * 0.01, r + 0.045, r + 0.06], [0, y - 0.03, 0.01 + i * 0.008, r + 0.018, r + 0.03], [0, y + 0.02, 0.005, r, r + 0.01]]);
      F.add('head', patch(G, { u: [-0.13, 0.63], nu: 14, nv: 2, rim: 0.01, lift: 0.006 }), P.armor, hd);
      F.add('head', strip(G, [[-0.1, 0.2], [0.25, 0.16], [0.6, 0.2]], 0.014, 0.01, 12), P.dim, hd);
    }
    // The crest: a tall pair of gilded horns, lit along the edge. And the turned-back wings.
    const horn = [[0.03, 0.1, -0.19], [0.105, 0.19, -0.22], [0.165, 0.3, -0.19], [0.155, 0.41, -0.12]];
    F.pair('head', leaf(horn, [0.032, 0.036, 0.026, 0.003], 0.014, [0.8, -0.5, 0], { nu: 6, nv: 7 }), P.armor, hd);
    F.pair('head', cord(horn.map(([x, y, z], i) => [x - [0.026, 0.029, 0.021, 0.002][i], y + [0.016, 0.018, 0.013, 0][i], z]), 0.011, 0.006, { sides: 5, n: 8 }), P.neon, hd);
    F.add('head', ball(0.036, 0, 0.1, -0.2, 1, 1, 0.5, 10, 5), P.metal, hd);
    F.pair('head', leaf([[0.165, 0.02, -0.1], [0.235, 0.03, -0.11], [0.26, 0.08, -0.05]], [0.05, 0.06, 0.03], 0.012, [0, 1, 0.2], { nu: 8, nv: 4 }), P.armor, hd);
    // Headband tails, streaming.
    F.add('head', patch(H, { v: [0.52, 0.6], u: [0, 0.5], nu: 12, nv: 2, lift: 0.012, rim: 0.01 }), P.red, hd);
    F.add('head', ball(0.03, 0, 0.05, 0.2, 1.4, 1, 0.8, 8, 4), P.red, hd);
    F.bonePair('tail', 'head', hd.at(0.02, 0.05, 0.2));
    F.bonePair('taila', 'tail', hd.at(0.06, 0.05, 0.4));
    F.bonePair('tailb', 'taila', hd.at(0.1, 0.03, 0.6));
    F.pair(['tail', 'taila', 'tailb'], leaf([[0.01, 0.05, 0.2], [0.05, 0.06, 0.38], [0.09, 0.03, 0.58], [0.13, 0.05, 0.82]], [0.018, 0.034, 0.036, 0.03, 0.012], 0.005, [0.75, 0.65, 0], { nu: 6, nv: 10 }), P.red, hd);
    // Shoulder guards: five lames stepping down the arm, laced.
    for (let i = 0; i < 4; i++) {
      const y = len + 0.055 - i * 0.055, x = tw / 2 + 0.035 + i * 0.022, L = tube([[x, y, -0.15, 0.03, 0.085, 3], [x + 0.012, y + 0.006, 0.02, 0.035, 0.1, 3], [x, y, 0.19, 0.03, 0.085, 3]], [0.85, -0.55, 0]);
      F.pair('chest', patch(L, { u: [-0.22, 0.28], nu: 5, nv: 4, rim: 0.012, lift: 0.008 }), P.armor, t);
      F.pair('chest', strip(L, [[0.94, 0.04], [0.94, 0.5], [0.94, 0.96]], 0.016, 0.012, 5), P.dim, t);
    }
    // Body armour: laced bands right round.
    for (let i = 0; i < 5; i++) {
      F.add(i < 2 ? 'hips' : 'chest', patch(T, { v: [tv(len * (0.02 + i * 0.185)), tv(len * (0.23 + i * 0.185))], nu: 16, nv: 3, lift: 0.016 + 0.004 * (i % 2), rim: 0.016, puff: 0.006 }), i % 2 ? P.trim : P.armor, t);
      F.add(i < 2 ? 'hips' : 'chest', strip(T, [[0.1, tv(len * (0.21 + i * 0.185))], [0.25, tv(len * (0.21 + i * 0.185))], [0.4, tv(len * (0.21 + i * 0.185))]], 0.016, 0.03, 8), P.dim, t);
    }
    // Thigh guards: three plates hung from the belt.
    for (let i = 0; i < 3; i++) F.pair('leg', patch(S.leg, { u: [-0.14, 0.32], v: [0.1 + i * 0.19, 0.33 + i * 0.19], nu: 7, nv: 3, lift: 0.028 - i * 0.004, rim: 0.014, puff: 0.006 }), i % 2 ? P.trim : P.armor);
    // The long sword across the back, hilt over the right shoulder; the short one at the hip.
    const a = [-0.25, len * 0.02, 0.215], b = [0.0, len * 0.55, 0.245], c = [0.2, len * 1.08, 0.225], e = [0.31, len * 1.5, 0.18];
    F.add('chest', cord([a, b, c], 0.03, 0.034, { sides: 8, n: 8, flat: 0.62 }), P.gloss, t);
    F.add('chest', cord([c, [0.212, len * 1.115, 0.223]], 0.072, 0.072, { sides: 12, n: 1 }), P.metal, t);
    F.add('chest', cord([[0.21, len * 1.11, 0.223], [0.262, len * 1.31, 0.205], e], 0.025, 0.027, { sides: 7, n: 4, flat: 0.75 }), P.armor, t);
    for (const f of [0.25, 0.5, 0.75]) { const q = (g) => [0.21 + 0.1 * g, len * (1.11 + 0.39 * g), 0.223 - 0.043 * g]; F.add('chest', cord([q(f), q(f + 0.09)], 0.032, 0.032, { sides: 7, n: 1, flat: 0.8 }), P.neon, t); }
    F.add('hips', cord([[-0.215, 0.13, 0.0], [-0.25, -0.08, 0.05], [-0.27, -0.3, 0.13]], 0.024, 0.02, { sides: 7, n: 4, flat: 0.7 }), P.gloss, t);
    F.add('hips', cord([[-0.215, 0.13, 0.0], [-0.2, 0.28, -0.03]], 0.022, 0.024, { sides: 7, n: 1, flat: 0.8 }), P.armor, t);
    F.add('hips', cord([[-0.216, 0.122, 0.0], [-0.214, 0.137, 0.0]], 0.045, 0.045, { sides: 10, n: 1 }), P.metal, t);
  },

  // The wraith: a helmet shaped like a skull, its visor a cross (a bar across the
  // eyes, a bar down through the nose and teeth) with light behind it; ribs showing
  // on the chest, clawed gauntlets and a torn cloak streaming out behind.
  phantom({ F, P, t, hd, T, tv, len, tw, p }) {
    const H = globe(0.155, 0.19, 0.18, (q, d) => {
      const low = Math.max(0, -d[1]), f = Math.max(0, -d[2]);
      q[0] *= 1 - 0.42 * low * low; q[2] *= 1 - 0.25 * low * (d[2] > 0 ? 1.6 : 0.3);
      q[0] *= 1 - 0.12 * Math.exp(-((d[1] + 0.08) ** 2) * 60) * (1 - f); // pinched at the temples
      q[2] += -0.018 * Math.exp(-((d[1] - 0.22) ** 2) * 40) * f;         // the brow stands out
    }, [0, 0.02, 0]);
    F.add('head', patch(H, { nu: 20, nv: 14 }), P.skull, hd);
    // The cross.
    F.add('head', patch(H, { u: [0.585, 0.915], v: (q) => [0.475 - 0.02 * Math.abs(q - 0.5), 0.575 + 0.05 * Math.abs(q - 0.5)], nu: 12, nv: 3, lift: 0.004, rim: 0.01 }), P.black, hd);
    F.add('head', patch(H, { u: (q) => [0.722 - 0.012 * q, 0.778 + 0.012 * q], v: [0.14, 0.5], nu: 4, nv: 5, lift: 0.004, rim: 0.01 }), P.black, hd);
    F.pair('head', strip(H, [[0.785, 0.515], [0.83, 0.53], [0.885, 0.56]], 0.03, 0.014, 5), P.neon, hd);
    F.add('head', strip(H, [[0.75, 0.18], [0.75, 0.32], [0.75, 0.48]], 0.016, 0.014, 5), P.neon, hd);
    for (const u of [0.705, 0.68, 0.655]) F.pair('head', strip(H, [[1.5 - u, 0.2], [1.5 - u, 0.32]], 0.009, 0.007, 2), P.dim, hd);
    F.pair('head', patch(H, { u: [0.8, 0.93], v: [0.37, 0.45], nu: 5, nv: 3, lift: 0.014, rim: 0.016, puff: 0.012 }), P.skull, hd);
    // A ridge over the crown and a pair of short swept horns.
    F.add('head', fin([[-0.15, 0.13, 1], [-0.07, 0.22], [0.08, 0.255], [0.29, 0.22, 1], [0.19, 0.13], [0.17, 0.05, 1], [0.05, 0.14]], 0.03, 0, 0.01), P.armor, hd);
    F.pair('head', cord([[0.12, 0.13, 0.0], [0.17, 0.2, 0.06], [0.16, 0.26, 0.19]], 0.034, 0.003, { n: 6 }), P.skull, hd);
    F.add('head', strip(H, [[0.25, 0.35], [0.25, 0.55], [0.25, 0.75]], 0.018, 0.008, 6), P.neon, hd);
    F.pair('head', strip(H, [[0.17, 0.4], [0.13, 0.55], [0.17, 0.72]], 0.01, 0.006, 6), P.dim, hd);
    // Ribs and a breastbone, lit from inside, and the clasp.
    for (let i = 0; i < 4; i++) F.pair('chest', strip(T, [[0.765, tv(len * (0.42 + i * 0.13))], [0.84, tv(len * (0.47 + i * 0.13))], [0.93, tv(len * (0.42 + i * 0.13))]], 0.026, 0.016, 6), i % 2 ? P.neon : P.dim, t);
    F.add('chest', strip(T, [[0.75, tv(len * 0.4)], [0.75, tv(len * 0.92)]], 0.022, 0.012, 4), P.dim, t);
    F.add('chest', ball(0.036, 0, len * 0.93, -0.155, 1, 1.2, 0.6, 6, 4), P.neon, t);
    // The mantle: a high ragged collar round the neck and heavy folds on the shoulders.
    const C = tube([[0, len - 0.02, 0.01, tw / 2 + 0.05, 0.17], [0, len + 0.05, 0.02, tw / 2 - 0.02, 0.17], [0, len + 0.12, 0.04, 0.15, 0.16], [0, len + 0.2, 0.07, 0.17, 0.17]]);
    F.add('chest', patch(C, { u: [-0.17, 0.67], nu: 16, nv: 5, lift: 0.012, rim: 0.012 }), P.cloak, t);
    F.pair('chest', cord([[tw / 2 - 0.01, len + 0.03, 0.03], [tw / 2 + 0.07, len + 0.13, 0.05], [tw / 2 + 0.08, len + 0.24, 0.11]], 0.045, 0.004, { n: 5 }), P.armor, t);
    F.pair('chest', patch(globe(0.12, 0.09, 0.14, null, [tw / 2 + 0.01, len - 0.01, 0.02]), { v: [0.4, 1], nu: 12, nv: 5 }), P.cloak, t);
    // Claws.
    const [hy, hz] = p.hand;
    for (const dx of [-0.036, -0.012, 0.012, 0.036]) F.pair('hand', cord([[p.reach + dx, hy + 0.01, hz - 0.055], [p.reach + dx * 1.1, hy - 0.035, hz - 0.08], [p.reach + dx * 1.1, hy - 0.08, hz - 0.055]], 0.012, 0.001, { sides: 5, n: 4 }), P.chrome);
    // The cloak: tatters from the shoulders, streaming back between the tail fins.
    const y0 = p.chest[0] + 0.1, z0 = p.chest[1] + 0.14;
    [['cloak', 0, 1.0, 0.1, 0.12], ['cloakR', 0.14, 0.82, 0.085, 0.06], ['cloakL', -0.14, 0.74, 0.085, 0.06]].forEach(([n, x, far, w, up], i) => {
      const at = (f) => [x * (1 + 0.5 * f), y0 + up * Math.sin(f * 2), z0 + far * f];
      const chain = [n + '0', n + '1', n + '2'];
      chain.forEach((q, j) => F.bone(q, j ? chain[j - 1] : 'chest', at(j / 3)));
      F.add(chain, leaf([at(0), at(0.33), at(0.66), at(1)], [w * 0.8, w * 1.15, w, w * 0.6, 0.004], 0.008, [1, x * 1.2, 0], { nu: 8, nv: 9 }), P.cloak);
      for (const s of [-1, 1]) F.add(chain, leaf([at(0.5), at(0.75), [at(1.12)[0] + s * w * 0.7, at(1.12)[1], at(1.08)[2]]].map((q, j) => (j ? q : [q[0] + s * w * 0.4, q[1], q[2]])), [w * 0.5, w * 0.36, 0.003], 0.007, [1, 0, 0], { nu: 5, nv: 5 }), P.cloak);
      F.add(chain, leaf([at(0.1), at(0.4), at(0.7), at(0.98)].map((q) => [q[0], q[1] + 0.008, q[2]]), [0.006, 0.009, 0.007, 0.002], 0.005, [1, 0, 0], { nu: 4, nv: 8 }), i ? P.dim : P.neon);
    });
  },

  // The angel: a winged helm with a cross-slit visor under a gold crown, gold
  // shoulder plates, and a pair of feathered wings spread from the back.
  seraph({ F, P, t, hd, T, tv, len, tw }) {
    const H = globe(0.15, 0.185, 0.17, (q, d) => { if (d[1] < 0) { q[0] *= 1 + 0.22 * d[1]; if (d[2] < 0) q[2] -= 0.025 * d[1] * d[1]; } if (d[2] < 0) q[2] -= 0.015 * (1 - Math.abs(d[0])); });
    F.add('head', patch(H, { nu: 20, nv: 13 }), P.pearl, hd);
    // Visor: a cross cut in the faceplate, light behind it.
    F.add('head', patch(H, { u: [0.6, 0.9], v: [0.5, 0.57], nu: 12, nv: 2, lift: 0.009, rim: 0.008 }), P.black, hd);
    F.add('head', patch(H, { u: [0.735, 0.765], v: [0.2, 0.54], nu: 3, nv: 5, lift: 0.004, rim: 0.008 }), P.black, hd);
    F.pair('head', strip(H, [[0.77, 0.535], [0.88, 0.535]], 0.016, 0.017, 6), P.neon, hd);
    F.add('head', patch(H, { u: [0.52, 0.98], v: [0.585, 0.66], nu: 12, nv: 2, lift: 0.018, rim: 0.012 }), P.armor, hd);
    F.add('head', patch(H, { u: [0.02, 0.48], v: [0.6, 0.65], nu: 12, nv: 2, lift: 0.012, rim: 0.01 }), P.armor, hd);
    F.add('head', patch(H, { v: [0.06, 0.15], nu: 14, nv: 2, lift: 0.014, rim: 0.012 }), P.armor, hd);
    F.add('head', strip(H, [[0.25, 0.18], [0.25, 0.6]], 0.026, 0.01, 6), P.armor, hd);
    // The crown: a gold band, seven points, a light on each.
    const B = tube([[0, 0.13, 0, 0.115, 0.125], [0, 0.185, 0, 0.125, 0.135]]);
    F.add('head', patch(B, { nu: 16, nv: 2, lift: 0.008, rim: 0.012 }), P.armor, hd);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), h = i ? 0.075 : 0.11;
      F.add('head', cone(0.026, [c * 0.125, 0.175, s * 0.135], [c * 0.145, 0.185 + h, s * 0.155], 6), P.armor, hd);
      F.add('head', ball(0.013, c * 0.146, 0.192 + h, s * 0.156, 1, 1, 1, 6, 4), P.neon, hd);
    }
    // Helm wings: three feathers swept back from each temple.
    for (let i = 0; i < 4; i++) F.pair('head', leaf([[0.15, 0.03 + i * 0.03, -0.07], [0.195, 0.07 + i * 0.05, 0.07], [0.2 - i * 0.004, 0.1 + i * 0.075, 0.24 - i * 0.03]], [0.026, 0.036, 0.004], 0.01, [0.1, 1, -0.5], { nu: 6, nv: 5 }), i === 3 ? P.armor : P.pearl, hd);
    // Shoulder plates, three deep, and a breastplate.
    [[0.125, 0.09, 0.15, 0.02, 0.01], [0.105, 0.08, 0.135, 0.065, -0.055], [0.09, 0.07, 0.12, 0.09, -0.115]].forEach(([x, y, z, dx, dy], i) =>
      F.pair('chest', patch(globe(x, y, z, null, [tw / 2 + dx, len + dy, 0.01]), { u: [-0.4, 0.4], v: [0.42, 1], nu: 12, nv: 4, lift: 0.004 }), i % 2 ? P.pearl : P.armor, t));
    F.add('chest', patch(T, { u: [0.57, 0.93], v: [tv(len * 0.45), tv(len * 1.0)], nu: 10, nv: 5, lift: 0.022, rim: 0.022, puff: 0.014 }), P.pearl, t);
    F.add('chest', patch(T, { u: (q) => [0.75 - 0.04 * q, 0.75 + 0.04 * q], v: [tv(len * 0.45), tv(len * 0.95)], nu: 4, nv: 5, lift: 0.048, rim: 0.01 }), P.armor, t);
    F.add(['hips', 'chest'], patch(T, { u: (q) => [0.25 - 0.1 - 0.05 * q, 0.25 + 0.1 + 0.05 * q], v: [tv(len * 0.12), tv(len * 0.98)], nu: 8, nv: 6, lift: 0.02, rim: 0.022 }), P.pearl, t);
    F.add(['hips', 'chest'], strip(T, [[0.25, tv(len * 0.12)], [0.25, tv(len * 0.5)], [0.25, tv(len * 0.9)]], 0.05, 0.04, 6), P.armor, t);
    F.add('chest', ball(0.05, 0, len * 0.74, 0.175, 1, 1, 0.5, 10, 5), P.armor, t);
    F.add('chest', ball(0.026, 0, len * 0.74, 0.197, 1, 1, 0.6, 8, 4), P.neon, t);
    // The wings. Each has a gold-shod arm of two bones; long feathers fan from the far one,
    // shorter ones from the near, and a row of small coverts laps over their roots.
    const root = [0.09, len * 0.78, 0.17], bend = [0.3, len * 1.22, 0.36], tip = [0.44, len * 1.38, 0.62];
    F.bonePair('plume', 'chest', t.at(...root));
    F.bonePair('plumea', 'plume', t.at(...bend));
    F.pair('plume', cord([root, [0.21, len * 1.08, 0.25], bend], 0.036, 0.03, { sides: 8, n: 5 }), P.armor, t);
    F.pair('plumea', cord([bend, [0.38, len * 1.36, 0.48], tip], 0.032, 0.01, { sides: 8, n: 5 }), P.armor, t);
    const feather = (bone, from, dir, long, wide, p, lift = 0) => {
      const to = (f, sag) => [from[0] + dir[0] * long * f + lift, from[1] + dir[1] * long * f - sag, from[2] + dir[2] * long * f];
      F.pair(bone, leaf([to(0, 0), to(0.5, 0.0), to(1, 0.05)], [wide * 0.5, wide, wide * 1.15, wide, 0.012], 0.01, bone === 'plume' ? [0.21, 0.13, 0.19] : [0.14, 0.1, 0.26], { nu: 4, nv: long > 0.3 ? 4 : 3 }), p, t);
    };
    const way = (a, out) => { const y = Math.sin(a), z = Math.cos(a), n = Math.hypot(y, z, out); return [out / n, y / n, z / n]; };
    for (let i = 0; i < 6; i++) { const f = i / 5, from = [0, 1, 2].map((q) => tip[q] + (bend[q] - tip[q]) * f); feather('plumea', from, way(0.62 - f * 0.95, 0.42 - 0.1 * f), 0.52 - 0.02 * i, 0.05, i ? P.pearl : P.armor); }
    for (let i = 0; i < 5; i++) { const f = (i + 0.6) / 5, from = [0, 1, 2].map((q) => bend[q] + (root[q] - bend[q]) * f); feather('plume', from, way(-0.42 - f * 0.55, 0.3 - 0.2 * f), 0.44 - 0.045 * i, 0.05, P.pearl); }
    for (let i = 0; i < 5; i++) { const f = i / 4, from = [0, 1, 2].map((q) => tip[q] + (bend[q] - tip[q]) * f); feather('plumea', from, way(0.5 - f * 0.9, 0.42 - 0.1 * f), 0.2, 0.042, P.armor, 0.018); }
    for (let i = 0; i < 4; i++) { const f = (i + 0.5) / 4, from = [0, 1, 2].map((q) => bend[q] + (root[q] - bend[q]) * f); feather('plume', from, way(-0.42 - f * 0.55, 0.3 - 0.2 * f), 0.18, 0.042, P.armor, 0.018); }
    F.pair('plumea', leaf([[tip[0] + 0.03, tip[1] - 0.02, tip[2]], [bend[0] + 0.05, bend[1] + 0.02, bend[2]]], [0.008, 0.01], 0.008, [0, 1, 0], { nu: 4, nv: 4 }), P.neon, t);
  },
};

// How each rider is built: shoulder and waist width, how deep the chest is, how thick the
// limbs are, how round the back; and which of the shared armour they wear (gear brings the
// rest). `lit` is piping down the limbs at full strength.
export const BUILD = {
  spectre: { waist: 0.27, limb: 0.92, lit: true, plate: 'slim' },
  viper: { torso: 0.38, waist: 0.27, limb: 0.9, plate: 'slim' },
  hornet: { torso: 0.38, waist: 0.26, limb: 0.88, pad: 1, plate: 'round' },
  mantis: { torso: 0.32, waist: 0.22, limb: 0.76, plate: 'slim' },
  juggernaut: { torso: 0.52, waist: 0.46, limb: 1.32, deep: 1.25, plate: 'heavy' },
  ronin: { torso: 0.42, waist: 0.32, limb: 1.02, plate: 'round' },
  phantom: { torso: 0.38, waist: 0.26, limb: 0.88, plate: 'slim' },
  seraph: { torso: 0.42, waist: 0.3, limb: 1, plate: 'round' },
};

// Every rider shares one body: a trunk that bends at the waist, rounded limbs in cloth with
// leather panels, joints padded, boots with soles and hands closed round the controls.
//
// A riding rider is one mesh on bones, moved by ride.js. `loose` gives separate pieces hung on
// joints instead (listed in `userData.limbs`): shoulders, elbows, hips, knees and the neck,
// each a pivot that everything below it hangs from, so a thrown rider can fall as a jointed
// body (ragdoll.js). `userData.skeleton` says where those joints are. `mats` is what the bike
// is drawn with.
export function makeRider(k, design, loose = false, mats = null) {
  const { F, skeleton } = figureOf(k, design), r = new THREE.Group(), limbs = [];
  if (loose) scatter(F, r, limbs, skeleton);
  else if (mats) {
    const mesh = F.weld(riderMaterial(mats, dress)), panes = F.glass(mats.glass);
    r.add(mesh, ...panes.map((q) => q.mesh));
    r.userData.ride = rig(F, mesh, panes, design, skeleton);
  } else F.scatter(() => r);
  r.userData.limbs = limbs;
  r.userData.skeleton = skeleton;
  return r;
}

// Shaping a figure takes a few milliseconds and a race needs two of each rider (one spare for
// a wreck), so each is shaped once and kept.
const figures = new Map();
function figureOf(k, design) {
  const key = design + k.color.getHexString();
  if (!figures.has(key)) figures.set(key, shape(k, design));
  return figures.get(key);
}

function shape(k, design) {
  const p = POSES[design], b = { torso: 0.42, waist: 0.3, limb: 1, deep: 1, pad: 0, lit: false, ...BUILD[design] };
  const tw = b.torso, lw = b.limb, P = paints(k, design), F = new Figure(), pipe = b.lit ? P.neon : P.dim;
  // Gloss black and grave cloth, which stay so under any shop finish; and the angel's enamel.
  P.skull = { ...paint('#12101c', 'lit', 'visor'), name: 'skull' };
  P.cloak = { ...paint('#3f2c6c', 'lit', 'soft'), name: 'cloak' };
  P.pearl = { ...paint('#a4a8bc', 'lit', 'body'), name: 'pearl' };

  // ---- Where the joints are, on the right ----
  const flip = ([x, y, z]) => [-x, y, z], at = (joint, x = 0) => [x, joint[0], joint[1]];
  const hip = at(p.hip, 0.13 + 0.02 * lw), knee = at(p.knee, 0.29), foot = at(p.foot, 0.29);
  const sh = at(p.chest, tw / 2 + 0.03), hand = at(p.hand, p.reach);
  // Upper arm and forearm are as long as a person's, so the elbow goes where that puts it:
  // out to the side, and down.
  const gap = Math.hypot(...sh.map((v, i) => hand[i] - v)), up = Math.max(0.27, gap * 0.54), lo = Math.max(0.255, gap * 0.52);
  const el = bendTo(sh, hand, up, lo, design === 'phantom' ? [0.75, -0.5, 0.35] : [0.72, -0.62, 0.3]);
  const skeleton = {
    hip: at(p.hip), chest: at(p.chest), head: at(p.head), look: p.look,
    arm: { 1: [sh, el, hand], [-1]: [sh, el, hand].map(flip) }, leg: { 1: [hip, knee, foot], [-1]: [hip, knee, foot].map(flip) },
  };
  const dy = p.chest[0] - p.hip[0], dz = p.chest[1] - p.hip[1], len = Math.hypot(dy, dz);
  const t = turned(0, p.hip[0], p.hip[1], Math.atan2(dz, dy)), hd = turned(0, p.head[0], p.head[1], p.look);
  for (const m of [t, hd]) m.at = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m).toArray();
  F.bone('root', null, [0, 0, 0]);
  F.bone('hips', 'root', at(p.hip));
  F.bone('chest', 'hips', t.at(0, len * 0.42, 0));
  F.bone('head', 'chest', at(p.chest));
  F.bonePair('arm', 'chest', sh); F.bonePair('fore', 'arm', el); F.bonePair('hand', 'fore', hand);
  F.bonePair('leg', 'hips', hip); F.bonePair('shin', 'leg', knee); F.bonePair('foot', 'shin', foot);

  // ---- Trunk ----
  const y0 = -0.13, y1 = len + 0.17, D = b.deep, w = b.waist;
  const T = tube(sample([
    [y0, 0.012, 0.012, 0.02], [-0.085, w * 0.36, 0.085 * D, 0.012], [-0.03, w * 0.56, 0.135 * D, 0.004], [0.05, w * 0.57, 0.14 * D, 0], [len * 0.35, w * 0.5, 0.118 * D, 0.012],
    [len * 0.66, tw * 0.455, 0.15 * D, 0.02], [len * 0.88, tw * 0.5, 0.15 * D, 0.018], [len + 0.02, tw * 0.44, 0.125 * D, 0.01], [len + 0.08, tw * 0.22, 0.09, 0.004], [y1, 0.066, 0.068, 0],
  ], 13, (y, a, d, z) => [0, y, z, a, d, 2.3]));
  const tv = (y) => (y - y0) / (y1 - y0), trunk = ['hips', 'chest'];
  // Cloth back and front, leather down the sides, seams piped.
  F.add(trunk, patch(T, { u: [0.1, 0.4], nu: 6, nv: 9 }), P.suit, t);
  F.add(trunk, patch(T, { u: [0.6, 0.9], nu: 6, nv: 9 }), P.suit, t);
  F.pair(trunk, patch(T, { u: [-0.1, 0.1], nu: 3, nv: 9 }), P.hide, t);
  F.add('hips', ball(0.1 * D, 0, -0.012, 0.034, 1 + w * 0.42 / (0.1 * D), 1.1, 1.02, 14, 7), P.suit, t);
  F.pair(trunk, strip(T, [[0.1, tv(0.06)], [0.105, tv(len * 0.5)], [0.1, tv(len * 0.95)]], 0.012, 0.005, 8), P.trim, t);
  F.add('hips', patch(T, { v: [tv(0.0), tv(0.075)], nu: 14, nv: 2, lift: 0.014, rim: 0.012 }), P.hide, t);
  F.add('hips', patch(T, { u: [0.7, 0.8], v: [tv(0.0), tv(0.075)], nu: 4, nv: 2, lift: 0.024, rim: 0.01 }), P.metal, t);
  // Neck, with a padded collar.
  F.add('head', cord([at(p.chest), t.at(0, len + 0.12, 0.0), at(p.head)], 0.066 * Math.sqrt(lw), 0.07, { sides: 10, n: 4, tip: null }), P.hide);
  F.add('chest', patch(T, { v: [tv(len + 0.075), tv(len + 0.135)], nu: 12, nv: 2, lift: 0.016, rim: 0.014, puff: 0.01 }), P.hide, t);

  // ---- Limbs ----
  // [how far down, half width, half depth, how far forward]
  const S = {
    leg: limb(hip, knee, [[0, 0.092, 0.1, 0], [0.25, 0.092, 0.104, 0.006], [0.6, 0.078, 0.086, 0.006], [1, 0.06, 0.064, 0]], lw),
    shin: limb(knee, foot, [[0, 0.06, 0.062, 0], [0.28, 0.066, 0.074, -0.014], [0.6, 0.052, 0.058, -0.008], [1, 0.04, 0.044, 0]], lw),
    arm: limb(sh, el, [[0, 0.068, 0.07, 0], [0.3, 0.062, 0.066, 0], [0.6, 0.053, 0.056, 0], [1, 0.044, 0.046, 0]], lw),
    fore: limb(el, hand, [[0, 0.044, 0.046, 0], [0.28, 0.051, 0.052, 0], [0.7, 0.04, 0.04, 0], [1, 0.033, 0.031, 0]], lw),
  };
  F.pair('leg', patch(S.leg, { u: [-0.17, 0.4], nu: 6, nv: 4 }), P.suit); F.pair('leg', patch(S.leg, { u: [0.4, 0.83], nu: 4, nv: 4 }), P.hide);
  F.pair('leg', ball(0.092 * lw, ...hip, 0.95, 1, 1, 10, 5), P.suit);
  F.pair('shin', patch(S.shin, { v: [0, 0.62], nu: 9, nv: 3 }), P.suit);
  F.pair('shin', ball(0.064 * lw, ...knee, 1, 1, 1, 8, 5), P.hide);
  F.pair('arm', patch(S.arm, { u: [-0.2, 0.45], nu: 6, nv: 3 }), P.suit); F.pair('arm', patch(S.arm, { u: [0.45, 0.8], nu: 3, nv: 3 }), P.hide);
  F.pair('arm', ball(0.073 * lw, ...sh, 1, 1, 1, 10, 5), P.suit);
  F.pair('fore', patch(S.fore, { v: [0, 0.6], nu: 8, nv: 3 }), P.suit);
  F.pair('fore', ball(0.047 * lw, ...el, 1, 1, 1, 8, 4), P.hide);
  // Piping down the outside.
  F.pair('leg', strip(S.leg, [[-0.02, 0.12], [-0.03, 0.5], [0, 0.9]], 0.016, 0.006, 6), pipe);
  F.pair('arm', strip(S.arm, [[0.02, 0.3], [0, 0.9]], 0.014, 0.006, 4), pipe);

  // Shared armour: knees, shins, elbows, forearms, thighs, in one of three weights.
  const A = { slim: [0.012, 0.012, 0.16], round: [0.018, 0.018, 0.2], heavy: [0.034, 0.024, 0.25] }[b.plate], [thick, rim, wide] = A;
  F.pair('shin', patch(S.shin, { u: (q) => [0.25 - wide * (1 - 0.35 * q), 0.25 + wide * (1 - 0.35 * q)], v: [0.12, 0.72], nu: 6, nv: 4, lift: thick, rim, puff: thick * 0.7 }), P.armor);
  F.pair('shin', patch(globe(0.052 * lw, 0.066 * lw, 0.056 * lw, null, outward(knee, hip, foot, 0.028 * lw)), { nu: 8, nv: 5 }), P.armor);
  F.pair('leg', patch(S.leg, { u: (q) => [0.2 - wide * (0.7 + 0.2 * q), 0.2 + wide * (0.7 + 0.2 * q)], v: [0.3, 0.82], nu: 6, nv: 4, lift: thick, rim, puff: thick * 0.6 }), design === 'ronin' ? P.trim : P.armor);
  F.pair('fore', patch(S.fore, { u: [0.25 - wide * 1.3, 0.25 + wide * 1.3], v: [0.2, 0.66], nu: 6, nv: 4, lift: thick, rim, puff: thick * 0.6 }), P.armor);
  F.pair('fore', patch(globe(0.038 * lw, 0.042 * lw, 0.042 * lw, null, outward(el, sh, hand, 0.02 * lw)), { nu: 7, nv: 4 }), P.trim);
  if (b.pad) F.pair('arm', patch(globe(0.095, 0.08, 0.11, null, [sh[0] + 0.015, sh[1] + 0.02, sh[2]]), { nu: 14, nv: 8 }), P.armor);

  // ---- Boots ----
  const ankle = new THREE.Vector3(...foot), T1 = new THREE.Vector3(0, p.toe[0], p.toe[1]).normalize(), Z1 = new THREE.Vector3(1, 0, 0).cross(T1);
  const sole = (f, up2, w2, h) => [...ankle.clone().addScaledVector(T1, f * lw ** 0.5).addScaledVector(Z1, up2 * lw), w2 * lw, h * lw, 2.5];
  const boot = tube([sole(-0.075, -0.045, 0.018, 0.02), sole(-0.055, -0.035, 0.042, 0.05), sole(0.0, -0.022, 0.05, 0.066), sole(0.065, -0.034, 0.05, 0.052), sole(0.125, -0.046, 0.054, 0.04), sole(0.175, -0.052, 0.05, 0.033), sole(0.215, -0.056, 0.022, 0.018)]);
  F.pair('foot', patch(boot, { nu: 10, nv: 6 }), P.hide);
  F.pair('foot', patch(boot, { u: [0.53, 0.97], v: [0.02, 0.985], nu: 4, nv: 5, lift: 0.014, rim: 0.012 }), P.sole);
  F.pair('foot', patch(boot, { u: [0.03, 0.47], v: [0.62, 0.95], nu: 6, nv: 3, lift: 0.008, rim: 0.012, puff: 0.006 }), P.armor);
  // The shaft of the boot runs up under the shin guard, with a rolled cuff.
  F.pair('shin', patch(S.shin, { v: [0.55, 1], nu: 8, nv: 2, lift: 0.009 }), P.hide);
  F.pair('shin', patch(S.shin, { v: [0.5, 0.6], nu: 8, nv: 2, lift: 0.017, rim: 0.012 }), P.trim);

  // ---- Hands, closed round the grip ----
  const [hx, hy, hz] = hand, g = Math.sqrt(lw), H = (x, y, z) => [hx + x * g, hy + y * g, hz + z * g];
  F.pair('fore', patch(S.fore, { v: [0.58, 1], nu: 8, nv: 2, lift: 0.009 }), P.hide);
  F.pair('fore', patch(S.fore, { v: [0.55, 0.68], nu: 8, nv: 2, lift: 0.018, rim: 0.012 }), P.trim);
  F.pair('hand', patch(globe(0.052 * g, 0.031 * g, 0.056 * g, null, H(0, 0.024, 0.012)), { nu: 8, nv: 5 }), P.hide);
  F.pair('hand', patch(globe(0.044 * g, 0.022 * g, 0.036 * g, null, H(0, 0.043, 0.004)), { nu: 8, nv: 4, v: [0.3, 1] }), P.armor);
  for (let i = 0; i < 4; i++) {
    const x = -0.036 + i * 0.024, r = (i === 0 || i === 3 ? 0.0135 : 0.015) * g;
    F.pair('hand', cord([H(x, 0.03, -0.028), H(x, 0.018, -0.056), H(x, -0.018, -0.05), H(x, -0.03, -0.02)], r, r * 0.8, { sides: 5, n: 3, tip: null }), P.hide);
  }
  F.pair('hand', cord([H(-0.045, 0.02, 0.02), H(-0.056, -0.006, -0.012), H(-0.036, -0.026, -0.03)], 0.017 * g, 0.012 * g, { sides: 5, n: 2, tip: null }), P.hide);

  GEAR[design]({ F, k, P, t, hd, T, tv, len, tw, S, p });

  return { F, skeleton };
}

// Hang a figure's parts on the joints a thrown body bends at.
function scatter(F, r, limbs, skeleton) {
  const groups = new Map([['root', r]]);
  // A group that turns about `joint`; parts go in it at their usual coordinates.
  // `from` is the limb this one grows out of (an elbow hangs from the upper arm).
  const hang = (bone, joint, kind, side, from = r) => {
    const pivot = new THREE.Group(), inner = new THREE.Group();
    pivot.position.set(...joint);
    pivot.userData.joint = true;
    inner.position.set(-joint[0], -joint[1], -joint[2]);
    pivot.add(inner);
    from.add(pivot);
    limbs.push({ pivot, kind, side });
    groups.set(bone, inner);
    return inner;
  };
  for (const sx of [-1, 1]) {
    const s = sx > 0 ? 'R' : 'L', [hip, knee] = skeleton.leg[sx], [sh, el] = skeleton.arm[sx];
    hang('shin' + s, knee, 'shin', sx, hang('leg' + s, hip, 'leg', sx));
    hang('fore' + s, el, 'fore', sx, hang('arm' + s, sh, 'arm', sx));
  }
  hang('head', skeleton.chest, 'head', 0);
  F.scatter((bone) => groups.get(bone));
}

// Points evenly spaced along a list of rows [place, ...numbers], for a tube's stations.
function sample(rows, n, make) {
  const out = [], a = rows[0][0], z = rows[rows.length - 1][0];
  for (let i = 0; i < n; i++) {
    const y = a + ((z - a) * i) / (n - 1);
    let k = 0; while (k < rows.length - 2 && rows[k + 1][0] < y) k++;
    const [p, q] = [rows[k], rows[k + 1]], f = (y - p[0]) / (q[0] - p[0]);
    out.push(make(y, ...p.slice(1).map((v, j) => v + (q[j + 1] - v) * f)));
  }
  return out;
}
// A limb from a to b, its rows [how far, half width, half depth, how far forward].
function limb(a, b, rows, fat) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), Z = new THREE.Vector3(1, 0, 0).cross(d).normalize();
  return tube(sample(rows, 7, (f, w, h, z) => [...A.clone().addScaledVector(d, f).addScaledVector(Z, z * fat), w * fat, h * fat]));
}
// The middle joint of a limb with bones of the lengths given, bent toward `pole`.
function bendTo(a, b, l1, l2, pole) {
  const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), d = D.length();
  D.normalize();
  const n = new THREE.Vector3(...pole);
  n.addScaledVector(D, -n.dot(D)).normalize();
  const x = (d * d + l1 * l1 - l2 * l2) / (2 * d);
  return A.addScaledVector(D, x).addScaledVector(n, Math.sqrt(Math.max(0.0004, l1 * l1 - x * x))).toArray();
}
// A joint's own place, pushed out the way it bends: where its cap goes.
function outward(j, a, b, by) {
  const v = new THREE.Vector3(...j).sub(new THREE.Vector3(...a).add(new THREE.Vector3(...b)).multiplyScalar(0.5)).normalize();
  return new THREE.Vector3(...j).addScaledVector(v, by).toArray();
}

// ---------- Moving riders ----------
// Called every frame for each living bike (actors.js) and on the turntable (preview.js),
// after the bike's lean has been set. `state` is what the bike is doing: see motion.js for
// every field. `model.rider` is the rider's group (null when the saddle is empty).
export function animateRider(model, state, dt) {
  const r = model.rider && model.rider.userData.ride;
  if (r) ride(r, state, dt);
}
