// Takes the same set of pictures of the game every time, for before and after.
//
//   npm run shots                          into docs/shots/look/
//   npm run shots -- --out docs/shots/look/before
//   npm run shots -- --only bikes,city     just some of them (names below, or part of one)
//   npm run shots -- --url http://localhost:5173/   use a dev server that is already running
//   npm run shots -- --port 5310           first port to try for its own server
//   npm run shots -- --phone               the race pictures on an upright phone's shape
//
// Pictures: garage, bike-<name>, circuit-<id>, trackside-<id>, block-<id>, thumbs, boost,
// shield, wall, blast, wreck.
import fs from 'node:fs';
import path from 'node:path';
import { openGame, args, ROOT } from './game.mjs';
import { COLORS } from '../src/config.js';

const THEMES = ['orbital', 'nebula', 'coast', 'city', 'forge'];
const SEED = 20260;
const SPOT = 600;          // ticks into the race for the circuit pictures
const LATER = 1100;        // and for the ones with a roadblock and laser walls in view

const a = args();
const out = path.resolve(ROOT, a.out || 'docs/shots/look');
fs.mkdirSync(out, { recursive: true });
const only = typeof a.only === 'string' ? a.only.split(',') : null;
const wanted = (name) => !only || only.some((o) => name.includes(o));
const size = a.phone ? { width: 390, height: 844 } : { width: 1280, height: 720 };
const game = await openGame({ url: a.url, port: a.port, ...size });

const save = (name, url) => {
  // Saved as jpg: a set of these goes into the repo and png would be ten times the size.
  fs.writeFileSync(path.join(out, `${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  console.log(`${name}.jpg`);
};
// Everything inside runs on the page. `g` is what __bench hands back.
const race = async (page, opts, fn, arg) => page.evaluate(`(async () => {
  const g = window.__bench(${JSON.stringify({ seed: SEED, bet: 1000, ...opts })});
  const jpg = (png) => new Promise((done) => { const i = new Image(); i.onload = () => {
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
    c.getContext('2d').drawImage(i, 0, 0); done(c.toDataURL('image/jpeg', 0.9)); }; i.src = png; });
  const out = await (${fn})(g, ${JSON.stringify(arg ?? null)});
  for (const k in out) out[k] = await jpg(out[k]);
  return out;
})()`).then((shots) => { for (const [name, url] of Object.entries(shots)) save(name, url); });

try {
  if (wanted('garage')) {
    const page = await game.page({ seed: 5 });
    await page.waitForTimeout(2500);
    // Three quarters from the front: the turntable is slow, so it is still there a moment later.
    await page.evaluate(() => { window.__preview().angle = 0.75 + Math.PI; });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(out, 'garage.jpg'), type: 'jpeg', quality: 90 });
    console.log('garage.jpg');
    await page.context().close();
  }
  if (wanted('thumbs')) {
    const page = await game.page({ seed: 5 });
    await page.click('#pick-track');
    await page.waitForFunction(() => document.querySelectorAll('#track-list img').length === 5);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, 'thumbs.jpg'), type: 'jpeg', quality: 90 });
    console.log('thumbs.jpg');
    await page.context().close();
  }
  const page = await game.page({ store: { 'lbr.races': '9' } });
  await page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important }' });

  for (const theme of THEMES) if (['circuit', 'trackside', 'block'].some((kind) => wanted(`${kind}-${theme}`))) {
    await race(page, { theme }, (g, { theme, SPOT, LATER }) => {
      g.step(SPOT);
      const circuit = g.shot(), trackside = window.__look(g.me.s + 60, 40, 9, 24, 60);
      g.step(LATER - SPOT);
      return { [`circuit-${theme}`]: circuit, [`trackside-${theme}`]: trackside, [`block-${theme}`]: g.shot() };
    }, { theme, SPOT, LATER });
  }
  // Each bike close up, three quarters from the front and then from behind, on the grid.
  for (let color = 0; color < COLORS.length; color++) {
    const name = `bike-${COLORS[color].design}`;
    if (!wanted(name)) continue;
    await race(page, { color, theme: 'orbital' }, (g, { name }) => {
      g.step(2);
      g.near('you', 2.6, 1.7, -2.9, { fov: 42 });
      const front = g.shot();
      g.near('you', -2.4, 1.9, 3.1, { fov: 42 });
      return { [`${name}-front`]: front, [`${name}-back`]: g.shot() };
    }, { name });
  }
  if (wanted('boost')) await race(page, { theme: 'orbital' }, (g) => {
    g.step(640);
    g.me.boost = 2; g.me.boostTier = 1;
    g.step(20);
    return { boost: g.shot() };
  });
  if (wanted('shield')) await race(page, { theme: 'coast' }, (g) => {
    g.step(400);
    g.me.shield = 1;
    g.step(40);
    return { shield: g.shot() };
  });
  if (wanted('wall')) await race(page, { theme: 'city' }, (g) => {
    g.step(560);
    g.near('you', 3.2, 1.5, 9, { atBack: 3.5, atUp: 0.9, fov: 50 });
    return { wall: g.shot() };
  });
  if (wanted('blast') || wanted('wreck')) await race(page, { theme: 'forge' }, (g) => {
    g.step(500);
    // The nearest rival is put on the road just ahead and blown up there.
    const b = g.race.bikes.find((x) => x.id !== 'you' && x.alive);
    b.s = g.me.s + 16; b.th = g.me.th + 0.15;
    g.step(1);
    g.wreck(b.id);
    g.step(7);
    const blast = g.shot();
    g.step(22);
    return { blast, wreck: g.shot() };
  });
  if (game.errors.length) { console.log('Errors on the page:\n  ' + [...new Set(game.errors)].join('\n  ')); process.exitCode = 1; }
} finally { await game.close(); }
