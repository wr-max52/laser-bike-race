// The five circuits. They all ride exactly the same: a theme only changes colors,
// textures, the sky, the scenery beside the track and what roadblocks look like.
import { canvasTex, rng, grain, once, deckTexture, hullTexture, hazardTexture } from './textures.js';

// Draws something that must tile, by repeating it across the canvas edges.
const wrapped = (w, h, draw) => { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) draw(dx, dy); };

// ---------- Riding surfaces ----------
// Every circuit's `deckTile` says how many tiles fit across the pipe and how many
// meters one runs along it: four across and 14 m, so a tile is two lanes wide.
// Drawn on a 64 grid but shown two lanes wide (see `deckTile`), so each cell is about
// 2 m across; the canvas is twice as fine to keep its edges sharp at that size.
const hexDeck = () => once('deck-hex', () => canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#03121a';
  g.fillRect(0, 0, w, h);
  const fills = ['#08222e', '#0a2937', '#0e1a33', '#071a25'];
  for (let row = -1; row <= 4; row++) for (let col = -1; col <= 4; col++) {
    const cx = col * 16 + (row & 1 ? 8 : 0), cy = row * 16;
    const r = (row + 4) % 4, c = (col + 4) % 4;
    g.beginPath();
    g.moveTo(cx, cy - 10.67); g.lineTo(cx + 8, cy - 5.33); g.lineTo(cx + 8, cy + 5.33);
    g.lineTo(cx, cy + 10.67); g.lineTo(cx - 8, cy + 5.33); g.lineTo(cx - 8, cy - 5.33);
    g.closePath();
    const lit = (r === 1 && c === 2) || (r === 3 && c === 0);
    g.fillStyle = lit ? '#22124e' : fills[(r * 3 + c * 5 + r * c) % 4];
    g.fill();
    g.strokeStyle = '#0e3d48'; g.lineWidth = 0.5;
    g.stroke();
    // A facet highlight on the upper-left edge of each cell.
    g.strokeStyle = 'rgba(160,255,240,0.08)'; g.lineWidth = 0.3;
    g.beginPath(); g.moveTo(cx - 6.8, cy - 4.4); g.lineTo(cx, cy - 9.2); g.stroke();
    if (lit) { g.fillStyle = '#c85aae'; g.fillRect(cx - 0.6, cy - 0.6, 1.2, 1.2); }
  }
  // One amber dash per tile on the lane line.
  g.fillStyle = '#9a7324';
  g.fillRect(0, 6, 0.4, 20); g.fillRect(w - 0.4, 6, 0.4, 20);
}, { scale: 16 }));

const chromeDeck = () => once('deck-chrome', () => canvasTex(128, 128, (g, w, h) => {
  const rand = rng(52);
  // Bands of sky and ground reflected in polished steel, kept below mid grey so the
  // bikes and the neon stay the brightest things on screen.
  const grad = g.createLinearGradient(0, 0, w, 0);
  for (const [at, col] of [[0, '#222a33'], [0.18, '#3f4c5b'], [0.3, '#687a90'], [0.38, '#384451'], [0.62, '#20272f'], [0.82, '#4a596b'], [1, '#222a33']]) grad.addColorStop(at, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // Brushed along the direction you ride.
  g.save(); g.transform(0, 1, 1, 0, 0, 0); grain(g, rand, 0, 0, h, w, 0.11); g.restore();
  // Two planks, one per lane. Their end joints are staggered like floorboards.
  g.fillStyle = '#080b10';
  g.fillRect(63.5, 0, 1, h); g.fillRect(0, 0, 64, 0.8); g.fillRect(64, 64, 64, 0.8);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fillRect(64.5, 0, 0.4, h); g.fillRect(0, 0.8, 64, 0.4); g.fillRect(64, 64.8, 64, 0.4);
  // A pair of rivets at each end joint.
  g.fillStyle = '#93a3b6';
  for (const [x, y] of [[8, 4], [56, 4], [8, 124], [56, 124], [72, 60], [120, 60], [72, 68], [120, 68]]) g.fillRect(x, y, 1, 1);
  // One hot seam per tile, and one teal marker dash on the plank joint between.
  g.fillStyle = '#5c260c'; g.fillRect(0, 0, 2, h);
  g.fillStyle = '#f07a30'; g.fillRect(0.6, 0, 0.8, h);
  g.fillStyle = '#2fd0c2'; g.fillRect(63.3, 20, 1.4, 14);
}));

const asphaltDeck = () => once('deck-asphalt', () => canvasTex(128, 128, (g, w, h) => {
  const rand = rng(64);
  g.fillStyle = '#0c0d13';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rand() < 0.6 ? `rgba(200,205,230,${0.03 + rand() * 0.06})` : `rgba(0,0,0,${0.2 + rand() * 0.3})`;
    g.fillRect(rand() * w, rand() * h, 0.25 + rand() * 0.4, 0.25 + rand() * 0.4);
  }
  // Tyre wear: a slightly paler band down the middle of each lane.
  for (const x of [32, 96]) {
    const worn = g.createLinearGradient(x - 16, 0, x + 16, 0);
    worn.addColorStop(0, 'rgba(120,125,150,0)'); worn.addColorStop(0.5, 'rgba(120,125,150,0.07)'); worn.addColorStop(1, 'rgba(120,125,150,0)');
    g.fillStyle = worn; g.fillRect(x - 16, 0, 32, h);
  }
  // Tar repairs.
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 0.7;
  for (let i = 0; i < 5; i++) {
    let x = rand() * w, y = rand() * h;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (rand() - 0.5) * 9; y += 3 + rand() * 5; g.lineTo(x, y); }
    g.stroke();
  }
  // One faded direction arrow, in one lane.
  g.fillStyle = '#343848';
  g.beginPath(); g.moveTo(32, 70); g.lineTo(38, 79); g.lineTo(34, 79); g.lineTo(34, 100); g.lineTo(30, 100); g.lineTo(30, 79); g.lineTo(26, 79); g.fill();
  // A drain grate in the other.
  g.fillStyle = '#1a1c25'; g.fillRect(90, 18, 12, 9);
  g.fillStyle = '#000'; for (let i = 0; i < 4; i++) g.fillRect(91, 19.5 + i * 2, 10, 0.9);
  // Lane paint: one long yellow dash per tile, and a thin worn line between.
  g.fillStyle = '#b08e18'; g.fillRect(-0.8, 8, 1.6, 44); g.fillRect(w - 0.8, 8, 1.6, 44);
  g.fillStyle = '#5d6274'; g.fillRect(63.6, 0, 0.8, h);
  // Expansion joint and one cat's-eye reflector.
  g.fillStyle = 'rgba(0,0,0,0.8)'; g.fillRect(0, 0, w, 0.8);
  g.fillStyle = '#29c8ff'; g.fillRect(63.3, 96, 1.4, 1.6);
}));

const basaltDeck = () => once('deck-basalt', () => canvasTex(128, 128, (g, w, h) => {
  const rand = rng(86);
  g.fillStyle = '#0c0605';
  g.fillRect(0, 0, w, h);
  grain(g, rand, 0, 0, w, h, 0.09);
  for (let i = 0; i < 70; i++) {
    const x = rand() * w, y = rand() * h, r = 4 + rand() * 11, a = 0.1 + rand() * 0.16;
    g.fillStyle = rand() < 0.5 ? `rgba(70,30,18,${a})` : `rgba(0,0,0,${a * 1.5})`;
    wrapped(w, h, (dx, dy) => { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); });
  }
  // Cracks with lava showing through: dark red halo, orange core. Kept thin and few so
  // they never read as a laser wall.
  const cracks = [];
  for (let i = 0; i < 4; i++) {
    let x = rand() * w, y = rand() * h, a = rand() * Math.PI * 2;
    const pts = [[x, y]];
    for (let k = 0; k < 5 + rand() * 4; k++) { a += (rand() - 0.5) * 1.3; const l = 5 + rand() * 9; x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]); }
    cracks.push(pts);
  }
  g.lineJoin = 'round';
  for (const [col, lw] of [['#2c0903', 1.5], ['#8f2e0a', 0.4]]) {
    g.strokeStyle = col; g.lineWidth = lw;
    for (const pts of cracks) wrapped(w, h, (dx, dy) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy)));
      g.stroke();
    });
  }
  // Forged iron bands holding the slabs together: one down each tile, one across it,
  // and a plain joint between the two lanes.
  g.fillStyle = '#1e1614'; g.fillRect(0, 0, 2, h); g.fillRect(0, 0, w, 1.4);
  g.fillStyle = 'rgba(255,170,120,0.18)'; g.fillRect(2, 0, 0.4, h);
  g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(63.6, 0, 0.8, h);
  g.fillStyle = '#6e4636';
  for (let y = 8; y < h; y += 24) g.fillRect(0.5, y, 1, 1);
}));

// ---------- Outside of the pipe: plates with scattered lights ----------
const plates = (key, seed, { base, plate, vary = 14, hi, lights, band }) => once('hull-' + key, () => canvasTex(64, 64, (g, w, h) => {
  const rand = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) {
    const off = (y / 16) % 2 ? 12 : 0;
    for (let x = -off; x < w; x += 24) {
      const v = Math.floor(rand() * vary);
      g.fillStyle = `rgb(${plate[0] + v},${plate[1] + v},${plate[2] + v})`;
      g.fillRect(x + 1, y + 1, 22, 14);
      grain(g, rand, Math.max(0, x + 1), y + 1, 22, 14, 0.1);
      g.fillStyle = hi;
      g.fillRect(x + 1, y + 1, 22, 1);
    }
  }
  for (let i = 0; i < 26; i++) {
    g.fillStyle = lights[Math.floor(rand() * lights.length)];
    const x = Math.floor(rand() * 30) * 2 + 2, y = Math.floor(rand() * 4) * 16 + 5 + Math.floor(rand() * 2) * 5;
    g.fillRect(x, y, rand() < 0.3 ? 3 : 1, 1);
  }
  g.fillStyle = band;
  g.fillRect(0, 31, w, 2);
}));

// ---------- Roadblock skins ----------
// Crystal shards: dark at the root, bright at the tip (the top of the canvas).
const crystalTexture = () => once('block-crystal', () => canvasTex(32, 32, (g, w, h) => {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#c8fff4'); grad.addColorStop(0.25, '#19d5b1'); grad.addColorStop(0.7, '#0a5a70'); grad.addColorStop(1, '#141048');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.6;
  for (let x = -h; x < w; x += 8) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 12, 0); g.stroke(); }
  g.strokeStyle = 'rgba(255,122,217,0.4)';
  for (let x = 4; x < w + h; x += 16) { g.beginPath(); g.moveTo(x, h); g.lineTo(x - 9, 0); g.stroke(); }
}));

// Chrome posts: vertical streaks of reflected sky, with two warning rings.
const chromeTexture = () => once('block-chrome', () => canvasTex(32, 32, (g, w, h) => {
  const rand = rng(9);
  const grad = g.createLinearGradient(0, 0, w, 0);
  for (const [at, col] of [[0, '#1c232c'], [0.12, '#6d8296'], [0.2, '#dfeaf5'], [0.27, '#5a6c80'], [0.5, '#1a2028'], [0.66, '#a8563a'], [0.74, '#ffb27a'], [0.82, '#4a3040'], [1, '#1c232c']]) grad.addColorStop(at, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.save(); g.transform(0, 1, 1, 0, 0, 0); grain(g, rand, 0, 0, h, w, 0.12); g.restore();
  g.fillStyle = '#0a0d12'; g.fillRect(0, 5, w, 5); g.fillRect(0, 26, w, 3);
  g.fillStyle = '#ff7a1a'; g.fillRect(0, 6, w, 3);
  g.fillStyle = '#ffd9a8'; g.fillRect(0, 7.2, w, 0.6);
  g.fillStyle = '#3af0e0'; g.fillRect(0, 27, w, 1);
}));

// Concrete crash barrier with hazard paint.
const concreteTexture = () => once('block-concrete', () => canvasTex(32, 32, (g, w, h) => {
  const rand = rng(14);
  g.fillStyle = '#3b3e48';
  g.fillRect(0, 0, w, h);
  grain(g, rand, 0, 0, w, h, 0.14);
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(0,0,0,${rand() * 0.3})`; g.fillRect(rand() * w, rand() * h, 0.6, 0.6); }
  // Yellow and black stripes.
  g.save();
  g.beginPath(); g.rect(0, 7, w, 10); g.clip();
  g.fillStyle = '#e0b400'; g.fillRect(0, 7, w, 10);
  g.fillStyle = '#0c0c10';
  for (let x = -16; x < w + 16; x += 8) { g.beginPath(); g.moveTo(x, 17); g.lineTo(x + 4, 17); g.lineTo(x + 14, 7); g.lineTo(x + 10, 7); g.fill(); }
  g.restore();
  g.fillStyle = '#16171c'; g.fillRect(0, 6, w, 1); g.fillRect(0, 17, w, 1);
  // Grime and a formwork seam low down, a worn lip on top.
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 26, w, 6);
  g.fillStyle = '#22242c'; g.fillRect(0, 22, w, 0.7); g.fillRect(15.6, 18, 0.7, 14);
  g.fillStyle = '#6a6e7c'; g.fillRect(0, 0, w, 1.5);
  g.fillStyle = '#ff3355'; g.fillRect(3, 3, 3, 1.4); g.fillRect(19, 3, 3, 1.4);
}));

// Basalt: dark rock with lava in the joints. Also wraps the rock spires beside the track.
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
    bg: '#05010d', fog: ['#160a38', 60, 420],
    light: { sun: [0.75, 0.55, -0.6], sunColor: '#fff4e6', sunPower: 1.0, sky: '#8f9cff', ground: '#5a3a9a', ambient: 0.7, fillColor: '#dfe4ff', fillPower: 0.8, horizon: ['#7a5cff', 0.9], reflect: 1, exposure: 1 },
    deck: deckTexture, deckTile: [4, 14], pipe: ['#a9b6ff', '#ff7ad9'],
    hull: hullTexture, hullTint: '#c4bcff', gateTint: '#d6d0ff',
    rail: '#ff2bd6', cap: '#ffd6f6', guide: '#29e6ff',
    beacons: ['#29e6ff', '#ff2bd6', '#29e6ff', '#ffe600'], rings: ['#29e6ff', '#ff2bd6', '#ffe600'], beam: '#6a5cff',
    block: { style: 'barrier', tex: hazardTexture, edge: '#ff8a3c' },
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
    bg: '#020812', fog: ['#082430', 60, 440],
    light: { sun: [-0.5, 0.45, -0.8], sunColor: '#b8fff0', sunPower: 0.75, sky: '#4fd0c8', ground: '#7a3fae', ambient: 0.85, fillColor: '#d4f4ff', fillPower: 0.85, horizon: ['#19c5a8', 0.8], reflect: 1.1, exposure: 1 },
    deck: hexDeck, deckTile: [4, 14], pipe: ['#86bfb6', '#b8709e'],
    hull: () => plates('veil', 31, { base: '#03090d', plate: [8, 24, 32], hi: 'rgba(120,230,220,0.2)', lights: ['#7ff4ff', '#ffd27a', '#ff7ad9'], band: '#0f4a55' }),
    hullTint: '#bff6ff', gateTint: '#d0fff4',
    rail: '#10b08c', cap: '#c8f2e6', guide: '#ffd27a',
    beacons: ['#19f5c1', '#ff5ad1', '#ffd27a', '#19f5c1'], rings: ['#19f5c1', '#ffd27a', '#ff5ad1'], beam: '#2ab8a8',
    block: { style: 'crystal', tex: crystalTexture, edge: '#c8fff4', base: '#0a3a44' },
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
    bg: '#2a1448', fog: ['#8a3e58', 70, 480],
    light: { sun: [0.05, 0.2, -1], sunColor: '#ffb070', sunPower: 1.15, sky: '#a878d8', ground: '#b0708a', ambient: 0.65, fillColor: '#ffe8d8', fillPower: 0.7, horizon: ['#ff8a4a', 0.45], reflect: 0.75, exposure: 1 },
    deck: chromeDeck, deckTile: [4, 14], pipe: ['#ffffff', '#ffb890'],
    hull: () => plates('chrome', 32, { base: '#0c1016', plate: [58, 68, 82], vary: 30, hi: 'rgba(255,255,255,0.45)', lights: ['#ff8a3c', '#7ff4ff', '#ffffff'], band: '#8a4420' }),
    hullTint: '#ffffff', gateTint: '#ffffff',
    rail: '#ff8a3c', cap: '#fff0d6', guide: '#3af0e0',
    beacons: ['#ff8a3c', '#3af0e0', '#ff5a8a', '#ffe14d'], rings: ['#ff8a3c', '#3af0e0', '#ff5a8a'], beam: '#ff9a7a',
    block: { style: 'bollards', tex: chromeTexture, edge: '#fff0d6', base: '#1a1f28', glow: '#ff7a1a' },
    sky: {
      kind: 'coast', haze: { up: '#23124e', down: '#241a4c', sun: ['#ff7a30', 0.42, 9] },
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
    bg: '#070816', fog: ['#38263c', 60, 460],
    light: { sun: [-0.5, 0.6, -0.8], sunColor: '#b4c8ff', sunPower: 0.6, sky: '#5a68b8', ground: '#e09050', ambient: 0.8, fillColor: '#eef0ff', fillPower: 1.0, horizon: ['#ffa040', 1.1], reflect: 1.1, exposure: 1 },
    deck: asphaltDeck, deckTile: [4, 14], pipe: ['#d0d8f0', '#ffe08a'],
    hull: () => plates('city', 33, { base: '#050608', plate: [24, 26, 32], hi: 'rgba(200,210,255,0.16)', lights: ['#ffd27a', '#ffd27a', '#ff3355', '#7ff4ff'], band: '#4a4020' }),
    hullTint: '#c8ccdc', gateTint: '#d8dcec',
    rail: '#f0b400', cap: '#fff8c0', guide: '#ff3355',
    beacons: ['#ffe600', '#ff3355', '#29a8ff', '#ffe600'], rings: ['#ffe600', '#29a8ff', '#ff3355'], beam: '#8a8030',
    block: { style: 'jersey', tex: concreteTexture, edge: '#ffb020', glow: '#ffb020' },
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
    bg: '#0a0303', fog: ['#380e08', 55, 400],
    light: { sun: [0.35, -0.45, -0.8], sunColor: '#ff6a28', sunPower: 1.3, sky: '#5a4048', ground: '#ff6a28', ambient: 0.8, fillColor: '#ffe8dc', fillPower: 0.95, horizon: ['#ff4a10', 0.9], reflect: 1, exposure: 1 },
    deck: basaltDeck, deckTile: [4, 14], pipe: ['#ffd8b8', '#ff6a3a'],
    hull: () => plates('forge', 34, { base: '#060303', plate: [32, 19, 15], hi: 'rgba(255,160,110,0.18)', lights: ['#ff5a14', '#ffb03a', '#ff2a1a'], band: '#5a1a08' }),
    hullTint: '#ffd0b8', gateTint: '#ffdcc8',
    rail: '#ff3b1a', cap: '#ffe0b0', guide: '#ffb03a',
    beacons: ['#ff5a14', '#ffb03a', '#ff2a3a', '#ffe14d'], rings: ['#ff5a14', '#ffb03a', '#ff2a3a'], beam: '#a03a1a',
    block: { style: 'basalt', tex: basaltTexture, edge: '#ff8a3c', glow: '#b02c08' },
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
