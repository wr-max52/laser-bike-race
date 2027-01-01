// Open Street's chase camera: behind and above the bike, swinging round after it as it
// turns. It is pulled in when a building would come between it and the bike. It feels what
// the race's chase camera feels, by the same numbers (FX.FEEL): a boost lighting, a blast
// near it, a bump, a landing.
import * as THREE from 'three';
import { STREET, FX, BUMP } from '../config.js';
import { look } from '../sim/city.js';
import { felt, shakeView, settle, boostLens } from './camera.js';

const C = STREET.CAMERA, F = FX.FEEL;
const sight = { d: 0, hit: 0 }, aim = new THREE.Vector3();

export class StreetCam {
  constructor(camera) {
    this.camera = camera;
    this.a = 0;          // the heading the camera is looking along
    this.back = C.BACK;
    this.tilt = 0;
    this.shake = 0;      // set by the game: a jolt, 1 for a hard one. Felt on the next frame.
    this.ready = false;
    this.rest();
  }

  // Forget anything felt, and give the lens back as it was found.
  rest() {
    felt(() => {});
    this.quake = this.clock = this.dip = this.sink = 0;
    this.kick = 99;      // seconds since a boost lit
    this.lit = false;
    this.seen = 0;
    this.lens(1);
  }
  jar(angle) { this.quake = Math.min(F.MAX, Math.max(this.quake, angle)); }
  lens(zoom) {
    if (this.camera.zoom === zoom) return;
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
  }

  // Work out this frame's shake, dip and lens from what has happened round the bike at `at`.
  sense(at, boosting, dt) {
    if (boosting && !this.lit) { this.kick = 0; this.jar(F.BOOST); }
    this.lit = boosting;
    if (this.shake) { this.jar(this.shake * BUMP.SHAKE * F.BUMP); this.shake = 0; }
    // Anything felt while the camera was not following is old news by now.
    const now = performance.now(), stale = now - this.seen > 400;
    this.seen = now;
    felt((e) => {
      if (stale) return;
      if (e.kind === 'blast') this.jar(F.BLAST * e.power * Math.max(0, 1 - e.at.distanceTo(this.camera.position) / F.BLAST_REACH) ** 1.5);
      else if (Math.hypot(e.at.x - at.x, e.at.z - at.z) < 3) this.sink = Math.max(this.sink, F.DIP * e.power * F.DIP_RATE * 2.2);
    });
    this.clock += dt;
    this.quake *= Math.exp(-dt * F.FADE);
    this.kick += dt;
    settle(this, dt);
    this.lens(boostLens(this.kick));
  }

  // `at` is where the bike is drawn: { x, z, a, hop }. `steer` leans the picture a little.
  follow(city, at, steer, boosting, dt) {
    if (!this.ready) { this.a = at.a; this.back = C.BACK; this.tilt = 0; this.ready = true; }
    this.sense(at, boosting, dt);
    let turn = at.a - this.a;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    this.a += turn * (1 - Math.exp(-dt * C.TURN_RATE));
    // As far back as there is room for, between the bike and whatever stands behind it.
    const want = C.BACK + (boosting ? 1.6 : 0);
    look(city, at.x, at.z, this.a + Math.PI, want + C.ROOM, sight);
    const room = Math.max(2.2, Math.min(want, sight.d - C.ROOM));
    this.back += (room - this.back) * (1 - Math.exp(-dt * (room < this.back ? 14 : 3)));
    const dx = Math.cos(this.a), dz = Math.sin(this.a), squeeze = 1 - this.back / want;
    this.tilt += (steer * 0.045 - this.tilt) * (1 - Math.exp(-dt * 5));
    this.camera.position.set(at.x - dx * this.back, C.UP + squeeze * 1.6 + (at.hop || 0) * 0.55 - this.dip, at.z - dz * this.back);
    aim.set(at.x + dx * C.AHEAD, 1.1 + (at.hop || 0) * 0.5 - this.dip * 0.6, at.z + dz * C.AHEAD);
    this.camera.up.set(-dz * this.tilt, 1, dx * this.tilt).normalize();
    this.camera.lookAt(aim);
    shakeView(this.camera, this.clock, this.quake);
  }
}
