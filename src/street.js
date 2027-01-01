// Open Street, the mode: starts a ride in a city, moves it on each frame, and puts it on
// screen. The rules are in src/sim/street.js and the city in src/sim/city.js; this file is
// to them what main.js is to a race. main.js hands over what the two share (`g`): the
// scene, the camera, the light, the sky and the HUD's helpers.
import { RACE, HOP, STREET, QUALITY, FX } from './config.js';
import { createStreet, step } from './sim/street.js';
import { cityMap } from './sim/citymap.js';
import { Cityscape } from './render/cityscape.js';
import { Riders } from './render/riders.js';
import { StreetCam } from './render/streetcam.js';
import { StreetPickups } from './render/streetpickups.js';
import { SlipFx } from './render/slipfx.js';
import { createStreetFx } from './streetfx.js';
import { themeById } from './render/themes.js';
import { steer, jumpPressed, usedJump } from './input.js';
import * as sfx from './audio.js';

const PLAYER = 'you', SL = STREET.SLIP;

export function createStreetMode(g) {
  const city = new Cityscape(g.scene), riders = new Riders(g.scene), cam = new StreetCam(g.camera), pickups = new StreetPickups(g.scene);
  const before = new Map(), view = new Map();
  // Slipstream's arcs and rushing air, the race's own, told where things are on flat ground.
  const slipFx = new SlipFx(g.scene, g.camera, { flat: true, range: STREET.SLIP.RANGE });
  const fx = createStreetFx(g, riders, cam, sfx);
  let dots = [], mapT = 0, placeDots = () => {};
  let street = null, acc = 0, scrapeAt = 0, me = null, built = 0, free = true, over = null;

  // Start a ride. `player` is { color, look }. `rivals` are { name, color }; with none it is
  // a free ride: nobody else about, no coins, and a wreck puts you back at the start.
  function start(seed, player, rivals = []) {
    const t0 = performance.now();
    g.applyTheme(themeById('city'));
    free = !rivals.length; over = null;
    street = createStreet({ seed, riders: [{ id: PLAYER, name: 'YOU', color: player.color, isBot: false, seat: 0 }], rivals: rivals.map((r, i) => ({ ...r, seat: i + 1 })) });
    me = street.bikes[0];
    city.build(street.city, g.theme());
    riders.build([{ color: player.color, look: player.look }, ...rivals.map((r) => ({ color: r.color }))]);
    pickups.build(riders.seats);
    fx.start(street);
    // The corner map: the city drawn once, and a dot for each seat moved over it.
    const map = g.$('street-map'), grid = street.city.grid;
    map.querySelector('img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cityMap(street.city, { size: 264, pickups: false, start: false }));
    for (const old of map.querySelectorAll('i')) old.remove();
    dots = [player, ...rivals].map((r, i) => { const d = document.createElement('i'); d.className = i ? 'off' : 'me'; d.style.setProperty('--c', r.color); map.append(d); return d; });
    mapT = 0;
    placeDots = () => {
      const bySeat = new Map(street.bikes.map((b) => [b.seat, b]));
      dots.forEach((d, i) => {
        const b = bySeat.get(i), on = !!b && b.alive;
        d.classList.toggle('off', !on);
        if (on) { d.style.left = `${(((b.x - grid.x) / (grid.w * grid.cell)) * 100).toFixed(1)}%`; d.style.top = `${(((b.z - grid.z) / (grid.h * grid.cell)) * 100).toFixed(1)}%`; }
      });
    };
    cam.ready = false;
    acc = 0;
    before.clear(); view.clear();
    built = performance.now() - t0;
    g.show('hud');
    g.$('hud').classList.add('street');
    g.$('hud').style.setProperty('--pick', player.color);
    g.put('street-leave', 'html', free ? 'LEAVE<small>back to the garage</small>' : 'CASH OUT<small>keep what you earned</small>');
    g.banner(free ? 'OPEN STREET<small>NEON DISTRICT · FREE RIDE</small>' : `OPEN STREET<small>MAKE THEM HIT YOUR WALL · +${STREET.BOUNTY} A WRECK</small>`, 3);
    sfx.musicScene('race');
    sfx.engineStart();
  }

  function stop() {
    if (!street) return;
    fx.stop();
    cam.rest();
    street = null; me = null;
    city.dispose();
    riders.dispose();
    pickups.dispose();
    slipFx.update({ bikes: [] }, 9, null, null);
    g.put('hud-speedbar', 'slip', false);
    g.$('hud').classList.remove('street');
    sfx.engineStop();
  }

  function events() {
    for (const e of street.events) {
      fx.event(e);
      if (e.type === 'hop' && e.id === PLAYER) sfx.hop();
      else if (e.type === 'land' && e.id === PLAYER) sfx.land();
      else if (e.type === 'scrape') {
        riders.scrape(e, me.v);
        if (e.id !== PLAYER) continue;
        if (e.hard) { sfx.bump(); cam.shake = 1; } else if (street.t - scrapeAt > 0.18) { scrapeAt = street.t; sfx.unstable(); cam.shake = Math.max(cam.shake, 0.3); }
      } else if (e.type === 'bump' && (e.id === PLAYER || e.other === PLAYER)) { sfx.bump(); cam.shake = 0.8; }
      else if (e.type === 'shield') { /* fx.event has it: the ring, the flash, the banner */ }
      else if (e.type === 'pickup') {
        pickups.take(e, street);
        if (e.id !== PLAYER) continue;
        if (e.kind === 'boost') { sfx.boost(e.level); g.banner(e.level > 1 ? `BOOST ×${e.level}!<small>chained</small>` : 'BOOST!', 0.9); }
        else { sfx.shieldUp(e.level); g.banner(e.level > 1 ? `SHIELD ×${e.level}` : 'SHIELD', 0.9); }
      }
      // A held slipstream paid out a boost.
      else if (e.type === 'slipboost' && e.id === PLAYER) { sfx.boost(e.level); g.banner(`SLIPSTREAM KICK!<small>boost ×${e.level}</small>`, 1.1); }
      else if (e.type === 'bounty' && e.id === PLAYER) {
        g.earn(e.amount);
        sfx.coins(4);
        g.banner(`+${e.amount}<small>${street.bikes.find((b) => b.id === e.from)?.name || 'RIVAL'} HIT YOUR WALL</small>`, 1.6);
      } else if (e.type === 'wreck') {
        if (e.id !== PLAYER) { g.knock(e, street.events, street.bikes); continue; }
        sfx.crash({ mine: true });
        cam.shake = 1;
        if (free) g.banner('WRECKED<small>BACK TO THE START</small>', 2);
        else { over = { why: 'wrecked', wait: 1.9 }; g.banner(`WRECKED<small>${e.cause.laser === PLAYER ? 'YOUR OWN LASER WALL' : e.cause.laser ? `${street.bikes.find((b) => b.id === e.cause.laser)?.name}'S LASER WALL` : 'A ROADBLOCK'}</small>`, 1.9); }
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
      fx.tick();
      // The free ride has no lives: a wrecked rider is put back at the start.
      if (free && !me.alive && street.t - me.wreckT > 1.6) {
        Object.assign(me, { ...street.city.start, alive: true, v: STREET.RIDE.SPEED * 0.6, steer: 0, trail: [], born: street.t, dist: 0, unstable: 0, hop: 0, air: false });
        before.delete(PLAYER);
        cam.ready = false;
      }
    }
    // A wrecked rider's run is over: the report comes up once the blast has been seen.
    if (over && over.wait > 0 && (over.wait -= dt) <= 0) g.report(summary());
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
    city.mirror(QUALITY.STEPS[Math.min(QUALITY.STEPS.length - 1, g.quality())].reflect);
    riders.update(street, now / 1000, dt, view);
    pickups.update(street, riders.seats, g.camera, now / 1000, dt);
    slipFx.update(street, dt, view, over ? null : PLAYER);
    fx.frame(view);
    g.world.update(g.camera, now / 1000);
    g.rig.update();

    g.put('street-val', 'text', free ? 'FREE RIDE' : `+${me.earned}`);
    g.put('street-sub', 'text', free ? `SEED ${street.seed}` : `${me.stats.wrecks} WRECK${me.stats.wrecks === 1 ? '' : 'S'} · JOINED ${STREET.ANTE}`);
    if ((mapT -= dt) <= 0) { mapT = 0.12; placeDots(); }
    const times = (n) => (n > 1 ? ` ×${n}` : ''), tier = (n) => (n > 1 ? ` t${n}` : '');
    g.put('hud-powers', 'html', (me.alive && me.boost > 0 ? `<span class="pw boost${tier(me.boostTier)}">BOOST${times(me.boostTier)}</span>` : '') + (me.alive && me.shield > 0 ? `<span class="pw shield${tier(me.shield)}">SHIELD${times(me.shield)}</span>` : '') + slipTag());
    g.put('hud-speedbar', 'slip', me.alive && me.slip * 3 - 0.15 > 0 && !(me.boost > 0));
    // The HUD: speed and the jump bar, as in a race.
    const ready = me.hopCd <= 0;
    g.put('jump-bar', 'hidden', !me.alive);
    g.put('jump-bar', 'ready', ready);
    g.put('jump-fill', 'width', `${Math.round((1 - me.hopCd / HOP.COOLDOWN) * 50) * 2}%`);
    g.put('jump-label', 'text', ready ? g.jumpLabel : 'CHARGING');
    g.put('hud-speed', 'html', `${Math.round(me.v * 3.6)} <small>KM/H</small>`);
    g.put('hud-speedbar', 'width', `${Math.round(Math.min(1, Math.max(0, (me.v - 10) / 62)) * 100)}%`);
    g.put('hud-speedbar', 'boost', me.boost > 0);
    g.put('warn', 'hidden', !(me.alive && me.unstable > 0));
    g.tickBanner(dt);
    sfx.engineSet(me.alive ? { speed: me.v + 14, boost: me.boost > 0, air: me.air, steer: me.steer, t: street.t, level: 1 } : { level: 0 });
    sfx.slipSet(me.alive ? me.slip : 0);
    g.fov(me.alive ? (me.boost > 0 ? STREET.CAMERA.FOV_BOOST + (me.boostTier - 1) * FX.BOOST.TIER_FOV : 0) + me.slip * SL.FOV : 0, dt);
  }

  // ---------- Slipstream on the HUD, as in a race ----------
  // The tag comes up dim the moment a rival's wall is in range, then shows the gain in
  // three steps and the speed it is adding. It fills from the left as a held slipstream
  // charges toward its boost. Away from the wall, with a charge or a chain waiting, it
  // counts down how long that is kept.
  function slipTag() {
    if (!me.alive) return '';
    const slipStep = Math.min(3, Math.ceil(me.slip * 3 - 0.15));
    const inRange = !me.air && me.wallOf !== null && me.wallDist < SL.RANGE;
    const charge = Math.round((me.slipHold / SL.HOLD_TIME) * 20) * 5, filling = charge > 0 ? ' charging' : '';
    if ((me.slipHold > 0 || me.slipChain > 0) && me.slipGap > 0 && me.slipGap <= SL.HOLD_GRACE) return `<span class="pw slip kept${filling}" style="--charge:${charge}%">SLIPSTREAM HELD ${Math.max(0, SL.HOLD_GRACE - me.slipGap).toFixed(1)}s</span>`;
    if (slipStep <= 0 && !inRange) return '';
    const plus = Math.round(SL.SPEED * me.slip * 3.6);
    return `<span class="pw slip s${Math.max(0, slipStep)}${filling}" style="--charge:${charge}%">SLIPSTREAM ${'›'.repeat(Math.max(0, slipStep))}${plus > 0 ? ` +${plus}` : ''}</span>`;
  }

  // How the run went, for the report.
  function summary() {
    const by = me.cause?.laser === PLAYER ? 'YOUR OWN' : me.cause?.laser ? `${street.bikes.find((b) => b.id === me.cause.laser)?.name}'S` : null;
    return { why: over.why, by, wrecks: me.stats.wrecks, earned: me.earned, time: over.t ?? me.wreckT, dist: me.dist, top: me.stats.top, saves: me.stats.saves, seed: street.seed };
  }

  // Leave with what has been earned. The city rides on behind the report.
  function cashOut() {
    if (!street || over) return;
    if (free) return g.leave();
    over = { why: 'cashed', wait: 0, t: street.t };
    me.left = true; me.alive = false;
    g.report(summary());
  }

  return { start, stop, play, cashOut, get over() { return over; }, get free() { return free; }, get street() { return street; }, get built() { return built; }, cam, city, riders, view };
}
