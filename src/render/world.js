// The track itself: a decked halfpipe with a ribbed hull underneath, ring gates,
// holo-signs overhead and roadblocks. Its paint, sky, roadside scenery and roadblock
// shapes come from the current theme (see themes.js and scenery.js).
import * as THREE from 'three';
import { RACE } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';
import { checkerTexture, signTexture } from './textures.js';
import { COMMON_SIGNS } from './themes.js';
import { buildSky, buildProps, roadblockParts, mergeParts } from './scenery.js';
import { mulberry32 } from '../sim/rng.js';

const ACROSS = 40;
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

function pipeGeometry(track, tints) {
  const { n, thMax } = track;
  const stride = ACROSS + 1;
  const pos = new Float32Array(n * stride * 3);
  const uv = new Float32Array(n * stride * 2);
  const col = new Float32Array(n * stride * 3);
  const f = newFrame();
  const p = [0, 0, 0];
  const lo = new THREE.Color(tints[0]), hi = new THREE.Color(tints[1]), c = new THREE.Color();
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

const RIB_GAP = 40;
const tiled = (tex, x, y) => {
  const t = tex.clone();
  t.repeat.set(x, y);
  t.needsUpdate = true;
  return t;
};

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.theme = null;
    this.sky = null;
  }

  // Switches circuit: new sky, new paint. The track is rebuilt by the next build().
  setTheme(theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    if (this.sky) {
      this.sky.group.traverse((o) => {
        if (!o.isSprite) o.geometry?.dispose();
        o.material?.dispose();
      });
      this.scene.remove(this.sky.group);
    }
    this.sky = buildSky(theme);
    this.scene.add(this.sky.group);
    for (const t of Object.values(this.tex || {})) t.dispose();
    const hull = theme.hull();
    this.tex = { pipe: tiled(hull, 0.75, 0.5), rib: tiled(hull, 6, 1), gate: tiled(hull, 20, 1) };
    this.drawSigns();
  }

  // Called again once the display fonts have loaded, so the signs use them.
  drawSigns() {
    if (!this.theme) return;
    for (const t of [...(this.signs || []), this.startSign]) t?.dispose();
    this.signs = [...this.theme.signs, ...COMMON_SIGNS].map(([t, sub, col]) => signTexture(t, sub, col));
    this.startSign = signTexture('START GRID', 'LASER WALLS ARM AT 3s', '#ffffff');
  }

  build(race) {
    this.dispose();
    const { track } = race;
    const theme = this.theme;
    const R = track.radius;
    const g = (this.group = new THREE.Group());
    const f = newFrame();
    const frameMatrix = (s, m) => {
      frameAt(track, s, f);
      return m.makeBasis(new THREE.Vector3(...f.r), new THREE.Vector3(...f.u), new THREE.Vector3(-f.t[0], -f.t[1], -f.t[2]))
        .setPosition(f.p[0], f.p[1], f.p[2]);
    };

    // The pipe: decking on the inside, hull plating on the outside.
    const pipeGeo = pipeGeometry(track, theme.pipe);
    g.add(new THREE.Mesh(pipeGeo, new THREE.MeshBasicMaterial({ map: theme.deck(), vertexColors: true, side: THREE.BackSide })));
    g.add(new THREE.Mesh(pipeGeo, new THREE.MeshBasicMaterial({ map: this.tex.pipe, color: theme.hullTint, side: THREE.FrontSide })));

    // Lip rails: a glowing wall with a white-hot cap, and a guide line down the middle.
    const railMat = new THREE.MeshBasicMaterial({ color: theme.rail, side: THREE.DoubleSide });
    const capMat = new THREE.MeshBasicMaterial({ color: theme.cap, side: THREE.DoubleSide });
    for (const th of [track.thMax, -track.thMax]) {
      g.add(new THREE.Mesh(railGeometry(track, th, 0.5, 0), railMat));
      g.add(new THREE.Mesh(railGeometry(track, th, 0.08, 0.5), capMat));
    }
    g.add(new THREE.Mesh(railGeometry(track, 0, 0.04, 0), new THREE.MeshBasicMaterial({ color: theme.guide, side: THREE.DoubleSide })));

    // Structural ribs hug the outside of the hull, each tipped with a beacon at both lips.
    const ribs = [];
    for (let s = RIB_GAP / 2; s < track.length; s += RIB_GAP) ribs.push(s);
    const arc = 2 * track.thMax + 0.2;
    const ribGeo = new THREE.TorusGeometry(R + 0.5, 0.42, 4, 40, arc);
    ribGeo.rotateZ(-Math.PI / 2 - arc / 2);
    const ribMesh = new THREE.InstancedMesh(ribGeo, new THREE.MeshBasicMaterial({ map: this.tex.rib, color: theme.gateTint }), ribs.length);
    const beaconGeo = new THREE.BoxGeometry(0.5, 0.5, 1.4);
    const beacons = new THREE.InstancedMesh(beaconGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), ribs.length * 2);
    const m = new THREE.Matrix4(), local = new THREE.Matrix4();
    const beaconCols = theme.beacons.map((c) => new THREE.Color(c));
    const bth = track.thMax + 0.07;
    ribs.forEach((s, i) => {
      frameMatrix(s, m);
      ribMesh.setMatrixAt(i, m);
      for (const side of [-1, 1]) {
        local.makeTranslation(side * (R + 0.55) * Math.sin(bth), -(R + 0.55) * Math.cos(bth), 0).premultiply(m);
        const k = i * 2 + (side > 0 ? 1 : 0);
        beacons.setMatrixAt(k, local);
        beacons.setColorAt(k, beaconCols[i % beaconCols.length]);
      }
    });
    ribMesh.frustumCulled = beacons.frustumCulled = false;
    g.add(ribMesh, beacons);

    // Ring gates every 300 m, with a holo-sign hanging between each pair.
    const gateHull = new THREE.MeshBasicMaterial({ map: this.tex.gate, color: theme.gateTint });
    const gateGeo = new THREE.TorusGeometry(R + 1.7, 0.8, 6, 72);
    const innerGeo = new THREE.TorusGeometry(R + 0.8, 0.14, 4, 72);
    const outerGeo = new THREE.TorusGeometry(R + 2.6, 0.07, 4, 72);
    const clampGeo = new THREE.BoxGeometry(1.1, 2.4, 1.5);
    const ringCols = theme.rings;
    const signGeo = new THREE.PlaneGeometry(17, 5.3);
    const beamMat = new THREE.LineBasicMaterial({ color: theme.beam, transparent: true, opacity: 0.6 });
    const addSign = (s, tex) => {
      const sign = new THREE.Group();
      sign.applyMatrix4(frameMatrix(s, m));
      const face = new THREE.Mesh(signGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      face.position.y = 7.5;
      sign.add(face);
      // Projector beams from the lips up to the sign's corners.
      const lipX = R * Math.sin(track.thMax), lipY = -R * Math.cos(track.thMax) + 0.6;
      const pts = [];
      for (const sx of [-1, 1]) pts.push(sx * lipX, lipY, 0, sx * 8.5, 4.85, 0);
      const beams = new THREE.BufferGeometry();
      beams.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      sign.add(new THREE.LineSegments(beams, beamMat));
      g.add(sign);
    };
    let k = 0;
    for (let s = 300; s < track.length; s += 300, k++) {
      const gate = new THREE.Group();
      gate.applyMatrix4(frameMatrix(s, m));
      const neon = new THREE.MeshBasicMaterial({ color: ringCols[k % 3] });
      gate.add(new THREE.Mesh(gateGeo, gateHull), new THREE.Mesh(innerGeo, neon), new THREE.Mesh(outerGeo, neon));
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        const clamp = new THREE.Mesh(clampGeo, gateHull);
        clamp.position.set(Math.cos(a) * (R + 1.9), Math.sin(a) * (R + 1.9), 0);
        clamp.rotation.z = a - Math.PI / 2;
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 1.7), neon);
        lamp.position.y = 1.2;
        clamp.add(lamp);
        gate.add(clamp);
      }
      g.add(gate);
      if (s + 150 < track.length) addSign(s + 150, this.signs[k % this.signs.length]);
    }
    addSign(RACE.START_S + 60, this.startSign);

    // Start line: checkered band across the pipe.
    // A plane bent to hug the pipe: x runs across, y along the track.
    const checker = checkerTexture();
    checker.repeat.set(16, 1);
    const bent = new THREE.PlaneGeometry(1, 1, 24, 1);
    const bp = bent.attributes.position;
    const tmp = new THREE.Vector3();
    for (let i = 0; i < bp.count; i++) {
      const u = bp.getX(i) + 0.5, v = bp.getY(i);
      const nn = basisAt(track, RACE.START_S + 4 + v * 3, -track.thMax + u * 2 * track.thMax, 0, tmp, null);
      bp.setXYZ(i, tmp.x + nn[0] * 0.05, tmp.y + nn[1] * 0.05, tmp.z + nn[2] * 0.05);
    }
    bent.computeBoundingSphere();
    g.add(new THREE.Mesh(bent, new THREE.MeshBasicMaterial({ map: checker, side: THREE.DoubleSide })));

    // Roadblocks. Each is built flat, then bent to sit flush on the curved pipe so it
    // covers exactly the area that counts as a hit: angles th0..th1, distance
    // o.s..o.s+len, height o.height. Only its look depends on the theme.
    const block = theme.block;
    const mats = {
      main: new THREE.MeshBasicMaterial({ map: block.tex() }),
      glow: new THREE.MeshBasicMaterial({ color: block.glow || block.edge }),
      base: new THREE.MeshBasicMaterial({ color: block.base || '#000000' }),
    };
    const edgeMat = new THREE.LineBasicMaterial({ color: block.edge });
    const pos = new THREE.Vector3();
    const rand = mulberry32((race.seed ^ 0xb10c5) >>> 0);
    for (const o of race.obstacles) {
      const mid = (o.th0 + o.th1) / 2;
      const w = (o.th1 - o.th0) * track.radius;
      const geos = mergeParts(roadblockParts(block.style, w, o.height, o.len, rand));
      for (const [key, geo] of Object.entries(geos)) {
        const gp = geo.attributes.position;
        for (let i = 0; i < gp.count; i++) {
          const nn = basisAt(track, o.s + o.len / 2 - gp.getZ(i), mid + gp.getX(i) / track.radius, 0, pos, null);
          const lift = gp.getY(i);
          gp.setXYZ(i, pos.x + nn[0] * lift, pos.y + nn[1] * lift, pos.z + nn[2] * lift);
        }
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, mats[key]);
        if (key === 'main') mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), edgeMat));
        g.add(mesh);
      }
    }

    // Scenery beside the track, placed where the track never goes.
    const props = buildProps(theme, track, race.seed);
    if (props) g.add(props);

    this.scene.add(g);
  }

  update(camera, time = 0) {
    this.sky.group.position.copy(camera.position);
    this.sky.update(time);
  }

  dispose() {
    if (!this.group) return;
    this.group.traverse((o) => {
      o.geometry?.dispose();
      for (const mat of [].concat(o.material || [])) mat.dispose();
    });
    this.scene.remove(this.group);
    this.group = null;
  }
}
