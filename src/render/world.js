// Static scenery for one race: the halfpipe, lip rails, ring gates, roadblocks,
// start line, sky and stars.
import * as THREE from 'three';
import { RACE } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';
import { gridTexture, hazardTexture, checkerTexture, sunTexture } from './textures.js';

const ACROSS = 28;
const tmpF = newFrame();
const tmpP = [0, 0, 0], tmpN = [0, 0, 0];

// Orientation at (s, th): x = across the pipe, y = inward normal, z = backwards.
export function basisAt(track, s, th, h, outPos, outQuat) {
  const f = frameAt(track, s, tmpF);
  surfacePoint(track, f, th, h, tmpP, tmpN);
  outPos.set(tmpP[0], tmpP[1], tmpP[2]);
  if (outQuat) {
    const c = Math.cos(th), sn = Math.sin(th);
    const ax = new THREE.Vector3(sn * f.u[0] + c * f.r[0], sn * f.u[1] + c * f.r[1], sn * f.u[2] + c * f.r[2]);
    const ny = new THREE.Vector3(tmpN[0], tmpN[1], tmpN[2]);
    const bz = new THREE.Vector3(-f.t[0], -f.t[1], -f.t[2]);
    outQuat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax, ny, bz));
  }
  return tmpN;
}

function pipeGeometry(track) {
  const { n, thMax } = track;
  const stride = ACROSS + 1;
  const pos = new Float32Array(n * stride * 3);
  const uv = new Float32Array(n * stride * 2);
  const col = new Float32Array(n * stride * 3);
  const f = newFrame();
  const p = [0, 0, 0];
  const lo = new THREE.Color('#4a36e0'), hi = new THREE.Color('#d83cb0'), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = i * (track.length / (n - 1));
    frameAt(track, s, f);
    for (let j = 0; j <= ACROSS; j++) {
      const th = -thMax + (2 * thMax * j) / ACROSS;
      surfacePoint(track, f, th, 0, p, null);
      const k = i * stride + j;
      pos.set(p, k * 3);
      uv[k * 2] = (j / ACROSS) * 8;
      uv[k * 2 + 1] = s / 7;
      c.copy(lo).lerp(hi, Math.pow(Math.abs(th) / thMax, 1.5));
      col.set([c.r, c.g, c.b], k * 3);
    }
  }
  const idx = new Uint32Array((n - 1) * ACROSS * 6);
  let q = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < ACROSS; j++) {
      const a = i * stride + j, b = a + 1, d = a + stride, e = d + 1;
      idx[q++] = a; idx[q++] = d; idx[q++] = b;
      idx[q++] = b; idx[q++] = d; idx[q++] = e;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

// A ribbon running along the track at a fixed angle, standing up from the surface.
function railGeometry(track, th, height, lift) {
  const { n } = track;
  const pos = new Float32Array(n * 2 * 3);
  const f = newFrame();
  const p = [0, 0, 0], nn = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    frameAt(track, i * (track.length / (n - 1)), f);
    surfacePoint(track, f, th, lift, p, nn);
    pos.set(p, i * 6);
    pos.set([p[0] + nn[0] * height, p[1] + nn[1] * height, p[2] + nn[2] * height], i * 6 + 3);
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.textures = { grid: gridTexture(), hazard: hazardTexture(), checker: checkerTexture() };

    // Sky: stars and a striped sun that travel with the camera.
    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(1400 * 3);
    for (let i = 0; i < 1400; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(900);
      sp.set([v.x, v.y, v.z], i * 3);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#c9b8ff', size: 1.5, sizeAttenuation: false, fog: false }));
    scene.add(this.stars);
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTexture(), fog: false, depthWrite: false }));
    sun.scale.set(320, 320, 1);
    this.sun = sun;
    this.sunDir = new THREE.Vector3(0.3, 0.25, -1).normalize();
    scene.add(sun);
  }

  build(race) {
    this.dispose();
    const { track } = race;
    const g = (this.group = new THREE.Group());

    const pipeMat = new THREE.MeshBasicMaterial({ map: this.textures.grid, vertexColors: true, side: THREE.DoubleSide });
    g.add(new THREE.Mesh(pipeGeometry(track), pipeMat));

    const railMat = new THREE.MeshBasicMaterial({ color: '#ff2bd6', side: THREE.DoubleSide });
    g.add(new THREE.Mesh(railGeometry(track, track.thMax, 0.5, 0), railMat));
    g.add(new THREE.Mesh(railGeometry(track, -track.thMax, 0.5, 0), railMat));
    const glowMat = new THREE.MeshBasicMaterial({ color: '#29e6ff', side: THREE.DoubleSide });
    g.add(new THREE.Mesh(railGeometry(track, 0, 0.04, 0), glowMat));

    // Neon rings around the pipe every 300 m.
    const ringGeo = new THREE.TorusGeometry(track.radius + 0.6, 0.22, 4, 32);
    const ringCols = ['#29e6ff', '#ff2bd6', '#ffe600'];
    const f = newFrame();
    let k = 0;
    for (let s = 300; s < track.length; s += 300, k++) {
      frameAt(track, s, f);
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: ringCols[k % 3] }));
      m.position.set(f.p[0], f.p[1], f.p[2]);
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(...f.r), new THREE.Vector3(...f.u), new THREE.Vector3(-f.t[0], -f.t[1], -f.t[2])));
      g.add(m);
    }

    // Start line: checkered band across the pipe.
    // A plane bent to hug the pipe: x runs across, y along the track.
    this.textures.checker.repeat.set(16, 1);
    const bent = new THREE.PlaneGeometry(1, 1, 24, 1);
    const bp = bent.attributes.position;
    const tmp = new THREE.Vector3();
    for (let i = 0; i < bp.count; i++) {
      const u = bp.getX(i) + 0.5, v = bp.getY(i);
      const nn = basisAt(track, RACE.START_S + 4 + v * 3, -track.thMax + u * 2 * track.thMax, 0, tmp, null);
      bp.setXYZ(i, tmp.x + nn[0] * 0.05, tmp.y + nn[1] * 0.05, tmp.z + nn[2] * 0.05);
    }
    bent.computeBoundingSphere();
    g.add(new THREE.Mesh(bent, new THREE.MeshBasicMaterial({ map: this.textures.checker, side: THREE.DoubleSide })));

    // Roadblocks
    const hazMat = new THREE.MeshBasicMaterial({ map: this.textures.hazard });
    const edgeMat = new THREE.LineBasicMaterial({ color: '#ff8a3c' });
    const pos = new THREE.Vector3();
    for (const o of race.obstacles) {
      // A box bent to sit flush on the curved pipe, covering exactly the area that
      // counts as a hit: angles th0..th1, distance o.s..o.s+len, height o.height.
      const mid = (o.th0 + o.th1) / 2;
      const w = (o.th1 - o.th0) * track.radius;
      const geo = new THREE.BoxGeometry(w, o.height, o.len, Math.max(2, Math.ceil(w / 0.7)), 1, 1);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 2, uv.getY(i) * o.height / 2);
      const gp = geo.attributes.position;
      for (let i = 0; i < gp.count; i++) {
        const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i);
        const nn = basisAt(track, o.s + o.len / 2 - z, mid + x / track.radius, 0, pos, null);
        const lift = y + o.height / 2;
        gp.setXYZ(i, pos.x + nn[0] * lift, pos.y + nn[1] * lift, pos.z + nn[2] * lift);
      }
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, hazMat);
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), edgeMat));
      g.add(m);
    }

    this.scene.add(g);
  }

  update(camera) {
    this.stars.position.copy(camera.position);
    this.sun.position.copy(camera.position).addScaledVector(this.sunDir, 800);
  }

  dispose() {
    if (!this.group) return;
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && !Object.values(this.textures).includes(o.material.map)) o.material.dispose?.();
    });
    this.scene.remove(this.group);
    this.group = null;
  }
}
