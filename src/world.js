// Static city: terrain, roads, lakes, buildings, landmarks, street furniture, colliders.
import * as THREE from 'three';
import { Batcher, canvasTexture, fitText, glowTexture, makeRng, pick } from './util.js';
import {
  BOUNDS, NODES, EDGES, ADJ, ROUNDABOUTS, LAKES, UPPER_LAKE, inLake, lakeDist, heightAt, segDist, zoneAt, pointInPoly, route, kerbSpot,
} from './map.js';
import { surface } from './pbr.js';
import { Foliage } from './foliage.js';
import { dressBuilding, streetDetail, gateway, landmarkDetail } from './details.js';

const rng = makeRng(462001);

/* ---------- colliders (circles and rotated boxes) in a spatial hash ---------- */
const CELL = 20;
export class Colliders {
  constructor() {
    this.grid = new Map();
  }
  insert(c, radius) {
    for (let i = Math.floor((c.x - radius) / CELL); i <= Math.floor((c.x + radius) / CELL); i++) {
      for (let j = Math.floor((c.z - radius) / CELL); j <= Math.floor((c.z + radius) / CELL); j++) {
        const k = i * 1000 + j;
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(c);
      }
    }
  }
  circle(x, z, r) {
    this.insert({ x, z, r }, r);
  }
  box(x, z, hw, hd, ry) {
    this.insert({ x, z, hw, hd, c: Math.cos(ry), s: Math.sin(ry) }, Math.hypot(hw, hd));
  }
  /** Is this spot inside (or within r of) something big enough to hide the view? Poles and stalls don't count. */
  blocked(x, z, r) {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        for (const o of this.grid.get(i * 1000 + j) || []) {
          const dx = x - o.x;
          const dz = z - o.z;
          if (o.r !== undefined) {
            if (o.r >= 1.5 && Math.hypot(dx, dz) < r + o.r) return true;
          } else if (o.hw * o.hd >= 4) {
            const ox = Math.max(0, Math.abs(dx * o.c - dz * o.s) - o.hw);
            const oz = Math.max(0, Math.abs(dx * o.s + dz * o.c) - o.hd);
            if (Math.hypot(ox, oz) < r) return true;
          }
        }
      }
    }
    return false;
  }
  /** Push vector that moves a circle out of everything it overlaps, or null. */
  resolve(x, z, r) {
    let px = 0;
    let pz = 0;
    let hit = false;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        for (const o of this.grid.get(i * 1000 + j) || []) {
          const dx = x + px - o.x;
          const dz = z + pz - o.z;
          if (o.r !== undefined) {
            const d = Math.hypot(dx, dz);
            if (d < r + o.r && d > 1e-4) {
              px += (dx / d) * (r + o.r - d);
              pz += (dz / d) * (r + o.r - d);
              hit = true;
            }
            continue;
          }
          // local frame matches a three.js Y rotation
          const lx = dx * o.c - dz * o.s;
          const lz = dx * o.s + dz * o.c;
          const cx = Math.max(-o.hw, Math.min(o.hw, lx));
          const cz = Math.max(-o.hd, Math.min(o.hd, lz));
          let ox = lx - cx;
          let oz = lz - cz;
          const d = Math.hypot(ox, oz);
          if (d >= r) continue;
          if (d > 1e-4) {
            ox = (ox / d) * (r - d);
            oz = (oz / d) * (r - d);
          } else if (o.hw - Math.abs(lx) < o.hd - Math.abs(lz)) {
            ox = (Math.sign(lx) || 1) * (o.hw - Math.abs(lx) + r);
            oz = 0;
          } else {
            ox = 0;
            oz = (Math.sign(lz) || 1) * (o.hd - Math.abs(lz) + r);
          }
          px += ox * o.c + oz * o.s;
          pz += -ox * o.s + oz * o.c;
          hit = true;
        }
      }
    }
    return hit ? { x: px, z: pz } : null;
  }
}

/* ---------- textures ---------- */
const SHOPS = [
  ['शर्मा चाय', 'CHAI TAPRI', '#8a3b12', 'chai'], ['गुप्ता किराना', 'KIRANA STORE', '#14532d', 'kirana'],
  ['न्यू बेकरी', 'BAKERY & NAMKEEN', '#9a3412', 'bakery'], ['सिटी मेडिकल', 'CHEMIST 24x7', '#047857', 'medical'],
  ['राजू मोबाइल', 'MOBILE REPAIR', '#1d4ed8', 'mobile'], ['ज़ेबा क्लॉथ', 'CLOTH HOUSE', '#86198f', 'cloth'],
  ['पोहा जलेबी', 'NASHTA CORNER', '#b45309', 'bakery'], ['भोपाली बटुआ', 'ZARI BATUA', '#9f1239', 'cloth'],
  ['ख़ान पान भंडार', 'PAAN SHOP', '#166534', 'kirana'], ['सुलेमानी चाय', 'SULAIMANI CHAI', '#7c2d12', 'chai'],
  ['नूर टेलर्स', 'LADIES & GENTS TAILOR', '#3730a3', 'cloth'], ['मनोहर स्वीट्स', 'MITHAI & SAMOSA', '#be123c', 'bakery'],
  ['भोपाल हार्डवेयर', 'PAINT & SANITARY', '#155e75', 'kirana'], ['किताब घर', 'BOOKS & STATIONERY', '#5b21b6', 'kirana'],
];
const OFFICES = [
  ['विजय क्लासेस', 'IIT-JEE | NEET', '#1e3a8a'], ['करियर प्वाइंट', 'MPPSC COACHING', '#991b1b'],
  ['एम.पी. इन्फोटेक', 'IT SOLUTIONS', '#0f766e'], ['एक्सिस लाइब्रेरी', 'READING ROOM', '#4c1d95'],
  ['श्री एसोसिएट्स', 'CA & TAX', '#374151'], ['स्मार्ट इंग्लिश', 'SPOKEN CLASSES', '#be185d'],
];

function shopTexture([hi, en, col, kind], lit) {
  return canvasTexture(256, 160, (g, w, h) => {
    const r = makeRng(hi.length * 97 + en.length);
    g.fillStyle = lit ? '#000' : '#cbb99b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? '#5a3c10' : col;
    g.fillRect(6, 6, w - 12, 46);
    g.fillStyle = lit ? '#ffe9a8' : '#fff7d6';
    g.textAlign = 'center';
    fitText(g, hi, w / 2, 30, w - 30, 24);
    fitText(g, en, w / 2, 47, w - 30, 14);
    g.fillStyle = lit ? '#c98f3d' : '#2b2118';
    g.fillRect(14, 60, w - 28, h - 60);
    const cols = ['#e11d48', '#f59e0b', '#22c55e', '#38bdf8', '#f5f5f4', '#a855f7'];
    for (let row = 0; row < 3; row++) {
      for (let x = 20; x < w - 30; x += 18) {
        g.fillStyle = kind === 'medical' ? pick(r, ['#e5e7eb', '#86efac', '#93c5fd']) : pick(r, cols);
        g.globalAlpha = lit ? 0.45 : 1;
        if (kind === 'cloth') g.fillRect(x, 66 + row * 24, 13, 20);
        else g.fillRect(x, 68 + row * 22, 13, 8 + r() * 11);
      }
      g.globalAlpha = 1;
      g.fillStyle = lit ? '#2a1c08' : '#8b6b43';
      g.fillRect(14, 88 + row * 22, w - 28, 3);
    }
    g.fillStyle = lit ? '#3a2a10' : '#6b4f2e';
    g.fillRect(14, h - 28, w - 28, 28);
    for (let x = 22; x < w - 22; x += 30) {
      g.fillStyle = lit ? '#7a5a1c' : '#8b6b43';
      g.fillRect(x, h - 24, 24, 20);
    }
    g.fillStyle = lit ? '#ffffff' : '#f1f5f9';
    g.fillRect(40, 60, w - 80, 4);
    for (let x = 18; x < w - 18; x += 9) {
      g.fillStyle = lit ? '#6b4a18' : pick(r, cols);
      g.fillRect(x, 53, 6, 9);
    }
    if (kind === 'medical') {
      g.fillStyle = lit ? '#4ade80' : '#16a34a';
      g.fillRect(w - 46, 64, 8, 24);
      g.fillRect(w - 54, 72, 24, 8);
    }
  });
}

function officeTexture([hi, en, col], lit) {
  return canvasTexture(256, 160, (g, w, h) => {
    g.fillStyle = lit ? '#000' : '#d8dde3';
    g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? '#3b3b12' : col;
    g.fillRect(4, 6, w - 8, 56);
    g.fillStyle = lit ? '#fef9c3' : '#fff';
    g.textAlign = 'center';
    fitText(g, hi, w / 2, 33, w - 24, 26);
    fitText(g, en, w / 2, 54, w - 24, 16);
    for (let x = 10; x < w - 40; x += 62) {
      g.fillStyle = lit ? '#b9c6a0' : '#41546b';
      g.fillRect(x, 74, 52, h - 74);
      g.fillStyle = lit ? '#000' : '#cbd5e1';
      g.fillRect(x + 25, 74, 3, h - 74);
    }
  });
}

function upperTexture(wall, style, lit) {
  return canvasTexture(128, 128, (g, w, h) => {
    const r = makeRng(style * 31 + 7);
    g.fillStyle = lit ? '#000' : wall;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const x = 10 + i * 40;
      const on = r() > 0.4;
      if (lit) g.fillStyle = on ? pick(r, ['#ffd27a', '#fff0c2', '#9fd4ff']) : '#000';
      else g.fillStyle = style === 2 ? '#35506a' : '#3b2a1c';
      if (style === 1) {
        g.beginPath();
        g.moveTo(x, 100);
        g.lineTo(x, 48);
        g.quadraticCurveTo(x + 14, 18, x + 28, 48);
        g.lineTo(x + 28, 100);
        g.fill();
      } else g.fillRect(x, 34, style === 2 ? 34 : 28, 62);
      if (!lit) {
        g.fillStyle = style === 1 ? '#2f7a67' : '#94a3b8';
        g.fillRect(x + 13, 46, 3, 52);
        g.fillStyle = 'rgba(0,0,0,.25)';
        g.fillRect(x - 3, 100, 36, 6);
      }
    }
    if (!lit) {
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.fillRect(0, h - 8, w, 8);
    }
  });
}

export function boardTexture(lines, bg = '#0f5132', fg = '#fff', w = 384, h = 192) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 5;
    g.strokeRect(7, 7, w - 14, h - 14);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const step = (h - 24) / lines.length;
    lines.forEach((t, i) => fitText(g, t, w / 2, 12 + step * (i + 0.5), w - 34, Math.min(56, step * 0.7)));
  });
}

/* ---------- world build ---------- */
export function buildWorld(scene) {
  const batch = new Batcher();
  const colliders = new Colliders();
  const nightMats = []; // { mat, max }
  const lampSpots = [];
  const bumps = []; // {x,z,r,kind}
  const shelters = [];
  const stallSpots = [];
  const occupied = []; // {x,z,r} footprints for placement

  const glowing = (batch.materials.glow = new THREE.MeshBasicMaterial({ vertexColors: true }));
  const texMat = (key, map, emissiveMap, max = 0.95) => {
    const mat = surface('wall', { map, vertexColors: false, roughness: 0.72 }, { world: true, alb: 0.3 });
    if (emissiveMap) {
      mat.emissive = new THREE.Color(0xffffff);
      mat.emissiveMap = emissiveMap;
      mat.emissiveIntensity = 0;
      nightMats.push({ mat, max });
    }
    batch.materials[key] = mat;
    return key;
  };

  const shopKeys = SHOPS.map((s, i) => texMat(`shop${i}`, shopTexture(s, false), shopTexture(s, true)));
  const officeKeys = OFFICES.map((s, i) => texMat(`off${i}`, officeTexture(s, false), officeTexture(s, true), 0.7));
  const upperKeys = [];
  [['#d9b48f', 1], ['#9fbfb4', 1], ['#e3c9a0', 0], ['#c98f7a', 0], ['#e8e2d0', 0], ['#cfd8e0', 2], ['#b9c7d9', 2]].forEach(([c, s], i) =>
    upperKeys.push(texMat(`up${i}`, upperTexture(c, s, false), upperTexture(c, s, true), 0.8)),
  );

  /* textured quad facing +z of a rotated frame */
  function panel(key, x, y, z, w, h, ry) {
    batch.add('quad', x, y, z, w, h, 1, 0xffffff, ry, key);
  }
  function sign(x, y, z, ry, w, h, tex, both = false) {
    const mat = surface('paint', { map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0, roughness: 0.5, metalness: 0.05 });
    nightMats.push({ mat, max: 0.45 });
    for (const off of both ? [0, Math.PI] : [0]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x + Math.sin(ry + off) * 0.06, y, z + Math.cos(ry + off) * 0.06);
      m.rotation.y = ry + off;
      scene.add(m);
    }
  }

  /* ---- terrain ---- */
  {
    const W = BOUNDS.maxX - BOUNDS.minX + 160;
    const D = BOUNDS.maxZ - BOUNDS.minZ + 160;
    const geo = new THREE.PlaneGeometry(W, D, Math.round(W / 6), Math.round(D / 6));
    geo.rotateX(-Math.PI / 2);
    geo.translate((BOUNDS.minX + BOUNDS.maxX) / 2, 0, (BOUNDS.minZ + BOUNDS.maxZ) / 2);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, heightAt(x, z) - 0.06);
      const zn = zoneAt(x, z);
      c.set(zn.includes('Old') || zn.includes('Hamidia') || zn.includes('Station') ? '#a8957a' : zn.includes('Shyamla') || zn.includes('Kamla') ? '#5f7d45' : zn.includes('Lake') ? '#7b8f5a' : '#93917a');
      c.offsetHSL(0, 0, (rng() - 0.5) * 0.04);
      c.toArray(col, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, surface('ground', { vertexColors: true }, { world: true }));
    ground.receiveShadow = true;
    scene.add(ground);
  }

  /* ---- roads ---- */
  const asphalt = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#8d8d8d';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 2600; i++) {
      const v = 90 + Math.floor(rng() * 90);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rng() * 128, rng() * 128, 1.6, 1.6);
    }
  });
  asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping;
  const roadMats = {
    vip: surface('asphalt', { map: asphalt, color: 0x55585e }, { world: true }),
    main: surface('asphalt', { map: asphalt, color: 0x5d5d60 }, { world: true }),
    street: surface('asphalt', { map: asphalt, color: 0x67635e }, { world: true }),
    gali: surface('asphalt', { map: asphalt, color: 0x8a7a66 }, { world: true }),
  };
  const roadGeo = { vip: [], main: [], street: [], gali: [] };
  const markGeo = { white: [], yellow: [], kerb: [] };

  // strip along an edge, from offset o0 to o1 (left positive), between distances s0..s1
  function strip(list, e, s0, s1, o0, o1, lift) {
    const n = Math.max(1, Math.ceil((s1 - s0) / 6));
    const pos = [];
    const uv = [];
    const at = (s, o) => {
      const x = e.ax + e.dx * s + e.dz * o;
      const z = e.az + e.dz * s - e.dx * o;
      return [x, heightAt(x, z) + lift, z];
    };
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n;
      const b = s0 + ((s1 - s0) * (i + 1)) / n;
      const q = [at(a, o0), at(b, o0), at(b, o1), at(a, o0), at(b, o1), at(a, o1)];
      const t = [[o0, a], [o0, b], [o1, b], [o0, a], [o1, b], [o1, a]];
      // wind triangles so normals point up
      for (const k of [0, 1, 2, 3, 4, 5]) {
        pos.push(...q[k]);
        uv.push(t[k][0] / 8, t[k][1] / 8);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    list.push(g);
  }
  function disc(list, x, z, r, lift) {
    const g = new THREE.CircleGeometry(r, 20);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0, z);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      p.setY(i, heightAt(p.getX(i), p.getZ(i)) + lift);
      uv.setXY(i, p.getX(i) / 8, p.getZ(i) / 8);
    }
    list.push(g.toNonIndexed());
  }

  const LIFT = { gali: 0.04, street: 0.055, main: 0.07, vip: 0.085 };
  for (const e of EDGES) {
    strip(roadGeo[e.type], e, 0, e.len, -e.w / 2, e.w / 2, LIFT[e.type]);
    if (e.type === 'gali') continue;
    const inset = Math.min(e.len / 2 - 1, 11);
    for (let s = inset; s < e.len - inset; s += 7) strip(markGeo[e.type === 'street' ? 'white' : 'yellow'], e, s, Math.min(s + 3.4, e.len - inset), -0.12, 0.12, 0.11);
    if (e.type !== 'street') {
      for (const o of [-e.w / 2 + 0.5, e.w / 2 - 0.62]) strip(markGeo.white, e, inset, e.len - inset, o, o + 0.12, 0.11);
    }
    if (e.len > 50) {
      // zebra crossing near one end
      for (let o = -e.w / 2 + 0.8; o < e.w / 2 - 0.8; o += 1.3) strip(markGeo.white, e, 13, 15.6, o, o + 0.65, 0.115);
    }
  }
  for (const [id, [x, z]] of Object.entries(NODES)) {
    const edges = ADJ[id].map((a) => a.e);
    const best = edges.reduce((m, e) => (e.w > m.w ? e : m));
    disc(roadGeo[best.type], x, z, best.w / 2, LIFT[best.type] + 0.004);
  }
  const addMerged = (geos, mat) => {
    if (!geos.length) return;
    const total = geos.reduce((n, g) => n + g.attributes.position.count, 0);
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const size = name === 'uv' ? 2 : 3;
      const arr = new Float32Array(total * size);
      let o = 0;
      for (const g of geos) {
        arr.set(g.attributes[name].array, o);
        o += g.attributes[name].array.length;
      }
      out.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    const m = new THREE.Mesh(out, mat);
    m.receiveShadow = true;
    scene.add(m);
  };
  for (const k in roadGeo) addMerged(roadGeo[k], roadMats[k]);
  addMerged(markGeo.white, surface('asphalt', { color: 0xe8e8e0, polygonOffset: true, polygonOffsetFactor: -2 }, { world: true, alb: 0.45 }));
  addMerged(markGeo.yellow, surface('asphalt', { color: 0xf2c230, polygonOffset: true, polygonOffsetFactor: -2 }, { world: true, alb: 0.45 }));

  /* ---- speed bumps, potholes, puddles ---- */
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x8aa0b8, roughness: 0.04, metalness: 0.9, transparent: true, opacity: 0, depthWrite: false });
  const circle = new THREE.CircleGeometry(1, 14);
  circle.rotateX(-Math.PI / 2);
  const holes_ = [];
  const puddles_ = [];
  EDGES.forEach((e) => {
    if (e.len < 40) return;
    const yaw = Math.atan2(e.dx, e.dz);
    if (rng() < (e.type === 'gali' ? 0.35 : e.type === 'vip' ? 0.15 : 0.3)) {
      const s = e.len * (0.35 + rng() * 0.3);
      const x = e.ax + e.dx * s;
      const z = e.az + e.dz * s;
      const y = heightAt(x, z);
      for (let i = 0; i < Math.floor(e.w); i++) {
        const o = -e.w / 2 + 0.5 + i;
        batch.box(x + e.dz * o, y + 0.1, z - e.dx * o, 1, 0.14, 0.7, i % 2 ? 0x111111 : 0xf5c518, yaw);
      }
      bumps.push({ x, z, r: e.w / 2, kind: 'bump', e });
    }
    const holes = e.type === 'gali' ? 3 : e.type === 'street' ? 1 : rng() < 0.3 ? 1 : 0;
    for (let i = 0; i < holes; i++) {
      const s = 12 + rng() * (e.len - 24);
      const o = (rng() - 0.5) * (e.w - 2);
      const x = e.ax + e.dx * s + e.dz * o;
      const z = e.az + e.dz * s - e.dx * o;
      const r = 0.6 + rng() * 0.7;
      holes_.push([[x, heightAt(x, z) + 0.115, z], [r, 1, r * 0.75], 0]);
      bumps.push({ x, z, r: r * 0.8, kind: 'hole' });
    }
    for (let i = 0; i < 2; i++) {
      const s = rng() * e.len;
      const o = (rng() < 0.5 ? -1 : 1) * (e.w / 2 - 1.1);
      const x = e.ax + e.dx * s + e.dz * o;
      const z = e.az + e.dz * s - e.dx * o;
      puddles_.push([[x, heightAt(x, z) + 0.13, z], [0.8 + rng() * 1.6, 1, 0.5 + rng()], rng() * 3]);
    }
  });

  // potholes and puddles are one instanced draw each
  const flat = (list, material) => {
    const mesh = new THREE.InstancedMesh(circle, material, list.length);
    const M4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    list.forEach(([p, s, r], i) => mesh.setMatrixAt(i, M4.compose(new THREE.Vector3(...p), q.setFromAxisAngle(up, r), new THREE.Vector3(...s))));
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  flat(holes_, surface('asphalt', { color: 0x2b2420, polygonOffset: true, polygonOffsetFactor: -3 }, { world: true }));
  flat(puddles_, puddleMat);

  /* ---- lakes ---- */
  const water = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uSky: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunCol: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uNear: { value: 50 }, uFar: { value: 600 }, uWind: { value: 1 },
    },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `
      uniform float uTime,uNear,uFar,uWind; uniform vec3 uSky,uDeep,uSunDir,uSunCol,uFog; varying vec3 vW;
      void main(){
        vec2 p = vW.xz;
        float t = uTime*(0.6+uWind*0.5);
        vec2 g = vec2(cos(p.x*.31+t)+.6*cos((p.x+p.y)*.77+t*1.7)+.35*cos(p.x*2.1-t*2.3),
                      cos(p.y*.27-t*.8)+.6*cos((p.x-p.y)*.63-t*1.3)+.35*cos(p.y*1.8+t*2.1));
        vec3 n = normalize(vec3(g.x*.045*uWind, 1., g.y*.045*uWind));
        vec3 v = normalize(cameraPosition - vW);
        float fres = pow(1.-max(dot(n,v),0.),3.);
        vec3 col = mix(uDeep, uSky, .18+.82*fres);
        float spec = pow(max(dot(reflect(-normalize(uSunDir),n),v),0.), 180.);
        col += uSunCol*spec*2.2;
        float d = length(cameraPosition - vW);
        col = mix(col, uFog, smoothstep(uNear,uFar,d));
        gl_FragColor = vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  for (const poly of LAKES) {
    const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, water);
    m.position.y = 0.03;
    scene.add(m);
    // shoreline wall + railing
    for (let i = 0; i < poly.length; i++) {
      const [ax, az] = poly[i];
      const [bx, bz] = poly[(i + 1) % poly.length];
      if (ax <= -455 && bx <= -455) continue;
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      batch.box(mx, 0.2, mz, 0.7, 0.45, len, 0xb9a98f, yaw);
      batch.box(mx, 1.1, mz, 0.1, 0.1, len, 0xe5e7eb, yaw);
      batch.box(mx, 0.75, mz, 0.06, 0.06, len, 0xe5e7eb, yaw);
      for (let s = 0; s < len; s += 2.5) batch.box(ax + ((bx - ax) * s) / len, 0.75, az + ((bz - az) * s) / len, 0.14, 0.75, 0.14, 0x374151, yaw);
    }
  }

  /* ---- footprint bookkeeping ---- */
  const clearOfRoads = (x, z, r) => EDGES.every((e) => segDist(x, z, e.ax, e.az, e.bx, e.bz) > e.w / 2 + r);
  const clearOfBuilt = (x, z, r) => occupied.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r);
  const reserve = (x, z, r) => occupied.push({ x, z, r });

  /* ---- landmarks ---- */
  const landmarks = [];
  const landmark = (name, x, z, r, note) => {
    landmarks.push({ name, x, z, r, note });
    reserve(x, z, r);
  };
  const Y = (x, z) => heightAt(x, z);
  const minaret = (x, z, h, body, cap) => {
    const y = Y(x, z);
    batch.add('cyl', x, y + h / 2, z, 2.6, h, 2.6, body);
    for (const f of [0.45, 0.72, 0.96]) batch.add('cyl', x, y + h * f, z, 3.8, 0.45, 3.8, 0xf3e5d8);
    batch.add('cyl', x, y + h + 1.2, z, 2, 2.4, 2, body);
    batch.add('dome', x, y + h + 2.4, z, 2.8, 3.2, 2.8, cap);
    batch.add('cone', x, y + h + 4.6, z, 0.35, 1.5, 0.35, 0xfacc15);
    colliders.circle(x, z, 1.6);
  };

  batch.base = 'stone';
  // Taj-ul-Masajid: rose stone hall, three white domes, two tall minarets
  {
    const x = -122, z = -228, y = Y(x, z);
    batch.box(x, y + 0.6, z, 46, 1.2, 36, 0xcdb4a4);
    batch.box(x, y + 7, z - 8, 36, 12, 16, 0xc9785f);
    for (let i = -3; i <= 3; i++) {
      batch.box(x + i * 4.8, y + 5.2, z + 0.2, 3, 7, 0.5, 0x6b2f22);
      batch.add('dome', x + i * 4.8, y + 8.6, z + 0.2, 3, 3, 0.8, 0x6b2f22);
    }
    for (const [dx, s] of [[-12, 9], [0, 13], [12, 9]]) {
      batch.add('cyl', x + dx, y + 14, z - 8, s * 0.8, 2, s * 0.8, 0xf1e3d6);
      batch.add('dome', x + dx, y + 15, z - 8, s, s * 1.25, s, 0xf7f3ee);
      batch.add('cone', x + dx, y + 15 + s * 0.65 + 1, z - 8, 0.5, 2.2, 0.5, 0xfacc15);
    }
    minaret(x - 21, z + 1, 30, 0xc9785f, 0xf7f3ee);
    minaret(x + 21, z + 1, 30, 0xc9785f, 0xf7f3ee);
    colliders.box(x, z - 8, 18, 8, 0);
    landmark('Taj-ul-Masajid', x, z, 28, 'One of the largest mosques in Asia, rose sandstone with white domes.');
  }
  const smallMosque = (x, z, name, wall, note) => {
    const y = Y(x, z);
    batch.box(x, y + 4, z, 14, 8, 10, wall);
    for (const dx of [-4, 0, 4]) batch.add('dome', x + dx, y + 8, z, dx ? 3.6 : 5, dx ? 4 : 6, dx ? 3.6 : 5, 0xf8fafc);
    minaret(x - 8, z + 5, 14, wall, 0xf8fafc);
    minaret(x + 8, z + 5, 14, wall, 0xf8fafc);
    colliders.box(x, z, 7, 5, 0);
    landmark(name, x, z, 12, note);
  };
  smallMosque(-52, -88, 'Moti Masjid', 0xe7ddd0, 'The pearl mosque of the old city.');
  smallMosque(86, -141, 'Jama Masjid, Chowk', 0xb9694f, 'Red-stone mosque in the middle of the Chowk bazaar.');

  batch.base = 'solid';
  // Raja Bhoj statue standing in the Upper Lake
  {
    const x = -112, z = -44;
    batch.add('cyl', x, 1.5, z, 7, 3, 7, 0x9ca3af);
    batch.add('cyl', x, 3.5, z, 5, 1, 5, 0xd6d3d1);
    batch.box(x, 6.5, z, 1.8, 5, 1.2, 0x8a6d3b);
    batch.add('ball', x, 10, z, 1.8, 1.8, 1.8, 0x8a6d3b);
    batch.add('cone', x, 11.4, z, 1.4, 1.4, 1.4, 0xb8902f);
    batch.box(x + 1.5, 7, z, 0.25, 8, 0.25, 0xb8902f);
    landmarks.push({ name: 'Raja Bhoj Statue', x, z, r: 45, note: 'The 11th century Paramara king who gave the lake, Bhojtal, its name.' });
  }
  // Boat Club jetty and boats
  {
    batch.box(-127, 0.3, 163, 26, 0.4, 4, 0x8b5a2b, 0.75);
    for (let i = 0; i < 9; i++) {
      const x = -140 - rng() * 70;
      const z = 110 + rng() * 70;
      if (!pointInPoly(x, z, UPPER_LAKE)) continue;
      const c = pick(rng, [0xef4444, 0xf59e0b, 0x3b82f6, 0xffffff]);
      const ry = rng() * 3;
      batch.box(x, 0.45, z, 2, 0.6, 5, c, ry);
      batch.box(x, 1.8, z, 2.2, 0.15, 2.4, 0xfef3c7, ry);
      batch.box(x, 1.2, z, 0.1, 1.2, 0.1, 0x6b7280, ry);
    }
    landmarks.push({ name: 'Boat Club', x: -108, z: 180, r: 28, note: 'Pedal boats, cruise rides and evening breeze on the Upper Lake.' });
  }
  // Bharat Bhavan: low terracotta terraces and shallow domes
  {
    const x = -200, z = 252, y = Y(x, z);
    for (let i = 0; i < 4; i++) {
      batch.box(x - 12 + i * 8, y + 1.6 - i * 0.2, z + (i % 2) * 5, 9, 3.2, 10, 0xb45f3c);
      batch.add('dome', x - 12 + i * 8, y + 3.2 - i * 0.2, z + (i % 2) * 5, 6, 3, 6, 0x9a4a2e);
      colliders.box(x - 12 + i * 8, z + (i % 2) * 5, 4.5, 5, 0);
    }
    landmark('Bharat Bhavan', x, z, 19, 'Arts centre on the lake shore: theatre, poetry and tribal art.');
  }
  // Birla Mandir on Arera Hills
  {
    const x = 118, z = 92, y = Y(x, z);
    batch.box(x, y + 1, z, 16, 2, 14, 0xe5ddcd);
    batch.box(x, y + 4, z, 9, 4, 8, 0xfaf3e3);
    batch.add('cone', x, y + 11, z - 1, 7, 10, 7, 0xfdf6e3);
    batch.add('ball', x, y + 16.4, z - 1, 1.3, 1, 1.3, 0xfacc15);
    for (const dx of [-5.5, 5.5]) {
      batch.add('cone', x + dx, y + 6, z + 3, 3, 5, 3, 0xfdf6e3);
      batch.add('ball', x + dx, y + 8.8, z + 3, 0.7, 0.7, 0.7, 0xfacc15);
    }
    batch.box(x, y + 18.5, z - 1, 0.1, 3, 0.1, 0x6b7280);
    batch.box(x + 0.9, y + 19.4, z - 1, 1.7, 0.9, 0.05, 0xf97316);
    colliders.box(x, z, 8, 7, 0);
    landmark('Birla Mandir', x, z, 12, 'Lakshmi Narayan temple looking over the city from Arera Hills.');
  }
  // Vidhan Sabha: round sandstone complex
  {
    const x = 126, z = 40, y = Y(x, z);
    batch.add('cyl', x, y + 5, z, 34, 10, 34, 0xc08457);
    batch.add('cyl', x, y + 11, z, 24, 2, 24, 0xe7c9a0);
    batch.add('dome', x, y + 12, z, 18, 12, 18, 0xd8b384);
    colliders.circle(x, z, 17);
    landmark('Vidhan Sabha', x, z, 22, 'The circular Madhya Pradesh legislative assembly building.');
  }
  // Bhopal Junction station
  {
    const x = 270, z = -272;
    batch.box(x, 6, z, 46, 12, 16, 0xd97757);
    batch.box(x, 13, z, 50, 2, 19, 0xf1e3d6);
    for (let i = -4; i <= 4; i++) batch.box(x + i * 5, 4, z + 8.2, 3, 7, 0.4, 0x3f2d20);
    batch.box(x, 0.3, z - 16, 90, 0.3, 1, 0x3f3f46);
    batch.box(x, 0.3, z - 19, 90, 0.3, 1, 0x3f3f46);
    for (let i = 0; i < 6; i++) batch.box(x - 35 + i * 13, 2.4, z - 25, 12, 3.6, 3.4, i ? 0x1d4ed8 : 0xb91c1c);
    colliders.box(x, z, 23, 8, 0);
    sign(x, 16.5, z + 8, 0, 22, 4.5, boardTexture(['भोपाल जंक्शन', 'BHOPAL JN.'], '#facc15', '#111', 512, 128));
    landmark('Bhopal Junction', x, z, 30, 'The city’s main railway station. Always a fare waiting here.');
  }
  // DB City mall
  {
    const x = 122, z = 168;
    batch.box(x, 8, z, 30, 16, 20, 0x8fb4c9);
    batch.box(x, 16.5, z, 32, 1, 22, 0xe2e8f0);
    for (let i = 1; i < 4; i++) batch.box(x, i * 4, z, 30.4, 0.4, 20.4, 0x334155);
    colliders.box(x, z, 15, 10, 0);
    sign(x, 13, z + 10.3, 0, 18, 4, boardTexture(['DB CITY MALL'], '#7c2d92', '#fff', 512, 112));
    landmark('DB City Mall', x, z, 20, 'Big mall by the Board Office side.');
  }
  // Van Vihar gate + Museum of Man huts
  {
    const g = kerbSpot('vanvihar', 14, 0);
    const x = g.x + g.faceX * -9, z = g.z + g.faceZ * -9, y = Y(x, z);
    for (const d of [-5, 5]) batch.box(x + d, y + 3, z, 1.6, 6, 1.6, 0x8d6e53);
    batch.box(x, y + 6.4, z, 13, 1.4, 1.4, 0x5b7f3b);
    sign(x, y + 6.4, z + 0.8, 0, 9, 1.2, boardTexture(['वन विहार  VAN VIHAR'], '#14532d', '#fff', 512, 80), true);
    landmark('Van Vihar', x, z, 8, 'National park along the lake: tigers, deer and migratory birds.');
    for (let i = 0; i < 6; i++) {
      const hx = -205 + rng() * 40, hz = 325 + rng() * 25, hy = Y(hx, hz);
      batch.add('cyl', hx, hy + 1.4, hz, 4.5, 2.8, 4.5, 0xb08968);
      batch.add('cone', hx, hy + 4.2, hz, 6, 3, 6, 0x7c5c3b);
      reserve(hx, hz, 4);
      colliders.circle(hx, hz, 2.3);
    }
    landmarks.push({ name: 'Manav Sangrahalaya', x: -188, z: 320, r: 30, note: 'Museum of Man, open-air tribal homes on the hill.' });
  }
  // lake viewpoints with benches along VIP Road
  for (const [a, b, f] of [['vip1', 'vip2', 0.5], ['vip2', 'vip3', 0.6], ['vip3', 'rajabhoj', 0.4]]) {
    const [ax, az] = NODES[a], [bx, bz] = NODES[b];
    const L = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    for (let i = -2; i <= 2; i++) {
      // lake lies on the right side when travelling south-east
      const x = ax + (bx - ax) * f + ux * i * 4 - uz * 10, z = az + (bz - az) * f + uz * i * 4 + ux * 10;
      if (inLake(x, z)) continue;
      const yaw = Math.atan2(ux, uz);
      batch.box(x, 0.55, z, 0.7, 0.14, 2.4, 0x92400e, yaw);
      batch.box(x, 0.28, z, 0.5, 0.45, 2, 0x44403c, yaw);
      reserve(x, z, 2);
      shelters.push({ x, z });
    }
  }
  landmarks.push({ name: 'VIP Road Viewpoint', x: -226, z: -170, r: 25, note: 'The best sunset seat in Bhopal.' });

  /* ---- extra landmark architecture ---- */
  /** Find open ground near (x,z) for a new structure of radius r, and reserve it. */
  const plot = (x, z, r) => {
    for (let ring = 0; ring < 60; ring += 3) {
      for (let a = 0; a < 6.28; a += ring ? 3 / ring : 7) {
        const px = x + Math.cos(a) * ring;
        const pz = z + Math.sin(a) * ring;
        if (inLake(px, pz) || lakeDist(px, pz) < r || !clearOfRoads(px, pz, r) || !clearOfBuilt(px, pz, r)) continue;
        reserve(px, pz, r);
        return { x: px, z: pz, y: Y(px, pz) };
      }
    }
    return null;
  };
  landmarkDetail({ batch, colliders, plot, landmarks });
  const sarafa = gateway(batch, colliders, 'g4', 'chowk', 0.5, 0xc08457);
  sign(sarafa.x, sarafa.y + 6.6, sarafa.z, sarafa.yaw, sarafa.width, 1.1, boardTexture(['सर्राफ़ा चौक  SARAFA'], '#7c2d12', '#fde68a', 512, 80), true);
  const jumeraati = gateway(batch, colliders, 'itwara', 'jumerati', 0.6, 0xd8a47f);
  sign(jumeraati.x, jumeraati.y + 6.6, jumeraati.z, jumeraati.yaw, jumeraati.width, 1.1, boardTexture(['जुमेराती दरवाज़ा'], '#14532d', '#fff', 512, 80), true);

  /* ---- fuel pumps and repair garages ---- */
  const services = [];
  const servicePoint = (type, name, node, idx) => {
    // search both sides of roads leaving the node for a free plot
    for (let along = 22; along < 90; along += 6) {
      for (let k = 0; k < ADJ[node].length; k++) {
        const s = kerbSpot(node, along, idx + k);
        const x = s.x - s.faceX * 6.5, z = s.z - s.faceZ * 6.5;
        if (inLake(x, z) || lakeDist(x, z) < 8 || !clearOfRoads(x, z, 4.2) || !clearOfBuilt(x, z, 6.5)) continue;
        const y = Y(x, z), yaw = Math.atan2(s.faceX, s.faceZ);
        const pump = type === 'fuel';
        batch.box(x, y + 0.08, z, 9, 0.12, 8, 0x9ca3af, yaw);
        for (const d of [-3.6, 3.6]) batch.box(x + Math.cos(yaw) * d, y + 2.2, z - Math.sin(yaw) * d, 0.3, 4.4, 0.3, 0xe5e7eb, yaw);
        batch.box(x, y + 4.5, z, 9, 0.5, 7, pump ? 0x16a34a : 0x1d4ed8, yaw);
        if (pump) {
          // u runs along the kerb, v away from the road
          const ux = Math.cos(yaw), uz = -Math.sin(yaw);
          const put = (u, h, v, su, sh, sv, col, key) => batch.add('box', x + ux * u - s.faceX * v, y + h, z + uz * u - s.faceZ * v, su, sh, sv, col, yaw, key);
          for (const u of [-1.8, 1.8]) {
            put(u, 0.25, 1.2, 1.5, 0.3, 2.2, 0xd6d3d1); // island
            put(u, 1.15, 1.2, 0.75, 1.5, 0.55, 0xf8fafc); // dispenser
            put(u, 2.02, 1.2, 0.8, 0.26, 0.6, 0x16a34a);
            put(u, 1.45, 0.9, 0.5, 0.32, 0.05, 0x0f172a); // display
            put(u + 0.46, 1.0, 1.2, 0.07, 1.1, 0.07, 0x111111); // hose
            put(u + 0.46, 1.55, 0.95, 0.09, 0.12, 0.42, 0x111111);
          }
          for (let k = -3; k <= 3; k++) put(k * 0.75, 0.95, 3.2, 0.42, 1.8, 0.42, 0xfacc15); // gas cylinders
          put(0, 1.95, 3.2, 5.4, 0.12, 0.7, 0x57534e);
          for (const v of [-2.4, 2.4]) put(0, 4.22, v, 7.6, 0.08, 0.35, 0xfff7d6, 'glow'); // canopy lights
          // tall sign by the road, readable from both directions
          const tx = x + ux * 5 + s.faceX * 3.4, tz = z + uz * 5 + s.faceZ * 3.4;
          batch.box(tx, y + 3.4, tz, 0.3, 6.8, 0.3, 0xe5e7eb, yaw);
          colliders.circle(tx, tz, 0.25);
          sign(tx, y + 7.6, tz, yaw + Math.PI / 2, 2.6, 2.6, boardTexture(['CNG', '⛽ सी.एन.जी.'], '#15803d', '#fff', 256, 256), true);
        } else {
          batch.box(x - s.faceX * 3, y + 1.8, z - s.faceZ * 3, 8, 3.6, 1, 0x57534e, yaw);
          for (let i = 0; i < 3; i++) batch.add('cyl', x + Math.cos(yaw) * 3 - s.faceX, y + 0.25 + i * 0.35, z - Math.sin(yaw) * 3 - s.faceZ, 1.1, 0.3, 1.1, 0x18181b);
        }
        sign(x + s.faceX * 3.55, y + 4.5, z + s.faceZ * 3.55, yaw, 7, 1.1, boardTexture([name], pump ? '#14532d' : '#1e3a8a', '#fff', 512, 80));
        colliders.box(x - s.faceX * 3, z - s.faceZ * 3, 4, 0.6, yaw);
        services.push({ type, name, node, x: s.x - s.faceX * 2, z: s.z - s.faceZ * 2, r: 9 });
        reserve(x, z, 6.5);
        return;
      }
    }
    console.warn('no plot for', name);
  };
  servicePoint('fuel', 'CNG PUMP लालघाटी', 'lalghati', 2);
  servicePoint('fuel', 'CNG PUMP हमीदिया', 'hamidia', 0);
  servicePoint('fuel', 'CNG PUMP MP NAGAR', 'mpn', 0);
  servicePoint('fuel', 'CNG STATION स्टेशन रोड', 'station', 1);
  servicePoint('fuel', 'CNG STATION अरेरा', 'arera2', 1);
  servicePoint('fuel', 'CNG STATION VIP ROAD', 'vip2', 1);
  servicePoint('repair', 'पप्पू ऑटो गैरेज', 'tt', 0);
  servicePoint('repair', 'चाँद मिस्त्री', 'budhwara', 2);

  /* ---- signboards at junctions ---- */
  const signAt = (from, at, dests) => {
    const [fx, fz] = NODES[from], [x, z] = NODES[at];
    const L = Math.hypot(x - fx, z - fz), ux = (x - fx) / L, uz = (z - fz) / L;
    const lines = dests.map(([label, node]) => {
      const next = route(at, node)[1] || at;
      const [nx, nz] = NODES[next];
      const cross = ux * (nz - z) - uz * (nx - x); // positive = right turn
      const dot = ux * (nx - x) + uz * (nz - z);
      const ang = Math.atan2(cross, dot);
      return `${Math.abs(ang) < 0.55 ? '↑' : ang > 0 ? '→' : '←'}  ${label}`;
    });
    const road = ADJ[at].find((a) => a.to === from)?.e;
    const w = road ? road.w : 10;
    const px = x - ux * (w + 4) + uz * (w / 2 + 1.6), pz = z - uz * (w + 4) - ux * (w / 2 + 1.6);
    const y = Y(px, pz), yaw = Math.atan2(-ux, -uz);
    batch.box(px, y + 2.6, pz, 0.25, 5.2, 0.25, 0x9ca3af);
    sign(px, y + 6, pz, yaw, 6, 3, boardTexture(lines));
    colliders.circle(px, pz, 0.3);
    reserve(px, pz, 2);
  };
  signAt('vip3', 'rajabhoj', [['पुराना शहर Old City', 'moti'], ['न्यू मार्केट New Market', 'newmkt'], ['राजा भोज सेतु', 'kamla']]);
  signAt('vip1', 'lalghati', [['ताज-उल-मसाजिद', 'taj'], ['VIP Road', 'vip1'], ['Station', 'station']]);
  signAt('kpark', 'poly', [['श्यामला हिल्स Shyamla', 'boat'], ['New Market', 'newmkt'], ['Birla Mandir', 'ahill']]);
  signAt('rajabhoj', 'kamla', [['मोती मस्जिद / चौक', 'chowk'], ['New Market', 'newmkt'], ['VIP Road', 'rajabhoj']]);
  signAt('tt', 'newmkt', [['MP Nagar', 'board'], ['Arera Colony', 'arera3'], ['Shyamla Hills', 'shyam2']]);
  signAt('dbcity', 'board', [['MP Nagar Zone-I', 'mp1'], ['Zone-II', 'mp3'], ['स्टेशन Station', 'station']]);
  signAt('link1', 'jyoti', [['MP Nagar', 'mpn'], ['New Market', 'board'], ['Arera Hills', 'ahill']]);
  signAt('link2', 'station', [['हमीदिया रोड', 'hamidia'], ['जुमेराती', 'jumerati'], ['MP Nagar', 'link2']]);
  signAt('taj', 'royal', [['स्टेशन Station', 'station'], ['चौक Chowk', 'chowk'], ['Taj-ul-Masajid', 'taj']]);
  signAt('moti', 'sultania', [['Taj-ul-Masajid', 'taj'], ['इब्राहिमपुरा', 'g10']]);
  signAt('board', 'mp1', [['Zone-II Coaching', 'mp2'], ['Jyoti Talkies', 'mpn']]);

  /* ---- billboards, bus stops ---- */
  const ADS = [
    [['साँची दूध', 'शुद्धता का वादा'], '#1d4ed8'], [['पोहा-जलेबी', 'सुबह का भोपाल'], '#c2410c'],
    [['SPEED NET 5G', 'हर गली में'], '#6d28d9'], [['झीलों का शहर', 'CITY OF LAKES'], '#0e7490'],
    [['हेलमेट पहनें', 'DRIVE SAFE'], '#b91c1c'], [['नवाबी ज़री', 'WEDDING COLLECTION'], '#9d174d'],
  ];
  const adTex = ADS.map(([l, c]) => boardTexture(l, c, '#fff', 512, 224));
  let ad = 0;
  for (const e of EDGES) {
    if (e.type === 'gali' || e.len < 75) continue;
    for (const side of [1, -1]) {
      if (rng() > 0.4) continue;
      const s = e.len * (0.3 + rng() * 0.4), o = side * (e.w / 2 + 4);
      const x = e.ax + e.dx * s + e.dz * o, z = e.az + e.dz * s - e.dx * o;
      if (!clearOfRoads(x, z, 2) || !clearOfBuilt(x, z, 4) || lakeDist(x, z) < 6) continue;
      const y = Y(x, z), yaw = Math.atan2(-e.dx, -e.dz) - side * 0.5;
      for (const d of [-2.5, 2.5]) batch.box(x + Math.cos(yaw) * d, y + 3, z - Math.sin(yaw) * d, 0.3, 6, 0.3, 0x57534e, yaw);
      sign(x, y + 7.5, z, yaw, 8, 3.5, adTex[ad++ % adTex.length], true);
      reserve(x, z, 4);
      colliders.circle(x, z, 0.5);
    }
  }
  for (const [node, name, idx] of [['kamla', 'कमला पार्क', 1], ['newmkt', 'न्यू मार्केट', 2], ['board', 'बोर्ड ऑफिस', 1], ['mp2', 'ज़ोन-II', 0], ['link1', 'भोपाल टॉकीज़', 0], ['hamidia', 'हमीदिया', 1], ['bharat', 'भारत भवन', 0]]) {
    const s = kerbSpot(node, 30, idx);
    const x = s.x - s.faceX * 1.6, z = s.z - s.faceZ * 1.6, y = Y(x, z), yaw = Math.atan2(s.faceX, s.faceZ);
    if (!clearOfRoads(x, z, 0.4) || inLake(x, z)) continue;
    for (const d of [-2.2, 2.2]) batch.box(x + Math.cos(yaw) * d, y + 1.4, z - Math.sin(yaw) * d, 0.14, 2.8, 0.14, 0x475569, yaw);
    batch.box(x, y + 2.85, z, 5, 0.14, 2, 0xdc2626, yaw);
    batch.box(x, y + 0.6, z, 3.6, 0.12, 0.6, 0x94a3b8, yaw);
    sign(x, y + 3.3, z, yaw, 4.4, 0.75, boardTexture([`बस स्टॉप • ${name}`], '#1e3a8a', '#fff', 512, 80), true);
    shelters.push({ x, z });
    reserve(x, z, 2.6);
  }
  // hanging street name boards at gali mouths
  for (const [node, name] of [['chowk', 'चौक बाज़ार CHOWK'], ['g1', 'पीर गेट'], ['g10', 'इब्राहिमपुरा'], ['g3', 'लोहा बाज़ार'], ['g6', 'आज़ाद मार्केट'], ['g8', 'जुमेराती'], ['newmkt', 'NEW MARKET न्यू मार्केट']]) {
    const [x, z] = NODES[node];
    const w = Math.max(...ADJ[node].map((a) => a.e.w));
    sign(x, Y(x, z) + 5.6, z, 0, Math.min(w + 1, 8), 1.1, boardTexture([name], '#7c2d12', '#fde68a', 512, 88), true);
  }

  /* ---- streetlamps ---- */
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0x55534a });
  const bulbGeo = new THREE.SphereGeometry(0.22, 8, 6);
  for (const e of EDGES) {
    const step = e.type === 'gali' ? 26 : 30;
    let side = 1;
    for (let s = 14; s < e.len - 8; s += step, side = -side) {
      const o = side * (e.w / 2 + 0.45);
      const x = e.ax + e.dx * s + e.dz * o, z = e.az + e.dz * s - e.dx * o;
      if (inLake(x, z) || !clearOfRoads(x, z, 0.15) || !clearOfBuilt(x, z, 0.5)) continue;
      const y = Y(x, z), h = e.type === 'gali' ? 3.8 : 6.5;
      batch.box(x, y + h / 2, z, 0.16, h, 0.16, 0x3f3f46);
      const hx = x - e.dz * side * 0.7, hz = z + e.dx * side * 0.7;
      batch.box((x + hx) / 2, y + h, (z + hz) / 2, 0.1, 0.1, 0.8, 0x3f3f46, Math.atan2(e.dz, -e.dx));
      lampSpots.push({ x: hx, y: y + h - 0.15, z: hz });
      colliders.circle(x, z, 0.14);
      reserve(x, z, 0.6);
    }
  }
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampSpots.length);
  const M = new THREE.Matrix4();
  lampSpots.forEach((l, i) => bulbs.setMatrixAt(i, M.makeTranslation(l.x, l.y, l.z)));
  scene.add(bulbs);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(lampSpots.flatMap((l) => [l.x, l.y, l.z]), 3));
  const glowMat = new THREE.PointsMaterial({ map: glowTexture(), size: 5.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  scene.add(new THREE.Points(glowGeo, glowMat));

  /* ---- roundabouts ---- */
  for (const rb of ROUNDABOUTS) {
    const [x, z] = NODES[rb.node];
    const y = Y(x, z), r = rb.r * 0.45;
    batch.add('cyl', x, y + 0.3, z, r * 2 + 0.6, 0.5, r * 2 + 0.6, 0xf5f5f4);
    batch.add('cyl', x, y + 0.45, z, r * 2, 0.5, r * 2, 0x4d7c3a);
    batch.add('cyl', x, y + 1.4, z, r * 0.6, 2, r * 0.6, 0xd6d3d1);
    batch.add('ball', x, y + 3, z, r * 0.7, r * 0.7, r * 0.7, 0x0f766e);
    colliders.circle(x, z, r + 0.2);
    reserve(x, z, r);
  }

  /* ---- buildings along roads ---- */
  const oldPal = [0xd9b48f, 0x9fbfb4, 0xe3c9a0, 0xc98f7a, 0xe8d5b5, 0xa9c4d6, 0xd8a7a0];
  const newPal = [0xe8e2d0, 0xcfd8e0, 0xd9c3a5, 0xbfd0c5, 0xf1efe8, 0xc9b8d0];
  const awnings = [0xdc2626, 0x2563eb, 0x16a34a, 0xf59e0b, 0x9333ea, 0x0d9488];
  const order = [...EDGES].sort((a, b) => (a.type === 'gali' ? 0 : 1) - (b.type === 'gali' ? 0 : 1));
  for (const e of order) {
    for (const side of [1, -1]) {
      for (let s = 3; s < e.len - 3; ) {
        const mx0 = e.ax + e.dx * s, mz0 = e.az + e.dz * s;
        const zn = zoneAt(mx0, mz0);
        const old = e.type === 'gali' || zn.includes('Old') || zn.includes('Hamidia') || zn.includes('Station');
        const green = zn.includes('Shyamla') || zn.includes('Lake') || zn.includes('Kamla');
        const w = old ? 4.5 + rng() * 3 : 7 + rng() * 5;
        const d = old ? 4.5 + rng() * 2 : 7 + rng() * 4;
        const gap = old ? 0.15 : green ? 8 + rng() * 14 : 1 + rng() * 3;
        const at = s + w / 2;
        s += w + gap;
        if (at > e.len - 2 || (green && rng() < 0.5)) continue;
        const setback = e.type === 'gali' ? 0.55 : old ? 1.3 : 3;
        const o = side * (e.w / 2 + setback + d / 2);
        const x = e.ax + e.dx * at + e.dz * o, z = e.az + e.dz * at - e.dx * o;
        const rad = Math.min(w, d) * 0.5;
        if (x < BOUNDS.minX + 8 || x > BOUNDS.maxX - 6 || z < BOUNDS.minZ + 6 || z > BOUNDS.maxZ - 6) continue;
        if (lakeDist(x, z) < Math.max(w, d) * 0.6 + 2 || !clearOfBuilt(x, z, rad)) continue;
        // front faces the road
        const fx = -e.dz * side, fz = e.dx * side;
        const yaw = Math.atan2(fx, fz);
        const tx = Math.cos(yaw), tz = -Math.sin(yaw);
        const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]].map(([a, b]) => [x + (tx * w * a) / 2 + (fx * d * b) / 2, z + (tz * w * a) / 2 + (fz * d * b) / 2]);
        if (!corners.every(([cx, cz]) => clearOfRoads(cx, cz, setback - 0.25))) continue;
        reserve(x, z, rad);
        const y = Math.min(...corners.slice(0, 4).map(([cx, cz]) => heightAt(cx, cz)));
        const floors = zn.includes('MP') ? 2 + Math.floor(rng() * 4) : old ? 1 + Math.floor(rng() * 3) : green ? 1 : 1 + Math.floor(rng() * 3);
        const gh = 3.4, fh = 3;
        const h = gh + floors * fh;
        const wall = pick(rng, old ? oldPal : newPal);
        batch.box(x, y + h / 2 - 0.5, z, w, h + 1, d, wall, yaw);
        batch.box(x, y + h + 0.25, z, w + 0.3, 0.5, d + 0.3, 0x8b7d6b, yaw);
        if (rng() < 0.35) batch.add('cyl', x - fx, y + h + 1.1, z - fz, 1.6, 1.3, 1.6, rng() < 0.5 ? 0x18181b : 0x1d4ed8);
        colliders.box(x, z, w / 2, d / 2, yaw);
        const frontX = x + fx * (d / 2 + 0.03), frontZ = z + fz * (d / 2 + 0.03);
        const isOffice = zn.includes('MP') ? rng() < 0.7 : rng() < 0.06;
        const residential = green || (zn.includes('Arera') && rng() < 0.65);
        const upKey = upperKeys[old ? Math.floor(rng() * 4) : 4 + Math.floor(rng() * 3)];
        for (let f = 0; f < floors; f++) panel(upKey, frontX, y + gh + f * fh + fh / 2, frontZ, w * 0.96, fh, yaw);
        if (residential) {
          panel(upKey, frontX, y + gh / 2, frontZ, w * 0.96, gh, yaw);
          batch.box(frontX + fx * 1.2, y + 0.7, frontZ + fz * 1.2, w, 1.4, 0.18, 0xd6d3d1, yaw);
        } else {
          panel(isOffice ? pick(rng, officeKeys) : pick(rng, shopKeys), frontX, y + gh / 2, frontZ, w * 0.94, gh, yaw);
          if (rng() < (old ? 0.75 : 0.35)) {
            const col = pick(rng, awnings);
            batch.add('box', frontX + fx * 0.55, y + gh - 0.15, frontZ + fz * 0.55, w * 0.9, 0.07, 1.2, col, yaw, 'solid', 0.28);
            shelters.push({ x: frontX + fx * 0.7, z: frontZ + fz * 0.7 });
          }
          if (old && rng() < 0.3) batch.box(frontX + fx * 0.45, y + gh + 0.9, frontZ + fz * 0.45, w * 0.7, 0.1, 0.9, 0x6b4f2e, yaw); // jharokha balcony
          if (rng() < 0.12) stallSpots.push({ x: frontX + fx * 0.9, z: frontZ + fz * 0.9, yaw });
        }
        dressBuilding(batch, rng, { x, y, z, yaw, w, d, h, floors, fx, fz, old, residential, setback });
        // overhead wires across old galis
        if (e.type === 'gali' && side === 1 && rng() < 0.4) {
          batch.box(mx0, y + 5 + rng(), mz0, 0.03, 0.03, e.w + 1.6, 0x18181b, yaw);
          if (rng() < 0.5) for (let k = -2; k <= 2; k++) batch.box(mx0 + fx * k * 0.7, y + 4.8, mz0 + fz * k * 0.7, 0.04, 0.35, 0.35, pick(rng, awnings), yaw);
        }
      }
    }
  }

  streetDetail(batch, colliders, rng, (x, z, r) => !inLake(x, z) && lakeDist(x, z) > 3 && clearOfRoads(x, z, 0.1) && !colliders.resolve(x, z, r));

  const foliage = new Foliage();

  /* ---- background blocks filling gaps, and trees ---- */
  for (let i = 0; i < 2600; i++) {
    const x = BOUNDS.minX + rng() * (BOUNDS.maxX - BOUNDS.minX);
    const z = BOUNDS.minZ + rng() * (BOUNDS.maxZ - BOUNDS.minZ);
    if (inLake(x, z) || lakeDist(x, z) < 6 || !clearOfRoads(x, z, 7) || !clearOfBuilt(x, z, 3.5)) continue;
    const zn = zoneAt(x, z);
    const dense = zn.includes('Old') || zn.includes('Hamidia') || zn.includes('MP');
    const y = heightAt(x, z);
    if (rng() < (dense ? 0.75 : 0.16)) {
      const w = 5 + rng() * 4, h = 4 + rng() * (zn.includes('MP') ? 12 : 6);
      const ry = rng() * 3;
      batch.box(x, y + h / 2 - 0.3, z, w, h, w * 0.9, pick(rng, dense && !zn.includes('MP') ? oldPal : newPal), ry);
      colliders.box(x, z, w / 2, w * 0.45, ry);
      reserve(x, z, w * 0.55);
    } else {
      const h = 2 + rng() * 2;
      batch.add('cyl', x, y + h / 2, z, 0.45, h, 0.45, 0x6b4a2f);
      foliage.add(x, y + h + 1.2, z, 3.2 + rng() * 2, 2.8 + rng() * 1.5, pick(rng, [0xcfe0c0, 0xffffff, 0xe8f0c8, 0xb8ccb0]));
      colliders.circle(x, z, 0.3);
      reserve(x, z, 1.4);
    }
  }
  // avenue trees on wide roads
  for (const e of EDGES) {
    if (e.type === 'gali') continue;
    for (let s = 8; s < e.len - 8; s += 13) {
      for (const side of [1, -1]) {
        const o = side * (e.w / 2 + 1.7);
        const x = e.ax + e.dx * s + e.dz * o, z = e.az + e.dz * s - e.dx * o;
        if (rng() < 0.45 || inLake(x, z) || lakeDist(x, z) < 3 || !clearOfRoads(x, z, 0.8) || !clearOfBuilt(x, z, 0.8)) continue;
        const y = heightAt(x, z);
        batch.add('cyl', x, y + 1.6, z, 0.35, 3.2, 0.35, 0x6b4a2f);
        foliage.add(x, y + 4, z, 2.8, 2.4, rng() < 0.12 ? 0xff8a5c : 0xf2ffe8);
        colliders.circle(x, z, 0.25);
        reserve(x, z, 0.9);
      }
    }
  }
  // distant hills on the horizon
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2;
    const x = -60 + Math.cos(a) * 660, z = 40 + Math.sin(a) * 640;
    batch.add('ball', x, -12, z, 190 + rng() * 90, 60 + rng() * 50, 150, 0x55684f);
  }

  batch.build(scene);
  foliage.build(scene);

  return {
    colliders, landmarks, services, shelters, stallSpots, lampSpots, bumps, water, puddleMat, roadMats,
    setNight(n) {
      for (const { mat, max } of nightMats) mat.emissiveIntensity = n * max;
      glowing.color.setScalar(0.4 + 0.6 * n);
      bulbMat.color.setRGB(0.3 + 0.7 * n, 0.3 + 0.55 * n, 0.27 + 0.2 * n);
      glowMat.opacity = n * 0.8;
    },
    setWet(w) {
      for (const k in roadMats) {
        roadMats[k].roughness = 0.86 - 0.6 * w;
        roadMats[k].metalness = 0.25 * w;
      }
      puddleMat.opacity = 0.6 * w;
    },
  };
}
