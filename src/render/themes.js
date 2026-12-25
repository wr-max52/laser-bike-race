// The five circuits. They all ride exactly the same: a theme only changes colors,
// textures, the sky, the scenery beside the track and what roadblocks look like.
import { canvasTex, rng, grain, once, deckTexture, hullTexture, hazardTexture, nebulaTexture } from './textures.js';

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
    deck: deckTexture, deckTile: [4, 14], pipe: ['#a9b6ff', '#ff7ad9'],
    hull: hullTexture, hullTint: '#c4bcff', gateTint: '#d6d0ff',
    rail: '#ff2bd6', cap: '#ffd6f6', guide: '#29e6ff',
    beacons: ['#29e6ff', '#ff2bd6', '#29e6ff', '#ffe600'], rings: ['#29e6ff', '#ff2bd6', '#ffe600'], beam: '#6a5cff',
    block: { style: 'barrier', tex: hazardTexture, edge: '#ff8a3c' },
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
    deck: hexDeck, deckTile: [4, 14], pipe: ['#86bfb6', '#b8709e'],
    hull: () => plates('veil', 31, { base: '#03090d', plate: [8, 24, 32], hi: 'rgba(120,230,220,0.2)', lights: ['#7ff4ff', '#ffd27a', '#ff7ad9'], band: '#0f4a55' }),
    hullTint: '#bff6ff', gateTint: '#d0fff4',
    rail: '#10b08c', cap: '#c8f2e6', guide: '#ffd27a',
    beacons: ['#19f5c1', '#ff5ad1', '#ffd27a', '#19f5c1'], rings: ['#19f5c1', '#ffd27a', '#ff5ad1'], beam: '#2ab8a8',
    block: { style: 'crystal', tex: crystalTexture, edge: '#c8fff4', base: '#0a3a44' },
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
    deck: chromeDeck, deckTile: [4, 14], pipe: ['#ffffff', '#ffb890'],
    hull: () => plates('chrome', 32, { base: '#0c1016', plate: [58, 68, 82], vary: 30, hi: 'rgba(255,255,255,0.45)', lights: ['#ff8a3c', '#7ff4ff', '#ffffff'], band: '#8a4420' }),
    hullTint: '#ffffff', gateTint: '#ffffff',
    rail: '#ff8a3c', cap: '#fff0d6', guide: '#3af0e0',
    beacons: ['#ff8a3c', '#3af0e0', '#ff5a8a', '#ffe14d'], rings: ['#ff8a3c', '#3af0e0', '#ff5a8a'], beam: '#ff9a7a',
    block: { style: 'bollards', tex: chromeTexture, edge: '#fff0d6', base: '#1a1f28', glow: '#ff7a1a' },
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
    deck: asphaltDeck, deckTile: [4, 14], pipe: ['#d0d8f0', '#ffe08a'],
    hull: () => plates('city', 33, { base: '#050608', plate: [24, 26, 32], hi: 'rgba(200,210,255,0.16)', lights: ['#ffd27a', '#ffd27a', '#ff3355', '#7ff4ff'], band: '#4a4020' }),
    hullTint: '#c8ccdc', gateTint: '#d8dcec',
    rail: '#f0b400', cap: '#fff8c0', guide: '#ff3355',
    beacons: ['#ffe600', '#ff3355', '#29a8ff', '#ffe600'], rings: ['#ffe600', '#29a8ff', '#ff3355'], beam: '#8a8030',
    block: { style: 'jersey', tex: concreteTexture, edge: '#ffb020', glow: '#ffb020' },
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
    deck: basaltDeck, deckTile: [4, 14], pipe: ['#ffd8b8', '#ff6a3a'],
    hull: () => plates('forge', 34, { base: '#060303', plate: [32, 19, 15], hi: 'rgba(255,160,110,0.18)', lights: ['#ff5a14', '#ffb03a', '#ff2a1a'], band: '#5a1a08' }),
    hullTint: '#ffd0b8', gateTint: '#ffdcc8',
    rail: '#ff3b1a', cap: '#ffe0b0', guide: '#ffb03a',
    beacons: ['#ff5a14', '#ffb03a', '#ff2a3a', '#ffe14d'], rings: ['#ff5a14', '#ffb03a', '#ff2a3a'], beam: '#a03a1a',
    block: { style: 'basalt', tex: basaltTexture, edge: '#ff8a3c', glow: '#b02c08' },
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
