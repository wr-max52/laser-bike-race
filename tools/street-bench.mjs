// What a frame of Open Street costs, beside a frame of the Neon District circuit:
// draws, triangles and milliseconds at a few places in one city, and how long the city
// takes to build. Run it with nothing else running; see tools/bench.mjs for why.
//
//   node tools/street-bench.mjs [--seed 3]
import { openGame, args } from './game.mjs';

const a = args(), seed = Number(a.seed) || 3;
const game = await openGame({ url: a.url, port: a.port });
try {
  const page = await game.page({ store: { 'lbr.races': '9' } });
  await page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important }' });
  const got = await page.evaluate((seed) => {
    const g = window.__game, { renderer, composer } = g, info = renderer.info, gl = renderer.getContext(), px = new Uint8Array(4);
    const frames = (draw, n) => {
      const out = [];
      info.autoReset = false;
      for (let i = 0; i < n + 4; i++) {
        draw(i);
        const t = performance.now();
        info.reset(); composer.render(1 / 60); gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (i >= 4) out.push({ ms: performance.now() - t, calls: info.render.calls, triangles: info.render.triangles });
      }
      info.autoReset = true;
      return out;
    };
    const race = window.__bench({ seed: 20260, theme: 'city' });
    race.step(900);
    const circuit = race.frames(12).frames;
    const t0 = performance.now();
    g.startStreet(seed, true); // with rivals, as it is played
    const load = performance.now() - t0, m = g.streetMode, city = m.street.city, me = m.street.bikes[0];
    const spots = { start: city.start, ...Object.fromEntries(['plaza', 'parking'].map((k) => [k, city.places.find((p) => p.kind === k)]).filter(([, p]) => p).map(([k, p]) => [k, { x: p.x ?? (p.x0 + p.x1) / 2, z: p.z ?? (p.z0 + p.z1) / 2 - 30, a: -Math.PI / 2 }])) };
    const out = { load, built: m.built, circuit, places: {} };
    let clock = 0;
    for (const [name, at] of Object.entries(spots)) {
      Object.assign(me, { x: at.x, z: at.z, a: at.a ?? -Math.PI / 2, invuln: 9 });
      m.cam.ready = false;
      out.places[name] = frames(() => { clock += 1 / 60; m.play(1 / 60, clock * 1000); }, 12);
    }
    return out;
  }, seed);
  const mid = (l, k) => [...l].map((f) => f[k]).sort((x, y) => x - y)[l.length >> 1];
  const row = (name, l) => console.log(name.padEnd(16), `${mid(l, 'ms').toFixed(1)} ms`.padStart(10), `${mid(l, 'calls')} draws`.padStart(11), `${mid(l, 'triangles')} triangles`.padStart(18));
  console.log(`seed ${seed}: city and scene built in ${got.built.toFixed(0)} ms (${got.load.toFixed(0)} ms to the first frame being ready)`);
  row('circuit (city)', got.circuit);
  for (const [k, l] of Object.entries(got.places)) row(`street ${k}`, l);
} finally { await game.close(); }
