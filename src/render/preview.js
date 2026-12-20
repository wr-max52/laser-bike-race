// The garage turntable: a small second view that shows the bike you've picked,
// slowly rotating, so you can see each color's machine before you bet on it.
import * as THREE from 'three';
import { makeBike, disposeBike, spinWheels } from './bike.js';
import { deckTexture } from './textures.js';
import { applyFinish } from './looks.js';

export class BikePreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 2, 0.1, 60);
    this.camera.position.set(0, 1.7, 5.0);
    this.camera.lookAt(0, 0.9, 0);

    this.scene.add(new THREE.AmbientLight('#9a90ff', 1.5));
    const key = new THREE.DirectionalLight('#ffffff', 2.8);
    key.position.set(3, 6, 5);
    this.rim = new THREE.DirectionalLight('#ffffff', 2.2);
    this.rim.position.set(-4, 3, -5);
    this.scene.add(key, this.rim);

    this.turn = new THREE.Group();
    this.scene.add(this.turn);
    const top = deckTexture().clone();
    top.repeat.set(2, 2);
    top.needsUpdate = true;
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.72, 0.12, 64),
      [new THREE.MeshBasicMaterial({ color: '#150d3a' }), new THREE.MeshBasicMaterial({ map: top, color: '#b9c2ff' }), new THREE.MeshBasicMaterial({ color: '#05030f' })],
    );
    pad.position.y = -0.06;
    this.turn.add(pad);
    this.ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (const [r, t] of [[1.64, 0.03], [1.3, 0.012]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 4, 96), this.ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.01;
      this.turn.add(ring);
    }
    this.model = null;
    this.w = this.h = 0;
  }

  set(hex, finish) {
    if (this.model) { this.turn.remove(this.model.root); disposeBike(this.model); }
    this.model = makeBike(hex);
    applyFinish(this.model, finish);
    this.model.flame.visible = false;
    this.turn.add(this.model.root);
    this.ringMat.color.set(hex);
    this.rim.color.set(hex);
    this.canvas.style.setProperty('--glow', hex);
  }

  render(time, dt) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h || !this.model) return;
    if (w !== this.w || h !== this.h) {
      this.w = w; this.h = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      // Pull back on narrow bays so the whole bike stays in frame.
      this.camera.position.z = 5.0 * Math.max(1, 1.6 / this.camera.aspect);
      this.camera.updateProjectionMatrix();
    }
    this.turn.rotation.y = time * 0.6 + 2.4;
    spinWheels(this.model, dt * 5);
    if (this.model.hover) this.model.lean.position.y = 0.06 + Math.sin(time * 3) * 0.05;
    this.renderer.render(this.scene, this.camera);
  }
}
