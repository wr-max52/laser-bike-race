// Third-person chase camera. "Up" follows the pipe (half-way between the track's up
// and the bike's own up) so loops and corkscrews feel like gravity bends with the track.
// The camera rides at the bike's exact distance along the track (no lag at speed);
// only its sideways angle, height and up vector are smoothed.
import * as THREE from 'three';
import { FX, WRECKS, FILM, SPLIT } from '../config.js';
import { frameAt, newFrame, surfacePoint } from '../sim/track.js';
import { hidden, clearance } from './sight.js';

const f = newFrame();
const P = [0, 0, 0], N = [0, 0, 0];
const U = new THREE.Vector3(), n = new THREE.Vector3(), T = new THREE.Vector3();
const up = new THREE.Vector3(), base = new THREE.Vector3(), B = new THREE.Vector3();
// Where a wrecked rider will be in a moment, for the film's director.
const soon = { pos: new THREE.Vector3(), s: 0, x: 0, spread: 0, off: false };
// What has just happened near the camera that it should feel: a blast, a landing. Whoever
// draws it calls `feel`; the chase camera takes note on its next frame, and the film shots
// don't (they have a shake of their own).
const F = FX.FEEL, happened = Array.from({ length: 6 }, () => ({ kind: '', at: new THREE.Vector3(), power: 0 }));
let events = 0;
export function feel(kind, at, power = 1) {
  if (events >= happened.length) return;
  const e = happened[events++];
  e.kind = kind; e.power = power; e.at.copy(at);
}
// The same for a camera that is not the chase camera (Open Street's): hand each thing felt
// since the last call to `each`, and forget them.
export function felt(each) {
  for (let i = 0; i < events; i++) each(happened[i]);
  events = 0;
}
// A shake of `q` radians, `clock` seconds in. It turns the view a hair rather than moving it,
// so what is near and what is far move alike and the road ahead stays readable.
export function shakeView(camera, clock, q, roll = 0) {
  const c = clock * F.RATE * Math.PI * 2;
  camera.rotateX(q * (0.65 * Math.sin(c) + 0.35 * Math.sin(c * 1.73 + 1)));
  camera.rotateY(q * 0.55 * (0.6 * Math.sin(c * 0.87 + 2) + 0.4 * Math.sin(c * 1.51)));
  camera.rotateZ(q * 0.7 * Math.sin(c * 0.71 + 4) - roll);
}
// The dip after a landing (`o.dip`, moving at `o.sink`) is a soft spring, stepped finely
// enough to stay calm at any frame rate.
export function settle(o, dt) {
  for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
    const d = Math.min(left, 1 / 120);
    o.sink += (-F.DIP_RATE * F.DIP_RATE * o.dip - 2 * F.DIP_DAMP * F.DIP_RATE * o.sink) * d;
    o.dip += o.sink * d;
  }
}
// How the lens gives way for a moment as a boost lights, `since` seconds ago: its zoom.
export const boostLens = (since) => { const k = since / 0.13; return k > 8 ? 1 : 1 - F.BOOST_ZOOM * k * Math.exp(1 - k); };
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
    this.rest();
  }

  // Forget anything felt.
  rest() {
    events = 0;
    this.quake = this.clock = this.dip = this.sink = this.roll = this.high = 0;
    this.kick = 99;       // seconds since a boost lit
    this.was = null;      // where round the pipe the bike was last frame
    this.lit = false;
  }

  target(track, s, th, h, dt, { back = 5.5, height = 2.3, ahead = 12 } = {}) {
    if (!this.ready) this.rest();
    this.sense(track, s, th, h, dt);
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

    this.camera.position.copy(this.pos).addScaledVector(this.up, -this.dip);
    this.camera.up.copy(this.up);
    base.copy(this.look).addScaledVector(this.up, -this.dip * 0.6);
    this.camera.lookAt(base);
    shakeView(this.camera, this.clock, this.quake, this.roll);
  }

  // Work out this frame's shake, dip, lean and lens from what the bike and the race are doing.
  sense(track, s, th, h, dt) {
    if (this.boosting && !this.lit) { this.kick = 0; this.jar(F.BOOST); }
    this.lit = this.boosting;
    if (this.jolt) { this.jar(this.jolt * F.BUMP); this.jolt = 0; }
    // Back on the deck after going over a lip.
    if (h > 0) this.high = Math.max(this.high, h);
    else if (this.high) { this.land(Math.min(1, this.high / 2.5)); this.high = 0; }
    for (let i = 0; i < events; i++) {
      const e = happened[i];
      if (e.kind === 'blast') this.jar(F.BLAST * e.power * Math.max(0, 1 - e.at.distanceTo(this.pos) / F.BLAST_REACH) ** 1.5);
      else {
        // Only the landing of the bike it follows.
        frameAt(track, s, f);
        surfacePoint(track, f, th, h, P, N);
        if (Math.hypot(P[0] - e.at.x, P[1] - e.at.y, P[2] - e.at.z) < 3) this.land(e.power);
      }
    }
    events = 0;
    this.clock += dt;
    this.quake *= Math.exp(-dt * F.FADE);
    this.kick += dt;
    settle(this, dt);
    if (dt > 0) {
      const across = this.was === null ? 0 : (th - this.was) / dt, want = Math.max(-F.ROLL_MAX, Math.min(F.ROLL_MAX, across * F.ROLL));
      this.roll += (want - this.roll) * (1 - Math.exp(-dt * F.ROLL_RATE));
      this.was = th;
    }
    this.lens(boostLens(this.kick));
  }
  jar(angle) { this.quake = Math.min(F.MAX, Math.max(this.quake, angle)); }
  land(hard) { this.sink = Math.max(this.sink, F.DIP * hard * F.DIP_RATE * 2.2); }

  // Hold still and watch a point (used for a moment after a wreck), zooming in on it
  // when it is thrown a long way off.
  watch(point, dt) {
    this.look.lerp(point, 1 - Math.exp(-dt * 5));
    this.zoomTo(Math.min(WRECKS.WATCH_ZOOM, Math.max(1, this.pos.distanceTo(this.look) / WRECKS.WATCH_DIST)), dt);
    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);
  }

  // Stand on the deck at (s, x across) and `height` above it. In a split the deck is two
  // decks with a ridge and open air between them: `keep` (+1 or -1) says which one to
  // stand on, well back from the ridge.
  stand(track, R, s, x, height, keep = 0) {
    frameAt(track, s, f);
    if (keep && f.split > 0) x = keep * Math.max(keep * x, WRECKS.CINE.RIDGE * Math.min(1, f.split / SPLIT.MARGIN_BY));
    const th = Math.max(-track.thMax + 0.12, Math.min(track.thMax - 0.12, x / R));
    surfacePoint(track, f, th, 0, P, N);
    U.set(...f.u); n.set(...N);
    up.copy(U).lerp(n, 0.5).normalize();
    base.set(...P).addScaledVector(n, height);
  }

  // Beside a rider who has gone over the lip: `back` behind them, `high` above them and
  // `out` past the side of the pipe, where nothing on the track gets in the way.
  beside(track, w, back, high, out) {
    frameAt(track, w.s, f);
    const side = w.x > 0 ? 1 : -1;
    up.set(...f.u);
    base.copy(w.pos).addScaledVector(up, high);
    for (let i = 0; i < 3; i++) base.setComponent(i, base.getComponent(i) - f.t[i] * back + f.r[i] * side * out);
  }

  // The film of your own wreck: a low shot from up the track as the wreckage comes at
  // you, an orbit around it, then a pull back and up. The view stays on the rider: it
  // pans with them and zooms in as they get further away, and if they go over the lip
  // it flies along beside them over the edge, then lets them fall away.
  //
  // That is the plan. The track twists, splits in two and has roadblocks on it, so the
  // film has a director: before each shot it tries the planned camera and a handful of
  // others (the other side, nearer, higher, a crane over the pipe), and takes the first
  // that can see the rider now and where they are heading. While a shot runs it keeps
  // checking, and once the rider has been out of sight for a moment it cuts to a camera
  // that can see them. `w` is where the rider is ({ pos, s, x, spread, off }), `t` the
  // seconds since the wreck, and `blocks` the roadblocks standing ({ list, t }), if any.
  wreckShot(track, R, w, t, dt, c = WRECKS.CINE, blocks = null) {
    if (!this.cine || t < this.cine.t) {
      this.cine = { t, s0: w.s, x0: w.x, side: w.x > 0 ? -1 : 1, stage: '', shot: null, cuts: 0, lost: 0, vs: 0, vx: 0, s: w.s, x: w.x, at: w.pos.clone(), vel: new THREE.Vector3() };
      this.look.copy(w.pos);
    }
    const cine = this.cine;
    // How fast the rider is going, as the film sees it (slow motion and all).
    if (t > cine.t && dt > 0) {
      const k = 1 - Math.exp(-dt * 12);
      cine.vel.lerp(T.copy(w.pos).sub(cine.at).divideScalar(dt), k);
      cine.vs += ((w.s - cine.s) / dt - cine.vs) * k;
      cine.vx += ((w.x - cine.x) / dt - cine.vx) * k;
    }
    cine.at.copy(w.pos); cine.s = w.s; cine.x = w.x; cine.t = t;

    const stage = w.off ? 'off' : t < c.ORBIT_AT ? 'low' : t < c.PULL_AT ? 'orbit' : 'pull';
    let cut = false;
    if (stage !== cine.stage) {
      cine.shot = this.direct(track, R, w, t, stage, c, blocks).shot;
      cine.stage = stage; cine.lost = 0; cut = true;
    } else if (cine.lost > c.LOST) {
      // The rider is out of sight. Cut, if any camera can see them; if none can, stay
      // and ask again shortly.
      const best = this.direct(track, R, w, t, stage, c, blocks);
      if (best.sees) { cine.shot = best.shot; cut = true; }
      cine.lost = 0;
    }
    if (cut) cine.cuts++;
    const roll = this.shoot(track, R, cine.shot, w, t, c, true);
    this.pos.copy(base);
    this.up.copy(up);
    const blind = this.blocked(track, this.pos, w.pos, w.s, blocks) || this.room(track, this.pos, w.s) < c.ROOM
      // A rider who has fallen too far off to make out is as good as out of sight.
      || (stage === 'off' && this.pos.distanceTo(w.pos) > c.OFF_FAR);
    cine.lost = blind ? cine.lost + dt : 0;
    cine.blind = blind;

    this.look.lerp(w.pos, cut ? 1 : 1 - Math.exp(-dt * (stage === 'off' ? 18 : 9)));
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

  // The cameras worth trying for this part of the film, the planned one first.
  ideas(track, w, t, stage, c) {
    const cine = this.cine, side = cine.side, list = [];
    if (stage === 'low') {
      // Up the track from the rider, low, as they come at it. The very first one stands
      // where the plan says; a later one goes where they will be when the shot ends.
      const first = !cine.shot, lead = Math.max(8, Math.min(26, cine.vs * (c.ORBIT_AT - t) + 5));
      const s = first ? cine.s0 : w.s, x = first ? cine.x0 : w.x, ahead = first ? c.LOW_AHEAD : lead;
      for (const [far, sd, out, h] of [[1, 1, 1, 1], [1, -1, 1, 1], [0.6, 1, 1, 1], [0.6, -1, 1, 1], [1, 1, 0.4, 2.2], [1.5, 1, 1, 1.6], [1.5, -1, 1, 1.6], [0.6, 1, 0.3, 3]]) {
        list.push({ kind: 'low', s: s + ahead * far, x: x + side * sd * c.LOW_SIDE * out, h: c.LOW_HEIGHT * h, roll: 0.14 * side * sd });
      }
    } else if (stage === 'orbit') {
      // Round the rider. If the planned one is blocked: start from somewhere else on
      // the circle, turn the other way, come in closer, go higher.
      for (const [turn, dir, r, h] of [[0, 1, 1, 1], [Math.PI, 1, 1, 1], [0, -1, 1, 1], [Math.PI / 2, 1, 1, 1], [-Math.PI / 2, 1, 1, 1], [0, 1, 0.6, 1.5], [Math.PI, 1, 0.6, 1.5], [0, 1, 0.5, 2.2]]) {
        // (A fresh orbit starts where it stands; the planned one starts on the clock.)
        list.push({ kind: 'orbit', from: cine.stage === stage ? t : c.ORBIT_AT, a: 2.4 * side + turn, dir: side * dir, r: c.ORBIT_RADIUS * r, h: c.ORBIT_HEIGHT * h });
      }
    } else if (stage === 'pull') {
      for (const [sd, out, h, back] of [[1, 1, 1, 1], [-1, 1, 1, 1], [1, 0.3, 1, 1], [-1, 0.3, 1, 1], [1, 1, 0.6, 0.7], [-1, 1, 0.6, 0.7], [1, 0.3, 0.5, 0.5]]) {
        list.push({ kind: 'pull', side: side * sd, out: c.PULL_SIDE * out, h, back });
      }
    } else {
      // In the air beside a rider who has gone over the lip.
      for (const [back, high, out] of [[1, 1, 1], [1, 2.4, 0.5], [0.6, 2, 1.6], [1.3, 3.2, -0.7], [-0.9, 1.2, 1.1], [0.4, 3.6, 0]]) {
        list.push({ kind: 'air', from: t, back: c.OFF_BACK * back, high: c.OFF_UP * high, out: c.OFF_OUT * out });
      }
    }
    // And a crane over the pipe, which sees most things: over the rider's side, over the
    // middle, out past the lip.
    const sg = w.x > 0 ? 1 : -1;
    for (const [out, back] of [[0.5, 1], [0, 1], [1.6, 1], [0.5, -1], [1.6, -1]]) {
      list.push({ kind: 'crane', s: w.s - c.CRANE_BACK * back, out: sg * track.radius * out, high: c.CRANE_UP });
    }
    return list;
  }

  // What the director asks of a camera: is the rider hidden from it, and how much clear air
  // does it have? On a track that is the track's own answer (sight.js). Open Street's film
  // (render/streetwrecks.js) has buildings to ask about as well.
  blocked(track, from, to, s, blocks) { return hidden(track, from, to, s, blocks); }
  room(track, at, s) { return clearance(track, at, s); }

  // Put `base` and `up` where this shot's camera is with the rider at `w`, `t` seconds
  // into the film. A camera that flies with the rider is only moved on when `live`.
  // Returns how far the picture is rolled over.
  shoot(track, R, shot, w, t, c, live) {
    const keep = w.x > 0 ? 1 : -1, spread = w.spread || 0;
    if (shot.kind === 'low') {
      this.stand(track, R, shot.s, shot.x, shot.h, keep);
    } else if (shot.kind === 'orbit') {
      const a = shot.a + (t - shot.from) * c.ORBIT_TURN * shot.dir, r = shot.r + spread * 0.7;
      this.stand(track, R, w.s + Math.cos(a) * r, w.x + Math.sin(a) * r, shot.h, keep);
    } else if (shot.kind === 'pull') {
      const e = ease((t - c.PULL_AT) / (c.END - c.PULL_AT));
      // Off to one side, clear of the laser wall the bike left on its way in.
      this.stand(track, R, w.s - (c.PULL_BACK + spread) * (0.6 + 0.4 * e) * shot.back, w.x + shot.side * shot.out, (c.PULL_HEIGHT[0] + (c.PULL_HEIGHT[1] - c.PULL_HEIGHT[0]) * e) * shot.h, keep);
    } else if (shot.kind === 'crane') {
      frameAt(track, shot.s, f);
      up.set(...f.u);
      for (let i = 0; i < 3; i++) base.setComponent(i, f.p[i] + f.u[i] * shot.high + f.r[i] * shot.out);
    } else if (!live || !shot.pos) {
      this.beside(track, w, shot.back, shot.high, shot.out);
      if (live) { shot.pos = base.clone(); shot.up = up.clone(); shot.last = w.pos.clone(); }
    } else {
      // The camera travels with the rider at first, then eases to a stop and watches
      // them go: from there it only turns and zooms.
      const k = 1 - ease((t - shot.from - c.OFF_HOLD) / c.OFF_EASE);
      base.copy(shot.pos.addScaledVector(T.copy(w.pos).sub(shot.last), k));
      up.copy(shot.up);
      shot.last.copy(w.pos);
    }
    return shot.roll || 0;
  }

  // Choose the camera for this part of the film: of the ones worth trying, the one that
  // sees the rider best, now and over the next second, the planned one winning a tie.
  // Returns { shot, sees }: `sees` is whether it can see the rider right now.
  direct(track, R, w, t, stage, c, blocks) {
    const cine = this.cine;
    let best = null, top = -Infinity, sees = false;
    const list = this.ideas(track, w, t, stage, c);
    for (let i = 0; i < list.length; i++) {
      const shot = list[i];
      this.shoot(track, R, shot, w, t, c, false);
      const room = this.room(track, base, w.s), near = base.distanceTo(w.pos);
      const now = room >= c.ROOM && near > c.NEAR && !this.blocked(track, base, w.pos, w.s, blocks);
      let score = now ? 4 : 0;
      // Where the rider will be shortly, going on as they are, and the camera with them.
      for (let j = 0; j < c.AHEAD.length; j++) {
        const dt = c.AHEAD[j];
        soon.off = w.off; soon.spread = w.spread; soon.s = w.s; soon.x = w.x;
        if (w.off) soon.pos.copy(w.pos).addScaledVector(cine.vel, dt);
        else {
          // On the deck they follow the track round, whichever way it bends.
          soon.s = Math.min(track.length, w.s + cine.vs * dt);
          soon.x = Math.max(-track.thMax * R, Math.min(track.thMax * R, w.x + cine.vx * dt));
          surfacePoint(track, frameAt(track, soon.s, f), soon.x / R, 0, P, N);
          soon.pos.set(...P).addScaledVector(n.set(...N), c.AIM);
        }
        this.shoot(track, R, shot, soon, t + dt, c, false);
        if (this.room(track, base, soon.s) >= c.ROOM && !this.blocked(track, base, soon.pos, soon.s, blocks)) score += 1.5 / (j + 1);
      }
      // Earlier on the list is closer to the plan, and the crane is the last resort.
      score -= i * 0.12 + (shot.kind === 'crane' ? 1 : 0);
      if (score > top) { top = score; best = shot; sees = now; }
    }
    return { shot: best, sees };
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

  // A hard bounce jolts the view, by about this many meters.
  shake(amount) {
    this.jolt = Math.max(this.jolt || 0, amount);
  }
}
