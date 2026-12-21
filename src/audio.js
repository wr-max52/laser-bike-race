// Every sound in the game is synthesized with WebAudio: the engine, the effects and
// the music. There are no audio files, so nothing to download and nothing to license.
//
//   effects ─┐
//   engine ──┼─> sfx bus ──┐
//   music ───> filter ─────┼─> master ─> compressor ─> speakers
//   reverb sends ──────────┘
let ctx = null;
let master = null;
let sfxBus = null;
let reverbIn = null;
let sfxWet = null;      // effects' send to the hall, so Sound FX: off silences their echo too
let noiseBuf = null;
let engine = null;
let muted = localStorage.getItem('lbr.muted') === '1';
let musicOff = localStorage.getItem('lbr.music') === '0';

const MASTER = 0.85;
const SFX_VOL = 0.9;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = (lo, hi) => lo + Math.random() * (hi - lo);
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 5;
  comp.attack.value = 0.004; comp.release.value = 0.22;
  comp.connect(ctx.destination);
  master = ctx.createGain();
  master.gain.value = MASTER;
  master.connect(comp);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = muted ? 0 : SFX_VOL;
  sfxBus.connect(master);

  // Two seconds of white noise, shared by everything that hisses, roars or cracks.
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  // A small hall, made from decaying noise, for explosions and the music.
  const len = Math.floor(ctx.sampleRate * 1.9);
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  const hall = ctx.createConvolver();
  hall.buffer = impulse;
  reverbIn = ctx.createGain();
  const hallOut = ctx.createGain();
  hallOut.gain.value = 0.55;
  reverbIn.connect(hall).connect(hallOut).connect(master);
  sfxWet = ctx.createGain();
  sfxWet.gain.value = muted ? 0 : 1;
  sfxWet.connect(reverbIn);

  initMusic();
  // A tab in the background shouldn't keep playing (and its timers get throttled).
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });
}

export function isMuted() { return muted; }
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('lbr.muted', muted ? '1' : '0');
  // Sound FX only: the music has its own switch.
  if (sfxBus) {
    sfxBus.gain.setTargetAtTime(muted ? 0 : SFX_VOL, ctx.currentTime, 0.02);
    sfxWet.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
  }
  return muted;
}

// ---------- Building blocks ----------
// Where a sound goes: the effects bus, optionally panned left/right and sent to the hall.
function out(pan = 0, wet = 0) {
  let node = sfxBus;
  if (pan && ctx.createStereoPanner) {
    node = ctx.createStereoPanner();
    node.pan.value = clamp(pan, -1, 1);
    node.connect(sfxBus);
  }
  if (!wet) return node;
  const split = ctx.createGain();
  const send = ctx.createGain();
  send.gain.value = wet;
  split.connect(node);
  split.connect(send).connect(sfxWet);
  return split;
}

// Fast attack, then fade to silence.
function envelope(param, t, attack, peak, decay) {
  param.setValueAtTime(0.0001, t);
  param.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

// One pitched note. `f2` slides the pitch over the note's length.
function tone({ t = ctx.currentTime, type = 'sine', f, f2 = 0, a = 0.004, d = 0.2, vol = 0.2, detune = 0, dest = sfxBus, lp = 0 }) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.detune.value = detune;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + a + d);
  envelope(g.gain, t, a, vol, d);
  if (lp) {
    const fl = ctx.createBiquadFilter();
    fl.type = 'lowpass'; fl.frequency.value = lp;
    o.connect(fl).connect(g);
  } else o.connect(g);
  g.connect(dest);
  o.start(t);
  o.stop(t + a + d + 0.05);
  return o;
}

// A burst of filtered noise. `f2` sweeps the filter.
function noise({ t = ctx.currentTime, type = 'lowpass', f = 1000, f2 = 0, q = 0.7, a = 0.002, d = 0.2, vol = 0.3, dest = sfxBus }) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const fl = ctx.createBiquadFilter();
  fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + a + d);
  const g = ctx.createGain();
  envelope(g.gain, t, a, vol, d);
  src.connect(fl).connect(g).connect(dest);
  src.start(t, Math.random() * 1.5);
  src.stop(t + a + d + 0.05);
}

// ---------- Effects ----------
export function uiClick() {
  if (!ctx) return;
  tone({ type: 'square', f: 1400, f2: 900, d: 0.05, vol: 0.07, lp: 4000 });
  tone({ type: 'sine', f: 700, d: 0.07, vol: 0.08 });
}

export function uiMove() {
  if (!ctx) return;
  tone({ type: 'triangle', f: 520, f2: 780, d: 0.07, vol: 0.1 });
}

// 3… 2… 1…
export function count() {
  if (!ctx) return;
  const d = out(0, 0.25);
  tone({ type: 'square', f: 440, d: 0.16, vol: 0.13, lp: 2200, dest: d });
  tone({ type: 'sine', f: 880, d: 0.2, vol: 0.12, dest: d });
  engineRev(62);
}

export function go() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const d = out(0, 0.4);
  for (const m of [69, 76, 81, 85]) tone({ t, type: 'sawtooth', f: hz(m), d: 0.6, vol: 0.07, lp: 3600, dest: d });
  tone({ t, type: 'sine', f: 880, d: 0.5, vol: 0.14, dest: d });
  noise({ t, type: 'bandpass', f: 500, f2: 5000, q: 1.2, a: 0.25, d: 0.3, vol: 0.14, dest: d });
  engineRev(40);
}

// A short tick for each of the last seconds of the race.
export function tick() {
  if (!ctx) return;
  tone({ type: 'square', f: 1320, d: 0.05, vol: 0.07, lp: 5000 });
}

// Laser walls power up: a rising hum that snaps into a bright chord.
export function wallsOn() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const d = out(0, 0.35);
  tone({ t, type: 'sawtooth', f: 70, f2: 620, a: 0.3, d: 0.12, vol: 0.13, lp: 1800, dest: d });
  noise({ t, type: 'bandpass', f: 300, f2: 6000, q: 3, a: 0.3, d: 0.15, vol: 0.1, dest: d });
  for (const [i, m] of [76, 83, 88].entries()) {
    tone({ t: t + 0.32 + i * 0.012, type: 'square', f: hz(m), d: 0.5, vol: 0.05, lp: 5200, dest: d });
  }
}

// `level` is the boost tier: each chained boost sweeps a little higher.
export function boost(level = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const d = out(0, 0.3);
  const k = 1 + (level - 1) * 0.25;
  noise({ t, type: 'bandpass', f: 350 * k, f2: 5200 * k, q: 1.6, a: 0.22, d: 0.45, vol: 0.3, dest: d });
  tone({ t, type: 'sawtooth', f: 180 * k, f2: 1500 * k, a: 0.02, d: 0.42, vol: 0.12, lp: 3800, dest: d });
  tone({ t, type: 'sawtooth', f: 182 * k, f2: 1530 * k, a: 0.02, d: 0.42, vol: 0.1, lp: 3800, dest: d });
  tone({ t, type: 'sine', f: 110, f2: 42, d: 0.3, vol: 0.4, dest: d });
}

// `level` is how many layers the shield has now: each one chimes a step higher.
export function shieldUp(level = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const d = out(0, 0.5);
  const lift = (level - 1) * 4;
  for (const [i, m] of [76, 81, 85, 88, 93].map((n) => n + lift).entries()) {
    tone({ t: t + i * 0.055, type: 'triangle', f: hz(m), d: 0.35, vol: 0.13, dest: d });
    tone({ t: t + i * 0.055, type: 'sine', f: hz(m + 12), d: 0.25, vol: 0.05, dest: d });
  }
  tone({ t, type: 'sine', f: 220, f2: 440, a: 0.2, d: 0.3, vol: 0.1, dest: d });
}

// A shot leaves the bike: a sharp zap with a falling tail.
export function shot() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const d = out(0, 0.5);
  tone({ t, type: 'sawtooth', f: 2400, f2: 240, d: 0.28, vol: 0.2, lp: 5000, dest: d });
  tone({ t, type: 'square', f: 1200, f2: 90, d: 0.22, vol: 0.1, lp: 3000, dest: d });
  noise({ t, type: 'highpass', f: 4000, d: 0.06, vol: 0.3, dest: d });
}

// A shot lands: a thud and a buzz that sags, like power draining.
export function shotHit(vol = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const d = out(0, 0.5 * vol);
  tone({ t, type: 'sine', f: 180, f2: 45, d: 0.35, vol: 0.5, dest: d });
  tone({ t, type: 'sawtooth', f: 520, f2: 110, d: 0.7, vol: 0.14, lp: 1800, dest: d });
  for (let i = 0; i < 6; i++) noise({ t: t + i * 0.07, type: 'bandpass', f: rnd(2000, 6000), q: 12, d: 0.04, vol: 0.16, dest: d });
}

// The shield takes a hit and shatters.
export function shieldBreak() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const d = out(0, 0.45);
  noise({ t, type: 'highpass', f: 3000, d: 0.09, vol: 0.4, dest: d });
  for (const f of [1570, 2090, 2630, 3310]) tone({ t, type: 'triangle', f, f2: f * 0.82, d: rnd(0.35, 0.6), vol: 0.07, dest: d });
  tone({ t, type: 'sawtooth', f: 1100, f2: 160, d: 0.38, vol: 0.12, lp: 3000, dest: d });
  tone({ t, type: 'sine', f: 130, f2: 50, d: 0.3, vol: 0.4, dest: d });
  for (let i = 0; i < 5; i++) {
    noise({ t: t + rnd(0.08, 0.5), type: 'bandpass', f: rnd(3500, 8000), q: 18, d: rnd(0.04, 0.1), vol: 0.14, dest: d });
  }
}

// A hop off the deck: a short thruster kick, higher and tighter than the lip jump.
export function hop() {
  if (!ctx) return;
  noise({ type: 'bandpass', f: 900, f2: 4200, q: 2, a: 0.02, d: 0.18, vol: 0.26 });
  tone({ type: 'square', f: 330, f2: 990, d: 0.14, vol: 0.06, lp: 2400 });
  tone({ type: 'sine', f: 160, f2: 70, d: 0.16, vol: 0.22 });
}

export function jump() {
  if (!ctx) return;
  noise({ type: 'bandpass', f: 500, f2: 2600, q: 1.4, a: 0.1, d: 0.28, vol: 0.2 });
  tone({ type: 'triangle', f: 240, f2: 620, d: 0.24, vol: 0.07 });
}

export function land() {
  if (!ctx) return;
  tone({ type: 'sine', f: 105, f2: 38, d: 0.22, vol: 0.5 });
  noise({ type: 'lowpass', f: 1400, f2: 200, d: 0.14, vol: 0.28 });
  noise({ type: 'bandpass', f: 3200, q: 6, d: 0.05, vol: 0.1 });
}

// Two bikes rubbing. Fires every simulation tick while they touch, so it is rate-limited.
let lastBump = 0;
export function bump() {
  if (!ctx || ctx.currentTime - lastBump < 0.22) return;
  lastBump = ctx.currentTime;
  noise({ type: 'bandpass', f: rnd(1700, 2500), q: 7, d: 0.07, vol: 0.3 });
  tone({ type: 'square', f: rnd(170, 230), f2: 90, d: 0.09, vol: 0.14, lp: 1500 });
  tone({ type: 'sine', f: 90, f2: 50, d: 0.1, vol: 0.3 });
}

// Unstable after a bump: a short, low double buzz. Quiet, as it can come often.
export function unstable() {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const at of [0, 0.13]) {
    tone({ t: t + at, type: 'sawtooth', f: 132, f2: 120, d: 0.09, vol: 0.16, lp: 900 });
    tone({ t: t + at, type: 'square', f: 66, d: 0.09, vol: 0.1, lp: 600 });
  }
}

// Something rushes past: another bike, or a roadblock you only just missed.
export function whoosh(pan = 0, vol = 0.5) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const d = out(pan);
  noise({ t, type: 'bandpass', f: 2600, f2: 420, q: 1.1, a: 0.05, d: 0.3, vol: 0.34 * vol, dest: d });
  noise({ t, type: 'lowpass', f: 700, f2: 150, a: 0.04, d: 0.26, vol: 0.24 * vol, dest: d });
}

// A bike blows up. `laser` = cut down by a laser wall (electric), otherwise it hit a
// roadblock (metal). `mine` adds the sound of your own machine dying.
export function crash({ vol = 1, pan = 0, laser = false, mine = false } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const d = out(pan, 0.5);
  // The crack of the hit, the roar after it, and a thump you feel.
  noise({ t, type: 'highpass', f: 2200, d: 0.07, vol: 0.75 * vol, dest: d });
  noise({ t, type: 'lowpass', f: 4200, f2: 90, a: 0.004, d: 1.35, vol: 0.85 * vol, dest: d });
  noise({ t: t + 0.03, type: 'bandpass', f: 900, f2: 180, q: 0.8, d: 0.8, vol: 0.4 * vol, dest: d });
  tone({ t, type: 'sine', f: 125, f2: 26, d: 0.75, vol: 0.95 * vol, dest: d });
  tone({ t, type: 'triangle', f: 62, f2: 30, d: 0.5, vol: 0.5 * vol, dest: d });
  if (laser) {
    // Sizzle: a falling zap over a crackle of random pitches.
    tone({ t, type: 'sawtooth', f: 2400, f2: 70, d: 0.4, vol: 0.2 * vol, lp: 5000, dest: d });
    const o = tone({ t, type: 'square', f: 900, d: 0.34, vol: 0.12 * vol, lp: 4200, dest: d });
    for (let i = 1; i < 14; i++) o.frequency.setValueAtTime(rnd(250, 2600), t + i * 0.024);
    noise({ t: t + 0.05, type: 'highpass', f: 5000, d: 0.5, vol: 0.14 * vol, dest: d });
  } else {
    // Crunch: clashing metal tones.
    for (const f of [187, 263, 419, 577, 811]) {
      tone({ t, type: 'square', f: f * rnd(0.97, 1.03), f2: f * 0.7, d: rnd(0.16, 0.34), vol: 0.09 * vol, lp: 2600, dest: d });
    }
  }
  // Wreckage bouncing down the pipe.
  for (let i = 0; i < 8; i++) {
    const at = t + rnd(0.06, 0.9);
    const piece = out(clamp(pan + rnd(-0.7, 0.7), -1, 1), 0.3);
    noise({ t: at, type: 'bandpass', f: rnd(900, 5600), q: 16, d: rnd(0.04, 0.13), vol: 0.3 * vol, dest: piece });
  }
  if (mine) {
    // Your engine winding down to nothing.
    tone({ t: t + 0.05, type: 'sawtooth', f: 380, f2: 30, a: 0.02, d: 1.3, vol: 0.2, lp: 1100, dest: d });
    tone({ t: t + 0.05, type: 'square', f: 190, f2: 15, a: 0.02, d: 1.3, vol: 0.1, lp: 700, dest: d });
  }
}

// Results screen. kind: 'win' (took the pot), 'survive' (split it) or 'lose' (wrecked).
export function jingle(kind) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  const d = out(0, 0.55);
  const play = (notes, type, vol, lp) => {
    for (const [at, m, len] of notes) tone({ t: t + at, type, f: hz(m), d: len, vol, lp, dest: d });
  };
  if (kind === 'win') {
    const notes = [[0, 69, 0.2], [0.11, 73, 0.2], [0.22, 76, 0.2], [0.33, 81, 0.25], [0.5, 85, 0.25], [0.66, 88, 0.9]];
    play(notes, 'sawtooth', 0.085, 3600);
    play(notes.map(([at, m, len]) => [at, m + 12, len]), 'triangle', 0.06, 0);
    play([[0.66, 57, 1.1], [0.66, 64, 1.1], [0.66, 69, 1.1], [0.66, 73, 1.1]], 'sawtooth', 0.05, 2200);
    noise({ t: t + 0.66, type: 'highpass', f: 6000, d: 0.9, vol: 0.07, dest: d });
  } else if (kind === 'survive') {
    play([[0, 69, 0.2], [0.13, 72, 0.2], [0.26, 76, 0.25], [0.42, 81, 0.7]], 'sawtooth', 0.08, 3200);
    play([[0.42, 57, 0.8], [0.42, 64, 0.8]], 'triangle', 0.08, 0);
  } else {
    play([[0, 64, 0.3], [0.22, 60, 0.3], [0.44, 57, 0.4], [0.7, 52, 1.0]], 'sawtooth', 0.085, 1700);
    play([[0.7, 40, 1.1], [0.7, 45, 1.1]], 'triangle', 0.11, 0);
  }
}

// Credits landing in your balance.
export function coins(n = 6) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.9;
  for (let i = 0; i < n; i++) {
    tone({ t: t + i * 0.07, type: 'square', f: i % 2 ? 2637 : 2093, d: 0.07, vol: 0.045, lp: 6000 });
    tone({ t: t + i * 0.07, type: 'sine', f: i % 2 ? 2637 : 2093, d: 0.1, vol: 0.05 });
  }
}

// ---------- Engine ----------
// Two detuned saws and a sub an octave down, pushed through a little distortion and a
// filter that opens with the revs. A slow throb makes it lumpy at idle and smooth at
// speed. Over that: a turbine whine, wind, and an afterburner roar while boosting.
export function engineStart() {
  if (!ctx || engine) return;
  const t = ctx.currentTime;
  const osc = (type, vol, detune = 0) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type; o.detune.value = detune; o.frequency.value = 54;
    g.gain.value = vol;
    o.connect(g);
    o.start(t);
    return { o, g };
  };
  const a = osc('sawtooth', 0.5), b = osc('sawtooth', 0.4, 14), sub = osc('square', 0.34);
  const drive = ctx.createWaveShaper();
  const curve = new Float32Array(257);
  for (let i = 0; i < 257; i++) curve[i] = Math.tanh(((i - 128) / 128) * 2.6);
  drive.curve = curve;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 3.5;
  const amp = ctx.createGain();
  const throb = ctx.createOscillator();
  const throbDepth = ctx.createGain();
  throb.frequency.value = 13; throbDepth.gain.value = 0.5;
  throb.connect(throbDepth).connect(amp.gain);
  throb.start(t);
  a.g.connect(drive); b.g.connect(drive); sub.g.connect(drive);
  drive.connect(lp).connect(amp);

  const whine = osc('triangle', 0);
  whine.g.connect(amp);

  const loop = (type, f, q) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    const fl = ctx.createBiquadFilter();
    fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(fl).connect(g);
    src.start(t, Math.random());
    return { src, fl, g };
  };
  const wind = loop('bandpass', 700, 0.6);
  const roar = loop('lowpass', 420, 1.2);

  const level = ctx.createGain();
  level.gain.value = 0;
  amp.connect(level); wind.g.connect(level); roar.g.connect(level);
  level.connect(sfxBus);
  engine = { a, b, sub, whine, lp, throb, throbDepth, wind, roar, level, rev: 0, last: t };
}

// A blip of the throttle (used on the start line).
export function engineRev(amount = 60) {
  if (engine) engine.rev = Math.max(engine.rev, amount);
}

// Called every frame with the bike being heard. `level` is how loud: 1 for your own
// machine, less for one you are watching, 0 for silence.
export function engineSet({ speed = 48, boost = false, air = false, steer = 0, t = 99, countdown = false, level = 1 }) {
  if (!engine) return;
  const e = engine;
  const now = ctx.currentTime;
  const dt = Math.min(0.1, now - e.last);
  e.last = now;
  e.rev *= Math.exp(-dt * 3);

  let f, load;
  if (countdown) {
    f = 52 + e.rev;
    load = e.rev / 90;
  } else {
    const n = clamp((speed - 44) / 54, 0, 1.15);
    f = 78 + n * 90 + e.rev * 0.4;
    // Off the line: wind out through three gears, dropping the revs at each shift.
    if (t < 0.8) f *= 0.6 + 0.5 * (t / 0.8);
    else if (t < 1.8) f *= 0.72 + 0.36 * (t - 0.8);
    else if (t < 3.1) f *= 0.82 + 0.18 * ((t - 1.8) / 1.3);
    if (air) f *= 1.15; // the wheels spin free off the lip
    f += Math.min(9, Math.abs(steer) * 10);
    load = 0.4 + n * 0.5;
  }
  const set = (param, v, tc = 0.045) => param.setTargetAtTime(v, now, tc);
  set(e.a.o.frequency, f); set(e.b.o.frequency, f); set(e.sub.o.frequency, f / 2);
  set(e.whine.o.frequency, f * 6.03);
  set(e.whine.g.gain, countdown ? 0.01 : 0.02 + load * 0.035 + (boost ? 0.05 : 0), 0.1);
  set(e.throb.frequency, f / 4);
  set(e.throbDepth.gain, clamp(0.55 - load * 0.45, 0.1, 0.55), 0.1);
  set(e.lp.frequency, f * (2.6 + load * 4.5) * (boost ? 1.9 : 1), 0.08);
  const wind = countdown ? 0 : clamp((speed - 30) / 66, 0, 1) ** 2;
  set(e.wind.fl.frequency, 350 + speed * 20 + (air ? 500 : 0), 0.1);
  set(e.wind.g.gain, wind * 0.5, 0.12);
  set(e.roar.fl.frequency, boost ? 900 : 420, 0.1);
  set(e.roar.g.gain, boost ? 1.0 : 0, boost ? 0.04 : 0.25);
  set(e.level.gain, level * 0.15, 0.06);
}

// Slipstream: a rushing, rising hiss that follows the gain (0..1). One voice, kept
// running quietly once it has been needed, so it never clicks in or out.
let slip = null;
export function slipSet(amount) {
  if (!ctx || (!slip && amount < 0.02)) return;
  if (!slip) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    const fl = ctx.createBiquadFilter();
    fl.type = 'bandpass'; fl.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(fl).connect(g).connect(sfxBus);
    src.start();
    slip = { fl, g };
  }
  const now = ctx.currentTime;
  slip.g.gain.setTargetAtTime(0.32 * amount, now, 0.08);
  slip.fl.frequency.setTargetAtTime(900 + 3600 * amount, now, 0.08);
}

export function engineStop() {
  slipSet(0);
  if (!engine) return;
  const e = engine;
  engine = null;
  const now = ctx.currentTime;
  e.level.gain.setTargetAtTime(0, now, 0.06);
  setTimeout(() => {
    for (const n of [e.a.o, e.b.o, e.sub.o, e.whine.o, e.throb, e.wind.src, e.roar.src]) n.stop();
    e.level.disconnect();
  }, 500);
}

// ---------- Music ----------
// An original synthwave loop, written here as data and played by a step sequencer:
// drums, a pumping bass, an arpeggio, pads and a lead. Each track has its own key,
// tempo and chords. The game dims and opens it to match what is happening.

// Chords as [semitones from the key, minor?], one per bar.
const PROGS = {
  a: [[0, 1], [-4, 0], [3, 0], [-2, 0]],  // i  VI  III VII
  b: [[0, 1], [3, 0], [-2, 0], [5, 0]],   // i  III VII IV
  c: [[0, 1], [-2, 0], [-4, 0], [-2, 0]], // i  VII VI  VII
  d: [[0, 1], [5, 1], [-4, 0], [-5, 0]],  // i  iv  VI  V
  e: [[0, 1], [3, 0], [-2, 0], [5, 1]],   // i  III VII iv
};
// key = MIDI note of the bass root.
const SONGS = {
  orbital: { key: 45, bpm: 118, prog: 'a' },
  nebula: { key: 43, bpm: 106, prog: 'c' },
  coast: { key: 40, bpm: 112, prog: 'b' },
  city: { key: 42, bpm: 124, prog: 'e' },
  forge: { key: 38, bpm: 130, prog: 'd' },
};
// drums: 0 none, 1 light, 2 full. cutoff: how muffled the whole mix is.
const SCENES = {
  menu: { drums: 1, cutoff: 1700, vol: 0.85 },
  countdown: { drums: 0, cutoff: 800, vol: 0.8 },
  race: { drums: 2, cutoff: 17000, vol: 1 },
  wrecked: { drums: 2, cutoff: 360, vol: 0.8 },
  spectate: { drums: 2, cutoff: 3000, vol: 0.8 },
  results: { drums: 1, cutoff: 2400, vol: 0.85 },
};
// The lead's four-bar phrase: [step, length in steps, semitones above the chord root].
// 't' is the chord's third, so the same phrase fits major and minor chords.
const LEAD = [
  [[0, 6, 't'], [6, 2, 7], [8, 4, 12], [12, 4, 7]],
  [[0, 4, 7], [4, 4, 't'], [8, 8, 0]],
  [[0, 6, 't'], [6, 2, 7], [8, 4, 12], [12, 2, 't12'], [14, 2, 12]],
  [[0, 8, 7], [8, 4, 't'], [12, 4, 0]],
];
const BASS_FULL = [0, 0, 12, 0, 0, 12, 0, 12];
const BASS_LIGHT = [0, null, null, 0, 0, null, 12, null];
const MUSIC_VOL = 0.5;

const music = { scene: 'menu', song: SONGS.orbital, next: null, step: 0, at: 0, timer: 0 };
let musicBus = null, musicFilter = null, duck = null, echo = null;

function initMusic() {
  musicBus = ctx.createGain();
  musicBus.gain.value = musicOff ? 0 : MUSIC_VOL * SCENES[music.scene].vol;
  musicFilter = ctx.createBiquadFilter();
  musicFilter.type = 'lowpass';
  musicFilter.frequency.value = SCENES[music.scene].cutoff;
  musicFilter.Q.value = 0.8;
  musicFilter.connect(musicBus).connect(master);
  // Everything but the drums dips on each kick, which gives the mix its pump.
  duck = ctx.createGain();
  duck.connect(musicFilter);
  // A dotted echo for the arpeggio and lead.
  echo = ctx.createDelay(1);
  const feedback = ctx.createGain();
  const echoOut = ctx.createGain();
  feedback.gain.value = 0.36; echoOut.gain.value = 0.5;
  echo.connect(feedback).connect(echo);
  echo.connect(echoOut).connect(duck);
  const hallSend = ctx.createGain();
  hallSend.gain.value = 0.25;
  duck.connect(hallSend).connect(reverbIn);
  if (!musicOff) startMusic();
}

function startMusic() {
  if (music.timer) return;
  music.at = ctx.currentTime + 0.08;
  music.step = 0;
  music.timer = setInterval(pump, 30);
}

// Queue notes a little ahead of the audio clock, so timing never depends on frame rate.
function pump() {
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (music.at < now - 0.2) music.at = now + 0.05; // fell behind (tab was asleep)
  while (music.at < now + 0.14) {
    if (music.step % 16 === 0 && music.next) { music.song = music.next; music.next = null; }
    const stepLen = 15 / music.song.bpm;
    playStep(music.step, music.at, stepLen);
    music.at += stepLen;
    music.step++;
  }
}

function playStep(n, t, sl) {
  const { song } = music;
  const { drums } = SCENES[music.scene];
  const bar = n >> 4, st = n & 15;
  const [off, minor] = PROGS[song.prog][bar % 4];
  const root = song.key + off, third = minor ? 3 : 4;
  const section = (bar >> 3) % 4;
  echo.delayTime.setValueAtTime(sl * 3, t);

  // Drums
  const kick = drums === 2 ? st % 4 === 0 : drums === 1 && (st === 0 || st === 10);
  if (kick) {
    const v = drums === 2 ? 1 : 0.6;
    tone({ t, type: 'sine', f: 165, f2: 44, a: 0.002, d: 0.26, vol: 0.95 * v, dest: musicFilter });
    noise({ t, type: 'highpass', f: 3500, d: 0.015, vol: 0.2 * v, dest: musicFilter });
    duck.gain.setValueAtTime(0.42, t);
    duck.gain.linearRampToValueAtTime(1, t + sl * 2.6);
  }
  if (drums === 2) {
    const fill = bar % 8 === 7 && st >= 12;
    if (st === 4 || st === 12 || fill) {
      const v = fill && st !== 12 ? 0.5 + (st - 12) * 0.15 : 1;
      noise({ t, type: 'bandpass', f: 1900, q: 0.9, d: 0.17, vol: 0.42 * v, dest: musicFilter });
      noise({ t, type: 'highpass', f: 5200, d: 0.11, vol: 0.2 * v, dest: musicFilter });
      tone({ t, type: 'triangle', f: 210, f2: 150, d: 0.1, vol: 0.28 * v, dest: musicFilter });
    }
    const open = st % 4 === 2;
    noise({ t, type: 'highpass', f: 8500, d: open ? 0.09 : 0.03, vol: open ? 0.13 : st % 2 ? 0.035 : 0.07, dest: musicFilter });
    if (st === 0 && bar % 8 === 0) noise({ t, type: 'highpass', f: 6000, d: 1.4, vol: 0.12, dest: musicFilter });
  } else if (drums === 1 && st % 4 === 2) {
    noise({ t, type: 'highpass', f: 8500, d: 0.04, vol: 0.06, dest: musicFilter });
  }

  // Bass
  if (st % 2 === 0) {
    const oct = (drums === 2 ? BASS_FULL : BASS_LIGHT)[st / 2];
    if (oct !== null) {
      const f = hz(root - 12 + oct);
      const o = ctx.createOscillator(), o2 = ctx.createOscillator();
      const fl = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o2.type = 'square';
      o.frequency.value = f; o2.frequency.value = f / 2;
      fl.type = 'lowpass'; fl.Q.value = 5;
      fl.frequency.setValueAtTime(1500, t);
      fl.frequency.exponentialRampToValueAtTime(180, t + sl * 1.7);
      envelope(g.gain, t, 0.004, 0.36, sl * 1.8);
      o.connect(fl); o2.connect(fl); fl.connect(g).connect(duck);
      o.start(t); o2.start(t); o.stop(t + sl * 2); o2.stop(t + sl * 2);
    }
  }

  // Arpeggio: up through the chord and back, an octave higher in the last section.
  if (drums > 0 || st % 2 === 0) {
    const shape = [0, 7, 12, third + 12, 19, third + 12, 12, 7];
    const m = root + 24 + shape[st % 8] + (section === 3 ? 12 : 0);
    const o = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = hz(m);
    fl.type = 'lowpass'; fl.Q.value = 3;
    fl.frequency.setValueAtTime(3800, t);
    fl.frequency.exponentialRampToValueAtTime(700, t + sl * 0.9);
    envelope(g.gain, t, 0.003, st % 4 === 0 ? 0.075 : 0.05, sl * 0.95);
    o.connect(fl).connect(g);
    g.connect(duck); g.connect(echo);
    o.start(t); o.stop(t + sl * 1.1);
  }

  // Pad: the whole chord, held for the bar.
  if (st === 0) {
    const len = sl * 16;
    const g = ctx.createGain(), fl = ctx.createBiquadFilter();
    fl.type = 'lowpass'; fl.frequency.value = 1500;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.055, t + len * 0.3);
    g.gain.linearRampToValueAtTime(0.04, t + len * 0.9);
    g.gain.linearRampToValueAtTime(0.0001, t + len * 1.08);
    fl.connect(g).connect(duck);
    for (const iv of [0, third, 7, 12]) {
      for (const cents of [-9, 9]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz(root + 12 + iv);
        o.detune.value = cents;
        o.connect(fl);
        o.start(t); o.stop(t + len * 1.1);
      }
    }
  }

  // Lead: only at full tilt, and it sits out every other eight bars.
  if (drums === 2 && (section === 1 || section === 2)) {
    for (const [at, len, iv] of LEAD[bar % 4]) {
      if (at !== st) continue;
      const semis = iv === 't' ? third : iv === 't12' ? third + 12 : iv;
      const f = hz(root + 24 + semis);
      const d = sl * len * 0.95;
      const fl = ctx.createBiquadFilter(), g = ctx.createGain();
      fl.type = 'lowpass'; fl.Q.value = 2;
      fl.frequency.setValueAtTime(900, t);
      fl.frequency.linearRampToValueAtTime(3400, t + 0.06);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.085, t + 0.02);
      g.gain.setValueAtTime(0.085, t + d * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      const vib = ctx.createOscillator(), vibDepth = ctx.createGain();
      vib.frequency.value = 5.5; vibDepth.gain.value = f * 0.006;
      vib.connect(vibDepth);
      for (const cents of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents;
        vibDepth.connect(o.frequency);
        o.connect(fl);
        o.start(t); o.stop(t + d + 0.05);
      }
      vib.start(t); vib.stop(t + d + 0.05);
      fl.connect(g);
      g.connect(duck); g.connect(echo);
    }
  }
}

// What is happening in the game: one of the SCENES above.
export function musicScene(name) {
  if (!SCENES[name] || name === music.scene) return;
  const starting = name === 'race';
  music.scene = name;
  if (!ctx) return;
  const now = ctx.currentTime;
  const s = SCENES[name];
  musicFilter.frequency.cancelScheduledValues(now);
  musicFilter.frequency.setTargetAtTime(s.cutoff, now, starting ? 0.12 : 0.25);
  if (!musicOff) musicBus.gain.setTargetAtTime(MUSIC_VOL * s.vol, now, 0.2);
  // GO lands on the first beat of the tune.
  if (starting && music.timer) { music.step = 0; music.at = now + 0.03; }
}

// Which track's tune to play. Takes over at the next bar.
export function musicTheme(id) {
  const song = SONGS[id] || SONGS.orbital;
  if (song === music.song) { music.next = null; return; }
  music.next = song;
}

export function isMusicOn() { return !musicOff; }
export function toggleMusic() {
  musicOff = !musicOff;
  localStorage.setItem('lbr.music', musicOff ? '0' : '1');
  if (!ctx) return !musicOff;
  if (musicOff) {
    clearInterval(music.timer);
    music.timer = 0;
    musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  } else {
    musicBus.gain.setTargetAtTime(MUSIC_VOL * SCENES[music.scene].vol, ctx.currentTime, 0.05);
    startMusic();
  }
  return !musicOff;
}
