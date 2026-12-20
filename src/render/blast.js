// A wreck's blast: sparks, a flash and a shockwave ring, in the style of the wreck
// effect the rider wears (WRECK_STYLES in looks.js). It plays in whatever group it is
// given, so the race and the shop's turntable use the very same one.
import * as THREE from 'three';
import { WRECK_STYLES } from './looks.js';

export class Blasts {
  constructor(group) {
    this.group = group;
    this.explosions = [];
    this.pending = [];
  }

  explode(at, color, quat, look) {
    const st = WRECK_STYLES[look] || WRECK_STYLES.standard;
    const count = st.count;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = [];
    const palette = st.palette ? [color, ...st.palette.map((h) => new THREE.Color(h))] : [color, new THREE.Color('#ffffff'), new THREE.Color('#ff9a2a'), new THREE.Color('#ffe14d')];
    for (let i = 0; i < count; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      const v = new THREE.Vector3().randomDirection().multiplyScalar((4 + Math.random() * 18) * st.speed);
      // Blocks: sparks only fly along a coarse grid of directions, in a few set speeds.
      if (st.blocks) v.set(Math.round(v.x / 7) * 7, Math.round(v.y / 7) * 7, Math.round(v.z / 7) * 7).multiplyScalar(st.blocks);
      vel.push(v);
      const pc = palette[i % palette.length];
      col.set([pc.r, pc.g, pc.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: st.size, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    flash.position.copy(at);
    // A shockwave ring in the bike's color.
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.06, 4, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    ring.position.copy(at);
    ring.quaternion.copy(quat);
    ring.rotateX(Math.PI / 2);
    ring.visible = st.rings > 0;
    this.group.add(pts, flash, ring);
    this.explosions.push({ pts, flash, ring, vel, life: 0, flashSize: st.flash, twin: st.rings > 1 });
    // Shells: smaller bursts go off around the wreck a moment later.
    for (let i = 0; i < (st.shells || 0); i++) {
      const where = at.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(5 + Math.random() * 5));
      const shellColor = new THREE.Color(st.palette[i % st.palette.length]);
      this.pending.push({ at: where, color: shellColor, quat: quat.clone(), wait: 0.25 + i * 0.16 });
    }
  }

  update(dt) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if ((p.wait -= dt) > 0) continue;
      this.pending.splice(i, 1);
      this.explode(p.at, p.color, p.quat, 'shell');
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.life += dt;
      const arr = e.pts.geometry.attributes.position.array;
      for (let k = 0; k < e.vel.length; k++) {
        const v = e.vel[k];
        v.multiplyScalar(1 - 1.2 * dt);
        arr[k * 3] += v.x * dt; arr[k * 3 + 1] += v.y * dt; arr[k * 3 + 2] += v.z * dt;
      }
      e.pts.geometry.attributes.position.needsUpdate = true;
      e.pts.material.opacity = Math.max(0, 1 - e.life / 2);
      e.flash.scale.setScalar(1 + e.life * 14 * (e.flashSize || 1));
      e.flash.material.opacity = Math.max(0, 1 - e.life * 4);
      // A twin shockwave: the ring runs out, then a second one follows it.
      e.ring.scale.setScalar(1 + (e.twin ? ((e.life * 1.6) % 0.9) / 1.6 * 44 : e.life * 22));
      e.ring.material.opacity = Math.max(0, 1 - e.life * 1.4);
      if (e.life > 2) {
        this.group.remove(e.pts, e.flash, e.ring);
        e.pts.geometry.dispose();
        this.explosions.splice(i, 1);
      }
    }
  }

  clear() {
    for (const e of this.explosions) {
      this.group.remove(e.pts, e.flash, e.ring);
      for (const o of [e.pts, e.flash, e.ring]) { o.geometry.dispose(); o.material.dispose(); }
    }
    this.explosions.length = 0;
    this.pending.length = 0;
  }
}
