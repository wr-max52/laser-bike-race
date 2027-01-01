// What slipstream looks like. All of it grows with the gain, so the player can feel
// "near" from "close" without a meter:
//  - electricity jumping between each slipstreaming bike and the wall it is riding: one faint
//    arc from the moment the bike is in range, up to three as the gain builds, each with
//    side branches, white-hot once it is locked in, with a flash on the bike at both of
//    those moments,
//  - a glow on the bike in the wall's color,
//  - the air streaking past the camera for the bike on screen.
// The arcs and glows are one draw together (bolts.js) and the air is another.
import * as THREE from 'three';
import { basisAt } from './world.js';
import { FX, SLIP, TRAIL } from '../config.js';
import { Bolts } from './bolts.js';

const V = FX.SLIP_ARC;
// Where along the bike each of its arcs leaves, meters ahead of its middle.
const ARC_AT = [0, 0.9, -0.9];

const ARCS = 8, STEPS = 9, BRANCHES = 3, TWIG = 3, LINES = 30;
const pos = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), on = new THREE.Vector3();
const p = new THREE.Vector3(), q = new THREE.Vector3(), way = new THREE.Vector3();
const WHITE = new THREE.Color('#ffffff'), color = new THREE.Color();
const rnd = () => Math.random() * 2 - 1;

export class SlipFx {
  // `flat` is for Open Street: bikes and walls are at (x, z) on flat ground, not on a
  // track, and `range` is how far off a wall its slipstream starts there.
  constructor(scene, camera, { flat = false, range = SLIP.RANGE } = {}) {
    this.flat = flat;
    this.range = range;
    this.bolts = new Bolts(scene, ARCS * (STEPS + BRANCHES * TWIG + 3));
    this.arcs = [];
    for (let i = 0; i < ARCS; i++) this.arcs.push({ left: 0, lit: 1, foot: 0.5, bend: new Float32Array((STEPS + 1) * 2), twigs: new Float32Array(BRANCHES * TWIG * 3), from: new Uint8Array(BRANCHES) });
    // Streaks of air live in front of the camera and stream toward it.
    this.air = new Bolts(camera, LINES, { onTop: true });
    this.streaks = [];
    for (let i = 0; i < LINES; i++) this.streaks.push(this.fresh({}, true));
    this.color = new THREE.Color();
    this.wind = 0;
    this.owner = new THREE.Color();
    this.state = new Map();   // bike id -> { near, full, pulse, big }
  }

  // A streak starts far ahead, off to one side, and rushes back past the camera.
  fresh(s, anywhere) {
    const ang = Math.random() * Math.PI * 2, rad = 1.5 + Math.random() * 2.4;
    s.x = Math.cos(ang) * rad * 1.5; s.y = Math.sin(ang) * rad;
    s.z = anywhere ? -2 - Math.random() * 30 : -32;
    s.len = 3 + Math.random() * 5;
    s.gain = 0.3 + 0.7 * Math.random() ** 2;
    return s;
  }

  // Pick a new crooked path for an arc: the middle strays, then the middles of the halves, and so on.
  reroll(arc) {
    const { bend, twigs } = arc;
    bend.fill(0);
    for (let k = 0; k < 2; k++) for (let i = 1; i < STEPS; i++) {
      const u = i / STEPS;
      // A wide sway, and jagged corners on top of it.
      bend[i * 2 + k] = Math.sin(u * Math.PI) * (arc.sway = i === 1 ? rnd() * 0.7 : arc.sway) + rnd() * 0.42;
    }
    for (let t = 0; t < BRANCHES; t++) {
      arc.from[t] = 1 + Math.floor(Math.random() * (STEPS - 2));
      const x = rnd(), y = rnd(), z = 0.3 + Math.random() * 0.7;
      for (let i = 0; i < TWIG; i++) { const o = (t * TWIG + i) * 3; twigs[o] = x + rnd() * 0.7; twigs[o + 1] = y + rnd() * 0.7; twigs[o + 2] = z; }
    }
    arc.foot = 0.35 + Math.random() * 0.95;
    arc.left = V.HOLD[0] + Math.random() * (V.HOLD[1] - V.HOLD[0]);
  }

  update(race, dt, view, followId) {
    let k = 0;
    let followed = 0;
    this.bolts.begin();
    for (const bike of race.bikes) {
      if (bike.id === followId && bike.alive) { followed = bike.slip; this.color.set(race.bikes.find((o) => o.id === bike.wallOf)?.color || '#ffffff'); }
      let st = this.state.get(bike.id);
      if (!st) this.state.set(bike.id, st = { near: false, full: false, pulse: 99, big: false });
      // In range: a wall is within reach, whatever the gain has built to yet.
      const near = bike.alive && !bike.air && bike.wallOf !== null && bike.wallDist < this.range;
      const reach = near ? (this.range - bike.wallDist) / (this.range - TRAIL.HALF_WIDTH) : 0;
      // Two moments get a flash on the bike: entering range, and the gain locking in.
      if (near && !st.near) { st.pulse = 0; st.big = false; }
      if (bike.slip > V.FULL && !st.full) { st.full = true; st.pulse = 0; st.big = true; }
      else if (bike.slip < V.FULL - 0.15) st.full = false;
      st.near = near;
      st.pulse += dt;
      if (!bike.alive || bike.wallOf === null || (!near && bike.slip < 0.03)) continue;
      const at = (view && view.get(bike.id)) || bike;
      const owner = race.bikes.find((o) => o.id === bike.wallOf);
      // How strongly it shows: a little for being in range at all, the rest from the gain.
      const vis = Math.min(1, V.FAR * reach + (1 - V.FAR) * bike.slip);
      const count = 1 + (bike.slip > V.SECOND ? 1 : 0) + (bike.slip > V.THIRD ? 1 : 0);
      color.set(owner ? owner.color : '#ffffff');
      for (let c = 0; c < count && k < ARCS; c++) {
        const arc = this.arcs[k++];
        // The arc flickers; the closer to the wall, the more it holds.
        if ((arc.left -= dt) <= 0) { this.reroll(arc); arc.lit = Math.random() < 0.4 + vis * 0.6 ? 0.75 + Math.random() * 0.5 : 0.12; }
        // From the bike's flank to the wall beside it, a little above the deck.
        if (this.flat) {
          // On a street: the same arcs, with the wall's end of each moved along the wall
          // as far as the bike's end is along the bike.
          const fx = Math.cos(at.a) * ARC_AT[c], fz = Math.sin(at.a) * ARC_AT[c];
          up.set(0, 1, 0);
          b.set(bike.wallX + fx, arc.foot, bike.wallZ + fz);
          a.set(at.x + fx, (at.hop || 0) + 0.7, at.z + fz);
        } else {
          let u = basisAt(race.track, at.s + ARC_AT[c], bike.wallX / race.R, 0, pos, null);
          b.copy(pos).addScaledVector(n.set(u[0], u[1], u[2]), arc.foot);
          u = basisAt(race.track, at.s + ARC_AT[c], at.th, 0, pos, null);
          up.set(u[0], u[1], u[2]);
          a.copy(pos).addScaledVector(up, 0.7);
        }
        this.strike(arc, vis, st.full ? 1 : 0.55 + 0.35 * vis);
        // The glow on the bike belongs to its first arc, and carries the flash.
        if (c > 0) continue;
        const flash = Math.max(0, 1 - st.pulse / V.PULSE) ** 2, [fo, fs] = st.big ? V.PULSE_FULL : V.PULSE_IN;
        const g = (0.25 + 0.75 * vis + flash * fo * 3) * V.GLOW, size = 0.6 + 0.7 * vis + flash * fs * 0.4;
        this.bolts.glow(a.x, a.y, a.z, size, color.r * g, color.g * g, color.b * g);
      }
    }
    this.bolts.end();

    // The air past the camera for the bike on screen: faster and clearer with the gain.
    this.wind += (followed - this.wind) * Math.min(1, dt * 6);
    this.air.begin();
    if (this.wind > 0.04) {
      color.copy(this.color).lerp(WHITE, 0.6);
      const speed = 50 + 90 * followed;
      for (const s of this.streaks) {
        s.z += speed * dt;
        if (s.z - s.len > 0) this.fresh(s, false);
        const len = s.len * (0.6 + followed), g = V.AIR * this.wind * s.gain * Math.min(1, (32 + s.z) / 8);
        if (g > 0) this.air.line(s.x, s.y, s.z, s.x, s.y, s.z - len, 0.03 + 0.03 * this.wind, color.r * g, color.g * g, color.b * g, 0, 1);
      }
    }
    this.air.end();
  }

  // Draw one arc from `a` on the bike to `b` on the wall.
  strike(arc, vis, white) {
    way.subVectors(b, a);
    const len = way.length(), stray = len * V.WANDER, B = this.bolts;
    // It strays off the deck and along the track, never into either.
    side.crossVectors(way, up).normalize();
    on.crossVectors(side, way).normalize();
    const g = (0.35 + 1.1 * vis) * arc.lit, w = V.WIDTH * (0.55 + 0.6 * vis), r = color.r * g, gr = color.g * g, bl = color.b * g;
    p.copy(a);
    for (let i = 1; i <= STEPS; i++) {
      q.lerpVectors(a, b, i / STEPS).addScaledVector(side, arc.bend[i * 2] * stray).addScaledVector(on, arc.bend[i * 2 + 1] * stray * 0.7);
      B.line(p.x, p.y, p.z, q.x, q.y, q.z, w, r, gr, bl, white);
      p.copy(q);
    }
    // Where it bites into the wall.
    B.glow(b.x, b.y, b.z, 0.3 + 0.35 * vis, r * 0.9, gr * 0.9, bl * 0.9, white);
    // Side branches, thinner and dimmer, that die out in the air.
    const twigs = 1 + Math.round(vis * (BRANCHES - 1));
    for (let t = 0; t < twigs; t++) {
      const i = arc.from[t];
      p.lerpVectors(a, b, i / STEPS).addScaledVector(side, arc.bend[i * 2] * stray).addScaledVector(on, arc.bend[i * 2 + 1] * stray * 0.7);
      for (let j = 0; j < TWIG; j++) {
        const o = (t * TWIG + j) * 3, step = Math.min(0.5, len * 0.12) * (1 - j * 0.2), dim = 0.6 * (1 - j / TWIG);
        q.copy(p).addScaledVector(side, arc.twigs[o] * step).addScaledVector(on, arc.twigs[o + 1] * step).addScaledVector(way, (arc.twigs[o + 2] * step) / len);
        B.line(p.x, p.y, p.z, q.x, q.y, q.z, w * 0.6, r * dim, gr * dim, bl * dim, white * 0.8);
        p.copy(q);
      }
    }
  }
}
