// The garage turntable: a small second view that shows the bike you've picked,
// slowly rotating, so you can see each color's machine before you bet on it.
import * as THREE from 'three';
import { makeBike, disposeBike, spinWheels, animateMachine, animateRider, newMotion } from './bike.js';
import { deckTexture } from './textures.js';
import { applyFinish, TRAIL_STYLES } from './looks.js';
import { Blasts } from './blast.js';
import { Sparks } from './sparks.js';
import { ShowWall } from './wallfx.js';
import { studioEnvironment } from './lighting.js';
import { TONE_OF } from './finish.js';
import { FX, LOOK } from '../config.js';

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
    const W = FX.PREVIEW;
    this.wall = new ShowWall(this.turn, { from: W.WALL_FROM, length: W.WALL_LENGTH, meters: W.WALL_METERS, scale: W.WALL_SCALE, speed: W.WALL_SPEED });
    this.angle = 2.4;
    this.posed = false;
    this.trail = 'standard';
    this.base = new THREE.Color('#ffffff');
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
    this.wall.paint(this.trail, this.base, time);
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
