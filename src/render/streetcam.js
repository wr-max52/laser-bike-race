// Open Street's chase camera: behind and above the bike, swinging round after it as it
// turns. It is pulled in when a building would come between it and the bike.
import * as THREE from 'three';
import { STREET } from '../config.js';
import { look } from '../sim/city.js';

const C = STREET.CAMERA;
const sight = { d: 0, hit: 0 }, aim = new THREE.Vector3();

export class StreetCam {
  constructor(camera) {
    this.camera = camera;
    this.a = 0;          // the heading the camera is looking along
    this.back = C.BACK;
    this.tilt = 0;
    this.shake = 0;
    this.ready = false;
  }

  // `at` is where the bike is drawn: { x, z, a, hop }. `steer` leans the picture a little.
  follow(city, at, steer, boosting, dt) {
    if (!this.ready) { this.a = at.a; this.back = C.BACK; this.tilt = 0; this.ready = true; }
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
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const j = this.shake * 0.25;
    this.camera.position.set(at.x - dx * this.back + (Math.random() - 0.5) * j, C.UP + squeeze * 1.6 + (at.hop || 0) * 0.55 + (Math.random() - 0.5) * j, at.z - dz * this.back);
    aim.set(at.x + dx * C.AHEAD, 1.1 + (at.hop || 0) * 0.5, at.z + dz * C.AHEAD);
    this.camera.up.set(-dz * this.tilt, 1, dx * this.tilt).normalize();
    this.camera.lookAt(aim);
  }
}
