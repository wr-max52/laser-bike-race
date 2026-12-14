// Tiny synth sound effects with WebAudio; no audio files needed.
let ctx = null;
let master = null;
let engine = null;
let muted = localStorage.getItem('lbr.muted') === '1';

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
}

export function isMuted() { return muted; }
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('lbr.muted', muted ? '1' : '0');
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function beep(freq, dur = 0.12, type = 'square', vol = 0.25) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g).connect(master);
  o.start();
  o.stop(ctx.currentTime + dur);
}

export function sweep(from, to, dur = 0.3, vol = 0.2) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(from, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur);
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g).connect(master);
  o.start();
  o.stop(ctx.currentTime + dur);
}

export function boom(vol = 0.6) {
  if (!ctx) return;
  const len = ctx.sampleRate * 0.9;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(lp).connect(g).connect(master);
  src.start();
}

// Continuous engine hum whose pitch follows speed.
export function engineStart() {
  if (!ctx || engine) return;
  const o = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = 'sawtooth'; o2.type = 'square';
  lp.type = 'lowpass'; lp.frequency.value = 600;
  g.gain.value = 0.06;
  o.connect(lp); o2.connect(lp); lp.connect(g).connect(master);
  o.start(); o2.start();
  engine = { o, o2, lp, g };
}

export function engineSet(speed, boosting) {
  if (!engine) return;
  const f = 40 + speed * 1.4;
  engine.o.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
  engine.o2.frequency.setTargetAtTime(f * 0.5, ctx.currentTime, 0.05);
  engine.lp.frequency.setTargetAtTime(boosting ? 1600 : 600, ctx.currentTime, 0.1);
}

export function engineStop() {
  if (!engine) return;
  engine.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  const e = engine;
  setTimeout(() => { e.o.stop(); e.o2.stop(); }, 300);
  engine = null;
}
