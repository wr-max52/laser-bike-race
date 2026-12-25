// The garage turntable: a small second view that shows the bike you've picked,
// slowly rotating, so you can see each color's machine before you bet on it.
import * as THREE from 'three';
import { makeBike, disposeBike, spinWheels, animateMachine, animateRider, newMotion } from './bike.js';
import { deckTexture } from './textures.js';
import { applyFinish, TRAIL_STYLES } from './looks.js';
import { Blasts } from './blast.js';
import { Sparks } from './sparks.js';
import { studioEnvironment } from './lighting.js';
import { TONE_OF } from './finish.js';
import { TRAIL, FX, LOOK } from '../config.js';

const UP = new THREE.Vector3(0, 1, 0), BACK = new THREE.Vector3(0, 0, 1), SPARK_AT = new THREE.Vector3(0, 0.02, FX.PREVIEW.WALL_FROM);

export class BikePreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 2, 0.1, 60);
    this.camera.position.set(0, 1.7, 5.0);
    this.camera.lookAt(0, 0.9, 0);

    // A photographer's studio: soft lights to reflect, one key light, and a rim light
    // from behind in the bike's own color.
    this.renderer.toneMapping = TONE_OF[LOOK.FINISH.TONE];
    this.scene.environment = studioEnvironment(this.renderer).texture;
    const S = LOOK.STUDIO;
    this.scene.environmentIntensity = S.REFLECT;
    const key = new THREE.DirectionalLight('#ffffff', S.KEY * Math.PI);
    key.position.set(3, 6, 5);
    this.rim = new THREE.DirectionalLight('#ffffff', S.RIM * Math.PI);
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
    this.motion = Object.assign(newMotion(), { phase: 'garage' });
    this.w = this.h = 0;

    // A short stretch of laser wall behind the bike, in the wall style being worn or tried.
    const W = FX.PREVIEW, n = W.WALL_STEPS;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 18), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 24), 4).setUsage(THREE.DynamicDrawUsage));
    const pos = geo.attributes.position.array;
    const z = (i) => W.WALL_FROM + (i / n) * W.WALL_LENGTH;
    for (let i = 0; i < n; i++) {
      const a = z(i), b = z(i + 1), h = TRAIL.HEIGHT * W.WALL_SCALE;
      pos.set([0, 0.02, a, 0, 0.02, b, 0, h, a, 0, h, a, 0, 0.02, b, 0, h, b], i * 18);
    }
    this.wall = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.turn.add(this.wall);
    this.angle = 2.4;
    this.posed = false;
    this.trail = 'standard';
    this.base = new THREE.Color('#ffffff');
    this.tint = new THREE.Color();
    this.sparks = new Sparks(this.turn, 160);
    this.sparks.points.material.size *= W.SPARK_SCALE;

    // Wreck effects play small, on the pad.
    this.blastGroup = new THREE.Group();
    this.blastGroup.scale.setScalar(W.BLAST_SCALE);
    this.blastGroup.position.y = 0.8;
    this.turn.add(this.blastGroup);
    this.blasts = new Blasts(this.blastGroup);
    this.wreck = null;   // a wreck effect playing, once
    this.wreckT = 0;
  }

  // In the shop the bike stops turning and stands side on, so its wall can be seen.
  pose(on) {
    this.posed = !!on;
  }

  // Which wall style trails the bike.
  setTrail(look) {
    this.trail = look || 'standard';
  }

  // Play a wreck effect once. Call it again to play it again; null stops one that is playing.
  setWreck(look) {
    this.wreck = look || null;
    this.wreckT = 0;
    this.blasts.clear();
    if (this.model) this.model.root.visible = this.wall.visible = true;
  }

  paintWall(time) {
    const W = FX.PREVIEW, n = W.WALL_STEPS, col = this.wall.geometry.attributes.color.array;
    const style = TRAIL_STYLES[this.trail];
    let v = 0;
    const put = (i, top) => {
      // The wall streams back from the bike as it would in a race, and fades out at its far end.
      const s = -(i / n) * W.WALL_METERS + time * W.WALL_SPEED;
      let c = this.base;
      if (style) { style(this.tint, this.base, s, time, top); c = this.tint; }
      // Bright along the top edge and see-through below it, like the real thing.
      // A color pushed past full strength is brought back whole, so it keeps its hue.
      const lift = top && !(style && style.pure) ? 0.18 : 0, over = Math.max(1, c.r, c.g, c.b);
      col[v++] = Math.min(1, c.r / over + lift);
      col[v++] = Math.min(1, c.g / over + lift);
      col[v++] = Math.min(1, c.b / over + lift);
      col[v++] = Math.pow(1 - i / n, 0.6) * Math.min(1, i / 2) * (top ? 1 : 0.78);
    };
    for (let i = 0; i < n; i++) { put(i, false); put(i + 1, false); put(i, true); put(i, true); put(i + 1, false); put(i + 1, true); }
    this.wall.geometry.attributes.color.needsUpdate = true;
  }

  set(hex, finish) {
    if (this.model) { this.turn.remove(this.model.root); disposeBike(this.model); }
    this.model = makeBike(hex);
    applyFinish(this.model, finish);
    this.model.flame.visible = false;
    this.turn.add(this.model.root);
    this.base.set(hex);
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
      this.camera.position.z = FX.PREVIEW.CAMERA * Math.max(1, 1.6 / this.camera.aspect);
      this.camera.updateProjectionMatrix();
    }
    const W0 = FX.PREVIEW;
    if (this.posed) {
      // Ease round to the nearest side-on view, then sway a little.
      const want = W0.POSE_ANGLE + Math.sin(time * 0.6) * W0.POSE_SWAY;
      let d = (want - this.angle) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
      this.angle += d * (1 - Math.exp(-dt * 5));
    } else this.angle += dt * 0.6;
    this.turn.rotation.y = this.angle;
    this.turn.position.x += ((this.posed ? W0.POSE_SHIFT : 0) - this.turn.position.x) * (1 - Math.exp(-dt * 5));
    spinWheels(this.model, dt * 5);
    if (this.model.hover) this.model.lean.position.y = 0.06 + Math.sin(time * 3) * 0.05;
    this.motion.time = time;
    animateMachine(this.model, this.motion, dt);
    animateRider(this.model, this.motion, dt);
    this.paintWall(time);
    // A wreck effect on show: the bike blows, stays gone a moment, then comes back and stays.
    if (this.wreck) {
      if (this.wreckT <= 0) {
        this.blasts.explode(new THREE.Vector3(), this.base, new THREE.Quaternion(), this.wreck);
        this.wreckT = FX.PREVIEW.BLAST_GONE;
        this.model.root.visible = this.wall.visible = false;
      } else if ((this.wreckT -= dt) <= 0) {
        this.wreck = null;
        this.model.root.visible = this.wall.visible = true;
      }
    }
    const style = TRAIL_STYLES[this.trail];
    if (style && style.sparks && this.wall.visible) {
      const P = FX.PREVIEW;
      this.sparks.emit('bike', dt, SPARK_AT, UP, BACK, P.SPARK_DRIFT, P.SPARK_SCALE);
    }
    this.sparks.update(dt);
    this.blasts.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
}
