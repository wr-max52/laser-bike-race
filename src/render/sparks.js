// Sparks: bright streaks that fly, arc back to the deck, bounce and go out. A bike throws a
// burst where it rubs something. A burning wall (looks.js) throws a stream of embers, which
// are smaller and rise on the heat until they burn out.
// The race and the shop turntable both use it. They come out of the shared pool of soft
// particles (particles.js), so they add no draw of their own. Looks only.
import * as THREE from 'three';
import { FX } from '../config.js';
import { Particles } from './particles.js';

const hot = new THREE.Color(FX.SPARKS.HOT), cool = new THREE.Color(FX.SPARKS.COOL), core = new THREE.Color(FX.SPARKS.CORE);
const across = new THREE.Vector3(), first = new THREE.Color();

export class Sparks {
  // `soft` is the pool to throw into. Without one it makes its own of `count`, and runs it.
  constructor(group, count = FX.SOFT.POOL, soft = null) {
    this.own = !soft;
    this.soft = soft || new Particles(group, count);
    this.points = { material: { size: FX.SPARKS.SIZE } }; // how thick they are, for whoever wants another size
    this.owed = new Map(); // who is throwing -> the fraction of a spark not yet thrown
  }

  // Throw sparks for `dt` seconds from a bike. `at` is the foot of its wall just behind
  // it, `up` points off the deck and `back` points behind the bike (both unit vectors),
  // and `drift` is how fast the sparks leave backwards: nothing in a race, where the bike
  // rides away from them, and a few meters per second on the turntable, where it stands.
  // A style with TIGHT set keeps its sparks close to that speed, for a burst that travels with a bike.
  // One with FIRE set (a burning wall's) throws embers: smaller, of mixed sizes, rising and burning out.
  emit(key, dt, at, up, back, drift = 0, scale = 1, k = FX.SPARKS) {
    const S = FX.SPARKS, F = k.FIRE, drawn = this.points.material.size / S.SIZE, size = drawn * (k.SIZE || S.SIZE);
    let owed = (this.owed.get(key) || 0) + k.RATE * dt;
    across.crossVectors(up, back); // sideways is across both of the directions given
    for (; owed >= 1; owed--) {
      const h = Math.random() * k.HEIGHT * scale, b = Math.random() * k.SPREAD * scale;
      const rise = (k.RISE[0] + Math.random() * (k.RISE[1] - k.RISE[0])) * scale;
      const out = (Math.random() - 0.5) * k.SIDE * scale, away = drift * (k.TIGHT ? 0.9 + Math.random() * 0.15 : 0.6 + Math.random() * 0.8);
      const p = this.soft.take();
      p.x = at.x + up.x * h + back.x * b; p.y = at.y + up.y * h + back.y * b; p.z = at.z + up.z * h + back.z * b;
      p.vx = up.x * rise + back.x * away + across.x * out;
      p.vy = up.y * rise + back.y * away + across.y * out;
      p.vz = up.z * rise + back.z * away + across.z * out;
      p.up = up; p.across = across; p.height = h;
      p.drag = k.TIGHT ? 0.8 : S.DRAG * 0.6;
      if (F) {
        // An ember: most are small. The heat carries it up, and it shrinks as it burns out.
        const big = Math.random();
        p.life = F.LIFE[0] + Math.random() * (F.LIFE[1] - F.LIFE[0]);
        p.fall = -F.LIFT * scale;
        p.r0 = drawn * (F.SIZE[0] + (F.SIZE[1] - F.SIZE[0]) * big * big); p.r1 = p.r0 * F.END;
        p.tail = F.TAIL;
        // White-hot for an instant, then yellow, then red.
        this.soft.put(Particles.paint(p, first.copy(hot).lerp(core, Math.random() * F.WHITE), F.GLOW, cool, F.GLOW * 0.5));
        continue;
      }
      p.life = k.LIFE[0] + Math.random() * (k.LIFE[1] - k.LIFE[0]);
      p.fall = (k.FALL || S.FALL) * scale;
      p.r0 = size * (0.7 + Math.random() * 0.7); p.r1 = size * 0.5;
      // A burst that rides along with a bike streaks by how it moves against the bike, not the road.
      p.tail = k.TAIL || S.TAIL;
      // A spark starts yellow-hot, cools to red and fades.
      this.soft.put(Particles.paint(p, hot, S.GLOW, cool, S.GLOW * 0.7));
    }
    this.owed.set(key, owed);
  }

  update(dt) { if (this.own) this.soft.update(dt); }
}
