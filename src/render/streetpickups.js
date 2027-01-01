// Open Street's boosts and shields, drawn: the race's own pickup models, glass and light
// (powerups.js), stood on flat ground where the city's seed put them, and the bubble round a
// bike that carries a shield. Each kind of thing is one draw however many there are.
import * as THREE from 'three';
import { FX, STREET } from '../config.js';
import { once } from './textures.js';
import { Batch, CLOCK, energy, shell, solid } from './pickups/surfaces.js';
import { shellGeometry } from './pickups/shapes.js';
import { pickupLight } from './pickups/glow.js';
import { pickupShape, inkOf } from './powerups.js';
import { lying } from '../sim/street.js';

const KINDS = ['boost', 'shield'], WHITE = { color: new THREE.Color('#ffffff') };
const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), mat = new THREE.Matrix4(), lift = new THREE.Matrix4(), eye = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0), FLAT = new THREE.Quaternion();
const backOut = (t) => { const u = t - 1; return 1 + 2.7 * u * u * u + 1.7 * u * u; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class StreetPickups {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
  }

  // `bikes` is how many riders there can be at once.
  build(bikes) {
    this.dispose();
    const group = (this.group = new THREE.Group()), many = 40;
    this.fine = {}; this.plain = {};
    for (const kind of KINDS) {
      this.fine[kind] = new Batch(group, pickupShape(kind, true), solid(), 6);
      this.plain[kind] = new Batch(group, pickupShape(kind, false), solid(), many);
    }
    this.light = new Batch(group, once('pu-pickup-light', pickupLight), energy(), many);
    this.glass = new Batch(group, once('pu-glass', () => shellGeometry(3)), shell(), many + bikes * 2 + 8, 1);
    this.batches = [...Object.values(this.fine), ...Object.values(this.plain), this.light, this.glass];
    this.back = new Map();  // pickup id -> seconds since it came back
    this.pops = [];         // the moment one is taken: { x, z, kind, age }
    this.worn = new Map();  // rider id -> { level, age }: the shield it carries
    this.scene.add(group);
  }

  // Somebody took one: `e` is the street's 'pickup' event.
  take(e) { this.pops.push({ x: e.x, z: e.z, kind: e.kind, age: 0 }); }

  // `seats` are the Riders' seats: where each bike is drawn.
  update(street, seats, camera, time, dt) {
    const P = FX.PICKUP, S = FX.SHIELD, far = STREET.PICKUPS.SEEN_WITHIN;
    CLOCK.value = time;
    for (const x of this.batches) x.begin();
    camera.getWorldDirection(eye);
    const cx = camera.position.x, cz = camera.position.z;
    const breathe = 1 - P.GLOW_PULSE * (0.5 + 0.5 * Math.sin(time * P.PULSE_SPEED));
    for (const p of street.pickups) {
      const dx = p.x - cx, dz = p.z - cz;
      if (Math.abs(dx) > far || Math.abs(dz) > far || !lying(street, p)) { this.back.delete(p.id); continue; }
      const gone = Math.hypot(dx, dz);
      if (gone > far || dx * eye.x + dz * eye.z < -P.BEHIND) continue;
      // One that has just come back pops up into place.
      const age = Math.min(9, (this.back.get(p.id) ?? (street.t - p.takenAt < STREET.PICKUPS.BACK_AFTER + 1 ? 0 : 9)) + dt);
      this.back.set(p.id, age);
      const ph = p.id * 1.618, ink = inkOf(p.kind, 1), t = Math.min(1, age / P.ARRIVE), arrive = Math.max(0.01, backOut(t));
      const grow = Math.min(P.FAR_MAX, Math.max(1, gone / P.FAR_FROM)), wide = 1 + (grow - 1) * P.FAR_GLOW;
      mat.compose(pos.set(p.x, 0, p.z), FLAT, size.setScalar(wide * (0.4 + 0.6 * arrive)));
      this.light.add(mat, ink, breathe * (1 + (1 - t) * P.ARRIVE_GLOW), 0, 0, ph % 1);
      // It faces whoever is looking, rocking, and every so often whips half way round.
      const beat = time / P.TWIRL_EVERY + ph, turns = Math.floor(beat), twirl = turns + smooth(1 - P.TWIRL_TIME / P.TWIRL_EVERY, 1, beat - turns);
      quat.setFromAxisAngle(Y, Math.atan2(-dx, -dz) + Math.sin(time * P.ROCK_SPEED + ph) * P.ROCK + (twirl % 2) * Math.PI + (1 - t) * 5);
      const high = P.HOVER + (grow - 1) * P.FAR_RISE + Math.sin(time * P.BOB_SPEED + ph) * P.BOB - (1 - arrive) * 1.2;
      mat.compose(pos.set(p.x, high, p.z), quat, size.setScalar(P.SIZE * grow * arrive * (1 + P.PULSE * Math.sin(time * P.PULSE_SPEED + ph))));
      const near = this.fine[p.kind];
      (gone < P.FINE_WITHIN && near.count < near.max ? near : this.plain[p.kind]).add(mat, WHITE);
      const clear = 1 - smooth(P.GLASS_GONE[0], P.GLASS_GONE[1], gone);
      if (clear > 0.02) this.glass.add(mat.scale(size.setScalar(P.ORB)), ink, clear, (1 - t) * 0.8, 0, 0);
    }
    // Taken: its glass swells and is gone.
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const o = this.pops[i], t = (o.age += dt) / 0.28;
      if (t >= 1) { this.pops.splice(i, 1); continue; }
      mat.compose(pos.set(o.x, P.HOVER, o.z), FLAT, size.setScalar(P.SIZE * P.ORB * (1 + t * 2.2)));
      this.glass.add(mat, inkOf(o.kind, 1), 1 - t, 1 - t, 0, 0);
    }
    // The bubble round a bike that carries a shield.
    for (const b of street.bikes) {
      let w = this.worn.get(b.id);
      if (!b.alive || b.shield <= 0) { if (w) this.worn.delete(b.id); continue; }
      if (!w) this.worn.set(b.id, (w = { level: 0, age: 0, pulse: 9 }));
      if (w.level !== b.shield) { w.level = b.shield; w.pulse = 0; }
      w.age += dt; w.pulse += dt;
      const root = seats[b.seat]?.model.root;
      if (!root) continue;
      const t = Math.min(1, w.age / S.POP), k = (0.3 + 0.7 * backOut(t)) * (1 + 0.012 * Math.sin(time * 6)) * (1 + (b.shield - 1) * S.LAYER_SIZE) * S.RADIUS;
      mat.compose(root.position, root.quaternion, size.set(1, 1, 1)).multiply(lift.makeTranslation(0, S.HEIGHT, 0)).scale(size.set(k, k, k * S.STRETCH));
      this.glass.add(mat, inkOf('shield', b.shield), 1, Math.max(0, 1 - t, 1 - w.pulse / S.LAYER_PULSE), 0, b.shield);
    }
    for (const [id] of this.worn) if (!street.bikes.some((b) => b.id === id)) this.worn.delete(id);
    for (const x of this.batches) x.end();
  }

  dispose() {
    if (!this.group) return;
    // The shapes and surfaces are shared with the races and kept; only the batches go.
    for (const x of this.batches) x.mesh.dispose();
    this.scene.remove(this.group);
    this.group = null;
  }
}
