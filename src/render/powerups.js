// The power-up look kit: how each kind of pickup looks on the track, the moment it
// is taken, and while it is working on a bike. Looks only; the rules are in src/sim.
//
// To give a new kind a look, add one entry to POWERUP_LOOKS and one shape in
// pickups/shapes.js. Everything else (glass, holder, light, burst, splinters) is shared.
//
// Nothing here is a mesh of its own. Every kind of thing is one Batch: one draw, however
// many pickups or bikes show it, and no draw at all while nobody does.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FX, PICKUPS } from '../config.js';
import { basisAt } from './world.js';
import { once } from './textures.js';
import { Batch, CLOCK, energy, shell, solid } from './pickups/surfaces.js';
import { boostShape, holder, shellGeometry, shieldShape, shotShape, splinter } from './pickups/shapes.js';
import { boostLight, burstLight, pickupLight } from './pickups/glow.js';

// ---------- The table ----------
// One entry per pickup type (the `type` the simulation gives each pickup).
//   color, hot, deep   the glow colour, its white-hot and deep shades
//   metal    the colour of its bright metal, if it isn't steel
//   shape    builds the solid part: (look, fine) => geometry
//   burst    the pickup moment: `ring` is 'gate' (a hoop the bike punches through) or
//            'ground' (a ripple across the deck); shards fly `back` and `up` at `speed`
//   on       reads a bike and returns more than 0 while the power-up is working
//   level    optional: reads a bike and returns how many are stacked (0 when none).
//            Two and three stacked wear the shared colours in FX.TIERS.
//   active   which effect a bike wears while it is working: a key of ACTIVE below, or null
//   shatters true if the effect breaks apart (rather than fades) when it ends
//   grace    optional: more than 0 while the bike is still protected after a shatter
export const POWERUP_LOOKS = {
  boost: {
    color: '#00ffa8', hot: '#d8fff0', deep: '#00c98a',
    shape: boostShape,
    burst: { ring: 'gate', shards: 16, speed: 5, back: 30, up: 0 },
    on: (b) => b.boost,
    level: (b) => b.boostTier,
    active: 'flame',
  },
  shield: {
    color: '#ffd400', hot: '#fff6c8', deep: '#b06a00', metal: '#ffcf5a',
    shape: shieldShape,
    burst: { ring: 'ground', shards: 18, speed: 6, back: 6, up: 9 },
    on: (b) => b.shield,
    level: (b) => b.shield,
    active: 'bubble',
    shatters: true,
    grace: (b) => b.invuln,
  },
  shot: {
    color: '#ff2f4e', hot: '#ffe4e8', deep: '#a8102a',
    shape: shotShape,
    burst: { ring: 'gate', shards: 14, speed: 9, back: -34, up: 2 },
    on: () => 0,
    active: null,
  },
};
const KINDS = Object.keys(POWERUP_LOOKS);

const inks = ({ color, hot }) => ({ color: new THREE.Color(color), hot: new THREE.Color(hot) });
const INKS = Object.fromEntries(KINDS.map((k) => [k, inks(POWERUP_LOOKS[k])]));
const TIER_INKS = FX.TIERS.map((t) => t && inks(t));
const WHITE = { color: new THREE.Color('#ffffff') };
// The colours a kind wears at a stack level: its own for one (or none), FX.TIERS above that.
export const inkOf = (kind, level) => TIER_INKS[Math.min(TIER_INKS.length, Math.max(1, level)) - 1] || INKS[kind];

export const pickupShape = (kind, fine) => once(`pu-${kind}-${fine}`, () => {
  const look = POWERUP_LOOKS[kind];
  return fine ? mergeGeometries([look.shape(look, true), ...holder(look, FX.PICKUP.ORB)]) : look.shape(look, false);
});

const rnd = Math.random;
const backOut = (t) => { const u = t - 1; return 1 + 2.7 * u * u * u + 1.7 * u * u; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), turn = new THREE.Quaternion(), dir = new THREE.Vector3(), size = new THREE.Vector3();
const up = new THREE.Vector3(), eye = new THREE.Vector3(), mat = new THREE.Matrix4(), local = new THREE.Matrix4();
const X = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(), basis = new THREE.Matrix4();

// ---------- Effects a bike wears while a power-up is working ----------
// Each is called once a frame for each living bike. `st` is that bike's state for the kind:
//   on    is it working now      k     0..1, eased toward on
//   age   seconds since it began gone  seconds since it ended
//   level how many are stacked (the last count, while it fades out)
//   pulse seconds since the stack last grew or shrank
const ACTIVE = {
  flame(fx, kit, st, b, kind) {
    if (st.k < 0.02) return;
    const B = FX.BOOST, more = Math.max(1, st.level) - 1;
    // A higher tier burns longer and wider, in its own colour, and each new one kicks.
    const kick = Math.max(0, 1 - st.pulse / 0.35) + Math.max(0, 1 - st.age / 0.35);
    const wide = (1 + (rnd() - 0.5) * B.FLICKER * 0.4) * (1 + more * B.TIER_WIDTH);
    const long = st.k * (1 + (rnd() - 0.5) * B.FLICKER) * (1 + more * B.TIER_LENGTH + kick * 0.35);
    kit.boost.add(local.copy(fx.at).scale(size.set(wide, wide, long)), inkOf(kind, st.level), Math.min(1, st.k * 1.3) * (1 + kick * 0.5), 0, 0, fx.seed);
  },
  bubble(fx, kit, st, b, kind, time) {
    const S = FX.SHIELD, look = POWERUP_LOOKS[kind];
    const place = (k) => local.copy(fx.at).multiply(basis.makeTranslation(0, S.HEIGHT, 0)).scale(size.set(k, k, k * S.STRETCH).multiplyScalar(S.RADIUS));
    // The layer that was just lost flies apart, tile by tile, whatever is left under it.
    if (fx.breakAge < S.SHATTER_TIME) {
      const t = fx.breakAge / S.SHATTER_TIME;
      kit.glass.add(place(1 + (fx.breakLevel - 1) * S.LAYER_SIZE), inkOf(kind, fx.breakLevel), 1 - t * t * t, 1 - t, 0.02 + 0.98 * t, fx.breakLevel);
    }
    if (st.on) {
      // Swells into place with a little overshoot and a flash; more layers make it larger,
      // in the next colour, with a flash as each comes or goes.
      const t = Math.min(1, st.age / S.POP);
      const k = (0.3 + 0.7 * backOut(t)) * (1 + 0.012 * Math.sin(time * 6)) * (1 + (st.level - 1) * S.LAYER_SIZE);
      kit.glass.add(place(k), inkOf(kind, st.level), 1, Math.max(0, 1 - t, 1 - st.pulse / S.LAYER_PULSE), 0, st.level);
    } else if (fx.breakAge >= S.SHATTER_TIME * 0.6 && look.grace(b) > 0) {
      // A flickering ghost of it while the rider is still safe.
      kit.glass.add(place(1), inkOf(kind, 1), 0.2 + 0.25 * Math.abs(Math.sin(time * S.GRACE_FLICKER)), 0, 0, 1);
    }
  },
};

export class PowerupFx {
  // `bikes` is the Actors map of bike id -> { model }. `many` is the most pickups drawn at once.
  // Open Street uses this too (streetpickups.js): there a "bike" is a seat, it draws the
  // pickups itself on flat ground, and calls begin, updateBike and end in place of update.
  constructor(group, race, bikes, scene, many = 28) {
    this.scene = scene;
    this.camera = null;
    this.frame = 0;
    this.pickups = new Map(); // pickup id -> its node, a plain record of where it is
    this.spare = [];          // nodes waiting to be used again
    const n = race.bikes.length;
    this.fine = {}; this.plain = {};
    for (const kind of KINDS) {
      this.fine[kind] = new Batch(group, pickupShape(kind, true), solid(), 8);
      this.plain[kind] = new Batch(group, pickupShape(kind, false), solid(), many);
    }
    // See-through things: light, then the glass over it (pickups' and bikes' together).
    this.light = new Batch(group, once('pu-pickup-light', pickupLight), energy(), many);
    this.glass = new Batch(group, once('pu-glass', () => shellGeometry(3)), shell(), many + n * 3, 1);
    this.boost = new Batch(group, once('pu-boost', boostLight), energy(), n);
    this.bursts = {
      gate: new Batch(group, once('pu-burst-gate', () => burstLight(false)), energy(), n, 2),
      ground: new Batch(group, once('pu-burst-ground', () => burstLight(true)), energy(), n, 2),
    };
    this.shards = new Batch(group, once('pu-splinter', splinter), solid(), n * FX.BURST.SHARDS);
    this.batches = [...Object.values(this.fine), ...Object.values(this.plain), this.light, this.glass, this.boost, ...Object.values(this.bursts), this.shards];

    this.bikes = new Map();
    for (const b of race.bikes) {
      const N = FX.BURST.SHARDS, fx = { root: bikes.get(b.id).model.root, at: new THREE.Matrix4(), seed: (b.id.length * 0.37 + this.bikes.size * 0.61) % 1, state: {} };
      this.reset(fx);
      // Per shard: where it is, its speed, its size, and the axis it tumbles about.
      fx.sc = new Float32Array(N * 3); fx.sv = new Float32Array(N * 3); fx.ss = new Float32Array(N);
      fx.sa = Array.from({ length: N }, () => new THREE.Vector4());
      this.bikes.set(b.id, fx);
    }
    this.warm = 3;
  }

  // A bike with nothing working on it and nothing in the air round it.
  reset(fx) {
    for (const kind of KINDS) fx.state[kind] = { on: false, k: 0, age: 0, gone: 99, level: 0, pulse: 99 };
    fx.burstAge = fx.breakAge = fx.shardAge = 99;
    fx.burstKind = 'boost'; fx.burstSize = 1; fx.burstInk = INKS.boost; fx.burstGlass = false;
    fx.breakLevel = 1;
    fx.shardN = 0; fx.shardTime = FX.BURST.SHARD_TIME; fx.shardInk = INKS.boost;
  }

  // Call once a frame, after the bikes have been placed.
  update(race, time, dt) {
    this.begin(time);
    this.updatePickups(race, time, dt);
    for (const b of race.bikes) {
      if (b.alive) this.updateBike(b, this.bikes.get(b.id), time, dt);
    }
    if (this.warm > 0) this.warmUp();
    this.end();
  }

  // A frame starts: nothing is drawn yet, and every bike's effects are where the bike is.
  begin(time) {
    this.frame++;
    CLOCK.value = time;
    this.camera ??= this.scene.children.find((o) => o.isCamera) || null;
    for (const x of this.batches) x.begin();
    for (const fx of this.bikes.values()) fx.at.compose(fx.root.position, fx.root.quaternion, size.set(1, 1, 1));
  }
  end() { for (const x of this.batches) x.end(); }

  updateBike(b, fx, time, dt) {
    fx.breakAge += dt;
    for (const kind of KINDS) {
      const look = POWERUP_LOOKS[kind], st = fx.state[kind];
      if (!look.active) continue;
      const on = look.on(b) > 0, level = on && look.level ? look.level(b) : 0;
      if (on && !st.on) st.age = 0;
      if (!on && st.on) {
        st.gone = 0;
        if (look.shatters) this.shatter(fx, kind, st.level);
      }
      // The stack changed while it is still working. A layer lost breaks off in its own colour.
      if (on && st.on && level !== st.level) {
        st.pulse = 0;
        if (look.shatters && level < st.level) this.shatter(fx, kind, st.level);
      }
      st.on = on;
      if (on) st.level = level;
      st.k += ((on ? 1 : 0) - st.k) * Math.min(1, dt / FX.BOOST.FADE);
      ACTIVE[look.active](fx, this, st, b, kind, time);
      st.age += dt; st.gone += dt; st.pulse += dt;
    }
    this.updateBurst(fx, dt);
  }

  // For the first frames of a race everything is drawn once, too small to see, so the
  // graphics card has it all ready and the first pickup doesn't cause a hitch.
  warmUp() {
    this.warm--;
    mat.copy(this.bikes.values().next().value.at).scale(size.setScalar(1e-4));
    for (const x of this.batches) if (!x.count) x.add(mat, INKS.boost, 1, 0.5, 0, 1);
  }

  // Pickups on the track: add new ones, animate, and drop the ones that are gone.
  updatePickups(race, time, dt) {
    const P = FX.PICKUP, cam = this.camera;
    if (cam) cam.getWorldDirection(eye);
    const breathe = 1 - P.GLOW_PULSE * (0.5 + 0.5 * Math.sin(time * P.PULSE_SPEED));
    for (const p of race.pickups) {
      let node = this.pickups.get(p.id);
      if (!node) {
        node = this.spare.pop() || { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), up: new THREE.Vector3() };
        this.place(node, race, p);
        this.pickups.set(p.id, node);
      }
      node.seen = this.frame;
      node.age += dt;
      const gone = cam ? node.pos.distanceTo(cam.position) : 0;
      if (cam && dir.copy(node.pos).sub(cam.position).dot(eye) < -P.BEHIND) continue;
      const ph = node.phase, ink = INKS[p.type];
      // Pops up into place, spinning, in a burst of its own light.
      const t = Math.min(1, node.age / P.ARRIVE), arrive = Math.max(0.01, backOut(t));
      // Far away it is drawn larger, so the shape reads from up the track. By the
      // time a bike is close it is back to its true size.
      const grow = Math.min(P.FAR_MAX, Math.max(1, gone / P.FAR_FROM)), wide = 1 + (grow - 1) * P.FAR_GLOW;
      if (!node.float) {
        mat.compose(node.pos, node.quat, size.setScalar(wide * (0.4 + 0.6 * arrive)));
        this.light.add(mat, ink, breathe * (1 + (1 - t) * P.ARRIVE_GLOW), 0, 0, ph % 1);
      }
      const high = (node.float ? 0 : P.HOVER) + (grow - 1) * P.FAR_RISE + Math.sin(time * P.BOB_SPEED + ph) * P.BOB - (1 - arrive) * 1.2;
      // It keeps its face to the rider, rocking, and every so often whips half way round. The
      // two sides are the same, so it is only ever edge on for a moment.
      const beat = time / P.TWIRL_EVERY + ph, turns = Math.floor(beat);
      const twirl = turns + smooth(1 - P.TWIRL_TIME / P.TWIRL_EVERY, 1, beat - turns);
      turn.setFromAxisAngle(Y, Math.sin(time * P.ROCK_SPEED + ph) * P.ROCK + (twirl % 2) * Math.PI + (1 - t) * 5);
      const k = P.SIZE * grow * arrive * (1 + P.PULSE * Math.sin(time * P.PULSE_SPEED + ph));
      mat.compose(pos.copy(node.pos).addScaledVector(node.up, high), quat.copy(node.quat).multiply(turn), size.setScalar(k));
      const near = this.fine[p.type];
      (gone < P.FINE_WITHIN && near.count < near.max ? near : this.plain[p.type]).add(mat, WHITE);
      const clear = 1 - smooth(P.GLASS_GONE[0], P.GLASS_GONE[1], gone);
      if (clear > 0.02) this.glass.add(mat.scale(size.setScalar(P.ORB)), ink, clear, (1 - t) * 0.8, 0, 0);
    }
    for (const [id, node] of this.pickups) {
      if (node.seen === this.frame) continue;
      // It is gone. If a bike was on top of it, that bike took it.
      const taker = this.takerOf(race, node, dt);
      if (taker) {
        const level = POWERUP_LOOKS[node.kind].level, fx = this.bikes.get(taker.id);
        this.burst(fx, node.kind, 1, level ? level(taker) : 1);
        fx.burstGlass = true;
      }
      this.spare.push(node);
      this.pickups.delete(id);
    }
  }

  // The one place a pickup's spot on the track is worked out.
  place(node, race, p) {
    const n = basisAt(race.track, p.s, p.th, p.h || 0, node.pos, node.quat);
    node.up.set(n[0], n[1], n[2]);
    node.float = !!p.h;
    if (node.float) {
      // It hangs up the wall's line above the lip, where a jumping bike flies, standing on
      // its beam (see floatfx.js) and still facing back down the track.
      const { HOVER_LIP } = FX.PICKUP;
      node.pos.addScaledVector(node.up, HOVER_LIP);
      const foot = basisAt(race.track, p.s, p.th, 0, pos, null);
      pos.addScaledVector(X.set(foot[0], foot[1], foot[2]), HOVER_LIP);
      node.up.copy(node.pos).sub(pos).normalize();
      Z.set(0, 0, 1).applyQuaternion(node.quat);
      X.crossVectors(node.up, Z).normalize();
      node.quat.setFromRotationMatrix(basis.makeBasis(X, node.up, Z.crossVectors(X, node.up)));
    }
    node.kind = p.type;
    node.age = 0;
    node.s = p.s;
    node.th = p.th;
    node.phase = p.id * 0.37 + 0.1;
  }

  takerOf(race, node, dt) {
    let best = null, bestGap = Infinity;
    for (const b of race.bikes) {
      if (!b.alive) continue;
      const ds = b.s - node.s;
      const dx = Math.abs(b.th - node.th) * race.R;
      if (ds < -PICKUPS.RADIUS_S - 1 || ds > PICKUPS.RADIUS_S + 3 + b.v * dt * 2 || dx > PICKUPS.RADIUS_X + 1.5) continue;
      if (Math.abs(ds) < bestGap) { best = b; bestGap = Math.abs(ds); }
    }
    return best;
  }

  // The pickup moment.
  // `level` picks the colours: the stack the bike has now (or the layer that just broke).
  burst(fx, kind, big = 1, level = 1) {
    const o = POWERUP_LOOKS[kind].burst;
    fx.burstAge = 0;
    fx.burstKind = kind;
    fx.burstSize = big;
    fx.burstInk = inkOf(kind, level);
    fx.burstGlass = false;
    this.throwShards(fx, fx.burstInk, o.shards, 0.6, o.speed, o.back, o.up, FX.BURST.SHARD_SIZE, FX.BURST.SHARD_TIME);
  }

  // The power-up broke saving the rider: everything the bike has goes off at once.
  shatter(fx, kind, level = 1) {
    this.burst(fx, kind, FX.SHIELD.SHATTER_FLASH, level);
    const S = FX.SHIELD;
    fx.breakAge = 0;
    fx.breakLevel = level;
    this.throwShards(fx, inkOf(kind, level), FX.BURST.SHARDS, S.RADIUS * 0.9, S.SHATTER_SPEED, 5, 2, FX.BURST.SHARD_SIZE * S.SHATTER_SHARDS, FX.BURST.SHARD_TIME * 1.5);
  }

  throwShards(fx, ink, n, from, speed, back, rise, big, time) {
    n = Math.min(n, FX.BURST.SHARDS);
    for (let i = 0; i < n; i++) {
      dir.randomDirection();
      dir.y = Math.abs(dir.y); // nothing flies into the deck
      const j = i * 3, v = speed * (0.4 + rnd() * 0.9);
      fx.sc[j] = dir.x * from; fx.sc[j + 1] = FX.SHIELD.HEIGHT + dir.y * from; fx.sc[j + 2] = dir.z * from;
      fx.sv[j] = dir.x * v; fx.sv[j + 1] = dir.y * v + rise; fx.sv[j + 2] = dir.z * v + back * (0.5 + rnd());
      fx.ss[i] = big * (0.5 + rnd());
      dir.randomDirection();
      fx.sa[i].set(dir.x, dir.y, dir.z, (rnd() - 0.5) * 2 * FX.BURST.SHARD_SPIN);
    }
    fx.shardInk = ink;
    fx.shardN = n;
    fx.shardAge = 0;
    fx.shardTime = time;
  }

  updateBurst(fx, dt) {
    const B = FX.BURST;
    if (fx.burstAge < B.TIME) {
      const t = fx.burstAge / B.TIME;
      this.bursts[POWERUP_LOOKS[fx.burstKind].burst.ring].add(local.copy(fx.at).scale(size.setScalar(fx.burstSize)), fx.burstInk, 1, t, 0, fx.seed);
      if (fx.burstGlass && fx.burstAge < B.GLASS_TIME) {
        // The glass it came in bursts round the bike.
        const g = fx.burstAge / B.GLASS_TIME;
        local.copy(fx.at).multiply(basis.makeTranslation(0, 1, 0)).scale(size.setScalar(FX.PICKUP.ORB * FX.PICKUP.SIZE));
        this.glass.add(local, fx.burstInk, 1 - g * g, 1 - g, 0.05 + 0.95 * g, 0);
      }
      fx.burstAge += dt;
    }
    if (fx.shardAge < fx.shardTime) {
      const left = 1 - fx.shardAge / fx.shardTime, drag = Math.max(0, 1 - 2.2 * dt), { sc, sv, ss, sa } = fx;
      for (let i = 0; i < fx.shardN; i++) {
        const j = i * 3;
        quat.setFromAxisAngle(sa[i], sa[i].w * fx.shardAge);
        local.compose(pos.set(sc[j], sc[j + 1], sc[j + 2]), quat, size.setScalar(ss[i] * Math.sqrt(left)));
        this.shards.add(mat.multiplyMatrices(fx.at, local), fx.shardInk);
        sv[j] *= drag; sv[j + 1] *= drag;
        sc[j] += sv[j] * dt; sc[j + 1] += sv[j + 1] * dt; sc[j + 2] += sv[j + 2] * dt;
      }
      fx.shardAge += dt;
    }
  }
}
