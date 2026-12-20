// Three controls: left, right and jump.
//  - Jump: Space, or the jump bar along the bottom of a touch screen.
//  - Keyboard: A/D or arrow keys.
//  - Touch: hold the left or right half of the screen.
//  - Tilt (optional, phones): tip the phone like a steering wheel. Touch still works
//    while tilt is on and wins when both are used.
import { INPUT } from './config.js';

const keys = { left: false, right: false };
const pointers = new Map();
let tapHandler = null;
let jumpAt = -1;          // when jump was last pressed (ms), or -1 once it has been used
let jumpZone = null;      // () => top edge (px) of the jump bar, or null when it isn't showing

// ---------- Tilt ----------
const store = typeof localStorage === 'undefined' ? null : localStorage;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
// 0 (needs a big tilt) to 1 (a small tilt gives full lock). Set in the settings menu.
let tiltSens = (() => {
  const v = store && store.getItem('lbr.tiltSens');
  return v === null || v === undefined || !Number.isFinite(Number(v)) ? INPUT.TILT_SENS_DEFAULT : clamp01(Number(v));
})();
export const tiltSensitivity = () => tiltSens;
export function setTiltSensitivity(v) {
  tiltSens = clamp01(Number(v) || 0);
  store?.setItem('lbr.tiltSens', String(tiltSens));
}

// How hard a tilt steers, -1..1. `d` is the roll away from "straight" (a sine);
// `sens` is the slider, which moves the point of full lock.
export function tiltCurve(d, sens = tiltSens) {
  const full = INPUT.TILT_FULL_LOW + (INPUT.TILT_FULL_HIGH - INPUT.TILT_FULL_LOW) * clamp01(sens);
  const m = Math.abs(d);
  if (m < INPUT.TILT_DEAD) return 0;
  return Math.sign(d) * Math.min(1, (m - INPUT.TILT_DEAD) / (full - INPUT.TILT_DEAD));
}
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
  return tiltCurve(tiltRaw - tiltNeutral);
}

// How hard a held side or key steers, 0..1, after `held` seconds. Low sensitivity eases
// in, so a quick tap is a small correction; high sensitivity is full lock at once.
export function pressCurve(held, sens = tiltSens) {
  const ramp = INPUT.PRESS_RAMP_LOW * (1 - clamp01(sens));
  if (ramp <= 0 || held >= ramp) return 1;
  return INPUT.PRESS_START + (1 - INPUT.PRESS_START) * Math.max(0, held) / ramp;
}

// ---------- Keys and touch ----------
export function initInput(el) {
  addEventListener('keydown', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { keys.left = true; tapHandler?.(); }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') { keys.right = true; tapHandler?.(); }
    if (e.code === 'Space') { if (!e.repeat) { jumpAt = performance.now(); tapHandler?.(); } e.preventDefault(); }
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  });
  addEventListener('blur', () => { keys.left = keys.right = false; pointers.clear(); });
  // No long-press menus or text selection on phones.
  addEventListener('contextmenu', (e) => e.preventDefault());

  bindTouch(el);
}

// Holding the left or right half of `el`'s screen area steers. Used for the race
// screen and for the try-it pad in the settings menu.
export function bindTouch(el) {
  const side = (e) => (e.clientX < innerWidth / 2 ? -1 : 1);
  el.addEventListener('pointerdown', (e) => {
    // The jump bar owns its strip: a touch there hops and does not steer.
    const top = jumpZone ? jumpZone() : null;
    if (top !== null && e.clientY >= top) { jumpAt = performance.now(); return; }
    pointers.set(e.pointerId, side(e));
    el.setPointerCapture?.(e.pointerId);
    tapHandler?.();
  });
  el.addEventListener('pointermove', (e) => { if (pointers.has(e.pointerId)) pointers.set(e.pointerId, side(e)); });
  const up = (e) => pointers.delete(e.pointerId);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

// Where the jump bar starts, so touches on it can be told from steering.
export function setJumpZone(fn) { jumpZone = fn; }
// True while a jump press is waiting to be used. A press slightly early still
// counts for `buffer` seconds; usedJump() clears it once the hop has fired.
export function jumpPressed(buffer) { return jumpAt >= 0 && performance.now() - jumpAt <= buffer * 1000; }
export function usedJump() { jumpAt = -1; }

// Called on any press; used to switch who you spectate after a wreck.
export function onTap(fn) { tapHandler = fn; }

export function pressed() {
  let l = keys.left, r = keys.right;
  for (const s of pointers.values()) { if (s < 0) l = true; else r = true; }
  return { left: l, right: r };
}

// -1..1. A held side or key climbs to full lock; tilt gives anything in between.
let heldDir = 0, heldSince = 0;
export function steer() {
  const { left, right } = pressed();
  const dir = (right ? 1 : 0) - (left ? 1 : 0);
  if (dir !== heldDir) { heldDir = dir; heldSince = performance.now(); }
  if (left || right) return dir * pressCurve((performance.now() - heldSince) / 1000);
  return tiltSteer();
}
