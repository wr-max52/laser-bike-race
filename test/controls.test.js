// Touch control schemes: sides (with both-sides jump) and one finger (double tap jump).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTouch, bothSidesJump, jumpButton, touchScheme } from '../src/input.js';
import { INPUT } from '../src/config.js';

const W = 400;

test('a new player starts with both-sides jump off and the jump bar on', () => {
  // Nothing is stored here, so these are the defaults a first visit gets.
  assert.equal(touchScheme(), 'sides');
  assert.equal(bothSidesJump(), false);
  assert.equal(jumpButton(), true, 'there is still a way to jump');
});
const make = (o) => createTouch(() => ({ scheme: 'sides', bothJump: true, sens: 0.5, ...o }));

test('sides: holding left then touching right gives one jump, and both held run straight', () => {
  const t = make();
  assert.equal(t.down(1, 50, 0, W), false, 'the first side only steers');
  assert.deepEqual(t.sides(), { left: true, right: false });
  assert.equal(t.down(2, 350, 0.4, W), true, 'the second side is the jump');
  assert.deepEqual(t.sides(), { left: true, right: true });
  t.up(2);
  assert.deepEqual(t.sides(), { left: true, right: false }, 'still steering left after the jump finger lifts');
  assert.equal(t.down(3, 60, 0.6, W), false, 'a second finger on the same side is not a jump');
});

test('sides: with both-sides jump off, the second side never jumps', () => {
  const t = make({ bothJump: false });
  t.down(1, 50, 0, W);
  assert.equal(t.down(2, 350, 0.2, W), false);
});

test('one finger: sliding right of the first touch steers right, up to full lock', () => {
  const t = make({ scheme: 'finger' });
  t.down(1, 200, 0, W);
  assert.equal(t.slide(), 0);
  t.move(1, 200 + INPUT.FINGER_DEAD - 1, W);
  assert.equal(t.slide(), 0, 'a tiny wobble does nothing');
  t.move(1, 230, W);
  assert.ok(t.slide() > 0 && t.slide() < 1);
  t.move(1, 600, W);
  assert.equal(t.slide(), 1);
  t.move(1, 100, W);
  assert.equal(t.slide(), -1);
  t.up(1);
  assert.equal(t.slide(), 0);
});

test('one finger: two taps inside the window give one jump, two outside it give none', () => {
  const t = make({ scheme: 'finger' });
  assert.equal(t.down(1, 200, 1.0, W), false); t.up(1);
  assert.equal(t.down(2, 210, 1.0 + INPUT.DOUBLE_TAP - 0.05, W), true); t.up(2);
  assert.equal(t.down(3, 205, 1.0 + INPUT.DOUBLE_TAP, W), false, 'a third quick tap is not a second jump'); t.up(3);
  const s = make({ scheme: 'finger' });
  assert.equal(s.down(1, 200, 5, W), false); s.up(1);
  assert.equal(s.down(2, 200, 5 + INPUT.DOUBLE_TAP + 0.05, W), false);
  const far = make({ scheme: 'finger' });
  far.down(1, 40, 9, W); far.up(1);
  assert.equal(far.down(2, 40 + INPUT.DOUBLE_TAP_PX + 20, 9.1, W), false, 'two taps far apart are two touches');
});

test('one finger: higher sensitivity needs a shorter slide', () => {
  const lo = make({ scheme: 'finger', sens: 0 }), hi = make({ scheme: 'finger', sens: 1 });
  lo.down(1, 100, 0, W); hi.down(1, 100, 0, W);
  lo.move(1, 150, W); hi.move(1, 150, W);
  assert.ok(hi.slide() > lo.slide());
  assert.equal(hi.slide(), 1);
});
