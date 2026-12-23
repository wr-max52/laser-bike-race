// Third-person chase camera. "Up" follows the pipe (half-way between the track's up
// and the bike's own up) so loops and corkscrews feel like gravity bends with the track.
// The camera rides at the bike's exact distance along the track (no lag at speed);
// only its sideways angle, height and up vector are smoothed.
import * as THREE from 'three';
import { FX, WRECKS, FILM } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';

const f = newFrame();
const P = [0, 0, 0], N = [0, 0, 0];
const U = new THREE.Vector3(), n = new THREE.Vector3(), T = new THREE.Vector3();
const up = new THREE.Vector3(), base = new THREE.Vector3(), B = new THREE.Vector3();
const ease = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };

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

  // The film of the lap of honour: once the race is over the view cuts from shot to
  // shot of the bike on screen, like race coverage. Two are still cameras that pan
  // and zoom with the bike as it comes past (one on the lip, one far off on a tower);
  // the rest travel with it (alongside, far above, ahead looking back, low behind).
  // `v` is where the bike is drawn ({ s, th, h, hop }), `speed` how fast it is going
  // and `t` the seconds since the film began.
  filmShot(track, R, v, speed, t, dt, c = FILM) {
    if (!this.film || t < this.film.t) this.film = { n: -1, until: 0, endS: Infinity, side: 1, pos: new THREE.Vector3(), up: new THREE.Vector3() };
    const film = this.film;
    film.t = t;
    const x = v.th * R, sg = x >= 0 ? 1 : -1;
    frameAt(track, v.s, f);
    const inSplit = f.split > 0;
    surfacePoint(track, f, v.th, v.h, P, N);
    B.set(...P).addScaledVector(n.set(...N), c.AIM + (v.hop || 0));
    // The middle of the deck the bike is on: the whole pipe, or its half of a split.
    const mid = inSplit ? (sg * track.thMax * R) / 2 : 0;

    let cut = false;
    for (let tries = 0; (t >= film.until || v.s > film.endS) && tries < c.ORDER.length; tries++) {
      cut = true;
      film.n++;
      film.kind = c.ORDER[film.n % c.ORDER.length];
      film.from = t;
      film.endS = Infinity;
      const k = c[film.kind.toUpperCase()];
      if (!k.LEAD) {
        // A travelling shot. Close ones sit toward the middle of the deck, where there
        // is room; the far one starts over the side the bike is not on.
        film.side = film.kind === 'heli' ? -sg : x > mid ? -1 : 1;
        film.until = t + k.TIME;
        continue;
      }
      // A still camera, set up where the bike will be in k.LEAD seconds.
      const pace = Math.max(speed, c.MIN_SPEED);
      const s = Math.min(v.s + pace * k.LEAD, track.length - 20);
      frameAt(track, s, f);
      if (film.kind === 'pass') {
        // In a split it stands on the bike's own side. If the split is still ahead,
        // nobody knows which side that will be, so this shot is passed over.
        if (f.split > 0 && !inSplit) { film.until = t; continue; }
        film.side = inSplit ? sg : Math.abs(x) > 2 ? -sg : -film.side;
        this.stand(track, R, s, film.side * (track.thMax * R - k.LIP), k.HEIGHT);
        // Level with the track, as a camera on a stand would be, not leaning with the wall.
        film.pos.copy(base); film.up.set(...f.u);
      } else {
        film.side = -sg;
        for (let i = 0; i < 3; i++) film.pos.setComponent(i, f.p[i] + f.u[i] * k.UP + f.r[i] * film.side * k.OUT);
        film.up.set(...f.u);
      }
      film.until = t + k.MAX;
      film.endS = s + pace * k.PAST;
    }

    const k = c[film.kind.toUpperCase()];
    const e = ease((t - film.from) / (k.TIME || k.MAX));
    let zoom = k.ZOOM;
    if (k.LEAD) {
      base.copy(film.pos); up.copy(film.up);
      zoom = Math.min(k.ZOOM_MAX, Math.max(1, base.distanceTo(B) / k.ZOOM_DIST));
    } else if (film.kind === 'heli') {
      // It drifts across over the top of the pipe as it flies.
      frameAt(track, v.s - k.BACK, f);
      for (let i = 0; i < 3; i++) base.setComponent(i, f.p[i] + f.u[i] * k.UP + f.r[i] * film.side * k.OUT * (1 - 1.4 * e));
      up.set(...f.u);
    } else {
      const along = k.AHEAD ? k.AHEAD[0] + (k.AHEAD[1] - k.AHEAD[0]) * e : -k.BACK;
      const cx = x + film.side * k.OUT;
      // The bike has gone into a split with the camera on the far side of the ridge: cut.
      if (inSplit && (cx * sg < 1 || frameAt(track, v.s + along, f).split <= 0)) film.until = t;
      this.stand(track, R, v.s + along, cx, k.HEIGHT);
    }
    this.pos.copy(base);
    this.up.copy(up);
    // A travelling shot holds the bike dead centre; a still camera pans after it.
    this.look.lerp(B, cut || !k.LEAD ? 1 : 1 - Math.exp(-dt * c.LOOK_RATE));
    this.zoomTo(zoom, cut ? Infinity : dt, c.ZOOM_RATE);
    this.ready = false; // the chase camera, if it comes back, starts afresh
    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);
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
