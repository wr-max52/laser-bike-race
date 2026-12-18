// Scenery: an orbital race circuit. The halfpipe is station decking with a ribbed
// hull underneath, docking-ring gates, holo-signs overhead and roadblocks; around it
// a nebula sky, a ringed planet, the old striped sun and a habitat wheel turning far off.
import * as THREE from 'three';
import { RACE } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';
import { deckTexture, hullTexture, hazardTexture, checkerTexture, sunTexture, planetTexture, moonTexture, nebulaTexture, signTexture } from './textures.js';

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

function pipeGeometry(track) {
  const { n, thMax } = track;
  const stride = ACROSS + 1;
  const pos = new Float32Array(n * stride * 3);
  const uv = new Float32Array(n * stride * 2);
  const col = new Float32Array(n * stride * 3);
  const f = newFrame();
  const p = [0, 0, 0];
  const lo = new THREE.Color('#a9b6ff'), hi = new THREE.Color('#ff7ad9'), c = new THREE.Color();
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

const SIGNS = [
  ['NOVA-9 ORBITAL', 'CIRCUIT 07 // LASER LEAGUE', '#29e6ff'],
  ['KUROI DYNAMICS', 'REACTORS YOU CAN TRUST', '#ff2bd6'],
  ['ZERO-G NOODLES', 'DECK 4 · OPEN ALL CYCLE', '#ffe600'],
  ['HYPERLANE 7', 'KEEP CLEAR OF THE WALLS', '#39ff14'],
  ['SYNTH//CORP', 'UPGRADE YOUR EVERYTHING', '#a35cff'],
  ['ANTE UP', 'SURVIVORS SPLIT THE POT', '#ff7a00'],
  ['DOCK 04', 'AIRLOCK CYCLING', '#29e6ff'],
  ['LAST ONE RIDING', 'TAKES IT ALL', '#ff2a3a'],
];

const RIB_GAP = 40;
const tiled = (tex, x, y) => {
  const t = tex.clone();
  t.repeat.set(x, y);
  t.needsUpdate = true;
  return t;
};
const sprite = (map, w, h) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false, depthWrite: false }));
  s.scale.set(w, h, 1);
  return s;
};

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.drawSigns();

    // Everything in the sky travels with the camera, so it never gets closer.
    const sky = (this.sky = new THREE.Group());
    sky.add(new THREE.Mesh(
      new THREE.SphereGeometry(950, 24, 12),
      new THREE.MeshBasicMaterial({ map: nebulaTexture(), side: THREE.BackSide, fog: false, depthWrite: false }),
    ));

    // Stars: small dim ones and a few fat bright ones, in mixed colors.
    const tints = ['#ffffff', '#c9b8ff', '#9fe8ff', '#ffd9a0', '#ff9ad8'].map((c) => new THREE.Color(c));
    for (const [count, size, bright] of [[1500, 1.2, 0.75], [160, 2.4, 1]]) {
      const geo = new THREE.BufferGeometry();
      const sp = new Float32Array(count * 3), sc = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(900);
        sp.set([v.x, v.y, v.z], i * 3);
        const c = tints[Math.floor(Math.random() * tints.length)];
        const b = bright * (0.5 + Math.random() * 0.5);
        sc.set([c.r * b, c.g * b, c.b * b], i * 3);
      }
      geo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
      sky.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: size * Math.min(window.devicePixelRatio || 1, 2), vertexColors: true, sizeAttenuation: false, fog: false })));
    }

    const place = (obj, x, y, z, dist) => { obj.position.set(x, y, z).normalize().multiplyScalar(dist); sky.add(obj); return obj; };
    place(sprite(planetTexture(), 760, 456), -0.55, 0.3, -1, 820);
    place(sprite(sunTexture(), 150, 150), 0.75, 0.12, -0.8, 850);
    place(sprite(moonTexture(), 60, 60), -0.2, 0.75, 0.5, 840);
    place(sprite(moonTexture(), 26, 26), 0.5, 0.5, 0.9, 840);

    // A habitat wheel turning slowly in the distance.
    const wheel = (this.station = new THREE.Group());
    this.tex = { pipe: tiled(hullTexture(), 0.75, 0.5), rib: tiled(hullTexture(), 6, 1), gate: tiled(hullTexture(), 20, 1) };
    const hullMat = new THREE.MeshBasicMaterial({ map: tiled(hullTexture(), 28, 2), color: '#b9b0ff', fog: false });
    const neonA = new THREE.MeshBasicMaterial({ color: '#29e6ff', fog: false });
    const neonB = new THREE.MeshBasicMaterial({ color: '#ff2bd6', fog: false });
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(90, 8, 6, 72), hullMat));
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(99.5, 0.8, 4, 72), neonA));
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(80.5, 0.8, 4, 72), neonB));
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(170, 5, 5), hullMat);
      spoke.rotation.z = (i * Math.PI) / 3;
      wheel.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 40, 8), hullMat);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    const cap = new THREE.Mesh(new THREE.TorusGeometry(16, 0.9, 4, 16), neonA);
    cap.position.z = 20;
    wheel.add(cap);
    const tilt = new THREE.Group();
    tilt.add(wheel);
    tilt.rotation.set(0.5, -0.7, 0.2);
    place(tilt, 0.9, 0.42, 0.25, 640);

    scene.add(sky);
  }

  // Called again once the display fonts have loaded, so the signs use them.
  drawSigns() {
    for (const t of [...(this.signs || []), this.startSign]) t?.dispose();
    this.signs = SIGNS.map(([t, sub, col]) => signTexture(t, sub, col));
    this.startSign = signTexture('START GRID', 'LASER WALLS ARM AT 1.5s', '#ffffff');
  }

  build(race) {
    this.dispose();
    const { track } = race;
    const R = track.radius;
    const g = (this.group = new THREE.Group());
    const f = newFrame();
    const frameMatrix = (s, m) => {
      frameAt(track, s, f);
      return m.makeBasis(new THREE.Vector3(...f.r), new THREE.Vector3(...f.u), new THREE.Vector3(-f.t[0], -f.t[1], -f.t[2]))
        .setPosition(f.p[0], f.p[1], f.p[2]);
    };

    // The pipe: decking on the inside, hull plating on the outside.
    const pipeGeo = pipeGeometry(track);
    g.add(new THREE.Mesh(pipeGeo, new THREE.MeshBasicMaterial({ map: deckTexture(), vertexColors: true, side: THREE.BackSide })));
    g.add(new THREE.Mesh(pipeGeo, new THREE.MeshBasicMaterial({ map: this.tex.pipe, color: '#c4bcff', side: THREE.FrontSide })));

    // Lip rails: a magenta wall with a white-hot cap, and a guide line down the middle.
    const railMat = new THREE.MeshBasicMaterial({ color: '#ff2bd6', side: THREE.DoubleSide });
    const capMat = new THREE.MeshBasicMaterial({ color: '#ffd6f6', side: THREE.DoubleSide });
    for (const th of [track.thMax, -track.thMax]) {
      g.add(new THREE.Mesh(railGeometry(track, th, 0.5, 0), railMat));
      g.add(new THREE.Mesh(railGeometry(track, th, 0.08, 0.5), capMat));
    }
    g.add(new THREE.Mesh(railGeometry(track, 0, 0.04, 0), new THREE.MeshBasicMaterial({ color: '#29e6ff', side: THREE.DoubleSide })));

    // Structural ribs hug the outside of the hull, each tipped with a beacon at both lips.
    const ribs = [];
    for (let s = RIB_GAP / 2; s < track.length; s += RIB_GAP) ribs.push(s);
    const arc = 2 * track.thMax + 0.2;
    const ribGeo = new THREE.TorusGeometry(R + 0.5, 0.42, 4, 40, arc);
    ribGeo.rotateZ(-Math.PI / 2 - arc / 2);
    const ribMesh = new THREE.InstancedMesh(ribGeo, new THREE.MeshBasicMaterial({ map: this.tex.rib, color: '#ffffff' }), ribs.length);
    const beaconGeo = new THREE.BoxGeometry(0.5, 0.5, 1.4);
    const beacons = new THREE.InstancedMesh(beaconGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), ribs.length * 2);
    const m = new THREE.Matrix4(), local = new THREE.Matrix4();
    const beaconCols = ['#29e6ff', '#ff2bd6', '#29e6ff', '#ffe600'].map((c) => new THREE.Color(c));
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

    // Docking-ring gates every 300 m, with a holo-sign hanging between each pair.
    const gateHull = new THREE.MeshBasicMaterial({ map: this.tex.gate, color: '#d6d0ff' });
    const gateGeo = new THREE.TorusGeometry(R + 1.7, 0.8, 6, 72);
    const innerGeo = new THREE.TorusGeometry(R + 0.8, 0.14, 4, 72);
    const outerGeo = new THREE.TorusGeometry(R + 2.6, 0.07, 4, 72);
    const clampGeo = new THREE.BoxGeometry(1.1, 2.4, 1.5);
    const ringCols = ['#29e6ff', '#ff2bd6', '#ffe600'];
    const signGeo = new THREE.PlaneGeometry(17, 5.3);
    const beamMat = new THREE.LineBasicMaterial({ color: '#6a5cff', transparent: true, opacity: 0.6 });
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

    // Roadblocks
    const hazMat = new THREE.MeshBasicMaterial({ map: hazardTexture() });
    const edgeMat = new THREE.LineBasicMaterial({ color: '#ff8a3c' });
    const pos = new THREE.Vector3();
    for (const o of race.obstacles) {
      // A box bent to sit flush on the curved pipe, covering exactly the area that
      // counts as a hit: angles th0..th1, distance o.s..o.s+len, height o.height.
      const mid = (o.th0 + o.th1) / 2;
      const w = (o.th1 - o.th0) * track.radius;
      const geo = new THREE.BoxGeometry(w, o.height, o.len, Math.max(2, Math.ceil(w / 0.7)), 1, 1);
      // One texture tile is the barrier's full height, repeating every 2.4 m sideways.
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Math.max(1, Math.round(w / 2.4)));
      const gp = geo.attributes.position;
      for (let i = 0; i < gp.count; i++) {
        const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i);
        const nn = basisAt(track, o.s + o.len / 2 - z, mid + x / track.radius, 0, pos, null);
        const lift = y + o.height / 2;
        gp.setXYZ(i, pos.x + nn[0] * lift, pos.y + nn[1] * lift, pos.z + nn[2] * lift);
      }
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, hazMat);
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), edgeMat));
      g.add(mesh);
    }

    this.scene.add(g);
  }

  update(camera, time = 0) {
    this.sky.position.copy(camera.position);
    this.station.rotation.z = time * 0.05;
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
