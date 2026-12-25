// Running out of credits must never leave the player without a way to race.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mainButton } from '../src/sim/economy.js';

test('under the bet the main button refills; at or above it, it races', () => {
  assert.equal(mainButton(999, 1000).action, 'refill');
  assert.equal(mainButton(0, 1000).action, 'refill');
  assert.equal(mainButton(1000, 1000).action, 'race');
  assert.equal(mainButton(25000, 1000).action, 'race');
});

test('short of the mayhem bet only, the player is offered the standard bet and no free credits', () => {
  assert.equal(mainButton(9999, 10000).action, 'lower');
  assert.equal(mainButton(1000, 10000).action, 'lower');
  assert.equal(mainButton(999, 10000).action, 'refill');
  assert.equal(mainButton(10000, 10000).action, 'race');
});
