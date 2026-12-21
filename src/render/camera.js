// Third-person chase camera. "Up" follows the pipe (half-way between the track's up
// and the bike's own up) so loops and corkscrews feel like gravity bends with the track.
// The camera rides at the bike's exact distance along the track (no lag at speed);
// only its sideways angle, height and up vector are smoothed.
import * as THREE from 'three';
import { FX, WRECKS } from '../config.js';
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
    this.lens(1);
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

  // Hold still and watch a point (used for a moment after a wreck), zooming in on it
  // when it is thrown a long way off.
  watch(point, dt) {
    this.look.lerp(point, 1 - Math.exp(-dt * 5));
    this.zoomTo(Math.min(WRECKS.WATCH_ZOOM, Math.max(1, this.pos.distanceTo(this.look) / WRECKS.WATCH_DIST)), dt);
    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);
  }

  // Stand on the deck at (s, x across) and `height` above it.
  stand(track, R, s, x, height) {
    const th = Math.max(-track.thMax + 0.12, Math.min(track.thMax - 0.12, x / R));
    frameAt(track, s, f);
    surfacePoint(track, f, th, 0, P, N);
    U.set(...f.u); n.set(...N);
    up.copy(U).lerp(n, 0.5).normalize();
    base.set(...P).addScaledVector(n, height);
  }

  // Beside a rider who has gone over the lip: behind them, above them and out past
  // the side of the pipe, where nothing on the track gets in the way.
  beside(track, w, c) {
    frameAt(track, w.s, f);
    const side = w.x > 0 ? 1 : -1;
    up.set(...f.u);
    base.copy(w.pos).addScaledVector(up, c.OFF_UP);
    for (let i = 0; i < 3; i++) base.setComponent(i, base.getComponent(i) - f.t[i] * c.OFF_BACK + f.r[i] * side * c.OFF_OUT);
  }

  // The film of your own wreck: a low shot from up the track as the wreckage comes at
  // you, an orbit around it, then a pull back and up. The view stays on the rider: it
  // pans with them and zooms in as they get further away, and if they go over the lip
  // it flies along beside them over the edge, then lets them fall away. `w` is where the rider is
  // ({ pos, s, x, spread, off }) and `t` the seconds since the wreck.
  wreckShot(track, R, w, t, dt, c = WRECKS.CINE) {
    if (!this.cine || t < this.cine.t) {
      this.cine = { s: w.s, x: w.x, side: w.x > 0 ? -1 : 1, shot: 0 };
      this.look.copy(w.pos);
    }
    const cine = this.cine;
    cine.t = t;
    const shot = w.off ? 4 : t < c.ORBIT_AT ? 1 : t < c.PULL_AT ? 2 : 3;
    let roll = 0;
    if (shot === 4) {
      if (cine.shot !== 4) {
        this.beside(track, w, c);
        cine.off = t;
        cine.last = w.pos.clone();
      } else {
        // The camera travels with the rider at first, then eases to a stop and
        // watches them go: from there it only turns and zooms.
        const k = 1 - Math.min(1, Math.max(0, (t - cine.off - c.OFF_HOLD) / c.OFF_EASE));
        base.copy(this.pos).addScaledVector(T.copy(w.pos).sub(cine.last), k * k * (3 - 2 * k));
        up.copy(this.up);
        cine.last.copy(w.pos);
      }
    } else if (shot === 1) {
      this.stand(track, R, cine.s + c.LOW_AHEAD, cine.x + cine.side * c.LOW_SIDE, c.LOW_HEIGHT);
      roll = 0.14 * cine.side;
    } else if (shot === 2) {
      const a = 2.4 * cine.side + (t - c.ORBIT_AT) * c.ORBIT_TURN * cine.side;
      const r = c.ORBIT_RADIUS + (w.spread || 0) * 0.7;
      this.stand(track, R, w.s + Math.cos(a) * r, w.x + Math.sin(a) * r, c.ORBIT_HEIGHT);
    } else {
      const k = Math.min(1, (t - c.PULL_AT) / (c.END - c.PULL_AT));
      const e = k * k * (3 - 2 * k);
      // Off to one side, clear of the laser wall the bike left on its way in.
      this.stand(track, R, w.s - (c.PULL_BACK + (w.spread || 0)) * (0.6 + 0.4 * e), w.x + cine.side * c.PULL_SIDE, c.PULL_HEIGHT[0] + (c.PULL_HEIGHT[1] - c.PULL_HEIGHT[0]) * e);
    }
    // A new shot cuts; within a shot the view follows smoothly.
    const cut = shot !== cine.shot;
    cine.shot = shot;
    this.pos.copy(base);
    this.up.copy(up);
    this.look.lerp(w.pos, cut ? 1 : 1 - Math.exp(-dt * (shot === 4 ? 18 : 9)));
    this.zoomTo(Math.min(c.ZOOM_MAX, c.ZOOM * Math.max(1, this.pos.distanceTo(w.pos) / c.ZOOM_DIST)), cut ? Infinity : dt, c.ZOOM_RATE);
    this.jolt = (this.jolt || 0) * Math.exp(-dt * 7);
    this.camera.position.copy(this.pos);
    if (this.jolt > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.jolt;
      this.camera.position.y += (Math.random() - 0.5) * this.jolt;
      this.camera.position.z += (Math.random() - 0.5) * this.jolt;
    }
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);
    if (roll) this.camera.rotateZ(roll);
  }

  // Ease the lens toward `zoom`.
  zoomTo(zoom, dt, rate = 4) {
    this.lens(this.camera.zoom + (zoom - this.camera.zoom) * (1 - Math.exp(-dt * rate)));
  }

  lens(zoom) {
    if (this.camera.zoom === zoom) return;
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
  }

  // A hard bounce jolts the view.
  shake(amount) {
    this.jolt = Math.max(this.jolt || 0, amount);
  }
}
