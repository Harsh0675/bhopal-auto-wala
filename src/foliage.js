// Tree canopies made of instanced, alpha-cut leaf cards.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, makeRng } from './util.js';

const CHUNK = 160;
const rng = makeRng(77);

function leafTexture() {
  const r = makeRng(5);
  const t = canvasTexture(256, 256, (g) => {
    for (let i = 0; i < 420; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 112;
      const x = 128 + Math.cos(a) * d;
      const y = 128 + Math.sin(a) * d;
      const light = 30 + r() * 30 + (128 - y) * 0.09;
      g.save();
      g.translate(x, y);
      g.rotate(r() * 7);
      g.fillStyle = `hsl(${80 + r() * 35}, ${35 + r() * 25}%, ${light}%)`;
      g.beginPath();
      g.ellipse(0, 0, 11 + r() * 6, 4 + r() * 3, 0, 0, 7);
      g.fill();
      g.strokeStyle = 'rgba(20,40,10,.5)';
      g.beginPath();
      g.moveTo(-11, 0);
      g.lineTo(11, 0);
      g.stroke();
      g.restore();
    }
  });
  t.anisotropy = 4;
  return t;
}

/** A unit clump of crossed leaf cards whose normals point outwards, so it shades as a volume. */
function clumpGeometry() {
  const cards = [];
  for (let i = 0; i < 11; i++) {
    const g = new THREE.PlaneGeometry(0.62, 0.62);
    const y = 1 - (2 * (i + 0.5)) / 11;
    const a = i * 2.4;
    const rad = Math.sqrt(1 - y * y);
    g.rotateX(rng() * 3).rotateY(rng() * 3).rotateZ(rng() * 3);
    g.translate(Math.cos(a) * rad * 0.3, y * 0.3, Math.sin(a) * rad * 0.3);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).normalize();
      v.y += 0.35;
      v.normalize();
      n.setXYZ(k, v.x, v.y, v.z);
    }
    cards.push(g);
  }
  return mergeGeometries(cards, false);
}

export class Foliage {
  constructor() {
    this.bins = new Map();
  }
  /** A canopy of size (sx, sy) centred at (x, y, z). */
  add(x, y, z, sx, sy, color = 0xffffff) {
    const key = `${Math.floor(x / CHUNK)}|${Math.floor(z / CHUNK)}`;
    if (!this.bins.has(key)) this.bins.set(key, []);
    const list = this.bins.get(key);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.26 + rng();
      const off = i ? 0.32 : 0;
      list.push({
        x: x + Math.cos(a) * sx * off, y: y + (i ? (rng() - 0.45) * sy * 0.6 : sy * 0.12), z: z + Math.sin(a) * sx * off,
        s: sx * (i ? 0.6 + rng() * 0.2 : 0.95), color,
      });
    }
  }
  build(scene) {
    const map = leafTexture();
    const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75, emissive: 0x1d3308, emissiveMap: map, emissiveIntensity: 0.25 });
    // keep the outward normals on both faces
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    const geo = clumpGeometry();
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const E = new THREE.Euler();
    const tint = new THREE.Color();
    for (const list of this.bins.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((c, i) => {
        Q.setFromEuler(E.set(rng() * 0.5, rng() * 6.3, rng() * 0.5));
        mesh.setMatrixAt(i, M.compose(new THREE.Vector3(c.x, c.y, c.z), Q, new THREE.Vector3(c.s, c.s * 0.85, c.s)));
        mesh.setColorAt(i, tint.set(c.color).offsetHSL((rng() - 0.5) * 0.03, 0, (rng() - 0.5) * 0.1));
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
    this.material = mat;
    this.bins.clear();
  }
}
