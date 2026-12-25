// The garage turntable: a small second view that shows the bike you've picked,
// slowly rotating, so you can see each color's machine before you bet on it.
import * as THREE from 'three';
import { makeBike, disposeBike, spinWheels, animateMachine, animateRider, newMotion } from './bike.js';
import { applyFinish, TRAIL_STYLES } from './looks.js';
import { Blasts } from './blast.js';
import { Sparks } from './sparks.js';
import { ShowWall } from './wallfx.js';
import { studioEnvironment } from './lighting.js';
import { Showroom } from './showroom.js';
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

    // A photographer's studio: soft lights to reflect, one key light, and a rim light
    // from behind in the bike's own color.
    this.renderer.toneMapping = TONE_OF[LOOK.FINISH.TONE];
    this.scene.environment = studioEnvironment(this.renderer).texture;
    const S = LOOK.STUDIO;
    this.scene.environmentIntensity = S.REFLECT;
    const key = this.key = new THREE.DirectionalLight('#ffffff', S.KEY * Math.PI);
    key.position.set(3, 6, 5);
    this.rim = new THREE.DirectionalLight('#ffffff', S.RIM * Math.PI);
    this.rim.position.set(-4, 3, -5);
    this.scene.add(key, this.rim);

    this.turn = new THREE.Group();
    this.scene.add(this.turn);
    this.room = new Showroom();
    this.scene.add(this.room.group);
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
    this.room.color.set(hex);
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
      this.camera.updateProjectionMatrix();
      this.back = 0;
    }
    const W0 = FX.PREVIEW;
    // Pull back on narrow bays so the whole bike stays in frame, and a little more in the
    // shop, where the wall behind it has to fit too.
    const back = W0.CAMERA * Math.max(1, (this.posed ? 1.6 : 1.36) / this.camera.aspect);
    this.back = this.back ? this.back + (back - this.back) * (1 - Math.exp(-dt * 5)) : back;
    this.camera.position.z = this.back;
    this.camera.lookAt(0, W0.AIM, 0);
    if (this.posed) {
      // Ease round to the nearest side-on view, then sway a little.
      const want = W0.POSE_ANGLE + Math.sin(time * 0.6) * W0.POSE_SWAY;
      let d = (want - this.angle) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
      this.angle += d * (1 - Math.exp(-dt * 5));
    } else this.angle += dt * LOOK.STUDIO.TURN;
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
    this.draw();
  }

  // Twice: first everything on the floor upside down under it, for its reflection, then the
  // room, whose polished floor lets that show through, and the bike itself.
  draw() {
    const { renderer: r, scene, camera, turn, key, rim, room } = this, lamps = [key, rim];
    room.place(turn.position.x, this.angle, this.model.root.visible ? 1 : 0);
    const flip = (up) => { turn.scale.y = up; for (const l of lamps) l.position.y = Math.abs(l.position.y) * up; };
    r.autoClear = false;
    r.clear();
    room.group.visible = false;
    flip(-1);
    r.render(scene, camera);
    room.group.visible = true;
    flip(1);
    r.clearDepth();
    r.render(scene, camera);
  }
}
