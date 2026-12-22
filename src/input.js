// Three controls: left, right and jump.
//  - Jump: Space, or the jump bar along the bottom of a touch screen.
//  - Keyboard: A/D or arrow keys.
//  - Touch: hold the left or right half of the screen.
//  - Tilt (optional, phones): tip the phone like a steering wheel. Touch still works
//    while tilt is on and wins when both are used.
import { INPUT } from './config.js';

const keys = { left: false, right: false };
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

// ---------- Touch schemes ----------
// Two ways to steer by touch, chosen in settings:
//   sides   hold the left or right half of the screen (both sides = jump can be turned on)
//   finger  one finger slides left and right of where it landed; a double tap jumps
// The jump bar can be shown with either. Everything is remembered per scheme.
const flag = (key, fallback) => { const v = store && store.getItem(key); return v === null || v === undefined ? fallback : v === '1'; };
const controls = {
  scheme: store && store.getItem('lbr.scheme') === 'finger' ? 'finger' : 'sides',
  bothJump: flag('lbr.bothJump', false), // off until the player turns it on: a second thumb landing by accident was a jump
  jumpBtn: { sides: flag('lbr.jumpBtn.sides', true), finger: flag('lbr.jumpBtn.finger', false) },
};
export const touchScheme = () => controls.scheme;
export function setTouchScheme(s) { controls.scheme = s === 'finger' ? 'finger' : 'sides'; store?.setItem('lbr.scheme', controls.scheme); touch.clear(); }
export const bothSidesJump = () => controls.bothJump;
export function setBothSidesJump(on) { controls.bothJump = !!on; store?.setItem('lbr.bothJump', on ? '1' : '0'); }
export const jumpButton = () => controls.jumpBtn[controls.scheme];
export function setJumpButton(on) { controls.jumpBtn[controls.scheme] = !!on; store?.setItem(`lbr.jumpBtn.${controls.scheme}`, on ? '1' : '0'); }

// The touch rules on their own, with no browser in them, so they can be tested.
// `opts()` gives { scheme, bothJump, sens }. down() returns true when the touch is a jump.
export function createTouch(opts) {
  const fingers = new Map();   // pointer id -> { side } (sides) or { x0, x } (finger)
  let lastTap = null;          // { t, x } of the previous touch, for double taps
  return {
    clear() { fingers.clear(); lastTap = null; },
    down(id, x, t, width) {
      const o = opts();
      if (o.scheme === 'finger') {
        const dbl = lastTap && t - lastTap.t <= INPUT.DOUBLE_TAP && Math.abs(x - lastTap.x) <= INPUT.DOUBLE_TAP_PX;
        lastTap = dbl ? null : { t, x };   // a third quick tap starts a new pair
        fingers.clear();                    // one finger: the newest touch steers
        fingers.set(id, { x0: x, x });
        return !!dbl;
      }
      const side = x < width / 2 ? -1 : 1;
      // The second side going down while the first is held is the jump.
      let other = false;
      for (const f of fingers.values()) if (f.side === -side) other = true;
      fingers.set(id, { side });
      return o.bothJump && other;
    },
    move(id, x, width) {
      const f = fingers.get(id);
      if (!f) return;
      if (opts().scheme === 'finger') f.x = x; else f.side = x < width / 2 ? -1 : 1;
    },
    up(id) { fingers.delete(id); },
    held() { return fingers.size > 0; },
    // Sides: which halves are held. Both at once cancel out, so the bike runs straight.
    sides() {
      let left = false, right = false;
      for (const f of fingers.values()) { if (f.side < 0) left = true; else if (f.side > 0) right = true; }
      return { left, right };
    },
    // One finger: -1..1 from how far the finger has slid from where it landed.
    slide() {
      const o = opts();
      for (const f of fingers.values()) {
        if (f.x0 === undefined) continue;
        const full = INPUT.FINGER_FULL_LOW + (INPUT.FINGER_FULL_HIGH - INPUT.FINGER_FULL_LOW) * clamp01(o.sens);
        const d = f.x - f.x0, m = Math.abs(d);
        if (m < INPUT.FINGER_DEAD) return 0;
        return Math.sign(d) * Math.min(1, (m - INPUT.FINGER_DEAD) / (full - INPUT.FINGER_DEAD));
      }
      return 0;
    },
  };
}
const touch = createTouch(() => ({ scheme: controls.scheme, bothJump: controls.bothJump, sens: tiltSens }));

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
  addEventListener('blur', () => { keys.left = keys.right = false; touch.clear(); });
  // No long-press menus or text selection on phones.
  addEventListener('contextmenu', (e) => e.preventDefault());

  bindTouch(el);
}

// Touches on `el` steer (and may jump) by the chosen scheme. Used for the race
// screen and for the try-it pad in the settings menu.
export function bindTouch(el) {
  el.addEventListener('pointerdown', (e) => {
    // The jump bar owns its strip: a touch there hops and does not steer.
    const top = jumpZone ? jumpZone() : null;
    if (top !== null && e.clientY >= top) { jumpAt = performance.now(); return; }
    // The event's own time stamp is when the finger landed, even if the page was busy.
    if (touch.down(e.pointerId, e.clientX, (e.timeStamp || performance.now()) / 1000, innerWidth)) jumpAt = performance.now();
    el.setPointerCapture?.(e.pointerId);
    tapHandler?.();
  });
  el.addEventListener('pointermove', (e) => touch.move(e.pointerId, e.clientX, innerWidth));
  const up = (e) => touch.up(e.pointerId);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

// Where the jump bar starts, so touches on it can be told from steering.
export function setJumpZone(fn) { jumpZone = fn; }
// True while a jump press is waiting to be used. A press slightly early still
// counts for `buffer` seconds; usedJump() clears it once the hop has fired.
// The buffer runs from the first frame that sees the press, not from the press itself,
// so a press is never lost between two slow frames on a struggling phone.
let jumpSeen = -1, jumpSeenAt = 0;
export function jumpPressed(buffer) {
  if (jumpAt < 0) return false;
  if (jumpSeen !== jumpAt) { jumpSeen = jumpAt; jumpSeenAt = performance.now(); }
  return performance.now() - jumpSeenAt <= buffer * 1000;
}
export function usedJump() { jumpAt = -1; }

// Called on any press; used to switch who you spectate after a wreck.
export function onTap(fn) { tapHandler = fn; }

export function pressed() {
  const s = touch.sides();
  return { left: keys.left || s.left, right: keys.right || s.right };
}

// -1..1. A held side or key climbs to full lock; tilt gives anything in between.
let heldDir = 0, heldSince = 0;
export function steer() {
  const { left, right } = pressed();
  const dir = (right ? 1 : 0) - (left ? 1 : 0);
  if (dir !== heldDir) { heldDir = dir; heldSince = performance.now(); }
  if (left || right) return dir * pressCurve((performance.now() - heldSince) / 1000);
  // One finger on the glass steers by how far it has slid; it wins over tilt.
  if (controls.scheme === 'finger' && touch.held()) return touch.slide();
  return tiltSteer();
}
