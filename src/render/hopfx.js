// What a hop looks like: a burst ring on the deck at launch, a thruster jet under the
// bike while it is in the air, and a wider ring with a flash where it lands.
// Everything is made once and reused, so a hop costs nothing to start.
import * as THREE from 'three';
import { basisAt } from './world.js';
import { glowTexture } from './textures.js';
import { wallTint } from './looks.js';

const RINGS = 10;
const JETS = 8;
const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), up = new THREE.Vector3();
const tint = new THREE.Color(), base = new THREE.Color();
const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };

export class HopFx {
  // `styleOf(id)` gives the wall style a bike wears (src/render/looks.js), so its hop
  // glows in its wall's colors: fire for Ember, a shifting rainbow for Prism.
  constructor(scene, styleOf = () => null) {
    this.styleOf = styleOf;
    this.group = new THREE.Group();
    scene.add(this.group);
    const ringGeo = new THREE.TorusGeometry(1, 0.07, 4, 24).rotateX(Math.PI / 2);
    this.rings = [];
    for (let i = 0; i < RINGS; i++) {
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ ...additive }));
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), ...additive }));
      ring.add(flash);
      ring.visible = false;
      ring.frustumCulled = false;
      this.group.add(ring);
      this.rings.push({ ring, flash, life: 1, len: 1, grow: 1 });
    }
    // A cone of light from the bike down to the deck, in the bike's color.
    const jetGeo = new THREE.CylinderGeometry(0.34, 0.05, 1, 6, 1, true).translate(0, -0.5, 0);
    this.jets = [];
    for (let i = 0; i < JETS; i++) {
      const jet = new THREE.Mesh(jetGeo, new THREE.MeshBasicMaterial({ ...additive, side: THREE.DoubleSide }));
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), ...additive }));
      core.scale.set(1.6, 1.6, 1);
      jet.add(core);
      jet.visible = false;
      this.group.add(jet);
      this.jets.push(jet);
    }
    this.next = 0;
  }

  // The color of a bike's wall right now, at `s` along the track.
  tint(race, b, s) {
    return wallTint(tint, this.styleOf(b.id), base.set(b.color), s, race.t);
  }

  burst(race, b, { size, len, flash }) {
    if (!b) return;
    const r = this.rings[this.next++ % RINGS];
    const n = basisAt(race.track, b.s, b.th, b.h, pos, quat);
    r.ring.position.copy(pos).addScaledVector(up.set(n[0], n[1], n[2]), 0.12);
    r.ring.quaternion.copy(quat);
    r.ring.material.color.copy(this.tint(race, b, b.s));
    r.flash.material.color.set(flash || r.ring.material.color);
    r.life = 0; r.len = len; r.grow = size;
    r.ring.visible = true;
  }
  launch(race, b) { this.burst(race, b, { size: 3.2, len: 0.35, flash: null }); }
  land(race, b) { this.burst(race, b, { size: 5, len: 0.45, flash: '#ffffff' }); }

  update(race, dt, view) {
    for (const r of this.rings) {
      if (!r.ring.visible) continue;
      r.life += dt;
      const k = r.life / r.len;
      if (k >= 1) { r.ring.visible = false; continue; }
      const s = 0.6 + r.grow * (1 - (1 - k) ** 2);
      r.ring.scale.set(s, 1, s);
      r.ring.material.opacity = 1 - k;
      r.flash.scale.setScalar((2.5 + 4 * k) / s);
      r.flash.material.opacity = (1 - k) ** 2 * 0.9;
    }
    let j = 0;
    for (const b of race.bikes) {
      if (!b.alive || !b.air || b.lip || j >= JETS) continue;
      const at = (view && view.get(b.id)) || b;
      const hop = at.hop || 0;
      if (hop < 0.05) continue;
      const jet = this.jets[j++];
      const n = basisAt(race.track, at.s, at.th, at.h, pos, quat);
      jet.position.copy(pos).addScaledVector(up.set(n[0], n[1], n[2]), hop + 0.25);
      jet.quaternion.copy(quat);
      jet.scale.set(1, hop + 0.2, 1);
      jet.material.color.copy(this.tint(race, b, at.s));
      jet.material.opacity = 0.55 + Math.random() * 0.25;
      jet.children[0].material.color.copy(jet.material.color);
      jet.children[0].scale.set(1.6, 1.6 / (hop + 0.2), 1);
      jet.visible = true;
    }
    for (; j < JETS; j++) this.jets[j].visible = false;
  }
}
