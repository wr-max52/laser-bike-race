// Laser bikes and their riders. Every color has its own machine: a different frame,
// wheels and silhouette, and a rider dressed to match. They all handle the same;
// only the look differs.
//
// A model faces -Z with +Y up:
//   root     placed on the track by the caller
//   lean     tilts into turns
//   machine  the bike itself: frame, wheels, controls, lights and boost flames
//   rider    the cyborg on top (null when built without one)
//   wheels   spin with speed (each has userData.spin = the axis it turns on)
//   moving   other parts of the machine that move, for animateMachine
//   flame    boost exhausts, one child per thruster
// The machine and the rider are separate groups under `lean`, so a crash can throw
// them apart. Nothing in the rider is needed by the machine: seat, bars and pegs
// all belong to the bike.
//
// Parts are modelled from small coloured pieces and then welded: each group ends up
// as one lit mesh, one glowing mesh and one set of lines, with the colours stored
// per vertex. The lit mesh takes the circuit's light and reflections; the neon is drawn
// brighter than white, which is what the glow pass picks up.
//
// Who lives where: bike/kit.js has the paints, materials and the weld, bike/parts.js the
// small parts, bike/machines.js the eight bikes, bike/riders.js the eight riders, and
// bike/motion.js what a bike is doing, for the two animation hooks.
import * as THREE from 'three';
import { COLORS } from '../config.js';
import { makeKit, makeMats, weld, additive } from './bike/kit.js';
import { disposeMaterial } from './materials.js';
import { DESIGNS } from './bike/machines.js';
import { makeRider } from './bike/riders.js';

export { setSurface } from './bike/kit.js';
export { animateMachine } from './bike/machines.js';
export { animateRider } from './bike/riders.js';
export { newMotion, readMotion } from './bike/motion.js';

export function designFor(hex) {
  const c = COLORS.find((x) => x.hex === hex);
  return c && DESIGNS[c.design] ? c.design : 'spectre';
}

// Build the model for a color. `rider: false` leaves the saddle empty.
export function makeBike(hex, { rider: withRider = true, loose = false } = {}) {
  const design = designFor(hex);
  const k = makeKit(hex, design);
  const mats = makeMats(k, design);
  const root = new THREE.Group();
  const lean = new THREE.Group();
  const machine = new THREE.Group();
  machine.name = 'machine';
  root.add(lean);
  lean.add(machine);

  const { wheels, exhausts, hover = false, moving = [] } = DESIGNS[design](k, machine);
  weld(machine, mats);
  // Parts that move on their own are welded each by themselves, so each costs a draw or two.
  for (const w of [...wheels, ...moving]) weld(w, mats);

  let rider = null;
  if (withRider) {
    rider = makeRider(k, design, loose, mats);
    rider.name = 'rider';
    lean.add(rider);
    // Each stretch of a loose limb is welded on its own, so it can turn on its joint.
    for (const l of rider.userData.limbs) weld(l.pivot, mats);
    weld(rider, mats);
  }

  // Boost exhaust: a hot core inside a colored plume, one per thruster.
  const flame = new THREE.Group();
  const scale = exhausts.length > 1 ? 0.75 : 1;
  for (const [x, y, z] of exhausts) {
    const f = new THREE.Group();
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.22 * scale, 1.6, 6), additive(k.color, 0.5));
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.09 * scale, 1.0, 6), additive('#ffffff', 0.7));
    for (const c of [plume, core]) c.rotation.x = Math.PI / 2;
    plume.position.z = 0.8;
    core.position.z = 0.5;
    f.add(plume, core);
    f.position.set(x, y, z);
    flame.add(f);
  }
  machine.add(flame);

  return { root, lean, machine, rider, wheels, moving, flame, color: k.color, hover, design, mats };
}

// Turn the wheels (or rotors) for a distance travelled.
export function spinWheels(model, distance) {
  for (const w of model.wheels) w.rotation[w.userData.spin] -= distance / w.userData.radius;
}

export function disposeBike(model) {
  model.root.traverse((o) => {
    if (!o.isSprite) o.geometry?.dispose(); // sprites all share one
    for (const m of [].concat(o.material || [])) disposeMaterial(m);
  });
}
