// The power-up look kit: how each kind of pickup looks on the track, the moment it
// is taken, and while it is working on a bike. Looks only; the rules are in src/sim.
//
// To give a new kind a look, add one entry to POWERUP_LOOKS and one model builder.
// Everything else here (beam, deck glow, pooling, burst, flash) is shared.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FX, PICKUPS, TRACK } from '../config.js';
import { basisAt } from './world.js';
import { glowTexture, hexTexture, streakTexture, once } from './textures.js';

// ---------- Models ----------
// Each builder returns one geometry about 2 units tall, centered on the origin, with
// its colours painted on. A dark rim behind the bright faces keeps the shape readable
// against a bright sky or a pale deck. The shape should be recognisable as a flat
// cutout: riders see it from far away long before they see its colour.

// Paint a whole geometry one colour and strip what the unlit material doesn't use.
function tint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('normal');
  const c = new THREE.Color(color);
  const col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// A flat outline given thickness, centered front to back.
function slab(shape, depth, color) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 5 });
  g.translate(0, 0, -depth / 2);
  return tint(g, color);
}

// An arrowhead pointing up. `grow` fattens the outline for the dark rim.
function chevron(w, rise, t, y, grow = 0) {
  const s = new THREE.Shape();
  s.moveTo(0, y + rise + t + grow * 1.5);
  s.lineTo(w + grow, y + t + grow);
  s.lineTo(w + grow, y - grow);
  s.lineTo(0, y + rise - grow * 1.5);
  s.lineTo(-w - grow, y - grow);
  s.lineTo(-w - grow, y + t + grow);
  s.closePath();
  return s;
}

// Boost: two stacked arrowheads, built as two crossed sheets so the shape is the same
// from every side as it spins.
function boostModel(look) {
  const parts = [];
  for (const turn of [0, Math.PI / 2]) {
    for (const [y, color] of [[-1.02, look.deep], [-0.08, look.color]]) {
      parts.push(slab(chevron(0.82, 0.62, 0.44, y, 0.1), 0.1, look.dark).rotateY(turn));
      parts.push(slab(chevron(0.82, 0.62, 0.44, y), 0.24, color).rotateY(turn));
    }
  }
  return mergeGeometries(parts);
}

// A knight's shield outline: peaked top, straight shoulders, pointed foot.
function crest(k) {
  const s = new THREE.Shape();
  s.moveTo(0, 1.02 * k);
  s.lineTo(0.88 * k, 0.76 * k);
  s.lineTo(0.88 * k, 0.05 * k);
  s.quadraticCurveTo(0.8 * k, -0.62 * k, 0, -1.08 * k);
  s.quadraticCurveTo(-0.8 * k, -0.62 * k, -0.88 * k, 0.05 * k);
  s.lineTo(-0.88 * k, 0.76 * k);
  s.closePath();
  return s;
}

// Shield: a crest with a bright rim, a deep panel and a diamond boss. It faces the
// rider and rocks from side to side.
function shieldModel(look) {
  const boss = new THREE.BoxGeometry(0.46, 0.46, 0.46).rotateZ(Math.PI / 4).scale(0.85, 1.25, 1).translate(0, 0.02, 0);
  return mergeGeometries([
    slab(crest(1.14), 0.14, look.dark),
    slab(crest(1), 0.3, look.color),
    slab(crest(0.74), 0.36, look.deep),
    tint(boss, look.hot),
  ]);
}

// A diamond outline, as a frame `t` thick.
function diamondFrame(r, t) {
  const s = new THREE.Shape();
  s.moveTo(0, r); s.lineTo(r, 0); s.lineTo(0, -r); s.lineTo(-r, 0); s.closePath();
  const h = new THREE.Path(), q = r - t;
  h.moveTo(0, q); h.lineTo(-q, 0); h.lineTo(0, -q); h.lineTo(q, 0); h.closePath();
  s.holes.push(h);
  return s;
}
const bar = (w, h, x, y, color, depth = 0.3) => tint(new THREE.BoxGeometry(w, h, depth).translate(x, y, 0), color);

// Shot: a gunsight. A diamond frame with four ticks pointing in at a white-hot core.
// It faces the rider and rocks, so it reads as "aim" and not as "go" or "guard".
function shotModel(look) {
  const parts = [
    slab(diamondFrame(1.2, 0.34), 0.14, look.dark),
    slab(diamondFrame(1.1, 0.16), 0.28, look.color),
    tint(new THREE.OctahedronGeometry(0.3, 0), look.hot),
  ];
  for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    parts.push(bar(x ? 0.5 : 0.2, x ? 0.2 : 0.5, x * 0.72, y * 0.72, look.dark, 0.14));
    parts.push(bar(x ? 0.42 : 0.12, x ? 0.12 : 0.42, x * 0.72, y * 0.72, look.hot));
  }
  return mergeGeometries(parts);
}

// ---------- The table ----------
// One entry per pickup type (the `type` the simulation gives each pickup).
//   color, hot, deep, dark  the glow colour, its white-hot and deep shades, and the rim
//   model    builds the shape (above)
//   motion   'spin' turns it like a top; 'rock' keeps it facing the rider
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
    color: '#00ffa8', hot: '#d8fff0', deep: '#00a870', dark: '#00241a',
    model: boostModel,
    motion: 'spin',
    burst: { ring: 'gate', shards: 16, speed: 5, back: 30, up: 0 },
    on: (b) => b.boost,
    level: (b) => b.boostTier,
    active: 'flame',
  },
  shield: {
    color: '#ffd400', hot: '#fff6c8', deep: '#b06a00', dark: '#2a1600',
    model: shieldModel,
    motion: 'rock',
    burst: { ring: 'ground', shards: 18, speed: 6, back: 6, up: 9 },
    on: (b) => b.shield,
    level: (b) => b.shield,
    active: 'bubble',
    shatters: true,
    grace: (b) => b.invuln,
  },
  shot: {
    color: '#ff3d5a', hot: '#ffe4e8', deep: '#a8102a', dark: '#2a0008',
    model: shotModel,
    motion: 'rock',
    burst: { ring: 'gate', shards: 14, speed: 9, back: -34, up: 2 },
    on: () => 0,
    active: null,
  },
};
const KINDS = Object.keys(POWERUP_LOOKS);

// ---------- Shared parts ----------
// A small helper for hand-built geometry: corners go in, one mesh comes out.
class Soup {
  constructor() { this.pos = []; this.uv = []; this.col = []; }
  // Corners in order around the quad; each is [x, y, z, u, v, brightness].
  quad(a, b, c, d, color) {
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p[0], p[1], p[2]);
      this.uv.push(p[3], p[4]);
      this.col.push(color.r * p[5], color.g * p[5], color.b * p[5]);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

const glowMaterial = (map) => new THREE.MeshBasicMaterial({
  map, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
  depthWrite: false, side: THREE.DoubleSide, fog: false,
});

// Everything that glows around a pickup, as one mesh: the light beam and the pool
// of light and rings on the deck. All of it samples the round glow
// texture; the middle of that texture is solid, so parts that want a flat colour
// point every corner there.
function auraGeometry(look) {
  const P = FX.PICKUP;
  const soup = new Soup();
  const color = new THREE.Color(look.color);
  // How far the deck curves up, x meters across from the pickup.
  const R = TRACK.RADIUS;
  const lift = (x) => R - Math.sqrt(R * R - x * x) + 0.06;

  // Pool of light, bent to lie on the pipe.
  const G = P.DECK_GLOW, strips = 8;
  for (let i = 0; i < strips; i++) {
    const u0 = i / strips, u1 = (i + 1) / strips;
    const x0 = (u0 * 2 - 1) * G, x1 = (u1 * 2 - 1) * G;
    soup.quad(
      [x0, lift(x0), -G * 1.2, u0, 0, P.DECK_GLOW_STRENGTH], [x1, lift(x1), -G * 1.2, u1, 0, P.DECK_GLOW_STRENGTH],
      [x1, lift(x1), G * 1.2, u1, 1, P.DECK_GLOW_STRENGTH], [x0, lift(x0), G * 1.2, u0, 1, P.DECK_GLOW_STRENGTH], color,
    );
  }
  // A crisp ring on the deck, and a dashed one outside it.
  const ring = (r0, r1, steps, skip, bright) => {
    for (let i = 0; i < steps; i++) {
      if (skip && i % 2) continue;
      const a0 = (i / steps) * Math.PI * 2, a1 = ((i + 1) / steps) * Math.PI * 2;
      const pt = (r, a) => { const x = Math.cos(a) * r; return [x, lift(x) + 0.03, Math.sin(a) * r, 0.5, 0.5, bright]; };
      soup.quad(pt(r0, a0), pt(r1, a0), pt(r1, a1), pt(r0, a1), color);
    }
  };
  ring(P.DECK_RING, P.DECK_RING + 0.2, 28, false, 0.9);
  ring(P.DECK_RING + 0.55, P.DECK_RING + 0.7, 24, true, 0.6);

  // Light beam: crossed sheets that start just above the model (so they never wash
  // it out), flare, and fade to nothing high over the track.
  const H = P.BEAM_HEIGHT, y0b = P.HOVER + 1.5 * P.SIZE;
  const rows = [[y0b, 0], [y0b + 0.8, 1], [y0b + (H - y0b) * 0.4, 0.4], [H, 0]];
  for (const [ax, az] of [[1, 0], [0, 1]]) {
    for (let i = 0; i < rows.length - 1; i++) {
      const [y0, b0] = rows[i], [y1, b1] = rows[i + 1], w = P.BEAM_WIDTH, gain = P.BEAM_GLOW;
      soup.quad(
        [-ax * w, y0, -az * w, 0, 0.5, b0 * gain], [ax * w, y0, az * w, 1, 0.5, b0 * gain],
        [ax * w, y1, az * w, 1, 0.5, b1 * gain], [-ax * w, y1, -az * w, 0, 0.5, b1 * gain], color,
      );
    }
  }
  return soup.build();
}

// Geometry and materials are built once and shared by every pickup and every race.
const modelMaterial = () => once('fx-model-mat', () => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
const kit = (kind) => once('fx-kit-' + kind, () => {
  const look = POWERUP_LOOKS[kind];
  return {
    model: look.model(look).scale(FX.PICKUP.SIZE, FX.PICKUP.SIZE, FX.PICKUP.SIZE),
    aura: auraGeometry(look),
    auraMat: glowMaterial(glowTexture()),
    color: new THREE.Color(look.color),
    hot: new THREE.Color(look.hot),
  };
});

// The colours a kind wears at a stack level: its own for one (or none), FX.TIERS above that.
const tierLook = (look, level) => FX.TIERS[Math.min(FX.TIERS.length, Math.max(1, level)) - 1] || look;
const tierColors = (kind, level) => {
  const t = FX.TIERS[Math.min(FX.TIERS.length, Math.max(1, level)) - 1];
  if (!t) return kit(kind);
  return once('fx-tier-' + t.color, () => ({ color: new THREE.Color(t.color), hot: new THREE.Color(t.hot) }));
};

// ---------- Effects a bike wears while a power-up is working ----------
// Each has make(look), which returns one mesh to hang on the bike, and
// update(mesh, st, bike, time, look). `st` is that bike's state for the kind:
//   on    is it working now      k     0..1, eased toward on
//   age   seconds since it began gone  seconds since it ended
//   level how many are stacked (the last count, while it fades out)
//   pulse seconds since the stack last grew or shrank
const rnd = Math.random;

// Flame and speed streaks, as one mesh. The texture scrolls along it.
function flameGeometry(look) {
  const B = FX.BOOST;
  const soup = new Soup();
  const color = new THREE.Color(look.color), hot = new THREE.Color(look.hot);
  // Exhaust flame: two crossed sheets behind the bike, swelling just past the tail
  // and tapering to a point. A third lies flat on the deck, where the chase
  // camera sees it best. Seen from behind they stack up, so each is kept dim.
  const L = B.FLAME_LENGTH, W = B.FLAME_WIDTH / 2, z0 = 1.0, y = 0.6;
  const rows = [[0, 0.45, 0.9, hot], [0.2, 1, 0.8, color], [0.6, 0.7, 0.55, color], [1, 0.1, 0, color]];
  const sheet = (ax, ay, cy, wide, gain) => {
    for (let i = 0; i < rows.length - 1; i++) {
      const [t0, w0, b0, c0] = rows[i], [t1, w1, b1] = rows[i + 1];
      const za = z0 + t0 * L, zb = z0 + t1 * L, v0 = t0 * 1.3, v1 = t1 * 1.3;
      const a = W * wide * w0, b = W * wide * w1;
      soup.quad(
        [-ax * a, cy - ay * a, za, 0.03, v0, b0 * gain], [ax * a, cy + ay * a, za, 0.47, v0, b0 * gain],
        [ax * b, cy + ay * b, zb, 0.47, v1, b1 * gain], [-ax * b, cy - ay * b, zb, 0.03, v1, b1 * gain], c0,
      );
    }
  };
  sheet(0.5, 0.87, y, 0.8, B.FLAME_GLOW);
  sheet(-0.5, 0.87, y, 0.8, B.FLAME_GLOW);
  sheet(1, 0, 0.07, 1.5, B.FLAME_GLOW * 0.8);
  // Shock diamonds: squares on their corners along the flame. They face backward, so
  // they are what shows when a boosted rival is seen from behind.
  for (const [t, size, gain] of [[0.08, 0.5, 1], [0.34, 0.4, 0.8], [0.62, 0.28, 0.6]]) {
    const z = z0 + t * L, r = size * B.FLAME_WIDTH, b = gain * B.FLAME_GLOW;
    soup.quad([0, y - r, z, 0.14, 0.2, b], [r, y, z, 0.36, 0.2, b], [0, y + r, z, 0.36, 0.5, b], [-r, y, z, 0.14, 0.5, b], color);
  }
  // Shock rings: a funnel that opens out behind the bike. Every corner samples one
  // lane of dashes, so the dashes show as rings racing back along it and growing.
  const around = 12, ringU = (32 + 5 * 4 + 2) / 64;
  for (let i = 0; i < around; i++) {
    const a0 = (i / around) * Math.PI * 2, a1 = ((i + 1) / around) * Math.PI * 2;
    const at = (a, t) => {
      const r = B.RING_START + (B.RING_END - B.RING_START) * t;
      return [Math.cos(a) * r, y + Math.sin(a) * r, z0 + 0.2 + t * L * 0.8, ringU, t * 0.55, (1 - t) * B.RING_GLOW];
    };
    for (const [t0, t1] of [[0, 0.5], [0.5, 1]]) soup.quad(at(a0, t0), at(a1, t0), at(a1, t1), at(a0, t1), color);
  }
  // Speed streaks: thin lines rushing past on both sides, none where the chase
  // camera sits.
  const half = B.STREAK_LENGTH / 2;
  for (let i = 0; i < B.STREAKS; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (1.5 + ((i * 0.618) % 1) * 2.4), sy = 0.25 + ((i * 0.37) % 1) * 2.6;
    const lane = i % 8, u = (32 + lane * 4 + 2) / 64, du = 1.4 / 64;
    const w = B.STREAK_WIDTH, flat = i % 3 === 0;
    const dx = flat ? w : 0, dy = flat ? 0 : w;
    const v0 = (i * 0.29) % 1, v1 = v0 + B.STREAK_LENGTH / 9;
    const zm = 1.5;
    // Bright in the middle, fading out at both ends.
    soup.quad(
      [x - dx, sy - dy, zm - half, u - du, v0, 0], [x + dx, sy + dy, zm - half, u + du, v0, 0],
      [x + dx, sy + dy, zm, u + du, (v0 + v1) / 2, 1], [x - dx, sy - dy, zm, u - du, (v0 + v1) / 2, 1], hot,
    );
    soup.quad(
      [x - dx, sy - dy, zm, u - du, (v0 + v1) / 2, 1], [x + dx, sy + dy, zm, u + du, (v0 + v1) / 2, 1],
      [x + dx, sy + dy, zm + half, u + du, v1, 0], [x - dx, sy - dy, zm + half, u - du, v1, 0], hot,
    );
  }
  return soup.build();
}

// The shield bubble: bright at the rim like a soap bubble, with a faint honeycomb skin
// and a band of light that keeps sweeping over it. The middle stays nearly clear so
// the rider can see the track through it. It is mixed part solid, part added
// light, so the rim still shows against a bright sky.
const BUBBLE_VERT = `
varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vY;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normalize(position));
  vV = normalize(-mv.xyz);
  vUv = uv; vY = position.y;
  gl_Position = projectionMatrix * mv;
}`;
const BUBBLE_FRAG = `
uniform vec3 uColor; uniform vec3 uHot; uniform sampler2D uMap;
uniform float uTime; uniform float uOpacity; uniform float uFlash;
varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vY;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.4);
  float hex = texture2D(uMap, vUv * vec2(10.0, 5.0) + vec2(uTime * 0.04, 0.0)).r;
  float band = pow(0.5 + 0.5 * sin(vY * 3.2 - uTime * 4.5), 10.0);
  float a = rim * 0.9 + hex * (0.07 + 0.6 * rim + 0.3 * band) + 0.01 + uFlash * 0.2;
  vec3 col = mix(uColor, uHot, clamp(rim * rim + band * hex + uFlash * 0.6, 0.0, 1.0)) * a * ${FX.SHIELD.GLOW.toFixed(2)};
  gl_FragColor = vec4(col * uOpacity, clamp(a * 0.3, 0.0, 0.6) * uOpacity);
}`;

const backOut = (t) => { const u = t - 1; return 1 + 2.7 * u * u * u + 1.7 * u * u; };

const ACTIVE = {
  flame: {
    make(look) {
      // One flame per tier, each in its tier's colours; the mesh swaps between them.
      const k = once('fx-flame-' + look.color, () => {
        const map = streakTexture();
        return { geos: FX.TIERS.map((_, i) => flameGeometry(tierLook(look, i + 1))), mat: glowMaterial(map), map };
      });
      const m = new THREE.Mesh(k.geos[0], k.mat);
      m.userData.map = k.map;
      m.userData.geos = k.geos;
      m.frustumCulled = false;
      return m;
    },
    update(m, st, b, time) {
      m.visible = st.k > 0.02;
      if (!m.visible) return;
      const f = FX.BOOST.FLICKER;
      // A higher tier burns longer and wider, in its own colour.
      const up = Math.max(1, st.level) - 1;
      m.geometry = m.userData.geos[Math.min(up, m.userData.geos.length - 1)];
      const wide = (1 + (rnd() - 0.5) * f * 0.5) * (1 + up * FX.BOOST.TIER_WIDTH);
      m.scale.set(wide, wide, st.k * (1 + (rnd() - 0.5) * f) * (1 + up * FX.BOOST.TIER_LENGTH));
      m.userData.map.offset.y = -((time * FX.BOOST.STREAK_SPEED) % 1);
    },
  },
  bubble: {
    make(look) {
      const geo = once('fx-bubble-geo', () => new THREE.IcosahedronGeometry(1, 2));
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(look.color) }, uHot: { value: new THREE.Color(look.hot) },
          uMap: { value: hexTexture() }, uTime: { value: 0 }, uOpacity: { value: 1 }, uFlash: { value: 0 },
        },
        vertexShader: BUBBLE_VERT, fragmentShader: BUBBLE_FRAG,
        transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }));
      m.position.y = FX.SHIELD.HEIGHT;
      return m;
    },
    update(m, st, b, time, look) {
      const S = FX.SHIELD, u = m.material.uniforms;
      const grace = look.grace ? look.grace(b) : 0;
      let size = 1, opacity = 1, flash = 0;
      if (st.on) {
        // Swells into place with a little overshoot and a flash.
        const t = Math.min(1, st.age / S.POP);
        size = 0.3 + 0.7 * backOut(t);
        flash = 1 - t;
        size *= 1 + 0.02 * Math.sin(time * 6);
        // More layers: a larger bubble in the next colour, with a flash as each comes or goes.
        size *= 1 + (st.level - 1) * S.LAYER_SIZE;
        flash = Math.max(flash, 1 - st.pulse / S.LAYER_PULSE);
        const c = tierLook(look, st.level);
        if (m.userData.tint !== c) { m.userData.tint = c; u.uColor.value.set(c.color); u.uHot.value.set(c.hot); }
      } else if (st.gone < S.SHATTER_TIME) {
        // Saved the rider: blows outward, white-hot, and is gone.
        const t = st.gone / S.SHATTER_TIME;
        size = 1 + 0.7 * t;
        opacity = 1 - t;
        flash = 1;
      } else if (grace > 0) {
        // A flickering ghost of it while the rider is still safe.
        opacity = 0.2 + 0.25 * Math.abs(Math.sin(time * S.GRACE_FLICKER));
      } else opacity = 0;
      m.visible = opacity > 0.01;
      if (!m.visible) return;
      m.scale.set(S.RADIUS * size, S.RADIUS * size, S.RADIUS * S.STRETCH * size);
      u.uTime.value = time;
      u.uOpacity.value = opacity;
      u.uFlash.value = flash;
    },
  },
};

// ---------- The kit ----------
const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), dir = new THREE.Vector3();

export class PowerupFx {
  // `bikes` is the Actors map of bike id -> { model }.
  constructor(group, race, bikes, scene) {
    this.group = group;
    this.scene = scene;
    this.camera = null;
    this.frame = 0;
    this.pickups = new Map(); // pickup id -> node
    this.spare = {};          // kind -> nodes waiting to be used again
    for (const kind of KINDS) this.spare[kind] = [];

    const B = FX.BURST;
    const ringGeo = once('fx-ring-geo', () => new THREE.TorusGeometry(1, 0.045, 4, 32));
    this.bikes = new Map();
    for (const b of race.bikes) {
      const root = bikes.get(b.id).model.root;
      const fx = { state: {}, active: {} };
      for (const kind of KINDS) {
        const look = POWERUP_LOOKS[kind];
        fx.state[kind] = { on: false, k: 0, age: 0, gone: 99, level: 0, pulse: 99 };
        if (look.active) {
          const m = ACTIVE[look.active].make(look);
          m.visible = false;
          root.add(m);
          fx.active[kind] = m;
        }
      }
      // The pickup moment: a flash, a ring and a spray of shards. One set per bike,
      // used again for every pickup.
      fx.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
      fx.flash.position.y = 0.8;
      fx.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      fx.burstAge = 99;
      fx.burstKind = null;
      fx.burstSize = 1;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(B.SHARDS * 9), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(B.SHARDS * 9), 3).setUsage(THREE.DynamicDrawUsage));
      fx.shards = new THREE.Mesh(geo, once('fx-shard-mat', () => new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      })));
      fx.shards.frustumCulled = false;
      geo.setDrawRange(0, 3);
      // Per shard: center, speed, and the two edges that give it its shape.
      fx.sc = new Float32Array(B.SHARDS * 3);
      fx.sv = new Float32Array(B.SHARDS * 3);
      fx.se = new Float32Array(B.SHARDS * 6);
      fx.shardN = 0;
      fx.shardAge = 99;
      fx.shardTime = B.SHARD_TIME;
      for (const o of [fx.flash, fx.ring, fx.shards]) { o.visible = false; root.add(o); }
      fx.parts = [fx.flash, fx.ring, fx.shards, ...Object.values(fx.active)];
      fx.root = root;
      this.bikes.set(b.id, fx);
    }
    // One pickup of each kind is made ahead of time, for the warm-up below.
    for (const kind of KINDS) {
      const node = this.makeNode(kind);
      node.visible = false;
      this.spare[kind].push(node);
    }
    this.warm = 3;
  }

  // Call once a frame, after the bikes have been placed.
  update(race, time, dt) {
    this.frame++;
    this.camera ??= this.scene.children.find((o) => o.isCamera) || null;
    this.updatePickups(race, time, dt);
    for (const b of race.bikes) {
      const fx = this.bikes.get(b.id);
      for (const kind of KINDS) {
        const look = POWERUP_LOOKS[kind], st = fx.state[kind];
        const on = b.alive && look.on(b) > 0;
        const level = on && look.level ? look.level(b) : 0;
        if (on && !st.on) st.age = 0;
        if (!on && st.on) {
          st.gone = 0;
          if (look.shatters && b.alive) this.shatter(fx, kind, st.level);
        }
        // The stack changed while it is still working. A layer lost breaks off in its own colour.
        if (on && st.on && level !== st.level) {
          st.pulse = 0;
          if (look.shatters && level < st.level) this.shatter(fx, kind, st.level);
        }
        st.on = on;
        if (on) st.level = level;
        st.age += dt; st.gone += dt; st.pulse += dt;
        st.k += ((on ? 1 : 0) - st.k) * Math.min(1, dt / FX.BOOST.FADE);
        const m = fx.active[kind];
        if (m && b.alive) ACTIVE[look.active].update(m, st, b, time, look);
      }
      if (b.alive) this.updateBurst(fx, dt);
    }
    if (this.warm > 0) this.warmUp();
  }

  // For the first frames of a race every effect is drawn once, too small to see, so
  // the graphics card has them all ready and the first pickup doesn't cause a hitch.
  warmUp() {
    const show = --this.warm > 0;
    let at = null;
    for (const fx of this.bikes.values()) {
      at ??= fx.root.position;
      for (const o of fx.parts) { o.visible = show; o.scale.setScalar(show ? 1e-4 : 1); }
    }
    for (const kind of KINDS) {
      for (const node of this.spare[kind]) {
        node.visible = show;
        node.scale.setScalar(1e-4);
        if (at) node.position.copy(at);
      }
    }
  }

  // Pickups on the track: add new ones, animate, and drop the ones that are gone.
  updatePickups(race, time, dt) {
    const P = FX.PICKUP;
    const cam = this.camera;
    for (const p of race.pickups) {
      let node = this.pickups.get(p.id);
      if (!node) {
        node = this.spare[p.type].pop() || this.makeNode(p.type);
        this.place(node, race, p);
        this.pickups.set(p.id, node);
      }
      node.userData.seen = this.frame;
      const model = node.children[0], look = POWERUP_LOOKS[p.type], ph = node.userData.phase;
      // Far away it is drawn larger, so the shape reads from up the track. By the
      // time a bike is close it is back to its true size.
      const far = cam ? node.position.distanceTo(cam.position) / P.FAR_FROM : 1;
      const grow = Math.min(P.FAR_MAX, Math.max(1, far)), base = 1 + (grow - 1) * P.FAR_GLOW;
      node.scale.setScalar(base);
      model.position.y = (P.HOVER + node.userData.lift) / base + Math.sin(time * P.BOB_SPEED + ph) * P.BOB;
      if (look.motion === 'spin') model.rotation.y = time * P.SPIN + ph;
      else model.rotation.y = Math.sin(time * P.ROCK_SPEED + ph) * P.ROCK;
      model.scale.setScalar((grow / base) * (1 + P.PULSE * Math.sin(time * P.PULSE_SPEED + ph)));
    }
    for (const kind of KINDS) {
      const glow = 1 - P.GLOW_PULSE * (0.5 + 0.5 * Math.sin(time * P.PULSE_SPEED));
      kit(kind).auraMat.color.setScalar(glow);
    }
    for (const [id, node] of this.pickups) {
      if (node.userData.seen === this.frame) continue;
      // It is gone. If a bike was on top of it, that bike took it.
      const taker = this.takerOf(race, node, dt);
      if (taker) {
        const level = POWERUP_LOOKS[node.userData.kind].level;
        this.burst(this.bikes.get(taker.id), node.userData.kind, 1, level ? level(taker) : 1);
      }
      node.visible = false;
      this.spare[node.userData.kind].push(node);
      this.pickups.delete(id);
    }
  }

  // The one place a pickup's spot on the track is worked out. The glow and rings sit
  // on the deck; the model floats above it by FX.PICKUP.HOVER plus the pickup's own
  // height off the deck (`p.h`, for pickups that float; none do yet).
  place(node, race, p) {
    // A floating pickup hangs up the wall's line above the lip, where a jumping bike flies.
    basisAt(race.track, p.s, p.th, p.h || 0, pos, quat);
    node.position.copy(pos);
    node.quaternion.copy(quat);
    node.visible = true;
    node.userData.s = p.s;
    node.userData.th = p.th;
    node.userData.lift = 0;
    node.userData.phase = p.id * 1.7;
  }

  makeNode(kind) {
    const k = kit(kind);
    const node = new THREE.Mesh(k.aura, k.auraMat);
    node.add(new THREE.Mesh(k.model, modelMaterial()));
    node.userData.kind = kind;
    this.group.add(node);
    return node;
  }

  takerOf(race, node, dt) {
    let best = null, bestGap = Infinity;
    for (const b of race.bikes) {
      if (!b.alive) continue;
      const ds = b.s - node.userData.s;
      const dx = Math.abs(b.th - node.userData.th) * race.R;
      if (ds < -PICKUPS.RADIUS_S - 1 || ds > PICKUPS.RADIUS_S + 3 + b.v * dt * 2 || dx > PICKUPS.RADIUS_X + 1.5) continue;
      if (Math.abs(ds) < bestGap) { best = b; bestGap = Math.abs(ds); }
    }
    return best;
  }

  // The pickup moment.
  // `level` picks the colours: the stack the bike has now (or the layer that just broke).
  burst(fx, kind, size = 1, level = 1) {
    const look = POWERUP_LOOKS[kind], k = tierColors(kind, level), o = look.burst;
    fx.burstAge = 0;
    fx.burstKind = kind;
    fx.burstSize = size;
    fx.flash.material.color.copy(k.color).lerp(k.hot, 0.5);
    fx.ring.material.color.copy(k.color).lerp(k.hot, 0.3);
    fx.flash.visible = fx.ring.visible = true;
    this.throwShards(fx, k, o.shards, 0.6, o.speed, o.back, o.up, FX.BURST.SHARD_SIZE, FX.BURST.SHARD_TIME);
  }

  // The power-up broke saving the rider: everything the bike has goes off at once.
  shatter(fx, kind, level = 1) {
    this.burst(fx, kind, FX.SHIELD.SHATTER_FLASH, level);
    const S = FX.SHIELD;
    this.throwShards(fx, tierColors(kind, level), FX.BURST.SHARDS, S.RADIUS * 0.9, S.SHATTER_SPEED, 5, 2, FX.BURST.SHARD_SIZE * S.SHATTER_SHARDS, FX.BURST.SHARD_TIME * 1.5);
  }

  // `k` holds the two colours the shards are painted, as { color, hot }.
  throwShards(fx, k, n, from, speed, back, up, size, time) {
    n = Math.min(n, FX.BURST.SHARDS);
    const col = fx.shards.geometry.attributes.color;
    for (let i = 0; i < n; i++) {
      dir.randomDirection();
      dir.y = Math.abs(dir.y); // nothing flies into the deck
      const j = i * 3, v = speed * (0.4 + rnd() * 0.9);
      fx.sc[j] = dir.x * from; fx.sc[j + 1] = FX.SHIELD.HEIGHT + dir.y * from; fx.sc[j + 2] = dir.z * from;
      fx.sv[j] = dir.x * v; fx.sv[j + 1] = dir.y * v + up; fx.sv[j + 2] = dir.z * v + back * (0.5 + rnd());
      for (let e = 0; e < 6; e++) fx.se[i * 6 + e] = (rnd() - 0.5) * 2 * size;
      const c = i % 3 ? k.color : k.hot;
      for (let q = 0; q < 3; q++) col.setXYZ(i * 3 + q, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
    fx.shardN = n;
    fx.shardAge = 0;
    fx.shardTime = time;
    fx.shards.geometry.setDrawRange(0, n * 3);
    fx.shards.visible = true;
  }

  updateBurst(fx, dt) {
    const B = FX.BURST;
    if (fx.burstAge < B.TIME) {
      fx.burstAge += dt;
      const t = Math.min(1, fx.burstAge / B.TIME), out = 1 - (1 - t) * (1 - t);
      const look = POWERUP_LOOKS[fx.burstKind], big = fx.burstSize;
      fx.flash.scale.setScalar((0.25 + 0.75 * out) * B.FLASH_SIZE * big);
      fx.flash.material.opacity = B.FLASH_STRENGTH * (1 - t) * (1 - t);
      const r = (0.3 + out) * B.RING_SIZE * big;
      fx.ring.scale.setScalar(r);
      fx.ring.material.opacity = 1 - t;
      if (look.burst.ring === 'gate') {
        // A hoop the bike has just punched through, falling behind it.
        fx.ring.rotation.x = 0;
        fx.ring.position.set(0, 0.8, out * 5);
      } else {
        // A ripple spreading across the deck.
        fx.ring.rotation.x = Math.PI / 2;
        fx.ring.position.set(0, 0.15, 0);
      }
      if (t >= 1) fx.flash.visible = fx.ring.visible = false;
    }
    if (fx.shardAge < fx.shardTime) {
      fx.shardAge += dt;
      const left = Math.max(0, 1 - fx.shardAge / fx.shardTime);
      const arr = fx.shards.geometry.attributes.position.array;
      const drag = Math.max(0, 1 - 2.2 * dt);
      const { sc, sv, se } = fx;
      for (let i = 0; i < fx.shardN; i++) {
        const j = i * 3, e = i * 6, o = i * 9;
        sv[j] *= drag; sv[j + 1] *= drag;
        sc[j] += sv[j] * dt; sc[j + 1] += sv[j + 1] * dt; sc[j + 2] += sv[j + 2] * dt;
        arr[o] = sc[j]; arr[o + 1] = sc[j + 1]; arr[o + 2] = sc[j + 2];
        arr[o + 3] = sc[j] + se[e] * left; arr[o + 4] = sc[j + 1] + se[e + 1] * left; arr[o + 5] = sc[j + 2] + se[e + 2] * left;
        arr[o + 6] = sc[j] + se[e + 3] * left; arr[o + 7] = sc[j + 1] + se[e + 4] * left; arr[o + 8] = sc[j + 2] + se[e + 5] * left;
      }
      const attr = fx.shards.geometry.attributes.position;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, fx.shardN * 9);
      attr.needsUpdate = true;
      if (left <= 0) fx.shards.visible = false;
    }
  }
}
