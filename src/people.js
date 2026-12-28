// Jointed human figures with anatomical proportions. Each body segment is one merged
// mesh with vertex colours, so a person costs nine draw calls however much detail it has.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick } from './util.js';
import { surface, contactShadow } from './pbr.js';

const SKIN = [0xb5784f, 0x99623f, 0xc8906a, 0x7d4e33];
const SHIRT = [0x9f2b3f, 0x2f558f, 0xd9d6cc, 0x3d6b4a, 0xb7832f, 0x5d4a80, 0x2e6663, 0xa24b6c, 0x4b5563];
const PANTS = [0x23272f, 0x39414e, 0x6e665c, 0x26365c, 0xb9b4a8];
const CLOTH = 0;
const FLESH = 1;
const HAIR = 2;
const LEATHER = 3;

let material = null;
const color = new THREE.Color();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();

/** Bake position, rotation, scale, colour and surface kind into a geometry. */
function piece(geo, kind, hex, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  Q.setFromEuler(E.set(rx, ry, rz));
  g.applyMatrix4(M.compose(new THREE.Vector3(x, y, z), Q, new THREE.Vector3(sx, sy, sz)));
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  color.set(hex);
  for (let i = 0; i < n; i++) color.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
  return g;
}

const BALL = new THREE.SphereGeometry(1, 14, 10);
const SMALL = new THREE.SphereGeometry(1, 7, 5);
const BOXG = new THREE.BoxGeometry(1, 1, 1);
const lathe = (profile, seg = 14) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
/** Tapered limb hanging from the joint at y = 0, with a slight muscle swell. */
const limb = (r0, r1, len, swell = 1.08) => lathe([[0.001, -len - r1 * 0.6], [r1 * 0.8, -len - r1 * 0.35], [r1, -len], [(r0 + r1) / 2 * swell, -len * 0.55], [r0 * swell, -len * 0.25], [r0, 0], [r0 * 0.75, r0 * 0.55], [0.001, r0 * 0.7]], 10);

function headParts(o) {
  const { skin, role, hair } = o;
  const dark = 0x17100d;
  const lip = new THREE.Color(skin).offsetHSL(-0.02, 0.1, -0.08).getHex();
  const y = 1.655;
  const out = [
    piece(limb(0.048, 0.052, 0.09, 1), FLESH, skin, 0, 1.575, 0),
    piece(BALL, FLESH, skin, 0, y + 0.012, -0.006, 0.092, 0.11, 0.104),
    piece(BALL, FLESH, skin, 0, y - 0.043, 0.02, 0.068, 0.062, 0.072), // jaw
    piece(new THREE.ConeGeometry(0.019, 0.052, 6), FLESH, skin, 0, y - 0.008, 0.1, 1, 1, 0.9, -0.35),
    piece(SMALL, FLESH, skin, 0, y - 0.03, 0.098, 0.022, 0.012, 0.012),
    piece(SMALL, FLESH, lip, 0, y - 0.053, 0.088, 0.027, 0.008, 0.012),
  ];
  for (const s of [-1, 1]) {
    out.push(
      piece(SMALL, FLESH, skin, s * 0.092, y - 0.005, -0.008, 0.012, 0.028, 0.019),
      piece(SMALL, LEATHER, 0xd9d4ce, s * 0.032, y + 0.012, 0.089, 0.014, 0.0075, 0.007),
      piece(SMALL, LEATHER, dark, s * 0.032, y + 0.012, 0.0955, 0.0065, 0.0065, 0.004),
      piece(BOXG, HAIR, hair, s * 0.034, y + 0.033, 0.095, 0.036, 0.007, 0.008, 0, 0, -s * 0.08),
    );
  }
  const cap = (r, th) => new THREE.SphereGeometry(r, 16, 9, 0, Math.PI * 2, 0, th);
  if (role === 'elder') {
    out.push(piece(cap(0.106, 1.2), CLOTH, 0xe9e6dc, 0, y + 0.028, -0.008));
    out.push(piece(BALL, HAIR, 0xc9c6bd, 0, y - 0.07, 0.04, 0.062, 0.062, 0.05)); // beard
    out.push(piece(SMALL, HAIR, 0xc9c6bd, 0, y - 0.043, 0.096, 0.035, 0.007, 0.01));
  } else {
    out.push(piece(cap(0.108, 1.45), HAIR, hair, 0, y + 0.015, -0.012, 0.98, 1.08, 1.06, -0.38));
    if (role === 'lady') {
      out.push(piece(BALL, HAIR, hair, 0, y - 0.01, -0.095, 0.058, 0.055, 0.045));
      out.push(piece(cap(0.125, 1.7), CLOTH, o.accent, 0, y + 0.012, -0.022, 1, 1.05, 1.08, -0.55)); // head scarf
    }
  }
  return out;
}

function torsoParts(o) {
  const { shirt, pants, role, accent } = o;
  const trim = new THREE.Color(shirt).offsetHSL(0, 0, -0.1).getHex();
  const out = [
    piece(lathe([[0.001, 0.86], [0.145, 0.9], [0.14, 0.98], [0.128, 1.08], [0.15, 1.2], [0.178, 1.33], [0.185, 1.41], [0.16, 1.48], [0.075, 1.535], [0.001, 1.545]]), CLOTH, shirt, 0, 0, 0, 1, 1, 0.66),
    piece(new THREE.TorusGeometry(0.058, 0.012, 6, 16), CLOTH, trim, 0, 1.535, 0, 1, 1, 1, Math.PI / 2), // collar seam
  ];
  if (role === 'lady' || role === 'elder') {
    // long kurta or sari drape to the shins
    const hem = role === 'elder' ? 0.55 : 0.32;
    out.push(piece(lathe([[0.19, hem], [0.182, hem + 0.02], [0.163, 0.75], [0.15, 0.94], [0.132, 1.08]], 16), CLOTH, role === 'lady' ? pants : shirt, 0, 0, 0, 1, 1, 0.78));
    out.push(piece(new THREE.TorusGeometry(0.187, 0.008, 4, 20), CLOTH, accent, 0, hem + 0.02, 0, 1, 0.78, 1, Math.PI / 2));
    if (role === 'lady') {
      out.push(piece(BOXG, CLOTH, accent, -0.015, 1.24, 0.121, 0.075, 0.56, 0.012, 0, 0, 0.55));
      out.push(piece(BOXG, CLOTH, accent, -0.11, 1.13, -0.128, 0.16, 0.66, 0.014, 0.08));
    }
  } else {
    out.push(piece(new THREE.TorusGeometry(0.139, 0.014, 5, 20), LEATHER, 0x1b1410, 0, 0.965, 0, 1, 0.66, 1, Math.PI / 2)); // belt
    out.push(piece(BOXG, LEATHER, 0x9c8a5a, 0, 0.965, 0.095, 0.032, 0.028, 0.012));
    out.push(piece(BOXG, CLOTH, trim, 0, 1.24, 0.119, 0.018, 0.48, 0.006, -0.07));
    for (let k = 0; k < 4; k++) out.push(piece(SMALL, LEATHER, 0xddd8cc, 0, 1.08 + k * 0.11, 0.103 + k * 0.009, 0.007, 0.007, 0.005));
  }
  if (role === 'student') {
    out.push(piece(BALL, CLOTH, accent, 0, 1.24, -0.17, 0.13, 0.19, 0.085));
    for (const s of [-1, 1]) out.push(piece(BOXG, CLOTH, 0x1f2937, s * 0.095, 1.32, 0.112, 0.026, 0.34, 0.01, -0.12));
  }
  return out;
}

function handParts(o, side, len) {
  const out = [piece(BALL, FLESH, o.skin, 0, -len - 0.035, 0, 0.021, 0.043, 0.034)];
  const finger = new THREE.CylinderGeometry(0.0062, 0.0075, 1, 5);
  for (let i = 0; i < 4; i++) {
    const z = 0.024 - i * 0.016;
    const l = i === 1 || i === 2 ? 0.062 : 0.052;
    out.push(piece(finger, FLESH, o.skin, -side * 0.003, -len - 0.068 - l / 2, z, 1, l, 1, 0, 0, side * 0.08));
    out.push(piece(SMALL, LEATHER, 0xd7a48c, side * 0.0045, -len - 0.063 - l, z, 0.0035, 0.009, 0.0045)); // nail
  }
  out.push(piece(finger, FLESH, o.skin, -side * 0.008, -len - 0.055, 0.04, 1.25, 0.055, 1.25, -0.6));
  return out;
}

const cache = new Map();
function segments(o) {
  const key = [o.role, o.skin, o.shirt, o.pants, o.accent, o.hair].join();
  let s = cache.get(key);
  if (s) return s;
  const merge = (list) => mergeGeometries(list, false);
  const long = o.role === 'lady';
  const trim = new THREE.Color(o.shirt).offsetHSL(0, 0, -0.08).getHex();
  const legColor = o.role === 'lady' ? o.accent : o.pants;
  const arm = (side) => ({
    upper: merge([
      piece(limb(0.052, 0.038, 0.29), CLOTH, o.shirt, 0, 0, 0),
      piece(BALL, CLOTH, o.shirt, -side * 0.012, -0.012, 0, 0.058, 0.055, 0.058), // shoulder
      ...(long ? [] : [piece(new THREE.TorusGeometry(0.038, 0.006, 4, 12), CLOTH, trim, 0, -0.27, 0, 1, 1, 1, Math.PI / 2)]),
    ]),
    lower: merge([piece(limb(0.036, 0.022, 0.25), long ? CLOTH : FLESH, long ? o.shirt : o.skin, 0, 0, 0), ...handParts(o, side, 0.25)]),
  });
  s = {
    torso: merge(torsoParts(o)),
    head: merge(headParts(o)).translate(0, -1.56, 0),
    thigh: merge([piece(limb(0.078, 0.052, 0.43), CLOTH, legColor, 0, 0, 0)]),
    shin: merge([
      piece(limb(0.054, 0.036, 0.4), CLOTH, legColor, 0, 0, 0),
      piece(SMALL, FLESH, o.skin, 0, -0.405, 0.004, 0.036, 0.038, 0.04),
      piece(BALL, LEATHER, 0x2a1d16, 0, -0.45, 0.045, 0.052, 0.038, 0.125),
      piece(BOXG, LEATHER, 0x0e0b09, 0, -0.482, 0.045, 0.098, 0.018, 0.232),
    ]),
    armL: arm(-1),
    armR: arm(1),
  };
  // a few hundred triangles standing in for the whole figure at a distance
  const rod = (kind, hex, x, y, r0, r1, len) => piece(new THREE.CylinderGeometry(r0, r1, len, 6), kind, hex, x, y, 0);
  s.far = merge([
    rod(CLOTH, o.shirt, 0, 1.2, 0.17, 0.13, 0.66),
    rod(CLOTH, legColor, -0.092, 0.46, 0.075, 0.045, 0.92), rod(CLOTH, legColor, 0.092, 0.46, 0.075, 0.045, 0.92),
    rod(CLOTH, o.shirt, -0.215, 1.15, 0.05, 0.03, 0.55), rod(CLOTH, o.shirt, 0.215, 1.15, 0.05, 0.03, 0.55),
    piece(SMALL, FLESH, o.skin, 0, 1.655, 0, 0.092, 0.11, 0.1),
    piece(SMALL, HAIR, o.role === 'elder' ? 0xe9e6dc : o.hair, 0, 1.7, -0.018, 0.098, 0.08, 0.102),
    ...(long || o.role === 'elder' ? [rod(CLOTH, long ? o.pants : o.shirt, 0, 0.75, 0.14, 0.19, 0.6)] : []),
  ]);
  cache.set(key, s);
  return s;
}

/** A person facing +z. role: walker | student | commuter | keeper | lady | elder */
export function makeHuman(rng, role = 'walker') {
  material ||= surface('body', { vertexColors: true });
  const o = {
    role,
    skin: pick(rng, SKIN),
    shirt: role === 'student' ? 0xd8d6d0 : role === 'elder' ? 0xd9d4c5 : pick(rng, SHIRT),
    pants: role === 'student' ? 0x222f52 : role === 'lady' ? pick(rng, SHIRT) : pick(rng, PANTS),
    accent: pick(rng, SHIRT),
    hair: role === 'elder' ? 0x8f8b83 : 0x14100d,
  };
  const seg = segments(o);
  const g = new THREE.Group();
  const near = new THREE.Group();
  const mesh = (parent, geo, shadow) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const joint = (parent, x, y) => {
    const j = new THREE.Group();
    j.position.set(x, y, 0);
    parent.add(j);
    return j;
  };
  const limbs = {};
  const bends = {};
  for (const [name, x, side] of [['legL', -0.092, -1], ['legR', 0.092, 1]]) {
    limbs[name] = joint(near, x, 0.92);
    mesh(limbs[name], seg.thigh, true);
    bends[name] = joint(limbs[name], 0, -0.43);
    mesh(bends[name], seg.shin, true);
  }
  for (const [name, x] of [['armL', -0.198], ['armR', 0.198]]) {
    limbs[name] = joint(near, x, 1.43);
    mesh(limbs[name], seg[name].upper, false);
    bends[name] = joint(limbs[name], 0, -0.29);
    mesh(bends[name], seg[name].lower, false);
  }
  mesh(near, seg.torso, true);
  const head = mesh(near, seg.head, true);
  head.position.y = 1.56;
  g.userData.head = head;
  const lod = new THREE.LOD();
  lod.addLevel(near, 0);
  lod.addLevel(new THREE.Mesh(seg.far, material), 24);
  lod.addLevel(new THREE.Group(), 110);
  g.add(lod);
  g.userData.lod = lod;
  g.userData.near = near;
  contactShadow(g, 0.85, 0.7);
  g.userData.limbs = limbs;
  g.userData.bends = bends;
  g.scale.setScalar(0.95 + rng() * 0.1);
  return g;
}

/** Animate a person. mode: walk | idle | wave | shelter */
export function animateHuman(g, mode, t) {
  const { legL, legR, armL, armR } = g.userData.limbs;
  const b = g.userData.bends;
  const walking = mode === 'walk';
  const s = walking ? Math.sin(t * 6.4) * 0.48 : 0;
  const c = walking ? Math.cos(t * 6.4) : 0;
  legL.rotation.x = s;
  legR.rotation.x = -s;
  // knees fold as each foot swings through
  b.legL.rotation.x = walking ? Math.max(0, -c) * 0.85 + 0.05 : 0.02;
  b.legR.rotation.x = walking ? Math.max(0, c) * 0.85 + 0.05 : 0.02;
  armL.rotation.set(walking ? -s * 0.7 : Math.sin(t * 1.3) * 0.03, 0, -0.04);
  armR.rotation.set(walking ? s * 0.7 : Math.sin(t * 1.7 + 2) * 0.04, 0, 0.04);
  b.armL.rotation.set(walking ? -0.3 - Math.max(0, s) * 0.5 : -0.12, 0, 0);
  b.armR.rotation.set(walking ? -0.3 - Math.max(0, -s) * 0.5 : -0.12, 0, 0);
  if (mode === 'wave') {
    armR.rotation.set(-0.35, 0, 1.45 + Math.sin(t * 4.5) * 0.1);
    b.armR.rotation.set(0, 0, 1.35 + Math.sin(t * 9) * 0.35);
  }
  if (mode === 'shelter') {
    armL.rotation.x = armR.rotation.x = -0.5;
    b.armL.rotation.x = b.armR.rotation.x = -1.3;
  }
}
