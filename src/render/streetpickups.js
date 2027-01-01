// Open Street's boosts and shields, drawn: the race's own pickup models, glass and light
// (powerups.js), stood on flat ground where the city's seed put them. Everything a bike wears
// or throws off is the race's too, drawn by the same PowerupFx: the burst as one is taken, the
// shield's bubble, its shatter when it saves the rider and the flicker after, the boost's light.
// Each kind of thing is one draw however many there are.
import * as THREE from 'three';
import { FX, STREET } from '../config.js';
import { PowerupFx, inkOf } from './powerups.js';
import { lying } from '../sim/street.js';

const WHITE = { color: new THREE.Color('#ffffff') };
const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), mat = new THREE.Matrix4(), eye = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0), FLAT = new THREE.Quaternion();
const backOut = (t) => { const u = t - 1; return 1 + 2.7 * u * u * u + 1.7 * u * u; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class StreetPickups {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
  }

  // `seats` are the Riders' seats, one for every rider there can be at once: each has the
  // model its bike is drawn with.
  build(seats) {
    this.dispose();
    const group = (this.group = new THREE.Group());
    // To the race's effects a seat is a bike. Whoever rides in it now wears what it shows.
    const ids = seats.map((_, i) => 'seat' + i);
    this.kit = new PowerupFx(group, { bikes: ids.map((id) => ({ id })) }, new Map(ids.map((id, i) => [id, seats[i]])), this.scene, 40);
    this.worn = ids.map((id) => this.kit.bikes.get(id));
    this.back = new Map();  // pickup id -> seconds since it came back
    this.scene.add(group);
  }

  // Somebody took one: `e` is the street's 'pickup' event. The race's burst goes off on their
  // bike, in the color of the stack they have now, and the glass it came in flies apart.
  take(e, street) {
    const b = street.bikes.find((o) => o.id === e.id), fx = b && this.worn[b.seat];
    if (!fx) return;
    this.kit.burst(fx, e.kind, 1, e.level);
    fx.burstGlass = true;
  }

  // `seats` are the Riders' seats: where each bike is drawn.
  update(street, seats, camera, time, dt) {
    const P = FX.PICKUP, far = STREET.PICKUPS.SEEN_WITHIN, kit = this.kit;
    kit.begin(time);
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
      kit.light.add(mat, ink, breathe * (1 + (1 - t) * P.ARRIVE_GLOW), 0, 0, ph % 1);
      // It faces whoever is looking, rocking, and every so often whips half way round.
      const beat = time / P.TWIRL_EVERY + ph, turns = Math.floor(beat), twirl = turns + smooth(1 - P.TWIRL_TIME / P.TWIRL_EVERY, 1, beat - turns);
      quat.setFromAxisAngle(Y, Math.atan2(-dx, -dz) + Math.sin(time * P.ROCK_SPEED + ph) * P.ROCK + (twirl % 2) * Math.PI + (1 - t) * 5);
      const high = P.HOVER + (grow - 1) * P.FAR_RISE + Math.sin(time * P.BOB_SPEED + ph) * P.BOB - (1 - arrive) * 1.2;
      mat.compose(pos.set(p.x, high, p.z), quat, size.setScalar(P.SIZE * grow * arrive * (1 + P.PULSE * Math.sin(time * P.PULSE_SPEED + ph))));
      const near = kit.fine[p.kind];
      (gone < P.FINE_WITHIN && near.count < near.max ? near : kit.plain[p.kind]).add(mat, WHITE);
      const clear = 1 - smooth(P.GLASS_GONE[0], P.GLASS_GONE[1], gone);
      if (clear > 0.02) kit.glass.add(mat.scale(size.setScalar(P.ORB)), ink, clear, (1 - t) * 0.8, 0, 0);
    }
    // What each bike wears and throws off. A seat's new rider starts with none of the last one's.
    for (const b of street.bikes) {
      const fx = this.worn[b.seat];
      if (!fx) continue;
      if (fx.rider !== b.id) { fx.rider = b.id; kit.reset(fx); }
      if (b.alive) kit.updateBike(b, fx, time, dt);
    }
    if (kit.warm > 0) kit.warmUp();
    kit.end();
  }

  dispose() {
    if (!this.group) return;
    // The shapes and surfaces are shared with the races and kept; only the batches go.
    for (const x of this.kit.batches) x.mesh.dispose();
    this.scene.remove(this.group);
    this.group = null;
  }
}
