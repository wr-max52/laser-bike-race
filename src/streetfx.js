// Open Street, what the ride feels like beyond the bikes and their walls: the ring and dust of
// a hop, the whoosh of a rival or a laser wall only just missed, a rival's wreck heard from
// as far off as it is, and everything that goes off when a shield takes a hit for you. Each
// is the race's own effect (main.js, hopfx.js), told where things are on flat ground.
import * as THREE from 'three';
import { STREET, TRAIL } from './config.js';
import { Rings } from './render/rings.js';
import { inkOf } from './render/powerups.js';

const F = STREET.FX, PLAYER = 'you';
const at3 = new THREE.Vector3(), FLAT = new THREE.Quaternion();

// How near the point (px, pz) is to the stretch (ax, az)-(bx, bz), and which way it lies.
const gap = { d: 0, x: 0, z: 0 };
function gapTo(px, pz, ax, az, bx, bz) {
  const ux = bx - ax, uz = bz - az, len2 = ux * ux + uz * uz, t = len2 ? Math.max(0, Math.min(1, ((px - ax) * ux + (pz - az) * uz) / len2)) : 0;
  gap.x = ax + ux * t; gap.z = az + uz * t;
  gap.d = Math.hypot(px - gap.x, pz - gap.z);
  return gap.d;
}

// `g` is what main.js shares with the mode, `riders` and `cam` the mode's own, and `sfx`
// the sounds (src/audio.js).
export function createStreetFx(g, riders, cam, sfx) {
  const rings = Rings.of(g.scene), pipe = rings.mesh.material.uniforms;
  const side = new Map();  // rival id -> was it ahead of the player a moment ago
  let street = null, me = null, bent = 0, close = null, closeAt = -9;

  function start(ride) {
    // Rings of light run out over a pipe's deck and bend with it. Here the deck is flat.
    if (!street) bent = pipe.uRadius.value;
    pipe.uRadius.value = 1e4;
    street = ride; me = street.bikes[0];
    side.clear(); close = null; closeAt = -9;
  }
  function stop() {
    if (!street) return;
    pipe.uRadius.value = bent;
    g.hopFx.flatJets([], null, null);
    street = me = null;
  }

  const colorOf = (b) => riders.seats[b.seat].model.color;
  // How far right of the player's nose something is, as a stereo position.
  const panOf = (x, z) => Math.max(-1, Math.min(1, ((z - me.z) * Math.cos(me.a) - (x - me.x) * Math.sin(me.a)) / 5));

  // One of the street's events, before the mode has dealt with it.
  function event(e) {
    const b = e.id === PLAYER ? me : street.bikes.find((o) => o.id === e.id);
    if (e.type === 'hop' || e.type === 'land') {
      if (b && Math.hypot(b.x - me.x, b.z - me.z) < F.HOP_SEEN) g.hopFx.flat(b, colorOf(b), e.type === 'land');
    } else if (e.type === 'wreck' && e.id !== PLAYER) {
      // A rival's wreck is as loud as it is near, and on the side it is on.
      const far = Math.hypot(e.x - me.x, e.z - me.z);
      if (far < F.HEARD) sfx.crash({ vol: 0.75 / (1 + far / 45), pan: panOf(e.x, e.z), laser: !!e.cause.laser });
    } else if (e.type === 'shield' && b && Math.hypot(b.x - me.x, b.z - me.z) < F.HOP_SEEN) {
      // The bubble breaking is drawn with the bike (streetpickups.js). Under it a ring runs
      // out over the road in the color of the layer that went, and sparks fly from the hit.
      const ink = inkOf('shield', e.left + 1).color;
      rings.add(at3.set(b.x, 0, b.z), FLAT, ink, { r0: 1, r1: F.SAVE_RING, life: 0.55, gain: 1.8, white: 0.8 });
      rings.add(at3, FLAT, ink, { r0: 0.5, r1: F.SAVE_RING * 0.55, life: 0.4, gain: 1.2, white: 0.5, wait: 0.08 });
      riders.scrape({ id: 'save' + b.id, x: b.x + Math.cos(b.a), z: b.z + Math.sin(b.a), nx: -Math.cos(b.a), nz: -Math.sin(b.a), hard: true }, b.v * 1.5);
      if (e.id !== PLAYER) return;
      // Yours: nobody should ride on not knowing what just happened.
      sfx.shieldBreak();
      sfx.bump();
      cam.shake = F.SAVE_SHAKE;
      g.flash();
      const what = e.from.laser ? `${street.bikes.find((o) => o.id === e.from.laser)?.name || 'A RIVAL'}'S LASER WALL` : 'A ROADBLOCK';
      g.banner(`SHIELD SAVED YOU<small>FROM ${what}${e.left > 0 ? ` · ${e.left} LEFT` : ''}</small>`, 1.6);
    }
  }

  // Once a tick: whooshes, as in a race. A rival going by close, and a laser wall only just missed.
  function tick() {
    if (!me.alive) { side.clear(); close = null; return; }
    const dx = Math.cos(me.a), dz = Math.sin(me.a);
    let near = F.NEAR, nx = 0, nz = 0;
    for (const o of street.bikes) {
      if (o === me) continue;
      const rx = o.x - me.x, rz = o.z - me.z, ahead = rx * dx + rz * dz > 0, was = side.get(o.id);
      if (!o.alive || Math.abs(rx) > F.PASS * 3 || Math.abs(rz) > F.PASS * 3) side.delete(o.id);
      else {
        side.set(o.id, ahead);
        if (was !== undefined && was !== ahead && Math.hypot(rx, rz) < F.PASS) sfx.whoosh(panOf(o.x, o.z), 0.55);
      }
      if (!o.alive || me.air) continue;
      // Its wall, newest end first, as far back as it still stands.
      const pts = o.trail;
      for (let k = pts.length - 1; k > 0; k--) {
        const q = pts[k], p = pts[k - 1];
        if (street.t - p.t > STREET.WALL_LIFE) break;
        if (p.gap || q.gap || Math.abs(q.x - me.x) > 8 || Math.abs(q.z - me.z) > 8) continue;
        if (gapTo(me.x, me.z, p.x, p.z, q.x, q.z) < near) { near = gap.d; nx = gap.x; nz = gap.z; }
      }
    }
    // A shield has just taken a hit from this very wall: that was no near miss.
    if (me.invuln > 0) close = null;
    else if (near < F.NEAR) {
      // Sparks jump from the wall to the bike for as long as it is this close.
      const away = near || 1;
      riders.scrape({ id: 'near', x: nx, z: nz, nx: (me.x - nx) / away, nz: (me.z - nz) / away, hard: false }, me.v, F.NEAR_SPARKS);
      if (!close || near < close.d) close = { d: near, pan: panOf(nx, nz) };
    } else if (close) {
      // The whoosh and the jolt come as the wall is left behind, so one that is then hit gets none.
      if (street.t - closeAt > F.NEAR_EVERY) {
        closeAt = street.t;
        const k = 1 - Math.max(0, close.d - TRAIL.HALF_WIDTH) / (F.NEAR - TRAIL.HALF_WIDTH);
        sfx.whoosh(close.pan, 0.5 + 0.5 * k);
        cam.shake = Math.max(cam.shake, F.NEAR_SHAKE * k);
      }
      close = null;
    }
  }

  // Once a frame: the thruster under a bike that is in the air. `view` is where each is drawn.
  function frame(view) {
    g.hopFx.flatJets(street.bikes, (b) => view.get(b.id) || b, colorOf);
  }

  return { start, stop, event, tick, frame };
}
