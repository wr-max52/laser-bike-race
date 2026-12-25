// Floating pickups hang above a lip. Each gets a beam of light from the lip up through it, a
// bright foot on the lip, and arrows that climb the wall and the beam, so riders on the deck
// see it coming and see that the way to it is up. One draw for all of them.
import * as THREE from 'three';
import { FX, PICKUPS } from '../config.js';
import { basisAt } from './world.js';
import { POWERUP_LOOKS } from './powerups.js';
import { Batch, energy } from './pickups/surfaces.js';
import { floatLight } from './pickups/glow.js';

const SLOTS = 6;
const INKS = Object.fromEntries(Object.entries(POWERUP_LOOKS).map(([k, l]) => [k, { color: new THREE.Color(l.color), hot: new THREE.Color(l.hot) }]));
const foot = new THREE.Vector3(), top = new THREE.Vector3(), quat = new THREE.Quaternion(), up = new THREE.Vector3(), out = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
const X = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4();

export class FloatFx {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.beams = new Batch(this.group, floatLight(PICKUPS.FLOAT_H), energy(), SLOTS);
    this.slots = Array.from({ length: SLOTS }, () => ({ id: null, at: new THREE.Matrix4() }));
  }

  update(race, time) {
    let n = 0;
    this.beams.begin();
    for (const p of race.pickups) {
      if (!p.h || n >= SLOTS) continue;
      const sl = this.slots[n++];
      if (sl.id !== p.id) { sl.id = p.id; this.stand(race, p, sl.at); }
      this.beams.add(sl.at, INKS[p.type], 0.85 + 0.15 * Math.sin(time * 6 + p.id), 0, 0, (p.id * 0.37) % 1);
    }
    for (let i = n; i < SLOTS; i++) this.slots[i].id = null;
    this.beams.end();
  }

  // Stand the beam on the lip, pointing up the wall's tangent (the way a bike flies).
  stand(race, p, at) {
    const inward = FX.PICKUP.HOVER_LIP, n = basisAt(race.track, p.s, p.th, 0, foot, quat);
    out.set(n[0], n[1], n[2]);
    basisAt(race.track, p.s, p.th, p.h, top, null);
    up.copy(top).sub(foot).normalize();
    Z.set(0, 0, 1).applyQuaternion(quat);
    X.crossVectors(up, Z).normalize();
    basis.makeBasis(X, up, Z.crossVectors(X, up));
    at.compose(foot.addScaledVector(out, inward), quat.setFromRotationMatrix(basis), one);
  }
}
