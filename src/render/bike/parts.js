// The small parts everything on a bike is built from: boxes, slabs, tubes, balls, wheels.
// Each takes the group it goes in and a paint from the kit (kit.js), and is welded with
// the rest once the model is done.
import * as THREE from 'three';
import { UP, TAU, BLANK } from './kit.js';

// ---------- Building blocks ----------
export function part(parent, geo, p) {
  const m = new THREE.Mesh(geo, BLANK);
  m.userData.paint = p;
  parent.add(m);
  return m;
}

export function box(parent, p, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = part(parent, new THREE.BoxGeometry(w, h, d), p);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

// A side profile, points as [z, y] (z negative is forward), extruded to a width
// and centered on x.
export function slab(parent, p, pts, width, { bevel = 0.03, x = 0 } = {}) {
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
export function plate(parent, p, pts, thick, x, y, z, rx = 0, ry = 0, rz = 0) {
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
export function outline(m, p, angle = 25) {
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, angle), BLANK);
  l.userData.paint = p;
  m.add(l);
  return m;
}

// A rod between two points; r2 lets it taper.
export function tube(parent, p, a, b, r = 0.03, sides = 5, r2 = r) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const len = d.length();
  const m = part(parent, new THREE.CylinderGeometry(r2, r, len, sides), p);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}

// A box stretched between two points, for arms, legs and flat struts.
export function limb(parent, p, a, b, w, t = w) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const m = part(parent, new THREE.BoxGeometry(w, d.length(), t), p);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}

// Part of a hoop standing in the bike's side plane, centred on (y, z). Angles run
// from 0 (pointing forward) through π/2 (up) to π (back).
export function arc(parent, p, R, thick, y, z, from, to, { x = 0, segs = 10, sides = 4 } = {}) {
  const m = part(parent, new THREE.TorusGeometry(R, thick, sides, segs, to - from), p);
  m.position.set(x, y, z);
  m.rotation.set(0, Math.PI / 2, from);
  return m;
}

// A thin fin cut from a side profile ([z, y] from its root), canted outward from
// upright and splayed away from the centre line. sx picks the side it leans to.
export function fin(parent, p, pts, thick, root, sx, cant, splay = 0) {
  const g = new THREE.Group();
  g.position.set(...root);
  g.rotation.set(0, sx * splay, -sx * cant);
  parent.add(g);
  return slab(g, p, pts, thick, { bevel: 0 });
}

// A flat ring: axis 'x' faces sideways (sx picks the side), 'y' faces up, 'z' faces back.
export function ring(parent, p, r0, r1, x, y, z, axis = 'x', sx = 1, segs = 20) {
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

export function glow(parent, color, size, x, y, z, opacity = 0.8) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.scale.set(size, size, 1);
  s.position.set(x, y, z);
  parent.add(s);
  return s;
}

export const mirror = (fn) => { fn(-1); fn(1); };

// A group that flips whatever is built in it to the left side when sx is -1, so a
// shaped part only has to be described once, for the right.
export function side(parent, sx) {
  const g = new THREE.Group();
  g.scale.x = sx;
  parent.add(g);
  return g;
}

// A racing number on a flank, built from seven little bars. sx is the side it is on.
const DIGITS = ['', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg'];
export function digit(parent, p, n, size, sx, x, y, z) {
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

export function wheel(k, machine, { r, z, w, style, x = 0, twin = 0 }) {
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

// ---------- Shaped limbs and spikes ----------
// A stretch of limb: a group that sits at `a` with its own y running on to `b`.
// `f` says which way along the group's z the joint bends outward (the kneecap side
// of a leg, the elbow side of an arm), so armour can be put on the right face.
export function seg(parent, a, b, out) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
  const g = new THREE.Group();
  const len = d.length();
  g.position.copy(A);
  g.quaternion.setFromUnitVectors(UP, d.normalize());
  parent.add(g);
  const z = new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion);
  return { g, len, f: z.dot(new THREE.Vector3(...out)) < 0 ? -1 : 1 };
}

// A box that tapers along y: w0 × t0 at its foot, w1 × t1 at its top, `len` tall,
// its foot at (x, y, z).
export function tbox(parent, p, w0, t0, w1, t1, len, x = 0, y = 0, z = 0) {
  const geo = new THREE.BoxGeometry(1, len, 1), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const top = pos.getY(i) > 0;
    pos.setXYZ(i, pos.getX(i) * (top ? w1 : w0), pos.getY(i), pos.getZ(i) * (top ? t1 : t0));
  }
  const m = part(parent, geo, p);
  m.position.set(x, y + len / 2, z);
  return m;
}

// A faceted ball, stretched to sx × sy × sz.
export function ball(parent, p, r, x, y, z, sx = 1, sy = 1, sz = 1, detail = 1) {
  const m = part(parent, new THREE.IcosahedronGeometry(r, detail), p);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}

// A spike standing at (x, y, z), then tipped by the rotation given.
export function spike(parent, p, r, h, x, y, z, rx = 0, ry = 0, rz = 0, sides = 4) {
  const m = part(parent, new THREE.ConeGeometry(r, h, sides), p);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}
