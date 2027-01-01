// What a bike does to the deck under it: a soft dark patch, so it sits on the road and
// doesn't float over it, inside a pool of light from its neon. All the bikes' patches are
// one draw. Looks only.
import * as THREE from 'three';
import { LOOK, TRACK } from '../config.js';
import { basisAt } from './world.js';

let patch = null;
// Color is light added to the deck, alpha is how much of the deck is hidden: dark in the
// middle, light round it. Made from numbers.
function patchTexture() {
  if (patch) return patch;
  const n = 64, data = new Uint8Array(n * n * 4), G = LOOK.GROUND;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1;
    // Darkest where each wheel stands, softer under the body between them.
    const wheel = Math.max(0, 1 - Math.hypot(u / 0.2, (Math.abs(v) - 0.42) / 0.2)), body = Math.max(0, 1 - Math.hypot(u / 0.36, v / 0.72));
    const shade = Math.min(1, body * 1.5 + wheel * 0.7), far = Math.max(0, 1 - Math.hypot(u, v)), glow = far ** 2.6 * (1 - shade * 0.5);
    data.set([glow * 255, glow * 255, glow * 255, shade * G.SHADOW * 255], (y * n + x) * 4);
  }
  patch = new THREE.DataTexture(data, n, n);
  patch.magFilter = THREE.LinearFilter;
  patch.minFilter = THREE.LinearMipmapLinearFilter;
  patch.generateMipmaps = true;
  patch.needsUpdate = true;
  return patch;
}

const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), m = new THREE.Matrix4();

export class Ground {
  constructor(parent, bikes) {
    // Bent to the curve of the pipe, or its sides would run into the deck.
    const geo = new THREE.PlaneGeometry(LOOK.GROUND.WIDTH, LOOK.GROUND.LENGTH, 6, 1).rotateX(-Math.PI / 2), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, TRACK.RADIUS - Math.sqrt(TRACK.RADIUS ** 2 - p.getX(i) ** 2));
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
      map: patchTexture(), transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }), bikes.length);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1; // on the deck, under everything else see-through
    const lit = new THREE.Color();
    bikes.forEach((c, i) => this.mesh.setColorAt(i, lit.copy(c).multiplyScalar(LOOK.GROUND.GLOW)));
    parent.add(this.mesh);
  }

  // Bike number `i` is at (s, th), `up` meters off the deck; `on` is false once it is gone.
  place(i, track, s, th, up, on) {
    const k = on ? Math.max(0, 1 - up / LOOK.GROUND.FADE_AT) : 0;
    basisAt(track, s, th, 0, pos, quat);
    m.compose(pos.addScaledVector(size.set(0, 1, 0).applyQuaternion(quat), 0.05), quat, size.setScalar(k || 1e-4));
    this.mesh.setMatrixAt(i, m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // The same on flat ground (Open Street): at (x, z), facing heading `a`.
  placeFlat(i, x, z, a, up, on) {
    const k = on ? Math.max(0, 1 - up / LOOK.GROUND.FADE_AT) : 0;
    m.compose(pos.set(x, 0.05, z), quat.setFromAxisAngle(size.set(0, 1, 0), -a - Math.PI / 2), size.setScalar(k || 1e-4));
    this.mesh.setMatrixAt(i, m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
