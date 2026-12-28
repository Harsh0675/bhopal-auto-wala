import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surface } from './pbr.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function makeRng(seed = 4) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Text that shrinks to fit a width. */
export function fitText(g, text, x, y, maxW, size, weight = 'bold') {
  let s = size;
  do {
    g.font = `${weight} ${s}px "Noto Sans Devanagari", "Nirmala UI", "Segoe UI", sans-serif`;
    s -= 1;
  } while (g.measureText(text).width > maxW && s > 8);
  g.fillText(text, x, y);
}

export function glowTexture(inner = 'rgba(255,220,150,1)') {
  return canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 1, 32, 32, 32);
    r.addColorStop(0, inner);
    r.addColorStop(0.35, 'rgba(255,200,120,0.35)');
    r.addColorStop(1, 'rgba(255,180,90,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
}

/* ---------- static geometry batching: merge by material and map chunk ---------- */
const CHUNK = 160;
const unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10).toNonIndexed();
const unitCone = new THREE.ConeGeometry(0.5, 1, 10).toNonIndexed();
const unitDome = new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
const unitBall = new THREE.IcosahedronGeometry(0.5, 1);
const unitQuad = new THREE.PlaneGeometry(1, 1).toNonIndexed();
const SHAPES = { box: unitBox, cyl: unitCyl, cone: unitCone, dome: unitDome, ball: unitBall, quad: unitQuad };

export class Batcher {
  constructor() {
    this.bins = new Map();
    this.materials = {
      solid: surface('wall', { vertexColors: true }, { world: true }),
      stone: surface('stone', { vertexColors: true }, { world: true }),
    };
    this.color = new THREE.Color();
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
  }

  push(matKey, geo, x, z) {
    const key = `${matKey}|${Math.floor(x / CHUNK)}|${Math.floor(z / CHUNK)}`;
    let bin = this.bins.get(key);
    if (!bin) this.bins.set(key, (bin = { matKey, list: [] }));
    bin.list.push(geo);
  }

  /** shape at (x,y,z) with scale (sx,sy,sz), Y rotation ry, optional tilt. */
  add(shape, x, y, z, sx, sy, sz, color = 0xffffff, ry = 0, matKey = 'solid', rx = 0, rz = 0) {
    if (matKey === 'solid') matKey = this.base || 'solid';
    const g = SHAPES[shape].clone();
    this.e.set(rx, ry, rz, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(this.m);
    this.color.set(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.color.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.push(matKey, g, x, z);
  }

  box(x, y, z, sx, sy, sz, color, ry = 0) {
    this.add('box', x, y, z, sx, sy, sz, color, ry);
  }

  build(scene) {
    for (const { matKey, list } of this.bins.values()) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, this.materials[matKey]);
      mesh.castShadow = matKey === 'solid' || matKey === 'stone';
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
    }
    this.bins.clear();
  }
}
