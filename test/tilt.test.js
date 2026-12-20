// Run with `npm test`. Rules that don't need a browser are checked here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tiltCurve } from '../src/input.js';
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
