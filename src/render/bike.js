// Laser bikes with cyborg riders. Every color has its own machine: a different
// frame, wheels, rider and silhouette. They all handle the same; only the look differs.
//
// A model faces -Z with +Y up:
//   root   placed on the track by the caller
//   lean   tilts into turns
//   wheels spin with speed (each has userData.spin = the axis it turns on)
//   flame  boost exhausts, one child per thruster
// Dark lit panels carry bright unlit neon; the glow pass makes the neon bloom.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS } from '../config.js';
import { panelTexture, treadTexture, wheelFaceTexture, glowTexture } from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);

function makeKit(hex, design) {
  const color = new THREE.Color(hex);
  const lit = (c, map) => new THREE.MeshLambertMaterial({ color: c, map: map || null, flatShading: true });
  const pale = design === 'seraph';
  return {
    color,
    hull: lit(pale ? new THREE.Color('#8f96bd') : new THREE.Color('#20203a').lerp(color, 0.12), panelTexture()),
    dark: lit(pale ? '#5a6088' : '#0e0e1c'),
    paint: lit(pale ? new THREE.Color('#a8822e') : color.clone().multiplyScalar(0.55), panelTexture()),
    metal: lit('#8b92b8'),
    suit: lit(pale ? '#9aa1c6' : '#1c1c32'),
    tyre: [lit('#ffffff', treadTexture()), lit('#0a0a14'), lit('#0a0a14')],
    neon: new THREE.MeshBasicMaterial({ color }),
    dim: new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(0.45) }),
    hot: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    red: new THREE.MeshBasicMaterial({ color: '#ff2a3a' }),
    glass: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
    line: new THREE.LineBasicMaterial({ color }),
  };
}

// ---------- Building blocks ----------
function box(parent, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

// A side profile (u = forward, v = up) extruded to a width, centered on x.
function slab(parent, mat, pts, width, { bevel = 0.04, x = 0 } = {}) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  g.rotateY(Math.PI / 2); // shape u → -Z (forward), extrude depth → +X
  g.translate(-width / 2 + x, 0, 0);
  const m = new THREE.Mesh(g, mat);
  parent.add(m);
  return m;
}

// Trace a part's hard edges in neon.
function outline(m, k, angle = 25) {
  m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, angle), k.line));
  return m;
}

function tube(parent, mat, a, b, r = 0.03, sides = 5) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, sides), mat);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  parent.add(m);
  return m;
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

// ---------- Wheels ----------
function tyre(k, r, width) {
  const g = new THREE.CylinderGeometry(r, r, width, 32);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 10);
  const m = new THREE.Mesh(g, k.tyre);
  m.rotation.z = Math.PI / 2;
  return m;
}

function wheelGroup(lean, r, z) {
  const w = new THREE.Group();
  w.position.set(0, r, z);
  w.userData.spin = 'x';
  w.userData.radius = r;
  lean.add(w);
  return w;
}

// Solid wheel with a glowing patterned face.
function discWheel(k, lean, r, z, width, style) {
  const w = wheelGroup(lean, r, z);
  w.add(tyre(k, r, width));
  const face = new THREE.MeshBasicMaterial({ map: wheelFaceTexture(style), color: k.color, transparent: true, side: THREE.DoubleSide });
  mirror((sx) => {
    const f = new THREE.Mesh(new THREE.CircleGeometry(r * 0.88, 40), face);
    f.rotation.y = (sx * Math.PI) / 2;
    f.position.x = sx * (width / 2 + 0.006);
    w.add(f);
  });
  return w;
}

// Hubless hoop: you can see straight through it.
function ringWheel(k, lean, r, z) {
  const w = wheelGroup(lean, r, z);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(r - 0.09, 0.09, 6, 40), k.dark);
  hoop.rotation.y = Math.PI / 2;
  w.add(hoop);
  mirror((sx) => {
    const n = new THREE.Mesh(new THREE.TorusGeometry(r - 0.17, 0.028, 4, 40), k.neon);
    n.rotation.y = Math.PI / 2;
    n.position.x = sx * 0.085;
    w.add(n);
  });
  // Studs on the rim so the spin shows.
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    box(w, k.hot, 0.2, 0.05, 0.05, 0, Math.cos(a) * (r - 0.03), Math.sin(a) * (r - 0.03), a);
  }
  return w;
}

// Thin wheel with open spokes.
function spokeWheel(k, lean, r, z, width = 0.14) {
  const w = wheelGroup(lean, r, z);
  const t = new THREE.Mesh(new THREE.TorusGeometry(r - width / 2, width / 2, 6, 40), k.dark);
  t.rotation.y = Math.PI / 2;
  w.add(t);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r - width - 0.01, 0.025, 4, 40), k.neon);
  rim.rotation.y = Math.PI / 2;
  w.add(rim);
  for (let i = 0; i < 3; i++) box(w, k.dim, 0.035, (r - width) * 2, 0.035, 0, 0, 0, (i * Math.PI) / 3);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, width + 0.08, 6), k.metal);
  hub.rotation.z = Math.PI / 2;
  w.add(hub);
  return w;
}

// Anti-grav pod for the hover bike: a housing with a spinning rotor underneath.
function hoverPod(k, lean, z) {
  const pod = new THREE.Group();
  pod.position.set(0, 0, z);
  lean.add(pod);
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.32, 0.16, 8), k.hull);
  housing.position.y = 0.4;
  outline(housing, k, 40);
  pod.add(housing);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 4, 32), k.neon);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.3;
  pod.add(ring);
  const rotor = new THREE.Mesh(
    new THREE.CircleGeometry(0.3, 32),
    new THREE.MeshBasicMaterial({ map: wheelFaceTexture('turbine'), color: k.color, transparent: true, side: THREE.DoubleSide }),
  );
  rotor.rotation.x = -Math.PI / 2;
  rotor.position.y = 0.29;
  rotor.userData.spin = 'z'; // its own z points up after the tilt
  rotor.userData.radius = 0.9;
  pod.add(rotor);
  glow(pod, k.color, 0.9, 0, 0.16, 0, 0.55);
  return rotor;
}

// ---------- Rider ----------
function helmet(k, head, style) {
  if (style === 'dome') {
    const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), k.suit);
    dome.scale.set(0.9, 0.85, 1.05);
    head.add(dome);
    box(head, k.neon, 0.36, 0.12, 0.2, 0, 0, -0.13);
    mirror((sx) => box(head, k.hot, 0.05, 0.05, 0.05, sx * 0.19, 0.02, -0.02));
    return;
  }
  if (style === 'hood') {
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.5, 4), k.suit);
    hood.rotation.set(1.1, Math.PI / 4, 0);
    hood.position.set(0, 0.03, 0.06);
    head.add(hood);
    box(head, k.dark, 0.24, 0.2, 0.1, 0, -0.02, -0.14);
    mirror((sx) => box(head, k.hot, 0.06, 0.03, 0.04, sx * 0.07, 0, -0.2));
    return;
  }
  const big = style === 'heavy';
  const shell = box(head, style === 'kabuto' ? k.paint : k.suit, big ? 0.4 : 0.32, big ? 0.36 : 0.3, big ? 0.42 : 0.38, 0, 0, 0);
  outline(shell, k);
  if (style === 'heavy') {
    box(head, k.neon, 0.42, 0.05, 0.2, 0, 0.05, -0.13);           // slit visor
    box(head, k.metal, 0.2, 0.14, 0.14, 0, -0.12, -0.2);          // respirator
    mirror((sx) => box(head, k.metal, 0.07, 0.07, 0.24, sx * 0.14, -0.14, -0.06));
  } else {
    box(head, k.neon, 0.34, 0.09, 0.24, 0, 0.02, -0.1);           // wraparound visor
  }
  if (style === 'visor') box(head, k.neon, 0.04, 0.08, 0.34, 0, 0.18, 0.02);
  if (style === 'mohawk') for (let i = 0; i < 4; i++) box(head, k.neon, 0.04, 0.2 - i * 0.03, 0.07, 0, 0.22 - i * 0.01, -0.12 + i * 0.1, -0.2);
  if (style === 'kabuto') {
    mirror((sx) => box(head, k.neon, 0.04, 0.34, 0.03, sx * 0.12, 0.28, -0.17, 0, 0, -sx * 0.5)); // crest horns
    box(head, k.paint, 0.46, 0.04, 0.3, 0, -0.14, 0.12, 0.3);     // neck guard
  }
  if (style === 'antenna') {
    mirror((sx) => {
      tube(head, k.neon, [sx * 0.1, 0.12, -0.1], [sx * 0.22, 0.42, 0.34], 0.012, 4);
      box(head, k.hot, 0.09, 0.09, 0.07, sx * 0.13, 0.04, -0.19);  // bug eyes
    });
  }
  if (style === 'halo') {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.02, 4, 16), k.hot);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.3;
    head.add(halo);
  }
}

// A box stretched between two points, for arms and legs.
function limb(parent, mat, a, b, w, t = w) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, d.length(), t), mat);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  parent.add(m);
  return m;
}

// How a rider sits on the machine. Each joint is [height, distance back from the
// bike's centre]. `toe` is where the boot points from the ankle, `reach` is how far
// out to the side the hands are, and `bars` picks the control they hold.
const PRONE = {
  hip: [0.95, 0.42], chest: [0.86, -0.22], head: [1.0, -0.5], look: -0.2,
  knee: [0.5, 0.3], foot: [0.53, 0.86], toe: [-0.1, 0.17],
  hand: [0.52, -0.84], reach: 0.3, bars: 'low',
};
const POSTURES = {
  // Lying forward on hands and knees, feet back by the rear wheel, grips low beside the front wheel.
  prone: PRONE,
  // The same crouch with both hands on one centre joystick.
  stick: { ...PRONE, hand: [0.74, -0.74], reach: 0.06, bars: 'stick' },
  // Upright in the saddle behind wide high bars.
  seated: {
    hip: [0.94, 0.46], chest: [1.36, 0.04], head: [1.58, -0.1], look: -0.2,
    knee: [0.9, -0.06], foot: [0.48, 0.02], toe: [0, -0.2],
    hand: [1.14, -0.52], reach: 0.36, bars: 'high',
  },
  // Lying back feet first, a lever in each hand.
  recline: {
    hip: [0.78, 0.2], chest: [1.04, 0.74], head: [1.25, 0.8], look: -0.1,
    knee: [0.98, -0.3], foot: [0.72, -0.76], toe: [0.16, -0.1],
    hand: [0.8, -0.14], reach: 0.36, bars: 'levers',
  },
};

function rider(k, lean, { posture = 'prone', y = 0, z = 0, style = 'visor', bulk = 1 } = {}) {
  const p = POSTURES[posture];
  const r = new THREE.Group();
  r.position.set(0, y, z);
  r.scale.set(bulk, 1, 1);
  lean.add(r);
  const at = (joint, x = 0) => [x, joint[0], joint[1]];
  // Legs
  mirror((sx) => {
    const x = sx * 0.31;
    limb(r, k.suit, at(p.hip, x), at(p.knee, x), 0.15, 0.17);
    limb(r, k.suit, at(p.knee, x), at(p.foot, x), 0.13, 0.14);
    limb(r, k.neon, at(p.knee, x + sx * 0.07), at(p.foot, x + sx * 0.07), 0.02, 0.05);
    limb(r, k.dark, at(p.foot, x), [x, p.foot[0] + p.toe[0], p.foot[1] + p.toe[1]], 0.15, 0.12);
  });
  // Torso runs from the hips to the shoulders, its back facing away from the bike.
  const dy = p.chest[0] - p.hip[0], dz = p.chest[1] - p.hip[1], len = Math.hypot(dy, dz);
  const torso = new THREE.Group();
  torso.position.set(0, p.hip[0], p.hip[1]);
  torso.rotation.x = Math.atan2(dz, dy);
  r.add(torso);
  outline(box(torso, k.suit, 0.44, len + 0.12, 0.3, 0, len / 2, 0), k);
  box(torso, k.neon, 0.06, len * 0.85, 0.04, 0, len / 2, 0.17);          // glowing spine
  box(torso, k.dark, 0.3, 0.3, 0.1, 0, len * 0.55, 0.2);                 // power pack
  mirror((sx) => {
    box(torso, k.paint, 0.2, 0.16, 0.24, sx * 0.29, len - 0.06, 0.03);    // shoulder pads
    box(torso, k.neon, 0.2, 0.025, 0.26, sx * 0.29, len + 0.03, 0.03);
  });
  // Arms reach from the shoulders to the controls.
  const [hy, hz] = p.hand;
  mirror((sx) => {
    limb(r, k.suit, at(p.chest, sx * 0.3), [sx * p.reach, hy, hz], 0.11);
    box(r, k.dark, 0.11, 0.12, 0.13, sx * p.reach, hy, hz - 0.01);
  });
  if (p.bars === 'low') {
    // A short grip each side of the front wheel.
    mirror((sx) => {
      box(r, k.metal, 0.3, 0.04, 0.04, sx * 0.26, hy, hz - 0.03);
      box(r, k.neon, 0.03, 0.06, 0.06, sx * 0.42, hy, hz - 0.03);
    });
  } else if (p.bars === 'high') {
    box(r, k.metal, 0.84, 0.04, 0.04, 0, hy, hz - 0.03);
    mirror((sx) => tube(r, k.metal, [sx * 0.12, hy, hz - 0.03], [sx * 0.12, hy - 0.26, hz - 0.2], 0.025, 4));
  } else if (p.bars === 'stick') {
    tube(r, k.metal, [0, hy - 0.2, hz + 0.04], [0, hy + 0.12, hz - 0.03], 0.028);
    box(r, k.hot, 0.08, 0.08, 0.08, 0, hy + 0.15, hz - 0.04);
    box(r, k.neon, 0.16, 0.03, 0.16, 0, hy - 0.2, hz + 0.04);
  } else {
    mirror((sx) => {
      tube(r, k.metal, [sx * p.reach, hy - 0.2, hz + 0.06], [sx * p.reach, hy + 0.1, hz - 0.02], 0.022, 4);
      box(r, k.neon, 0.05, 0.05, 0.05, sx * p.reach, hy + 0.12, hz - 0.02);
    });
  }
  limb(r, k.dark, at(p.chest), at(p.head), 0.16);                        // neck
  const head = new THREE.Group();
  head.position.set(0, p.head[0], p.head[1]);
  head.rotation.x = p.look; // eyes on the road whatever the crouch
  r.add(head);
  helmet(k, head, style);
  return r;
}

// Lights common to every bike.
function lights(k, lean, noseY, noseZ, tailY, tailZ) {
  box(lean, k.hot, 0.3, 0.05, 0.06, 0, noseY, noseZ);
  glow(lean, '#ffffff', 0.7, 0, noseY, noseZ - 0.08, 0.6);
  box(lean, k.red, 0.3, 0.07, 0.05, 0, tailY, tailZ);
}

// ---------- The eight machines ----------
const DESIGNS = {
  // Sleek enclosed light-runner on hubless hoops.
  spectre(k, lean) {
    outline(slab(lean, k.hull, [[-1.5, 0.5], [-1.46, 0.74], [-0.95, 0.86], [-0.55, 0.72], [0.3, 0.72], [0.72, 0.9], [1.15, 0.8], [1.5, 0.56], [1.64, 0.42], [1.2, 0.3], [0.55, 0.4], [-0.55, 0.4], [-1.1, 0.32]], 0.4), k);
    slab(lean, k.paint, [[0.3, 0.74], [0.72, 0.92], [1.15, 0.82], [1.45, 0.62], [0.8, 0.76]], 0.3, { bevel: 0.02 });
    box(lean, k.neon, 0.5, 0.045, 2.4, 0, 0.56, 0);
    box(lean, k.glass, 0.3, 0.22, 0.4, 0, 0.99, -0.82, 0.5);
    mirror((sx) => box(lean, k.dim, 0.03, 0.03, 0.8, sx * 0.21, 0.76, 0.98, 0.12));
    lights(k, lean, 0.5, -1.64, 0.7, 1.5);
    const wheels = [ringWheel(k, lean, 0.44, -1.1), ringWheel(k, lean, 0.44, 1.08)];
    rider(k, lean, { style: 'visor' });
    return { wheels, exhausts: [[0, 0.6, 1.5]] };
  },

  // Long, low dragster: tiny front wheel, huge turbine at the back, fangs up front.
  // The rider steers it with a joystick on the spine.
  viper(k, lean) {
    outline(slab(lean, k.hull, [[-0.5, 0.4], [-0.5, 0.74], [0.3, 0.7], [1.0, 0.56], [1.66, 0.36], [1.4, 0.24], [0.3, 0.26]], 0.36), k);
    outline(slab(lean, k.paint, [[-1.52, 0.86], [-1.44, 1.1], [-0.95, 1.19], [-0.46, 0.98], [-0.46, 0.88], [-0.95, 1.08], [-1.38, 1.0], [-1.46, 0.86]], 0.42, { bevel: 0.02 }), k);
    box(lean, k.neon, 0.4, 0.04, 1.7, 0, 0.5, -0.6);
    mirror((sx) => {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.36, 4), k.neon);
      fang.rotation.x = -Math.PI / 2 - 0.25;
      fang.position.set(sx * 0.12, 0.3, -1.54);
      lean.add(fang);
      tube(lean, k.metal, [sx * 0.29, 0.3, -0.7], [sx * 0.29, 0.38, 1.1], 0.065, 6);    // side pipes
      tube(lean, k.neon, [sx * 0.29, 0.378, 1.05], [sx * 0.29, 0.384, 1.15], 0.075, 6);
      tube(lean, k.metal, [sx * 0.13, 0.34, -1.3], [sx * 0.13, 0.62, -0.98], 0.03);     // fork
    });
    lights(k, lean, 0.44, -1.64, 1.04, 1.48);
    const wheels = [discWheel(k, lean, 0.34, -1.3, 0.2, 'blade'), discWheel(k, lean, 0.54, 0.95, 0.34, 'turbine')];
    rider(k, lean, { posture: 'stick', z: -0.1, style: 'mohawk' });
    return { wheels, exhausts: [[-0.29, 0.38, 1.2], [0.29, 0.38, 1.2]] };
  },

  // Sport bike with a raised stinger tail, nose winglets and warning stripes.
  hornet(k, lean) {
    outline(slab(lean, k.paint, [[-1.0, 0.42], [-1.5, 1.0], [-1.0, 0.84], [-0.6, 0.72], [0.3, 0.72], [0.72, 0.92], [1.2, 0.74], [1.62, 0.5], [1.3, 0.34], [0.5, 0.38], [-0.5, 0.38]], 0.4), k);
    for (const [z, y, h] of [[-1.02, 0.6, 0.4], [0.82, 0.58, 0.4], [1.1, 0.66, 0.44]]) box(lean, k.dark, 0.5, h, 0.13, 0, y, z);   // wasp bands
    mirror((sx) => {
      outline(box(lean, k.paint, 0.46, 0.03, 0.3, sx * 0.4, 0.64, -1.16, 0, sx * -0.35, sx * -0.3), k);
      box(lean, k.neon, 0.04, 0.12, 0.3, sx * 0.62, 0.74, -1.1, 0, sx * -0.35, 0);
      tube(lean, k.neon, [sx * 0.12, 0.94, 1.3], [sx * 0.2, 1.34, 1.54], 0.014, 4);
    });
    const sting = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 4), k.neon);
    sting.rotation.x = Math.PI / 2 + 0.5;
    sting.position.set(0, 1.06, 1.6);
    lean.add(sting);
    box(lean, k.neon, 0.46, 0.04, 1.5, 0, 0.52, -0.1);
    lights(k, lean, 0.56, -1.62, 0.84, 1.32);
    const wheels = [spokeWheel(k, lean, 0.42, -1.08, 0.2), spokeWheel(k, lean, 0.42, 1.0, 0.24)];
    rider(k, lean, { style: 'dome' });
    return { wheels, exhausts: [[-0.12, 0.54, 1.26], [0.12, 0.54, 1.26]] };
  },

  // Skeletal insect: open tube frame, bare reactor core, mandibles past the front wheel.
  mantis(k, lean) {
    outline(slab(lean, k.hull, [[-0.5, 0.62], [-0.42, 0.74], [0.35, 0.74], [0.78, 0.88], [0.98, 0.7], [0.4, 0.6]], 0.3), k);
    outline(slab(lean, k.hull, [[-1.52, 1.12], [-0.9, 1.04], [-0.5, 0.74], [-0.5, 0.64], [-0.86, 0.92], [-1.4, 1.0]], 0.22, { bevel: 0.02 }), k);
    mirror((sx) => {
      const x = sx * 0.15;
      tube(lean, k.metal, [x, 0.72, -0.86], [x, 0.44, 1.08]);
      tube(lean, k.metal, [x, 0.72, -0.86], [x, 0.44, -1.1]);
      tube(lean, k.metal, [x, 0.9, 0.84], [x, 0.44, 1.08]);
      tube(lean, k.metal, [x, 0.66, 0.4], [x, 0.3, 0.05]);
      tube(lean, k.metal, [x, 0.3, 0.05], [x, 0.66, -0.6]);
      tube(lean, k.neon, [x, 0.3, 0.05], [x, 0.44, 1.08], 0.015, 4);
      outline(slab(lean, k.paint, [[0.8, 0.56], [1.4, 0.84], [1.68, 0.54], [1.58, 0.5], [1.36, 0.7], [0.82, 0.46]], 0.05, { bevel: 0, x: sx * 0.24 }), k);
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), k.neon);
    core.position.set(0, 0.5, 0.02);
    core.scale.set(0.8, 1, 1.5);
    lean.add(core);
    const cage = new THREE.Mesh(new THREE.OctahedronGeometry(0.27, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true }));
    cage.position.copy(core.position);
    cage.scale.copy(core.scale);
    lean.add(cage);
    glow(lean, k.color, 1.0, 0, 0.5, 0.02, 0.5);
    lights(k, lean, 0.84, -1.0, 1.06, 1.52);
    const wheels = [spokeWheel(k, lean, 0.44, -1.1, 0.1), spokeWheel(k, lean, 0.44, 1.08, 0.1)];
    rider(k, lean, { y: 0.02, style: 'antenna' });
    return { wheels, exhausts: [[0, 1.02, 1.5]] };
  },

  // Armored bruiser: fat tyres, a plow, plating and twin thrusters. Its rider sits
  // upright in the saddle behind high bars.
  juggernaut(k, lean) {
    outline(slab(lean, k.hull, [[-1.4, 0.46], [-1.46, 0.92], [-0.7, 0.96], [-0.36, 0.82], [0.08, 1.0], [0.86, 1.0], [1.3, 0.78], [1.36, 0.46], [0.5, 0.36], [-0.5, 0.36]], 0.46, { bevel: 0.02 }), k);
    outline(slab(lean, k.paint, [[1.34, 0.14], [1.34, 0.72], [1.62, 0.4], [1.62, 0.14]], 0.72, { bevel: 0.02 }), k);
    mirror((sx) => {
      outline(box(lean, k.paint, 0.07, 0.4, 0.76, sx * 0.3, 0.64, 0.06), k);
      for (const z of [-0.22, 0.06, 0.34]) box(lean, k.metal, 0.03, 0.05, 0.05, sx * 0.34, 0.78, z);
      box(lean, k.neon, 0.02, 0.05, 0.7, sx * 0.34, 0.5, 0.06);
      const th = tube(lean, k.metal, [sx * 0.2, 0.84, 0.96], [sx * 0.2, 0.84, 1.5], 0.14, 8);
      outline(th, k, 50);
      tube(lean, k.neon, [sx * 0.2, 0.84, 1.47], [sx * 0.2, 0.84, 1.52], 0.11, 8);
      tube(lean, k.metal, [sx * 0.24, 0.92, 0.84], [sx * 0.2, 1.56, 1.0], 0.035);   // roll bar
    });
    tube(lean, k.metal, [-0.2, 1.56, 1.0], [0.2, 1.56, 1.0], 0.035);
    box(lean, k.neon, 0.3, 0.03, 0.03, 0, 1.56, 0.97);
    lights(k, lean, 0.58, -1.64, 0.98, 1.44);
    const wheels = [discWheel(k, lean, 0.46, -0.88, 0.62, 'sun'), discWheel(k, lean, 0.46, 1.0, 0.62, 'sun')];
    rider(k, lean, { posture: 'seated', style: 'heavy', bulk: 1.22 });
    return { wheels, exhausts: [[-0.2, 0.84, 1.56], [0.2, 0.84, 1.56]] };
  },

  // Cafe racer with sheathed blades on its flanks and a war banner on its back.
  ronin(k, lean) {
    outline(slab(lean, k.hull, [[-1.46, 0.66], [-1.46, 0.82], [-0.55, 0.72], [0.3, 0.72], [0.62, 0.9], [1.0, 0.86], [1.24, 0.72], [1.24, 0.5], [0.7, 0.34], [-0.6, 0.36], [-1.05, 0.52]], 0.36), k);
    slab(lean, k.paint, [[0.3, 0.74], [0.62, 0.92], [1.0, 0.88], [1.2, 0.76]], 0.38, { bevel: 0.02 });
    const lamp = tube(lean, k.metal, [0, 0.66, -1.24], [0, 0.66, -1.46], 0.17, 10);
    outline(lamp, k, 50);
    tube(lean, k.hot, [0, 0.66, -1.45], [0, 0.66, -1.48], 0.13, 10);
    glow(lean, '#ffffff', 0.9, 0, 0.66, -1.54, 0.7);
    mirror((sx) => {
      outline(box(lean, k.paint, 0.04, 0.09, 1.5, sx * 0.25, 0.62, 0.62, 0.14), k);   // blade sheaths
      box(lean, k.hot, 0.05, 0.05, 0.22, sx * 0.25, 0.73, -0.2, 0.14);                // hilts
    });
    tube(lean, k.metal, [0, 0.8, 1.3], [0, 1.95, 1.46], 0.022, 4);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.84), new THREE.MeshBasicMaterial({ color: k.color, side: THREE.DoubleSide }));
    flag.position.set(0.22, 1.5, 1.42);
    flag.rotation.x = -0.14;
    lean.add(flag);
    for (const y of [0.22, 0.02]) box(flag, k.dark, 0.3, 0.07, 0.012, 0, y, 0);
    box(flag, k.dark, 0.1, 0.24, 0.012, 0, -0.24, 0);
    box(lean, k.red, 0.3, 0.07, 0.05, 0, 0.74, 1.48);
    const wheels = [discWheel(k, lean, 0.42, -1.08, 0.24, 'blade'), discWheel(k, lean, 0.42, 1.04, 0.3, 'blade')];
    rider(k, lean, { style: 'kabuto' });
    return { wheels, exhausts: [[0.2, 0.46, 1.4]] };
  },

  // No wheels at all: a manta-shaped hover bike on two anti-grav pods. Its pilot
  // lies back feet first and flies it with a lever in each hand.
  phantom(k, lean) {
    outline(slab(lean, k.hull, [[-1.5, 0.52], [-1.38, 0.84], [-0.86, 0.96], [-0.4, 0.62], [0.5, 0.62], [1.0, 0.7], [1.66, 0.46], [1.0, 0.38], [-0.7, 0.38]], 0.36), k);
    mirror((sx) => {
      outline(box(lean, k.paint, 0.7, 0.035, 0.34, sx * 0.48, 0.56, -0.9, 0, sx * -0.55, sx * 0.12), k);   // canards
      box(lean, k.neon, 0.05, 0.05, 0.4, sx * 0.84, 0.6, -0.72, 0, sx * -0.3, 0);
      outline(box(lean, k.paint, 0.5, 0.035, 0.4, sx * 0.36, 0.56, 1.2, 0, sx * 0.4, sx * 0.55), k);      // drooped tail fins
      tube(lean, k.metal, [sx * 0.1, 0.4, -1.06], [sx * 0.1, 0.42, -1.06], 0.05);
      tube(lean, k.metal, [sx * 0.1, 0.4, 1.02], [sx * 0.1, 0.42, 1.02], 0.05);
    });
    box(lean, k.neon, 0.06, 0.04, 2.5, 0, 0.38, 0);                   // keel light
    box(lean, k.glass, 0.3, 0.24, 0.46, 0, 0.84, -1.0, 0.5);
    lights(k, lean, 0.52, -1.64, 0.8, 1.46);
    const wheels = [hoverPod(k, lean, -1.06), hoverPod(k, lean, 1.02)];
    rider(k, lean, { posture: 'recline', style: 'hood' });
    return { wheels, exhausts: [[0, 0.66, 1.52]], hover: true };
  },

  // Pearl and gold, with feathered wings sweeping off the tail and a halo.
  seraph(k, lean) {
    outline(slab(lean, k.hull, [[-1.4, 0.46], [-1.52, 0.7], [-1.05, 0.84], [-0.55, 0.72], [0.3, 0.72], [0.72, 0.9], [1.2, 0.8], [1.56, 0.54], [1.64, 0.42], [1.2, 0.32], [0.5, 0.42], [-0.6, 0.42]], 0.38), k);
    slab(lean, k.paint, [[0.3, 0.74], [0.72, 0.92], [1.2, 0.82], [1.5, 0.6], [0.85, 0.74]], 0.3, { bevel: 0.02 });
    box(lean, k.paint, 0.44, 0.05, 2.3, 0, 0.54, 0);
    mirror((sx) => {
      for (let i = 0; i < 3; i++) {
        const len = 1.0 - i * 0.16;
        const feather = box(lean, k.hull, 0.035, 0.13, len, sx * (0.28 + i * 0.1), 0.86 + i * 0.17, 0.98 + i * 0.03, 0.3 + i * 0.17, sx * 0.16, 0);
        outline(feather, k);
        box(feather, k.neon, 0.04, 0.05, 0.2, 0, 0, len / 2);
      }
    });
    lights(k, lean, 0.5, -1.64, 0.7, 1.5);
    const wheels = [ringWheel(k, lean, 0.46, -1.1), ringWheel(k, lean, 0.46, 1.06)];
    rider(k, lean, { style: 'halo' });
    return { wheels, exhausts: [[0, 0.62, 1.52]] };
  },
};

const additive = (color, opacity) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

// A machine is modelled from dozens of small parts. Once built, every part that never
// moves on its own is welded into one mesh per material, so a bike costs a handful of
// draws instead of sixty. Parts that spin (anything with userData.spin) are left alone
// and welded separately.
function weld(container) {
  container.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const byMat = new Map(), parts = [], loose = [];
  const visit = (o) => {
    if (o !== container && o.userData.spin) {
      if (o.parent.isMesh || o.parent.isLineSegments) loose.push(o);
      return;
    }
    if (o !== container && (o.isMesh || o.isLineSegments) && !Array.isArray(o.material)) parts.push(o);
    else if (o !== container && (o.isSprite || o.isMesh || o.isLine || o.isPoints)) loose.push(o);
    for (const c of o.children) visit(c);
  };
  visit(container);
  for (const o of parts) {
    const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    const count = geo.attributes.position.count;
    if (o.isMesh) {
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    } else { geo.deleteAttribute('normal'); geo.deleteAttribute('uv'); }
    geo.applyMatrix4(rel);
    if (o.isMesh && rel.determinant() < 0) {
      // A mirrored part: put its triangles back the right way round.
      for (const attr of Object.values(geo.attributes)) {
        const arr = attr.array, n = attr.itemSize;
        for (let t = 0; t + 2 < count; t += 3) for (let k = 0; k < n; k++) {
          const a = (t + 1) * n + k, b = (t + 2) * n + k, tmp = arr[a];
          arr[a] = arr[b]; arr[b] = tmp;
        }
      }
    }
    const key = o.material.uuid + (o.isMesh ? 'm' : 'l');
    if (!byMat.has(key)) byMat.set(key, { mat: o.material, line: !o.isMesh, geos: [] });
    byMat.get(key).geos.push(geo);
  }
  // Sprites and other one-offs keep their place; the welded parts go.
  for (const o of loose) if (o.parent !== container) container.attach(o);
  for (const o of parts) { o.removeFromParent(); o.geometry.dispose(); }
  for (const { mat, line, geos } of byMat.values()) {
    const geo = geos.length > 1 ? mergeGeometries(geos) : geos[0];
    if (geos.length > 1) for (const g of geos) g.dispose();
    container.add(line ? new THREE.LineSegments(geo, mat) : new THREE.Mesh(geo, mat));
  }
}

export function designFor(hex) {
  const c = COLORS.find((x) => x.hex === hex);
  return c && DESIGNS[c.design] ? c.design : 'spectre';
}

export function makeBike(hex) {
  const design = designFor(hex);
  const k = makeKit(hex, design);
  const root = new THREE.Group();
  const lean = new THREE.Group();
  root.add(lean);

  const { wheels, exhausts, hover = false } = DESIGNS[design](k, lean);
  weld(lean);
  for (const w of wheels) if (!w.isMesh) weld(w);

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
  lean.add(flame);

  const shield = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.8, 1),
    new THREE.MeshBasicMaterial({ color: '#ffd400', wireframe: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  shield.position.y = 0.85;
  root.add(shield);

  return { root, lean, wheels, flame, shield, color: k.color, hover, design };
}

// Turn the wheels (or rotors) for a distance travelled.
export function spinWheels(model, distance) {
  for (const w of model.wheels) w.rotation[w.userData.spin] -= distance / w.userData.radius;
}

export function disposeBike(model) {
  model.root.traverse((o) => {
    if (o.isSprite) { o.material.dispose(); return; }
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) m.dispose();
  });
}
