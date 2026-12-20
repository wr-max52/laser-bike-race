// Floating pickups hang above a lip. Each gets a beam of light from the lip up to it,
// a bright foot on the lip and markers that climb the beam, so riders on the deck see
// it coming and see that the way to it is up. Made once and reused.
import * as THREE from 'three';
import { basisAt } from './world.js';
import { glowTexture } from './textures.js';

const SLOTS = 6;
const CLIMBERS = 3;
const COLORS = { boost: '#00ffa8', shield: '#ffd400' };
const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
const pos = new THREE.Vector3(), quat = new THREE.Quaternion();

export class FloatFx {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    // Built standing on the origin, pointing along +Y; one unit tall, stretched per pickup.
    const coreGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 5, 1, true).translate(0, 0.5, 0);
    const hazeGeo = new THREE.CylinderGeometry(0.2, 0.55, 1, 8, 1, true).translate(0, 0.5, 0);
    const chevGeo = new THREE.ConeGeometry(0.5, 0.45, 4, 1, true);
    this.slots = [];
    for (let i = 0; i < SLOTS; i++) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ ...additive }));
      const haze = new THREE.Mesh(hazeGeo, new THREE.MeshBasicMaterial({ ...additive, opacity: 0.16, side: THREE.DoubleSide }));
      const foot = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), ...additive }));
      foot.scale.set(4, 4, 1);
      const climbers = [];
      for (let k = 0; k < CLIMBERS; k++) {
        const c = new THREE.Mesh(chevGeo, new THREE.MeshBasicMaterial({ ...additive, wireframe: true }));
        climbers.push(c);
        g.add(c);
      }
      g.add(core, haze, foot);
      g.visible = false;
      this.group.add(g);
      this.slots.push({ g, core, haze, foot, climbers, id: null });
    }
  }

  update(race, time) {
    let n = 0;
    for (const p of race.pickups) {
      if (!p.h || n >= SLOTS) continue;
      const sl = this.slots[n++];
      if (sl.id !== p.id) {
        sl.id = p.id;
        // Stand the beam on the lip, pointing up the wall's tangent (the way a bike flies).
        const nn = basisAt(race.track, p.s, p.th, 0, pos, quat);
        const base = pos.clone().addScaledVector(new THREE.Vector3(nn[0], nn[1], nn[2]), 1.3);
        basisAt(race.track, p.s, p.th, p.h, pos, null);
        const top = pos.clone().addScaledVector(new THREE.Vector3(nn[0], nn[1], nn[2]), 1.3);
        const dir = top.clone().sub(base);
        sl.len = dir.length();
        sl.g.position.copy(base);
        sl.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        sl.core.scale.set(1, sl.len, 1);
        sl.haze.scale.set(1, sl.len, 1);
        const col = COLORS[p.type] || '#ffffff';
        for (const m of [sl.core, sl.haze, sl.foot, ...sl.climbers]) m.material.color.set(col);
      }
      sl.g.visible = true;
      const pulse = 0.75 + 0.25 * Math.sin(time * 6 + p.id);
      sl.core.material.opacity = 0.8 * pulse;
      sl.foot.material.opacity = 0.7 * pulse;
      // Markers climb from the lip to the pickup and fade as they arrive.
      sl.climbers.forEach((c, k) => {
        const u = (time * 0.9 + k / CLIMBERS) % 1;
        c.position.set(0, u * sl.len, 0);
        c.material.opacity = 0.9 * (1 - u);
        c.rotation.y = time * 2;
      });
    }
    for (let i = n; i < SLOTS; i++) { this.slots[i].g.visible = false; this.slots[i].id = null; }
  }
}
