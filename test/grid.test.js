import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/sim/race.js';
import { RACE } from '../src/config.js';

// Setting up a race builds its whole track, so one batch of grids serves every test here.
const racers = () => [0, 1, 2, 3, 4].map((id) => ({ id }));
const grid = (seed) => createRace({ seed, racers: racers() }).bikes.map((b) => +b.th.toFixed(3));
const SEEDS = Array.from({ length: 60 }, (_, i) => (i + 1) * 7919);
const grids = SEEDS.map(grid);

test('the first racer (the player) starts in every spot sooner or later', () => {
  assert.equal(new Set(grids.map((g) => g[0])).size, 5);
});

test('every spot on the grid is filled exactly once', () => {
  const s = RACE.GRID_SPREAD;
  const want = [-s, -s / 2, 0, s / 2, s].map((th) => +th.toFixed(3));
  for (const g of grids) assert.deepEqual([...g].sort((a, b) => a - b), want);
});

test('the same seed gives the same grid', () => {
  for (let i = 0; i < 3; i++) assert.deepEqual(grid(SEEDS[i]), grids[i]);
});
