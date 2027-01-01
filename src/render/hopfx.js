// What a hop looks like: a burst ring on the deck and a kick of vapor at launch, a thruster
// jet under the bike while it is in the air, and a wider ring with dust and a flash where it
// lands. Everything is made once and reused, so a hop costs nothing to start.
import * as THREE from 'three';
import { FX } from '../config.js';
import { basisAt } from './world.js';
import { wallTint } from './looks.js';
import { Particles } from './particles.js';
import { Rings } from './rings.js';
import { makeJet } from './jet.js';
import { feel } from './camera.js';

const JETS = 8;
const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), up = new THREE.Vector3(), across = new THREE.Vector3(), along = new THREE.Vector3();
const tint = new THREE.Color(), base = new THREE.Color(), WHITE = new THREE.Color('#ffffff');
const DOWN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
const LAUNCH = { size: 3.2, len: 0.38, flash: false, puffs: 7 }, LAND = { size: 5, len: 0.5, flash: true, puffs: 11 };

export class HopFx {
  // `styleOf(id)` gives the wall style a bike wears (src/render/looks.js), so its hop
  // glows in its wall's colors: fire for Ember, a shifting rainbow for Prism.
  constructor(scene, styleOf = () => null) {
    this.styleOf = styleOf;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.soft = Particles.of(scene);
    this.rings = Rings.of(scene);
    this.jets = [];
    for (let i = 0; i < JETS; i++) {
      const jet = makeJet([[0, 0, 0]], '#ffffff', FX.JET.HOP_WIDE);
      jet.visible = false;
      this.group.add(jet);
      this.jets.push(jet);
    }
  }

  // The color of a bike's wall right now, at `s` along the track.
  tint(race, b, s) {
    return wallTint(tint, this.styleOf(b.id), base.set(b.color), s, race.t);
  }

  burst(race, b, look) {
    const n = basisAt(race.track, b.s, b.th, b.h, pos, quat);
    up.set(n[0], n[1], n[2]);
    this.puff(this.tint(race, b, b.s), b, look);
  }
  // The burst itself, at `pos` on ground whose up is `up`, turned like a bike there (`quat`).
  puff(color, b, { size, len, flash, puffs }) {
    across.set(1, 0, 0).applyQuaternion(quat); along.set(0, 0, -1).applyQuaternion(quat);
    this.rings.add(pos, quat, color, { r0: 0.5, r1: size, life: len, gain: 1.5, white: flash ? 0.8 : 0.4, th: b.th || 0 });
    let p = this.soft.take();
    p.x = pos.x + up.x * 0.3; p.y = pos.y + up.y * 0.3; p.z = pos.z + up.z * 0.3;
    p.r0 = 1.1; p.r1 = 2.2; p.life = 0.22;
    this.soft.put(Particles.paint(p, flash ? WHITE : color, 0.9, color, 0.3));
    // Vapor squeezed out flat along the deck, carried on a little the way the bike goes.
    for (let i = 0; i < puffs; i++) {
      const a = (i / puffs) * Math.PI * 2 + Math.random() * 0.5, out = (4 + Math.random() * 4) * size * 0.2, on = b.v * 0.35, x = Math.cos(a), z = Math.sin(a);
      p = this.soft.take();
      p.x = pos.x + across.x * x * 0.5 + along.x * z * 0.5; p.y = pos.y + across.y * x * 0.5 + along.y * z * 0.5; p.z = pos.z + across.z * x * 0.5 + along.z * z * 0.5;
      p.vx = across.x * x * out + along.x * (z * out + on) + up.x * 1.2; p.vy = across.y * x * out + along.y * (z * out + on) + up.y * 1.2; p.vz = across.z * x * out + along.z * (z * out + on) + up.z * 1.2;
      p.up = up; p.across = across; p.height = 0; p.fall = 0.6;
      p.life = 0.35 + Math.random() * 0.3; p.r0 = 0.22; p.r1 = 0.75 + Math.random() * 0.4;
      p.drag = 3.5; p.spin = (Math.random() - 0.5) * 3; p.turn = Math.random() * 6; p.eat = 0.55;
      this.soft.put(Particles.smoke(p, '#b9bccb', 0.28));
    }
  }
  launch(race, b) { if (b) this.burst(race, b, LAUNCH); }
  land(race, b) {
    if (!b) return;
    this.burst(race, b, LAND);
    feel('land', pos, 1); // the chase camera dips if it is following this one
  }

  // The same on flat ground (Open Street): `b` is a bike at (x, z) heading `a`, in `color`.
  // `landed` is false for the launch.
  flat(b, color, landed) {
    pos.set(b.x, 0, b.z); up.set(0, 1, 0); quat.setFromAxisAngle(up, -b.a - Math.PI / 2);
    this.puff(base.set(color), b, landed ? LAND : LAUNCH);
    if (landed) feel('land', pos, 1);
  }
  // And the thruster under each bike in the air there: `each(b)` gives where it is drawn.
  flatJets(bikes, each, colorOf) {
    let j = 0;
    for (const b of bikes) {
      if (!b.alive || !b.air || j >= JETS) continue;
      const at = each(b), hop = at.hop || 0;
      if (hop < 0.05) continue;
      const jet = this.jets[j++], J = jet.userData.jet;
      jet.position.set(at.x, hop + 0.3, at.z);
      jet.quaternion.copy(DOWN);
      J.color.set(colorOf(b));
      J.length = ((hop + 0.35) / FX.JET.LENGTH) * (0.92 + Math.random() * 0.16);
      J.wide = 1; J.gain = FX.JET.GAIN;
      jet.visible = true;
    }
    for (; j < JETS; j++) this.jets[j].visible = false;
  }

  update(race, dt, view) {
    let j = 0;
    for (const b of race.bikes) {
      if (!b.alive || !b.air || b.lip || j >= JETS) continue;
      const at = (view && view.get(b.id)) || b;
      const hop = at.hop || 0;
      if (hop < 0.05) continue;
      const jet = this.jets[j++], J = jet.userData.jet;
      const n = basisAt(race.track, at.s, at.th, at.h, pos, quat);
      jet.position.copy(pos).addScaledVector(up.set(n[0], n[1], n[2]), hop + 0.3);
      jet.quaternion.copy(quat).multiply(DOWN);
      J.color.copy(this.tint(race, b, at.s));
      J.length = ((hop + 0.35) / FX.JET.LENGTH) * (0.92 + Math.random() * 0.16);
      J.wide = 1; J.gain = FX.JET.GAIN;
      jet.visible = true;
    }
    for (; j < JETS; j++) this.jets[j].visible = false;
  }
}
