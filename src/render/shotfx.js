// What the forward shot looks like: a muzzle flash on the bike that fired, a dart with fire
// behind it that streaks up the track and leaves a ribbon of light, a burst where it lands,
// and a pair of heavy cuffs full of lightning round the rider it slowed. Everything is made
// once and reused: one draw for each sort of thing, however many there are.
import * as THREE from 'three';
import { basisAt } from './world.js';
import { FX, PICKUPS } from '../config.js';
import { POWERUP_LOOKS } from './powerups.js';
import { Batch, energy, solid } from './pickups/surfaces.js';
import { boltShape, cuffShape } from './pickups/shapes.js';
import { Light, LINE, boltLight, burstLight, cageLight } from './pickups/glow.js';

export const SHOT_COLOR = POWERUP_LOOKS.shot.color;
const BOLTS = 12, BURSTS = 8, CAGES = 8, HOOPS = 3;
const ink = (color, hot) => ({ color: new THREE.Color(color), hot: new THREE.Color(hot) });
const INKS = {
  shot: ink(SHOT_COLOR, POWERUP_LOOKS.shot.hot),
  blocked: ink(POWERUP_LOOKS.shield.color, POWERUP_LOOKS.shield.hot),
  wasted: ink('#8a8a9a', '#d8d8e4'),
  white: ink('#ffffff', '#ffffff'),
};
const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), turn = new THREE.Quaternion(), size = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3();
const mat = new THREE.Matrix4(), side = new THREE.Vector3(), along = new THREE.Vector3(), euler = new THREE.Euler(), Z = new THREE.Vector3(0, 0, 1);

export class ShotFx {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    const S = FX.SHOT, N = S.WAKE_POINTS;
    this.darts = new Batch(this.group, boltShape(POWERUP_LOOKS.shot), solid(), BOLTS);
    this.fires = new Batch(this.group, boltLight(), energy(), BOLTS);
    this.hits = new Batch(this.group, burstLight(false), energy(), BURSTS, 2);
    this.cuffs = new Batch(this.group, cuffShape(S.CAGE), solid(), CAGES * 2);
    this.sparks = new Batch(this.group, cageLight(S.CAGE), energy(), CAGES * HOOPS);
    this.batches = [this.darts, this.fires, this.hits, this.cuffs, this.sparks];

    // The ribbons: two crossed bands down the last few places each bolt has been, all bolts
    // in one mesh. Built flat once; only the corners move.
    const l = new Light();
    for (let i = 0; i < BOLTS * 2 * (N - 1); i++) {
      const k = i % (N - 1), a = 1 - k / (N - 1), b = 1 - (k + 1) / (N - 1);
      l.quad([[0, 0, 0, -1, 0, a * a], [0, 0, 0, 1, 0, a * a], [0, 0, 0, 1, 0, b * b], [0, 0, 0, -1, 0, b * b]], { kind: LINE, hot: 0.55, hide: 0.25 });
    }
    const geo = l.build();
    geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    this.wake = new Batch(this.group, geo, energy(), 1);

    this.bolts = Array.from({ length: BOLTS }, () => ({ id: null, live: false, n: 0, pts: new Float32Array(N * 3), side: new Float32Array(N * 3), up: new Float32Array(N * 3) }));
    this.bursts = Array.from({ length: BURSTS }, () => ({ at: new THREE.Matrix4(), ink: INKS.shot, life: 1, len: 1, big: 1, glow: 1, bike: null }));
    this.nextBurst = 0;
  }

  // Where something is, `lift` meters off the deck, into `pos` and `quat`.
  place(race, s, th, h, lift) {
    const n = basisAt(race.track, s, th, h, pos, quat);
    pos.addScaledVector(up.set(n[0], n[1], n[2]), lift);
  }

  // It stays with the bike, or the chase camera would fly straight through it.
  burst(b, look, big, len, glow = 1) {
    if (!b) return;
    const r = this.bursts[this.nextBurst++ % BURSTS];
    r.bike = b; r.big = big; r.glow = glow;
    r.ink = look; r.life = 0; r.len = len;
  }
  fired(race, b, wasted) { this.burst(b, wasted ? INKS.wasted : INKS.shot, wasted ? 0.45 : 0.6, 0.32, 0.8); }
  hit(race, b, blocked) { this.burst(b, blocked ? INKS.blocked : INKS.shot, blocked ? 1.1 : 1.15, 0.5, blocked ? 0.6 : 1); }

  update(race, dt, time) {
    const S = FX.SHOT;
    for (const x of this.batches) x.begin();
    // Bolts: match each live shot to a pooled bolt by id.
    for (const bl of this.bolts) bl.live = false;
    for (const sh of race.shots) {
      let bl = null, free = null;
      for (const x of this.bolts) { if (x.id === sh.id) { bl = x; break; } if (x.id === null) free ??= x; }
      if (!bl) {
        if (!free) continue;
        bl = free; bl.id = sh.id; bl.n = 0;
      }
      bl.live = true;
      this.place(race, sh.s, sh.th, 0, S.HEIGHT);
      this.push(bl);
      mat.compose(pos, quat, size.setScalar(1));
      this.fires.add(mat, INKS.shot, 0.9 + 0.2 * Math.sin(time * 40), 0, 0, (sh.id * 0.37) % 1);
      turn.setFromAxisAngle(Z, time * S.SPIN);
      this.darts.add(mat.compose(pos, quat.multiply(turn), size), INKS.white);
    }
    let any = false;
    for (const bl of this.bolts) { if (!bl.live) { bl.id = null; bl.n = 0; } else any = true; }
    this.drawWake(any);

    for (const r of this.bursts) {
      if (r.life >= r.len) continue;
      if (r.bike.alive) {
        this.place(race, r.bike.s, r.bike.th, r.bike.h, r.bike.hop || 0);
        r.at.compose(pos, quat, size.setScalar(r.big));
      }
      this.hits.add(r.at, r.ink, r.glow, r.life / r.len, 0, 0.3);
      r.life += dt;
    }

    // Cuffs on every slowed rider, tightening as they lock on and thinning out as the slow
    // runs down.
    let n = 0;
    for (const b of race.bikes) {
      if (!b.alive || !(b.slow > 0) || n >= CAGES) continue;
      const k = Math.min(1, b.slow / 0.35), since = Math.max(0, PICKUPS.SLOW_TIME - b.slow), snap = 1 + 0.9 * Math.max(0, 1 - since / 0.18) ** 2;
      this.place(race, b.s, b.th, b.h, 0.85 + (b.hop || 0));
      for (let i = 0; i < 2; i++) {
        // Two cuffs turning against each other, with a shiver.
        const sign = i ? -1 : 1, shake = Math.sin(time * 47 + i * 2) * 0.035;
        turn.setFromEuler(euler.set(Math.PI / 2 + sign * 0.42 + shake, shake, sign * time * S.CUFF_SPIN));
        this.cuffs.add(mat.compose(pos, turn.premultiply(quat), size.setScalar(snap * (0.55 + 0.45 * k))), INKS.shot);
      }
      for (let i = 0; i < HOOPS; i++) {
        turn.setFromEuler(euler.set(time * (1.6 + i) + i * 2.1, time * (2.6 - i * 0.7) + i, 0));
        this.sparks.add(mat.compose(pos, turn.premultiply(quat), size.setScalar(snap * 0.94)), INKS.shot, k, 0, 0, (n * 0.31 + i * 0.23) % 1);
      }
      n++;
    }
    for (const x of this.batches) x.end();
  }

  // Add a bolt's newest place (`pos`, `quat`) to the front of its ribbon.
  push(bl) {
    const N = FX.SHOT.WAKE_POINTS;
    const end = (N - 1) * 3;
    bl.pts.copyWithin(3, 0, end); bl.side.copyWithin(3, 0, end); bl.up.copyWithin(3, 0, end);
    pos.toArray(bl.pts, 0);
    side.set(1, 0, 0).applyQuaternion(quat).toArray(bl.side, 0);
    along.set(0, 1, 0).applyQuaternion(quat).toArray(bl.up, 0);
    bl.n = Math.min(N, bl.n + 1);
  }

  drawWake(any) {
    this.wake.begin();
    if (any) {
      const attr = this.wake.mesh.geometry.attributes.position, out = attr.array, N = FX.SHOT.WAKE_POINTS, w = FX.SHOT.WAKE;
      let v = 0;
      for (const bl of this.bolts) for (let band = 0; band < 2; band++) {
        const out3 = band ? bl.up : bl.side;
        for (let k = 0; k < N - 1; k++) {
          const a = Math.min(k, bl.n - 1) * 3, b = Math.min(k + 1, bl.n - 1) * 3;
          // Corners in the order Light.quad lays them down: 0 1 2, 0 2 3.
          for (let c = 0; c < 6; c++) {
            const q = c === 0 || c === 3 ? 0 : c === 1 ? 1 : c === 2 || c === 4 ? 2 : 3;
            const at = q < 2 ? a : b, s = (q === 0 || q === 3 ? -1 : 1) * w * (1 - (q < 2 ? k : k + 1) / N);
            if (bl.live) { out[v] = bl.pts[at] + out3[at] * s; out[v + 1] = bl.pts[at + 1] + out3[at + 1] * s; out[v + 2] = bl.pts[at + 2] + out3[at + 2] * s; }
            else out[v] = out[v + 1] = out[v + 2] = 0;
            v += 3;
          }
        }
      }
      attr.needsUpdate = true;
      this.wake.add(mat.identity(), INKS.shot, 1.2);
    }
    this.wake.end();
  }
}
