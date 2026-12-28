// Rides a race on each circuit and looks at every frame for the black flash: one pixel of
// the scene that came out wrong (not a number, less than no light, far too bright), which
// the glow then blurs over the whole picture for a frame.
//
//   npm run flash                         every circuit; exits 1 if a frame flashed
//   npm run flash -- --theme coast        one circuit only
//   npm run flash -- --frames 3000        how far to ride (default 1500, 25 seconds)
//   npm run flash -- --url http://localhost:5173/   use a dev server that is already running
//
// Two things are checked on each frame. The glow, as handed to the finish, holds nothing
// below zero and nothing past what any light is painted at. And the picture on screen has
// not lost half its brightness since the frame before.
import { openGame, args } from './game.mjs';

const RUN = { SEED: 20260, BET: 1000, GLOW_MAX: 1000, DROP: 0.5 };
const a = args();
const themes = a.theme ? [a.theme] : ['orbital', 'nebula', 'coast', 'city', 'forge'];
const frames = Number(a.frames) || 1500;

// A small picture: the fault is in single pixels wherever they fall, and this is drawn by
// the processor.
const game = await openGame({ url: a.url, port: a.port, width: 480, height: 270 });
let flashed = 0;
try {
  for (const theme of themes) {
    const page = await game.page({ store: { 'lbr.races': '9' } });
    const bad = await page.evaluate(({ theme, frames, RUN }) => {
      const g = window.__bench({ seed: RUN.SEED, theme, bet: RUN.BET });
      const { renderer, bloom } = window.__render, gl = renderer.getContext();
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(W * H * 4);
      const glow = bloom.renderTargetsHorizontal[0], half = new Uint16Array(glow.width * glow.height * 4);
      // A half float, as the glow is kept: sign, 5 bits of exponent, 10 of fraction.
      const num = (h) => { const e = (h >> 10) & 31, f = h & 1023, v = e === 0 ? 2 ** -14 * (f / 1024) : e === 31 ? (f ? NaN : Infinity) : 2 ** (e - 15) * (1 + f / 1024); return h & 0x8000 ? -v : v; };
      const out = [];
      let before = null;
      for (let i = 0; i < frames; i++) {
        g.frames(1);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let sum = 0;
        for (let k = 0; k < px.length; k += 4) sum += px[k] + px[k + 1] + px[k + 2];
        const bright = sum / (W * H * 3);
        renderer.readRenderTargetPixels(glow, 0, 0, glow.width, glow.height, half);
        let wrong = 0;
        for (let k = 0; k < half.length; k++) { if (k % 4 === 3) continue; const v = num(half[k]); if (!(v > -0.01 && v < RUN.GLOW_MAX)) wrong++; }
        const dropped = before !== null && bright < before * RUN.DROP;
        if (wrong || dropped) out.push({ frame: i, wrong, bright: +bright.toFixed(1), before: before === null ? null : +before.toFixed(1) });
        before = bright;
      }
      return out;
    }, { theme, frames, RUN });
    await page.context().close();
    flashed += bad.length;
    console.log(theme.padEnd(10) + (bad.length ? `${bad.length} bad frames` : 'clean'));
    for (const b of bad.slice(0, 5)) console.log(`  frame ${b.frame}: ${b.wrong} wrong values in the glow, brightness ${b.before} -> ${b.bright}`);
  }
} finally { await game.close(); }
if (game.errors.length) { console.log('Errors on the page:\n  ' + [...new Set(game.errors)].join('\n  ')); process.exitCode = 1; }
if (flashed) { console.log(`FLASHED: ${flashed} frames.`); process.exitCode = 1; } else console.log(`No flash in ${frames} frames a circuit.`);
