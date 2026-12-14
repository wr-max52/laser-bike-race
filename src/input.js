// Two controls only: left and right.
//  - Keyboard: A/D or arrow keys.
//  - Touch: hold the left or right half of the screen.
//  - Tilt (optional, phones): tip the phone like a steering wheel. Touch still works
//    while tilt is on and wins when both are used.
const keys = { left: false, right: false };
const pointers = new Map();
let tapHandler = null;

// ---------- Tilt ----------
const TILT_DEAD = 0.04;  // ignore tiny wobbles (about 2°)
const TILT_FULL = 0.32;  // full lock at about 19° of tilt
let tiltOn = false;
let tiltRaw = null;      // -1..1, sin of how far the screen is rolled left/right
let tiltNeutral = null;  // reading taken as "straight" (set when tilt starts / a race starts)
let listening = false;

export const tiltSupported = () =>
  typeof window.DeviceOrientationEvent !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const tiltWanted = () => localStorage.getItem('lbr.tilt') === '1';
export const tiltActive = () => tiltOn;

function screenRight() {
  const a = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
  const ang = ((a % 360) + 360) % 360;
  if (ang === 90) return [0, -1, 0];
  if (ang === 270) return [0, 1, 0];
  if (ang === 180) return [-1, 0, 0];
  return [1, 0, 0];
}

function onOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180;
  // "Up" in the phone's own axes. Its sideways part along the screen is how far the
  // phone is rolled, whatever angle it is held at.
  const up = [-Math.sin(g) * Math.cos(b), Math.sin(b), Math.cos(g) * Math.cos(b)];
  const r = screenRight();
  tiltRaw = -(up[0] * r[0] + up[1] * r[1] + up[2] * r[2]);
  if (tiltNeutral === null) tiltNeutral = tiltRaw;
}

// Must be called from a tap (iPhone asks for motion permission then).
export async function enableTilt() {
  try {
    const DOE = window.DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === 'function') {
      const res = await DOE.requestPermission();
      if (res !== 'granted') return false;
    }
  } catch {
    return false;
  }
  if (!listening) { addEventListener('deviceorientation', onOrientation); listening = true; }
  tiltOn = true;
  tiltNeutral = null;
  localStorage.setItem('lbr.tilt', '1');
  return true;
}

export function disableTilt() {
  tiltOn = false;
  localStorage.setItem('lbr.tilt', '0');
}

// Treat however the phone is held right now as "straight".
export function recenterTilt() { tiltNeutral = tiltRaw; }

function tiltSteer() {
  if (!tiltOn || tiltRaw === null || tiltNeutral === null) return 0;
  const d = tiltRaw - tiltNeutral;
  const m = Math.abs(d);
  if (m < TILT_DEAD) return 0;
  return Math.sign(d) * Math.min(1, (m - TILT_DEAD) / (TILT_FULL - TILT_DEAD));
}

// ---------- Keys and touch ----------
export function initInput(el) {
  addEventListener('keydown', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { keys.left = true; tapHandler?.(); }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') { keys.right = true; tapHandler?.(); }
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  });
  addEventListener('blur', () => { keys.left = keys.right = false; pointers.clear(); });
  // No long-press menus or text selection on phones.
  addEventListener('contextmenu', (e) => e.preventDefault());

  const side = (e) => (e.clientX < innerWidth / 2 ? -1 : 1);
  el.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, side(e));
    el.setPointerCapture?.(e.pointerId);
    tapHandler?.();
  });
  el.addEventListener('pointermove', (e) => { if (pointers.has(e.pointerId)) pointers.set(e.pointerId, side(e)); });
  const up = (e) => pointers.delete(e.pointerId);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

// Called on any press; used to switch who you spectate after a wreck.
export function onTap(fn) { tapHandler = fn; }

export function pressed() {
  let l = keys.left, r = keys.right;
  for (const s of pointers.values()) { if (s < 0) l = true; else r = true; }
  return { left: l, right: r };
}

// -1..1. Buttons give full lock; tilt gives anything in between.
export function steer() {
  const { left, right } = pressed();
  if (left || right) return (right ? 1 : 0) - (left ? 1 : 0);
  return tiltSteer();
}
