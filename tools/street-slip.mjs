// A picture of Open Street's slipstream for docs/shots/street: the player put beside a
// rival's laser wall on the start avenue, with the charge part-way to its boost.
import path from 'node:path';
import { openGame, args, ROOT } from './game.mjs';

const a = args(), out = a.out || path.join(ROOT, 'docs/shots/street/slipstream.jpg');
const game = await openGame({ url: a.url, port: a.port });
try {
  const page = await game.page({ store: { 'lbr.races': '9' } });
  await page.waitForTimeout(1500);
  await page.click('#open-street');
  await page.waitForTimeout(800);
  const state = await page.evaluate(async ({ side, lead, ticks }) => {
    const m = window.__game.streetMode, s = m.street, me = s.bikes[0], w = s.bikes[1], at = s.city.start;
    const { step } = await import('/src/sim/street.js');
    const fx = Math.cos(at.a), fz = Math.sin(at.a), rx = -fz, rz = fx;
    // One rival rides straight up the avenue ahead and to the side, its wall already laid
    // back past the player. The others are sent away.
    for (const b of s.bikes.slice(2)) Object.assign(b, { x: at.x + 900, z: at.z + 900 });
    // Nothing to pick up on the way: the picture is of the slipstream alone.
    for (const p of s.pickups) p.takenAt = s.t;
    Object.assign(w, { x: at.x + fx * lead + rx * side, z: at.z + fz * lead + rz * side, a: at.a, steer: 0, v: 42, mind: null, born: -9, trail: [] });
    for (let d = -70; d <= lead; d += 2) w.trail.push({ x: at.x + fx * d + rx * side, z: at.z + fz * d + rz * side, t: s.t, s: d, gap: false });
    Object.assign(me, { x: at.x, z: at.z, a: at.a, steer: 0, v: 42 });
    for (let i = 0; i < ticks; i++) { me.invuln = 1; step(s, { you: {} }); }
    m.cam.ready = false;
    return { slip: me.slip, hold: me.slipHold, wallOf: me.wallOf, wallDist: me.wallDist, v: me.v, alive: me.alive, wAlive: w.alive };
  }, { side: Number(a.side ?? 2.6), lead: Number(a.lead ?? 26), ticks: Number(a.ticks ?? 50) });
  console.log(state);
  await page.waitForTimeout(Number(a.wait ?? 700));
  console.log(await page.evaluate(() => { const me = window.__game.streetMode.street.bikes[0]; return { slip: me.slip, hold: me.slipHold, wallDist: me.wallDist, boost: me.boost, alive: me.alive, tag: document.getElementById('hud-powers').innerHTML, bar: document.getElementById('hud-speedbar').className }; }));
  await page.screenshot({ path: out, type: 'jpeg', quality: 88 });
} finally { await game.close(); }
