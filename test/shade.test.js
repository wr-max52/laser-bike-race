// The lean light has to go into three's own shaders, whatever version of three this is.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { leanLight } from '../src/render/shade.js';

test('the lean light takes the place of all of three\'s, and leaves the rest alone', () => {
  const shader = { fragmentShader: THREE.ShaderLib.physical.fragmentShader, vertexShader: THREE.ShaderLib.physical.vertexShader };
  leanLight(shader, { coat: 'myCoat', blur: 'myBlur' });
  const f = shader.fragmentShader;
  for (const gone of ['lights_physical_fragment', 'lights_fragment_begin', 'lights_fragment_maps', 'lights_fragment_end', 'aomap_fragment']) assert.ok(!f.includes(`#include <${gone}>`), gone);
  for (const kept of ['map_fragment', 'roughnessmap_fragment', 'normal_fragment_maps', 'opaque_fragment', 'fog_fragment']) assert.ok(f.includes(`#include <${kept}>`), kept);
  // The words handed in land where they belong, and nothing else is caught by the swap.
  assert.ok(f.includes('coat = myCoat,') && f.includes('myBlur + curve') && f.includes('#ifdef USE_CLEARCOAT'));
  const count = (word) => f.split('\n').filter((l) => l.trim().startsWith(word)).length;
  assert.equal(count('#if'), count('#endif'), 'every #if is closed');
  assert.ok(shader.vertexShader.includes('vAround ='));
  assert.throws(() => leanLight({ fragmentShader: 'void main() {}', vertexShader: '' }));
});
