// Pictures of Open Street: a sheet of city layouts from above, one for each seed, and a
// set of views ridden through one city.
//
//   node tools/street.mjs                      into docs/shots/street/
//   node tools/street.mjs --seed 3             the city the views are taken in
//   node tools/street.mjs --seeds 1,2,3,4,5,6  the cities on the sheet of layouts
//   node tools/street.mjs --only maps          just the sheet (or any view's name)
//   node tools/street.mjs --url http://localhost:5173/
//
// Views: avenue, street, alley, circle, plaza, parking, diagonal, roadblock, closed, above.
import fs from 'node:fs';
import path from 'node:path';
import { openGame, args, ROOT } from './game.mjs';
import { buildCity } from '../src/sim/city.js';
import { cityMap } from '../src/sim/citymap.js';

const a = args();
const out = path.resolve(ROOT, a.out || 'docs/shots/street');
fs.mkdirSync(out, { recursive: true });
const only = typeof a.only === 'string' ? a.only.split(',') : null;
const wanted = (name) => !only || only.includes(name);
const seed = Number(a.seed) || 3, seeds = (typeof a.seeds === 'string' ? a.seeds : '1,2,3,4,5,6').split(',').map(Number);
const game = await openGame({ url: a.url, port: a.port });

try {
  const page = await game.page();
  if (wanted('maps')) {
    const sheet = await page.context().newPage();
    const cells = seeds.map((s) => `<div>${cityMap(buildCity(s), { size: 620, label: 'SEED ' + s })}</div>`).join('');
    await sheet.setContent(`<body style="margin:0;background:#05060c"><div id="s" style="display:grid;grid-template-columns:repeat(3,620px);gap:14px;padding:14px;width:max-content">${cells}</div></body>`);
    await sheet.locator('#s').screenshot({ path: path.join(out, 'seeds.jpg'), type: 'jpeg', quality: 88 });
    console.log('seeds.jpg');
    await sheet.close();
  }
  await page.evaluate((s) => window.__game.startStreet(s), seed);
  await page.addStyleTag({ content: '#hud{display:none!important}' });
  await page.waitForTimeout(1500);
  // Where to put the bike for each view (x, z, heading), or a camera on its own (eye, look).
  const views = await page.evaluate(() => {
    const c = window.__game.streetMode.street.city, C = c.centre, v = {};
    const seg = (kind) => c.segs.filter((s) => s.state === 'open' && s.kind === kind && s.len > 90 && Math.hypot((s.x0 + s.x1) / 2 - C.x, (s.z0 + s.z1) / 2 - C.z) < 420)[2];
    const onSeg = (s) => (s.dir === 'h' ? { x: s.x0 + 6, z: (s.z0 + s.z1) / 2, a: 0 } : { x: (s.x0 + s.x1) / 2, z: s.z0 + 6, a: Math.PI / 2 });
    v.avenue = { x: C.x, z: C.z + 230, a: -Math.PI / 2 };
    v.street = onSeg(seg('street'));
    v.alley = onSeg(seg('alley'));
    v.circle = { x: C.x + 44, z: C.z + 30, a: -Math.PI / 2 - 0.5 };
    const plaza = c.places.find((p) => p.kind === 'plaza'), lot = c.places.find((p) => p.kind === 'parking');
    v.plaza = { x: plaza.x0 + 8, z: plaza.z1 - 8, a: Math.atan2(plaza.z0 - plaza.z1, plaza.x1 - plaza.x0) };
    v.parking = { x: lot.x0 + 6, z: lot.z1 - 6, a: Math.atan2(lot.z0 - lot.z1, lot.x1 - lot.x0) };
    if (c.diagonals.length) { const d = c.diagonals[0]; v.diagonal = { x: C.x + Math.cos(d) * 330, z: C.z + Math.sin(d) * 330, a: d + Math.PI }; }
    const closed = c.solids.find((o) => o.kind === 'barrier'), block = c.solids.find((o) => o.kind === 'roadblock');
    if (block) { const along = block.across === 'z'; v.roadblock = { x: (block.x0 + block.x1) / 2 - (along ? 46 : 0), z: (block.z0 + block.z1) / 2 - (along ? 0 : 46), a: along ? 0 : Math.PI / 2 }; }
    if (closed) { const along = closed.across === 'z'; v.closed = { x: (closed.x0 + closed.x1) / 2 + (along ? -30 : 6), z: (closed.z0 + closed.z1) / 2 + (along ? 6 : -30), a: along ? 0 : Math.PI / 2 }; }
    v.above = { eye: [C.x + 110, 150, C.z + 210], look: [C.x, 0, C.z] };
    return v;
  });
  for (const [name, v] of Object.entries(views)) {
    if (!wanted(name)) continue;
    await page.evaluate((v) => {
      const m = window.__game.streetMode, b = m.street.bikes[0], cam = window.__game.camera;
      if (v.eye) { m.cam.free = true; cam.position.set(...v.eye); cam.up.set(0, 1, 0); cam.lookAt(...v.look); Object.assign(b, { x: v.look[0] + 40, z: v.look[2] + 50, a: -2.2, trail: [] }); }
      else { m.cam.free = false; m.cam.ready = false; Object.assign(b, { x: v.x, z: v.z, a: v.a, alive: true, trail: [], born: -10 }); }
    }, v);
    await page.waitForTimeout(v.eye ? 500 : 900);
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: 'jpeg', quality: 88 });
    console.log(`${name}.jpg`);
  }
  if (game.errors.length) console.log('errors:', game.errors.slice(0, 5));
} finally {
  await game.close();
}
