// Shop looks: laser wall styles, paint finishes and wreck effects. Looks only.
// Each table is keyed by the `look` name on an item in SHOP (src/config.js).
import * as THREE from 'three';
import { setSurface } from './bike.js';
import { FX } from '../config.js';

const tmp = new THREE.Color(), { PULSE, PRISM } = FX.WALL.STYLES;

// Wall styles. Each is given the bike's color, the distance along the track, the race
// clock and whether this is the wall's top edge, and writes the color to use into
// `out`. Brightness never drops below about half, so a styled wall is as easy to see
// (and to hit) as a standard one.
// A style marked `pure` keeps its own color along the top edge, where other walls get
// a little white mixed in.
// The wall itself is drawn by the graphics card (wallfx.js), from the same numbers
// (FX.WALL.STYLES). These color what goes with a wall: hops and sparks.
export const TRAIL_STYLES = {
  standard: null,
  // Bright bands race down the wall. The wall's TV static is drawn in wallfx.js (FX.STATIC).
  pulse(out, c, s, t) {
    const band = Math.max(0, Math.sin(s * PULSE.WAVE - t * PULSE.RATE)) ** 3;
    out.copy(c).multiplyScalar(0.6 + 1.1 * band).lerp(tmp.set('#ffffff'), band * PULSE.WHITE);
  },
  // Fire, whatever the bike's color: deep red at the foot, orange in the body and a
  // yellow-orange top edge, with tongues of flame that lick along it and flicker.
  ember(out, c, s, t, top) {
    const tongue = 0.5 + 0.5 * Math.sin(s * 1.3 - t * 14) * Math.sin(s * 0.47 + t * 6.5);
    const flick = 0.8 + 0.2 * Math.sin(s * 2.9 + t * 31);
    // Colors are given as they look on screen. The foot is pushed past full strength
    // because a wall's foot is drawn faint, and red is a dim color to begin with.
    if (top) out.setRGB(1, 0.4 + 0.28 * tongue, 0.04, THREE.SRGBColorSpace).multiplyScalar((1.5 + 0.7 * tongue) * (0.85 + 0.15 * flick));
    else out.setRGB(1, 0.1 + 0.3 * tongue, 0.01, THREE.SRGBColorSpace).multiplyScalar((2.4 + 1.6 * tongue) * flick);
  },
  prism(out, c, s, t, top) {
    out.setHSL((s * PRISM.WAVE + t * PRISM.RATE) % 1, 1, top ? 0.62 : 0.5);
  },
};

TRAIL_STYLES.ember.pure = true;
// A style marked `sparks` throws a stream of them behind the bike (src/render/sparks.js).
TRAIL_STYLES.ember.sparks = true;

// One color that stands for a wall style at a moment, for effects that go with the
// wall (a hop's rings and thruster jet). It is the wall's top edge, brought back to
// full strength or less with its hue kept; the standard wall gives the bike's color.
export function wallTint(out, style, base, s, t) {
  if (!style) return out.copy(base);
  style(out, base, s, t, true);
  return out.multiplyScalar(1 / Math.max(1, out.r, out.g, out.b));
}

// Paint finishes repaint the lit bodywork of a finished bike model. A bike's lit
// parts are welded into a few meshes with the colour stored per vertex, and each
// mesh lists which run of vertices wears which paint (userData.paints, written by
// bike.js). A finish gives new colours to the paints it names and leaves the rest:
// tyres stay rubber and glowing parts (unlit materials) are never touched, so the
// bike keeps its color identity. The rider's suit is kept apart from the bodywork;
// only their armour takes the finish. A finish also brings its own surface for the
// bodywork (`surface`, as in bike/kit.js) in place of the machine's own.
// Not quite bare metal: that only shows what it mirrors, and under a night sky that is black.
export const FINISHES = {
  midnight: { hull: '#08080e', paint: '#1a1b28', dark: '#040407', steel: '#0c0c13', metal: '#2a2c3a', suit: '#060609', surface: { pattern: 'stealth', tile: 0.6, rough: 0.42, metal: 0.5, coat: 0.45, grain: 0.5, relief: 0.002, flop: ['#5060ff', 0.5] } },
  chrome: { hull: '#a2a8c4', paint: '#c8cde4', dark: '#3a3f5c', steel: '#565c7c', metal: '#b8bede', suit: '#1c1e30', surface: { pattern: 'brushed', tile: 0.5, rough: 0.1, metal: 0.85, coat: 1, grain: 0.06, relief: 0, flop: ['#ffffff', 0] } },
  gold: { hull: '#c08c1c', paint: '#e6b236', dark: '#553a0a', steel: '#6e4e10', metal: '#e0c070', suit: '#241a0c', surface: { pattern: 'brushed', tile: 0.5, rough: 0.2, metal: 0.78, coat: 1, grain: 0.1, relief: 0, flop: ['#ff9a20', 0.35] } },
};
export function applyFinish(model, look) {
  const f = FINISHES[look];
  if (!f) return;
  setSurface(model.mats, 'body', f.surface);
  model.root.traverse((o) => {
    const paints = o.userData.paints, attr = o.geometry?.attributes.color;
    if (!paints || !attr) return;
    for (const { name, start, count } of paints) {
      if (!f[name]) continue;
      tmp.set(f[name]);
      for (let i = start; i < start + count; i++) attr.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    attr.needsUpdate = true;
  });
}

// Wreck effects: what a blast is made of (src/render/blast.js). Counts of `fire` balls, puffs of
// `smoke`, flying `sparks`, torn `debris` and `cubes` of light; `flash`, `size` and `speed`
// against the standard blast; `rings` shock waves. `heat` is the fire from new to old,
// `palette` the sparks' and cubes' colors (left out: hot metal and the bike's own), `shells`
// late second bursts, `glitter` sparks that hang and twinkle down like a firework's.
export const WRECK_STYLES = {
  standard: { fire: 12, smoke: 6, sparks: 64, debris: 16, speed: 1, size: 1, rings: 1, flash: 1, heat: ['#ffd45a', '#ff6c06', '#5a1206'] },
  // A star going off: blue-white, twice the size, long rays and two shock waves, hardly any smoke.
  supernova: { fire: 13, smoke: 3, sparks: 130, debris: 8, speed: 1.7, size: 1.45, rings: 2, flash: 2, rays: true, heat: ['#eef6ff', '#5a8cff', '#101c66'], palette: ['#ffffff', '#fff1a8', '#ffc93a', '#9fd8ff'] },
  // You break up into blocks of light that jump away along a grid.
  glitch: { fire: 0, smoke: 0, sparks: 26, debris: 0, cubes: 84, blocks: 6, speed: 1, size: 1, rings: 1, flash: 0.7, palette: ['#00f0ff', '#ff2bd6', '#ffffff', '#39ff14'] },
  fireworks: { fire: 6, smoke: 5, sparks: 60, debris: 8, speed: 1.1, size: 0.8, rings: 1, flash: 0.9, shells: 5, heat: ['#ffdc8a', '#ff7c14', '#5a1206'], palette: ['#ff2a3a', '#ffe600', '#39ff14', '#00f0ff', '#a35cff', '#ffffff'] },
  // One of a firework's late bursts: one color.
  shell: { fire: 0, smoke: 2, sparks: 58, debris: 0, speed: 0.8, size: 0.8, rings: 0, flash: 0.9, glitter: true },
  // Sparks and dust where a tumbling piece hits the deck.
  bump: { fire: 0, smoke: 3, sparks: 20, debris: 2, speed: 0.55, size: 0.45, rings: 0, flash: 0.18, scrape: true },
};
