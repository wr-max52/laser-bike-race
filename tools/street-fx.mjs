// Pictures of what Open Street's pickups do, for docs/shots/street: a boost as it is taken,
// a shield held, and a shield breaking as it saves the player from a rival's laser wall.
// Each is set up by hand, since a software renderer is too slow to ride to them.
//   node tools/street-fx.mjs [--out dir]
import path from 'node:path';
import { openGame, args, ROOT } from './game.mjs';

const a = args(), out = a.out ? path.resolve(a.out) : path.join(ROOT, 'docs/shots/street');
const game = await openGame({ url: a.url, port: a.port });
try {
  const page = await game.page({ store: { 'lbr.races': '9' } });
  const shot = (name) => page.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 88 });
  await page.click('#open-street');
  await page.waitForTimeout(1500);
  // On an avenue, `back` meters short of a pickup of this kind, riding at it.
  const stand = (kind, back, more = {}) => page.evaluate(({ kind, back, more }) => {
    const m = window.__game.streetMode, s = m.street, me = s.bikes[0], rows = s.pickups.filter((p) => p.kind === kind);
    const p = rows.find((q) => rows.some((r) => r !== q && Math.abs(r.x - q.x) < 0.1 && Math.abs(r.z - q.z + 12) < 0.1)) || rows[3];
    // Only the one ahead is there to be taken, so a row of boosts does not chain.
    for (const q of s.pickups) q.takenAt = q === p ? -1e9 : s.t;
    Object.assign(me, { x: p.x, z: p.z + back, a: -Math.PI / 2, v: 42, steer: 0, invuln: 0, boost: 0, boostTier: 0, shield: 0, alive: true, ...more });
    // Rivals are sent off, so none of them rides into the picture.
    for (const o of s.bikes) if (o !== me) { o.x = me.x + 250; o.z = me.z + 250; o.trail.length = 0; }
    m.cam.ready = false;
  }, { kind, back, more });
  const until = (test) => page.waitForFunction(test, null, { polling: 30 });
  const state = () => page.evaluate(() => { const me = window.__game.streetMode.street.bikes[0]; return { alive: me.alive, shield: me.shield, invuln: +me.invuln.toFixed(2), boost: +me.boost.toFixed(2), saves: me.stats.saves, banner: document.getElementById('banner').textContent }; });

  await stand('boost', 14);
  await until(() => window.__game.streetMode.street.bikes[0].boost > 0);
  await shot('fx-boost');
  console.log('boost', await state());

  await stand('shield', 14);
  await until(() => window.__game.streetMode.street.bikes[0].shield > 0);
  await page.waitForTimeout(350);
  await shot('fx-shield');
  console.log('shield', await state());

  // A rival's wall across the road ahead, fresh, and the rival riding on from the end of it.
  await stand('boost', 120, { shield: 1, invuln: 0 });
  await page.evaluate(() => {
    const s = window.__game.streetMode.street, me = s.bikes[0], o = s.bikes.find((b) => b !== me && b.alive);
    const z = me.z - 34;
    o.trail.length = 0;
    for (let x = me.x - 16, i = 0; x <= me.x + 16; x += 2, i++) o.trail.push({ x, z, t: s.t, s: o.dist + i * 2, gap: false });
    Object.assign(o, { x: me.x + 16.5, z, a: 0, v: 42, steer: 0, born: s.t - 9, trailClock: 0 });
    o.dist += 34;
    me.shield = 1; me.invuln = 0;
  });
  await until(() => window.__game.streetMode.street.bikes[0].stats.saves > 0);
  console.log('saved', await state());
  await shot('fx-shield-save');
  if (game.errors.length) console.log('errors', game.errors);
} finally { await game.close(); }
