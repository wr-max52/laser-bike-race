// Game shell: garage (pick color) → pick a track or take a random one, which bets the
// ante → race → results → payout.
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/share-tech-mono/latin-400.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ECONOMY, RACE, COLORS, BOT_NAMES } from './config.js';
import { createRace, step, aliveCount } from './sim/race.js';
import { createBrain, botInput } from './sim/bot.js';
import { mulberry32 } from './sim/rng.js';
import { World } from './render/world.js';
import { THEMES, themeById } from './render/themes.js';
import { Actors } from './render/actors.js';
import { ChaseCam } from './render/camera.js';
import { BikePreview } from './render/preview.js';
import { initInput, onTap, steer, pressed, tiltSupported, tiltWanted, tiltActive, enableTilt, disableTilt, recenterTilt } from './input.js';
import * as sfx from './audio.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const PLAYER = 'you';

// ---------- Wallet ----------
const wallet = {
  get balance() {
    const v = Number(localStorage.getItem('lbr.balance'));
    return Number.isFinite(v) && localStorage.getItem('lbr.balance') !== null ? v : ECONOMY.STARTING_BALANCE;
  },
  set balance(v) { localStorage.setItem('lbr.balance', String(Math.max(0, Math.round(v)))); },
};
let colorIndex = Math.min(COLORS.length - 1, Number(localStorage.getItem('lbr.color')) || 0);

// ---------- Renderer: native screen resolution, anti-aliased ----------
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const MAX_RATIO = Math.min(window.devicePixelRatio || 1, 2);
let pixelRatio = MAX_RATIO; // drops a step at a time if the device can't hold its frame rate
renderer.setPixelRatio(pixelRatio);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#05010d');
scene.fog = new THREE.Fog('#10042a', 60, 420);
const camera = new THREE.PerspectiveCamera(70, 1, 0.3, 2000);
// Bikes are lit from over the camera's shoulder, so they read the same on loops
// and corkscrews. The track and all neon are unlit.
scene.add(camera);
const ambient = new THREE.AmbientLight('#9a90ff', 1.5);
scene.add(ambient);
const keyLight = new THREE.DirectionalLight('#ffffff', 2.8);
keyLight.position.set(3, 8, 5);
keyLight.target.position.set(0, 0, -8);
camera.add(keyLight, keyLight.target);
const chase = new ChaseCam(camera);
const world = new World(scene);
const actors = new Actors(scene);

// Neon glow. The scene is drawn into a multisampled buffer so edges come out smooth.
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.8, 0.35, 0.6);
composer.addPass(bloom);
composer.addPass(new OutputPass());
let baseFov = 70;
let fovKick = 0;

// Which circuit is on screen. Changes the look only; the next setupRace() builds it.
let theme = null;
function applyTheme(next) {
  theme = next;
  world.setTheme(next);
  scene.background.set(next.bg);
  scene.fog.color.set(next.fog[0]);
  scene.fog.near = next.fog[1];
  scene.fog.far = next.fog[2];
  ambient.color.set(next.ambient);
}
const randomTheme = (not) => {
  const pool = THEMES.filter((t) => t !== not);
  return pool[Math.floor(Math.random() * pool.length)];
};

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(w, h);
  camera.aspect = w / h;
  baseFov = w < h ? 85 : 70; // wider view when the phone is upright
  camera.fov = baseFov + fovKick;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

// ---------- Tilt steering toggle (phones) ----------
function renderTilt() {
  const on = tiltActive();
  document.body.classList.toggle('tilt', on);
  $('tilt-label').textContent = on ? 'TILT STEER: ON' : 'TILT STEER: OFF';
  $('tilt-center').classList.toggle('hidden', !on);
}
if (tiltSupported()) {
  $('tilt-bar').classList.remove('hidden');
  $('tilt-toggle').onclick = async () => {
    if (tiltActive()) disableTilt();
    else if (!(await enableTilt())) {
      $('tilt-label').textContent = 'TILT NOT ALLOWED';
      setTimeout(renderTilt, 1500);
      return;
    }
    renderTilt();
  };
  $('tilt-center').onclick = () => { recenterTilt(); banner('TILT CENTERED', 0.8); };
  renderTilt();
}
initInput($('touch-layer'));

// ---------- Game state ----------
let mode = 'menu';     // menu | race | results
let race = null;
let brains = {};
let follow = PLAYER;   // which bike the camera is on
let followSince = 0;
let wreckAt = null;    // where the followed bike blew up, for the dramatic pause
let resultsTimer = 0;
let acc = 0;

function pickBots(rand, playerColor) {
  const colors = COLORS.map((c) => c.hex).filter((h) => h !== playerColor);
  const names = [...BOT_NAMES];
  const bots = [];
  for (let i = 0; i < RACE.RACERS - 1; i++) {
    const ci = Math.floor(rand() * colors.length);
    const ni = Math.floor(rand() * names.length);
    bots.push({ id: `bot${i}`, name: names.splice(ni, 1)[0], color: colors.splice(ci, 1)[0], isBot: true, skill: 0.35 + rand() * 0.55 });
  }
  return bots;
}

function setupRace(seed, racers) {
  race = createRace({ seed, racers });
  const rand = mulberry32(seed + 7);
  brains = {};
  for (const r of racers) if (r.isBot) brains[r.id] = createBrain(r.skill, rand);
  world.build(race);
  actors.build(race);
  chase.ready = false;
  wreckAt = null;
  acc = 0;
}

// Attract mode: in the garage the bots (and a bot riding your color) race behind the menu.
// Each new demo race moves to a different circuit; changing bikes stays on the same one.
function startDemo(nextTrack = false) {
  if (nextTrack || !theme) applyTheme(randomTheme(theme));
  $('menu-circuit').textContent = `NOW SHOWING // ${theme.name}`;
  const seed = (Math.random() * 1e9) | 0;
  const rand = mulberry32(seed);
  const you = { id: PLAYER, name: 'YOU', color: COLORS[colorIndex].hex, isBot: true, skill: 0.95 };
  setupRace(seed, [you, ...pickBots(rand, you.color)]);
  race.t = 0; race.phase = 'racing';
  follow = PLAYER;
}

// `choice` is a track id, or 'random'. "Race again" repeats the same choice.
let lastChoice = 'random';
function startRace(choice = lastChoice) {
  if (wallet.balance < ECONOMY.ANTE) return;
  lastChoice = choice;
  applyTheme(choice === 'random' ? randomTheme(mode === 'results' ? theme : null) : themeById(choice));
  sfx.initAudio();
  // Tilt was left on last time: turn it back on (this tap lets iPhone ask permission).
  if (tiltSupported() && tiltWanted() && !tiltActive()) enableTilt().then(renderTilt);
  wallet.balance = wallet.balance - ECONOMY.ANTE; // pressing Start places the bet
  const seed = (Math.random() * 1e9) | 0;
  const rand = mulberry32(seed);
  const you = { id: PLAYER, name: 'YOU', color: COLORS[colorIndex].hex, isBot: false };
  setupRace(seed, [you, ...pickBots(rand, you.color)]);
  follow = PLAYER;
  mode = 'race';
  lastCount = null;
  show('hud');
  $('hud-bet').textContent = fmt(ECONOMY.ANTE);
  $('hud-rider').textContent = COLORS[colorIndex].model;
  $('hud').style.setProperty('--pick', COLORS[colorIndex].hex);
  banner(`${theme.name}<small>${theme.tag}</small>`, 2.6);
  sfx.engineStart();
}

// ---------- Screens ----------
function show(which) {
  for (const id of ['menu', 'tracks', 'hud', 'results']) $(id).classList.toggle('hidden', id !== which);
}

const preview = new BikePreview($('preview'));
let previewColor = null;
const modelOf = (hex) => COLORS.find((c) => c.hex === hex)?.model || '';

function pickColor(i) {
  colorIndex = (i + COLORS.length) % COLORS.length;
  localStorage.setItem('lbr.color', String(colorIndex));
  renderMenu();
  startDemo();
}

// ---------- Track picker ----------
// A small picture of each circuit, rendered once from the real scene: the same stretch
// of the same track, a few bikes on it, a roadblock ahead.
const thumbs = {};
function shootThumbs() {
  const W = 320, H = 180;
  const shot = document.createElement('canvas');
  shot.width = W; shot.height = H;
  const ctx = shot.getContext('2d');
  const racers = COLORS.slice(0, RACE.RACERS).map((c, i) => ({ id: `t${i}`, name: '', color: c.hex, isBot: true }));
  const demo = createRace({ seed: 20260, racers });
  const block = demo.obstacles[1];
  const at = block.s - 62;
  demo.bikes.forEach((b, i) => { b.s = at + 9 + i * 6; b.th = [-0.5, 0.35, -0.05, 0.9, -1.0][i]; });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  composer.setPixelRatio(1); composer.setSize(W, H);
  camera.aspect = W / H; camera.fov = 72; camera.updateProjectionMatrix();
  for (const t of THEMES) {
    applyTheme(t);
    world.build(demo);
    actors.build(demo);
    actors.update(demo, 0, 0);
    chase.ready = false;
    chase.target(demo.track, at, 0.12, 0, 0, { back: 7, height: 3.4, ahead: 30 });
    world.update(camera, 0);
    composer.render(0);
    ctx.drawImage(renderer.domElement, 0, 0, W, H);
    thumbs[t.id] = shot.toDataURL('image/jpeg', 0.86);
  }
  theme = null;
  resize();
}

function renderTracks() {
  $('tracks-balance').textContent = fmt(wallet.balance);
  const list = $('track-list');
  list.innerHTML = '';
  for (const t of THEMES) {
    const b = document.createElement('button');
    b.className = 'track-card';
    b.style.setProperty('--c', t.accent);
    b.disabled = wallet.balance < ECONOMY.ANTE;
    b.innerHTML = `<img alt="" src="${thumbs[t.id] || ''}" /><b>${t.name}</b><span>${t.tag}</span>`;
    b.onclick = () => startRace(t.id);
    list.appendChild(b);
  }
  for (const el of document.querySelectorAll('.ante')) el.textContent = fmt(ECONOMY.ANTE);
}

function renderMenu() {
  const bal = wallet.balance;
  $('menu-balance').textContent = fmt(bal);
  const mine = COLORS[colorIndex];
  if (previewColor !== mine.hex) { previewColor = mine.hex; preview.set(mine.hex); }
  $('bike-model').textContent = mine.model;
  $('bike-tag').textContent = `${mine.name} // ${mine.tag}`;
  $('menu').style.setProperty('--pick', mine.hex);
  const sw = $('swatches');
  sw.innerHTML = '';
  COLORS.forEach((c, i) => {
    const d = document.createElement('button');
    d.className = 'swatch' + (i === colorIndex ? ' sel' : '');
    d.style.setProperty('--c', c.hex);
    d.title = `${c.model} (${c.name})`;
    d.setAttribute('aria-pressed', i === colorIndex);
    d.innerHTML = `<i></i><span>${c.model}</span>`;
    d.onclick = () => pickColor(i);
    sw.appendChild(d);
  });
  for (const el of document.querySelectorAll('.ante')) el.textContent = fmt(ECONOMY.ANTE);
  $('start').disabled = bal < ECONOMY.ANTE;
  $('refill').classList.toggle('hidden', bal >= ECONOMY.ANTE);
  $('mute').textContent = sfx.isMuted() ? 'SOUND: OFF' : 'SOUND: ON';
}

function goMenu() {
  mode = 'menu';
  sfx.engineStop();
  show('menu');
  renderMenu();
  startDemo();
}

$('start').onclick = () => startRace('random');
$('pick-track').onclick = () => { renderTracks(); show('tracks'); };
$('tracks-back').onclick = () => show('menu');
$('prev-bike').onclick = () => pickColor(colorIndex - 1);
$('next-bike').onclick = () => pickColor(colorIndex + 1);
addEventListener('keydown', (e) => {
  if (mode !== 'menu' || e.repeat) return;
  if (!$('tracks').classList.contains('hidden')) { if (e.code === 'Escape') show('menu'); return; }
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') pickColor(colorIndex - 1);
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') pickColor(colorIndex + 1);
});
$('again').onclick = () => { if (wallet.balance >= ECONOMY.ANTE) startRace(); else goMenu(); };
$('garage').onclick = goMenu;
$('refill').onclick = () => { wallet.balance = wallet.balance + ECONOMY.REFILL_AMOUNT; renderMenu(); };
$('mute').onclick = () => { sfx.initAudio(); sfx.toggleMute(); renderMenu(); };

function showResults() {
  mode = 'results';
  sfx.engineStop();
  const r = race.result;
  const payout = r.payouts[PLAYER] || 0;
  wallet.balance = wallet.balance + payout;
  const me = race.bikes.find((b) => b.id === PLAYER);
  $('res-title').textContent = !me.alive ? 'WRECKED' : r.survivors === 1 && race.bikes.length > 1 ? 'WINNER' : 'SURVIVED';

  const rows = [...race.bikes].sort((a, b) => (b.alive - a.alive) || (b.wreckT - a.wreckT));
  $('res-racers').innerHTML = rows.map((b) => `
    <div class="res-row ${b.id === PLAYER ? 'you' : ''}">
      <div class="dot" style="--c:${b.color}"></div>
      <div class="nm">${b.name}<small>${modelOf(b.color)}</small></div>
      <div class="st ${b.alive ? 'alive' : 'dead'}">${b.alive ? `+${fmt(r.payouts[b.id])}` : `WRECKED ${Math.max(0, b.wreckT).toFixed(1)}s`}</div>
    </div>`).join('');

  const cutPct = Math.round(ECONOMY.HOUSE_CUT * 100);
  const split = r.survivors === 1 && race.bikes.length > 1
    ? `Last rider standing takes it all: <b>${fmt(r.share)}</b>`
    : r.survivors > 0
    ? `${r.survivors} survivor${r.survivors > 1 ? 's' : ''} split it: <b>${fmt(r.share)}</b> each`
    : `Nobody survived: every racer gets <b>${fmt(r.share)}</b> back`;
  $('res-pot').innerHTML = `
    Antes: ${race.bikes.length} × ${fmt(r.ante)} = <b>${fmt(r.antes)}</b><br>
    House cut (${cutPct}%): <b>−${fmt(r.houseTake)}</b><br>
    Pot: <b>${fmt(r.pot)}</b><br>${split}`;
  const net = payout - r.ante;
  $('res-net').textContent = (net >= 0 ? '+' : '−') + fmt(Math.abs(net));
  $('res-net').className = net >= 0 ? 'up' : 'down';
  $('res-balance').textContent = fmt(wallet.balance);
  for (const el of document.querySelectorAll('.ante')) el.textContent = fmt(ECONOMY.ANTE);
  $('again').disabled = false;
  show('results');
}

// ---------- Spectating ----------
function nextAlive(fromId) {
  const alive = race.bikes.filter((b) => b.alive);
  if (!alive.length) return null;
  const i = alive.findIndex((b) => b.id === fromId);
  return alive[(i + 1) % alive.length].id;
}

onTap(() => {
  if (mode !== 'race' || !race) return;
  const me = race.bikes.find((b) => b.id === PLAYER);
  if (me.alive || wreckAt) return;
  const n = nextAlive(follow);
  if (n) { follow = n; followSince = race.t; }
});

// Skip: once you've wrecked, finish the rest of the race instantly and go to results.
function skipRace() {
  if (mode !== 'race' || !race) return;
  const me = race.bikes.find((b) => b.id === PLAYER);
  if (me.alive) return;
  for (let guard = 0; race.phase !== 'finished' && guard < 20000; guard++) {
    const inputs = {};
    for (const b of race.bikes) if (brains[b.id]) inputs[b.id] = botInput(race, b, brains[b.id]);
    step(race, inputs);
  }
  wreckAt = null;
  resultsTimer = 0;
  showResults();
}
$('skip').onclick = skipRace;
addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') {
    if (mode === 'race') { e.preventDefault(); skipRace(); }
  }
});

// ---------- HUD ----------
let lastCount = null;
let bannerTimer = 0;
function banner(html, secs = 1.4) {
  $('banner').innerHTML = html;
  bannerTimer = secs;
}

function updateHud(dt) {
  const me = race.bikes.find((b) => b.id === PLAYER);
  const left = Math.max(0, RACE.DURATION - Math.max(0, race.t));
  $('hud-time').textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
  $('hud-alive').textContent = `${aliveCount(race)}/${race.bikes.length}`;

  const held = pressed();
  $('pad-left').classList.toggle('on', held.left);
  $('pad-right').classList.toggle('on', held.right);

  const cd = $('countdown');
  if (race.phase === 'countdown') {
    const n = Math.ceil(-race.t);
    if (n !== lastCount) { lastCount = n; sfx.beep(440, 0.15); }
    cd.textContent = n;
  } else if (race.t < 0.8) {
    if (lastCount !== 0) { lastCount = 0; sfx.beep(880, 0.35); }
    cd.textContent = 'GO!';
  } else cd.textContent = '';

  const watched = race.bikes.find((b) => b.id === follow) || me;
  $('hud-speed').innerHTML = `${Math.round(watched.v * 3.6)} <small>KM/H</small>`;
  $('hud-speedbar').style.width = `${Math.round(Math.min(1, Math.max(0, (watched.v - 30) / 68)) * 100)}%`;
  $('hud-speedbar').classList.toggle('boost', watched.alive && watched.boost > 0);
  const pw = [];
  if (watched.alive && watched.boost > 0) pw.push('<span class="pw boost">BOOST</span>');
  if (watched.alive && watched.shield) pw.push('<span class="pw shield">SHIELD</span>');
  $('hud-powers').innerHTML = pw.join('');

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) $('banner').innerHTML = '';
  }
  $('skip').classList.toggle('hidden', me.alive || race.phase !== 'racing');
  if (!me.alive && !wreckAt && follow !== PLAYER && race.phase === 'racing') {
    const f = race.bikes.find((b) => b.id === follow);
    const how = document.body.classList.contains('touch') ? 'tap to switch rider' : '◀ ▶ switch rider · SPACE skip';
    $('banner').innerHTML = `SPECTATING ${f ? f.name : ''}<small>${how}</small>`;
    bannerTimer = 0;
  }
}

function handleEvents() {
  for (const e of race.events) {
    const mine = e.id === PLAYER;
    if (e.type === 'go') {
      recenterTilt(); // however the phone is held at GO counts as straight
    } else if (e.type === 'walls') {
      banner('LASER WALLS ON', 1.2);
      sfx.beep(660, 0.2, 'sawtooth');
    } else if (e.type === 'wreck') {
      const b = race.bikes.find((x) => x.id === e.id);
      const near = Math.abs(b.s - (race.bikes.find((x) => x.id === follow)?.s ?? b.s)) < 150;
      if (near) sfx.boom(mine ? 0.7 : 0.35);
      if (mine) {
        sfx.engineStop();
        const by = e.cause.laser ? race.bikes.find((x) => x.id === e.cause.laser)?.name : null;
        banner(`WRECKED<small>${by ? `hit ${by}'s laser wall` : 'hit a roadblock'}</small>`, 2.2);
      } else if (mode === 'race' && race.bikes.find((x) => x.id === PLAYER).alive) {
        banner(`${b.name} WRECKED`, 1.2);
      }
      if (e.id === follow) wreckAt = { t: race.t, pos: actors.bikes.get(e.id).model.root.position.clone() };
    } else if (mine && e.type === 'pickup') {
      if (e.kind === 'boost') { sfx.sweep(300, 1200, 0.35); banner('BOOST!', 0.9); }
      else { sfx.beep(660, 0.1, 'triangle'); sfx.beep(990, 0.2, 'triangle'); banner('SHIELD', 0.9); }
    } else if (mine && e.type === 'shield') {
      sfx.sweep(900, 200, 0.3); banner('SHIELD SAVED YOU', 1.2);
    } else if (mine && e.type === 'jump') {
      sfx.sweep(200, 500, 0.2, 0.1);
    }
  }
}

// ---------- Main loop ----------
let last = performance.now();
let slow = 0; // seconds spent below ~27 fps (a phone capped at 30 fps doesn't count)
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  const dt = Math.min(0.05, raw);
  last = now;
  // Slow device: trade a little sharpness for a smooth frame rate.
  if (raw < 0.25 && now > 5000) slow =raw > 1 / 27 ? slow + raw : Math.max(0, slow - raw * 2);
  if (slow > 2 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); slow = 0; resize(); }
  if (!race) return;

  if (mode === 'race' || mode === 'menu') {
    acc += dt;
    while (acc >= RACE.TICK) {
      acc -= RACE.TICK;
      const inputs = {};
      for (const b of race.bikes) {
        inputs[b.id] = brains[b.id] ? botInput(race, b, brains[b.id]) : steer();
      }
      step(race, inputs);
      if (mode === 'race') handleEvents();
      if (race.phase === 'finished') break;
    }
  }

  if (mode === 'menu') {
    if (race.phase === 'finished') startDemo(true);
    else if (!race.bikes.find((b) => b.id === follow)?.alive) { follow = nextAlive(follow); chase.ready = false; }
  }

  // Camera: follow, pause on a wreck, then move on to a bike that is still riding.
  const fb = race.bikes.find((b) => b.id === follow);
  if (wreckAt) {
    chase.watch(wreckAt.pos, dt);
    if (race.t - wreckAt.t > 1.8 || race.phase === 'finished') {
      wreckAt = null;
      const n = nextAlive(follow);
      if (n) { follow = n; followSince = race.t; chase.ready = false; }
    }
  } else if (fb) {
    chase.target(race.track, fb.s, fb.th, fb.h, dt);
  }

  actors.update(race, now / 1000, dt);
  world.update(camera, now / 1000);
  if (mode === 'menu') preview.render(now / 1000, dt);

  if (mode === 'race') {
    updateHud(dt);
    const me = race.bikes.find((b) => b.id === PLAYER);
    if (me.alive) sfx.engineSet(me.v, me.boost > 0);
    if (race.phase === 'finished') {
      resultsTimer += dt;
      if (resultsTimer > 1.5) { resultsTimer = 0; showResults(); }
    }
  }

  // Widen the view while the watched bike is boosting.
  const boosting = fb && fb.alive && fb.boost > 0;
  fovKick += ((boosting ? 12 : 0) - fovKick) * Math.min(1, dt * 4);
  if (Math.abs(camera.fov - (baseFov + fovKick)) > 0.05) { camera.fov = baseFov + fovKick; camera.updateProjectionMatrix(); }

  composer.render(dt);
}

// Wait briefly for the display fonts so the track signs are drawn with them.
const fontsReady = Promise.all([document.fonts.load('900 17px Orbitron'), document.fonts.load('8.5px "Share Tech Mono"')]).catch(() => {});
Promise.race([fontsReady, new Promise((r) => setTimeout(r, 1500))]).then(() => {
  shootThumbs();
  goMenu();
  requestAnimationFrame(frame);
});

// Handy for debugging in the console.
window.__game = { get race() { return race; }, get mode() { return mode; }, get theme() { return theme; }, wallet, startRace };
