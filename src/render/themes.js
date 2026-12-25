// The five circuits. They all ride exactly the same: a theme only changes colors,
// textures, the sky, the scenery beside the track and what roadblocks look like.
import { canvasTex, rng, grain, once } from './textures.js';

// Draws something that must tile, by repeating it across the canvas edges.
const wrapped = (w, h, draw) => { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) draw(dx, dy); };

// Basalt: dark rock with lava in the joints, for the rock spires beside the track.
const basaltTexture = () => once('block-basalt', () => canvasTex(32, 32, (g, w, h) => {
  const rand = rng(27);
  g.fillStyle = '#1a0e0b';
  g.fillRect(0, 0, w, h);
  g.save(); g.transform(0, 1, 1, 0, 0, 0); grain(g, rand, 0, 0, h, w, 0.22); g.restore();
  for (const [col, lw] of [['#6a1404', 1.8], ['#ff5a14', 0.7]]) {
    g.strokeStyle = col; g.lineWidth = lw;
    const r2 = rng(28);
    for (let i = 0; i < 5; i++) {
      let x = r2() * w, y = 0;
      wrapped(w, h, (dx) => {
        const r3 = rng(100 + i);
        let px = x + dx, py = y;
        g.beginPath(); g.moveTo(px, py);
        while (py < h) { px += (r3() - 0.5) * 6; py += 3 + r3() * 5; g.lineTo(px, py); }
        g.stroke();
      });
    }
  }
  const glow = g.createLinearGradient(0, h - 9, 0, h);
  glow.addColorStop(0, 'rgba(255,90,20,0)'); glow.addColorStop(1, 'rgba(255,110,30,0.75)');
  g.fillStyle = glow; g.fillRect(0, h - 9, w, 9);
  g.fillStyle = 'rgba(255,200,150,0.3)'; g.fillRect(0, 0, w, 0.8);
}));

// ---------- The circuits ----------
// `deck` is the road (ROADS in decks.js), `deckTile` how many of its tiles fit across the
// pipe and how many meters one runs. `pipe` tints it, at the bottom and at the lips.
// `deckSkin` overrides any of roadMaterial's numbers.
// `build` is what everything standing on the circuit is painted with (trackkit.js):
//   body, body2, dark, dark2, trim   panels, the odd panel, gaps, machinery, bare metal
//   accent, lamp                     a painted stripe, and lit windows and strips
//   kerb, check, hazard              pairs for the lip's stripes, the line, and warnings
//   metal                            0 paint to 1 bare metal
// `block` is its roadblocks (blocks.js): shape, skin, stripes, lamps, and `wet`, how glossy
// the skin and the stripes are.
// `light` is the circuit's light (src/render/lighting.js). Powers are measured so that 1
// lights a white wall facing it to exactly white.
//   sun, sunColor, sunPower      the way toward the sun, in the world (y is up); put it
//                                where the sky shows it
//   sky, ground, ambient         soft light from above and from below, and how much of it
//   fillColor, fillPower         the lamp that travels with the camera
//   horizon                      [color, brightness] of the band of light seen in reflections
//   reflect                      how strongly things mirror the sky
//   exposure                     the whole picture, brighter or darker
//
// `fog` is [the color of the air at the horizon, where it starts, where it hides everything],
// and `sky` is what src/render/sky.js builds from:
//   haze     the color of the air straight up and straight down, and the glow it has round
//            the sun: [color, brightness, how tight]. The track fades into all of this
//   palette  what the sky is painted with; skyglsl.js says what each is for
//   sun      the disc (its radius in radians, 0 for none) and the glow round it
//   drift, shimmer    how far the clouds sway; [color, strength] of the sparkle below
//   cards    planets, moons and landmarks: where to look, degrees across, place on the sheet
export const THEMES = [
  {
    id: 'orbital', name: 'NOVA-9 ORBITAL', tag: 'Station circuit', accent: '#29e6ff',
    bg: '#05010d', fog: ['#12082e', 130, 420],
    light: { sun: [0.75, 0.55, -0.6], sunColor: '#fff4e6', sunPower: 1.25, sky: '#9aa6e8', ground: '#4a2f86', ambient: 0.4, fillColor: '#f2f3ff', fillPower: 0.62, horizon: ['#7a5cff', 0.7], reflect: 1, exposure: 1 },
    deck: 'station', deckTile: [4, 14], pipe: ['#7e82a0', '#a088a8'],
    build: { body: '#62668c', body2: '#797ea8', dark: '#23243c', dark2: '#3b3d62', trim: '#c3c8ea', accent: '#d63ac0', lamp: '#8fe9ff', kerb: ['#e9eaff', '#c22aa6'], check: ['#f2f2ff', '#17162a'], hazard: ['#e6b53a', '#1c1a26'] },
    hullTint: '#c4bcff', gateTint: '#ffffff',
    rail: '#ff2bd6', cap: '#ffd6f6', guide: '#29e6ff',
    beacons: ['#29e6ff', '#ff2bd6', '#29e6ff', '#ffe600'], rings: ['#29e6ff', '#ff2bd6', '#ffe600'], beam: '#6a5cff',
    block: { style: 'barrier', skin: 'armor', mark: ['#ff4a22', '#f5ecec'], lamp: '#ff7a3a', trim: '#c9cde6', dark: '#262640', wet: [0.75, 0.6] },
    sky: {
      kind: 'orbital', haze: { up: '#060212', down: '#0a0420', sun: ['#6a5cff', 0.06, 6] },
      palette: ['#4a1fb0', '#a02c94', '#1f5ad8', '#ff9ad8', '#cfd8ff', '#ffd9a8', '#b58a9a'],
      sun: { color: '#ffffff', gain: 6, glowColor: '#b4baff', glow: 0.6, size: 0.028, tight: 12, rays: true }, drift: 0.05,
      cardPalette: ['#5a2a9c', '#e0587a', '#ffb070', '#8f9cff', '#aab4dc', '#ffe6c0', '#c08a80'],
      cards: [
        { at: [-0.55, 0.3, -1], wide: 50, rect: [0, 0, 1, 0.625] },
        { at: [-0.2, 0.75, 0.5], wide: 5, rect: [0, 0.64, 0.25, 0.25] },
        { at: [0.5, 0.5, 0.9], wide: 2.6, rect: [0.26, 0.64, 0.25, 0.25] },
      ],
      stars: { count: 1700, tints: ['#ffffff', '#c9b8ff', '#9fe8ff', '#ffd9a0', '#ff9ad8'] },
      wheel: { at: [0.9, 0.42, 0.25], tilt: [0.5, -0.7, 0.2], away: 520, rate: 0.05 },
    },
    props: 'satellites',
    signs: [
      ['NOVA-9 ORBITAL', 'CIRCUIT 07 // LASER LEAGUE', '#29e6ff'],
      ['KUROI DYNAMICS', 'REACTORS YOU CAN TRUST', '#ff2bd6'],
      ['ZERO-G NOODLES', 'DECK 4 · OPEN ALL CYCLE', '#ffe600'],
      ['HYPERLANE 7', 'KEEP CLEAR OF THE WALLS', '#39ff14'],
      ['SYNTH//CORP', 'UPGRADE YOUR EVERYTHING', '#a35cff'],
      ['DOCK 04', 'AIRLOCK CYCLING', '#29e6ff'],
    ],
  },
  {
    id: 'nebula', name: 'VEIL NEBULA', tag: 'Crystal drift', accent: '#19f5c1',
    bg: '#020812', fog: ['#061c28', 130, 440],
    light: { sun: [-0.5, 0.45, -0.8], sunColor: '#b8fff0', sunPower: 1.0, sky: '#6ac8c4', ground: '#5a3288', ambient: 0.45, fillColor: '#eefaff', fillPower: 0.66, horizon: ['#19c5a8', 0.8], reflect: 1.1, exposure: 1 },
    deck: 'crystal', deckTile: [4, 14], deckSkin: { blur: 0.14 }, pipe: ['#7a9292', '#9c8aa8'],
    build: { body: '#2f6d78', body2: '#478f96', dark: '#0f2630', dark2: '#1f4350', trim: '#bfe6e0', accent: '#d6a24a', lamp: '#ffd9a0', kerb: ['#e6fff8', '#12806c'], check: ['#effffb', '#0c2028'], hazard: ['#ffd27a', '#10242c'] },
    hullTint: '#bff6ff', gateTint: '#ffffff',
    rail: '#10b08c', cap: '#c8f2e6', guide: '#ffd27a',
    beacons: ['#19f5c1', '#ff5ad1', '#ffd27a', '#19f5c1'], rings: ['#19f5c1', '#ffd27a', '#ff5ad1'], beam: '#2ab8a8',
    block: { style: 'crystal', skin: 'shard', mark: ['#ffc65a', '#1a2030'], lamp: '#ffb43a', trim: '#cfeee8', dark: '#12303a', wet: [1, 0.6] },
    sky: {
      kind: 'veil', haze: { up: '#061226', down: '#150a30', sun: ['#3affd8', 0.05, 6] },
      palette: ['#6a2ac8', '#12c8b0', '#2a5ae0', '#c8fff0', '#ffb8a0', '#ff6ad0', '#ffffff'],
      sun: { color: '#ffffff', gain: 6, glowColor: '#a8fff0', glow: 0.6, size: 0.014, tight: 13, rays: true }, drift: 0.07,
      cardPalette: ['#1c3a80', '#2aa0a8', '#a8f0dc', '#9fffe8', '#ffffff', '#ff9ad8', '#ffffff'],
      cards: [
        { at: [0.6, 0.4, -0.9], wide: 7, rect: [0, 0, 0.5, 0.5] },
        { at: [0.8, -0.25, -0.6], wide: 26, rect: [0.5, 0, 0.5, 0.5] },
        { at: [0.3, 0.6, 0.8], wide: 20, rect: [0, 0.5, 0.5, 0.5] },
        { at: [-0.75, -0.35, 0.55], wide: 20, rect: [0.5, 0.5, 0.5, 0.5] },
      ],
      stars: { count: 2400, tints: ['#ffffff', '#9ffff0', '#ffd9a0', '#ff9ad8', '#a8c8ff'] },
    },
    props: 'crystals',
    signs: [
      ['VEIL NEBULA', 'CIRCUIT 12 // LASER LEAGUE', '#19f5c1'],
      ['STARGLASS CO.', 'GROWN, NEVER CUT', '#ffd27a'],
      ['DRIFT BEACON 3', 'NO GROUND FOR 40 LIGHT-YEARS', '#ff7ad9'],
      ['LUMEN DEEP', 'MIND THE SHARDS', '#9ffff0'],
      ['AURORA FUEL', 'BURN BRIGHT', '#ffd27a'],
      ['QUIET SECTOR', 'YOUR ENGINE IS THE ONLY SOUND', '#19f5c1'],
    ],
  },
  {
    id: 'coast', name: 'CHROME COAST', tag: 'Steel on the sand', accent: '#ff8a3c',
    bg: '#2a1448', fog: ['#64294a', 150, 480],
    light: { sun: [0.05, 0.2, -1], sunColor: '#ffb070', sunPower: 1.25, sky: '#8a78d0', ground: '#8a4a62', ambient: 0.42, fillColor: '#fff2ea', fillPower: 0.62, horizon: ['#ff8a4a', 0.45], reflect: 0.75, exposure: 1 },
    deck: 'steel', deckTile: [4, 14], deckSkin: { gloss: 0.6, blur: 0.36 }, pipe: ['#6c727e', '#92766e'],
    build: { body: '#98a1b0', body2: '#c2c9d4', dark: '#2b303b', dark2: '#535b6a', trim: '#eef2f8', accent: '#e8702a', lamp: '#ffb27a', kerb: ['#fff6ea', '#e2571e'], check: ['#ffffff', '#1a1d26'], hazard: ['#ffb02a', '#1b1c22'], metal: 0.6 },
    hullTint: '#ffffff', gateTint: '#ffffff',
    rail: '#ff8a3c', cap: '#fff0d6', guide: '#3af0e0',
    beacons: ['#ff8a3c', '#3af0e0', '#ff5a8a', '#ffe14d'], rings: ['#ff8a3c', '#3af0e0', '#ff5a8a'], beam: '#ff9a7a',
    block: { style: 'bollards', skin: 'chrome', mark: ['#ff6a1a', '#fff4e6'], lamp: '#ff8a2a', trim: '#eef2f8', dark: '#2a2f3a', metal: 0.7, wet: [1, 0.55] },
    sky: {
      kind: 'coast', haze: { up: '#23124e', down: '#241a4c', sun: ['#ff7a30', 0.26, 10] },
      palette: ['#ff7a3c', '#e0508a', '#4a2468', '#ffd08a', '#10205a', '#1f9a9a', '#e8b080'],
      sun: { color: '#ffd890', gain: 3.4, glowColor: '#ff9a4a', glow: 0.42, size: 0.075, tight: 6 }, drift: 0.10, shimmer: ['#ffd08a', 0.9],
      cardPalette: ['#ff7a3c', '#e0508a', '#4a2468', '#ffd08a', '#10205a', '#1f9a9a', '#e8b080'],
      cards: [{ at: [-0.62, 0.088, -1], wide: 34, rect: [0, 0, 1, 0.25] }],
      stars: { count: 420, tints: ['#ffffff', '#ffd9c0', '#c9b8ff'], minY: 0.35 },
    },
    props: 'palms',
    signs: [
      ['CHROME COAST', 'CIRCUIT 03 // LASER LEAGUE', '#ff8a3c'],
      ['SUNSET SURF CLUB', 'BOARDS · BIKES · BAD IDEAS', '#3af0e0'],
      ['TIDE IS OUT', 'THROTTLE IS NOT', '#ffe14d'],
      ['MIRROR FINISH', 'POLISHED DAILY BY THE WIND', '#ffffff'],
      ['COCO VOLT', 'ICED · CHARGED · 2 CR', '#ff5a8a'],
      ['LAST LIGHT', 'RIDE IT TO THE HORIZON', '#ff8a3c'],
    ],
  },
  {
    id: 'city', name: 'NEON DISTRICT', tag: 'Midnight skyline', accent: '#ffe600',
    bg: '#070816', fog: ['#2a1c34', 130, 460],
    light: { sun: [-0.5, 0.6, -0.8], sunColor: '#b4c8ff', sunPower: 0.85, sky: '#6a78c0', ground: '#b87440', ambient: 0.45, fillColor: '#f6f6ff', fillPower: 0.72, horizon: ['#ffc080', 0.6], reflect: 0.95, exposure: 1 },
    deck: 'asphalt', deckTile: [4, 14], deckSkin: { blur: 0.2 }, pipe: ['#a4a8b8', '#b4aa9a'],
    build: { body: '#5a6072', body2: '#757c90', dark: '#1d2029', dark2: '#363b49', trim: '#b4bccd', accent: '#e8b41e', lamp: '#ffd98a', kerb: ['#f4f4f0', '#d5202c'], check: ['#f6f6f6', '#14151c'], hazard: ['#ffc21e', '#17181e'] },
    hullTint: '#c8ccdc', gateTint: '#ffffff',
    rail: '#f0b400', cap: '#fff8c0', guide: '#ff3355',
    beacons: ['#ffe600', '#ff3355', '#29a8ff', '#ffe600'], rings: ['#ffe600', '#29a8ff', '#ff3355'], beam: '#8a8030',
    block: { style: 'jersey', skin: 'concrete', mark: ['#ffc21e', '#17181e'], lamp: '#ff9a1a', trim: '#8f8f8c', dark: '#3a3c44', metal: 0, wet: [0.25, 0.5] },
    sky: {
      kind: 'city', haze: { up: '#070a20', down: '#120c1c', sun: ['#8a9cff', 0.08, 12] },
      palette: ['#3a2a68', '#ff9a3c', '#dfe6ff', '#141a30', '#ffc070', '#ff3a5a', '#4ac8ff'],
      sun: { color: '#dfe6ff', gain: 1, glow: 0.13, size: 0, tight: 11 }, drift: 0.12, shimmer: ['#ffc070', 0.35],
      cardPalette: ['#3a2a68', '#ff9a3c', '#dfe6ff', '#141a30', '#ffc070', '#ff3a5a', '#4ac8ff'],
      cards: [{ at: [-0.5, 0.6, -0.8], wide: 9, rect: [0, 0, 0.5, 0.5], lit: [0.55, 0.35, 0.75] }],
      stars: { count: 300, tints: ['#ffffff', '#c9d8ff'], minY: 0.3, flights: 7, flightTints: ['#ffd0a0', '#ff4a4a', '#a8dcff'] },
      skyline: {
        wall: '#141830', gain: 0.9, signs: ['#ff3355', '#ffb030', '#3aa8ff', '#ff4a9a'],
        rows: [
          { away: 520, count: 90, tall: [30, 190], wide: [14, 34], clear: 0.38 },
          { away: 430, count: 64, tall: [24, 170], wide: [14, 32], clear: 0.62 },
          { away: 340, count: 38, tall: [16, 120], wide: [14, 30], clear: 0.85 },
        ],
      },
    },
    props: 'towers',
    signs: [
      ['NEON DISTRICT', 'CIRCUIT 01 // LASER LEAGUE', '#ffe600'],
      ['OVERPASS 88', 'NO STOPPING · NO EXITS', '#ff3355'],
      ['RAMEN TILL DAWN', 'LEVEL 212 · TAKE THE LIFT', '#ff7a00'],
      ['METRO GRID', 'POWERED BY YOUR COMMUTE', '#29a8ff'],
      ['SKYLINE LOFTS', 'NOW LEASING FLOORS 300-340', '#ff2bd6'],
      ['ROAD WORK AHEAD', 'IT IS ALWAYS AHEAD', '#ffb020'],
    ],
  },
  {
    id: 'forge', name: 'MAGMA FORGE', tag: 'Basalt run', accent: '#ff5a14',
    bg: '#0a0303', fog: ['#2a0a06', 120, 400],
    light: { sun: [0.35, -0.45, -0.8], sunColor: '#ffbe98', sunPower: 1.15, sky: '#6a5058', ground: '#e05a20', ambient: 0.45, fillColor: '#fff2ec', fillPower: 0.72, horizon: ['#ff7a40', 0.35], reflect: 0.7, exposure: 1 },
    deck: 'basalt', deckTile: [4, 14], deckSkin: { gloss: 0.55 }, pipe: ['#a8a0a0', '#b0968c'],
    build: { body: '#4c5462', body2: '#667080', dark: '#171a20', dark2: '#2c323c', trim: '#b4c0ce', accent: '#e8541a', lamp: '#ffb45a', kerb: ['#f4f6f8', '#b8260e'], check: ['#fff1e0', '#1c1210'], hazard: ['#ffb82a', '#1e1412'], metal: 0.3 },
    hullTint: '#ffd0b8', gateTint: '#ffffff',
    rail: '#ff3b1a', cap: '#ffe0b0', guide: '#ffb03a',
    beacons: ['#ff5a14', '#ffb03a', '#ff2a3a', '#ffe14d'], rings: ['#ff5a14', '#ffb03a', '#ff2a3a'], beam: '#a03a1a',
    block: { style: 'basalt', skin: 'rock', mark: ['#ffb82a', '#1e1412'], lamp: '#ff7a1a', trim: '#7c8694', dark: '#20242c', wet: [0.45, 0.5] },
    sky: {
      kind: 'forge', haze: { up: '#100505', down: '#160505', sun: ['#ff5a14', 0.08, 5] },
      palette: ['#0b0809', '#3a2a2a', '#ff4a10', '#ffa030', '#ffe08a', '#ffffff', '#ffffff'],
      sun: { color: '#ff7a2a', gain: 0, glow: 0.10, size: 0, tight: 3 }, drift: 0.10, shimmer: ['#ff7a20', 0.14],
      cardPalette: ['#0c0808', '#3a2420', '#ff4a10', '#ffa030', '#ffe08a', '#ffffff', '#ffffff'],
      cards: [{ at: [0.35, 0.35, -0.8], wide: 62, rect: [0, 0, 1, 0.7] }],
      embers: { count: 1100, box: 110, rise: [1.5, 5, 0.8], cool: ['#ff4a08', 2.5], hot: ['#ffb040', 6] },
    },
    props: 'spires',
    signs: [
      ['MAGMA FORGE', 'CIRCUIT 09 // LASER LEAGUE', '#ff5a14'],
      ['CALDERA WORKS', 'CAST IN ONE POUR', '#ffb03a'],
      ['HOT ZONE', 'TYRES MAY SOFTEN', '#ff2a3a'],
      ['ANVIL & SONS', 'HAMMERING SINCE THE CRUST COOLED', '#ffd27a'],
      ['VENT 6', 'ERUPTING ON SCHEDULE', '#ff5a14'],
      ['SLAG BAR', 'DRINKS SERVED MOLTEN', '#ffb03a'],
    ],
  },
];
// Signs every circuit shares.
export const COMMON_SIGNS = [
  ['ANTE UP', 'SURVIVORS SPLIT THE POT', '#ff7a00'],
  ['LAST ONE RIDING', 'TAKES IT ALL', '#ff2a3a'],
];
export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];
export { basaltTexture };
