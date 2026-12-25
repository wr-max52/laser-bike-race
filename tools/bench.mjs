// How long a frame takes to draw, and what it costs in draws, triangles and shaders, on
// each circuit, against the numbers saved in tools/bench-baseline.json.
//
//   npm run bench                         compare with the baseline; exits 1 if it is worse
//   npm run bench -- --theme city         one circuit only
//   npm run bench -- --url http://localhost:5173/   use a dev server that is already running
//   npm run bench -- --port 5310          first port to try for its own server
//   npm run bench -- --json out.json      where the numbers go (default: the temp folder)
//   npm run bench -- --save               write them as the new baseline
//
// The machine this was written on has no graphics card, so everything is drawn by the
// processor: the milliseconds are only good for before and after on the same machine,
// with nothing else running. Draws, triangles and shaders are exact anywhere.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openGame, args, ROOT } from './game.mjs';

const LIMITS = {
  FRAME: 0.05,     // the median frame may be this much slower than the baseline
  CALLS: 0.05,     // and make this many more draws
};
const RUN = {
  SEED: 20260, BET: 1000,
  AT: [300, 900, 1500],   // ticks into the race where frames are timed (60 a second)
  WARM: 4,                // frames drawn first at each spot and thrown away (shaders compile)
  FRAMES: 14,             // frames timed at each spot
  ROUNDS: 2,              // and the whole tour is ridden this many times
};
const BASELINE = path.join(ROOT, 'tools/bench-baseline.json');

const a = args();
const pick = (list, q) => { const s = [...list].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
const mean = (list) => list.reduce((x, y) => x + y, 0) / list.length;
const themes = a.theme ? [a.theme] : ['orbital', 'nebula', 'coast', 'city', 'forge'];

const game = await openGame({ url: a.url, port: a.port });
const taken = Object.fromEntries(themes.map((t) => [t, { frames: [] }]));
try {
  for (let round = 0; round < RUN.ROUNDS; round++) for (const theme of themes) {
    const page = await game.page({ store: { 'lbr.races': '9' } });
    // Only the game's own canvas: the page's menus are not what is being timed.
    await page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important }' });
    const got = await page.evaluate(({ theme, RUN }) => {
      const g = window.__bench({ seed: RUN.SEED, theme, bet: RUN.BET });
      const out = { frames: [], at: [] };
      let tick = 0;
      for (const to of RUN.AT) {
        out.at.push(g.step(to - tick));
        g.frames(RUN.WARM);
        const r = g.frames(RUN.FRAMES);
        tick = to + RUN.WARM + RUN.FRAMES;
        out.frames.push(...r.frames);
        out.programs = r.programs; out.textures = r.textures; out.geometries = r.geometries;
      }
      return out;
    }, { theme, RUN });
    const t = taken[theme];
    t.frames.push(...got.frames);
    Object.assign(t, { at: got.at, programs: got.programs, textures: got.textures, geometries: got.geometries });
    await page.context().close();
  }
} finally { await game.close(); }

const sum = (frames, rest) => ({
  median: +pick(frames.map((f) => f.ms), 0.5).toFixed(1), p90: +pick(frames.map((f) => f.ms), 0.9).toFixed(1),
  play: +pick(frames.map((f) => f.play), 0.5).toFixed(2),
  calls: Math.round(mean(frames.map((f) => f.calls))), triangles: Math.round(mean(frames.map((f) => f.triangles))), ...rest,
});
const result = { when: new Date().toISOString().slice(0, 10), size: '1280x720', themes: {} };
for (const [id, t] of Object.entries(taken)) result.themes[id] = sum(t.frames, { programs: t.programs, textures: t.textures, geometries: t.geometries, alive: t.at.every((x) => x.alive) });
const most = (k) => Math.max(...Object.values(result.themes).map((t) => t[k]));
result.overall = sum(Object.values(taken).flatMap((t) => t.frames), { programs: most('programs'), textures: most('textures'), geometries: most('geometries') });

const base = fs.existsSync(BASELINE) && !a.save ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : null;
const COLS = [['median', 'median ms'], ['p90', 'p90 ms'], ['play', 'cpu ms'], ['calls', 'draws'], ['triangles', 'triangles'], ['programs', 'shaders'], ['textures', 'textures'], ['geometries', 'geoms']];
const row = (name, now, was) => name.padEnd(10) + COLS.map(([k]) => {
  const d = was && was[k] ? ` ${now[k] >= was[k] ? '+' : ''}${Math.round((now[k] / was[k] - 1) * 100)}%` : '';
  return (now[k] + d).padStart(15);
}).join('');
console.log(''.padEnd(10) + COLS.map(([, n]) => n.padStart(15)).join(''));
for (const [id, t] of Object.entries(result.themes)) console.log(row(id, t, base?.themes[id]));
if (themes.length > 1) console.log(row('OVERALL', result.overall, base?.overall));

const file = a.save ? BASELINE : a.json || path.join(os.tmpdir(), 'lbr-bench.json');
fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n');
console.log(`\nNumbers written to ${file}`);
if (game.errors.length) { console.log('Errors on the page:\n  ' + [...new Set(game.errors)].join('\n  ')); process.exitCode = 1; }
if (base) {
  const [now, was] = themes.length > 1 ? [result.overall, base.overall] : [result.themes[themes[0]], base.themes[themes[0]]];
  const slow = now.median > was.median * (1 + LIMITS.FRAME), many = now.calls > was.calls * (1 + LIMITS.CALLS);
  if (slow) console.log(`TOO SLOW: the median frame is ${now.median} ms against ${was.median} ms.`);
  if (many) console.log(`TOO MANY DRAWS: ${now.calls} against ${was.calls}.`);
  if (slow || many) process.exitCode = 1;
  else console.log('No worse than the baseline.');
}
