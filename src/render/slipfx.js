// What slipstream looks like. All of it grows with the gain, so the player can feel
// "near" from "close" without a meter:
//  - an arc of energy jumping between each slipstreaming bike and the wall it is riding,
//  - a glow on the bike in the wall's color,
//  - speed lines rushing past the camera for the bike on screen.
import * as THREE from 'three';
import { basisAt } from './world.js';
import { glowTexture } from './textures.js';

const ARCS = 8, ARC_PTS = 7, LINES = 30, SPARKS = 4;
const pos = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
const WHITE = new THREE.Color('#ffffff');
const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };

export class SlipFx {
  constructor(scene, camera) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.arcs = [];
    for (let i = 0; i < ARCS; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_PTS * 3), 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ ...additive }));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), ...additive }));
      line.frustumCulled = false;
      // Sparks riding the arc, so it reads as energy and not a thin wire.
      const sparks = [];
      for (let k = 0; k < SPARKS; k++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), ...additive }));
        sparks.push(sp);
        line.add(sp);
      }
      line.visible = glow.visible = false;
      this.group.add(line, glow);
      this.arcs.push({ line, glow, sparks });
    }
    // Speed lines live in front of the camera and stream toward it.
    // Each is a thin flat strip, so it has real width on a phone screen.
    const lp = new Float32Array(LINES * 12);
    const idx = [];
    for (let i = 0; i < LINES; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    this.lineGeo = new THREE.BufferGeometry();
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    this.lineGeo.setIndex(idx);
    this.lines = new THREE.Mesh(this.lineGeo, new THREE.MeshBasicMaterial({ ...additive, opacity: 0, side: THREE.DoubleSide, depthTest: false }));
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    camera.add(this.lines);
    this.streaks = [];
    for (let i = 0; i < LINES; i++) this.streaks.push(this.fresh({}, true));
    this.color = new THREE.Color();
  }

  // A speed line starts far ahead, off to one side, and rushes back past the camera.
  fresh(s, anywhere) {
    const ang = Math.random() * Math.PI * 2, rad = 1.1 + Math.random() * 2.4;
    s.x = Math.cos(ang) * rad * 1.5; s.y = Math.sin(ang) * rad;
    s.z = anywhere ? -2 - Math.random() * 30 : -32;
    s.len = 1.5 + Math.random() * 3;
    return s;
  }

  update(race, dt, view, followId) {
    let k = 0;
    let followed = 0;
    for (const bike of race.bikes) {
      if (bike.id === followId && bike.alive) { followed = bike.slip; this.color.set(race.bikes.find((o) => o.id === bike.wallOf)?.color || '#ffffff'); }
      if (!bike.alive || bike.slip < 0.03 || bike.wallOf === null || k >= ARCS) continue;
      const at = (view && view.get(bike.id)) || bike;
      const owner = race.bikes.find((o) => o.id === bike.wallOf);
      const arc = this.arcs[k++];
      // From the bike's flank to the wall beside it, a little above the deck.
      let up = basisAt(race.track, at.s, at.th, 0, pos, null);
      a.copy(pos).addScaledVector(n.set(up[0], up[1], up[2]), 0.7);
      up = basisAt(race.track, at.s, bike.wallX / race.R, 0, pos, null);
      b.copy(pos).addScaledVector(n.set(up[0], up[1], up[2]), 0.5 + Math.random() * 0.8);
      const arr = arc.line.geometry.attributes.position.array;
      const jitter = 0.12 + 0.3 * bike.slip;
      for (let i = 0; i < ARC_PTS; i++) {
        const u = i / (ARC_PTS - 1), j = i === 0 || i === ARC_PTS - 1 ? 0 : jitter;
        arr[i * 3] = a.x + (b.x - a.x) * u + (Math.random() - 0.5) * j;
        arr[i * 3 + 1] = a.y + (b.y - a.y) * u + (Math.random() - 0.5) * j;
        arr[i * 3 + 2] = a.z + (b.z - a.z) * u + (Math.random() - 0.5) * j;
      }
      arc.line.geometry.attributes.position.needsUpdate = true;
      arc.line.material.color.set(owner ? owner.color : '#ffffff');
      // The arc flickers; the closer to the wall, the more it holds.
      const lit = Math.random() < 0.35 + bike.slip * 0.65;
      arc.line.material.opacity = lit ? 0.35 + 0.65 * bike.slip : 0;
      arc.line.visible = true;
      arc.sparks.forEach((sp, q) => {
        const i = 1 + Math.floor(Math.random() * (ARC_PTS - 2));
        sp.position.set(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]);
        sp.material.color.copy(arc.line.material.color);
        sp.material.opacity = lit ? 0.5 + 0.5 * bike.slip : 0;
        sp.scale.setScalar(0.35 + 0.9 * bike.slip * Math.random());
      });
      arc.glow.position.copy(a);
      arc.glow.material.color.copy(arc.line.material.color);
      arc.glow.material.opacity = 0.12 + 0.4 * bike.slip;
      arc.glow.scale.setScalar(1.5 + 3 * bike.slip);
      arc.glow.visible = true;
    }
    for (; k < ARCS; k++) this.arcs[k].line.visible = this.arcs[k].glow.visible = false;

    // Speed lines for the bike on screen: more of them, faster and brighter with the gain.
    const mat = this.lines.material;
    mat.opacity += (followed * 0.42 - mat.opacity) * Math.min(1, dt * 6);
    this.lines.visible = mat.opacity > 0.02;
    if (!this.lines.visible) return;
    mat.color.copy(this.color).lerp(WHITE, 0.5);
    const lp = this.lineGeo.attributes.position.array;
    const speed = 50 + 90 * followed;
    for (let i = 0; i < LINES; i++) {
      const s = this.streaks[i];
      s.z += speed * dt;
      if (s.z > 1) this.fresh(s, false);
      const len = s.len * (0.6 + followed);
      // Width runs around the view's center, so every strip faces the camera.
      const r = Math.hypot(s.x, s.y) || 1, w = 0.006 + 0.01 * followed;
      const wx = (-s.y / r) * w, wy = (s.x / r) * w, o = i * 12;
      lp[o] = s.x - wx; lp[o + 1] = s.y - wy; lp[o + 2] = s.z;
      lp[o + 3] = s.x + wx; lp[o + 4] = s.y + wy; lp[o + 5] = s.z;
      lp[o + 6] = s.x - wx; lp[o + 7] = s.y - wy; lp[o + 8] = s.z - len;
      lp[o + 9] = s.x + wx; lp[o + 10] = s.y + wy; lp[o + 11] = s.z - len;
    }
    this.lineGeo.attributes.position.needsUpdate = true;
  }
}
