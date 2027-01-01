// Pictures of an Open Street run for docs/shots/street: the garage button, rivals in
// view after a wreck has paid, and the report. The player is ridden by a rival's brain
// and cannot be hurt, so the run lasts long enough to photograph.
import path from 'node:path';
import { openGame, args, ROOT } from './game.mjs';

const a = args(), out = path.join(ROOT, 'docs/shots/street');
const game = await openGame({ url: a.url, port: a.port });
try {
  const page = await game.page({ store: { 'lbr.races': '9' } });
  const shot = (name) => page.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 88 });
  await page.waitForTimeout(1500);
  await shot('garage');
  await page.click('#open-street');
  await page.waitForTimeout(800);
  await page.evaluate(async () => {
    const g = window.__game, m = g.streetMode, s = m.street, me = s.bikes[0];
    const { newMind, think } = await import('/src/sim/streetbot.js');
    const mind = newMind('wanderer', 1, me.a);
    window.__auto = () => { me.mind = mind; const r = think(s, me, null).steer; me.mind = null; return r; };
  });
  // Step the run along by hand, quickly, until a wreck has just paid and a rival is in front.
  await page.evaluate(async () => {
    const g = window.__game, m = g.streetMode, s = m.street, me = s.bikes[0];
    const { step } = await import('/src/sim/street.js');
    const tick = () => { me.invuln = 1; step(s, { you: { steer: window.__auto() } }); for (const e of s.events) if (e.type === 'bounty' && e.id === 'you') g.wallet.balance += e.amount; };
    for (let i = 0; i < 60 * 240 && me.stats.wrecks < 4; i++) tick();
    for (let i = 0; i < 1800; i++) { tick(); if (s.bikes.some((b) => b !== me && b.alive && Math.hypot(b.x - me.x, b.z - me.z) < 40 && (b.x - me.x) * Math.cos(me.a) + (b.z - me.z) * Math.sin(me.a) > 14)) break; }
    m.cam.ready = false;
  });
  await page.waitForTimeout(700);
  await shot('rivals');
  await page.click('#street-leave');
  await page.waitForTimeout(1500);
  await shot('report');
} finally { await game.close(); }
