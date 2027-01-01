// Open Street, the mode: starts a ride in a city, moves it on each frame, and puts it on
// screen. The rules are in src/sim/street.js and the city in src/sim/city.js; this file is
// to them what main.js is to a race. main.js hands over what the two share (`g`): the
// scene, the camera, the light, the sky and the HUD's helpers.
import { RACE, HOP, STREET } from './config.js';
import { createStreet, step } from './sim/street.js';
import { Cityscape } from './render/cityscape.js';
import { Riders } from './render/riders.js';
import { StreetCam } from './render/streetcam.js';
import { themeById } from './render/themes.js';
import { steer, jumpPressed, usedJump } from './input.js';
import * as sfx from './audio.js';

const PLAYER = 'you';

export function createStreetMode(g) {
  const city = new Cityscape(g.scene), riders = new Riders(g.scene), cam = new StreetCam(g.camera);
  const before = new Map(), view = new Map();
  let street = null, acc = 0, scrapeAt = 0, me = null, built = 0;

  // Start a ride. `player` is { color, look }.
  function start(seed, player) {
    const t0 = performance.now();
    g.applyTheme(themeById('city'));
    street = createStreet({ seed, riders: [{ id: PLAYER, name: 'YOU', color: player.color, isBot: false, seat: 0 }] });
    me = street.bikes[0];
    city.build(street.city, g.theme());
    riders.build([{ color: player.color, look: player.look }]);
    cam.ready = false;
    acc = 0;
    before.clear(); view.clear();
    built = performance.now() - t0;
    g.show('hud');
    g.$('hud').classList.add('street');
    g.$('hud').style.setProperty('--pick', player.color);
    g.put('street-seed', 'text', String(seed));
    g.banner('OPEN STREET<small>NEON DISTRICT · FREE RIDE</small>', 2.6);
    sfx.musicScene('race');
    sfx.engineStart();
  }

  function stop() {
    if (!street) return;
    street = null; me = null;
    city.dispose();
    riders.dispose();
    g.$('hud').classList.remove('street');
    sfx.engineStop();
  }

  function events() {
    for (const e of street.events) {
      if (e.type === 'hop' && e.id === PLAYER) sfx.hop();
      else if (e.type === 'land' && e.id === PLAYER) sfx.land();
      else if (e.type === 'scrape') {
        riders.scrape(e, me.v);
        if (e.id !== PLAYER) continue;
        if (e.hard) { sfx.bump(); cam.shake = 1; } else if (street.t - scrapeAt > 0.18) { scrapeAt = street.t; sfx.unstable(); cam.shake = Math.max(cam.shake, 0.3); }
      } else if (e.type === 'wreck' && e.id === PLAYER) {
        sfx.crash({ mine: true });
        g.banner('WRECKED<small>BACK TO THE START</small>', 2);
      }
    }
  }

  // Move the ride on by dt seconds and get it ready to be drawn.
  function play(dt, now) {
    acc += dt;
    while (acc >= RACE.TICK) {
      acc -= RACE.TICK;
      const jump = jumpPressed(HOP.BUFFER) && me.alive && !me.air && me.hopCd <= 0;
      if (jump) usedJump();
      for (const b of street.bikes) {
        let o = before.get(b.id);
        if (!o) before.set(b.id, (o = {}));
        o.x = b.x; o.z = b.z; o.a = b.a; o.hop = b.hop;
      }
      step(street, { [PLAYER]: { steer: steer(), jump } });
      events();
      // The free ride has no lives: a wrecked rider is put back at the start.
      if (!me.alive && street.t - me.wreckT > 1.6) {
        Object.assign(me, { ...street.city.start, alive: true, v: STREET.RIDE.SPEED * 0.6, steer: 0, trail: [], born: street.t, dist: 0, unstable: 0, hop: 0, air: false });
        before.delete(PLAYER);
        cam.ready = false;
      }
    }
    const mix = Math.min(1, acc / RACE.TICK);
    for (const b of street.bikes) {
      let v = view.get(b.id);
      if (!v) view.set(b.id, (v = {}));
      const o = before.get(b.id);
      if (o && b.alive) {
        let turn = b.a - o.a;
        turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
        v.x = o.x + (b.x - o.x) * mix; v.z = o.z + (b.z - o.z) * mix; v.a = o.a + turn * mix; v.hop = o.hop + (b.hop - o.hop) * mix;
      } else { v.x = b.x; v.z = b.z; v.a = b.a; v.hop = b.hop; }
    }
    const at = view.get(PLAYER);
    if (me.alive && !cam.free) cam.follow(street.city, at, me.steer, me.boost > 0, dt);
    riders.update(street, now / 1000, dt, view);
    g.world.update(g.camera, now / 1000);
    g.rig.update();

    // The HUD: speed and the jump bar, as in a race.
    const ready = me.hopCd <= 0;
    g.put('jump-bar', 'hidden', !me.alive);
    g.put('jump-bar', 'ready', ready);
    g.put('jump-fill', 'width', `${Math.round((1 - me.hopCd / HOP.COOLDOWN) * 50) * 2}%`);
    g.put('jump-label', 'text', ready ? g.jumpLabel : 'CHARGING');
    g.put('hud-speed', 'html', `${Math.round(me.v * 3.6)} <small>KM/H</small>`);
    g.put('hud-speedbar', 'width', `${Math.round(Math.min(1, Math.max(0, (me.v - 10) / 60)) * 100)}%`);
    g.put('hud-speedbar', 'boost', me.boost > 0);
    g.put('warn', 'hidden', !(me.alive && me.unstable > 0));
    g.tickBanner(dt);
    sfx.engineSet(me.alive ? { speed: me.v + 14, boost: me.boost > 0, air: me.air, steer: me.steer, t: street.t, level: 1 } : { level: 0 });
    g.fov(me.alive && me.boost > 0 ? STREET.CAMERA.FOV_BOOST : 0, dt);
  }

  return { start, stop, play, get street() { return street; }, get built() { return built; }, cam, city, riders, view };
}
