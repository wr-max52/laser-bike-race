// Third-person chase camera. "Up" follows the pipe (half-way between the track's up
// and the bike's own up) so loops and corkscrews feel like gravity bends with the track.
// The camera rides at the bike's exact distance along the track (no lag at speed);
// only its sideways angle, height and up vector are smoothed.
import * as THREE from 'three';
import { FX } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';

const f = newFrame();
const P = [0, 0, 0], N = [0, 0, 0];
const U = new THREE.Vector3(), n = new THREE.Vector3(), T = new THREE.Vector3();
const up = new THREE.Vector3(), base = new THREE.Vector3();

export class ChaseCam {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.th = 0;
    this.h = 0;
    this.boosting = false; // set by the game; the camera drops back a little while true
    this.pull = 0;
    this.ready = false;
  }

  target(track, s, th, h, dt, { back = 5.5, height = 2.3, ahead = 12 } = {}) {
    const k = this.ready ? 1 - Math.exp(-dt * 7) : 1;
    this.th += (th * 0.92 - this.th) * k;
    this.h += (h - this.h) * k;
    this.pull += ((this.boosting ? 1 : 0) - this.pull) * (this.ready ? 1 - Math.exp(-dt * FX.BOOST.CAM_RATE) : 1);
    back += FX.BOOST.CAM_BACK * this.pull;
    height += FX.BOOST.CAM_UP * this.pull;

    frameAt(track, s - back, f);
    surfacePoint(track, f, this.th, this.h, P, N);
    U.set(...f.u); n.set(...N);
    up.copy(U).lerp(n, 0.5).normalize();
    this.up.lerp(up, this.ready ? 1 - Math.exp(-dt * 6) : 1).normalize();
    this.pos.set(...P).addScaledVector(this.up, height);

    frameAt(track, s + ahead, f);
    surfacePoint(track, f, this.th * 0.85, this.h, P, N);
    base.set(...P);
    T.set(...f.t);
    this.look.copy(base).addScaledVector(this.up, 1.0);
    this.ready = true;

    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);
  }

  // Hold still and watch a point (used for a moment after a wreck).
  watch(point, dt) {
    this.look.lerp(point, 1 - Math.exp(-dt * 5));
    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);
  }
}
