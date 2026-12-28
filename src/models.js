// Low-poly models for people, vehicles and pushcarts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasTexture, fitText, pick } from './util.js';
import { surface, contactShadow } from './pbr.js';
import { makeHuman, animateHuman } from './people.js';
export { makeHuman, animateHuman };

const BOX = new THREE.BoxGeometry(1, 1, 1);
const BALL = new THREE.SphereGeometry(0.5, 14, 10);
// a tyre with rounded shoulders, one unit across and one unit wide
const WHEEL = new THREE.LatheGeometry([[0, -0.42], [0.3, -0.42], [0.34, -0.5], [0.44, -0.48], [0.5, -0.3], [0.5, 0.3], [0.44, 0.48], [0.34, 0.5], [0.3, 0.42], [0, 0.42]].map(([r, y]) => new THREE.Vector2(r, y)), 24);
WHEEL.rotateZ(Math.PI / 2);
const CONE = new THREE.ConeGeometry(0.5, 1, 18);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
CYL.rotateZ(Math.PI / 2);

let KIND = 'paint'; // surface used by parts that don't name one
const mats = new Map();
export function mat(color, kind = KIND) {
  const key = kind + color;
  let m = mats.get(key);
  if (!m) mats.set(key, (m = surface(kind, { color })));
  return m;
}
const rounded = new Map();
function roundedBox(sx, sy, sz, soft) {
  const key = [sx, sy, sz, soft].join();
  let g = rounded.get(key);
  if (!g) rounded.set(key, (g = new RoundedBoxGeometry(sx, sy, sz, 1, Math.min(Math.min(sx, sy, sz) * soft, 0.16))));
  return g;
}
export function part(parent, color, sx, sy, sz, x, y, z, geo = BOX, kind) {
  const material = typeof color === 'number' ? mat(color, kind) : color;
  // real edges are never perfectly sharp, so round anything big enough to show it
  const soft = geo === BOX && Math.min(sx, sy, sz) > 0.045;
  const m = new THREE.Mesh(soft ? roundedBox(sx, sy, sz, KIND === 'hide' ? 0.45 : 0.3) : geo, material);
  if (!soft) m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = Math.max(sx, sy, sz) > 0.25;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
const merged = new Map(); // one vertex-coloured material per surface kind
/** Fold the still parts under root into one mesh per surface kind, to save draw calls. */
export function bake(root, skip = []) {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const bins = new Map();
  const done = [];
  const visit = (o) => {
    if (skip.includes(o)) return;
    const kind = o.isMesh && !o.userData.blob && !o.material.transparent && o.material.userData.kind;
    if (kind) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(toRoot.clone().multiply(o.matrixWorld));
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'aKind'].includes(name)) g.deleteAttribute(name);
      if (kind !== 'body') {
        const col = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < col.length; i += 3) o.material.color.toArray(col, i);
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
      g.clearGroups();
      if (!bins.has(kind)) bins.set(kind, { list: [], shadow: false });
      bins.get(kind).list.push(g);
      bins.get(kind).shadow ||= o.castShadow;
      done.push(o);
    }
    o.children.forEach(visit);
  };
  [...root.children].forEach(visit);
  for (const o of done) o.removeFromParent();
  for (const [kind, { list, shadow }] of bins) {
    if (!merged.has(kind)) merged.set(kind, surface(kind, { vertexColors: true }));
    const m = new THREE.Mesh(mergeGeometries(list, false), merged.get(kind));
    m.castShadow = shadow;
    m.receiveShadow = true;
    root.add(m);
  }
}

export function wheel(parent, x, y, z, r, w = 0.18) {
  const tyre = part(parent, 0x161616, w, r * 2, r * 2, x, y, z, WHEEL, 'rubber');
  const rim = new THREE.Mesh(CYL, mat(0xb8bcc2, 'metal'));
  rim.scale.set(1.04, 0.56, 0.56);
  tyre.add(rim);
  const cap = new THREE.Mesh(BALL, mat(0x6f747c, 'metal'));
  cap.scale.set(1.2, 0.2, 0.2);
  tyre.add(cap);
  return tyre;
}

const SHIRT = [0x9f2b3f, 0x2f558f, 0xd9d6cc, 0x3d6b4a, 0xb7832f, 0x5d4a80, 0x2e6663, 0xa24b6c, 0x4b5563];

export function plateTexture(text) {
  return canvasTexture(256, 72, (g, w, h) => {
    g.fillStyle = '#facc15';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#111';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    fitText(g, text, w / 2, h / 2 + 2, w - 14, 40);
  });
}

/** Auto-rickshaw facing +z. Returns {group, wheels, frontPivot, wiper, cabin, blinkers, lamp} */
export function makeAuto(player = false, body = 0x166534, canopy = 0xfacc15) {
  const g = new THREE.Group();
  KIND = 'paint';
  contactShadow(g, 2.3, 3.4);
  const cabin = new THREE.Group(); // hidden pieces in first person
  g.add(cabin);
  const YEL = canopy;
  // floor, rear engine box, sides
  part(g, 0x1f1f1f, 1.5, 0.12, 2.3, 0, 0.5, -0.15);
  part(g, body, 1.56, 0.62, 0.62, 0, 0.82, -1.15);
  part(cabin, 0x7f1d1d, 1.34, 0.18, 0.5, 0, 0.98, -0.72);
  part(cabin, 0x7f1d1d, 1.34, 0.6, 0.12, 0, 1.32, -0.98);
  for (const s of [-1, 1]) {
    part(g, body, 0.08, 0.42, 1.0, s * 0.76, 0.76, -0.55);
    part(cabin, 0x222222, 0.07, 1.15, 0.07, s * 0.72, 1.45, -1.28);
    part(g, 0x222222, 0.06, 1.25, 0.06, s * 0.66, 1.4, 0.72);
    part(g, body, 0.3, 0.14, 0.75, s * 0.72, 0.74, -0.95);
  }
  part(cabin, body, 1.56, 0.7, 0.06, 0, 1.45, -1.43);
  part(cabin, YEL, 1.62, 0.14, 2.15, 0, 2.08, -0.33);
  part(cabin, YEL, 1.5, 0.08, 1.8, 0, 2.18, -0.35);
  // driver bulkhead, seat, nose
  part(g, 0x222222, 0.5, 0.14, 0.34, 0, 0.98, 0.12);
  part(g, body, 1.3, 0.5, 0.1, 0, 0.8, 0.86);
  part(g, body, 0.82, 0.55, 0.34, 0, 0.8, 1.05);
  part(g, YEL, 1.34, 0.08, 0.14, 0, 1.08, 0.82);
  const frame = 0x222222;
  part(g, frame, 1.36, 0.06, 0.06, 0, 2.0, 0.72);
  const glass = new THREE.MeshStandardMaterial({ color: 0x9ec5e0, roughness: 0.04, metalness: 0.7, transparent: true, opacity: 0.2, depthWrite: false });
  part(g, glass, 1.3, 0.86, 0.02, 0, 1.55, 0.73).castShadow = false;
  const frontPivot = new THREE.Group();
  frontPivot.position.set(0, 0.3, 1.18);
  g.add(frontPivot);
  const wheels = [wheel(frontPivot, 0, 0, 0, 0.3, 0.16), wheel(g, -0.76, 0.32, -0.95, 0.32), wheel(g, 0.76, 0.32, -0.95, 0.32)];
  part(frontPivot, body, 0.34, 0.1, 0.66, 0, 0.36, 0);
  part(frontPivot, 0x333333, 0.07, 0.8, 0.07, 0, 0.6, -0.34);
  part(frontPivot, 0x111111, 0.72, 0.06, 0.06, 0, 0.98, -0.6);
  const lamp = part(g, new THREE.MeshBasicMaterial({ color: 0xfff7c2 }), 0.24, 0.18, 0.08, 0, 0.95, 1.24);
  const tail = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  const blinkL = new THREE.MeshBasicMaterial({ color: 0x5a3a05 });
  const blinkR = new THREE.MeshBasicMaterial({ color: 0x5a3a05 });
  for (const s of [-1, 1]) {
    part(g, tail, 0.18, 0.14, 0.05, s * 0.56, 0.9, -1.47);
    // +x is the driver's left when facing +z
    const bm = s > 0 ? blinkL : blinkR;
    part(g, bm, 0.12, 0.12, 0.06, s * 0.72, 0.9, -1.48);
    part(g, bm, 0.1, 0.1, 0.08, s * 0.44, 0.92, 1.18);
    part(g, 0x333333, 0.1, 0.16, 0.04, s * 0.82, 1.55, 0.76);
  }
  const wiper = new THREE.Group();
  wiper.position.set(0, 1.13, 0.76);
  part(wiper, 0x0a0a0a, 0.035, 0.6, 0.02, 0, 0.3, 0);
  g.add(wiper);
  let slogan = null;
  let fairy = null;
  if (player) {
    fairy = new THREE.Group();
    const bulbs = [0xff4d6d, 0xffd166, 0x4ade80, 0x60a5fa].map((c) => new THREE.MeshBasicMaterial({ color: c }));
    let n = 0;
    const bulb = (x, y, z) => part(fairy, bulbs[n++ % 4], 0.07, 0.07, 0.07, x, y, z, BALL).castShadow = false;
    for (let z = -1.38; z < 0.75; z += 0.19) for (const x of [-0.82, 0.82]) bulb(x, 2.02, z);
    for (let x = -0.76; x < 0.8; x += 0.19) bulb(x, 2.02, -1.45);
    fairy.visible = false;
    cabin.add(fairy);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.25), new THREE.MeshBasicMaterial({ map: plateTexture('MP04 RA 2526') }));
    plate.position.set(0, 0.65, -1.47);
    plate.rotation.y = Math.PI;
    g.add(plate);
    slogan = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.28), new THREE.MeshBasicMaterial({ map: plateTexture('भोपाल की शान') }));
    slogan.position.set(0, 1.62, -1.47);
    slogan.rotation.y = Math.PI;
    cabin.add(slogan);
  } else bake(g);
  return { group: g, wheels, frontPivot, wiper, cabin, lamp, tail, blinkL, blinkR, slogan, fairy };
}

export function makeTwoWheeler(rng) {
  const g = new THREE.Group();
  KIND = 'paint';
  contactShadow(g, 1.1, 2.1);
  const col = pick(rng, SHIRT);
  wheel(g, 0, 0.3, 0.62, 0.3, 0.1);
  wheel(g, 0, 0.3, -0.62, 0.3, 0.1);
  part(g, col, 0.28, 0.32, 1.1, 0, 0.6, -0.05);
  part(g, 0x222222, 0.6, 0.05, 0.05, 0, 1.08, 0.48);
  part(g, col, 0.16, 0.55, 0.14, 0, 0.75, 0.5);
  const rider = makeHuman(rng);
  rider.position.set(0, 0.12, -0.15);
  const l = rider.userData.limbs;
  l.legL.rotation.x = l.legR.rotation.x = -1.2;
  l.armL.rotation.x = l.armR.rotation.x = -0.75;
  const b = rider.userData.bends;
  b.legL.rotation.x = b.legR.rotation.x = 1.25;
  b.armL.rotation.x = b.armR.rotation.x = -0.55;
  // a seated rider never moves, so keep just the detailed figure and fold it into the bike
  for (const c of [...rider.children]) rider.remove(c);
  rider.add(rider.userData.near);
  KIND = 'paint';
  part(rider, col, 0.27, 0.24, 0.3, 0, 1.69, -0.01, BALL);
  g.add(rider);
  bake(g);
  return g;
}

export function makeCar(rng) {
  const g = new THREE.Group();
  KIND = 'paint';
  contactShadow(g, 2.5, 4.6);
  const col = pick(rng, [0xf1f5f9, 0x94a3b8, 0x991b1b, 0x1e40af, 0x1f2937, 0xd4a017]);
  part(g, col, 1.8, 0.55, 3.8, 0, 0.72, 0);
  part(g, col, 1.66, 0.55, 1.9, 0, 1.25, -0.3);
  part(g, 0x26374d, 1.7, 0.36, 1.7, 0, 1.28, -0.3);
  for (const x of [-0.86, 0.86]) for (const z of [1.25, -1.25]) wheel(g, x, 0.36, z, 0.36, 0.24);
  part(g, 0xfff3b0, 1.5, 0.14, 0.05, 0, 0.75, 1.91);
  part(g, 0x991b1b, 1.5, 0.14, 0.05, 0, 0.75, -1.91);
  bake(g);
  return g;
}

export function makeBus() {
  const g = new THREE.Group();
  KIND = 'paint';
  contactShadow(g, 3.6, 9.6);
  part(g, 0xdc2626, 2.6, 2.3, 8.4, 0, 1.75, 0);
  part(g, 0x26374d, 2.64, 0.8, 7.6, 0, 2.15, -0.2);
  part(g, 0xf8fafc, 2.62, 0.18, 8.42, 0, 2.98, 0);
  part(g, 0x26374d, 2.3, 1.1, 0.05, 0, 2.05, 4.22);
  for (const x of [-1.25, 1.25]) for (const z of [2.8, -2.8]) wheel(g, x, 0.55, z, 0.55, 0.35);
  bake(g);
  return g;
}

/** Vendor pushcart with goods, umbrella and a warm bulb. kind: fruit | chaat | tea | snacks */
export function makeThela(rng, kind, bulbMat, glowMat) {
  const g = new THREE.Group();
  KIND = 'wood';
  contactShadow(g, 2.6, 1.7);
  part(g, 0x8b5a2b, 1.9, 0.14, 1.1, 0, 0.92, 0);
  for (const x of [-0.85, 0.85]) {
    wheel(g, x, 0.42, 0.3, 0.42, 0.08);
    part(g, 0x5b3a1b, 0.08, 0.8, 0.08, x, 0.5, -0.45);
  }
  part(g, 0x5b3a1b, 1.9, 0.06, 0.06, 0, 1.05, -0.7);
  if (kind === 'fruit') {
    [0xf97316, 0xfacc15, 0xdc2626].forEach((c, i) => {
      part(g, 0x6b4f2e, 0.56, 0.14, 0.9, -0.62 + i * 0.62, 1.06, 0);
      for (let k = 0; k < 9; k++) part(g, c, 0.19, 0.19, 0.19, -0.79 + i * 0.62 + (k % 3) * 0.17, 1.18 + (k === 4 ? 0.12 : 0), -0.25 + Math.floor(k / 3) * 0.25, BALL);
    });
  } else if (kind === 'tea') {
    part(g, 0x9ca3af, 0.5, 0.45, 0.5, -0.45, 1.22, 0, WHEEL).rotation.z = Math.PI / 2;
    for (let i = 0; i < 6; i++) part(g, 0xfde68a, 0.1, 0.16, 0.1, 0.1 + i * 0.13, 1.07, 0.2);
  } else {
    part(g, 0x9ca3af, 0.8, 0.12, 0.8, -0.4, 1.05, 0);
    part(g, 0xd97706, 0.5, 0.3, 0.5, -0.4, 1.2, 0, CONE);
    for (let i = 0; i < 3; i++) part(g, [0x65a30d, 0xfbbf24, 0xb91c1c][i], 0.22, 0.28, 0.22, 0.25 + i * 0.26, 1.13, -0.15);
  }
  part(g, 0x52525b, 0.06, 1.7, 0.06, 0.6, 1.8, -0.35);
  part(g, pick(rng, SHIRT), 2.5, 0.55, 2.0, 0.3, 2.85, -0.1, CONE, 'fabric');
  part(g, bulbMat, 0.16, 0.2, 0.16, 0.2, 2.35, -0.1, BALL).castShadow = false;
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(3.2, 3.2, 1);
  glow.position.set(0.2, 2.2, -0.1);
  g.add(glow);
  bake(g);
  return g;
}

export function makeUmbrella(color) {
  const g = new THREE.Group();
  KIND = 'fabric';
  part(g, 0x222222, 0.03, 0.9, 0.03, 0.2, 1.8, 0.05);
  part(g, color, 1.15, 0.32, 1.15, 0.2, 2.3, 0.05, CONE);
  bake(g);
  return g;
}

/** A street cow facing +z, with parts that can be posed. */
export function makeCow(rng) {
  const g = new THREE.Group();
  KIND = 'hide';
  contactShadow(g, 1.3, 2.3);
  const hide = pick(rng, [0xf1ede4, 0xd8cbb5, 0x8a5a3b, 0x4a3b32, 0xc9b79c]);
  const body = new THREE.Group();
  g.add(body);
  part(body, hide, 0.7, 0.7, 1.45, 0, 1.0, 0);
  part(body, hide, 0.45, 0.3, 0.4, 0, 1.42, 0.45, BALL);
  const head = new THREE.Group();
  head.position.set(0, 1.2, 0.72);
  part(head, hide, 0.32, 0.36, 0.45, 0, 0.14, 0.2);
  part(head, 0x3b302a, 0.26, 0.18, 0.14, 0, 0.04, 0.46);
  for (const s of [-1, 1]) {
    part(head, 0xd6d3c4, 0.07, 0.26, 0.07, s * 0.15, 0.42, 0.1).rotation.z = -s * 0.4;
    part(head, hide, 0.2, 0.09, 0.08, s * 0.25, 0.24, 0.08);
  }
  body.add(head);
  const tail = new THREE.Group();
  tail.position.set(0, 1.3, -0.74);
  part(tail, hide, 0.07, 0.75, 0.07, 0, -0.38, 0);
  part(tail, 0x3b302a, 0.12, 0.18, 0.12, 0, -0.8, 0);
  body.add(tail);
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.24, 0.68, sz * 0.52);
    part(pivot, hide, 0.17, 0.68, 0.17, 0, -0.34, 0);
    g.add(pivot);
    return pivot;
  });
  bake(body, [head, tail]);
  bake(head);
  bake(tail);
  g.userData = { body, head, tail, legs };
  return g;
}
