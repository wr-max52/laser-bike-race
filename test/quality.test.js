// What a slow device gives up, step by step (QUALITY.STEPS in config.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { QUALITY, LOOK } from '../src/config.js';
import { applyQuality } from '../src/render/quality.js';
import { LightRig, RIG } from '../src/render/lighting.js';
import { tooSmall } from '../src/render/detail.js';
import { Particles, TILE } from '../src/render/particles.js';

const rig = { setReflect: LightRig.prototype.setReflect };
const target = () => ({ samples: 4, thrown: 0, dispose() { this.thrown++; } });
const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 2000);
// Everything a step decides, read back from where it is used.
function seen(step, composer = { renderTarget1: target(), renderTarget2: target() }, phone = false) {
  applyQuality(step, { rig, composer, phone });
  const soft = new Particles(new THREE.Group(), 200);
  for (let i = 0; i < 100; i++) soft.put(Particles.smoke(soft.take(), '#888888', 0.5));
  const puffs = soft.used;
  for (let i = 0; i < 40; i++) { const p = soft.take(); p.tile = TILE.SHARD; p.solid = 1; soft.put(p); }
  return {
    lose: (0.5 * 720 * 0.5 * cam.projectionMatrix.elements[5]) / tooSmall(0.5, cam, 720),
    smooth: composer.renderTarget1.samples, smoke: puffs / 100, bits: soft.used - puffs,
    reflect: RIG.uRigReflect.value === 1, relief: RIG.uRigRelief.value === 1,
  };
}

test('forcing a step changes what it says it changes', () => {
  QUALITY.STEPS.forEach((step, i) => {
    const got = seen(i);
    assert.ok(Math.abs(got.lose - step.lose) < 1e-6);
    assert.equal(got.smooth, step.smooth);
    assert.ok(Math.abs(got.smoke - step.smoke) < 0.02);
    assert.equal(got.bits, 40, 'sparks and flying bits are never thinned');
    assert.equal(got.reflect, step.reflect);
    assert.equal(got.relief, step.relief);
  });
  seen(0);
});

test('every step gives up something more and nothing comes back', () => {
  const { STEPS, START, START_PHONE } = QUALITY;
  assert.equal(STEPS[0].lose, LOOK.DETAIL.PIXELS);
  for (let i = 1; i < STEPS.length; i++) {
    const a = STEPS[i - 1], b = STEPS[i];
    assert.notDeepEqual(a, b);
    assert.ok(b.lose >= a.lose && b.smooth <= a.smooth && b.smoke <= a.smoke && b.reflect <= a.reflect && b.relief <= a.relief);
  }
  assert.ok(STEPS[START] && STEPS[START_PHONE]);
});

test('the picture is only made again when its smoothing changes, and a phone never gets more than 2', () => {
  const composer = { renderTarget1: target(), renderTarget2: target() };
  seen(0, composer);
  assert.equal(composer.renderTarget1.thrown, 0);
  seen(1, composer); seen(2, composer);
  assert.equal(composer.renderTarget1.thrown, 1);
  assert.equal(seen(0, composer, true).smooth, 2);
  seen(0);
});
