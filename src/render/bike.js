// Laser bikes and their riders. Every color has its own machine: a different frame,
// wheels and silhouette, and a rider dressed to match. They all handle the same;
// only the look differs.
//
// A model faces -Z with +Y up:
//   root     placed on the track by the caller
//   lean     tilts into turns
//   machine  the bike itself: frame, wheels, controls, lights and boost flames
//   rider    the cyborg on top (null when built without one)
//   wheels   spin with speed (each has userData.spin = the axis it turns on)
//   flame    boost exhausts, one child per thruster
// The machine and the rider are separate groups under `lean`, so a crash can throw
// them apart. Nothing in the rider is needed by the machine: seat, bars and pegs
// all belong to the bike.
//
// Parts are modelled from small coloured pieces and then welded: each group ends up
// as one lit mesh, one glowing mesh and one set of lines, with the colours stored
// per vertex. Dark lit bodywork carries small bright unlit neon; the glow pass
// makes the neon bloom, so lit areas are kept small on purpose.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS } from '../config.js';

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const BLANK = new THREE.MeshBasicMaterial();

// A paint is a colour and how it is drawn: 'lit' takes the scene lights, 'glow' is
// unlit neon, 'line' is a 1px edge, 'glass' is see-through.
const paint = (c, kind = 'lit') => ({ c: new THREE.Color(c), kind });

function makeKit(hex, design) {
  const color = new THREE.Color(hex);
  const pale = design === 'seraph';
  const tint = (m) => color.clone().multiplyScalar(m);
  const kit = {
    color,
    pale,
    hull: paint(pale ? '#8f96bd' : new THREE.Color('#17172c').lerp(color, 0.05)),
    dark: paint(pale ? '#4a5078' : '#0e0e1c'),
    paint: paint(pale ? '#a8822e' : tint(0.2)),
    metal: paint('#8b92b8'),
    steel: paint('#3c4060'),
    suit: paint(pale ? '#9aa1c6' : '#1c1c32'),
    tyre: paint('#0a0a14'),
    tread: paint('#34364e'),
    neon: paint(color, 'glow'),
    dim: paint(pale ? '#8a6a20' : tint(0.42), 'glow'),
    hot: paint('#ffffff', 'glow'),
    red: paint('#ff2a3a', 'glow'),
    edge: paint(color, 'line'),
    seam: paint(pale ? '#c9a544' : tint(0.36), 'line'),
    glass: paint(color, 'glass'),
  };
  // Each paint knows its own name, so a shop finish can find the panels it repaints.
  for (const [name, p] of Object.entries(kit)) if (p && p.kind) p.name = name;
  return kit;
}

// ---------- Building blocks ----------
function part(parent, geo, p) {
  const m = new THREE.Mesh(geo, BLANK);
  m.userData.paint = p;
  parent.add(m);
  return m;
}

function box(parent, p, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = part(parent, new THREE.BoxGeometry(w, h, d), p);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

// A side profile, points as [z, y] (z negative is forward), extruded to a width
// and centered on x.
function slab(parent, p, pts, width, { bevel = 0.03, x = 0 } = {}) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  g.rotateY(-Math.PI / 2); // shape x → world z, extrude depth → world -x
  g.translate(width / 2 + x, 0, 0);
  return part(parent, g, p);
}

// A flat plate cut from an outline in its own XY plane; the caller places and turns it.
function plate(parent, p, pts, thick, x, y, z, rx = 0, ry = 0, rz = 0) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  g.translate(0, 0, -thick / 2);
  const m = part(parent, g, p);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

// Trace a part's hard edges with thin lines: `k.seam` for quiet panel lines,
// `k.edge` for a bright outline.
function outline(m, p, angle = 25) {
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, angle), BLANK);
  l.userData.paint = p;
  m.add(l);
  return m;
}

// A rod between two points; r2 lets it taper.
function tube(parent, p, a, b, r = 0.03, sides = 5, r2 = r) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const len = d.length();
  const m = part(parent, new THREE.CylinderGeometry(r2, r, len, sides), p);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}

// A box stretched between two points, for arms, legs and flat struts.
function limb(parent, p, a, b, w, t = w) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const m = part(parent, new THREE.BoxGeometry(w, d.length(), t), p);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}

// Part of a hoop standing in the bike's side plane, centred on (y, z). Angles run
// from 0 (pointing forward) through π/2 (up) to π (back).
function arc(parent, p, R, thick, y, z, from, to, { x = 0, segs = 10, sides = 4 } = {}) {
  const m = part(parent, new THREE.TorusGeometry(R, thick, sides, segs, to - from), p);
  m.position.set(x, y, z);
  m.rotation.set(0, Math.PI / 2, from);
  return m;
}

// A thin fin cut from a side profile ([z, y] from its root), canted outward from
// upright and splayed away from the centre line. sx picks the side it leans to.
function fin(parent, p, pts, thick, root, sx, cant, splay = 0) {
  const g = new THREE.Group();
  g.position.set(...root);
  g.rotation.set(0, sx * splay, -sx * cant);
  parent.add(g);
  return slab(g, p, pts, thick, { bevel: 0 });
}

// A flat ring: axis 'x' faces sideways (sx picks the side), 'y' faces up, 'z' faces back.
function ring(parent, p, r0, r1, x, y, z, axis = 'x', sx = 1, segs = 20) {
  const m = part(parent, new THREE.RingGeometry(r0, r1, segs), p);
  m.position.set(x, y, z);
  if (axis === 'x') m.rotation.y = (sx * Math.PI) / 2;
  else if (axis === 'y') m.rotation.x = (-sx * Math.PI) / 2;
  else if (sx < 0) m.rotation.y = Math.PI;
  return m;
}

let glowMap = null;
// Soft round glow, made from numbers so it needs no canvas.
function glowTexture() {
  if (glowMap) return glowMap;
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.min(1, Math.hypot(x - 15.5, y - 15.5) / 16);
    const a = d < 0.25 ? 1 - (d / 0.25) * 0.45 : 0.55 * (1 - (d - 0.25) / 0.75);
    data.set([255, 255, 255, Math.round(a * 255)], (y * n + x) * 4);
  }
  glowMap = new THREE.DataTexture(data, n, n);
  glowMap.colorSpace = THREE.SRGBColorSpace;
  glowMap.magFilter = glowMap.minFilter = THREE.LinearFilter;
  glowMap.needsUpdate = true;
  return glowMap;
}

function glow(parent, color, size, x, y, z, opacity = 0.8) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.scale.set(size, size, 1);
  s.position.set(x, y, z);
  parent.add(s);
  return s;
}

const mirror = (fn) => { fn(-1); fn(1); };

// A group that flips whatever is built in it to the left side when sx is -1, so a
// shaped part only has to be described once, for the right.
function side(parent, sx) {
  const g = new THREE.Group();
  g.scale.x = sx;
  parent.add(g);
  return g;
}

// A racing number on a flank, built from seven little bars. sx is the side it is on.
const DIGITS = ['', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg'];
function digit(parent, p, n, size, sx, x, y, z) {
  const w = size * 0.5, t = size * 0.14, h = size / 2;
  const seg = { a: [0, h, 1], g: [0, 0, 1], d: [0, -h, 1], f: [-w / 2, h / 2, 0], b: [w / 2, h / 2, 0], e: [-w / 2, -h / 2, 0], c: [w / 2, -h / 2, 0] };
  for (const s of DIGITS[n] || '') {
    const [u, v, flat] = seg[s];
    box(parent, p, 0.012, flat ? t : h, flat ? w : t, x, y + v, z - sx * u);
  }
}

// ---------- Wheels ----------
// Every wheel is a group that spins on x. The tyre is turned from a profile so it
// has a flat tread and rounded shoulders; `rin` is where the tyre meets the rim.
function tyreGeo(r, rin, w, segs = segsFor(r)) {
  const s = Math.min(0.06, w * 0.3), h = w / 2;
  const prof = [[rin, -h], [r - s, -h], [r, -h + s], [r, h - s], [r - s, h], [rin, h], [rin, -h]];
  const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), segs);
  g.rotateZ(Math.PI / 2);
  return g;
}

const segsFor = (r) => (r > 0.4 ? 20 : 16);

function wheel(k, machine, { r, z, w, style, x = 0, twin = 0 }) {
  const g = new THREE.Group();
  g.position.set(x, r, z);
  g.userData.spin = 'x';
  g.userData.radius = r;
  machine.add(g);
  const hubless = style === 'hoop';
  const rin = r - (hubless ? 0.15 : style === 'fat' ? 0.2 : 0.12);
  const offs = twin ? [-twin, twin] : [0];
  for (const ox of offs) {
    part(g, tyreGeo(r, rin, w), k.tyre).position.x = ox;
    // A lit groove round the tread: from behind, this line is what says "wheel".
    const band = part(g, new THREE.CylinderGeometry(r + 0.004, r + 0.004, Math.min(0.05, w * 0.16), segsFor(r), 1, true), hubless ? k.neon : k.dim);
    band.rotation.z = Math.PI / 2;
    band.position.x = ox;
    // Tread bars, so the spin shows from behind.
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      box(g, k.tread, w * 0.62, 0.035, 0.07, ox, Math.cos(a) * (r + 0.002), Math.sin(a) * (r + 0.002), a);
    }
  }
  const out = (twin || 0) + w / 2 + 0.006;
  mirror((sx) => {
    // The lit rim.
    ring(g, k.neon, rin - (k.pale ? 0.016 : 0.03), rin + 0.008, sx * out, 0, 0, 'x', sx);
    if (hubless) {
      ring(g, k.steel, rin - 0.075, rin - 0.035, sx * out, 0, 0, 'x', sx);
      return;
    }
    if (style === 'blade' || style === 'turbine' || style === 'fat') {
      const n = style === 'turbine' ? 8 : style === 'fat' ? 0 : 5;
      part(g, new THREE.CircleGeometry(rin - 0.035, 20), style === 'fat' ? k.steel : k.dark).position.x = sx * (out - 0.004);
      g.children[g.children.length - 1].rotation.y = (sx * Math.PI) / 2;
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n;
        const len = rin * (style === 'turbine' ? 0.62 : 0.7), mid = rin * 0.52;
        box(g, style === 'turbine' ? k.dim : k.neon, 0.012, len, style === 'turbine' ? 0.07 : 0.035, sx * (out + 0.004), Math.cos(a) * mid, Math.sin(a) * mid, a + sx * (style === 'turbine' ? 0.7 : 0.45));
      }
      if (style === 'fat') {
        ring(g, k.metal, rin * 0.3, rin * 0.62, sx * (out + 0.004), 0, 0, 'x', sx, 8);
        for (let i = 0; i < 5; i++) {
          const a = (i * TAU) / 5;
          box(g, k.dim, 0.03, 0.05, 0.05, sx * (out + 0.01), Math.cos(a) * rin * 0.46, Math.sin(a) * rin * 0.46, a);
        }
      }
    }
  });
  if (hubless) {
    // Studs inside the rim so the spin shows.
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + 0.4;
      box(g, k.hot, w + 0.03, 0.035, 0.07, 0, Math.cos(a) * (rin - 0.02), Math.sin(a) * (rin - 0.02), a);
    }
  } else if (style === 'spoke' || style === 'sun') {
    const n = style === 'sun' ? 6 : 3;
    for (let i = 0; i < n; i++) box(g, style === 'sun' ? k.paint : k.dim, 0.03, rin * 2, style === 'sun' ? 0.022 : 0.04, 0, 0, 0, (i * Math.PI) / n);
    tube(g, k.metal, [-(out + 0.03), 0, 0], [out + 0.03, 0, 0], 0.07, 6);
    mirror((sx) => ring(g, k.steel, rin * 0.34, rin * 0.56, sx * (out - 0.03), 0, 0, 'x', sx, 12)); // brake discs
  } else {
    const cone = style === 'turbine' ? 0.14 : 0.06;
    mirror((sx) => tube(g, k.metal, [sx * (out - 0.01), 0, 0], [sx * (out + cone), 0, 0], rin * (style === 'turbine' ? 0.3 : 0.2), 8, style === 'turbine' ? 0.02 : rin * 0.12));
  }
  return g;
}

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

// ---------- How each rider sits ----------
// Each joint is [height, distance back from the bike's centre]. `toe` is where the
// boot points from the ankle, `reach` is how far out to the side the hands are, and
// `bars` picks the control the machine carries there.
const POSES = {
  // Flat along the spine, feet trailing by the rear hoop.
  spectre: { hip: [1.0, 0.36], chest: [1.0, -0.22], head: [1.15, -0.5], look: -0.2, knee: [0.62, 0.22], foot: [0.5, 0.56], toe: [-0.1, 0.14], hand: [0.9, -0.62], reach: 0.25, bars: 'clip' },
  // Stretched out low ahead of the big rear wheel, both hands on one centre stick.
  viper: { hip: [0.84, 0.06], chest: [0.86, -0.52], head: [1.0, -0.8], look: -0.15, knee: [0.46, -0.1], foot: [0.34, 0.3], toe: [-0.04, 0.17], hand: [0.9, -0.97], reach: 0.06, bars: 'stick' },
  // Sport tuck: knees up against the tank, chin on it.
  hornet: { hip: [1.06, 0.4], chest: [1.14, -0.18], head: [1.3, -0.44], look: -0.25, knee: [0.78, -0.04], foot: [0.6, 0.42], toe: [-0.1, 0.14], hand: [1.02, -0.68], reach: 0.25, bars: 'clip' },
  // Perched high on the open frame like the insect itself.
  mantis: { hip: [1.14, 0.42], chest: [1.2, -0.16], head: [1.38, -0.4], look: -0.3, knee: [0.8, 0.06], foot: [0.62, 0.5], toe: [-0.1, 0.14], hand: [1.02, -0.6], reach: 0.3, bars: 'clip' },
  // Upright in the saddle behind wide high bars.
  juggernaut: { hip: [1.02, 0.3], chest: [1.46, 0.12], head: [1.69, 0.04], look: -0.1, knee: [1.0, -0.2], foot: [0.56, -0.12], toe: [0, -0.2], hand: [1.3, -0.42], reach: 0.36, bars: 'wide' },
  // Cafe racer crouch over a long flat tank.
  ronin: { hip: [0.98, 0.42], chest: [1.06, -0.14], head: [1.22, -0.4], look: -0.25, knee: [0.68, 0.02], foot: [0.5, 0.42], toe: [-0.1, 0.14], hand: [0.96, -0.62], reach: 0.22, bars: 'clip' },
  // Lying back feet first, a lever in each hand.
  phantom: { hip: [0.76, 0.2], chest: [1.02, 0.72], head: [1.23, 0.78], look: -0.1, knee: [0.96, -0.3], foot: [0.72, -0.76], toe: [0.16, -0.1], hand: [0.82, -0.14], reach: 0.34, bars: 'levers' },
  // Sat back and proud, boots forward, hands on pulled-back bars.
  seraph: { hip: [0.86, 0.34], chest: [1.34, 0.42], head: [1.58, 0.38], look: 0, knee: [0.88, -0.16], foot: [0.48, -0.36], toe: [0.02, -0.2], hand: [1.1, -0.12], reach: 0.34, bars: 'ape' },
};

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
  } else if (p.bars === 'stick') {
    tube(m, k.metal, [0, hy - 0.2, hz + 0.05], [0, hy + 0.1, hz - 0.02], 0.028);
    box(m, k.hot, 0.07, 0.07, 0.07, 0, hy + 0.13, hz - 0.03);
    box(m, k.neon, 0.16, 0.03, 0.14, 0, hy - 0.2, hz + 0.05);
  } else {
    mirror((sx) => {
      tube(m, k.metal, [sx * p.reach, hy - 0.22, hz + 0.06], [sx * p.reach, hy + 0.08, hz - 0.02], 0.022, 4);
      box(m, k.neon, 0.05, 0.05, 0.05, sx * p.reach, hy + 0.1, hz - 0.02);
    });
  }
  // Footpegs.
  mirror((sx) => box(m, k.metal, 0.16, 0.03, 0.07, sx * 0.27, p.foot[0] - 0.07, p.foot[1]));
}

// ---------- Riders ----------
// What sets each rider apart: the helmet, the armour and where their bike's colour
// shows. `t` is the torso (y runs up the back, +z is the rider's back), `head` looks
// along its own -z.
const GEAR = {
  // Smooth teardrop helmet with one visor band and a fin that runs on down the back.
  spectre(k, { t, head, len }) {
    const shell = part(head, new THREE.IcosahedronGeometry(0.19, 1), k.suit);
    shell.scale.set(0.86, 0.84, 1.5);
    shell.position.z = 0.06;
    box(head, k.neon, 0.3, 0.05, 0.2, 0, 0.0, -0.16);
    slab(head, k.paint, [[-0.16, 0.14], [0.36, 0.2], [0.42, 0.06], [0.1, 0.12]], 0.03, { bevel: 0 });
    slab(t, k.paint, [[0.14, len * 0.2], [0.3, len * 0.72], [0.14, len * 0.98]], 0.03, { bevel: 0 });
    box(t, k.neon, 0.035, len * 0.7, 0.02, 0, len * 0.56, 0.305, -0.1);
    mirror((sx) => box(t, k.paint, 0.1, 0.07, 0.3, sx * 0.25, len - 0.04, 0.06, -0.3));
  },
  // Flared cobra hood, slit eyes, scale plates down the spine.
  viper(k, { t, head, len }) {
    outline(box(head, k.suit, 0.26, 0.26, 0.36, 0, 0, 0), k.seam);
    box(head, k.neon, 0.28, 0.035, 0.1, 0, 0.03, -0.15);
    mirror((sx) => {
      plate(head, k.paint, [[0, -0.2], [0.2, -0.02], [0.17, 0.2], [0, 0.17]], 0.03, sx * 0.1, 0.02, 0.12, 0.25, sx > 0 ? 0 : Math.PI, 0);
      box(head, k.hot, 0.03, 0.09, 0.03, sx * 0.07, -0.16, -0.17, 0.3);
    });
    for (let i = 0; i < 4; i++) box(t, k.paint, 0.24 - i * 0.03, 0.1, 0.07, 0, len * (0.2 + i * 0.22), 0.18, 0.5);
    for (let i = 0; i < 4; i++) box(t, k.neon, 0.06, 0.02, 0.02, 0, len * (0.26 + i * 0.22), 0.225);
  },
  // Round helmet with big compound eyes and feelers, and a banded back.
  hornet(k, { t, head, len }) {
    const dome = part(head, new THREE.IcosahedronGeometry(0.21, 1), k.paint);
    dome.scale.set(0.95, 0.9, 1.08);
    mirror((sx) => {
      const eye = part(head, new THREE.IcosahedronGeometry(0.085, 0), k.neon);
      eye.position.set(sx * 0.12, 0.02, -0.15);
      eye.scale.set(0.8, 1.1, 0.8);
      tube(head, k.dark, [sx * 0.06, 0.16, -0.1], [sx * 0.15, 0.36, -0.26], 0.012, 4);
      box(head, k.neon, 0.035, 0.035, 0.035, sx * 0.15, 0.37, -0.27);
      box(t, k.glass, 0.012, 0.5, 0.15, sx * 0.14, len * 0.4, 0.27, -0.35, 0, sx * 0.3);
    });
    box(head, k.dark, 0.16, 0.1, 0.1, 0, -0.12, -0.16);
    for (const f of [0.28, 0.62]) box(t, k.paint, 0.46, len * 0.17, 0.33, 0, len * f, 0.0);
    box(t, k.neon, 0.2, 0.03, 0.02, 0, len * 0.45, 0.165);
  },
  // Wedge head with eyes out on the corners, long feelers, blades on the forearms.
  mantis(k, { t, head, len, p, arm }) {
    slab(head, k.suit, [[-0.3, -0.12], [-0.1, 0.14], [0.2, 0.16], [0.2, -0.1]], 0.2, { bevel: 0.02 });
    mirror((sx) => {
      const eye = part(head, new THREE.IcosahedronGeometry(0.085, 0), k.neon);
      eye.position.set(sx * 0.15, 0.06, -0.06);
      eye.scale.set(0.7, 1, 1.3);
      tube(head, k.dim, [sx * 0.07, 0.14, -0.08], [sx * 0.2, 0.34, 0.5], 0.01, 3);
      const [hy, hz] = p.hand;
      limb(arm(sx), k.paint, [sx * (p.reach + 0.08), hy + 0.06, hz + 0.02], [sx * (p.reach + 0.1), hy + 0.24, hz + 0.44], 0.02, 0.1);
    });
    for (let i = 0; i < 3; i++) box(t, k.paint, 0.3 - i * 0.05, len * 0.26, 0.06, 0, len * (0.2 + i * 0.3), 0.17, 0.18);
    box(t, k.neon, 0.03, len * 0.8, 0.02, 0, len * 0.5, 0.215);
  },
  // Blast helmet with a slit visor and respirator, slab shoulders and a tank pack.
  juggernaut(k, { t, head, len }) {
    outline(box(head, k.suit, 0.38, 0.34, 0.4, 0, 0, 0), k.seam);
    box(head, k.neon, 0.4, 0.045, 0.14, 0, 0.05, -0.15);
    box(head, k.metal, 0.2, 0.14, 0.14, 0, -0.12, -0.19);
    box(head, k.paint, 0.42, 0.06, 0.44, 0, 0.19, 0.0);
    mirror((sx) => {
      tube(head, k.metal, [sx * 0.1, -0.14, -0.14], [sx * 0.16, -0.16, 0.1], 0.035, 5);
      outline(box(t, k.paint, 0.26, 0.2, 0.36, sx * 0.34, len - 0.02, 0.02, 0, 0, sx * -0.2), k.seam);
      box(t, k.neon, 0.2, 0.025, 0.03, sx * 0.34, len - 0.04, 0.21);
      tube(t, k.metal, [sx * 0.11, len * 0.15, 0.27], [sx * 0.11, len * 0.85, 0.27], 0.085, 6);
      box(t, k.dim, 0.12, 0.03, 0.03, sx * 0.11, len * 0.5, 0.35);
    });
  },
  // Crested war helmet with a flared neck guard, layered shoulder plates and a sword.
  ronin(k, { t, head, len }) {
    const bowl = part(head, new THREE.IcosahedronGeometry(0.2, 1), k.paint);
    bowl.scale.set(0.95, 0.8, 1.05);
    bowl.position.y = 0.03;
    box(head, k.dark, 0.3, 0.14, 0.14, 0, -0.07, -0.12);
    box(head, k.neon, 0.24, 0.03, 0.03, 0, -0.03, -0.19);
    box(head, k.paint, 0.36, 0.03, 0.12, 0, 0.06, -0.21, -0.25);
    slab(head, k.paint, [[0.06, 0.0], [0.34, -0.22], [0.3, -0.26], [0.04, -0.1]], 0.46, { bevel: 0 });
    mirror((sx) => {
      plate(head, k.neon, [[0.02, 0], [0.1, 0.22], [0.2, 0.3], [0.07, 0.24], [0, 0.06]], 0.02, sx * 0.02, 0.12, -0.19, -0.2, sx > 0 ? 0 : Math.PI, 0);
      for (let i = 0; i < 3; i++) box(t, k.paint, 0.2, 0.035, 0.3, sx * (0.29 + i * 0.02), len - 0.02 - i * 0.075, 0.03, 0, 0, sx * -0.35);
      box(t, k.neon, 0.02, 0.02, 0.3, sx * 0.4, len - 0.2, 0.03);
    });
    limb(t, k.dark, [-0.22, len * 0.05, 0.2], [0.26, len * 1.25, 0.2], 0.05, 0.035);
    limb(t, k.metal, [0.2, len * 1.1, 0.2], [0.26, len * 1.25, 0.2], 0.06, 0.045);
  },
  // Deep hood over a blank mask, a cloak that trails off the shoulders.
  phantom(k, { t, head, len }) {
    const hood = part(head, new THREE.ConeGeometry(0.26, 0.56, 5), k.suit);
    hood.rotation.set(1.15, 0, 0);
    hood.position.set(0, 0.03, 0.1);
    box(head, k.dark, 0.22, 0.24, 0.1, 0, -0.03, -0.13);
    box(head, k.neon, 0.16, 0.025, 0.03, 0, 0.0, -0.185);
    mirror((sx) => {
      plate(t, k.suit, [[0, 0], [0.26, -0.04], [0.2, -0.6], [0.04, -0.82], [0, -0.5]], 0.025, sx * 0.03, len + 0.04, 0.17, 0.12, sx > 0 ? 0 : Math.PI, 0);
      box(t, k.neon, 0.03, 0.03, 0.03, sx * 0.22, len + 0.0, 0.2);
    });
    box(t, k.dim, 0.16, 0.03, 0.02, 0, len * 0.55, -0.16);
  },
  // Smooth helm with a laurel band and a small gold crown, small wings folded on the back.
  seraph(k, { t, head, len }) {
    const helm = part(head, new THREE.IcosahedronGeometry(0.2, 1), k.suit);
    helm.scale.set(0.9, 1, 1.05);
    box(head, k.dark, 0.2, 0.1, 0.1, 0, 0.0, -0.16);
    box(head, k.paint, 0.38, 0.04, 0.3, 0, 0.09, -0.02);
    // The crown: a gold band on the crown of the helm, five points, a glowing tip on each.
    const band = part(head, new THREE.CylinderGeometry(0.1, 0.09, 0.05, 10, 1, true), k.paint);
    band.position.y = 0.19;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2, x = Math.cos(a) * 0.095, z = Math.sin(a) * 0.095;
      const pt = part(head, new THREE.ConeGeometry(0.024, 0.07, 4), k.paint);
      pt.position.set(x, 0.245, z);
      const gem = part(head, new THREE.OctahedronGeometry(0.014), k.dim);
      gem.position.set(x, 0.285, z);
    }
    mirror((sx) => {
      outline(box(t, k.paint, 0.2, 0.14, 0.3, sx * 0.3, len - 0.02, 0.02), k.seam);
      for (let i = 0; i < 3; i++) box(t, k.suit, 0.03, 0.5 - i * 0.1, 0.12, sx * (0.12 + i * 0.07), len * 0.62 - i * 0.02, 0.24 + i * 0.05, 0.5 + i * 0.25, 0, sx * -0.25);
    });
    box(t, k.paint, 0.08, len * 0.7, 0.03, 0, len * 0.5, 0.16);
  },
};

const BUILD = {
  viper: { torso: 0.4, limb: 0.9 },
  mantis: { torso: 0.34, limb: 0.72 },
  juggernaut: { torso: 0.54, limb: 1.25 },
  phantom: { torso: 0.4, limb: 0.9 },
};

// `loose` hangs each arm, each leg and the head on its own joint (listed in
// `userData.limbs`), so a thrown rider can flail. A riding rider is one welded piece.
function makeRider(k, design, loose = false) {
  const p = POSES[design];
  const { torso: tw = 0.44, limb: lw = 1 } = BUILD[design] || {};
  const r = new THREE.Group();
  const limbs = [];
  // A group that turns about `joint`; parts go in it at their usual coordinates.
  const hang = (joint, kind, side) => {
    if (!loose) return r;
    const pivot = new THREE.Group(), inner = new THREE.Group();
    pivot.position.set(...joint);
    inner.position.set(-joint[0], -joint[1], -joint[2]);
    pivot.add(inner);
    r.add(pivot);
    limbs.push({ pivot, kind, side });
    return inner;
  };
  const at = (joint, x = 0) => [x, joint[0], joint[1]];
  // Legs
  mirror((sx) => {
    const x = sx * 0.3;
    const leg = hang(at(p.hip, sx * 0.2), 'leg', sx);
    limb(leg, k.suit, at(p.hip, sx * 0.2), at(p.knee, x), 0.15 * lw, 0.17 * lw);
    limb(leg, k.suit, at(p.knee, x), at(p.foot, x), 0.13 * lw, 0.14 * lw);
    box(leg, k.paint, 0.16 * lw, 0.14, 0.18 * lw, x, p.knee[0], p.knee[1]);                           // knee guard
    limb(leg, k.dim, at(p.knee, x + sx * 0.07 * lw), at(p.foot, x + sx * 0.07 * lw), 0.02, 0.04);      // trim
    limb(leg, k.dark, at(p.foot, x), [x, p.foot[0] + p.toe[0], p.foot[1] + p.toe[1]], 0.15 * lw, 0.12); // boot
  });
  // Torso runs from the hips to the shoulders, its back facing away from the bike.
  const dy = p.chest[0] - p.hip[0], dz = p.chest[1] - p.hip[1], len = Math.hypot(dy, dz);
  const t = new THREE.Group();
  t.position.set(0, p.hip[0], p.hip[1]);
  t.rotation.x = Math.atan2(dz, dy);
  r.add(t);
  outline(box(t, k.suit, tw, len + 0.12, 0.3, 0, len / 2, 0), k.seam);
  box(t, k.dark, tw * 0.8, 0.14, 0.32, 0, 0.02, 0);                                                  // belt
  // Arms bend at the elbow on the way to the controls.
  const [hy, hz] = p.hand;
  const arms = {};
  mirror((sx) => {
    const sh = [sx * (tw / 2 + 0.05), p.chest[0], p.chest[1]], hand = [sx * p.reach, hy, hz];
    const el = [(sh[0] + hand[0]) / 2 + sx * 0.07, (sh[1] + hand[1]) / 2 - 0.07, (sh[2] + hand[2]) / 2 + 0.07];
    const arm = arms[sx] = hang(sh, 'arm', sx);
    limb(arm, k.suit, sh, el, 0.12 * lw);
    limb(arm, k.suit, el, hand, 0.1 * lw);
    box(arm, k.paint, 0.12 * lw, 0.12, 0.14, hand[0], hy, hz + 0.01);                                  // gauntlet
  });
  limb(r, k.dark, at(p.chest), at(p.head), 0.14);                                                    // neck
  const head = new THREE.Group();
  head.position.set(0, p.head[0], p.head[1]);
  head.rotation.x = p.look; // eyes on the road whatever the crouch
  r.add(head);
  if (loose) limbs.push({ pivot: head, kind: 'head', side: 0, base: p.look });
  GEAR[design](k, { r, t, head, len, p, arm: (sx) => arms[sx] });
  r.userData.limbs = limbs;
  return r;
}

// ---------- Shared machine parts ----------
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
const DESIGNS = {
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
      outline(plate(m, k.paint, [[0, 0], [0.3, 0.2], [0.34, 0.46], [0.18, 0.62], [0, 0.56]], 0.04, sx * 0.02, 0.66, -1.02, 0.5, sx > 0 ? 0 : Math.PI, 0), k.edge);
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

const additive = (color, opacity) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

// The materials one bike is drawn with. Colours live in the vertices, so the whole
// machine shares these few.
function makeMats(k) {
  return {
    lit: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    line: new THREE.LineBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshBasicMaterial({ color: k.color, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }),
  };
}

// A group is modelled from dozens of small parts. Once built, every part that never
// moves on its own is welded into one mesh per kind of paint, so a bike costs a
// handful of draws instead of a hundred. Parts that spin (anything with
// userData.spin) are left alone and welded separately; so are sprites.
function weld(container, mats) {
  container.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const byKind = new Map(), parts = [];
  const visit = (o) => {
    if (o !== container && o.userData.spin) return;
    if (o.material === BLANK) parts.push(o);
    for (const c of o.children) visit(c);
  };
  visit(container);
  for (const o of parts) {
    const p = o.userData.paint;
    if (!p) continue;
    const line = !!o.isLineSegments;
    if (line !== (p.kind === 'line')) throw new Error(`a ${p.kind} paint on the wrong kind of part`);
    const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && (line || name !== 'normal')) geo.deleteAttribute(name);
    const count = geo.attributes.position.count;
    if (!line && !geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(rel);
    if (!line && rel.determinant() < 0) {
      // A mirrored part: put its triangles back the right way round.
      for (const attr of Object.values(geo.attributes)) {
        const arr = attr.array, n = attr.itemSize;
        for (let t = 0; t + 2 < count; t += 3) for (let i = 0; i < n; i++) {
          const a = (t + 1) * n + i, b = (t + 2) * n + i, tmp = arr[a];
          arr[a] = arr[b]; arr[b] = tmp;
        }
      }
    }
    if (p.kind !== 'glass') {
      const col = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) col.set([p.c.r, p.c.g, p.c.b], i * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    if (!byKind.has(p.kind)) byKind.set(p.kind, { geos: [], paints: [], at: 0 });
    const group = byKind.get(p.kind);
    group.geos.push(geo);
    group.paints.push({ name: p.name, start: group.at, count });
    group.at += count;
  }
  for (const o of parts) { o.removeFromParent(); o.geometry.dispose(); }
  for (const kind of ['lit', 'glow', 'glass', 'line']) {
    const { geos, paints } = byKind.get(kind) || {};
    if (!geos) continue;
    const geo = geos.length > 1 ? mergeGeometries(geos) : geos[0];
    if (geos.length > 1) for (const g of geos) g.dispose();
    const mesh = kind === 'line' ? new THREE.LineSegments(geo, mats.line) : new THREE.Mesh(geo, mats[kind]);
    mesh.name = kind;
    // Which run of vertices wears which paint (see applyFinish in looks.js).
    if (kind === 'lit') mesh.userData.paints = paints;
    container.add(mesh);
  }
}

export function designFor(hex) {
  const c = COLORS.find((x) => x.hex === hex);
  return c && DESIGNS[c.design] ? c.design : 'spectre';
}

// Build the model for a color. `rider: false` leaves the saddle empty.
export function makeBike(hex, { rider: withRider = true, loose = false } = {}) {
  const design = designFor(hex);
  const k = makeKit(hex, design);
  const mats = makeMats(k);
  const root = new THREE.Group();
  const lean = new THREE.Group();
  const machine = new THREE.Group();
  machine.name = 'machine';
  root.add(lean);
  lean.add(machine);

  const { wheels, exhausts, hover = false } = DESIGNS[design](k, machine);
  weld(machine, mats);
  for (const w of wheels) weld(w, mats);

  let rider = null;
  if (withRider) {
    rider = makeRider(k, design, loose);
    rider.name = 'rider';
    lean.add(rider);
    // Each loose limb is welded on its own first, so it can turn on its joint.
    for (const l of rider.userData.limbs) weld(l.pivot, mats);
    weld(rider, mats);
  }

  // Boost exhaust: a hot core inside a colored plume, one per thruster.
  const flame = new THREE.Group();
  const scale = exhausts.length > 1 ? 0.75 : 1;
  for (const [x, y, z] of exhausts) {
    const f = new THREE.Group();
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.22 * scale, 1.6, 6), additive(k.color, 0.5));
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.09 * scale, 1.0, 6), additive('#ffffff', 0.7));
    for (const c of [plume, core]) c.rotation.x = Math.PI / 2;
    plume.position.z = 0.8;
    core.position.z = 0.5;
    f.add(plume, core);
    f.position.set(x, y, z);
    flame.add(f);
  }
  machine.add(flame);

  return { root, lean, machine, rider, wheels, flame, color: k.color, hover, design };
}

// Turn the wheels (or rotors) for a distance travelled.
export function spinWheels(model, distance) {
  for (const w of model.wheels) w.rotation[w.userData.spin] -= distance / w.userData.radius;
}

export function disposeBike(model) {
  const seen = new Set();
  model.root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) if (!seen.has(m)) { seen.add(m); m.dispose(); }
  });
}
