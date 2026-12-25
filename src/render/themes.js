// The five circuits. They all ride exactly the same: a theme only changes colors,
// textures, the sky, the scenery beside the track and what roadblocks look like.
import { canvasTex, rng, grain, once, nebulaTexture } from './textures.js';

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

// City towers: a dark facade with a grid of windows, some lit. Tinted per building.
export const windowTexture = () => once('windows', () => canvasTex(64, 64, (g, w, h) => {
  const rand = rng(202);
  g.fillStyle = '#0b0c14';
  g.fillRect(0, 0, w, h);
  const lit = ['#ffd9a0', '#ffe9c8', '#9fe8ff', '#ff9ad8', '#fff2a0'];
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
    const r = rand();
    g.fillStyle = r < 0.32 ? lit[Math.floor(rand() * lit.length)] : r < 0.5 ? '#2a3350' : '#151a2c';
    g.fillRect(x + 1.5, y + 2, 5, 4);
  }
  g.fillStyle = '#05060a';
  for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 1.2);
}));

// ---------- Skies: wrapped around the whole view. The top half of the canvas is above the horizon. ----------
const veilSky = () => once('sky-veil', () => canvasTex(256, 128, (g, w, h) => {
  const rand = rng(301);
  g.fillStyle = '#020812';
  g.fillRect(0, 0, w, h);
  const blob = (x, y, r, c, a) => {
    for (const dx of [-w, 0, w]) {
      const grad = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
      grad.addColorStop(0, `rgba(${c},${a})`); grad.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = grad;
      g.fillRect(x + dx - r, y - r, r * 2, r * 2);
    }
  };
  // Two great arcs of gas crossing the sky, plus loose wisps.
  const cols = ['20,170,160', '200,50,160', '40,90,210', '210,150,50', '120,50,200'];
  for (let i = 0; i < 90; i++) {
    const t = rand();
    const arc = i % 2 ? 44 + Math.sin(t * Math.PI * 2) * 30 : 84 - Math.sin(t * Math.PI * 2 + 1) * 26;
    blob(t * w, arc + (rand() - 0.5) * 22, 8 + rand() * 26, cols[Math.floor(rand() * cols.length)], 0.06 + rand() * 0.12);
  }
  for (let i = 0; i < 30; i++) blob(rand() * w, rand() * h, 10 + rand() * 30, cols[Math.floor(rand() * cols.length)], 0.03 + rand() * 0.06);
  blob(70, 46, 26, '255,220,190', 0.18);
  blob(190, 86, 20, '190,255,240', 0.15);
  // Dark filaments.
  g.strokeStyle = 'rgba(0,4,10,0.5)';
  for (let i = 0; i < 40; i++) {
    let x = rand() * w, y = rand() * h;
    g.lineWidth = 0.6 + rand() * 2.4;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += 6 + rand() * 12; y += (rand() - 0.5) * 12; g.lineTo(x, y); }
    g.stroke();
  }
}, { scale: 4 }));

// Sunset over a shoreline that runs straight underneath you: sea on one side, sand on the other.
const coastSky = () => once('sky-coast', () => canvasTex(256, 128, (g, w, h) => {
  const rand = rng(404);
  const hz = h / 2;
  const sky = g.createLinearGradient(0, 0, 0, hz);
  for (const [at, col] of [[0, '#070624'], [0.45, '#2a1060'], [0.78, '#8a2a70'], [0.93, '#c05848'], [1, '#d07e48']]) sky.addColorStop(at, col);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, hz);
  // Long thin clouds, lit pink from below.
  for (let i = 0; i < 26; i++) {
    const x = rand() * w, y = 26 + rand() * 32, cw = 10 + rand() * 30;
    for (const dx of [-w, 0, w]) {
      g.fillStyle = 'rgba(40,14,70,0.6)'; g.beginPath(); g.ellipse(x + dx, y, cw, 1 + rand() * 1.2, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,130,150,0.45)'; g.fillRect(x + dx - cw * 0.7, y + 0.9, cw * 1.4, 0.4);
    }
  }
  // Sea (right half of the canvas).
  const sea = g.createLinearGradient(0, hz, 0, h);
  for (const [at, col] of [[0, '#a8506a'], [0.12, '#5a2a70'], [0.4, '#1c2266'], [1, '#070b2a']]) sea.addColorStop(at, col);
  g.fillStyle = sea;
  g.fillRect(w / 2, hz, w / 2, hz);
  for (let i = 0; i < 500; i++) {
    const y = hz + Math.pow(rand(), 1.6) * hz;
    g.fillStyle = `rgba(255,190,170,${0.05 + rand() * 0.12})`;
    g.fillRect(w / 2 + rand() * w / 2, y, 1 + rand() * 5 * (0.3 + (y - hz) / hz), 0.4);
  }
  // The sun's glitter path.
  for (let i = 0; i < 320; i++) {
    const y = hz + Math.pow(rand(), 1.5) * hz * 0.95, spread = 2 + (y - hz) * 0.3;
    g.fillStyle = `rgba(255,${180 + Math.floor(rand() * 50)},120,${0.35 + rand() * 0.5})`;
    g.fillRect(192 + (rand() - 0.5) * 2 * spread, y, 0.8 + rand() * 2.4, 0.45);
  }
  // Sand (left half): hazy far away, warm underneath you.
  const sand = g.createLinearGradient(0, hz, 0, h);
  for (const [at, col] of [[0, '#5a3554'], [0.25, '#7a4c52'], [1, '#a47a54']]) sand.addColorStop(at, col);
  g.fillStyle = sand;
  g.fillRect(0, hz, w / 2, hz);
  for (let i = 0; i < 900; i++) {
    const y = hz + Math.pow(rand(), 1.3) * hz;
    g.fillStyle = rand() < 0.5 ? `rgba(60,28,44,${0.1 + rand() * 0.2})` : `rgba(255,220,180,${0.05 + rand() * 0.12})`;
    g.fillRect(rand() * w / 2, y, 1 + rand() * 6 * (0.2 + (y - hz) / hz), 0.4);
  }
  // Surf where they meet: wet sand, then foam.
  for (const [edge, dir] of [[w / 2, 1], [0, -1], [w, -1]]) {
    for (let y = hz; y < h; y += 0.5) {
      const near = (y - hz) / hz, wob = Math.sin(y * 0.55) * 1.6 * near + Math.sin(y * 1.7) * 0.5 * near;
      g.fillStyle = 'rgba(50,26,50,0.55)'; g.fillRect(edge + wob - dir * (1 + near * 7), y, 1 + near * 7, 0.5);
      g.fillStyle = `rgba(255,240,235,${0.5 + near * 0.4})`; g.fillRect(edge + wob - (dir < 0 ? 0 : 0.3 + near * 2.2), y, 0.3 + near * 2.2, 0.5);
      if (near > 0.1) { g.fillStyle = 'rgba(255,240,235,0.3)'; g.fillRect(edge + wob + dir * (2 + near * 9) + Math.sin(y * 0.9) * near * 2, y, 0.3 + near * 1.2, 0.5); }
    }
  }
  // Far dunes and palms along the land horizon, a few islands out to sea.
  g.fillStyle = '#231238';
  for (let x = 0; x < w / 2; x += 3) { const r = 3 + rand() * 7; g.beginPath(); g.ellipse(x, hz + 0.3, r, 0.8 + rand() * 2.2, 0, Math.PI, Math.PI * 2); g.fill(); }
  for (const x of [150, 171, 232]) { g.beginPath(); g.ellipse(x, hz + 0.2, 5 + rand() * 5, 1 + rand() * 1.4, 0, Math.PI, Math.PI * 2); g.fill(); }
  g.strokeStyle = '#150a24'; g.fillStyle = '#150a24'; g.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    const x = 4 + rand() * 120, ph = 3 + rand() * 6, lean = (rand() - 0.5) * 2.4;
    g.lineWidth = 0.45;
    g.beginPath(); g.moveTo(x, hz); g.quadraticCurveTo(x + lean * 0.3, hz - ph * 0.5, x + lean, hz - ph); g.stroke();
    g.lineWidth = 0.4;
    for (let k = 0; k < 7; k++) {
      const a = Math.PI + (k / 6) * Math.PI, fl = 1.6 + rand() * 1.4;
      g.beginPath(); g.moveTo(x + lean, hz - ph);
      g.quadraticCurveTo(x + lean + Math.cos(a) * fl * 0.6, hz - ph + Math.sin(a) * fl * 0.6 - 0.6, x + lean + Math.cos(a) * fl, hz - ph + Math.sin(a) * fl * 0.3 + 0.8);
      g.stroke();
    }
  }
}, { scale: 4 }));

// A city at night that goes on forever: skyline all the way round, streets below.
const citySky = () => once('sky-city', () => canvasTex(256, 128, (g, w, h) => {
  const rand = rng(505);
  const hz = h / 2;
  const sky = g.createLinearGradient(0, 0, 0, hz);
  for (const [at, col] of [[0, '#02030a'], [0.55, '#0a0a22'], [0.85, '#2a1440'], [1, '#5a2a30']]) sky.addColorStop(at, col);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, hz);
  // Low cloud lit by the city.
  for (let i = 0; i < 40; i++) {
    const x = rand() * w, y = 22 + rand() * 34, r = 8 + rand() * 20;
    for (const dx of [-w, 0, w]) {
      const grad = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
      grad.addColorStop(0, `rgba(${rand() < 0.5 ? '90,40,110' : '120,60,50'},${0.1 + rand() * 0.14})`); grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.save(); g.translate(0, y); g.scale(1, 0.35); g.fillRect(x + dx - r, -r, r * 2, r * 2); g.restore();
    }
  }
  // Streets below: lights thinning out toward your feet, on a loose grid.
  g.fillStyle = '#04050a';
  g.fillRect(0, hz, w, hz);
  const haze = g.createLinearGradient(0, hz, 0, hz + 22);
  haze.addColorStop(0, 'rgba(120,50,60,0.55)'); haze.addColorStop(1, 'rgba(40,20,60,0)');
  g.fillStyle = haze; g.fillRect(0, hz, w, 22);
  for (let x = 0; x < w; x += 8) { g.fillStyle = `rgba(255,170,80,${0.08 + rand() * 0.14})`; g.fillRect(x + rand() * 3, hz, 0.4, hz); }
  for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(255,170,80,${0.08 + rand() * 0.12})`; g.fillRect(0, hz + 2 + Math.pow(k / 14, 1.8) * hz, w, 0.35); }
  const street = ['255,190,110', '255,150,70', '255,230,180', '120,220,255', '255,90,150'];
  for (let i = 0; i < 3200; i++) {
    const y = hz + Math.pow(rand(), 2) * hz, s = 0.3 + rand() * 0.5 + ((y - hz) / hz) * 0.5;
    g.fillStyle = `rgba(${street[Math.floor(rand() * street.length)]},${0.3 + rand() * 0.6})`;
    g.fillRect(rand() * w, y, s, s * 0.8);
  }
  // Skyline: a hazy far row, then a darker near row with lit windows.
  for (const [col, lo, hi, win] of [['#1a1432', 3, 10, 0.25], ['#07070f', 2, 17, 0.5]]) {
    for (let x = 0; x < w;) {
      const bw = 2 + rand() * 5, bh = lo + Math.pow(rand(), 2) * (hi - lo);
      g.fillStyle = col;
      g.fillRect(x, hz - bh, bw, bh + 0.6);
      if (rand() < 0.3) { g.fillRect(x + bw / 2 - 0.15, hz - bh - 2.5, 0.3, 2.5); g.fillStyle = '#ff3355'; g.fillRect(x + bw / 2 - 0.3, hz - bh - 2.9, 0.6, 0.5); }
      for (let wy = hz - bh + 0.8; wy < hz - 0.6; wy += 1.1) for (let wx = x + 0.5; wx < x + bw - 0.6; wx += 0.9) {
        if (rand() < win) { g.fillStyle = `rgba(${street[Math.floor(rand() * street.length)]},${0.35 + rand() * 0.5})`; g.fillRect(wx, wy, 0.45, 0.5); }
      }
      if (rand() < 0.18) { g.fillStyle = ['#ff2bd6', '#29e6ff', '#ffe600'][Math.floor(rand() * 3)]; g.fillRect(x, hz - bh, bw, 0.35); }
      x += bw + (rand() < 0.3 ? rand() * 2 : 0);
    }
  }
}, { scale: 4 }));

// Volcanoes on every horizon and a cracked lava plain underneath.
const forgeSky = () => once('sky-forge', () => canvasTex(256, 128, (g, w, h) => {
  const rand = rng(606);
  const hz = h / 2;
  const sky = g.createLinearGradient(0, 0, 0, hz);
  for (const [at, col] of [[0, '#050102'], [0.55, '#170405'], [0.88, '#551206'], [1, '#82280a']]) sky.addColorStop(at, col);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, hz);
  const blob = (x, y, r, c, a, sy = 1) => {
    for (const dx of [-w, 0, w]) {
      const grad = g.createRadialGradient(x + dx, 0, 0, x + dx, 0, r);
      grad.addColorStop(0, `rgba(${c},${a})`); grad.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = grad;
      g.save(); g.translate(0, y); g.scale(1, sy); g.fillRect(x + dx - r, -r, r * 2, r * 2); g.restore();
    }
  };
  const peaks = [];
  for (let i = 0; i < 6; i++) peaks.push({ x: i * 43 + rand() * 20, half: 16 + rand() * 16, top: 9 + rand() * 13, crater: 2 + rand() * 3, live: i % 2 === 0 });
  for (const p of peaks) if (p.live) { blob(p.x, hz - p.top - 6, 22, '255,90,20', 0.5); blob(p.x, hz - p.top - 20, 16, '120,30,10', 0.35, 1.6); }
  // Smoke, lit red from underneath.
  for (let i = 0; i < 60; i++) {
    const x = rand() * w, y = 8 + rand() * 44, r = 8 + rand() * 20;
    blob(x, y, r, '4,1,1', 0.35 + rand() * 0.3, 0.5);
    blob(x, y + r * 0.3, r * 0.8, '150,40,10', 0.08 + rand() * 0.1, 0.3);
  }
  for (const p of peaks) for (const dx of [-w, 0, w]) {
    const x = p.x + dx, top = hz - p.top;
    g.fillStyle = '#0a0303';
    g.beginPath(); g.moveTo(x - p.half, hz + 0.5); g.lineTo(x - p.crater, top); g.lineTo(x + p.crater, top + 0.8); g.lineTo(x + p.half, hz + 0.5); g.fill();
    if (!p.live) continue;
    g.fillStyle = '#ffb03a'; g.fillRect(x - p.crater, top - 0.2, p.crater * 2, 0.7);
    const r2 = rng(700 + Math.round(p.x));
    for (let k = 0; k < 3; k++) {
      let lx = x + (r2() - 0.5) * p.crater * 2, ly = top + 0.5;
      g.strokeStyle = k ? '#c8340a' : '#ff6a1a'; g.lineWidth = 0.5 + r2() * 0.5;
      g.beginPath(); g.moveTo(lx, ly);
      while (ly < hz) { lx += (r2() - 0.5) * 3 + (lx - x) * 0.12; ly += 1 + r2() * 2.5; g.lineTo(lx, ly); }
      g.stroke();
    }
  }
  // The plain: black crust, glowing joints, a few open lakes.
  g.fillStyle = '#0a0403';
  g.fillRect(0, hz, w, hz);
  const glow = g.createLinearGradient(0, hz, 0, hz + 20);
  glow.addColorStop(0, 'rgba(170,50,12,0.7)'); glow.addColorStop(1, 'rgba(60,10,4,0)');
  g.fillStyle = glow; g.fillRect(0, hz, w, 20);
  for (let i = 0; i < 7; i++) blob(rand() * w, hz + 14 + rand() * 46, 5 + rand() * 12, '255,100,20', 0.4 + rand() * 0.3, 0.4);
  g.lineJoin = 'round';
  for (let i = 0; i < 420; i++) {
    let x = rand() * w, y = hz + Math.pow(rand(), 1.5) * hz;
    const near = (y - hz) / hz, step = 1 + near * 6;
    g.strokeStyle = `rgba(255,${80 + Math.floor(rand() * 70)},20,${0.25 + rand() * 0.5})`;
    g.lineWidth = 0.25 + near * 0.6;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 3 + rand() * 3; k++) { x += (rand() - 0.5) * step * 2.4; y += (rand() - 0.5) * step * 0.7; g.lineTo(x, y); }
    g.stroke();
  }
}, { scale: 4 }));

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
export const THEMES = [
  {
    id: 'orbital', name: 'NOVA-9 ORBITAL', tag: 'Station circuit', accent: '#29e6ff',
    bg: '#05010d', fog: ['#10042a', 60, 420],
    light: { sun: [0.75, 0.55, -0.6], sunColor: '#fff4e6', sunPower: 1.0, sky: '#8f9cff', ground: '#5a3a9a', ambient: 0.7, fillColor: '#dfe4ff', fillPower: 0.8, horizon: ['#7a5cff', 0.9], reflect: 1, exposure: 1 },
    deck: 'station', deckTile: [4, 14], pipe: ['#eceeff', '#ffc4ec'],
    build: { body: '#62668c', body2: '#797ea8', dark: '#23243c', dark2: '#3b3d62', trim: '#c3c8ea', accent: '#d63ac0', lamp: '#8fe9ff', kerb: ['#e9eaff', '#c22aa6'], check: ['#f2f2ff', '#17162a'], hazard: ['#e6b53a', '#1c1a26'] },
    hullTint: '#c4bcff', gateTint: '#ffffff',
    rail: '#ff2bd6', cap: '#ffd6f6', guide: '#29e6ff',
    beacons: ['#29e6ff', '#ff2bd6', '#29e6ff', '#ffe600'], rings: ['#29e6ff', '#ff2bd6', '#ffe600'], beam: '#6a5cff',
    block: { style: 'barrier', skin: 'armor', mark: ['#ff4a22', '#f5ecec'], lamp: '#ff7a3a', trim: '#c9cde6', dark: '#262640', wet: [0.75, 0.6] },
    sky: { kind: 'orbital', dome: nebulaTexture, stars: [1500, 160], tints: ['#ffffff', '#c9b8ff', '#9fe8ff', '#ffd9a0', '#ff9ad8'] },
    props: null,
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
    bg: '#020812', fog: ['#03131b', 60, 440],
    light: { sun: [-0.5, 0.45, -0.8], sunColor: '#b8fff0', sunPower: 0.75, sky: '#4fd0c8', ground: '#7a3fae', ambient: 0.85, fillColor: '#d4f4ff', fillPower: 0.85, horizon: ['#19c5a8', 0.8], reflect: 1.1, exposure: 1 },
    deck: 'crystal', deckTile: [4, 14], deckSkin: { blur: 0.14 }, pipe: ['#e6fffa', '#f0c8e6'],
    build: { body: '#2f6d78', body2: '#478f96', dark: '#0f2630', dark2: '#1f4350', trim: '#bfe6e0', accent: '#d6a24a', lamp: '#ffd9a0', kerb: ['#e6fff8', '#12806c'], check: ['#effffb', '#0c2028'], hazard: ['#ffd27a', '#10242c'] },
    hullTint: '#bff6ff', gateTint: '#ffffff',
    rail: '#10b08c', cap: '#c8f2e6', guide: '#ffd27a',
    beacons: ['#19f5c1', '#ff5ad1', '#ffd27a', '#19f5c1'], rings: ['#19f5c1', '#ffd27a', '#ff5ad1'], beam: '#2ab8a8',
    block: { style: 'crystal', skin: 'shard', mark: ['#ffc65a', '#1a2030'], lamp: '#ffb43a', trim: '#cfeee8', dark: '#12303a', wet: [1, 0.6] },
    sky: { kind: 'veil', dome: veilSky, stars: [2600, 320], tints: ['#ffffff', '#9ffff0', '#ffd9a0', '#ff9ad8', '#a8c8ff'] },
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
    bg: '#1a0a3a', fog: ['#5a2458', 70, 480],
    light: { sun: [0.05, 0.3, -1], sunColor: '#ffb070', sunPower: 1.3, sky: '#a070d0', ground: '#c07a5a', ambient: 0.6, fillColor: '#ffe2cc', fillPower: 0.7, horizon: ['#ff8a4a', 0.8], reflect: 0.85, exposure: 1 },
    deck: 'steel', deckTile: [4, 14], deckSkin: { gloss: 0.6, blur: 0.36 }, pipe: ['#ffffff', '#ffb890'],
    build: { body: '#98a1b0', body2: '#c2c9d4', dark: '#2b303b', dark2: '#535b6a', trim: '#eef2f8', accent: '#e8702a', lamp: '#ffb27a', kerb: ['#fff6ea', '#e2571e'], check: ['#ffffff', '#1a1d26'], hazard: ['#ffb02a', '#1b1c22'], metal: 0.6 },
    hullTint: '#ffffff', gateTint: '#ffffff',
    rail: '#ff8a3c', cap: '#fff0d6', guide: '#3af0e0',
    beacons: ['#ff8a3c', '#3af0e0', '#ff5a8a', '#ffe14d'], rings: ['#ff8a3c', '#3af0e0', '#ff5a8a'], beam: '#ff9a7a',
    block: { style: 'bollards', skin: 'chrome', mark: ['#ff6a1a', '#fff4e6'], lamp: '#ff8a2a', trim: '#eef2f8', dark: '#2a2f3a', metal: 0.7, wet: [1, 0.55] },
    sky: { kind: 'coast', dome: coastSky, stars: [500, 40], tints: ['#ffffff', '#ffd9c0', '#c9b8ff'], minY: 0.25 },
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
    bg: '#03040c', fog: ['#141028', 60, 460],
    light: { sun: [-0.5, 0.6, -0.8], sunColor: '#b4c8ff', sunPower: 0.6, sky: '#5a68b8', ground: '#e09050', ambient: 0.8, fillColor: '#eef0ff', fillPower: 1.0, horizon: ['#ffa040', 1.1], reflect: 1.1, exposure: 1 },
    deck: 'asphalt', deckTile: [4, 14], deckSkin: { blur: 0.2 }, pipe: ['#eef1ff', '#fff0cc'],
    build: { body: '#5a6072', body2: '#757c90', dark: '#1d2029', dark2: '#363b49', trim: '#b4bccd', accent: '#e8b41e', lamp: '#ffd98a', kerb: ['#f4f4f0', '#d5202c'], check: ['#f6f6f6', '#14151c'], hazard: ['#ffc21e', '#17181e'] },
    hullTint: '#c8ccdc', gateTint: '#ffffff',
    rail: '#f0b400', cap: '#fff8c0', guide: '#ff3355',
    beacons: ['#ffe600', '#ff3355', '#29a8ff', '#ffe600'], rings: ['#ffe600', '#29a8ff', '#ff3355'], beam: '#8a8030',
    block: { style: 'jersey', skin: 'concrete', mark: ['#ffc21e', '#17181e'], lamp: '#ff9a1a', trim: '#8f8f8c', dark: '#3a3c44', metal: 0, wet: [0.25, 0.5] },
    sky: { kind: 'city', dome: citySky, stars: [260, 20], tints: ['#ffffff', '#c9d8ff'], minY: 0.35 },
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
    bg: '#050102', fog: ['#2a0806', 55, 400],
    light: { sun: [0.35, -0.45, -0.8], sunColor: '#ff6a28', sunPower: 1.3, sky: '#6a3028', ground: '#ff7030', ambient: 0.8, fillColor: '#ffe0cc', fillPower: 0.9, horizon: ['#ff4a10', 1.3], reflect: 1, exposure: 1 },
    deck: 'basalt', deckTile: [4, 14], pipe: ['#fff2ea', '#ffc8b0'],
    build: { body: '#4c5462', body2: '#667080', dark: '#171a20', dark2: '#2c323c', trim: '#b4c0ce', accent: '#e8541a', lamp: '#ffb45a', kerb: ['#f4f6f8', '#b8260e'], check: ['#fff1e0', '#1c1210'], hazard: ['#ffb82a', '#1e1412'], metal: 0.3 },
    hullTint: '#ffd0b8', gateTint: '#ffffff',
    rail: '#ff3b1a', cap: '#ffe0b0', guide: '#ffb03a',
    beacons: ['#ff5a14', '#ffb03a', '#ff2a3a', '#ffe14d'], rings: ['#ff5a14', '#ffb03a', '#ff2a3a'], beam: '#a03a1a',
    block: { style: 'basalt', skin: 'rock', mark: ['#ffb82a', '#1e1412'], lamp: '#ff7a1a', trim: '#7c8694', dark: '#20242c', wet: [0.45, 0.5] },
    sky: { kind: 'forge', dome: forgeSky, stars: [700, 90], tints: ['#ff8a3c', '#ffb03a', '#ff5a14', '#ffd27a'] },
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
