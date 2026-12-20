// Run with `npm test`. Rules that don't need a browser are checked here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tiltCurve, pressCurve } from '../src/input.js';
import { INPUT } from '../src/config.js';

const roll = (deg) => Math.sin((deg * Math.PI) / 180);

test('a 10 degree roll is full lock with sensitivity high, and less than full with it low', () => {
  assert.equal(tiltCurve(roll(10), 1), 1);
  assert.equal(tiltCurve(roll(-10), 1), -1);
  const low = tiltCurve(roll(10), 0);
  assert.ok(low > 0 && low < 1, `low sensitivity gave ${low}`);
});

test('the default sensitivity reaches full lock at about 10 degrees', () => {
  assert.ok(tiltCurve(roll(9), INPUT.TILT_SENS_DEFAULT) < 1);
  assert.equal(tiltCurve(roll(10.5), INPUT.TILT_SENS_DEFAULT), 1);
});

test('tiny wobbles do not steer at any sensitivity', () => {
  for (const s of [0, 0.5, 1]) assert.equal(tiltCurve(roll(1.5), s), 0);
});

test('a held side eases in at low sensitivity and is full lock at once at high', () => {
  assert.equal(pressCurve(0, 1), 1);
  assert.equal(pressCurve(0, 0), INPUT.PRESS_START);
  const mid = pressCurve(INPUT.PRESS_RAMP_LOW / 2, 0);
  assert.ok(mid > INPUT.PRESS_START && mid < 1, `halfway gave ${mid}`);
  assert.equal(pressCurve(INPUT.PRESS_RAMP_LOW, 0), 1);
  // Higher sensitivity always steers at least as hard for the same hold.
  for (const t of [0, 0.05, 0.1, 0.2]) assert.ok(pressCurve(t, 0.8) >= pressCurve(t, 0.2));
});
