// Shop looks: laser wall styles, paint finishes and wreck effects. Looks only.
// Each table is keyed by the `look` name on an item in SHOP (src/config.js).
import * as THREE from 'three';

const tmp = new THREE.Color();

// Wall styles. Each is given the bike's color, the distance along the track, the race
// clock and whether this is the wall's top edge, and writes the color to use into
// `out`. Brightness never drops below about half, so a styled wall is as easy to see
// (and to hit) as a standard one.
export const TRAIL_STYLES = {
  standard: null,
  pulse(out, c, s, t) {
    const band = Math.max(0, Math.sin(s * 0.42 - t * 11)) ** 3;
    out.copy(c).multiplyScalar(0.6 + 1.1 * band).lerp(tmp.set('#ffffff'), band * 0.45);
  },
  ember(out, c, s, t, top) {
    const flick = 0.75 + 0.25 * Math.sin(s * 1.9 + t * 23) * Math.sin(s * 0.7 - t * 9);
    if (top) out.set('#fff1c4').multiplyScalar(flick * 1.15);
    else out.set('#ff3a08').lerp(c, 0.35).multiplyScalar(1.5 * flick);
  },
  prism(out, c, s, t, top) {
    out.setHSL((s * 0.011 + t * 0.22) % 1, 1, top ? 0.62 : 0.5);
  },
};

// Paint finishes repaint the lit bodywork of a finished bike model. Glowing parts
// (unlit materials) are left alone, so the bike keeps its color identity.
const FINISHES = {
  midnight: { body: '#07070c', shade: '#020204', glow: 0.0, keepMap: false },
  chrome: { body: '#e8ecff', shade: '#8d94b4', glow: 0.22, keepMap: false },
  gold: { body: '#ffd24a', shade: '#9a6a12', glow: 0.5, keepMap: true },
};
export function applyFinish(model, look) {
  const f = FINISHES[look];
  if (!f) return;
  const seen = new Set();
  model.root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (!m.isMeshLambertMaterial || seen.has(m)) continue;
      seen.add(m);
      // Light panels take the finish's body color, dark ones its shade.
      const hsl = m.color.getHSL({ h: 0, s: 0, l: 0 });
      const light = hsl.l > 0.16;
      m.color.set(light ? f.body : f.shade);
      if (!f.keepMap && !o.userData.keepMap && m.map && light) { m.map = null; m.needsUpdate = true; }
      // A little self-light stands in for the shine a mirror finish would have.
      m.emissive.set(f.body).multiplyScalar(light ? f.glow : f.glow * 0.3);
    }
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
  shell: { count: 70, speed: 0.7, size: 0.7, rings: 1, flash: 0.6 },
  fireworks: { count: 150, speed: 1.2, size: 0.8, rings: 1, flash: 1, shells: 4, palette: ['#ff2a3a', '#ffe600', '#39ff14', '#00f0ff', '#a35cff', '#ffffff'] },
};
