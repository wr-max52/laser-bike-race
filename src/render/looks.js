// Shop looks: laser wall styles, paint finishes and wreck effects. Looks only.
// Each table is keyed by the `look` name on an item in SHOP (src/config.js).
import * as THREE from 'three';
import { setSurface } from './bike.js';

const tmp = new THREE.Color();

// Wall styles. Each is given the bike's color, the distance along the track, the race
// clock and whether this is the wall's top edge, and writes the color to use into
// `out`. Brightness never drops below about half, so a styled wall is as easy to see
// (and to hit) as a standard one.
// A style marked `pure` keeps its own color along the top edge, where other walls get
// a little white mixed in.
export const TRAIL_STYLES = {
  standard: null,
  // Bright bands race down the wall like a picture that won't hold: they skip about a
  // little as they go. The snow itself is added by static.js.
  pulse(out, c, s, t) {
    const skip = Math.sin(Math.floor(t * 9) * 12.9898) * 43758.5453;
    const band = Math.max(0, Math.sin(s * 0.42 - t * 11 + (skip - Math.floor(skip) - 0.5) * 0.9)) ** 3;
    out.copy(c).multiplyScalar(0.6 + 1.1 * band).lerp(tmp.set('#ffffff'), band * 0.45);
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
    out.setHSL((s * 0.011 + t * 0.22) % 1, 1, top ? 0.62 : 0.5);
  },
};

TRAIL_STYLES.ember.pure = true;
// A style marked `static` is covered in TV snow (src/render/static.js).
TRAIL_STYLES.pulse.static = true;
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
// bodywork (`surface`: pattern, metres per tile, shine, how tight the highlight is)
// in place of the machine's own, and the colour its highlights take (`glint`).
export const FINISHES = {
  midnight: { hull: '#050508', paint: '#101018', dark: '#020204', steel: '#08080c', metal: '#2a2c3a', suit: '#060609', surface: ['stealth', 0.6, 0.3, 30], glint: '#8890c0' },
  chrome: { hull: '#7d84a8', paint: '#a4abd0', dark: '#3a3f5c', steel: '#565c7c', metal: '#b8bede', suit: '#1c1e30', surface: ['chrome', 0.5, 1, 90], glint: '#ffffff' },
  gold: { hull: '#a87a14', paint: '#d2a02a', dark: '#553a0a', steel: '#6e4e10', metal: '#e0c070', suit: '#241a0c', surface: ['chrome', 0.5, 1, 70], glint: '#ffe9a0' },
};
export function applyFinish(model, look) {
  const f = FINISHES[look];
  if (!f) return;
  setSurface(model.mats, 'lit', f.surface, tmp.set(f.glint));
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

// Wreck effects. `count` sparks fly at `speed`; `palette` replaces the usual
// bike-color and fire mix when given; `rings` shockwaves; `blocks` snaps the sparks
// to a grid so the bike breaks up in chunks; `shells` adds late second bursts.
export const WRECK_STYLES = {
  standard: { count: 160, speed: 1, size: 0.7, rings: 1, flash: 1 },
  supernova: { count: 320, speed: 1.7, size: 0.85, rings: 2, flash: 2.2, palette: ['#ffffff', '#fff1a8', '#ffc93a', '#9fd8ff'] },
  glitch: { count: 220, speed: 1.1, size: 1.25, rings: 1, flash: 0.8, blocks: 1.1, palette: ['#00f0ff', '#ff2bd6', '#ffffff', '#39ff14'] },
  // One of a firework's late bursts: small, one color.
  // Sparks where a tumbling piece hits the deck.
  bump: { count: 18, speed: 0.4, size: 0.5, rings: 0, flash: 0.3 },
  shell: { count: 70, speed: 0.7, size: 0.7, rings: 1, flash: 0.6 },
  fireworks: { count: 150, speed: 1.2, size: 0.8, rings: 1, flash: 1, shells: 4, palette: ['#ff2a3a', '#ffe600', '#39ff14', '#00f0ff', '#a35cff', '#ffffff'] },
};
