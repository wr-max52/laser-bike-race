// Old TV static for a laser wall. A wall's own colors are set only every few meters, far
// too coarse for snow, so this adds it in the wall's shader, spot by spot: grains of
// snow, scan lines, rows torn sideways and a rolling bar. It comes in waves that run
// down the wall, with a cleaner picture between them. The wall's shape never moves, so
// what you see is still exactly what you can hit. Looks only.
//
// The wall's geometry needs a `spot` attribute: [meters along the wall, 0 at its foot to
// 1 at its top]. Returns the uniforms: set uStatic (0 off, 1 on) and uTime (seconds).
import { FX } from '../config.js';

export function addStatic(material, c = FX.STATIC) {
  const uniforms = { uStatic: { value: 0 }, uTime: { value: 0 }, uGrain: { value: 1 / c.GRAIN } };
  const f = (v) => v.toFixed(4);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec2 spot;\nvarying vec2 vSpot;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSpot = spot;');
    shader.fragmentShader = `
varying vec2 vSpot;
uniform float uStatic, uTime, uGrain;
float snow(vec3 p) { // a random number from 0 to 1 for each whole-number spot
  p = fract(mod(p, 1024.0) * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
  if (uStatic > 0.0) {
    float tick = floor(uTime * ${f(c.RATE)}), slow = floor(uTime * ${f(c.TEAR_RATE)});
    // Bad reception comes down the wall in waves.
    float wave = 0.5 + 0.5 * sin(vSpot.x * ${f(6.2832 / c.WAVE)} + uTime * ${f(c.WAVE_SPEED * 6.2832 / c.WAVE)}
      + 1.3 * sin(vSpot.x * 0.11 - uTime * 1.7));
    float bad = mix(${f(c.CALM)}, 1.0, smoothstep(0.35, 0.9, wave)) * uStatic;
    // Some rows of the picture slip sideways.
    float row = floor(vSpot.y * ${f(c.ROWS)});
    float torn = step(1.0 - ${f(c.TEAR)} * bad, snow(vec3(floor(row / 3.0), slow, floor(vSpot.x / 7.0))));
    float along = vSpot.x + torn * (snow(vec3(row, slow, 5.0)) - 0.5) * 4.0;
    // Snow: short dashes, reshuffled many times a second.
    float grain = snow(vec3(floor(along * uGrain), row, tick));
    float speck = step(1.0 - ${f(c.SNOW)} * bad, grain);
    float dark = step(grain, ${f(c.HOLES)} * bad);
    // The bar that rolls up a set that has lost its hold.
    float bar = smoothstep(0.16, 0.0, abs(fract(vSpot.y * 0.8 - uTime * ${f(c.ROLL)}) - 0.5)) * bad;
    float line = 0.5 + 0.5 * cos(vSpot.y * ${f(c.ROWS * 3.1416)});
    // The wall is far fainter at its foot than along its top edge, so snow there is lifted more.
    float lift = mix(${f(c.LIFT[0])}, ${f(c.LIFT[1])}, vSpot.y);
    vec3 own = diffuseColor.rgb;
    float grey = max(own.r, max(own.g, own.b));
    // Torn rows lose their color lock: red one side, blue the other.
    vec3 split = snow(vec3(row, slow, 9.0)) < 0.5 ? vec3(1.0, 0.25, 0.65) : vec3(0.25, 0.75, 1.0);
    own = mix(own, grey * split, torn * 0.65);
    own *= (1.0 - 0.35 * bad * line) * (1.0 - 0.55 * dark) * (1.0 + bar);
    own += mix(own, vec3(grey), 0.75) * speck * lift * (0.5 + 0.5 * snow(vec3(row, tick, floor(along * uGrain))));
    diffuseColor.rgb = own;
  }`);
  };
  return uniforms;
}
