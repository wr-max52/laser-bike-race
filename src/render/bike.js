// Light-cycle bike with a cyborg rider. The model faces -Z with +Y up.
//   root   placed on the track by the caller
//   lean   tilts into turns
//   wheels spin with speed
// Dark armored panels carry bright neon edges in the bike's color; the glow pass
// makes those edges bloom.
import * as THREE from 'three';

const DARK = '#090912';
const ARMOR = '#171729';
const SKIN = '#c9cde0';

function solid(geo, color) {
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
}

// A dark part outlined in neon.
function panel(geo, fill, edge) {
  const m = solid(geo, fill);
  m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: edge })));
  return m;
}

function boxAt(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

const additive = (color, opacity) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

// Side profile of the bodywork (u = forward, v = up), extruded to the bike's width.
function bodyGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-1.22, 0.42);
  s.lineTo(-1.34, 0.78);   // tail
  s.lineTo(-1.08, 0.96);
  s.lineTo(-0.52, 0.9);    // seat
  s.lineTo(-0.18, 0.84);
  s.lineTo(0.18, 1.04);    // tank hump
  s.lineTo(0.72, 1.0);
  s.lineTo(1.18, 0.74);    // swept nose
  s.lineTo(1.42, 0.5);
  s.lineTo(1.2, 0.36);
  s.lineTo(0.5, 0.42);     // belly between the wheels
  s.lineTo(-0.5, 0.42);
  s.lineTo(-1.22, 0.42);
  const width = 0.44;
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
  g.rotateY(Math.PI / 2); // shape u → -Z (forward), extrude depth → +X
  g.translate(-width / 2, 0, 0);
  return g;
}

function wheel(color) {
  const w = new THREE.Group();
  const tyre = solid(new THREE.CylinderGeometry(0.42, 0.42, 0.36, 14), DARK);
  tyre.rotation.z = Math.PI / 2;
  w.add(tyre);
  const rimGeo = new THREE.TorusGeometry(0.4, 0.045, 4, 18);
  for (const x of [-0.2, 0.2]) {
    const rim = solid(rimGeo, color);
    rim.rotation.y = Math.PI / 2;
    rim.position.x = x;
    w.add(rim);
  }
  // Spokes make the spin visible.
  const spokeGeo = new THREE.BoxGeometry(0.03, 0.7, 0.05);
  for (const x of [-0.2, 0.2]) {
    for (let k = 0; k < 3; k++) {
      const sp = solid(spokeGeo, color.clone().multiplyScalar(0.6));
      sp.position.x = x;
      sp.rotation.x = (k * Math.PI) / 3;
      w.add(sp);
    }
  }
  return w;
}

function rider(color) {
  const r = new THREE.Group();
  // Legs tucked along the body
  r.add(panel(boxAt(0.14, 0.16, 0.62, -0.25, 0.92, -0.02), ARMOR, color));
  r.add(panel(boxAt(0.14, 0.16, 0.62, 0.25, 0.92, -0.02), ARMOR, color));
  r.add(solid(boxAt(0.13, 0.36, 0.14, -0.26, 0.72, -0.34), ARMOR));
  r.add(solid(boxAt(0.13, 0.36, 0.14, 0.26, 0.72, -0.34), ARMOR));

  // Torso pitched forward over the tank
  const torso = new THREE.Group();
  torso.position.set(0, 1.02, 0.45);
  torso.rotation.x = -1.05;
  torso.add(panel(boxAt(0.44, 0.66, 0.3, 0, 0.33, 0), ARMOR, color));
  torso.add(solid(boxAt(0.06, 0.56, 0.04, 0, 0.33, 0.17), color));          // glowing spine
  torso.add(panel(boxAt(0.2, 0.14, 0.34, -0.29, 0.6, 0), DARK, color));     // shoulder pads
  torso.add(panel(boxAt(0.2, 0.14, 0.34, 0.29, 0.6, 0), DARK, color));
  r.add(torso);

  // Arms reaching to the bars
  const armGeo = new THREE.BoxGeometry(0.11, 0.11, 0.62);
  for (const x of [-0.3, 0.3]) {
    const a = solid(armGeo, ARMOR);
    a.position.set(x, 1.14, -0.28);
    a.rotation.x = 0.55;
    r.add(a);
  }

  // Helmet with a wraparound visor and a fin
  const head = new THREE.Group();
  head.position.set(0, 1.42, -0.2);
  head.add(panel(boxAt(0.32, 0.3, 0.38, 0, 0, 0), SKIN, '#ffffff'));
  head.add(solid(boxAt(0.34, 0.09, 0.24, 0, 0.02, -0.1), color));            // visor
  head.add(solid(boxAt(0.04, 0.08, 0.34, 0, 0.18, 0.02), color));            // fin
  r.add(head);
  return r;
}

export function makeBike(hex) {
  const color = new THREE.Color(hex);
  const root = new THREE.Group();
  const lean = new THREE.Group();
  root.add(lean);

  lean.add(panel(bodyGeometry(), DARK, color));
  // Neon side stripes and a light bar on the nose
  lean.add(solid(boxAt(0.56, 0.05, 1.9, 0, 0.62, 0.05), color));
  lean.add(solid(boxAt(0.4, 0.06, 0.08, 0, 0.66, -1.42), '#ffffff'));
  lean.add(solid(boxAt(0.36, 0.08, 0.06, 0, 0.82, 1.38), '#ff2a3a'));       // tail light
  lean.add(panel(boxAt(0.36, 0.16, 0.28, 0, 1.12, -0.6), DARK, color));     // dash
  lean.add(solid(boxAt(0.7, 0.05, 0.05, 0, 1.18, -0.6), ARMOR));             // handlebars

  const wheels = [];
  for (const z of [-0.88, 0.9]) {
    const w = wheel(color);
    w.position.set(0, 0.42, z);
    lean.add(w);
    wheels.push(w);
  }

  lean.add(rider(color));

  // Underglow on the track
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 3.0), additive(color, 0.22));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.05;
  root.add(glow);

  // Boost exhaust: a hot core inside a colored plume
  const flame = new THREE.Group();
  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.6, 6), additive(color, 0.5));
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.09, 1.0, 6), additive('#ffffff', 0.7));
  for (const c of [plume, core]) c.rotation.x = Math.PI / 2;
  plume.position.z = 0.9;
  core.position.z = 0.6;
  flame.add(plume, core);
  flame.position.set(0, 0.72, 1.4);
  lean.add(flame);

  const shield = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.8, 1),
    new THREE.MeshBasicMaterial({ color: '#ffd400', wireframe: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  shield.position.y = 0.85;
  root.add(shield);

  return { root, lean, wheels, flame, shield, color };
}
