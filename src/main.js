// Game shell: garage (pick color) → pick a track or take a random one, which bets the
// ante → race → results → payout.
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/share-tech-mono/latin-400.css';
import * as THREE from 'three';
import { frameAt, newFrame } from './sim/track.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { knockout } from './knockout.js';
import { ECONOMY, RACE, COLORS, BOT_NAMES, INPUT, HOP, FINISH, PICKUPS, FX, SLIP, SHOP, SHOP_KINDS, WRECKS, BUMP, BETS, FILM, betFor, GLOW, LOOK, QUALITY, STREET } from './config.js';
import { createRace, step } from './sim/race.js';
import { createBrain, botInput } from './sim/bot.js';
import { mulberry32 } from './sim/rng.js';
import { mainButton } from './sim/economy.js';
import { World } from './render/world.js';
import { LightRig } from './render/lighting.js';
import { applyQuality } from './render/quality.js';
import { Bloom, Finish } from './render/finish.js';
import { THEMES, themeById } from './render/themes.js';
import { Actors } from './render/actors.js';
import { ChaseCam } from './render/camera.js';
import { BikePreview } from './render/preview.js';
import { initInput, onTap, steer, tiltSupported, tiltWanted, tiltActive, enableTilt, disableTilt, recenterTilt, tiltSensitivity, setTiltSensitivity, bindTouch, setJumpZone, jumpPressed, usedJump, touchScheme, setTouchScheme, bothSidesJump, setBothSidesJump, jumpButton, setJumpButton } from './input.js';
import { HopFx } from './render/hopfx.js';
import { SlipFx } from './render/slipfx.js';
import { FloatFx } from './render/floatfx.js';
import { ShotFx } from './render/shotfx.js';
import { createShop } from './shop.js';
import { streetRun } from './sim/economy.js';
import { createStreetMode } from './street.js';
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
const shop = createShop(localStorage);
let colorIndex = Math.min(COLORS.length - 1, Number(localStorage.getItem('lbr.color')) || 0);
// The bet the player has picked in the garage, remembered. It sets the ante and the pickup mix.
let bet = betFor(Number(localStorage.getItem('lbr.bet')) || ECONOMY.ANTE);

// ---------- Renderer ----------
// Phones have very dense screens and much less graphics power than a laptop. They
// start at 1.5x (still sharp at arm's length) with a lighter glow pass; everything
// then drops a step at a time if the device can't hold its frame rate.
const canvas = $('game');
const PHONE = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const MAX_RATIO = Math.min(window.devicePixelRatio || 1, PHONE ? 1.5 : 2);
const MIN_RATIO = Math.min(MAX_RATIO, PHONE ? 0.75 : 1);
let pixelRatio = MAX_RATIO;
renderer.setPixelRatio(pixelRatio);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#05010d');
scene.fog = new THREE.Fog('#10042a', 60, 420);
const camera = new THREE.PerspectiveCamera(70, 1, 0.3, 2000);
scene.add(camera);
const rig = new LightRig(renderer, scene, camera); // the sun, the sky's light and reflections
const chase = new ChaseCam(camera);
const world = new World(scene);
const actors = new Actors(scene);
const hopFx = new HopFx(scene, (id) => actors.bikes?.get(id)?.trail);
const slipFx = new SlipFx(scene, camera);
const floatFx = new FloatFx(scene);
const shotFx = new ShotFx(scene);

// The scene is drawn into a multisampled buffer, so edges come out smooth, that can hold
// light brighter than white. What is brighter glows, and the finish brings it all down to
// what a screen can show. The glow is a blur, so it is worked out on a smaller picture.
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, {
  type: THREE.HalfFloatType, samples: PHONE ? 2 : 4,
  resolveDepthBuffer: false, // nothing reads the depth afterwards, so it is not worth smoothing down as well
}));
composer.addPass(new RenderPass(scene, camera));
const bloom = new Bloom(PHONE ? LOOK.BLOOM.SCALE_PHONE : LOOK.BLOOM.SCALE);
const finish = new Finish(bloom);
composer.addPass(bloom);
composer.addPass(finish);
// The player's glow setting, 0..1.
let glow = (() => {
  const v = localStorage.getItem('lbr.glow');
  return v === null || !Number.isFinite(Number(v)) ? GLOW.DEFAULT : Math.max(0, Math.min(1, Number(v)));
})();
function applyGlow(v = glow) {
  bloom.strength = GLOW.STRENGTH * v;
  bloom.enabled = v > 0; // at zero the whole pass is skipped, which also saves the work
}
applyGlow();
let jumpHint = false;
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
  rig.setTheme(next, world.sky.group);
  finish.exposure = next.light.exposure;
  sfx.musicTheme(next.id);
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

if (PHONE) document.body.classList.add('touch');

// ---------- Settings: tilt steer and its sensitivity, glow, music, sound FX ----------
// The RE-CENTER button only shows during a race with tilt on (see the CSS for body.tilt).
function renderTilt() {
  document.body.classList.toggle('tilt', tiltActive());
  renderSettings();
}
function setSwitch(id, on, label = on ? 'ON' : 'OFF') {
  const b = $(id);
  b.classList.toggle('on', on);
  b.setAttribute('aria-checked', on);
  b.textContent = label;
}
let tiltBlocked = false; // the phone refused motion access on the last try
function renderSettings() {
  const tilt = tiltActive();
  setSwitch('set-tilt', tilt);
  const note = $('set-tilt-note');
  note.classList.toggle('warn', tiltBlocked && !tilt);
  note.textContent = tiltBlocked && !tilt
    ? 'Your phone blocked motion access. Tap ON to ask again. If no question appears, close this tab, reopen the game and choose Allow.'
    : 'Tip the phone like a steering wheel';
  $('set-sens').value = tiltSensitivity();
  // The slider moves the point of full lock; say where that is in degrees.
  const full = INPUT.TILT_FULL_LOW + (INPUT.TILT_FULL_HIGH - INPUT.TILT_FULL_LOW) * tiltSensitivity();
  const deg = Math.round((Math.asin(full) * 180) / Math.PI);
  const ramp = INPUT.PRESS_RAMP_LOW * (1 - tiltSensitivity());
  const press = `${PHONE ? 'Holding a side' : 'Holding a key'} ${ramp < 0.02 ? 'is full steering at once' : `reaches full steering in ${ramp.toFixed(2)}s`}`;
  $('set-sens-note').textContent = tilt ? `Full lock at about ${deg}° of tilt. ${press}. Try it here.` : `${press}. Try it here.`;
  // Touch scheme and how to jump with it.
  const finger = touchScheme() === 'finger';
  for (const [id, on] of [['set-scheme-sides', !finger], ['set-scheme-finger', finger]]) {
    $(id).classList.toggle('on', on);
    $(id).setAttribute('aria-checked', on);
  }
  $('set-scheme-note').textContent = finger
    ? 'Rest one finger low on the screen and slide it left or right. Double tap to jump.'
    : 'Hold the left or right half of the screen.';
  $('set-both-row').classList.toggle('gone', finger);
  setSwitch('set-both', bothSidesJump());
  setSwitch('set-jumpbtn', jumpButton());
  $('set-jumpbtn-note').textContent = finger ? 'Keep the jump bar as well as the double tap' : 'The bar along the bottom of the screen';
  $('try-left').textContent = finger ? 'SLIDE' : 'HOLD LEFT';
  $('try-right').textContent = finger ? 'HERE' : 'HOLD RIGHT';
  if (finger && !tilt) $('set-sens-note').textContent = 'Higher means a shorter slide for full steering. Try it here.';
  document.body.classList.toggle('no-jump-bar', PHONE && !jumpButton());
  const jumps = [jumpButton() && 'the bar along the bottom', !finger && bothSidesJump() && 'press both sides', finger && 'double tap'].filter(Boolean);
  $('controls-touch').innerHTML = `Steer: ${finger ? 'slide <b>one finger</b> left or right' : 'hold the <b>left</b> or <b>right</b> side of the screen'}, or turn on <b>tilt steer</b> in settings. Jump: ${jumps.join(', or ') || 'turn one on in settings'}. More ways to play are in <b>settings</b>.`;
  $('set-glow').value = glow;
  $('set-glow-note').textContent = `${Math.round(glow * 100)}%. How much the neon lights glow.`;
  setSwitch('set-music', sfx.isMusicOn());
  setSwitch('set-sfx', !sfx.isMuted());
}
const settingsOpen = () => !$('settings').classList.contains('hidden');
// While the menu is open the dot follows the phone, so the slider can be felt before racing.
function tiltMeter() {
  if (!settingsOpen()) return;
  $('tilt-meter-dot').style.transform = `translateX(${(steer() * 50).toFixed(1)}%)`;
  requestAnimationFrame(tiltMeter);
}
function openSettings() {
  // Tilt was left on last time: turn it back on (this tap lets iPhone ask permission).
  if (tiltSupported() && tiltWanted() && !tiltActive()) enableTilt().then(renderTilt);
  renderSettings();
  show('settings');
  if (tiltSupported()) recenterTilt();
  requestAnimationFrame(tiltMeter);
}
$('open-settings').onclick = openSettings;
$('settings-back').onclick = () => show('menu');
$('set-music').onclick = () => { sfx.initAudio(); sfx.toggleMusic(); renderSettings(); };
$('set-sfx').onclick = () => { sfx.initAudio(); sfx.toggleMute(); renderSettings(); };
$('set-sens').oninput = (e) => { setTiltSensitivity(e.target.value); renderSettings(); };
$('set-glow').oninput = (e) => {
  glow = Number(e.target.value);
  localStorage.setItem('lbr.glow', String(glow));
  applyGlow();
  renderSettings();
};
$('set-scheme-sides').onclick = () => { setTouchScheme('sides'); renderSettings(); };
$('set-scheme-finger').onclick = () => { setTouchScheme('finger'); renderSettings(); };
$('set-both').onclick = () => { setBothSidesJump(!bothSidesJump()); renderSettings(); };
$('set-jumpbtn').onclick = () => { setJumpButton(!jumpButton()); renderSettings(); };
if (tiltSupported()) {
  $('set-tilt-row').classList.remove('hidden');
  $('tilt-bar').classList.remove('hidden');
  $('set-tilt').onclick = async () => {
    // Every tap on OFF asks the phone again; a refusal is explained, never a dead end.
    if (tiltActive()) disableTilt();
    else tiltBlocked = !(await enableTilt());
    renderTilt();
  };
  $('tilt-center').onclick = () => { recenterTilt(); banner('TILT CENTERED', 0.8); };
}
initInput($('touch-layer'));
// Phones: the jump bar owns the bottom strip of the screen while you are riding.
document.documentElement.style.setProperty('--jump-h', `${HOP.BAR_PX}px`);
setJumpZone(() => {
  // A race or a ride through the city: whichever is on, it is the player's own bike that hops.
  const riding = mode === 'race' ? race : mode === 'street' ? streetMode?.street : null;
  if (!PHONE || !riding || !jumpButton()) return null;
  const me = riding.bikes.find((b) => b.id === PLAYER);
  return me && me.alive ? $('jump-bar').getBoundingClientRect().top : null;
});
bindTouch($('try-pad'));
renderSettings();

// ---------- Game state ----------
let mode = 'menu';     // menu | race | results
let race = null;
let brains = {};
let follow = PLAYER;   // which bike the camera is on
let followSince = 0;
let wreckAt = null;    // where the followed bike blew up, for the dramatic pause
let resultsTimer = 0;
let flagged = false;   // the race is over and the lap of honour has begun
let filmT = 0;         // seconds of the film of it so far
let acc = 0;
// Where each bike was one simulation tick ago, and where to draw it this frame.
const before = new Map();
const view = new Map();

function pickBots(rand, playerColor) {
  const colors = COLORS.map((c) => c.hex).filter((h) => h !== playerColor);
  const names = [...BOT_NAMES];
  const bots = [];
  for (let i = 0; i < bet.racers - 1; i++) {
    const ci = Math.floor(rand() * colors.length);
    const ni = Math.floor(rand() * names.length);
    bots.push({ id: `bot${i}`, name: names.splice(ni, 1)[0], color: colors.splice(ci, 1)[0], isBot: true, skill: 0.35 + rand() * 0.55 });
  }
  return bots;
}

function setupRace(seed, racers) {
  race = createRace({ seed, racers, bet: bet.ante });
  const rand = mulberry32(seed + 7);
  brains = {};
  for (const r of racers) if (r.isBot) brains[r.id] = createBrain(r.skill, rand);
  world.build(race);
  // The player wears what they have equipped. Bots wear items picked by the race's
  // seed, so the grid shows what the shop sells.
  const looks = { [PLAYER]: shop.looks() };
  for (const r of racers) {
    if (!r.isBot) continue;
    looks[r.id] = {};
    for (const { kind } of SHOP_KINDS) {
      const of = SHOP.filter((i) => i.kind === kind);
      looks[r.id][kind] = rand() < 0.5 ? 'standard' : of[Math.floor(rand() * of.length)].look;
    }
  }
  if (benchLooks) Object.assign(looks[PLAYER], benchLooks);
  actors.build(race, looks);
  chase.ready = false;
  chase.film = null;
  flagged = false;
  filmT = 0;
  wreckAt = null;
  $('knockouts').textContent = '';
  acc = 0;
  before.clear();
  view.clear();
  heard = null;
  pace.hold = performance.now() + 1500; // building a track stalls a few frames; don't count them
  pace.n = pace.sum = 0;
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
  if (wallet.balance < bet.ante) return;
  lastChoice = choice;
  applyTheme(choice === 'random' ? randomTheme(mode === 'results' ? theme : null) : themeById(choice));
  sfx.initAudio();
  // Tilt was left on last time: turn it back on (this tap lets iPhone ask permission).
  if (tiltSupported() && tiltWanted() && !tiltActive()) enableTilt().then(renderTilt);
  wallet.balance = wallet.balance - bet.ante; // pressing Start places the bet
  const seed = (Math.random() * 1e9) | 0;
  const rand = mulberry32(seed);
  const you = { id: PLAYER, name: 'YOU', color: COLORS[colorIndex].hex, isBot: false };
  setupRace(seed, [you, ...pickBots(rand, you.color)]);
  follow = PLAYER;
  mode = 'race';
  lastCount = null;
  lastTick = null;
  sfx.musicScene('countdown');
  show('hud');
  $('hud-bet').textContent = fmt(bet.ante);
  $('hud').style.setProperty('--pick', COLORS[colorIndex].hex);
  banner(`${theme.name}<small>${theme.tag}</small>`, 2.6);
  // The pads are gone, so a player's first few races say how to steer.
  const raced = Number(localStorage.getItem('lbr.races')) || 0;
  localStorage.setItem('lbr.races', String(raced + 1));
  const hint = PHONE && raced < INPUT.HINT_RACES;
  if (hint) {
    const finger = touchScheme() === 'finger';
    const extra = finger ? INPUT.HINT_DOUBLE : bothSidesJump() ? INPUT.HINT_BOTH : tiltSupported() && !tiltActive() ? INPUT.HINT_TILT : '';
    $('hint').innerHTML = `${finger ? INPUT.HINT_FINGER : INPUT.HINT_TOUCH}${extra ? `<small>${extra}</small>` : ''}`;
  }
  $('hint').classList.toggle('hidden', !hint);
  // Until their first lip jump, a player is told the lip is safe.
  jumpHint = !localStorage.getItem('lbr.jumped') && raced < PICKUPS.JUMP_HINT_RACES;
  $('hint-jump').textContent = PICKUPS.JUMP_HINT;
  sfx.engineStart();
}

// ---------- Screens ----------
function show(which) {
  for (const id of ['menu', 'tracks', 'settings', 'hud', 'results']) $(id).classList.toggle('hidden', id !== which);
  document.body.classList.toggle('racing', which === 'hud');
}

const preview = new BikePreview($('preview'));
let previewColor = null;
let benchLooks = null;  // what the player's bike wears in a race set up by __bench, if it says
let trying = {};        // looks being tried on in the shop, by kind; never saved, never raced
const modelOf = (hex) => COLORS.find((c) => c.hex === hex)?.model || '';

function pickColor(i) {
  colorIndex = (i + COLORS.length) % COLORS.length;
  sfx.uiMove();
  localStorage.setItem('lbr.color', String(colorIndex));
  renderMenu();
  startDemo();
}

// ---------- Track picker ----------
// A small picture of each circuit, rendered once from the real scene: the same stretch
// of the same track, a few bikes on it, a roadblock ahead.
// Stand beside the track, `back` meters short of `s`, looking at the road `ahead` of it.
function standBy(track, s, back, up, side, ahead) {
  const a = frameAt(track, s - back, newFrame()), b = frameAt(track, s + ahead, newFrame());
  camera.position.set(...a.p.map((v, i) => v + a.u[i] * up + a.r[i] * side));
  camera.up.set(...a.u);
  camera.lookAt(...b.p);
  world.update(camera, 0);
  rig.update();
}
const THUMBS_KEY = 'lbr.thumbs.6';
let thumbs = null;
try { thumbs = JSON.parse(localStorage.getItem(THUMBS_KEY)); } catch { /* no saved pictures */ }
if (!thumbs || THEMES.some((t) => !thumbs[t.id])) thumbs = null;

// Taken the first time the picker is opened (and remembered), not while the game loads.
function shootThumbs() {
  const showing = theme;
  thumbs = {};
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
  applyGlow(GLOW.DEFAULT); // the pictures are kept, so they don't take on the slider's setting
  for (const t of THEMES) {
    applyTheme(t);
    world.build(demo, { from: at - 40, to: at + 520 });
    actors.build(demo);
    actors.update(demo, 0, 0);
    standBy(demo.track, at, 40, 9, 24, 60); // off to one side, where the sky and the scenery show
    composer.render(0);
    ctx.drawImage(renderer.domElement, 0, 0, W, H);
    thumbs[t.id] = shot.toDataURL('image/jpeg', 0.86);
  }
  try { localStorage.setItem(THUMBS_KEY, JSON.stringify(thumbs)); } catch { /* storage full or off */ }
  applyGlow();
  resize();
  // Back to the race that was running behind the menu.
  applyTheme(showing);
  startDemo();
}

function renderTracks() {
  $('tracks-balance').textContent = fmt(wallet.balance);
  const list = $('track-list');
  list.innerHTML = '';
  for (const t of THEMES) {
    const b = document.createElement('button');
    b.className = 'track-card';
    b.style.setProperty('--c', t.accent);
    b.disabled = wallet.balance < bet.ante;
    b.innerHTML = `${thumbs ? `<img alt="" src="${thumbs[t.id]}" />` : '<i class="thumb-wait"></i>'}<b>${t.name}</b><span>${t.tag}</span>`;
    b.onclick = () => startRace(t.id);
    list.appendChild(b);
  }
  for (const el of document.querySelectorAll('.ante')) el.textContent = fmt(bet.ante);
}

function renderMenu() {
  const bal = wallet.balance;
  dressStreet('open-street', 'OPEN STREET');
  $('menu-balance').textContent = fmt(bal);
  const mine = COLORS[colorIndex];
  // The turntable wears what is being tried in the shop, or else what is equipped.
  const worn = { ...shop.looks(), ...trying };
  const previewKey = mine.hex + worn.finish;
  if (previewColor !== previewKey) { previewColor = previewKey; preview.set(mine.hex, worn.finish); }
  preview.setTrail(worn.trail);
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
  for (const el of document.querySelectorAll('.ante')) el.textContent = fmt(bet.ante);
  dressButton('start', 'RANDOM TRACK');
  $('pick-track').classList.toggle('hidden', mainButton(bal, bet.ante).action !== 'race');
  renderBets();
}

// The bet picker: one button per bet, and a line saying what that bet puts on the track.
function renderBets() {
  const row = $('bets');
  row.innerHTML = '';
  for (const b of BETS) {
    const el = document.createElement('button');
    el.setAttribute('role', 'radio');
    el.setAttribute('aria-checked', b === bet);
    el.className = b === bet ? 'on' : '';
    el.innerHTML = `${fmt(b.ante)}<small>${b.name}</small>`;
    el.onclick = () => pickBet(b);
    row.appendChild(el);
  }
  $('bet-note').textContent = bet.note;
}
function pickBet(b) {
  if (b === bet) return;
  bet = b;
  localStorage.setItem('lbr.bet', String(b.ante));
  renderMenu();
}

function goMenu() {
  streetMode.stop();
  $('results').classList.remove('street');
  $('res-kind').textContent = 'RACE REPORT';
  mode = 'menu';
  sfx.engineStop();
  sfx.musicScene('menu');
  show('menu');
  renderMenu();
  startDemo();
}

$('start').onclick = () => { if (coverBet()) renderMenu(); else startRace('random'); };
$('pick-track').onclick = () => {
  renderTracks();
  show('tracks');
  if (thumbs) return;
  // Let the picker appear first, then take the pictures.
  setTimeout(() => {
    if (thumbs || mode !== 'menu' || $('tracks').classList.contains('hidden')) return;
    shootThumbs();
    renderTracks();
  }, 60);
};
$('tracks-back').onclick = () => show('menu');
$('prev-bike').onclick = () => pickColor(colorIndex - 1);
$('next-bike').onclick = () => pickColor(colorIndex + 1);
addEventListener('keydown', (e) => {
  if (mode !== 'menu' || e.repeat) return;
  if (!$('tracks').classList.contains('hidden') || settingsOpen()) { if (e.code === 'Escape') show('menu'); return; }
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') pickColor(colorIndex - 1);
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') pickColor(colorIndex + 1);
});
$('again').onclick = () => {
  if (coverBet()) { $('res-balance').textContent = fmt(wallet.balance); dressButton('again', 'RACE AGAIN'); } else startRace();
};
$('garage').onclick = goMenu;
// ---------- Shop ----------
let shopConfirm = null; // the item waiting for a second tap, when buying it leaves less than the bet
function renderShop(note = '') {
  const bal = wallet.balance;
  const list = $('shop-list');
  list.innerHTML = '';
  for (const { kind, title } of SHOP_KINDS) {
    const h = document.createElement('h3');
    h.textContent = title;
    list.appendChild(h);
    for (const it of SHOP.filter((i) => i.kind === kind)) {
      const owned = shop.owns(it.id), on = shop.equippedId(kind) === it.id;
      const short = !owned && it.price > bal;
      const shown = (trying[kind] ?? shop.looks()[kind]) === it.look;
      const row = document.createElement('div');
      row.className = 'shop-item' + (on ? ' on' : '') + (owned ? ' owned' : '') + (short ? ' short' : '') + (shown ? ' shown' : '');
      // Tapping the item tries it on the turntable. Only the button on the right spends anything.
      const tryIt = document.createElement('button');
      tryIt.className = 'shop-try';
      tryIt.innerHTML = `<b>${it.name}</b><small>${it.blurb}</small>`;
      tryIt.onclick = () => {
        sfx.uiMove();
        trying[kind] = it.look;
        shopConfirm = null;
        if (kind === 'wreck') preview.setWreck(it.look);
        renderMenu();
        renderShop(on ? `${it.name}: what you are wearing now.` : owned ? `Trying ${it.name}. You own it: tap EQUIP to wear it.` : `Trying ${it.name}. Not bought: it goes back when you leave the shop.` + (kind === 'wreck' ? ' Tap it again to replay.' : ''));
      };
      const buy = document.createElement('button');
      buy.className = 'shop-state';
      buy.disabled = on || short;
      buy.textContent = on ? 'EQUIPPED' : owned ? 'EQUIP' : shopConfirm === it.id ? 'TAP AGAIN' : `CR ${fmt(it.price)}`;
      buy.onclick = () => {
        sfx.uiClick();
        trying[kind] = it.look;
        if (owned) { shop.equip(it.id); shopConfirm = null; renderMenu(); renderShop(`${it.name} equipped.`); return; }
        // Never strand the player below the bet without saying so first.
        if (bal - it.price < bet.ante && shopConfirm !== it.id) {
          shopConfirm = it.id;
          renderMenu();
          renderShop(`Buying ${it.name} leaves ${fmt(bal - it.price)} credits, less than the ${fmt(bet.ante)} bet. Tap again to buy anyway.`);
          return;
        }
        const res = shop.buy(it.id, bal);
        shopConfirm = null;
        if (res.ok) { wallet.balance = res.balance; sfx.coins(4); renderMenu(); renderShop(`${it.name} bought and equipped.`); }
        else renderShop(res.why === 'short' ? 'Not enough credits.' : 'You already own that.');
      };
      row.append(tryIt, buy);
      list.appendChild(row);
    }
  }
  $('shop-note').textContent = note || (kindHint());
}
const kindHint = () => 'Tap anything to try it on the turntable. Nothing is bought until you tap its price.';
function showShop(open) {
  shopConfirm = null;
  // Whatever was being tried goes back: the turntable shows what is really worn.
  trying = {};
  preview.setWreck(null);
  preview.pose(open);
  $('garage-side').classList.toggle('hidden', open);
  $('shop').classList.toggle('hidden', !open);
  renderMenu();
  if (open) renderShop();
}
$('open-shop').onclick = () => { sfx.uiClick(); showShop(true); };
$('shop-back').onclick = () => { sfx.uiClick(); showShop(false); };
$('shop-close').onclick = () => { sfx.uiClick(); showShop(false); };
addEventListener('keydown', (e) => { if (e.code === 'Escape' && !$('shop').classList.contains('hidden')) showShop(false); });

// The big button races when the player can cover the bet, and otherwise hands out
// the free refill, on the spot, so running dry is never a dead end. A player who is only
// short of a bigger bet is taken down to the standard one.
function dressButton(id, label) {
  const { action } = mainButton(wallet.balance, bet.ante);
  $(id).classList.toggle('refill', action !== 'race');
  $(id).innerHTML = action === 'lower'
    ? `NEED CR ${fmt(bet.ante)} <small>TAP TO BET ${fmt(ECONOMY.ANTE)} INSTEAD</small>`
    : action === 'refill'
    ? `OUT OF CREDITS <small>TAP FOR ${fmt(ECONOMY.REFILL_AMOUNT)} FREE</small>`
    : `${label} <small>BET ${fmt(bet.ante)}</small>`;
}
// Returns true when the tap went to a refill or a lower bet, and not to a race.
function coverBet() {
  const { action } = mainButton(wallet.balance, bet.ante);
  if (action === 'race') return false;
  if (action === 'lower') { pickBet(betFor(ECONOMY.ANTE)); return true; }
  wallet.balance = wallet.balance + ECONOMY.REFILL_AMOUNT;
  sfx.coins(8);
  return true;
}
// Browsers only allow sound after the player touches the page: the first tap or key
// starts the music, and every button gets a click.
for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(ev, () => sfx.initAudio(), { capture: true, passive: true });
addEventListener('click', (e) => { if (e.target.closest && e.target.closest('button')) sfx.uiClick(); }, true);

// How a rider wrecked, in words: `cause` is what the race recorded and `id` whose wreck it was.
function wreckedBy(cause, id) {
  const name = (x) => race.bikes.find((b) => b.id === x)?.name;
  if (cause?.laser) return cause.laser === PLAYER && id !== PLAYER ? 'hit your laser wall' : `hit ${name(cause.laser)}'s laser wall`;
  if (cause?.bike) return cause.bike === PLAYER && id !== PLAYER ? 'collided with you' : `collided with ${name(cause.bike)}`;
  return 'hit a roadblock';
}

function showResults() {
  mode = 'results';
  sfx.engineStop();
  sfx.musicScene('results');
  const r = race.result;
  const payout = r.payouts[PLAYER] || 0;
  wallet.balance = wallet.balance + payout;
  const me = race.bikes.find((b) => b.id === PLAYER);
  const lineWin = race.finisher === PLAYER;
  const title = !me.alive ? 'WRECKED' : lineWin ? 'FINISH LINE' : r.survivors === 1 && race.bikes.length > 1 ? 'WINNER' : 'SURVIVED';
  $('res-title').textContent = title;
  sfx.jingle(title === 'WINNER' || lineWin ? 'win' : title === 'SURVIVED' ? 'survive' : 'lose');
  if (payout > r.ante) sfx.coins(title === 'WINNER' ? 12 : 6);

  // The order: first place on top and bigger, then the other survivors, then the
  // wrecked from the one who lasted longest. It was fixed when the race ended.
  const bikeOf = (id) => race.bikes.find((b) => b.id === id);
  const kmh = (v) => Math.round(v * 3.6);
  const pay = (row) => (r.payouts[row.id] > 0 ? `+${fmt(r.payouts[row.id])}` : '');
  const kills = (n) => `${n} kill${n === 1 ? '' : 's'}`;
  const solo = r.survivors === 1 && race.bikes.length > 1;
  const [first, ...rest] = race.standings;
  const fb = bikeOf(first.id);
  const how = first.id === race.finisher ? 'FIRST ACROSS THE LINE' : !first.alive ? 'LASTED LONGEST' : solo ? 'LAST RIDER STANDING' : 'IN FRONT AT THE END';
  const tile = (val, label) => `<span><b>${val}</b>${label}</span>`;
  $('res-racers').innerHTML = `
    <div class="res-first ${first.id === PLAYER ? 'you' : ''} ${first.alive ? '' : 'dead'}" style="--c:${fb.color}">
      <div class="res-head">
        <b class="pl">1<small>ST</small></b>
        <div class="nm">${fb.name}<small>${modelOf(fb.color)}</small><em>${how}${first.alive ? '' : `: ${wreckedBy(first.cause, first.id)}`}</em></div>
        <div class="st ${first.alive ? 'alive' : 'dead'}">${first.alive ? pay(first) : `OUT ${first.time.toFixed(1)}s`}${first.alive ? '' : `<small>${pay(first)}</small>`}</div>
      </div>
      <div class="res-tiles">
        ${tile(kmh(first.top), 'KM/H TOP')}${tile(first.kills, first.kills === 1 ? 'KILL' : 'KILLS')}${tile(fmt(first.dist), 'METERS')}${tile(first.boosts, first.boosts === 1 ? 'BOOST' : 'BOOSTS')}
      </div>
    </div>` + rest.map((row) => {
    const b = bikeOf(row.id);
    return `
    <div class="res-row ${row.id === PLAYER ? 'you' : ''} ${row.alive ? '' : 'dead'}">
      <b class="pl">${row.place}</b>
      <div class="dot" style="--c:${b.color}"></div>
      <div class="nm">${b.name}<small>${modelOf(b.color)}</small>
        <em>${row.alive ? 'survived' : wreckedBy(row.cause, row.id)}</em>
        <i>${kills(row.kills)} · top ${kmh(row.top)} km/h · ${fmt(row.dist)} m</i></div>
      <div class="st ${row.alive ? 'alive' : 'dead'}">${row.alive ? pay(row) : `OUT ${row.time.toFixed(1)}s`}${row.alive ? '' : `<small>${pay(row)}</small>`}</div>
    </div>`;
  }).join('');

  // Race stats: who did the most of each thing. A thing nobody did is left out.
  const best = (key) => race.standings.reduce((top, row) => (row[key] > top[key] ? row : top));
  const award = (label, key, show) => {
    const row = best(key);
    return row[key] > 0 ? `<div class="${row.id === PLAYER ? 'you' : ''}"><small>${label}</small><b>${show(row[key])}</b><span style="--c:${bikeOf(row.id).color}">${bikeOf(row.id).name}</span></div>` : '';
  };
  const wrecks = race.bikes.length - r.survivors;
  $('res-stats').innerHTML =
    award('TOP SPEED', 'top', (v) => `${kmh(v)} km/h`) +
    award('MOST KILLS', 'kills', (n) => n) +
    award('MOST BOOSTS', 'boosts', (n) => n) +
    award('SHOTS LANDED', 'hits', (n) => n) +
    award('SHIELD SAVES', 'saves', (n) => n) +
    `<div><small>RACE TIME</small><b>${Math.max(0, race.standings.reduce((t, row) => Math.max(t, row.time), 0)).toFixed(1)}s</b><span>${wrecks} of ${race.bikes.length} wrecked</span></div>`;

  const cutPct = Math.round(ECONOMY.HOUSE_CUT * 100);
  const split = r.survivors === 1 && race.bikes.length > 1
    ? `Last rider standing takes it all: <b>${fmt(r.share)}</b>`
    : r.survivors > 0
    ? `${r.survivors} survivor${r.survivors > 1 ? 's' : ''} split it: <b>${fmt(r.share)}</b> each`
    : `Nobody survived: every racer gets <b>${fmt(r.share)}</b> back`;
  $('res-pot').innerHTML = `
    Antes: ${race.bikes.length} × ${fmt(r.ante)} = <b>${fmt(r.antes)}</b><br>
    House cut (${cutPct}%): <b>−${fmt(r.houseTake)}</b><br>
    Pot: <b>${fmt(r.pot)}</b><br>${split}${r.bonuses.map((x) => `<br>${x.name} bonus, ${race.finisher !== null ? 'first across' : 'in front at the end'}: <b class="bonus">+${fmt(x.amount)}</b> to ${race.bikes.find((b) => b.id === x.id).name}`).join('')}`;
  const net = payout - r.ante;
  $('res-net').textContent = (net >= 0 ? '+' : '−') + fmt(Math.abs(net));
  $('res-net').className = net >= 0 ? 'up' : 'down';
  $('res-balance').textContent = fmt(wallet.balance);
  for (const el of document.querySelectorAll('.ante')) el.textContent = fmt(bet.ante);
  dressButton('again', 'RACE AGAIN');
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

// Dev server only: lets a test script reach the running race. Left out of the build.
if (import.meta.env.DEV) { window.__race = () => race; window.__world = () => world; window.__preview = () => preview; window.__actors = () => actors;
  window.__render = { THREE, renderer, scene, camera, composer, bloom, finish, rig, world };
  // A still of the track from off the bike: stand `back` meters before s, `up` above the
  // pipe's axis and `side` to the right of it, and look at the axis `ahead` meters on.
  window.__look = (s, back, up, side, ahead) => {
    standBy(race.track, s, back, up, side, ahead);
    composer.render(0);
    return renderer.domElement.toDataURL('image/png');
  };
  // Holds the game and hands it to a script (tools/bench.mjs and tools/shots.mjs): the
  // same seed, circuit and bikes every time, a bot at the player's bars, and nothing
  // moves until the script says so. `bet` is the ante; `color` is the player's bike; `looks` is
  // what it wears from the shop, by kind ({ trail: 'pulse' }), where the seed would pick.
  window.__bench = ({ seed = 20260, theme: id = 'orbital', bet: ante = ECONOMY.ANTE, color = 0, quality = 0, looks = null } = {}) => {
    held = true;
    pixelRatio = MAX_RATIO;
    resize();
    setQuality(quality);
    Math.random = mulberry32(seed); // sparks and flicker come out the same too
    bet = betFor(ante);
    colorIndex = color;
    applyTheme(themeById(id));
    const you = { id: PLAYER, name: 'YOU', color: COLORS[color].hex, isBot: true, skill: 1 };
    benchLooks = looks;
    setupRace(seed, [you, ...pickBots(mulberry32(seed), you.color)]);
    benchLooks = null;
    follow = PLAYER;
    followSince = 0;
    fovKick = 0;
    mode = 'race';
    show('hud');
    let clock = 0;
    const TICK = RACE.TICK, me = race.bikes.find((b) => b.id === PLAYER);
    const at = new THREE.Vector3(), quat = new THREE.Quaternion(), arm = new THREE.Vector3(), aim = new THREE.Vector3();
    return {
      race, me, model: () => actors.bikes.get(PLAYER).model,
      // Ride on for `n` ticks of the simulation without drawing.
      step: (n) => { for (let i = 0; i < n; i++) { clock += TICK; play(TICK, clock * 1000); } return { t: race.t, s: me.s, alive: me.alive, living: race.bikes.filter((b) => b.alive).length }; },
      // Draw `n` frames, a tick apart, and time them. `finish` waits for the graphics
      // card, so the time covers the drawing and not just the asking. `still` draws the same
      // moment again and again, to compare two ways of drawing it.
      frames: (n, { still = false } = {}) => {
        const gl = renderer.getContext(), info = renderer.info, px = new Uint8Array(4), out = [];
        info.autoReset = false; // one frame is many passes: count all of them
        for (let i = 0; i < n; i++) {
          const t0 = performance.now();
          if (!still) { clock += TICK; play(TICK, clock * 1000); }
          const t1 = performance.now();
          info.reset();
          composer.render(TICK);
          gl.finish();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // finish alone may return early
          out.push({ ms: performance.now() - t1, play: t1 - t0, calls: info.render.calls, triangles: info.render.triangles });
        }
        info.autoReset = true;
        return { frames: out, programs: info.programs.length, textures: info.memory.textures, geometries: info.memory.geometries };
      },
      // The picture from the chase camera, or from the last camera set by `near`.
      shot: () => { composer.render(0); return renderer.domElement.toDataURL('image/png'); },
      // Stand near a bike, in its own frame: `side` to its right, `up` off the deck and
      // `back` behind it, looking at the point (`atSide`, `atUp`, `atBack`).
      near: (id, side, up, back, { atSide = 0, atUp = 0.8, atBack = 0, fov = 40 } = {}) => {
        const { root } = actors.bikes.get(id).model;
        root.getWorldPosition(at); root.getWorldQuaternion(quat);
        camera.position.copy(at).add(arm.set(side, up, back).applyQuaternion(quat));
        aim.copy(at).add(arm.set(atSide, atUp, atBack).applyQuaternion(quat));
        camera.up.set(0, 1, 0).applyQuaternion(quat);
        camera.lookAt(aim);
        camera.fov = fov; camera.updateProjectionMatrix();
        world.update(camera, clock);
        rig.update();
      },
      // Blow up a bike where it is, for a picture of a wreck.
      wreck: (id) => { const b = race.bikes.find((x) => x.id === id); b.alive = false; b.wreckT = race.t; b.v = Math.max(b.v, 40); },
      release: () => { held = false; },
    };
  };
}

// One bot's steering and whether it hops this tick.
function botTurn(b) {
  const brain = brains[b.id];
  const steer = botInput(race, b, brain);
  return brain.jump ? { steer, jump: true } : steer;
}

// The flag has fallen. The living bikes ride on, a lap of honour, each with the best
// bot at the bars (the player's too), and the roadblocks come off the track.
function flagFell() {
  flagged = true;
  world.clearBlocks();
  const rand = mulberry32(race.seed + 99);
  for (const b of race.bikes) if (b.alive) brains[b.id] = createBrain(1, rand);
}

// Skip: once you've wrecked, finish the rest of the race instantly and go to results.
// Once the race is over it cuts the film short and brings the results up.
function skipRace() {
  if (mode !== 'race' || !race) return;
  if (race.phase === 'finished') {
    if (!wreckAt) { resultsTimer = 0; showResults(); }
    return;
  }
  const me = race.bikes.find((b) => b.id === PLAYER);
  if (me.alive) return;
  for (let guard = 0; race.phase !== 'finished' && guard < 20000; guard++) {
    const inputs = {};
    for (const b of race.bikes) if (brains[b.id]) inputs[b.id] = botTurn(b);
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
let lastTick = null;
let bannerTimer = 0;
let spectating = '';
// A quick white wash over the whole screen.
function flashScreen() {
  const fx = $('fx');
  fx.classList.remove('flash');
  void fx.offsetWidth; // restart the animation
  fx.classList.add('flash');
}

// A line in the knockout feed. It takes itself down when its animation ends.
const KNOCKOUTS = 2; // lines on screen at once; a new one pushes the oldest off
function showKnockout(e, events = race.events, bikes = race.bikes) {
  const k = knockout(e, events, bikes);
  if (!k) return;
  const feed = $('knockouts'), line = document.createElement('div');
  line.className = 'ko';
  line.style.setProperty('--out', k.color);
  line.innerHTML = k.html;
  line.onanimationend = () => line.remove();
  feed.append(line);
  while (feed.children.length > KNOCKOUTS) feed.firstChild.remove();
}

function banner(html, secs = 1.4) {
  $('banner').innerHTML = html;
  bannerTimer = secs;
}

// The HUD is checked every frame but the page is only touched when a value changes:
// rewriting text that hasn't changed still makes a phone lay the page out again.
const shown = new Map();
const els = new Map();
const el = (id) => els.get(id) || (els.set(id, $(id)), els.get(id));
function put(id, prop, value) {
  const key = id + '.' + prop;
  if (shown.get(key) === value) return;
  shown.set(key, value);
  if (prop === 'width') el(id).style.width = value;
  else if (prop === 'text' || prop === 'html') el(id)[prop === 'text' ? 'textContent' : 'innerHTML'] = value;
  else el(id).classList.toggle(prop, value);
}

// The running order, top right: every racer by place with their color, and how many
// seconds ahead of (▲) or behind (▼) the bike on screen they are. A wrecked racer drops to
// the bottom, struck out. The player's row is always lit. Redrawn a few times a second.
const ORDER_EVERY = 0.2;
let orderT = 0;
function drawOrder(ref) {
  // Living racers by distance, then the wrecked, the latest to go out first.
  const order = [...race.bikes].sort((a, b) => (b.alive - a.alive) || (a.alive ? b.s - a.s : b.wreckT - a.wreckT));
  // Seconds, at the speed the bike on screen is riding.
  const pace = Math.max(ref.v, 20);
  const rows = order.map((b, i) => {
    let gap = '', cls = '';
    if (!b.alive) { gap = 'OUT'; cls = ' out'; }
    else if (b !== ref) {
      const secs = (b.s - ref.s) / pace;
      gap = `${secs >= 0 ? '▲' : '▼'}${Math.min(99.9, Math.abs(secs)).toFixed(1)}s`;
      cls = secs >= 0 ? ' up' : ' dn';
    }
    return `<div class="o${b.id === PLAYER ? ' me' : ''}${b === ref ? ' ref' : ''}${cls}"><b>${i + 1}</b><i style="background:${b.color}"></i><span class="n">${b.name}</span><span class="g">${gap}</span></div>`;
  });
  put('hud-order-lbl', 'text', ref.id === PLAYER ? 'GAP TO YOU' : `GAP TO ${ref.name}`);
  put('hud-order', 'html', rows.join(''));
}

function updateHud(dt) {
  const me = race.bikes.find((b) => b.id === PLAYER);
  const left = Math.max(0, RACE.DURATION - Math.max(0, race.t));
  put('hud-time', 'text', `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`);
  // Distance to the finish line for the bike on screen, in steps of 10 m so it isn't a blur.
  const lineOf = race.bikes.find((b) => b.id === follow) || me;
  const toLine = Math.max(0, race.finishS - lineOf.s);
  if ((orderT -= dt) <= 0) { orderT = ORDER_EVERY; drawOrder(lineOf); }
  put('hud-line', 'text', toLine > 0 ? `${fmt(Math.ceil(toLine / 10) * 10)} M` : 'CROSSED');
  put('hud-line', 'near', toLine < 600);

  if (race.phase === 'countdown') {
    const n = Math.ceil(-race.t);
    if (n !== lastCount) { lastCount = n; sfx.count(); }
    put('countdown', 'text', String(n));
  } else if (race.t < 0.8) {
    if (lastCount !== 0) { lastCount = 0; sfx.go(); sfx.musicScene('race'); }
    put('countdown', 'text', 'GO!');
  } else put('countdown', 'text', '');
  put('hint', 'gone', race.t > 1.5);
  put('hint-jump', 'gone', !jumpHint || race.t < 2.5 || race.t > 11 || !me.alive);
  // Jump bar: empties on a hop and refills across its width.
  const ready = me.hopCd <= 0;
  put('jump-bar', 'hidden', !me.alive);
  put('jump-bar', 'ready', ready);
  put('jump-fill', 'width', `${Math.round((1 - me.hopCd / HOP.COOLDOWN) * 50) * 2}%`);
  put('jump-label', 'text', ready ? (PHONE ? 'JUMP' : 'JUMP  [SPACE]') : 'CHARGING');
  const secs = Math.ceil(left);
  if (race.phase === 'racing' && secs <= 5 && secs > 0 && secs !== lastTick) { lastTick = secs; sfx.tick(); }

  const watched = race.bikes.find((b) => b.id === follow) || me;
  put('hud-speed', 'html', `${Math.round(watched.v * 3.6)} <small>KM/H</small>`);
  put('hud-speedbar', 'width', `${Math.round(Math.min(1, Math.max(0, (watched.v - 30) / 68)) * 100)}%`);
  put('hud-speedbar', 'boost', watched.alive && watched.boost > 0);
  const pw = [];
  // Stacked boosts and shields show their count, in the color the bike wears for it.
  const stack = (n) => (n > 1 ? ` t${n}">` : '">');
  const times = (n) => (n > 1 ? ` ×${n}` : '');
  if (watched.alive && watched.boost > 0) pw.push(`<span class="pw boost${stack(watched.boostTier)}BOOST${times(watched.boostTier)}</span>`);
  if (watched.alive && watched.shield > 0) pw.push(`<span class="pw shield${stack(watched.shield)}SHIELD${times(watched.shield)}</span>`);
  if (watched.alive && watched.slow > 0) pw.push('<span class="pw slowed">SLOWED</span>');
  // Slipstream: the tag comes up dim the moment a wall is in range, then shows the gain
  // in three steps and as the speed it is adding.
  const slipStep = watched.alive ? Math.min(3, Math.ceil(watched.slip * 3 - 0.15)) : 0;
  const inRange = watched.alive && !watched.air && watched.wallOf !== null && watched.wallDist < SLIP.RANGE;
  // The tag fills from the left as a held slipstream charges toward its boost.
  const charge = watched.alive ? Math.round((watched.slipHold / SLIP.HOLD_TIME) * 20) * 5 : 0;
  // Away from the wall the charge and the chain wait for a few seconds: the tag stays up,
  // dashed, with the fill it had and the seconds left to get back.
  const kept = watched.alive && (watched.slipHold > 0 || watched.slipChain > 0) && watched.slipGap > 0 && watched.slipGap <= SLIP.HOLD_GRACE;
  if (kept) {
    pw.push(`<span class="pw slip kept${charge > 0 ? ' charging' : ''}" style="--charge:${charge}%">SLIPSTREAM HELD ${Math.max(0, SLIP.HOLD_GRACE - watched.slipGap).toFixed(1)}s</span>`);
  } else if (slipStep > 0 || inRange) {
    const plus = Math.round(SLIP.SPEED * watched.slip * 3.6);
    pw.push(`<span class="pw slip s${slipStep}${charge > 0 ? ' charging' : ''}" style="--charge:${charge}%">SLIPSTREAM ${'›'.repeat(slipStep)}${plus > 0 ? ` +${plus}` : ''}</span>`);
  }
  put('hud-speedbar', 'slip', slipStep > 0 && !(watched.boost > 0));
  put('hud-powers', 'html', pw.join(''));
  put('warn', 'hidden', !(watched.alive && watched.unstable > 0 && race.phase === 'racing'));

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) $('banner').innerHTML = '';
  }
  // During the film the race readouts step aside: only the banner and SKIP stay.
  put('hud', 'film', flagged && !wreckAt);
  put('skip', 'hidden', race.phase === 'finished' ? !!wreckAt : me.alive || race.phase !== 'racing');
  if (!me.alive && !wreckAt && follow !== PLAYER && race.phase === 'racing') {
    const f = race.bikes.find((b) => b.id === follow);
    const how = document.body.classList.contains('touch') ? 'tap to switch rider' : '◀ ▶ switch rider · SPACE skip';
    const html = `SPECTATING ${f ? f.name : ''}<small>${how}</small>`;
    if (spectating !== html || !$('banner').firstChild) $('banner').innerHTML = spectating = html;
    bannerTimer = 0;
  }
}

// How far left/right of the watched bike something is, as a stereo position.
const panOf = (b) => {
  const f = race.bikes.find((x) => x.id === follow);
  return f ? Math.max(-1, Math.min(1, ((b.th - f.th) * race.R) / 9)) : 0;
};

function handleEvents() {
  const me = race.bikes.find((x) => x.id === PLAYER);
  for (const e of race.events) {
    const mine = e.id === PLAYER;
    const heardBike = e.id === follow; // your own machine, or the one you're watching
    if (e.type === 'go') {
      recenterTilt(); // however the phone is held at GO counts as straight
    } else if (e.type === 'walls') {
      banner('LASER WALLS ON', 1.2);
      sfx.wallsOn();
    } else if (e.type === 'wreck') {
      const b = race.bikes.find((x) => x.id === e.id);
      const dist = Math.abs(b.s - (race.bikes.find((x) => x.id === follow)?.s ?? b.s));
      if (heardBike) sfx.crash({ vol: 1, laser: !!e.cause.laser, mine });
      else if (dist < 220) sfx.crash({ vol: 0.75 / (1 + dist / 45), pan: panOf(b), laser: !!e.cause.laser });
      let say = null;
      if (mine) {
        sfx.musicScene('wrecked');
        // The banner waits for the last shot of the wreck film.
        say = `WRECKED<small>${wreckedBy(e.cause, e.id)}</small>`;
      } else if (mode === 'race') showKnockout(e);
      // Your own wreck gets the film: slow motion and three camera shots.
      if (e.id === follow) wreckAt = { real: 0, own: mine, say, pos: actors.bikes.get(e.id).model.root.position.clone() };
      else if (say) banner(say, 2.2);
    } else if (heardBike && e.type === 'pickup') {
      if (e.kind === 'boost') { sfx.boost(e.level); if (mine) banner(e.level > 1 ? `BOOST ×${e.level}!<small>chained</small>` : 'BOOST!', 0.9); }
      else if (e.kind === 'shot') { /* the shot event that follows speaks for it */ }
      else { sfx.shieldUp(e.level); if (mine) banner(e.level > 1 ? `SHIELD ×${e.level}` : 'SHIELD', 0.9); }
    } else if (heardBike && e.type === 'surge') {
      // Everyone was boosted at once. At GO the countdown already has the screen.
      sfx.boost(e.level);
      if (race.t > 1) { banner('MAYHEM SURGE!<small>everyone is boosted</small>', 1.3); flashScreen(); }
    } else if (heardBike && e.type === 'slipboost') {
      // A held slipstream paid out a boost.
      sfx.boost(e.level);
      if (mine) banner(`SLIPSTREAM KICK!<small>boost ×${e.level}</small>`, 1.1);
    } else if (e.type === 'shot') {
      const to = race.bikes.find((b) => b.id === e.to);
      shotFx.fired(race, race.bikes.find((b) => b.id === e.id), !to);
      if (heardBike) sfx.shot();
      if (mine) banner(to ? `SHOT AWAY<small>locked on ${e.all.map((id) => race.bikes.find((b) => b.id === id).name).join(' + ')}</small>` : 'SHOT WASTED<small>nobody ahead</small>', 1.1);
      else if (e.all.includes(PLAYER) && me.alive) banner(`INCOMING<small>${race.bikes.find((b) => b.id === e.id).name} fired at you</small>`, 1.1);
    } else if (e.type === 'shothit') {
      shotFx.hit(race, race.bikes.find((b) => b.id === e.id), e.blocked);
      if (heardBike || e.from === follow) sfx.shotHit(heardBike ? 1 : 0.6);
      if (mine && !e.blocked) banner('SLOWED', 1.2);
      else if (e.from === PLAYER) banner(e.blocked ? 'BLOCKED<small>their shield took it</small>' : `HIT ${race.bikes.find((b) => b.id === e.id).name}`, 1.1);
    } else if (heardBike && e.type === 'shield') {
      sfx.shieldBreak();
      if (mine) banner(e.left > 0 ? `SHIELD SAVED YOU<small>${e.left} left</small>` : 'SHIELD SAVED YOU', 1.2);
    } else if (e.type === 'finish' && e.line) {
      // Someone made the finish line: light it up.
      const who = race.bikes.find((b) => b.id === e.id);
      banner(mine ? `FINISH LINE!<small>BONUS +${fmt(race.bet.bonus)}</small>` : `${who.name} TOOK THE LINE<small>BONUS +${fmt(race.bet.bonus)}</small>`, 2);
      hopFx.land(race, who);
      flashScreen();
      sfx.jingle('win');
      sfx.coins(10);
    } else if (e.type === 'hop') {
      hopFx.launch(race, race.bikes.find((b) => b.id === e.id));
      if (heardBike) sfx.hop();
    } else if (e.type === 'jump') {
      if (e.id === PLAYER && jumpHint) { jumpHint = false; localStorage.setItem('lbr.jumped', '1'); }
      if (heardBike) sfx.jump();
    } else if (e.type === 'land') {
      if (e.hop) hopFx.land(race, race.bikes.find((b) => b.id === e.id));
      if (heardBike) sfx.land();
    } else if (e.type === 'bump' && (e.a === follow || e.b === follow)) {
      sfx.bump();
    } else if (e.type === 'rub') {
      actors.rubSparks(race, race.bikes.find((b) => b.id === e.id));
      // The bike on screen bumped a wall or a rival and is unstable now.
      if (heardBike) { sfx.bump(); sfx.unstable(); chase.shake(BUMP.SHAKE); }
    }
  }
}

// Whooshes: a bike passing or being passed, and roadblocks that only just miss.
let heard = null; // { id, ob, side: Map } for the bike being followed
function passSounds(f) {
  const R = race.R;
  if (!heard || heard.id !== f.id) {
    heard = { id: f.id, ob: 0, side: new Map(), fresh: true };
  }
  for (const o of race.bikes) {
    if (o === f || !o.alive) continue;
    const ahead = o.s > f.s;
    const was = heard.side.get(o.id);
    heard.side.set(o.id, ahead);
    const dx = (o.th - f.th) * R;
    if (was !== undefined && was !== ahead && Math.abs(dx) < 9) sfx.whoosh(Math.max(-1, Math.min(1, dx / 5)), 0.55);
  }
  const obs = race.obstacles;
  while (heard.ob < obs.length && obs[heard.ob].s + obs[heard.ob].len < f.s) {
    const o = obs[heard.ob++];
    if (heard.fresh || f.air) continue;
    const x = f.th * R;
    const gap = x < o.th0 * R ? o.th0 * R - x : x > o.th1 * R ? x - o.th1 * R : 0;
    if (gap < 3.2) sfx.whoosh(x < o.th0 * R ? 0.8 : -0.8, 1 - gap / 5);
  }
  heard.fresh = false;
}

// ---------- Main loop ----------
let last = performance.now();
let booted = false;

// Frame rate comes before looks. Every second of play the average frame time is checked;
// if the device is missing 60 fps the picture first gives up things that are easy to miss
// (QUALITY.STEPS in config.js), then is drawn a step smaller. A step that buys nothing is
// undone. When it was one of the first kind the next step is tried; when a smaller picture
// buys nothing (a phone in low-power mode is capped at 30 fps whatever is drawn) the
// picture is left alone from then on.
const pace = { n: 0, sum: 0, hold: 3000, before: 0, undo: null, step: 0, next: 1, done: false };
function setQuality(step) {
  pace.step = step;
  applyQuality(step, { rig, composer, phone: PHONE });
}
setQuality(PHONE ? QUALITY.START_PHONE : QUALITY.START);
pace.next = pace.step + 1; // the next one to try giving up
const setRatio = (r) => { pixelRatio = r; resize(); };
function keepPace(raw, now) {
  if (pace.done || now < pace.hold) return;
  if (raw > 0.25) { pace.n = pace.sum = 0; return; } // tab was in the background
  pace.sum += raw;
  if (++pace.n < QUALITY.FRAMES) return;
  const avg = pace.sum / pace.n;
  pace.n = pace.sum = 0;
  if (pace.undo) {
    if (avg >= pace.before * QUALITY.HELPED) pace.undo();
    pace.undo = null;
    if (pace.done) return;
  }
  if (avg <= QUALITY.SLOW) return;
  pace.before = avg;
  if (pace.next < QUALITY.STEPS.length) {
    const from = pace.step;
    pace.undo = () => setQuality(from);
    setQuality(pace.next++);
  } else if (pixelRatio > MIN_RATIO) {
    const from = pixelRatio;
    pace.undo = () => { pace.done = true; setRatio(from); };
    setRatio(Math.max(MIN_RATIO, pixelRatio - QUALITY.RATIO_STEP));
  } else return;
  pace.hold = now + 700;
}

// Dev server only: while a test script holds the game, nothing moves until it says so.
let held = false;

function frame(now) {
  requestAnimationFrame(frame);
  if (import.meta.env.DEV && held) { last = now; return; }
  const raw = (now - last) / 1000;
  const dt = Math.min(0.05, raw);
  last = now;
  keepPace(raw, now);
  if (mode === 'street') streetMode.play(dt, now);
  else if (!race) return;
  else play(dt, now);
  composer.render(dt);

  // The first picture is on screen: lift the loading screen.
  if (!booted) {
    booted = true;
    const cover = $('loading');
    cover.classList.add('done');
    setTimeout(() => cover.remove(), 500);
  }
}

// Move the race and everything on screen on by dt seconds, ready to be drawn.
function play(dt, now) {
  // Your own wreck plays in slow motion, then eases back to full speed.
  let slow = 1;
  if (wreckAt) {
    wreckAt.real += dt;
    const c = WRECKS.CINE;
    if (wreckAt.own) slow = c.SLOW + (1 - c.SLOW) * Math.max(0, Math.min(1, (wreckAt.real - c.SLOW_END) / c.SLOW_EASE));
  }
  const sdt = dt * slow;

  // The race carries on behind the results: the bikes are on their lap of honour.
  {
    acc += sdt;
    while (acc >= RACE.TICK) {
      acc -= RACE.TICK;
      const inputs = {};
      for (const b of race.bikes) {
        if (brains[b.id]) inputs[b.id] = botTurn(b);
        else {
          // A jump press waits a moment for the hop to be ready, then is used up.
          const jump = race.phase === 'racing' && jumpPressed(HOP.BUFFER) && b.alive && b.hopCd <= 0 && (!b.air || (b.lip && b.airTime <= HOP.COYOTE));
          if (jump) usedJump();
          inputs[b.id] = { steer: steer(), jump };
        }
      }
      for (const b of race.bikes) {
        let o = before.get(b.id);
        if (!o) before.set(b.id, (o = {}));
        o.s = b.s; o.th = b.th; o.h = b.h; o.om = b.om; o.hop = b.hop;
      }
      const over = race.phase === 'finished';
      step(race, inputs);
      // Nothing that happens after the flag is called out.
      if (mode === 'race' && !over) handleEvents();
      if (mode === 'menu' && race.phase === 'finished') break;
      if (race.phase === 'finished' && !flagged) flagFell();
    }
  }
  // Draw each bike part-way between its last two ticks. The simulation runs at a
  // fixed 60 Hz; screens don't, and drawing raw ticks makes the bikes judder.
  const mix = Math.min(1, acc / RACE.TICK);
  for (const b of race.bikes) {
    let v = view.get(b.id);
    if (!v) view.set(b.id, (v = {}));
    const o = before.get(b.id);
    const live = o && b.alive && race.phase !== 'countdown';
    v.s = live ? o.s + (b.s - o.s) * mix : b.s;
    v.th = live ? o.th + (b.th - o.th) * mix : b.th;
    v.h = live ? o.h + (b.h - o.h) * mix : b.h;
    v.om = live ? o.om + (b.om - o.om) * mix : b.om;
    v.hop = live ? o.hop + (b.hop - o.hop) * mix : b.hop;
  }

  if (mode === 'menu') {
    if (race.phase === 'finished') startDemo(true);
    else if (!race.bikes.find((b) => b.id === follow)?.alive) { follow = nextAlive(follow); chase.ready = false; }
  }

  // Camera: follow, pause on a wreck, then move on to a bike that is still riding.
  let filming = false;
  // The race ended with the view on a wrecked bike: film one that is still riding.
  if (flagged && !wreckAt && !race.bikes.find((b) => b.id === follow)?.alive) follow = nextAlive(follow) ?? follow;
  const fb = race.bikes.find((b) => b.id === follow);
  if (wreckAt) {
    const w = actors.wreckOf(follow);
    if (wreckAt.own && w) chase.wreckShot(race.track, race.R, w, wreckAt.real, dt, WRECKS.CINE, flagged ? null : { list: race.obstacles, t: race.t });
    else chase.watch(w ? w.pos : wreckAt.pos, dt);
    if (wreckAt.own && wreckAt.say && wreckAt.real > WRECKS.CINE.PULL_AT) { banner(wreckAt.say, 2.2); wreckAt.say = null; }
    // A rival's wreck is cut short when the race ends; your own film always plays out.
    if (wreckAt.own ? wreckAt.real > WRECKS.CINE.END : wreckAt.real > WRECKS.WATCH || race.phase === 'finished') {
      if (wreckAt.say) banner(wreckAt.say, 2.2);
      wreckAt = null;
      const n = nextAlive(follow);
      if (n) { follow = n; followSince = race.t; chase.ready = false; }
      if (mode === 'race' && race.phase !== 'finished') sfx.musicScene('spectate');
    }
  } else if (fb && fb.alive && flagged) {
    // The race is over: the film of the lap of honour.
    filming = true;
    chase.filmShot(race.track, race.R, view.get(fb.id), fb.v, filmT, dt);
    filmT += dt;
  } else if (fb) {
    const fv = view.get(fb.id) || fb; // (a race behind the menu that began this very frame has no entry yet)
    chase.target(race.track, fv.s, fv.th, fv.h, dt);
  }

  actors.update(race, now / 1000, sdt, view);
  // The pieces you are watching thud and jolt the camera when they hit the deck.
  for (const bump of actors.wreckage.bumps) {
    if (bump.id !== follow || !wreckAt) continue;
    sfx.bump();
    chase.shake(WRECKS.CINE.SHAKE * Math.min(1, bump.hit / 10));
  }
  hopFx.update(race, sdt, view);
  slipFx.update(race, sdt, view, wreckAt || filming ? null : follow);
  floatFx.update(race, now / 1000);
  shotFx.update(race, sdt, now / 1000);
  world.moveBlocks(Math.max(0, race.t));
  world.update(camera, now / 1000);
  rig.update();
  if (mode === 'menu') preview.render(now / 1000, dt);

  if (mode === 'race') {
    updateHud(dt);
    // The engine you hear is the bike on screen: yours, or the one you're watching.
    const riding = fb && fb.alive && !wreckAt;
    if (riding) {
      sfx.engineSet({
        speed: fb.v, boost: fb.boost > 0, air: fb.air, steer: fb.om, t: race.t,
        countdown: race.phase === 'countdown', level: fb.id === PLAYER && !filming ? 1 : 0.6,
      });
      sfx.slipSet(fb.slip * (fb.id === PLAYER ? 1 : 0.6));
      if (race.phase === 'racing') passSounds(fb);
    } else { sfx.engineSet({ level: 0 }); sfx.slipSet(0); }
    if (race.phase === 'finished') {
      resultsTimer += dt;
      if (resultsTimer > (filming ? FILM.RESULTS_AFTER : 1.5) && !wreckAt) { resultsTimer = 0; showResults(); }
    }
  }

  // Widen the view while the watched bike is boosting.
  const boosting = fb && fb.alive && fb.boost > 0 && !filming;
  chase.boosting = boosting;
  const slipping = fb && fb.alive && !filming ? fb.slip : 0;
  fovKick += ((boosting ? 12 + (fb.boostTier - 1) * FX.BOOST.TIER_FOV : 0) + slipping * 7 - fovKick) * Math.min(1, dt * 4);
  if (Math.abs(camera.fov - (baseFov + fovKick)) > 0.05) { camera.fov = baseFov + fovKick; camera.updateProjectionMatrix(); }
}

// ---------- Open Street ----------
// A city built from a seed, ridden with rivals for coins (src/street.js). It costs
// STREET.ANTE to join and pays STREET.BOUNTY for every rival that hits your laser wall.
// Adding ?street to the address (?street=123 for a seed of your own) is a free ride: the
// city alone, for looking round.
const streetMode = createStreetMode({
  scene, camera, world, rig, $, put, banner, show,
  applyTheme, theme: () => theme, quality: () => pace.step,
  jumpLabel: PHONE ? 'JUMP' : 'JUMP  [SPACE]',
  tickBanner(dt) { if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) $('banner').innerHTML = ''; },
  fov(kick, dt) {
    fovKick += (kick - fovKick) * Math.min(1, dt * 4);
    if (Math.abs(camera.fov - (baseFov + fovKick)) > 0.05) { camera.fov = baseFov + fovKick; camera.updateProjectionMatrix(); }
  },
  // A wreck is paid the moment it happens, so nothing is owed if the page is closed.
  earn(amount) { wallet.balance = wallet.balance + amount; },
  knock: showKnockout,
  hopFx, flash: flashScreen,
  report: showStreetReport,
  leave: () => goMenu(),
});
// Who else is out there: the other bikes' colors, and names from the league.
function pickRivals(rand) {
  const colors = COLORS.map((c) => c.hex).filter((h) => h !== COLORS[colorIndex].hex), names = [...BOT_NAMES];
  return Array.from({ length: Math.min(STREET.RIVALS.SEATS, colors.length) }, () => ({ name: names.splice(Math.floor(rand() * names.length), 1)[0], color: colors.splice(Math.floor(rand() * colors.length), 1)[0] }));
}
// `paid` is a run with rivals; without it, a free ride.
function startStreet(seed = (Math.random() * 1e9) | 0, paid = false) {
  sfx.initAudio();
  if (tiltSupported() && tiltWanted() && !tiltActive()) enableTilt().then(renderTilt);
  streetMode.stop();
  $('results').classList.remove('street');
  // The race behind the menu is put away: the city takes its place.
  world.dispose();
  actors.dispose();
  race = null;
  mode = 'street';
  $('knockouts').innerHTML = '';
  streetMode.start(seed, { color: COLORS[colorIndex].hex, look: shop.looks() }, paid ? pickRivals(mulberry32(seed)) : []);
  pace.hold = performance.now() + 1500;
  pace.n = pace.sum = 0;
}
// The garage's button, and the report's: pay to join, or take the free refill when short.
function dressStreet(id, label) {
  const short = wallet.balance < STREET.ANTE;
  $(id).classList.toggle('refill', short);
  $(id).innerHTML = short ? `OUT OF CREDITS <small>TAP FOR ${fmt(ECONOMY.REFILL_AMOUNT)} FREE</small>` : `${label} <small>JOIN ${fmt(STREET.ANTE)} · +${STREET.BOUNTY} A WRECK</small>`;
}
function joinStreet() {
  if (wallet.balance < STREET.ANTE) {
    wallet.balance = wallet.balance + ECONOMY.REFILL_AMOUNT;
    sfx.coins(8);
    if (mode === 'menu') renderMenu(); else { $('res-balance').textContent = fmt(wallet.balance); dressStreet('street-again', 'RIDE AGAIN'); }
    return;
  }
  wallet.balance = wallet.balance - STREET.ANTE; // joining is paid for at the door
  startStreet(undefined, true);
}
// The run is over: wrecked, or cashed out. The coins are already in the wallet.
function showStreetReport(sum) {
  const run = streetRun(sum.wrecks), kmh = Math.round(sum.top * 3.6), tile = (val, label) => `<span><b>${val}</b>${label}</span>`;
  sfx.engineStop();
  sfx.musicScene('results');
  sfx.jingle(run.net > 0 ? 'win' : sum.why === 'cashed' ? 'survive' : 'lose');
  $('res-kind').textContent = 'STREET REPORT';
  $('res-title').textContent = sum.why === 'cashed' ? 'CASHED OUT' : 'WRECKED';
  $('res-racers').innerHTML = `
    <div class="res-first you ${sum.why === 'cashed' ? '' : 'dead'}" style="--c:${COLORS[colorIndex].hex}">
      <div class="res-head">
        <b class="pl">${sum.wrecks}</b>
        <div class="nm">${sum.wrecks === 1 ? 'RIVAL WRECKED' : 'RIVALS WRECKED'}<small>${modelOf(COLORS[colorIndex].hex)}</small><em>${sum.why === 'cashed' ? (run.net > 0 ? 'YOU LEFT WHILE YOU WERE AHEAD' : 'YOU LEFT WITH WHAT YOU HAD') : sum.by ? `YOU HIT ${sum.by} LASER WALL` : 'YOU HIT A ROADBLOCK'}</em></div>
        <div class="st ${run.earned ? 'alive' : 'dead'}">+${fmt(run.earned)}</div>
      </div>
      <div class="res-tiles">
        ${tile(`${Math.floor(sum.time / 60)}:${String(Math.floor(sum.time % 60)).padStart(2, '0')}`, 'ON THE STREET')}${tile(kmh, 'KM/H TOP')}${tile(fmt(Math.round(sum.dist)), 'METERS')}${tile(sum.saves, sum.saves === 1 ? 'SHIELD SAVE' : 'SHIELD SAVES')}
      </div>
    </div>`;
  $('res-stats').innerHTML = '';
  $('res-pot').innerHTML = `
    Joined: <b>−${fmt(run.ante)}</b><br>
    Wrecks: ${run.wrecks} × ${fmt(run.bounty)} = <b class="bonus">+${fmt(run.earned)}</b><br>
    ${run.wrecks >= run.even ? 'You came out ahead.' : `${run.even} wrecks cover the cost of joining.`}`;
  $('res-net').textContent = (run.net >= 0 ? '+' : '−') + fmt(Math.abs(run.net));
  $('res-net').className = run.net >= 0 ? 'up' : 'down';
  $('res-balance').textContent = fmt(wallet.balance);
  dressStreet('street-again', 'RIDE AGAIN');
  $('results').classList.add('street');
  show('results');
}
$('open-street').onclick = joinStreet;
$('street-again').onclick = joinStreet;
$('street-leave').onclick = () => streetMode.cashOut();
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || mode !== 'street') return;
  if (streetMode.over) goMenu(); else streetMode.cashOut();
});
const streetAsked = new URLSearchParams(location.search).get('street');

// Wait briefly for the display fonts so the track signs are drawn with them. The
// loading screen is already up (it is plain HTML), so let it paint before the track
// is built.
const fontsReady = Promise.all([document.fonts.load('900 17px Orbitron'), document.fonts.load('8.5px "Share Tech Mono"')]).catch(() => {});
const painted = new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
Promise.all([Promise.race([fontsReady, new Promise((r) => setTimeout(r, 1000))]), painted]).then(() => {
  goMenu();
  if (streetAsked !== null) startStreet(Number(streetAsked) || undefined);
  requestAnimationFrame(frame);
});

// Handy for debugging in the console.
window.__game = { streetMode, startStreet, joinStreet, leaveStreet: goMenu, composer, get race() { return race; }, get mode() { return mode; }, get theme() { return theme; }, get follow() { return follow; }, wallet, startRace, actors, camera, chase, renderer, get pixelRatio() { return pixelRatio; } };
