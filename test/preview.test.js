// Run with `npm test`. Everything the shop sells has to be something the turntable can show.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SHOP } from '../src/config.js';
import { TRAIL_STYLES, FINISHES, WRECK_STYLES } from '../src/render/looks.js';

const tables = { trail: TRAIL_STYLES, finish: FINISHES, wreck: WRECK_STYLES };

test('every item in the shop has a look the preview can draw', () => {
  for (const it of SHOP) {
    const table = tables[it.kind];
    assert.ok(table, `${it.id}: the preview knows what a ${it.kind} is`);
    // The free item of each kind is the plain look, which needs no style of its own.
    assert.ok(it.price === 0 || table[it.look], `${it.id}: no ${it.kind} style called ${it.look}`);
  }
});

test('every wall style gives a color bright enough to see, all along the wall', () => {
  const base = new THREE.Color('#00f0ff'), out = new THREE.Color();
  for (const [name, style] of Object.entries(TRAIL_STYLES)) {
    if (!style) continue;
    for (let s = 0; s < 40; s += 0.5) for (const t of [0, 0.37, 1.9]) {
      style(out, base, s, t, true);
      assert.ok(Math.max(out.r, out.g, out.b) > 0.3, `${name} goes dark at ${s} m`);
    }
  }
});
