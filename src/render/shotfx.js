// What the forward shot looks like: a muzzle flash on the bike that fired, a bolt that
// streaks up the track with a tail behind it, a burst where it lands, and a crackling
// cage around the rider it slowed. Everything is made once and reused.
import * as THREE from 'three';
import { basisAt } from './world.js';
import { glowTexture } from './textures.js';
import { PICKUPS } from '../config.js';

import { POWERUP_LOOKS } from './powerups.js';

export const SHOT_COLOR = POWERUP_LOOKS.shot.color;
const BOLTS = 12, TAIL = 14, BURSTS = 8, CAGES = 8;
const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), up = new THREE.Vector3();

export class ShotFx {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    // The bolt: a long white-hot needle inside a wider colored one, nose first.
    const needle = new THREE.OctahedronGeometry(1, 0).scale(0.16, 0.16, 3.2);
    const shell = new THREE.OctahedronGeometry(1, 0).scale(0.42, 0.42, 4.4);
    const flame = new THREE.ConeGeometry(0.38, 16, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 8);
    this.bolts = [];
    for (let i = 0; i < BOLTS; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(needle, new THREE.MeshBasicMaterial({ color: '#ffffff', ...additive })));
      g.add(new THREE.Mesh(shell, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, opacity: 0.55, ...additive })));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: SHOT_COLOR, ...additive }));
      glow.scale.set(7, 7, 1);
      g.add(glow);
      // A burning tail tapering away behind it (the bolt's nose points down -Z).
      g.add(new THREE.Mesh(flame, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, opacity: 0.5, side: THREE.DoubleSide, ...additive })));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TAIL * 3), 3));
      const tail = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: SHOT_COLOR, ...additive }));
      tail.frustumCulled = false;
      g.visible = tail.visible = false;
      this.group.add(g, tail);
      this.bolts.push({ g, tail, id: null, pts: [] });
    }
    const ringGeo = new THREE.TorusGeometry(1, 0.08, 4, 28).rotateX(Math.PI / 2);
    this.bursts = [];
    for (let i = 0; i < BURSTS; i++) {
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ ...additive }));
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), ...additive }));
      ring.add(flash);
      ring.visible = false;
      ring.frustumCulled = false;
      this.group.add(ring);
      this.bursts.push({ ring, flash, life: 1, len: 1, grow: 1 });
    }
    this.nextBurst = 0;
    // The cage on a slowed rider: three hoops tumbling around the bike.
    const hoopGeo = new THREE.TorusGeometry(1.7, 0.05, 4, 20);
    this.cages = [];
    for (let i = 0; i < CAGES; i++) {
      const g = new THREE.Group();
      for (let k = 0; k < 3; k++) g.add(new THREE.Mesh(hoopGeo, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, ...additive })));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: SHOT_COLOR, ...additive }));
      glow.scale.set(6, 6, 1);
      g.add(glow);
      g.visible = false;
      this.group.add(g);
      this.cages.push(g);
    }
  }

  place(race, s, th, h, lift, obj) {
    const n = basisAt(race.track, s, th, h, pos, quat);
    obj.position.copy(pos).addScaledVector(up.set(n[0], n[1], n[2]), lift);
    obj.quaternion.copy(quat);
  }

  burst(race, b, { color, size, len }) {
    if (!b) return;
    const r = this.bursts[this.nextBurst++ % BURSTS];
    this.place(race, b.s, b.th, b.h, 0.9 + (b.hop || 0), r.ring);
    r.ring.material.color.set(color);
    r.flash.material.color.set(color);
    r.life = 0; r.len = len; r.grow = size;
    r.ring.visible = true;
  }
  fired(race, b, wasted) { this.burst(race, b, { color: wasted ? '#8a8a9a' : SHOT_COLOR, size: wasted ? 2 : 3, len: 0.3 }); }
  hit(race, b, blocked) { this.burst(race, b, { color: blocked ? '#ffd400' : SHOT_COLOR, size: 6, len: 0.5 }); }

  update(race, dt, time) {
    // Bolts: match each live shot to a pooled bolt by id.
    for (const bl of this.bolts) if (bl.id !== null && !race.shots.some((s) => s.id === bl.id)) { bl.id = null; bl.g.visible = bl.tail.visible = false; }
    for (const sh of race.shots) {
      let bl = this.bolts.find((x) => x.id === sh.id);
      if (!bl) {
        bl = this.bolts.find((x) => x.id === null);
        if (!bl) continue;
        bl.id = sh.id; bl.pts.length = 0;
      }
      this.place(race, sh.s, sh.th, 0, 1.0, bl.g);
      bl.g.visible = bl.tail.visible = true;
      bl.g.children[1].rotation.z = time * 14;
      bl.g.children[2].material.opacity = 0.7 + 0.3 * Math.sin(time * 40);
      bl.pts.unshift(bl.g.position.clone());
      if (bl.pts.length > TAIL) bl.pts.length = TAIL;
      const arr = bl.tail.geometry.attributes.position;
      for (let i = 0; i < TAIL; i++) { const p = bl.pts[Math.min(i, bl.pts.length - 1)]; arr.setXYZ(i, p.x, p.y, p.z); }
      arr.needsUpdate = true;
    }
    for (const r of this.bursts) {
      if (!r.ring.visible) continue;
      r.life += dt;
      const u = r.life / r.len;
      if (u >= 1) { r.ring.visible = false; continue; }
      const sc = 0.4 + r.grow * (1 - (1 - u) ** 2);
      r.ring.scale.setScalar(sc);
      r.ring.material.opacity = 1 - u;
      r.flash.scale.setScalar((2.5 * (1 - u) + 0.5) / sc * 3);
      r.flash.material.opacity = (1 - u) ** 2;
    }
    // Cages on every slowed rider, fading out as the slow runs down.
    let n = 0;
    for (const b of race.bikes) {
      if (!b.alive || !(b.slow > 0) || n >= CAGES) continue;
      const g = this.cages[n++];
      this.place(race, b.s, b.th, b.h, 0.8 + (b.hop || 0), g);
      const k = Math.min(1, b.slow / 0.4), left = b.slow / PICKUPS.SLOW_TIME;
      g.visible = true;
      g.children.forEach((hoop, i) => {
        if (i === 3) { hoop.material.opacity = 0.45 * k * (0.7 + 0.3 * Math.sin(time * 30)); return; }
        hoop.rotation.set(time * (2 + i) + i * 2.1, time * (3 - i * 0.7) + i, 0);
        hoop.material.opacity = k * (0.5 + 0.5 * Math.random());
        hoop.scale.setScalar(0.75 + 0.25 * left);
      });
    }
    for (let i = n; i < CAGES; i++) this.cages[i].visible = false;
  }
}
