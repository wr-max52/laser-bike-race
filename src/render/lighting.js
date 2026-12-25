// Light and reflections. Each circuit has a sun, a glow from the sky and from the ground,
// and a lamp that travels with the camera (the `light` row in THEMES).
//
// The track loops and corkscrews. The sun and the sky stay put in the world, matching the
// sky you see, so light sweeps over the deck and the bikes as the road turns over: that is
// most of what makes the picture feel solid. On its own it would leave a bike black at the
// top of a loop, so the lamp over the camera's shoulder fills in whatever is in view.
//
// The same light is offered twice: as three's own lights and `scene.environment`, for its
// standard materials, and as plain numbers (RIG) for our cheap ones (`litMaterial` in
// materials.js), which work it out per corner instead of per pixel.
import * as THREE from 'three';
import { LOOK } from '../config.js';

// The numbers, as shader uniforms. One set, shared by every cheap material on the main
// screen. (The turntable is a different canvas: it can't use the reflection in here.)
export const RIG = {
  uRigSun: { value: new THREE.Vector3(0, 1, 0) }, uRigSunCol: { value: new THREE.Color() },   // toward the sun, in the world
  uRigFill: { value: new THREE.Vector3(0, 1, 0) }, uRigFillCol: { value: new THREE.Color() },
  uRigSky: { value: new THREE.Color() }, uRigGround: { value: new THREE.Color() },
  uRigEnv: { value: null }, uRigEnvLod: { value: 5 }, uRigEnvPower: { value: 1 },
  uRigReflect: { value: 1 },   // 0 when the deck's reflections have been given up for speed
  uRigRelief: { value: 1 },    // and 0 when its bumps have
};

const quat = new THREE.Quaternion();
const fillAt = new THREE.Vector3(...LOOK.FILL_AT).normalize();

export class LightRig {
  // Lights are made once and only ever changed, never added or removed: every standard
  // material's shader is compiled for the number of lights there are.
  constructor(renderer, scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.target = null;
    this.sun = new THREE.DirectionalLight();
    this.fill = new THREE.DirectionalLight();
    this.sky = new THREE.HemisphereLight();
    // The lamp hangs on the camera.
    this.fill.position.copy(fillAt).multiplyScalar(10);
    camera.add(this.fill, this.fill.target);
    scene.add(this.sun, this.sun.target, this.sky);
  }

  // Change circuit. `sky` is the group from buildSky (or anything standing in for it).
  setTheme(theme, sky) {
    const l = (this.light = theme.light);
    // In the theme table a power of 1 lights a white wall that faces it to exactly white.
    // Three's lights need π times that.
    this.sun.position.set(...l.sun).normalize().multiplyScalar(100);
    this.sun.color.set(l.sunColor); this.sun.intensity = l.sunPower * Math.PI;
    this.fill.color.set(l.fillColor); this.fill.intensity = l.fillPower * Math.PI;
    this.sky.color.set(l.sky); this.sky.groundColor.set(l.ground); this.sky.intensity = l.ambient * Math.PI;
    RIG.uRigSun.value.copy(this.sun.position).normalize();
    RIG.uRigSunCol.value.set(l.sunColor).multiplyScalar(l.sunPower);
    RIG.uRigFillCol.value.set(l.fillColor).multiplyScalar(l.fillPower);
    RIG.uRigSky.value.set(l.sky).multiplyScalar(l.ambient);
    RIG.uRigGround.value.set(l.ground).multiplyScalar(l.ambient);
    this.reflect(sky, theme);
  }

  // Photograph the sky for everything to reflect. Call it again whenever the sky has been
  // rebuilt or redrawn. About as much work as one frame, so not something to do every frame.
  reflect(sky, theme) {
    const old = this.target, l = theme.light;
    this.target = photograph(this.pmrem, sky, theme.bg, l);
    this.scene.environment = this.target.texture;
    this.scene.environmentIntensity = l.reflect;
    RIG.uRigEnv.value = this.target.texture;
    RIG.uRigEnvLod.value = Math.max(0, this.target.texture.mipmaps.length - 1);
    RIG.uRigEnvPower.value = l.reflect;
    old?.dispose();
  }

  // Every frame, once the camera is where it will be: the lamp goes with it.
  update() {
    this.camera.getWorldQuaternion(quat);
    RIG.uRigFill.value.copy(fillAt).applyQuaternion(quat);
  }

  // Give up (or bring back) the sky's reflection in the deck, and the deck's bumps.
  setReflect(on, relief = on) { RIG.uRigReflect.value = on ? 1 : 0; RIG.uRigRelief.value = relief ? 1 : 0; }

  dispose() { this.target?.dispose(); this.pmrem.dispose(); this.scene.environment = null; }
}

// The sky on its own, as an environment map. The sun is put in far brighter than the
// painted one, so it shows as a hot glint in paint and chrome, and a band of light lies
// round the horizon: a night sky alone gives chrome nothing to shine with.
function photograph(pmrem, sky, bg, l) {
  const { sun, sunColor, sunPower, horizon } = l;
  const room = new THREE.Scene(), extras = [];
  room.background = new THREE.Color(bg);
  const add = (geo, color, gain) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
    m.renderOrder = 50;
    extras.push(m);
    room.add(m);
    return m;
  };
  const dir = new THREE.Vector3(...sun).normalize();
  add(new THREE.CircleGeometry(700 * Math.tan(LOOK.ENV.SUN_SIZE), 24), sunColor, LOOK.ENV.SUN_GAIN * sunPower).position.copy(dir).multiplyScalar(700);
  extras[0].lookAt(0, 0, 0);
  if (horizon) {
    // Brightest at the horizon and gone at its edges, or chrome would show it as a stripe.
    const tall = 700 * LOOK.ENV.HORIZON * 2, band = new THREE.CylinderGeometry(700, 700, tall, 32, 6, true), y = band.attributes.position;
    const fade = Array.from({ length: y.count }, (_, i) => (1 - Math.abs(y.getY(i)) / (tall / 2)) ** 1.5);
    band.setAttribute('color', new THREE.Float32BufferAttribute(fade.flatMap((v) => [v, v, v]), 3));
    add(band, horizon[0], horizon[1] * 1.25).material.vertexColors = true;
  }
  // And a soft light high up on either side, as over a car in a showroom, so that metal has
  // edges of light to show its shape with. Seen only in reflections.
  for (const side of [-1, 1]) {
    const m = add(new THREE.PlaneGeometry(700, 220), l.sky, LOOK.ENV.SOFTBOX);
    m.position.set(side * 430, 430, 0);
    m.up.set(0, 0, 1);
    m.lookAt(0, 0, 0);
  }
  const home = sky.parent, at = sky.position.clone();
  sky.position.set(0, 0, 0);
  room.add(sky);
  const target = pmrem.fromScene(room, 0, 1, 2000, { size: 256 });
  sky.position.copy(at);
  if (home) home.add(sky); else room.remove(sky);
  for (const m of extras) { m.geometry.dispose(); m.material.dispose(); }
  return target;
}

// A photographer's studio for the turntable: a dark room, a big soft light overhead, a tall
// strip each side and a low one behind. Returns the environment map; dispose() it if the
// renderer goes away.
export function studioEnvironment(renderer) {
  const room = new THREE.Scene(), made = [];
  room.background = new THREE.Color('#0a0b14');
  const card = (w, h, x, y, z, color, gain) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    made.push(m);
    room.add(m);
  };
  card(9, 5, 0, 8, 1, '#ffffff', 3.2);
  card(2, 9, -8, 2, 3, '#b8c8ff', 3);
  card(2, 9, 8, 2, 3, '#ffe6d0', 2.6);
  card(12, 1.6, 0, 1.5, -9, '#a8b0ff', 2.2);
  card(12, 1.2, 0, 0.6, 9, '#ffffff', 1);
  card(30, 30, 0, -5, 0.01, '#1a1c30', 1);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.02, 0.1, 100);
  pmrem.dispose();
  for (const m of made) { m.geometry.dispose(); m.material.dispose(); }
  return target;
}
