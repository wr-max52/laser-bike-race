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

test('the Ember wall is fire: red and orange all along it, never white or blue', () => {
  const out = new THREE.Color(), seen = { r: 0, g: 0, b: 0 };
  for (const base of ['#00f0ff', '#39ff14', '#f2f2ff']) for (const top of [false, true]) {
    for (let s = 0; s < 60; s += 0.25) for (const t of [0, 0.37, 1.9, 4.2]) {
      TRAIL_STYLES.ember(out, new THREE.Color(base), s, t, top);
      // As it looks on screen, with its brightness taken out.
      out.getRGB(seen, THREE.SRGBColorSpace);
      const k = Math.max(seen.r, seen.g, seen.b), r = seen.r / k, g = seen.g / k, b = seen.b / k;
      const where = `${top ? 'top' : 'foot'} at ${s} m: ${r.toFixed(2)}, ${g.toFixed(2)}, ${b.toFixed(2)}`;
      assert.ok(r === 1 && g > b, `red leads, then green, then blue (${where})`);
      assert.ok(b < 0.25, `hardly any blue (${where})`);
      assert.ok(g < 0.75, `orange at the brightest, never yellow-white (${where})`);
    }
  }
});

// A wall's brightness as the eye weighs it: green counts most, blue least.
const luma = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

test('the Ember wall is never dimmer than a standard wall on a red bike', () => {
  // Red is the dimmest bike color, so it is the fair match for a wall of fire.
  const plain = luma(new THREE.Color('#ff2a3a')), out = new THREE.Color();
  for (const top of [false, true]) for (let s = 0; s < 60; s += 0.25) for (const t of [0, 0.37, 1.9, 4.2]) {
    TRAIL_STYLES.ember(out, new THREE.Color('#00f0ff'), s, t, top);
    assert.ok(luma(out) >= plain, `${top ? 'top' : 'foot'} at ${s} m: ${luma(out).toFixed(3)} against ${plain.toFixed(3)}`);
  }
});

test('a hop glows in the colors of the wall the bike wears', async () => {
  const { wallTint } = await import('../src/render/looks.js');
  const base = new THREE.Color('#00f0ff'), out = new THREE.Color(), seen = { r: 0, g: 0, b: 0 };
  // The standard wall: the bike's own color.
  assert.ok(wallTint(out, null, base, 3, 1).equals(base));
  for (let s = 0; s < 30; s += 0.5) {
    // Ember: fire, never the bike's cyan, and never past full strength.
    wallTint(out, TRAIL_STYLES.ember, base, s, 0.6);
    assert.ok(Math.max(out.r, out.g, out.b) <= 1 + 1e-9);
    out.getRGB(seen, THREE.SRGBColorSpace);
    assert.ok(seen.r > 0.999 && seen.b < 0.25, `Ember hop is fire at ${s} m`);
  }
});

test('embers are small, rise off the deck and burn out; a bump still throws full-size chips', async () => {
  const { Sparks } = await import('../src/render/sparks.js');
  const { FX, BUMP } = await import('../src/config.js');
  const at = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), back = new THREE.Vector3(0, 0, 1);
  const sparks = new Sparks(new THREE.Group());
  sparks.emit('bike', 1, at, up, back);
  const n = FX.SPARKS.RATE, sizes = [...sparks.grain.slice(0, n)].map((g) => g * FX.SPARKS.SIZE);
  assert.ok(Math.max(...sizes) <= FX.SPARKS.FIRE.SIZE[1] + 1e-6 && Math.max(...sizes) < FX.SPARKS.SIZE, 'every ember is smaller than a chip');
  assert.ok(Math.max(...sizes) > 1.5 * Math.min(...sizes), 'and they come in mixed sizes');
  const mean = () => { let y = 0; for (let i = 0; i < n; i++) y += sparks.pos[i * 3 + 1] / n; return y; };
  const from = mean();
  for (let i = 0; i < 15; i++) sparks.update(1 / 60);
  assert.ok(mean() > from + 0.4, `they rise (${from} to ${mean()})`);
  for (let i = 0; i < 60; i++) sparks.update(1 / 60);
  assert.equal(sparks.points.visible, false, 'all burnt out');
  const first = sparks.next;
  sparks.emit('rub', BUMP.SPARKS.COUNT, at, up, back, 0, 1, BUMP.SPARKS);
  assert.ok(sparks.grain[first] === 1 && sparks.soft[first] === 0);
});

test('TV static hooks into the wall shader of the three.js in use', async () => {
  const { addStatic } = await import('../src/render/static.js');
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  addStatic(material);
  const { basic } = THREE.ShaderLib;
  const shader = { uniforms: {}, vertexShader: basic.vertexShader, fragmentShader: basic.fragmentShader };
  material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes('vSpot = spot;') && shader.fragmentShader.includes('uStatic > 0.0'));
  assert.ok(shader.uniforms.uTime && TRAIL_STYLES.pulse.static, 'Pulse wears it');
});
